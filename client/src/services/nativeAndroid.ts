/**
 * Native Android / Capacitor bridge helpers.
 * Detects when the app runs inside the Android APK WebView, exposes fullscreen / back-button /
 * external Chrome Google OAuth deep-link integration, and routes Online PvP & Cloud Save calls
 * to the live Cloud Run backend.
 */

export const DEFAULT_PRODUCTION_SERVER_URL = 'https://knowfightonline.cloud.run';

export interface NativeAuthPayload {
  code: string;
  state?: string;
}

interface KnowFightNativeBridge {
  isNativeAndroid?: () => boolean;
  enterFullscreen?: () => void;
  exitApp?: () => void;
  openExternalAuth?: (url: string) => boolean;
  openExternalUrl?: (url: string) => boolean;
  consumePendingAuthPayload?: () => string;
}

declare global {
  interface Window {
    KnowFightNative?: KnowFightNativeBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    __knowFightBack?: () => boolean;
    __knowFightAuthCallback?: (payload: NativeAuthPayload) => void;
  }
}

export function isNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.KnowFightNative?.isNativeAndroid?.()) return true;
    if (window.Capacitor?.isNativePlatform?.()) return true;
    const proto = window.location.protocol;
    if (proto === 'capacitor:' || proto === 'ionic:') return true;
  } catch {
    // ignore
  }
  return false;
}

export function getOnlineServerUrl(): string | undefined {
  const configured = (import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_ONLINE_SERVER_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (isNativeAndroid()) return DEFAULT_PRODUCTION_SERVER_URL;
  return undefined;
}

export function getApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_URL || import.meta.env.VITE_ONLINE_SERVER_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (isNativeAndroid()) return DEFAULT_PRODUCTION_SERVER_URL;
  return '';
}

export function getPublicPageUrl(routePath: string): string {
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  const base = getApiBaseUrl();
  if (base) return `${base}${clean}`;
  if (typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
    return `${window.location.origin}${clean}`;
  }
  return `${DEFAULT_PRODUCTION_SERVER_URL}${clean}`;
}

export function requestNativeFullscreen(): void {
  try {
    window.KnowFightNative?.enterFullscreen?.();
  } catch {
    // ignore
  }
}

export function exitNativeAndroidApp(): void {
  try {
    window.KnowFightNative?.exitApp?.();
  } catch {
    // ignore
  }
}

export function openExternalUrl(url: string): boolean {
  try {
    if (window.KnowFightNative?.openExternalUrl) {
      return Boolean(window.KnowFightNative.openExternalUrl(url));
    }
    if (window.KnowFightNative?.openExternalAuth) {
      return Boolean(window.KnowFightNative.openExternalAuth(url));
    }
  } catch {
    // ignore
  }
  try {
    window.open(url, '_blank', 'noopener,noreferrer');
    return true;
  } catch {
    return false;
  }
}

export function openNativeExternalAuth(url: string): boolean {
  return openExternalUrl(url);
}

export function consumeNativePendingAuth(): NativeAuthPayload | null {
  try {
    const raw = window.KnowFightNative?.consumePendingAuthPayload?.();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NativeAuthPayload>;
    if (parsed && typeof parsed.code === 'string' && parsed.code.trim()) {
      return {
        code: parsed.code.trim(),
        state: typeof parsed.state === 'string' ? parsed.state : '',
      };
    }
  } catch {
    // ignore
  }
  return null;
}
