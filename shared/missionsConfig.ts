import type { FieldId } from './fields';
import rawConfig from './data/nhiem_vu_va_42_danh_hieu_dau_truong_tri_thuc.json';

export type TitleRarity = 'common' | 'rare' | 'epic' | 'legendary';
export type TitleBranch =
  | 'chuyen_gia_chu_de'
  | 'ky_nang_phan_xa'
  | 'dau_truong_online'
  | 'suu_tap_gan_bo'
  | 'danh_hieu_an';

export type AchievementTierKey = 'dong' | 'bac' | 'vang';

export interface LevelDef {
  level: number;
  exp_to_next: number;
  reward_kc: number;
  is_milestone: boolean;
}

export interface RarityStyleDef {
  label: string;
  bg_hex: string;
  border_hex: string;
  text_hex: string;
}

export interface RewardBundle {
  exp: number;
  kc: number;
  title_id?: string;
}

export interface DailyMissionDef {
  id: string;
  name: string;
  mode: 'any' | 'online' | 'offline';
  metric: string;
  target: number;
  activity_points: number;
  rewards: RewardBundle;
}

export interface ActivityChestDef {
  id: string;
  required_points: number;
  rewards: RewardBundle;
}

export interface WeeklyMissionDef {
  id: string;
  name: string;
  metric: string;
  target: number;
  rewards: RewardBundle;
}

export interface OnboardingMissionDef {
  id: string;
  day: number;
  name: string;
  metric: string;
  target: number;
  rewards: RewardBundle;
}

export interface AchievementTierDef {
  tier: AchievementTierKey;
  target: number;
  rewards: RewardBundle;
}

export interface PermanentAchievementDef {
  id: string;
  category: string;
  name: string;
  metric: string;
  tiers: [AchievementTierDef, AchievementTierDef, AchievementTierDef];
}

export interface TitleCondition {
  theme_id?: string;
  correct_answers?: number;
  min_accuracy?: number;
  wins?: number;
  metric?: string;
  target?: number;
  min_questions?: number;
  accuracy?: number;
  threshold?: number;
}

export interface TitleDef {
  id: string;
  branch: TitleBranch;
  theme_id?: string;
  name: string;
  rarity: TitleRarity;
  is_secret: boolean;
  description: string;
  condition: TitleCondition;
  rewards: RewardBundle;
}

export interface MissionsSystemConfig {
  schema_version: string;
  game_title: string;
  currency: {
    id: string;
    name: string;
    hero_unlock_cost_kc: number;
  };
  leveling: {
    max_level: number;
    levels: LevelDef[];
  };
  rarity_styles: Record<TitleRarity, RarityStyleDef>;
  rules: {
    daily_reset_time: string;
    daily_active_pool_size: number;
    daily_min_offline_missions: number;
    weekly_reset_day: string;
    max_equipped_titles: number;
    valid_match_min_turns_for_forfeit: number;
    online_private_room_same_opponent_daily_cap: number;
    sfx_hooks: {
      claim_mission: string;
      claim_kc: string;
      level_up: string;
      unlock_title: string;
    };
  };
  missions: {
    daily_pool: DailyMissionDef[];
    daily_activity_chests: ActivityChestDef[];
    weekly: WeeklyMissionDef[];
    onboarding_7_days: OnboardingMissionDef[];
    permanent_achievements: PermanentAchievementDef[];
  };
  titles: TitleDef[];
}

export const MISSIONS_CONFIG = rawConfig as unknown as MissionsSystemConfig;

/** Bidirectional mapping between JSON theme_id (`01_hoc_duong`..`12_tai_chinh`) and internal FieldId. */
export const THEME_ID_TO_FIELD: Record<string, FieldId> = {
  '01_hoc_duong': 'school',
  '02_van_hoa_viet_nam': 'vietnam',
  '03_dien_anh': 'movie',
  '04_am_nhac': 'music',
  '05_am_thuc': 'food',
  '06_the_thao': 'sport',
  '07_y_te': 'medical',
  '08_khoa_hoc': 'science',
  '09_hai_duong_hoc': 'ocean',
  '10_the_gioi_hoang_da': 'wildlife',
  '11_than_thoai': 'mythology',
  '12_tai_chinh': 'finance',
  '13_toan_hoc': 'math',
  '14_lich_su_the_gioi': 'history',
  '15_dia_ly_ky_quan': 'geo',
  '16_game_anime_truyen_tranh': 'anime',
  '17_van_hoc_kinh_dien_the_gioi': 'literature',
  '18_hoi_hoa_my_thuat_thoi_trang': 'fashion',
  '19_phuong_tien_hang_khong_toc_do': 'vehicles',
  '20_khung_long_tien_su': 'prehistoric',
};

