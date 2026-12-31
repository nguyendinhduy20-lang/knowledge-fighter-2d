import { FIELD_MAP, type FieldId } from '@shared/fields';
import type { CombatEvent } from '@shared/combat';
import type { CharacterDef } from '@shared/types';
import { isIOSDevice } from '../services/iosSafari';
import {
  ALL_STUDIO_SFX_URLS,
  resolveSkillMaterial,
  resolveStudioSfxByKeyword,
  type SkillMaterialKey,
  type StudioSfxKey,
  type Tier1SfxKey,
} from './sfxCatalog';

export type BGMTrackKey = 'lobby' | FieldId;

export const BGM_TRACKS: Record<BGMTrackKey, string> = {
  lobby: '/assets/music/lobby.mp3',
  school: '/assets/music/school.mp3',
  vietnam: '/assets/music/vietnam.mp3',
  movie: '/assets/music/movie.mp3',
  music: '/assets/music/music.mp3',
  food: '/assets/music/food.mp3',
  sport: '/assets/music/sport.mp3',
  medical: '/assets/music/medical.mp3',
  science: '/assets/music/science.mp3',
  finance: '/assets/music/finance.mp3',
  mythology: '/assets/music/mythology.mp3',
  ocean: '/assets/music/ocean.mp3',
  wildlife: '/assets/music/wildlife.mp3',
  math: '/assets/music/math.mp3',
  history: '/assets/music/history.mp3',
  geo: '/assets/music/geo.mp3',
  anime: '/assets/music/anime.mp3',
  literature: '/assets/music/literature.mp3',
  fashion: '/assets/music/fashion.mp3',
  vehicles: '/assets/music/vehicles.mp3',
  prehistoric: '/assets/music/prehistoric.mp3',
};

const LOBBY_BGM_VOL = 0.28;
const BATTLE_BGM_VOL = 0.36;
const SFX_MASTER_SCALE = 0.85;
const SYNTH_VOL_SCALE = 0.52;

const ALL_SFX_ENTRIES = Object.entries(ALL_STUDIO_SFX_URLS) as [StudioSfxKey, string][];

const TIER1_PITCH_JITTER_KEYS = new Set<Tier1SfxKey>([
  'core_light',
  'core_heavy',
  'core_crit',
  'core_block',
  'core_counter',
  'core_break',
  'core_miss',
]);

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Random ±5% to ±8% pitch multiplier (`0.92..0.95` or `1.05..1.08`, centered around ±6.5%)
 * for Tier-1 combat hits and Tier-2 skill materials so repeated combos never sound robotic.
 */
function randomCombatPitchRate(): number {
  const sign = Math.random() < 0.5 ? -1 : 1;
  const delta = 0.05 + Math.random() * 0.03; // 0.05 .. 0.08 (±5% to ±8%)
  return 1 + sign * delta;
}

