import React, { useEffect, useState } from 'react';
import { ECONOMY, expForNextLevel } from '@shared/economy';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { soundEngine } from '../engine/SoundEngine';
import { isNativeAndroid } from '../services/nativeAndroid';
import {
  isMobileTouchDevice,
  isStandaloneDisplayMode,
  isWebFullscreenActive,
  supportsWebFullscreen,
  toggleWebFullscreen,
} from '../services/iosSafari';
import { TOP_NAVBAR_BG_URL } from '../services/bgAssetUrl';
import { LanguageToggle } from './LanguageToggle';

interface TopBarProps {
  title?: string;
  onBack?: () => void;
  onOpenProfile: () => void;
  onOpenMissions: () => void;
  muted: boolean;
  onToggleMute: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  title,
  onBack,
  onOpenProfile,
  onOpenMissions,
  muted,
  onToggleMute,
}) => {
  const { profile, isGuest, syncing, signInWithGoogle, claimableSummary } = useProfile();
  const { t, numLocale } = useLanguage();
  const nextExp = expForNextLevel(profile.level);
  const isMaxLv = profile.level >= ECONOMY.MAX_LEVEL || nextExp <= 0;
  const expPct = isMaxLv ? 100 : Math.min(100, Math.round((profile.exp / nextExp) * 100));
  const readyCount = claimableSummary.total;

  const showFullscreenToggle =
    !isNativeAndroid() && !isStandaloneDisplayMode() && isMobileTouchDevice() && supportsWebFullscreen();
  const [isFs, setIsFs] = useState(() => isWebFullscreenActive());

  useEffect(() => {
    if (!showFullscreenToggle) return;
    const onFsChange = () => setIsFs(isWebFullscreenActive());
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange as EventListener);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange as EventListener);
    };
  }, [showFullscreenToggle]);

  return (
    <header
      data-testid="top-navbar"
      className="mobile-topbar relative z-20 flex items-center justify-between gap-1.5 sm:gap-2.5 px-2 sm:px-5 py-[clamp(4px,0.9vh,9px)] bg-[#0B1020] border-b-[2px] sm:border-b-[3px] border-[#0B0E18] shrink-0"
      style={{
        backgroundImage: `url('${TOP_NAVBAR_BG_URL}')`,
        backgroundSize: '100% 100%',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 overflow-hidden">
        {onBack && (
          <button
            onClick={onBack}
            className="comic-skew-btn mobile-topbar-btn px-2 sm:px-3.5 py-1 sm:py-1.5 bg-[#FFFDF5] text-[#0B0E18] font-black text-[10.5px] sm:text-sm uppercase cursor-pointer shrink-0"
            title={t('Quay lại', 'Back')}
          >
            <span className="inline-flex items-center gap-1">← {t('QUAY LẠI', 'BACK')}</span>
          </button>
        )}

        {/* Neo-Comic Pop Profile Card */}
        <button
          onClick={onOpenProfile}
          data-testid="btn-open-profile"
          className="comic-btn-sm group flex items-center gap-1.5 sm:gap-2 pr-2 sm:pr-3 pl-1 py-0.5 sm:py-1 rounded-lg bg-[#1E2742] hover:bg-[#263254] cursor-pointer min-w-[104px] sm:min-w-[126px] overflow-hidden shrink"
        >
          <div className="mobile-topbar-avatar w-[clamp(26px,5.8vh,36px)] h-[clamp(26px,5.8vh,36px)] rounded-md overflow-hidden border-[2px] sm:border-[3px] border-[#0B0E18] bg-[#0B0E18] shrink-0">
            <img
              src={resolveAvatarUrl(profile.avatar)}
              alt={profile.displayName}
              className="w-full h-full object-cover"
            />
          </div>
          <div className="flex flex-col items-start min-w-0 overflow-hidden">
            <div className="flex items-center gap-1 max-w-full">
              <span className="px-1 py-0.5 rounded bg-[#FFE600] border-[1.5px] sm:border-2 border-[#0B0E18] font-comic-num text-[8px] sm:text-[9.5px] font-bold text-[#0B0E18] leading-none shrink-0">
                LV.{profile.level}
              </span>
              <span className="text-[10px] sm:text-xs font-black text-[#FFFDF5] truncate max-w-[96px] min-[820px]:max-w-[138px] uppercase tracking-tight">
                {profile.displayName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              <div className="w-12 sm:w-18 h-1.5 rounded-sm bg-[#0B0E18] p-[1px] overflow-hidden">
                <div
                  className="h-full bg-[#00E5FF] transition-all duration-300"
                  style={{ width: `${expPct}%` }}
                />
              </div>
              <span className="hidden lg:inline font-comic-num text-[9px] font-bold text-[#00E5FF] leading-none">
                {isMaxLv ? 'MAX' : `EXP ${expPct}%`}
              </span>
            </div>
          </div>
        </button>

        {/* Comic Know Coin Pill */}
        <div className="comic-panel-sm comic-skew mobile-topbar-kc flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#FFE600] text-[#0B0E18] shrink-0">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <span className="w-4 h-4 rounded-full bg-[#0B0E18] text-[#FFE600] font-comic-title text-[8px] flex items-center justify-center leading-none">
              K
            </span>
            <span className="font-comic-num text-xs sm:text-sm font-bold text-[#0B0E18] leading-none">
              {profile.knowCoins.toLocaleString(numLocale)}
            </span>
            <span className="text-[8.5px] sm:text-[10px] font-black text-[#0B0E18] uppercase leading-none">KC</span>
          </div>
        </div>

        {title && (
          <div className="hidden lg:flex items-center ml-1 px-3 py-1 rounded-md bg-[#0B0E18] border-2 border-[#FFE600] comic-skew">
            <h2 className="text-[11px] xl:text-xs font-black tracking-wider uppercase text-[#FFE600] truncate">
              {title}
            </h2>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Missions & 42 Titles Button with Official Red Dot Badge */}
        <button
          onClick={onOpenMissions}
          data-testid="btn-open-missions"
          className="comic-skew-btn mobile-topbar-btn relative px-2 sm:px-3.5 py-1 sm:py-1.5 bg-[#FFE600] text-[#0B0E18] text-[10px] sm:text-xs font-black uppercase cursor-pointer"
          title={t('Nhiệm vụ & Danh hiệu', 'Missions & Titles')}
        >
          <span className="inline-flex items-center gap-1">
            <span>★ {t('NHIỆM VỤ', 'MISSIONS')}</span>
          </span>
          {readyCount > 0 && (
            <span
              data-testid="missions-red-dot"
              className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 sm:w-5 sm:h-5 flex items-center justify-center pointer-events-none"
            >
              <img
                src="/assets/missions/icons/icon_red_dot_badge.webp"
                alt={t('Quà chưa nhận', 'Unclaimed rewards')}
                draggable={false}
                className="absolute inset-0 w-full h-full object-contain animate-pulse"
              />
              <span className="relative z-10 font-comic-num text-[8.5px] sm:text-[9.5px] font-black text-white leading-none">
                {readyCount > 9 ? '9+' : readyCount}
              </span>
            </span>
          )}
        </button>

        {/* Collection / Profile Button (hidden on compact mobile landscape since profile card on left opens Profile) */}
        <button
          onClick={onOpenProfile}
          className="comic-skew-btn mobile-hide-compact hidden min-[880px]:inline-flex px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-[#00E5FF] text-[#0B0E18] text-[10.5px] sm:text-xs font-black uppercase cursor-pointer"
          title={t('Hồ sơ & Bộ sưu tập', 'Profile & Collection')}
        >
          <span>{t('HỒ SƠ', 'PROFILE')}</span>
        </button>

        {/* Google Cloud Save Button */}
        {isGuest ? (
          <button
            onClick={() => {
              soundEngine.playClick();
              void signInWithGoogle();
            }}
            disabled={syncing}
            className="comic-skew-btn mobile-topbar-btn px-2 sm:px-3.5 py-1 sm:py-1.5 bg-[#FFFDF5] text-[#0B0E18] text-[10px] sm:text-xs font-black uppercase cursor-pointer disabled:opacity-60"
            title={t('Đăng nhập Gmail lưu đám mây', 'Sign in with Gmail for cloud save')}
          >
            <span>
              {syncing ? t('ĐANG LƯU...', 'SYNCING...') : (
                <>
                  GMAIL<span className="hidden lg:inline"> CLOUD</span>
                </>
              )}
            </span>
          </button>
        ) : (
          <button
            onClick={onOpenProfile}
            className="comic-skew-btn mobile-hide-compact hidden min-[880px]:inline-flex px-2.5 sm:px-3.5 py-1 sm:py-1.5 bg-[#22C55E] text-[#0B0E18] text-[10.5px] sm:text-xs font-black uppercase cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#0B0E18]" />
              <span>{t('ĐÃ LƯU GMAIL', 'GMAIL SYNCED')}</span>
            </span>
          </button>
        )}

        {/* Language Toggle (VI / EN) */}
        <LanguageToggle compact testId="topbar-lang-toggle" />

        {/* 1-Tap Fullscreen Button for Android Mobile Browsers (Chrome/Samsung Internet) */}
        {showFullscreenToggle && (
          <button
            type="button"
            data-testid="btn-web-fullscreen"
            onClick={() => {
              soundEngine.playClick();
              void toggleWebFullscreen().then(setIsFs);
            }}
            title={isFs ? t('Thoát toàn màn hình', 'Exit fullscreen') : t('Toàn màn hình như App', 'App-like fullscreen')}
            className={`comic-btn-sm mobile-topbar-icon w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-black text-xs sm:text-base cursor-pointer ${
              isFs ? 'bg-[#00E5FF] text-[#0B0E18]' : 'bg-[#FFFDF5] text-[#0B0E18]'
            }`}
          >
            {isFs ? '⤢' : '⛶'}
          </button>
        )}

        {/* Audio Toggle */}
        <button
          onClick={onToggleMute}
          title={muted ? t('Bật âm thanh', 'Unmute audio') : t('Tắt âm thanh', 'Mute audio')}
          className={`comic-btn-sm mobile-topbar-icon w-7 h-7 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center font-black text-xs sm:text-base cursor-pointer ${
            muted ? 'bg-[#FF3B30] text-white' : 'bg-[#FFFDF5] text-[#0B0E18]'
          }`}
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
    </header>
  );
};
