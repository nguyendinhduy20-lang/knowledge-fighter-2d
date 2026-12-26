import type { FieldId } from '@shared/fields';
import type { ArenaDef, Catalog, CharacterDef, Question } from '@shared/types';
import { isNativeAndroid } from '../services/nativeAndroid';

async function fetchJsonGzip<T>(gzUrl: string): Promise<T> {
  const res = await fetch(gzUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status} loading ${gzUrl}`);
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
        });
    }
    return this.catalogPromise;
  }

  getCatalogSync(): Catalog | null {
    return this.catalogCache;
  }

  async loadQuestions(field: FieldId): Promise<Question[]> {
    let p = this.questionCache.get(field);
    if (!p) {
      p = (async () => {
        // Inside native Android APK (Capacitor), dist/client/data/questions only packs lossless .json.gz (6 MB vs 45 MB)
        if (isNativeAndroid()) {
          return fetchJsonGzip<Question[]>(`/data/questions/${field}.json.gz?v=4`);
        }
        const r = await fetch(`/data/questions/${field}.json?v=4`);
        if (r.ok) return (await r.json()) as Question[];
        return fetchJsonGzip<Question[]>(`/data/questions/${field}.json.gz?v=4`);
      })();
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
