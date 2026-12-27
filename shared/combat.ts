import type { CharStats, Difficulty } from './types';

export const COMBAT_CONFIG = {
  MAX_HP: 2000, // Doubled from 1000 so players enjoy more questions per match
  MAX_RAGE: 100,
  ROUNDS_TO_WIN: 2, // Best of 3
  ROUND_TIME_SEC: 180,
  PERFECT_RATIO: 0.30, // < 30% time elapsed triggers PERFECT / CHÍ MẠNG
  /** Question answer timers increased by +50% across all difficulties */
  QUESTION_TIME_MS: {
    easy: 16500,   // +50% from 11000ms
    medium: 19500, // +50% from 13000ms
    hard: 22500,   // +50% from 15000ms
  } as Record<Difficulty, number>,
  BASE_DAMAGE: {
    easy: 135,
    medium: 185,
    hard: 245,
  } as Record<Difficulty, number>,
  RAGE_GAIN: {
    easy: 22,
    medium: 28,
    hard: 36,
    perfectBonus: 16,
    takenDamageRatio: 0.08, // rebalanced for 2000 HP
  },
  ULTIMATE_BASE_DAMAGE: 350,
  SHOWCASE_MS: 1050,
  ULTIMATE_SHOWCASE_MS: 1450,
} as const;

export type Side = 'p1' | 'p2';

export type CalloutType =
  | 'PERFECT'
  | 'CHI_MANG'
  | 'PHAN_DON'
  | 'PHA_GIAP'
  | 'TRUOT'
  | 'ULTIMATE';

export interface FighterState {
  side: Side;
  charId: string;
  hp: number;
  maxHp: number;
  rage: number; // 0..100
  combo: number;
  maxCombo: number;
  roundsWon: number;
  answered: number;
  correct: number;
  perfectHits: number;
  ultimatesUsed: number;
  // Passive telemetry counters for Missions & 42 Titles (zero effect on combat math)
  critHits?: number;
  counterHits?: number;
  armorBreaks?: number;
  comboX3Triggers?: number;
  defenseOrHealTriggers?: number;
  minHpPct?: number;
  wrongStreak?: number;
  maxWrongStreak?: number;
  koUnder1Sec?: boolean;
}

export interface CombatEvent {
  attacker: Side;
  defender: Side;
  kind: 'light' | 'medium' | 'heavy' | 'crit' | 'counter' | 'ultimate' | 'whiff';
  damage: number;
  guardBroken: boolean;
  rageGain: number;
  callouts: CalloutType[];
  comboAfter: number;
  hitStopMs: number;
  shakeIntensity: number; // 0..1
  vfxStyle: 'slash' | 'beam' | 'ultimate';
}

export interface TurnResolution {
  events: CombatEvent[];
  p1: FighterState;
  p2: FighterState;
  correctIndex: number;
  explanation?: string;
  p1Choice: number | null;
  p2Choice: number | null;
  p1ElapsedMs: number;
  p2ElapsedMs: number;
  roundWinner: Side | 'draw' | null;
  matchWinner: Side | null;
  showcaseMs: number;
  actorSide?: Side;
}

export function createFighterState(side: Side, charId: string): FighterState {
  return {
    side,
    charId,
    hp: COMBAT_CONFIG.MAX_HP,
    maxHp: COMBAT_CONFIG.MAX_HP,
    rage: 0,
    combo: 0,
    maxCombo: 0,
    roundsWon: 0,
    answered: 0,
    correct: 0,
    perfectHits: 0,
    ultimatesUsed: 0,
    critHits: 0,
    counterHits: 0,
    armorBreaks: 0,
    comboX3Triggers: 0,
    defenseOrHealTriggers: 0,
    minHpPct: 1,
    wrongStreak: 0,
    maxWrongStreak: 0,
    koUnder1Sec: false,
  };
}

export function resetForNextRound(f: FighterState): FighterState {
  const healed = f.hp < f.maxHp ? 1 : 0;
  return {
    ...f,
    hp: f.maxHp,
    combo: 0,
    rage: Math.min(80, Math.round(f.rage * 0.35)),
    defenseOrHealTriggers: (f.defenseOrHealTriggers ?? 0) + healed,
  };
}

function statScale(atk: CharStats, def: CharStats): number {
  const atkFactor = 0.92 + (atk.atk / 100) * 0.18;
  const defFactor = 1.06 - (def.def / 100) * 0.14;
  return atkFactor * defFactor;
}

export interface AnswerInput {
  choice: number | null; // null = timeout
  elapsedMs: number;
}

