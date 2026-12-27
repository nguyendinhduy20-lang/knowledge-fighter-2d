import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
  createDefaultProfile,
  normalizeProfile,
  unlockItem,
  type MatchRewardBreakdown,
  type MatchSummary,
  type UserProfile,
} from '@shared/economy';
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

interface ProfileContextValue {
  profile: UserProfile;
  user: User | null;
  authReady: boolean;
  isGuest: boolean;
  syncing: boolean;
  authError: { message: string; showStandaloneLink: boolean } | null;
  clearAuthError: () => void;
  recentMatches: StoredMatchRecord[];
  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  recordMatch: (summary: MatchSummary) => Promise<MatchRewardBreakdown>;
  buyItem: (
    kind: 'char' | 'arena',
    itemId: string,
  ) => Promise<{ ok: true; price: number; profile: UserProfile } | { ok: false; error: string }>;
  updateDisplayProfile: (name: string, avatar: string) => Promise<void>;
  standaloneUrl: string;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

async function authedPost<T>(url: string, user: User, body: unknown, forceRefresh = false): Promise<T> {
  const token = await user.getIdToken(forceRefresh);
  const fullUrl = url.startsWith('http') ? url : `${getApiBaseUrl()}${url}`;
  const res = await fetch(fullUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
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

  const profileRef = useRef(profile);
  profileRef.current = profile;
  const guestSummariesRef = useRef<MatchSummary[]>([]);
  const prevAuthUidRef = useRef<string | null>(null);

  // Persist Guest progress locally so Android APK & browser sessions keep EXP, KC, and unlocks offline
  useEffect(() => {
    if (!user && profile.isGuest) {
      persistGuestProfile(profile);
    }
  }, [profile, user]);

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
        // Server-authoritative bootstrap via Firebase Admin SDK (verifies ID token)
        const boot = await authedPost<{ ok: true; profile: UserProfile }>('/api/player/bootstrap', fbUser, {
          guestMatches: guestSummariesRef.current.slice(0, 3),
        });
        guestSummariesRef.current = [];
        setProfile(
          normalizeProfile({ ...boot.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false }, catalog),
        );
        if (isNewLogin) {
          soundEngine.playLoginSuccess();
        }

        const playerRef = doc(db, 'players', fbUser.uid);
        unsubProfile = onSnapshot(
          playerRef,
          (docSnap) => {
            if (!docSnap.exists()) return;
            setProfile(
              normalizeProfile(
                { ...(docSnap.data() as Partial<UserProfile>), uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
                catalog,
              ),
            );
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
  }, [catalog]);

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
      // On success, onAuthStateChanged fires automatically and clears syncing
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
    setProfile(
      createDefaultProfile(
        `guest-${Math.random().toString(36).slice(2, 8)}`,
        'Khách Võ Sĩ',
        '',
        catalog.characters[0]?.avatar || '',
        catalog,
        true,
      ),
    );
  }, [catalog]);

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
          return res.rewards;
        } catch (firstErr) {
          // Retry once with a force-refreshed Firebase ID token in case the token expired mid-match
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
            return res.rewards;
          } catch (retryErr) {
            console.warn('Cloud match-result save failed; falling back to local calculation:', firstErr, retryErr);
            const { profile: updated, rewards } = applyMatchResult(profileRef.current, summary);
            profileRef.current = updated;
            setProfile(updated);
            return rewards;
          }
        }
      }

      // Guest mode (in-session preview until user signs in with Google to save to cloud)
      guestSummariesRef.current.push(summary);
      const { profile: updated, rewards } = applyMatchResult(profileRef.current, summary);
      profileRef.current = updated;
      setProfile(updated);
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
    [catalog],
  );

  const buyItem = useCallback(
    async (kind: 'char' | 'arena', itemId: string) => {
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const res = await authedPost<{ ok: true; profile: UserProfile; price: number }>(
            '/api/player/unlock',
            fbUser,
            { kind, itemId },
          );
          const nextProfile = normalizeProfile(
            { ...res.profile, uid: fbUser.uid, email: fbUser.email || '', isGuest: false },
            catalog,
          );
          profileRef.current = nextProfile;
          setProfile(nextProfile);
          return { ok: true as const, price: res.price, profile: nextProfile };
        } catch (err) {
          return { ok: false as const, error: err instanceof Error ? err.message : 'Không thể mở khóa.' };
        }
      }

      const res = unlockItem(profileRef.current, kind, itemId, catalog);
      if (!res.ok) return res;
      profileRef.current = res.profile;
      setProfile(res.profile);
      return { ok: true as const, price: res.price, profile: res.profile };
    },
    [catalog],
  );

  const updateDisplayProfile = useCallback(async (name: string, avatar: string) => {
    const cleanName = name.trim().slice(0, 40) || profileRef.current.displayName;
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
        signInWithGoogle,
        signOut,
        recordMatch,
        buyItem,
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
