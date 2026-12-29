import React, { useEffect, useRef } from 'react';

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
 * Why this solves desktop Web blurriness / jagged comic lines:
 * Chromium promotes animated or `object-cover` <img> elements to GPU textures and
 * downscales 2280x1080 -> 1366/1520/1920 desktop viewports with low-quality bilinear
 * filtering. Drawing into an exact `Math.round(rect * dpr)` canvas using progressive
 * multi-step high-quality downsampling (`imageSmoothingQuality = 'high'`) maps pixels
 * 1:1 to physical display pixels with razor-sharp comic linework on PC & Mobile alike.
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
  const filterRef = useRef(filter);
  filterRef.current = filter;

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

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const dstW = Math.max(2, Math.round(rect.width * dpr));
      const dstH = Math.max(2, Math.round(rect.height * dpr));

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
      ctx.filter = filterRef.current || 'none';

      // When downscaling significantly (ratio > 1.45x, e.g. 2280px -> 1366px desktop DPR=1),
      // perform an intermediate high-quality step to eliminate bilinear aliasing & shimmer.
      if (sw > dstW * 1.45 && sh > dstH * 1.45) {
        const midW = Math.round(dstW * 1.5);
        const midH = Math.round(dstH * 1.5);
        const off = document.createElement('canvas');
        off.width = midW;
        off.height = midH;
        const octx = off.getContext('2d', { alpha: false });
        if (octx) {
          octx.imageSmoothingEnabled = true;
          octx.imageSmoothingQuality = 'high';
          octx.drawImage(img, sx, sy, sw, sh, 0, 0, midW, midH);
          ctx.drawImage(off, 0, 0, midW, midH, 0, 0, dstW, dstH);
          ctx.filter = 'none';
          return;
        }
      }

      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dstW, dstH);
      ctx.filter = 'none';
    };

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled) return;
      imgRef.current = img;
      drawSharp();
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
    window.addEventListener('resize', drawSharp);

    return () => {
      cancelled = true;
      ro.disconnect();
      window.removeEventListener('resize', drawSharp);
    };
  }, [src, filter]);

  return (
    <div ref={wrapRef} className={className} style={style} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
      <canvas
        ref={canvasRef}
        className="w-full h-full block pointer-events-none select-none"
      />
    </div>
  );
};
