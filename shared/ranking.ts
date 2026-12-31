/**
 * Ranked Progression, Hidden ELO, Knowledge Point (KP), 90-Day Season & Top 100 Leaderboard Logic
 * for Đấu Trường Tri Thức / Knowledge Arena.
 *
 * Strictly applies ONLY to Gmail-authenticated players in the first match of Online Quick Match
 * (never Private Rooms, Join-by-Code, or Quick Match rematches).
 */

import type { Language } from './i18n';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getRankVnDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs + VN_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type RankTierId = 'novice' | 'scholar' | 'expert' | 'master' | 'sage';

export interface RankSubTitleDef {
  /** Global mastery index 1..25 (1 = Awareness .. 25 = Apotheosis) */
  order: number;
  tierIndex: number; // 0..4
  tierId: RankTierId;
  subIndex: number; // 0..4 inside tier
  id: string;
  nameEn: string;
  nameVi: string;
}

export interface RankTierDef {
  index: number; // 0..4
  id: RankTierId;
  nameEn: string;
  nameVi: string;
  journeyVi: string;
  journeyEn: string;
  accent: string;
  accent2: string;
  bgTint: string;
  borderHex: string;
  badgeGlyph: string;
  titles: RankSubTitleDef[];
}

export const RANKING_RULES = {
  WINS_PER_TITLE: 5,
  TITLES_PER_TIER: 5,
  TOTAL_TIERS: 5,
  TOTAL_TITLES: 25,
  KP_PER_TITLE: 1000,
  INITIAL_HIDDEN_ELO: 1200,
  MIN_HIDDEN_ELO: 600,
  MAX_HIDDEN_ELO: 2800,
  SEASON_DURATION_DAYS: 90,
  SEASON_RESET_DROP_TIERS: 2,
  QUEUE_AI_PROMPT_SECONDS: 120,
  LEADERBOARD_LIMIT: 100,
  /** Minimum total turns in a match to award Knowledge Points (prevents instant-forfeit KP farming). */
  MIN_TURNS_FOR_KP: 3,
} as const;

/** Fixed UTC+7 anchor for Season 1: 2026-12-31 00:00:00 Vietnam time (UTC+7 = 2026-12-30T17:00:00Z). */
export const SEASON_1_START_MS = Date.UTC(2026, 11, 30, 17, 0, 0);
export const SEASON_DURATION_MS = RANKING_RULES.SEASON_DURATION_DAYS * 24 * 60 * 60 * 1000;

interface RawTierSpec {
  id: RankTierId;
  nameEn: string;
  nameVi: string;
  journeyVi: string;
  journeyEn: string;
  accent: string;
  accent2: string;
  bgTint: string;
  borderHex: string;
  badgeGlyph: string;
  titles: Array<[string, string]>; // [English, Vietnamese]
}

