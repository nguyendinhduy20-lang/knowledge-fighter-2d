import React, { useEffect, useState } from 'react';
import { soundEngine } from '../engine/SoundEngine';

interface AudioSettingsControlProps {
  compact?: boolean;
}

/**
 * Reusable Neo-Comic audio mixer control (BGM & SFX independent channels)
 * synced live with SoundEngine and localStorage (`kf_audio_settings_v1`).
 */
export const AudioSettingsControl: React.FC<AudioSettingsControlProps> = ({ compact = false }) => {
  const [bgmVol, setBgmVol] = useState(() => soundEngine.getBgmVolume());
  const [sfxVol, setSfxVol] = useState(() => soundEngine.getSfxVolume());
  const [bgmMuted, setBgmMuted] = useState(() => soundEngine.isBgmMuted());
  const [sfxMuted, setSfxMuted] = useState(() => soundEngine.isSfxMuted());

  useEffect(() => {
    const sync = () => {
      setBgmVol(soundEngine.getBgmVolume());
      setSfxVol(soundEngine.getSfxVolume());
      setBgmMuted(soundEngine.isBgmMuted());
      setSfxMuted(soundEngine.isSfxMuted());
    };
    return soundEngine.subscribeAudioSettings(sync);
  }, []);

  const handleBgmChange = (raw: number) => {
    soundEngine.unlock();
    soundEngine.setBgmVolume(raw);
    soundEngine.playSliderTick();
  };

  const handleSfxChange = (raw: number) => {
    soundEngine.unlock();
    soundEngine.setSfxVolume(raw);
    if (raw > 0) soundEngine.playSliderTick();
  };

  return (
    <div
      className={`comic-panel-sm rounded-xl bg-[#1E2742] ${compact ? 'p-2.5 space-y-2' : 'p-3.5 space-y-2.5'}`}
      data-testid="settings-audio-panel"
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black text-[#FFE600] uppercase tracking-wider">
          🔊 CÀI ĐẶT ÂM THANH (TỰ ĐỘNG LƯU)
        </span>
      </div>

      {/* BGM Row */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.toggleBgmMute();
            soundEngine.playClick();
          }}
          className={`comic-btn-sm px-2 py-1 rounded-md text-[10px] font-black uppercase cursor-pointer shrink-0 w-24 text-left ${
            bgmMuted ? 'bg-[#FF3B30] text-white' : 'bg-[#00E5FF] text-[#0B0E18]'
          }`}
        >
          {bgmMuted ? '🔇 NHẠC NỀN' : '🎵 NHẠC NỀN'}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={bgmMuted ? 0 : Math.round(bgmVol * 100)}
          aria-label="Âm lượng nhạc nền"
          data-testid="settings-slider-bgm"
          onChange={(e) => handleBgmChange(Number(e.target.value) / 100)}
          className="flex-1 accent-[#00E5FF] cursor-pointer h-2"
        />
        <span className="font-comic-num text-xs font-bold text-[#00E5FF] w-9 text-right shrink-0">
          {bgmMuted ? '0%' : `${Math.round(bgmVol * 100)}%`}
        </span>
      </div>

      {/* SFX Row */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            const mutedNow = soundEngine.toggleSfxMute();
            if (!mutedNow) soundEngine.playSelect();
          }}
          className={`comic-btn-sm px-2 py-1 rounded-md text-[10px] font-black uppercase cursor-pointer shrink-0 w-24 text-left ${
            sfxMuted ? 'bg-[#FF3B30] text-white' : 'bg-[#FFE600] text-[#0B0E18]'
          }`}
        >
          {sfxMuted ? '🔇 HIỆU ỨNG' : '💥 HIỆU ỨNG'}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={sfxMuted ? 0 : Math.round(sfxVol * 100)}
          aria-label="Âm lượng hiệu ứng"
          data-testid="settings-slider-sfx"
          onChange={(e) => handleSfxChange(Number(e.target.value) / 100)}
          className="flex-1 accent-[#FFE600] cursor-pointer h-2"
        />
        <span className="font-comic-num text-xs font-bold text-[#FFE600] w-9 text-right shrink-0">
          {sfxMuted ? '0%' : `${Math.round(sfxVol * 100)}%`}
        </span>
      </div>
    </div>
  );
};
