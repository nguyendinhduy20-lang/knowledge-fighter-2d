import React from 'react';
import {
  formatRankTierLabel,
  formatRankTitleLabel,
  getLatestMasteredTitle,
  getRankTier,
  RANKING_RULES,
  type RankTierId,
} from '@shared/ranking';
import { useLanguage } from '../services/LanguageContext';

export const RankTierCrest: React.FC<{
  tierId: RankTierId;
  className?: string;
}> = ({ tierId, className = 'w-6 h-6' }) => {
  switch (tierId) {
    case 'novice':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon
            points="24,3 42,13 42,35 24,45 6,35 6,13"
            fill="#38BDF8"
            stroke="#0B0E18"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <polygon
            points="24,10 35,16.5 35,31.5 24,38 13,31.5 13,16.5"
            fill="#BAE6FD"
            stroke="#0B0E18"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <polygon points="24,15 30,24 24,33 18,24" fill="#0284C7" stroke="#0B0E18" strokeWidth="2.2" />
        </svg>
      );
    case 'scholar':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon
            points="24,3 41,11 44,29 24,45 4,29 7,11"
            fill="#10B981"
            stroke="#0B0E18"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M14 19 L24 14 L34 19 L34 31 L24 35 L14 31 Z"
            fill="#A7F3D0"
            stroke="#0B0E18"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path d="M24 14 V35" stroke="#0B0E18" strokeWidth="2.5" />
          <polygon points="24,8 26.5,12 24,15 21.5,12" fill="#FFE600" stroke="#0B0E18" strokeWidth="1.8" />
        </svg>
      );
    case 'expert':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon
            points="24,2 32,14 46,18 36,29 38,44 24,37 10,44 12,29 2,18 16,14"
            fill="#A855F7"
            stroke="#0B0E18"
            strokeWidth="3.8"
            strokeLinejoin="round"
          />
          <polygon
            points="24,11 33,24 24,35 15,24"
            fill="#E9D5FF"
            stroke="#0B0E18"
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="24" r="4" fill="#FFE600" stroke="#0B0E18" strokeWidth="2" />
        </svg>
      );
    case 'master':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon
            points="6,15 16,22 24,6 32,22 42,15 39,37 24,45 9,37"
            fill="#FF2A85"
            stroke="#0B0E18"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <polygon
            points="13,26 24,16 35,26 32,35 24,39 16,35"
            fill="#FBCFE8"
            stroke="#0B0E18"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <polygon points="24,20 29,28 24,35 19,28" fill="#FFE600" stroke="#0B0E18" strokeWidth="2" />
        </svg>
      );
    case 'sage':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <polygon
            points="24,2 29,11 39,8 37,18 46,24 37,30 39,40 29,37 24,46 19,37 9,40 11,30 2,24 11,18 9,8 19,11"
            fill="#FFE600"
            stroke="#0B0E18"
            strokeWidth="3.5"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="24" r="11" fill="#FFFDF5" stroke="#0B0E18" strokeWidth="2.8" />
          <polygon
            points="24,15 27,21 33,24 27,27 24,33 21,27 15,24 21,21"
            fill="#F97316"
            stroke="#0B0E18"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
};

interface RankBadgeProps {
  masteredCount: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showTitle?: boolean;
  showCount?: boolean;
  className?: string;
}

export const RankBadge: React.FC<RankBadgeProps> = ({
  masteredCount,
  size = 'sm',
  showTitle = true,
  showCount = false,
  className = '',
}) => {
  const { lang, t } = useLanguage();
  const clamped = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount || 0)));
  const tier = getRankTier(clamped);
  const latestTitle = getLatestMasteredTitle(clamped);

  const crestSize =
    size === 'xs'
      ? 'w-4 h-4'
      : size === 'sm'
        ? 'w-5 h-5'
        : size === 'md'
          ? 'w-7 h-7'
          : 'w-10 h-10';

  const padCls =
    size === 'xs'
      ? 'px-1.5 py-0.5 gap-1 text-[9px]'
      : size === 'sm'
        ? 'px-2 py-0.5 gap-1.5 text-[10px]'
        : size === 'md'
          ? 'px-2.5 py-1 gap-2 text-xs'
          : 'px-3.5 py-1.5 gap-2.5 text-sm';

  return (
    <div
      className={`inline-flex items-center rounded-lg border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] bg-[#0E1322] max-w-full ${padCls} ${className}`}
      style={{
        boxShadow: `2.5px 2.5px 0 #0B0E18`,
        backgroundImage: `linear-gradient(125deg, ${tier.bgTint}, rgba(14, 19, 34, 0.94))`,
      }}
    >
      <RankTierCrest tierId={tier.id} className={`${crestSize} shrink-0 drop-shadow-[1px_1px_0_#0B0E18]`} />
      <div className="min-w-0 leading-tight text-left">
        <div className="flex items-center gap-1.5">
          <span
            className="font-black uppercase tracking-wide truncate"
            style={{ color: tier.accent }}
          >
            {formatRankTierLabel(tier, lang)}
          </span>
          {showCount && (
            <span className="font-comic-num text-[0.85em] px-1 rounded bg-[#0B0E18] text-[#FFE600] shrink-0">
              {clamped}/{RANKING_RULES.TOTAL_TITLES}
            </span>
          )}
        </div>
        {showTitle && (
          <div className="text-[0.85em] font-bold text-[#FFFDF5]/90 truncate">
            {latestTitle
              ? formatRankTitleLabel(latestTitle, lang)
              : t('Khởi đầu hành trình', 'Starting Journey')}
          </div>
        )}
      </div>
    </div>
  );
};