export const FIELD_TO_THEME_ID: Record<FieldId, string> = Object.fromEntries(
  Object.entries(THEME_ID_TO_FIELD).map(([k, v]) => [v, k]),
) as Record<FieldId, string>;

export const TITLE_MAP: Record<string, TitleDef> = Object.fromEntries(
  MISSIONS_CONFIG.titles.map((t) => [t.id, t]),
);

export const DAILY_MISSION_MAP: Record<string, DailyMissionDef> = Object.fromEntries(
  MISSIONS_CONFIG.missions.daily_pool.map((m) => [m.id, m]),
);

export const WEEKLY_MISSION_MAP: Record<string, WeeklyMissionDef> = Object.fromEntries(
  MISSIONS_CONFIG.missions.weekly.map((m) => [m.id, m]),
);

export const ONBOARDING_MISSION_MAP: Record<string, OnboardingMissionDef> = Object.fromEntries(
  MISSIONS_CONFIG.missions.onboarding_7_days.map((m) => [m.id, m]),
);

export const ACHIEVEMENT_MAP: Record<string, PermanentAchievementDef> = Object.fromEntries(
  MISSIONS_CONFIG.missions.permanent_achievements.map((m) => [m.id, m]),
);

export const CHEST_MAP: Record<string, ActivityChestDef> = Object.fromEntries(
  MISSIONS_CONFIG.missions.daily_activity_chests.map((c) => [c.id, c]),
);

export const MISSION_DESCRIPTIONS: Record<string, string> = {
  DAY_01: 'Hoàn thành 1 trận đấu bất kỳ (Offline hoặc Online)',
  DAY_02: 'Trả lời đúng tổng cộng 10 câu hỏi trắc nghiệm',
  DAY_03: 'Đạt 3 lần trả lời siêu tốc PERFECT! trong trận',
  DAY_04: 'Tạo chuỗi trả lời đúng liên tiếp COMBO x3 ít nhất 2 lần',
  DAY_05: 'Kích hoạt thành công Tuyệt chiêu 2 lần',
  DAY_06: 'Giành chiến thắng 2 trận (Offline hoặc Online)',
  DAY_07: 'Hoàn thành 1 trận Đấu Online PvP 1vs1',
  DAY_08: 'Thi đấu bằng nhân vật thuộc 2 chủ đề kiến thức khác nhau',
  DAY_09: 'Kích hoạt Đỡ đòn, Khiên hoặc Hồi máu tổng cộng 3 lần',
  DAY_10: 'Gây ra 3 đòn Chí mạng (CHÍ MẠNG!) trong ngày',
  WK_01: 'Trả lời đúng tổng cộng 80 câu hỏi trong tuần',
  WK_02: 'Thắng ít nhất 1 trận ở 5 chủ đề kiến thức khác nhau',
  WK_03: 'Đạt tổng cộng 20 lần trả lời siêu tốc PERFECT!',
  WK_04: 'Đạt chuỗi thắng 3 trận liên tiếp (Offline hoặc Online)',
  WK_05: 'Hoàn thành 5 trận Đấu Online PvP 1vs1',
  WK_06: 'Giành chiến thắng 3 trận Đấu Online PvP 1vs1',
  WK_07: 'Kích hoạt tổng cộng 15 lần Tuyệt chiêu',
  WK_08: 'Mở Rương 100 Điểm Năng Động Ngày 4 lần trong tuần',
  NEW_01: 'Thắng trận Offline đầu tiên & đăng nhập liên kết Gmail',
  NEW_02: 'Trả lời đúng 15 câu hỏi ở bất kỳ chủ đề nào',
  NEW_03: 'Mở khóa 1 nhân vật mới trong Kho Tướng (350 KC)',
  NEW_04: 'Đạt 5 lần PERFECT! và tung Tuyệt chiêu 3 lần',
  NEW_05: 'Thi đấu ở 4 chủ đề kiến thức khác nhau',
  NEW_06: 'Hoàn thành 2 trận Đấu Online PvP 1vs1',
  NEW_07: 'Đạt tổng cộng 15 trận thắng (Offline + Online)',
  ACH_01: 'Tích lũy tổng số trận thắng trên mọi chế độ',
  ACH_02: 'Tích lũy tổng số câu trả lời đúng',
  ACH_03: 'Tích lũy số lần trả lời siêu tốc PERFECT!',
  ACH_04: 'Đạt kỷ lục chuỗi trả lời đúng liên tiếp (COMBO)',
  ACH_05: 'Tích lũy tổng số trận thắng Đấu Online PvP 1vs1',
  ACH_06: 'Sưu tầm nhân vật trong Đấu Trường Tri Thức',
  ACH_07: 'Giành chiến thắng trên nhiều lĩnh vực kiến thức khác nhau',
  ACH_08: 'Tích lũy số lần kích hoạt Tuyệt chiêu trong trận',
};

