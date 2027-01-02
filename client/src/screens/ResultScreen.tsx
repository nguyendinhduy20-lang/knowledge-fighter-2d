import React, { useEffect, useState } from 'react';
import { ECONOMY, expForNextLevel, type MatchRewardBreakdown, type MatchSummary } from '@shared/economy';
import { FIELD_MAP } from '@shared/fields';
import { TITLE_MAP } from '@shared/missionsConfig';
import { formatRankTierLabel, formatRankTitleLabel, RANKING_RULES } from '@shared/ranking';
import type { Catalog } from '@shared/types';
import { soundEngine } from '../engine/SoundEngine';
import { resolveSplashUrl } from '../engine/AssetLoader';
import { HD_BG_VER, WIN_GEM_ACTIVE_URL, WIN_SOCKET_EMPTY_URL } from '../services/bgAssetUrl';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { RankBadge, RankTierCrest, RankTitleIcon } from '../components/RankBadge';
import { TitleBadge } from '../components/TitleBadge';

interface ResultScreenProps {
  catalog: Catalog;
  summary: MatchSummary;
  rewards: MatchRewardBreakdown;
  onRematch: () => void;
  onChangeArena: () => void;
  onHome: () => void;
  onOpenMissions?: () => void;
  onOpenLeaderboard?: (tab?: 'leaderboard' | 'roadmap') => void;
}

const UI_BG = '/assets/ui_pack/bg';

