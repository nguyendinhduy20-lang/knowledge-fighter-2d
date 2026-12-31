import { isProceduralField, type FieldId } from '@shared/fields';
import type { Language } from '@shared/i18n';
import type { ArenaDef, Catalog, CharacterDef, Question } from '@shared/types';
import { DEFAULT_PRODUCTION_SERVER_URL, isNativeAndroid } from '../services/nativeAndroid';

export interface CatalogEnCharacter {
  name?: string;
  title?: string;
  bio?: string;
  skill?: string;
  ultimate?: string;
  moveset?: string[];
  skills?: {
    passive?: { name?: string; desc?: string };
    tactical?: { name?: string; desc?: string };
  };
}

export interface CatalogEnMap {
  characters: Record<string, CatalogEnCharacter>;
  arenas: Record<string, { name?: string; desc?: string }>;
}

async function fetchJsonAuto<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isGzipped = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzipped && typeof DecompressionStream === 'function') {
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    const decompressed = new Response(stream);
    return (await decompressed.json()) as T;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

class AssetLoaderImpl {
  private catalogPromise: Promise<Catalog> | null = null;
  private catalogCache: Catalog | null = null;
  private catalogEnPromise: Promise<CatalogEnMap> | null = null;
  private catalogEnCache: CatalogEnMap | null = null;
  private questionCache = new Map<string, Promise<Question[]>>();

  async loadCatalog(): Promise<Catalog> {
    if (this.catalogCache) return this.catalogCache;
    if (!this.catalogPromise) {
      this.catalogPromise = fetch('/data/assets_catalog.json?v=7')
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status} loading assets_catalog.json`);
          return r.json() as Promise<Catalog>;
        })
        .then((cat) => {
          this.catalogCache = cat;
          return cat;
        })
        .catch((err) => {
          this.catalogPromise = null;
          throw err;
        });
    }
    return this.catalogPromise;
  }

  async loadCatalogEn(): Promise<CatalogEnMap> {
    if (this.catalogEnCache) return this.catalogEnCache;
    if (!this.catalogEnPromise) {
      this.catalogEnPromise = fetch('/data/catalog_en.json?v=1')
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status} loading catalog_en.json`);
          return r.json() as Promise<CatalogEnMap>;
        })
        .then((map) => {
          this.catalogEnCache = map;
          return map;
        })
        .catch((err) => {
          console.warn('English catalog fallback:', err);
          this.catalogEnPromise = null;
          return { characters: {}, arenas: {} };
        });
    }
    return this.catalogEnPromise;
  }

  getCatalogSync(): Catalog | null {
    return this.catalogCache;
  }

  getCatalogEnSync(): CatalogEnMap | null {
    return this.catalogEnCache;
  }

  async loadQuestions(field: FieldId, lang: Language = 'vi'): Promise<Question[]> {
    if (isProceduralField(field)) return [];
    const cacheKey = `${lang}:${field}`;
    let p = this.questionCache.get(cacheKey);
    if (!p) {
      p = (async () => {
        const subDir = lang === 'en' ? 'questions_en' : 'questions';
        const candidates = [
          `/data/${subDir}/${field}.json?v=5`,
          `/data/${subDir}/${field}.json.gz?v=5`,
        ];
        if (isNativeAndroid()) {
          candidates.push(`${DEFAULT_PRODUCTION_SERVER_URL}/data/${subDir}/${field}.json?v=5`);
        }
        // Fallback to Vietnamese bank if English bank fails to load
        if (lang === 'en') {
          candidates.push(`/data/questions/${field}.json?v=5`, `/data/questions/${field}.json.gz?v=5`);
        }

        let lastErr: unknown = null;
        for (const url of candidates) {
          try {
            const list = await fetchJsonAuto<Question[]>(url);
            if (Array.isArray(list) && list.length > 0) {
              return list;
            }
          } catch (err) {
            lastErr = err;
          }
        }
        throw lastErr instanceof Error
          ? lastErr
          : new Error(lang === 'en' ? `Failed to load questions for ${field}` : `Không thể tải bộ câu hỏi lĩnh vực ${field}`);
      })().catch((err) => {
        this.questionCache.delete(cacheKey);
        throw err;
      });
      this.questionCache.set(cacheKey, p);
    }
    return p;
  }

  getCharacter(id: string): CharacterDef | undefined {
    return this.catalogCache?.characters.find((c) => c.id === id);
  }

  getArena(id: string): ArenaDef | undefined {
    return this.catalogCache?.arenas.find((a) => a.id === id);
  }

  getFieldCharacters(field: FieldId): CharacterDef[] {
    return this.catalogCache?.characters.filter((c) => c.field === field) ?? [];
  }

  getFieldArenas(field: FieldId): ArenaDef[] {
    return this.catalogCache?.arenas.filter((a) => a.field === field) ?? [];
  }

  /** Preload browser image cache for snappy transitions. */
  preloadImages(urls: string[]) {
    for (const url of urls) {
      if (!url) continue;
      const img = new Image();
      img.src = url.startsWith('/') ? url : `/${url}`;
    }
  }
}

export const AVATAR_CACHE_VERSION = '3';
export const SPLASH_CACHE_VERSION = '2';

export function resolveAvatarUrl(avatar: string): string {
  if (!avatar) return '';
  if (avatar.startsWith('http://') || avatar.startsWith('https://') || avatar.startsWith('data:')) {
    return avatar;
  }
  const clean = avatar.startsWith('/') ? avatar : `/${avatar}`;
  return clean.includes('?') ? clean : `${clean}?v=${AVATAR_CACHE_VERSION}`;
}

export function resolveSplashUrl(splash?: string, fallbackImage?: string): string {
  const src = splash || fallbackImage || '';
  if (!src) return '';
  if (src.startsWith('http://') || src.startsWith('https://') || src.startsWith('data:')) {
    return src;
  }
  const clean = src.startsWith('/') ? src : `/${src}`;
  return clean.includes('?') ? clean : `${clean}?v=${SPLASH_CACHE_VERSION}`;
}

export const assetLoader = new AssetLoaderImpl();