import type { Language } from './i18n';
import missionsEnRaw from './data/missions_en.json';

interface MissionsEnData {
  titles?: Record<string, { name?: string; description?: string }>;
}
const MISSIONS_EN = missionsEnRaw as MissionsEnData;

export const MISSION_NAMES_EN: Record<string, string> = {
  DAY_01: 'Arena Warm-Up',
  DAY_02: 'Sharp Mind',
  DAY_03: 'Lightning Reflexes',
  DAY_04: 'Unstoppable Combo',
  DAY_05: 'Ultimate Unleashed',
  DAY_06: 'Winning Momentum',
  DAY_07: 'Online Challenger',
  DAY_08: 'Versatile Fighter',
  DAY_09: 'Iron Defense',
  DAY_10: 'Precision Strike',
  WK_01: 'Knowledge Grind',
  WK_02: 'Multi-Field Master',
  WK_03: 'Speed Virtuoso',
  WK_04: 'Hot Win Streak',
  WK_05: 'Online Regular',
  WK_06: 'PvP Conqueror',
  WK_07: 'Ultimate Fury',
  WK_08: 'Daily Devotion',
  NEW_01: 'First Steps in the Arena',
  NEW_02: 'Brain Awakening',
  NEW_03: 'Recruit Your First Fighter',
  NEW_04: 'Speed & Fury Mastery',
  NEW_05: 'Explore 4 Knowledge Fields',
  NEW_06: 'Enter the Online Arena',
  NEW_07: 'Rising Champion',
  ACH_01: 'Arena Conqueror',
  ACH_02: 'Walking Encyclopedia',
  ACH_03: 'Master of Speed',
  ACH_04: 'Combo Legend',
  ACH_05: 'Online Dominator',
  ACH_06: 'Grand Collector',
  ACH_07: 'Polymath Champion',
  ACH_08: 'Fury Overlord',
};

export const MISSION_DESCRIPTIONS_EN: Record<string, string> = {
  DAY_01: 'Complete 1 match in any mode (Offline or Online)',
  DAY_02: 'Answer 10 quiz questions correctly in total',
  DAY_03: 'Score 3 ultra-fast PERFECT! answers in battle',
  DAY_04: 'Trigger a COMBO x3 streak at least 2 times',
  DAY_05: 'Activate your Ultimate skill 2 times',
  DAY_06: 'Win 2 matches (Offline or Online)',
  DAY_07: 'Complete 1 Online PvP 1vs1 match',
  DAY_08: 'Battle using fighters from 2 different knowledge fields',
  DAY_09: 'Trigger Block, Shield, or Heal 3 times in total',
  DAY_10: 'Land 3 Critical Hits (CRITICAL!) today',
  WK_01: 'Answer 80 quiz questions correctly this week',
  WK_02: 'Win at least 1 match in 5 different knowledge fields',
  WK_03: 'Score 20 ultra-fast PERFECT! answers in total',
  WK_04: 'Achieve a 3-match win streak (Offline or Online)',
  WK_05: 'Complete 5 Online PvP 1vs1 matches',
  WK_06: 'Win 3 Online PvP 1vs1 matches',
  WK_07: 'Activate Ultimate skills 15 times in total',
  WK_08: 'Open the 100 Activity Point Daily Chest 4 times this week',
  NEW_01: 'Win your first Offline match & link Gmail cloud save',
  NEW_02: 'Answer 15 questions correctly in any knowledge field',
  NEW_03: 'Unlock 1 new fighter in the Fighter Roster (350 KC)',
  NEW_04: 'Score 5 PERFECT! hits and unleash 3 Ultimates',
  NEW_05: 'Battle across 4 different knowledge fields',
  NEW_06: 'Complete 2 Online PvP 1vs1 matches',
  NEW_07: 'Reach 15 total victories (Offline + Online)',
  ACH_01: 'Accumulate total match victories across all modes',
  ACH_02: 'Accumulate total correct quiz answers',
  ACH_03: 'Accumulate total ultra-fast PERFECT! answers',
  ACH_04: 'Achieve a record consecutive correct-answer streak (COMBO)',
  ACH_05: 'Accumulate total Online PvP 1vs1 victories',
  ACH_06: 'Collect unlocked fighters in Knowledge Arena',
  ACH_07: 'Win matches across multiple knowledge fields',
  ACH_08: 'Accumulate total Ultimate activations in battle',
};

