import type { FieldId } from '@shared/fields';
import type { CharacterDef } from '@shared/types';

/** Tier 1 — Universal Combat & Quiz SFX keys (shared by all 180 fighters) */
export type Tier1SfxKey =
  | 'core_light'
  | 'core_heavy'
  | 'core_crit'
  | 'core_block'
  | 'core_counter'
  | 'core_break'
  | 'core_miss'
  | 'core_quiz_correct'
  | 'core_quiz_wrong'
  | 'core_countdown_urgent'
  | 'core_battle_start'
  | 'core_ko';

/** Tier 2 — 18 Skill Material SFX keys mapped across all 180 fighters */
export type SkillMaterialKey =
  | 'can_chien'
  | 'chem_sac'
  | 'dap_dat'
  | 'lua'
  | 'nham_thach'
  | 'nuoc_song'
  | 'bang_gia'
  | 'sam_set'
  | 'gio_loc'
  | 'tia_laser'
  | 'hologram'
  | 'hoa_chat'
  | 'song_am'
  | 'anh_sang'
  | 'bong_toi'
  | 'thao_duoc'
  | 'vuot_thu'
  | 'am_thuc';

/** Tier 3 — 12 Knowledge-Theme Ultimate Signature SFX keys */
export type Tier3UltKey = `ult_${FieldId}`;

export type StudioSfxKey = Tier1SfxKey | `skill_${SkillMaterialKey}` | Tier3UltKey;

export const TIER1_SFX_URLS: Record<Tier1SfxKey, string> = {
  core_light: '/assets/sfx/tier1/sfx_core_01_danh_thuong_nhe.mp3',
  core_heavy: '/assets/sfx/tier1/sfx_core_02_danh_thuong_nang.mp3',
  core_crit: '/assets/sfx/tier1/sfx_core_03_chi_mang_crit.mp3',
  core_block: '/assets/sfx/tier1/sfx_core_04_do_don_block.mp3',
  core_counter: '/assets/sfx/tier1/sfx_core_05_phan_don_counter.mp3',
  core_break: '/assets/sfx/tier1/sfx_core_06_pha_giap_break.mp3',
  core_miss: '/assets/sfx/tier1/sfx_core_07_truot_don_miss.mp3',
  core_quiz_correct: '/assets/sfx/tier1/sfx_core_11_tra_loi_dung.mp3',
  core_quiz_wrong: '/assets/sfx/tier1/sfx_core_12_tra_loi_sai.mp3',
  core_countdown_urgent: '/assets/sfx/tier1/sfx_core_13_dem_nguoc_gap.mp3',
  core_battle_start: '/assets/sfx/tier1/sfx_core_14_bat_dau_tran_chien.mp3',
  core_ko: '/assets/sfx/tier1/sfx_core_15_ket_thuc_ko.mp3',
};

export const TIER2_MATERIAL_URLS: Record<SkillMaterialKey, string> = {
  can_chien: '/assets/sfx/tier2/sfx_skill_01_can_chien_lien_hoan.mp3',
  chem_sac: '/assets/sfx/tier2/sfx_skill_02_chem_sac_vu_khi.mp3',
  dap_dat: '/assets/sfx/tier2/sfx_skill_03_dap_dat_chan_dong.mp3',
  lua: '/assets/sfx/tier2/sfx_skill_04_lua_bung_chay.mp3',
  nham_thach: '/assets/sfx/tier2/sfx_skill_05_nham_thach_phun_trao.mp3',
  nuoc_song: '/assets/sfx/tier2/sfx_skill_06_nuoc_song_than.mp3',
  bang_gia: '/assets/sfx/tier2/sfx_skill_07_bang_gia_dong_cung.mp3',
  sam_set: '/assets/sfx/tier2/sfx_skill_08_sam_set_loi_dien.mp3',
  gio_loc: '/assets/sfx/tier2/sfx_skill_09_gio_loc_xoay.mp3',
  tia_laser: '/assets/sfx/tier2/sfx_skill_10_tia_laser_khoa_hoc.mp3',
  hologram: '/assets/sfx/tier2/sfx_skill_11_hologram_du_lieu.mp3',
  hoa_chat: '/assets/sfx/tier2/sfx_skill_12_hoa_chat_phan_ung.mp3',
  song_am: '/assets/sfx/tier2/sfx_skill_13_song_am_nhac_cu.mp3',
  anh_sang: '/assets/sfx/tier2/sfx_skill_14_anh_sang_hao_quang.mp3',
  bong_toi: '/assets/sfx/tier2/sfx_skill_15_bong_toi_huyen_bi.mp3',
  thao_duoc: '/assets/sfx/tier2/sfx_skill_16_thao_duoc_tu_nhien.mp3',
  vuot_thu: '/assets/sfx/tier2/sfx_skill_17_vuot_thu_hoang_da.mp3',
  am_thuc: '/assets/sfx/tier2/sfx_skill_18_am_thuc_xao_nau_bung.mp3',
};

