import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UGC_REPORT_REASONS, type UgcReportReason } from '@shared/moderation';
import type { MatchFoundEvent, RoomSnapshot, Side, UgcReportPayload } from '@shared/protocol';
import {
  getCurrentSeasonInfo,
  getLatestMasteredTitle,
  getRankTier,
  getTitlesMasteredInCurrentTier,
  normalizeRankingState,
  RANKING_RULES,
} from '@shared/ranking';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { copyTextSafely } from '../services/iosSafari';
import { soundEngine } from '../engine/SoundEngine';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import {
  getRankAccentMeta,
  getRankBadgeImageUrl,
  getSingleLangRankTierName,
  getSingleLangRankTitleName,
  RANK_HERO_BANNER_URL,
  RankBadge,
  RankTitleIcon,
} from '../components/RankBadge';
import {
  FRIENDLY_ROOM_CARD_BG_URL,
  getReadyRankBorderUrl,
  ONLINE_LOBBY_OUTER_BG_URL,
  READY_CHAT_BG_URL,
  READY_P1_BG_URL,
  READY_P2_BG_URL,
  WIN_GEM_ACTIVE_URL,
  WIN_SOCKET_EMPTY_URL,
} from '../services/bgAssetUrl';
import { TitleBadge } from '../components/TitleBadge';

interface OnlineLobbyScreenProps {
  room: RoomSnapshot | null;
  mySlot: Side | null;
  queued: boolean;
  pendingMatch: MatchFoundEvent | null;
  matchNotice: string | null;
  onDismissMatchNotice: () => void;
  error: string | null;
  blockedUids: string[];
  moderationNotice: { id: number; level: 'warn' | 'blocked'; message: string } | null;
  onDismissModerationNotice: () => void;
  onToggleBlockUser: (targetUid: string, blocked: boolean) => void;
  onReportUser: (payload: UgcReportPayload) => Promise<{ ok: true; reportId: string } | { ok: false; error: string }>;
  onQuickMatch: () => void;
  onAcceptMatch: (matchId: string) => void;
  onDeclineMatch: (matchId: string) => void;
  onCancelQueue: () => void;
  onSwitchToOffline: () => void;
  onOpenLeaderboard: (tab?: 'leaderboard' | 'roadmap') => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onSendChat: (text: string) => void;
  onToggleReady: (ready: boolean) => void;
  onLeaveRoom: () => void;
}

interface ReportDraft {
  targetUid: string;
  targetName: string;
  messageId?: string;
  messageText?: string;
}

const QUICK_CHIPS_VI = [
  'Đấu Văn hóa VN nhé?',
  'Thử Khoa học & CN đi!',
  'Đấu Âm nhạc hoặc Điện ảnh?',
  'Sẵn sàng chiến đấu!',
];

const QUICK_CHIPS_EN = [
  'How about World History?',
  'Let’s play Science & Tech!',
  'Music or Movies?',
  'Ready to fight!',
];

// Symmetrical curved upper arc (5 win-count dots, viewBox 240 x 48)
const TOP_WIN_ARC_PCT: Array<{ left: string; top: string }> = [
  { left: `${(42 / 240) * 100}%`, top: `${(37 / 48) * 100}%` },
  { left: `${(79 / 240) * 100}%`, top: `${(21 / 48) * 100}%` },
  { left: `${(120 / 240) * 100}%`, top: `${(15 / 48) * 100}%` },
  { left: `${(161 / 240) * 100}%`, top: `${(21 / 48) * 100}%` },
  { left: `${(198 / 240) * 100}%`, top: `${(37 / 48) * 100}%` },
];

// Symmetrical curved lower arc for 1..5 earned transparent-bordered Title Icons (viewBox 276 x 84)
const EARNED_ARC_LAYOUTS_PCT: Record<number, Array<{ left: string; top: string }>> = {
  1: [{ left: `${(138 / 276) * 100}%`, top: `${(56 / 84) * 100}%` }],
  2: [
    { left: `${(104 / 276) * 100}%`, top: `${(50 / 84) * 100}%` },
    { left: `${(172 / 276) * 100}%`, top: `${(50 / 84) * 100}%` },
  ],
  3: [
    { left: `${(82 / 276) * 100}%`, top: `${(45 / 84) * 100}%` },
    { left: `${(138 / 276) * 100}%`, top: `${(58 / 84) * 100}%` },
    { left: `${(194 / 276) * 100}%`, top: `${(45 / 84) * 100}%` },
  ],
  4: [
    { left: `${(58 / 276) * 100}%`, top: `${(32 / 84) * 100}%` },
    { left: `${(108 / 276) * 100}%`, top: `${(54 / 84) * 100}%` },
    { left: `${(168 / 276) * 100}%`, top: `${(54 / 84) * 100}%` },
    { left: `${(218 / 276) * 100}%`, top: `${(32 / 84) * 100}%` },
  ],
  5: [
    { left: `${(42 / 276) * 100}%`, top: `${(18 / 84) * 100}%` },
    { left: `${(86 / 276) * 100}%`, top: `${(47 / 84) * 100}%` },
    { left: `${(138 / 276) * 100}%`, top: `${(58 / 84) * 100}%` },
    { left: `${(190 / 276) * 100}%`, top: `${(47 / 84) * 100}%` },
    { left: `${(234 / 276) * 100}%`, top: `${(18 / 84) * 100}%` },
  ],
};

