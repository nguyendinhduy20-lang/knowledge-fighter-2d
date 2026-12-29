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

export const ACHIEVEMENT_TIER_LABELS: Record<AchievementTierKey, string> = {
  dong: 'ĐỒNG',
  bac: 'BẠC',
  vang: 'VÀNG',
};

export const TITLE_BRANCH_LABELS: Record<TitleBranch, string> = {
  chuyen_gia_chu_de: 'Chuyên Gia 12 Chủ Đề',
  ky_nang_phan_xa: 'Kỹ Năng & Phản Xạ',
  dau_truong_online: 'Đấu Trường Online',
  suu_tap_gan_bo: 'Sưu Tập & Gắn Bó',
  danh_hieu_an: 'Danh Hiệu Ẩn',
};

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