export const TIER3_ULT_URLS: Record<FieldId, string> = {
  school: '/assets/sfx/tier3/sfx_ult_01_hoc_duong.mp3',
  vietnam: '/assets/sfx/tier3/sfx_ult_02_van_hoa_viet_nam.mp3',
  movie: '/assets/sfx/tier3/sfx_ult_03_dien_anh.mp3',
  music: '/assets/sfx/tier3/sfx_ult_04_am_nhac.mp3',
  food: '/assets/sfx/tier3/sfx_ult_05_am_thuc.mp3',
  sport: '/assets/sfx/tier3/sfx_ult_06_the_thao.mp3',
  medical: '/assets/sfx/tier3/sfx_ult_07_y_te.mp3',
  science: '/assets/sfx/tier3/sfx_ult_08_khoa_hoc.mp3',
  ocean: '/assets/sfx/tier3/sfx_ult_09_hai_duong_hoc.mp3',
  wildlife: '/assets/sfx/tier3/sfx_ult_10_the_gioi_hoang_da.mp3',
  mythology: '/assets/sfx/tier3/sfx_ult_11_than_thoai.mp3',
  finance: '/assets/sfx/tier3/sfx_ult_12_tai_chinh.mp3',
  math: '/assets/sfx/tier3/sfx_ult_13_toan_hoc.mp3',
  history: '/assets/sfx/tier3/sfx_ult_14_lich_su_the_gioi.mp3',
  geo: '/assets/sfx/tier3/sfx_ult_15_dia_ly_ky_quan.mp3',
  anime: '/assets/sfx/tier3/sfx_ult_16_game_anime.mp3',
  literature: '/assets/sfx/tier3/sfx_ult_17_van_hoc_kinh_dien.mp3',
  fashion: '/assets/sfx/tier3/sfx_ult_18_my_thuat_thoi_trang.mp3',
  vehicles: '/assets/sfx/tier3/sfx_ult_19_phuong_tien_toc_do.mp3',
  prehistoric: '/assets/sfx/tier3/sfx_ult_20_khung_long_tien_su.mp3',
};

