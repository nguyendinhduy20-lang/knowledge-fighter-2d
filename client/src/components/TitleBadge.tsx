import React from 'react';
import { MISSIONS_CONFIG, TITLE_MAP } from '@shared/missionsConfig';
import { useLanguage } from '../services/LanguageContext';

interface TitleBadgeProps {
  titleId: string | null | undefined;
  size?: 'xs' | 'sm' | 'md';
  upright?: boolean;
  className?: string;
}

/**
 * Persona 5 / Neo-Comic Pop player Title badge rendered right below player names
 * across Profile, Online Lobby, VS Clash / Battle HUD, and Result Screen.
 */
export const TitleBadge: React.FC<TitleBadgeProps> = ({ titleId, size = 'sm', upright = false, className = '' }) => {
  const { titleText, rarityLabel } = useLanguage();
  if (!titleId) return null;
  const def = TITLE_MAP[titleId];
  if (!def) return null;
  const style = MISSIONS_CONFIG.rarity_styles[def.rarity];
  const loc = titleText(def);

  const isLegendary = def.rarity === 'legendary';
  const isEpic = def.rarity === 'epic';
  const isRare = def.rarity === 'rare';

  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-[1px] text-[8.5px] sm:text-[9.5px] gap-1'
      : size === 'md'
        ? 'px-3 py-1 text-xs sm:text-sm gap-1.5'
        : 'px-2 py-0.5 text-[9.5px] sm:text-[11px] gap-1';

  return (
    <span
      data-testid={`equipped-title-${def.id}`}
      title={`${loc.name} (${rarityLabel(def.rarity)})`}
      className={`inline-flex items-center font-black uppercase tracking-wide ${upright ? 'rounded-md' : 'comic-skew'} select-none leading-none whitespace-nowrap max-w-full ${sizeClass} ${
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
      <span className="inline-flex items-center gap-1 truncate">
        {isLegendary && <span className="text-[#FFD000]">⚡</span>}
        {isEpic && <span className="text-[#F0ABFC]">✦</span>}
        {isRare && <span className="text-[#00D4FF]">◆</span>}
        <span className="truncate">{loc.name}</span>
      </span>
    </span>
  );
};
