import React, { useEffect, useRef, useState } from 'react';
import { FIELD_MAP, type FieldId } from '@shared/fields';
import type { ArenaDef, Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { soundEngine } from '../engine/SoundEngine';
import { SharpCanvasImage } from '../components/SharpCanvasImage';
import { HD_BG_VER, resolveBgAssetUrl, toLocalBgAssetFallback } from '../services/bgAssetUrl';

interface ArenaSelectScreenProps {
  catalog: Catalog;
  field: FieldId;
  selectedArenaId: string;
  mode: 'offline' | 'online';
  canSelect?: boolean;
  unionArenas?: string[];
  p1UnlockedArenas?: string[];
  p2UnlockedArenas?: string[];
  onSelect: (arenaId: string) => void;
  onConfirm: (arenaId: string) => void;
  onUnlocked?: (unlockedChars: string[], unlockedArenas: string[]) => void;
}

const UI_BG = '/assets/ui_pack/bg';

export const ArenaSelectScreen: React.FC<ArenaSelectScreenProps> = ({
  catalog,
  field,
  selectedArenaId,
  mode,
  canSelect = true,
  unionArenas,
  p1UnlockedArenas = [],
  p2UnlockedArenas = [],
  onSelect,
  onConfirm,
  onUnlocked,
}) => {
  const { profile, buyItem } = useProfile();
  const { t, fieldText } = useLanguage();
  const [previewArenaId, setPreviewArenaId] = useState<string>(selectedArenaId);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fieldDef = FIELD_MAP[field];
  const ft = fieldText(fieldDef);
  const arenas = catalog.arenas.filter((a) => a.field === field);
  const prevRoomSelectedRef = useRef(selectedArenaId);

  useEffect(() => {
    const validInField = arenas.some((a) => a.id === previewArenaId);
    if (!validInField) {
      setPreviewArenaId(selectedArenaId);
    } else if (
      selectedArenaId &&
      selectedArenaId !== prevRoomSelectedRef.current &&
      previewArenaId === prevRoomSelectedRef.current
    ) {
      setPreviewArenaId(selectedArenaId);
    }
    prevRoomSelectedRef.current = selectedArenaId;
  }, [selectedArenaId, field, arenas, previewArenaId]);

  const preview: ArenaDef =
    arenas.find((a) => a.id === previewArenaId) || arenas.find((a) => a.id === selectedArenaId) || arenas[0];
  const roomSelectedArena = arenas.find((a) => a.id === selectedArenaId);

  const isPlayable = (a: ArenaDef) => {
    if (a.free) return true;
    if (mode === 'online') {
      if (profile.unlockedArenas.includes(a.id)) return true;
      if (unionArenas) return unionArenas.includes(a.id);
    }
    return profile.unlockedArenas.includes(a.id);
  };

  const isOwnedPersonally = (a: ArenaDef) => a.free || profile.unlockedArenas.includes(a.id);

  const handleUnlock = async (a: ArenaDef) => {
    if (profile.knowCoins < a.price) {
      soundEngine.playLocked();
      setNotice(
        t(
          `Không đủ Know Coin! Cần thêm ${a.price - profile.knowCoins} KC để mở khóa sàn đấu ${a.name}.`,
          `Not enough Know Coins! Need ${a.price - profile.knowCoins} more KC to unlock ${a.name}.`,
        ),
      );
      return;
    }
    setBusyId(a.id);
    setNotice(null);
    const res = await buyItem('arena', a.id);
    setBusyId(null);
    if (res.ok) {
      soundEngine.playUnlockItem();
      onUnlocked?.(res.profile.unlockedChars, res.profile.unlockedArenas);
      setPreviewArenaId(a.id);
      if (canSelect) onSelect(a.id);
      setNotice(
        mode === 'online'
          ? t(
              `Đã mở khóa sàn đấu ${a.name} (-${res.price} KC) & góp vào kho chung của phòng!`,
              `Unlocked ${a.name} (-${res.price} KC) & shared it with the room!`,
            )
          : t(`Đã mở khóa sàn đấu ${a.name} (-${res.price} KC)!`, `Unlocked arena ${a.name} (-${res.price} KC)!`),
      );
    } else {
      soundEngine.playLocked();
      setNotice(res.error);
    }
  };

  const handleRandomArena = () => {
    if (!canSelect) return;
    const pool = arenas.filter(isPlayable);
    if (!pool.length) return;
    soundEngine.playSelect();
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setPreviewArenaId(pick.id);
    onSelect(pick.id);
  };

  const previewPlayable = preview ? isPlayable(preview) : false;
  const playableCount = arenas.filter(isPlayable).length;
  const previewMissingKc = preview ? Math.max(0, preview.price - profile.knowCoins) : 0;

  return (
    <div className="mobile-select-shell relative flex-1 flex flex-col gap-1.5 sm:gap-2.5 p-2 sm:p-4 overflow-hidden bg-[#0B1020]">
      <img
        src={`${UI_BG}/bg_arena_select.webp?${HD_BG_VER}`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-center opacity-92 pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-[#0B1020]/28 pointer-events-none" />

      {/* Top Comic Header & Online Union Pool Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div
          className="mobile-select-banner px-3 sm:px-4 py-0.5 sm:py-1 bg-[#151B2E] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew flex items-center gap-2"
          style={{ borderLeftWidth: '8px', borderLeftColor: fieldDef.accent }}
        >
          <div className="flex items-center gap-2">
            <span className="text-[11px] sm:text-sm font-black uppercase text-[#FFFDF5]">
              {t('CHỌN SÀN ĐẤU', 'SELECT ARENA')} • {ft.name}
            </span>
            <span className="font-comic-num text-[10.5px] sm:text-xs font-bold text-[#FFE600]">
              • {t('MỞ THÊM: 250 KC / SÀN', 'UNLOCK: 250 KC EACH')}
            </span>
          </div>
        </div>

        {mode === 'online' && (
          <div className="mobile-select-banner px-3 sm:px-4 py-0.5 sm:py-1 bg-[#00E5FF] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] sm:shadow-[4px_4px_0_#0B0E18] comic-skew">
            <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-black text-[#0B0E18] uppercase">
              <span>★ {t('SÀN GỘP CHUNG 2 TÀI KHOẢN:', 'SHARED ROOM ARENAS:')}</span>
              <span className="font-comic-num">
                {playableCount}/{arenas.length} {t('SÀN', 'ARENAS')}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Large 19:9 Neo-Comic Arena Preview Showcase */}
      {preview && (
        <div className="mobile-arena-hero relative z-10 h-[38%] min-h-[92px] lg:h-[44%] lg:min-h-[168px] rounded-xl sm:rounded-2xl overflow-hidden border-[2.5px] sm:border-[4px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] sm:shadow-[8px_8px_0_#0B0E18] bg-[#0B0E18] shrink-0">
          <SharpCanvasImage
            src={resolveBgAssetUrl(preview.image, true)}
            alt={preview.name}
            className="w-full h-full"
            filter={previewPlayable ? undefined : 'grayscale(65%) brightness(70%)'}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E18]/92 via-[#0B0E18]/25 to-transparent" />

          {/* Status Stamp Top-Left */}
          <div className="absolute top-1.5 sm:top-3 left-2 sm:left-4 flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span
              className={`px-2 sm:px-3 py-0.5 sm:py-1 border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] sm:shadow-[3px_3px_0_#0B0E18] comic-skew inline-block text-[9px] sm:text-[11px] font-black uppercase ${
                previewPlayable ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#FFE600] text-[#0B0E18]'
              }`}
            >
              <span>
                {previewPlayable
                  ? t('✓ SÀN ĐẤU SẴN SÀNG', '✓ ARENA READY')
                  : t(`🔒 CHƯA MỞ • ${preview.price} KC`, `🔒 LOCKED • ${preview.price} KC`)}
              </span>
            </span>

            {mode === 'online' && !canSelect && roomSelectedArena && preview.id !== roomSelectedArena.id && (
              <span className="px-2 py-0.5 sm:py-1 border-[2px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew inline-block bg-[#00E5FF] text-[#0B0E18] text-[9px] sm:text-[10.5px] font-black uppercase">
                <span>
                  ★ {t('PHÒNG ĐANG CHỌN:', 'ROOM PICK:')} {roomSelectedArena.name}
                </span>
              </span>
            )}
          </div>

          <div className="absolute bottom-1.5 sm:bottom-3 left-2 sm:left-4 right-2 sm:right-4 flex items-end justify-between gap-2 sm:gap-4">
            <div className="min-w-0">
              <h2 className="font-comic-title text-[clamp(13px,min(2vw,3.9vh),30px)] leading-tight text-[#FFFDF5] uppercase comic-stroke-md truncate">
                {preview.name}
              </h2>
              <p className="mobile-hide-short text-xs font-semibold text-slate-200 max-w-2xl line-clamp-1 mt-0.5">{preview.desc}</p>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {!isOwnedPersonally(preview) && (
                <button
                  disabled={busyId === preview.id}
                  onClick={() => handleUnlock(preview)}
                  data-testid="btn-unlock-arena"
                  className={`comic-skew-btn mobile-topbar-btn px-2.5 sm:px-4 py-1 sm:py-2 bg-[#FFE600] disabled:opacity-55 disabled:cursor-not-allowed text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer ${
                    profile.knowCoins < preview.price ? 'opacity-65' : ''
                  }`}
                >
                  <span>
                    {busyId === preview.id
                      ? t('ĐANG MỞ...', 'UNLOCKING...')
                      : previewMissingKc > 0
                        ? t(`🔒 ${preview.price} KC (THIẾU ${previewMissingKc} KC)`, `🔒 ${preview.price} KC (NEED ${previewMissingKc} KC)`)
                        : mode === 'online' && !previewPlayable
                          ? t(`🔓 MỞ KHÓA & GÓP PHÒNG (${preview.price} KC)`, `🔓 UNLOCK & SHARE (${preview.price} KC)`)
                          : t(`🔓 MỞ KHÓA (${preview.price} KC)`, `🔓 UNLOCK (${preview.price} KC)`)}
                  </span>
                </button>
              )}

              {canSelect ? (
                <>
                  {!previewPlayable && selectedArenaId && selectedArenaId !== preview.id && (
                    <button
                      onClick={() => {
                        soundEngine.playBack();
                        setPreviewArenaId(selectedArenaId);
                      }}
                      className="comic-skew-btn mobile-topbar-btn px-2.5 sm:px-3 py-1 sm:py-2 bg-[#FFFDF5] text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer"
                    >
                      <span>↩ {t('VỀ SÀN CHỌN', 'BACK TO PICK')}</span>
                    </button>
                  )}
                  <button
                    onClick={handleRandomArena}
                    className="comic-skew-btn mobile-topbar-btn px-2.5 sm:px-4 py-1 sm:py-2 bg-[#FFFDF5] text-[#0B0E18] font-black text-[10.5px] sm:text-sm uppercase cursor-pointer"
                    title={t('Chọn sàn ngẫu nhiên', 'Pick a random arena')}
                  >
                    <span>🎲 {t('NGẪU NHIÊN', 'RANDOM')}</span>
                  </button>
                  <button
                    disabled={!previewPlayable}
                    onClick={() => {
                      soundEngine.playSelect();
                      onConfirm(preview.id);
                    }}
                    data-testid="btn-start-battle"
                    className="comic-skew-btn mobile-topbar-btn px-3.5 sm:px-7 py-1 sm:py-2.5 bg-[#FFE600] disabled:opacity-45 text-[#0B0E18] font-comic-title text-xs sm:text-base uppercase cursor-pointer"
                  >
                    <span>{t('CHIẾN NGAY! →', 'FIGHT NOW! →')}</span>
                  </button>
                </>
              ) : (
                <div className="px-3 py-1 bg-[#0B0E18] border-[2px] sm:border-[3px] border-[#FFE600] comic-skew text-[10px] sm:text-xs font-black text-[#FFE600]">
                  <span>⏳ {t('CHỦ PHÒNG CHỌN SÀN', 'HOST PICKING ARENA')}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="relative z-10 comic-panel-sm px-3 py-1 rounded-lg bg-[#FFE600] text-[#0B0E18] text-[10.5px] sm:text-xs font-black text-center shrink-0">
          {notice}
        </div>
      )}

      {/* Neo-Comic Arena Thumbnail Gallery */}
      <div className="mobile-arena-grid relative z-10 flex-1 grid grid-cols-4 lg:grid-cols-5 auto-rows-max gap-1.5 sm:gap-2.5 overflow-y-auto custom-scroll pr-1 pb-1 content-start">
        {arenas.map((a) => {
          const playable = isPlayable(a);
          const isPreview = preview?.id === a.id;
          const isRoomChoice = mode === 'online' && selectedArenaId === a.id;
          const byP1 = p1UnlockedArenas.includes(a.id);
          const byP2 = p2UnlockedArenas.includes(a.id);
          const unionBadge =
            mode === 'online' && !a.free && playable
              ? byP1 && byP2
                ? 'P1 + P2'
                : byP1
                  ? t('GỘP TỪ P1', 'SHARED P1')
                  : t('GỘP TỪ P2', 'SHARED P2')
              : null;

          return (
            <button
              key={a.id}
              onMouseEnter={() => soundEngine.playRosterHover()}
              onClick={() => {
                if (!playable && profile.knowCoins < a.price) {
                  soundEngine.playLocked();
                } else {
                  soundEngine.playClick();
                }
                setNotice(null);
                setPreviewArenaId(a.id);
                if (canSelect && playable) onSelect(a.id);
              }}
              data-testid={`arena-card-${a.id}`}
              className={`comic-btn-sm group relative rounded-xl overflow-hidden flex flex-col text-left cursor-pointer ${
                isPreview
                  ? 'bg-[#FFE600] comic-sticker'
                  : isRoomChoice
                    ? 'bg-[#00E5FF] comic-sticker'
                    : 'bg-[#151B2E] hover:bg-[#1E2742]'
              }`}
              style={{ borderColor: '#0B0E18' }}
            >
              <div className="relative w-full aspect-[19/9] shrink-0 bg-[#0B0E18] border-b-[3px] border-[#0B0E18]">
                <img
                  src={resolveBgAssetUrl(a.thumb, true)}
                  alt={a.name}
                  loading="eager"
                  onError={(e) => {
                    const el = e.currentTarget;
                    const fb = toLocalBgAssetFallback(el.src);
                    if (fb && el.dataset.fb !== '1') {
                      el.dataset.fb = '1';
                      el.src = fb;
                    }
                  }}
                  className={`w-full h-full object-cover ${playable ? '' : 'grayscale opacity-50'}`}
                />
                {!playable && (
                  <div className="absolute inset-0 flex items-center justify-center bg-[#0B0E18]/55 comic-halftone">
                    <span className="px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] font-comic-num text-[10px] font-bold text-[#0B0E18]">
                      🔒 {a.price} KC
                    </span>
                  </div>
                )}
                {isRoomChoice ? (
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#00E5FF] border-2 border-[#0B0E18] text-[8.5px] font-black text-[#0B0E18] uppercase leading-none">
                    ★ {t('PHÒNG CHỌN', 'ROOM PICK')}
                  </span>
                ) : isPreview ? (
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] text-[8.5px] font-black text-[#0B0E18] uppercase leading-none">
                    {playable ? `★ ${t('ĐANG CHỌN', 'SELECTED')}` : `👁 ${t('XEM TRƯỚC', 'PREVIEW')}`}
                  </span>
                ) : unionBadge ? (
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#00E5FF] border-2 border-[#0B0E18] text-[8.5px] font-black text-[#0B0E18] uppercase leading-none">
                    {unionBadge}
                  </span>
                ) : playable ? (
                  <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#22C55E] border-2 border-[#0B0E18] text-[8.5px] font-black text-[#0B0E18] uppercase leading-none">
                    {t('SẴN SÀNG', 'READY')}
                  </span>
                ) : null}
              </div>
              <div className="w-full shrink-0 px-2 py-1.5">
                <div
                  className={`text-[10.5px] leading-[1.35] font-black truncate uppercase ${
                    isPreview || isRoomChoice ? 'text-[#0B0E18]' : 'text-[#FFFDF5]'
                  }`}
                >
                  {a.name}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
