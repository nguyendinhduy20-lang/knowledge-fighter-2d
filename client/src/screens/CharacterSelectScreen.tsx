import React, { useEffect, useState } from 'react';
import { FIELD_MAP, type FieldId } from '@shared/fields';
import { COMBAT_CONFIG } from '@shared/combat';
import type { Catalog, CharacterDef } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { soundEngine } from '../engine/SoundEngine';
import { assetLoader, resolveAvatarUrl, resolveSplashUrl } from '../engine/AssetLoader';
import { HD_BG_VER } from '../services/bgAssetUrl';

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
  const [dossier, setDossier] = useState<{ char: CharacterDef; side: 'p1' | 'p2' } | null>(null);

  useEffect(() => {
    if (selectedCharId) setPreviewCharId(selectedCharId);
  }, [selectedCharId, field]);

  useEffect(() => {
    if (!dossier) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        soundEngine.playBack();
        setDossier(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dossier]);

  const fieldDef = FIELD_MAP[field];
  const ft = fieldText(fieldDef);
  const chars = catalog.characters.filter((c) => c.field === field);
  const preview: CharacterDef = chars.find((c) => c.id === previewCharId) || chars.find((c) => c.id === selectedCharId) || chars[0];
  const isUnlocked = (c: CharacterDef) => c.free || profile.unlockedChars.includes(c.id);
  const previewUnlocked = preview ? isUnlocked(preview) : false;

  const oppChar = opponentInfo?.charId ? catalog.characters.find((c) => c.id === opponentInfo.charId) || null : null;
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

  const openDossier = (char: CharacterDef, side: 'p1' | 'p2') => {
    soundEngine.playPopupOpen();
    setDossier({ char, side });
  };

  return (
    <div className="mobile-select-shell relative flex-1 flex flex-col p-2 sm:p-3.5 gap-1.5 sm:gap-2.5 overflow-hidden bg-[#0B1020]">
      {/* Official Neo Pop Comic 3-Column Fighter Select Background (03_fighter_select) */}
      <img
        src={`${UI_BG}/bg_fighter_select.webp?${HD_BG_VER}`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-center opacity-92 pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-[#0B1020]/28 pointer-events-none" />

      {/* Top Comic Header Strip */}
      <div className="relative z-10 flex items-center justify-between gap-2 shrink-0">
        <div
          className="mobile-select-banner px-3 sm:px-4 py-0.5 sm:py-1 bg-[#151B2E]/92 border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew flex items-center gap-2"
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

      {/* 3-Column Neo-Comic Layout (Both Mobile & PC): P1 Splash (3) | Center Roster Grid (6) | P2/AI Splash (3) */}
      <div className="relative z-10 flex-1 grid grid-cols-12 gap-1.5 sm:gap-3 overflow-hidden min-h-0">
        {/* LEFT: P1 Showcase Panel — Full 3:4 Splash Art + Name (+ Fighter Profile button; stats/moves tucked into Profile modal on mobile!) */}
        <div className="col-span-3 rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 flex flex-col justify-between bg-[#151B2E]/92 border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] sm:shadow-[6px_6px_0_#0B0E18] relative overflow-hidden min-h-0">
          <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#00E5FF] border-b-2 border-[#0B0E18]" />

          {preview && (
            <>
              <div className="flex items-center justify-between gap-1 pt-0.5 shrink-0">
                <span className="px-1.5 sm:px-2 py-0.5 bg-[#00E5FF] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[8px] sm:text-[10px] font-black text-[#0B0E18] uppercase shrink-0">
                  <span>P1 • {t('BẠN', 'YOU')}</span>
                </span>
                <div className="flex items-center gap-1 min-w-0">
                  <span className="hidden xl:inline-flex mobile-hide-short px-1.5 py-0.5 rounded bg-[#0B0E18] border-[1.5px] border-[#22C55E] font-comic-num text-[9.5px] font-bold text-[#22C55E]">
                    HP {COMBAT_CONFIG.MAX_HP}
                  </span>
                  <button
                    type="button"
                    data-testid="btn-fighter-profile-p1"
                    onClick={() => openDossier(preview, 'p1')}
                    className="comic-btn-sm px-1.5 sm:px-2.5 py-0.5 rounded-md bg-[#FFE600] hover:bg-[#FFF04D] text-[#0B0E18] text-[8px] sm:text-[10px] font-black uppercase tracking-tight cursor-pointer shrink-0 flex items-center gap-0.5"
                    title={t('Xem hồ sơ, chỉ số & bộ chiêu thức nhân vật', 'View fighter profile, stats & moveset')}
                  >
                    <span>📋</span>
                    <span>{t('HỒ SƠ', 'PROFILE')}</span>
                  </button>
                </div>
              </div>

              {/* Fighter Character Splash Art Showcase (Maximized for Mobile & PC!) */}
              <div className="mobile-char-splash relative flex-1 min-h-0 w-full flex items-center justify-center my-1 sm:my-1.5 rounded-xl bg-[#0E1322] border-[2px] sm:border-[3px] border-[#0B0E18] overflow-hidden">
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
                {!previewUnlocked && (
                  <span className="absolute top-1.5 right-1.5 z-20 px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[8px] sm:text-[10px] font-bold text-[#0B0E18] shadow-[2px_2px_0_#0B0E18]">
                    🔒 {preview.price} KC
                  </span>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#0B0E18]/65 to-transparent z-20" />
              </div>

              {/* Fighter Name (Always visible cleanly) + Desktop-only inline Stats & Moveset */}
              <div className="space-y-1 shrink-0">
                <div className="text-center">
                  <h3 className="text-[clamp(10px,min(1.25vw,2.8vh),19px)] font-black text-[#FFFDF5] uppercase leading-tight truncate comic-stroke-xs">
                    {preview.name}
                  </h3>
                  <div className="hidden lg:inline-flex mobile-hide-short items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-[#0B0E18] border border-[#FFE600]/70 text-[9.5px] font-black text-[#FFE600] uppercase max-w-full">
                    <span className="truncate max-w-[115px]">{preview.title}</span>
                    <span>•</span>
                    <span className="truncate" style={{ color: fieldDef.accent2 }}>{ft.short}</span>
                  </div>
                </div>

                {/* Hidden on mobile (< lg or height <= 540px); accessible via the HỒ SƠ / PROFILE button! */}
                <div className="hidden lg:block mobile-hide-short space-y-1">
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                    <StatRow label={t('Sát thương', 'Attack')} value={preview.stats.atk} color="#00E5FF" />
                    <StatRow label={t('Tốc độ', 'Speed')} value={preview.stats.spd} color="#FFE600" />
                    <StatRow label={t('Phòng thủ', 'Defense')} value={preview.stats.def} color="#22C55E" />
                    <StatRow label={t('Trí tuệ', 'Intellect')} value={preview.stats.iq} color="#FF2A85" />
                  </div>

                  <div className="p-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] space-y-0.5">
                    {preview.moveset && (
                      <div className="grid grid-cols-2 gap-1 text-[9px] font-extrabold leading-tight">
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
                      <div className="flex items-center justify-between gap-1.5 text-[9px] font-bold pt-0.5 border-t border-white/10">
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
              </div>
            </>
          )}
        </div>

        {/* CENTER: Neo-Comic Roster Grid + Action Bar */}
        <div className="col-span-6 flex flex-col justify-between gap-1 sm:gap-2 overflow-hidden min-h-0">
          {notice && (
            <div className="comic-panel-sm px-3 py-1 rounded-lg bg-[#FFE600] text-[#0B0E18] text-[10px] sm:text-xs font-black text-center shrink-0">
              {notice}
            </div>
          )}

          <div className="mobile-char-grid flex-1 grid grid-cols-4 gap-1.5 sm:gap-2.5 overflow-y-auto custom-scroll pr-1 pb-1 content-start">
            {chars.map((c) => {
              const owned = isUnlocked(c);
              const isPreview = preview?.id === c.id;
              const isP1Selected = owned && selectedCharId === c.id;
              const isP2 = Boolean(oppChar && oppChar.id === c.id);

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
                  className={`mobile-char-card comic-btn-sm relative rounded-xl p-1 sm:p-1.5 flex flex-col items-center cursor-pointer ${
                    isPreview
                      ? owned
                        ? 'bg-[#00E5FF] comic-sticker'
                        : 'bg-[#FFE600] comic-sticker'
                      : isP1Selected
                        ? 'bg-[#00E5FF]/85 comic-sticker'
                        : isP2
                          ? 'bg-[#FF2A85] comic-sticker'
                          : 'bg-[#151B2E]/92 hover:bg-[#1E2742]'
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
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#00E5FF] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[7px] sm:text-[8.5px] font-black uppercase leading-none">
                        {isP2 ? (mode === 'offline' ? 'P1•AI' : 'P1•P2') : t('P1 CHỌN', 'P1 PICK')}
                      </span>
                    ) : isPreview && !owned ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[7px] sm:text-[8.5px] font-black uppercase leading-none">
                        👁 {t('XEM', 'VIEW')}
                      </span>
                    ) : isP2 ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#FF2A85] border-[1.5px] sm:border-2 border-[#0B0E18] text-white text-[7px] sm:text-[8.5px] font-black uppercase leading-none">
                        {mode === 'offline' ? t('AI KHÓA', 'AI LOCK') : t('P2 CHỌN', 'P2 PICK')}
                      </span>
                    ) : owned ? (
                      <span className="absolute top-0.5 left-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#22C55E] border-[1.5px] sm:border-2 border-[#0B0E18] text-[#0B0E18] text-[6.5px] sm:text-[8px] font-black uppercase leading-none">
                        {t('SẴN SÀNG', 'READY')}
                      </span>
                    ) : null}

                    {!owned && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B0E18]/60 comic-halftone">
                        <span className="text-sm sm:text-lg leading-none drop-shadow-[2px_2px_0_#0B0E18]">🔒</span>
                        <span className="mt-0.5 px-1 sm:px-1.5 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[8px] sm:text-[10px] font-bold text-[#0B0E18] leading-none">
                          {c.price} KC
                        </span>
                      </div>
                    )}
                  </div>

                  <span
                    className={`mobile-char-card-name mt-1 block shrink-0 pt-0.5 pb-0.5 text-[9px] sm:text-[10.5px] leading-[1.3] font-black truncate w-full text-center px-0.5 ${
                      isPreview || isP1Selected ? 'text-[#0B0E18]' : isP2 ? 'text-white' : 'text-[#FFFDF5]'
                    }`}
                  >
                    {c.name}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 pt-0.5 shrink-0">
            {preview && !previewUnlocked ? (
              <>
                <button
                  disabled={busyId === preview.id}
                  onClick={() => handleUnlock(preview)}
                  data-testid="btn-unlock-char"
                  className={`comic-skew-btn mobile-topbar-btn px-4 sm:px-5 py-1.5 sm:py-2 bg-[#FFE600] disabled:opacity-55 disabled:cursor-not-allowed text-[#0B0E18] font-black text-[10.5px] sm:text-sm uppercase cursor-pointer ${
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
                    className="comic-skew-btn mobile-topbar-btn px-3 sm:px-3.5 py-1.5 sm:py-2 bg-[#FFFDF5] text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer"
                  >
                    <span>↩ {t('VỀ TƯỚNG ĐANG CHỌN', 'BACK')}</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  disabled={confirmed}
                  onClick={handleRandomChar}
                  className="comic-skew-btn mobile-topbar-btn px-3 sm:px-4 py-1.5 sm:py-2 bg-[#FFFDF5] disabled:opacity-45 text-[#0B0E18] font-black text-[10px] sm:text-sm uppercase cursor-pointer"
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
                  className="comic-skew-btn mobile-topbar-btn px-4 sm:px-7 py-1.5 sm:py-2 bg-[#22C55E] disabled:opacity-55 text-[#0B0E18] font-black text-[10.5px] sm:text-base uppercase cursor-pointer"
                >
                  <span>
                    {confirmed
                      ? t('✓ ĐÃ KHÓA — CHỜ ĐỐI THỦ...', '✓ LOCKED — WAITING...')
                      : t('KHÓA TƯỚNG & CHỌN SÀN →', 'LOCK FIGHTER & ARENA →')}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* RIGHT: P2 / Locked AI Showcase Panel — Visible on BOTH Mobile & Desktop! */}
        <div
          data-testid="char-panel-p2"
          className="col-span-3 rounded-xl sm:rounded-2xl p-1.5 sm:p-2.5 flex flex-col justify-between bg-[#151B2E]/92 border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] sm:shadow-[6px_6px_0_#0B0E18] relative overflow-hidden min-h-0"
        >
          <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 bg-[#FF2A85] border-b-2 border-[#0B0E18]" />

          <div className="flex items-center justify-between gap-1 pt-0.5 shrink-0">
            <span className="px-1.5 sm:px-2 py-0.5 bg-[#FF2A85] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[8px] sm:text-[10px] font-black text-white uppercase shrink-0">
              <span>{mode === 'online' ? t('P2 • ĐỐI THỦ', 'P2 • RIVAL') : t('AI ĐẤU SĨ', 'AI CPU')}</span>
            </span>
            <div className="flex items-center gap-1 min-w-0">
              {opponentInfo && !opponentInfo.confirmed && (
                <span
                  data-testid="p2-lock-status"
                  className="hidden xl:inline-flex mobile-hide-short px-1.5 py-0.5 rounded border-[1.5px] border-[#0B0E18] text-[9px] font-black uppercase bg-[#FFE600] text-[#0B0E18]"
                >
                  {t('ĐANG CHỌN...', 'PICKING...')}
                </span>
              )}
              {oppChar && (
                <button
                  type="button"
                  data-testid="btn-fighter-profile-p2"
                  onClick={() => openDossier(oppChar, 'p2')}
                  className="comic-btn-sm px-1.5 sm:px-2 py-0.5 rounded-md bg-[#FFE600] hover:bg-[#FFF04D] text-[#0B0E18] text-[8px] sm:text-[10px] font-black uppercase tracking-tight cursor-pointer shrink-0 flex items-center gap-0.5"
                  title={t('Xem hồ sơ nhân vật đối thủ', 'View opponent fighter profile')}
                >
                  <span>📋</span>
                  <span className="hidden sm:inline">{t('HỒ SƠ', 'PROFILE')}</span>
                </button>
              )}
            </div>
          </div>

          {oppChar ? (
            <>
              <div className="mobile-char-splash relative flex-1 min-h-0 w-full flex items-center justify-center my-1 sm:my-1.5 rounded-xl bg-[#0E1322] border-[2px] sm:border-[3px] border-[#0B0E18] overflow-hidden">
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
                {opponentInfo?.confirmed && (
                  <span
                    data-testid="p2-locked-stamp"
                    className="absolute top-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded bg-[#22C55E] border-[1.5px] sm:border-2 border-[#0B0E18] text-[7.5px] sm:text-[9.5px] font-black text-[#0B0E18] uppercase shadow-[2px_2px_0_#0B0E18]"
                  >
                    ✓ {t('ĐÃ KHÓA', 'LOCKED')}
                  </span>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#0B0E18]/65 to-transparent z-20" />
              </div>

              <div className="space-y-1 shrink-0">
                <div className="text-center">
                  <h3
                    data-testid="char-name-p2"
                    className="text-[clamp(10px,min(1.25vw,2.8vh),19px)] font-black text-[#FFFDF5] uppercase leading-tight truncate comic-stroke-xs"
                  >
                    {oppChar.name}
                  </h3>
                  <div className="hidden lg:block mobile-hide-short text-[10px] font-extrabold text-[#FF2A85] uppercase truncate mt-0.5">
                    {opponentInfo?.name} • {oppChar.title}
                  </div>
                </div>

                {/* Desktop-only inline Stats & Signature skills (mobile uses HỒ SƠ modal!) */}
                <div className="hidden lg:block mobile-hide-short space-y-1">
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
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-2 sm:px-3 gap-2 sm:gap-3 comic-halftone-magenta rounded-xl my-1 sm:my-1.5 bg-[#0E1322] border-[2px] sm:border-[3px] border-[#0B0E18]">
              <div className="w-12 h-12 sm:w-20 sm:h-20 rounded-2xl border-[3px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] bg-[#FF2A85] flex items-center justify-center font-comic-title text-2xl sm:text-5xl text-[#FFE600] -rotate-6">
                ?
              </div>
              <div>
                <div className="font-comic-title text-[10px] sm:text-sm text-[#FFE600] uppercase">
                  {t('CHỜ ĐỐI THỦ CHỌN', 'OPPONENT PICKING')}
                </div>
                <p className="hidden sm:block mobile-hide-short text-[10.5px] font-semibold text-slate-300 mt-1">
                  {t(
                    'Mỗi người chơi tự chọn võ sĩ từ bộ sưu tập riêng của mình.',
                    'Each player chooses a fighter from their own unlocked roster.',
                  )}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FIGHTER PROFILE / DOSSIER MODAL (Hồ Sơ Nhân Vật — Chiêu thức, Chỉ số, Nội tại & Tiểu sử) */}
      {dossier && (
        <div
          data-testid="fighter-profile-modal"
          onClick={() => {
            soundEngine.playBack();
            setDossier(null);
          }}
          className="mobile-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#060913]/82 p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="mobile-modal-shell relative comic-panel-lg rounded-xl sm:rounded-2xl w-[min(96%,860px)] max-h-[94dvh] flex flex-col overflow-hidden bg-[#151B2E]"
          >
            <div
              className="h-2 sm:h-2.5 border-b-2 border-[#0B0E18] shrink-0"
              style={{ backgroundColor: dossier.side === 'p1' ? '#00E5FF' : '#FF2A85' }}
            />

            {/* Header */}
            <div className="mobile-modal-header px-3 sm:px-5 py-2 sm:py-3 bg-[#0E1322] border-b-[3px] border-[#0B0E18] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2 py-0.5 border-2 border-[#0B0E18] comic-skew text-[9.5px] sm:text-xs font-black uppercase shrink-0"
                  style={{
                    backgroundColor: dossier.side === 'p1' ? '#00E5FF' : '#FF2A85',
                    color: dossier.side === 'p1' ? '#0B0E18' : '#FFFFFF',
                  }}
                >
                  <span>📋 {t('HỒ SƠ NHÂN VẬT', 'FIGHTER PROFILE')}</span>
                </span>
                <h3 className="font-comic-title text-sm sm:text-xl text-[#FFE600] uppercase truncate">
                  {dossier.char.name}
                </h3>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded bg-[#151B2E] border border-[#22C55E] font-comic-num text-[10px] font-bold text-[#22C55E] shrink-0">
                  HP {COMBAT_CONFIG.MAX_HP}
                </span>
              </div>
              <button
                type="button"
                data-testid="btn-close-fighter-profile"
                onClick={() => {
                  soundEngine.playBack();
                  setDossier(null);
                }}
                className="comic-btn-sm px-2.5 sm:px-3.5 py-1 rounded-lg bg-[#FF3B30] text-white font-black text-[10px] sm:text-xs uppercase cursor-pointer shrink-0"
              >
                ✕ {t('ĐÓNG', 'CLOSE')}
              </button>
            </div>

            {/* Body: 2-Column Responsive Layout (Splash Poster Left | Stats, Moveset, Skills & Bio Right) */}
            <div className="mobile-modal-body flex-1 min-h-0 grid grid-cols-12 gap-2.5 sm:gap-4 p-2.5 sm:p-4 overflow-hidden">
              {/* Left Splash Poster */}
              <div className="col-span-4 flex flex-col gap-1.5 min-h-0">
                <div className="relative flex-1 min-h-[120px] rounded-xl bg-[#0E1322] border-[3px] border-[#0B0E18] overflow-hidden flex items-center justify-center">
                  <img
                    src={resolveSplashUrl(dossier.char.splash, dossier.char.image)}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-md brightness-55 saturate-125 pointer-events-none select-none"
                  />
                  <img
                    src={resolveSplashUrl(dossier.char.splash, dossier.char.image)}
                    alt={dossier.char.name}
                    onError={(e) => {
                      const el = e.currentTarget;
                      if (!el.dataset.fallback) {
                        el.dataset.fallback = '1';
                        el.src = `/${dossier.char.image}`;
                      }
                    }}
                    className="relative z-10 w-full h-full object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.88)]"
                  />
                </div>
                <div className="text-center shrink-0">
                  <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0B0E18] border border-[#FFE600]/70 text-[8.5px] sm:text-[10.5px] font-black text-[#FFE600] uppercase max-w-full">
                    <span className="truncate">{dossier.char.title}</span>
                  </div>
                  <div className="text-[9px] sm:text-[11px] font-extrabold uppercase mt-0.5 truncate" style={{ color: fieldDef.accent2 }}>
                    {ft.name} • HP {COMBAT_CONFIG.MAX_HP}
                  </div>
                </div>
              </div>

              {/* Right Details (Scrollable) */}
              <div className="col-span-8 flex flex-col gap-2 sm:gap-3 overflow-y-auto custom-scroll pr-1 min-h-0">
                {dossier.char.bio && (
                  <p className="text-[10.5px] sm:text-xs font-semibold text-slate-200 leading-snug bg-[#0E1322] border-2 border-[#0B0E18] rounded-lg px-2.5 py-1.5">
                    {dossier.char.bio}
                  </p>
                )}

                {/* 4 Combat Stats */}
                <div className="p-2 sm:p-2.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] space-y-1.5">
                  <div className="text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider text-[#00E5FF]">
                    ⚡ {t('CHỈ SỐ CHIẾN ĐẤU', 'COMBAT STATS')}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    <StatRow label={t('Sát thương', 'Attack')} value={dossier.char.stats.atk} color="#00E5FF" />
                    <StatRow label={t('Tốc độ', 'Speed')} value={dossier.char.stats.spd} color="#FFE600" />
                    <StatRow label={t('Phòng thủ', 'Defense')} value={dossier.char.stats.def} color="#22C55E" />
                    <StatRow label={t('Trí tuệ', 'Intellect')} value={dossier.char.stats.iq} color="#FF2A85" />
                  </div>
                </div>

                {/* 4-Move Kit */}
                {dossier.char.moveset && (
                  <div className="p-2 sm:p-2.5 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] space-y-1.5">
                    <div className="text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider text-[#FFE600]">
                      ⚔ {t('BỘ CHIÊU THỨC', 'MOVESET')}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px] sm:text-xs font-extrabold">
                      <div className="px-2 py-1 rounded-lg bg-[#1E2742] border border-[#0B0E18] text-slate-100">
                        <div className="text-[8.5px] text-[#00E5FF] uppercase">{t('1. Đánh nhanh (Dễ)', '1. Basic (Easy)')}</div>
                        <div className="truncate">{dossier.char.moveset[0]}</div>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-[#1E2742] border border-[#0B0E18] text-slate-100">
                        <div className="text-[8.5px] text-[#22C55E] uppercase">{t('2. Tầm trung (Vừa)', '2. Medium')}</div>
                        <div className="truncate">{dossier.char.moveset[1]}</div>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-[#1E2742] border border-[#0B0E18] text-slate-100">
                        <div className="text-[8.5px] text-[#F97316] uppercase">{t('3. Trọng kích (Khó)', '3. Heavy (Hard)')}</div>
                        <div className="truncate">{dossier.char.moveset[2]}</div>
                      </div>
                      <div className="px-2 py-1 rounded-lg bg-[#FF2A85] border border-[#0B0E18] text-white">
                        <div className="text-[8.5px] text-[#FFE600] uppercase">★ {t('Tuyệt chiêu (100% Nộ)', 'Ultimate (100% Fury)')}</div>
                        <div className="truncate">{dossier.char.moveset[3]}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Passive & Tactical Skills */}
                {dossier.char.skills && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    <div className="p-2 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18]">
                      <div className="text-[10px] sm:text-xs font-black text-[#FFE600] uppercase">
                        ◆ {t('Nội tại:', 'Passive:')} {dossier.char.skills.passive.name}
                      </div>
                      <p className="text-[9.5px] sm:text-[11px] font-semibold text-slate-300 mt-0.5 leading-snug">
                        {dossier.char.skills.passive.desc}
                      </p>
                    </div>
                    <div className="p-2 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18]">
                      <div className="text-[10px] sm:text-xs font-black text-[#22C55E] uppercase">
                        ✦ {t('Chiến thuật:', 'Tactical:')} {dossier.char.skills.tactical.name}
                      </div>
                      <p className="text-[9.5px] sm:text-[11px] font-semibold text-slate-300 mt-0.5 leading-snug">
                        {dossier.char.skills.tactical.desc}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