const RAW_TIERS: RawTierSpec[] = [
  {
    id: 'novice',
    nameEn: 'NOVICE',
    nameVi: 'Người mới',
    journeyVi: 'Hành trình tiếp nhận tri thức',
    journeyEn: 'Journey of Receiving Knowledge',
    accent: '#38BDF8',
    accent2: '#BAE6FD',
    bgTint: 'rgba(56, 189, 248, 0.16)',
    borderHex: '#0284C7',
    badgeGlyph: '◈',
    titles: [
      ['Awareness', 'Nhận thức'],
      ['Discovery', 'Khám phá'],
      ['Curiosity', 'Tò mò'],
      ['Comprehension', 'Thấu hiểu'],
      ['Foundation', 'Nền tảng'],
    ],
  },
  {
    id: 'scholar',
    nameEn: 'SCHOLAR',
    nameVi: 'Học giả',
    journeyVi: 'Hành trình mở rộng hiểu biết',
    journeyEn: 'Journey of Expanding Understanding',
    accent: '#10B981',
    accent2: '#A7F3D0',
    bgTint: 'rgba(16, 185, 129, 0.16)',
    borderHex: '#047857',
    badgeGlyph: '✦',
    titles: [
      ['Learning', 'Học hỏi'],
      ['Insight', 'Khai ngộ'],
      ['Perception', 'Nhận thức sâu'],
      ['Knowledge', 'Tri thức'],
      ['Erudition', 'Uyên bác'],
    ],
  },
  {
    id: 'expert',
    nameEn: 'EXPERT',
    nameVi: 'Chuyên gia',
    journeyVi: 'Hành trình làm chủ tri thức',
    journeyEn: 'Journey of Mastering Knowledge',
    accent: '#A855F7',
    accent2: '#E9D5FF',
    bgTint: 'rgba(168, 85, 247, 0.18)',
    borderHex: '#7E22CE',
    badgeGlyph: '❖',
    titles: [
      ['Proficiency', 'Thành thạo'],
      ['Competence', 'Năng lực'],
      ['Precision', 'Chính xác'],
      ['Acumen', 'Sắc bén'],
      ['Expertise', 'Chuyên môn'],
    ],
  },
  {
    id: 'master',
    nameEn: 'MASTER',
    nameVi: 'Bậc thầy',
    journeyVi: 'Hành trình đạt đến tinh thông',
    journeyEn: 'Journey of Achieving Mastery',
    accent: '#FF2A85',
    accent2: '#FBCFE8',
    bgTint: 'rgba(255, 42, 133, 0.18)',
    borderHex: '#BE185D',
    badgeGlyph: '♛',
    titles: [
      ['Enlightenment', 'Giác ngộ'],
      ['Discernment', 'Minh định'],
      ['Profundity', 'Thâm sâu'],
      ['Mastery', 'Tinh thông'],
      ['Transcendence', 'Siêu việt'],
    ],
  },
  {
    id: 'sage',
    nameEn: 'SAGE',
    nameVi: 'Hiền triết',
    journeyVi: 'Hành trình chạm đến trí tuệ tối thượng',
    journeyEn: 'Journey to Supreme Wisdom',
    accent: '#FFE600',
    accent2: '#FEF08A',
    bgTint: 'rgba(255, 230, 0, 0.20)',
    borderHex: '#D97706',
    badgeGlyph: '☀',
    titles: [
      ['Wisdom', 'Trí tuệ'],
      ['Revelation', 'Khải thị'],
      ['Illumination', 'Minh triết'],
      ['Omniscience', 'Toàn tri'],
      ['Apotheosis', 'Thần thánh hóa'],
    ],
  },
];

export const RANK_TIERS: RankTierDef[] = RAW_TIERS.map((t, tierIndex) => ({
  index: tierIndex,
  id: t.id,
  nameEn: t.nameEn,
  nameVi: t.nameVi,
  journeyVi: t.journeyVi,
  journeyEn: t.journeyEn,
  accent: t.accent,
  accent2: t.accent2,
  bgTint: t.bgTint,
  borderHex: t.borderHex,
  badgeGlyph: t.badgeGlyph,
  titles: t.titles.map(([nameEn, nameVi], subIndex) => ({
    order: tierIndex * 5 + subIndex + 1,
    tierIndex,
    tierId: t.id,
    subIndex,
    id: `${t.id}_${subIndex + 1}`,
    nameEn,
    nameVi,
  })),
}));

export const ALL_RANK_TITLES: RankSubTitleDef[] = RANK_TIERS.flatMap((t) => t.titles);

export interface SeasonInfo {
  seasonNumber: number;
  startMs: number;
  endMs: number;
  daysRemaining: number;
  startDateKey: string;
  endDateKey: string;
}

export function getCurrentSeasonInfo(nowMs = Date.now()): SeasonInfo {
  const elapsed = Math.max(0, nowMs - SEASON_1_START_MS);
  const seasonIndex = Math.floor(elapsed / SEASON_DURATION_MS);
  const seasonNumber = seasonIndex + 1;
  const startMs = SEASON_1_START_MS + seasonIndex * SEASON_DURATION_MS;
  const endMs = startMs + SEASON_DURATION_MS;
  const daysRemaining = Math.max(1, Math.ceil((endMs - nowMs) / (24 * 60 * 60 * 1000)));
  return {
    seasonNumber,
    startMs,
    endMs,
    daysRemaining,
    startDateKey: getRankVnDateKey(startMs),
    endDateKey: getRankVnDateKey(endMs - 1000),
  };
}

export interface LastSeasonSummary {
  seasonNumber: number;
  peakTierIndex: number;
  peakMasteredCount: number;
  finalSeasonKp: number;
}

