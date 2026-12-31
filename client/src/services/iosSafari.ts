/**
 * iOS / iPadOS Safari & WebKit compatibility helpers.
 * Pure runtime environment helpers — zero changes to gameplay mechanics.
 */

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  // iPadOS 13+ desktop-class Safari reports MacIntel with multi-touch support
  if (navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) {
    return true;
  }
  return false;
}

export function isWebKitBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // All browsers on iOS use WebKit under the hood; also catches desktop Safari
  return isIOSDevice() || (/AppleWebKit/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Android/i.test(ua));
}

export function isIOSStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  try {
    return window.matchMedia?.('(display-mode: standalone)')?.matches === true && isIOSDevice();
  } catch {
    return false;
  }
}

/**
 * Detects iOS in-app WebViews (Zalo, Facebook, Messenger, Instagram, Line, TikTok, WeChat)
 * where Google OAuth popups are blocked by Google security policies and fullscreen UX is degraded.
 */
export function isIOSInAppBrowser(): boolean {
  if (!isIOSDevice() || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/FBAN|FBAV|Instagram|Zalo|Line\/|MicroMessenger|BytedanceWebview|musical_ly|TikTok|Snapchat|Twitter/i.test(ua)) {
    return true;
  }
  // Standard iOS Safari includes "Safari/" in UA; standalone WebViews omit it unless running as Home Screen PWA
  if (!isIOSStandalonePWA() && !/Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) {
    return true;
  }
  return false;
}

/**
 * Caps canvas backing-store DPR on iOS WebKit to <= 2 (and desktop/Android <= 3)
 * to prevent iPhone Pro (DPR=3) canvases from exceeding iOS Safari's 4096px dimension limit
 * or ~384 MB GPU backing-store cap while keeping Retina output razor-sharp.
 */
export function getSafeCanvasDpr(): number {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio || 1;
  return isIOSDevice() ? Math.min(raw, 2) : Math.min(raw, 3);
}

/**
 * Clamps canvas pixel dimensions safely below iOS WebKit's hardware texture/canvas ceiling.
 */
export function clampCanvasDimensions(width: number, height: number): { width: number; height: number } {
  const maxDim = isIOSDevice() ? 2560 : 4096;
  const w = Math.max(2, Math.round(width));
  const h = Math.max(2, Math.round(height));
  if (w <= maxDim && h <= maxDim) return { width: w, height: h };
  const scale = Math.min(maxDim / w, maxDim / h);
  return {
    width: Math.max(2, Math.round(w * scale)),
    height: Math.max(2, Math.round(h * scale)),
  };
}

/**
 * Clipboard copy helper with automatic `execCommand('copy')` fallback for iOS Safari contexts
 * where `navigator.clipboard.writeText` rejects or is unavailable.
 */
export async function copyTextSafely(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to iOS textarea fallback
  }
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    ta.style.fontSize = '16px';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Synchronizes `--app-width` and `--app-height` CSS custom properties with `window.visualViewport`
 * so iOS Safari's dynamic address bar, bottom toolbar, and keyboard dismissal never clip the 19:9 stage.
 * Also suppresses iOS Safari pinch-to-zoom `gesturestart` on the game stage.
 */
export function installIOSSafariViewportSync(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const root = document.documentElement;
  const ios = isIOSDevice();
  if (ios) {
    root.classList.add('is-ios-safari');
  }
  if (isIOSStandalonePWA()) {
    root.classList.add('is-ios-standalone');
  }

  let rafId: number | null = null;
  let delayedTimer: number | null = null;

  const applyViewportVars = () => {
    const vv = window.visualViewport;
    const w = Math.round(vv?.width || window.innerWidth || 0);
    const h = Math.round(vv?.height || window.innerHeight || 0);
    if (w > 0) root.style.setProperty('--app-width', `${w}px`);
    if (h > 0) root.style.setProperty('--app-height', `${h}px`);
    // Prevent iOS Safari from getting stuck scrolled down after rotating or closing the virtual keyboard
    if (ios && (window.scrollY !== 0 || window.scrollX !== 0)) {
      window.scrollTo(0, 0);
    }
  };

  const scheduleSync = () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = null;
      applyViewportVars();
    });
    if (delayedTimer !== null) clearTimeout(delayedTimer);
    delayedTimer = window.setTimeout(applyViewportVars, 280);
  };

  applyViewportVars();

  window.addEventListener('resize', scheduleSync, { passive: true });
  window.addEventListener('orientationchange', scheduleSync, { passive: true });
  window.addEventListener('pageshow', scheduleSync, { passive: true });
  window.visualViewport?.addEventListener('resize', scheduleSync, { passive: true });
  window.visualViewport?.addEventListener('scroll', scheduleSync, { passive: true });

  const preventGestureZoom = (e: Event) => {
    e.preventDefault();
  };
  if (ios) {
    document.addEventListener('gesturestart', preventGestureZoom, { passive: false });
    document.addEventListener('gesturechange', preventGestureZoom, { passive: false });
  }

  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    if (delayedTimer !== null) clearTimeout(delayedTimer);
    window.removeEventListener('resize', scheduleSync);
    window.removeEventListener('orientationchange', scheduleSync);
    window.removeEventListener('pageshow', scheduleSync);
    window.visualViewport?.removeEventListener('resize', scheduleSync);
    window.visualViewport?.removeEventListener('scroll', scheduleSync);
    if (ios) {
      document.removeEventListener('gesturestart', preventGestureZoom);
      document.removeEventListener('gesturechange', preventGestureZoom);
    }
  };
}
