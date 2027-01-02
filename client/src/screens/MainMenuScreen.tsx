import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../engine/SoundEngine';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { isNativeAndroid } from '../services/nativeAndroid';
import {
  isMobileTouchDevice,
  isStandaloneDisplayMode,
  isWebFullscreenActive,
  supportsWebFullscreen,
  toggleWebFullscreen,
} from '../services/iosSafari';
import { LanguageToggle } from '../components/LanguageToggle';
import { SharpCanvasImage } from '../components/SharpCanvasImage';

interface MainMenuScreenProps {
  onEnterGame: () => void;
  onSyncMutedState?: (muted: boolean) => void;
}

interface ImageButtonProps {
  normalSrc: string;
  pressedSrc: string;
  alt: string;
  testId?: string;
  disabled?: boolean;
  onClick: () => void;
  style: React.CSSProperties;
  badge?: React.ReactNode;
}

const SpriteButton: React.FC<ImageButtonProps> = ({
  normalSrc,
  pressedSrc,
  alt,
  testId,
  disabled,
  onClick,
  style,
  badge,
}) => {
  const [pressed, setPressed] = useState(false);

  return (
    <button
      type="button"
      disabled={disabled}
      data-testid={testId}
      aria-label={alt}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onClick={() => {
        if (disabled) return;
        setPressed(false);
        onClick();
      }}
      style={style}
      className="absolute z-20 cursor-pointer select-none border-0 bg-transparent p-0 outline-none transition-transform duration-75 hover:brightness-105 active:scale-[0.98] disabled:opacity-60"
    >
      <img
        src={pressed ? pressedSrc : normalSrc}
        alt={alt}
        draggable={false}
        className="w-full h-full object-contain pointer-events-none select-none drop-shadow-[0_6px_12px_rgba(0,0,0,0.55)]"
      />
      {badge}
    </button>
  );
};

interface SegmentedSliderProps {
  emptySrc: string;
  fullSrc: string;
  value: number; // 0..1
  label: string;
  testId: string;
  onChange: (val: number) => void;
}

const SegmentedAudioSlider: React.FC<SegmentedSliderProps> = ({
  emptySrc,
  fullSrc,
  value,
  label,
  testId,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const raw = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const snapped = Math.round(raw * 8) / 8;
      onChange(snapped);
    },
    [onChange],
  );

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      data-testid={testId}
      onPointerDown={(e) => {
        draggingRef.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current) return;
        updateFromClientX(e.clientX);
      }}
      onPointerUp={(e) => {
        draggingRef.current = false;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          onChange(Math.min(1, Math.round(value * 8 + 1) / 8));
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          onChange(Math.max(0, Math.round(value * 8 - 1) / 8));
        }
      }}
      className="relative w-[44%] h-[46%] cursor-pointer select-none touch-none shrink-0"
    >
      <img
        src={emptySrc}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
      />
      <img
        src={fullSrc}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none transition-[clip-path] duration-75"
        style={{
          clipPath: `inset(0 ${Math.max(0, (1 - value) * 100)}% 0 0)`,
          WebkitClipPath: `inset(0 ${Math.max(0, (1 - value) * 100)}% 0 0)`,
        }}
      />
    </div>
  );
};

const MENU_VER = 'v=12';

