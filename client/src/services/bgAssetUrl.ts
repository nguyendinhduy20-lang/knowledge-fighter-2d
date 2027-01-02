import { isNativeAndroid } from './nativeAndroid';

/** Cache-busting version for upgraded HD WebP backgrounds and UPDATE 04 UI assets */
export const HD_BG_VER = 'v=14';

const UPDATE04_BASE = '/assets/ui_pack/update04';

export const TOP_NAVBAR_BG_URL = `${UPDATE04_BASE}/top_navbar_bg.webp?${HD_BG_VER}`;
export const ONLINE_LOBBY_OUTER_BG_URL = `${UPDATE04_BASE}/online_lobby_outer.webp?${HD_BG_VER}`;
export const FRIENDLY_ROOM_CARD_BG_URL = `${UPDATE04_BASE}/friendly_room_card.webp?${HD_BG_VER}`;
export const WIN_GEM_ACTIVE_URL = `${UPDATE04_BASE}/win_gem_active.webp?${HD_BG_VER}`;
export const WIN_SOCKET_EMPTY_URL = `${UPDATE04_BASE}/win_socket_empty.webp?${HD_BG_VER}`;
export const READY_P1_BG_URL = `${UPDATE04_BASE}/ready_p1_cyan.webp?${HD_BG_VER}`;
export const READY_P2_BG_URL = `${UPDATE04_BASE}/ready_p2_magenta.webp?${HD_BG_VER}`;
export const READY_CHAT_BG_URL = `${UPDATE04_BASE}/ready_chat_dark.webp?${HD_BG_VER}`;

export function getMiniTitleFrameUrl(rarity: 'common' | 'rare' | 'epic' | 'legendary'): string {
  return `${UPDATE04_BASE}/mini_title_${rarity}.webp?${HD_BG_VER}`;
}

export function getMiniRankFrameUrl(tierId: 'novice' | 'scholar' | 'expert' | 'master' | 'sage'): string {
  return `${UPDATE04_BASE}/mini_rank_${tierId}.webp?${HD_BG_VER}`;
}

export function getReadyRankBorderUrl(tierId: 'novice' | 'scholar' | 'expert' | 'master' | 'sage'): string {
  return `${UPDATE04_BASE}/ready_border_${tierId}.webp?${HD_BG_VER}`;
}

/** Free GitHub Pages CDN serving offloaded HD 2280x1080 arenas & loading themes on Web */
const DEFAULT_GH_PAGES_CDN = 'https://nguyendinhduy20-lang.github.io/knowledge-fighter-2d';

const OFFLOADED_BG_RE = /^\/assets\/(fields\/[^/]+\/arenas\/|update2\/loading\/themes\/)/i;

function getConfiguredCdnBase(): string {
  const envVal = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env?.VITE_BG_CDN_BASE;
  if (typeof envVal === 'string') {
    return envVal.trim().replace(/\/+$/, '');
  }
  return DEFAULT_GH_PAGES_CDN;
}

function shouldUseWebCdn(): boolean {
  if (isNativeAndroid()) return false;
  if (typeof window === 'undefined') return false;

  const base = getConfiguredCdnBase();
  if (!base) return false;

  // Allow explicit CDN testing on localhost via ?cdn=1
  try {
    if (new URLSearchParams(window.location.search).get('cdn') === '1') {
      return true;
    }
  } catch {
    // ignore malformed query strings
  }

  const host = window.location.hostname || '';
  if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0' || host === '::1') {
    return false;
  }
  return true;
}

/**
 * Resolves a background asset path (e.g. `assets/fields/vietnam/arenas/a01.webp` or
 * `/assets/update2/loading/themes/loading_01_hoc_duong_19x9.webp`) to:
 *   - Local `/assets/...` on Native Android (100% offline via Play Asset Delivery) & localhost dev/test
 *   - GitHub Pages global CDN on Web production (`knowfightonline.cloud.run`), keeping Cloud Run well under 250 MiB
 */
export function resolveBgAssetUrl(rawPath: string, withVersion = true): string {
  const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const hasQuery = normalized.includes('?');
  const pathWithVer = withVersion && !hasQuery ? `${normalized}?${HD_BG_VER}` : normalized;

  if (OFFLOADED_BG_RE.test(normalized) && shouldUseWebCdn()) {
    return `${getConfiguredCdnBase()}${pathWithVer}`;
  }
  return pathWithVer;
}

/**
 * Returns the local same-origin path for fallback if a CDN request ever fails.
 */
export function toLocalBgAssetFallback(url: string): string | null {
  if (!/^https?:\/\//i.test(url)) return null;
  const idx = url.indexOf('/assets/');
  if (idx < 0) return null;
  return url.slice(idx);
}
