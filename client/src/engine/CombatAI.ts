import type { CombatEvent, Side } from '@shared/combat';

export const STAGE_W = 2280;
export const STAGE_H = 1080;
/**
 * Fighters stand grounded right on the bottom arena floor (Y = 1016 out of 1080).
 * During Quiz Active, the question overlay intentionally overlaps over the fighters for full puzzle focus,
 * then slides completely away during Action Showcase to reveal the full grounded combat exchange.
 */
export const GROUND_Y = 1016;

export type AnimState =
  | 'idle'
  | 'advance'
  | 'retreat'
  | 'feint'
  | 'clash'
  | 'guard'
  | 'attack'
  | 'ultimate'
  | 'whiff'
  | 'hit'
  | 'ko'
  | 'victory';

export interface FighterVisual {
  side: Side;
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  facing: 1 | -1; // 1 faces right (P1), -1 faces left (P2)
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  state: AnimState;
  stateTimer: number;
  stateDuration: number;
  hitFlash: number; // 0..1 white flash
  auraIntensity: number; // 0..1 rage aura
  rageRatio: number; // 0..1
  breathPhase: number;
  guardGlow: number;
  afterImageCd: number;
}

export interface AfterImage {
  side: Side;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  tint: number;
}

export interface ActiveVfx {
  id: number;
  textureUrl: string;
  x: number;
  y: number;
  vx: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  alpha: number;
  life: number;
  maxLife: number;
  style: 'slash' | 'beam' | 'ultimate';
  tint: number;
}

export interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: number;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: number;
  alpha: number;
  lineWidth: number;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  targetZoom: number;
  shakeTime: number;
  shakePower: number;
  shakeX: number;
  shakeY: number;
  darkness: number; // dramatic ultimate vignette 0..0.75
  flashAlpha: number;
  flashColor: number;
}

/**
 * Autonomous 2D side-view fighting AI & animation choreographer.
 * Runs at 60-120 FPS inside the PixiJS ticker:
 *  - During Quiz Active: autonomous spacing, feints, neutral guard clashes so fighters feel alive.
 *  - During Action Showcase: executes CombatEvents with dash lunges, after-images, real VFX sprites,
 *    hit-stop freeze frames, screen shake, and dramatic camera zoom.
 */
export class CombatAIController {
  public p1: FighterVisual;
  public p2: FighterVisual;
  public camera: CameraState;
  public afterImages: AfterImage[] = [];
  public vfxList: ActiveVfx[] = [];
  public particles: SparkParticle[] = [];
  public shockwaves: ShockwaveRing[] = [];

  private hitStopTimer = 0;
  private neutralAiTimer = 0.6;
  private showcaseMode = false;
  private vfxSeq = 1;
  private accentHex = 0x38bdf8;
  private p1Vfx: string[] = [];
  private p2Vfx: string[] = [];
  public onNeutralGuard?: () => void;

  constructor() {
    this.p1 = this.createVisual('p1', 730);
    this.p2 = this.createVisual('p2', 1550);
    this.camera = {
      x: STAGE_W / 2,
      y: STAGE_H / 2,
      zoom: 1,
      targetZoom: 1,
      shakeTime: 0,
      shakePower: 0,
      shakeX: 0,
      shakeY: 0,
      darkness: 0,
      flashAlpha: 0,
      flashColor: 0xffffff,
    };
  }

  private createVisual(side: Side, homeX: number): FighterVisual {
    return {
      side,
      x: homeX,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      homeX,
      facing: side === 'p1' ? 1 : -1,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      alpha: 1,
      state: 'idle',
      stateTimer: 0,
      stateDuration: 1,
      hitFlash: 0,
      auraIntensity: 0,
      rageRatio: 0,
      breathPhase: side === 'p1' ? 0 : Math.PI,
      guardGlow: 0,
      afterImageCd: 0,
    };
  }

  configure(accentColor: string, p1Vfx: string[], p2Vfx: string[]) {
    this.accentHex = parseInt(accentColor.replace('#', ''), 16) || 0x38bdf8;
    this.p1Vfx = p1Vfx;
    this.p2Vfx = p2Vfx;
  }