export interface PlayerRankingState {
  seasonNumber: number;
  /** Total mastered rank titles in current season: 0..25 (every 5 mastered titles = next Rank Tier). */
  masteredCount: number;
  /** Peak mastered titles achieved during current season (0..25). */
  peakMasteredCount: number;
  /** Cumulative ranked wins toward the NEXT title (0..4; reaching 5 masters a title and wraps). */
  winsInTitle: number;
  /** Current Knowledge Point buffer toward the NEXT bonus title (0..999; reaching 1,000 masters a title). */
  kpBuffer: number;
  /** Total Knowledge Points earned across the current season (used for Top 100 tiebreaking). */
  seasonKpTotal: number;
  /** Hidden matchmaking ELO (never displayed publicly in UI). */
  hiddenElo: number;
  seasonMatches: number;
  seasonWins: number;
  seasonLosses: number;
  /** Last processed ranked match IDs (bounded ring buffer) to guarantee idempotency. */
  recentMatchIds: string[];
  lastSeason?: LastSeasonSummary;
  updatedAt: number;
}

/** Public rank summary safe to share across sockets and leaderboard (strictly excludes hiddenElo). */
export interface PublicRankBadgeInfo {
  seasonNumber: number;
  tierIndex: number;
  tierId: RankTierId;
  masteredCount: number;
  winsInTitle: number;
  kpBuffer: number;
  seasonKpTotal: number;
}

/** Authoritative per-player quiz performance recorded by the server during a Ranked Quick Match. */
export interface RankMatchPerformance {
  matchId: string;
  easyCorrect: number;
  mediumCorrect: number;
  hardCorrect: number;
  totalAnswered: number;
  totalCorrect: number;
  /** Average speed ratio on correct answers: 0.0 (slowest) .. 1.0 (instant). */
  avgSpeedRatio: number;
  opponentHiddenElo: number;
  totalMatchTurns: number;
  selfForfeit: boolean;
  won: boolean;
  draw?: boolean;
}

export interface KnowledgePointBreakdown {
  totalKp: number;
  difficultyBaseKp: number;
  accuracyPct: number;
  accuracyMultiplier: number;
  avgSpeedPct: number;
  speedBonusKp: number;
  outcomeBonusKp: number;
}

export interface RankedMatchOutcome {
  applied: boolean;
  seasonNumber: number;
  kpBreakdown: KnowledgePointBreakdown;
  winsDelta: number; // +1 on win, -1 (clamped at 0) on loss, 0 on draw
  protectedFromDemotion: boolean;
  titlesMasteredByWins: number;
  titlesMasteredByKp: number;
  newlyMasteredTitles: RankSubTitleDef[];
  promotedTier: RankTierDef | null;
  tierBefore: RankTierDef;
  tierAfter: RankTierDef;
  masteredBefore: number;
  masteredAfter: number;
  winsInTitleAfter: number;
  kpBufferAfter: number;
  seasonKpTotalAfter: number;
}

export interface LeaderboardEntry {
  rank: number; // 1..100
  uid: string;
  displayName: string;
  avatar: string;
  level: number;
  equippedTitleId: string | null;
  tierIndex: number;
  tierId: RankTierId;
  masteredCount: number;
  winsInTitle: number;
  seasonKpTotal: number;
  seasonWins: number;
  seasonMatches: number;
  winRate: number;
}

export interface DailyLeaderboardSnapshot {
  season: SeasonInfo;
  dateKey: string;
  generatedAt: number;
  nextRefreshDateKey: string;
  totalRankedPlayers: number;
  entries: LeaderboardEntry[];
}

export function createDefaultRankingState(nowMs = Date.now()): PlayerRankingState {
  const season = getCurrentSeasonInfo(nowMs);
  return {
    seasonNumber: season.seasonNumber,
    masteredCount: 0,
    peakMasteredCount: 0,
    winsInTitle: 0,
    kpBuffer: 0,
    seasonKpTotal: 0,
    hiddenElo: RANKING_RULES.INITIAL_HIDDEN_ELO,
    seasonMatches: 0,
    seasonWins: 0,
    seasonLosses: 0,
    recentMatchIds: [],
    updatedAt: nowMs,
  };
}

/**
 * Normalizes stored ranking state and applies the 90-day seasonal soft reset (-2 major Rank Tiers
 * & compressed hidden ELO) whenever the player enters a newer season.
 */
