/** 20 knowledge fields – 19 curated 5,000-question banks (95,000 questions) + Math infinite procedural generator, each with fighters, arenas, and studio BGM. */
export type FieldId =
  | 'school'
  | 'vietnam'
  | 'movie'
  | 'music'
  | 'food'
  | 'sport'
  | 'medical'
  | 'science'
  | 'finance'
  | 'mythology'
  | 'ocean'
  | 'wildlife'
  | 'math'
  | 'history'
  | 'geo'
  | 'anime'
  | 'literature'
  | 'fashion'
  | 'vehicles'
  | 'prehistoric';

import type { Language } from './i18n';

export interface FieldDef {
  id: FieldId;
  name: string;
  nameEn: string;
  short: string;
  shortEn: string;
  accent: string;
  accent2: string;
  /** Original folder name on Google Drive (kept verbatim, incl. "Sciene"). */
  driveFolder: string;
  questionFolder: string;
  /** True when questions are generated dynamically on the fly instead of loaded from a static JSON bank. */
  proceduralQuiz?: boolean;
  icon: string;
  card: string;
  tagline: string;
  taglineEn: string;
  /** music parameters for the procedural BGM fallback */
  bgm: { bpm: number; root: number; scale: number[]; wave: OscillatorType };
}

const NEO_ICONS = 'assets/neo_comic/icons';
const NEO_COVERS = 'assets/neo_comic/covers';

