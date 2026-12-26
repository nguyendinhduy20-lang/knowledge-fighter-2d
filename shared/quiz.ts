import { mulberry32 } from './rng';
import type { Difficulty, PublicQuestion, Question } from './types';

export interface QuestionBuckets {
  easy: readonly Question[];
  medium: readonly Question[];
  hard: readonly Question[];
}

export function bucketQuestionsByDifficulty(questions: readonly Question[]): QuestionBuckets {
  const easy: Question[] = [];
  const medium: Question[] = [];
  const hard: Question[] = [];
  for (const q of questions) {
    if (q.difficulty === 'hard') hard.push(q);
    else if (q.difficulty === 'medium') medium.push(q);
    else easy.push(q);
  }
  return { easy, medium, hard };
}

interface LazyDeck {
  source: readonly Question[];
  remaining: number;
  swaps: Map<number, number>;
}

/**
 * Memory-efficient O(1)-init non-repeating question deck for a single match.
 * Uses lazy partial Fisher-Yates over read-only difficulty buckets so drawing from
 * 5,000+ questions per field allocates only O(turns_played) (~1 KB) per player
 * instead of copying and shuffling 5,000 references on every match start.
 */
export class QuizEngine {
  private readonly rng: () => number;
  private readonly decks: Record<Difficulty, LazyDeck>;
  private readonly used = new Set<string>();
  private turn = 0;

  constructor(input: readonly Question[] | QuestionBuckets, seed = Date.now()) {
    this.rng = mulberry32(seed);
    const buckets: QuestionBuckets = Array.isArray(input)
      ? bucketQuestionsByDifficulty(input)
      : (input as QuestionBuckets);

    this.decks = {
      easy: { source: buckets.easy, remaining: buckets.easy.length, swaps: new Map() },
      medium: { source: buckets.medium, remaining: buckets.medium.length, swaps: new Map() },
      hard: { source: buckets.hard, remaining: buckets.hard.length, swaps: new Map() },
    };
  }

  private drawFrom(d: Difficulty): Question | null {
    const deck = this.decks[d];
    while (deck.remaining > 0) {
      const r = Math.floor(this.rng() * deck.remaining);
      const last = deck.remaining - 1;
      const pickedIdx = deck.swaps.get(r) ?? r;
      const lastIdx = deck.swaps.get(last) ?? last;
      if (r !== last) {
        deck.swaps.set(r, lastIdx);
      }
      deck.swaps.delete(last);
      deck.remaining = last;

      const q = deck.source[pickedIdx];
      if (q && !this.used.has(q.id)) {
        this.used.add(q.id);
        return q;
      }
    }
    return null;
  }

  /** Draws the next unused question for the given round number (1..3). */
  next(round = 1): Question | null {
    this.turn += 1;
    // Rhythm: warm-up easy, then medium, then spice with hard every 3rd-4th question
    const pattern: Difficulty[] =
      round === 1
        ? ['easy', 'medium', 'easy', 'medium', 'hard', 'medium']
        : round === 2
          ? ['medium', 'easy', 'hard', 'medium', 'hard', 'medium']
          : ['medium', 'hard', 'medium', 'hard', 'easy', 'hard'];
    const preferred = pattern[(this.turn - 1) % pattern.length];
    const order: Difficulty[] =
      preferred === 'easy'
        ? ['easy', 'medium', 'hard']
        : preferred === 'medium'
          ? ['medium', 'easy', 'hard']
          : ['hard', 'medium', 'easy'];

    for (const d of order) {
      const q = this.drawFrom(d);
      if (q) return q;
    }
    return null;
  }

  usedCount(): number {
    return this.used.size;
  }
}

export function toPublicQuestion(q: Question): PublicQuestion {
  return {
    id: q.id,
    theme: q.theme,
    subject_id: q.subject_id,
    subject_name: q.subject_name,
    region: q.region,
    difficulty: q.difficulty,
    question: q.question,
    options: q.options,
  };
}
