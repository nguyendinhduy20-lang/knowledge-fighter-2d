import React, { useEffect, useState } from 'react';
import { FIELD_MAP, type FieldId } from '@shared/fields';
import { COMBAT_CONFIG } from '@shared/combat';
import type { Catalog, CharacterDef } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { soundEngine } from '../engine/SoundEngine';
import { assetLoader, resolveAvatarUrl, resolveSplashUrl } from '../engine/AssetLoader';

interface CharacterSelectScreenProps {
  catalog: Catalog;
  field: FieldId;
  selectedCharId: string;
  mode: 'offline' | 'online';
  confirmed?: boolean;
  opponentInfo?: { name: string; charId: string | null; confirmed: boolean } | null;
  onSelect: (charId: string) => void;
  onConfirm: (charId: string) => void;
  onUnlocked?: (unlockedChars: string[], unlockedArenas: string[]) => void;
}

const UI_BG = '/assets/ui_pack/bg';

const StatRow: React.FC<{ label: string; value: number; color: string }> = ({ label, value, color }) => (
  <div>
    <div className="flex justify-between text-[9.5px] font-black tracking-wide leading-none">
      <span className="text-slate-200 uppercase">{label}</span>
      <span className="font-comic-num text-[#FFFDF5]">{value}</span>
    </div>
    <div className="h-2 rounded-sm bg-[#0B0E18] p-[1.5px] mt-0.5 overflow-hidden comic-skew">
      <div className="h-full transition-all duration-200" style={{ width: `${value}%`, backgroundColor: color }} />
    </div>
  </div>
);

