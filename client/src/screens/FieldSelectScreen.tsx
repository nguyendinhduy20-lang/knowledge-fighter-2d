import React from 'react';
import { FIELDS, type FieldId } from '@shared/fields';
import type { Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { soundEngine } from '../engine/SoundEngine';

interface FieldSelectScreenProps {
  catalog: Catalog;
  selectedField: FieldId;
  mode: 'offline' | 'online';
  canSelect?: boolean;
  hostName?: string;
  onSelect: (field: FieldId) => void;
  onConfirm: () => void;
}

const MODE_BGS = '/assets/neo_comic/modes';

export const FieldSelectScreen: React.FC<FieldSelectScreenProps> = ({
  catalog,
  selectedField,
  mode,
  canSelect = true,
  hostName,
  onSelect,
  onConfirm,
}) => {
  const { profile } = useProfile();

  const pickRandomField = () => {
    if (!canSelect) return;
    soundEngine.playSelect();
    const others = FIELDS.filter((f) => f.id !== selectedField);
    const pick = others[Math.floor(Math.random() * others.length)] || FIELDS[0];
    onSelect(pick.id);
  };

  return (
    <div className="relative flex-1 flex flex-col justify-between px-2.5 sm:px-6 py-[clamp(6px,1.1vh,12px)] overflow-hidden bg-[#151B2E]">
      {/* Mode-specific Neo-Comic Pop Background (Offline Dojo / Online PvP Arena) + Halftone Veil */}
      <img
        src={`${MODE_BGS}/${mode === 'online' ? 'online' : 'offline'}.webp`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-32"
      />
      <div className="absolute inset-0 bg-[#151B2E]/72 comic-halftone pointer-events-none" />

      {/* Top Comic Header Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-1.5 sm:mb-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="px-3 sm:px-4 py-0.5 sm:py-1 bg-[#FFE600] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew">
            <h1 className="font-comic-title text-[clamp(12px,min(1.9vw,3.5vh),26px)] leading-none text-[#0B0E18] uppercase">
              CHỌN LĨNH VỰC KIẾN THỨC
            </h1>
          </div>
          <span className="hidden sm:inline-block px-2.5 sm:px-3 py-0.5 sm:py-1 rounded bg-[#0B0E18] border-2 border-[#00E5FF] font-comic-num text-[10px] sm:text-xs font-bold text-[#00E5FF]">
            {FIELDS.length} CHỦ ĐỀ • 70.000+ CÂU &amp; TOÁN ∞
          </span>
        </div>

        {mode === 'online' && (
          <div className="px-3 py-0.5 sm:py-1 bg-[#FF2A85] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew">
            <span className="text-[10px] sm:text-xs font-black text-white uppercase">
              {canSelect
                ? '★ BẠN LÀ CHỦ PHÒNG — HÃY CHỌN CHỦ ĐỀ'
                : `⏳ CHỦ PHÒNG ${hostName || 'P1'} ĐANG CHỌN CHỦ ĐỀ...`}
            </span>
          </div>
        )}
      </div>

      {/* Responsive Comic Panel Grid of 15 Knowledge Fields (exact 5x3 on desktop!) */}
      <div className="relative z-10 flex-1 grid grid-cols-3 min-[660px]:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-2.5 overflow-y-auto custom-scroll pr-1 py-0.5 min-h-0">
        {FIELDS.map((f) => {
          const isSelected = selectedField === f.id;
          const totalChars = catalog.characters.filter((c) => c.field === f.id).length;
          const ownedChars = catalog.characters.filter(
            (c) => c.field === f.id && (c.free || profile.unlockedChars.includes(c.id)),
          ).length;
          const totalArenas = catalog.arenas.filter((a) => a.field === f.id).length;
          const ownedArenas = catalog.arenas.filter(
            (a) => a.field === f.id && (a.free || profile.unlockedArenas.includes(a.id)),
          ).length;
          const charPct = Math.round((ownedChars / Math.max(1, totalChars)) * 100);
          const arenaPct = Math.round((ownedArenas / Math.max(1, totalArenas)) * 100);

          return (
            <button
              key={f.id}
              disabled={!canSelect}
              onMouseEnter={() => canSelect && soundEngine.playRosterHover()}
              onClick={() => {
                if (!canSelect) return;
                soundEngine.playClick();
                onSelect(f.id);
              }}
              onDoubleClick={() => {
                if (!canSelect) return;
                soundEngine.playSelect();
                onSelect(f.id);
                onConfirm();
              }}
              data-testid={`field-card-${f.id}`}
              className={`comic-btn group relative rounded-xl sm:rounded-2xl overflow-hidden text-left flex flex-col justify-between p-2 sm:p-2.5 bg-[#151B2E] min-h-[104px] sm:min-h-[122px] ${
                isSelected ? 'comic-sticker -translate-y-0.5' : ''
              } ${canSelect ? 'cursor-pointer' : 'cursor-default'}`}
              style={{
                borderWidth: '3px',
                borderColor: '#0B0E18',
                boxShadow: isSelected ? `4px 4px 0px ${f.accent}` : '3px 3px 0px #0B0E18',
              }}
            >
              {/* Colored Comic Header Accent Bar */}
              <div
                className="absolute top-0 left-0 right-0 h-1.5 border-b-2 border-[#0B0E18] z-20"
                style={{ backgroundColor: f.accent }}
              />

              {/* Full-Color Neo-Comic Field Cover Artwork */}
              <img
                src={`/${f.card}`}
                alt={f.name}
                className="absolute inset-0 w-full h-full object-cover object-center opacity-95 group-hover:scale-105 transition-transform duration-300"
              />

              {/* Smart Bottom-Weighted Readability Scrim */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(11,14,24,0.14) 0%, rgba(11,14,24,0.18) 34%, rgba(11,14,24,0.86) 68%, rgba(11,14,24,0.97) 100%)',
                }}
              />

              {/* Top Row: Pre-Framed Neo-Comic Transparent Icon + Status Badge */}
              <div className="relative z-10 flex items-start justify-between gap-1.5 pt-0.5">
                <img
                  src={`/${f.icon}`}
                  alt={f.name}
                  className="w-[clamp(28px,min(3.3vw,7.2vh),60px)] h-[clamp(28px,min(3.3vw,7.2vh),60px)] object-contain drop-shadow-[2px_2px_0_#0B0E18] transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 shrink-0"
                />

                {isSelected ? (
                  <span className="px-1.5 sm:px-2 py-0.5 bg-[#FFE600] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(8px,0.72vw,11.5px)] font-black text-[#0B0E18] uppercase">
                    <span>★ CHỌN</span>
                  </span>
                ) : f.proceduralQuiz ? (
                  <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#00E5FF] border border-[#0B0E18] sm:border-2 font-comic-num text-[clamp(8px,0.72vw,11.5px)] font-black text-[#0B0E18] shadow-[2px_2px_0_#0B0E18]">
                    ∞ TỰ SINH
                  </span>
                ) : (
                  <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#0B0E18]/90 border border-[#FFFDF5]/70 sm:border-2 font-comic-num text-[clamp(8px,0.72vw,11.5px)] font-bold text-[#FFFDF5] shadow-[2px_2px_0_#0B0E18]">
                    5.000 CÂU
                  </span>
                )}
              </div>

              {/* Field Title, Tagline & Progress Bars */}
              <div className="relative z-10 mt-0.5">
                <h3 className="text-[clamp(10.5px,min(1.2vw,2.6vh),19px)] font-black text-[#FFFDF5] uppercase tracking-tight leading-tight comic-stroke-xs truncate">
                  {f.name}
                </h3>
                <p className="mobile-hide-short text-[clamp(9px,0.78vw,12.5px)] font-semibold text-slate-100/95 mt-0.5 line-clamp-1 drop-shadow-[1px_1px_0_#0B0E18]">
                  {f.tagline}
                </p>

                <div className="mt-1 grid grid-cols-2 gap-1.5 sm:gap-2">
                  <div>
                    <div className="flex justify-between text-[clamp(8px,0.7vw,11px)] font-black">
                      <span className="text-slate-100 uppercase">TƯỚNG</span>
                      <span className="font-comic-num text-[#00E5FF]">
                        {ownedChars}/{totalChars}
                      </span>
                    </div>
                    <div className="h-1.5 sm:h-2 rounded-sm bg-[#0B0E18] p-[1px] mt-0.5 overflow-hidden border border-white/15">
                      <div className="h-full" style={{ width: `${charPct}%`, backgroundColor: f.accent }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[clamp(8px,0.75vw,11.5px)] font-black">
                      <span className="text-slate-100 uppercase">SÀN</span>
                      <span className="font-comic-num text-[#FFE600]">
                        {ownedArenas}/{totalArenas}
                      </span>
                    </div>
                    <div className="h-1.5 sm:h-2 rounded-sm bg-[#0B0E18] p-[1px] mt-0.5 overflow-hidden border border-white/15">
                      <div className="h-full bg-[#FFE600]" style={{ width: `${arenaPct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Tactile Neo-Comic Pop CTA Buttons */}
      <div className="relative z-10 mt-1.5 sm:mt-2.5 flex items-center justify-center gap-3 sm:gap-4 shrink-0">
        {canSelect && (
          <>
            <button
              onClick={pickRandomField}
              className="comic-skew-btn px-3.5 sm:px-5 py-1.5 sm:py-2.5 bg-[#FFFDF5] text-[#0B0E18] font-black text-[11px] sm:text-sm uppercase cursor-pointer"
              title="Chọn ngẫu nhiên 1 lĩnh vực"
            >
              <span>🎲 CHỦ ĐỀ NGẪU NHIÊN</span>
            </button>
            <button
              onClick={() => {
                soundEngine.playSelect();
                onConfirm();
              }}
              data-testid="btn-confirm-field"
              className="comic-skew-btn px-5 sm:px-7 py-1.5 sm:py-2.5 bg-[#FFE600] text-[#0B0E18] font-black text-xs sm:text-base uppercase cursor-pointer"
            >
              <span>XÁC NHẬN &amp; CHỌN TƯỚNG →</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
