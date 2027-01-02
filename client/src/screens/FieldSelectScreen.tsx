import React from 'react';
import { FIELDS, type FieldId } from '@shared/fields';
import type { Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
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
  const { t, fieldText } = useLanguage();

  const pickRandomField = () => {
    if (!canSelect) return;
    soundEngine.playSelect();
    const others = FIELDS.filter((f) => f.id !== selectedField);
    const pick = others[Math.floor(Math.random() * others.length)] || FIELDS[0];
    onSelect(pick.id);
  };

  return (
    <div className="mobile-select-shell relative flex-1 flex flex-col justify-between px-2.5 sm:px-6 py-[clamp(5px,1vh,12px)] overflow-hidden bg-[#151B2E]">
      {/* Mode-specific Neo-Comic Pop Background (Offline Dojo / Online PvP Arena) + Halftone Veil */}
      <img
        src={`${MODE_BGS}/${mode === 'online' ? 'online' : 'offline'}.webp?v=12`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-32"
      />
      <div className="absolute inset-0 bg-[#151B2E]/72 comic-halftone pointer-events-none" />

      {/* Top Comic Header Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-1 sm:mb-2 shrink-0">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="mobile-select-banner px-3 sm:px-4 py-0.5 sm:py-1 bg-[#FFE600] border-[2.5px] sm:border-[3.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew">
            <h1 className="font-comic-title text-[clamp(11px,min(1.8vw,3.3vh),26px)] leading-none text-[#0B0E18] uppercase">
              {t('CHỌN LĨNH VỰC KIẾN THỨC', 'SELECT KNOWLEDGE FIELD')}
            </h1>
          </div>
        </div>

        {mode === 'online' && (
          <div className="px-2.5 sm:px-3 py-0.5 sm:py-1 bg-[#FF2A85] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew">
            <span className="text-[9.5px] sm:text-xs font-black text-white uppercase">
              {canSelect
                ? t('★ BẠN LÀ CHỦ PHÒNG — HÃY CHỌN CHỦ ĐỀ', '★ YOU ARE HOST — PICK THE FIELD')
                : t(
                    `⏳ CHỦ PHÒNG ${hostName || 'P1'} ĐANG CHỌN CHỦ ĐỀ...`,
                    `⏳ HOST ${hostName || 'P1'} IS CHOOSING A FIELD...`,
                  )}
            </span>
          </div>
        )}
      </div>

      {/* Responsive Comic Panel Grid of 20 Knowledge Fields (6 cols on desktop, compact 4 cols on mobile landscape) */}
      <div className="mobile-field-grid relative z-10 flex-1 grid grid-cols-3 min-[660px]:grid-cols-4 xl:grid-cols-6 auto-rows-[minmax(112px,1fr)] sm:auto-rows-[minmax(132px,1fr)] gap-2 sm:gap-2.5 overflow-y-auto custom-scroll pr-1 py-0.5 min-h-0">
        {FIELDS.map((f) => {
          const isSelected = selectedField === f.id;
          const ft = fieldText(f);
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
              className={`comic-btn group relative rounded-xl sm:rounded-2xl overflow-hidden text-left flex flex-col justify-between p-1.5 sm:p-2.5 bg-[#151B2E] ${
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
                alt={ft.name}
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

              {/* Top Row: Pre-Framed Neo-Comic Transparent Icon + Active Selection Stamp */}
              <div className="relative z-10 flex items-start justify-between gap-1.5 pt-0.5">
                <img
                  src={`/${f.icon}`}
                  alt={ft.name}
                  className="w-[clamp(24px,min(3.1vw,6.8vh),60px)] h-[clamp(24px,min(3.1vw,6.8vh),60px)] object-contain drop-shadow-[2px_2px_0_#0B0E18] transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-3 shrink-0"
                />

                {isSelected && (
                  <span className="px-1.5 sm:px-2 py-0.5 bg-[#FFE600] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(7.5px,0.7vw,11.5px)] font-black text-[#0B0E18] uppercase">
                    <span>★ {t('CHỌN', 'PICKED')}</span>
                  </span>
                )}
              </div>

              {/* Field Title, Tagline & Progress Bars */}
              <div className="relative z-10 mt-0.5">
                <h3 className="text-[clamp(10px,min(1.15vw,2.5vh),19px)] font-black text-[#FFFDF5] uppercase tracking-tight leading-tight comic-stroke-xs truncate">
                  {ft.name}
                </h3>
                <p className="mobile-hide-short text-[clamp(9px,0.78vw,12.5px)] font-semibold text-slate-100/95 mt-0.5 line-clamp-1 drop-shadow-[1px_1px_0_#0B0E18]">
                  {ft.tagline}
                </p>

                <div className="mt-0.5 sm:mt-1 grid grid-cols-2 gap-1.5 sm:gap-2">
                  <div>
                    <div className="flex justify-between text-[clamp(7.5px,0.68vw,11px)] font-black">
                      <span className="text-slate-100 uppercase">{t('TƯỚNG', 'FIGHTERS')}</span>
                      <span className="font-comic-num text-[#00E5FF]">
                        {ownedChars}/{totalChars}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-sm bg-[#0B0E18] p-[1px] mt-0.5 overflow-hidden border border-white/15">
                      <div className="h-full" style={{ width: `${charPct}%`, backgroundColor: f.accent }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[clamp(7.5px,0.7vw,11.5px)] font-black">
                      <span className="text-slate-100 uppercase">{t('SÀN', 'ARENAS')}</span>
                      <span className="font-comic-num text-[#FFE600]">
                        {ownedArenas}/{totalArenas}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-sm bg-[#0B0E18] p-[1px] mt-0.5 overflow-hidden border border-white/15">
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
      <div className="relative z-10 mt-1 sm:mt-2 flex items-center justify-center gap-2.5 sm:gap-4 shrink-0">
        {canSelect && (
          <>
            <button
              onClick={pickRandomField}
              className="comic-skew-btn mobile-topbar-btn px-3.5 sm:px-5 py-1 sm:py-2 bg-[#FFFDF5] text-[#0B0E18] font-black text-[11px] sm:text-sm uppercase cursor-pointer"
              title={t('Chọn ngẫu nhiên 1 lĩnh vực', 'Pick a random knowledge field')}
            >
              <span>🎲 {t('CHỦ ĐỀ NGẪU NHIÊN', 'RANDOM FIELD')}</span>
            </button>
            <button
              onClick={() => {
                soundEngine.playSelect();
                onConfirm();
              }}
              data-testid="btn-confirm-field"
              className="comic-skew-btn mobile-topbar-btn px-5 sm:px-7 py-1 sm:py-2 bg-[#FFE600] text-[#0B0E18] font-black text-xs sm:text-base uppercase cursor-pointer"
            >
              <span>{t('XÁC NHẬN & CHỌN TƯỚNG →', 'CONFIRM & PICK FIGHTER →')}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