export const ALL_STUDIO_SFX_URLS: Record<StudioSfxKey, string> = {
  ...TIER1_SFX_URLS,
  skill_can_chien: TIER2_MATERIAL_URLS.can_chien,
  skill_chem_sac: TIER2_MATERIAL_URLS.chem_sac,
  skill_dap_dat: TIER2_MATERIAL_URLS.dap_dat,
  skill_lua: TIER2_MATERIAL_URLS.lua,
  skill_nham_thach: TIER2_MATERIAL_URLS.nham_thach,
  skill_nuoc_song: TIER2_MATERIAL_URLS.nuoc_song,
  skill_bang_gia: TIER2_MATERIAL_URLS.bang_gia,
  skill_sam_set: TIER2_MATERIAL_URLS.sam_set,
  skill_gio_loc: TIER2_MATERIAL_URLS.gio_loc,
  skill_tia_laser: TIER2_MATERIAL_URLS.tia_laser,
  skill_hologram: TIER2_MATERIAL_URLS.hologram,
  skill_hoa_chat: TIER2_MATERIAL_URLS.hoa_chat,
  skill_song_am: TIER2_MATERIAL_URLS.song_am,
  skill_anh_sang: TIER2_MATERIAL_URLS.anh_sang,
  skill_bong_toi: TIER2_MATERIAL_URLS.bong_toi,
  skill_thao_duoc: TIER2_MATERIAL_URLS.thao_duoc,
  skill_vuot_thu: TIER2_MATERIAL_URLS.vuot_thu,
  skill_am_thuc: TIER2_MATERIAL_URLS.am_thuc,
  ult_school: TIER3_ULT_URLS.school,
  ult_vietnam: TIER3_ULT_URLS.vietnam,
  ult_movie: TIER3_ULT_URLS.movie,
  ult_music: TIER3_ULT_URLS.music,
  ult_food: TIER3_ULT_URLS.food,
  ult_sport: TIER3_ULT_URLS.sport,
  ult_medical: TIER3_ULT_URLS.medical,
  ult_science: TIER3_ULT_URLS.science,
  ult_ocean: TIER3_ULT_URLS.ocean,
  ult_wildlife: TIER3_ULT_URLS.wildlife,
  ult_mythology: TIER3_ULT_URLS.mythology,
  ult_finance: TIER3_ULT_URLS.finance,
  ult_math: TIER3_ULT_URLS.math,
  ult_history: TIER3_ULT_URLS.history,
  ult_geo: TIER3_ULT_URLS.geo,
  ult_anime: TIER3_ULT_URLS.anime,
  ult_literature: TIER3_ULT_URLS.literature,
  ult_fashion: TIER3_ULT_URLS.fashion,
  ult_vehicles: TIER3_ULT_URLS.vehicles,
  ult_prehistoric: TIER3_ULT_URLS.prehistoric,
};

/**
 * Word-boundary-safe Vietnamese & English keyword table mapping any of the 180 fighters
 * and their individual moves into the exact matching Tier-2 audio material (18 groups).
 */
