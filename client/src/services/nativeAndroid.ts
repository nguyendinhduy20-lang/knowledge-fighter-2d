/**
 * Native Android / Capacitor bridge helpers.
 * Detects when the app runs inside the Android APK WebView, exposes fullscreen / back-button
 * integration, and routes Online PvP & Cloud Save calls to the live Cloud Run backend.
 */

export const DEFAULT_PRODUCTION_SERVER_URL = 'https://knowfightonline.cloud.run';

interface KnowFightNativeBridge {
  isNativeAndroid?: () => boolean;
  enterFullscreen?: () => void;
  exitApp?: () => void;
}

declare global {
  interface Window {
    KnowFightNative?: KnowFightNativeBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
    __knowFightBack?: () => boolean;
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
