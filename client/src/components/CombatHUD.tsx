import React from 'react';
import type { FighterState, Side } from '@shared/combat';
import type { CharacterDef } from '@shared/types';
import { COMBAT_CONFIG } from '@shared/combat';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { TitleBadge } from './TitleBadge';

export interface HudHpDelta {
  id: number;
  side: Side;
  amount: number;
  crit: boolean;
  ult: boolean;
  isMine: boolean;
}

interface CombatHUDProps {
  p1: FighterState;
  p2: FighterState;
  p1Char: CharacterDef;
  p2Char: CharacterDef;
  p1Name: string;
  p2Name: string;
  p1TitleId?: string | null;
  p2TitleId?: string | null;
  p1Hit: boolean;
  p2Hit: boolean;
  hpDeltas: HudHpDelta[];
  round: number;
  roundTimeLeft: number;
  accentColor: string;
  accentColor2: string;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
}

const FighterHudSide: React.FC<{
  side: Side;
  fighter: FighterState;
  char: CharacterDef;
  playerName: string;
  titleId?: string | null;
  isHit: boolean;
  deltas: HudHpDelta[];
}> = ({ side, fighter, char, playerName, titleId, isHit, deltas }) => {
  const isLeft = side === 'p1';
  const hpPct = Math.max(0, Math.min(100, (fighter.hp / fighter.maxHp) * 100));
  const ragePct = Math.max(0, Math.min(100, (fighter.rage / COMBAT_CONFIG.MAX_RAGE) * 100));
  const ultReady = ragePct >= 99;
  const lowHp = hpPct < 25;

  const sideColor = isLeft ? '#00E5FF' : '#FF2A85';

  return (
    <div className={`flex items-start gap-1.5 sm:gap-2.5 flex-1 min-w-0 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}>
      {/* Neo-Comic Cut-Corner Ink-Framed Avatar (3 states: normal, hit, full rage) */}
      <div
        className={`relative shrink-0 w-[clamp(42px,min(6.2vw,12.5vh),90px)] h-[clamp(42px,min(6.2vw,12.5vh),90px)] rounded-xl p-0.5 sm:p-1 border-[3px] sm:border-[4px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] transition-colors duration-100 ${
          ultReady ? 'anim-ult-pulse' : ''
        }`}
        style={{
          backgroundColor: isHit ? '#FF3B30' : ultReady ? '#FFE600' : sideColor,
        }}
      >
        <div className="w-full h-full rounded-lg overflow-hidden border-[2px] sm:border-[2.5px] border-[#0B0E18] bg-[#0E1322]">
          <img
            src={resolveAvatarUrl(char.avatar)}
            alt={char.name}
            className={`w-full h-full object-cover ${isLeft ? '' : '-scale-x-100'} ${
              isHit ? 'brightness-150 saturate-150' : ''
            }`}
          />
        </div>
        <div
          className={`absolute -bottom-1.5 sm:-bottom-2 ${isLeft ? '-left-1' : '-right-1'} z-20 px-1 sm:px-1.5 py-0.5 rounded bg-[#0B0E18] border-2 border-[#FFFDF5] font-comic-title text-[8.5px] sm:text-[9.5px] leading-none`}
          style={{ color: sideColor }}
        >
          {isLeft ? 'P1' : 'P2'}
        </div>
      </div>

      {/* Nameplate, Equipped Title, Round Stars, Skewed HP Bar + Delayed White Bar, and Rage Bar */}
      <div className={`flex-1 min-w-0 pt-0.5 flex flex-col gap-0.5 sm:gap-1 ${isLeft ? 'items-start' : 'items-end'}`}>
        {/* Name + Equipped Title + Fighter Nickname + Comic Round Pips */}
        <div className={`w-full flex items-center justify-between gap-1.5 sm:gap-2 px-0.5 sm:px-1 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}>
          <div className={`flex items-center gap-1 sm:gap-1.5 min-w-0 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}>
            <span className="text-[clamp(10px,min(1.2vw,2.7vh),17px)] font-black text-[#FFFDF5] uppercase comic-stroke-xs truncate">
              {playerName}
            </span>
            {titleId && <TitleBadge titleId={titleId} size="xs" className="hidden md:inline-flex" />}
            <span className="text-[clamp(9px,min(0.88vw,2.2vh),13px)] font-black text-[#FFE600] comic-stroke-xs uppercase truncate hidden sm:inline">
              • {char.name}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {Array.from({ length: COMBAT_CONFIG.ROUNDS_TO_WIN }).map((_, idx) => {
              const won = idx < fighter.roundsWon;
              return (
                <span
                  key={idx}
                  className={`w-[clamp(11px,min(1.5vw,3.1vh),22px)] h-[clamp(11px,min(1.5vw,3.1vh),22px)] rounded-sm rotate-45 border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] flex items-center justify-center ${
                    won ? 'bg-[#FFE600]' : 'bg-[#151B2E]'
                  }`}
                  title={won ? 'Thắng hiệp' : 'Chưa thắng'}
                />
              );
            })}
          </div>
        </div>

        {/* Skewed -8deg Total HP Bar with Delayed White Damage Bar + Floating HP Loss */}
        <div className="relative w-full">
          <div
            className={`relative w-full h-[clamp(17px,min(2.4vw,4.8vh),34px)] bg-[#0E1322] border-[3px] sm:border-[4px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] overflow-hidden ${
              isLeft ? 'skew-hud' : 'skew-hud-right'
            } ${isHit ? 'outline outline-3 outline-[#FF3B30]' : ''}`}
          >
            <div
              className="absolute top-0 bottom-0 bg-[#FFFDF5] transition-all duration-700 ease-out"
              style={{
                [isLeft ? 'left' : 'right']: 0,
                width: `${hpPct}%`,
              }}
            />
            <div
              className={`absolute top-0 bottom-0 transition-all duration-150 ease-out ${lowHp ? 'animate-pulse' : ''}`}
              style={{
                [isLeft ? 'left' : 'right']: 0,
                width: `${hpPct}%`,
                background: lowHp
                  ? '#FF3B30'
                  : isLeft
                    ? 'linear-gradient(90deg, #00E5FF 0%, #22C55E 100%)'
                    : 'linear-gradient(270deg, #FF2A85 0%, #FF5E00 100%)',
              }}
            />
            <div className="absolute top-0 left-0 right-0 h-[28%] bg-white/25 pointer-events-none" />
            <div className="absolute inset-0 flex pointer-events-none">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="flex-1 border-r-2 border-[#0B0E18]/45 last:border-r-0" />
              ))}
            </div>
            <div
              className={`absolute inset-0 flex items-center ${
                isLeft ? 'justify-start pl-2 sm:pl-3' : 'justify-end pr-2 sm:pr-3'
              } font-comic-num text-[clamp(9.5px,min(1.05vw,2.5vh),16px)] font-bold text-[#FFFDF5] comic-stroke-xs`}
            >
              <span className={isLeft ? 'skew-x-[8deg]' : '-skew-x-[8deg]'}>
                {fighter.hp} / {fighter.maxHp}
              </span>
            </div>
          </div>

          {deltas.map((d) => {
            const anchorPct = Math.max(12, Math.min(88, isLeft ? hpPct : 100 - hpPct));
            return (
              <div
                key={d.id}
                className="absolute top-full z-30 pointer-events-none anim-hp-delta whitespace-nowrap"
                style={{ left: `${anchorPct}%` }}
              >
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] font-comic-num font-bold ${
                    d.ult
                      ? 'bg-[#FF2A85] text-[#FFE600] text-[clamp(11px,1.3vw,18px)]'
                      : d.crit
                        ? 'bg-[#FFE600] text-[#0B0E18] text-[clamp(10.5px,1.2vw,17px)]'
                        : d.isMine
                          ? 'bg-[#FF3B30] text-white text-[clamp(10px,1.1vw,15px)]'
                          : 'bg-[#FFFDF5] text-[#0B0E18] text-[clamp(10px,1.1vw,15px)]'
                  }`}
                >
                  <span>-{d.amount} HP</span>
                  {d.ult && <span className="font-comic-ui font-black text-[0.78em] uppercase">TUYỆT CHIÊU!</span>}
                  {!d.ult && d.crit && (
                    <span className="font-comic-ui font-black text-[0.78em] uppercase">CHÍ MẠNG!</span>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {/* 3-Tier Ultimate (Rage 0-100%) Bar */}
        <div className={`w-[84%] flex items-center gap-1 sm:gap-1.5 ${isLeft ? 'flex-row' : 'flex-row-reverse'}`}>
          <div
            className={`relative flex-1 h-[clamp(9px,min(1.2vw,2.6vh),17px)] bg-[#0E1322] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] overflow-hidden ${
              isLeft ? 'skew-hud' : 'skew-hud-right'
            } ${ultReady ? 'anim-ult-pulse' : ''}`}
          >
            <div
              className={`absolute top-0 bottom-0 transition-all duration-300 ${ultReady ? 'comic-halftone-yellow' : ''}`}
              style={{
                [isLeft ? 'left' : 'right']: 0,
                width: `${ragePct}%`,
                background: ultReady
                  ? 'linear-gradient(90deg, #FF2A85 0%, #FFE600 100%)'
                  : 'linear-gradient(90deg, #FFE600 0%, #FF7A00 100%)',
              }}
            />
            <div className="absolute inset-0 grid grid-cols-3 pointer-events-none">
              <div className="border-r-[2px] border-[#0B0E18]" />
              <div className="border-r-[2px] border-[#0B0E18]" />
              <div />
            </div>
          </div>
          <span
            className={`px-1 sm:px-1.5 py-0.5 rounded border-2 border-[#0B0E18] font-comic-num text-[clamp(8px,0.82vw,11.5px)] font-bold leading-none shrink-0 ${
              ultReady
                ? 'bg-[#FF2A85] text-[#FFE600] animate-pulse'
                : 'bg-[#0B0E18] text-[#FFE600]'
            }`}
          >
            {ultReady ? '★ NỘ ĐẦY!' : `NỘ ${Math.round(ragePct)}%`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const CombatHUD: React.FC<CombatHUDProps> = ({
  p1,
  p2,
  p1Char,
  p2Char,
  p1Name,
  p2Name,
  p1TitleId,
  p2TitleId,
  p1Hit,
  p2Hit,
  hpDeltas,
  round,
  roundTimeLeft,
  muted,
  onToggleMute,
  onPause,
}) => {
  const isThreeDigits = roundTimeLeft >= 100;
  const urgent = roundTimeLeft <= 20;

  return (
    <div className="absolute top-0 left-0 right-0 z-20 pl-[2%] pr-[6.2%] lg:px-[4%] pt-[1%] lg:pt-[1.2%] pointer-events-none">
      <div className="flex items-start justify-between gap-[clamp(6px,1.4vw,22px)]">
        <FighterHudSide
          side="p1"
          fighter={p1}
          char={p1Char}
          playerName={p1Name}
          titleId={p1TitleId}
          isHit={p1Hit}
          deltas={hpDeltas.filter((d) => d.side === 'p1')}
        />

        {/* Center Comic Stopwatch Timer + HIỆP Badge */}
        <div className="relative shrink-0 flex flex-col items-center -mt-0.5">
          <div className="w-4 sm:w-5 h-1.5 sm:h-2 rounded-t-md bg-[#FFE600] border-x-[2.5px] sm:border-x-[3px] border-t-[2.5px] sm:border-t-[3px] border-[#0B0E18]" />
          <div
            className={`relative w-[clamp(44px,min(6.2vw,12.5vh),92px)] h-[clamp(44px,min(6.2vw,12.5vh),92px)] rounded-full border-[3px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] flex items-center justify-center p-1 sm:p-1.5 ${
              urgent ? 'bg-[#FF3B30] animate-pulse' : 'bg-[#FFE600]'
            }`}
          >
            <div className="w-full h-full rounded-full bg-[#FFFDF5] border-[2.5px] sm:border-[3px] border-[#0B0E18] flex items-center justify-center">
              <span
                className={`font-comic-num font-bold leading-none ${
                  isThreeDigits
                    ? 'text-[clamp(12px,min(1.75vw,3.8vh),26px)]'
                    : 'text-[clamp(15px,min(2.2vw,4.5vh),34px)]'
                } ${urgent ? 'text-[#FF3B30]' : 'text-[#0B0E18]'}`}
              >
                {String(roundTimeLeft).padStart(2, '0')}
              </span>
            </div>
          </div>
          <div className="-mt-1.5 sm:-mt-2 px-2 sm:px-3 py-0.5 bg-[#0B0E18] border-[2px] sm:border-[2.5px] border-[#FFE600] shadow-[2px_2px_0_#0B0E18] comic-skew font-comic-title text-[clamp(8px,0.85vw,12px)] text-[#FFE600] uppercase">
            <span>HIỆP {round}</span>
          </div>
        </div>

        <FighterHudSide
          side="p2"
          fighter={p2}
          char={p2Char}
          playerName={p2Name}
          titleId={p2TitleId}
          isHit={p2Hit}
          deltas={hpDeltas.filter((d) => d.side === 'p2')}
        />
      </div>

      {/* Compact Utility Comic Buttons (thumb-friendly touch targets in right gutter) */}
      <div className="absolute top-[1%] right-[0.8%] flex flex-col items-center gap-1.5 pointer-events-auto">
        <button
          onClick={onToggleMute}
          title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
          className={`comic-btn-sm w-8 h-8 rounded-lg flex items-center justify-center text-sm font-black cursor-pointer ${
            muted ? 'bg-[#FF3B30] text-white' : 'bg-[#FFFDF5] text-[#0B0E18]'
          }`}
        >
          {muted ? '🔇' : '🔊'}
        </button>
        <button
          onClick={onPause}
          title="Tạm dừng / Rời trận"
          className="comic-btn-sm w-8 h-8 rounded-lg bg-[#FFE600] text-[#0B0E18] flex items-center justify-center text-sm font-black cursor-pointer"
        >
          ❚❚
        </button>
      </div>
    </div>
  );
};
