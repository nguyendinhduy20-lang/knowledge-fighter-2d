import React, { useCallback, useRef, useState } from 'react';
import { soundEngine } from '../engine/SoundEngine';
import { useProfile } from '../services/ProfileContext';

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
      // Snap gently to 8 crisp visual steps (0, 1/8 ... 8/8) matching the 8 diagonal segments in the artwork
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
        }}
      />
    </div>
  );
};

/**
 * Full-bleed 19:9 Main Menu built faithfully from UPDATE GAME MOI 2 (`main menu/`) assets
 * using the exact layout anchors (`2280x1080`) from `manifest_main_menu.json`.
 */
export const MainMenuScreen: React.FC<MainMenuScreenProps> = ({ onEnterGame, onSyncMutedState }) => {
  const { profile, isGuest, syncing, signInWithGoogle, signOut, authError, clearAuthError, standaloneUrl } =
    useProfile();

  const [bgmVol, setBgmVol] = useState(() => soundEngine.getBgmVolume());
  const [sfxVol, setSfxVol] = useState(() => soundEngine.getSfxVolume());
  const [bgmMuted, setBgmMuted] = useState(() => soundEngine.isBgmMuted());
  const [sfxMuted, setSfxMuted] = useState(() => soundEngine.isSfxMuted());

  React.useEffect(() => {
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
      {/* Official 19:9 Main Menu Background (Cyan vs Orange 6-Fighter Clash — Watermark-Free HD) */}
      <img
        src="/assets/update2/menu/main_menu_bg_19x9.webp?v=7"
        alt="Đấu Trường Tri Thức"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
      />

      {/* Auth Toast / Status Notice (e.g. Android Chrome OAuth launch notice) */}
      {authError && (
        <div className="absolute top-[2.2%] left-1/2 -translate-x-1/2 z-40 max-w-[82%] px-4 py-1.5 rounded-xl comic-panel-sm bg-[#FFE600] text-[#0B0E18] text-[clamp(10px,1.05vw,14px)] font-black flex items-center gap-3">
          <span>{authError.message}</span>
          {authError.showStandaloneLink && (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="comic-btn-sm px-2.5 py-0.5 rounded-md bg-[#0B0E18] text-[#FFE600] font-black shrink-0"
            >
              Mở trình duyệt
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
          src="/assets/update2/menu/logo_dau_truong_tri_thuc.webp?v=7"
          alt="Đấu Trường Tri Thức"
          draggable={false}
          className="w-full h-full object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)] animate-[floatLogo_3.6s_ease-in-out_infinite]"
        />
      </div>

      {/* Primary CTA: VÀO TRÒ CHƠI — anchored at x=760, y=516, w=760, h=196 */}
      <SpriteButton
        normalSrc="/assets/update2/menu/ui_kit/btn_vao_tro_choi_normal.webp?v=7"
        pressedSrc="/assets/update2/menu/ui_kit/btn_vao_tro_choi_pressed.webp?v=7"
        alt="Vào trò chơi"
        testId="btn-enter-game"
        onClick={handleEnter}
        style={{
          left: '33.33%',
          top: '47.78%',
          width: '33.33%',
          height: '18.15%',
        }}
      />

      {/* Secondary Left: ĐĂNG NHẬP GMAIL — anchored at x=662, y=730, w=472, h=114 */}
      <SpriteButton
        normalSrc="/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_normal.webp?v=7"
        pressedSrc="/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_pressed.webp?v=7"
        alt="Đăng nhập Gmail"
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
              ✓ ĐÃ ĐĂNG NHẬP
            </span>
          ) : syncing ? (
            <span className="absolute -top-2.5 right-1 px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[clamp(8px,0.85vw,12px)] font-black text-[#0B0E18] uppercase animate-pulse">
              ĐANG ĐỒNG BỘ...
            </span>
          ) : null
        }
      />

      {/* Secondary Right: CHẾ ĐỘ KHÁCH — anchored at x=1146, y=730, w=472, h=114 */}
      <SpriteButton
        normalSrc="/assets/update2/menu/ui_kit/btn_che_do_khach_normal.webp?v=7"
        pressedSrc="/assets/update2/menu/ui_kit/btn_che_do_khach_pressed.webp?v=7"
        alt="Chế độ khách"
        testId="btn-menu-guest"
        onClick={handleGuestClick}
        style={{
          left: '50.26%',
          top: '67.59%',
          width: '20.70%',
          height: '10.56%',
        }}
      />

      {/* Audio Control Panel — anchored at x=662, y=860, w=956, h=94 */}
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
          src="/assets/update2/menu/ui_kit/audio_panel_bg.webp?v=7"
          alt=""
          draggable={false}
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Left Half: NHẠC NỀN (BGM) */}
        <div className="relative z-10 flex items-center justify-center gap-[3%] w-[46.5%] h-full">
          <button
            type="button"
            onClick={handleToggleBgm}
            data-testid="btn-menu-bgm-toggle"
            title={bgmMuted ? 'Bật nhạc nền' : 'Tắt nhạc nền'}
            className="h-[52%] aspect-square cursor-pointer bg-transparent border-0 p-0 shrink-0 hover:scale-110 active:scale-95 transition-transform"
          >
            <img
              src={
                bgmMuted
                  ? '/assets/update2/menu/ui_kit/icon_nhac_nen_off.webp?v=7'
                  : '/assets/update2/menu/ui_kit/icon_nhac_nen_on.webp?v=7'
              }
              alt="Nhạc nền"
              draggable={false}
              className="w-full h-full object-contain pointer-events-none"
            />
          </button>
          <span className="font-black italic text-[#FFFDF5] text-[clamp(7.5px,min(0.92vw,2vh),16px)] uppercase tracking-wide whitespace-nowrap drop-shadow-[0_2px_2px_#000]">
            NHẠC NỀN
          </span>
          <SegmentedAudioSlider
            emptySrc="/assets/update2/menu/ui_kit/slider_nhac_nen_empty.webp?v=7"
            fullSrc="/assets/update2/menu/ui_kit/slider_nhac_nen_full.webp?v=7"
            value={bgmMuted ? 0 : bgmVol}
            label="Âm lượng nhạc nền"
            testId="slider-menu-bgm"
            onChange={handleBgmSlider}
          />
        </div>

        {/* Right Half: HIỆU ỨNG (SFX) */}
        <div className="relative z-10 flex items-center justify-center gap-[3%] w-[46.5%] h-full">
          <button
            type="button"
            onClick={handleToggleSfx}
            data-testid="btn-menu-sfx-toggle"
            title={sfxMuted ? 'Bật hiệu ứng' : 'Tắt hiệu ứng'}
            className="h-[52%] aspect-square cursor-pointer bg-transparent border-0 p-0 shrink-0 hover:scale-110 active:scale-95 transition-transform"
          >
            <img
              src={
                sfxMuted
                  ? '/assets/update2/menu/ui_kit/icon_hieu_ung_off.webp?v=7'
                  : '/assets/update2/menu/ui_kit/icon_hieu_ung_on.webp?v=7'
              }
              alt="Hiệu ứng"
              draggable={false}
              className="w-full h-full object-contain pointer-events-none"
            />
          </button>
          <span className="font-black italic text-[#FFFDF5] text-[clamp(7.5px,min(0.92vw,2vh),16px)] uppercase tracking-wide whitespace-nowrap drop-shadow-[0_2px_2px_#000]">
            HIỆU ỨNG
          </span>
          <SegmentedAudioSlider
            emptySrc="/assets/update2/menu/ui_kit/slider_hieu_ung_empty.webp?v=7"
            fullSrc="/assets/update2/menu/ui_kit/slider_hieu_ung_full.webp?v=7"
            value={sfxMuted ? 0 : sfxVol}
            label="Âm lượng hiệu ứng"
            testId="slider-menu-sfx"
            onChange={handleSfxSlider}
          />
        </div>
      </div>

      {/* Footer Notice Bar — anchored at x=580, y=1016, w=1120, h=48 */}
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
            src="/assets/update2/menu/ui_kit/footer_notice_bar_with_text.webp?v=7"
            alt="Khuyến khích đăng nhập tài khoản để lưu dữ liệu nhân vật và sân đấu"
            draggable={false}
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="relative w-full h-full flex items-center justify-center">
            <img
              src="/assets/update2/menu/ui_kit/footer_notice_bar_bg.webp?v=7"
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill"
            />
            <span className="relative z-10 px-4 text-[clamp(8.5px,min(0.98vw,2.1vh),16px)] font-bold text-[#86EFAC] truncate">
              ✓ Đã đồng bộ Gmail: <strong className="text-white">{profile.email || profile.displayName}</strong> • Cấp{' '}
              {profile.level} • {profile.knowCoins.toLocaleString('vi-VN')} KC
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
