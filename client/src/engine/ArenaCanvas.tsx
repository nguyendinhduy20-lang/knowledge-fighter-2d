import React, { useEffect, useRef } from 'react';
import { Application, Assets, ColorMatrixFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { ArenaDef, CharacterDef } from '@shared/types';
import { clampCanvasDimensions, getSafeCanvasDpr } from '../services/iosSafari';
import { CombatAIController, GROUND_Y, STAGE_H, STAGE_W } from './CombatAI';
import { HD_BG_VER, resolveBgAssetUrl, toLocalBgAssetFallback } from '../services/bgAssetUrl';

interface ArenaCanvasProps {
  arena: ArenaDef;
  p1Char: CharacterDef;
  p2Char: CharacterDef;
  accentColor: string;
  controller: CombatAIController;
  dimForQuiz: boolean;
}

const FIGHTER_DISPLAY_H = 490;

const ARENA_ASSET_VER = HD_BG_VER;

function toPublicPath(p: string, bust = false) {
  const base = p.startsWith('/') ? p : `/${p}`;
  if (!bust || base.includes('?')) return base;
  return `${base}?${ARENA_ASSET_VER}`;
}

export const ArenaCanvas: React.FC<ArenaCanvasProps> = ({
  arena,
  p1Char,
  p2Char,
  accentColor,
  controller,
  dimForQuiz,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const dimRef = useRef(dimForQuiz);
  dimRef.current = dimForQuiz;

  useEffect(() => {
    controller.configure(accentColor, p1Char.vfx, p2Char.vfx);
  }, [accentColor, p1Char, p2Char, controller]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let destroyed = false;
    let resizeObs: ResizeObserver | null = null;
    let onWinResize: (() => void) | null = null;
    let webglCanvas: HTMLCanvasElement | null = null;
    let onContextLost: ((e: Event) => void) | null = null;
    let onContextRestored: (() => void) | null = null;
    const app = new Application();
    const vfxTexMap = new Map<string, Texture>();

    const computePhysicalSize = () => {
      const rect = host.getBoundingClientRect();
      const dpr = getSafeCanvasDpr();
      const cssW = rect.width > 4 ? rect.width : STAGE_W;
      const cssH = rect.height > 4 ? rect.height : STAGE_H;
      const clamped = clampCanvasDimensions(Math.max(320, cssW * dpr), Math.max(152, cssH * dpr));
      return {
        physW: clamped.width,
        physH: clamped.height,
      };
    };

    (async () => {
      const { physW: initW, physH: initH } = computePhysicalSize();
      await app.init({
        width: initW,
        height: initH,
        backgroundColor: 0x080c18,
        antialias: true,
        powerPreference: 'high-performance',
        resolution: 1,
        autoDensity: false,
      });

      if (destroyed) {
        app.destroy(true);
        return;
      }

      const canvas = app.canvas;
      webglCanvas = canvas;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      host.innerHTML = '';
      host.appendChild(canvas);

      // Keep WebGL backing store 1:1 with exact physical display pixels on desktop, Android & iOS Safari
      const syncViewport = () => {
        if (destroyed) return;
        const { physW, physH } = computePhysicalSize();
        if (app.renderer.width !== physW || app.renderer.height !== physH) {
          app.renderer.resize(physW, physH);
        }
        app.stage.scale.set(physW / STAGE_W, physH / STAGE_H);
      };
      syncViewport();

      onContextLost = (e: Event) => {
        e.preventDefault();
      };
      onContextRestored = () => {
        syncViewport();
      };
      canvas.addEventListener('webglcontextlost', onContextLost, false);
      canvas.addEventListener('webglcontextrestored', onContextRestored, false);

      resizeObs = new ResizeObserver(syncViewport);
      resizeObs.observe(host);
      onWinResize = syncViewport;
      window.addEventListener('resize', syncViewport, { passive: true });
      window.addEventListener('orientationchange', syncViewport, { passive: true });
      window.visualViewport?.addEventListener('resize', syncViewport, { passive: true });

      // Load textures with WebGL2 mipmaps + anisotropic filtering so downscaled arenas & fighters stay razor-sharp on PC web!
      const loadCrispTex = (url: string, fallback: Texture, bust = false, useBgCdn = false) => {
        const resolved = useBgCdn ? resolveBgAssetUrl(url, bust) : toPublicPath(url, bust);
        const texData = { autoGenerateMipmaps: true, scaleMode: 'linear' as const, maxAnisotropy: 8 };
        return Assets.load<Texture>({ src: resolved, data: texData }).catch(() => {
          const localFallback = toLocalBgAssetFallback(resolved);
          if (localFallback) {
            return Assets.load<Texture>({ src: localFallback, data: texData }).catch(() => fallback);
          }
          return fallback;
        });
      };

      const vfxUrls = Array.from(new Set([...p1Char.vfx, ...p2Char.vfx].filter(Boolean)));
      const [bgTex, p1Tex, p2Tex, ...loadedVfx] = await Promise.all([
        loadCrispTex(arena.image, Texture.WHITE, true, true),
        loadCrispTex(p1Char.image, Texture.WHITE, true),
        loadCrispTex(p2Char.image, Texture.WHITE, true),
        ...vfxUrls.map((u) => loadCrispTex(u, Texture.EMPTY, false)),
      ]);

      if (destroyed) {
        app.destroy(true);
        return;
      }

      for (const tex of [bgTex, p1Tex, p2Tex, ...loadedVfx]) {
        if (tex && tex.source && tex !== Texture.WHITE && tex !== Texture.EMPTY) {
          tex.source.autoGenerateMipmaps = true;
          tex.source.style.scaleMode = 'linear';
          tex.source.style.maxAnisotropy = 8;
          tex.source.style.update();
        }
      }

      vfxUrls.forEach((u, i) => {
        if (loadedVfx[i]) vfxTexMap.set(u, loadedVfx[i]);
      });

      const world = new Container();
      world.pivot.set(STAGE_W / 2, STAGE_H / 2);
      world.position.set(STAGE_W / 2, STAGE_H / 2);
      app.stage.addChild(world);

      // Background with tight 4.5% bleed (enough for parallax & shake while eliminating unnecessary upscaling blur!)
      const bgSprite = new Sprite(bgTex);
      bgSprite.anchor.set(0.5);
      const scaleCover = Math.max((STAGE_W * 1.045) / Math.max(1, bgTex.width), (STAGE_H * 1.045) / Math.max(1, bgTex.height));
      bgSprite.scale.set(scaleCover);
      bgSprite.position.set(STAGE_W / 2, STAGE_H / 2);
      world.addChild(bgSprite);

      // Subtle atmospheric gradient band along ground & top HUD contrast
      const atmosphere = new Graphics();
      atmosphere.rect(0, 0, STAGE_W, 180).fill({ color: 0x050812, alpha: 0.42 });
      atmosphere.rect(0, GROUND_Y - 10, STAGE_W, STAGE_H - GROUND_Y + 30).fill({ color: 0x050812, alpha: 0.36 });
      world.addChild(atmosphere);

      // Ambient drifting particles (field accent embers / petals)
      const accentInt = parseInt(accentColor.replace('#', ''), 16) || 0x38bdf8;
      const ambientDots = Array.from({ length: 28 }, () => ({
        x: Math.random() * STAGE_W,
        y: Math.random() * STAGE_H,
        vx: -18 + Math.random() * 36,
        vy: -28 - Math.random() * 44,
        r: 2 + Math.random() * 4.5,
        a: 0.18 + Math.random() * 0.45,
      }));
      const ambientGfx = new Graphics();
      world.addChild(ambientGfx);

      // Dynamic ultimate darkness vignette layer (sits behind fighters)
      const darkOverlay = new Graphics();
      world.addChild(darkOverlay);

      // Ground shadows & rage auras
      const shadowGfx = new Graphics();
      world.addChild(shadowGfx);

      // After-image container
      const afterContainer = new Container();
      world.addChild(afterContainer);
      const afterPool: Sprite[] = Array.from({ length: 16 }, () => {
        const s = new Sprite(Texture.EMPTY);
        s.anchor.set(0.5, 1);
        s.visible = false;
        afterContainer.addChild(s);
        return s;
      });

      // Fighter sprites
      const makeFighterSprite = (tex: Texture) => {
        const s = new Sprite(tex);
        s.anchor.set(0.5, 1);
        const baseScale = FIGHTER_DISPLAY_H / Math.max(1, tex.height);
        return { sprite: s, baseScale };
      };
      const p1Obj = makeFighterSprite(p1Tex);
      const p2Obj = makeFighterSprite(p2Tex);
      world.addChild(p1Obj.sprite, p2Obj.sprite);

      // Crisp 3-layer VFX sprite pools:
      // 1) Dark contrast shadow halo behind VFX so colours pop sharply on bright daytime arenas
      // 2) Primary vivid sprite in 'normal' blendMode with saturation/contrast boost (keeps bold outlines!)
      // 3) Subtle additive energy bloom sheen on top
      const vfxShadowContainer = new Container();
      const vfxMainContainer = new Container();
      const vfxGlowContainer = new Container();
      const vividFilter = new ColorMatrixFilter();
      vividFilter.saturate(0.32, false);
      vividFilter.contrast(0.14, true);
      vfxMainContainer.filters = [vividFilter];
      world.addChild(vfxShadowContainer, vfxMainContainer, vfxGlowContainer);

      const VFX_POOL_SIZE = 10;
      const vfxShadowPool: Sprite[] = Array.from({ length: VFX_POOL_SIZE }, () => {
        const s = new Sprite(Texture.EMPTY);
        s.anchor.set(0.5);
        s.blendMode = 'normal';
        s.tint = 0x040712;
        s.visible = false;
        vfxShadowContainer.addChild(s);
        return s;
      });
      const vfxPool: Sprite[] = Array.from({ length: VFX_POOL_SIZE }, () => {
        const s = new Sprite(Texture.EMPTY);
        s.anchor.set(0.5);
        s.blendMode = 'normal';
        s.visible = false;
        vfxMainContainer.addChild(s);
        return s;
      });
      const vfxGlowPool: Sprite[] = Array.from({ length: VFX_POOL_SIZE }, () => {
        const s = new Sprite(Texture.EMPTY);
        s.anchor.set(0.5);
        s.blendMode = 'add';
        s.visible = false;
        vfxGlowContainer.addChild(s);
        return s;
      });

      // Combat particles & shockwaves
      const fxGfx = new Graphics();
      world.addChild(fxGfx);

      // Subtle Quiz-Active dim layer (~16% dark veil so Vietnamese text pops with max legibility)
      const quizDim = new Graphics();
      quizDim.rect(0, 0, STAGE_W, STAGE_H).fill({ color: 0x050914, alpha: 1 });
      quizDim.alpha = 0;
      app.stage.addChild(quizDim);

      // Impact screen flash layer
      const flashGfx = new Graphics();
      app.stage.addChild(flashGfx);

      let elapsed = 0;

      app.ticker.add((ticker) => {
        const dt = ticker.deltaMS / 1000;
        elapsed += dt;
        controller.update(dt);

        const cam = controller.camera;
        world.scale.set(cam.zoom);
        world.position.set(
          STAGE_W / 2 - (cam.x - STAGE_W / 2) + cam.shakeX,
          STAGE_H / 2 + cam.shakeY,
        );
        // Parallax shift on background (moves slower than foreground fighters)
        bgSprite.position.set(STAGE_W / 2 + (cam.x - STAGE_W / 2) * 0.42, STAGE_H / 2);

        // Ambient particles
        ambientGfx.clear();
        for (const d of ambientDots) {
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          if (d.y < -20) {
            d.y = STAGE_H + 10;
            d.x = Math.random() * STAGE_W;
          }
          if (d.x < -20) d.x = STAGE_W + 20;
          if (d.x > STAGE_W + 20) d.x = -20;
          ambientGfx.circle(d.x, d.y, d.r).fill({ color: accentInt, alpha: d.a });
        }

        // Ultimate darkness vignette
        darkOverlay.clear();
        if (cam.darkness > 0.01) {
          darkOverlay.rect(-200, -200, STAGE_W + 400, STAGE_H + 400).fill({ color: 0x02040a, alpha: cam.darkness });
        }

        // Ground shadows & rage auras
        shadowGfx.clear();
        for (const f of [controller.p1, controller.p2]) {
          const lift = Math.max(0, GROUND_Y - f.y);
          const sr = Math.max(0.55, 1 - lift / 550);
          shadowGfx
            .ellipse(f.x, GROUND_Y + 8, 132 * sr, 28 * sr)
            .fill({ color: 0x000000, alpha: 0.52 * sr });

          if (f.auraIntensity > 0.25) {
            const pulse = 0.88 + Math.sin(elapsed * 10) * 0.12;
            const auraCol = f.rageRatio >= 0.99 ? 0xfacc15 : f.side === 'p1' ? accentInt : 0xf43f5e;
            shadowGfx
              .ellipse(f.x, GROUND_Y + 4, 152 * pulse, 36 * pulse)
              .stroke({ width: 5, color: auraCol, alpha: f.auraIntensity * 0.72 });
            if (f.rageRatio >= 0.99) {
              shadowGfx
                .ellipse(f.x, f.y - 245, 138 * pulse, 245 * pulse)
                .fill({ color: 0xfacc15, alpha: 0.14 });
            }
          }

          if (f.guardGlow > 0.05) {
            shadowGfx
              .ellipse(f.x + f.facing * 90, f.y - 255, 42, 165)
              .stroke({ width: 6, color: 0x38bdf8, alpha: f.guardGlow * 0.85 });
          }
        }

        // Update fighters
        const syncFighter = (
          obj: { sprite: Sprite; baseScale: number },
          f: typeof controller.p1,
        ) => {
          obj.sprite.position.set(f.x, f.y);
          // Drive sprites natively face RIGHT, so P1 faces +1 and P2 flips -1
          obj.sprite.scale.set(f.facing * obj.baseScale * f.scaleX, obj.baseScale * f.scaleY);
          obj.sprite.rotation = f.rotation;
          obj.sprite.alpha = f.alpha;
          obj.sprite.tint = f.hitFlash > 0.22 ? 0xffc4c4 : 0xffffff;
        };
        syncFighter(p1Obj, controller.p1);
        syncFighter(p2Obj, controller.p2);

        // After-images
        for (let i = 0; i < afterPool.length; i++) {
          const sp = afterPool[i];
          const src = controller.afterImages[i];
          if (!src) {
            sp.visible = false;
            continue;
          }
          const ref = src.side === 'p1' ? p1Obj : p2Obj;
          sp.texture = ref.sprite.texture;
          sp.visible = true;
          sp.position.set(src.x, src.y);
          sp.scale.set((src.side === 'p1' ? 1 : -1) * ref.baseScale * src.scaleX, ref.baseScale * src.scaleY);
          sp.rotation = src.rotation;
          sp.alpha = src.alpha;
          sp.tint = src.tint;
        }

        // 3-layer vivid VFX sprites (shadow separation + full-colour main + soft additive glow)
        for (let i = 0; i < vfxPool.length; i++) {
          const sh = vfxShadowPool[i];
          const sp = vfxPool[i];
          const gl = vfxGlowPool[i];
          const v = controller.vfxList[i];
          if (!v) {
            sh.visible = false;
            sp.visible = false;
            gl.visible = false;
            continue;
          }
          const tex = vfxTexMap.get(v.textureUrl);
          if (!tex) {
            sh.visible = false;
            sp.visible = false;
            gl.visible = false;
            continue;
          }
          sh.texture = tex;
          sh.visible = true;
          sh.position.set(v.x + 8, v.y + 10);
          sh.scale.set(v.scaleX * 1.04, v.scaleY * 1.04);
          sh.rotation = v.rotation;
          sh.alpha = v.alpha * 0.5;

          sp.texture = tex;
          sp.visible = true;
          sp.position.set(v.x, v.y);
          sp.scale.set(v.scaleX, v.scaleY);
          sp.rotation = v.rotation;
          sp.alpha = v.alpha;
          sp.tint = v.tint;

          gl.texture = tex;
          gl.visible = true;
          gl.position.set(v.x, v.y);
          gl.scale.set(v.scaleX * 1.07, v.scaleY * 1.07);
          gl.rotation = v.rotation;
          gl.alpha = v.alpha * (v.style === 'ultimate' ? 0.36 : 0.24);
          gl.tint = v.tint;
        }

        // Shockwaves & sparks
        fxGfx.clear();
        for (const s of controller.shockwaves) {
          fxGfx.circle(s.x, s.y, s.radius).stroke({ width: s.lineWidth, color: s.color, alpha: s.alpha });
        }
        for (const p of controller.particles) {
          fxGfx.circle(p.x, p.y, p.size).fill({ color: p.color, alpha: p.alpha });
        }

        // Smooth Quiz Active dim (~17% when quiz active, 0% during Action Showcase)
        const targetDim = dimRef.current ? 0.17 : 0;
        quizDim.alpha += (targetDim - quizDim.alpha) * Math.min(1, dt * 10);

        // Screen flash
        flashGfx.clear();
        if (cam.flashAlpha > 0.01) {
          flashGfx.rect(0, 0, STAGE_W, STAGE_H).fill({ color: cam.flashColor, alpha: cam.flashAlpha });
        }
      });
    })();

    return () => {
      destroyed = true;
      resizeObs?.disconnect();
      if (onWinResize) {
        window.removeEventListener('resize', onWinResize);
        window.removeEventListener('orientationchange', onWinResize);
        window.visualViewport?.removeEventListener('resize', onWinResize);
      }
      if (webglCanvas && onContextLost) {
        webglCanvas.removeEventListener('webglcontextlost', onContextLost);
      }
      if (webglCanvas && onContextRestored) {
        webglCanvas.removeEventListener('webglcontextrestored', onContextRestored);
      }
      try {
        app.destroy(true, { children: true });
      } catch {
        // ignore if destroyed before init completed
      }
    };
  }, [arena.image, p1Char.image, p2Char.image, accentColor, controller]);

  return <div ref={hostRef} className="absolute inset-0 w-full h-full pointer-events-none" />;
};