export const ACHIEVEMENT_TIER_LABELS: Record<AchievementTierKey, string> = {
  dong: 'ĐỒNG',
  bac: 'BẠC',
  vang: 'VÀNG',
};

export const ACHIEVEMENT_TIER_LABELS_EN: Record<AchievementTierKey, string> = {
  dong: 'BRONZE',
  bac: 'SILVER',
  vang: 'GOLD',
};

export const TITLE_BRANCH_LABELS: Record<TitleBranch, string> = {
  chuyen_gia_chu_de: 'Chuyên Gia Chủ Đề',
  ky_nang_phan_xa: 'Kỹ Năng & Phản Xạ',
  dau_truong_online: 'Đấu Trường Online',
  suu_tap_gan_bo: 'Sưu Tập & Gắn Bó',
  danh_hieu_an: 'Danh Hiệu Ẩn',
};

export const TITLE_BRANCH_LABELS_EN: Record<TitleBranch, string> = {
  chuyen_gia_chu_de: 'Field Specialist',
  ky_nang_phan_xa: 'Skill & Reflex',
  dau_truong_online: 'Online Arena',
  suu_tap_gan_bo: 'Collection & Dedication',
  danh_hieu_an: 'Secret Titles',
};

export const RARITY_LABELS_EN: Record<TitleRarity, string> = {
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
};

export function getMissionName(id: string, fallbackVi: string, lang: Language): string {
  if (lang === 'en') return MISSION_NAMES_EN[id] || fallbackVi;
  return fallbackVi;
}

export function getMissionDescription(id: string, lang: Language): string {
  if (lang === 'en') return MISSION_DESCRIPTIONS_EN[id] || MISSION_DESCRIPTIONS[id] || '';
  return MISSION_DESCRIPTIONS[id] || '';
}

export function getAchievementTierLabel(tier: AchievementTierKey, lang: Language): string {
  return lang === 'en' ? ACHIEVEMENT_TIER_LABELS_EN[tier] : ACHIEVEMENT_TIER_LABELS[tier];
}

export function getTitleBranchLabel(branch: TitleBranch, lang: Language): string {
  return lang === 'en' ? TITLE_BRANCH_LABELS_EN[branch] : TITLE_BRANCH_LABELS[branch];
}

export function getRarityLabel(rarity: TitleRarity, lang: Language): string {
  if (lang === 'en') return RARITY_LABELS_EN[rarity];
  return MISSIONS_CONFIG.rarity_styles[rarity]?.label || rarity;
}

export function getTitleTexts(title: TitleDef, lang: Language): { name: string; description: string } {
  if (lang === 'en') {
    const en = MISSIONS_EN.titles?.[title.id];
    const cleanDesc = (en?.description || title.description)
      .replace(/\s*\(High School\)/gi, '')
      .replace(/\s*\(THPT\)/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    return {
      name: en?.name || title.name,
      description: cleanDesc,
    };
  }
  return { name: title.name, description: title.description };
}

export type QuickNavDestination = 'offline' | 'online' | 'gmail' | 'char_shop';

export function getMissionQuickNav(missionId: string): QuickNavDestination {
  if (missionId === 'DAY_07' || missionId === 'WK_05' || missionId === 'WK_06' || missionId === 'NEW_06' || missionId === 'ACH_05') {
    return 'online';
  }
  if (missionId === 'NEW_03' || missionId === 'ACH_06') {
    return 'char_shop';
  }
  if (missionId === 'NEW_01') {
    return 'offline';
  }
  return 'offline';
}
