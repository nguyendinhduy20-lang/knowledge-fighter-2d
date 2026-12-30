import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { FIELD_IDS, isProceduralField, type FieldId } from '../shared/fields';
import type { Language } from '../shared/i18n';
import { bucketQuestionsByDifficulty, type QuestionBuckets } from '../shared/quiz';
import type { Catalog, CharStats, Question } from '../shared/types';

function resolveDataDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'dist/client/data'),
    path.resolve(process.cwd(), 'client/public/data'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'assets_catalog.json'))) return dir;
  }
  throw new Error(`Could not find assets_catalog.json in: ${candidates.join(', ')}`);
}

export class ServerDataStore {
  public readonly catalog: Catalog;
  private readonly dataDir: string;
  private readonly charMap = new Map<string, Catalog['characters'][number]>();
  private readonly bucketsByKey = new Map<string, QuestionBuckets>();
  private readonly countsByField = new Map<FieldId, number>();
  private totalQuestionsCached = 0;

  constructor() {
    this.dataDir = resolveDataDir();
    this.catalog = JSON.parse(fs.readFileSync(path.join(this.dataDir, 'assets_catalog.json'), 'utf8')) as Catalog;
    for (const c of this.catalog.characters) this.charMap.set(c.id, c);

    // Fast startup: read question totals from build meta.json if present, and lazy-load each field's 5,000 questions on first Online match
    const metaPath = path.join(this.dataDir, 'questions', 'meta.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
        totalQuestions?: number;
        byField?: Record<string, number>;
      };
      if (meta.byField) {
        for (const f of FIELD_IDS) {
          if (typeof meta.byField[f] === 'number') this.countsByField.set(f, meta.byField[f]);
        }
      }
      this.totalQuestionsCached = meta.totalQuestions || 0;
    } else {
      for (const f of FIELD_IDS) {
        if (!isProceduralField(f)) this.loadField(f, 'vi');
      }
    }
  }

  private loadField(field: FieldId, lang: Language = 'vi'): QuestionBuckets {
    const cacheKey = `${lang}:${field}`;
    const existing = this.bucketsByKey.get(cacheKey);
    if (existing) return existing;

    if (isProceduralField(field)) {
      const empty: QuestionBuckets = { easy: [], medium: [], hard: [] };
      this.bucketsByKey.set(cacheKey, empty);
      return empty;
    }

    const subDir = lang === 'en' ? 'questions_en' : 'questions';
    const qBase = path.join(this.dataDir, subDir, `${field}.json`);
    const gzPath = `${qBase}.gz`;
    let rawText: string | null = null;
    if (fs.existsSync(gzPath)) {
      rawText = zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8');
    } else if (fs.existsSync(qBase)) {
      rawText = fs.readFileSync(qBase, 'utf8');
    } else if (lang === 'en') {
      // Graceful fallback to Vietnamese bank if English bank has not been packaged yet
      return this.loadField(field, 'vi');
    } else {
      throw new Error(`Missing question bank for field ${field}`);
    }

    const qs = JSON.parse(rawText) as Question[];
    const buckets = bucketQuestionsByDifficulty(qs);
    this.bucketsByKey.set(cacheKey, buckets);
    if (lang === 'vi') this.countsByField.set(field, qs.length);
    return buckets;
  }

  getCharStats(charId: string): CharStats {
    return this.charMap.get(charId)?.stats ?? { atk: 80, def: 80, spd: 80, iq: 80 };
  }

  getQuestionBuckets(field: FieldId, lang: Language = 'vi'): QuestionBuckets {
    return this.loadField(field, lang);
  }

  getTotalQuestions(): number {
    if (this.totalQuestionsCached > 0) return this.totalQuestionsCached;
    let sum = 0;
    for (const n of this.countsByField.values()) sum += n;
    return sum;
  }

  isCharAllowedForPlayer(charId: string, field: FieldId, unlockedChars: string[]): boolean {
    const c = this.charMap.get(charId);
    if (!c || c.field !== field) return false;
    return c.free || unlockedChars.includes(c.id);
  }
}