function createAttackApplier(
  p1: FighterState,
  p2: FighterState,
  p1Stats: CharStats,
  p2Stats: CharStats,
  difficulty: Difficulty,
  events: CombatEvent[],
) {
  return (atkSide: Side, isPerfect: boolean, isCounter: boolean, damageMult = 1, countAsQuizCorrect = true) => {
    const atk = atkSide === 'p1' ? p1 : p2;
    const def = atkSide === 'p1' ? p2 : p1;
    const atkStats = atkSide === 'p1' ? p1Stats : p2Stats;
    const defStats = atkSide === 'p1' ? p2Stats : p1Stats;

    if (countAsQuizCorrect) {
      atk.correct += 1;
      atk.combo += 1;
      atk.maxCombo = Math.max(atk.maxCombo, atk.combo);
      atk.wrongStreak = 0;
      if (atk.combo > 0 && atk.combo % 3 === 0) {
        atk.comboX3Triggers = (atk.comboX3Triggers ?? 0) + 1;
      }
      if (isPerfect) atk.perfectHits += 1;
    }

    const comboMult = 1 + Math.min(Math.max(0, atk.combo - 1), 8) * 0.10;
    const iqRageBonus = Math.round((atkStats.iq - 70) * 0.15);
    const rageGain = countAsQuizCorrect
      ? COMBAT_CONFIG.RAGE_GAIN[difficulty] +
        (isPerfect ? COMBAT_CONFIG.RAGE_GAIN.perfectBonus : 0) +
        Math.min(Math.max(0, atk.combo - 1), 5) * 4 +
        iqRageBonus
      : 14;

    atk.rage = Math.min(COMBAT_CONFIG.MAX_RAGE, atk.rage + Math.max(8, rageGain));

    const triggerUlt = countAsQuizCorrect && atk.rage >= COMBAT_CONFIG.MAX_RAGE;
    let base = triggerUlt ? COMBAT_CONFIG.ULTIMATE_BASE_DAMAGE : COMBAT_CONFIG.BASE_DAMAGE[difficulty];
    if (isPerfect && !triggerUlt) base *= 1.5;
    if (isCounter && !triggerUlt) base *= 1.15;

    const damage = Math.max(45, Math.round(base * comboMult * statScale(atkStats, defStats) * damageMult));
    def.hp = Math.max(0, def.hp - damage);
    const hpRatioNow = def.maxHp > 0 ? def.hp / def.maxHp : 0;
    def.minHpPct = Math.min(def.minHpPct ?? 1, hpRatioNow);
    def.rage = Math.min(
      COMBAT_CONFIG.MAX_RAGE - 1,
      def.rage + Math.round(damage * COMBAT_CONFIG.RAGE_GAIN.takenDamageRatio),
    );

    const callouts: CalloutType[] = [];
    if (triggerUlt) {
      atk.rage = 0;
      atk.ultimatesUsed += 1;
      callouts.push('ULTIMATE');
      if (isPerfect) callouts.push('PERFECT');
    } else if (isPerfect) {
      callouts.push('PERFECT', 'CHI_MANG', 'PHA_GIAP');
    } else if (isCounter) {
      callouts.push('PHAN_DON');
    }

    const kind: CombatEvent['kind'] = triggerUlt
      ? 'ultimate'
      : isPerfect
        ? 'crit'
        : isCounter
          ? 'counter'
          : difficulty === 'hard'
            ? 'heavy'
            : difficulty === 'medium'
              ? 'medium'
              : 'light';

    // Passive telemetry counters (zero impact on gameplay math)
    if (kind === 'crit' || (triggerUlt && isPerfect)) {
      atk.critHits = (atk.critHits ?? 0) + 1;
    }
    if (kind === 'counter') {
      atk.counterHits = (atk.counterHits ?? 0) + 1;
    }
    if (isPerfect || triggerUlt) {
      atk.armorBreaks = (atk.armorBreaks ?? 0) + 1;
    }

    events.push({
      attacker: atkSide,
      defender: atkSide === 'p1' ? 'p2' : 'p1',
      kind,
      damage,
      guardBroken: isPerfect || triggerUlt,
      rageGain,
      callouts,
      comboAfter: atk.combo,
      hitStopMs: triggerUlt ? 160 : isPerfect ? 120 : difficulty === 'hard' ? 85 : 55,
      shakeIntensity: triggerUlt ? 1.0 : isPerfect ? 0.85 : difficulty === 'hard' ? 0.65 : 0.38,
      vfxStyle: triggerUlt ? 'ultimate' : difficulty === 'hard' || isPerfect ? 'beam' : 'slash',
    });
  };
}