export function normalizeRankingState(raw: Partial<PlayerRankingState> | undefined, nowMs = Date.now()): PlayerRankingState {
  const currentSeason = getCurrentSeasonInfo(nowMs);
  if (!raw || typeof raw !== 'object') {
    return createDefaultRankingState(nowMs);
  }

  const baseElo = Number.isFinite(Number(raw.hiddenElo))
    ? Math.max(RANKING_RULES.MIN_HIDDEN_ELO, Math.min(RANKING_RULES.MAX_HIDDEN_ELO, Math.round(Number(raw.hiddenElo))))
    : RANKING_RULES.INITIAL_HIDDEN_ELO;
  const mastered = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(Number(raw.masteredCount) || 0)));
  const peakMastered = Math.max(
    mastered,
    Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(Number(raw.peakMasteredCount) || 0)),
  );
  const storedSeason = Math.max(1, Math.floor(Number(raw.seasonNumber) || currentSeason.seasonNumber));

  // If the 90-day season has rolled over -> drop 2 major rank tiers & compress hidden ELO correspondingly
  if (storedSeason < currentSeason.seasonNumber) {
    const prevTierIndex = getRankTierIndex(mastered);
    const seasonsElapsed = currentSeason.seasonNumber - storedSeason;
    const totalDrop = RANKING_RULES.SEASON_RESET_DROP_TIERS * seasonsElapsed;
    const newTierIndex = Math.max(0, prevTierIndex - totalDrop);
    const newMasteredCount = newTierIndex * RANKING_RULES.TITLES_PER_TIER;
    // Compress hidden ELO proportionally toward 1200 (keeps strong players separated while matching -2 tier drop)
    const decayFactor = Math.pow(0.45, seasonsElapsed);
    const tierAnchorElo = RANKING_RULES.INITIAL_HIDDEN_ELO + newTierIndex * 110;
    const compressedElo = Math.round(tierAnchorElo + (baseElo - RANKING_RULES.INITIAL_HIDDEN_ELO) * decayFactor);
    const newHiddenElo = Math.max(950, Math.min(1850, compressedElo));

    return {
      seasonNumber: currentSeason.seasonNumber,
      masteredCount: newMasteredCount,
      peakMasteredCount: newMasteredCount,
      winsInTitle: 0,
      kpBuffer: 0,
      seasonKpTotal: 0,
      hiddenElo: newHiddenElo,
      seasonMatches: 0,
      seasonWins: 0,
      seasonLosses: 0,
      recentMatchIds: [],
      lastSeason: {
        seasonNumber: storedSeason,
        peakTierIndex: getRankTierIndex(peakMastered),
        peakMasteredCount: peakMastered,
        finalSeasonKp: Math.max(0, Math.round(Number(raw.seasonKpTotal) || 0)),
      },
      updatedAt: nowMs,
    };
  }

  return {
    seasonNumber: currentSeason.seasonNumber,
    masteredCount: mastered,
    peakMasteredCount: peakMastered,
    winsInTitle: Math.max(0, Math.min(RANKING_RULES.WINS_PER_TITLE - 1, Math.floor(Number(raw.winsInTitle) || 0))),
    kpBuffer: Math.max(0, Math.min(RANKING_RULES.KP_PER_TITLE - 1, Math.floor(Number(raw.kpBuffer) || 0))),
    seasonKpTotal: Math.max(0, Math.round(Number(raw.seasonKpTotal) || 0)),
    hiddenElo: baseElo,
    seasonMatches: Math.max(0, Math.floor(Number(raw.seasonMatches) || 0)),
    seasonWins: Math.max(0, Math.floor(Number(raw.seasonWins) || 0)),
    seasonLosses: Math.max(0, Math.floor(Number(raw.seasonLosses) || 0)),
    recentMatchIds: Array.isArray(raw.recentMatchIds)
      ? raw.recentMatchIds.filter((x): x is string => typeof x === 'string').slice(-30)
      : [],
    ...(raw.lastSeason ? { lastSeason: raw.lastSeason } : {}),
    updatedAt: Number(raw.updatedAt) || nowMs,
  };
}

export function getRankTierIndex(masteredCount: number): number {
  const m = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount)));
  return Math.min(RANKING_RULES.TOTAL_TIERS - 1, Math.floor(m / RANKING_RULES.TITLES_PER_TIER));
}

export function getRankTier(masteredCount: number): RankTierDef {
  return RANK_TIERS[getRankTierIndex(masteredCount)];
}

