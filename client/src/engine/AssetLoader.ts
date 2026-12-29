import { isProceduralField, type FieldId } from '@shared/fields';
import type { ArenaDef, Catalog, CharacterDef, Question } from '@shared/types';
import { DEFAULT_PRODUCTION_SERVER_URL, isNativeAndroid } from '../services/nativeAndroid';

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
  private questionCache = new Map<FieldId, Promise<Question[]>>();

  async loadCatalog(): Promise<Catalog> {
    if (this.catalogCache) return this.catalogCache;
    if (!this.catalogPromise) {
      this.catalogPromise = fetch('/data/assets_catalog.json?v=5')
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

  getCatalogSync(): Catalog | null {
    return this.catalogCache;
  }

  async loadQuestions(field: FieldId): Promise<Question[]> {
    if (isProceduralField(field)) return [];
    let p = this.questionCache.get(field);
    if (!p) {
      p = (async () => {
        // Android aapt2 automatically strips `.gz` and decompresses `.json.gz` -> `.json` inside APK assets,
        // while Express serves `.json` with pre-compressed gzip on Web/Cloud Run.
        // Try plain `.json` first, then `.json.gz`, then remote production server fallback on Android!
        const candidates = [
          `/data/questions/${field}.json?v=4`,
          `/data/questions/${field}.json.gz?v=4`,
        ];
        if (isNativeAndroid()) {
          candidates.push(`${DEFAULT_PRODUCTION_SERVER_URL}/data/questions/${field}.json?v=4`);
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
        throw lastErr instanceof Error ? lastErr : new Error(`Không thể tải bộ câu hỏi lĩnh vực ${field}`);
      })().catch((err) => {
        // Never pin a rejected promise in cache so retries always succeed
        this.questionCache.delete(field);
        throw err;
      });
      this.questionCache.set(field, p);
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

export const AVATAR_CACHE_VERSION = '2';

export function resolveAvatarUrl(avatar: string): string {
  if (!avatar) return '';
  if (avatar.startsWith('http://') || avatar.startsWith('https://') || avatar.startsWith('data:')) {
    return avatar;
  }
  const clean = avatar.startsWith('/') ? avatar : `/${avatar}`;
  return clean.includes('?') ? clean : `${clean}?v=${AVATAR_CACHE_VERSION}`;
}

export const assetLoader = new AssetLoaderImpl();