export const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({
  room,
  mySlot,
  queued,
  pendingMatch,
  matchNotice,
  onDismissMatchNotice,
  error,
  blockedUids,
  moderationNotice,
  onDismissModerationNotice,
  onToggleBlockUser,
  onReportUser,
  onQuickMatch,
  onAcceptMatch,
  onDeclineMatch,
  onCancelQueue,
  onSwitchToOffline,
  onOpenLeaderboard,
  onCreateRoom,
  onJoinRoom,
  onSendChat,
  onToggleReady,
  onLeaveRoom,
}) => {
  const { profile, isGuest } = useProfile();
  const { lang, isEn, t, numLocale } = useLanguage();
  const [joinCode, setJoinCode] = useState('');
  const [chatText, setChatText] = useState('');
  const [copied, setCopied] = useState(false);
  const [reportDraft, setReportDraft] = useState<ReportDraft | null>(null);
  const [reportReason, setReportReason] = useState<UgcReportReason>('profanity');
  const [reportDetails, setReportDetails] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportResult, setReportResult] = useState<{ ok: true; reportId: string } | { ok: false; error: string } | null>(null);
  const [queueElapsedSec, setQueueElapsedSec] = useState(0);
  const [timeoutPromptDismissed, setTimeoutPromptDismissed] = useState(false);
  const [matchRemainMs, setMatchRemainMs] = useState(10_000);
  const lastUrgentSecRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hadP2Ref = useRef(Boolean(room?.members.p2));
  const quickChips = isEn ? QUICK_CHIPS_EN : QUICK_CHIPS_VI;
  const blockedSet = useMemo(() => new Set(blockedUids), [blockedUids]);
  const myRanking = useMemo(() => normalizeRankingState(profile.ranking), [profile.ranking]);
  const season = useMemo(() => getCurrentSeasonInfo(), []);

  // Smooth 10-second confirmation countdown synced to local clock upon receipt (immune to server/client clock skew)
  useEffect(() => {
    if (!pendingMatch) {
      setMatchRemainMs(10_000);
      lastUrgentSecRef.current = null;
      return;
    }
    const totalMs = Math.max(1_000, pendingMatch.timeoutMs || 10_000);
    const deadline = Date.now() + totalMs;
    setMatchRemainMs(totalMs);
    lastUrgentSecRef.current = null;

    const tick = () => {
      const rem = Math.max(0, deadline - Date.now());
      setMatchRemainMs(rem);
      const sec = Math.ceil(rem / 1000);
      if (sec >= 1 && sec <= 3 && lastUrgentSecRef.current !== sec) {
        lastUrgentSecRef.current = sec;
        soundEngine.playUrgentTick();
      }
    };
    const id = window.setInterval(tick, 80);
    return () => window.clearInterval(id);
  }, [pendingMatch?.matchId, pendingMatch?.timeoutMs]);

  // Production threshold = 120s (2 minutes); supports `?queue_warn_sec=N` query param for automated E2E testing
  const queueWarnThresholdSec = useMemo(() => {
    if (typeof window === 'undefined') return RANKING_RULES.QUEUE_AI_PROMPT_SECONDS;
    const raw = Number(new URLSearchParams(window.location.search).get('queue_warn_sec'));
    if (Number.isFinite(raw) && raw >= 1 && raw <= RANKING_RULES.QUEUE_AI_PROMPT_SECONDS) {
      return Math.floor(raw);
    }
    return RANKING_RULES.QUEUE_AI_PROMPT_SECONDS;
  }, []);

  useEffect(() => {
    if (!queued) {
      setQueueElapsedSec(0);
      setTimeoutPromptDismissed(false);
      return;
    }
    const startedAt = Date.now();
    setQueueElapsedSec(0);
    setTimeoutPromptDismissed(false);
    const id = window.setInterval(() => {
      setQueueElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [queued]);

  const queueMmSs = `${String(Math.floor(queueElapsedSec / 60)).padStart(2, '0')}:${String(queueElapsedSec % 60).padStart(2, '0')}`;
  const showQueueAiPrompt = queued && queueElapsedSec >= queueWarnThresholdSec && !timeoutPromptDismissed;

  useEffect(() => {
    const hasP2 = Boolean(room?.members.p2);
    if (hasP2 && !hadP2Ref.current) {
      soundEngine.playMatchFound();
    }
    hadP2Ref.current = hasP2;
  }, [room?.members.p2]);

  useEffect(() => {
    if (error) {
      soundEngine.playLocked();
    }
  }, [error]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room?.chat.length]);

  const handleCopyCode = () => {
    if (!room) return;
    void copyTextSafely(room.code);
    soundEngine.playClick();
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    soundEngine.playClick();
    onSendChat(chatText.trim());
    setChatText('');
  };

  const openReportModal = (draft: ReportDraft) => {
    soundEngine.playPopupOpen();
    setReportDraft(draft);
    setReportReason(draft.messageText ? 'profanity' : 'inappropriate_name');
    setReportDetails('');
    setReportResult(null);
  };

  const closeReportModal = () => {
    soundEngine.playBack();
    setReportDraft(null);
    setReportResult(null);
    setReportSubmitting(false);
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportDraft || reportSubmitting) return;
    setReportSubmitting(true);
    setReportResult(null);
    const res = await onReportUser({
      targetUid: reportDraft.targetUid,
      targetName: reportDraft.targetName,
      reason: reportReason,
      messageId: reportDraft.messageId,
      messageText: reportDraft.messageText,
      details: reportDetails.trim() || undefined,
    });
    setReportSubmitting(false);
    setReportResult(res);
    if (res.ok) soundEngine.playSelect();
    else soundEngine.playLocked();
  };

  // Phase 1: 1vs1 Online Lobby — Neo Pop Comic Art 9:3 Asymmetric Redesign
  if (!room) {
    const effectiveMastered = isGuest ? 0 : myRanking.masteredCount;
    const effectiveWins = isGuest ? 0 : myRanking.winsInTitle;
    const effectiveKp = isGuest ? 0 : myRanking.kpBuffer;
    const myTier = getRankTier(effectiveMastered);
    const titlesInTier = getTitlesMasteredInCurrentTier(effectiveMastered);
    const latestTitle = getLatestMasteredTitle(effectiveMastered);
    const earnedTierTitles = myTier.titles.slice(0, titlesInTier);
    const earnedArcPts = EARNED_ARC_LAYOUTS_PCT[earnedTierTitles.length] || [];
    const rankVisual = getRankAccentMeta(myTier.id);
    const rankBadgeUrl = getRankBadgeImageUrl(effectiveMastered);
    const rankTierSingle = getSingleLangRankTierName(myTier, lang);
    const currentTitleSingle = latestTitle
      ? getSingleLangRankTitleName(latestTitle, lang)
      : t('Khởi đầu hành trình', 'Beginning Journey');
    const kpPct = Math.min(100, Math.round((effectiveKp / RANKING_RULES.KP_PER_TITLE) * 100));
    const kpStr = effectiveKp.toLocaleString(numLocale);
    const kpMaxStr = RANKING_RULES.KP_PER_TITLE.toLocaleString(numLocale);
    const initials = (profile.displayName || 'KF')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('') || 'KF';

    return (
      <div className="mobile-lobby-wrap relative flex-1 flex flex-col items-center justify-center px-[1.4%] sm:px-[2.4%] py-[0.9%] sm:py-[1.3%] overflow-hidden bg-[#060913]">
        <img
          src={ONLINE_LOBBY_OUTER_BG_URL}
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-center opacity-92 pointer-events-none select-none"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ background: 'radial-gradient(circle at 50% 50%, rgba(6,9,19,0.28) 0%, rgba(6,9,19,0.52) 100%)' }}
        />

        {/* Neo Pop Comic Obsidian Modal (#0B1020 + #FF2A85 Top Border + Hard Black Ink Shadow) */}
        <div
          data-testid="online-lobby-modal"
          className="mobile-lobby-modal relative z-10 w-full h-full lobby-obsidian-modal rounded-xl sm:rounded-2xl px-[clamp(10px,1.7vw,26px)] py-[clamp(6px,1.15vh,18px)] flex flex-col justify-between gap-[clamp(5px,0.95vh,14px)] overflow-hidden"
        >
          {/* MODAL HEADER ROW */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="flex flex-col items-start gap-0.5 min-w-0">
              <span className="mobile-hide-short ranked-comic-pill bg-[#FF2A85] text-white text-[clamp(8px,0.75vw,11px)] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-md truncate">
                {t('SẢNH ĐẤU ONLINE • XẾP HẠNG & GIAO HỮU 1VS1', 'ONLINE LOBBY • RANKED & FRIENDLY 1VS1')}
              </span>
              <h2 className="font-comic-title text-[clamp(12px,min(1.85vw,3.1vh),28px)] leading-tight text-[#FFD600] uppercase tracking-tight drop-shadow-[3px_3px_0_#000000] truncate">
                {t('ĐẤU XẾP HẠNG & PHÒNG GIAO HỮU', 'RANKED ARENA & PRIVATE ROOMS')}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                data-testid="btn-open-rank-roadmap"
                onClick={() => {
                  soundEngine.playPopupOpen();
                  onOpenLeaderboard('roadmap');
                }}
                className="comic-btn-sm bg-[#16223E] hover:bg-[#1E2F54] text-slate-100 text-[clamp(8.5px,0.8vw,11.5px)] font-black uppercase px-[clamp(7px,0.95vw,14px)] py-[clamp(3px,0.6vh,8px)] rounded-lg cursor-pointer"
              >
                🏅 {t('5 BẬC RANK', '5 RANK TIERS')}
              </button>
              <button
                type="button"
                data-testid="btn-open-leaderboard"
                onClick={() => {
                  soundEngine.playPopupOpen();
                  onOpenLeaderboard('leaderboard');
                }}
                className="comic-btn-sm bg-[#FFD600] text-[#0B1020] text-[clamp(8.5px,0.8vw,11.5px)] font-black uppercase px-[clamp(7px,0.95vw,14px)] py-[clamp(3px,0.6vh,8px)] rounded-lg cursor-pointer"
              >
                🏆 {t('TOP 100 XẾP HẠNG', 'TOP 100 LEADERBOARD')}
              </button>
            </div>
          </div>

          {error && (
            <div className="ranked-comic-pill px-3.5 py-0.5 rounded-xl bg-[#FF3B30] text-white text-[clamp(10px,0.95vw,14px)] font-black text-center shrink-0">
              ⚠ {error}
            </div>
          )}

          {matchNotice && !error && (
            <div
              data-testid="match-cancelled-notice"
              className="ranked-comic-pill px-3.5 py-1 rounded-xl bg-[#FFD600] text-[#0B1020] text-[clamp(10px,0.92vw,13px)] font-black flex items-center justify-between gap-2 shrink-0"
            >
              <span className="truncate">ℹ {matchNotice}</span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onDismissMatchNotice();
                }}
                className="px-2 py-0.5 rounded bg-[#0B1020] text-[#FFD600] text-[10px] font-black uppercase cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>
          )}

          {/* ASYMMETRIC 12-COLUMN GRID (9:3 SPLIT — 75% RANKED HERO + 25% FRIENDLY ROOM) */}
          <div className="flex-1 min-h-0 grid grid-cols-12 gap-[clamp(6px,1.2vw,18px)] items-stretch">
            {/* ZONE 1 (9/12 COLS = 75% WIDTH): FULL-BLEED 21:9 NEO POP COMIC RANKED HERO BANNER */}
            <div
              data-testid="ranked-hero-banner"
              className="col-span-9 ranked-hero-shell rounded-xl sm:rounded-2xl flex flex-col justify-between h-full min-h-0"
              style={
                {
                  '--rank-accent': rankVisual.accent,
                  '--rank-glow': rankVisual.glow,
                } as React.CSSProperties
              }
            >
              <img
                src={RANK_HERO_BANNER_URL}
                alt=""
                draggable={false}
                className="absolute inset-0 w-full h-full object-cover object-center scale-[1.02] pointer-events-none select-none"
              />
              <div className="ranked-banner-scrim pointer-events-none" />

              <div className="mobile-lobby-hero-inner relative z-10 h-full min-h-0 p-[clamp(8px,1.35vw,20px)] flex flex-col justify-between gap-[clamp(3px,0.7vh,10px)]">
                {/* Top Strip inside Ranked Hero: Mode + Season Pills & Player Mini Card */}
                <div className="flex items-center justify-between gap-2 shrink-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="ranked-comic-pill bg-[#00E5FF] text-[#06101F] text-[clamp(8px,0.78vw,12px)] font-black uppercase tracking-wide px-[clamp(6px,0.85vw,12px)] py-[clamp(1.5px,0.35vh,5px)] rounded-lg inline-flex items-center gap-1">
                      <span>⚡</span>
                      <span>{t('ĐẤU XẾP HẠNG 1VS1', 'RANKED MODE 1VS1')}</span>
                    </span>
                    <span className="ranked-comic-pill bg-[#FFD600] text-[#111827] text-[clamp(7.5px,0.72vw,11px)] font-black uppercase tracking-wide px-[clamp(6px,0.8vw,10px)] py-[clamp(1.5px,0.35vh,5px)] rounded-lg font-comic-num">
                      {t(
                        `MÙA ${season.seasonNumber} • CÒN ${season.daysRemaining} NGÀY`,
                        `SEASON ${season.seasonNumber} • ${season.daysRemaining} DAYS LEFT`,
                      )}
                    </span>
                    {isGuest && (
                      <span className="hidden lg:inline-flex ranked-comic-pill bg-[#0B1020]/90 text-[#FFD600] text-[10px] font-extrabold px-2 py-0.5 rounded-lg">
                        🔒 {t('Đăng nhập Gmail để lưu Rank', 'Sign in Gmail to save Rank')}
                      </span>
                    )}
                  </div>

                  {/* Player Profile Mini Card (hidden on compact mobile landscape since TopBar displays it right above) */}
                  <div className="mobile-hide-compact hidden sm:flex ranked-comic-pill bg-[#0B1020]/88 px-2.5 py-1 rounded-xl items-center gap-2 shrink-0">
                    <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00E5FF] to-[#FF2A85] p-[1.5px] shrink-0 overflow-hidden">
                      {profile.avatar ? (
                        <img
                          src={resolveAvatarUrl(profile.avatar)}
                          alt={profile.displayName}
                          className="w-full h-full rounded-full object-cover bg-[#0F172A]"
                        />
                      ) : (
                        <div className="w-full h-full rounded-full bg-[#0F172A] flex items-center justify-center text-[10px] font-black text-white">
                          {initials}
                        </div>
                      )}
                    </div>
                    <div className="leading-tight">
                      <div className="text-[clamp(9.5px,0.78vw,11.5px)] font-black text-white truncate max-w-[140px]">
                        {profile.displayName} <span className="text-[#FFD600] font-comic-num">LV{profile.level}</span>
                      </div>
                      <div className="text-[clamp(8.5px,0.68vw,10px)] font-semibold text-slate-300">
                        {profile.unlockedChars.length} {t('Tướng', 'Fighters')} · {profile.unlockedArenas.length}{' '}
                        {t('Sàn đấu', 'Arenas')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Middle 3-Part Symmetrical Spotlight Row */}
                <div className="flex-1 min-h-0 grid grid-cols-12 gap-[clamp(5px,0.95vw,16px)] items-center overflow-hidden">
                  {/* LEFT (4 cols): Single-language Rank Tier & Current Title Info */}
                  <div className="col-span-4 space-y-[clamp(3px,0.75vh,11px)] text-left min-w-0">
                    <div>
                      <div className="text-[clamp(7.5px,0.7vw,10.5px)] font-extrabold uppercase tracking-wider text-slate-300 truncate">
                        {t('Bậc Xếp Hạng Hiện Tại', 'Current Rank Tier')}
                      </div>
                      <h3
                        data-testid="ranked-hero-tier-name"
                        className="font-comic-title ranked-title-shadow text-[clamp(13px,min(2vw,3.8vh),32px)] font-black uppercase tracking-tight text-white leading-tight mt-0.5 truncate"
                      >
                        {rankTierSingle}
                      </h3>
                    </div>

                    <div className="ranked-comic-pill bg-[#0B1020]/88 rounded-xl px-[clamp(6px,0.8vw,12px)] py-[clamp(3px,0.6vh,9px)] flex items-center gap-[clamp(5px,0.65vw,10px)] max-w-[260px]">
                      <div className="w-[clamp(22px,min(3vw,5.6vh),48px)] h-[clamp(22px,min(3vw,5.6vh),48px)] flex items-center justify-center shrink-0">
                        <RankTitleIcon
                          title={latestTitle ?? myTier.titles[0]}
                          className="w-full h-full scale-110"
                          glow={Boolean(latestTitle)}
                          dimmed={!latestTitle}
                          alt={currentTitleSingle}
                        />
                      </div>
                      <div className="flex-1 min-w-0 text-left">
                        <div className="text-[clamp(7px,0.65vw,10px)] font-black uppercase tracking-wider text-slate-400 truncate">
                          {t('Danh hiệu hiện tại', 'Current Title')}
                        </div>
                        <div
                          data-testid="ranked-hero-title-name"
                          className="text-[clamp(9.5px,min(1.05vw,2vh),16px)] font-black text-white truncate"
                        >
                          {currentTitleSingle}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* CENTER (4 cols): Upper 5-Win-Dots Arc + Oversized Evolving Rank Badge + Lower Earned Title Icons Arc */}
                  <div className="col-span-4 flex flex-col items-center justify-center min-h-0">
                    {/* Upper Curved Arc of 5 Glowing Win-Count Dots */}
                    <div
                      data-testid="ranked-win-dots"
                      className="mobile-lobby-win-arc relative w-[clamp(118px,min(17vw,32vh),256px)] aspect-[5/1] -mb-[clamp(9px,2vh,26px)] z-20 select-none shrink-0"
                    >
                      <svg
                        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                        viewBox="0 0 240 48"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 38 40 A 106 106 0 0 1 202 40"
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="2.2"
                          strokeDasharray="4 4"
                          strokeLinecap="round"
                        />
                      </svg>
                      {TOP_WIN_ARC_PCT.map((pt, idx) => {
                        const isLit = idx < effectiveWins;
                        return (
                          <span
                            key={idx}
                            data-testid={`ranked-win-dot-${idx}`}
                            data-lit={isLit ? '1' : '0'}
                            title={
                              isLit
                                ? t('Trận thắng xếp hạng đã đạt', 'Ranked win earned')
                                : t('Trận thắng xếp hạng còn lại', 'Remaining ranked win')
                            }
                            style={{ left: pt.left, top: pt.top }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 w-[clamp(16px,min(2vw,3.8vh),28px)] h-[clamp(16px,min(2vw,3.8vh),28px)] flex items-center justify-center transition-transform duration-150 hover:scale-125"
                          >
                            <img
                              src={isLit ? WIN_GEM_ACTIVE_URL : WIN_SOCKET_EMPTY_URL}
                              alt=""
                              draggable={false}
                              className={`w-full h-full object-contain pointer-events-none select-none ${
                                isLit
                                  ? 'drop-shadow-[0_0_10px_rgba(34,197,94,0.95)]'
                                  : 'drop-shadow-[0_2px_4px_rgba(0,0,0,0.92)]'
                              }`}
                            />
                          </span>
                        );
                      })}
                    </div>

                    {/* Oversized Evolving Rank Badge in Dead Center */}
                    <div className="relative flex items-center justify-center shrink-0">
                      <div className="ranked-badge-aura absolute -inset-3 sm:-inset-5 rounded-full pointer-events-none" />
                      <div className="mobile-lobby-badge relative w-[clamp(74px,min(14vw,27vh),206px)] h-[clamp(74px,min(14vw,27vh),206px)] flex items-center justify-center z-10">
                        <img
                          data-testid="ranked-hero-badge"
                          src={rankBadgeUrl}
                          alt={rankTierSingle}
                          draggable={false}
                          className="w-full h-full object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.92)] transition-transform duration-300 hover:scale-105 select-none"
                        />
                      </div>
                    </div>

                    {/* Lower Curved Arc of ONLY Earned Transparent-Bordered Title Icons (No Numbering) */}
                    <div
                      data-testid="ranked-title-arc"
                      className={`mobile-lobby-title-arc relative w-[clamp(124px,min(18.5vw,35vh),276px)] aspect-[276/84] -mt-[clamp(9px,1.9vh,25px)] z-20 select-none shrink-0 ${
                        earnedTierTitles.length === 0 ? 'mobile-lobby-title-arc-empty' : ''
                      }`}
                    >
                      <svg
                        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                        viewBox="0 0 276 84"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M 42 16 A 126 126 0 0 0 234 16"
                          stroke={rankVisual.accent}
                          strokeOpacity="0.34"
                          strokeWidth="2"
                          strokeDasharray="5 5"
                          strokeLinecap="round"
                        />
                      </svg>
                      {earnedTierTitles.map((item, idx) => {
                        const pt = earnedArcPts[idx];
                        if (!pt) return null;
                        const isNewest = idx === earnedTierTitles.length - 1;
                        const label = getSingleLangRankTitleName(item, lang);
                        return (
                          <div
                            key={item.id}
                            data-testid={`earned-title-icon-${item.id}`}
                            title={label}
                            style={{ left: pt.left, top: pt.top }}
                            className={`absolute -translate-x-1/2 -translate-y-1/2 w-[clamp(22px,min(3.1vw,6vh),48px)] h-[clamp(22px,min(3.1vw,6vh),48px)] bg-transparent border-2 border-transparent flex items-center justify-center transition-transform duration-150 hover:scale-115 hover:z-30 ${
                              isNewest ? 'z-20' : 'z-10 opacity-92'
                            }`}
                          >
                            <RankTitleIcon
                              title={item}
                              alt={label}
                              glow={isNewest}
                              className="w-full h-full scale-110 pointer-events-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* RIGHT (4 cols): Right-Docked Matchmaking Card (Ready <-> Searching Timer + Cancel) */}
                  <div className="col-span-4 w-full min-w-0">
                    <div className="mobile-lobby-mm-card ranked-halftone-cyan bg-[#0B1224]/86 backdrop-blur-[2px] ranked-comic-border rounded-xl sm:rounded-2xl p-[clamp(7px,1vw,15px)] flex flex-col gap-[clamp(4px,0.85vh,11px)]">
                      <p className="text-[clamp(8.5px,min(0.82vw,1.75vh),12px)] text-slate-200 leading-snug font-medium line-clamp-3">
                        {isEn ? (
                          <>
                            Balanced matchmaking. Earn{' '}
                            <strong className="text-emerald-300">5 wins</strong> or{' '}
                            <strong className="text-[#00E5FF]">1,000 Knowledge Points</strong> for a new title.
                          </>
                        ) : (
                          <>
                            Ghép đối thủ cân bằng. Tích{' '}
                            <strong className="text-emerald-300">5 thắng</strong> hoặc{' '}
                            <strong className="text-[#00E5FF]">1.000 Điểm Kiến Thức</strong> lên danh hiệu.
                          </>
                        )}
                      </p>

                      {queued ? (
                        <div className="space-y-1 sm:space-y-2">
                          <div className="ranked-matchmaking-pulse ranked-comic-border bg-[#00E5FF] text-[#050C1A] rounded-xl px-2 py-[clamp(4px,0.8vh,11px)] text-center select-none">
                            <div className="text-[clamp(8px,0.75vw,11.5px)] font-black uppercase tracking-wide leading-tight truncate">
                              {t('ĐANG TÌM ĐỐI THỦ XẾP HẠNG...', 'SEARCHING RANKED OPPONENT...')}
                            </div>
                            <div
                              data-testid="queue-timer"
                              className="mt-0.5 inline-flex items-center justify-center gap-1.5 font-comic-num text-[clamp(13px,min(1.45vw,2.8vh),22px)] font-black tabular-nums tracking-tight"
                            >
                              <svg
                                className="w-[clamp(13px,1.25vw,20px)] h-[clamp(13px,1.25vw,20px)] shrink-0"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <circle cx="12" cy="13" r="8" />
                                <path d="M12 9v4l2.5 1.5" />
                                <path d="M9 2h6" />
                                <path d="M12 2v3" />
                                <path d="M18.5 6.5l1.5-1.5" />
                              </svg>
                              <span>{queueMmSs}</span>
                            </div>
                          </div>

                          <div className="flex gap-1.5">
                            {queueElapsedSec >= queueWarnThresholdSec && (
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playSelect();
                                  onSwitchToOffline();
                                }}
                                className="comic-btn-sm flex-1 py-[clamp(4px,0.7vh,9px)] rounded-xl bg-[#FFD600] text-[clamp(8.5px,0.78vw,12px)] font-black text-[#0B1020] uppercase cursor-pointer"
                              >
                                🤖 {t('ĐẤU MÁY', 'VS AI')}
                              </button>
                            )}
                            <button
                              type="button"
                              data-testid="btn-cancel-queue"
                              onClick={() => {
                                soundEngine.playBack();
                                onCancelQueue();
                              }}
                              className="comic-btn-sm flex-1 bg-[#FFFDF7] text-[#0A0F1E] rounded-xl py-[clamp(4px,0.7vh,9px)] px-2 text-[clamp(9px,0.8vw,12.5px)] font-black uppercase tracking-wide cursor-pointer"
                            >
                              {t('HỦY TÌM TRẬN', 'CANCEL')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playSelect();
                            onQuickMatch();
                          }}
                          data-testid="btn-quick-match"
                          className="comic-btn w-full bg-[#00E5FF] text-[#050C1A] rounded-xl py-[clamp(5px,1.1vh,14px)] px-2.5 text-[clamp(9.5px,min(0.95vw,2.1vh),15px)] font-black uppercase tracking-wide flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span>⚡</span>
                          <span>{t('TÌM TRẬN NHANH', 'QUICK MATCH')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Centered Full-Width Knowledge Points Progress Bar */}
                <div data-testid="ranked-kp-bar" className="w-full max-w-[clamp(260px,54vw,540px)] mx-auto shrink-0">
                  <div className="bg-[#0B1020]/90 ranked-comic-pill rounded-xl px-[clamp(8px,1.15vw,16px)] py-[clamp(3px,0.6vh,8px)]">
                    <div className="flex items-center justify-between gap-2 text-[clamp(8.5px,0.78vw,11.5px)] font-black tracking-wide mb-0.5 sm:mb-1">
                      <span className="text-[#00E5FF] uppercase whitespace-nowrap">{t('ĐIỂM KIẾN THỨC', 'KNOWLEDGE POINTS')}</span>
                      <span className="text-white font-comic-num tabular-nums truncate">
                        {kpStr} / {kpMaxStr} {t('Điểm Kiến Thức', 'Knowledge Points')}
                      </span>
                    </div>
                    <div className="h-[clamp(6px,0.9vh,11px)] w-full bg-slate-800/95 rounded-full overflow-hidden border-[1.5px] sm:border-2 border-black p-[1px]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#00E5FF] via-[#38BDF8] to-[#FFD600] transition-all duration-300"
                        style={{ width: `${kpPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* ZONE 2 (3/12 COLS = 25% WIDTH): COMPACT MERGED FRIENDLY ROOM PANEL (FLUSH HEIGHT) */}
            <aside
              data-testid="friendly-room-panel"
              className="mobile-lobby-friendly relative col-span-3 bg-[#131A2E] ranked-comic-border rounded-xl sm:rounded-2xl p-[clamp(6px,1vw,16px)] flex flex-col justify-between gap-[clamp(3px,0.65vh,12px)] border-t-4 border-t-[#FFD600] h-full min-h-0 overflow-hidden"
              style={{
                backgroundImage: `url('${FRIENDLY_ROOM_CARD_BG_URL}')`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              <div className="absolute inset-0 bg-[#0B1020]/30 pointer-events-none" />
              {/* Header */}
              <div className="relative z-10 flex items-center gap-1.5 sm:gap-2 shrink-0">
                <span className="ranked-comic-pill w-[clamp(20px,2vw,32px)] h-[clamp(20px,2vw,32px)] rounded-lg bg-[#FFD600] text-[#0B1020] flex items-center justify-center text-[clamp(9.5px,0.95vw,14px)] font-black shrink-0">
                  ★
                </span>
                <div className="min-w-0">
                  <div className="text-[clamp(9px,0.85vw,13px)] font-black uppercase text-[#FFD600] leading-tight truncate drop-shadow-[1px_1px_0_#000]">
                    {t('PHÒNG GIAO HỮU', 'FRIENDLY ROOM')}
                  </div>
                  <div className="mobile-hide-compact text-[clamp(7.5px,0.7vw,10.5px)] font-semibold text-slate-200 truncate">
                    {t('Mời bạn bè · Không tính Điểm Kiến Thức', 'Play with friends · Unranked')}
                  </div>
                </div>
              </div>

              {/* SECTION A: CREATE PRIVATE ROOM (6-char code generator + copy in room) */}
              <div
                className="mobile-lobby-friendly-box relative z-10 border-2 border-black rounded-xl p-[clamp(5px,0.75vw,12px)] flex flex-col justify-between gap-[clamp(3px,0.6vh,10px)] shrink-0 backdrop-blur-[2px]"
                style={{ backgroundColor: 'rgba(15, 21, 38, 0.78)' }}
              >
                <div className="mobile-hide-ultra-short text-[clamp(8.5px,0.78vw,11.5px)] font-black uppercase text-white flex items-center gap-1">
                  <span className="text-[#FFD600]">●</span>
                  <span className="truncate">{t('Tạo phòng riêng mới', 'Create Private Room')}</span>
                </div>
                <p className="mobile-hide-short text-[clamp(9px,0.75vw,11px)] text-slate-200 leading-snug">
                  {t(
                    'Sinh mã phòng 6 ký tự & sao chép để mời bạn bè đấu 1vs1 giao hữu.',
                    'Generate & copy a 6-character code to invite a friend for 1vs1.',
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playSelect();
                    onCreateRoom();
                  }}
                  data-testid="btn-create-room"
                  className="comic-btn w-full bg-[#FFD600] text-[#0B1020] rounded-lg sm:rounded-xl py-[clamp(4px,0.8vh,11px)] px-1.5 text-[clamp(8.5px,0.8vw,12.5px)] font-black uppercase tracking-wide cursor-pointer whitespace-nowrap"
                >
                  ★ {t('TẠO PHÒNG RIÊNG', 'CREATE ROOM')}
                </button>
              </div>

              {/* Compact Divider */}
              <div className="relative z-10 flex items-center gap-1 text-[clamp(7px,0.64vw,10px)] font-black uppercase tracking-wider text-slate-200 shrink-0 drop-shadow-[1px_1px_0_#000]">
                <div className="h-[1px] flex-1 bg-white/25" />
                <span className="truncate">{t('VÀO BẰNG MÃ', 'JOIN BY CODE')}</span>
                <div className="h-[1px] flex-1 bg-white/25" />
              </div>

              {/* SECTION B: JOIN BY 6-CHAR ROOM CODE */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim().length >= 4) {
                    soundEngine.playSelect();
                    onJoinRoom(joinCode.trim().toUpperCase());
                  } else {
                    soundEngine.playLocked();
                  }
                }}
                className="mobile-lobby-friendly-box relative z-10 border-2 border-black rounded-xl p-[clamp(5px,0.75vw,12px)] flex flex-col gap-[clamp(3px,0.6vh,10px)] shrink-0 backdrop-blur-[2px]"
                style={{ backgroundColor: 'rgba(15, 21, 38, 0.78)' }}
              >
                <div className="mobile-hide-ultra-short text-[clamp(8.5px,0.78vw,11.5px)] font-black uppercase text-white flex items-center gap-1">
                  <span className="text-[#FF2A85]">🔑</span>
                  <span className="truncate">{t('Nhập mã phòng', 'Room code')}</span>
                </div>
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  maxLength={6}
                  placeholder="VN8K2P"
                  aria-label={t('Mã phòng 6 ký tự', '6-character room code')}
                  data-testid="input-room-code"
                  className="mobile-compact-input w-full bg-[#FFFDF7] text-[#0B1020] placeholder:text-slate-400 text-center font-comic-num text-[clamp(10px,0.95vw,15px)] font-black tracking-[0.18em] uppercase rounded-lg sm:rounded-xl py-[clamp(3px,0.7vh,10px)] px-1.5 border-2 border-black focus:outline-none focus:ring-2 focus:ring-[#FF2A85]"
                />
                <button
                  type="submit"
                  disabled={joinCode.trim().length < 4}
                  data-testid="btn-join-room"
                  className="comic-btn w-full bg-[#FF2A85] disabled:opacity-45 text-white rounded-lg sm:rounded-xl py-[clamp(4px,0.8vh,11px)] px-1.5 text-[clamp(8.5px,0.8vw,12.5px)] font-black uppercase tracking-wide cursor-pointer whitespace-nowrap"
                >
                  {t('VÀO PHÒNG →', 'JOIN ROOM →')}
                </button>
              </form>
            </aside>
          </div>

          {/* Account Summary Footer Pill (hidden on compact mobile landscape to keep 9:3 grid spacious) */}
          <div className="mobile-hide-compact flex justify-center shrink-0">
            <div className="ranked-comic-pill bg-[#080D1B] text-[clamp(9px,0.82vw,11.5px)] font-bold text-slate-300 px-4 py-[clamp(3px,0.45vh,6px)] rounded-full text-center truncate max-w-full">
              {t('Tài khoản:', 'Account:')} <strong className="text-[#FFD600] uppercase">{profile.displayName}</strong> (
              <span className="text-[#00E5FF] font-comic-num">
                {t(`Cấp ${profile.level}`, `Lv.${profile.level}`)}
              </span>
              ) • <strong className="text-white font-comic-num">{profile.unlockedChars.length}</strong>{' '}
              {t('Tướng', 'Fighters')} •{' '}
              <strong className="text-emerald-400 font-comic-num">{profile.unlockedArenas.length}</strong>{' '}
              {t('Sàn đấu sẵn sàng góp phòng', 'Arenas ready to share')}
            </div>
          </div>
        </div>

        {/* 10-Second Online Match Found Confirmation Modal (Accept / Decline) */}
        {pendingMatch && (() => {
          const opp = pendingMatch.opponent;
          const totalMs = Math.max(1_000, pendingMatch.timeoutMs || 10_000);
          const pct = Math.max(0, Math.min(100, (matchRemainMs / totalMs) * 100));
          const remainSec = Math.max(0, Math.ceil(matchRemainMs / 1000));
          const isUrgent = remainSec <= 3;
          const oppInitials = (opp.name || 'P2')
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s[0]?.toUpperCase() || '')
            .join('') || 'P2';

          return (
            <div
              data-testid="match-found-modal"
              className="mobile-modal-backdrop fixed inset-0 z-50 bg-[#060913]/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
            >
              <div className="mobile-match-found-shell relative comic-panel-lg rounded-xl sm:rounded-2xl w-[min(96%,560px)] max-h-[96dvh] bg-[#0B1020] border-[3px] sm:border-[4px] border-black shadow-[8px_8px_0_#000] overflow-hidden flex flex-col">
                {/* Top Header + Live 10s Countdown Pill */}
                <div className="mobile-match-found-header px-3.5 sm:px-5 py-2 sm:py-3 bg-gradient-to-r from-[#FF2A85] via-[#E11D48] to-[#FF2A85] border-b-[3px] border-black flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-base sm:text-xl leading-none animate-bounce">⚡</span>
                    <div className="min-w-0">
                      <h3 className="font-comic-title text-sm sm:text-xl text-[#FFD600] uppercase leading-tight drop-shadow-[2px_2px_0_#000] truncate">
                        {t('TÌM THẤY ĐỐI THỦ!', 'MATCH FOUND!')}
                      </h3>
                      <p className="mobile-hide-short text-[10px] sm:text-xs font-extrabold text-white/95 truncate">
                        {t('Xác nhận ghép trận Xếp Hạng 1vs1 trong 10 giây', 'Confirm your Ranked 1vs1 match within 10 seconds')}
                      </p>
                    </div>
                  </div>
                  <div
                    data-testid="match-found-countdown"
                    className={`mobile-match-found-countdown px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-xl border-[2.5px] border-black shadow-[3px_3px_0_#000] font-comic-num text-base sm:text-2xl font-black tabular-nums shrink-0 ${
                      isUrgent ? 'bg-[#FF3B30] text-white animate-pulse' : 'bg-[#FFD600] text-[#0B1020]'
                    }`}
                  >
                    {remainSec}s
                  </div>
                </div>

                {/* Smooth Animated Countdown Bar */}
                <div className="h-1.5 sm:h-2.5 w-full bg-[#151B2E] border-b-2 border-black overflow-hidden shrink-0">
                  <div
                    className="h-full transition-[width] duration-100 linear"
                    style={{
                      width: `${pct}%`,
                      background: isUrgent
                        ? 'linear-gradient(90deg, #FF3B30, #FF8800)'
                        : 'linear-gradient(90deg, #00E5FF, #22C55E, #FFD600)',
                    }}
                  />
                </div>

                {/* Body: Opponent Avatar, Name, Badges & Dual-Ready Status */}
                <div className="mobile-match-found-body p-3 sm:p-5 flex flex-col gap-2.5 sm:gap-4 comic-halftone bg-[#10182E]/92 overflow-y-auto custom-scroll">
                  <div className="mobile-match-found-opp rounded-xl bg-[#0B1020] border-[2.5px] sm:border-[3px] border-black shadow-[4px_4px_0_#000] p-2.5 sm:p-4 flex items-center gap-3 sm:gap-4 shrink-0">
                    {/* Opponent Avatar */}
                    <div className="mobile-match-found-avatar relative w-14 h-14 sm:w-20 sm:h-20 rounded-2xl border-[3px] border-[#00E5FF] shadow-[4px_4px_0_#000] bg-[#151B2E] overflow-hidden shrink-0 flex items-center justify-center">
                      {opp.avatar ? (
                        <img
                          data-testid="match-found-opponent-avatar"
                          src={resolveAvatarUrl(opp.avatar)}
                          alt={opp.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div
                          data-testid="match-found-opponent-avatar"
                          className="w-full h-full bg-gradient-to-br from-[#FF2A85] to-[#7C3AED] flex items-center justify-center font-comic-title text-xl sm:text-3xl text-[#FFD600]"
                        >
                          {oppInitials}
                        </div>
                      )}
                      <span className="absolute -bottom-0.5 -right-0.5 px-1.5 py-0.5 rounded-tl-md bg-[#FFD600] border-t-2 border-l-2 border-black font-comic-num text-[9px] sm:text-[10.5px] font-black text-[#0B1020] leading-none">
                        LV.{opp.level}
                      </span>
                    </div>

                    {/* Opponent Name + Rank + Title */}
                    <div className="flex-1 min-w-0 text-left space-y-0.5 sm:space-y-1">
                      <div className="text-[9px] sm:text-[10.5px] font-black uppercase tracking-wider text-[#00E5FF]">
                        ⚔ {t('ĐỐI THỦ ĐƯỢC GHÉP', 'MATCHED OPPONENT')}
                      </div>
                      <div
                        data-testid="match-found-opponent-name"
                        className="font-comic-title text-base sm:text-2xl text-[#FFFDF5] uppercase leading-tight truncate drop-shadow-[2px_2px_0_#000]"
                      >
                        {opp.name}
                      </div>
                      {(opp.rankBadge || opp.equippedTitleId) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {opp.rankBadge && (
                            <RankBadge masteredCount={opp.rankBadge.masteredCount} size="xs" singleLang />
                          )}
                          {opp.equippedTitleId && (
                            <TitleBadge titleId={opp.equippedTitleId} size="xs" />
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Both Players Confirmation Status Strip */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] sm:text-xs font-black uppercase shrink-0">
                    <div
                      className={`mobile-match-found-status px-2.5 py-1.5 rounded-lg border-2 border-black text-center truncate ${
                        pendingMatch.myAccepted
                          ? 'bg-[#22C55E] text-[#0B1020]'
                          : 'bg-[#1E2742] text-[#FFD600]'
                      }`}
                    >
                      {pendingMatch.myAccepted
                        ? `✓ ${t('BẠN: ĐÃ ĐỒNG Ý', 'YOU: ACCEPTED')}`
                        : `⏳ ${t('BẠN: CHỜ XÁC NHẬN', 'YOU: PENDING')}`}
                    </div>
                    <div
                      className={`mobile-match-found-status px-2.5 py-1.5 rounded-lg border-2 border-black text-center truncate ${
                        pendingMatch.opponentAccepted
                          ? 'bg-[#22C55E] text-[#0B1020]'
                          : 'bg-[#1E2742] text-slate-300'
                      }`}
                    >
                      {pendingMatch.opponentAccepted
                        ? `✓ ${t('ĐỐI THỦ: ĐÃ ĐỒNG Ý', 'RIVAL: ACCEPTED')}`
                        : `⏳ ${t('ĐỐI THỦ: ĐANG CHỜ...', 'RIVAL: PENDING...')}`}
                    </div>
                  </div>

                  {/* Accept / Decline CTA Buttons */}
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-0.5 shrink-0">
                    <button
                      type="button"
                      data-testid="btn-decline-match"
                      onClick={() => onDeclineMatch(pendingMatch.matchId)}
                      className="mobile-match-found-btn comic-skew-btn py-2 sm:py-3 px-3 bg-[#FF3B30] hover:bg-[#FF5247] text-white font-comic-title text-xs sm:text-base uppercase cursor-pointer"
                    >
                      <span>✕ {t('TỪ CHỐI', 'DECLINE')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={pendingMatch.myAccepted}
                      data-testid="btn-accept-match"
                      onClick={() => onAcceptMatch(pendingMatch.matchId)}
                      className="mobile-match-found-btn comic-skew-btn py-2 sm:py-3 px-3 bg-[#22C55E] hover:bg-[#34D399] disabled:opacity-70 text-[#0B1020] font-comic-title text-xs sm:text-base uppercase cursor-pointer"
                    >
                      <span>
                        {pendingMatch.myAccepted
                          ? `✓ ${t('ĐÃ ĐỒNG Ý...', 'ACCEPTED...')}`
                          : `✓ ${t('ĐỒNG Ý GHÉP TRẬN', 'ACCEPT MATCH')}`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* 2-Minute Matchmaking Wait Recommendation Overlay */}
        {showQueueAiPrompt && !pendingMatch && (
          <div
            data-testid="queue-timeout-prompt"
            className="fixed inset-0 z-50 bg-[#0B0E18]/82 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="comic-panel-lg rounded-2xl w-full max-w-lg bg-[#151B2E] overflow-hidden">
              <div className="px-4 sm:px-5 py-3 bg-[#FFE600] border-b-[3.5px] border-[#0B0E18] flex items-center justify-between gap-2">
                <h3 className="font-comic-title text-sm sm:text-lg text-[#0B0E18] uppercase">
                  ⏱ {t('ĐÃ TÌM TRẬN HƠN 2 PHÚT!', 'WAITING OVER 2 MINUTES!')}
                </h3>
                <span className="px-2.5 py-0.5 rounded-lg bg-[#0B0E18] text-[#00E5FF] font-comic-num text-xs sm:text-sm font-black">
                  {queueMmSs}
                </span>
              </div>
              <div className="p-4 sm:p-5 space-y-4 text-slate-100">
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  {t(
                    'Hiện tại có ít võ sĩ đang tìm trận Online cùng lúc. Bạn muốn tiếp tục chờ ghép cặp hay chuyển ngay sang chế độ Đấu với Máy (Offline) để vào trận liền tay?',
                    'There are few online opponents queuing right now. Would you like to keep waiting, or jump straight into VS AI (Offline) mode?',
                  )}
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="btn-queue-continue"
                    onClick={() => {
                      soundEngine.playClick();
                      setTimeoutPromptDismissed(true);
                    }}
                    className="comic-skew-btn flex-1 py-2.5 bg-[#FFFDF5] text-[#0B0E18] font-black text-xs sm:text-sm uppercase cursor-pointer"
                  >
                    <span>⏳ {t('TIẾP TỤC CHỜ', 'CONTINUE WAITING')}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="btn-queue-switch-ai"
                    onClick={() => {
                      soundEngine.playSelect();
                      onSwitchToOffline();
                    }}
                    className="comic-skew-btn flex-1 py-2.5 bg-[#00E5FF] text-[#0B0E18] font-comic-title text-xs sm:text-sm uppercase cursor-pointer"
                  >
                    <span>🤖 {t('CHUYỂN SANG ĐẤU VỚI MÁY', 'SWITCH TO VS AI')}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Phase 2: 2-Player Versus Poster Lobby + Comic Speech-Bubble Chat
  const me = mySlot === 'p1' ? room.members.p1 : room.members.p2;
  const opponent = mySlot === 'p1' ? room.members.p2 : room.members.p1;
  const opponentBlocked = Boolean(opponent && blockedSet.has(opponent.uid));
  const p1 = room.members.p1;
  const p2 = room.members.p2;
  const unionTotal = new Set([...p1.unlockedArenas, ...(p2?.unlockedArenas || [])]).size;

  return (
    <div className="mobile-room-shell relative flex-1 flex flex-col gap-1.5 sm:gap-2.5 p-2 sm:p-4 overflow-hidden bg-[#0B1020]">
      <img
        src={ONLINE_LOBBY_OUTER_BG_URL}
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-center opacity-78 pointer-events-none select-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(circle at 50% 50%, rgba(11,16,32,0.34) 0%, rgba(6,9,19,0.68) 100%)' }}
      />

      {/* Top Room Sticker Header Bar */}
      <div className="mobile-room-topbar relative z-10 flex items-center justify-between gap-2 sm:gap-3 px-2 sm:px-4 py-1 sm:py-2 rounded-xl comic-panel bg-[#151B2E]/92 shrink-0">
        <button
          onClick={() => {
            soundEngine.playBack();
            onLeaveRoom();
          }}
          className="comic-skew-btn mobile-topbar-btn px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-[#FF3B30] text-white font-black text-[10px] sm:text-xs uppercase cursor-pointer whitespace-nowrap shrink-0"
        >
          <span>← {t('RỜI PHÒNG', 'LEAVE')}</span>
        </button>

        {/* Room Code Sticker */}
        <div className="flex items-center gap-1.5 sm:gap-3 px-2.5 sm:px-4 py-0.5 sm:py-1 rounded-lg bg-[#FFE600] border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] sm:shadow-[3px_3px_0_#0B0E18] comic-skew shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-3">
            <div className="flex items-center lg:flex-col lg:items-start gap-1.5 lg:gap-0">
              <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-[#0B0E18] leading-none whitespace-nowrap">
                {t('MÃ PHÒNG', 'CODE')}
              </div>
              <span
                data-testid="room-code-display"
                className="font-comic-num text-sm sm:text-lg lg:text-2xl font-bold tracking-[0.18em] text-[#0B0E18] leading-none whitespace-nowrap"
              >
                {room.code}
              </span>
            </div>
            <button
              onClick={handleCopyCode}
              className="comic-btn-sm px-2 sm:px-3 py-0.5 sm:py-1 rounded bg-[#0B0E18] text-[#FFE600] text-[9px] sm:text-xs font-black uppercase cursor-pointer whitespace-nowrap"
            >
              {copied ? t('✓ ĐÃ CHÉP', '✓ COPIED') : t('SAO CHÉP', 'COPY')}
            </button>
          </div>
        </div>

        {/* Room Mode (Ranked vs Friendly) + Status Stamp */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            data-testid="room-ranked-badge"
            className={`px-2 sm:px-3 py-0.5 sm:py-1.5 border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[9px] sm:text-xs font-black uppercase whitespace-nowrap ${
              room.isRankedMatch ? 'bg-[#FFE600] text-[#0B0E18]' : 'bg-[#1E2742] text-slate-200'
            }`}
          >
            <span>{room.isRankedMatch ? t('🏆 XẾP HẠNG', '🏆 RANKED') : t('🤝 GIAO HỮU', '🤝 FRIENDLY')}</span>
          </div>
          <div
            className={`hidden lg:block px-3.5 py-1.5 border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew text-xs font-black uppercase whitespace-nowrap ${
              p2 ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#00E5FF] text-[#0B0E18]'
            }`}
          >
            <span>
              {p2
                ? t('✓ ĐỦ 2 NGƯỜI — BẤM SẴN SÀNG', '✓ 2 PLAYERS READY — PRESS READY')
                : t('⏳ CHỜ ĐỐI THỦ VÀO PHÒNG', '⏳ WAITING FOR OPPONENT')}
            </span>
          </div>
        </div>
      </div>

      {/* Main Split: Left 7 cols (P1 vs P2 Poster + Ready) | Right 5 cols (Speech Bubble Chat) */}
      <div className="relative z-10 flex-1 grid grid-cols-12 gap-2 sm:gap-3.5 overflow-hidden min-h-0">
        <div className="col-span-12 min-[560px]:col-span-7 flex flex-col justify-between gap-1.5 sm:gap-2.5 min-h-0">
          {/* P1 + Comic VS Starburst + P2 */}
          <div className="relative flex-1 grid grid-cols-2 gap-2 sm:gap-5 md:p-2 items-stretch min-h-0">
            <div className="hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-[clamp(30px,min(4.2vw,8.5vh),108px)] h-[clamp(30px,min(4.2vw,8.5vh),108px)] items-center justify-center pointer-events-none">
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full drop-shadow-[4px_4px_0_#0B0E18]">
                <polygon
                  points="50,2 62,20 84,10 80,32 98,42 82,58 94,78 72,78 64,98 48,84 28,96 28,74 6,72 18,52 4,34 26,30 22,8 42,20"
                  fill="#FFE600"
                  stroke="#0B0E18"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="relative z-10 font-comic-title text-[clamp(10px,min(1.5vw,2.8vh),36px)] text-[#0B0E18] -rotate-6">
                VS
              </span>
            </div>

            {[
              { slot: 'p1' as const, member: p1, isHost: true },
              { slot: 'p2' as const, member: p2, isHost: false },
            ].map(({ slot, member, isHost }) => {
              const isOppCard = Boolean(member && mySlot && mySlot !== slot);
              const isCardBlocked = Boolean(member && blockedSet.has(member.uid));
              const memberTier = member ? getRankTier(member.rankBadge?.masteredCount ?? 0) : null;
              const cardBgUrl = isHost ? READY_P1_BG_URL : READY_P2_BG_URL;
              return (
                <div key={slot} className="relative flex flex-col min-w-0 min-h-0">
                  {/* Ornate 3:4 Rank Card Border Overlay on Desktop/Tablet (wings & crown wrap cleanly outside card) */}
                  {memberTier && (
                    <img
                      src={getReadyRankBorderUrl(memberTier.id)}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="mobile-hide-short hidden md:block absolute -inset-[10px] w-[calc(100%+20px)] h-[calc(100%+20px)] object-fill pointer-events-none select-none z-20 drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]"
                    />
                  )}
                  <div className="mobile-room-player-card relative flex-1 rounded-xl sm:rounded-2xl p-[clamp(6px,1.5vh,28px)] md:px-[clamp(22px,2.4vw,38px)] md:pt-[clamp(28px,4.6vh,48px)] md:pb-[clamp(20px,3vh,36px)] flex flex-col items-center justify-between text-center comic-panel overflow-hidden min-w-0 bg-[#0B1020]">
                    <img
                      src={cardBgUrl}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-cover object-center opacity-92 pointer-events-none select-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#0B1020]/30 via-[#0B1020]/20 to-[#0B1020]/70 pointer-events-none" />

                    {/* Role Sticker */}
                    <span
                      className={`mobile-room-role-badge relative z-10 mt-0.5 sm:mt-1 px-[clamp(7px,1.1vw,18px)] py-[clamp(1.5px,0.4vh,7px)] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(8px,min(0.85vw,2vh),14px)] font-black uppercase shrink-0 ${
                        isHost ? 'bg-[#00E5FF] text-[#0B0E18]' : 'bg-[#FF2A85] text-white'
                      }`}
                    >
                      <span>{isHost ? t('★ CHỦ PHÒNG • P1', '★ HOST • P1') : t('KHÁCH • P2', 'GUEST • P2')}</span>
                    </span>

                    {member ? (
                      <>
                        <div className="mobile-room-avatar relative z-10 my-0.5 w-[clamp(44px,min(7.2vw,13vh),146px)] h-[clamp(44px,min(7.2vw,13vh),146px)] rounded-xl sm:rounded-2xl overflow-hidden border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] bg-[#0B0E18] shrink-0">
                          <img
                            src={resolveAvatarUrl(member.avatar)}
                            alt={member.name}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="relative z-10 flex-1 min-w-0 max-w-full w-full flex flex-col items-center [@media(max-height:450px)]:items-start justify-center gap-0.5 sm:gap-1">
                          <div className="text-[clamp(10.5px,min(1.25vw,2.5vh),24px)] font-black text-[#FFFDF5] uppercase tracking-tight comic-stroke-xs truncate max-w-full">
                            {member.name} {mySlot === slot && <span className="text-[0.72em] text-[#FFE600]">({t('BẠN', 'YOU')})</span>}
                          </div>
                          <div className="flex flex-wrap items-center justify-center [@media(max-height:450px)]:justify-start gap-1 max-w-full">
                            <div className="inline-block px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[clamp(8.5px,min(0.85vw,2vh),15px)] font-bold text-[#0B0E18] leading-none shrink-0">
                              {t(`CẤP ${member.level}`, `LV.${member.level}`)}
                            </div>
                            {member.rankBadge && (
                              <RankBadge
                                masteredCount={member.rankBadge.masteredCount}
                                size="xs"
                                showTitle={false}
                                showCount
                                singleLang
                              />
                            )}
                          </div>
                          {member.equippedTitleId && (
                            <div className="max-w-full flex justify-center [@media(max-height:450px)]:justify-start">
                              <TitleBadge titleId={member.equippedTitleId} size="xs" />
                            </div>
                          )}

                          {/* Ready Ink Stamp + Opponent UGC Safety Micro-Controls */}
                          <div className="flex flex-wrap items-center justify-center [@media(max-height:450px)]:justify-start gap-1 pt-0.5 shrink-0">
                            <div
                              className={`px-[clamp(6px,1.1vw,20px)] py-[clamp(1.5px,0.4vh,8px)] border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-title text-[clamp(8px,min(0.9vw,2vh),16px)] uppercase -rotate-1 ${
                                member.ready ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#0E1322]/90 text-slate-200'
                              }`}
                            >
                              {member.ready ? t('✓ SẴN SÀNG!', '✓ READY!') : t('CHƯA SẴN SÀNG', 'NOT READY')}
                            </div>
                            {isOppCard && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  data-testid="btn-report-opponent"
                                  onClick={() => openReportModal({ targetUid: member.uid, targetName: member.name })}
                                  title={t('Báo cáo người chơi này', 'Report this player')}
                                  className="comic-btn-sm px-1.5 py-0.5 rounded bg-[#1E2742] hover:bg-[#FF3B30] text-[#FFFDF5] text-[8.5px] sm:text-[10px] font-black uppercase cursor-pointer"
                                >
                                  🚩 {t('Báo cáo', 'Report')}
                                </button>
                                <button
                                  type="button"
                                  data-testid="btn-block-opponent"
                                  onClick={() => {
                                    soundEngine.playClick();
                                    onToggleBlockUser(member.uid, !isCardBlocked);
                                  }}
                                  title={
                                    isCardBlocked
                                      ? t('Bỏ chặn tin nhắn từ người chơi này', 'Unblock messages from this player')
                                      : t('Chặn tin nhắn từ người chơi này', 'Block messages from this player')
                                  }
                                  className={`comic-btn-sm px-1.5 py-0.5 rounded text-[8.5px] sm:text-[10px] font-black uppercase cursor-pointer ${
                                    isCardBlocked
                                      ? 'bg-[#FF3B30] text-white'
                                      : 'bg-[#1E2742] hover:bg-[#FFE600] hover:text-[#0B0E18] text-slate-200'
                                  }`}
                                >
                                  {isCardBlocked ? t('🚫 Đã chặn', '🚫 Blocked') : t('🚫 Chặn', '🚫 Block')}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="mobile-hide-short relative z-10 w-full grid grid-cols-2 gap-1.5 sm:gap-2 pt-0.5">
                          <div className="p-[clamp(4px,0.8vh,12px)] rounded-lg sm:rounded-xl bg-[#0E1322]/85 border-2 border-[#0B0E18]">
                            <div className="text-[clamp(8px,0.78vw,12px)] text-slate-300 font-black uppercase">{t('TƯỚNG', 'FIGHTERS')}</div>
                            <div className="font-comic-num text-[clamp(12px,min(1.3vw,2.6vh),22px)] font-bold text-[#00E5FF]">
                              {member.unlockedChars.length}
                            </div>
                          </div>
                          <div className="p-[clamp(4px,0.8vh,12px)] rounded-lg sm:rounded-xl bg-[#0E1322]/85 border-2 border-[#0B0E18]">
                            <div className="text-[clamp(8px,0.78vw,12px)] text-slate-300 font-black uppercase">{t('SÀN ĐẤU', 'ARENAS')}</div>
                            <div className="font-comic-num text-[clamp(12px,min(1.3vw,2.6vh),22px)] font-bold text-[#FFE600]">
                              {member.unlockedArenas.length}
                            </div>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="mobile-room-waiting relative z-10 flex-1 flex flex-col items-center justify-center gap-1.5 py-1">
                        <div className="mobile-room-waiting-q w-[clamp(42px,min(7vw,13vh),136px)] h-[clamp(42px,min(7vw,13vh),136px)] rounded-xl sm:rounded-2xl border-[3px] border-dashed border-[#FFE600] bg-[#0E1322]/88 flex items-center justify-center font-comic-title text-[clamp(22px,3.2vw,60px)] text-[#FFE600] animate-pulse shrink-0">
                          ?
                        </div>
                        <div className="min-w-0">
                          <div className="text-[clamp(10px,1.2vw,22px)] font-black text-[#FFFDF5] uppercase truncate">
                            {t('Chờ Đối Thủ', 'Waiting for Opponent')}
                          </div>
                          <div className="text-[clamp(9px,0.95vw,16px)] font-semibold text-slate-200">
                            {t('Mã', 'Code')} <span className="font-comic-num text-[#FFE600] font-bold">{room.code}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Union Pool Info + Tactile Ready CTA */}
          <div className="comic-panel rounded-xl px-2.5 sm:px-4 py-1 sm:py-2 bg-[#1E2742]/94 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
            <div className="text-[10px] sm:text-xs min-w-0">
              <div className="font-black text-[#00E5FF] uppercase truncate">
                {t('Kho sàn gộp:', 'Shared arenas:')}{' '}
                <span className="font-comic-num text-[#FFE600]">{unionTotal}</span> {t('sàn', 'arenas')}
              </div>
              <div className="mobile-hide-short text-[11px] font-semibold text-slate-200 truncate">
                {p2
                  ? t('Cả 2 người cùng bấm SẴN SÀNG để Chủ phòng chọn lĩnh vực.', 'Both players press READY so the Host can choose a field.')
                  : t('Đợi người chơi thứ 2 vào phòng.', 'Waiting for player 2 to join the room.')}
              </div>
            </div>

            <button
              disabled={!p2 || !me}
              onClick={() => {
                if (!me) return;
                if (me.ready) soundEngine.playBack();
                else soundEngine.playSelect();
                onToggleReady(!me.ready);
              }}
              data-testid="btn-room-ready"
              className={`comic-skew-btn px-3.5 sm:px-6 py-1 sm:py-2 disabled:opacity-40 font-comic-title text-[10.5px] sm:text-sm uppercase cursor-pointer shrink-0 ${
                me?.ready ? 'bg-[#FFE600] text-[#0B0E18]' : 'bg-[#22C55E] text-[#0B0E18]'
              }`}
            >
              <span>{me?.ready ? t('✕ HỦY SẴN SÀNG', '✕ UNREADY') : t('✓ SẴN SÀNG!', '✓ READY!')}</span>
            </button>
          </div>
        </div>

        {/* Right 5 cols: Comic Speech-Bubble Chat Panel + UGC Moderation */}
        <div className="col-span-12 min-[560px]:col-span-5 comic-panel rounded-xl sm:rounded-2xl bg-[#0E1322] flex flex-col overflow-hidden min-h-0 min-w-0">
          <div className="px-2 sm:px-3 py-1 sm:py-1.5 bg-[#FFE600] border-b-[2px] sm:border-b-[3px] border-[#0B0E18] flex items-center justify-between gap-1.5 shrink-0">
            <h3 className="font-comic-title text-[10px] sm:text-xs text-[#0B0E18] uppercase truncate">
              💬 {t('CHAT BÀN LUẬN CHỦ ĐỀ', 'LOBBY TOPIC CHAT')}
            </h3>
            <span
              className="px-1.5 py-0.5 rounded bg-[#0B0E18] text-[#00E5FF] text-[8px] sm:text-[9.5px] font-black uppercase whitespace-nowrap shrink-0"
              title={t('Bộ lọc ngôn từ VI/EN & Báo cáo/Chặn đang hoạt động', 'Bilingual VI/EN profanity filter & Report/Block active')}
            >
              🛡 {t('AN TOÀN', 'SAFE')}
            </span>
          </div>

          {/* Moderation warning / blocked toast */}
          {moderationNotice && (
            <div
              data-testid="chat-moderation-notice"
              className={`px-2.5 py-1 border-b-2 border-[#0B0E18] flex items-center justify-between gap-2 text-[9.5px] sm:text-[11px] font-extrabold shrink-0 ${
                moderationNotice.level === 'blocked'
                  ? 'bg-[#FF3B30] text-white'
                  : 'bg-[#F59E0B] text-[#0B0E18]'
              }`}
            >
              <span className="leading-snug">
                {moderationNotice.level === 'blocked' ? '⛔ ' : '⚠️ '}
                {moderationNotice.message}
              </span>
              <button
                type="button"
                onClick={onDismissModerationNotice}
                className="px-1.5 py-0.5 rounded bg-[#0B0E18]/25 hover:bg-[#0B0E18]/40 text-xs font-black cursor-pointer shrink-0"
                aria-label="Dismiss notice"
              >
                ×
              </button>
            </div>
          )}

          {/* Active blocked-opponent indicator bar */}
          {opponent && opponentBlocked && (
            <div
              data-testid="chat-blocked-banner"
              className="px-2.5 py-1 bg-[#1E2742] border-b-2 border-[#0B0E18] flex items-center justify-between gap-2 text-[9.5px] sm:text-[10.5px] font-bold text-slate-200 shrink-0"
            >
              <span className="truncate">
                🚫 {t(`Đang chặn tin nhắn từ ${opponent.name}`, `Blocking messages from ${opponent.name}`)}
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onToggleBlockUser(opponent.uid, false);
                }}
                className="px-2 py-0.5 rounded bg-[#FFE600] text-[#0B0E18] font-black uppercase text-[9px] cursor-pointer shrink-0"
              >
                {t('Bỏ chặn', 'Unblock')}
              </button>
            </div>
          )}

          <div
            className="flex-1 p-1.5 sm:p-2.5 overflow-y-auto custom-scroll space-y-1 sm:space-y-2 bg-[#0E1322] min-h-[44px]"
            style={{
              backgroundImage: `url('${READY_CHAT_BG_URL}')`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }}
          >
            {room.chat.map((m) => {
              if (m.senderSlot === 'system') {
                return (
                  <div
                    key={m.id}
                    className="mx-auto px-2 py-0.5 rounded-lg bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[9px] sm:text-[11px] font-black text-[#0B0E18] text-center"
                  >
                    ★ {m.text}
                  </div>
                );
              }
              const isMine = m.senderSlot === mySlot;
              const isP1 = m.senderSlot === 'p1';
              const msgUid = m.senderUid || (isP1 ? p1.uid : p2?.uid) || '';
              const isHiddenByBlock = !isMine && Boolean(msgUid && blockedSet.has(msgUid));

              if (isHiddenByBlock) {
                return (
                  <div key={m.id} className="flex flex-col items-start">
                    <div
                      data-testid="chat-hidden-blocked-msg"
                      className="max-w-[92%] px-2.5 py-1 rounded-xl bg-[#1E2742]/90 border-2 border-dashed border-slate-500 text-[10px] font-bold text-slate-300 flex items-center gap-2"
                    >
                      <span>🚫 {t('Đã ẩn tin nhắn từ người chơi bị chặn', 'Message hidden from blocked player')}</span>
                    </div>
                  </div>
                );
              }

              return (
                <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 mb-0.5 px-1">
                    <span
                      className={`text-[8.5px] sm:text-[10px] font-black uppercase ${
                        isP1 ? 'text-[#00E5FF]' : 'text-[#FF2A85]'
                      }`}
                    >
                      {m.senderName} {isP1 ? t('(Chủ phòng)', '(Host)') : t('(Khách)', '(Guest)')}
                    </span>
                    {m.censored && (
                      <span className="text-[8.5px] font-extrabold text-amber-300 uppercase">
                        {t('(đã lọc)', '(filtered)')}
                      </span>
                    )}
                    {!isMine && msgUid && (
                      <button
                        type="button"
                        data-testid="btn-report-msg"
                        onClick={() =>
                          openReportModal({
                            targetUid: msgUid,
                            targetName: m.senderName,
                            messageId: m.id,
                            messageText: m.text,
                          })
                        }
                        title={t('Báo cáo tin nhắn này', 'Report this message')}
                        className="text-[10px] opacity-75 hover:opacity-100 hover:scale-110 transition cursor-pointer"
                      >
                        🚩
                      </button>
                    )}
                  </div>
                  <div
                    className={`max-w-[88%] px-2 sm:px-3 py-1 rounded-2xl border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[10px] sm:text-xs font-semibold text-[#0B0E18] break-words ${
                      isP1
                        ? 'bg-[#FFFDF5] border-l-[5px] border-l-[#00E5FF] rounded-tl-sm'
                        : 'bg-[#FFFDF5] border-r-[5px] border-r-[#FF2A85] rounded-tr-sm'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>

          {/* Quick Topic Comic Chips — smooth touch-scrollable row on mobile without overflow */}
          <div className="px-1.5 py-1 flex flex-nowrap lg:flex-wrap overflow-x-auto no-scrollbar gap-1 border-t-[2px] border-[#0B0E18] bg-[#151B2E] shrink-0 min-w-0 w-full">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onSendChat(chip);
                }}
                className="comic-btn-sm px-2 py-0.5 rounded-md bg-[#1E2742] hover:bg-[#00E5FF] hover:text-[#0B0E18] text-[8.5px] sm:text-[10px] font-extrabold text-[#FFFDF5] cursor-pointer whitespace-nowrap shrink-0"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleChatSubmit} className="p-1 sm:p-2 flex items-center gap-1 sm:gap-2 bg-[#151B2E] shrink-0">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={240}
              placeholder={t('Nhập tin nhắn...', 'Type a message...')}
              data-testid="input-room-chat"
              className="mobile-compact-input flex-1 min-w-0 px-2 py-1 sm:py-1.5 rounded-lg bg-[#FFFDF5] border-[2px] sm:border-[3px] border-[#0B0E18] outline-none text-[11px] sm:text-xs font-semibold text-[#0B0E18] placeholder:text-slate-500"
            />
            <button
              type="submit"
              data-testid="btn-send-chat"
              className="comic-btn-sm px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg bg-[#00E5FF] text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer shrink-0 whitespace-nowrap"
            >
              {t('GỬI →', 'SEND →')}
            </button>
          </form>
        </div>
      </div>

      {/* Neo-Comic UGC Report Modal */}
      {reportDraft && (
        <div
          className="fixed inset-0 z-50 bg-[#0B0E18]/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={closeReportModal}
        >
          <div
            data-testid="ugc-report-modal"
            className="w-full max-w-md max-h-[92vh] overflow-y-auto custom-scroll comic-panel-lg rounded-2xl bg-[#151B2E] p-4 sm:p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b-[3px] border-[#0B0E18]">
              <h3 className="font-comic-title text-sm sm:text-base text-[#FFE600] uppercase">
                🚩 {t('BÁO CÁO VI PHẠM', 'REPORT VIOLATION')}
              </h3>
              <button
                type="button"
                onClick={closeReportModal}
                className="comic-btn-sm px-2.5 py-1 rounded bg-[#0E1322] text-slate-200 text-xs font-black uppercase cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="text-xs font-bold text-slate-200">
              {t('Đối tượng:', 'Player:')}{' '}
              <span className="text-[#00E5FF] font-black uppercase">{reportDraft.targetName}</span>
            </div>

            {reportDraft.messageText && (
              <div className="p-2.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] text-xs text-slate-200 italic break-words">
                “{reportDraft.messageText}”
              </div>
            )}

            {reportResult?.ok ? (
              <div data-testid="ugc-report-success" className="space-y-3">
                <div className="p-3 rounded-xl bg-[#22C55E]/20 border-[2.5px] border-[#22C55E] text-xs font-bold text-emerald-100 leading-relaxed">
                  ✓ {t(
                    'Đã ghi nhận báo cáo vi phạm. Cảm ơn bạn đã góp phần giữ Đấu Trường Tri Thức văn minh và an toàn!',
                    'Your report has been recorded. Thank you for helping keep Knowledge Arena safe and friendly!',
                  )}
                  <div className="mt-1 text-[10px] font-mono text-emerald-300">
                    ID: {reportResult.reportId}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {!blockedSet.has(reportDraft.targetUid) && (
                    <button
                      type="button"
                      data-testid="btn-report-also-block"
                      onClick={() => {
                        soundEngine.playClick();
                        onToggleBlockUser(reportDraft.targetUid, true);
                        closeReportModal();
                      }}
                      className="comic-btn-sm px-3 py-1.5 rounded-lg bg-[#FF3B30] text-white text-xs font-black uppercase cursor-pointer"
                    >
                      🚫 {t('Chặn luôn người chơi này', 'Also Block Player')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={closeReportModal}
                    className="comic-btn-sm px-3.5 py-1.5 rounded-lg bg-[#FFE600] text-[#0B0E18] text-xs font-black uppercase cursor-pointer"
                  >
                    {t('ĐÓNG', 'CLOSE')}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitReport} className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-black text-slate-300 uppercase">
                    {t('Chọn lý do báo cáo:', 'Select reason:')}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {UGC_REPORT_REASONS.map((opt) => {
                      const active = reportReason === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`report-reason-${opt.id}`}
                          onClick={() => {
                            soundEngine.playClick();
                            setReportReason(opt.id);
                          }}
                          className={`text-left px-3 py-2 rounded-xl border-[2.5px] border-[#0B0E18] text-xs font-extrabold transition cursor-pointer ${
                            active
                              ? 'bg-[#FFE600] text-[#0B0E18] shadow-[3px_3px_0_#0B0E18]'
                              : 'bg-[#1E2742] text-slate-200 hover:bg-[#273255]'
                          }`}
                        >
                          {active ? '● ' : '○ '}
                          {isEn ? opt.labelEn : opt.labelVi}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <textarea
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    maxLength={300}
                    rows={2}
                    placeholder={t('Ghi chú thêm (không bắt buộc)...', 'Additional details (optional)...')}
                    className="w-full px-3 py-2 rounded-xl bg-[#FFFDF5] border-[2.5px] border-[#0B0E18] outline-none text-xs font-semibold text-[#0B0E18] placeholder:text-slate-500 resize-none"
                  />
                </div>

                {reportResult && !reportResult.ok && (
                  <div className="p-2 rounded-lg bg-[#FF3B30] border-2 border-[#0B0E18] text-[11px] font-black text-white">
                    ⚠ {reportResult.error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={closeReportModal}
                    className="comic-btn-sm px-3 py-1.5 rounded-lg bg-[#1E2742] text-slate-200 text-xs font-black uppercase cursor-pointer"
                  >
                    {t('HỦY', 'CANCEL')}
                  </button>
                  <button
                    type="submit"
                    disabled={reportSubmitting}
                    data-testid="btn-submit-report"
                    className="comic-skew-btn px-4 py-1.5 bg-[#FF3B30] disabled:opacity-50 text-white text-xs font-black uppercase cursor-pointer"
                  >
                    <span>{reportSubmitting ? t('ĐANG GỬI...', 'SUBMITTING...') : t('GỬI BÁO CÁO', 'SUBMIT REPORT')}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