export const ResultScreen: React.FC<ResultScreenProps> = ({
  catalog,
  summary,
  rewards,
  onRematch,
  onChangeArena,
  onHome,
  onOpenMissions,
  onOpenLeaderboard,
}) => {
  const { profile, isGuest, claimableSummary } = useProfile();
  const { lang, t, fieldText, missionName, titleText } = useLanguage();
  const fieldDef = FIELD_MAP[summary.field];
  const fieldTexts = fieldText(fieldDef);
  const myChar = catalog.characters.find((c) => c.id === summary.charId);
  const accuracy = summary.answered ? Math.round((summary.correct / summary.answered) * 100) : 0;
  const nextExp = expForNextLevel(rewards.levelAfter);
  const isMaxLv = rewards.levelAfter >= ECONOMY.MAX_LEVEL || nextExp <= 0;
  const targetPct = isMaxLv ? 100 : Math.min(100, Math.round((rewards.expAfter / nextExp) * 100));
  const [barPct, setBarPct] = useState(0);

  const unlockedTitleDefs = (rewards.newlyUnlockedTitleIds || [])
    .map((id) => TITLE_MAP[id])
    .filter(Boolean);
  const rankedOutcome = rewards.rankedOutcome?.applied ? rewards.rankedOutcome : null;

  useEffect(() => {
    const timers: number[] = [];
    timers.push(window.setTimeout(() => setBarPct(targetPct), 180));
    if (rewards.kcGained > 0) {
      timers.push(window.setTimeout(() => soundEngine.playCoin(), 280));
    }
    if (rewards.levelsGained.length > 0 || rankedOutcome?.promotedTier) {
      timers.push(window.setTimeout(() => soundEngine.playLevelUp(), 520));
    }
    return () => {
      for (const id of timers) clearTimeout(id);
    };
  }, [targetPct, rewards.kcGained, rewards.levelsGained.length, rankedOutcome?.promotedTier]);

  const myCharSplashUrl = myChar ? resolveSplashUrl(myChar.splash, myChar.image) : '';

  return (
    <div className="relative flex-1 flex items-center justify-center px-[2%] sm:px-[3%] py-[1.4%] sm:py-[2%] overflow-hidden bg-[#0B1020]">
      {/* Official Neo Pop Comic Match Result Background (05_match_result) */}
      <img
        src={`${UI_BG}/bg_match_result.webp?${HD_BG_VER}`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-center opacity-94 pointer-events-none select-none"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: summary.won
            ? 'radial-gradient(circle at 50% 45%, rgba(255,230,0,0.12) 0%, rgba(11,16,32,0.34) 100%)'
            : 'radial-gradient(circle at 50% 45%, rgba(255,59,48,0.14) 0%, rgba(11,16,32,0.42) 100%)',
        }}
      />
      {summary.won && <div className="absolute inset-0 comic-speed-lines opacity-35 pointer-events-none" />}

      <div
        className="mobile-result-card relative z-10 w-full h-full comic-panel-lg rounded-xl sm:rounded-2xl px-[clamp(10px,2vw,46px)] py-[clamp(8px,1.6vh,38px)] grid grid-cols-1 min-[540px]:grid-cols-12 gap-[clamp(8px,1.8vw,40px)] items-center overflow-hidden"
        style={{ backgroundColor: 'rgba(20, 27, 46, 0.85)' }}
      >
        <div
          className="absolute top-0 left-0 right-0 h-2 sm:h-3 border-b-[2.5px] sm:border-b-[3px] border-[#0B0E18]"
          style={{ backgroundColor: summary.won ? '#FFE600' : '#FF3B30' }}
        />

        {/* Left: Giant Neo-Comic Victory / Defeat Title + Character Splash Art Showcase + Player Title */}
        <div className="min-[540px]:col-span-4 h-full flex flex-col items-center justify-center text-center pt-1 min-h-0">
          <div className="relative inline-flex items-center justify-center shrink-0">
            <h1
              className={`font-comic-title text-[clamp(18px,min(3.5vw,6.4vh),68px)] leading-none uppercase comic-stroke-lg anim-vs-emblem ${
                summary.won ? 'text-[#FFE600]' : 'text-[#FF3B30]'
              }`}
            >
              {summary.won ? t('CHIẾN THẮNG!', 'VICTORY!') : t('THẤT BẠI!', 'DEFEAT!')}
            </h1>
            {summary.won && accuracy >= 75 && (
              <span className="ml-2 px-2 py-0.5 sm:py-1 bg-[#22C55E] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] font-comic-title text-[clamp(12px,1.5vw,30px)] text-[#0B0E18] -rotate-12">
                S
              </span>
            )}
          </div>

          <div className="mt-1 sm:mt-1.5 px-2.5 sm:px-3.5 py-0.5 sm:py-1 rounded-lg bg-[#0B0E18] border-2 border-[#FFFDF5]/40 text-[clamp(9px,min(0.95vw,2.1vh),17px)] font-extrabold text-[#FFFDF5] shrink-0 max-w-full truncate">
            {t('TỶ SỐ HIỆP:', 'ROUND SCORE:')}{' '}
            <span className="font-comic-num text-[#FFE600]">
              {summary.roundsWon} – {summary.roundsLost}
            </span>{' '}
            • vs <span className="text-[#00E5FF]">{summary.opponentName}</span>
          </div>

          {myChar && (
            <div
              className="mobile-result-splash relative my-1.5 sm:my-2 w-full max-w-[330px] flex-1 min-h-[78px] lg:min-h-[168px] max-h-[430px] rounded-xl bg-[#0E1322] border-[2.5px] sm:border-[3.5px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] flex items-center justify-center overflow-hidden"
              style={{
                boxShadow: summary.won
                  ? '0 0 0 2px rgba(255,230,0,0.6), 5px 5px 0 #0B0E18'
                  : '0 0 0 2px rgba(255,59,48,0.55), 5px 5px 0 #0B0E18',
              }}
            >
              <img
                src={myCharSplashUrl}
                alt=""
                aria-hidden="true"
                className={`absolute inset-0 w-full h-full object-cover scale-110 blur-md saturate-125 pointer-events-none select-none ${
                  summary.won ? 'brightness-60' : 'brightness-45 grayscale-[30%]'
                }`}
              />
              <img
                key={myChar.id}
                data-testid="result-char-splash"
                src={myCharSplashUrl}
                alt={myChar.name}
                onError={(e) => {
                  const el = e.currentTarget;
                  if (!el.dataset.fallback) {
                    el.dataset.fallback = '1';
                    el.src = `/${myChar.image}`;
                  }
                }}
                className={`relative z-10 h-full w-full max-h-full object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.88)] ${
                  summary.won ? '' : 'brightness-90 saturate-85'
                }`}
              />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-8 z-20"
                style={{
                  background: summary.won
                    ? 'linear-gradient(180deg, rgba(11,14,24,0) 0%, rgba(255,230,0,0.22) 100%)'
                    : 'linear-gradient(180deg, rgba(11,14,24,0) 0%, rgba(255,59,48,0.24) 100%)',
                }}
              />
            </div>
          )}

          <div className="flex flex-col items-center gap-0.5 shrink-0 max-w-full">
            <div className="text-[clamp(10px,min(1.2vw,2.6vh),22px)] font-black text-[#FFFDF5] uppercase comic-stroke-xs truncate max-w-full">
              {profile.displayName}{' '}
              <span className="text-[#FFE600] text-[0.84em]">• {myChar?.name}</span>
            </div>
            {profile.equippedTitleId && (
              <div className="mt-0.5">
                <TitleBadge titleId={profile.equippedTitleId} size="sm" />
              </div>
            )}
            <div className="text-[clamp(8px,min(0.85vw,1.8vh),14px)] font-black uppercase truncate max-w-full" style={{ color: fieldDef.accent2 }}>
              {myChar?.title} • {fieldTexts.name}
            </div>
          </div>
        </div>

        {/* Right: Comic Scorecard, EXP Progress, Know Coin, Ranked/KP Card & Action Buttons */}
        <div className="mobile-result-right min-[540px]:col-span-8 h-full min-h-0 flex flex-col justify-center gap-[clamp(5px,1vh,16px)] overflow-y-auto custom-scroll pr-1 py-1">
          <div className="grid grid-cols-4 gap-[clamp(5px,1vw,18px)] shrink-0">
            {[
              { label: t('Chính xác', 'Accuracy'), value: `${accuracy}%`, sub: `${summary.correct}/${summary.answered}`, bg: '#00E5FF' },
              { label: t('Combo max', 'Max Combo'), value: `x${summary.maxCombo}`, sub: t('Liên hoàn', 'Streak'), bg: '#FFE600' },
              { label: 'PERFECT', value: `${summary.perfectHits}`, sub: t('<30% giờ', '<30% time'), bg: '#22C55E' },
              { label: t('Tuyệt chiêu', 'Ultimates'), value: `${summary.ultimatesUsed}`, sub: t('Bùng nổ', 'Unleashed'), bg: '#FF2A85' },
            ].map((m) => (
              <div
                key={m.label}
                className="mobile-result-stat comic-panel-sm rounded-lg sm:rounded-xl px-[clamp(5px,1vw,18px)] py-[clamp(5px,0.9vh,16px)] bg-[#FFFDF5] text-[#0B0E18] text-center relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 border-b border-[#0B0E18]" style={{ backgroundColor: m.bg }} />
                <div className="text-[clamp(8.5px,0.85vw,15px)] font-black uppercase text-slate-700 pt-1 truncate">{m.label}</div>
                <div className="mobile-result-stat-val font-comic-num text-[clamp(16px,min(2.1vw,4.4vh),36px)] font-bold text-[#0B0E18] leading-tight">
                  {m.value}
                </div>
                <div className="mobile-hide-short text-[clamp(9px,0.82vw,14px)] font-extrabold text-slate-600">{m.sub}</div>
              </div>
            ))}
          </div>

          {/* EXP & Level-Up Comic Progress Panel */}
          <div className="mobile-result-exp comic-panel-sm rounded-xl px-[clamp(10px,1.4vw,24px)] py-[clamp(6px,1vh,16px)] bg-[#1E2742] space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] font-comic-num text-[clamp(10px,1vw,18px)] font-bold text-[#0B0E18]">
                  {t(`CẤP ${rewards.levelAfter}`, `LV.${rewards.levelAfter}`)}
                </span>
                <span className="font-comic-num text-[clamp(10.5px,1.05vw,19px)] font-bold text-[#00E5FF]">
                  +{rewards.expGained} EXP
                </span>
                {rewards.levelsGained.length > 0 && (
                  <span className="px-2.5 py-0.5 bg-[#22C55E] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-title text-[clamp(9px,0.85vw,14px)] text-[#0B0E18] animate-bounce">
                    ★ {t('LÊN CẤP!', 'LEVEL UP!')} (+{rewards.levelUpKc} KC)
                  </span>
                )}
              </div>
              <span className="font-comic-num text-[clamp(10px,1vw,18px)] font-bold text-[#FFFDF5]">
                {isMaxLv ? t('MAX CẤP 50', 'MAX LV.50') : `${rewards.expAfter} / ${nextExp} EXP`}
              </span>
            </div>
            <div className="h-[clamp(8px,1.2vh,18px)] rounded-md bg-[#0B0E18] p-0.5 comic-skew overflow-hidden">
              <div
                className="h-full bg-[#00E5FF] transition-all duration-700 ease-out"
                style={{ width: `${barPct}%` }}
              />
            </div>
          </div>

          {/* Electric Yellow Know Coin Reward Card */}
          <div className="mobile-result-kc comic-panel-sm rounded-xl px-[clamp(10px,1.5vw,24px)] py-[clamp(5px,1vh,16px)] bg-[#FFE600] text-[#0B0E18] flex items-center justify-between gap-3 comic-halftone-dark shrink-0">
            <div className="min-w-0">
              <div className="text-[clamp(11px,1.1vw,20px)] font-black uppercase">{t('THƯỞNG TRẬN ĐẤU', 'MATCH REWARDS')}</div>
              <div className="mobile-hide-short text-[clamp(10px,0.92vw,15px)] font-bold text-[#0B0E18]/80 truncate">
                {!rewards.validForProgression
                  ? t('Trận thoát sớm (< 3 lượt) không tính tiến độ nhiệm vụ', 'Early quit (< 3 turns) does not count toward mission progress')
                  : summary.won
                    ? t('Thưởng chiến thắng + thăng cấp (quà nhiệm vụ nhận tại Bảng Nhiệm Vụ)', 'Victory + level-up bonus (claim mission rewards in Missions)')
                    : t('Nhận EXP tích lũy & cập nhật tiến độ nhiệm vụ / danh hiệu', 'Earned EXP & updated mission / title progress')}
              </div>
            </div>
            <div className="mobile-result-kc-val font-comic-title text-[clamp(20px,min(2.6vw,5vh),44px)] text-[#0B0E18] shrink-0">
              +{rewards.kcGained} KC
            </div>
          </div>

          {/* Ranked & Knowledge Point (KP) Outcome Card (Quick Match #1 for Gmail accounts) */}
          {rankedOutcome && (
            <div
              data-testid="result-ranked-card"
              className="comic-panel-sm rounded-xl px-[clamp(10px,1.3vw,22px)] py-[clamp(6px,1vh,14px)] bg-[#1E2742] space-y-2 shrink-0 border-[3px] border-[#0B0E18]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] font-black text-[9.5px] sm:text-[11px] text-[#0B0E18] uppercase">
                    🏆 {t(`XẾP HẠNG • MÙA ${rankedOutcome.seasonNumber}`, `RANKED • S${rankedOutcome.seasonNumber}`)}
                  </span>
                  <RankBadge masteredCount={rankedOutcome.masteredAfter} size="xs" showCount singleLang />
                </div>
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => onOpenLeaderboard('leaderboard')}
                    className="comic-btn-sm px-2.5 py-0.5 rounded bg-[#00E5FF] text-[#0B0E18] font-black text-[9.5px] sm:text-[11px] uppercase cursor-pointer"
                  >
                    🏆 {t('TOP 100 →', 'TOP 100 →')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {/* Cumulative Ranked Wins Progress */}
                <div className="p-2 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] space-y-1">
                  <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-black">
                    <span className="text-[#22C55E] uppercase">
                      ⚔ {t('TRẬN THẮNG DANH HIỆU', 'TITLE WINS')}: {rankedOutcome.winsInTitleAfter}/
                      {RANKING_RULES.WINS_PER_TITLE}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border border-[#0B0E18] text-[9.5px] font-black ${
                        rankedOutcome.winsDelta > 0
                          ? 'bg-[#22C55E] text-[#0B0E18]'
                          : rankedOutcome.protectedFromDemotion
                            ? 'bg-[#00E5FF] text-[#0B0E18]'
                            : 'bg-[#F59E0B] text-[#0B0E18]'
                      }`}
                    >
                      {rankedOutcome.winsDelta > 0
                        ? '+1'
                        : rankedOutcome.protectedFromDemotion
                          ? t('🛡 BẢO VỆ BẬC', '🛡 PROTECTED')
                          : `${rankedOutcome.winsDelta}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 px-0.5">
                    {Array.from({ length: RANKING_RULES.WINS_PER_TITLE }).map((_, idx) => {
                      const lit = idx < rankedOutcome.winsInTitleAfter;
                      return (
                        <img
                          key={idx}
                          src={lit ? WIN_GEM_ACTIVE_URL : WIN_SOCKET_EMPTY_URL}
                          alt=""
                          draggable={false}
                          className={`w-5 h-5 sm:w-6 sm:h-6 object-contain select-none ${
                            lit ? 'drop-shadow-[0_0_6px_rgba(34,197,94,0.85)]' : 'opacity-90'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Knowledge Point (KP) Progress (Earned on BOTH Win & Loss!) */}
                <div className="p-2 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] space-y-1">
                  <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-black">
                    <span className="text-[#00E5FF] uppercase">✦ {t('ĐIỂM TRI THỨC (KP)', 'KNOWLEDGE POINT (KP)')}</span>
                    <span className="font-comic-num text-[#FFE600]">+{rankedOutcome.kpBreakdown.totalKp} KP</span>
                  </div>
                  <div className="h-2 rounded-sm bg-[#1E2742] border border-[#0B0E18] overflow-hidden">
                    <div
                      className="h-full bg-[#00E5FF]"
                      style={{
                        width: `${Math.min(100, Math.round((rankedOutcome.kpBufferAfter / RANKING_RULES.KP_PER_TITLE) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[9.5px] font-bold text-slate-300">
                    <span>
                      {t('Đúng', 'Acc')} {rankedOutcome.kpBreakdown.accuracyPct}% • {t('Tốc độ', 'Spd')}{' '}
                      {rankedOutcome.kpBreakdown.avgSpeedPct}%
                    </span>
                    <span className="font-comic-num text-[#00E5FF]">
                      {rankedOutcome.kpBufferAfter}/{RANKING_RULES.KP_PER_TITLE} KP
                    </span>
                  </div>
                </div>
              </div>

              {(rankedOutcome.newlyMasteredTitles.length > 0 || rankedOutcome.promotedTier) && (
                <div className="px-2.5 py-1.5 rounded-lg bg-[#FFE600] border-2 border-[#0B0E18] text-[#0B0E18] text-[10.5px] sm:text-xs font-black space-y-1">
                  {rankedOutcome.newlyMasteredTitles.map((nt) => (
                    <div key={nt.id} className="flex items-center gap-1.5">
                      <RankTitleIcon title={nt} className="w-6 h-6 shrink-0" alt={formatRankTitleLabel(nt, lang)} />
                      <span>
                        ★ {t('LĨNH HỘI DANH HIỆU MỚI:', 'NEW RANK TITLE MASTERED:')} {formatRankTitleLabel(nt, lang)}
                      </span>
                    </div>
                  ))}
                  {rankedOutcome.promotedTier && (
                    <div className="flex items-center gap-1.5 text-[#BE185D]">
                      <RankTierCrest
                        tierId={rankedOutcome.promotedTier.id}
                        stage={1}
                        className="w-6 h-6 shrink-0"
                        alt={rankedOutcome.promotedTier.nameEn}
                      />
                      <span>
                        👑 {t('THĂNG BẬC RANK MỚI:', 'PROMOTED TO NEW RANK TIER:')}{' '}
                        {formatRankTierLabel(rankedOutcome.promotedTier, lang)}!
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {summary.mode === 'online' && !summary.isPrivateRoom && !rankedOutcome && (
            <div className="mobile-result-hint px-3 py-1.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] text-[10.5px] sm:text-xs font-bold text-slate-300 shrink-0 truncate">
              {isGuest
                ? `🔒 ${t('Chế độ Khách — Đăng nhập Gmail để tích lũy Bậc Xếp Hạng, Điểm Tri Thức (KP) & Top 100.', 'Guest mode — Sign in with Gmail to earn Rank, Knowledge Points (KP) & Top 100.')}`
                : `🤝 ${t('Ván Đấu lại là trận Giao hữu (chỉ ván đầu khi Tìm trận nhanh mới tính Xếp Hạng / KP).', 'Rematch is a friendly game (only Match #1 of Quick Match counts for Rank / KP).')}`}
            </div>
          )}

          {(rewards.newlyCompletedMissions.length > 0 || unlockedTitleDefs.length > 0) && (
            <div className="comic-panel-sm rounded-xl px-[clamp(10px,1.2vw,22px)] py-[clamp(5px,0.9vh,15px)] bg-[#22C55E] text-[#0B0E18] space-y-1 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[clamp(9.5px,0.92vw,15px)] font-black uppercase">
                  ★ {t('HOÀN THÀNH MỚI — SẴN SÀNG NHẬN THƯỞNG!', 'NEW COMPLETIONS — READY TO CLAIM!')}
                </span>
                {onOpenMissions && (
                  <button
                    onClick={() => {
                      soundEngine.playSelect();
                      onOpenMissions();
                    }}
                    data-testid="btn-result-claim-missions"
                    className="comic-btn-sm px-2.5 py-0.5 rounded bg-[#FFE600] text-[#0B0E18] font-black text-[clamp(9px,0.85vw,13px)] uppercase cursor-pointer shrink-0"
                  >
                    {t(`VÀO NHẬN QUÀ (${claimableSummary.total}) →`, `CLAIM REWARDS (${claimableSummary.total}) →`)}
                  </button>
                )}
              </div>
              {rewards.newlyCompletedMissions.slice(0, 3).map((m) => (
                <div key={m.id} className="flex items-center justify-between text-[clamp(10px,0.95vw,15px)] font-bold">
                  <span className="truncate">• {missionName(m.id, m.title)}</span>
                  <span className="font-comic-num font-bold shrink-0 ml-2">
                    +{m.kcReward} KC • +{m.expReward} EXP
                  </span>
                </div>
              ))}
              {unlockedTitleDefs.slice(0, 2).map((ti) => (
                <div key={ti.id} className="flex items-center justify-between text-[clamp(10px,0.95vw,15px)] font-black">
                  <span className="truncate">🏆 {t('Danh hiệu mới:', 'New Title:')} {titleText(ti).name}</span>
                  <span className="font-comic-num font-bold shrink-0 ml-2">
                    +{ti.rewards.kc} KC • +{ti.rewards.exp} EXP
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Big Tactile Neo-Comic Action Buttons */}
          <div className="flex flex-wrap items-center gap-[clamp(8px,1.2vw,18px)] pt-0.5 shrink-0">
            <button
              onClick={onRematch}
              data-testid="btn-rematch"
              className="mobile-result-cta comic-skew-btn px-[clamp(14px,2vw,36px)] py-[clamp(6px,1vh,15px)] bg-[#FFE600] text-[#0B0E18] font-comic-title text-[clamp(11px,min(1.15vw,2.7vh),20px)] uppercase cursor-pointer"
            >
              <span>⚔ {t('ĐẤU LẠI NGAY', 'PLAY AGAIN')}</span>
            </button>
            {summary.mode === 'offline' && (
              <button
                onClick={onChangeArena}
                className="mobile-result-cta comic-skew-btn px-[clamp(12px,1.8vw,32px)] py-[clamp(6px,1vh,15px)] bg-[#00E5FF] text-[#0B0E18] font-black text-[clamp(10.5px,min(1.05vw,2.5vh),18px)] uppercase cursor-pointer"
              >
                <span>{t('ĐỔI SÀN ĐẤU', 'CHANGE ARENA')}</span>
              </button>
            )}
            {onOpenMissions && claimableSummary.total > 0 && rewards.newlyCompletedMissions.length === 0 && unlockedTitleDefs.length === 0 && (
              <button
                onClick={() => {
                  soundEngine.playPopupOpen();
                  onOpenMissions();
                }}
                className="mobile-result-cta comic-skew-btn relative px-[clamp(12px,1.6vw,28px)] py-[clamp(6px,1vh,15px)] bg-[#FF8800] text-[#0B0E18] font-black text-[clamp(10.5px,min(1.05vw,2.5vh),18px)] uppercase cursor-pointer"
              >
                <span>★ {t(`NHẬN QUÀ (${claimableSummary.total})`, `CLAIM (${claimableSummary.total})`)}</span>
              </button>
            )}
            <button
              onClick={onHome}
              data-testid="btn-result-home"
              className="mobile-result-cta comic-skew-btn px-[clamp(12px,1.8vw,32px)] py-[clamp(6px,1vh,15px)] bg-[#FFFDF5] text-[#0B0E18] font-black text-[clamp(10.5px,min(1.05vw,2.5vh),18px)] uppercase cursor-pointer"
            >
              <span>{t('VỀ SẢNH CHÍNH', 'MAIN LOBBY')}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

