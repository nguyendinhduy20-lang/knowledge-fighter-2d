import React, { useEffect, useRef } from 'react';
import { clampCanvasDimensions, getSafeCanvasDpr, isIOSDevice } from '../services/iosSafari';

interface SharpCanvasImageProps {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Optional CSS filter (e.g. grayscale/brightness for locked arena preview) */
  filter?: string;
}

/**
 * Crisp 1:1 physical-pixel HTML5 Canvas image renderer for full-bleed 19:9 artwork
 * (Loading Screens & Arena Showcase Previews).
 *
 * Caps DPR/dimensions safely on iOS Safari to stay well within WebKit's GPU canvas
 * memory budget and uses CSS filter on the canvas element for 100% iOS Safari compatibility.
 */
export const SharpCanvasImage: React.FC<SharpCanvasImageProps> = ({
  src,
  alt = '',
  className = '',
  style,
  filter,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;

    const drawSharp = () => {
      const img = imgRef.current;
      if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;

      const dpr = getSafeCanvasDpr();
      const { width: dstW, height: dstH } = clampCanvasDimensions(rect.width * dpr, rect.height * dpr);

      if (canvas.width !== dstW || canvas.height !== dstH) {
        canvas.width = dstW;
        canvas.height = dstH;
      }

      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;

      // Compute exact CSS `object-cover` source crop rectangle
      const srcAspect = srcW / srcH;
      const dstAspect = dstW / dstH;
      let sx = 0;
      let sy = 0;
      let sw = srcW;
      let sh = srcH;
      if (srcAspect > dstAspect) {
        sw = srcH * dstAspect;
        sx = (srcW - sw) * 0.5;
      } else {
        sh = srcW / dstAspect;
        sy = (srcH - sh) * 0.5;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      // When downscaling significantly (ratio > 1.45x, e.g. 2280px -> 1366px desktop DPR=1),
      // perform an intermediate high-quality step to eliminate bilinear aliasing & shimmer.
      // Skip oversized intermediate buffers on iOS WebKit to avoid exceeding Safari's canvas RAM limit.
      const midW = Math.round(dstW * 1.5);
      const midH = Math.round(dstH * 1.5);
      const allowMidPass = !isIOSDevice() || (midW <= 2048 && midH <= 2048);
      if (allowMidPass && sw > dstW * 1.45 && sh > dstH * 1.45) {
        const off = document.createElement('canvas');
        off.width = midW;
        off.height = midH;
        const octx = off.getContext('2d', { alpha: false });
        if (octx) {
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(img, sx, sy, sw, sh, 0, 0, midW, midH);
          ctx.drawImage(off, 0, 0, midW, midH, 0, 0, dstW, dstH);
          off.width = 0;
          off.height = 0;
          return;
        }
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dstW, dstH);
    };

    let triedFallback = false;
    const img = new Image();
    img.decoding = 'async';
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      drawSharp();
    };
    img.onerror = () => {
      if (cancelled || triedFallback) return;
      if (/^https?:\/\//i.test(src)) {
        const idx = src.indexOf('/assets/');
        if (idx >= 0) {
          triedFallback = true;
          img.crossOrigin = null;
          img.src = src.slice(idx);
        }
      }
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      imgRef.current = img;
      drawSharp();
    }

    const ro = new ResizeObserver(() => {
      if (!cancelled) drawSharp();
    });
    ro.observe(wrap);
    window.addEventListener('resize', drawSharp, { passive: true });
    window.addEventListener('orientationchange', drawSharp, { passive: true });

    return () => {
      cancelled = true;
      ro.disconnect();
      window.removeEventListener('resize', drawSharp);
      window.removeEventListener('orientationchange', drawSharp);
      // Explicitly release canvas backing store RAM on unmount (crucial for iOS Safari's GPU cap)
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [src]);

  return (
    <div ref={wrapRef} className={className} style={style} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block pointer-events-none select-none"
        style={filter ? { filter, WebkitFilter: filter } : undefined}
      />
    </div>
  );
};