function finalizeWinners(p1: FighterState, p2: FighterState): {
  roundWinner: Side | 'draw' | null;
  matchWinner: Side | null;
} {
  let roundWinner: Side | 'draw' | null = null;
  let matchWinner: Side | null = null;
  if (p1.hp <= 0 && p2.hp <= 0) {
    roundWinner = 'draw';
  } else if (p2.hp <= 0) {
    roundWinner = 'p1';
    p1.roundsWon += 1;
  } else if (p1.hp <= 0) {
    roundWinner = 'p2';
    p2.roundsWon += 1;
  }

  if (p1.roundsWon >= COMBAT_CONFIG.ROUNDS_TO_WIN) matchWinner = 'p1';
  else if (p2.roundsWon >= COMBAT_CONFIG.ROUNDS_TO_WIN) matchWinner = 'p2';
  return { roundWinner, matchWinner };
}

/**
 * Resolves a single-actor turn for Online independent private quizzes:
 * each player answers only their own question without seeing or waiting on the opponent's quiz.
 */
export function resolveSingleActorTurn(params: {
  actorSide: Side;
  p1: FighterState;
  p2: FighterState;
  p1Stats: CharStats;
  p2Stats: CharStats;
  difficulty: Difficulty;
  timeLimitMs: number;
  correctIndex: number;
  explanation?: string;
  answer: AnswerInput;
}): TurnResolution {
  const p1: FighterState = { ...params.p1 };
  const p2: FighterState = { ...params.p2 };
  const events: CombatEvent[] = [];

  const actor = params.actorSide === 'p1' ? p1 : p2;
  const oppSide: Side = params.actorSide === 'p1' ? 'p2' : 'p1';
  actor.answered += 1;

  const isCorrect = params.answer.choice !== null && params.answer.choice === params.correctIndex;
  const ratio = Math.max(0, Math.min(1, params.answer.elapsedMs / Math.max(1, params.timeLimitMs)));
  const isPerfect = isCorrect && ratio < COMBAT_CONFIG.PERFECT_RATIO;
  const remainingMs = Math.max(0, params.timeLimitMs - params.answer.elapsedMs);

  const applyAttack = createAttackApplier(p1, p2, params.p1Stats, params.p2Stats, params.difficulty, events);

  if (isCorrect) {
    applyAttack(params.actorSide, isPerfect, false, 1.0, true);
  } else {
    actor.combo = 0;
    actor.wrongStreak = (actor.wrongStreak ?? 0) + 1;
    actor.maxWrongStreak = Math.max(actor.maxWrongStreak ?? 0, actor.wrongStreak);
    events.push({
      attacker: params.actorSide,
      defender: oppSide,
      kind: 'whiff',
      damage: 0,
      guardBroken: false,
      rageGain: 0,
      callouts: ['TRUOT'],
      comboAfter: 0,
      hitStopMs: 0,
      shakeIntensity: 0.1,
      vfxStyle: 'slash',
    });
    // Opponent fighter seizes the opening with a counter-strike (does not inflate opponent's quiz stats)
    applyAttack(oppSide, false, true, 0.72, false);
  }

  const { roundWinner, matchWinner } = finalizeWinners(p1, p2);
  if (isCorrect && remainingMs < 1000 && roundWinner === params.actorSide) {
    actor.koUnder1Sec = true;
  }
  const hasUlt = events.some((e) => e.kind === 'ultimate');

  return {
    events,
    p1,
    p2,
    correctIndex: params.correctIndex,
    explanation: params.explanation,
    p1Choice: params.actorSide === 'p1' ? params.answer.choice : null,
    p2Choice: params.actorSide === 'p2' ? params.answer.choice : null,
    p1ElapsedMs: params.actorSide === 'p1' ? params.answer.elapsedMs : 0,
    p2ElapsedMs: params.actorSide === 'p2' ? params.answer.elapsedMs : 0,
    roundWinner,
    matchWinner,
    showcaseMs: hasUlt ? COMBAT_CONFIG.ULTIMATE_SHOWCASE_MS : COMBAT_CONFIG.SHOWCASE_MS,
    actorSide: params.actorSide,
  };
}

/**
 * Resolves an Offline (Player vs AI) knowledge turn.
 */