/** Latest mastered rank title (or null if 0 titles mastered yet). */
export function getLatestMasteredTitle(masteredCount: number): RankSubTitleDef | null {
  const m = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount)));
  if (m <= 0) return null;
  return ALL_RANK_TITLES[m - 1] ?? null;
}

/** Next rank title the player is currently working to master (or null if already max Apotheosis 25/25). */
export function getNextTargetTitle(masteredCount: number): RankSubTitleDef | null {
  const m = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount)));
  if (m >= RANKING_RULES.TOTAL_TITLES) return null;
  return ALL_RANK_TITLES[m] ?? null;
}

/** Number of mastered titles inside the player's current Rank Tier (0..5; 5 only at max Sage 25/25). */
export function getTitlesMasteredInCurrentTier(masteredCount: number): number {
  const m = Math.max(0, Math.min(RANKING_RULES.TOTAL_TITLES, Math.floor(masteredCount)));
  if (m >= RANKING_RULES.TOTAL_TITLES) return RANKING_RULES.TITLES_PER_TIER;
  return m % RANKING_RULES.TITLES_PER_TIER;
}

export function toPublicRankBadge(ranking: PlayerRankingState | undefined): PublicRankBadgeInfo {
  const r = normalizeRankingState(ranking);
  const tier = getRankTier(r.masteredCount);
  return {
    seasonNumber: r.seasonNumber,
    tierIndex: tier.index,
    tierId: tier.id,
    masteredCount: r.masteredCount,
    winsInTitle: r.winsInTitle,
    kpBuffer: r.kpBuffer,
    seasonKpTotal: r.seasonKpTotal,
  };
}

export function formatRankTierLabel(tier: RankTierDef, lang: Language): string {
  return lang === 'en' ? tier.nameEn : `${tier.nameEn} – ${tier.nameVi}`;
}

export function formatRankTitleLabel(title: RankSubTitleDef, lang: Language): string {
  return lang === 'en' ? title.nameEn : `${title.nameEn} – ${title.nameVi}`;
}

/**
 * Calculates Knowledge Points (KP) earned from a Ranked Quick Match on BOTH wins and losses:
 *  - Difficulty-weighted correct answers: Easy=10, Medium=18, Hard=28
 *  - Accuracy multiplier (correct / totalAnswered): 0.55x .. 1.20x
 *  - Answer speed bonus (faster correct answers earn up to +45% bonus)
 *  - Small +25 KP completion bonus on Victory (0 penalty on Loss so strong quiz play always progresses!)
 */
export function calculateKnowledgePoints(perf: RankMatchPerformance): KnowledgePointBreakdown {
  const totalAnswered = Math.max(0, Math.round(perf.totalAnswered || 0));
  const easyCorrect = Math.max(0, Math.round(perf.easyCorrect || 0));
  const mediumCorrect = Math.max(0, Math.round(perf.mediumCorrect || 0));
  const hardCorrect = Math.max(0, Math.round(perf.hardCorrect || 0));
  const totalCorrect = Math.min(
    totalAnswered,
    Math.max(0, Math.round(perf.totalCorrect || easyCorrect + mediumCorrect + hardCorrect)),
  );
  const speedRatio = Math.max(0, Math.min(1, Number.isFinite(perf.avgSpeedRatio) ? perf.avgSpeedRatio : 0));

  // Reject instant-forfeit matches (< 3 total turns) from awarding KP
  if (
    totalAnswered === 0 ||
    totalCorrect === 0 ||
    perf.totalMatchTurns < RANKING_RULES.MIN_TURNS_FOR_KP ||
    (perf.selfForfeit && totalAnswered < 3)
  ) {
    return {
      totalKp: 0,
      difficultyBaseKp: 0,
      accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
      accuracyMultiplier: 0.55,
      avgSpeedPct: Math.round(speedRatio * 100),
      speedBonusKp: 0,
      outcomeBonusKp: 0,
    };
  }

  // Fallback if legacy caller provided only totalCorrect without difficulty split
  const accounted = easyCorrect + mediumCorrect + hardCorrect;
  const fallbackMedium = accounted === 0 ? totalCorrect : Math.max(0, totalCorrect - accounted);
  const difficultyBaseKp = easyCorrect * 10 + (mediumCorrect + fallbackMedium) * 18 + hardCorrect * 28;

  const accuracyRatio = Math.max(0, Math.min(1, totalCorrect / Math.max(1, totalAnswered)));
  const accuracyMultiplier = Number((0.55 + 0.65 * accuracyRatio).toFixed(3));
  const scaledBase = difficultyBaseKp * accuracyMultiplier;
  const speedBonusKp = Math.round(scaledBase * 0.45 * speedRatio);
  const outcomeBonusKp = perf.won ? 25 : 0;

  const totalKp = Math.max(10, Math.min(450, Math.round(scaledBase + speedBonusKp + outcomeBonusKp)));

  return {
    totalKp,
    difficultyBaseKp,
    accuracyPct: Math.round(accuracyRatio * 100),
    accuracyMultiplier,
    avgSpeedPct: Math.round(speedRatio * 100),
    speedBonusKp,
    outcomeBonusKp,
  };
}

