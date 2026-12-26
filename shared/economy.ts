import { FIELD_IDS, type FieldId } from './fields';
import type { Catalog } from './types';

export const ECONOMY = {
  FREE_CHARS_PER_FIELD: 4,
  FREE_ARENAS_PER_FIELD: 4,
  CHAR_PRICE: 350,
  ARENA_PRICE: 250,
  WIN_EXP: 120,
  WIN_KC: 100,
  LOSS_EXP: 60,
  LOSS_KC: 0,
} as const;

export function expForNextLevel(level: number): number {
  if (level <= 1) return 300;
  if (level === 2) return 500;
  return 500 + (level - 2) * 250;
}

export function levelUpKcReward(newLevel: number): number {
  if (newLevel === 2) return 150;
  if (newLevel === 3) return 200;
  return 200 + (newLevel - 3) * 30;
}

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

export const MISSIONS: MissionDef[] = [
  // 3 core quick missions matching the 30-min economy target (+370 EXP, +450 KC total)
  {
    id: 'play_3', title: 'Khởi động đấu trường', desc: 'Hoàn thành 3 trận đấu bất kỳ',
    category: 'daily', target: 3, expReward: 120, kcReward: 120, metric: 'matches',
  },
  {
    id: 'correct_25', title: 'Bách phát bách trúng', desc: 'Trả lời đúng 25 câu hỏi kiến thức',
    category: 'daily', target: 25, expReward: 120, kcReward: 150, metric: 'correct',
  },
  {
    id: 'combo_5', title: 'Chuỗi liên hoàn', desc: 'Đạt chuỗi Combo x5 trong một trận đấu',
    category: 'daily', target: 5, expReward: 130, kcReward: 180, metric: 'maxCombo',
  },
  // Extended daily & achievement missions
  {
    id: 'win_3', title: 'Bất khả chiến bại', desc: 'Chiến thắng 3 trận đấu',
    category: 'daily', target: 3, expReward: 150, kcReward: 160, metric: 'wins',
  },
  {
    id: 'perfect_5', title: 'Tốc độ ánh sáng', desc: 'Tung 5 đòn PERFECT (<30% thời gian)',
    category: 'achievement', target: 5, expReward: 120, kcReward: 140, metric: 'perfects',
  },
  {
    id: 'ult_3', title: 'Bùng nổ Tuyệt chiêu', desc: 'Kích hoạt Tuyệt chiêu 3 lần',
    category: 'achievement', target: 3, expReward: 120, kcReward: 140, metric: 'ultimates',
  },
  {
    id: 'fields_3', title: 'Học giả đa năng', desc: 'Thi đấu ở 3 lĩnh vực kiến thức khác nhau',
    category: 'achievement', target: 3, expReward: 150, kcReward: 180, metric: 'fieldsCount',
  },
  {
    id: 'online_1', title: 'Thách đấu PvP', desc: 'Hoàn thành 1 trận Online 1vs1',
    category: 'achievement', target: 1, expReward: 140, kcReward: 160, metric: 'onlineMatches',
  },
];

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

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  avatar: string;
  level: number;
  exp: number;
  knowCoins: number;
  stats: {
    totalMatches: number;
    wins: number;
    losses: number;
    totalAnswered: number;
    totalCorrect: number;
    maxCombo: number;
    perfectHits: number;
    ultimatesUsed: number;
    onlineMatches: number;
    fieldsPlayed: FieldId[];
    byField: Record<FieldId, FieldStats>;
  };
  unlockedChars: string[];
  unlockedArenas: string[];
  missions: Record<string, MissionState>;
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
): UserProfile {
  const { chars, arenas } = getDefaultUnlocks(catalog);
  const byField = Object.fromEntries(
    FIELD_IDS.map((f) => [f, { matches: 0, wins: 0, answered: 0, correct: 0 }]),
  ) as Record<FieldId, FieldStats>;
  const missions = Object.fromEntries(
    MISSIONS.map((m) => [m.id, { progress: 0, claimed: false }]),
  );
  const now = Date.now();
  return {
    uid,
    displayName: displayName.slice(0, 32) || 'Võ Sĩ Tri Thức',
    email,
    avatar: avatar || catalog.characters[0]?.avatar || '',
    level: 1,
    exp: 0,
    knowCoins: 0,
    stats: {
      totalMatches: 0,
      wins: 0,
      losses: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      maxCombo: 0,
      perfectHits: 0,
      ultimatesUsed: 0,
      onlineMatches: 0,
      fieldsPlayed: [],
      byField,
    },
    unlockedChars: chars,
    unlockedArenas: arenas,
    missions,
    isGuest,
    createdAt: now,
    updatedAt: now,
  };
}

