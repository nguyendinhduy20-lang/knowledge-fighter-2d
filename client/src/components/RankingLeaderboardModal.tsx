import React, { useCallback, useEffect, useState } from 'react';
import {
  formatRankTierLabel,
  formatRankTitleLabel,
  getCurrentSeasonInfo,
  getNextTargetTitle,
  getRankTier,
  getTitlesMasteredInCurrentTier,
  normalizeRankingState,
  RANK_TIERS,
  RANKING_RULES,
  type DailyLeaderboardSnapshot,
  type LeaderboardEntry,
} from '@shared/ranking';
import { auth } from '../services/firebase';
import { useLanguage } from '../services/LanguageContext';
import { getApiBaseUrl } from '../services/nativeAndroid';
import { useProfile } from '../services/ProfileContext';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { soundEngine } from '../engine/SoundEngine';
import {
  getRankAccentMeta,
  getRankBadgeStage,
  RankBadge,
  RankTierCrest,
  RankTitleIcon,
} from './RankBadge';
import { WIN_GEM_ACTIVE_URL, WIN_SOCKET_EMPTY_URL } from '../services/bgAssetUrl';
import { TitleBadge } from './TitleBadge';

interface RankingLeaderboardModalProps {
  initialTab?: 'leaderboard' | 'roadmap';
  onClose: () => void;
}

interface LeaderboardApiResponse {
  ok: boolean;
  leaderboard?: DailyLeaderboardSnapshot;
  myRank?: number | null;
  myEntry?: LeaderboardEntry | null;
  error?: string;
}