/** Standard hidden Elo update (higher K=36 during first 15 placement matches, then K=24). */
export function computeUpdatedHiddenElo(
  myElo: number,
  opponentElo: number,
  score: 1 | 0.5 | 0,
  matchesPlayed: number,
): number {
  const k = matchesPlayed < 15 ? 36 : 24;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - myElo) / 400));
  const next = Math.round(myElo + k * (score - expected));
  return Math.max(RANKING_RULES.MIN_HIDDEN_ELO, Math.min(RANKING_RULES.MAX_HIDDEN_ELO, next));
}

/**
 * Applies a single verified Ranked Quick Match to a Gmail player's ranking state:
 * - Win: +1 cumulative win (5 wins -> master next title), hidden ELO up, +KP
 * - Loss: -1 cumulative win inside current title (clamped at 0, NEVER demotes major rank tier or mastered titles),
 *         hidden ELO down, STILL earns +KP!
 * - KP reaching 1,000 automatically converts into mastering the next Rank Title!
 */
export function applyRankedMatchResult(
  currentState: PlayerRankingState | undefined,
  perf: RankMatchPerformance,
  nowMs = Date.now(),
): { ranking: PlayerRankingState; outcome: RankedMatchOutcome } {
  const state = normalizeRankingState(currentState, nowMs);
  const tierBefore = getRankTier(state.masteredCount);
  const masteredBefore = state.masteredCount;

  // Idempotency guard: never apply the same matchId twice
  if (perf.matchId && state.recentMatchIds.includes(perf.matchId)) {
    return {
      ranking: state,
      outcome: {
        applied: false,
        seasonNumber: state.seasonNumber,
        kpBreakdown: calculateKnowledgePoints(perf),
        winsDelta: 0,
        protectedFromDemotion: false,
        titlesMasteredByWins: 0,
        titlesMasteredByKp: 0,
        newlyMasteredTitles: [],
        promotedTier: null,
        tierBefore,
        tierAfter: tierBefore,
        masteredBefore,
        masteredAfter: masteredBefore,
        winsInTitleAfter: state.winsInTitle,
        kpBufferAfter: state.kpBuffer,
        seasonKpTotalAfter: state.seasonKpTotal,
      },
    };
  }

  const kpBreakdown = calculateKnowledgePoints(perf);
  const score: 1 | 0.5 | 0 = perf.draw ? 0.5 : perf.won ? 1 : 0;
  const newHiddenElo = computeUpdatedHiddenElo(
    state.hiddenElo,
    perf.opponentHiddenElo || RANKING_RULES.INITIAL_HIDDEN_ELO,
    score,
    state.seasonMatches,
  );

  let masteredCount = state.masteredCount;
  let winsInTitle = state.winsInTitle;
  let kpBuffer = state.kpBuffer + kpBreakdown.totalKp;
  const seasonKpTotal = state.seasonKpTotal + kpBreakdown.totalKp;

  let winsDelta = 0;
  let protectedFromDemotion = false;
  let titlesMasteredByWins = 0;
  let titlesMasteredByKp = 0;
  const newlyMasteredTitles: RankSubTitleDef[] = [];

  if (perf.won) {
    winsInTitle += 1;
    winsDelta = 1;
    if (winsInTitle >= RANKING_RULES.WINS_PER_TITLE) {
      if (masteredCount < RANKING_RULES.TOTAL_TITLES) {
        masteredCount += 1;
        titlesMasteredByWins += 1;
        const gained = ALL_RANK_TITLES[masteredCount - 1];
        if (gained) newlyMasteredTitles.push(gained);
      }
      winsInTitle -= RANKING_RULES.WINS_PER_TITLE;
    }
  } else if (!perf.draw) {
    if (winsInTitle > 0) {
      winsInTitle -= 1;
      winsDelta = -1;
    } else {
      // At 0 wins in current title: protected from dropping major Rank Tier or losing mastered titles!
      winsDelta = 0;
      protectedFromDemotion = true;
    }
  }

  // Convert every 1,000 Knowledge Points into mastering a new Rank Title (works on both Win & Loss!)
  while (kpBuffer >= RANKING_RULES.KP_PER_TITLE) {
    kpBuffer -= RANKING_RULES.KP_PER_TITLE;
    if (masteredCount < RANKING_RULES.TOTAL_TITLES) {
      masteredCount += 1;
      titlesMasteredByKp += 1;
      const gained = ALL_RANK_TITLES[masteredCount - 1];
      if (gained) newlyMasteredTitles.push(gained);
    }
  }

  const tierAfter = getRankTier(masteredCount);
  const promotedTier = tierAfter.index > tierBefore.index ? tierAfter : null;

  const recentMatchIds = perf.matchId
    ? [...state.recentMatchIds.slice(-29), perf.matchId]
    : state.recentMatchIds;

  const nextRanking: PlayerRankingState = {
    seasonNumber: state.seasonNumber,
    masteredCount,
    peakMasteredCount: Math.max(state.peakMasteredCount, masteredCount),
    winsInTitle: Math.max(0, Math.min(RANKING_RULES.WINS_PER_TITLE - 1, winsInTitle)),
    kpBuffer: Math.max(0, Math.min(RANKING_RULES.KP_PER_TITLE - 1, kpBuffer)),
    seasonKpTotal,
    hiddenElo: newHiddenElo,
    seasonMatches: state.seasonMatches + 1,
    seasonWins: state.seasonWins + (perf.won ? 1 : 0),
    seasonLosses: state.seasonLosses + (!perf.won && !perf.draw ? 1 : 0),
    recentMatchIds,
    ...(state.lastSeason ? { lastSeason: state.lastSeason } : {}),
    updatedAt: nowMs,
  };

  return {
    ranking: nextRanking,
    outcome: {
      applied: true,
      seasonNumber: nextRanking.seasonNumber,
      kpBreakdown,
      winsDelta,
      protectedFromDemotion,
      titlesMasteredByWins,
      titlesMasteredByKp,
      newlyMasteredTitles,
      promotedTier,
      tierBefore,
      tierAfter,
      masteredBefore,
      masteredAfter: masteredCount,
      winsInTitleAfter: nextRanking.winsInTitle,
      kpBufferAfter: nextRanking.kpBuffer,
      seasonKpTotalAfter: nextRanking.seasonKpTotal,
    },
  };
}