/** Ensures free defaults & all mission keys exist on a loaded profile. */
export function normalizeProfile(raw: Partial<UserProfile>, catalog: Catalog): UserProfile {
  const base = createDefaultProfile(
    raw.uid || 'guest',
    raw.displayName || 'Võ Sĩ Tri Thức',
    raw.email || '',
    raw.avatar || '',
    catalog,
    raw.isGuest ?? false,
  );
  const chars = new Set([...base.unlockedChars, ...(raw.unlockedChars || [])]);
  const arenas = new Set([...base.unlockedArenas, ...(raw.unlockedArenas || [])]);
  const byField = { ...base.stats.byField, ...(raw.stats?.byField || {}) };
  const missions = { ...base.missions, ...(raw.missions || {}) };
  return {
    ...base,
    ...raw,
    stats: {
      ...base.stats,
      ...(raw.stats || {}),
      byField,
      fieldsPlayed: Array.from(new Set(raw.stats?.fieldsPlayed || [])),
    },
    unlockedChars: Array.from(chars),
    unlockedArenas: Array.from(arenas),
    missions,
  };
}

export function getMetricValue(profile: UserProfile, metric: MissionDef['metric']): number {
  const s = profile.stats;
  switch (metric) {
    case 'matches': return s.totalMatches;
    case 'wins': return s.wins;
    case 'correct': return s.totalCorrect;
    case 'maxCombo': return s.maxCombo;
    case 'perfects': return s.perfectHits;
    case 'ultimates': return s.ultimatesUsed;
    case 'fieldsCount': return s.fieldsPlayed.length;
    case 'onlineMatches': return s.onlineMatches;
  }
}

/** Apply EXP gain and compute multi-level ups + KC bonus. */
export function grantExpAndLevel(profile: UserProfile, addExp: number): {
  level: number;
  exp: number;
  levelUpKc: number;
  levelsGained: number[];
} {
  let level = profile.level;
  let exp = profile.exp + Math.max(0, Math.round(addExp));
  let levelUpKc = 0;
  const levelsGained: number[] = [];
  while (exp >= expForNextLevel(level)) {
    exp -= expForNextLevel(level);
    level += 1;
    levelsGained.push(level);
    levelUpKc += levelUpKcReward(level);
  }
  return { level, exp, levelUpKc, levelsGained };
}

/** Pure function: applies a completed match to a profile, auto-claiming completed missions for instant gratification. */
export function applyMatchResult(
  prev: UserProfile,
  summary: MatchSummary,
): { profile: UserProfile; rewards: MatchRewardBreakdown } {
  const profile: UserProfile = structuredClone(prev);
  const levelBefore = profile.level;
  const expBefore = profile.exp;

  // Update stats
  const s = profile.stats;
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

  let expGained = summary.won ? ECONOMY.WIN_EXP : ECONOMY.LOSS_EXP;
  let kcGained = summary.won ? ECONOMY.WIN_KC : ECONOMY.LOSS_KC;

  // Evaluate missions
  const newlyCompletedMissions: MatchRewardBreakdown['newlyCompletedMissions'] = [];
  for (const m of MISSIONS) {
    const ms = profile.missions[m.id] || { progress: 0, claimed: false };
    const val = getMetricValue(profile, m.metric);
    ms.progress = Math.min(m.target, val);
    if (!ms.claimed && ms.progress >= m.target) {
      ms.claimed = true;
      expGained += m.expReward;
      kcGained += m.kcReward;
      newlyCompletedMissions.push({
        id: m.id,
        title: m.title,
        expReward: m.expReward,
        kcReward: m.kcReward,
      });
    }
    profile.missions[m.id] = ms;
  }

  const lv = grantExpAndLevel(profile, expGained);
  profile.level = lv.level;
  profile.exp = lv.exp;
  profile.knowCoins += kcGained + lv.levelUpKc;
  profile.updatedAt = Date.now();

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
    },
  };
}

/** Pure unlock helper for a character or arena. */
export function unlockItem(
  prev: UserProfile,
  kind: 'char' | 'arena',
  itemId: string,
  catalog: Catalog,
): { ok: true; profile: UserProfile; price: number } | { ok: false; error: string } {
  const item = kind === 'char'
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
  if (kind === 'char') profile.unlockedChars.push(itemId);
  else profile.unlockedArenas.push(itemId);
  profile.updatedAt = Date.now();
  return { ok: true, profile, price: item.price };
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
