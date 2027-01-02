import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyMatchResult, type MatchRewardBreakdown, type MatchSummary } from '@shared/economy';
import type { FieldId } from '@shared/fields';
import type { QuickNavDestination } from '@shared/missionsConfig';
import type { MatchCancelledEvent, MatchFoundEvent, OnlineMatchEndEvent, OnlineQuestionEvent, RoomSnapshot, Side, UgcReportPayload } from '@shared/protocol';
import { toPublicRankBadge } from '@shared/ranking';
import type { Catalog } from '@shared/types';
import { assetLoader } from './engine/AssetLoader';
import { soundEngine } from './engine/SoundEngine';
import { ProfileProvider, useProfile } from './services/ProfileContext';
import { LanguageProvider, useLanguage } from './services/LanguageContext';
import { getOnlineSocket } from './services/OnlineClient';
import { exitNativeAndroidApp, getApiBaseUrl, requestNativeFullscreen } from './services/nativeAndroid';
import {
  installIOSSafariViewportSync,
  isAndroidBrowser,
  isIOSDevice,
  isIOSInAppBrowser,
  isIOSStandalonePWA,
  isStandaloneDisplayMode,
  supportsWebFullscreen,
  toggleWebFullscreen,
} from './services/iosSafari';
import { TopBar } from './components/TopBar';
import { ProfileModal } from './components/ProfileModal';
import { RankingLeaderboardModal } from './components/RankingLeaderboardModal';
import { TitleUnlockToast } from './components/TitleUnlockToast';
import { MissionsScreen } from './screens/MissionsScreen';
import { HomeScreen } from './screens/HomeScreen';
import { FieldSelectScreen } from './screens/FieldSelectScreen';
import { CharacterSelectScreen } from './screens/CharacterSelectScreen';
import { ArenaSelectScreen } from './screens/ArenaSelectScreen';
import { BattleScreen } from './screens/BattleScreen';
import { ResultScreen } from './screens/ResultScreen';
import { OnlineLobbyScreen } from './screens/OnlineLobbyScreen';
import { LoadingScreen } from './screens/LoadingScreen';
import { MainMenuScreen } from './screens/MainMenuScreen';
import { MobileAuthBridge } from './components/MobileAuthBridge';
import { WebAccountDeletePage } from './components/WebAccountDeletePage';

const BLOCKED_UIDS_STORAGE_KEY = 'kf_blocked_uids_v1';

function loadBlockedUids(): string[] {
  try {
    const raw = window.localStorage.getItem(BLOCKED_UIDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0))).slice(0, 200);
  } catch {
    return [];
  }
}

type OfflineScreen = 'main_menu' | 'home' | 'offline_field' | 'offline_char' | 'offline_arena' | 'offline_battle' | 'result';
type Screen = OfflineScreen | 'online';

