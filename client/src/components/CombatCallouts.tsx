import React from 'react';
import type { CalloutType, Side } from '@shared/combat';
import type { CharacterDef } from '@shared/types';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { useLanguage } from '../services/LanguageContext';

export interface ActiveCalloutItem {
  id: number;
  type: CalloutType | 'VONG' | 'CHIEN' | 'KO' | 'COUNTDOWN' | 'HET_GIO';
  text?: string;
  side?: Side;
}

export type FloatingTextKind = 'normal' | 'crit' | 'ult' | 'heal' | 'shield';

export interface DamagePopup {
  id: number;
  side: Side;
  damage: number;
  crit: boolean;
  ult: boolean;
  /** true = player dealt this damage to opponent; false = player took this damage */
  isDealing: boolean;
  /** Fighter-specific move name matching the attack tier */
  moveName?: string;
  /** Optional explicit floating text style (supports all 8 Neo-Comic Pop combat types) */
  kind?: FloatingTextKind;
  /** Horizontal random scatter in px (-24..+24) for parabolic normal hits */
  dx?: number;
}

export interface CutinBannerState {
  id: number;
  side: Side;
  char: CharacterDef;
  accentColor: string;
}

interface CombatCalloutsProps {
  callouts: ActiveCalloutItem[];
  damages: DamagePopup[];
  cutin: CutinBannerState | null;
  p1Combo: number;
  p2Combo: number;
  countdownLabel: string | null;
  /** Incrementing key to flash brief 420ms comic speed-lines on PERFECT / Ult / FIGHT / KO */
  speedLinesKey?: number;
}

function comboColorTier(combo: number): { bg: string; label: string; num: string; border: string; flame: boolean } {
  if (combo >= 7) return { bg: '#FF2A85', label: '#FFFDF5', num: '#FFE600', border: '#FFFDF5', flame: true };
  if (combo >= 4) return { bg: '#FF6B00', label: '#FFFDF5', num: '#FFE600', border: '#FFE600', flame: false };
  return { bg: '#0284C7', label: '#FFFDF5', num: '#FFE600', border: '#00E5FF', flame: false };
}