/** Deterministic comparator for Top 100 Leaderboard sorting. */
export function compareLeaderboardEntries(a: Omit<LeaderboardEntry, 'rank'>, b: Omit<LeaderboardEntry, 'rank'>): number {
  if (b.masteredCount !== a.masteredCount) return b.masteredCount - a.masteredCount;
  if (b.winsInTitle !== a.winsInTitle) return b.winsInTitle - a.winsInTitle;
  if (b.seasonKpTotal !== a.seasonKpTotal) return b.seasonKpTotal - a.seasonKpTotal;
  if (b.winRate !== a.winRate) return b.winRate - a.winRate;
  if (b.seasonWins !== a.seasonWins) return b.seasonWins - a.seasonWins;
  return a.uid.localeCompare(b.uid);
}

/** Dynamic hidden-ELO matching tolerance based on longest queue wait time (bypassed when population is small). */
export function getEloMatchTolerance(maxWaitSec: number, queueSize: number): number {
  // Low population bypass: if <= 2 players are in queue, allow a brief 2.5s window for close-ELO peers, then ignore ELO completely!
  if (queueSize <= 2) return maxWaitSec >= 2.5 ? Number.POSITIVE_INFINITY : 150;
  if (maxWaitSec < 15) return 150;
  if (maxWaitSec < 40) return 350;
  if (maxWaitSec < 75) return 700;
  return Number.POSITIVE_INFINITY;
}