const GameShell: React.FC<{ rawCatalog: Catalog }> = ({ rawCatalog }) => {
  const { profile, recordMatch } = useProfile();
  const { lang, t, localizeCatalog } = useLanguage();
  const catalog = useMemo(() => localizeCatalog(rawCatalog), [rawCatalog, localizeCatalog]);

  const [screen, setScreen] = useState<Screen>('main_menu');
  const [muted, setMuted] = useState(() => soundEngine.isMuted());
  const [showProfile, setShowProfile] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const [leaderboardModalTab, setLeaderboardModalTab] = useState<'leaderboard' | 'roadmap' | null>(null);

  // Offline selections (AI locks a random character as soon as Offline Character Select is entered)
  const [field, setField] = useState<FieldId>('vietnam');
  const [myCharId, setMyCharId] = useState<string>(() => catalog.characters.find((c) => c.field === 'vietnam')?.id || catalog.characters[0].id);
  const [aiCharId, setAiCharId] = useState<string>(() => {
    const fieldChars = catalog.characters.filter((c) => c.field === 'vietnam');
    const firstId = fieldChars[0]?.id;
    const others = fieldChars.filter((c) => c.id !== firstId);
    const pool = others.length ? others : fieldChars;
    return pool[Math.floor(Math.random() * pool.length)]?.id || catalog.characters[0].id;
  });
  const [arenaId, setArenaId] = useState<string>(() => catalog.arenas.find((a) => a.field === 'vietnam')?.id || catalog.arenas[0].id);

  // Result state
  const [resultData, setResultData] = useState<{ summary: MatchSummary; rewards: MatchRewardBreakdown } | null>(null);

  // Online state
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [mySlot, setMySlot] = useState<Side | null>(null);
  const [queued, setQueued] = useState(false);
  const [pendingMatch, setPendingMatch] = useState<MatchFoundEvent | null>(null);
  const [matchNotice, setMatchNotice] = useState<string | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [recoveredQuestion, setRecoveredQuestion] = useState<OnlineQuestionEvent | null>(null);
  const [blockedUids, setBlockedUids] = useState<string[]>(() => loadBlockedUids());
  const [moderationNotice, setModerationNotice] = useState<{ id: number; level: 'warn' | 'blocked'; message: string } | null>(null);
  const moderationTimerRef = useRef<number | null>(null);
  const lastFoundMatchIdRef = useRef<string | null>(null);

  const roomRef = useRef<RoomSnapshot | null>(room);
  roomRef.current = room;
  const mySlotRef = useRef<Side | null>(mySlot);
  mySlotRef.current = mySlot;
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const langRef = useRef(lang);
  langRef.current = lang;
  const handledOnlineMatchKeyRef = useRef<string | null>(null);

  const toggleMute = () => {
    soundEngine.unlock();
    setMuted(soundEngine.toggleMute());
  };

  const pickOfflineAiChar = useCallback(
    (f: FieldId, preferNotId?: string): string => {
      const fieldChars = catalog.characters.filter((c) => c.field === f);
      if (!fieldChars.length) return catalog.characters[0].id;
      const others = preferNotId ? fieldChars.filter((c) => c.id !== preferNotId) : fieldChars;
      const pool = others.length ? others : fieldChars;
      return pool[Math.floor(Math.random() * pool.length)].id;
    },
    [catalog],
  );

  // Sync default char/arena and lock AI fighter when changing offline field
  const selectOfflineField = (f: FieldId) => {
    soundEngine.playClick();
    setField(f);
    const firstChar = catalog.characters.find((c) => c.field === f && (c.free || profile.unlockedChars.includes(c.id))) || catalog.characters.find((c) => c.field === f);
    const firstArena = catalog.arenas.find((a) => a.field === f && (a.free || profile.unlockedArenas.includes(a.id))) || catalog.arenas.find((a) => a.field === f);
    if (firstChar) setMyCharId(firstChar.id);
    if (firstArena) setArenaId(firstArena.id);
    setAiCharId(pickOfflineAiChar(f, firstChar?.id));
  };

  const launchOfflineBattle = () => {
    soundEngine.unlock();
    soundEngine.playVersusReveal();
    // Keep the exact AI fighter that was locked upon entering Character Select (only fallback if missing/wrong field)
    const fieldChars = catalog.characters.filter((c) => c.field === field);
    const validLockedAi = fieldChars.some((c) => c.id === aiCharId);
    if (!validLockedAi) {
      setAiCharId(pickOfflineAiChar(field, myCharId));
    }
    setScreen('offline_battle');
  };

  const handleMatchFinished = useCallback(
    async (summary: MatchSummary) => {
      try {
        const rewards = await recordMatch(summary);
        setResultData({ summary, rewards });
      } catch (err) {
        console.warn('handleMatchFinished fallback:', err);
        const { rewards } = applyMatchResult(profileRef.current, summary);
        setResultData({ summary, rewards });
      }
      setScreen('result');
    },
    [recordMatch],
  );

  // Authoritative Online match completion handler (lives in App so BattleScreen unmounting can NEVER drop match:end!)
  const finalizeOnlineMatch = useCallback(
    (snap: RoomSnapshot, slot: Side, ev: OnlineMatchEndEvent) => {
      const matchKey = `${snap.code}:${ev.matchSeq}`;
      if (handledOnlineMatchKeyRef.current === matchKey) return;
      handledOnlineMatchKeyRef.current = matchKey;

      soundEngine.stopBGM();
      const me = slot === 'p1' ? ev.p1 : ev.p2;
      const opp = slot === 'p1' ? ev.p2 : ev.p1;
      const won = ev.winner === slot;
      soundEngine.playVictory(won);

      const fallbackChar = catalog.characters.find((c) => c.field === snap.field)?.id || catalog.characters[0].id;
      const fallbackArena = catalog.arenas.find((a) => a.field === snap.field)?.id || catalog.arenas[0].id;
      const p1CharId = snap.members.p1.charId || ev.p1.charId || fallbackChar;
      const p2CharId = snap.members.p2?.charId || ev.p2.charId || fallbackChar;
      const oppMember = slot === 'p1' ? snap.members.p2 : snap.members.p1;

      void handleMatchFinished({
        field: snap.field,
        mode: 'online',
        won,
        answered: me.answered,
        correct: me.correct,
        maxCombo: me.maxCombo,
        perfectHits: me.perfectHits,
        ultimatesUsed: me.ultimatesUsed,
        roundsWon: me.roundsWon,
        roundsLost: opp.roundsWon,
        charId: slot === 'p1' ? p1CharId : p2CharId,
        opponentCharId: slot === 'p1' ? p2CharId : p1CharId,
        arenaId: snap.arenaId || fallbackArena,
        opponentName: oppMember?.name || (langRef.current === 'en' ? 'Opponent' : 'Đối thủ'),
        durationSec: ev.durationSec,
        endReason: ev.reason,
        selfForfeit: ev.reason === 'forfeit' && !won,
        totalMatchTurns: ev.totalMatchTurns ?? (ev.p1.answered + ev.p2.answered),
        isPrivateRoom: ev.isPrivateRoom ?? snap.isPrivateRoom ?? false,
        isRankedMatch: ev.isRankedMatch ?? snap.isRankedMatch ?? false,
        rankPerf: ev.rankPerf?.[slot],
        rankProof: ev.rankProofs?.[slot],
        opponentUid: oppMember?.uid,
        criticalHits: me.critHits ?? 0,
        counterHits: me.counterHits ?? 0,
        armorBreaks: me.armorBreaks ?? 0,
        defenseOrHealTriggers: me.defenseOrHealTriggers ?? 0,
        comboX3Triggers: me.comboX3Triggers ?? 0,
        minHpPct: typeof me.minHpPct === 'number' ? me.minHpPct : undefined,
        finalHpPct: me.maxHp > 0 ? Math.max(0, Math.min(1, me.hp / me.maxHp)) : 0,
        koUnder1Sec: Boolean(me.koUnder1Sec),
        maxWrongStreak: me.maxWrongStreak ?? 0,
      });
    },
    [catalog, handleMatchFinished],
  );

  // Stable Socket.IO lifecycle with automatic seamless room:rejoin & race-free match:end handling
  const onlineActive = screen === 'online' || Boolean(room);
  useEffect(() => {
    if (!onlineActive) return;
    const socket = getOnlineSocket();

    const onUpdate = (snap: RoomSnapshot) => {
      const prevPhase = roomRef.current?.phase;
      roomRef.current = snap;
      setRoom(snap);
      if (prevPhase !== 'countdown' && snap.phase === 'countdown') {
        soundEngine.playVersusReveal();
      }
      if (snap.phase === 'result' && snap.lastMatchResult && mySlotRef.current) {
        finalizeOnlineMatch(snap, mySlotRef.current, snap.lastMatchResult);
      }
    };
    const onMatchFound = (ev: MatchFoundEvent) => {
      setQueued(false);
      setOnlineError(null);
      setMatchNotice(null);
      setPendingMatch(ev);
      if (lastFoundMatchIdRef.current !== ev.matchId) {
        lastFoundMatchIdRef.current = ev.matchId;
        soundEngine.playMatchFound();
      }
    };
    const onMatchFoundUpdate = (ev: { matchId: string; myAccepted: boolean; opponentAccepted: boolean }) => {
      setPendingMatch((prev) =>
        prev && prev.matchId === ev.matchId
          ? { ...prev, myAccepted: ev.myAccepted, opponentAccepted: ev.opponentAccepted }
          : prev,
      );
    };
    const onMatchCancelled = (ev: MatchCancelledEvent) => {
      setPendingMatch((prev) => (prev && prev.matchId !== ev.matchId ? prev : null));
      setQueued(false);
      soundEngine.playBack();
      const isEnLang = langRef.current === 'en';
      if (ev.reason === 'self_declined') {
        setMatchNotice(
          isEnLang
            ? 'You declined the match — returned to the Ranked Arena lobby.'
            : 'Bạn đã từ chối ghép trận — đã quay về màn hình Đấu Xếp Hạng.',
        );
      } else if (ev.reason === 'opponent_declined') {
        setMatchNotice(
          isEnLang
            ? 'Opponent declined the match — returned to the Ranked Arena lobby.'
            : 'Đối thủ đã từ chối ghép trận — đã quay về màn hình Đấu Xếp Hạng.',
        );
      } else if (ev.reason === 'timeout') {
        setMatchNotice(
          isEnLang
            ? '10-second match confirmation expired — returned to the Ranked Arena lobby.'
            : 'Hết thời gian 10 giây xác nhận ghép trận — đã quay về màn hình Đấu Xếp Hạng.',
        );
      } else {
        setMatchNotice(
          isEnLang
            ? 'Opponent disconnected — returned to the Ranked Arena lobby.'
            : 'Đối thủ đã ngắt kết nối — đã quay về màn hình Đấu Xếp Hạng.',
        );
      }
    };
    const onMatched = ({ room: snap, slot }: { room: RoomSnapshot; slot: Side }) => {
      setQueued(false);
      setPendingMatch(null);
      setMatchNotice(null);
      setOnlineError(null);
      setRecoveredQuestion(null);
      roomRef.current = snap;
      mySlotRef.current = slot;
      setRoom(snap);
      setMySlot(slot);
      soundEngine.playSelect();
    };
    const onMatchEnd = (ev: OnlineMatchEndEvent) => {
      const activeRoom = roomRef.current;
      const activeSlot = mySlotRef.current;
      if (activeRoom && activeSlot) {
        finalizeOnlineMatch(activeRoom, activeSlot, ev);
      }
    };
    const onChat = (msg: RoomSnapshot['chat'][number]) => {
      setRoom((prev) => (prev ? { ...prev, chat: [...prev.chat.slice(-49), msg] } : prev));
    };
    const onModerationNotice = (payload: { level: 'warn' | 'blocked'; message: string }) => {
      if (payload.level === 'blocked') soundEngine.playLocked();
      setModerationNotice({ id: Date.now(), level: payload.level, message: payload.message });
      if (moderationTimerRef.current) window.clearTimeout(moderationTimerRef.current);
      moderationTimerRef.current = window.setTimeout(() => setModerationNotice(null), 6500);
    };
    const onErr = (msg: string) => setOnlineError(msg);

    const onDisconnect = () => {
      setPendingMatch(null);
      if (roomRef.current) {
        setReconnecting(true);
      }
    };

    const onConnect = () => {
      const activeRoom = roomRef.current;
      if (!activeRoom) {
        setReconnecting(false);
        return;
      }
      socket.emit('room:rejoin', { code: activeRoom.code, uid: profileRef.current.uid, lang: langRef.current }, (res) => {
        setReconnecting(false);
        if (res.ok) {
          roomRef.current = res.room;
          mySlotRef.current = res.slot;
          setRoom(res.room);
          setMySlot(res.slot);
          setOnlineError(null);
          if (res.room.phase === 'result' && res.room.lastMatchResult) {
            finalizeOnlineMatch(res.room, res.slot, res.room.lastMatchResult);
          } else if (res.activeQuestion) {
            setRecoveredQuestion({ ...res.activeQuestion });
          }
        } else {
          setOnlineError(res.error);
        }
      });
    };

    const onResumeForeground = () => {
      if (document.visibilityState === 'visible') {
        soundEngine.handleAppResume();
        if (!socket.connected) {
          socket.connect();
        }
      }
    };

    socket.on('room:update', onUpdate);
    socket.on('match:found', onMatchFound);
    socket.on('match:found_update', onMatchFoundUpdate);
    socket.on('match:cancelled', onMatchCancelled);
    socket.on('room:matched', onMatched);
    socket.on('match:end', onMatchEnd);
    socket.on('room:chat', onChat);
    socket.on('room:moderation_notice', onModerationNotice);
    socket.on('room:error', onErr);
    socket.on('disconnect', onDisconnect);
    socket.on('connect', onConnect);
    document.addEventListener('visibilitychange', onResumeForeground, { passive: true });
    window.addEventListener('pageshow', onResumeForeground, { passive: true });

    return () => {
      socket.off('room:update', onUpdate);
      socket.off('match:found', onMatchFound);
      socket.off('match:found_update', onMatchFoundUpdate);
      socket.off('match:cancelled', onMatchCancelled);
      socket.off('room:matched', onMatched);
      socket.off('match:end', onMatchEnd);
      socket.off('room:chat', onChat);
      socket.off('room:moderation_notice', onModerationNotice);
      socket.off('room:error', onErr);
      socket.off('disconnect', onDisconnect);
      socket.off('connect', onConnect);
      document.removeEventListener('visibilitychange', onResumeForeground);
      window.removeEventListener('pageshow', onResumeForeground);
    };
  }, [onlineActive, finalizeOnlineMatch]);

  // Persist blocked player UIDs locally and sync them to the active online room
  useEffect(() => {
    try {
      window.localStorage.setItem(BLOCKED_UIDS_STORAGE_KEY, JSON.stringify(blockedUids));
    } catch {
      // ignore storage quota errors
    }
  }, [blockedUids]);

  useEffect(() => {
    if (!room?.code || blockedUids.length === 0) return;
    const socket = getOnlineSocket();
    for (const uid of blockedUids) {
      socket.emit('room:block_user', { targetUid: uid, blocked: true });
    }
  }, [room?.code, blockedUids]);

  const handleToggleBlockUser = useCallback((targetUid: string, blocked: boolean) => {
    const cleanUid = targetUid.trim();
    if (!cleanUid) return;
    setBlockedUids((prev) => {
      const next = blocked ? Array.from(new Set([...prev, cleanUid])).slice(-200) : prev.filter((id) => id !== cleanUid);
      return next;
    });
    if (roomRef.current) {
      getOnlineSocket().emit('room:block_user', { targetUid: cleanUid, blocked });
    }
  }, []);

  const handleReportUser = useCallback(
    async (payload: UgcReportPayload): Promise<{ ok: true; reportId: string } | { ok: false; error: string }> => {
      const socket = getOnlineSocket();
      if (roomRef.current && socket.connected) {
        return new Promise((resolve) => {
          let settled = false;
          const timer = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve({ ok: false, error: langRef.current === 'en' ? 'Report request timed out.' : 'Yêu cầu báo cáo quá thời gian chờ.' });
            }
          }, 8000);
          socket.emit('room:report_user', payload, (res) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            resolve(res);
          });
        });
      }
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/ugc/report`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            reporterUid: profileRef.current.uid,
            reporterName: profileRef.current.displayName,
            roomCode: roomRef.current?.code,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok) return { ok: true, reportId: String(data.reportId || 'rep') };
        return { ok: false, error: data?.error || `HTTP ${res.status}` };
      } catch {
        return { ok: false, error: langRef.current === 'en' ? 'Could not submit report.' : 'Không thể gửi báo cáo lúc này.' };
      }
    },
    [],
  );

  // Safety belt: if RoomSnapshot enters phase === 'result' via any path (including Quick Match / rejoin), ensure ResultScreen opens
  useEffect(() => {
    if (room?.phase === 'result' && room.lastMatchResult && mySlot) {
      finalizeOnlineMatch(room, mySlot, room.lastMatchResult);
    }
  }, [room, mySlot, finalizeOnlineMatch]);

  const buildOnlineProfilePayload = () => ({
    uid: profile.uid,
    name: profile.displayName,
    avatar: profile.avatar,
    level: profile.level,
    lang,
    isGuest: Boolean(profile.isGuest),
    equippedTitleId: profile.equippedTitleId,
    rankBadge: profile.isGuest ? null : toPublicRankBadge(profile.ranking),
    unlockedChars: profile.unlockedChars,
    unlockedArenas: profile.unlockedArenas,
  });

  const syncOnlineUnlocks = (unlockedChars?: string[], unlockedArenas?: string[]) => {
    if (!roomRef.current) return;
    getOnlineSocket().emit('room:sync_unlocks', {
      unlockedChars: unlockedChars ?? profileRef.current.unlockedChars,
      unlockedArenas: unlockedArenas ?? profileRef.current.unlockedArenas,
      equippedTitleId: profileRef.current.equippedTitleId,
      lang: langRef.current,
      rankBadge: profileRef.current.isGuest ? null : toPublicRankBadge(profileRef.current.ranking),
    });
  };

  // Sync unlock, equipped title & rank badge changes to active online room automatically
  useEffect(() => {
    if (!room) return;
    getOnlineSocket().emit('room:sync_unlocks', {
      unlockedChars: profile.unlockedChars,
      unlockedArenas: profile.unlockedArenas,
      equippedTitleId: profile.equippedTitleId,
      lang,
      rankBadge: profile.isGuest ? null : toPublicRankBadge(profile.ranking),
    });
  }, [
    profile.unlockedChars,
    profile.unlockedArenas,
    profile.equippedTitleId,
    profile.isGuest,
    profile.ranking?.masteredCount,
    profile.ranking?.winsInTitle,
    profile.ranking?.kpBuffer,
    lang,
    room?.code,
  ]);

  // Sync live language changes to active Online room immediately
  useEffect(() => {
    if (!room) return;
    getOnlineSocket().emit('room:set_lang', lang);
  }, [lang, room?.code]);

  const leaveOnlineRoom = useCallback(() => {
    const socket = getOnlineSocket();
    socket.emit('room:leave');
    roomRef.current = null;
    mySlotRef.current = null;
    handledOnlineMatchKeyRef.current = null;
    setRoom(null);
    setMySlot(null);
    setQueued(false);
    setPendingMatch(null);
    setMatchNotice(null);
    setOnlineError(null);
    setModerationNotice(null);
    setReconnecting(false);
    setRecoveredQuestion(null);
  }, []);

  const handleAccountDeleted = useCallback(() => {
    if (roomRef.current || queued) {
      leaveOnlineRoom();
    }
    setShowProfile(false);
    setShowMissions(false);
    setLeaderboardModalTab(null);
    setResultData(null);
    soundEngine.startLobbyBGM();
    setScreen('main_menu');
  }, [leaveOnlineRoom, queued]);

  // Determine whether we are currently inside full-screen Battle mode (no TopBar!)
  const isBattleActive =
    screen === 'offline_battle' ||
    (screen === 'online' && room && (room.phase === 'countdown' || room.phase === 'fighting'));

  // Play Lobby BGM across all non-battle screens; BattleScreen manages per-field battle BGM
  useEffect(() => {
    if (!isBattleActive) {
      soundEngine.startLobbyBGM();
    }
  }, [isBattleActive]);

  const renderOnlineStage = () => {
    if (!room || !mySlot || room.phase === 'waiting') {
      return (
        <OnlineLobbyScreen
          room={room}
          mySlot={mySlot}
          queued={queued}
          pendingMatch={pendingMatch}
          matchNotice={matchNotice}
          onDismissMatchNotice={() => setMatchNotice(null)}
          error={onlineError}
          blockedUids={blockedUids}
          moderationNotice={moderationNotice}
          onDismissModerationNotice={() => setModerationNotice(null)}
          onToggleBlockUser={handleToggleBlockUser}
          onReportUser={handleReportUser}
          onQuickMatch={() => {
            soundEngine.unlock();
            setOnlineError(null);
            setMatchNotice(null);
            getOnlineSocket().emit('room:quick_match', { profile: buildOnlineProfilePayload() }, (res) => {
              if (!res.ok) return setOnlineError(res.error);
              if (res.status === 'queued') {
                setQueued(true);
              } else if (res.status === 'match_found' && res.proposal) {
                setQueued(false);
                setPendingMatch(res.proposal);
                if (lastFoundMatchIdRef.current !== res.proposal.matchId) {
                  lastFoundMatchIdRef.current = res.proposal.matchId;
                  soundEngine.playMatchFound();
                }
              } else if (res.room && res.slot) {
                roomRef.current = res.room;
                mySlotRef.current = res.slot;
                handledOnlineMatchKeyRef.current = null;
                setRoom(res.room);
                setMySlot(res.slot);
                setQueued(false);
                setPendingMatch(null);
              }
            });
          }}
          onAcceptMatch={(matchId) => {
            soundEngine.unlock();
            soundEngine.playSelect();
            getOnlineSocket().emit('match:accept', { matchId });
            setPendingMatch((prev) => (prev && prev.matchId === matchId ? { ...prev, myAccepted: true } : prev));
          }}
          onDeclineMatch={(matchId) => {
            soundEngine.playBack();
            getOnlineSocket().emit('match:decline', { matchId });
          }}
          onCancelQueue={() => {
            getOnlineSocket().emit('room:cancel_queue');
            setQueued(false);
            setPendingMatch(null);
          }}
          onSwitchToOffline={() => {
            getOnlineSocket().emit('room:cancel_queue');
            setQueued(false);
            setPendingMatch(null);
            setMatchNotice(null);
            setOnlineError(null);
            selectOfflineField(field);
            setScreen('offline_field');
          }}
          onOpenLeaderboard={(tab) => {
            soundEngine.playPopupOpen();
            setLeaderboardModalTab(tab ?? 'leaderboard');
          }}
          onCreateRoom={() => {
            soundEngine.unlock();
            setOnlineError(null);
            getOnlineSocket().emit('room:create', { profile: buildOnlineProfilePayload() }, (res) => {
              if (!res.ok) return setOnlineError(res.error);
              roomRef.current = res.room;
              mySlotRef.current = res.slot;
              handledOnlineMatchKeyRef.current = null;
              setRoom(res.room);
              setMySlot(res.slot);
            });
          }}
          onJoinRoom={(code) => {
            soundEngine.unlock();
            setOnlineError(null);
            getOnlineSocket().emit('room:join', { code, profile: buildOnlineProfilePayload() }, (res) => {
              if (!res.ok) return setOnlineError(res.error);
              roomRef.current = res.room;
              mySlotRef.current = res.slot;
              handledOnlineMatchKeyRef.current = null;
              setRoom(res.room);
              setMySlot(res.slot);
            });
          }}
          onSendChat={(text) => getOnlineSocket().emit('room:chat', text)}
          onToggleReady={(ready) => getOnlineSocket().emit('room:ready', ready)}
          onLeaveRoom={leaveOnlineRoom}
        />
      );
    }

    if (room.phase === 'select_field') {
      const isHost = mySlot === room.hostSlot;
      return (
        <FieldSelectScreen
          catalog={catalog}
          selectedField={room.field}
          mode="online"
          canSelect={isHost}
          hostName={room.members.p1.name}
          onSelect={(f) => getOnlineSocket().emit('room:select_field', f)}
          onConfirm={() => getOnlineSocket().emit('room:confirm_field')}
        />
      );
    }

    if (room.phase === 'select_char') {
      const meMember = mySlot === 'p1' ? room.members.p1 : room.members.p2;
      const oppMember = mySlot === 'p1' ? room.members.p2 : room.members.p1;
      const fallbackChar = catalog.characters.find((c) => c.field === room.field)?.id || catalog.characters[0].id;
      return (
        <CharacterSelectScreen
          catalog={catalog}
          field={room.field}
          selectedCharId={meMember?.charId || fallbackChar}
          mode="online"
          confirmed={Boolean(meMember?.charConfirmed)}
          opponentInfo={
            oppMember
              ? { name: oppMember.name, charId: oppMember.charId, confirmed: oppMember.charConfirmed }
              : null
          }
          onSelect={(cid) => getOnlineSocket().emit('room:select_char', { charId: cid })}
          onConfirm={(cid) =>
            getOnlineSocket().emit('room:select_char', {
              charId: cid || meMember?.charId || fallbackChar,
              confirmed: true,
            })
          }
          onUnlocked={syncOnlineUnlocks}
        />
      );
    }

    if (room.phase === 'select_arena') {
      const isHost = mySlot === room.hostSlot;
      const fallbackArena = room.unionArenas[0] || catalog.arenas.find((a) => a.field === room.field)?.id || catalog.arenas[0].id;
      return (
        <ArenaSelectScreen
          catalog={catalog}
          field={room.field}
          selectedArenaId={room.arenaId || fallbackArena}
          mode="online"
          canSelect={isHost}
          unionArenas={room.unionArenas}
          p1UnlockedArenas={room.members.p1.unlockedArenas}
          p2UnlockedArenas={room.members.p2?.unlockedArenas || []}
          onSelect={(aid) => getOnlineSocket().emit('room:select_arena', { arenaId: aid, confirmed: false })}
          onConfirm={(aid) =>
            getOnlineSocket().emit('room:select_arena', {
              arenaId: aid || room.arenaId || fallbackArena,
              confirmed: true,
            })
          }
          onUnlocked={syncOnlineUnlocks}
        />
      );
    }

    if (room.phase === 'countdown' || room.phase === 'fighting') {
      const p1Char = catalog.characters.find((c) => c.id === room.members.p1.charId) || catalog.characters[0];
      const p2Char = catalog.characters.find((c) => c.id === room.members.p2?.charId) || catalog.characters[1];
      const arena = catalog.arenas.find((a) => a.id === room.arenaId) || catalog.arenas[0];
      const oppMember = mySlot === 'p1' ? room.members.p2 : room.members.p1;
      return (
        <BattleScreen
          mode="online"
          mySlot={mySlot}
          field={room.field}
          arena={arena}
          p1Char={p1Char}
          p2Char={p2Char}
          p1Name={room.members.p1.name}
          p2Name={room.members.p2?.name || t('Đối thủ', 'Opponent')}
          p1TitleId={room.members.p1.equippedTitleId}
          p2TitleId={room.members.p2?.equippedTitleId}
          muted={muted}
          syncedFighters={room.fighters}
          syncedRound={room.round}
          syncedRoundTimeLeft={room.roundTimeLeft}
          recoveredQuestion={recoveredQuestion}
          reconnecting={reconnecting}
          opponentDisconnected={Boolean(oppMember && !oppMember.connected)}
          onToggleMute={toggleMute}
          onFinish={handleMatchFinished}
          onForfeit={() => {
            leaveOnlineRoom();
            setScreen('home');
          }}
        />
      );
    }

    if (room.phase === 'result') {
      return (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 bg-[#151B2E] comic-halftone p-6">
          <div className="w-16 h-16 rounded-2xl bg-[#FFE600] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] flex items-center justify-center font-comic-title text-3xl text-[#0B0E18] animate-bounce">
            🏆
          </div>
          <div className="px-6 py-2 bg-[#0B0E18] border-[3px] border-[#FFE600] comic-skew font-comic-title text-sm sm:text-base tracking-widest text-[#FFE600] uppercase">
            <span>{t('ĐANG TỔNG KẾT KẾT QUẢ TRẬN ĐẤU...', 'FINALIZING MATCH RESULTS...')}</span>
          </div>
          {room.lastMatchResult && mySlot && (
            <button
              onClick={() => {
                handledOnlineMatchKeyRef.current = null;
                finalizeOnlineMatch(room, mySlot, room.lastMatchResult!);
              }}
              className="comic-skew-btn px-6 py-2 bg-[#00E5FF] text-[#0B0E18] font-black text-xs uppercase cursor-pointer"
            >
              <span>{t('XEM BẢNG KẾT QUẢ NGAY →', 'VIEW MATCH RESULTS →')}</span>
            </button>
          )}
        </div>
      );
    }

    return null;
  };

  const handleQuickMissionNav = (dest: QuickNavDestination) => {
    setShowMissions(false);
    if (dest === 'online') {
      setScreen('online');
    } else if (dest === 'char_shop') {
      selectOfflineField(field);
      setScreen('offline_char');
    } else {
      selectOfflineField(field);
      setScreen('offline_field');
    }
  };

  const [exitToast, setExitToast] = useState(false);
  const lastBackRef = useRef(0);

  const handleBack = useCallback(() => {
    soundEngine.playBack();
    if (screen === 'home') setScreen('main_menu');
    else if (screen === 'offline_field') setScreen('home');
    else if (screen === 'offline_char') setScreen('offline_field');
    else if (screen === 'offline_arena') setScreen('offline_char');
    else if (screen === 'online') {
      leaveOnlineRoom();
      setScreen('home');
    } else if (screen === 'result') {
      if (room) leaveOnlineRoom();
      setScreen('home');
    }
  }, [screen, room, leaveOnlineRoom]);

  // Lock landscape on mobile web + re-assert immersive fullscreen on Android APK upon first tap
  useEffect(() => {
    const onFirstTouch = () => {
      requestNativeFullscreen();
      try {
        const ori = window.screen?.orientation as { lock?: (mode: string) => Promise<void> } | undefined;
        ori?.lock?.('landscape')?.catch?.(() => {});
      } catch {
        // ignore unsupported browsers
      }
    };
    window.addEventListener('pointerdown', onFirstTouch, { passive: true });
    return () => window.removeEventListener('pointerdown', onFirstTouch);
  }, []);

  // Android hardware / gesture Back button handler exposed to MainActivity.java
  useEffect(() => {
    window.__knowFightBack = () => {
      if (leaderboardModalTab) {
        soundEngine.playBack();
        setLeaderboardModalTab(null);
        return true;
      }
      if (showProfile) {
        soundEngine.playBack();
        setShowProfile(false);
        return true;
      }
      if (showMissions) {
        soundEngine.playBack();
        setShowMissions(false);
        return true;
      }
      if (isBattleActive) {
        const pauseBtn = document.querySelector('[data-testid="btn-battle-pause"]') as HTMLButtonElement | null;
        if (pauseBtn) {
          pauseBtn.click();
          return true;
        }
      }
      if (screen !== 'main_menu') {
        handleBack();
        return true;
      }
      const now = Date.now();
      if (now - lastBackRef.current < 2000) {
        exitNativeAndroidApp();
        return false;
      }
      lastBackRef.current = now;
      setExitToast(true);
      window.setTimeout(() => setExitToast(false), 1800);
      return true;
    };
    return () => {
      delete window.__knowFightBack;
    };
  }, [leaderboardModalTab, showProfile, showMissions, isBattleActive, screen, handleBack]);

  const topTitle =
    screen === 'offline_field'
      ? t('Đấu Với Máy • Bước 1/3: Chọn Lĩnh Vực', 'VS AI • Step 1/3: Choose Field')
      : screen === 'offline_char'
        ? t('Đấu Với Máy • Bước 2/3: Chọn Võ Sĩ', 'VS AI • Step 2/3: Choose Fighter')
        : screen === 'offline_arena'
          ? t('Đấu Với Máy • Bước 3/3: Chọn Sàn Đấu', 'VS AI • Step 3/3: Choose Arena')
          : screen === 'online'
            ? room
              ? t(`Phòng Online ${room.code}`, `Online Room ${room.code}`)
              : t('Đấu Trực Tuyến 1vs1', 'Online PvP 1vs1')
            : screen === 'result'
              ? t('Kết Quả Trận Đấu', 'Match Results')
              : undefined;

  return (
    <div className="stage-viewport">
      <div className="stage-19-9 flex flex-col">
        {!isBattleActive && screen !== 'main_menu' && !showMissions && (
          <TopBar
            title={topTitle}
            onBack={handleBack}
            onOpenProfile={() => {
              soundEngine.playPopupOpen();
              setShowProfile(true);
            }}
            onOpenMissions={() => {
              soundEngine.playPopupOpen();
              setShowMissions(true);
            }}
            muted={muted}
            onToggleMute={toggleMute}
          />
        )}

        {!isBattleActive && screen === 'online' && reconnecting && !showMissions && (
          <div className="relative z-40 px-4 py-1 bg-amber-500/20 border-b border-amber-400/70 text-center text-xs font-extrabold text-amber-200 animate-pulse">
            🔄 {t(`Đang tự động kết nối lại phòng đấu ${room?.code}...`, `Reconnecting to room ${room?.code}...`)}
          </div>
        )}

        {screen === 'main_menu' && (
          <MainMenuScreen
            onEnterGame={() => setScreen('home')}
            onSyncMutedState={(m) => setMuted(m)}
          />
        )}

        {screen === 'home' && (
          <HomeScreen
            catalog={catalog}
            onStartOffline={() => {
              soundEngine.unlock();
              soundEngine.playSelect();
              selectOfflineField(field);
              setScreen('offline_field');
            }}
            onStartOnline={() => {
              soundEngine.unlock();
              soundEngine.playSelect();
              setScreen('online');
            }}
            onOpenMissions={() => {
              soundEngine.playPopupOpen();
              setShowMissions(true);
            }}
            onOpenProfile={() => {
              soundEngine.playPopupOpen();
              setShowProfile(true);
            }}
          />
        )}

        {screen === 'offline_field' && (
          <FieldSelectScreen
            catalog={catalog}
            selectedField={field}
            mode="offline"
            onSelect={selectOfflineField}
            onConfirm={() => {
              soundEngine.playSelect();
              setAiCharId(pickOfflineAiChar(field, myCharId));
              setScreen('offline_char');
            }}
          />
        )}

        {screen === 'offline_char' && (
          <CharacterSelectScreen
            catalog={catalog}
            field={field}
            selectedCharId={myCharId}
            mode="offline"
            opponentInfo={{
              name: t('AI Đấu Sĩ', 'AI Fighter'),
              charId: aiCharId,
              confirmed: true,
            }}
            onSelect={(cid) => setMyCharId(cid)}
            onConfirm={(cid) => {
              setMyCharId(cid);
              soundEngine.playSelect();
              setScreen('offline_arena');
            }}
          />
        )}

        {screen === 'offline_arena' && (
          <ArenaSelectScreen
            catalog={catalog}
            field={field}
            selectedArenaId={arenaId}
            mode="offline"
            onSelect={(aid) => setArenaId(aid)}
            onConfirm={(aid) => {
              setArenaId(aid);
              launchOfflineBattle();
            }}
          />
        )}

        {screen === 'offline_battle' && (
          <BattleScreen
            mode="offline"
            mySlot="p1"
            field={field}
            arena={catalog.arenas.find((a) => a.id === arenaId) || catalog.arenas[0]}
            p1Char={catalog.characters.find((c) => c.id === myCharId) || catalog.characters[0]}
            p2Char={catalog.characters.find((c) => c.id === aiCharId) || catalog.characters[1]}
            p1Name={profile.displayName}
            p2Name={t('AI Đấu Sĩ', 'AI Fighter')}
            p1TitleId={profile.equippedTitleId}
            p2TitleId={null}
            muted={muted}
            onToggleMute={toggleMute}
            onFinish={handleMatchFinished}
            onForfeit={() => setScreen('home')}
          />
        )}

        {screen === 'online' && renderOnlineStage()}

        {screen === 'result' && resultData && (
          <ResultScreen
            catalog={catalog}
            summary={resultData.summary}
            rewards={resultData.rewards}
            onRematch={() => {
              soundEngine.playSelect();
              if (resultData.summary.mode === 'online' && room) {
                getOnlineSocket().emit('room:rematch');
                setScreen('online');
              } else {
                launchOfflineBattle();
              }
            }}
            onChangeArena={() => {
              soundEngine.playClick();
              setScreen('offline_arena');
            }}
            onHome={() => {
              soundEngine.playBack();
              if (room) leaveOnlineRoom();
              setScreen('home');
            }}
            onOpenMissions={() => {
              soundEngine.playPopupOpen();
              setShowMissions(true);
            }}
            onOpenLeaderboard={(tab) => {
              soundEngine.playPopupOpen();
              setLeaderboardModalTab(tab ?? 'leaderboard');
            }}
          />
        )}

        {showProfile && (
          <ProfileModal
            catalog={catalog}
            onClose={() => setShowProfile(false)}
            onOpenMissions={() => {
              setShowProfile(false);
              setShowMissions(true);
            }}
            onOpenLeaderboard={(tab) => {
              setShowProfile(false);
              setLeaderboardModalTab(tab ?? 'leaderboard');
            }}
            onAccountDeleted={handleAccountDeleted}
          />
        )}

        {leaderboardModalTab && (
          <RankingLeaderboardModal
            initialTab={leaderboardModalTab}
            onClose={() => setLeaderboardModalTab(null)}
          />
        )}

        {showMissions && (
          <div className="absolute inset-0 z-50 flex flex-col">
            <MissionsScreen
              onBack={() => setShowMissions(false)}
              onQuickNavigate={handleQuickMissionNav}
            />
          </div>
        )}

        <TitleUnlockToast />

        {exitToast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-xl bg-[#0B0E18] border-[3px] border-[#FFE600] shadow-[4px_4px_0_#0B0E18] text-xs font-black text-[#FFE600] uppercase">
            {t('Bấm Quay lại lần nữa để thoát game', 'Press Back again to exit game')}
          </div>
        )}
      </div>
    </div>
  );
};

const RotateDeviceOverlay: React.FC = () => {
  const { t } = useLanguage();
  const isIOS = isIOSDevice();
  const isAndroid = isAndroidBrowser();
  const isInApp = isIOSInAppBrowser();
  const isStandalone = isIOSStandalonePWA() || isStandaloneDisplayMode();
  const canFs = isAndroid && !isStandalone && supportsWebFullscreen();

  return (
    <div
      data-testid="rotate-device-overlay"
      className="rotate-device-overlay fixed inset-0 z-[80] flex-col items-center justify-center gap-4 p-6 text-center bg-[#0B0E18]/96 comic-halftone"
    >
      <div className="w-20 h-20 rounded-2xl bg-[#FFE600] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] flex items-center justify-center anim-rotate-phone">
        <span className="text-4xl leading-none">📱</span>
      </div>
      <div className="px-5 py-1.5 bg-[#00E5FF] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew">
        <span className="font-comic-title text-lg text-[#0B0E18] uppercase">
          {t('XOAY NGANG ĐIỆN THOẠI', 'ROTATE YOUR DEVICE')}
        </span>
      </div>
      <p className="max-w-xs text-sm font-bold text-slate-200 leading-relaxed">
        {t(
          'Đấu Trường Tri Thức được thiết kế tối ưu cho màn hình ngang (19:9). Hãy tắt khóa xoay dọc và xoay ngang máy để bắt đầu trận đấu!',
          'Knowledge Arena is optimized for landscape mode (19:9). Unlock portrait lock and rotate your device to start battling!',
        )}
      </p>
      {canFs && (
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playSelect();
            void toggleWebFullscreen();
          }}
          className="comic-skew-btn px-5 py-2.5 bg-[#FFE600] text-[#0B0E18] font-comic-title text-sm uppercase cursor-pointer"
        >
          <span>⛶ {t('XOAY NGANG & TOÀN MÀN HÌNH', 'LANDSCAPE FULLSCREEN')}</span>
        </button>
      )}
      {isAndroid && !isStandalone && (
        <div className="max-w-xs px-3.5 py-2.5 rounded-xl bg-[#151B2E] text-[#00E5FF] border-[2.5px] border-[#00E5FF] shadow-[4px_4px_0_#0B0E18] text-xs font-extrabold leading-relaxed">
          {t(
            '💡 Mẹo Android: bấm ⋮ → Thêm vào màn hình chính để mở game toàn màn hình như ứng dụng!',
            '💡 Android Tip: tap ⋮ → Add to Home screen to launch fullscreen like a native app!',
          )}
        </div>
      )}
      {isIOS && isInApp && (
        <div className="max-w-xs px-3.5 py-2.5 rounded-xl bg-[#FEF3C7] text-[#1E1B0A] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] text-xs font-extrabold leading-relaxed">
          {t(
            '🧭 Đang mở trong Zalo/Messenger/Facebook: hãy bấm biểu tượng Safari (góc màn hình) để chơi mượt toàn màn hình và đăng nhập Gmail!',
            '🧭 In-app browser detected: tap the Safari icon to play smoothly in fullscreen and sign in with Gmail!',
          )}
        </div>
      )}
      {isIOS && !isInApp && !isStandalone && (
        <div className="max-w-xs px-3.5 py-2.5 rounded-xl bg-[#151B2E] text-[#00E5FF] border-[2.5px] border-[#00E5FF] shadow-[4px_4px_0_#0B0E18] text-xs font-extrabold leading-relaxed">
          {t(
            '💡 Mẹo iOS Safari: bấm Chia sẻ (⎋) → Thêm vào MH chính để chơi toàn màn hình không thanh địa chỉ!',
            '💡 iOS Safari Tip: tap Share (⎋) → Add to Home Screen for true fullscreen without the address bar!',
          )}
        </div>
      )}
    </div>
  );
};

const AppInner: React.FC = () => {
  const { t } = useLanguage();
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const isMobileAuthBridge = searchParams?.get('mobile_auth') === '1';
  const isWebDeletePage = searchParams?.get('web_delete') === '1';
  const skipLoading = searchParams?.get('skip_loading') === '1';

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loadingComplete, setLoadingComplete] = useState(skipLoading);

  useEffect(() => {
    if (isMobileAuthBridge || isWebDeletePage) return;
    return installIOSSafariViewportSync();
  }, [isMobileAuthBridge, isWebDeletePage]);

  useEffect(() => {
    if (isMobileAuthBridge || isWebDeletePage) return;
    void soundEngine.preloadAllSfx();
    assetLoader
      .loadCatalog()
      .then((c) => setCatalog(c))
      .catch((e) => setLoadErr(String(e)));
  }, [isMobileAuthBridge, isWebDeletePage]);

  const handleLoadingDone = useCallback(() => {
    setLoadingComplete(true);
  }, []);

  if (isMobileAuthBridge) {
    return <MobileAuthBridge />;
  }

  if (isWebDeletePage) {
    return <WebAccountDeletePage />;
  }

  if (loadErr) {
    return (
      <div className="stage-viewport text-center p-6">
        <div className="comic-panel-lg rounded-2xl p-6 max-w-md space-y-3 bg-[#151B2E]">
          <h2 className="font-comic-title text-lg text-[#FF3B30] uppercase">
            {t('Lỗi tải tài nguyên đấu trường', 'Failed to load arena resources')}
          </h2>
          <p className="text-xs font-semibold text-slate-200">{loadErr}</p>
        </div>
      </div>
    );
  }

  if (!loadingComplete || !catalog) {
    return (
      <>
        <LoadingScreen catalogReady={catalog !== null} onComplete={handleLoadingDone} />
        <RotateDeviceOverlay />
      </>
    );
  }

  return (
    <ProfileProvider catalog={catalog}>
      <GameShell rawCatalog={catalog} />
      <RotateDeviceOverlay />
    </ProfileProvider>
  );
};

export const App: React.FC = () => (
  <LanguageProvider>
    <AppInner />
  </LanguageProvider>
);
