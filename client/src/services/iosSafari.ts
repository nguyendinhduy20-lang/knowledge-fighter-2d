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

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android/i.test(navigator.userAgent || '');
}

export function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (isIOSDevice() || isAndroidBrowser()) return true;
  try {
    return window.matchMedia?.('(pointer: coarse)')?.matches === true;
  } catch {
    return false;
  }
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (isIOSStandalonePWA()) return true;
  try {
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
      window.matchMedia?.('(display-mode: fullscreen)')?.matches === true
    );
  } catch {
    return false;
  }
}

/**
 * Checks whether the current browser supports the standard Web Fullscreen API
 * (supported on Android Chrome, Samsung Internet, Edge, Firefox Mobile; unsupported on iPhone Safari).
 */
export function supportsWebFullscreen(): boolean {
  if (typeof document === 'undefined' || isIOSDevice()) return false;
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  return Boolean(
    (document.fullscreenEnabled ?? true) &&
      (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'),
  );
}

export function isWebFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || doc.webkitFullscreenElement);
}

/**
 * Toggles edge-to-edge Web Fullscreen on Android mobile browsers (and attempts landscape lock)
 * so playing in Chrome/Samsung Internet feels identical to the native Android app.
 */
export async function toggleWebFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as Document & {
    webkitFullscreenElement?: Element | null;
    webkitExitFullscreen?: () => Promise<void> | void;
  };
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };

  try {
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
      else if (typeof doc.webkitExitFullscreen === 'function') await doc.webkitExitFullscreen();
      return false;
    }
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
    } else if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
    } else {
      return false;
    }
    // Best-effort landscape lock on Android browsers after entering fullscreen
    try {
      const orient = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
      if (orient && typeof orient.lock === 'function') {
        await orient.lock('landscape');
      }
    } catch {
      // ignore if browser disallows orientation lock
    }
    return true;
  } catch {
    return isWebFullscreenActive();
  }
}

/**
 * Synchronizes `--app-width` and `--app-height` CSS custom properties with `window.visualViewport`
 * across BOTH iOS Safari/PWA and Android mobile browsers so dynamic address bars, toolbars,
 * and virtual keyboard dismissal never clip or misalign the 19:9 game stage.
 * Also suppresses iOS Safari pinch-to-zoom `gesturestart` on the game stage.
 */
export function installIOSSafariViewportSync(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  const root = document.documentElement;
  const ios = isIOSDevice();
  const android = isAndroidBrowser();
  if (ios) {
    root.classList.add('is-ios-safari');
  }
  if (android) {
    root.classList.add('is-android-browser');
  }
  if (isIOSStandalonePWA()) {
    root.classList.add('is-ios-standalone');
  }
  if (isStandaloneDisplayMode()) {
    root.classList.add('is-standalone-pwa');
  }

  let rafId: number | null = null;
  let delayedTimer: number | null = null;

  const applyViewportVars = () => {
    const vv = window.visualViewport;
    const w = Math.round(vv?.width || window.innerWidth || 0);
    const h = Math.round(vv?.height || window.innerHeight || 0);
    if (w > 0) root.style.setProperty('--app-width', `${w}px`);
    if (h > 0) root.style.setProperty('--app-height', `${h}px`);
    root.classList.toggle('is-web-fullscreen', isWebFullscreenActive());
    // Prevent mobile browsers (iOS Safari & Android Chrome) from staying offset after rotation or keyboard close
    if ((ios || android) && (window.scrollY !== 0 || window.scrollX !== 0)) {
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
  document.addEventListener('fullscreenchange', scheduleSync, { passive: true });
  document.addEventListener('webkitfullscreenchange', scheduleSync as EventListener, { passive: true });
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
    document.removeEventListener('fullscreenchange', scheduleSync);
    document.removeEventListener('webkitfullscreenchange', scheduleSync as EventListener);
    window.visualViewport?.removeEventListener('resize', scheduleSync);
    window.visualViewport?.removeEventListener('scroll', scheduleSync);
    if (ios) {
      document.removeEventListener('gesturestart', preventGestureZoom);
      document.removeEventListener('gesturechange', preventGestureZoom);
    }
  };
}