/** Promise + legacy callback-compatible AudioContext.decodeAudioData wrapper for all iOS Safari versions. */
function decodeAudioDataSafe(ctx: AudioContext, buf: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise<AudioBuffer>((resolve, reject) => {
    try {
      const maybePromise = ctx.decodeAudioData(
        buf,
        (decoded) => resolve(decoded),
        (err) => reject(err ?? new Error('decodeAudioData failed')),
      );
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(resolve, reject);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export interface StudioSfxPlayOptions {
  volume?: number;
  pitchJitter?: boolean;
  delaySec?: number;
  duckMs?: number;
}

/**
 * Hybrid Studio MP3 BGM + 3-Tier Studio Web Audio SFX Engine.
 * - Completely decoupled BGM and SFX channels, synced with Main Menu & Settings sliders and persisted in localStorage.
 * - Preloads all 42 studio SFX buffers into RAM on startup for 0ms polyphonic playback on Web, Android, and iOS Safari.
 * - On iOS/iPadOS Safari (where HTMLAudioElement.volume is read-only), streams & decodes the active studio BGM MP3
 *   through a dedicated Web Audio GainNode so 0–100% slider control, smooth fades, and Ultimate/KO ducking work identically.
 * - Handles iOS Safari's 'interrupted' AudioContext state on screen lock / app switch / incoming calls cleanly.
 */
class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private webBgmGain: GainNode | null = null;
  private muted = false;
  private bgmMuted = false;
  private sfxMuted = false;
  private bgmLevel = 0.85;
  private sfxLevel = 0.9;
  private settingsListeners = new Set<() => void>();

  // Real MP3 BGM playback state (HTMLAudioElement on Desktop/Android, Web Audio GainNode on iOS Safari)
  private audioCache = new Map<BGMTrackKey, HTMLAudioElement>();
  private activeAudio: HTMLAudioElement | null = null;
  private activeTrack: BGMTrackKey | null = null;
  private desiredTrack: BGMTrackKey | null = null;
  private webBgmSource: AudioBufferSourceNode | null = null;
  private webBgmBufferTrack: BGMTrackKey | null = null;
  private webBgmBuffer: AudioBuffer | null = null;
  private webBgmLoadSeq = 0;
  private pendingGestureResume = false;
  private gestureHooked = false;
  private visibilityHooked = false;
  private iosAudioPrimed = false;
  private fadeRaf: number | null = null;
  private duckTimer: number | null = null;
  private duckFactor = 1;

  // 3-Tier Studio SFX in-memory preloader & decoder caches (Web Audio AudioBuffer for 0ms polyphony)
  private rawBytesCache = new Map<StudioSfxKey, ArrayBuffer>();
  private decodedCache = new Map<StudioSfxKey, AudioBuffer>();
  private inflightFetch = new Map<StudioSfxKey, Promise<ArrayBuffer | null>>();
  private inflightDecode = new Map<StudioSfxKey, Promise<AudioBuffer | null>>();
  private preloadAllPromise: Promise<void> | null = null;
  private decodeSweepRunning = false;

  // Lightweight UI micro-throttles (prevents audio spam when sweeping fast across fighters or dragging sliders)
  private lastRosterTickMs = 0;
  private lastSliderTickMs = 0;

  // Procedural fallback BGM state (used only if an MP3 fails to load/decode)
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private proceduralField: FieldId | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem('kf_audio_settings_v1');
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<{
            bgmLevel: number;
            sfxLevel: number;
            bgmMuted: boolean;
            sfxMuted: boolean;
          }>;
          if (typeof parsed.bgmLevel === 'number') this.bgmLevel = Math.max(0, Math.min(1, parsed.bgmLevel));
          if (typeof parsed.sfxLevel === 'number') this.sfxLevel = Math.max(0, Math.min(1, parsed.sfxLevel));
          if (typeof parsed.bgmMuted === 'boolean') this.bgmMuted = parsed.bgmMuted;
          if (typeof parsed.sfxMuted === 'boolean') this.sfxMuted = parsed.sfxMuted;
        }
      } catch {
        // ignore storage errors
      }
    }
  }

  private useWebAudioBgm(): boolean {
    return isIOSDevice();
  }

  subscribeAudioSettings(listener: () => void): () => void {
    this.settingsListeners.add(listener);
    return () => {
      this.settingsListeners.delete(listener);
    };
  }

  private notifySettingsListeners() {
    for (const fn of this.settingsListeners) {
      try {
        fn();
      } catch {
        // ignore subscriber errors
      }
    }
  }

  private persistAudioSettings() {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        'kf_audio_settings_v1',
        JSON.stringify({
          bgmLevel: this.bgmLevel,
          sfxLevel: this.sfxLevel,
          bgmMuted: this.bgmMuted,
          sfxMuted: this.sfxMuted,
        }),
      );
    } catch {
      // ignore
    }
  }

  private rampWebBgmGain(target: number, durationSec = 0.25) {
    if (!this.ctx || !this.webBgmGain) return;
    const now = this.ctx.currentTime;
    const safeTarget = Math.max(0, Math.min(1, target));
    try {
      this.webBgmGain.gain.cancelScheduledValues(now);
      this.webBgmGain.gain.setValueAtTime(this.webBgmGain.gain.value, now);
      if (durationSec <= 0.01) {
        this.webBgmGain.gain.setValueAtTime(safeTarget, now);
      } else {
        this.webBgmGain.gain.linearRampToValueAtTime(safeTarget, now + durationSec);
      }
    } catch {
      this.webBgmGain.gain.value = safeTarget;
    }
  }

  private applyGainLevels() {
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.isSfxMuted() ? 0 : SFX_MASTER_SCALE * this.sfxLevel;
    }
    if (this.bgmGain) {
      this.bgmGain.gain.value = this.isBgmMuted() ? 0 : 0.16 * this.bgmLevel * this.duckFactor;
    }
    if (this.useWebAudioBgm()) {
      const shouldMute = this.isBgmMuted();
      if (shouldMute) {
        this.rampWebBgmGain(0, 0.08);
      } else if (this.desiredTrack) {
        if (!this.webBgmSource) {
          void this.startWebAudioTrack(this.desiredTrack, false);
        } else {
          this.rampWebBgmGain(this.targetVolume(this.desiredTrack), 0.12);
        }
      }
    } else if (this.activeAudio) {
      const shouldMute = this.isBgmMuted();
      this.activeAudio.muted = shouldMute;
      if (!shouldMute && this.activeTrack) {
        if (this.activeAudio.paused && this.desiredTrack) {
          this.tryPlayCurrentTrack();
        } else {
          this.cancelFade();
          this.activeAudio.volume = this.targetVolume(this.activeTrack);
        }
      }
    }
    this.notifySettingsListeners();
  }

  private primeIOSAudio(ctx: AudioContext) {
    if (this.iosAudioPrimed || !isIOSDevice()) return;
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
      this.iosAudioPrimed = true;
    } catch {
      // will retry on next user touch
    }
  }

  private ensureVisibilityListener() {
    if (this.visibilityHooked || typeof document === 'undefined' || typeof window === 'undefined') return;
    this.visibilityHooked = true;
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        this.handleAppResume();
      }
    };
    document.addEventListener('visibilitychange', onResume, { passive: true });
    window.addEventListener('pageshow', onResume, { passive: true });
  }

  /** Recovers WebKit AudioContext from 'interrupted'/'suspended' state after app switch or phone lock. */
  handleAppResume() {
    if (this.ctx && (this.ctx.state as string) !== 'running') {
      this.ctx.resume().catch(() => {
        this.pendingGestureResume = true;
      });
    }
    if (this.desiredTrack && !this.isBgmMuted()) {
      if (this.useWebAudioBgm()) {
        if (!this.webBgmSource) {
          void this.startWebAudioTrack(this.desiredTrack, false);
        } else {
          this.rampWebBgmGain(this.targetVolume(this.desiredTrack), 0.25);
        }
      } else if (this.activeAudio && this.activeAudio.paused) {
        this.tryPlayCurrentTrack();
      }
    }
  }

  private ensureGestureListener() {
    if (this.gestureHooked || typeof window === 'undefined') return;
    this.gestureHooked = true;
    this.ensureVisibilityListener();
    const onGesture = () => {
      const ctx = this.ensureCtx();
      if (ctx) {
        this.primeIOSAudio(ctx);
      }
      void this.decodeAllCachedBytes();
      if (this.desiredTrack && !this.isBgmMuted()) {
        if (this.useWebAudioBgm()) {
          if (!this.webBgmSource || this.pendingGestureResume) {
            this.pendingGestureResume = false;
            void this.startWebAudioTrack(this.desiredTrack, false);
          }
        } else if (this.pendingGestureResume || (this.activeAudio && this.activeAudio.paused)) {
          this.pendingGestureResume = false;
          this.tryPlayCurrentTrack();
        }
      }
    };
    window.addEventListener('touchstart', onGesture, { passive: true });
    window.addEventListener('touchend', onGesture, { passive: true });
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('click', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.ensureVisibilityListener();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.webBgmGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.isSfxMuted() ? 0 : SFX_MASTER_SCALE * this.sfxLevel;
      this.bgmGain.gain.value = this.isBgmMuted() ? 0 : 0.16 * this.bgmLevel * this.duckFactor;
      this.webBgmGain.gain.value = 0;
      this.sfxGain.connect(this.ctx.destination);
      this.bgmGain.connect(this.ctx.destination);
      this.webBgmGain.connect(this.ctx.destination);
    }
    if ((this.ctx.state as string) !== 'running') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  // ==================== IN-MEMORY SFX PRELOADER (ALL 42 STUDIO FILES) ====================

  private fetchRawBytes(key: StudioSfxKey): Promise<ArrayBuffer | null> {
    const cached = this.rawBytesCache.get(key);
    if (cached) return Promise.resolve(cached);

    const existing = this.inflightFetch.get(key);
    if (existing) return existing;

    const url = ALL_STUDIO_SFX_URLS[key];
    if (!url || typeof fetch === 'undefined') return Promise.resolve(null);

    const req = fetch(url)
      .then((res) => {
        if (!res.ok) return null;
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (buf && buf.byteLength > 0) {
          this.rawBytesCache.set(key, buf);
          return buf;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        this.inflightFetch.delete(key);
      });

    this.inflightFetch.set(key, req);
    return req;
  }

  private async decodeBuffer(key: StudioSfxKey): Promise<AudioBuffer | null> {
    const decoded = this.decodedCache.get(key);
    if (decoded) return decoded;

    const existing = this.inflightDecode.get(key);
    if (existing) return existing;

    const ctx = this.ensureCtx();
    if (!ctx) return null;

    const task = (async () => {
      try {
        const raw = await this.fetchRawBytes(key);
        if (!raw) return null;
        // Clone ArrayBuffer because decodeAudioData detaches the passed buffer
        const audioBuf = await decodeAudioDataSafe(ctx, raw.slice(0));
        this.decodedCache.set(key, audioBuf);
        return audioBuf;
      } catch {
        return null;
      } finally {
        this.inflightDecode.delete(key);
      }
    })();

    this.inflightDecode.set(key, task);
    return task;
  }

  private async decodeAllCachedBytes(): Promise<void> {
    if (this.decodeSweepRunning || !this.ctx) return;
    this.decodeSweepRunning = true;
    try {
      const pendingKeys = Array.from(this.rawBytesCache.keys()).filter((k) => !this.decodedCache.has(k));
      const BATCH = 6;
      for (let i = 0; i < pendingKeys.length; i += BATCH) {
        await Promise.all(pendingKeys.slice(i, i + BATCH).map((k) => this.decodeBuffer(k)));
      }
    } finally {
      this.decodeSweepRunning = false;
    }
  }

  /**
   * Preloads all 42 studio SFX files into RAM on startup (during LoadingScreen) so every combat hit,
   * quiz chime, and Ultimate cut-in plays instantaneously without disk or network lag on Web & Android Offline.
   */
  preloadAllSfx(): Promise<void> {
    if (typeof window === 'undefined') return Promise.resolve();
    this.ensureGestureListener();
    if (this.preloadAllPromise) return this.preloadAllPromise;

    this.preloadAllPromise = (async () => {
      const BATCH = 8;
      for (let i = 0; i < ALL_SFX_ENTRIES.length; i += BATCH) {
        await Promise.all(ALL_SFX_ENTRIES.slice(i, i + BATCH).map(([key]) => this.fetchRawBytes(key)));
      }
      // Decode immediately if AudioContext is already initialized; otherwise first gesture decodes instantaneously from RAM
      if (this.ctx) {
        await this.decodeAllCachedBytes();
      }
    })();

    return this.preloadAllPromise;
  }

  getPreloadStats(): { total: number; fetched: number; decoded: number } {
    return {
      total: ALL_SFX_ENTRIES.length,
      fetched: this.rawBytesCache.size,
      decoded: this.decodedCache.size,
    };
  }

  private scheduleDecodedBuffer(
    buf: AudioBuffer,
    volume: number,
    pitchJitter: boolean,
    delaySec: number,
  ) {
    const ctx = this.ensureCtx();
    if (!ctx || this.isSfxMuted()) return;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitchJitter ? randomCombatPitchRate() : 1.0;

    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1.5, volume));

    src.connect(gain);
    gain.connect(this.sfxGain || ctx.destination);

    const startAt = ctx.currentTime + Math.max(0, delaySec);
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // ignore cleanup errors
      }
    };
    src.start(startAt);
  }

  /**
   * Plays any studio SFX key (or resolves nearest keyword safely if a non-exact name is passed).
   * Supports full overlapping polyphony, optional ±5–8% pitch randomization, BGM ducking, and safe synth fallback.
   */
  playStudioSfx(keyOrQuery: StudioSfxKey | string, opts: StudioSfxPlayOptions = {}) {
    if (this.isSfxMuted()) return;
    const key: StudioSfxKey =
      keyOrQuery in ALL_STUDIO_SFX_URLS
        ? (keyOrQuery as StudioSfxKey)
        : resolveStudioSfxByKeyword(keyOrQuery);

    const volume = opts.volume ?? 0.92;
    const pitchJitter = Boolean(opts.pitchJitter);
    const delaySec = Math.max(0, opts.delaySec ?? 0);

    if (opts.duckMs && opts.duckMs > 0) {
      this.duckBGM(opts.duckMs);
    }

    const decoded = this.decodedCache.get(key);
    if (decoded) {
      this.scheduleDecodedBuffer(decoded, volume, pitchJitter, delaySec);
      return;
    }

    // Decode on demand from RAM (typically <12ms); gracefully fall back to synth only if file is genuinely unavailable
    const requestedAt = typeof performance !== 'undefined' ? performance.now() : 0;
    void this.decodeBuffer(key).then((buf) => {
      if (this.isSfxMuted()) return;
      if (buf) {
        const elapsedSec =
          typeof performance !== 'undefined' ? Math.max(0, (performance.now() - requestedAt) / 1000) : 0;
        const remainingDelay = Math.max(0, delaySec - elapsedSec);
        this.scheduleDecodedBuffer(buf, volume, pitchJitter, remainingDelay);
      } else {
        this.playFallbackSynth(key, delaySec);
      }
    });
  }

  private playFallbackSynth(key: StudioSfxKey, delaySec = 0) {
    if (key === 'core_miss') {
      this.noise(0.16, 0.24, 1400, delaySec);
      this.tone(360, 0.16, 'sine', 0.2, 150, delaySec);
    } else if (key === 'core_ko') {
      this.tone(150, 0.65, 'sawtooth', 0.52, 32, delaySec);
      this.noise(0.42, 0.48, 250, delaySec);
      this.tone(330, 0.3, 'triangle', 0.28, 165, delaySec + 0.12);
    } else if (key === 'core_battle_start') {
      this.tone(220, 0.45, 'sawtooth', 0.42, 110, delaySec);
      this.tone(440, 0.38, 'triangle', 0.38, 880, delaySec);
      this.noise(0.28, 0.36, 400, delaySec);
    } else if (key === 'core_quiz_correct') {
      this.tone(587, 0.09, 'triangle', 0.28, 880, delaySec);
      this.tone(880, 0.16, 'sine', 0.3, 1175, delaySec + 0.06);
    } else if (key === 'core_quiz_wrong') {
      this.tone(240, 0.18, 'sawtooth', 0.28, 150, delaySec);
      this.tone(170, 0.22, 'triangle', 0.25, 110, delaySec + 0.08);
    } else if (key === 'core_countdown_urgent') {
      this.tone(880, 0.08, 'square', 0.22, 660, delaySec);
    } else if (key.startsWith('ult_')) {
      this.tone(180, 0.28, 'sawtooth', 0.4, 720, delaySec);
      this.tone(110, 0.55, 'sawtooth', 0.48, 38, delaySec + 0.12);
      this.noise(0.45, 0.45, 300, delaySec + 0.12);
    } else if (key === 'core_crit') {
      this.tone(140, 0.28, 'sawtooth', 0.45, 42, delaySec);
      this.tone(1200, 0.18, 'square', 0.28, 420, delaySec);
      this.noise(0.22, 0.4, 700, delaySec);
    } else if (key === 'core_counter' || key === 'core_break') {
      this.tone(920, 0.14, 'square', 0.3, 1380, delaySec);
      this.tone(180, 0.22, 'sawtooth', 0.36, 65, delaySec + 0.06);
      this.noise(0.18, 0.34, 900, delaySec + 0.05);
    } else if (key === 'core_block') {
      this.tone(520, 0.09, 'square', 0.24, 240, delaySec);
      this.noise(0.08, 0.22, 1800, delaySec);
    } else {
      const heavy = key === 'core_heavy' || key.startsWith('skill_');
      const power = heavy ? 1.08 : 0.82;
      this.tone(160 * power, 0.18, 'sawtooth', 0.36 * power, 50, delaySec);
      this.noise(0.13, 0.28 * power, 800, delaySec);
    }
  }

  // ==================== BGM ENGINE (UNCHANGED 13 STUDIO MP3 TRACKS) ====================

  private targetVolume(track: BGMTrackKey): number {
    const base = track === 'lobby' ? LOBBY_BGM_VOL : BATTLE_BGM_VOL;
    return Math.max(0, Math.min(1, base * this.bgmLevel * this.duckFactor));
  }

  private cancelFade() {
    if (this.fadeRaf !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.fadeRaf);
      this.fadeRaf = null;
    }
  }

  private fadeAudioTo(audio: HTMLAudioElement, target: number, durationMs = 360) {
    this.cancelFade();
    if (typeof requestAnimationFrame === 'undefined' || durationMs <= 0) {
      audio.volume = target;
      return;
    }
    const startVol = audio.volume;
    const startTime = performance.now();
    const step = (now: number) => {
      if (this.activeAudio !== audio) {
        this.fadeRaf = null;
        return;
      }
      const p = Math.min(1, (now - startTime) / durationMs);
      audio.volume = Math.max(0, Math.min(1, startVol + (target - startVol) * p));
      if (p < 1) {
        this.fadeRaf = requestAnimationFrame(step);
      } else {
        this.fadeRaf = null;
      }
    };
    this.fadeRaf = requestAnimationFrame(step);
  }

  private getOrCreateAudio(track: BGMTrackKey): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    let audio = this.audioCache.get(track);
    if (!audio) {
      audio = new Audio(BGM_TRACKS[track]);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 0;
      audio.muted = this.isBgmMuted();
      audio.addEventListener('error', () => {
        if (this.desiredTrack === track && track !== 'lobby') {
          this.startProceduralBGM(track);
        }
      });
      this.audioCache.set(track, audio);
    }
    return audio;
  }

  private tryPlayCurrentTrack() {
    if (!this.desiredTrack || this.isBgmMuted()) return;
    const track = this.desiredTrack;
    const audio = this.activeAudio;
    if (!audio) return;

    audio.muted = this.isBgmMuted();
    const target = this.targetVolume(track);

    if (!audio.paused) {
      this.fadeAudioTo(audio, target, 280);
      return;
    }

    audio.volume = Math.min(audio.volume, 0.04);
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          this.pendingGestureResume = false;
          if (this.activeAudio === audio && this.desiredTrack === track) {
            this.fadeAudioTo(audio, this.targetVolume(track), 420);
          }
        })
        .catch(() => {
          this.pendingGestureResume = true;
          this.ensureGestureListener();
        });
    } else {
      this.fadeAudioTo(audio, target, 420);
    }
  }

  private stopWebAudioTrack() {
    this.webBgmLoadSeq += 1;
    if (this.webBgmSource) {
      try {
        this.webBgmSource.onended = null;
        this.webBgmSource.stop();
        this.webBgmSource.disconnect();
      } catch {
        // ignore stop errors
      }
      this.webBgmSource = null;
    }
  }

  private async startWebAudioTrack(track: BGMTrackKey, restartFromStart: boolean): Promise<void> {
    if (this.isBgmMuted()) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.webBgmGain) return;

    if (!restartFromStart && this.webBgmSource && this.webBgmBufferTrack === track) {
      if ((ctx.state as string) !== 'running') {
        ctx.resume().catch(() => {
          this.pendingGestureResume = true;
        });
      }
      this.rampWebBgmGain(this.targetVolume(track), 0.28);
      return;
    }

    const seq = ++this.webBgmLoadSeq;
    if (this.webBgmSource) {
      try {
        this.webBgmSource.onended = null;
        this.webBgmSource.stop();
        this.webBgmSource.disconnect();
      } catch {
        // ignore
      }
      this.webBgmSource = null;
    }

    try {
      let buffer: AudioBuffer | null =
        this.webBgmBufferTrack === track && this.webBgmBuffer ? this.webBgmBuffer : null;

      if (!buffer) {
        const res = await fetch(BGM_TRACKS[track]);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.arrayBuffer();
        if (seq !== this.webBgmLoadSeq || this.desiredTrack !== track) return;
        buffer = await decodeAudioDataSafe(ctx, raw.slice(0));
        if (seq !== this.webBgmLoadSeq || this.desiredTrack !== track) return;
        // Keep only the single active BGM track decoded in RAM on iOS to stay well below Safari memory limits
        this.webBgmBufferTrack = track;
        this.webBgmBuffer = buffer;
      }

      if (seq !== this.webBgmLoadSeq || this.desiredTrack !== track || this.isBgmMuted()) return;

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(this.webBgmGain);
      this.webBgmGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      src.start(0);
      this.webBgmSource = src;
      this.rampWebBgmGain(this.targetVolume(track), 0.42);
      this.pendingGestureResume = (ctx.state as string) !== 'running';
    } catch {
      if (seq === this.webBgmLoadSeq && this.desiredTrack === track && track !== 'lobby') {
        this.startProceduralBGM(track);
      }
    }
  }

  private playTrack(track: BGMTrackKey, restartFromStart: boolean) {
    this.ensureGestureListener();
    this.stopProceduralBGM();

    if (this.useWebAudioBgm()) {
      const sameTrack = this.desiredTrack === track;
      this.desiredTrack = track;
      this.activeTrack = track;
      if (this.isBgmMuted()) {
        if (!sameTrack || restartFromStart) this.stopWebAudioTrack();
        this.rampWebBgmGain(0, 0.05);
        return;
      }
      void this.startWebAudioTrack(track, restartFromStart || !sameTrack);
      return;
    }

    if (this.desiredTrack === track && this.activeAudio) {
      if (restartFromStart) {
        try {
          this.activeAudio.currentTime = 0;
        } catch {
          // ignore if metadata not loaded yet
        }
      }
      if (!this.isBgmMuted() && this.activeAudio.paused) {
        this.tryPlayCurrentTrack();
      }
      return;
    }

    if (this.activeAudio) {
      this.cancelFade();
      this.activeAudio.pause();
    }

    this.desiredTrack = track;
    this.activeTrack = track;
    const nextAudio = this.getOrCreateAudio(track);
    this.activeAudio = nextAudio;
    if (!nextAudio) return;

    if (restartFromStart) {
      try {
        nextAudio.currentTime = 0;
      } catch {
        // ignore if metadata not loaded yet
      }
    }
    nextAudio.muted = this.isBgmMuted();

    if (!this.isBgmMuted()) {
      this.tryPlayCurrentTrack();
    }
  }

  unlock() {
    const ctx = this.ensureCtx();
    if (ctx) this.primeIOSAudio(ctx);
    this.ensureGestureListener();
    void this.decodeAllCachedBytes();
    if (this.desiredTrack && !this.isBgmMuted()) {
      this.pendingGestureResume = false;
      if (this.useWebAudioBgm()) {
        void this.startWebAudioTrack(this.desiredTrack, false);
      } else {
        this.tryPlayCurrentTrack();
      }
    }
  }

  isMuted() {
    return this.muted;
  }

  getActiveTrack(): BGMTrackKey | null {
    return this.activeTrack;
  }

  getBgmVolume(): number {
    return this.bgmMuted ? 0 : this.bgmLevel;
  }

  getSfxVolume(): number {
    return this.sfxMuted ? 0 : this.sfxLevel;
  }

  isBgmMuted(): boolean {
    return this.muted || this.bgmMuted || this.bgmLevel <= 0.001;
  }

  isSfxMuted(): boolean {
    return this.muted || this.sfxMuted || this.sfxLevel <= 0.001;
  }

  setBgmVolume(level: number) {
    const clamped = Math.max(0, Math.min(1, level));
    this.bgmLevel = clamped;
    this.bgmMuted = clamped <= 0.001;
    if (clamped > 0.001 && this.muted && !this.sfxMuted) {
      this.muted = false;
    }
    this.persistAudioSettings();
    this.applyGainLevels();
  }

  setSfxVolume(level: number) {
    const clamped = Math.max(0, Math.min(1, level));
    this.sfxLevel = clamped;
    this.sfxMuted = clamped <= 0.001;
    if (clamped > 0.001 && this.muted && !this.bgmMuted) {
      this.muted = false;
    }
    this.persistAudioSettings();
    this.applyGainLevels();
  }

  toggleBgmMute(): boolean {
    this.bgmMuted = !this.bgmMuted;
    if (!this.bgmMuted && this.bgmLevel <= 0.05) {
      this.bgmLevel = 0.85;
    }
    if (!this.bgmMuted && this.muted) {
      this.muted = false;
    }
    this.persistAudioSettings();
    this.applyGainLevels();
    return this.bgmMuted;
  }

  toggleSfxMute(): boolean {
    this.sfxMuted = !this.sfxMuted;
    if (!this.sfxMuted && this.sfxLevel <= 0.05) {
      this.sfxLevel = 0.9;
    }
    if (!this.sfxMuted && this.muted) {
      this.muted = false;
    }
    this.persistAudioSettings();
    this.applyGainLevels();
    return this.sfxMuted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyGainLevels();
    return this.muted;
  }

  /**
   * Smoothly lowers BGM volume for `durationMs` (1.0–1.5s) and eases it back up
   * so Tier 3 Ultimates, CHIẾN!, and K.O! punch cleanly through the mix.
   */
  duckBGM(durationMs = 1250) {
    if (typeof window === 'undefined') return;
    if (this.duckTimer !== null) clearTimeout(this.duckTimer);
    this.duckFactor = 0.24;
    if (this.bgmGain && !this.isBgmMuted()) {
      this.bgmGain.gain.value = 0.16 * this.bgmLevel * this.duckFactor;
    }
    if (this.useWebAudioBgm() && this.activeTrack && !this.isBgmMuted()) {
      this.rampWebBgmGain(this.targetVolume(this.activeTrack), 0.12);
    } else if (this.activeAudio && this.activeTrack && !this.activeAudio.paused) {
      this.fadeAudioTo(this.activeAudio, this.targetVolume(this.activeTrack), 120);
    }
    this.duckTimer = window.setTimeout(() => {
      this.duckTimer = null;
      this.duckFactor = 1;
      if (this.bgmGain && !this.isBgmMuted()) {
        this.bgmGain.gain.value = 0.16 * this.bgmLevel;
      }
      if (this.useWebAudioBgm() && this.activeTrack && !this.isBgmMuted()) {
        this.rampWebBgmGain(this.targetVolume(this.activeTrack), 0.46);
      } else if (this.activeAudio && this.activeTrack && !this.activeAudio.paused) {
        this.fadeAudioTo(this.activeAudio, this.targetVolume(this.activeTrack), 460);
      }
    }, durationMs);
  }

  // ==================== WEB AUDIO SYNTH HELPERS (EXACT 1.00× PITCH FOR UI/SYSTEM/UTILITY) ====================

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType = 'triangle',
    vol = 0.28,
    endFreq?: number,
    delay = 0,
    dest?: GainNode | null,
  ) {
    const ctx = this.ensureCtx();
    const isBgmDest = Boolean(dest && dest === this.bgmGain);
    if (!ctx || (isBgmDest ? this.isBgmMuted() : this.isSfxMuted())) return;

    const t = ctx.currentTime + Math.max(0, delay);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const scaledVol = isBgmDest ? vol : vol * SYNTH_VOL_SCALE;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, scaledVol), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest || this.sfxGain || ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.25, highpass = 600, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || this.isSfxMuted()) return;
    const t = ctx.currentTime + Math.max(0, delay);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.0002, vol * SYNTH_VOL_SCALE), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain || ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  // ==================== GROUP 1: UI & SYSTEM SFX (EXACT 1.00× PITCH, POLYPHONIC) ====================

  /** Heroic arcade button press for primary CTA (`VÀO TRÒ CHƠI`). */
  playMainCta() {
    this.tone(392, 0.09, 'triangle', 0.34, 523.25);
    this.tone(523.25, 0.14, 'triangle', 0.34, 784, 0.045);
    this.tone(1046.5, 0.22, 'sine', 0.24, 1046.5, 0.09);
    this.noise(0.07, 0.12, 2400, 0.02);
  }

  /** Crisp standard button click (Gmail, Guest, Mode, Topic, Chat). */
  playClick() {
    this.tone(660, 0.055, 'triangle', 0.22, 920);
  }

  /** Positive confirmation / option selected. */
  playSelect() {
    this.tone(520, 0.07, 'sine', 0.26, 780);
    this.tone(780, 0.1, 'triangle', 0.24, 1040, 0.045);
  }

  /** Crisp descending back / close / leave room feedback. */
  playBack() {
    this.tone(620, 0.065, 'triangle', 0.22, 410);
    this.tone(410, 0.085, 'sine', 0.18, 290, 0.04);
  }

  /** Ultra-responsive soft mechanical tick for sweeping across the 180-fighter & 174-arena roster. */
  playRosterHover() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastRosterTickMs < 55) return;
    this.lastRosterTickMs = now;
    this.tone(920, 0.032, 'triangle', 0.13, 1140);
  }

  /** Clean constant-pitch tactile detent tick when dragging audio volume sliders. */
  playSliderTick() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastSliderTickMs < 65) return;
    this.lastSliderTickMs = now;
    this.tone(760, 0.036, 'sine', 0.18, 860);
  }

  /** Buoyant comic popup open sound (Profile, Missions, Settings/Pause). */
  playPopupOpen() {
    this.tone(420, 0.07, 'sine', 0.2, 660);
    this.tone(660, 0.09, 'triangle', 0.22, 940, 0.038);
  }

  /** Unmistakable warning double-buzz when tapping locked items or insufficient Know Coin. */
  playLocked() {
    this.tone(210, 0.085, 'sawtooth', 0.24, 170);
    this.tone(165, 0.12, 'sawtooth', 0.26, 130, 0.095);
  }

  /** Metallic arcade lock-in sound when confirming a fighter (`KHÓA TƯỚNG`). */
  playCharLock() {
    this.noise(0.06, 0.18, 1600);
    this.tone(330, 0.08, 'square', 0.2, 440);
    this.tone(523.25, 0.14, 'triangle', 0.3, 659.25, 0.05);
    this.tone(783.99, 0.2, 'sine', 0.28, 1046.5, 0.1);
  }

  /** Exciting radar-lock chime when an Online PvP opponent joins or Quick Match pairs up. */
  playMatchFound() {
    this.tone(587.33, 0.1, 'triangle', 0.28, 587.33);
    this.tone(880, 0.12, 'triangle', 0.3, 880, 0.11);
    this.tone(1174.66, 0.24, 'sine', 0.32, 1174.66, 0.22);
  }

  /** Bold dramatic clash riser when entering the VS arena battle screen. */
  playVersusReveal() {
    this.tone(165, 0.22, 'sawtooth', 0.3, 330);
    this.tone(330, 0.28, 'triangle', 0.32, 660, 0.1);
    this.noise(0.18, 0.22, 900, 0.08);
  }

  /** Celebratory bright chord when LoadingScreen hits 100%. */
  playLoadingComplete() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.22, 'sine', 0.24, f, i * 0.055);
    });
  }

  /** Warm cloud-sync success triad on Gmail login completion. */
  playLoginSuccess() {
    [523.25, 659.25, 987.77, 1046.5].forEach((f, i) => {
      this.tone(f, 0.18, 'triangle', 0.24, f, i * 0.07);
    });
  }

  /** Crisp golden Know Coin reward clink. */
  playCoin() {
    this.tone(988, 0.08, 'sine', 0.28, 988);
    this.tone(1318.5, 0.2, 'sine', 0.3, 1318.5, 0.07);
  }

  /** Sparkling fanfare when unlocking a new fighter or arena. */
  playUnlockItem() {
    this.tone(523.25, 0.1, 'triangle', 0.28, 659.25);
    this.tone(659.25, 0.12, 'triangle', 0.28, 783.99, 0.07);
    this.tone(1046.5, 0.24, 'sine', 0.32, 1318.5, 0.14);
    this.tone(1567.98, 0.26, 'sine', 0.22, 1567.98, 0.2);
  }

  /** Heroic ascending fanfare on Level Up. */
  playLevelUp() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this.tone(f, 0.22, 'triangle', 0.28, f, i * 0.08),
    );
  }

  /** Crisp celebratory jingle when completing/claiming a daily mission or achievement. */
  playMissionClaim() {
    [659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      this.tone(f, 0.16, 'sine', 0.26, f, i * 0.065),
    );
  }

  /** Match Victory fanfare or Defeat cadence with smooth BGM ducking. */
  playVictory(won: boolean) {
    this.duckBGM(1300);
    const notes = won ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    notes.forEach((n, i) => this.tone(n, 0.26, 'triangle', 0.28, n, i * 0.12));
  }

  /** Ascending combo streak chime (deterministic exact pitch per streak tier, no random jitter). */
  playCombo(streak: number) {
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5];
    const idx = Math.max(0, Math.min(scale.length - 1, streak - 2));
    const freq = scale[idx];
    this.tone(freq, 0.1, 'triangle', 0.24, freq * 1.12);
    this.tone(freq * 1.5, 0.14, 'sine', 0.2, freq * 1.5, 0.045);
  }

  /** Radiant super-fast PERFECT! answer sparkle chime (exact 1.00× pitch). */
  playPerfect() {
    this.tone(880, 0.1, 'sine', 0.26, 1318.5);
    this.tone(1318.5, 0.16, 'triangle', 0.28, 1760, 0.045);
    this.tone(1760, 0.22, 'sine', 0.24, 2093, 0.095);
  }

  // ==================== GROUP 2: 3-TIER STUDIO COMBAT SFX ARCHITECTURE ====================

  /**
   * Tier 1 — Universal Combat & Quiz Events (all 180 fighters).
   * Applies ±5–8% pitch variation to melee/impact/guard/whiff events and exact 1.00× pitch to quiz/timer/CHIẾN!/K.O!.
   */
  playTier1(key: Tier1SfxKey, opts: { volume?: number; delaySec?: number; pitchJitter?: boolean } = {}) {
    const pitchJitter = opts.pitchJitter ?? TIER1_PITCH_JITTER_KEYS.has(key);
    const duckMs = key === 'core_battle_start' ? 1250 : key === 'core_ko' ? 1450 : undefined;
    this.playStudioSfx(key, {
      volume: opts.volume ?? 0.94,
      pitchJitter,
      delaySec: opts.delaySec ?? 0,
      duckMs,
    });
  }

  /** Tier 1 — Neutral guard / parry block (`sfx_core_04_do_don_block.mp3`, ±5–8% pitch). */
  playBlock(volume = 0.78) {
    this.playTier1('core_block', { volume, pitchJitter: true });
  }

  /** Tier 1 — Guard break / shield shatter (`sfx_core_06_pha_giap_break.mp3`, ±5–8% pitch). */
  playGuardBreak(delaySec = 0, volume = 0.88) {
    this.playTier1('core_break', { volume, delaySec, pitchJitter: true });
  }

  /** Tier 1 — Restorative heal shimmer (e.g. HP recovery between rounds). */
  playHeal(volume = 0.24) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      this.tone(f, 0.18, 'sine', volume, f * 1.03, i * 0.055);
    });
  }

  /** Tier 1 — Energy barrier / shield raise shimmer. */
  playShield(volume = 0.22) {
    this.tone(360, 0.14, 'triangle', volume, 720);
    this.tone(720, 0.16, 'sine', volume * 0.85, 1080, 0.05);
  }

  /** Tier 1 — Rage bar full / Ultimate ready surge! */
  playRageFull() {
    this.tone(261.63, 0.18, 'sawtooth', 0.22, 523.25);
    this.tone(523.25, 0.26, 'triangle', 0.28, 1046.5, 0.07);
    this.noise(0.16, 0.18, 1500, 0.04);
  }

  /** Tier 1 — Quiz answer right/wrong (`sfx_core_11` / `sfx_core_12`, exact 1.00× pitch). */
  playQuizResult(correct: boolean) {
    this.playTier1(correct ? 'core_quiz_correct' : 'core_quiz_wrong', {
      volume: correct ? 0.84 : 0.88,
      pitchJitter: false,
    });
  }

  /** Tier 1 — Urgent final 3-second countdown tick (`sfx_core_13_dem_nguoc_gap.mp3`, exact 1.00× pitch). */
  playUrgentTick() {
    this.playTier1('core_countdown_urgent', { volume: 0.78, pitchJitter: false });
  }

  /** Tier 1 — Round countdown pips & `CHIẾN!` (`sfx_core_14_bat_dau_tran_chien.mp3`, exact 1.00× pitch + 1.25s BGM duck). */
  playCountdown(isFight: boolean) {
    if (isFight) {
      this.playTier1('core_battle_start', { volume: 1.0, pitchJitter: false });
    } else {
      this.tone(440, 0.14, 'triangle', 0.26, 330);
    }
  }

  /** Tier 1 — Knockout finisher (`sfx_core_15_ket_thuc_ko.mp3`, exact 1.00× pitch + 1.45s BGM duck). */
  playKO() {
    this.playTier1('core_ko', { volume: 1.0, pitchJitter: false });
  }

  /**
   * Tier 2 — Automatically maps any of the 180 fighters (and their active move) to 1 of 18 studio material sounds
   * and plays it with ±5–8% pitch randomization.
   */
  playTier2Material(
    char: CharacterDef | undefined,
    moveName?: string,
    opts: { volume?: number; delaySec?: number } = {},
  ): SkillMaterialKey {
    const material = resolveSkillMaterial(char, moveName);
    this.playStudioSfx(`skill_${material}`, {
      volume: opts.volume ?? 0.84,
      pitchJitter: true,
      delaySec: opts.delaySec ?? 0,
    });
    return material;
  }

  /**
   * Tier 3 — 12-Theme Ultimate Signature Sequence:
   * 1) Immediately ducks BGM (1.45s) and triggers the exact theme signature (`ult_<field>`, exact 1.00× pitch) at Cut-in.
   * 2) Chains the character's Tier-2 material sound (`+0.24s`, ±5–8% pitch).
   * 3) Layers Tier-1 Crit or K.O! impact (`+0.46s`) right on hit connect without cutting off earlier layers.
   */
  playTier3Ultimate(
    field: FieldId,
    attackerChar: CharacterDef | undefined,
    moveName?: string,
    isKoHit = false,
  ) {
    this.duckBGM(1450);
    // Layer A (t=0): Tier-3 Theme Signature — exact 1.00× pitch right when Cut-in sweeps across screen
    this.playStudioSfx(`ult_${field}`, {
      volume: 1.0,
      pitchJitter: false,
      delaySec: 0,
    });
    // Layer B (t=0.24s): Tier-2 Skill Material — ±5–8% pitch
    this.playTier2Material(attackerChar, moveName, {
      volume: 0.9,
      delaySec: 0.24,
    });
    // Layer C (t=0.46s): Tier-1 Impact — K.O! (exact 1.00× pitch) or Crit (±5–8% pitch)
    this.playStudioSfx(isKoHit ? 'core_ko' : 'core_crit', {
      volume: 1.0,
      pitchJitter: !isKoHit,
      delaySec: 0.46,
    });
  }

  /**
   * Unified 3-Tier Combat Audio Orchestrator called on every CombatEvent in BattleScreen.
   * Preserves full polyphony so chained hits, guard breaks, combos, and Ultimates layer naturally.
   */
  playCombatAttack(
    ev: CombatEvent,
    attackerChar: CharacterDef | undefined,
    moveName: string | undefined,
    field: FieldId,
    isKoHit: boolean,
  ) {
    if (ev.kind === 'ultimate') {
      this.playTier3Ultimate(field, attackerChar, moveName, isKoHit);
      return;
    }

    if (ev.kind === 'whiff') {
      this.playTier1('core_miss', { volume: 0.88, pitchJitter: true });
      return;
    }

    if (ev.kind === 'counter') {
      this.playTier1('core_counter', { volume: 0.94, pitchJitter: true });
      this.playTier2Material(attackerChar, moveName, { delaySec: 0.06, volume: 0.82 });
      return;
    }

    if (ev.kind === 'crit') {
      this.playTier1('core_crit', { volume: 0.98, pitchJitter: true });
      this.playTier2Material(attackerChar, moveName, { delaySec: 0.05, volume: 0.86 });
      if (ev.guardBroken || ev.callouts.includes('PHA_GIAP')) {
        this.playGuardBreak(0.14, 0.84);
      }
      return;
    }

    if (ev.kind === 'heavy' || ev.kind === 'medium') {
      this.playTier1('core_heavy', {
        volume: ev.kind === 'heavy' ? 0.95 : 0.84,
        pitchJitter: true,
      });
      this.playTier2Material(attackerChar, moveName, {
        delaySec: 0.05,
        volume: ev.kind === 'heavy' ? 0.88 : 0.76,
      });
      return;
    }

    // Light attack
    this.playTier1('core_light', { volume: 0.88, pitchJitter: true });
    this.playTier2Material(attackerChar, moveName, { delaySec: 0.04, volume: 0.72 });
  }

  /** Backward-compatible Tier-1 hit trigger. */
  playHit(kind: 'light' | 'medium' | 'heavy' | 'crit' | 'counter' | 'ultimate' | 'whiff') {
    if (kind === 'whiff') return this.playTier1('core_miss');
    if (kind === 'ultimate') return this.playTier1('core_crit', { volume: 1.0 });
    if (kind === 'crit') return this.playTier1('core_crit');
    if (kind === 'counter') return this.playTier1('core_counter');
    if (kind === 'heavy' || kind === 'medium') return this.playTier1('core_heavy');
    return this.playTier1('core_light');
  }

  /** Play the Neo-Comic Pop Lobby BGM (`Comic Clash.mp3`) across menus, select screens, and waiting rooms. */
  startLobbyBGM() {
    this.playTrack('lobby', false);
  }

  /** Play the dedicated battle MP3 BGM matching the chosen knowledge field (restarts fresh per battle). */
  startBGM(field: FieldId) {
    this.playTrack(field, true);
  }

  private startProceduralBGM(field: FieldId) {
    if (this.proceduralField === field && this.bgmTimer !== null) return;
    this.stopProceduralBGM();
    this.proceduralField = field;
    this.bgmStep = 0;
    const cfg = FIELD_MAP[field].bgm;
    const stepMs = Math.round((60 / cfg.bpm / 2) * 1000);

    const tick = () => {
      if (this.isBgmMuted() || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.bgmStep++;
      const pat = [0, 2, 4, 2, 3, 4, 1, 2, 0, 4, 3, 2, 1, 0, 2, 4];
      const deg = cfg.scale[pat[step % pat.length] % cfg.scale.length];
      if (step % 2 === 0 || step % 4 === 3) {
        this.tone(midiToHz(cfg.root + 12 + deg), (stepMs / 1000) * 0.85, cfg.wave, 0.18, undefined, 0, this.bgmGain);
      }
      if (step % 4 === 0) {
        const bassDeg = step % 16 < 8 ? 0 : cfg.scale[3 % cfg.scale.length] - 12;
        this.tone(midiToHz(cfg.root - 12 + bassDeg), (stepMs / 1000) * 1.8, 'triangle', 0.34, undefined, 0, this.bgmGain);
      }
      if (step % 2 === 1) {
        this.noise(0.035, 0.04, 5500);
      }
    };

    this.bgmTimer = window.setInterval(tick, stepMs);
  }

  private stopProceduralBGM() {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.proceduralField = null;
  }

  stopBGM() {
    this.cancelFade();
    this.stopWebAudioTrack();
    this.rampWebBgmGain(0, 0.05);
    if (this.activeAudio) {
      this.activeAudio.pause();
    }
    this.activeAudio = null;
    this.activeTrack = null;
    this.desiredTrack = null;
    this.pendingGestureResume = false;
    this.stopProceduralBGM();
  }
}

export const soundEngine = new SoundEngineImpl();
