import React, { useEffect, useMemo, useRef, useState } from 'react';
import { UGC_REPORT_REASONS, type UgcReportReason } from '@shared/moderation';
import type { RoomSnapshot, Side, UgcReportPayload } from '@shared/protocol';
import { getCurrentSeasonInfo, normalizeRankingState, RANKING_RULES } from '@shared/ranking';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { copyTextSafely } from '../services/iosSafari';
import { soundEngine } from '../engine/SoundEngine';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { RankBadge } from '../components/RankBadge';
import { TitleBadge } from '../components/TitleBadge';

interface OnlineLobbyScreenProps {
  room: RoomSnapshot | null;
  mySlot: Side | null;
  queued: boolean;
  error: string | null;
  blockedUids: string[];
  moderationNotice: { id: number; level: 'warn' | 'blocked'; message: string } | null;
  onDismissModerationNotice: () => void;
  onToggleBlockUser: (targetUid: string, blocked: boolean) => void;
  onReportUser: (payload: UgcReportPayload) => Promise<{ ok: true; reportId: string } | { ok: false; error: string }>;
  onQuickMatch: () => void;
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

const MODE_ONLINE_BG = '/assets/neo_comic/modes/online.webp';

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

export const OnlineLobbyScreen: React.FC<OnlineLobbyScreenProps> = ({
  room,
  mySlot,
  queued,
  error,
  blockedUids,
  moderationNotice,
  onDismissModerationNotice,
  onToggleBlockUser,
  onReportUser,
  onQuickMatch,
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
  const { isEn, t } = useLanguage();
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
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const hadP2Ref = useRef(Boolean(room?.members.p2));
  const quickChips = isEn ? QUICK_CHIPS_EN : QUICK_CHIPS_VI;
  const blockedSet = useMemo(() => new Set(blockedUids), [blockedUids]);
  const myRanking = useMemo(() => normalizeRankingState(profile.ranking), [profile.ranking]);
  const season = useMemo(() => getCurrentSeasonInfo(), []);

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

  // Phase 1: Online Matchmaking Hub (Quick Match Ranked / Create Room Friendly / Join by Code Friendly)
  if (!room) {
    return (
      <div className="relative flex-1 flex flex-col items-center justify-center px-[2%] sm:px-[3%] py-[1%] sm:py-[1.6%] overflow-hidden bg-[#151B2E]">
        <img
          src={MODE_ONLINE_BG}
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-42"
        />
        <div className="absolute inset-0 bg-[#151B2E]/68 comic-halftone pointer-events-none" />

        <div className="relative z-10 w-full h-full comic-panel-lg rounded-xl sm:rounded-2xl px-[clamp(10px,2.2vw,42px)] py-[clamp(6px,1.5vh,30px)] flex flex-col justify-between gap-[clamp(5px,1.1vh,20px)] overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2.5 bg-[#FF2A85] border-b-[2px] sm:border-b-[3px] border-[#0B0E18]" />

          {/* Header + Season Rank & Top 100 Strip */}
          <div className="flex flex-col gap-[clamp(4px,0.7vh,10px)] pt-0.5 shrink-0">
            <div className="text-center">
              <span className="mobile-hide-short inline-block px-[clamp(12px,1.4vw,26px)] py-[clamp(2px,0.4vh,6px)] bg-[#FF2A85] border-[2.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew text-[clamp(9.5px,0.85vw,15px)] font-black tracking-[0.16em] text-white uppercase">
                <span>{t('SẢNH ĐẤU ONLINE • XẾP HẠNG & GIAO HỮU 1VS1', 'ONLINE LOBBY • RANKED & FRIENDLY 1VS1')}</span>
              </span>
              <h2 className="font-comic-title text-[clamp(16px,min(2.6vw,4.8vh),48px)] leading-tight text-[#FFE600] comic-stroke-md -skew-x-6 mt-[clamp(2px,0.4vh,8px)] uppercase">
                {t('TÌM TRẬN NHANH & PHÒNG RIÊNG', 'QUICK MATCH & PRIVATE ROOMS')}
              </h2>
            </div>

            {/* Compact Season Ranking & Top 100 Leaderboard Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#0E1322]/95 border-[2.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18]">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                {isGuest ? (
                  <span className="text-[10px] sm:text-xs font-extrabold text-slate-200 truncate">
                    🔒{' '}
                    {t(
                      'Đăng nhập Gmail để tính Bậc Xếp Hạng, Điểm Tri Thức (KP) & lên Top 100!',
                      'Sign in with Gmail to earn Rank, Knowledge Points (KP) & Top 100!',
                    )}
                  </span>
                ) : (
                  <>
                    <RankBadge masteredCount={myRanking.masteredCount} size="xs" showCount />
                    <span className="px-2 py-0.5 rounded bg-[#1E2742] border border-[#0B0E18] font-comic-num text-[10px] sm:text-xs font-bold text-[#22C55E]">
                      ⚔ {myRanking.winsInTitle}/{RANKING_RULES.WINS_PER_TITLE} {t('thắng', 'W')}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#1E2742] border border-[#0B0E18] font-comic-num text-[10px] sm:text-xs font-bold text-[#00E5FF]">
                      ✦ {myRanking.kpBuffer}/{RANKING_RULES.KP_PER_TITLE} KP
                    </span>
                  </>
                )}
                <span className="hidden lg:inline-block px-2 py-0.5 rounded bg-[#FFE600]/15 border border-[#FFE600]/50 font-comic-num text-[10px] font-bold text-[#FFE600]">
                  {t(`MÙA ${season.seasonNumber} • CÒN ${season.daysRemaining} NGÀY`, `S${season.seasonNumber} • ${season.daysRemaining}D LEFT`)}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="btn-open-rank-roadmap"
                  onClick={() => onOpenLeaderboard('roadmap')}
                  className="comic-btn-sm px-2.5 sm:px-3 py-1 rounded-lg bg-[#1E2742] hover:bg-[#2A375D] text-[#00E5FF] font-black text-[9.5px] sm:text-[11px] uppercase cursor-pointer"
                >
                  📜 {t('5 BẬC RANK', 'RANK TIERS')}
                </button>
                <button
                  type="button"
                  data-testid="btn-open-leaderboard"
                  onClick={() => onOpenLeaderboard('leaderboard')}
                  className="comic-btn-sm px-2.5 sm:px-3.5 py-1 rounded-lg bg-[#FFE600] text-[#0B0E18] font-black text-[9.5px] sm:text-[11px] uppercase cursor-pointer"
                >
                  🏆 {t('TOP 100 XẾP HẠNG', 'TOP 100')}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="comic-panel-sm px-4 py-1 rounded-xl bg-[#FF3B30] text-white text-[clamp(11px,1vw,16px)] font-black text-center shrink-0">
              ⚠ {error}
            </div>
          )}

          {/* 3 Large Spacious Neo-Comic Action Panels */}
          <div className="flex-1 grid grid-cols-1 min-[560px]:grid-cols-3 gap-[clamp(8px,1.8vw,34px)] items-stretch min-h-0">
            {/* Quick Match (RANKED) */}
            <div className="comic-panel rounded-xl sm:rounded-2xl px-[clamp(10px,1.9vw,32px)] py-[clamp(8px,1.4vh,28px)] bg-[#1E2742] comic-halftone-cyan flex flex-col justify-between gap-[clamp(5px,0.9vh,18px)] relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#00E5FF] border-b-2 border-[#0B0E18]" />
              <div className="text-center pt-1 flex flex-col items-center gap-[clamp(3px,0.75vh,14px)]">
                <div className="mobile-hide-short w-[clamp(34px,5.4vh,74px)] h-[clamp(34px,5.4vh,74px)] rounded-xl sm:rounded-2xl bg-[#00E5FF] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] flex items-center justify-center text-[clamp(17px,2.8vh,38px)] -rotate-3 shrink-0">
                  ⚡
                </div>
                <span className="inline-block px-[clamp(8px,1vw,20px)] py-[clamp(2px,0.35vh,6px)] bg-[#00E5FF] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(9.5px,min(0.95vw,2.5vh),15.5px)] font-black text-[#0B0E18] uppercase">
                  <span>🏆 {t('XẾP HẠNG • ELO ẨN & KP', 'RANKED • HIDDEN ELO & KP')}</span>
                </span>
                <p className="text-[clamp(10px,min(1vw,2.5vh),17.5px)] font-semibold text-slate-200 leading-snug max-w-md line-clamp-2 sm:line-clamp-3">
                  {t(
                    'Ghép cặp tự động theo ELO ẩn cân bằng thực lực. Tích lũy 5 trận thắng hoặc 1.000 Điểm Tri Thức (KP) để lĩnh hội danh hiệu mới!',
                    'Auto-matches players by balanced Hidden ELO. Earn 5 wins or 1,000 Knowledge Points (KP) to master new rank titles!',
                  )}
                </p>
              </div>
              {queued ? (
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="px-3 py-[clamp(5px,0.9vh,14px)] rounded-xl bg-[#00E5FF] border-[3px] border-[#0B0E18] text-[#0B0E18] text-center">
                    <div className="text-[clamp(10px,1vw,16px)] font-black animate-pulse">
                      {t('ĐANG TÌM ĐỐI THỦ XẾP HẠNG...', 'FINDING RANKED OPPONENT...')}
                    </div>
                    <div
                      data-testid="queue-timer"
                      className="font-comic-num text-[clamp(14px,1.4vw,24px)] font-black tracking-wider mt-0.5"
                    >
                      ⏱ {queueMmSs}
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
                        className="comic-btn-sm flex-1 py-[clamp(5px,0.75vh,12px)] rounded-lg bg-[#FFE600] text-[clamp(9.5px,0.9vw,14px)] font-black text-[#0B0E18] uppercase cursor-pointer"
                      >
                        🤖 {t('ĐẤU MÁY', 'VS AI')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playBack();
                        onCancelQueue();
                      }}
                      className="comic-btn-sm flex-1 py-[clamp(5px,0.75vh,12px)] rounded-lg bg-[#FFFDF5] text-[clamp(10px,0.95vw,15px)] font-black text-[#0B0E18] uppercase cursor-pointer"
                    >
                      {t('HỦY TÌM TRẬN', 'CANCEL QUEUE')}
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
                  className="comic-skew-btn w-full py-[clamp(7px,1.2vh,18px)] bg-[#00E5FF] text-[#0B0E18] font-black text-[clamp(11px,min(1.15vw,2.8vh),20px)] uppercase cursor-pointer"
                >
                  <span>⚡ {t('TÌM TRẬN NHANH', 'QUICK MATCH')}</span>
                </button>
              )}
            </div>

            {/* Create Private Room (FRIENDLY) */}
            <div className="comic-panel rounded-xl sm:rounded-2xl px-[clamp(10px,1.9vw,32px)] py-[clamp(8px,1.4vh,28px)] bg-[#1E2742] comic-halftone-yellow flex flex-col justify-between gap-[clamp(5px,0.9vh,18px)] relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#FFE600] border-b-2 border-[#0B0E18]" />
              <div className="text-center pt-1 flex flex-col items-center gap-[clamp(3px,0.75vh,14px)]">
                <div className="mobile-hide-short w-[clamp(34px,5.4vh,74px)] h-[clamp(34px,5.4vh,74px)] rounded-xl sm:rounded-2xl bg-[#FFE600] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] flex items-center justify-center text-[clamp(17px,2.8vh,38px)] rotate-3 shrink-0">
                  ★
                </div>
                <span className="inline-block px-[clamp(8px,1vw,20px)] py-[clamp(2px,0.35vh,6px)] bg-[#FFE600] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(9.5px,min(0.95vw,2.5vh),15.5px)] font-black text-[#0B0E18] uppercase">
                  <span>★ {t('PHÒNG RIÊNG • GIAO HỮU', 'PRIVATE ROOM • FRIENDLY')}</span>
                </span>
                <p className="text-[clamp(10px,min(1vw,2.5vh),17.5px)] font-semibold text-slate-200 leading-snug max-w-md line-clamp-2 sm:line-clamp-3">
                  {t(
                    'Sinh mã phòng 6 ký tự (VD: VN8K2P) để mời bạn bè đấu giao hữu (không tính Xếp hạng / KP).',
                    'Generate a 6-character room code (e.g. VN8K2P) for friendly matches with friends (unranked).',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSelect();
                  onCreateRoom();
                }}
                data-testid="btn-create-room"
                className="comic-skew-btn w-full py-[clamp(7px,1.2vh,18px)] bg-[#FFE600] text-[#0B0E18] font-black text-[clamp(11px,min(1.15vw,2.8vh),20px)] uppercase cursor-pointer"
              >
                <span>★ {t('TẠO PHÒNG RIÊNG', 'CREATE ROOM')}</span>
              </button>
            </div>

            {/* Join by Code (FRIENDLY) */}
            <div className="comic-panel rounded-xl sm:rounded-2xl px-[clamp(10px,1.9vw,32px)] py-[clamp(8px,1.4vh,28px)] bg-[#1E2742] comic-halftone-magenta flex flex-col justify-between gap-[clamp(5px,0.9vh,16px)] relative overflow-hidden">
              <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#FF2A85] border-b-2 border-[#0B0E18]" />
              <div className="text-center pt-1 flex flex-col items-center gap-[clamp(3px,0.7vh,12px)]">
                <div className="mobile-hide-short w-[clamp(34px,5.4vh,74px)] h-[clamp(34px,5.4vh,74px)] rounded-xl sm:rounded-2xl bg-[#FF2A85] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] flex items-center justify-center text-[clamp(15px,2.6vh,34px)] text-white -rotate-3 shrink-0">
                  🔑
                </div>
                <span className="inline-block px-[clamp(8px,1vw,20px)] py-[clamp(2px,0.35vh,6px)] bg-[#FF2A85] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(9.5px,min(0.95vw,2.5vh),15.5px)] font-black text-white uppercase">
                  <span>🔑 {t('VÀO MÃ • GIAO HỮU', 'JOIN CODE • FRIENDLY')}</span>
                </span>
                <p className="mobile-hide-short text-[clamp(10px,1vw,17.5px)] font-semibold text-slate-200 leading-snug max-w-md">
                  {t(
                    'Nhập mã phòng 6 ký tự của bạn bè để tham gia đấu giao hữu (không tính Xếp hạng / KP).',
                    'Enter your friend’s 6-character code to join a friendly match (unranked).',
                  )}
                </p>
              </div>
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
                className="space-y-[clamp(5px,0.8vh,12px)]"
              >
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
                  placeholder="VN8K2P"
                  data-testid="input-room-code"
                  className="w-full px-3 py-[clamp(4px,0.85vh,14px)] rounded-xl bg-[#FFFDF5] border-[2.5px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] outline-none text-center font-comic-num text-[clamp(13px,min(1.5vw,3.2vh),28px)] font-bold tracking-[0.24em] text-[#0B0E18] uppercase placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  disabled={joinCode.trim().length < 4}
                  data-testid="btn-join-room"
                  className="comic-skew-btn w-full py-[clamp(7px,1.15vh,16px)] bg-[#FF2A85] disabled:opacity-45 text-white font-black text-[clamp(11px,min(1.15vw,2.8vh),20px)] uppercase cursor-pointer"
                >
                  <span>{t('VÀO PHÒNG →', 'JOIN ROOM →')}</span>
                </button>
              </form>
            </div>
          </div>

          {/* Account Summary Footer */}
          <div className="flex justify-center shrink-0">
            <div className="px-[clamp(10px,1.8vw,34px)] py-[clamp(3px,0.5vh,10px)] rounded-xl bg-[#0B0E18] border-[2px] sm:border-[2.5px] border-[#FFE600]/75 text-center text-[clamp(9.5px,min(0.95vw,2.2vh),16px)] font-bold text-slate-200 truncate max-w-full">
              {t('Tài khoản:', 'Account:')} <span className="text-[#FFE600] font-black uppercase">{profile.displayName}</span> ({t('Cấp', 'Lv.')}{' '}
              <span className="font-comic-num text-[#00E5FF]">{profile.level}</span>) •{' '}
              <span className="font-comic-num text-[#FFFDF5]">{profile.unlockedChars.length}</span> {t('Tướng', 'Fighters')} •{' '}
              <span className="font-comic-num text-[#22C55E]">{profile.unlockedArenas.length}</span>{' '}
              {t('Sàn đấu sẵn sàng góp phòng', 'Arenas ready to share')}
            </div>
          </div>
        </div>

        {/* 2-Minute Matchmaking Wait Recommendation Overlay */}
        {showQueueAiPrompt && (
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
    <div className="relative flex-1 flex flex-col gap-1.5 sm:gap-2.5 p-2 sm:p-4 overflow-hidden bg-[#151B2E]">
      <img
        src={MODE_ONLINE_BG}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-36"
      />
      <div className="absolute inset-0 bg-[#151B2E]/70 comic-halftone pointer-events-none" />

      {/* Top Room Sticker Header Bar */}
      <div className="relative z-10 flex items-center justify-between gap-2 sm:gap-3 px-2 sm:px-4 py-1 sm:py-2 rounded-xl comic-panel bg-[#151B2E] shrink-0">
        <button
          onClick={() => {
            soundEngine.playBack();
            onLeaveRoom();
          }}
          className="comic-skew-btn px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-[#FF3B30] text-white font-black text-[10px] sm:text-xs uppercase cursor-pointer"
        >
          <span>← {t('RỜI PHÒNG', 'LEAVE ROOM')}</span>
        </button>

        {/* Room Code Sticker */}
        <div className="flex items-center gap-2 sm:gap-3 px-2.5 sm:px-4 py-0.5 sm:py-1.5 rounded-lg bg-[#FFE600] border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] sm:shadow-[3px_3px_0_#0B0E18] comic-skew">
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="flex items-center lg:flex-col lg:items-start gap-1.5 lg:gap-0">
              <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-[#0B0E18] leading-none">
                {t('MÃ PHÒNG', 'ROOM CODE')}
              </div>
              <span
                data-testid="room-code-display"
                className="font-comic-num text-sm sm:text-xl lg:text-2xl font-bold tracking-[0.2em] text-[#0B0E18] leading-tight"
              >
                {room.code}
              </span>
            </div>
            <button
              onClick={handleCopyCode}
              className="comic-btn-sm px-2 sm:px-3 py-0.5 sm:py-1 rounded bg-[#0B0E18] text-[#FFE600] text-[9.5px] sm:text-xs font-black uppercase cursor-pointer"
            >
              {copied ? t('✓ ĐÃ CHÉP', '✓ COPIED') : t('SAO CHÉP', 'COPY')}
            </button>
          </div>
        </div>

        {/* Room Mode (Ranked vs Friendly) + Status Stamp */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            data-testid="room-ranked-badge"
            className={`px-2.5 sm:px-3 py-1 sm:py-1.5 border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[9.5px] sm:text-xs font-black uppercase ${
              room.isRankedMatch ? 'bg-[#FFE600] text-[#0B0E18]' : 'bg-[#1E2742] text-slate-200'
            }`}
          >
            <span>{room.isRankedMatch ? t('🏆 XẾP HẠNG', '🏆 RANKED') : t('🤝 GIAO HỮU', '🤝 FRIENDLY')}</span>
          </div>
          <div
            className={`hidden md:block px-3.5 py-1.5 border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew text-xs font-black uppercase ${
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
        <div className="col-span-12 min-[560px]:col-span-7 flex flex-col justify-between gap-1.5 sm:gap-3 min-h-0">
          {/* P1 + Comic VS Starburst + P2 */}
          <div className="relative flex-1 grid grid-cols-2 gap-2 sm:gap-4 items-stretch min-h-0">
            <div className="hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-[clamp(38px,min(4.8vw,10vh),108px)] h-[clamp(38px,min(4.8vw,10vh),108px)] items-center justify-center pointer-events-none">
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full drop-shadow-[4px_4px_0_#0B0E18]">
                <polygon
                  points="50,2 62,20 84,10 80,32 98,42 82,58 94,78 72,78 64,98 48,84 28,96 28,74 6,72 18,52 4,34 26,30 22,8 42,20"
                  fill="#FFE600"
                  stroke="#0B0E18"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="relative z-10 font-comic-title text-[clamp(12px,min(1.8vw,3.4vh),36px)] text-[#0B0E18] -rotate-6">
                VS
              </span>
            </div>

            {[
              { slot: 'p1' as const, member: p1, isHost: true },
              { slot: 'p2' as const, member: p2, isHost: false },
            ].map(({ slot, member, isHost }) => {
              const isOppCard = Boolean(member && mySlot && mySlot !== slot);
              const isCardBlocked = Boolean(member && blockedSet.has(member.uid));
              return (
                <div
                  key={slot}
                  className={`relative rounded-xl sm:rounded-2xl p-[clamp(6px,1.3vh,34px)] flex flex-col items-center justify-between text-center comic-panel overflow-hidden ${
                    isHost ? 'comic-halftone-cyan' : 'comic-halftone-magenta'
                  }`}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-1.5 sm:h-2.5 border-b-2 border-[#0B0E18]"
                    style={{ backgroundColor: isHost ? '#00E5FF' : '#FF2A85' }}
                  />

                  {/* Role Sticker */}
                  <span
                    className={`mt-0.5 sm:mt-1 px-[clamp(7px,1.1vw,20px)] py-[clamp(1.5px,0.4vh,8px)] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(8.5px,min(0.85vw,2.2vh),15px)] font-black uppercase shrink-0 ${
                      isHost ? 'bg-[#00E5FF] text-[#0B0E18]' : 'bg-[#FF2A85] text-white'
                    }`}
                  >
                    <span>{isHost ? t('★ CHỦ PHÒNG • P1', '★ HOST • P1') : t('KHÁCH • P2', 'GUEST • P2')}</span>
                  </span>

                  {member ? (
                    <>
                      <div className="relative my-0.5 w-[clamp(44px,min(7.8vw,14vh),170px)] h-[clamp(44px,min(7.8vw,14vh),170px)] rounded-xl sm:rounded-2xl overflow-hidden border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] bg-[#0B0E18] shrink-0">
                        <img
                          src={resolveAvatarUrl(member.avatar)}
                          alt={member.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 max-w-full flex flex-col items-center gap-0.5">
                        <div className="text-[clamp(11px,min(1.4vw,2.9vh),28px)] font-black text-[#FFFDF5] uppercase tracking-tight comic-stroke-xs truncate max-w-full">
                          {member.name} {mySlot === slot && <span className="text-[0.72em] text-[#FFE600]">({t('BẠN', 'YOU')})</span>}
                        </div>
                        {member.equippedTitleId && (
                          <TitleBadge titleId={member.equippedTitleId} size="xs" />
                        )}
                        {member.rankBadge && (
                          <RankBadge masteredCount={member.rankBadge.masteredCount} size="xs" showTitle={false} showCount />
                        )}
                        <div className="inline-block mt-0.5 px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] font-comic-num text-[clamp(9px,min(0.9vw,2.2vh),16px)] font-bold text-[#0B0E18]">
                          {t(`CẤP ${member.level}`, `LV.${member.level}`)}
                        </div>
                      </div>

                      <div className="mobile-hide-short w-full grid grid-cols-2 gap-1.5 sm:gap-2.5 pt-0.5">
                        <div className="p-[clamp(4px,0.9vh,16px)] rounded-lg sm:rounded-xl bg-[#0E1322] border-2 border-[#0B0E18]">
                          <div className="text-[clamp(8px,0.8vw,13px)] text-slate-300 font-black uppercase">{t('TƯỚNG', 'FIGHTERS')}</div>
                          <div className="font-comic-num text-[clamp(12px,min(1.4vw,3vh),26px)] font-bold text-[#00E5FF]">
                            {member.unlockedChars.length}
                          </div>
                        </div>
                        <div className="p-[clamp(4px,0.9vh,16px)] rounded-lg sm:rounded-xl bg-[#0E1322] border-2 border-[#0B0E18]">
                          <div className="text-[clamp(8px,0.8vw,13px)] text-slate-300 font-black uppercase">{t('SÀN ĐẤU', 'ARENAS')}</div>
                          <div className="font-comic-num text-[clamp(12px,min(1.4vw,3vh),26px)] font-bold text-[#FFE600]">
                            {member.unlockedArenas.length}
                          </div>
                        </div>
                      </div>

                      {/* Ready Ink Stamp + Opponent UGC Safety Micro-Controls */}
                      <div className="flex flex-wrap items-center justify-center gap-1.5 shrink-0">
                        <div
                          className={`px-[clamp(8px,1.4vw,24px)] py-[clamp(2px,0.45vh,9px)] border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-title text-[clamp(9px,min(0.95vw,2.2vh),17px)] uppercase -rotate-2 ${
                            member.ready ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#0E1322] text-slate-300'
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
                              className="comic-btn-sm px-2 py-0.5 sm:py-1 rounded bg-[#1E2742] hover:bg-[#FF3B30] text-[#FFFDF5] text-[9px] sm:text-[10px] font-black uppercase cursor-pointer"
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
                              className={`comic-btn-sm px-2 py-0.5 sm:py-1 rounded text-[9px] sm:text-[10px] font-black uppercase cursor-pointer ${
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
                    </>
                  ) : (
                    <div className="flex-1 flex flex-col items-center justify-center gap-1.5 py-1">
                      <div className="w-[clamp(42px,min(7vw,13vh),144px)] h-[clamp(42px,min(7vw,13vh),144px)] rounded-xl sm:rounded-2xl border-[3px] border-dashed border-[#FFE600] bg-[#0E1322] flex items-center justify-center font-comic-title text-[clamp(22px,3.2vw,64px)] text-[#FFE600] animate-pulse">
                        ?
                      </div>
                      <div className="text-[clamp(10px,1.2vw,24px)] font-black text-[#FFFDF5] uppercase">
                        {t('Chờ Đối Thủ', 'Waiting for Opponent')}
                      </div>
                      <div className="text-[clamp(9.5px,0.95vw,18px)] font-semibold text-slate-300">
                        {t('Mã', 'Code')} <span className="font-comic-num text-[#FFE600] font-bold">{room.code}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Union Pool Info + Tactile Ready CTA */}
          <div className="comic-panel rounded-xl px-2.5 sm:px-4 py-1 sm:py-2.5 bg-[#1E2742] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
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
              className={`comic-skew-btn px-3.5 sm:px-6 py-1 sm:py-2.5 disabled:opacity-40 font-comic-title text-[11px] sm:text-sm uppercase cursor-pointer shrink-0 ${
                me?.ready ? 'bg-[#FFE600] text-[#0B0E18]' : 'bg-[#22C55E] text-[#0B0E18]'
              }`}
            >
              <span>{me?.ready ? t('✕ HỦY SẴN SÀNG', '✕ UNREADY') : t('✓ SẴN SÀNG!', '✓ READY!')}</span>
            </button>
          </div>
        </div>

        {/* Right 5 cols: Comic Speech-Bubble Chat Panel + UGC Moderation */}
        <div className="col-span-12 min-[560px]:col-span-5 comic-panel rounded-xl sm:rounded-2xl bg-[#151B2E] flex flex-col overflow-hidden min-h-0">
          <div className="px-2.5 sm:px-3 py-1 sm:py-1.5 bg-[#FFE600] border-b-[2px] sm:border-b-[3px] border-[#0B0E18] flex items-center justify-between gap-2 shrink-0">
            <h3 className="font-comic-title text-[10.5px] sm:text-sm text-[#0B0E18] uppercase truncate">
              💬 {t('CHAT BÀN LUẬN CHỦ ĐỀ', 'LOBBY TOPIC CHAT')}
            </h3>
            <span
              className="px-1.5 py-0.5 rounded bg-[#0B0E18] text-[#00E5FF] text-[8.5px] sm:text-[9.5px] font-black uppercase whitespace-nowrap shrink-0"
              title={t('Bộ lọc ngôn từ VI/EN & Báo cáo/Chặn đang hoạt động', 'Bilingual VI/EN profanity filter & Report/Block active')}
            >
              🛡 {t('AN TOÀN', 'SAFE')}
            </span>
          </div>

          {/* Moderation warning / blocked toast */}
          {moderationNotice && (
            <div
              data-testid="chat-moderation-notice"
              className={`px-2.5 py-1.5 border-b-2 border-[#0B0E18] flex items-center justify-between gap-2 text-[10px] sm:text-[11px] font-extrabold shrink-0 ${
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

          <div className="flex-1 p-2 sm:p-3 overflow-y-auto custom-scroll space-y-1.5 sm:space-y-2 bg-[#0E1322] comic-halftone min-h-0">
            {room.chat.map((m) => {
              if (m.senderSlot === 'system') {
                return (
                  <div
                    key={m.id}
                    className="mx-auto px-2 py-0.5 sm:py-1 rounded-lg bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[9.5px] sm:text-[11px] font-black text-[#0B0E18] text-center"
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
                      className={`text-[9px] sm:text-[10px] font-black uppercase ${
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
                    className={`max-w-[88%] px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-2xl border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[10.5px] sm:text-xs font-semibold text-[#0B0E18] break-words ${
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

          {/* Quick Topic Comic Chips — single horizontal row on mobile so Chat & Input never clip */}
          <div className="px-2 pt-1 pb-1 flex flex-nowrap lg:flex-wrap overflow-x-auto custom-scroll gap-1 border-t-[2px] sm:border-t-[3px] border-[#0B0E18] bg-[#151B2E] shrink-0">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  soundEngine.playClick();
                  onSendChat(chip);
                }}
                className="comic-btn-sm px-2 py-0.5 sm:py-1 rounded-md bg-[#1E2742] hover:bg-[#00E5FF] hover:text-[#0B0E18] text-[9px] sm:text-[10px] font-extrabold text-[#FFFDF5] cursor-pointer whitespace-nowrap shrink-0"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleChatSubmit} className="p-1.5 sm:p-2.5 flex items-center gap-1.5 sm:gap-2 bg-[#151B2E] shrink-0">
            <input
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              maxLength={240}
              placeholder={t('Nhập tin nhắn...', 'Type a message...')}
              data-testid="input-room-chat"
              className="flex-1 min-w-0 px-2.5 py-1 sm:py-2 rounded-lg bg-[#FFFDF5] border-[2px] sm:border-[3px] border-[#0B0E18] outline-none text-[11px] sm:text-xs font-semibold text-[#0B0E18] placeholder:text-slate-500"
            />
            <button
              type="submit"
              data-testid="btn-send-chat"
              className="comic-btn-sm px-2.5 sm:px-4 py-1 sm:py-2 rounded-lg bg-[#00E5FF] text-[#0B0E18] font-black text-[10.5px] sm:text-xs uppercase cursor-pointer shrink-0"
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