export const CombatCallouts: React.FC<CombatCalloutsProps> = ({
  callouts,
  damages,
  cutin,
  p1Combo,
  p2Combo,
  countdownLabel,
  speedLinesKey = 0,
}) => {
  const { t } = useLanguage();

  const renderComboBadge = (combo: number, side: Side) => {
    if (combo < 2) return null;
    const tier = comboColorTier(combo);
    const isLeft = side === 'p1';
    return (
      <div
        key={`${side}-combo-${combo}`}
        data-testid={`combo-badge-${side}`}
        className={`absolute top-[16.5%] ${isLeft ? 'left-[4%]' : 'right-[4%]'} anim-combo-pop`}
      >
        <div
          className="relative px-3.5 py-1 border-[3.5px] border-[#0B0E18] shadow-[5px_5px_0_#0B0E18] comic-skew flex items-baseline gap-1.5"
          style={{
            backgroundColor: tier.bg,
            outline: `2px solid ${tier.border}`,
          }}
        >
          <div className="flex items-baseline gap-1.5">
            {tier.flame && <span className="text-base leading-none">🔥</span>}
            <span
              className="font-comic-ui font-black italic text-[clamp(10px,0.95vw,14px)] uppercase tracking-wider comic-stroke-xs"
              style={{ color: tier.label }}
            >
              COMBO
            </span>
            <span
              data-testid={`combo-num-${side}`}
              className="font-comic-title text-[clamp(22px,2.8vw,40px)] leading-none comic-stroke-xs"
              style={{ color: tier.num }}
            >
              x{combo}
            </span>
          </div>
        </div>
      </div>
    );
  };

  const isFightBurst = countdownLabel === 'CHIẾN!' || countdownLabel === 'FIGHT!';

  return (
    <div className="absolute inset-0 z-40 pointer-events-none overflow-hidden">
      {/* Brief Comic Speed Lines Flash (200-420ms ONLY on PERFECT / Ult / FIGHT / KO) */}
      {speedLinesKey > 0 && (
        <div key={`sl-${speedLinesKey}`} className="absolute inset-0 comic-speed-lines anim-speed-flash" />
      )}

      {/* Pinned Combo Counters Underneath HP Bars (Zero Center-Arena Obstruction) */}
      {renderComboBadge(p1Combo, 'p1')}
      {renderComboBadge(p2Combo, 'p2')}

      {/* Round Countdown (HIỆP 1 / ROUND 1 -> 3 -> 2 -> 1 -> CHIẾN! / FIGHT!) */}
      {countdownLabel && (
        <div key={countdownLabel} className="absolute top-[22%] left-1/2 -translate-x-1/2 flex flex-col items-center anim-callout">
          {isFightBurst ? (
            <div className="relative flex items-center justify-center px-10 py-4">
              <svg viewBox="0 0 260 120" className="absolute inset-0 w-full h-full drop-shadow-[7px_7px_0_#0B0E18]">
                <polygon
                  points="130,4 156,28 205,8 196,42 254,48 212,74 242,108 184,96 164,116 128,96 92,116 74,94 18,108 48,74 6,48 64,40 54,10 104,28"
                  fill="#FF2A85"
                  stroke="#0B0E18"
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="relative z-10 font-comic-title text-[clamp(38px,5.6vw,84px)] leading-none text-[#FFE600] comic-stroke-lg comic-sticker-text -skew-x-6">
                {countdownLabel}
              </span>
            </div>
          ) : (
            <div className="px-8 py-2 bg-[#FFE600] border-[4px] border-[#0B0E18] shadow-[8px_8px_0_#0B0E18] comic-skew comic-sticker">
              <span className="font-comic-title text-[clamp(34px,5vw,74px)] leading-none text-[#0B0E18]">
                {countdownLabel}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Upper-Stage Neo-Comic Combat Callouts */}
      <div className="absolute top-[18%] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {callouts.map((c) => {
          if (c.type === 'PERFECT') {
            return (
              <div key={c.id} className="anim-perfect-callout flex items-center gap-2">
                <span className="font-comic-title text-[clamp(22px,2.6vw,38px)] text-[#FFE600] comic-stroke-sm">⚡</span>
                <div className="px-5 py-1 bg-[#00E5FF] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] comic-sticker comic-skew">
                  <span className="font-comic-title text-[clamp(24px,3.2vw,46px)] leading-none text-[#FFFDF5] comic-stroke-md">
                    PERFECT! ×1.5
                  </span>
                </div>
                <span className="font-comic-title text-[clamp(22px,2.6vw,38px)] text-[#FFE600] comic-stroke-sm">⚡</span>
              </div>
            );
          }

          if (c.type === 'CHI_MANG') {
            return (
              <div key={c.id} className="anim-callout px-5 py-1 bg-[#FF2A55] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] comic-sticker -rotate-3">
                <span className="font-comic-ui font-black italic text-[clamp(22px,2.8vw,40px)] leading-none text-[#FFE600] comic-stroke-md uppercase">
                  ⚡ {t('CHÍ MẠNG!', 'CRITICAL!')}
                </span>
              </div>
            );
          }

          if (c.type === 'PHAN_DON') {
            return (
              <div key={c.id} className="anim-callout px-6 py-1 bg-[#0B0E18] border-[3.5px] border-[#FFE600] shadow-[5px_5px_0_#0B0E18] -skew-x-12 -rotate-2">
                <span className="font-comic-ui font-black italic text-[clamp(20px,2.5vw,36px)] leading-none text-[#FFE600] uppercase">
                  ↩ {t('PHẢN ĐÒN!', 'COUNTER!')}
                </span>
              </div>
            );
          }

          if (c.type === 'PHA_GIAP') {
            return (
              <div key={c.id} className="anim-callout px-5 py-1 bg-[#00E5FF] border-[3.5px] border-[#0B0E18] shadow-[5px_5px_0_#0B0E18] comic-skew">
                <span className="font-comic-ui font-black italic text-[clamp(18px,2.2vw,32px)] leading-none text-[#0B0E18] uppercase">
                  💥 {t('PHÁ GIÁP!', 'ARMOR BREAK!')}
                </span>
              </div>
            );
          }

          if (c.type === 'TRUOT' || c.type === 'HET_GIO') {
            const label = c.type === 'HET_GIO' ? t('HẾT GIỜ!', 'TIME UP!') : t('TRƯỢT!', 'MISS!');
            return (
              <div key={c.id} className="anim-whiff-callout">
                <span
                  className={`font-comic-ui font-black italic text-[clamp(24px,3vw,42px)] leading-none uppercase comic-stroke-md ${
                    c.type === 'HET_GIO' ? 'text-[#FF3B30]' : 'text-[#CBD5E1]'
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          }

          if (c.type === 'KO') {
            return (
              <div key={c.id} className="anim-callout relative px-10 py-3 flex items-center justify-center">
                <svg viewBox="0 0 240 120" className="absolute inset-0 w-full h-full drop-shadow-[8px_8px_0_#0B0E18]">
                  <polygon
                    points="120,2 146,26 196,6 188,42 238,52 198,76 226,112 170,98 148,118 118,96 86,118 66,96 14,112 42,76 2,52 52,42 44,6 94,26"
                    fill="#FFE600"
                    stroke="#0B0E18"
                    strokeWidth="6"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="relative z-10 font-comic-title text-[clamp(44px,6.4vw,94px)] leading-none text-[#FF2A85] comic-stroke-lg comic-sticker-text -rotate-6">
                  K.O!
                </span>
              </div>
            );
          }

          return (
            <div key={c.id} className="anim-callout px-5 py-1 bg-[#FFE600] border-[3.5px] border-[#0B0E18] shadow-[5px_5px_0_#0B0E18] comic-skew">
              <span className="font-comic-ui font-black italic text-[clamp(18px,2.2vw,32px)] text-[#0B0E18] uppercase">
                {c.text || c.type}
              </span>
            </div>
          );
        })}
      </div>

      {/* Neo-Comic Ultimate Cut-In Banner (100% Rage) */}
      {cutin && (
        <div
          key={cutin.id}
          className="absolute top-[19%] left-0 right-0 h-[clamp(90px,11.5vw,160px)] flex items-center justify-center anim-cutin"
        >
          <div
            className="relative w-full h-full flex items-center justify-center gap-6 px-10 border-y-[5px] border-[#0B0E18] shadow-[0_8px_0_#0B0E18] overflow-hidden"
            style={{
              background: `linear-gradient(90deg, #0B0E18 0%, #FF2A85 38%, ${cutin.accentColor} 65%, #0B0E18 100%)`,
            }}
          >
            <div className="absolute inset-0 comic-halftone-yellow opacity-75 pointer-events-none" />
            <div className="absolute inset-0 comic-speed-lines opacity-55 pointer-events-none" />

            <div className="relative z-10 h-[84%] aspect-square rounded-xl border-[4px] border-[#0B0E18] comic-sticker shadow-[5px_5px_0_#0B0E18] overflow-hidden bg-[#151B2E]">
              <img src={resolveAvatarUrl(cutin.char.avatar)} alt={cutin.char.name} className="w-full h-full object-cover" />
            </div>
            <div className="relative z-10 flex flex-col">
              <span className="inline-block self-start px-3 py-0.5 mb-1 bg-[#FFE600] border-[2.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] font-comic-ui font-black text-[clamp(10px,1.05vw,15px)] tracking-[0.18em] text-[#0B0E18] uppercase">
                ★ {t('TUYỆT CHIÊU', 'ULTIMATE')} • {cutin.char.name} ★
              </span>
              <span className="font-comic-title text-[clamp(24px,3.3vw,48px)] leading-none text-[#FFFDF5] comic-stroke-lg comic-sticker-text uppercase">
                {cutin.char.ultimate}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Combat Floating Text Engine — 3-Layer Comic Damage Numbers (Normal / Crit Starburst / Ult / Heal / Shield / Take) */}
      {damages.map((d) => {
        const resolvedKind: FloatingTextKind = d.kind ?? (d.ult ? 'ult' : d.crit ? 'crit' : 'normal');
        const leftPos = d.side === 'p1' ? '33%' : '67%';

        // Type 6: Heal (+120 HP)
        if (resolvedKind === 'heal') {
          return (
            <div
              key={d.id}
              className="absolute top-[46%] flex flex-col items-center anim-dmg-float-up"
              style={{ left: leftPos }}
            >
              <div className="font-comic-title text-[clamp(28px,3.2vw,42px)] leading-none text-[#22C55E] comic-stroke-md">
                +{d.damage} HP
              </div>
            </div>
          );
        }

        // Type 7: Shield (KHIÊN / SHIELD +140)
        if (resolvedKind === 'shield') {
          return (
            <div
              key={d.id}
              className="absolute top-[46%] flex items-center gap-1.5 anim-dmg-float-up"
              style={{ left: leftPos }}
            >
              <span className="px-2.5 py-1 bg-[#38BDF8] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] font-comic-title text-[clamp(18px,2.2vw,30px)] leading-none text-[#FFFDF5] comic-stroke-sm">
                🛡 {t('KHIÊN', 'SHIELD')} +{d.damage}
              </span>
            </div>
          );
        }

        // Type 4: Ultimate Huge 3-Layer Magenta -> Electric Yellow Damage
        if (resolvedKind === 'ult') {
          return (
            <div
              key={d.id}
              className="absolute top-[43%] flex flex-col items-center anim-dmg-ult"
              style={{ left: leftPos }}
            >
              <span className="px-3 py-0.5 mb-1 bg-[#FF2A85] border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] font-comic-ui font-black italic text-[clamp(11px,1.05vw,15px)] text-[#FFE600] uppercase">
                ★ {t('TUYỆT CHIÊU', 'ULTIMATE')}{d.moveName ? ` • ${d.moveName}` : '!'}
              </span>
              <div className="relative flex items-center justify-center px-6 py-2">
                <svg viewBox="0 0 220 120" className="absolute inset-0 w-full h-full drop-shadow-[6px_6px_0_#0B0E18]">
                  <polygon
                    points="110,2 135,28 184,8 176,42 218,54 182,78 208,112 154,96 134,118 108,96 78,118 62,96 14,110 38,76 2,52 46,42 38,8 88,28"
                    fill="#FF2A85"
                    stroke="#0B0E18"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="relative z-10 font-comic-title text-[clamp(48px,6vw,84px)] leading-none text-[#FFE600] comic-stroke-lg comic-sticker-text">
                  -{d.damage}!
                </span>
              </div>
            </div>
          );
        }

        // Type 2: Critical Hit on Red Comic Starburst Polygon (-10deg, Electric Yellow -> Orange)
        if (resolvedKind === 'crit') {
          return (
            <div
              key={d.id}
              className="absolute top-[44%] flex flex-col items-center anim-dmg-crit"
              style={{ left: leftPos }}
            >
              {d.moveName && (
                <span className="px-2.5 py-0.5 mb-0.5 bg-[#0B0E18] border-2 border-[#FFE600] text-[clamp(10px,0.9vw,13px)] font-black text-[#FFE600] uppercase whitespace-nowrap">
                  ⚡ {d.moveName}
                </span>
              )}
              <div className="relative flex items-center justify-center px-6 py-2">
                <svg viewBox="0 0 200 110" className="absolute inset-0 w-full h-full drop-shadow-[5px_5px_0_#0B0E18]">
                  <polygon
                    points="100,4 124,26 168,10 160,40 198,52 164,74 186,104 138,90 120,108 98,88 72,108 58,88 14,102 36,72 4,50 44,40 36,10 78,26"
                    fill="#FF2A55"
                    stroke="#0B0E18"
                    strokeWidth="5"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="relative z-10 font-comic-title text-[clamp(38px,4.8vw,66px)] leading-none text-[#FFE600] comic-stroke-lg comic-sticker-text">
                  -{d.damage}!
                </span>
              </div>
            </div>
          );
        }

        // Type 1: Normal Hit (Cream #FFFDF5 with 4px Ink Outline, or Alert Red when Taking Damage)
        return (
          <div
            key={d.id}
            className={`absolute top-[46%] flex flex-col items-center ${d.isDealing ? 'anim-dmg-normal' : 'anim-dmg-take'}`}
            style={{
              left: leftPos,
              ['--dx' as string]: `${d.dx ?? 0}px`,
            }}
          >
            {d.moveName && (
              <span
                className={`px-2.5 py-0.5 mb-0.5 border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[clamp(9.5px,0.88vw,13px)] font-black uppercase whitespace-nowrap ${
                  d.isDealing ? 'bg-[#FFE600] text-[#0B0E18]' : 'bg-[#0B0E18] text-[#FF3B30]'
                }`}
              >
                {d.isDealing ? `⚔ ${d.moveName}` : `💥 ${d.moveName}`}
              </span>
            )}
            <div
              className={`font-comic-title leading-none comic-stroke-md ${
                d.isDealing
                  ? 'text-[clamp(32px,3.8vw,48px)] text-[#FFFDF5]'
                  : 'text-[clamp(32px,3.8vw,50px)] text-[#FF3B30]'
              }`}
            >
              -{d.damage}
            </div>
          </div>
        );
      })}
    </div>
  );
};