export const MainMenuScreen: React.FC<MainMenuScreenProps> = ({ onEnterGame, onSyncMutedState }) => {
  const { profile, isGuest, syncing, signInWithGoogle, signOut, authError, clearAuthError, standaloneUrl } =
    useProfile();
  const { isEn, t, numLocale } = useLanguage();

  const [bgmVol, setBgmVol] = useState(() => soundEngine.getBgmVolume());
  const [sfxVol, setSfxVol] = useState(() => soundEngine.getSfxVolume());
  const [bgmMuted, setBgmMuted] = useState(() => soundEngine.isBgmMuted());
  const [sfxMuted, setSfxMuted] = useState(() => soundEngine.isSfxMuted());
  const showFullscreenBtn =
    !isNativeAndroid() && !isStandaloneDisplayMode() && isMobileTouchDevice() && supportsWebFullscreen();
  const [isFs, setIsFs] = useState(() => isWebFullscreenActive());

  useEffect(() => {
    if (!showFullscreenBtn) return;
    const onFs = () => setIsFs(isWebFullscreenActive());
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs as EventListener);
    };
  }, [showFullscreenBtn]);

  useEffect(() => {
    return soundEngine.subscribeAudioSettings(() => {
      setBgmVol(soundEngine.getBgmVolume());
      setSfxVol(soundEngine.getSfxVolume());
      setBgmMuted(soundEngine.isBgmMuted());
      setSfxMuted(soundEngine.isSfxMuted());
    });
  }, []);

  const syncMasterMute = () => {
    onSyncMutedState?.(soundEngine.isMuted());
  };

  const handleToggleBgm = () => {
    soundEngine.unlock();
    soundEngine.toggleBgmMute();
    soundEngine.playClick();
    if (!soundEngine.isBgmMuted()) {
      soundEngine.startLobbyBGM();
    }
    syncMasterMute();
  };

  const handleToggleSfx = () => {
    soundEngine.unlock();
    const mutedNow = soundEngine.toggleSfxMute();
    if (!mutedNow) soundEngine.playSelect();
    syncMasterMute();
  };

  const handleBgmSlider = (val: number) => {
    soundEngine.unlock();
    soundEngine.setBgmVolume(val);
    soundEngine.playSliderTick();
    if (val > 0) soundEngine.startLobbyBGM();
    syncMasterMute();
  };

  const handleSfxSlider = (val: number) => {
    soundEngine.unlock();
    soundEngine.setSfxVolume(val);
    if (val > 0) soundEngine.playSliderTick();
    syncMasterMute();
  };

  const handleEnter = () => {
    soundEngine.unlock();
    soundEngine.playMainCta();
    soundEngine.startLobbyBGM();
    onEnterGame();
  };

  const handleGmailClick = async () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (!isGuest) {
      soundEngine.playSelect();
      soundEngine.startLobbyBGM();
      onEnterGame();
      return;
    }
    await signInWithGoogle();
  };

  const handleGuestClick = async () => {
    soundEngine.unlock();
    soundEngine.playClick();
    if (!isGuest) {
      await signOut();
    }
    soundEngine.startLobbyBGM();
    onEnterGame();
  };

  return (
    <div data-testid="main-menu-screen" className="relative w-full h-full overflow-hidden bg-[#0B0E18] select-none">
      {/* Official 19:9 Main Menu Background via 1:1 physical-pixel SharpCanvasImage */}
      <SharpCanvasImage
        src={`/assets/update2/menu/main_menu_bg_19x9.webp?${MENU_VER}`}
        alt={t('Đấu Trường Tri Thức', 'Knowledge Arena')}
        className="absolute inset-0 w-full h-full pointer-events-none select-none"
      />

      {/* Top-Left Android Mobile Browser 1-Tap Fullscreen Pill */}
      {showFullscreenBtn && (
        <div className="absolute top-[2.6%] left-[2.2%] z-30">
          <button
            type="button"
            data-testid="btn-menu-fullscreen"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playClick();
              void toggleWebFullscreen().then(setIsFs);
            }}
            className={`comic-btn-sm px-2.5 sm:px-3 py-1 rounded-xl font-black text-[10px] sm:text-xs uppercase cursor-pointer inline-flex items-center gap-1.5 ${
              isFs ? 'bg-[#00E5FF] text-[#0B0E18]' : 'bg-[#0B0E18]/90 text-[#FFE600] border-[#FFE600]'
            }`}
          >
            <span>{isFs ? '⤢' : '⛶'}</span>
            <span>{isFs ? t('THOÁT TOÀN MH', 'EXIT FULLSCREEN') : t('TOÀN MÀN HÌNH', 'FULLSCREEN')}</span>
          </button>
        </div>
      )}

      {/* Top-Right Language Switcher (Tiếng Việt / English) */}
      <div className="absolute top-[2.6%] right-[2.2%] z-30">
        <LanguageToggle testId="menu-lang-toggle" />
      </div>

      {/* Auth Toast / Status Notice */}
      {authError && (
        <div className="absolute top-[2.2%] left-1/2 -translate-x-1/2 z-40 max-w-[72%] px-4 py-1.5 rounded-xl comic-panel-sm bg-[#FFE600] text-[#0B0E18] text-[clamp(10px,1.05vw,14px)] font-black flex items-center gap-3">
          <span>{authError.message}</span>
          {authError.showStandaloneLink && (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="comic-btn-sm px-2.5 py-0.5 rounded-md bg-[#0B0E18] text-[#FFE600] font-black shrink-0"
            >
              {t('Mở trình duyệt', 'Open browser')}
            </a>
          )}
          <button type="button" onClick={clearAuthError} className="font-black text-[#0B0E18] cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Official Transparent Logo — anchored at 2280x1080: x=650, y=26, w=980, h=458 */}
      <div
        className="absolute z-10 pointer-events-none select-none"
        style={{
          left: '28.51%',
          top: '2.41%',
          width: '42.98%',
          height: '42.41%',
        }}
      >
        <img
          src={
            isEn
              ? `/assets/update2/menu/ui_kit/logo_knowledge_arena_en.webp?${MENU_VER}`
              : `/assets/update2/menu/logo_dau_truong_tri_thuc.webp?${MENU_VER}`
          }
          alt={t('Đấu Trường Tri Thức', 'Knowledge Arena')}
          draggable={false}
          className="w-full h-full object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)] animate-[floatLogo_3.6s_ease-in-out_infinite]"
        />
      </div>

      {/* Primary CTA: VÀO TRÒ CHƠI / PLAY NOW */}
      <SpriteButton
        normalSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_vao_tro_choi_en_normal.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_vao_tro_choi_normal.webp?${MENU_VER}`
        }
        pressedSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_vao_tro_choi_en_pressed.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_vao_tro_choi_pressed.webp?${MENU_VER}`
        }
        alt={t('Vào trò chơi', 'Play Now')}
        testId="btn-enter-game"
        onClick={handleEnter}
        style={{
          left: '33.33%',
          top: '47.78%',
          width: '33.33%',
          height: '18.15%',
        }}
      />

      {/* Secondary Left: ĐĂNG NHẬP GMAIL / SIGN IN GMAIL */}
      <SpriteButton
        normalSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_en_normal.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_normal.webp?${MENU_VER}`
        }
        pressedSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_en_pressed.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_pressed.webp?${MENU_VER}`
        }
        alt={t('Đăng nhập Gmail', 'Sign in with Gmail')}
        testId="btn-menu-gmail"
        disabled={syncing}
        onClick={handleGmailClick}
        style={{
          left: '29.04%',
          top: '67.59%',
          width: '20.70%',
          height: '10.56%',
        }}
        badge={
          !isGuest ? (
            <span className="absolute -top-2.5 right-1 px-2 py-0.5 rounded bg-[#22C55E] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[clamp(8px,0.85vw,12px)] font-black text-[#0B0E18] uppercase whitespace-nowrap">
              ✓ {t('ĐÃ ĐĂNG NHẬP', 'SIGNED IN')}
            </span>
          ) : syncing ? (
            <span className="absolute -top-2.5 right-1 px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[clamp(8px,0.85vw,12px)] font-black text-[#0B0E18] uppercase animate-pulse">
              {t('ĐANG ĐỒNG BỘ...', 'SYNCING...')}
            </span>
          ) : null
        }
      />

      {/* Secondary Right: CHẾ ĐỘ KHÁCH / GUEST MODE */}
      <SpriteButton
        normalSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_che_do_khach_en_normal.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_che_do_khach_normal.webp?${MENU_VER}`
        }
        pressedSrc={
          isEn
            ? `/assets/update2/menu/ui_kit/btn_che_do_khach_en_pressed.webp?${MENU_VER}`
            : `/assets/update2/menu/ui_kit/btn_che_do_khach_pressed.webp?${MENU_VER}`
        }
        alt={t('Chế độ khách', 'Guest Mode')}
        testId="btn-menu-guest"
        onClick={handleGuestClick}
        style={{
          left: '50.26%',
          top: '67.59%',
          width: '20.70%',
          height: '10.56%',
        }}
      />

      {/* Audio Control Panel */}
      <div
        className="absolute z-20 flex items-center justify-between px-[3.8%]"
        style={{
          left: '29.04%',
          top: '79.63%',
          width: '41.93%',
          height: '8.70%',
        }}
      >
        <img
          src={`/assets/update2/menu/ui_kit/audio_panel_bg.webp?${MENU_VER}`}
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Left Half: MUSIC (BGM) */}
        <div className="relative z-10 flex items-center justify-center gap-[3%] w-[46.5%] h-full">
          <button
            type="button"
            onClick={handleToggleBgm}
            data-testid="btn-menu-bgm-toggle"
            title={bgmMuted ? t('Bật nhạc nền', 'Unmute music') : t('Tắt nhạc nền', 'Mute music')}
            className="h-[52%] aspect-square cursor-pointer bg-transparent border-0 p-0 shrink-0 hover:scale-110 active:scale-95 transition-transform"
          >
            <img
              src={
                bgmMuted
                  ? `/assets/update2/menu/ui_kit/icon_nhac_nen_off.webp?${MENU_VER}`
                  : `/assets/update2/menu/ui_kit/icon_nhac_nen_on.webp?${MENU_VER}`
              }
              alt={t('Nhạc nền', 'Music')}
              draggable={false}
              className="w-full h-full object-contain pointer-events-none"
            />
          </button>
          <span className="font-black italic text-[#FFFDF5] text-[clamp(7.5px,min(0.92vw,2vh),16px)] uppercase tracking-wide whitespace-nowrap drop-shadow-[0_2px_2px_#000]">
            {t('NHẠC NỀN', 'MUSIC')}
          </span>
          <SegmentedAudioSlider
            emptySrc={`/assets/update2/menu/ui_kit/slider_nhac_nen_empty.webp?${MENU_VER}`}
            fullSrc={`/assets/update2/menu/ui_kit/slider_nhac_nen_full.webp?${MENU_VER}`}
            value={bgmMuted ? 0 : bgmVol}
            label={t('Âm lượng nhạc nền', 'Music volume')}
            testId="slider-menu-bgm"
            onChange={handleBgmSlider}
          />
        </div>

        {/* Right Half: SFX */}
        <div className="relative z-10 flex items-center justify-center gap-[3%] w-[46.5%] h-full">
          <button
            type="button"
            onClick={handleToggleSfx}
            data-testid="btn-menu-sfx-toggle"
            title={sfxMuted ? t('Bật hiệu ứng', 'Unmute SFX') : t('Tắt hiệu ứng', 'Mute SFX')}
            className="h-[52%] aspect-square cursor-pointer bg-transparent border-0 p-0 shrink-0 hover:scale-110 active:scale-95 transition-transform"
          >
            <img
              src={
                sfxMuted
                  ? `/assets/update2/menu/ui_kit/icon_hieu_ung_off.webp?${MENU_VER}`
                  : `/assets/update2/menu/ui_kit/icon_hieu_ung_on.webp?${MENU_VER}`
              }
              alt={t('Hiệu ứng', 'SFX')}
              draggable={false}
              className="w-full h-full object-contain pointer-events-none"
            />
          </button>
          <span className="font-black italic text-[#FFFDF5] text-[clamp(7.5px,min(0.92vw,2vh),16px)] uppercase tracking-wide whitespace-nowrap drop-shadow-[0_2px_2px_#000]">
            {t('HIỆU ỨNG', 'SFX')}
          </span>
          <SegmentedAudioSlider
            emptySrc={`/assets/update2/menu/ui_kit/slider_hieu_ung_empty.webp?${MENU_VER}`}
            fullSrc={`/assets/update2/menu/ui_kit/slider_hieu_ung_full.webp?${MENU_VER}`}
            value={sfxMuted ? 0 : sfxVol}
            label={t('Âm lượng hiệu ứng', 'Sound effects volume')}
            testId="slider-menu-sfx"
            onChange={handleSfxSlider}
          />
        </div>
      </div>

      {/* Footer Notice Bar */}
      <div
        className="absolute z-20 flex items-center justify-center pointer-events-none select-none"
        style={{
          left: '25.44%',
          top: '94.07%',
          width: '49.12%',
          height: '4.44%',
        }}
      >
        {isGuest ? (
          <img
            src={
              isEn
                ? `/assets/update2/menu/ui_kit/footer_notice_bar_en_with_text.webp?${MENU_VER}`
                : `/assets/update2/menu/ui_kit/footer_notice_bar_with_text.webp?${MENU_VER}`
            }
            alt={t(
              'Khuyến khích đăng nhập tài khoản để lưu dữ liệu nhân vật và sân đấu',
              'Sign in with Gmail to save your fighters, arenas & progress to the cloud',
            )}
            draggable={false}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center">
            <img
              src={`/assets/update2/menu/ui_kit/footer_notice_bar_bg.webp?${MENU_VER}`}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill"
            />
            <span className="relative z-10 px-4 text-[clamp(8.5px,min(0.98vw,2.1vh),16px)] font-bold text-[#86EFAC] truncate">
              ✓ {t('Đã đồng bộ Gmail:', 'Gmail synced:')}{' '}
              <strong className="text-white">{profile.email || profile.displayName}</strong> •{' '}
              {t('Cấp', 'Lv.')} {profile.level} • {profile.knowCoins.toLocaleString(numLocale)} KC
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