export const RankingLeaderboardModal: React.FC<RankingLeaderboardModalProps> = ({
  initialTab = 'leaderboard',
  onClose,
}) => {
  const { profile, isGuest, signInWithGoogle } = useProfile();
  const { lang, t } = useLanguage();
  const [tab, setTab] = useState<'leaderboard' | 'roadmap'>(initialTab);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<DailyLeaderboardSnapshot | null>(null);
  const [myRank, setMyRank] = useState<number | null>(null);

  const season = snapshot?.season ?? getCurrentSeasonInfo();
  const myRanking = normalizeRankingState(profile.ranking);
  const myTier = getRankTier(myRanking.masteredCount);
  const nextTarget = getNextTargetTitle(myRanking.masteredCount);
  const titlesInTier = getTitlesMasteredInCurrentTier(myRanking.masteredCount);
  const kpPct = Math.min(100, Math.round((myRanking.kpBuffer / RANKING_RULES.KP_PER_TITLE) * 100));

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const headers: Record<string, string> = {};
      const fbUser = auth.currentUser;
      if (fbUser) {
        try {
          const tok = await fbUser.getIdToken();
          headers.Authorization = `Bearer ${tok}`;
        } catch {
          // public read still works without token
        }
      }
      const query = !isGuest && profile.uid ? `?uid=${encodeURIComponent(profile.uid)}` : '';
      const res = await fetch(`${getApiBaseUrl()}/api/ranking/leaderboard${query}`, { headers });
      const data = (await res.json().catch(() => ({}))) as LeaderboardApiResponse;
      if (!res.ok || !data.ok || !data.leaderboard) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      setSnapshot(data.leaderboard);
      setMyRank(typeof data.myRank === 'number' ? data.myRank : null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : t('Không thể tải bảng xếp hạng lúc này.', 'Unable to load leaderboard right now.'),
      );
    } finally {
      setLoading(false);
    }
  }, [isGuest, profile.uid, t]);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  const handleClose = () => {
    soundEngine.playBack();
    onClose();
  };

  const top3 = snapshot?.entries.slice(0, 3) ?? [];

  return (
    <div
      className="mobile-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/85 p-2 sm:p-4"
      onClick={handleClose}
    >
      <div
        data-testid="ranking-leaderboard-modal"
        className="mobile-modal-shell relative comic-panel-lg rounded-2xl w-[min(97%,1520px)] max-h-[94dvh] flex flex-col overflow-hidden bg-[#151B2E]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Accent Header */}
        <div className="mobile-modal-header relative z-10 flex flex-nowrap items-center justify-between gap-2 px-3.5 sm:px-5 py-2 sm:py-3 bg-[#FFE600] border-b-[3.5px] border-[#0B0E18] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#0B0E18] border-2 border-[#0B0E18] flex items-center justify-center text-sm sm:text-xl shrink-0 -rotate-3">
              🏆
            </div>
            <div className="min-w-0">
              <h2 className="font-comic-title text-xs sm:text-lg text-[#0B0E18] uppercase leading-tight truncate">
                {t('BẢNG XẾP HẠNG & BẬC TRI THỨC', 'RANKING & TOP 100 LEADERBOARD')}
              </h2>
              <p className="mobile-hide-short text-[11px] sm:text-xs font-extrabold text-[#0B0E18]/80 truncate">
                {t(
                  `Mùa ${season.seasonNumber} (${season.startDateKey} → ${season.endDateKey}) • Còn ${season.daysRemaining} ngày • Cập nhật mỗi ngày 00:00 (VN)`,
                  `Season ${season.seasonNumber} (${season.startDateKey} → ${season.endDateKey}) • ${season.daysRemaining}d left • Refreshes daily 00:00 (VN)`,
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="px-2 py-0.5 sm:py-1 rounded-lg bg-[#0B0E18] text-[#FFE600] font-comic-num text-[9.5px] sm:text-xs font-bold uppercase whitespace-nowrap">
              {t(`MÙA ${season.seasonNumber} • ${season.daysRemaining} NGÀY`, `S${season.seasonNumber} • ${season.daysRemaining}D`)}
            </span>
            <button
              type="button"
              onClick={handleClose}
              data-testid="btn-close-leaderboard"
              className="comic-btn-sm w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-xs sm:text-sm cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mobile-modal-tabs relative z-10 px-3 sm:px-5 py-1.5 sm:py-2 bg-[#0E1322] border-b-[3px] border-[#0B0E18] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <button
              type="button"
              data-testid="tab-rank-leaderboard"
              onClick={() => {
                soundEngine.playClick();
                setTab('leaderboard');
              }}
              className={`comic-btn-sm px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg font-black text-[10px] sm:text-xs uppercase cursor-pointer whitespace-nowrap ${
                tab === 'leaderboard'
                  ? 'bg-[#00E5FF] text-[#0B0E18]'
                  : 'bg-[#1E2742] text-slate-200 hover:bg-[#283457]'
              }`}
            >
              🏆 {t('TOP 100 XẾP HẠNG', 'TOP 100 LEADERBOARD')}
            </button>
            <button
              type="button"
              data-testid="tab-rank-roadmap"
              onClick={() => {
                soundEngine.playClick();
                setTab('roadmap');
              }}
              className={`comic-btn-sm px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg font-black text-[10px] sm:text-xs uppercase cursor-pointer whitespace-nowrap ${
                tab === 'roadmap'
                  ? 'bg-[#FF2A85] text-white'
                  : 'bg-[#1E2742] text-slate-200 hover:bg-[#283457]'
              }`}
            >
              📜 {t('5 BẬC RANK & ĐIỂM TRI THỨC (KP)', '5 RANK TIERS & KP')}
            </button>
          </div>

          <div className="hidden lg:flex items-center gap-2 text-[10.5px] font-extrabold text-slate-300 shrink-0">
            <span className="px-2 py-0.5 rounded bg-[#1E2742] border border-[#0B0E18] text-[#00E5FF]">
              ⚡ {t('Chỉ tính ở Tìm trận nhanh (Gmail)', 'Quick Match only (Gmail)')}
            </span>
          </div>
        </div>

        {/* Main Scrollable Content */}
        <div className="mobile-modal-body relative z-10 flex-1 overflow-y-auto custom-scroll p-3 sm:p-5 comic-halftone min-h-0">
          {tab === 'leaderboard' ? (
            <div className="space-y-3 sm:space-y-4">
              {/* Daily Snapshot Status Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] text-[10.5px] sm:text-xs font-bold text-slate-200">
                <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                  <span>
                    📅 {t('Bảng ngày:', 'Snapshot:')}{' '}
                    <strong className="font-comic-num text-[#FFE600]">{snapshot?.dateKey || '—'}</strong>
                  </span>
                  <span className="text-slate-500">•</span>
                  <span>
                    🔄 {t('Làm mới tiếp theo:', 'Next refresh:')}{' '}
                    <strong className="font-comic-num text-[#00E5FF]">
                      {snapshot?.nextRefreshDateKey || '—'} 00:00 (VN)
                    </strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span>
                    {t('Võ sĩ xếp hạng mùa này:', 'Ranked players:')}{' '}
                    <strong className="font-comic-num text-[#22C55E]">{snapshot?.totalRankedPlayers ?? 0}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playClick();
                      void fetchLeaderboard();
                    }}
                    className="px-2 py-0.5 rounded bg-[#1E2742] hover:bg-[#00E5FF] hover:text-[#0B0E18] border border-[#0B0E18] text-[10px] font-black uppercase cursor-pointer"
                  >
                    ↻ {t('Tải lại', 'Reload')}
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="py-12 text-center font-comic-title text-base sm:text-lg text-[#FFE600] animate-pulse">
                  {t('ĐANG TẢI TOP 100 XẾP HẠNG...', 'LOADING TOP 100 LEADERBOARD...')}
                </div>
              ) : loadError ? (
                <div className="p-4 rounded-xl bg-[#FF3B30]/20 border-2 border-[#FF3B30] text-center text-xs sm:text-sm font-bold text-rose-100">
                  ⚠ {loadError}
                </div>
              ) : !snapshot || snapshot.entries.length === 0 ? (
                <div
                  data-testid="leaderboard-empty-state"
                  className="comic-panel rounded-2xl p-6 sm:p-10 bg-[#1E2742] text-center space-y-3"
                >
                  <div className="text-4xl sm:text-5xl">👑</div>
                  <h3 className="font-comic-title text-base sm:text-xl text-[#FFE600] uppercase">
                    {t('NGÔI VƯƠNG MÙA GIẢI ĐANG CHỜ CHỦ NHÂN!', 'THE SEASON THRONE AWAITS ITS FIRST CHAMPION!')}
                  </h3>
                  <p className="text-xs sm:text-sm font-semibold text-slate-200 max-w-xl mx-auto">
                    {t(
                      'Hãy đăng nhập Gmail và tham gia chế độ Tìm trận nhanh (Online) để tích lũy 5 trận thắng hoặc 1.000 Điểm Tri Thức (KP), lĩnh hội 25 danh hiệu từ NOVICE đến SAGE và ghi danh vào Top 100 mỗi ngày!',
                      'Sign in with Gmail and battle in Online Quick Match to earn wins & Knowledge Points (KP), master all 25 titles from NOVICE to SAGE, and claim your spot in the daily Top 100!',
                    )}
                  </p>
                </div>
              ) : (
                <>
                  {/* Top 3 Podium Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
                    {top3.map((entry, i) => {
                      const podiumColors = [
                        { bg: '#FFE600', text: '#0B0E18', medal: '🥇 #1' },
                        { bg: '#E2E8F0', text: '#0B0E18', medal: '🥈 #2' },
                        { bg: '#FB923C', text: '#0B0E18', medal: '🥉 #3' },
                      ][i];
                      const isMe = !isGuest && entry.uid === profile.uid;
                      return (
                        <div
                          key={entry.uid}
                          className={`comic-panel rounded-xl p-3 bg-[#1E2742] flex flex-col gap-2 relative overflow-hidden ${
                            isMe ? 'ring-2 ring-[#00E5FF]' : ''
                          }`}
                        >
                          <div
                            className="absolute top-0 left-0 right-0 h-1.5 border-b border-[#0B0E18]"
                            style={{ backgroundColor: podiumColors.bg }}
                          />
                          <div className="flex items-center justify-between pt-1">
                            <span
                              className="px-2 py-0.5 rounded-md border-2 border-[#0B0E18] font-comic-num text-xs font-black"
                              style={{ backgroundColor: podiumColors.bg, color: podiumColors.text }}
                            >
                              {podiumColors.medal}
                            </span>
                            <span className="font-comic-num text-xs font-bold text-[#00E5FF]">
                              {entry.seasonKpTotal.toLocaleString()} KP
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={resolveAvatarUrl(entry.avatar)}
                              alt={entry.displayName}
                              className="w-11 h-11 rounded-xl object-cover border-[2.5px] border-[#0B0E18] bg-[#0B0E18] shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs sm:text-sm font-black text-[#FFFDF5] uppercase truncate">
                                {entry.displayName}{' '}
                                {isMe && <span className="text-[#FFE600]">({t('BẠN', 'YOU')})</span>}
                              </div>
                              <div className="text-[10px] font-bold text-slate-300">
                                {t(`Cấp ${entry.level}`, `Lv.${entry.level}`)} • {entry.seasonWins}/{entry.seasonMatches}{' '}
                                ({entry.winRate}%)
                              </div>
                            </div>
                          </div>
                          <RankBadge masteredCount={entry.masteredCount} size="sm" showCount />
                        </div>
                      );
                    })}
                  </div>

                  {/* Full Top 100 Table */}
                  <div className="comic-panel-sm rounded-xl overflow-hidden bg-[#0E1322]">
                    <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-[#1E2742] border-b-[2.5px] border-[#0B0E18] text-[10px] sm:text-xs font-black text-[#FFE600] uppercase">
                      <div className="col-span-1 text-center">#</div>
                      <div className="col-span-4">{t('VÕ SĨ', 'FIGHTER')}</div>
                      <div className="col-span-4">{t('BẬC RANK & DANH HIỆU', 'RANK TIER & TITLE')}</div>
                      <div className="col-span-2 text-right">{t('ĐIỂM TRI THỨC', 'KP')}</div>
                      <div className="col-span-1 text-right">{t('THẮNG', 'WIN%')}</div>
                    </div>
                    <div className="divide-y divide-slate-800/80 max-h-[38vh] overflow-y-auto custom-scroll">
                      {snapshot.entries.map((entry) => {
                        const isMe = !isGuest && entry.uid === profile.uid;
                        return (
                          <div
                            key={entry.uid}
                            className={`grid grid-cols-12 gap-2 items-center px-3 py-2 text-xs ${
                              isMe ? 'bg-[#00E5FF]/18' : 'hover:bg-[#1E2742]/55'
                            }`}
                          >
                            <div className="col-span-1 text-center font-comic-num font-black text-sm">
                              <span
                                className={
                                  entry.rank === 1
                                    ? 'text-[#FFE600]'
                                    : entry.rank === 2
                                      ? 'text-slate-200'
                                      : entry.rank === 3
                                        ? 'text-orange-400'
                                        : 'text-slate-400'
                                }
                              >
                                {entry.rank}
                              </span>
                            </div>
                            <div className="col-span-4 flex items-center gap-2 min-w-0">
                              <img
                                src={resolveAvatarUrl(entry.avatar)}
                                alt={entry.displayName}
                                className="w-8 h-8 rounded-lg object-cover border-2 border-[#0B0E18] bg-[#0B0E18] shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-black text-[#FFFDF5] uppercase truncate text-[11px] sm:text-xs">
                                  {entry.displayName}{' '}
                                  {isMe && <span className="text-[#FFE600]">({t('BẠN', 'YOU')})</span>}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[9.5px] font-bold text-slate-400">
                                    Lv.{entry.level}
                                  </span>
                                  {entry.equippedTitleId && <TitleBadge titleId={entry.equippedTitleId} size="xs" />}
                                </div>
                              </div>
                            </div>
                            <div className="col-span-4 min-w-0">
                              <RankBadge masteredCount={entry.masteredCount} size="xs" showCount />
                            </div>
                            <div className="col-span-2 text-right font-comic-num font-bold text-[#00E5FF] text-xs sm:text-sm">
                              {entry.seasonKpTotal.toLocaleString()} KP
                            </div>
                            <div className="col-span-1 text-right font-comic-num font-bold text-[#22C55E] text-[11px]">
                              {entry.winRate}%
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Tab 2: 5 Rank Tiers × 25 Mastery Titles & Knowledge Point (KP) Rules */
            <div className="space-y-3.5 sm:space-y-4">
              {/* Current Player Rank & KP Progress Summary + Rules Card */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                <div className="lg:col-span-7 comic-panel rounded-xl p-3.5 bg-[#1E2742] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <RankBadge masteredCount={myRanking.masteredCount} size="md" showCount singleLang framed />
                    <div className="text-right">
                      <div className="text-[10px] font-black text-slate-300 uppercase">
                        {t('DANH HIỆU KẾ TIẾP', 'NEXT MASTERY TITLE')}
                      </div>
                      <div className="text-xs sm:text-sm font-black text-[#FFE600]">
                        {nextTarget
                          ? formatRankTitleLabel(nextTarget, lang)
                          : t('👑 ĐÃ ĐẠT TỐI THƯỢNG (25/25)', '👑 MAX APOTHEOSIS (25/25)')}
                      </div>
                    </div>
                  </div>

                  {/* Two Progress Tracks: 5 Wins OR 1,000 KP */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] space-y-1.5">
                      <div className="flex items-center justify-between text-[10.5px] font-black uppercase">
                        <span className="text-[#22C55E]">⚔ {t('TRẬN THẮNG RANK', 'RANKED WINS')}</span>
                        <span className="font-comic-num text-[#FFFDF5]">
                          {myRanking.winsInTitle} / {RANKING_RULES.WINS_PER_TITLE}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 px-1">
                        {Array.from({ length: RANKING_RULES.WINS_PER_TITLE }).map((_, idx) => {
                          const lit = idx < myRanking.winsInTitle;
                          return (
                            <img
                              key={idx}
                              src={lit ? WIN_GEM_ACTIVE_URL : WIN_SOCKET_EMPTY_URL}
                              alt=""
                              draggable={false}
                              className={`w-6 h-6 sm:w-7 sm:h-7 object-contain select-none ${
                                lit ? 'drop-shadow-[0_0_8px_rgba(34,197,94,0.85)]' : 'opacity-90'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-300">
                        {t('Đủ 5 trận thắng → Lĩnh hội danh hiệu mới', '5 cumulative wins → Master next title')}
                      </div>
                    </div>

                    <div className="p-2.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] space-y-1.5">
                      <div className="flex items-center justify-between text-[10.5px] font-black uppercase">
                        <span className="text-[#00E5FF]">✦ {t('ĐIỂM TRI THỨC (KP)', 'KNOWLEDGE POINT (KP)')}</span>
                        <span className="font-comic-num text-[#FFE600]">
                          {myRanking.kpBuffer} / {RANKING_RULES.KP_PER_TITLE.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-2.5 rounded-sm bg-[#1E2742] border border-[#0B0E18] overflow-hidden">
                        <div className="h-full bg-[#00E5FF]" style={{ width: `${kpPct}%` }} />
                      </div>
                      <div className="text-[10px] font-semibold text-slate-300">
                        {t('Đủ 1.000 KP → Tự động đổi thành 1 danh hiệu mới!', '1,000 KP → Auto-converts into a new title!')}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 comic-panel rounded-xl p-3.5 bg-[#0E1322] text-xs space-y-1.5 text-slate-200">
                  <div className="font-comic-title text-xs sm:text-sm text-[#FFE600] uppercase">
                    ⚡ {t('LUẬT XẾP HẠNG & ĐIỂM TRI THỨC (KP)', 'RANKING & KNOWLEDGE POINT RULES')}
                  </div>
                  <ul className="space-y-1 text-[11px] font-semibold leading-snug list-disc pl-4">
                    <li>
                      {t(
                        'Chỉ ghi nhận ở chế độ Tìm trận nhanh Online (ván đầu) với tài khoản Gmail; Phòng riêng & Đấu lại là giao hữu.',
                        'Recorded only in Online Quick Match (Match #1) on Gmail accounts; Private Rooms & Rematches are friendly.',
                      )}
                    </li>
                    <li>
                      {t(
                        'Thắng +1 trận; Thua -1 trận trong danh hiệu hiện tại (dừng ở 0, KHÔNG rớt bậc Rank).',
                        'Win +1; Loss -1 within current title (floored at 0, NEVER demotes Rank Tier).',
                      )}
                    </li>
                    <li>
                      {t(
                        'Cả Thắng lẫn Thua đều nhận Knowledge Point (KP) theo tỷ lệ đúng, tốc độ trả lời & độ khó câu hỏi.',
                        'Both Wins and Losses earn Knowledge Points (KP) from accuracy, speed & question difficulty.',
                      )}
                    </li>
                    <li>
                      {t(
                        'Mùa giải kéo dài 90 ngày; sang mùa mới tự động giảm 2 bậc Rank lớn. Top 100 cập nhật mỗi ngày 00:00 (VN).',
                        '90-day seasons reset down 2 major tiers. Top 100 refreshes daily at 00:00 (VN).',
                      )}
                    </li>
                  </ul>
                </div>
              </div>

              {/* 5 Rank Tiers × 5 Mastery Titles Roadmap */}
              <div data-testid="ranking-tiers-roadmap" className="grid grid-cols-1 min-[600px]:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-2.5">
                {RANK_TIERS.map((tier) => {
                  const isCurrentTier = !isGuest && myTier.index === tier.index;
                  const tierCompleted = !isGuest && myRanking.masteredCount >= (tier.index + 1) * 5;
                  const visual = getRankAccentMeta(tier.id);
                  const displayStage = tierCompleted
                    ? 5
                    : isCurrentTier
                      ? getRankBadgeStage(myRanking.masteredCount)
                      : 1;
                  return (
                    <div
                      key={tier.id}
                      className={`comic-panel-sm rounded-xl p-2 sm:p-2.5 bg-[#0B1020] flex flex-col gap-1.5 sm:gap-2 relative overflow-hidden ${
                        isCurrentTier ? 'ring-2 ring-[#FFE600]' : ''
                      }`}
                    >
                      <div
                        className="absolute top-0 left-0 right-0 h-1.5 border-b border-black"
                        style={{ backgroundColor: visual.accent }}
                      />
                      <div className="flex items-center gap-2 pt-1">
                        <RankTierCrest
                          tierId={tier.id}
                          stage={displayStage}
                          className="w-10 h-10 sm:w-12 sm:h-12 shrink-0"
                          alt={tier.nameEn}
                        />
                        <div className="min-w-0">
                          <div className="font-comic-title text-[11px] sm:text-xs uppercase truncate" style={{ color: visual.accent }}>
                            {tier.index + 1}. {tier.nameEn}
                          </div>
                          <div className="text-[10.5px] sm:text-[11px] font-black text-[#FFFDF5] truncate">
                            {lang === 'en' ? tier.nameEn : tier.nameVi}
                          </div>
                        </div>
                      </div>
                      <p className="text-[9.5px] sm:text-[10px] font-semibold text-slate-300 italic leading-snug min-h-[24px]">
                        {lang === 'en' ? tier.journeyEn : tier.journeyVi}
                      </p>

                      {/* 5-Stage Badge Evolution Mini Preview */}
                      <div className="grid grid-cols-5 gap-1 px-1.5 py-1 rounded-lg bg-[#131A2E] border border-black/80">
                        {[1, 2, 3, 4, 5].map((st) => {
                          const unlockedStage = tierCompleted || (isCurrentTier && st <= displayStage);
                          return (
                            <div
                              key={st}
                              className="flex items-center justify-center"
                              title={`${tier.nameEn} Stage ${st}`}
                            >
                              <RankTierCrest
                                tierId={tier.id}
                                stage={st}
                                className={`w-6 h-6 transition-transform ${
                                  unlockedStage
                                    ? 'opacity-100 scale-105'
                                    : 'opacity-35 grayscale'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-1 flex-1">
                        {tier.titles.map((title) => {
                          const mastered = !isGuest && myRanking.masteredCount >= title.order;
                          const isNext = !isGuest && nextTarget?.order === title.order;
                          return (
                            <div
                              key={title.id}
                              className={`px-2 py-1 rounded-lg border-2 text-[10px] sm:text-[10.5px] font-bold flex items-center justify-between gap-1.5 ${
                                mastered
                                  ? 'bg-[#131A2E] border-black text-[#FFFDF5]'
                                  : isNext
                                    ? 'bg-[#FFE600]/20 border-[#FFE600] text-[#FFE600]'
                                    : 'bg-[#0E1322]/60 border-black/80 text-slate-400'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <RankTitleIcon
                                  title={title}
                                  className="w-5 h-5 sm:w-6 sm:h-6 shrink-0"
                                  glow={mastered}
                                  dimmed={!mastered && !isNext}
                                  alt={formatRankTitleLabel(title, lang)}
                                />
                                <span className="truncate">{formatRankTitleLabel(title, lang)}</span>
                              </div>
                              <span className="shrink-0 font-black">
                                {mastered ? '✓' : isNext ? '▶' : '•'}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="text-center text-[9.5px] font-black uppercase pt-0.5">
                        {tierCompleted ? (
                          <span className="text-[#22C55E]">✓ {t('ĐÃ HOÀN THÀNH', 'COMPLETED')}</span>
                        ) : isCurrentTier ? (
                          <span className="text-[#FFE600]">
                            ★ {t(`HIỆN TẠI (${titlesInTier}/5)`, `CURRENT (${titlesInTier}/5)`)}
                          </span>
                        ) : (
                          <span className="text-slate-400">{t('5 DANH HIỆU', '5 TITLES')}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Sticky My Rank / Gmail CTA Footer */}
        <div className="mobile-modal-footer relative z-10 px-3 sm:px-5 py-1.5 sm:py-2.5 bg-[#0E1322] border-t-[3px] border-[#0B0E18] flex items-center justify-between gap-2 shrink-0">
          {isGuest ? (
            <>
              <div className="text-[10px] sm:text-xs font-bold text-slate-200 truncate min-w-0">
                🔒{' '}
                {t(
                  'Đăng nhập Gmail để tính Bậc Xếp Hạng, Điểm Tri Thức (KP) & Top 100!',
                  'Sign in with Gmail to earn Rank, Knowledge Points (KP) & Top 100!',
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playSelect();
                  void signInWithGoogle();
                }}
                className="comic-btn-sm px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg bg-[#FFE600] text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer shrink-0 whitespace-nowrap"
              >
                {t('ĐĂNG NHẬP GMAIL', 'SIGN IN GMAIL')}
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2 py-0.5 sm:py-1 rounded-lg bg-[#FFE600] border-2 border-[#0B0E18] font-comic-num text-[10px] sm:text-xs font-black text-[#0B0E18] shrink-0">
                  {myRank ? `#${myRank}` : t('NGOÀI TOP 100', 'UNLISTED')}
                </span>
                <RankBadge masteredCount={myRanking.masteredCount} size="sm" showCount />
              </div>
              <div className="flex items-center gap-2 sm:gap-3 text-[10px] sm:text-xs font-black shrink-0 whitespace-nowrap">
                <span className="text-[#22C55E]">
                  ⚔ {myRanking.winsInTitle}/{RANKING_RULES.WINS_PER_TITLE} {t('thắng', 'wins')}
                </span>
                <span className="text-[#00E5FF]">
                  ✦ {myRanking.kpBuffer}/{RANKING_RULES.KP_PER_TITLE} KP
                </span>
                <span className="hidden sm:inline text-[#FFE600] font-comic-num">
                  {t('Tổng mùa:', 'Season:')} {myRanking.seasonKpTotal.toLocaleString()} KP ({myRanking.seasonWins}W-
                  {myRanking.seasonLosses}L)
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
