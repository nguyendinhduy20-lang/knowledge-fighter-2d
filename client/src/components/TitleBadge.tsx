import React from 'react';
import { MISSIONS_CONFIG, TITLE_MAP } from '@shared/missionsConfig';
import { useLanguage } from '../services/LanguageContext';
import { getMiniTitleFrameUrl } from '../services/bgAssetUrl';

interface TitleBadgeProps {
  titleId: string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  upright?: boolean;
  /** Render inside the UPDATE 04 4:1 ornate RGBA mini title frame (defaults to true for sm/md, compact pill for xs) */
  framed?: boolean;
  className?: string;
}

/** Exact measured inner dark-zone insets (% of 4:1 artwork) for 01_profile_mini_title_frames */
const MINI_TITLE_SAFE_ZONE: Record<
  'common' | 'rare' | 'epic' | 'legendary',
  { left: string; right: string; top: string; bottom: string; textColor: string }
> = {
  common: { left: '10%', right: '10%', top: '18%', bottom: '18%', textColor: '#F1F5F9' },
  rare: { left: '19.5%', right: '19.5%', top: '18%', bottom: '18%', textColor: '#E0F7FF' },
  epic: { left: '23.5%', right: '23.5%', top: '22%', bottom: '22%', textColor: '#F5D0FE' },
  legendary: { left: '22.5%', right: '22.5%', top: '27%', bottom: '16%', textColor: '#FEF08A' },
};

/**
 * Persona 5 / Neo-Comic Pop player Title badge rendered right below player names
 * across Profile, Online Lobby, VS Clash / Battle HUD, and Result Screen.
 * Supports ornate 4:1 RGBA mini frames (UPDATE 04) with strict safe-area text fitting
 * so even 23-character Vietnamese/English titles never overflow on Web or Mobile.
 */
export const TitleBadge: React.FC<TitleBadgeProps> = ({
  titleId,
  size = 'sm',
  upright = false,
  framed,
  className = '',
}) => {
  const { titleText, rarityLabel } = useLanguage();
  if (!titleId) return null;
  const def = TITLE_MAP[titleId];
  if (!def) return null;
  const style = MISSIONS_CONFIG.rarity_styles[def.rarity];
  const loc = titleText(def);
  const useFramed = framed ?? size !== 'xs';

  const isLegendary = def.rarity === 'legendary';
  const isEpic = def.rarity === 'epic';
  const isRare = def.rarity === 'rare';

  if (useFramed) {
    const safe = MINI_TITLE_SAFE_ZONE[def.rarity];
    const len = loc.name.length;

    const frameWidth =
      size === 'xs'
        ? 'w-[clamp(142px,17vw,186px)]'
        : size === 'md'
          ? 'w-[clamp(206px,26vw,278px)]'
          : 'w-[clamp(174px,21vw,236px)]';

    const textSizeCls =
      size === 'xs'
        ? len >= 18
          ? 'text-[6.5px] sm:text-[7.5px]'
          : 'text-[7.5px] sm:text-[8.5px]'
        : size === 'md'
          ? len >= 20
            ? 'text-[8px] sm:text-[9.5px]'
            : len >= 15
              ? 'text-[9px] sm:text-[10.5px]'
              : 'text-[10px] sm:text-[12px]'
          : len >= 20
            ? 'text-[7px] sm:text-[8.5px]'
            : len >= 15
              ? 'text-[8px] sm:text-[9.5px]'
              : 'text-[9px] sm:text-[10.5px]';

    return (
      <span
        data-testid={`equipped-title-${def.id}`}
        data-framed="1"
        title={`${loc.name} (${rarityLabel(def.rarity)})`}
        className={`relative inline-block aspect-[4/1] max-w-full shrink-0 select-none ${frameWidth} ${className}`}
      >
        <img
          src={getMiniTitleFrameUrl(def.rarity)}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none drop-shadow-[0_2px_5px_rgba(0,0,0,0.85)]"
        />
        <span
          className="absolute z-10 flex items-center justify-center overflow-hidden text-center"
          style={{
            left: safe.left,
            right: safe.right,
            top: safe.top,
            bottom: safe.bottom,
          }}
        >
          <span
            className={`font-black uppercase tracking-tight leading-[1.15] line-clamp-2 break-words drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.95)] ${textSizeCls}`}
            style={{ color: safe.textColor }}
          >
            {loc.name}
          </span>
        </span>
      </span>
    );
  }

  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-[2px] text-[8px] sm:text-[9px] gap-0.5'
      : size === 'md'
        ? 'px-3 py-1 text-xs sm:text-sm gap-1.5'
        : 'px-2 py-0.5 text-[9.5px] sm:text-[11px] gap-1';

  return (
    <span
      data-testid={`equipped-title-${def.id}`}
      title={`${loc.name} (${rarityLabel(def.rarity)})`}
      className={`inline-flex items-center font-black uppercase tracking-wide ${upright ? 'rounded-md' : 'comic-skew'} select-none leading-none overflow-hidden max-w-full min-w-0 ${sizeClass} ${
        isEpic ? 'comic-halftone' : ''
      } ${className}`}
      style={{
        backgroundColor: style.bg_hex,
        color: style.text_hex,
        border: isLegendary ? `2.5px solid ${style.border_hex}` : `2px solid ${style.border_hex}`,
        boxShadow: isLegendary
          ? `0 0 10px rgba(255,208,0,0.65), 2px 2px 0 #0B0E18`
          : isEpic
            ? `0 0 8px rgba(192,38,211,0.5), 2px 2px 0 #0B0E18`
            : isRare
              ? `0 0 7px rgba(0,212,255,0.45), 2px 2px 0 #0B0E18`
              : `2px 2px 0 #0B0E18`,
      }}
    >
      <span className="inline-flex items-center gap-0.5 min-w-0 overflow-hidden">
        {isLegendary && <span className="text-[#FFD000] shrink-0">⚡</span>}
        {isEpic && <span className="text-[#F0ABFC] shrink-0">✦</span>}
        {isRare && <span className="text-[#00D4FF] shrink-0">◆</span>}
        <span className="truncate">{loc.name}</span>
      </span>
    </span>
  );
};
