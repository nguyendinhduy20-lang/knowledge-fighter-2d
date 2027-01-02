import React from 'react';
import {
  formatRankTierLabel,
  formatRankTitleLabel,
  getLatestMasteredTitle,
  getRankTier,
  getTitlesMasteredInCurrentTier,
  RANKING_RULES,
  type RankSubTitleDef,
  type RankTierDef,
  type RankTierId,
} from '@shared/ranking';
import type { Language } from '@shared/i18n';
import { useLanguage } from '../services/LanguageContext';

export const RANK_ASSET_VER = 'v=2';
export const RANK_HERO_BANNER_URL = `/assets/ranking/banner/ranked_mode_banner_21x9.webp?${RANK_ASSET_VER}`;

const RANK_VISUAL_META: Record<RankTierId, { accent: string; glow: string }> = {
  novice: { accent: '#38BDF8', glow: 'rgba(56, 189, 248, 0.48)' },
  scholar: { accent: '#60A5FA', glow: 'rgba(96, 165, 250, 0.50)' },
  expert: { accent: '#FB7185', glow: 'rgba(244, 63, 94, 0.52)' },
  master: { accent: '#34D399', glow: 'rgba(52, 211, 153, 0.52)' },
  sage: { accent: '#FFD600', glow: 'rgba(255, 214, 0, 0.56)' },
};

export function getRankAccentMeta(tierId: RankTierId): { accent: string; glow: string } {
  return RANK_VISUAL_META[tierId] ?? RANK_VISUAL_META.novice;
}

/**
 * Maps a player's mastered title count (0..25) to the exact visual evolution stage (1..5)
 * inside their current Rank Tier so every single one of the 25 evolving Rank Badges is earned:
 *   0 titles in tier -> stage1
 *   1 title  in tier -> stage2
 *   2 titles in tier -> stage3
 *   3 titles in tier -> stage4
 *   4 or 5   in tier -> stage5 (max tier crest right before promotion, or Sage Apotheosis 25/25)
 */
export function getRankBadgeStage(masteredCount: number): number {
  const inTier = getTitlesMasteredInCurrentTier(masteredCount);
  return Math.max(1, Math.min(RANKING_RULES.TITLES_PER_TIER, inTier + 1));
}

export function getRankTierStageBadgeUrl(tierId: RankTierId, stage = 1): string {
  const s = Math.max(1, Math.min(RANKING_RULES.TITLES_PER_TIER, Math.floor(stage || 1)));
  return `/assets/ranking/badges/${tierId}_stage${s}.webp?${RANK_ASSET_VER}`;
}

export function getRankBadgeImageUrl(masteredCount: number): string {
  const tier = getRankTier(masteredCount);
  const stage = getRankBadgeStage(masteredCount);
  return getRankTierStageBadgeUrl(tier.id, stage);
}

export function getRankTitleIconUrl(titleOrId: RankSubTitleDef | string): string {
  const id = typeof titleOrId === 'string' ? titleOrId : titleOrId.id;
  return `/assets/ranking/titles/${id}.webp?${RANK_ASSET_VER}`;
}

export function getSingleLangRankTierName(tier: RankTierDef, lang: Language): string {
  return lang === 'en' ? tier.nameEn.toUpperCase() : tier.nameVi.toUpperCase();
}

export function getSingleLangRankTitleName(title: RankSubTitleDef, lang: Language): string {
  return lang === 'en' ? title.nameEn : title.nameVi;
}

export const RankTierCrest: React.FC<{
  tierId: RankTierId;
  stage?: number;
  masteredCount?: number;
  className?: string;
  alt?: string;
}> = ({ tierId, stage, masteredCount, className = 'w-7 h-7', alt = '' }) => {
  const resolvedStage =
    typeof stage === 'number'
      ? stage
      : typeof masteredCount === 'number'
        ? getRankBadgeStage(masteredCount)
        : 1;
  const src = getRankTierStageBadgeUrl(tierId, resolvedStage);

  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`${className} object-contain select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]`}
    />
  );
};

export const RankTitleIcon: React.FC<{
  title: RankSubTitleDef | string;
  className?: string;
  alt?: string;
  glow?: boolean;
  dimmed?: boolean;
}> = ({ title, className = 'w-6 h-6', alt = '', glow = false, dimmed = false }) => {
  const src = getRankTitleIconUrl(title);
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`${className} object-contain select-none ${
        dimmed
          ? 'opacity-40 grayscale'
          : glow
            ? 'drop-shadow-[0_0_10px_rgba(255,214,0,0.85)]'
            : 'drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]'
      }`}
    />
  );
};

interface RankBadgeProps {
  masteredCount: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showTitle?: boolean;
  showCount?: boolean;
  singleLang?: boolean;
  className?: string;
}

export const RankBadge: React.FC<RankBadgeProps> = ({
  masteredCount,
  size = 'sm',
  showTitle = true,
  showCount = false,
  singleLang = false,
  className = '',
}) => {
  const { lang, t } = useLanguage();
  const clamped = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount || 0)));
  const tier = getRankTier(clamped);
  const stage = getRankBadgeStage(clamped);
  const latestTitle = getLatestMasteredTitle(clamped);
  const visual = getRankAccentMeta(tier.id);

  const crestSize =
    size === 'xs'
      ? 'w-5 h-5'
      : size === 'sm'
        ? 'w-7 h-7'
        : size === 'md'
          ? 'w-10 h-10'
          : 'w-14 h-14';

  const padCls =
    size === 'xs'
      ? 'px-1.5 py-0.5 gap-1 text-[9.5px]'
      : size === 'sm'
        ? 'px-2 py-0.5 gap-1.5 text-[10.5px]'
        : size === 'md'
          ? 'px-2.5 py-1 gap-2 text-xs'
          : 'px-3.5 py-1.5 gap-2.5 text-sm';

  const tierText = singleLang ? getSingleLangRankTierName(tier, lang) : formatRankTierLabel(tier, lang);
  const titleText = latestTitle
    ? singleLang
      ? getSingleLangRankTitleName(latestTitle, lang)
      : formatRankTitleLabel(latestTitle, lang)
    : t('Khởi đầu hành trình', 'Beginning Journey');

  return (
    <div
      className={`inline-flex items-center rounded-lg border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-black leading-tight ${padCls} ${className}`}
      style={{
        backgroundColor: '#0B1020',
        borderColor: '#000000',
        boxShadow: `0 0 0 1.5px ${visual.accent}, 2.5px 2.5px 0 #000000`,
      }}
      title={`${tierText}${latestTitle ? ` • ${titleText}` : ''}`}
    >
      <RankTierCrest tierId={tier.id} stage={stage} className={`${crestSize} shrink-0`} alt={tierText} />
      <div className="min-w-0 flex flex-col text-left">
        <div className="flex items-center gap-1 min-w-0">
          <span className="uppercase tracking-wide truncate" style={{ color: visual.accent }}>
            {tierText}
          </span>
          {showCount && (
            <span className="px-1 rounded bg-[#16223E] border border-black font-comic-num text-[0.82em] text-[#FFE600] shrink-0">
              {clamped}/{RANKING_RULES.TOTAL_TITLES}
            </span>
          )}
        </div>
        {showTitle && (
          <div className="inline-flex items-center gap-1 text-[0.84em] font-bold text-slate-200 truncate">
            {latestTitle && <RankTitleIcon title={latestTitle} className="w-3.5 h-3.5 shrink-0" />}
            <span className="truncate">{titleText}</span>
          </div>
        )}
      </div>
    </div>
  );
};
