import { FIELD_IDS, type FieldId } from './fields';
import {
  ACHIEVEMENT_MAP,
  CHEST_MAP,
  DAILY_MISSION_MAP,
  MISSIONS_CONFIG,
  ONBOARDING_MISSION_MAP,
  THEME_ID_TO_FIELD,
  TITLE_MAP,
  WEEKLY_MISSION_MAP,
  type AchievementTierDef,
  type DailyMissionDef,
  type OnboardingMissionDef,
  type PermanentAchievementDef,
  type TitleDef,
  type WeeklyMissionDef,
} from './missionsConfig';
import {
  applyRankedMatchResult,
  createDefaultRankingState,
  normalizeRankingState,
  type PlayerRankingState,
  type RankedMatchOutcome,
  type RankMatchPerformance,
} from './ranking';
import type { Catalog } from './types';

export const ECONOMY = {
  FREE_CHARS_PER_FIELD: 4,
  FREE_ARENAS_PER_FIELD: 4,
  CHAR_PRICE: MISSIONS_CONFIG.currency.hero_unlock_cost_kc || 350,
  ARENA_PRICE: 250,
  WIN_EXP: 120,
  WIN_KC: 100,
  LOSS_EXP: 60,
  LOSS_KC: 0,
  MAX_LEVEL: MISSIONS_CONFIG.leveling.max_level || 50,
} as const;

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Returns Vietnam timezone (UTC+7) YYYY-MM-DD key so 00:00 daily reset is identical across Android, Web, and Server. */
export function getVnDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs + VN_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Returns Monday YYYY-MM-DD key of the current Vietnam week (resets Monday 00:00 VN). */
export function getVnWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs + VN_OFFSET_MS);
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + diffToMon);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Picks 6 daily missions deterministically for `(dateKey, uid)` from the 10-mission pool,
 * always guaranteeing at least `daily_min_offline_missions` (2) offline-completable missions.
 */
export function pickDailyMissionIds(dateKey: string, uid: string): string[] {
  const pool = [...MISSIONS_CONFIG.missions.daily_pool];
  const targetSize = Math.min(pool.length, MISSIONS_CONFIG.rules.daily_active_pool_size || 6);
  const minOffline = MISSIONS_CONFIG.rules.daily_min_offline_missions || 2;
  const rng = mulberry32(hashSeed(`${dateKey}:${uid}:daily_v1`));

  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const picked = pool.slice(0, targetSize);
  const offlineCount = picked.filter((m) => m.mode !== 'online').length;
  if (offlineCount < minOffline) {
    const remainingOffline = pool.slice(targetSize).filter((m) => m.mode !== 'online');
    let needed = minOffline - offlineCount;
    for (let i = picked.length - 1; i >= 0 && needed > 0 && remainingOffline.length > 0; i--) {
      if (picked[i].mode === 'online') {
        picked[i] = remainingOffline.shift()!;
        needed -= 1;
      }
    }
  }
  return picked.map((m) => m.id);
}

/** Exact 50-level EXP requirement table from nhiem_vu_va_42_danh_hieu_dau_truong_tri_thuc.json. */
export function expForNextLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  if (lv >= ECONOMY.MAX_LEVEL) return 0;
  const entry = MISSIONS_CONFIG.leveling.levels[lv - 1];
  if (entry) return entry.exp_to_next;
  if (lv <= 10) return 200 + lv * 80;
  if (lv <= 30) return 1000 + (lv - 10) * 150;
  return 4000 + (lv - 30) * 250;
}

/** Exact Know Coin reward when reaching `newLevel` (+50 KC, +150 KC at milestone levels 5/10/15/20/25/30/40/50). */
export function levelUpKcReward(newLevel: number): number {
  const lv = Math.max(1, Math.min(ECONOMY.MAX_LEVEL, Math.floor(newLevel)));
  const entry = MISSIONS_CONFIG.leveling.levels[lv - 1];
  return entry ? entry.reward_kc : 50;
}

export function isMilestoneLevel(level: number): boolean {
  const entry = MISSIONS_CONFIG.leveling.levels[Math.floor(level) - 1];
  return Boolean(entry?.is_milestone);
}

// ==================== LEGACY COMPATIBILITY EXPORTS ====================

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  category: 'daily' | 'achievement';
  target: number;
  expReward: number;
  kcReward: number;
  metric: 'matches' | 'correct' | 'maxCombo' | 'wins' | 'perfects' | 'ultimates' | 'fieldsCount' | 'onlineMatches';
}

export const MISSIONS: MissionDef[] = [];

export interface FieldStats {
  matches: number;
  wins: number;
  answered: number;
  correct: number;
}

export interface MissionState {
  progress: number;
  claimed: boolean;
}

export interface DailyCounters {
  matches: number;
  wins: number;
  correct: number;
  perfects: number;
  comboX3: number;
  ultimates: number;
  onlineMatches: number;
  themesPlayed: FieldId[];
  defenseOrHeal: number;
  crits: number;
}

export interface WeeklyCounters {
  correct: number;
  themesWon: FieldId[];
  perfects: number;
  bestWinStreak: number;
  currentWinStreak: number;
  onlineMatches: number;
  onlineWins: number;
  ultimates: number;
  chest100Claims: number;
}

export interface TitleUnlockState {
  unlocked: boolean;
  rewardClaimed: boolean;
  unlockedAt?: number;
}

export interface ProgressionState {
  daily: {
    dateKey: string;
    activeIds: string[];
    activityPoints: number;
    claimedIds: string[];
    chestsClaimed: string[];
    counters: DailyCounters;
  };
  weekly: {
    weekKey: string;
    claimedIds: string[];
    counters: WeeklyCounters;
  };
  onboarding: {
    loginDays: string[];
    claimedIds: string[];
  };
  /** Key: ACH_01..ACH_08 -> number of tiers claimed (0 = none, 1 = Dong, 2 = Bac, 3 = Vang all done). */
  achievements: Record<string, number>;
  /** Key: TITLE_* -> unlock + reward claim status. */
  titles: Record<string, TitleUnlockState>;
  antiCheat: {
    privateOpponentWinsDateKey: string;
    privateOpponentWinsToday: Record<string, number>;
  };
}