export function resolveTurn(params: {
  p1: FighterState;
  p2: FighterState;
  p1Stats: CharStats;
  p2Stats: CharStats;
  difficulty: Difficulty;
  timeLimitMs: number;
  correctIndex: number;
  explanation?: string;
  p1Ans: AnswerInput;
  p2Ans: AnswerInput;
  mode: 'offline' | 'online';
}): TurnResolution {
  const p1: FighterState = { ...params.p1 };
  const p2: FighterState = { ...params.p2 };
  const events: CombatEvent[] = [];

  const evalAns = (ans: AnswerInput) => {
    const isCorrect = ans.choice !== null && ans.choice === params.correctIndex;
    const ratio = Math.max(0, Math.min(1, ans.elapsedMs / Math.max(1, params.timeLimitMs)));
    const isPerfect = isCorrect && ratio < COMBAT_CONFIG.PERFECT_RATIO;
    const remainingMs = Math.max(0, params.timeLimitMs - ans.elapsedMs);
    return { isCorrect, isPerfect, ratio, remainingMs };
  };

  const r1 = evalAns(params.p1Ans);
  const r2 = evalAns(params.p2Ans);

  p1.answered += 1;
  p2.answered += 1;

  const applyAttack = createAttackApplier(p1, p2, params.p1Stats, params.p2Stats, params.difficulty, events);

  const applyWhiff = (side: Side) => {
    const f = side === 'p1' ? p1 : p2;
    f.combo = 0;
    f.wrongStreak = (f.wrongStreak ?? 0) + 1;
    f.maxWrongStreak = Math.max(f.maxWrongStreak ?? 0, f.wrongStreak);
    events.push({
      attacker: side,
      defender: side === 'p1' ? 'p2' : 'p1',
      kind: 'whiff',
      damage: 0,
      guardBroken: false,
      rageGain: 0,
      callouts: ['TRUOT'],
      comboAfter: 0,
      hitStopMs: 0,
      shakeIntensity: 0.1,
      vfxStyle: 'slash',
    });
  };

  if (params.mode === 'offline') {
    if (r1.isCorrect) {
      applyAttack('p1', r1.isPerfect, false, 1.0, true);
      // Passive counter stat for Offline players (confirmed A1): player answered right while AI missed (zero combat damage change)
      if (!r2.isCorrect) {
        p1.counterHits = (p1.counterHits ?? 0) + 1;
      }
      if (!r1.isPerfect && r1.ratio > 0.68 && p2.hp > 0 && r2.isCorrect) {
        applyAttack('p2', false, true, 0.55, false);
      }
    } else {
      applyWhiff('p1');
      applyAttack('p2', false, true, 0.92, true);
    }
  } else {
    if (r1.isCorrect && r2.isCorrect) {
      const p1First = params.p1Ans.elapsedMs <= params.p2Ans.elapsedMs;
      const first: Side = p1First ? 'p1' : 'p2';
      const second: Side = p1First ? 'p2' : 'p1';
      const firstPerf = p1First ? r1.isPerfect : r2.isPerfect;
      const secondPerf = p1First ? r2.isPerfect : r1.isPerfect;
      applyAttack(first, firstPerf, false, 1.08, true);
      const secondFighter = second === 'p1' ? p1 : p2;
      if (secondFighter.hp > 0) {
        applyAttack(second, secondPerf, false, 0.85, true);
      }
    } else if (r1.isCorrect && !r2.isCorrect) {
      applyWhiff('p2');
      applyAttack('p1', r1.isPerfect, true, 1.0, true);
    } else if (!r1.isCorrect && r2.isCorrect) {
      applyWhiff('p1');
      applyAttack('p2', r2.isPerfect, true, 1.0, true);
    } else {
      applyWhiff('p1');
      applyWhiff('p2');
    }
  }

  const { roundWinner, matchWinner } = finalizeWinners(p1, p2);
  if (r1.isCorrect && r1.remainingMs < 1000 && roundWinner === 'p1') {
    p1.koUnder1Sec = true;
  }
  if (r2.isCorrect && r2.remainingMs < 1000 && roundWinner === 'p2') {
    p2.koUnder1Sec = true;
  }
  const hasUlt = events.some((e) => e.kind === 'ultimate');
  return {
    events,
    p1,
    p2,
    correctIndex: params.correctIndex,
    explanation: params.explanation,
    p1Choice: params.p1Ans.choice,
    p2Choice: params.p2Ans.choice,
    p1ElapsedMs: params.p1Ans.elapsedMs,
    p2ElapsedMs: params.p2Ans.elapsedMs,
    roundWinner,
    matchWinner,
    showcaseMs: hasUlt ? COMBAT_CONFIG.ULTIMATE_SHOWCASE_MS : COMBAT_CONFIG.SHOWCASE_MS,
  };
}

export function resolveTimeoutRound(p1Prev: FighterState, p2Prev: FighterState): {
  p1: FighterState;
  p2: FighterState;
  roundWinner: Side | 'draw';
  matchWinner: Side | null;
} {
  const p1 = { ...p1Prev };
  const p2 = { ...p2Prev };
  let roundWinner: Side | 'draw' = 'draw';
  if (p1.hp > p2.hp) {
    roundWinner = 'p1';
    p1.roundsWon += 1;
  } else if (p2.hp > p1.hp) {
    roundWinner = 'p2';
    p2.roundsWon += 1;
  }
  const matchWinner: Side | null =
    p1.roundsWon >= COMBAT_CONFIG.ROUNDS_TO_WIN
      ? 'p1'
      : p2.roundsWon >= COMBAT_CONFIG.ROUNDS_TO_WIN
        ? 'p2'
        : null;
  return { p1, p2, roundWinner, matchWinner };
}