const MATERIAL_KEYWORDS: Record<SkillMaterialKey, string[]> = {
  can_chien: [
    'quyền', 'đấm', 'cước', 'võ sĩ', 'võ đài', 'karate', 'taekwondo', 'boxing',
    'cận chiến', 'liên hoàn', 'đấu vật', 'thể lực', 'bóng đá', 'bóng rổ', 'thủ môn',
    'quần vợt', 'cầu lông', 'parkour', 'bóng chuyền', 'đai đen', 'chưởng môn',
  ],
  chem_sac: [
    'kiếm', 'đao', 'chém', 'trảm', 'thương', 'giáo', 'cung', 'phi tiêu', 'mũi tên',
    'xuyên tâm', 'dao', 'kéo', 'rìu', 'mác', 'sắc bén', 'thước', 'phấn trắng',
    'bút lông', 'cọ vẽ', 'lưỡi', 'vết chém', 'thư pháp', 'kiếm sĩ',
  ],
  dap_dat: [
    'đập đất', 'chấn động', 'địa chấn', 'núi', 'sơn tinh', 'dời non', 'quật ngã',
    'gốm', 'sứ', 'cự nhân', 'khổng lồ', 'chùy', 'búa', 'nện', 'trọng kích',
    'khiên', 'thành lũy', 'san hô', 'tản viên', 'đá tảng', 'va đập', 'đô vật',
  ],
  lua: [
    'lửa', 'hỏa', 'bùng cháy', 'rực cháy', 'phượng hoàng', 'amaterasu', 'liệt hỏa',
    'pháo hoa', 'rồng lửa', 'đốt cháy', 'thiêu đốt', 'nến xanh', 'nến đỏ', 'màn lửa',
  ],
  nham_thach: [
    'nham thạch', 'dung nham', 'núi lửa', 'magma', 'lò nung', 'lò gạch', 'lò than',
    'than hồng', 'phun trào', 'hỏa diệm', 'địa chất',
  ],
  nuoc_song: [
    'nước', 'sóng thần', 'cuộn sóng', 'thủy long', 'thủy tinh', 'biển', 'đại dương',
    'bọt khí', 'tôm tít', 'bơi', 'kình ngư', 'thác', 'lạc long quân', 'poseidon',
    'long vương', 'tàu lặn', 'sứa', 'hải dương', 'thủy triều', 'cửu long',
  ],
  bang_gia: [
    'băng giá', 'hàn băng', 'đóng băng', 'tuyết', 'liệu pháp lạnh', 'chườm lạnh',
    'tia lạnh', 'trượt băng', 'gấu băng', 'mùa đông', 'bắc cực', 'pha lê',
    'tinh thể', 'sói tuyết',
  ],
  sam_set: [
    'sấm', 'sét', 'lôi điện', 'lôi động', 'tia chớp', 'zeus', 'thor', 'xung điện',
    'điện tim', 'từ trường', 'thánh gióng', 'cá mập lôi', 'chớp nhoáng', 'sốc điện',
    'cao áp', 'lôi',
  ],
  gio_loc: [
    'gió', 'lốc', 'bão', 'phong', 'cánh hải âu', 'đại bàng', 'chim ưng', 'lụa',
    'áo dài', 'quạt', 'bứt tốc', 'điền kinh', 'nhảy rào', 'nhào lộn', 'xuyên khói',
    'cánh', 'lướt gió', 'xé gió',
  ],
  tia_laser: [
    'laser', 'lượng tử', 'hạt nhân', 'plasma', 'ngân hà', 'phi hành gia', 'vũ trụ',
    'siêu tân tinh', 'vệ tinh', 'robot', 'người máy', 'mecha', 'cyberpunk', 'cyber',
    'viễn tưởng', 'x-quang', 'quang học', 'thiên thạch', 'phản lực', 'mặt trời',
  ],
  hologram: [
    'hologram', 'dữ liệu', 'an ninh mạng', 'tường lửa', 'mã độc', '6g', 'đa giác',
    'thực tế ảo', 'số hóa', 'thuật toán', 'blockchain', 'biểu đồ', 'chứng khoán',
    'tài chính', 'cổ phiếu', 'gọi vốn', 'ngân hàng', 'tỷ đô', 'khởi nghiệp',
    'lãi suất', 'đầu tư', 'phương trình', 'định lý', 'lập trình', 'tin học',
    'gói tin', 'phân tích', 'vfx',
  ],
  hoa_chat: [
    'hóa chất', 'axit', 'kết tủa', 'phản ứng', 'giải độc', 'độc tố', 'phi tiêu độc',
    'mưa độc', 'mực đen', 'thí nghiệm', 'phòng lab', 'giả kim', 'dược sĩ',
    'vi khuẩn', 'vi sinh', 'vắc xin', 'vaccine', 'xét nghiệm', 'hóa học',
    'phân tử', 'viên nang', 'hoạt chất',
  ],
  song_am: [
    'âm nhạc', 'guitar', 'piano', 'violin', 'vĩ cầm', 'sáo', 'trống', 'kèn',
    'jazz', 'rock', 'punk', 'rap', 'flow', 'cypher', 'ballad', 'hợp âm',
    'giai điệu', 'nhạc', 'ca sĩ', 'hát', 'micro', 'sóng âm', 'còi', 'dj',
    'bass', 'opera', 'quan họ', 'đàn', 'indie', 'pop', 'edm', 'hòa âm', 'âm trường',
  ],
  anh_sang: [
    'ánh sáng', 'hào quang', 'thiên thần', 'athena', 'valkyrie', 'apollo',
    'tượng vàng', 'minh tinh', 'đèn flash', 'đèn sao', 'đèn lồng', 'ngôi sao',
    'hoạt hình', 'kỷ lục ánh sáng', 'bảng vàng', 'hoàng kim', 'thảm đỏ', 'rực rỡ',
  ],
  bong_toi: [
    'bóng tối', 'huyền bí', 'hắc ám', 'bóng đêm', 'anubis', 'hades', 'tử thần',
    'nhẫn giả', 'ninja', 'sát thủ', 'màn mực', 'vực thẳm', 'đèn lồng vực',
    'ma cà rồng', 'ảo ảnh', 'bóng ma', 'nguyệt', 'âm phủ',
  ],
  thao_duoc: [
    'thảo dược', 'hoa sen', 'sen tháp', 'liên hoa', 'rừng', 'dây leo', 'nắp ấm',
    'nấm', 'tre', 'trúc', 'lương y', 'đông y', 'dược liệu', 'thực vật',
    'chữa lành', 'hồi nhịp', 'cứu hộ', 'sơ cứu', 'y tế', 'bác sĩ', 'phẫu thuật',
    'tim mạch', 'thần kinh', 'phấn hoa', 'vườn bẫy', 'dinh dưỡng',
  ],
  vuot_thu: [
    'vuốt', 'trảo', 'hổ', 'báo săn', 'sói', 'sư tử', 'gấu', 'bò tót', 'kỳ lân',
    'sao la', 'tê giác', 'cá sấu', 'múa lân', 'gầm thét', 'nanh', 'móng',
    'hoang dã', 'tề thiên', 'hầu vương', 'miêu', 'bastet', 'fenrir', 'long trảo',
  ],
  am_thuc: [
    'bếp', 'nướng', 'xào', 'nấu', 'chảo', 'gia vị', 'phở', 'bánh mì', 'trà sữa',
    'cà phê', 'barista', 'sushi', 'ramen', 'bbq', 'thực đơn', 'ẩm thực', 'lẩu',
    'bánh', 'cocktail', 'nhào bột', 'cay nồng', 'ớt đỏ', 'đầu bếp',
  ],
};

