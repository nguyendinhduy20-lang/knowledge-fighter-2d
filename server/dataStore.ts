import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { FIELD_IDS, isProceduralField, type FieldId } from '../shared/fields';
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
  private readonly bucketsByField = new Map<FieldId, QuestionBuckets>();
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
        if (!isProceduralField(f)) this.loadField(f);
      }
    }
  }

  private loadField(field: FieldId): QuestionBuckets {
    const existing = this.bucketsByField.get(field);
    if (existing) return existing;

    if (isProceduralField(field)) {
      const empty: QuestionBuckets = { easy: [], medium: [], hard: [] };
      this.bucketsByField.set(field, empty);
      return empty;
    }

    const qBase = path.join(this.dataDir, 'questions', `${field}.json`);
    const gzPath = `${qBase}.gz`;
    const rawText = fs.existsSync(gzPath)
      ? zlib.gunzipSync(fs.readFileSync(gzPath)).toString('utf8')
      : fs.readFileSync(qBase, 'utf8');
    const qs = JSON.parse(rawText) as Question[];
    const buckets = bucketQuestionsByDifficulty(qs);
    this.bucketsByField.set(field, buckets);
    this.countsByField.set(field, qs.length);
    return buckets;
  }

  getCharStats(charId: string): CharStats {
    return this.charMap.get(charId)?.stats ?? { atk: 80, def: 80, spd: 80, iq: 80 };
  }

  getQuestionBuckets(field: FieldId): QuestionBuckets {
    return this.loadField(field);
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
