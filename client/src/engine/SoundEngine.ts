import { FIELD_MAP, type FieldId } from '@shared/fields';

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
};

const LOBBY_BGM_VOL = 0.28;
const BATTLE_BGM_VOL = 0.36;

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Hybrid studio MP3 + Web Audio API sound & music engine.
 * - Plays real MP3 tracks for Lobby & all 8 Knowledge Fields with smooth volume fading,
 *   automatic browser autoplay-unlock recovery, ducking for victory fanfares, and zero console errors.
 * - Synthesizes crisp fighting SFX via Web Audio API and keeps procedural BGM as a resilience fallback.
 */
class SoundEngineImpl {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private muted = false;
  private bgmMuted = false;
  private sfxMuted = false;
  private bgmLevel = 0.85;
  private sfxLevel = 0.9;

  // Real MP3 BGM playback state
  private audioCache = new Map<BGMTrackKey, HTMLAudioElement>();
  private activeAudio: HTMLAudioElement | null = null;
  private activeTrack: BGMTrackKey | null = null;
  private desiredTrack: BGMTrackKey | null = null;
  private pendingGestureResume = false;
  private gestureHooked = false;
  private fadeRaf: number | null = null;
  private duckTimer: number | null = null;
  private duckFactor = 1;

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

  private applyGainLevels() {
    if (this.sfxGain) {
      this.sfxGain.gain.value = this.muted || this.sfxMuted ? 0 : 0.45 * this.sfxLevel;
    }
    if (this.bgmGain) {
      this.bgmGain.gain.value = this.muted || this.bgmMuted ? 0 : 0.16 * this.bgmLevel;
    }
    if (this.activeAudio) {
      const shouldMute = this.muted || this.bgmMuted || this.bgmLevel <= 0.001;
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
  }

  private ensureGestureListener() {
    if (this.gestureHooked || typeof window === 'undefined') return;
    this.gestureHooked = true;
    const onGesture = () => {
      this.ensureCtx();
      if (this.pendingGestureResume && this.desiredTrack && !this.muted && !this.bgmMuted) {
        this.pendingGestureResume = false;
        this.tryPlayCurrentTrack();
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
  }

  private ensureCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.muted || this.sfxMuted ? 0 : 0.45 * this.sfxLevel;
      this.bgmGain.gain.value = this.muted || this.bgmMuted ? 0 : 0.16 * this.bgmLevel;
      this.sfxGain.connect(this.ctx.destination);
      this.bgmGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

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
      audio.muted = this.muted || this.bgmMuted;
      audio.addEventListener('error', () => {
        // Silently fall back to procedural Web Audio BGM for battle fields if MP3 fails to load
        if (this.desiredTrack === track && track !== 'lobby') {
          this.startProceduralBGM(track);
        }
      });
      this.audioCache.set(track, audio);
    }
    return audio;
  }

  private tryPlayCurrentTrack() {
    if (!this.desiredTrack || this.muted || this.bgmMuted) return;
    const track = this.desiredTrack;
    const audio = this.activeAudio;
    if (!audio) return;

    audio.muted = this.muted || this.bgmMuted;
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
          // Autoplay blocked until first user gesture — silently arm gesture resume (0 console errors)
          this.pendingGestureResume = true;
          this.ensureGestureListener();
        });
    } else {
      this.fadeAudioTo(audio, target, 420);
    }
  }

  private playTrack(track: BGMTrackKey, restartFromStart: boolean) {
    this.ensureGestureListener();
    this.stopProceduralBGM();

    if (this.desiredTrack === track && this.activeAudio) {
      if (restartFromStart) {
        try {
          this.activeAudio.currentTime = 0;
        } catch {
          // ignore if metadata not loaded yet
        }
      }
      if (!this.muted && !this.bgmMuted && this.activeAudio.paused) {
        this.tryPlayCurrentTrack();
      }
      return;
    }

    // Pause previous track cleanly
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
    nextAudio.muted = this.muted || this.bgmMuted;

    if (!this.muted && !this.bgmMuted) {
      this.tryPlayCurrentTrack();
    }
  }

  unlock() {
    this.ensureCtx();
    this.ensureGestureListener();
    if (this.desiredTrack && !this.muted && !this.bgmMuted) {
      this.pendingGestureResume = false;
      this.tryPlayCurrentTrack();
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

  duckBGM(durationMs = 1200) {
    if (this.duckTimer !== null) clearTimeout(this.duckTimer);
    this.duckFactor = 0.25;
    if (this.activeAudio && this.activeTrack && !this.activeAudio.paused) {
      this.fadeAudioTo(this.activeAudio, this.targetVolume(this.activeTrack), 140);
    }
    this.duckTimer = window.setTimeout(() => {
      this.duckTimer = null;
      this.duckFactor = 1;
      if (this.activeAudio && this.activeTrack && !this.activeAudio.paused) {
        this.fadeAudioTo(this.activeAudio, this.targetVolume(this.activeTrack), 450);
      }
    }, durationMs);
  }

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
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(dest || this.sfxGain || ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol = 0.25, highpass = 600, delay = 0) {
    const ctx = this.ensureCtx();
    if (!ctx || this.muted) return;
    const t = ctx.currentTime + delay;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain || ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  playClick() {
    this.tone(660, 0.055, 'triangle', 0.18, 920);
  }

  playSelect() {
    this.tone(520, 0.07, 'sine', 0.22, 780);
    this.tone(780, 0.09, 'triangle', 0.18, 1040, 0.045);
  }

  playCountdown(isFight: boolean) {
    if (isFight) {
      this.tone(220, 0.45, 'sawtooth', 0.35, 110);
      this.tone(440, 0.38, 'triangle', 0.3, 880);
      this.noise(0.28, 0.3, 400);
    } else {
      this.tone(440, 0.14, 'triangle', 0.24, 330);
    }
  }

  playHit(kind: 'light' | 'medium' | 'heavy' | 'crit' | 'counter' | 'ultimate' | 'whiff') {
    if (kind === 'whiff') {
      this.noise(0.16, 0.18, 1400);
      this.tone(360, 0.16, 'sine', 0.14, 150);
      return;
    }
    if (kind === 'ultimate') {
      this.tone(180, 0.25, 'sawtooth', 0.32, 720);
      this.tone(110, 0.55, 'sawtooth', 0.45, 38, 0.12);
      this.noise(0.45, 0.45, 300, 0.12);
      this.tone(880, 0.32, 'square', 0.24, 220, 0.15);
      return;
    }
    if (kind === 'crit') {
      this.tone(140, 0.28, 'sawtooth', 0.42, 42);
      this.tone(1200, 0.18, 'square', 0.25, 420);
      this.noise(0.22, 0.38, 700);
      return;
    }
    if (kind === 'counter') {
      this.tone(920, 0.14, 'square', 0.25, 1380);
      this.tone(180, 0.22, 'sawtooth', 0.32, 65, 0.06);
      this.noise(0.18, 0.3, 900, 0.05);
      return;
    }
    const power = kind === 'heavy' ? 1.15 : kind === 'medium' ? 0.95 : 0.78;
    this.tone(160 * power, 0.18, 'sawtooth', 0.32 * power, 50);
    this.noise(0.13, 0.26 * power, 800);
  }

  playKO() {
    this.tone(150, 0.65, 'sawtooth', 0.45, 32);
    this.noise(0.42, 0.4, 250);
    this.tone(330, 0.3, 'triangle', 0.22, 165, 0.12);
  }

  playVictory(won: boolean) {
    this.duckBGM(1250);
    const notes = won ? [523, 659, 784, 1046] : [392, 349, 311, 261];
    notes.forEach((n, i) => this.tone(n, 0.24, 'triangle', 0.24, n, i * 0.12));
  }

  playCoin() {
    this.tone(988, 0.08, 'sine', 0.24, 988);
    this.tone(1318, 0.18, 'sine', 0.26, 1318, 0.07);
  }

  playLevelUp() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.25, f, i * 0.08));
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
      if (this.muted || this.bgmMuted || !this.ctx || this.ctx.state !== 'running') return;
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