const FIELD_DEFAULT_MATERIAL: Record<FieldId, SkillMaterialKey> = {
  school: 'hologram',
  vietnam: 'chem_sac',
  movie: 'anh_sang',
  music: 'song_am',
  food: 'am_thuc',
  sport: 'can_chien',
  medical: 'thao_duoc',
  science: 'tia_laser',
  finance: 'hologram',
  mythology: 'anh_sang',
  ocean: 'nuoc_song',
  wildlife: 'vuot_thu',
  math: 'hologram',
  history: 'chem_sac',
  geo: 'dap_dat',
  anime: 'tia_laser',
  literature: 'anh_sang',
  fashion: 'anh_sang',
  vehicles: 'gio_loc',
  prehistoric: 'vuot_thu',
};

function normalizeSearchText(raw: string): string {
  return ` ${raw
    .toLowerCase()
    .replace(/[.,!?;:()[\]{}"'“”‘’/\\|—–\-•·+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function scoreMaterial(text: string): { material: SkillMaterialKey | null; score: number } {
  const hay = normalizeSearchText(text);
  let best: SkillMaterialKey | null = null;
  let bestScore = 0;

  for (const [mat, keywords] of Object.entries(MATERIAL_KEYWORDS) as [SkillMaterialKey, string[]][]) {
    let score = 0;
    for (const kw of keywords) {
      if (hay.includes(` ${kw} `)) {
        score += 4;
      } else if (kw.length >= 4 && hay.includes(kw)) {
        score += 2;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = mat;
    }
  }
  return { material: best, score: bestScore };
}

const characterMaterialCache = new Map<string, SkillMaterialKey>();

/**
 * Resolves the exact Tier-2 skill material (1 of 18) for a fighter and optional specific move name.
 * Checks the active move first (e.g., Thánh Gióng's lightning fist vs fire ultimate),
 * then the fighter's core identity, and finally falls back safely to the theme default.
 */
export function resolveSkillMaterial(char: CharacterDef | undefined, moveName?: string): SkillMaterialKey {
  if (!char) return 'can_chien';

  // 1. Check specific active move name first for per-move sonic accuracy
  if (moveName) {
    const moveHit = scoreMaterial(moveName);
    if (moveHit.material && moveHit.score >= 4) {
      return moveHit.material;
    }
  }

  // 2. Cached per-character primary material
  const cached = characterMaterialCache.get(char.id);
  if (cached) return cached;

  const primaryText = [char.name, char.skill, char.ultimate, ...(char.moveset || [])].join(' ');
  const primaryHit = scoreMaterial(primaryText);
  if (primaryHit.material) {
    characterMaterialCache.set(char.id, primaryHit.material);
    return primaryHit.material;
  }

  const bioHit = scoreMaterial(char.bio || '');
  const resolved = bioHit.material || FIELD_DEFAULT_MATERIAL[char.field] || 'can_chien';
  characterMaterialCache.set(char.id, resolved);
  return resolved;
}

function stripDiacritics(raw: string): string {
  return normalizeSearchText(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/_/g, ' ');
}

/**
 * Safe fuzzy keyword resolver if any external caller passes a raw SFX key, filename slug, or Vietnamese keyword.
 */
export function resolveStudioSfxByKeyword(query: string): StudioSfxKey {
  const q = stripDiacritics(query);
  // Tier-3 ultimate slug matching
  if (q.includes('ult') || q.includes('tuyet chieu')) {
    if (q.includes('hoc duong') || q.includes('school')) return 'ult_school';
    if (q.includes('viet nam') || q.includes('vietnam')) return 'ult_vietnam';
    if (q.includes('dien anh') || q.includes('movie')) return 'ult_movie';
    if (q.includes('am nhac') || q.includes('music')) return 'ult_music';
    if (q.includes('am thuc') || q.includes('food')) return 'ult_food';
    if (q.includes('the thao') || q.includes('sport')) return 'ult_sport';
    if (q.includes('y te') || q.includes('medical')) return 'ult_medical';
    if (q.includes('khoa hoc') || q.includes('science')) return 'ult_science';
    if (q.includes('hai duong') || q.includes('ocean')) return 'ult_ocean';
    if (q.includes('hoang da') || q.includes('wildlife')) return 'ult_wildlife';
    if (q.includes('than thoai') || q.includes('mythology')) return 'ult_mythology';
    if (q.includes('tai chinh') || q.includes('finance')) return 'ult_finance';
    if (q.includes('toan hoc') || q.includes('math')) return 'ult_math';
    if (q.includes('lich su') || q.includes('history')) return 'ult_history';
    if (q.includes('dia ly') || q.includes('ky quan') || q.includes('geo')) return 'ult_geo';
    if (q.includes('anime') || q.includes('truyen tranh') || q.includes('game')) return 'ult_anime';
    if (q.includes('van hoc') || q.includes('kinh dien') || q.includes('literature')) return 'ult_literature';
    if (q.includes('my thuat') || q.includes('hoi hoa') || q.includes('thoi trang') || q.includes('fashion')) return 'ult_fashion';
    if (q.includes('phuong tien') || q.includes('hang khong') || q.includes('toc do') || q.includes('vehicles')) return 'ult_vehicles';
    if (q.includes('khung long') || q.includes('tien su') || q.includes('prehistoric') || q.includes('dino')) return 'ult_prehistoric';
  }
  // Tier-1 core matching (word-boundary safe)
  if (q.includes(' ko ') || q.includes(' ket thuc ')) return 'core_ko';
  if (q.includes(' chien ') || q.includes(' bat dau ')) return 'core_battle_start';
  if (q.includes(' dem nguoc ') || q.includes(' urgent ')) return 'core_countdown_urgent';
  if (q.includes(' tra loi dung ') || q.includes(' correct ')) return 'core_quiz_correct';
  if (q.includes(' tra loi sai ') || q.includes(' wrong ')) return 'core_quiz_wrong';
  if (q.includes(' chi mang ') || q.includes(' crit ')) return 'core_crit';
  if (q.includes(' phan don ') || q.includes(' counter ')) return 'core_counter';
  if (q.includes(' pha giap ') || q.includes(' break ')) return 'core_break';
  if (q.includes(' do don ') || q.includes(' block ')) return 'core_block';
  if (q.includes(' truot ') || q.includes(' miss ')) return 'core_miss';
  if (q.includes(' nang ') || q.includes(' heavy ')) return 'core_heavy';

  // Tier-2 exact Vietnamese keyword scoring first
  const matHit = scoreMaterial(query);
  if (matHit.material) return `skill_${matHit.material}`;

  // Tier-2 ASCII / filename slug fallback
  for (const [mat, keywords] of Object.entries(MATERIAL_KEYWORDS) as [SkillMaterialKey, string[]][]) {
    const slug = mat.replace(/_/g, ' ');
    if (q.includes(` ${slug} `) || keywords.some((kw) => q.includes(stripDiacritics(kw)))) {
      return `skill_${mat}`;
    }
  }
  return 'core_light';
}
