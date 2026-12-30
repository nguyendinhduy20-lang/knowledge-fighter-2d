import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  applyMatchResult,
  claimAllRewards,
  claimReward,
  createDefaultProfile,
  equipTitle as equipTitleLocal,
  getClaimableSummary,
  normalizeProfile,
  refreshProfilePeriods,
  unlockItem,
  type ClaimableSummary,
  type ClaimRewardResult,
  type ClaimTarget,
  type MatchRewardBreakdown,
  type MatchSummary,
  type UserProfile,
} from '@shared/economy';
import { sanitizeDisplayName } from '@shared/moderation';
import type { Catalog } from '@shared/types';
import {
  auth,
  completeAndroidGoogleSignIn,
  db,
  getStandaloneBrowserUrl,
  handleFirestoreError,
  OperationType,
  signInWithGooglePopup,
  signOutGoogle,
} from './firebase';
import {
  consumeNativePendingAuth,
  getApiBaseUrl,
  isNativeAndroid,
  type NativeAuthPayload,
} from './nativeAndroid';
import { soundEngine } from '../engine/SoundEngine';

const GUEST_STORAGE_KEY = 'kf_guest_profile_v1';

function loadSavedGuestProfile(catalog: Catalog): UserProfile {
  try {
    const raw = window.localStorage.getItem(GUEST_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserProfile>;
      if (parsed && typeof parsed === 'object' && parsed.uid) {
        return normalizeProfile({ ...parsed, isGuest: true }, catalog);
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDefaultProfile(
    `guest-${Math.random().toString(36).slice(2, 8)}`,
    'Khách Võ Sĩ',
    '',
    catalog.characters[0]?.avatar || '',
    catalog,
    true,
  );
}

function persistGuestProfile(prof: UserProfile) {
  if (!prof.isGuest) return;
  try {
    window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(prof));
  } catch {
    // ignore storage quota errors
  }
}

export interface StoredMatchRecord extends MatchSummary {
  id: string;
  ownerId: string;
  expGained: number;
  kcGained: number;
  createdAt: number;
}

export interface LevelUpNotice {
  id: number;
  levelAfter: number;
  levelUpKc: number;
  levelsGained: number[];
}

interface ProfileContextValue {
  profile: UserProfile;
  user: User | null;
  authReady: boolean;
  isGuest: boolean;
  syncing: boolean;
  authError: { message: string; showStandaloneLink: boolean } | null;
  clearAuthError: () => void;
  recentMatches: StoredMatchRecord[];
  claimableSummary: ClaimableSummary;
  pendingTitleToasts: string[];
  dismissTitleToast: (titleId: string) => void;
  levelUpNotice: LevelUpNotice | null;
  dismissLevelUpNotice: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  deleteAccount: (confirmation: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  recordMatch: (summary: MatchSummary) => Promise<MatchRewardBreakdown>;
  buyItem: (
    kind: 'char' | 'arena',
    itemId: string,
  ) => Promise<{ ok: true; price: number; profile: UserProfile } | { ok: false; error: string }>;
  claimSingleReward: (target: ClaimTarget) => Promise<ClaimRewardResult | { ok: false; error: string }>;
  claimAllMissionRewards: () => Promise<ClaimRewardResult | { ok: false; error: string }>;
  equipTitle: (titleId: string | null) => Promise<{ ok: true; profile: UserProfile } | { ok: false; error: string }>;
  updateDisplayProfile: (name: string, avatar: string) => Promise<void>;
  standaloneUrl: string;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

async function authedPost<T>(url: string, user: User, body: unknown, forceRefresh = false): Promise<T> {
  const fullUrl = url.startsWith('http') ? url : `${getApiBaseUrl()}${url}`;
  const runOnce = async (refresh: boolean) => {
    const token = await user.getIdToken(refresh);
    const res = await fetch(fullUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  let { res, data } = await runOnce(forceRefresh);
  if (res.status === 401 && !forceRefresh) {
    ({ res, data } = await runOnce(true));
  }
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const ProfileProvider: React.FC<{ catalog: Catalog; children: React.ReactNode }> = ({ catalog, children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [authError, setAuthError] = useState<{ message: string; showStandaloneLink: boolean } | null>(null);
  const [recentMatches, setRecentMatches] = useState<StoredMatchRecord[]>([]);
  const [profile, setProfile] = useState<UserProfile>(() => loadSavedGuestProfile(catalog));
  const [pendingTitleToasts, setPendingTitleToasts] = useState<string[]>([]);
  const [levelUpNotice, setLevelUpNotice] = useState<LevelUpNotice | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const guestSummariesRef = useRef<MatchSummary[]>([]);
  const prevAuthUidRef = useRef<string | null>(null);
  const levelNoticeSeqRef = useRef(1);

  const enqueueTitleUnlocks = useCallback((ids?: string[]) => {
    if (!ids || ids.length === 0) return;
    soundEngine.playUnlockItem();
    setPendingTitleToasts((prev) => Array.from(new Set([...prev, ...ids])));
  }, []);

  const dismissTitleToast = useCallback((titleId: string) => {
    setPendingTitleToasts((prev) => prev.filter((id) => id !== titleId));
  }, []);

  const triggerLevelUpBanner = useCallback((levelAfter: number, levelUpKc: number, levelsGained: number[]) => {
    if (!levelsGained.length) return;
    soundEngine.playLevelUp();
    setLevelUpNotice({
      id: levelNoticeSeqRef.current++,
      levelAfter,
      levelUpKc,
      levelsGained,
    });
  }, []);

  // Persist Guest progress locally so Android APK & browser sessions keep EXP, KC, missions, and 42 titles offline
  useEffect(() => {
    if (!user && profile.isGuest) {
      persistGuestProfile(profile);
    }
  }, [profile, user]);

  // Automatic midnight 00:00 VN daily / Monday weekly reset ticker
  useEffect(() => {
    const id = window.setInterval(() => {
      const cur = profileRef.current;
      const refreshed = refreshProfilePeriods(cur, catalog);
      if (
        refreshed.profile.progression.daily.dateKey !== cur.progression.daily.dateKey ||
        refreshed.profile.progression.weekly.weekKey !== cur.progression.weekly.weekKey ||
        refreshed.newlyUnlockedTitleIds.length > 0
      ) {
        profileRef.current = refreshed.profile;
        setProfile(refreshed.profile);
        enqueueTitleUnlocks(refreshed.newlyUnlockedTitleIds);
      }
    }, 60_000);
    return () => clearInterval(id);
  }, [catalog, enqueueTitleUnlocks]);

  // Strictly gate all Firestore subscriptions behind onAuthStateChanged
  useEffect(() => {
    let unsubProfile: Unsubscribe | null = null;
    let unsubMatches: Unsubscribe | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      unsubProfile?.();
      unsubMatches?.();
      unsubProfile = null;
      unsubMatches = null;

      setUser(fbUser);

      if (!fbUser) {
        prevAuthUidRef.current = null;
        setRecentMatches([]);
        setAuthReady(true);
        return;
      }

      const isNewLogin = prevAuthUidRef.current !== fbUser.uid;
      prevAuthUidRef.current = fbUser.uid;

      setAuthError(null);
      setSyncing(true);
      try {
        const boot = await authedPost<{ ok: true; profile: UserProfile; newlyUnlockedTitleIds?: string[] }>(
          '/api/player/bootstrap',
          fbUser,
          { guestMatches: guestSummariesRef.current.slice(0, 3) },
        );
        guestSummariesRef.current = [];
        const synced = normalizeProfile(
          { ...boot.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
          catalog,
        );
        profileRef.current = synced;
        setProfile(synced);
        if (isNewLogin) {
          soundEngine.playLoginSuccess();
        }
        enqueueTitleUnlocks(boot.newlyUnlockedTitleIds);

        const playerRef = doc(db, 'players', fbUser.uid);
        unsubProfile = onSnapshot(
          playerRef,
          (docSnap) => {
            if (!docSnap.exists()) return;
            const next = normalizeProfile(
              { ...(docSnap.data() as Partial<UserProfile>), uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
              catalog,
            );
            profileRef.current = next;
            setProfile(next);
          },
          (err) => handleFirestoreError(err, OperationType.GET, `players/${fbUser.uid}`),
        );

        const matchesQ = query(collection(db, 'matches'), where('ownerId', '==', fbUser.uid), limit(25));
        unsubMatches = onSnapshot(
          matchesQ,
          (qs) => {
            const list: StoredMatchRecord[] = qs.docs
              .map((d) => ({
                id: d.id,
                ...(d.data() as Omit<StoredMatchRecord, 'id'>),
              }))
              .sort((a, b) => b.createdAt - a.createdAt)
              .slice(0, 20);
            setRecentMatches(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'matches'),
        );
      } catch (err) {
        console.error('Cloud profile bootstrap error:', err);
      } finally {
        setSyncing(false);
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
      unsubMatches?.();
    };
  }, [catalog, enqueueTitleUnlocks]);

  // Receive deep-link Google OAuth callback (`com.knowfight.arena2d://auth?code=...`) inside Android APK
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let active = true;

    const handleNativeAuth = async (payload: NativeAuthPayload) => {
      if (!active || !payload?.code) return;
      setSyncing(true);
      setAuthError(null);
      const res = await completeAndroidGoogleSignIn(payload.code, payload.state);
      if (!active) return;
      if (!res.ok) {
        setSyncing(false);
        setAuthError({ message: res.message, showStandaloneLink: false });
      }
    };

    window.__knowFightAuthCallback = (payload: NativeAuthPayload) => {
      void handleNativeAuth(payload);
    };

    const pending = consumeNativePendingAuth();
    if (pending) {
      void handleNativeAuth(pending);
    }

    return () => {
      active = false;
      delete window.__knowFightAuthCallback;
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    const res = await signInWithGooglePopup();
    if (!res.ok) {
      if (res.code !== 'redirecting') {
        setAuthError({ message: res.message, showStandaloneLink: res.showStandaloneLink });
      }
      return false;
    }
    return true;
  }, []);

  const signOut = useCallback(async () => {
    await signOutGoogle();
    guestSummariesRef.current = [];
    setRecentMatches([]);
    const fresh = createDefaultProfile(
      `guest-${Math.random().toString(36).slice(2, 8)}`,
      'Khách Võ Sĩ',
      '',
      catalog.characters[0]?.avatar || '',
      catalog,
      true,
    );
    profileRef.current = fresh;
    setProfile(fresh);
  }, [catalog]);

  const deleteAccount = useCallback(
    async (confirmation: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (confirmation.trim() !== 'DELETE') {
        return { ok: false, error: 'Please type DELETE to confirm.' };
      }

      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          await authedPost<{ ok: true }>('/api/player/delete-account', fbUser, { confirmation: 'DELETE' });
        } catch (err) {
          return {
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to delete cloud account.',
          };
        }
      }

      try {
        await signOutGoogle();
      } catch {
        // user may already be deleted server-side
      }

      try {
        window.localStorage.removeItem(GUEST_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }

      guestSummariesRef.current = [];
      prevAuthUidRef.current = null;
      setUser(null);
      setRecentMatches([]);
      setPendingTitleToasts([]);
      setLevelUpNotice(null);
      setAuthError(null);

      const fresh = createDefaultProfile(
        `guest-${Math.random().toString(36).slice(2, 8)}`,
        'Khách Võ Sĩ',
        '',
        catalog.characters[0]?.avatar || '',
        catalog,
        true,
      );
      profileRef.current = fresh;
      setProfile(fresh);
      return { ok: true };
    },
    [catalog],
  );

  const recordMatch = useCallback(
    async (summary: MatchSummary): Promise<MatchRewardBreakdown> => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const res = await authedPost<{ ok: true; profile: UserProfile; rewards: MatchRewardBreakdown }>(
            '/api/player/match-result',
            fbUser,
            { summary },
          );
          const next = normalizeProfile(
            { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
            catalog,
          );
          profileRef.current = next;
          setProfile(next);
          enqueueTitleUnlocks(res.rewards.newlyUnlockedTitleIds);
          return res.rewards;
        } catch (firstErr) {
          try {
            const res = await authedPost<{ ok: true; profile: UserProfile; rewards: MatchRewardBreakdown }>(
              '/api/player/match-result',
              fbUser,
              { summary },
              true,
            );
            const next = normalizeProfile(
              { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
              catalog,
            );
            profileRef.current = next;
            setProfile(next);
            enqueueTitleUnlocks(res.rewards.newlyUnlockedTitleIds);
            return res.rewards;
          } catch (retryErr) {
            console.warn('Cloud match-result save failed; falling back to local calculation:', firstErr, retryErr);
            const { profile: updated, rewards } = applyMatchResult(profileRef.current, summary, catalog);
            profileRef.current = updated;
            setProfile(updated);
            enqueueTitleUnlocks(rewards.newlyUnlockedTitleIds);
            return rewards;
          }
        }
      }

      // Guest mode (persisted offline in localStorage; queued for Gmail cloud link)
      guestSummariesRef.current.push(summary);
      const { profile: updated, rewards } = applyMatchResult(profileRef.current, summary, catalog);
      profileRef.current = updated;
      setProfile(updated);
      enqueueTitleUnlocks(rewards.newlyUnlockedTitleIds);
      setRecentMatches((prev) =>
        [
          {
            id: `session-${Date.now()}`,
            ...summary,
            ownerId: updated.uid,
            expGained: rewards.expGained,
            kcGained: rewards.kcGained,
            createdAt: Date.now(),
          },
          ...prev,
        ].slice(0, 20),
      );
      return rewards;
    },
    [catalog, enqueueTitleUnlocks],
  );

  const buyItem = useCallback(
    async (kind: 'char' | 'arena', itemId: string) => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const res = await authedPost<{
            ok: true;
            profile: UserProfile;
            price: number;
            newlyUnlockedTitleIds?: string[];
          }>('/api/player/unlock', fbUser, { kind, itemId });
          const nextProfile = normalizeProfile(
            { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
            catalog,
          );
          profileRef.current = nextProfile;
          setProfile(nextProfile);
          enqueueTitleUnlocks(res.newlyUnlockedTitleIds);
          return { ok: true as const, price: res.price, profile: nextProfile };
        } catch (err) {
          return { ok: false as const, error: err instanceof Error ? err.message : 'Không thể mở khóa.' };
        }
      }

      const res = unlockItem(profileRef.current, kind, itemId, catalog);
      if (!res.ok) return res;
      profileRef.current = res.profile;
      setProfile(res.profile);
      enqueueTitleUnlocks(res.newlyUnlockedTitleIds);
      return { ok: true as const, price: res.price, profile: res.profile };
    },
    [catalog, enqueueTitleUnlocks],
  );

  const applyClaimEffects = useCallback(
    (res: ClaimRewardResult) => {
      soundEngine.playMissionClaim();
      if (res.kcGained > 0) {
        window.setTimeout(() => soundEngine.playCoin(), 140);
      }
      if (res.levelsGained.length > 0) {
        window.setTimeout(() => triggerLevelUpBanner(res.levelAfter, res.levelUpKc, res.levelsGained), 260);
      }
      if (res.newlyUnlockedTitleIds.length > 0) {
        window.setTimeout(() => enqueueTitleUnlocks(res.newlyUnlockedTitleIds), 320);
      }
    },
    [enqueueTitleUnlocks, triggerLevelUpBanner],
  );

  const claimSingleReward = useCallback(
    async (target: ClaimTarget): Promise<ClaimRewardResult | { ok: false; error: string }> => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const res = await authedPost<ClaimRewardResult>('/api/player/claim', fbUser, { target });
          const next = normalizeProfile(
            { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
            catalog,
          );
          profileRef.current = next;
          setProfile(next);
          applyClaimEffects({ ...res, profile: next });
          return { ...res, profile: next };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Không thể nhận thưởng.' };
        }
      }

      const res = claimReward(profileRef.current, target, catalog);
      if (!res.ok) return res;
      profileRef.current = res.profile;
      setProfile(res.profile);
      applyClaimEffects(res);
      return res;
    },
    [catalog, applyClaimEffects],
  );

  const claimAllMissionRewards = useCallback(async (): Promise<ClaimRewardResult | { ok: false; error: string }> => {
    const fbUser = auth.currentUser;
    if (fbUser) {
      try {
        const res = await authedPost<ClaimRewardResult>('/api/player/claim-all', fbUser, {});
        const next = normalizeProfile(
          { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
          catalog,
        );
        profileRef.current = next;
        setProfile(next);
        applyClaimEffects({ ...res, profile: next });
        return { ...res, profile: next };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Không thể nhận tất cả phần thưởng.' };
      }
    }

    const res = claimAllRewards(profileRef.current, catalog);
    if (!res.ok) return res;
    profileRef.current = res.profile;
    setProfile(res.profile);
    applyClaimEffects(res);
    return res;
  }, [catalog, applyClaimEffects]);

  const equipTitle = useCallback(
    async (titleId: string | null): Promise<{ ok: true; profile: UserProfile } | { ok: false; error: string }> => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const res = await authedPost<{ ok: true; profile: UserProfile }>('/api/player/equip-title', fbUser, {
            titleId,
          });
          const next = normalizeProfile(
            { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
            catalog,
          );
          profileRef.current = next;
          setProfile(next);
          return { ok: true, profile: next };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : 'Không thể trang bị danh hiệu.' };
        }
      }

      const res = equipTitleLocal(profileRef.current, titleId);
      if (!res.ok) return res;
      profileRef.current = res.profile;
      setProfile(res.profile);
      return res;
    },
    [catalog],
  );

  const updateDisplayProfile = useCallback(async (name: string, avatar: string) => {
    const cleanName = sanitizeDisplayName(name, profileRef.current.displayName || 'Võ Sĩ Tri Thức');
    const cleanAvatar = avatar.slice(0, 512) || profileRef.current.avatar;
    const updatedAt = Date.now();
    setProfile((prev) => ({ ...prev, displayName: cleanName, avatar: cleanAvatar, updatedAt }));

    const fbUser = auth.currentUser;
    if (!fbUser) return;
    const playerRef = doc(db, 'players', fbUser.uid);
    try {
      await updateDoc(playerRef, {
        displayName: cleanName,
        avatar: cleanAvatar,
        updatedAt,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `players/${fbUser.uid}`);
    }
  }, []);

  const claimableSummary = useMemo(() => getClaimableSummary(profile), [profile]);

  return (
    <ProfileContext.Provider
      value={{
        profile,
        user,
        authReady,
        isGuest: !user,
        syncing,
        authError,
        clearAuthError: () => setAuthError(null),
        recentMatches,
        claimableSummary,
        pendingTitleToasts,
        dismissTitleToast,
        levelUpNotice,
        dismissLevelUpNotice: () => setLevelUpNotice(null),
        signInWithGoogle,
        signOut,
        deleteAccount,
        recordMatch,
        buyItem,
        claimSingleReward,
        claimAllMissionRewards,
        equipTitle,
        updateDisplayProfile,
        standaloneUrl: getStandaloneBrowserUrl(),
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
};

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used inside ProfileProvider');
  return ctx;
}