export interface PlayerStats {
  totalMatches: number;
  wins: number;
  losses: number;
  offlineWins: number;
  onlineWins: number;
  totalAnswered: number;
  totalCorrect: number;
  maxCombo: number;
  perfectHits: number;
  ultimatesUsed: number;
  onlineMatches: number;
  currentWinStreak: number;
  bestWinStreak: number;
  onlineWinStreak: number;
  bestOnlineWinStreak: number;
  totalCounters: number;
  totalArmorBreaks: number;
  totalCrits: number;
  totalDefenseOrHeal: number;
  fightersPurchased: number;
  /** Single-match achievement records powering Branch 2 & Branch 5 titles */
  bestSingleMatchPerfects: number;
  hasPerfectAccuracyWin8: boolean;
  hasFlawlessWin: boolean;
  hasComebackBelow10Win: boolean;
  hasKoUnder1Sec: boolean;
  hasWinAfter3WrongStreak: boolean;
  fieldsPlayed: FieldId[];
  fieldsWon: FieldId[];
  byField: Record<FieldId, FieldStats>;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  avatar: string;
  level: number;
  exp: number;
  knowCoins: number;
  equippedTitleId: string | null;
  stats: PlayerStats;
  unlockedChars: string[];
  unlockedArenas: string[];
  missions: Record<string, MissionState>;
  progression: ProgressionState;
  ranking?: PlayerRankingState;
  isGuest?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MatchSummary {
  field: FieldId;
  mode: 'offline' | 'online';
  won: boolean;
  answered: number;
  correct: number;
  maxCombo: number;
  perfectHits: number;
  ultimatesUsed: number;
  roundsWon: number;
  roundsLost: number;
  charId: string;
  opponentCharId: string;
  arenaId: string;
  opponentName: string;
  durationSec: number;
  // Extended mission & 42-title telemetry (optional for backward compatibility)
  endReason?: 'ko' | 'timeout' | 'forfeit';
  selfForfeit?: boolean;
  totalMatchTurns?: number;
  isPrivateRoom?: boolean;
  isRankedMatch?: boolean;
  rankPerf?: RankMatchPerformance;
  rankProof?: string;
  opponentUid?: string;
  criticalHits?: number;
  counterHits?: number;
  armorBreaks?: number;
  defenseOrHealTriggers?: number;
  comboX3Triggers?: number;
  minHpPct?: number; // 0..1 lowest HP ratio reached across the match
  finalHpPct?: number; // 0..1 remaining HP ratio at win
  koUnder1Sec?: boolean;
  maxWrongStreak?: number;
}

export interface MatchRewardBreakdown {
  expGained: number;
  kcGained: number;
  levelBefore: number;
  levelAfter: number;
  expBefore: number;
  expAfter: number;
  levelUpKc: number;
  levelsGained: number[];
  newlyCompletedMissions: { id: string; title: string; expReward: number; kcReward: number }[];
  newlyUnlockedTitleIds: string[];
  validForProgression: boolean;
  rankedOutcome?: RankedMatchOutcome;
}

export type ClaimTarget =
  | { kind: 'daily'; id: string }
  | { kind: 'chest'; id: string }
  | { kind: 'weekly'; id: string }
  | { kind: 'onboarding'; id: string }
  | { kind: 'achievement'; id: string }
  | { kind: 'title'; id: string };

export interface ClaimRewardResult {
  ok: true;
  profile: UserProfile;
  expGained: number;
  kcGained: number;
  activityPointsGained: number;
  levelBefore: number;
  levelAfter: number;
  levelUpKc: number;
  levelsGained: number[];
  claimedCount: number;
  newlyUnlockedTitleIds: string[];
}

export interface MissionItemProgress {
  current: number;
  target: number;
  completed: boolean;
  claimed: boolean;
  locked?: boolean;
  subLabel?: string;
  activeTier?: AchievementTierDef;
  tierIndex?: number;
}

export interface ClaimableSummary {
  daily: number;
  chests: number;
  weekly: number;
  onboarding: number;
  achievements: number;
  titles: number;
  dailyTabTotal: number;
  total: number;
}

function createEmptyDailyCounters(): DailyCounters {
  return {
    matches: 0,
    wins: 0,
    correct: 0,
    perfects: 0,
    comboX3: 0,
    ultimates: 0,
    onlineMatches: 0,
    themesPlayed: [],
    defenseOrHeal: 0,
    crits: 0,
  };
}

function createEmptyWeeklyCounters(): WeeklyCounters {
  return {
    correct: 0,
    themesWon: [],
    perfects: 0,
    bestWinStreak: 0,
    currentWinStreak: 0,
    onlineMatches: 0,
    onlineWins: 0,
    ultimates: 0,
    chest100Claims: 0,
  };
}

export function createDefaultProgression(uid: string, nowMs = Date.now()): ProgressionState {
  const dateKey = getVnDateKey(nowMs);
  const weekKey = getVnWeekKey(nowMs);
  const achievements = Object.fromEntries(
    MISSIONS_CONFIG.missions.permanent_achievements.map((a) => [a.id, 0]),
  );
  const titles = Object.fromEntries(
    MISSIONS_CONFIG.titles.map((t) => [t.id, { unlocked: false, rewardClaimed: false }]),
  );

  return {
    daily: {
      dateKey,
      activeIds: pickDailyMissionIds(dateKey, uid),
      activityPoints: 0,
      claimedIds: [],
      chestsClaimed: [],
      counters: createEmptyDailyCounters(),
    },
    weekly: {
      weekKey,
      claimedIds: [],
      counters: createEmptyWeeklyCounters(),
    },
    onboarding: {
      loginDays: [dateKey],
      claimedIds: [],
    },
    achievements,
    titles,
    antiCheat: {
      privateOpponentWinsDateKey: dateKey,
      privateOpponentWinsToday: {},
    },
  };
}

export function getDefaultUnlocks(catalog: Catalog): { chars: string[]; arenas: string[] } {
  const chars = catalog.characters.filter((c) => c.free).map((c) => c.id);
  const arenas = catalog.arenas.filter((a) => a.free).map((a) => a.id);
  return { chars, arenas };
}

export function createDefaultProfile(
  uid: string,
  displayName: string,
  email: string,
  avatar: string,
  catalog: Catalog,
  isGuest = false,
  nowMs = Date.now(),
): UserProfile {
  const { chars, arenas } = getDefaultUnlocks(catalog);
  const byField = Object.fromEntries(
    FIELD_IDS.map((f) => [f, { matches: 0, wins: 0, answered: 0, correct: 0 }]),
  ) as Record<FieldId, FieldStats>;

  return {
    uid,
    displayName: displayName.slice(0, 32) || 'Võ Sĩ Tri Thức',
    email,
    avatar: avatar || catalog.characters[0]?.avatar || '',
    level: 1,
    exp: 0,
    knowCoins: 0,
    equippedTitleId: null,
    stats: {
      totalMatches: 0,
      wins: 0,
      losses: 0,
      offlineWins: 0,
      onlineWins: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      maxCombo: 0,
      perfectHits: 0,
      ultimatesUsed: 0,
      onlineMatches: 0,
      currentWinStreak: 0,
      bestWinStreak: 0,
      onlineWinStreak: 0,
      bestOnlineWinStreak: 0,
      totalCounters: 0,
      totalArmorBreaks: 0,
      totalCrits: 0,
      totalDefenseOrHeal: 0,
      fightersPurchased: 0,
      bestSingleMatchPerfects: 0,
      hasPerfectAccuracyWin8: false,
      hasFlawlessWin: false,
      hasComebackBelow10Win: false,
      hasKoUnder1Sec: false,
      hasWinAfter3WrongStreak: false,
      fieldsPlayed: [],
      fieldsWon: [],
      byField,
    },
    unlockedChars: chars,
    unlockedArenas: arenas,
    missions: {},
    progression: createDefaultProgression(uid, nowMs),
    ranking: createDefaultRankingState(nowMs),
    isGuest,
    createdAt: nowMs,
    updatedAt: nowMs,
  };
}

/** Ensures free defaults, new stats, progression buckets, daily/weekly resets, and title states exist cleanly. */
export function normalizeProfile(raw: Partial<UserProfile>, catalog: Catalog, nowMs = Date.now()): UserProfile {
  const uid = raw.uid || 'guest';
  const base = createDefaultProfile(
    uid,
    raw.displayName || 'Võ Sĩ Tri Thức',
    raw.email || '',
    raw.avatar || '',
    catalog,
    raw.isGuest ?? false,
    nowMs,
  );

  const chars = Array.from(new Set([...base.unlockedChars, ...(raw.unlockedChars || [])]));
  const arenas = Array.from(new Set([...base.unlockedArenas, ...(raw.unlockedArenas || [])]));
  const freeCharSet = new Set(base.unlockedChars);
  const purchasedCount = chars.filter((id) => !freeCharSet.has(id)).length;

  const byField = { ...base.stats.byField, ...(raw.stats?.byField || {}) } as Record<FieldId, FieldStats>;
  for (const f of FIELD_IDS) {
    byField[f] = {
      matches: Math.max(0, Number(byField[f]?.matches) || 0),
      wins: Math.max(0, Number(byField[f]?.wins) || 0),
      answered: Math.max(0, Number(byField[f]?.answered) || 0),
      correct: Math.max(0, Number(byField[f]?.correct) || 0),
    };
  }
  const derivedFieldsWon = FIELD_IDS.filter((f) => byField[f].wins > 0);
  const rawFieldsWon = Array.isArray(raw.stats?.fieldsWon) ? raw.stats!.fieldsWon : [];
  const fieldsWon = Array.from(new Set([...derivedFieldsWon, ...rawFieldsWon]));

  const rawProg = raw.progression;
  const defProg = base.progression;

  const mergedAchievements: Record<string, number> = { ...defProg.achievements };
  if (rawProg?.achievements) {
    for (const a of MISSIONS_CONFIG.missions.permanent_achievements) {
      const val = Number(rawProg.achievements[a.id]);
      if (Number.isFinite(val)) mergedAchievements[a.id] = Math.max(0, Math.min(3, Math.floor(val)));
    }
  }

  const mergedTitles: Record<string, TitleUnlockState> = { ...defProg.titles };
  if (rawProg?.titles) {
    for (const t of MISSIONS_CONFIG.titles) {
      const st = rawProg.titles[t.id];
      if (st && typeof st === 'object') {
        mergedTitles[t.id] = {
          unlocked: Boolean(st.unlocked),
          rewardClaimed: Boolean(st.rewardClaimed),
          ...(typeof st.unlockedAt === 'number' && Number.isFinite(st.unlockedAt)
            ? { unlockedAt: st.unlockedAt }
            : {}),
        };
      }
    }
  }

  const equipped =
    raw.equippedTitleId && TITLE_MAP[raw.equippedTitleId] && mergedTitles[raw.equippedTitleId]?.unlocked
      ? raw.equippedTitleId
      : null;

  const stats: PlayerStats = {
    ...base.stats,
    ...(raw.stats || {}),
    byField,
    fieldsPlayed: Array.from(new Set(raw.stats?.fieldsPlayed || [])),
    fieldsWon,
    fightersPurchased: Math.max(Number(raw.stats?.fightersPurchased) || 0, purchasedCount),
  };

  // Backfill offlineWins for legacy accounts upgraded from older schema
  if (typeof raw.stats?.offlineWins !== 'number' && stats.wins > stats.onlineWins) {
    stats.offlineWins = Math.max(0, stats.wins - stats.onlineWins);
  }

  const progression: ProgressionState = {
    daily: rawProg?.daily
      ? {
          dateKey: rawProg.daily.dateKey || defProg.daily.dateKey,
          activeIds:
            Array.isArray(rawProg.daily.activeIds) && rawProg.daily.activeIds.length > 0
              ? rawProg.daily.activeIds.filter((id) => Boolean(DAILY_MISSION_MAP[id]))
              : defProg.daily.activeIds,
          activityPoints: Math.max(0, Number(rawProg.daily.activityPoints) || 0),
          claimedIds: Array.isArray(rawProg.daily.claimedIds) ? Array.from(new Set(rawProg.daily.claimedIds)) : [],
          chestsClaimed: Array.isArray(rawProg.daily.chestsClaimed)
            ? Array.from(new Set(rawProg.daily.chestsClaimed))
            : [],
          counters: {
            ...createEmptyDailyCounters(),
            ...(rawProg.daily.counters || {}),
            themesPlayed: Array.from(new Set(rawProg.daily.counters?.themesPlayed || [])),
          },
        }
      : defProg.daily,
    weekly: rawProg?.weekly
      ? {
          weekKey: rawProg.weekly.weekKey || defProg.weekly.weekKey,
          claimedIds: Array.isArray(rawProg.weekly.claimedIds) ? Array.from(new Set(rawProg.weekly.claimedIds)) : [],
          counters: {
            ...createEmptyWeeklyCounters(),
            ...(rawProg.weekly.counters || {}),
            themesWon: Array.from(new Set(rawProg.weekly.counters?.themesWon || [])),
          },
        }
      : defProg.weekly,
    onboarding: rawProg?.onboarding
      ? {
          loginDays: Array.isArray(rawProg.onboarding.loginDays)
            ? Array.from(new Set(rawProg.onboarding.loginDays)).slice(-14)
            : defProg.onboarding.loginDays,
          claimedIds: Array.isArray(rawProg.onboarding.claimedIds)
            ? Array.from(new Set(rawProg.onboarding.claimedIds))
            : [],
        }
      : defProg.onboarding,
    achievements: mergedAchievements,
    titles: mergedTitles,
    antiCheat: rawProg?.antiCheat
      ? {
          privateOpponentWinsDateKey: rawProg.antiCheat.privateOpponentWinsDateKey || defProg.daily.dateKey,
          privateOpponentWinsToday: { ...(rawProg.antiCheat.privateOpponentWinsToday || {}) },
        }
      : defProg.antiCheat,
  };

  const merged: UserProfile = {
    ...base,
    ...raw,
    uid,
    level: Math.max(1, Math.min(ECONOMY.MAX_LEVEL, Math.floor(Number(raw.level) || 1))),
    exp: Math.max(0, Math.floor(Number(raw.exp) || 0)),
    knowCoins: Math.max(0, Math.floor(Number(raw.knowCoins) || 0)),
    equippedTitleId: equipped,
    stats,
    unlockedChars: chars,
    unlockedArenas: arenas,
    missions: raw.missions || {},
    progression,
    ranking: normalizeRankingState(raw.ranking, nowMs),
  };

  return refreshProfilePeriods(merged, catalog, nowMs).profile;
}

/**
 * Refreshes 00:00 VN daily missions, Monday 00:00 VN weekly missions, onboarding login days,
 * private-room anti-cheat counter, 90-day seasonal rank rollover, and evaluates all 42 titles.
 */
export function refreshProfilePeriods(
  prev: UserProfile,
  catalog: Catalog,
  nowMs = Date.now(),
): { profile: UserProfile; newlyUnlockedTitleIds: string[] } {
  const profile: UserProfile = structuredClone(prev);
  const dateKey = getVnDateKey(nowMs);
  const weekKey = getVnWeekKey(nowMs);
  profile.ranking = normalizeRankingState(profile.ranking, nowMs);

  // Daily 00:00 VN reset
  if (profile.progression.daily.dateKey !== dateKey || profile.progression.daily.activeIds.length === 0) {
    profile.progression.daily = {
      dateKey,
      activeIds: pickDailyMissionIds(dateKey, profile.uid),
      activityPoints: 0,
      claimedIds: [],
      chestsClaimed: [],
      counters: createEmptyDailyCounters(),
    };
  }

  // Weekly Monday 00:00 VN reset
  if (profile.progression.weekly.weekKey !== weekKey) {
    profile.progression.weekly = {
      weekKey,
      claimedIds: [],
      counters: createEmptyWeeklyCounters(),
    };
  }

  // Anti-cheat daily private room opponent cap reset
  if (profile.progression.antiCheat.privateOpponentWinsDateKey !== dateKey) {
    profile.progression.antiCheat = {
      privateOpponentWinsDateKey: dateKey,
      privateOpponentWinsToday: {},
    };
  }

  // Onboarding distinct login day tracking (never expires, unlocks Day 1..7 gradually)
  if (!profile.progression.onboarding.loginDays.includes(dateKey)) {
    profile.progression.onboarding.loginDays = [...profile.progression.onboarding.loginDays, dateKey].slice(-14);
  }

  // Keep fightersPurchased accurate
  if (catalog) {
    const freeSet = new Set(getDefaultUnlocks(catalog).chars);
    const purchasedNow = profile.unlockedChars.filter((id) => !freeSet.has(id)).length;
    profile.stats.fightersPurchased = Math.max(profile.stats.fightersPurchased, purchasedNow);
  }

  const newlyUnlockedTitleIds = evaluateAllTitlesInPlace(profile);
  return { profile, newlyUnlockedTitleIds };
}

/** Apply EXP gain using exact 50-level table and compute multi-level ups + milestone KC bonus. */
export function grantExpAndLevel(profile: UserProfile, addExp: number): {
  level: number;
  exp: number;
  levelUpKc: number;
  levelsGained: number[];
} {
  let level = Math.max(1, Math.min(ECONOMY.MAX_LEVEL, profile.level));
  let exp = Math.max(0, profile.exp) + Math.max(0, Math.round(addExp));
  let levelUpKc = 0;
  const levelsGained: number[] = [];

  while (level < ECONOMY.MAX_LEVEL) {
    const need = expForNextLevel(level);
    if (need <= 0 || exp < need) break;
    exp -= need;
    level += 1;
    levelsGained.push(level);
    levelUpKc += levelUpKcReward(level);
  }

  if (level >= ECONOMY.MAX_LEVEL) {
    exp = 0;
  }

  return { level, exp, levelUpKc, levelsGained };
}

// ==================== PROGRESS EVALUATORS (4 MISSION GROUPS + 42 TITLES) ====================

export function getOnboardingUnlockedDays(profile: UserProfile): number {
  return Math.max(1, Math.min(7, profile.progression.onboarding.loginDays.length));
}

export function getDailyMissionProgress(profile: UserProfile, def: DailyMissionDef): MissionItemProgress {
  const c = profile.progression.daily.counters;
  let current = 0;
  switch (def.metric) {
    case 'matches_completed': current = c.matches; break;
    case 'correct_answers': current = c.correct; break;
    case 'perfect_answers': current = c.perfects; break;
    case 'combo_x3_triggers': current = c.comboX3; break;
    case 'ultimates_cast': current = c.ultimates; break;
    case 'wins': current = c.wins; break;
    case 'online_matches_completed': current = c.onlineMatches; break;
    case 'distinct_themes_played': current = c.themesPlayed.length; break;
    case 'defense_or_heal_triggers': current = c.defenseOrHeal; break;
    case 'critical_hits': current = c.crits; break;
  }
  const claimed = profile.progression.daily.claimedIds.includes(def.id);
  return {
    current: Math.min(def.target, current),
    target: def.target,
    completed: current >= def.target,
    claimed,
  };
}

export function getWeeklyMissionProgress(profile: UserProfile, def: WeeklyMissionDef): MissionItemProgress {
  const c = profile.progression.weekly.counters;
  let current = 0;
  switch (def.metric) {
    case 'correct_answers': current = c.correct; break;
    case 'distinct_themes_won': current = c.themesWon.length; break;
    case 'perfect_answers': current = c.perfects; break;
    case 'win_streak': current = c.bestWinStreak; break;
    case 'online_matches_completed': current = c.onlineMatches; break;
    case 'online_wins': current = c.onlineWins; break;
    case 'ultimates_cast': current = c.ultimates; break;
    case 'daily_chest_100_claimed': current = c.chest100Claims; break;
  }
  const claimed = profile.progression.weekly.claimedIds.includes(def.id);
  return {
    current: Math.min(def.target, current),
    target: def.target,
    completed: current >= def.target,
    claimed,
  };
}

export function getOnboardingMissionProgress(
  profile: UserProfile,
  def: OnboardingMissionDef,
): MissionItemProgress {
  const unlockedDays = getOnboardingUnlockedDays(profile);
  const locked = def.day > unlockedDays;
  const claimed = profile.progression.onboarding.claimedIds.includes(def.id);
  const s = profile.stats;

  if (def.metric === 'offline_win_and_gmail_linked') {
    const hasOfflineWin = s.offlineWins >= 1;
    const hasGmail = !profile.isGuest && Boolean(profile.email);
    const stepsDone = (hasOfflineWin ? 1 : 0) + (hasGmail ? 1 : 0);
    return {
      current: stepsDone,
      target: 2,
      completed: !locked && hasOfflineWin && hasGmail,
      claimed,
      locked,
      subLabel: `Thắng Offline ${hasOfflineWin ? '✓' : '0/1'} • Liên kết Gmail ${hasGmail ? '✓' : '0/1'}`,
    };
  }

  if (def.metric === 'perfect_5_and_ult_3') {
    const p = Math.min(5, s.perfectHits);
    const u = Math.min(3, s.ultimatesUsed);
    return {
      current: p + u,
      target: 8,
      completed: !locked && p >= 5 && u >= 3,
      claimed,
      locked,
      subLabel: `PERFECT ${p}/5 • Tuyệt chiêu ${u}/3`,
    };
  }

  let current = 0;
  switch (def.metric) {
    case 'correct_answers': current = s.totalCorrect; break;
    case 'fighters_unlocked': current = s.fightersPurchased; break;
    case 'distinct_themes_played': current = s.fieldsPlayed.length; break;
    case 'online_matches_completed': current = s.onlineMatches; break;
    case 'total_wins': current = s.wins; break;
  }

  return {
    current: Math.min(def.target, current),
    target: def.target,
    completed: !locked && current >= def.target,
    claimed,
    locked,
  };
}

export function getAchievementMetricValue(profile: UserProfile, metric: string): number {
  const s = profile.stats;
  switch (metric) {
    case 'total_wins': return s.wins;
    case 'total_correct_answers': return s.totalCorrect;
    case 'total_perfect_answers': return s.perfectHits;
    case 'max_combo_streak': return s.maxCombo;
    case 'total_online_wins': return s.onlineWins;
    case 'owned_fighters': return profile.unlockedChars.length;
    case 'distinct_themes_won': return s.fieldsWon.length;
    case 'total_ultimates_cast': return s.ultimatesUsed;
    default: return 0;
  }
}

export function getAchievementProgress(profile: UserProfile, def: PermanentAchievementDef): MissionItemProgress {
  const claimedCount = Math.max(0, Math.min(3, profile.progression.achievements[def.id] || 0));
  const allClaimed = claimedCount >= 3;
  const activeTierIndex = allClaimed ? 2 : claimedCount;
  const activeTier = def.tiers[activeTierIndex];
  const val = getAchievementMetricValue(profile, def.metric);
  return {
    current: Math.min(activeTier.target, val),
    target: activeTier.target,
    completed: !allClaimed && val >= activeTier.target,
    claimed: allClaimed,
    activeTier,
    tierIndex: activeTierIndex,
  };
}

/** Evaluates whether a specific title condition is satisfied on `profile`. */
export function isTitleConditionMet(profile: UserProfile, title: TitleDef): boolean {
  const cond = title.condition;
  const s = profile.stats;

  // Branch 1: 12 Knowledge Theme Specialists (Tier 1 & Tier 2)
  if (title.branch === 'chuyen_gia_chu_de' && cond.theme_id) {
    const fieldId = THEME_ID_TO_FIELD[cond.theme_id];
    if (!fieldId) return false;
    const fs = s.byField[fieldId] || { matches: 0, wins: 0, answered: 0, correct: 0 };
    const needCorrect = cond.correct_answers ?? 0;
    const needWins = cond.wins ?? 0;
    if (fs.correct < needCorrect || fs.wins < needWins) return false;
    if (typeof cond.min_accuracy === 'number') {
      const acc = fs.answered > 0 ? fs.correct / fs.answered : 0;
      if (acc < cond.min_accuracy) return false;
    }
    return true;
  }

  switch (cond.metric) {
    case 'perfect_in_single_match':
      return s.bestSingleMatchPerfects >= (cond.target ?? 5);
    case 'win_perfect_accuracy_min_questions':
      return s.hasPerfectAccuracyWin8;
    case 'flawless_victory_hp_pct':
      return s.hasFlawlessWin;
    case 'total_counters':
      return s.totalCounters >= (cond.target ?? 30);
    case 'max_combo_streak':
      return s.maxCombo >= (cond.target ?? 20);
    case 'total_armor_breaks':
      return s.totalArmorBreaks >= (cond.target ?? 25);
    case 'online_wins':
      return s.onlineWins >= (cond.target ?? 1);
    case 'online_win_streak':
      return s.bestOnlineWinStreak >= (cond.target ?? 5);
    case 'onboarding_day_completed': {
      const target = cond.target ?? 1;
      if (target === 1) return profile.progression.onboarding.claimedIds.includes('NEW_01');
      if (target === 7) return profile.progression.onboarding.claimedIds.length >= 7;
      return profile.progression.onboarding.claimedIds.length >= target;
    }
    case 'theme_tier2_titles_unlocked': {
      const count = MISSIONS_CONFIG.titles.filter(
        (t) => t.id.endsWith('_T2') && profile.progression.titles[t.id]?.unlocked,
      ).length;
      return count >= (cond.target ?? 12);
    }
    case 'owned_fighters':
      return profile.unlockedChars.length >= (cond.target ?? 180);
    case 'comeback_win_below_hp_pct':
      return s.hasComebackBelow10Win;
    case 'ko_answer_under_seconds':
      return s.hasKoUnder1Sec;
    case 'win_after_wrong_streak':
      return s.hasWinAfter3WrongStreak;
    case 'kc_balance_reached':
      return profile.knowCoins >= (cond.target ?? 5000);
    default:
      return false;
  }
}

/** Mutates `profile.progression.titles` in place (2 passes so meta-titles like `TITLE_COL_03` catch newly unlocked T2 titles). */
function evaluateAllTitlesInPlace(profile: UserProfile): string[] {
  const newlyUnlocked: string[] = [];
  const now = Date.now();
  for (let pass = 0; pass < 2; pass++) {
    let changed = false;
    for (const title of MISSIONS_CONFIG.titles) {
      const cur = profile.progression.titles[title.id] || { unlocked: false, rewardClaimed: false };
      if (!cur.unlocked && isTitleConditionMet(profile, title)) {
        profile.progression.titles[title.id] = {
          unlocked: true,
          rewardClaimed: false,
          unlockedAt: now,
        };
        newlyUnlocked.push(title.id);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return newlyUnlocked;
}

/** Counts unclaimed claimable rewards across all tabs & 42 titles for live red-dot badges. */
export function getClaimableSummary(profile: UserProfile): ClaimableSummary {
  let daily = 0;
  for (const id of profile.progression.daily.activeIds) {
    const def = DAILY_MISSION_MAP[id];
    if (!def) continue;
    const p = getDailyMissionProgress(profile, def);
    if (p.completed && !p.claimed) daily += 1;
  }

  let chests = 0;
  for (const chest of MISSIONS_CONFIG.missions.daily_activity_chests) {
    const claimed = profile.progression.daily.chestsClaimed.includes(chest.id);
    if (!claimed && profile.progression.daily.activityPoints >= chest.required_points) {
      chests += 1;
    }
  }

  let weekly = 0;
  for (const def of MISSIONS_CONFIG.missions.weekly) {
    const p = getWeeklyMissionProgress(profile, def);
    if (p.completed && !p.claimed) weekly += 1;
  }

  let onboarding = 0;
  for (const def of MISSIONS_CONFIG.missions.onboarding_7_days) {
    const p = getOnboardingMissionProgress(profile, def);
    if (p.completed && !p.claimed) onboarding += 1;
  }

  let achievements = 0;
  for (const def of MISSIONS_CONFIG.missions.permanent_achievements) {
    const p = getAchievementProgress(profile, def);
    if (p.completed && !p.claimed) achievements += 1;
  }

  let titles = 0;
  for (const t of MISSIONS_CONFIG.titles) {
    const st = profile.progression.titles[t.id];
    if (st?.unlocked && !st.rewardClaimed) titles += 1;
  }

  const dailyTabTotal = daily + chests;
  return {
    daily,
    chests,
    weekly,
    onboarding,
    achievements,
    titles,
    dailyTabTotal,
    total: dailyTabTotal + weekly + onboarding + achievements + titles,
  };
}

// ==================== ANTI-CHEAT VALIDATION & MATCH COMPLETION ====================

/**
 * Valid match rule:
 * - Natural end (`ko` or `timeout` or omitted): valid.
 * - `forfeit`: ONLY valid if the opponent forfeited (`summary.won && !summary.selfForfeit`)
 *   after at least `valid_match_min_turns_for_forfeit` (3) answered turns. Early self-quit is ignored.
 */
export function isMatchValidForProgression(summary: MatchSummary): boolean {
  if (summary.selfForfeit) return false;
  if (summary.endReason === 'forfeit') {
    if (!summary.won) return false;
    const turns = Math.max(summary.answered, summary.totalMatchTurns ?? 0);
    return turns >= (MISSIONS_CONFIG.rules.valid_match_min_turns_for_forfeit || 3);
  }
  return true;
}

/**
 * Applies a completed match to a profile:
 * - Credits match Win/Loss EXP & KC immediately (+ any Level-Up KC using exact 50-level table).
 * - Updates progress across all 4 mission groups & evaluates all 42 titles (enforcing anti-cheat rules).
 * - Does NOT auto-claim missions/chests/titles — players claim them manually via NHẬN or NHẬN TẤT CẢ!
 */
export function applyMatchResult(
  prev: UserProfile,
  summary: MatchSummary,
  catalog?: Catalog,
  nowMs = Date.now(),
): { profile: UserProfile; rewards: MatchRewardBreakdown } {
  const refreshed = catalog
    ? refreshProfilePeriods(prev, catalog, nowMs).profile
    : structuredClone(prev);
  const profile: UserProfile = structuredClone(refreshed);

  const dateKey = getVnDateKey(nowMs);
  const weekKey = getVnWeekKey(nowMs);
  if (profile.progression.daily.dateKey !== dateKey) {
    profile.progression.daily = {
      dateKey,
      activeIds: pickDailyMissionIds(dateKey, profile.uid),
      activityPoints: 0,
      claimedIds: [],
      chestsClaimed: [],
      counters: createEmptyDailyCounters(),
    };
  }
  if (profile.progression.weekly.weekKey !== weekKey) {
    profile.progression.weekly = {
      weekKey,
      claimedIds: [],
      counters: createEmptyWeeklyCounters(),
    };
  }
  if (profile.progression.antiCheat.privateOpponentWinsDateKey !== dateKey) {
    profile.progression.antiCheat = {
      privateOpponentWinsDateKey: dateKey,
      privateOpponentWinsToday: {},
    };
  }

  const levelBefore = profile.level;
  const expBefore = profile.exp;
  const validForProgression = isMatchValidForProgression(summary);

  // Snapshot before-match claimable missions so ResultScreen can highlight newly ready missions
  const readyBefore = new Set<string>();
  for (const id of profile.progression.daily.activeIds) {
    const def = DAILY_MISSION_MAP[id];
    if (def && getDailyMissionProgress(profile, def).completed) readyBefore.add(id);
  }
  for (const def of MISSIONS_CONFIG.missions.weekly) {
    if (getWeeklyMissionProgress(profile, def).completed) readyBefore.add(def.id);
  }
  for (const def of MISSIONS_CONFIG.missions.onboarding_7_days) {
    if (getOnboardingMissionProgress(profile, def).completed) readyBefore.add(def.id);
  }
  for (const def of MISSIONS_CONFIG.missions.permanent_achievements) {
    if (getAchievementProgress(profile, def).completed) readyBefore.add(def.id);
  }

  const s = profile.stats;
  let newlyUnlockedTitleIds: string[] = [];

  if (validForProgression) {
    s.totalMatches += 1;
    if (summary.won) s.wins += 1;
    else s.losses += 1;
    s.totalAnswered += summary.answered;
    s.totalCorrect += summary.correct;
    s.maxCombo = Math.max(s.maxCombo, summary.maxCombo);
    s.perfectHits += summary.perfectHits;
    s.ultimatesUsed += summary.ultimatesUsed;
    if (summary.mode === 'online') s.onlineMatches += 1;
    if (!s.fieldsPlayed.includes(summary.field)) s.fieldsPlayed.push(summary.field);

    const fs = s.byField[summary.field] || { matches: 0, wins: 0, answered: 0, correct: 0 };
    fs.matches += 1;
    if (summary.won) fs.wins += 1;
    fs.answered += summary.answered;
    fs.correct += summary.correct;
    s.byField[summary.field] = fs;

    const crits = Math.max(0, summary.criticalHits ?? summary.perfectHits);
    const counters = Math.max(0, summary.counterHits ?? 0);
    const armorBreaks = Math.max(0, summary.armorBreaks ?? summary.perfectHits + summary.ultimatesUsed);
    const defenseOrHeal = Math.max(0, summary.defenseOrHealTriggers ?? 0);
    const comboX3 = Math.max(0, summary.comboX3Triggers ?? (summary.maxCombo >= 3 ? Math.floor(summary.maxCombo / 3) : 0));

    // Check Online private room anti-boost cap (max 2 wins/day vs same opponent UID)
    let onlineWinEligible = summary.mode === 'online' && summary.won;
    if (onlineWinEligible && summary.isPrivateRoom && summary.opponentUid) {
      const cap = MISSIONS_CONFIG.rules.online_private_room_same_opponent_daily_cap || 2;
      const used = profile.progression.antiCheat.privateOpponentWinsToday[summary.opponentUid] || 0;
      if (used >= cap) {
        onlineWinEligible = false;
      } else {
        profile.progression.antiCheat.privateOpponentWinsToday[summary.opponentUid] = used + 1;
      }
    }

    if (summary.won) {
      if (summary.mode === 'offline') s.offlineWins += 1;
      if (!s.fieldsWon.includes(summary.field)) s.fieldsWon.push(summary.field);
      s.currentWinStreak += 1;
      s.bestWinStreak = Math.max(s.bestWinStreak, s.currentWinStreak);
      if (summary.mode === 'online') {
        if (onlineWinEligible) {
          s.onlineWins += 1;
          s.onlineWinStreak += 1;
          s.bestOnlineWinStreak = Math.max(s.bestOnlineWinStreak, s.onlineWinStreak);
        }
      }
    } else {
      s.currentWinStreak = 0;
      if (summary.mode === 'online') {
        s.onlineWinStreak = 0;
      }
    }

    s.totalCrits += crits;
    s.totalCounters += counters;
    s.totalArmorBreaks += armorBreaks;
    s.totalDefenseOrHeal += defenseOrHeal;
    s.bestSingleMatchPerfects = Math.max(s.bestSingleMatchPerfects, summary.perfectHits);

    if (summary.won && summary.answered >= 8 && summary.correct === summary.answered) {
      s.hasPerfectAccuracyWin8 = true;
    }
    if (summary.won && typeof summary.minHpPct === 'number' && summary.minHpPct >= 1.0) {
      s.hasFlawlessWin = true;
    }
    if (summary.won && typeof summary.minHpPct === 'number' && summary.minHpPct < 0.1) {
      s.hasComebackBelow10Win = true;
    }
    if (summary.won && summary.koUnder1Sec) {
      s.hasKoUnder1Sec = true;
    }
    if (summary.won && (summary.maxWrongStreak ?? 0) >= 3) {
      s.hasWinAfter3WrongStreak = true;
    }

    // Daily counters
    const dc = profile.progression.daily.counters;
    dc.matches += 1;
    if (summary.won) dc.wins += 1;
    dc.correct += summary.correct;
    dc.perfects += summary.perfectHits;
    dc.comboX3 += comboX3;
    dc.ultimates += summary.ultimatesUsed;
    if (summary.mode === 'online') dc.onlineMatches += 1;
    if (!dc.themesPlayed.includes(summary.field)) dc.themesPlayed.push(summary.field);
    dc.defenseOrHeal += defenseOrHeal;
    dc.crits += crits;

    // Weekly counters
    const wc = profile.progression.weekly.counters;
    wc.correct += summary.correct;
    if (summary.won && !wc.themesWon.includes(summary.field)) wc.themesWon.push(summary.field);
    wc.perfects += summary.perfectHits;
    if (summary.won) {
      wc.currentWinStreak += 1;
      wc.bestWinStreak = Math.max(wc.bestWinStreak, wc.currentWinStreak);
    } else {
      wc.currentWinStreak = 0;
    }
    if (summary.mode === 'online') {
      wc.onlineMatches += 1;
      if (onlineWinEligible) wc.onlineWins += 1;
    }
    wc.ultimates += summary.ultimatesUsed;
  }

  // Base match rewards credited immediately (mission/chest/title bonuses are claimed manually via NHẬN / NHẬN TẤT CẢ)
  const expGained = validForProgression ? (summary.won ? ECONOMY.WIN_EXP : ECONOMY.LOSS_EXP) : 0;
  const kcGained = validForProgression ? (summary.won ? ECONOMY.WIN_KC : ECONOMY.LOSS_KC) : 0;

  const lv = grantExpAndLevel(profile, expGained);
  profile.level = lv.level;
  profile.exp = lv.exp;
  profile.knowCoins += kcGained + lv.levelUpKc;
  profile.updatedAt = nowMs;

  if (validForProgression) {
    newlyUnlockedTitleIds = evaluateAllTitlesInPlace(profile);
  }

  // Gather missions that just became ready to claim (for ResultScreen preview banner — NOT auto-claimed)
  const newlyCompletedMissions: MatchRewardBreakdown['newlyCompletedMissions'] = [];
  for (const id of profile.progression.daily.activeIds) {
    const def = DAILY_MISSION_MAP[id];
    if (!def || readyBefore.has(id)) continue;
    const p = getDailyMissionProgress(profile, def);
    if (p.completed && !p.claimed) {
      newlyCompletedMissions.push({ id: def.id, title: def.name, expReward: def.rewards.exp, kcReward: def.rewards.kc });
    }
  }
  for (const def of MISSIONS_CONFIG.missions.weekly) {
    if (readyBefore.has(def.id)) continue;
    const p = getWeeklyMissionProgress(profile, def);
    if (p.completed && !p.claimed) {
      newlyCompletedMissions.push({ id: def.id, title: def.name, expReward: def.rewards.exp, kcReward: def.rewards.kc });
    }
  }
  for (const def of MISSIONS_CONFIG.missions.onboarding_7_days) {
    if (readyBefore.has(def.id)) continue;
    const p = getOnboardingMissionProgress(profile, def);
    if (p.completed && !p.claimed) {
      newlyCompletedMissions.push({ id: def.id, title: def.name, expReward: def.rewards.exp, kcReward: def.rewards.kc });
    }
  }
  for (const def of MISSIONS_CONFIG.missions.permanent_achievements) {
    if (readyBefore.has(def.id)) continue;
    const p = getAchievementProgress(profile, def);
    if (p.completed && !p.claimed && p.activeTier) {
      newlyCompletedMissions.push({
        id: def.id,
        title: def.name,
        expReward: p.activeTier.rewards.exp,
        kcReward: p.activeTier.rewards.kc,
      });
    }
  }

  // Ranked Quick Match progression (strictly Gmail accounts, Online Quick Match #1 only — never Private Rooms or Guests!)
  let rankedOutcome: RankedMatchOutcome | undefined;
  if (
    !profile.isGuest &&
    summary.mode === 'online' &&
    !summary.isPrivateRoom &&
    summary.isRankedMatch &&
    summary.rankPerf
  ) {
    const r = applyRankedMatchResult(profile.ranking, summary.rankPerf, nowMs);
    profile.ranking = r.ranking;
    rankedOutcome = r.outcome;
  }

  return {
    profile,
    rewards: {
      expGained,
      kcGained: kcGained + lv.levelUpKc,
      levelBefore,
      levelAfter: profile.level,
      expBefore,
      expAfter: profile.exp,
      levelUpKc: lv.levelUpKc,
      levelsGained: lv.levelsGained,
      newlyCompletedMissions,
      newlyUnlockedTitleIds,
      validForProgression,
      ...(rankedOutcome ? { rankedOutcome } : {}),
    },
  };
}

// ==================== MANUAL CLAIM, CLAIM ALL & EQUIP TITLE ====================

function applySingleClaimInPlace(
  profile: UserProfile,
  target: ClaimTarget,
): { ok: true; exp: number; kc: number; activityPoints: number } | { ok: false; error: string } {
  if (target.kind === 'daily') {
    if (!profile.progression.daily.activeIds.includes(target.id)) {
      return { ok: false, error: 'Nhiệm vụ ngày không còn hiệu lực.' };
    }
    const def = DAILY_MISSION_MAP[target.id];
    if (!def) return { ok: false, error: 'Không tìm thấy nhiệm vụ ngày.' };
    const prog = getDailyMissionProgress(profile, def);
    if (prog.claimed) return { ok: false, error: 'Nhiệm vụ đã được nhận.' };
    if (!prog.completed) return { ok: false, error: 'Nhiệm vụ chưa hoàn thành.' };
    profile.progression.daily.claimedIds.push(def.id);
    profile.progression.daily.activityPoints += def.activity_points;
    return { ok: true, exp: def.rewards.exp, kc: def.rewards.kc, activityPoints: def.activity_points };
  }

  if (target.kind === 'chest') {
    const chest = CHEST_MAP[target.id];
    if (!chest) return { ok: false, error: 'Không tìm thấy rương năng động.' };
    if (profile.progression.daily.chestsClaimed.includes(chest.id)) {
      return { ok: false, error: 'Rương đã được mở.' };
    }
    if (profile.progression.daily.activityPoints < chest.required_points) {
      return { ok: false, error: `Cần ${chest.required_points} điểm năng động để mở rương.` };
    }
    profile.progression.daily.chestsClaimed.push(chest.id);
    if (chest.id === 'CHEST_100') {
      profile.progression.weekly.counters.chest100Claims += 1;
    }
    return { ok: true, exp: chest.rewards.exp, kc: chest.rewards.kc, activityPoints: 0 };
  }

  if (target.kind === 'weekly') {
    const def = WEEKLY_MISSION_MAP[target.id];
    if (!def) return { ok: false, error: 'Không tìm thấy nhiệm vụ tuần.' };
    const prog = getWeeklyMissionProgress(profile, def);
    if (prog.claimed) return { ok: false, error: 'Nhiệm vụ tuần đã được nhận.' };
    if (!prog.completed) return { ok: false, error: 'Nhiệm vụ tuần chưa hoàn thành.' };
    profile.progression.weekly.claimedIds.push(def.id);
    return { ok: true, exp: def.rewards.exp, kc: def.rewards.kc, activityPoints: 0 };
  }

  if (target.kind === 'onboarding') {
    const def = ONBOARDING_MISSION_MAP[target.id];
    if (!def) return { ok: false, error: 'Không tìm thấy chặng tân thủ.' };
    const prog = getOnboardingMissionProgress(profile, def);
    if (prog.locked) return { ok: false, error: `Chặng Ngày ${def.day} chưa mở khóa.` };
    if (prog.claimed) return { ok: false, error: 'Chặng tân thủ đã được nhận.' };
    if (!prog.completed) return { ok: false, error: 'Chặng tân thủ chưa hoàn thành.' };
    profile.progression.onboarding.claimedIds.push(def.id);
    return { ok: true, exp: def.rewards.exp, kc: def.rewards.kc, activityPoints: 0 };
  }

  if (target.kind === 'achievement') {
    const def = ACHIEVEMENT_MAP[target.id];
    if (!def) return { ok: false, error: 'Không tìm thấy thành tựu.' };
    const prog = getAchievementProgress(profile, def);
    if (prog.claimed || !prog.activeTier) return { ok: false, error: 'Thành tựu đã nhận đủ 3 bậc.' };
    if (!prog.completed) return { ok: false, error: 'Chưa đạt mốc thành tựu hiện tại.' };
    profile.progression.achievements[def.id] = (profile.progression.achievements[def.id] || 0) + 1;
    return {
      ok: true,
      exp: prog.activeTier.rewards.exp,
      kc: prog.activeTier.rewards.kc,
      activityPoints: 0,
    };
  }

  if (target.kind === 'title') {
    const def = TITLE_MAP[target.id];
    if (!def) return { ok: false, error: 'Không tìm thấy danh hiệu.' };
    const st = profile.progression.titles[def.id];
    if (!st?.unlocked) return { ok: false, error: 'Danh hiệu chưa được mở khóa.' };
    if (st.rewardClaimed) return { ok: false, error: 'Thưởng danh hiệu đã được nhận.' };
    st.rewardClaimed = true;
    return { ok: true, exp: def.rewards.exp, kc: def.rewards.kc, activityPoints: 0 };
  }

  return { ok: false, error: 'Loại phần thưởng không hợp lệ.' };
}

/** Claim a single mission, activity chest, achievement tier, or unlocked title reward. */
export function claimReward(
  prev: UserProfile,
  target: ClaimTarget,
  catalog: Catalog,
  nowMs = Date.now(),
): ClaimRewardResult | { ok: false; error: string } {
  const { profile, newlyUnlockedTitleIds: preUnlocked } = refreshProfilePeriods(prev, catalog, nowMs);
  const levelBefore = profile.level;
  const res = applySingleClaimInPlace(profile, target);
  if (!res.ok) return res;

  const lv = grantExpAndLevel(profile, res.exp);
  profile.level = lv.level;
  profile.exp = lv.exp;
  profile.knowCoins += res.kc + lv.levelUpKc;
  profile.updatedAt = nowMs;

  const postUnlocked = evaluateAllTitlesInPlace(profile);
  const newlyUnlockedTitleIds = Array.from(new Set([...preUnlocked, ...postUnlocked]));

  return {
    ok: true,
    profile,
    expGained: res.exp,
    kcGained: res.kc + lv.levelUpKc,
    activityPointsGained: res.activityPoints,
    levelBefore,
    levelAfter: profile.level,
    levelUpKc: lv.levelUpKc,
    levelsGained: lv.levelsGained,
    claimedCount: 1,
    newlyUnlockedTitleIds,
  };
}

/** 1-tap NHẬN TẤT CẢ across all 4 mission tabs, activity chests (40/70/100), and unlocked title rewards. */
export function claimAllRewards(
  prev: UserProfile,
  catalog: Catalog,
  nowMs = Date.now(),
): ClaimRewardResult | { ok: false; error: string } {
  const { profile, newlyUnlockedTitleIds: preUnlocked } = refreshProfilePeriods(prev, catalog, nowMs);
  const levelBefore = profile.level;
  let totalExp = 0;
  let totalKc = 0;
  let totalActPts = 0;
  let claimedCount = 0;
  const unlockedAll = new Set<string>(preUnlocked);

  // Iterate until fixed point (e.g. daily claim -> activity chest -> WK_08 -> title unlock -> KC >= 5000)
  for (let pass = 0; pass < 6; pass++) {
    let passClaims = 0;

    for (const id of profile.progression.daily.activeIds) {
      const r = applySingleClaimInPlace(profile, { kind: 'daily', id });
      if (r.ok) {
        totalExp += r.exp;
        totalKc += r.kc;
        totalActPts += r.activityPoints;
        claimedCount += 1;
        passClaims += 1;
      }
    }

    for (const chest of MISSIONS_CONFIG.missions.daily_activity_chests) {
      const r = applySingleClaimInPlace(profile, { kind: 'chest', id: chest.id });
      if (r.ok) {
        totalExp += r.exp;
        totalKc += r.kc;
        claimedCount += 1;
        passClaims += 1;
      }
    }

    for (const w of MISSIONS_CONFIG.missions.weekly) {
      const r = applySingleClaimInPlace(profile, { kind: 'weekly', id: w.id });
      if (r.ok) {
        totalExp += r.exp;
        totalKc += r.kc;
        claimedCount += 1;
        passClaims += 1;
      }
    }

    for (const ob of MISSIONS_CONFIG.missions.onboarding_7_days) {
      const r = applySingleClaimInPlace(profile, { kind: 'onboarding', id: ob.id });
      if (r.ok) {
        totalExp += r.exp;
        totalKc += r.kc;
        claimedCount += 1;
        passClaims += 1;
      }
    }

    for (const ach of MISSIONS_CONFIG.missions.permanent_achievements) {
      // Claim up to all 3 tiers if player has already exceeded multiple tiers
      for (let t = 0; t < 3; t++) {
        const r = applySingleClaimInPlace(profile, { kind: 'achievement', id: ach.id });
        if (r.ok) {
          totalExp += r.exp;
          totalKc += r.kc;
          claimedCount += 1;
          passClaims += 1;
        } else {
          break;
        }
      }
    }

    // Apply running KC so threshold titles (e.g. Tỷ Phú Tri Thức 5000 KC) unlock cleanly
    if (passClaims > 0) {
      const tmpLv = grantExpAndLevel(profile, totalExp);
      const previewKc = profile.knowCoins + totalKc + tmpLv.levelUpKc;
      const savedKc = profile.knowCoins;
      profile.knowCoins = previewKc;
      for (const tid of evaluateAllTitlesInPlace(profile)) unlockedAll.add(tid);
      profile.knowCoins = savedKc;
    }

    for (const title of MISSIONS_CONFIG.titles) {
      const r = applySingleClaimInPlace(profile, { kind: 'title', id: title.id });
      if (r.ok) {
        totalExp += r.exp;
        totalKc += r.kc;
        claimedCount += 1;
        passClaims += 1;
      }
    }

    if (passClaims === 0) break;
  }

  if (claimedCount === 0) {
    return { ok: false, error: 'Hiện chưa có phần thưởng nào sẵn sàng để nhận.' };
  }

  const lv = grantExpAndLevel(profile, totalExp);
  profile.level = lv.level;
  profile.exp = lv.exp;
  profile.knowCoins += totalKc + lv.levelUpKc;
  profile.updatedAt = nowMs;

  for (const tid of evaluateAllTitlesInPlace(profile)) unlockedAll.add(tid);

  return {
    ok: true,
    profile,
    expGained: totalExp,
    kcGained: totalKc + lv.levelUpKc,
    activityPointsGained: totalActPts,
    levelBefore,
    levelAfter: profile.level,
    levelUpKc: lv.levelUpKc,
    levelsGained: lv.levelsGained,
    claimedCount,
    newlyUnlockedTitleIds: Array.from(unlockedAll),
  };
}

/** Equips at most 1 unlocked title at a time (or passes null to unequip). */
export function equipTitle(
  prev: UserProfile,
  titleId: string | null,
): { ok: true; profile: UserProfile } | { ok: false; error: string } {
  if (titleId !== null) {
    if (!TITLE_MAP[titleId]) return { ok: false, error: 'Danh hiệu không tồn tại.' };
    if (!prev.progression.titles[titleId]?.unlocked) {
      return { ok: false, error: 'Bạn chưa mở khóa danh hiệu này.' };
    }
  }
  const profile: UserProfile = structuredClone(prev);
  profile.equippedTitleId = titleId;
  profile.updatedAt = Date.now();
  return { ok: true, profile };
}

/** Pure unlock helper for a character or arena (also updates fightersPurchased + evaluates collector titles!). */
export function unlockItem(
  prev: UserProfile,
  kind: 'char' | 'arena',
  itemId: string,
  catalog: Catalog,
): { ok: true; profile: UserProfile; price: number; newlyUnlockedTitleIds: string[] } | { ok: false; error: string } {
  const item =
    kind === 'char'
      ? catalog.characters.find((c) => c.id === itemId)
      : catalog.arenas.find((a) => a.id === itemId);
  if (!item) return { ok: false, error: 'Không tìm thấy vật phẩm.' };
  const list = kind === 'char' ? prev.unlockedChars : prev.unlockedArenas;
  if (list.includes(itemId) || item.free) {
    return { ok: false, error: 'Đã mở khóa từ trước.' };
  }
  if (prev.knowCoins < item.price) {
    return { ok: false, error: `Cần ${item.price} Know Coin (hiện có ${prev.knowCoins} KC).` };
  }
  const profile: UserProfile = structuredClone(prev);
  profile.knowCoins -= item.price;
  if (kind === 'char') {
    profile.unlockedChars.push(itemId);
    profile.stats.fightersPurchased += 1;
  } else {
    profile.unlockedArenas.push(itemId);
  }
  profile.updatedAt = Date.now();
  const newlyUnlockedTitleIds = evaluateAllTitlesInPlace(profile);
  return { ok: true, profile, price: item.price, newlyUnlockedTitleIds };
}

/** Online rule: Union of both players' unlocked arenas for a given field. */
export function computeUnionArenas(
  p1Unlocked: string[],
  p2Unlocked: string[],
  field: FieldId,
  catalog: Catalog,
): string[] {
  const allowed = new Set<string>();
  for (const a of catalog.arenas) {
    if (a.field !== field) continue;
    if (a.free || p1Unlocked.includes(a.id) || p2Unlocked.includes(a.id)) {
      allowed.add(a.id);
    }
  }
  return Array.from(allowed);
}
