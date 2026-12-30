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

import { generateMathQuestion } from './mathGenerator';

export type ProceduralQuestionGenerator = (
  difficulty: Difficulty,
  rng: () => number,
  usedSignatures: Set<string>,
  seq: number,
) => Question;

export interface ProceduralQuizSource {
  procedural: ProceduralQuestionGenerator;
}

/**
 * Memory-efficient O(1)-init non-repeating question deck for a single match.
 * Supports both:
 *  - Lazy partial Fisher-Yates over static 5,000-question buckets (~1 KB RAM per player), AND
 *  - Infinite on-demand procedural generators (e.g. Math mental arithmetic & Find-X).
 */
export class QuizEngine {
  private readonly rng: () => number;
  private readonly decks: Record<Difficulty, LazyDeck> | null;
  private readonly procedural: ProceduralQuestionGenerator | null;
  private readonly used = new Set<string>();
  private turn = 0;

  constructor(input: readonly Question[] | QuestionBuckets | ProceduralQuizSource, seed = Date.now()) {
    this.rng = mulberry32(seed);
    if (!Array.isArray(input) && 'procedural' in input) {
      this.procedural = input.procedural;
      this.decks = null;
      return;
    }

    this.procedural = null;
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
    if (!this.decks) return null;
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

    if (this.procedural) {
      return this.procedural(preferred, this.rng, this.used, this.turn);
    }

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

import type { Language } from './i18n';

/** Creates an infinite, non-repeating procedural Math QuizEngine (works 100% Offline & Online in VI or EN). */
export function createMathQuizEngine(seed = Date.now(), lang: Language = 'vi'): QuizEngine {
  return new QuizEngine(
    {
      procedural: (difficulty, rng, usedSignatures, seq) =>
        generateMathQuestion(difficulty, rng, usedSignatures, seq, lang),
    },
    seed,
  );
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