  resetRound() {
    this.p1 = this.createVisual('p1', 730);
    this.p2 = this.createVisual('p2', 1550);
    this.afterImages = [];
    this.vfxList = [];
    this.shockwaves = [];
    this.hitStopTimer = 0;
    this.showcaseMode = false;
    this.camera.targetZoom = 1;
    this.camera.darkness = 0;
    this.camera.shakeTime = 0;
  }

  setRage(p1Rage: number, p2Rage: number) {
    this.p1.rageRatio = Math.max(0, Math.min(1, p1Rage / 100));
    this.p2.rageRatio = Math.max(0, Math.min(1, p2Rage / 100));
  }

  setShowcase(active: boolean) {
    this.showcaseMode = active;
    if (!active) {
      this.camera.targetZoom = 1;
    }
  }

  /** Execute a combat event from resolveTurn() with full fighting-game juice. */
  triggerCombatEvent(ev: CombatEvent, defenderKo: boolean) {
    const atk = ev.attacker === 'p1' ? this.p1 : this.p2;
    const def = ev.defender === 'p1' ? this.p1 : this.p2;
    const dir = atk.facing;

    if (ev.kind === 'whiff') {
      atk.state = 'whiff';
      atk.stateTimer = 0;
      atk.stateDuration = 0.45;
      atk.vx = dir * 560;
      atk.vy = -120;
      this.spawnSparks(atk.x + dir * 90, GROUND_Y - 190, 8, 0x94a3b8);
      return;
    }

    const isUlt = ev.kind === 'ultimate';
    const isCrit = ev.kind === 'crit';

    // Attacker dash lunge toward opponent
    const clashX = (atk.x + def.x) / 2;
    atk.state = isUlt ? 'ultimate' : 'attack';
    atk.stateTimer = 0;
    atk.stateDuration = isUlt ? 0.95 : 0.62;

    if (isUlt) {
      atk.x = atk.side === 'p1' ? 620 : 1660;
      atk.vx = dir * 420;
      this.camera.darkness = 0.68;
      this.camera.targetZoom = 1.09;
    } else {
      const targetX = def.x - dir * 195;
      atk.vx = (targetX - atk.x) * 4.4;
      atk.vy = isCrit || ev.kind === 'heavy' ? -290 : -140;
      this.camera.darkness = Math.max(this.camera.darkness, isCrit ? 0.36 : 0.24);
      this.camera.targetZoom = isCrit ? 1.07 : 1.04;
    }

    // Spawn after-image burst immediately
    for (let i = 0; i < (isUlt ? 5 : 3); i++) {
      this.afterImages.push({
        side: atk.side,
        x: atk.x - dir * i * 42,
        y: atk.y,
        scaleX: 1.06,
        scaleY: 0.94,
        rotation: dir * 0.12,
        alpha: 0.55 - i * 0.1,
        tint: isUlt ? 0xfacc15 : this.accentHex,
      });
    }

    // Hit-stop + screen shake + lighting flash
    this.hitStopTimer = ev.hitStopMs / 1000;
    this.camera.shakeTime = isUlt ? 0.48 : isCrit ? 0.32 : 0.2;
    this.camera.shakePower = ev.shakeIntensity * (isUlt ? 34 : 24);
    this.camera.flashAlpha = isUlt ? 0.52 : isCrit ? 0.34 : 0.16;
    this.camera.flashColor = isUlt ? 0xfef08a : isCrit ? 0xfde047 : 0xffffff;

    // Defender recoil / KO
    def.state = defenderKo ? 'ko' : 'hit';
    def.stateTimer = 0;
    def.stateDuration = defenderKo ? 2.5 : isUlt ? 0.85 : 0.52;
    def.hitFlash = 1.0;
    def.vx = dir * (defenderKo ? 920 : isUlt ? 760 : isCrit ? 620 : 420);
    def.vy = defenderKo ? -540 : isUlt ? -360 : -220;
    if (defenderKo) {
      atk.state = 'victory';
      atk.stateDuration = 2.5;
    }

    // Spawn fighter-exact visually audited Drive VFX texture:
    // - Dedicated [basic_XX, ult_XX] pairs (e.g. Math 15 fighters): basic_XX for all normal/hard/crit/counter hits, ult_XX exclusively for Tuyệt Chiêu!
    // - Standard [slash, beam] pairs (other 12 fields): slash for basic hits, beam for hard/PERFECT/ultimate.
    const pool = atk.side === 'p1' ? this.p1Vfx : this.p2Vfx;
    const slashUrl = pool[0] || '';
    const beamUrl = pool[1] || pool[0] || '';
    const isDedicatedUltPair = beamUrl.includes('/ult_');
    const useBeam = isDedicatedUltPair
      ? isUlt
      : ev.vfxStyle === 'beam' || ev.vfxStyle === 'ultimate';
    const texUrl = useBeam ? beamUrl : slashUrl;

    if (texUrl) {
      const isDedicatedUlt = isDedicatedUltPair && isUlt;
      this.vfxList.push({
        id: this.vfxSeq++,
        textureUrl: texUrl,
        x: isDedicatedUlt ? clashX + dir * 30 : useBeam ? clashX + dir * 40 : def.x - dir * 75,
        y: isDedicatedUlt ? GROUND_Y - 305 : GROUND_Y - 265,
        vx: isDedicatedUlt ? dir * 240 : useBeam ? dir * 460 : ev.vfxStyle === 'beam' ? dir * 360 : dir * 150,
        scaleX: dir * (isDedicatedUlt ? 1.48 : isUlt ? 1.82 : useBeam ? 1.48 : isCrit ? 1.45 : ev.vfxStyle === 'beam' ? 1.42 : 1.32),
        scaleY: isDedicatedUlt ? 1.46 : isUlt ? 1.72 : useBeam ? 1.42 : isCrit ? 1.4 : ev.vfxStyle === 'beam' ? 1.38 : 1.28,
        rotation: useBeam || ev.vfxStyle === 'beam' ? 0 : (Math.random() - 0.5) * 0.14,
        alpha: 1,
        life: 0,
        maxLife: isDedicatedUlt ? 1.18 : isUlt ? 1.08 : isCrit ? 0.78 : 0.68,
        style: ev.vfxStyle,
        tint: 0xffffff,
      });
    }

    // Impact shockwave rings + spark explosion
    const impactX = useBeam ? def.x - dir * 40 : clashX + dir * 60;
    const impactY = GROUND_Y - 260;
    this.shockwaves.push({
      x: impactX,
      y: impactY,
      radius: 26,
      maxRadius: isUlt ? 420 : isCrit ? 290 : 195,
      color: isUlt ? 0xfacc15 : isCrit ? 0xfb923c : this.accentHex,
      alpha: 0.95,
      lineWidth: isUlt ? 14 : 9,
    });
    if (ev.guardBroken) {
      this.shockwaves.push({
        x: def.x,
        y: GROUND_Y - 260,
        radius: 40,
        maxRadius: 260,
        color: 0x38bdf8,
        alpha: 0.9,
        lineWidth: 6,
      });
    }
    this.spawnSparks(
      impactX,
      impactY,
      isUlt ? 46 : isCrit ? 32 : 18,
      isUlt ? 0xfef08a : isCrit ? 0xf97316 : this.accentHex,
    );
  }