export const FIELDS: FieldDef[] = [
  {
    id: 'school', name: 'Học đường', nameEn: 'School', short: 'Học đường', shortEn: 'School', accent: '#2563EB', accent2: '#93C5FD',
    driveFolder: 'school', questionFolder: 'Kho_Cau_Hoi_Hoc_Duong_THPT_1000_Cau',
    icon: `${NEO_ICONS}/school.webp`, card: `${NEO_COVERS}/school.webp`,
    tagline: 'Toán, Lý, Hóa, Văn, Sử, Địa và kiến thức phổ thông',
    taglineEn: 'Math, Physics, Chemistry, Literature, History & core subjects',
    bgm: { bpm: 128, root: 57, scale: [0, 2, 4, 7, 9], wave: 'square' },
  },
  {
    id: 'vietnam', name: 'Văn hóa Việt Nam', nameEn: 'Vietnamese Culture', short: 'Văn hóa VN', shortEn: 'VN Culture', accent: '#E11D48', accent2: '#FFE600',
    driveFolder: 'Vietnam', questionFolder: 'Kho_Cau_Hoi_Van_Hoa_Viet_Nam_1000_Cau',
    icon: `${NEO_ICONS}/vietnam.webp`, card: `${NEO_COVERS}/vietnam.webp`,
    tagline: 'Di sản, lễ hội, ẩm thực, danh nhân',
    taglineEn: 'Heritage, festivals, traditions & historical figures',
    bgm: { bpm: 112, root: 50, scale: [0, 2, 5, 7, 9], wave: 'triangle' },
  },
  {
    id: 'movie', name: 'Điện ảnh & Sân khấu', nameEn: 'Cinema & Stage', short: 'Điện ảnh', shortEn: 'Cinema', accent: '#C026D3', accent2: '#F5D0FE',
    driveFolder: 'Movie', questionFolder: 'Kho_Cau_Hoi_Dien_Anh_San_Khau_1000_Cau',
    icon: `${NEO_ICONS}/movie.webp`, card: `${NEO_COVERS}/movie.webp`,
    tagline: 'Hollywood, Oscar, anime, kịch nói',
    taglineEn: 'Hollywood, Oscars, anime & performing arts',
    bgm: { bpm: 120, root: 52, scale: [0, 3, 5, 7, 10], wave: 'sawtooth' },
  },
  {
    id: 'music', name: 'Âm nhạc', nameEn: 'Music', short: 'Âm nhạc', shortEn: 'Music', accent: '#7C3AED', accent2: '#F472B6',
    driveFolder: 'music', questionFolder: 'Kho_Cau_Hoi_Am_Nhac_1000_Cau',
    icon: `${NEO_ICONS}/music.webp`, card: `${NEO_COVERS}/music.webp`,
    tagline: 'Dân ca, V-pop, K-pop, cổ điển, nhạc cụ',
    taglineEn: 'Folk, pop, K-pop, classical & instruments',
    bgm: { bpm: 132, root: 53, scale: [0, 3, 5, 7, 10], wave: 'sawtooth' },
  },
  {
    id: 'food', name: 'Ẩm thực & F&B', nameEn: 'Culinary & F&B', short: 'Ẩm thực', shortEn: 'Culinary', accent: '#F97316', accent2: '#FDE047',
    driveFolder: 'food', questionFolder: 'Kho_Cau_Hoi_Am_Thuc_FB_1000_Cau',
    icon: `${NEO_ICONS}/food.webp`, card: `${NEO_COVERS}/food.webp`,
    tagline: 'Món Việt, ẩm thực thế giới, đồ uống',
    taglineEn: 'Vietnamese dishes, world cuisine & beverages',
    bgm: { bpm: 118, root: 55, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
  },
  {
    id: 'sport', name: 'Thể thao', nameEn: 'Sports', short: 'Thể thao', shortEn: 'Sports', accent: '#EF4444', accent2: '#E2E8F0',
    driveFolder: 'sport', questionFolder: 'Kho_Cau_Hoi_The_Thao_1000_Cau',
    icon: `${NEO_ICONS}/sport.webp`, card: `${NEO_COVERS}/sport.webp`,
    tagline: 'Bóng đá, Olympic, SEA Games, eSports',
    taglineEn: 'Football, Olympics, athletics & eSports',
    bgm: { bpm: 140, root: 52, scale: [0, 2, 3, 7, 8], wave: 'square' },
  },
  {
    id: 'medical', name: 'Y tế & Sức khỏe cộng đồng', nameEn: 'Health & Medicine', short: 'Y tế', shortEn: 'Health', accent: '#10B981', accent2: '#6EE7B7',
    driveFolder: 'medical', questionFolder: 'Kho_Cau_Hoi_Y_Te_Suc_Khoe_1000_Cau',
    icon: `${NEO_ICONS}/medical.webp`, card: `${NEO_COVERS}/medical.webp`,
    tagline: 'Cơ thể, dinh dưỡng, sơ cứu, phòng bệnh',
    taglineEn: 'Human body, nutrition, first aid & wellness',
    bgm: { bpm: 116, root: 57, scale: [0, 2, 4, 7, 11], wave: 'triangle' },
  },
  {
    id: 'science', name: 'Khoa học & Công nghệ', nameEn: 'Science & Tech', short: 'Khoa học', shortEn: 'Science', accent: '#06B6D4', accent2: '#38BDF8',
    driveFolder: 'Sciene', questionFolder: 'Kho_Cau_Hoi_Khoa_Hoc_Cong_Nghe_1000_Cau',
    icon: `${NEO_ICONS}/science.webp`, card: `${NEO_COVERS}/science.webp`,
    tagline: 'Vũ trụ, AI, Internet, phát minh',
    taglineEn: 'Space, AI, Internet & breakthrough inventions',
    bgm: { bpm: 126, root: 50, scale: [0, 2, 3, 7, 10], wave: 'sawtooth' },
  },
  {
    id: 'finance', name: 'Kinh tế & Tài chính', nameEn: 'Economics & Finance', short: 'Tài chính', shortEn: 'Finance', accent: '#F59E0B', accent2: '#4ADE80',
    driveFolder: 'Finance', questionFolder: 'Finance',
    icon: `${NEO_ICONS}/finance.webp`, card: `${NEO_COVERS}/finance.webp`,
    tagline: 'Chứng khoán, ngân hàng, vĩ mô, thương mại số',
    taglineEn: 'Markets, banking, macroeconomics & digital commerce',
    bgm: { bpm: 130, root: 54, scale: [0, 2, 4, 7, 9], wave: 'sawtooth' },
  },
  {
    id: 'mythology', name: 'Thần thoại & Truyền thuyết', nameEn: 'Mythology & Legends', short: 'Thần thoại', shortEn: 'Mythology', accent: '#6366F1', accent2: '#FDE047',
    driveFolder: 'Mythology', questionFolder: 'Mythology',
    icon: `${NEO_ICONS}/mythology.webp`, card: `${NEO_COVERS}/mythology.webp`,
    tagline: 'Việt Nam, Hy Lạp, Bắc Âu, Ai Cập, Á Đông',
    taglineEn: 'Vietnamese, Greek, Norse, Egyptian & East Asian myths',
    bgm: { bpm: 122, root: 48, scale: [0, 2, 3, 7, 8], wave: 'sawtooth' },
  },
  {
    id: 'ocean', name: 'Hải dương học', nameEn: 'Oceanography', short: 'Hải dương', shortEn: 'Ocean', accent: '#0284C7', accent2: '#67E8F9',
    driveFolder: 'Ocean', questionFolder: 'Ocean',
    icon: `${NEO_ICONS}/ocean.webp`, card: `${NEO_COVERS}/ocean.webp`,
    tagline: 'Đại dương, rạn san hô, biển sâu, biển đảo VN',
    taglineEn: 'Oceans, coral reefs, deep sea & marine ecology',
    bgm: { bpm: 124, root: 52, scale: [0, 2, 5, 7, 10], wave: 'triangle' },
  },
  {
    id: 'wildlife', name: 'Thế giới Hoang dã', nameEn: 'Wildlife', short: 'Hoang dã', shortEn: 'Wildlife', accent: '#65A30D', accent2: '#BEF264',
    driveFolder: 'Wildlife', questionFolder: 'Wildlife',
    icon: `${NEO_ICONS}/wildlife.webp`, card: `${NEO_COVERS}/wildlife.webp`,
    tagline: 'Động thực vật, rừng nguyên sinh, sinh thái, bảo tồn',
    taglineEn: 'Animals, rainforests, ecosystems & conservation',
    bgm: { bpm: 134, root: 55, scale: [0, 3, 5, 7, 10], wave: 'square' },
  },
  {
    id: 'math', name: 'Toán Học', nameEn: 'Mathematics', short: 'Toán học', shortEn: 'Math', accent: '#00B8D4', accent2: '#FFE600',
    driveFolder: 'Math', questionFolder: 'procedural_math', proceduralQuiz: true,
    icon: `${NEO_ICONS}/math.webp`, card: `${NEO_COVERS}/math.webp`,
    tagline: 'Tính nhẩm + − × ÷, biểu thức hỗn hợp, tìm X vô hạn',
    taglineEn: 'Mental arithmetic + − × ÷, mixed expressions & infinite Find X',
    bgm: { bpm: 136, root: 57, scale: [0, 3, 5, 7, 10], wave: 'square' },
  },
  {
    id: 'history', name: 'Lịch sử Thế giới', nameEn: 'World History', short: 'Lịch sử TG', shortEn: 'History', accent: '#D97706', accent2: '#FDE047',
    driveFolder: 'WorldHistory', questionFolder: 'WorldHistory',
    icon: `${NEO_ICONS}/history.webp`, card: `${NEO_COVERS}/history.webp`,
    tagline: 'Văn minh cổ đại, trung cổ, phục hưng, thế chiến & hiện đại',
    taglineEn: 'Ancient civilizations, medieval, renaissance & modern history',
    bgm: { bpm: 128, root: 50, scale: [0, 2, 3, 7, 8], wave: 'sawtooth' },
  },
  {
    id: 'geo', name: 'Địa lý & Kỳ quan Thế giới', nameEn: 'Geography & World Wonders', short: 'Địa lý & Kỳ quan', shortEn: 'Geography', accent: '#0D9488', accent2: '#5EEAD4',
    driveFolder: 'Geo', questionFolder: 'Geo',
    icon: `${NEO_ICONS}/geo.webp`, card: `${NEO_COVERS}/geo.webp`,
    tagline: 'Châu lục, thủ đô, sông núi, đại dương & 7 kỳ quan thế giới',
    taglineEn: 'Continents, capitals, landmarks & the 7 World Wonders',
    bgm: { bpm: 126, root: 53, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
  },
  {
    id: 'anime', name: 'Game, Anime & Truyện Tranh', nameEn: 'Games, Anime & Comics', short: 'Game & Anime', shortEn: 'Games & Anime', accent: '#EC4899', accent2: '#38BDF8',
    driveFolder: 'anime', questionFolder: 'anime',
    icon: `${NEO_ICONS}/anime.webp`, card: `${NEO_COVERS}/anime.webp`,
    tagline: 'Game kinh điển, Esports, Manga, Anime & Siêu anh hùng',
    taglineEn: 'Classic games, Esports, Manga, Anime & Superheroes',
    bgm: { bpm: 138, root: 55, scale: [0, 3, 5, 7, 10], wave: 'square' },
  },
  {
    id: 'literature', name: 'Văn Học & Kinh Điển Thế Giới', nameEn: 'World Literature & Classics', short: 'Văn học TG', shortEn: 'Literature', accent: '#B45309', accent2: '#FDE68A',
    driveFolder: 'vanhoc', questionFolder: 'vanhoc',
    icon: `${NEO_ICONS}/literature.webp`, card: `${NEO_COVERS}/literature.webp`,
    tagline: 'Sử thi, kiệt tác kinh điển, trinh thám, Nobel & văn học VN',
    taglineEn: 'Epics, timeless classics, mystery, Nobel laureates & poetry',
    bgm: { bpm: 120, root: 50, scale: [0, 2, 3, 7, 8], wave: 'triangle' },
  },
  {
    id: 'fashion', name: 'Hội Họa, Mỹ Thuật & Thời Trang Kinh Điển', nameEn: 'Fine Arts & Classic Fashion', short: 'Mỹ Thuật & Thời Trang', shortEn: 'Art & Fashion', accent: '#BE185D', accent2: '#FDE68A',
    driveFolder: 'fasion', questionFolder: 'fasion',
    icon: `${NEO_ICONS}/fashion.webp`, card: `${NEO_COVERS}/fashion.webp`,
    tagline: 'Phục hưng, ấn tượng, điêu khắc, haute couture & áo dài kinh điển',
    taglineEn: 'Renaissance, Impressionism, sculpture, haute couture & iconic style',
    bgm: { bpm: 122, root: 53, scale: [0, 2, 4, 7, 9], wave: 'triangle' },
  },
  {
    id: 'vehicles', name: 'Thế Giới Phương Tiện, Hàng Không & Tốc Độ', nameEn: 'Vehicles, Aviation & Speed', short: 'Phương Tiện & Tốc Độ', shortEn: 'Vehicles & Speed', accent: '#EA580C', accent2: '#38BDF8',
    driveFolder: 'giaothong', questionFolder: 'giaothong',
    icon: `${NEO_ICONS}/vehicles.webp`, card: `${NEO_COVERS}/vehicles.webp`,
    tagline: 'Siêu xe, F1, MotoGP, hàng không siêu âm, tàu cao tốc & xe điện',
    taglineEn: 'Supercars, F1, MotoGP, supersonic jets, bullet trains & EVs',
    bgm: { bpm: 140, root: 57, scale: [0, 3, 5, 7, 10], wave: 'sawtooth' },
  },
  {
    id: 'prehistoric', name: 'Khủng Long & Thế Giới Tiền Sử', nameEn: 'Dinosaurs & Prehistoric World', short: 'Khủng Long & Tiền Sử', shortEn: 'Dinosaurs & Prehistoric', accent: '#D97706', accent2: '#EF4444',
    driveFolder: 'theme_20_khung_long_tien_su_master_tron_bo', questionFolder: 'prehistoric',
    icon: `${NEO_ICONS}/prehistoric.webp`, card: `${NEO_COVERS}/prehistoric.webp`,
    tagline: 'T-Rex, khủng long kỷ Jura – Phấn Trắng, quái thú biển cổ & kỷ Băng Hà',
    taglineEn: 'T-Rex, Jurassic & Cretaceous dinosaurs, ancient sea monsters & Ice Age beasts',
    bgm: { bpm: 132, root: 48, scale: [0, 2, 3, 7, 8], wave: 'sawtooth' },
  },
];

export const FIELD_MAP: Record<FieldId, FieldDef> = Object.fromEntries(FIELDS.map((f) => [f.id, f])) as Record<FieldId, FieldDef>;
export const FIELD_IDS = FIELDS.map((f) => f.id);
export const isFieldId = (v: unknown): v is FieldId => typeof v === 'string' && (FIELD_IDS as string[]).includes(v);
export const isProceduralField = (field: FieldId): boolean => Boolean(FIELD_MAP[field]?.proceduralQuiz);

export function getFieldTexts(fieldOrId: FieldDef | FieldId, lang: Language): { name: string; short: string; tagline: string } {
  const f = typeof fieldOrId === 'string' ? FIELD_MAP[fieldOrId] : fieldOrId;
  if (!f) return { name: '', short: '', tagline: '' };
  return lang === 'en'
    ? { name: f.nameEn, short: f.shortEn, tagline: f.taglineEn }
    : { name: f.name, short: f.short, tagline: f.tagline };
}