export const CharacterSelectScreen: React.FC<CharacterSelectScreenProps> = ({
  catalog,
  field,
  selectedCharId,
  mode,
  confirmed = false,
  opponentInfo,
  onSelect,
  onConfirm,
  onUnlocked,
}) => {
  const { profile, buyItem } = useProfile();
  const { t, fieldText } = useLanguage();
  const [previewCharId, setPreviewCharId] = useState<string>(selectedCharId);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (selectedCharId) setPreviewCharId(selectedCharId);
  }, [selectedCharId, field]);

  const fieldDef = FIELD_MAP[field];
  const ft = fieldText(fieldDef);
  const chars = catalog.characters.filter((c) => c.field === field);
  const preview: CharacterDef = chars.find((c) => c.id === previewCharId) || chars.find((c) => c.id === selectedCharId) || chars[0];
  const isUnlocked = (c: CharacterDef) => c.free || profile.unlockedChars.includes(c.id);
  const previewUnlocked = preview ? isUnlocked(preview) : false;

  const oppChar = opponentInfo?.charId ? catalog.characters.find((c) => c.id === opponentInfo.charId) : null;
  const unlockedCount = chars.filter(isUnlocked).length;

  // Preload Splash Art posters for the current field so switching fighters in Character Select is instant
  useEffect(() => {
    const urls = chars.map((c) => resolveSplashUrl(c.splash, c.image)).filter(Boolean);
    assetLoader.preloadImages(urls);
  }, [field, catalog]);

  const previewSplashUrl = preview ? resolveSplashUrl(preview.splash, preview.image) : '';
  const oppSplashUrl = oppChar ? resolveSplashUrl(oppChar.splash, oppChar.image) : '';

  const handleUnlock = async (c: CharacterDef) => {
    if (profile.knowCoins < c.price) {
      soundEngine.playLocked();
      setNotice(
        t(
          `Không đủ Know Coin! Cần thêm ${c.price - profile.knowCoins} KC để mở khóa ${c.name}.`,
          `Not enough Know Coins! Need ${c.price - profile.knowCoins} more KC to unlock ${c.name}.`,
        ),
      );
      return;
    }
    setBusyId(c.id);
    setNotice(null);
    const res = await buyItem('char', c.id);
    setBusyId(null);
    if (res.ok) {
      soundEngine.playUnlockItem();
      onUnlocked?.(res.profile.unlockedChars, res.profile.unlockedArenas);
      setPreviewCharId(c.id);
      if (!confirmed) {
        onSelect(c.id);
      }
      setNotice(
        confirmed
          ? t(`Đã mở khóa ${c.name} (-${res.price} KC) vào bộ sưu tập!`, `Unlocked ${c.name} (-${res.price} KC) to your roster!`)
          : t(`Đã mở khóa & chọn ${c.name} (-${res.price} KC)!`, `Unlocked & selected ${c.name} (-${res.price} KC)!`),
      );
    } else {
      soundEngine.playLocked();
      setNotice(res.error);
    }
  };

  const handleRandomChar = () => {
    if (confirmed) return;
    const pool = chars.filter(isUnlocked);
    if (!pool.length) return;
    soundEngine.playSelect();
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setPreviewCharId(pick.id);
    onSelect(pick.id);
  };

  return (
    <div className="mobile-select-shell relative flex-1 flex flex-col p-2 sm:p-3.5 gap-1.5 sm:gap-2.5 overflow-hidden bg-[#151B2E]">
      <img
        src={`${UI_BG}/bg_fighter_select.webp?v=12`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-26"
      />
      <div className="absolute inset-0 bg-[#151B2E]/72 comic-halftone pointer-events-none" />

      {/* Top Comic Header Strip */}
      <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
        <div
          className="mobile-select-banner px-3 sm:px-4 py-0.5 sm:py-1 bg-[#151B2E] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew flex items-center gap-2"
          style={{ borderLeftWidth: '8px', borderLeftColor: fieldDef.accent }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[11px] sm:text-sm font-black uppercase text-[#FFFDF5]">
              {t('CHỦ ĐỀ:', 'FIELD:')} {ft.name}
            </span>
            <span className="font-comic-num text-[10.5px] sm:text-xs font-bold text-[#FFE600]">
              • {unlockedCount}/{chars.length} {t('TƯỚNG ĐÃ MỞ • 350 KC / TƯỚNG', 'UNLOCKED • 350 KC EACH')}
            </span>
          </div>
        </div>

        <div className="hidden lg:block px-4 py-1 bg-[#FFE600] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew">
          <span className="font-comic-title text-xs text-[#0B0E18] uppercase">
            {t('SẢNH CHỌN TƯỚNG', 'FIGHTER SELECT')} • {catalog.characters.length} {t('VÕ SĨ', 'FIGHTERS')}
          </span>
        </div>
      </div>

      {/* 3-Column Neo-Comic Layout: P1 Showcase | Center Roster Grid | P2/AI Showcase */}
      <div className="relative z-10 flex-1 grid grid-cols-12 gap-1.5 sm:gap-3 overflow-hidden min-h-0">
        {/* LEFT: P1 Showcase Panel */}
        <div className="col-span-4 lg:col-span-3 rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 flex flex-col justify-between bg-[#151B2E] border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] sm:shadow-[6px_6px_0_#0B0E18] relative overflow-y-auto custom-scroll min-h-0">
          <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#00E5FF] border-b-2 border-[#0B0E18]" />

          {preview && (
            <>
              <div className="flex items-center justify-between gap-1 pt-0.5 shrink-0">
                <span className="px-1.5 sm:px-2.5 py-0.5 bg-[#00E5FF] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[8.5px] sm:text-[10px] font-black text-[#0B0E18] uppercase">
                  <span>P1 • {t('BẠN', 'YOU')}</span>
                </span>
                <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#0B0E18] border-[1.5px] sm:border-2 border-[#22C55E] font-comic-num text-[8.5px] sm:text-[10px] font-bold text-[#22C55E]">
                  HP {COMBAT_CONFIG.MAX_HP}
                </span>
                {!previewUnlocked && (
                  <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[8.5px] sm:text-[10px] font-bold text-[#0B0E18]">
                    🔒 {preview.price} KC
                  </span>
                )}
              </div>

              {/* Fighter Character Splash Art Showcase */}
              <div className="mobile-char-splash relative flex-1 min-h-[104px] sm:min-h-[126px] lg:min-h-[185px] w-full flex items-center justify-center my-1 sm:my-1.5 rounded-xl bg-[#0E1322] border-[2px] sm:border-[3px] border-[#0B0E18] overflow-hidden">
                <img
                  src={previewSplashUrl}
                  alt=""
                  aria-hidden="true"
                  className={`absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-55 saturate-125 pointer-events-none select-none transition ${
                    previewUnlocked ? '' : 'grayscale-[80%] brightness-45'
                  }`}
                />
                <img
                  key={preview.id}
                  data-testid="char-splash-p1"
                  src={previewSplashUrl}
                  alt={preview.name}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (!el.dataset.fallback) {
                      el.dataset.fallback = '1';
                      el.src = `/${preview.image}`;
                    }
                  }}
                  className={`relative z-10 h-full w-full max-h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] transition ${
                    previewUnlocked ? '' : 'grayscale-[68%] brightness-75'
                  }`}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#0B0E18]/65 to-transparent z-20" />
              </div>

              <div className="space-y-1 shrink-0">
                <div className="text-center">
                  <h3 className="text-[clamp(11px,min(1.3vw,2.9vh),19px)] font-black text-[#FFFDF5] uppercase leading-tight truncate comic-stroke-xs">
                    {preview.name}
                  </h3>
                  <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-[#0B0E18] border border-[#FFE600]/70 text-[8px] sm:text-[9.5px] font-black text-[#FFE600] uppercase max-w-full">
                    <span className="truncate max-w-[115px]">{preview.title}</span>
                    <span>•</span>
                    <span className="truncate" style={{ color: fieldDef.accent2 }}>{ft.short}</span>
                  </div>
                </div>

                <div className="mobile-hide-ultra-short grid grid-cols-2 gap-x-2 gap-y-0.5 sm:gap-y-1">
                  <StatRow label={t('Sát thương', 'Attack')} value={preview.stats.atk} color="#00E5FF" />
                  <StatRow label={t('Tốc độ', 'Speed')} value={preview.stats.spd} color="#FFE600" />
                  <StatRow label={t('Phòng thủ', 'Defense')} value={preview.stats.def} color="#22C55E" />
                  <StatRow label={t('Trí tuệ', 'Intellect')} value={preview.stats.iq} color="#FF2A85" />
                </div>

                <div className="p-1 sm:p-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] space-y-0.5">
                  {preview.moveset && (
                    <div className="grid grid-cols-2 gap-1 text-[7.5px] sm:text-[9px] font-extrabold leading-tight">
                      <div className="px-1 py-0.5 rounded bg-[#1E2742] text-slate-100 truncate" title={`${t('Cơ bản', 'Basic')}: ${preview.moveset[0]}`}>
                        <span className="text-[#00E5FF]">1.</span> {preview.moveset[0]}
                      </div>
                      <div className="px-1 py-0.5 rounded bg-[#1E2742] text-slate-100 truncate" title={`${t('Trung cấp', 'Medium')}: ${preview.moveset[1]}`}>
                        <span className="text-[#22C55E]">2.</span> {preview.moveset[1]}
                      </div>
                      <div className="px-1 py-0.5 rounded bg-[#1E2742] text-slate-100 truncate" title={`${t('Trọng kích', 'Heavy')}: ${preview.moveset[2]}`}>
                        <span className="text-[#F97316]">3.</span> {preview.moveset[2]}
                      </div>
                      <div className="px-1 py-0.5 rounded bg-[#FF2A85] text-white truncate" title={`${t('Tuyệt chiêu', 'Ultimate')}: ${preview.moveset[3]}`}>
                        <span>★</span> {preview.moveset[3]}
                      </div>
                    </div>
                  )}
                  {preview.skills && (
                    <div className="mobile-hide-short flex items-center justify-between gap-1.5 text-[9px] font-bold pt-0.5 border-t border-white/10">
                      <span className="text-[#FFE600] truncate" title={`${t('Nội tại', 'Passive')}: ${preview.skills.passive.desc}`}>
                        ◆ {preview.skills.passive.name}
                      </span>
                      <span className="text-[#22C55E] truncate" title={`${t('Chiến thuật', 'Tactical')}: ${preview.skills.tactical.desc}`}>
                        ✦ {preview.skills.tactical.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        {/* CENTER: Neo-Comic Roster Grid + Action Bar */}
        <div className="col-span-8 lg:col-span-6 flex flex-col justify-between gap-1 sm:gap-2 overflow-hidden min-h-0">
          {notice && (
            <div className="comic-panel-sm px-3 py-1 rounded-lg bg-[#FFE600] text-[#0B0E18] text-[10.5px] sm:text-xs font-black text-center shrink-0">
              {notice}
            </div>
          )}

          <div className="mobile-char-grid flex-1 grid grid-cols-4 gap-1.5 sm:gap-2.5 overflow-y-auto custom-scroll pr-1 pb-1 content-start">
            {chars.map((c) => {
              const owned = isUnlocked(c);
              const isPreview = preview?.id === c.id;
              const isP1Selected = owned && selectedCharId === c.id;
              const isP2 = mode === 'online' && oppChar?.id === c.id;

              return (
                <button
                  key={c.id}
                  onMouseEnter={() => soundEngine.playRosterHover()}
                  onClick={() => {
                    if (!owned && profile.knowCoins < c.price) {
                      soundEngine.playLocked();
                    } else {
                      soundEngine.playClick();
                    }
                    setNotice(null);
                    setPreviewCharId(c.id);
                    if (owned && !confirmed) {
                      onSelect(c.id);
                    }
                  }}
                  data-testid={`char-card-${c.id}`}
                  className={`mobile-char-card comic-btn-sm relative rounded-xl p-1.5 flex flex-col items-center cursor-pointer ${
                    isPreview
                      ? owned
                        ? 'bg-[#00E5FF] comic-sticker'
                        : 'bg-[#FFE600] comic-sticker'
                      : isP1Selected
                        ? 'bg-[#00E5FF]/85 comic-sticker'
                        : isP2
                          ? 'bg-[#FF2A85] comic-sticker'
                          : 'bg-[#151B2E] hover:bg-[#1E2742]'
                  }`}
                  style={{
                    borderColor: '#0B0E18',
                    boxShadow:
                      isPreview || isP1Selected || isP2
                        ? '4px 4px 0px #0B0E18'
                        : '3px 3px 0px #0B0E18',
                  }}
                >
                  <div className="relative w-full aspect-square rounded-lg overflow-hidden bg-[#0E1322] border-2 border-[#0B0E18]">
                    <img
                      src={resolveAvatarUrl(c.avatar)}
                      alt={c.name}
                      className={`w-full h-full object-cover ${owned ? '' : 'grayscale opacity-50'}`}
                    />

                    {isP1Selected ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#00E5FF] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[7.5px] sm:text-[8.5px] font-black uppercase leading-none">
                        {t('P1 CHỌN', 'P1 PICK')}
                      </span>
                    ) : isPreview && !owned ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[7.5px] sm:text-[8.5px] font-black uppercase leading-none">
                        👁 {t('XEM TRƯỚC', 'PREVIEW')}
                      </span>
                    ) : isP2 ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#FF2A85] border-[1.5px] sm:border-2 border-[#0B0E18] text-white text-[7.5px] sm:text-[8.5px] font-black uppercase leading-none">
                        {t('P2 CHỌN', 'P2 PICK')}
                      </span>
                    ) : owned ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#22C55E] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[7px] sm:text-[8px] font-black uppercase leading-none">
                        {t('SẴN SÀNG', 'READY')}
                      </span>
                    ) : null}

                    {!owned && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0E18]/60 comic-halftone">
                        <span className="text-base sm:text-lg leading-none drop-shadow-[2px_2px_0_#0B0E18]">🔒</span>
                        <span className="mt-0.5 px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[9px] sm:text-[10px] font-bold text-[#0B0E18] leading-none">
                          {c.price} KC
                        </span>
                      </div>
                    )}
                  </div>

                  <span
                    className={`mobile-char-card-name mt-1 block shrink-0 pt-0.5 pb-0.5 text-[10px] sm:text-[10.5px] leading-[1.35] font-black truncate w-full text-center px-0.5 ${
                      isPreview || isP1Selected ? 'text-[#0B0E18]' : isP2 ? 'text-white' : 'text-[#FFFDF5]'
                    }`}
                  >
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 shrink-0">
            {preview && !previewUnlocked ? (
              <>
                <button
                  disabled={busyId === preview.id}
                  onClick={() => handleUnlock(preview)}
                  data-testid="btn-unlock-char"
                  className={`comic-skew-btn mobile-topbar-btn px-5 py-1.5 sm:py-2 bg-[#FFE600] disabled:opacity-55 disabled:cursor-not-allowed text-[#0B0E18] font-black text-xs sm:text-sm uppercase cursor-pointer ${
                    profile.knowCoins < preview.price ? 'opacity-65' : ''
                  }`}
                >
                  <span>
                    {busyId === preview.id
                      ? t('ĐANG MỞ KHÓA...', 'UNLOCKING...')
                      : profile.knowCoins < preview.price
                        ? t(
                            `🔒 MỞ KHÓA (${preview.price} KC • THIẾU ${preview.price - profile.knowCoins} KC)`,
                            `🔒 UNLOCK (${preview.price} KC • NEED ${preview.price - profile.knowCoins} KC)`,
                          )
                        : t(`🔓 MỞ KHÓA NHANH (${preview.price} KC)`, `🔓 QUICK UNLOCK (${preview.price} KC)`)}
                  </span>
                </button>
                {selectedCharId && selectedCharId !== preview.id && (
                  <button
                    onClick={() => {
                      soundEngine.playBack();
                      setPreviewCharId(selectedCharId);
                    }}
                    className="comic-skew-btn mobile-topbar-btn px-3.5 py-1.5 sm:py-2 bg-[#FFFDF5] text-[#0B0E18] font-black text-xs uppercase cursor-pointer"
                  >
                    <span>↩ {t('VỀ TƯỚNG ĐANG CHỌN', 'BACK TO SELECTED')}</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  disabled={confirmed}
                  onClick={handleRandomChar}
                  className="comic-skew-btn mobile-topbar-btn px-3.5 sm:px-4 py-1.5 sm:py-2 bg-[#FFFDF5] disabled:opacity-45 text-[#0B0E18] font-black text-xs sm:text-sm uppercase cursor-pointer"
                  title={t('Chọn ngẫu nhiên', 'Random fighter')}
                >
                  <span>🎲 {t('NGẪU NHIÊN', 'RANDOM')}</span>
                </button>
                <button
                  disabled={confirmed || !previewUnlocked || !preview}
                  onClick={() => {
                    if (!preview) return;
                    soundEngine.playCharLock();
                    onConfirm(preview.id);
                  }}
                  data-testid="btn-confirm-char"
                  className="comic-skew-btn mobile-topbar-btn px-5 sm:px-7 py-1.5 sm:py-2 bg-[#22C55E] disabled:opacity-55 text-[#0B0E18] font-black text-xs sm:text-base uppercase cursor-pointer"
                >
                  <span>
                    {confirmed
                      ? t('✓ ĐÃ KHÓA — CHỜ ĐỐI THỦ...', '✓ LOCKED — WAITING FOR OPPONENT...')
                      : t('KHÓA TƯỚNG & CHỌN SÀN →', 'LOCK FIGHTER & PICK ARENA →')}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* RIGHT: P2 / AI Showcase Panel */}
        <div className="hidden lg:flex lg:col-span-3 rounded-2xl p-2.5 flex-col justify-between bg-[#151B2E] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] relative overflow-hidden min-h-0">
          <div className="absolute top-0 left-0 right-0 h-2 bg-[#FF2A85] border-b-2 border-[#0B0E18]" />

          <div className="flex items-center justify-between gap-2 pt-1 shrink-0">
            <span className="px-2.5 py-0.5 bg-[#FF2A85] border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[10px] font-black text-white uppercase">
              <span>{mode === 'online' ? t('P2 • ĐỐI THỦ', 'P2 • OPPONENT') : t('AI ĐẤU SĨ • MÁY', 'AI FIGHTER • CPU')}</span>
            </span>
            {mode === 'online' && opponentInfo && (
              <span
                className={`px-2 py-0.5 rounded border-2 border-[#0B0E18] text-[9.5px] font-black uppercase ${
                  opponentInfo.confirmed ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#FFE600] text-[#0B0E18]'
                }`}
              >
                {opponentInfo.confirmed ? t('✓ ĐÃ KHÓA', '✓ LOCKED') : t('ĐANG CHỌN...', 'PICKING...')}
              </span>
            )}
          </div>

          {mode === 'online' && oppChar ? (
            <>
              <div className="relative flex-1 min-h-[185px] w-full flex items-center justify-center my-1.5 rounded-xl bg-[#0E1322] border-[3px] border-[#0B0E18] overflow-hidden">
                <img
                  src={oppSplashUrl}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 w-full h-full object-cover scale-110 -scale-x-100 blur-md brightness-55 saturate-125 pointer-events-none select-none"
                />
                <img
                  key={oppChar.id}
                  data-testid="char-splash-p2"
                  src={oppSplashUrl}
                  alt={oppChar.name}
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (!el.dataset.fallback) {
                      el.dataset.fallback = '1';
                      el.src = `/${oppChar.image}`;
                    }
                  }}
                  className="relative z-10 h-full w-full max-h-full object-contain -scale-x-100 drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#0B0E18]/55 to-transparent z-20" />
              </div>
              <div className="space-y-1.5 shrink-0">
                <div className="text-center">
                  <h3 className="text-[clamp(14px,1.4vw,19px)] font-black text-[#FFFDF5] uppercase leading-tight truncate comic-stroke-xs">
                    {oppChar.name}
                  </h3>
                  <div className="text-[10px] font-extrabold text-[#FF2A85] uppercase truncate">
                    {opponentInfo?.name} • {oppChar.title}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
                  <StatRow label={t('Sát thương', 'Attack')} value={oppChar.stats.atk} color="#FF2A85" />
                  <StatRow label={t('Tốc độ', 'Speed')} value={oppChar.stats.spd} color="#FFE600" />
                  <StatRow label={t('Phòng thủ', 'Defense')} value={oppChar.stats.def} color="#F97316" />
                  <StatRow label={t('Trí tuệ', 'Intellect')} value={oppChar.stats.iq} color="#00E5FF" />
                </div>
                <div className="p-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] text-[9.5px] flex items-center justify-between gap-2">
                  <span className="text-[#FF2A85] font-black truncate">⚔ {oppChar.skill}</span>
                  <span className="text-[#FFE600] font-black truncate">★ {oppChar.ultimate}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-3 gap-3 comic-halftone-magenta rounded-xl my-1.5 bg-[#0E1322] border-[3px] border-[#0B0E18]">
              <div className="w-24 h-24 rounded-2xl border-[4px] border-[#0B0E18] shadow-[5px_5px_0_#0B0E18] bg-[#FF2A85] flex items-center justify-center font-comic-title text-5xl text-[#FFE600] -rotate-6">
                ?
              </div>
              <div>
                <div className="font-comic-title text-sm text-[#FFE600] uppercase">
                  {mode === 'offline' ? t('AI NGẪU NHIÊN', 'RANDOM AI') : t('CHỜ ĐỐI THỦ CHỌN', 'OPPONENT PICKING')}
                </div>
                <p className="text-[11px] font-semibold text-slate-300 mt-1">
                  {mode === 'offline'
                    ? t(
                        `AI sẽ tự động ra trận cùng 1 võ sĩ bất kỳ thuộc lĩnh vực ${ft.name}.`,
                        `The AI will enter battle with a random fighter from ${ft.name}.`,
                      )
                    : t(
                        'Mỗi người chơi tự chọn võ sĩ từ bộ sưu tập riêng của mình.',
                        'Each player chooses a fighter from their own unlocked roster.',
                      )}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