  private spawnSparks(x: number, y: number, count: number, color: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 220 + Math.random() * 880;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 160,
        size: 5 + Math.random() * 9,
        color: i % 3 === 0 ? 0xffffff : color,
        alpha: 1,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.36,
        gravity: 980,
      });
    }
  }

  /** Step simulation by dt seconds (clamped for tab-switch safety). */
  update(dtRaw: number) {
    const dt = Math.min(0.05, Math.max(0.001, dtRaw));

    // Camera shake & flash keep decaying even during hit-stop for punchy feel
    if (this.camera.shakeTime > 0) {
      this.camera.shakeTime = Math.max(0, this.camera.shakeTime - dt);
      const decay = this.camera.shakeTime > 0 ? this.camera.shakePower * Math.min(1, this.camera.shakeTime * 4) : 0;
      this.camera.shakeX = (Math.random() - 0.5) * 2 * decay;
      this.camera.shakeY = (Math.random() - 0.5) * 2 * decay;
    } else {
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
    this.camera.flashAlpha = Math.max(0, this.camera.flashAlpha - dt * 2.8);
    this.camera.darkness = Math.max(0, this.camera.darkness - dt * 0.9);
    this.camera.zoom += (this.camera.targetZoom - this.camera.zoom) * Math.min(1, dt * 8);

    // Hit-stop freeze frame
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    // Autonomous AI neutral footsies when not in showcase / KO
    if (!this.showcaseMode && this.p1.state !== 'ko' && this.p2.state !== 'ko') {
      this.updateNeutralAI(dt);
    }

    this.updateFighter(this.p1, dt);
    this.updateFighter(this.p2, dt);

    // Keep fighters inside arena safe horizontal margins and prevent overlapping
    const minX = 330;
    const maxX = STAGE_W - 330;
    this.p1.x = Math.max(minX, Math.min(maxX - 180, this.p1.x));
    this.p2.x = Math.max(minX + 180, Math.min(maxX, this.p2.x));
    if (this.p2.x - this.p1.x < 210) {
      const mid = (this.p1.x + this.p2.x) / 2;
      this.p1.x = mid - 105;
      this.p2.x = mid + 105;
    }

    // Camera smoothly tracks fighter midpoint for subtle parallax depth
    const midX = (this.p1.x + this.p2.x) / 2;
    const targetCamX = STAGE_W / 2 + (midX - STAGE_W / 2) * 0.35;
    this.camera.x += (targetCamX - this.camera.x) * Math.min(1, dt * 5);

    // Update after-images
    for (let i = this.afterImages.length - 1; i >= 0; i--) {
      const a = this.afterImages[i];
      a.alpha -= dt * 2.4;
      if (a.alpha <= 0) this.afterImages.splice(i, 1);
    }

    // Update VFX sprites: fast 8% snap-in, hold full vivid opacity through 72%, smooth fade-out
    for (let i = this.vfxList.length - 1; i >= 0; i--) {
      const v = this.vfxList[i];
      v.life += dt;
      v.x += v.vx * dt;
      const t = v.life / v.maxLife;
      v.alpha = t < 0.08 ? t / 0.08 : t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);
      if (v.life >= v.maxLife) this.vfxList.splice(i, 1);
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.radius += (s.maxRadius - s.radius) * Math.min(1, dt * 11);
      s.alpha -= dt * 2.5;
      if (s.alpha <= 0) this.shockwaves.splice(i, 1);
    }
  }

  private updateNeutralAI(dt: number) {
    this.neutralAiTimer -= dt;
    if (this.neutralAiTimer > 0) return;
    this.neutralAiTimer = 0.65 + Math.random() * 0.65;

    const dist = this.p2.x - this.p1.x;
    const roll = Math.random();

    if (dist > 640 || roll < 0.34) {
      // Both step in to pressure
      this.setNeutralState(this.p1, 'advance', 0.45, 290);
      this.setNeutralState(this.p2, 'advance', 0.45, -290);
    } else if (dist < 380 && roll < 0.66) {
      // Quick neutral clash & guard parry!
      this.setNeutralState(this.p1, 'clash', 0.36, 220);
      this.setNeutralState(this.p2, 'guard', 0.36, -90);
      this.p2.guardGlow = 1;
      const cx = (this.p1.x + this.p2.x) / 2;
      this.spawnSparks(cx, GROUND_Y - 215, 7, 0xfef08a);
      this.onNeutralGuard?.();
    } else if (roll < 0.84) {
      // Backstep spacing reset
      this.setNeutralState(this.p1, 'retreat', 0.42, -260);
      this.setNeutralState(this.p2, 'retreat', 0.42, 260);
    } else {
      // Feint hop
      this.setNeutralState(this.p1, 'feint', 0.38, 120);
      this.p1.vy = -190;
      this.setNeutralState(this.p2, 'feint', 0.38, -120);
      this.p2.vy = -170;
    }
  }

  private setNeutralState(f: FighterVisual, state: AnimState, dur: number, vx: number) {
    if (f.state === 'hit' || f.state === 'attack' || f.state === 'ultimate' || f.state === 'ko' || f.state === 'victory') {
      return;
    }
    f.state = state;
    f.stateTimer = 0;
    f.stateDuration = dur;
    f.vx = vx;
  }

  private updateFighter(f: FighterVisual, dt: number) {
    f.stateTimer += dt;
    f.breathPhase += dt * 4.4;
    f.hitFlash = Math.max(0, f.hitFlash - dt * 4.5);
    f.guardGlow = Math.max(0, f.guardGlow - dt * 3.2);
    f.auraIntensity += (f.rageRatio - f.auraIntensity) * Math.min(1, dt * 6);

    // Physics integration
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.y < GROUND_Y) {
      f.vy += 1750 * dt;
    } else {
      f.y = GROUND_Y;
      f.vy = 0;
    }
    // Friction
    f.vx *= Math.pow(0.06, dt);

    // Spawn running after-images during fast attacks
    if (f.state === 'attack' || f.state === 'ultimate') {
      f.afterImageCd -= dt;
      if (f.afterImageCd <= 0 && Math.abs(f.vx) > 120) {
        f.afterImageCd = 0.055;
        this.afterImages.push({
          side: f.side,
          x: f.x,
          y: f.y,
          scaleX: f.scaleX,
          scaleY: f.scaleY,
          rotation: f.rotation,
          alpha: 0.42,
          tint: f.state === 'ultimate' ? 0xfacc15 : this.accentHex,
        });
      }
    }

    // Procedural bone / squash-and-stretch animation
    const breath = Math.sin(f.breathPhase);
    let tx = 1;
    let ty = 1;
    let trot = 0;

    switch (f.state) {
      case 'idle': {
        tx = 1 + breath * 0.022;
        ty = 1 - breath * 0.025;
        trot = breath * 0.015;
        // Gently gravitate near home spacing
        const drift = (f.homeX - f.x) * 0.9;
        f.x += drift * dt;
        break;
      }
      case 'advance':
        tx = 1.05;
        ty = 0.95;
        trot = f.facing * 0.09;
        break;
      case 'retreat':
        tx = 0.96;
        ty = 1.03;
        trot = -f.facing * 0.07;
        break;
      case 'feint':
        tx = 0.94;
        ty = 1.08;
        trot = f.facing * 0.06;
        break;
      case 'clash':
        tx = 1.12;
        ty = 0.92;
        trot = f.facing * 0.14;
        break;
      case 'guard':
        tx = 0.92;
        ty = 0.96;
        trot = -f.facing * 0.08;
        break;
      case 'attack':
        tx = 1.18;
        ty = 0.89;
        trot = f.facing * 0.17;
        break;
      case 'ultimate':
        tx = 1.24 + Math.sin(f.stateTimer * 35) * 0.04;
        ty = 0.96;
        trot = f.facing * 0.12;
        break;
      case 'whiff':
        tx = 1.1;
        ty = 0.92;
        trot = f.facing * 0.22;
        break;
      case 'hit':
        tx = 0.88;
        ty = 1.1;
        trot = -f.facing * 0.24;
        break;
      case 'ko':
        tx = 0.95;
        ty = 0.92;
        trot = -f.facing * 1.25;
        break;
      case 'victory':
        tx = 1.04;
        ty = 1.04 + Math.abs(Math.sin(f.breathPhase * 1.5)) * 0.05;
        trot = 0;
        break;
    }

    const lerp = Math.min(1, dt * 16);
    f.scaleX += (tx - f.scaleX) * lerp;
    f.scaleY += (ty - f.scaleY) * lerp;
    f.rotation += (trot - f.rotation) * lerp;

    if (f.state !== 'idle' && f.state !== 'ko' && f.state !== 'victory' && f.stateTimer >= f.stateDuration) {
      f.state = 'idle';
      f.stateTimer = 0;
    }
  }
}
