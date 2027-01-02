import React, { useEffect, useMemo, useState } from 'react';
import { soundEngine } from '../engine/SoundEngine';
import { SharpCanvasImage } from '../components/SharpCanvasImage';
import { useLanguage } from '../services/LanguageContext';
import { HD_BG_VER, resolveBgAssetUrl } from '../services/bgAssetUrl';

interface LoadingThemeSlide {
  slug: string;
  name: string;
  nameEn: string;
  accent: string;
  image: string;
  tip: string;
  tipEn: string;
}

const ASSET_VER = HD_BG_VER;

const LOADING_THEMES: LoadingThemeSlide[] = [
  {
    slug: '01_hoc_duong',
    name: 'HỌC ĐƯỜNG',
    nameEn: 'SCHOOL',
    accent: '#3B82F6',
    image: `/assets/update2/loading/themes/loading_01_hoc_duong_19x9.webp?${ASSET_VER}`,
    tip: 'Trả lời đúng dưới 30% thời gian để kích hoạt đòn PERFECT ×1.5 sát thương!',
    tipEn: 'Answer correctly under 30% of the timer to unleash a PERFECT ×1.5 critical strike!',
  },
  {
    slug: '02_van_hoa_viet_nam',
    name: 'VĂN HÓA VIỆT NAM',
    nameEn: 'VIETNAMESE CULTURE',
    accent: '#E11D48',
    image: `/assets/update2/loading/themes/loading_02_van_hoa_viet_nam_19x9.webp?${ASSET_VER}`,
    tip: 'Giữ chuỗi Combo trả lời đúng liên tiếp để nạp đầy 100% thanh Nộ và tung Tuyệt Chiêu!',
    tipEn: 'Keep your Combo streak alive to charge 100% Fury and unleash your Ultimate!',
  },
  {
    slug: '03_dien_anh',
    name: 'ĐIỆN ẢNH & SÂN KHẤU',
    nameEn: 'CINEMA & STAGE',
    accent: '#C026D3',
    image: `/assets/update2/loading/themes/loading_03_dien_anh_19x9.webp?${ASSET_VER}`,
    tip: '20 lĩnh vực tri thức đa dạng từ khủng long tiền sử, mỹ thuật, tốc độ, anime đến Toán tự sinh vô hạn!',
    tipEn: 'Explore 20 knowledge arenas from Prehistoric Dinosaurs, Fine Arts & Anime to infinite Mental Math!',
  },
  {
    slug: '04_am_nhac',
    name: 'ÂM NHẠC',
    nameEn: 'MUSIC',
    accent: '#8B5CF6',
    image: `/assets/update2/loading/themes/loading_04_am_nhac_19x9.webp?${ASSET_VER}`,
    tip: 'Mỗi lĩnh vực đều có bản nhạc chiến đấu và 15 võ sĩ với bộ chiêu thức riêng biệt!',
    tipEn: 'Every field features its own battle soundtrack and 15 fighters with unique movesets!',
  },
  {
    slug: '05_am_thuc',
    name: 'ẨM THỰC & F&B',
    nameEn: 'CULINARY & F&B',
    accent: '#F97316',
    image: `/assets/update2/loading/themes/loading_05_am_thuc_19x9.webp?${ASSET_VER}`,
    tip: 'Tích lũy Know Coin từ chiến thắng, lên cấp và nhiệm vụ để mở khóa toàn bộ 300 võ sĩ!',
    tipEn: 'Earn Know Coins from victories, level-ups, and missions to unlock all 300 fighters!',
  },
  {
    slug: '06_the_thao',
    name: 'THỂ THAO',
    nameEn: 'SPORTS',
    accent: '#EF4444',
    image: `/assets/update2/loading/themes/loading_06_the_thao_19x9.webp?${ASSET_VER}`,
    tip: 'Đấu Online PvP 1vs1 tự động gộp chung toàn bộ sàn đấu đã mở khóa của cả 2 người chơi!',
    tipEn: 'Online PvP 1vs1 automatically combines all unlocked arenas from both players!',
  },
  {
    slug: '07_y_te',
    name: 'Y TẾ & SỨC KHỎE',
    nameEn: 'HEALTH & MEDICINE',
    accent: '#10B981',
    image: `/assets/update2/loading/themes/loading_07_y_te_19x9.webp?${ASSET_VER}`,
    tip: 'Câu hỏi càng khó thì đòn đánh tung ra càng mạnh và cộng thêm nhiều điểm Nộ!',
    tipEn: 'Harder questions deal heavier strikes and generate more Fury!',
  },
  {
    slug: '08_khoa_hoc',
    name: 'KHOA HỌC & CÔNG NGHỆ',
    nameEn: 'SCIENCE & TECH',
    accent: '#06B6D4',
    image: `/assets/update2/loading/themes/loading_08_khoa_hoc_19x9.webp?${ASSET_VER}`,
    tip: 'Đăng nhập Gmail để đồng bộ Cấp độ, Know Coin, Tướng và Sàn đấu xuyên suốt mọi thiết bị!',
    tipEn: 'Sign in with Gmail to sync your Level, Know Coins, Fighters, and Arenas across devices!',
  },
  {
    slug: '09_hai_duong_hoc',
    name: 'HẢI DƯƠNG HỌC',
    nameEn: 'OCEANOGRAPHY',
    accent: '#0EA5E9',
    image: `/assets/update2/loading/themes/loading_09_hai_duong_hoc_19x9.webp?${ASSET_VER}`,
    tip: 'Chế độ Offline hoạt động 100% không cần mạng với kho câu hỏi đầy đủ tích hợp sẵn!',
    tipEn: 'Offline mode works 100% without internet with full built-in quiz banks!',
  },
  {
    slug: '10_the_gioi_hoang_da',
    name: 'THẾ GIỚI HOANG DÃ',
    nameEn: 'WILDLIFE',
    accent: '#22C55E',
    image: `/assets/update2/loading/themes/loading_10_the_gioi_hoang_da_19x9.webp?${ASSET_VER}`,
    tip: 'Trả lời sai hoặc hết giờ sẽ làm đứt chuỗi Combo và tạo sơ hở để đối thủ Phản Đòn!',
    tipEn: 'Wrong answers or timeouts break your Combo and leave you open to a Counter-Attack!',
  },
  {
    slug: '11_than_thoai',
    name: 'THẦN THOẠI & TRUYỀN THUYẾT',
    nameEn: 'MYTHOLOGY & LEGENDS',
    accent: '#A855F7',
    image: `/assets/update2/loading/themes/loading_11_than_thoai_19x9.webp?${ASSET_VER}`,
    tip: 'Tài khoản mới được tặng sẵn 80 võ sĩ và 80 sàn đấu miễn phí trên cả 20 lĩnh vực!',
    tipEn: 'New accounts start with 80 fighters and 80 arenas unlocked free across all 20 fields!',
  },
  {
    slug: '12_tai_chinh',
    name: 'KINH TẾ & TÀI CHÍNH',
    nameEn: 'ECONOMICS & FINANCE',
    accent: '#F59E0B',
    image: `/assets/update2/loading/themes/loading_12_tai_chinh_19x9.webp?${ASSET_VER}`,
    tip: 'Trong phòng chờ Online, bạn có thể chat trực tiếp để thống nhất chủ đề và mở khóa tướng ngay lập tức!',
    tipEn: 'Chat live in the Online Lobby to pick a topic and unlock fighters right before battle!',
  },
  {
    slug: '13_toan_hoc',
    name: 'TOÁN HỌC (TÍNH NHẨM)',
    nameEn: 'MATHEMATICS (MENTAL MATH)',
    accent: '#00B8D4',
    image: `/assets/update2/loading/themes/loading_13_toan_hoc_19x9.webp?${ASSET_VER}`,
    tip: 'Chủ đề Toán Học tự động sinh vô hạn phép tính nhẩm + − × ÷, biểu thức hỗn hợp và tìm X!',
    tipEn: 'Mathematics dynamically generates endless mental arithmetic, mixed expressions & Find X!',
  },
  {
    slug: '14_lich_su_the_gioi',
    name: 'LỊCH SỬ THẾ GIỚI',
    nameEn: 'WORLD HISTORY',
    accent: '#D97706',
    image: `/assets/update2/loading/themes/loading_14_lich_su_the_gioi_19x9.webp?${ASSET_VER}`,
    tip: 'Khám phá 15 vị tướng huyền thoại lịch sử từ Ai Cập cổ đại, Sparta, Viking đến Thời đại Vũ trụ!',
    tipEn: 'Command 15 legendary historical warriors from Ancient Egypt and Sparta to the Space Age!',
  },
  {
    slug: '15_dia_ly_ky_quan',
    name: 'ĐỊA LÝ & KỲ QUAN THẾ GIỚI',
    nameEn: 'GEOGRAPHY & WORLD WONDERS',
    accent: '#0D9488',
    image: `/assets/update2/loading/themes/loading_15_dia_ly_ky_quan_19x9.webp?${ASSET_VER}`,
    tip: 'Chinh phục 15 đấu trường kỳ quan thế giới từ Vịnh Hạ Long đến Đỉnh Phú Sĩ!',
    tipEn: 'Battle across 15 breathtaking world wonder arenas from Ha Long Bay to Mount Fuji!',
  },
  {
    slug: '16_game_anime_truyen_tranh',
    name: 'GAME, ANIME & TRUYỆN TRANH',
    nameEn: 'GAMES, ANIME & COMICS',
    accent: '#EC4899',
    image: `/assets/update2/loading/themes/loading_16_game_anime_19x9.webp?${ASSET_VER}`,
    tip: 'Đấu trí qua đa vũ trụ Game Arcade, Esports, Manga, Anime và Siêu anh hùng!',
    tipEn: 'Duel across the multiverse of Arcade Games, Esports, Manga, Anime & Superheroes!',
  },
  {
    slug: '17_van_hoc_kinh_dien_the_gioi',
    name: 'VĂN HỌC & KINH ĐIỂN THẾ GIỚI',
    nameEn: 'WORLD LITERATURE & CLASSICS',
    accent: '#B45309',
    image: `/assets/update2/loading/themes/loading_17_van_hoc_kinh_dien_19x9.webp?${ASSET_VER}`,
    tip: 'Bước vào 15 đấu trường văn chương kinh điển từ Đồi Cối Xay Gió đến Con Phố Sương Mù London!',
    tipEn: 'Step into 15 iconic literary arenas from Don Quixote’s Windmills to foggy London streets!',
  },
  {
    slug: '18_hoi_hoa_my_thuat_thoi_trang',
    name: 'HỘI HỌA, MỸ THUẬT & THỜI TRANG KINH ĐIỂN',
    nameEn: 'FINE ARTS & CLASSIC FASHION',
    accent: '#BE185D',
    image: `/assets/update2/loading/themes/loading_18_my_thuat_thoi_trang_19x9.webp?${ASSET_VER}`,
    tip: 'Tranh tài nghệ thuật qua xưởng vẽ Phục hưng, sàn diễn Paris và 15 võ sĩ hội họa – thời trang!',
    tipEn: 'Duel across Renaissance ateliers, Paris runways & 15 iconic fine arts and fashion fighters!',
  },
  {
    slug: '19_phuong_tien_hang_khong_toc_do',
    name: 'THẾ GIỚI PHƯƠNG TIỆN, HÀNG KHÔNG & TỐC ĐỘ',
    nameEn: 'VEHICLES, AVIATION & SPEED',
    accent: '#EA580C',
    image: `/assets/update2/loading/themes/loading_19_phuong_tien_toc_do_19x9.webp?${ASSET_VER}`,
    tip: 'Bứt tốc trên đường đua F1, đường băng tiêm kích siêu âm và 15 đấu trường cơ khí – hàng không!',
    tipEn: 'Blast through F1 circuits, supersonic runways & 15 thrilling vehicles and aviation arenas!',
  },
  {
    slug: '20_khung_long_tien_su',
    name: 'KHỦNG LONG & THẾ GIỚI TIỀN SỬ',
    nameEn: 'DINOSAURS & PREHISTORIC WORLD',
    accent: '#D97706',
    image: `/assets/update2/loading/themes/loading_20_khung_long_tien_su_19x9.webp?${ASSET_VER}`,
    tip: 'Đại chiến T-Rex, Voi Ma Mút, Megalodon và 15 mãnh thú tiền sử qua kỷ Cambri đến kỷ Băng Hà!',
    tipEn: 'Clash as T-Rex, Mammoth, Megalodon & 15 prehistoric titans from the Cambrian to the Ice Age!',
  },
];

// Assets preloaded silently during the 10-15s startup loading sequence so Main Menu appears instantaneously
const PRELOAD_MENU_URLS = [
  `/assets/update2/menu/main_menu_bg_19x9.webp?${ASSET_VER}`,
  `/assets/update2/menu/logo_dau_truong_tri_thuc.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/logo_knowledge_arena_en.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_vao_tro_choi_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_vao_tro_choi_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_vao_tro_choi_en_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_vao_tro_choi_en_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_en_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_dang_nhap_gmail_en_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_che_do_khach_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_che_do_khach_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_che_do_khach_en_normal.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/btn_che_do_khach_en_pressed.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/audio_panel_bg.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/icon_nhac_nen_on.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/icon_nhac_nen_off.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/icon_hieu_ung_on.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/icon_hieu_ung_off.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/slider_nhac_nen_empty.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/slider_nhac_nen_full.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/slider_hieu_ung_empty.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/slider_hieu_ung_full.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/footer_notice_bar_bg.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/footer_notice_bar_with_text.webp?${ASSET_VER}`,
  `/assets/update2/menu/ui_kit/footer_notice_bar_en_with_text.webp?${ASSET_VER}`,
];

const LOADING_DURATION_MS = 12_500; // 12.5s (within requested 10-15s startup loading window)

// Exact inner fill bounds from manifest_loading_screens_12_themes_v2.json (1600x400 frame)
const BAR_FILL_LEFT_PCT = (82 / 1600) * 100; // 5.125%
const BAR_FILL_WIDTH_PCT = (1371 / 1600) * 100; // 85.6875%

const MILESTONES = [
  { threshold: 0.22, leftPct: 16, label: '20 LĨNH VỰC TRI THỨC', labelEn: '20 KNOWLEDGE FIELDS' },
  { threshold: 0.48, leftPct: 40, label: '300 VÕ SĨ TRI THỨC', labelEn: '300 FIGHTERS' },
  { threshold: 0.74, leftPct: 64, label: '294 SÀN ĐẤU 19:9', labelEn: '294 19:9 ARENAS' },
  { threshold: 0.98, leftPct: 88, label: 'SẴN SÀNG CHIẾN ĐẤU', labelEn: 'READY FOR BATTLE' },
];

function getStatusMessage(pct: number, isEn: boolean): string {
  if (isEn) {
    if (pct < 24) return 'Initializing Knowledge Arena & loading 20 knowledge fields...';
    if (pct < 50) return 'Summoning 300 unique fighters & combat VFX systems...';
    if (pct < 76) return 'Syncing bilingual quiz libraries, Math generator & 294 19:9 arenas...';
    if (pct < 98) return 'Finalizing Main Menu & 3-tier arena audio engine...';
    return 'All assets loaded! Welcome to Knowledge Arena!';
  }
  if (pct < 24) return 'Đang khởi tạo Đấu Trường Tri Thức & nạp dữ liệu 20 lĩnh vực...';
  if (pct < 50) return 'Đang triệu hồi 300 võ sĩ đa phong cách & hệ thống hiệu ứng chiến đấu...';
  if (pct < 76) return 'Đang đồng bộ thư viện câu hỏi song ngữ, bộ sinh Toán & 294 sàn đấu 19:9...';
  if (pct < 98) return 'Đang hoàn thiện sảnh chính & bộ âm thanh đấu trường...';
  return 'Hoàn tất tải tài nguyên! Chào mừng đến với Đấu Trường Tri Thức!';
}

interface LoadingScreenProps {
  catalogReady: boolean;
  onComplete: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ catalogReady, onComplete }) => {
  const { isEn, t } = useLanguage();

  // Shuffle 4 distinct themes to showcase across the 12.5s loading window
  const slides = useMemo(() => {
    const copy = [...LOADING_THEMES];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, 4);
  }, []);

  const [progress, setProgress] = useState(0); // 0..1
  const [fadingOut, setFadingOut] = useState(false);

  // Preload the 4 selected loading slides, all Main Menu assets, and all studio SFX buffers into RAM
  useEffect(() => {
    void soundEngine.preloadAllSfx();
    const urls = [...slides.map((s) => resolveBgAssetUrl(s.image)), ...PRELOAD_MENU_URLS];
    for (const url of urls) {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = 'anonymous';
      }
      img.src = url;
    }
  }, [slides]);

  // Smooth 60fps progress timeline (~12.5 seconds) with organic game-loading pacing
  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let finished = false;

    const tick = (now: number) => {
      const elapsed = now - start;
      const raw = Math.min(1, elapsed / LOADING_DURATION_MS);

      const stagePulse = Math.sin(raw * Math.PI * 4) * 0.012 * (1 - raw);
      let nextProgress = Math.max(0, Math.min(1, raw + stagePulse));

      if (!catalogReady && nextProgress > 0.97) {
        nextProgress = 0.97;
      }

      setProgress(nextProgress);

      if (raw >= 1 && catalogReady && !finished) {
        finished = true;
        setProgress(1);
        soundEngine.playLoadingComplete();
        window.setTimeout(() => {
          setFadingOut(true);
          window.setTimeout(() => onComplete(), 340);
        }, 260);
        return;
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [catalogReady, onComplete]);

  const pct = Math.min(100, Math.round(progress * 100));
  const slideIndex = Math.min(slides.length - 1, Math.floor(progress * slides.length));
  const activeSlide = slides[slideIndex] || slides[0];

  const tipPct = BAR_FILL_LEFT_PCT + progress * BAR_FILL_WIDTH_PCT;
  const rightClipPct = Math.max(0, 100 - tipPct);

  return (
    <div
      data-testid="loading-screen"
      className={`stage-viewport transition-opacity duration-350 ${fadingOut ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="stage-19-9 relative overflow-hidden bg-[#0B0E18]">
        {/* Crossfading 19:9 Theme Showcase Artworks via 1:1 physical-pixel SharpCanvasImage */}
        {slides.map((slide, idx) => (
          <SharpCanvasImage
            key={slide.slug}
            src={resolveBgAssetUrl(slide.image)}
            alt={isEn ? slide.nameEn : slide.name}
            className="absolute inset-0 w-full h-full transition-opacity duration-700 ease-out"
            style={{
              opacity: idx === slideIndex ? 1 : 0,
            }}
          />
        ))}

        {/* Bottom cinematic gradient so the modular steel loading bar & tips pop with high contrast */}
        <div
          className="absolute inset-x-0 bottom-0 h-[40%] pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(11,14,24,0) 0%, rgba(11,14,24,0.68) 54%, rgba(11,14,24,0.96) 100%)',
          }}
        />

        {/* Top-left Active Theme Comic Ribbon */}
        <div className="absolute top-[3%] left-[2.5%] z-20 flex items-center gap-2 pointer-events-none">
          <div
            className="px-[clamp(10px,1.4vw,22px)] py-[clamp(3px,0.6vh,8px)] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew"
            style={{ backgroundColor: activeSlide.accent }}
          >
            <span className="font-comic-title text-[clamp(10px,min(1.25vw,2.7vh),20px)] text-white tracking-wider uppercase comic-stroke-xs">
              {t('CHỦ ĐỀ', 'FIELD')} • {isEn ? activeSlide.nameEn : activeSlide.name}
            </span>
          </div>
          <div className="px-[clamp(8px,1vw,14px)] py-[clamp(3px,0.6vh,8px)] bg-[#FFE600] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew">
            <span className="font-comic-num text-[clamp(10px,min(1.15vw,2.5vh),18px)] font-black text-[#0B0E18]">
              {slideIndex + 1}/{slides.length}
            </span>
          </div>
        </div>

        {/* Top-right Brand Badge */}
        <div className="absolute top-[3%] right-[2.5%] z-20 pointer-events-none">
          <div className="px-[clamp(10px,1.3vw,20px)] py-[clamp(3px,0.55vh,7px)] bg-[#0B0E18]/88 border-[2.5px] border-[#FFE600] shadow-[3px_3px_0_#0B0E18] comic-skew">
            <span className="font-comic-title text-[clamp(9.5px,min(1.1vw,2.3vh),17px)] text-[#FFE600] tracking-wider uppercase">
              {t('ĐẤU TRƯỜNG TRI THỨC', 'KNOWLEDGE ARENA')}
            </span>
          </div>
        </div>

        {/* Bottom Modular Loading Bar Stack */}
        <div className="absolute inset-x-0 bottom-[1.5%] z-20 flex flex-col items-center px-[4%]">
          <div className="relative w-[min(68%,1120px)] aspect-[4/1]">
            {MILESTONES.map((ms, idx) => {
              const reached = progress >= ms.threshold;
              return (
                <div
                  key={ms.label}
                  className="absolute z-30 -translate-x-1/2 -translate-y-1/2 transition-transform duration-300"
                  style={{
                    left: `${ms.leftPct}%`,
                    top: '16%',
                    width: '7.6%',
                    aspectRatio: '1 / 1',
                    transform: `translate(-50%, -50%) scale(${reached ? 1.14 : 0.92})`,
                  }}
                  title={isEn ? ms.labelEn : ms.label}
                >
                  <img
                    src={
                      reached
                        ? `/assets/update2/loading/ui/icon_milestone_active_256.webp?${ASSET_VER}`
                        : `/assets/update2/loading/ui/icon_milestone_inactive_256.webp?${ASSET_VER}`
                    }
                    alt={`${t('Mốc', 'Milestone')} ${idx + 1}`}
                    className={`w-full h-full object-contain ${
                      reached ? 'drop-shadow-[0_0_12px_rgba(255,230,0,0.85)]' : 'opacity-85'
                    }`}
                  />
                </div>
              );
            })}

            <img
              src={`/assets/update2/loading/ui/bar_frame_empty_1600x400.webp?${ASSET_VER}`}
              alt=""
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
            />

            <img
              src={`/assets/update2/loading/ui/bar_fill_full_1600x400.webp?${ASSET_VER}`}
              alt=""
              className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              style={{
                clipPath: `inset(0 ${rightClipPct}% 0 0)`,
                WebkitClipPath: `inset(0 ${rightClipPct}% 0 0)`,
              }}
            />

            <div
              className="absolute z-30 pointer-events-none select-none"
              style={{
                left: `${tipPct}%`,
                top: '48%',
                height: '66%',
                aspectRatio: '1 / 1',
                transform: 'translate(-50%, -50%)',
              }}
            >
              <img
                src={`/assets/update2/loading/ui/icon_runner_256.webp?${ASSET_VER}`}
                alt=""
                className="w-full h-full object-contain drop-shadow-[0_0_14px_rgba(255,230,0,0.9)] animate-pulse"
              />
            </div>
          </div>

          <div className="mt-[clamp(-12px,-1.6vh,-4px)] flex flex-col items-center gap-0.5 max-w-[88%]">
            <div className="flex items-center justify-center gap-2.5">
              <span className="text-[clamp(10px,min(1vw,2.2vh),15px)] font-extrabold text-slate-100 drop-shadow-[0_2px_2px_#000] truncate">
                {getStatusMessage(pct, isEn)}
              </span>
              <span
                data-testid="loading-percent"
                className="px-2 py-0.5 rounded-md bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-num text-[clamp(10px,min(1.1vw,2.3vh),16px)] font-black text-[#0B0E18] shrink-0"
              >
                {pct}%
              </span>
            </div>
            <p className="text-[clamp(9px,min(0.92vw,2vh),14px)] font-bold text-[#00E5FF] drop-shadow-[0_1px_2px_#000] truncate max-w-full">
              💡 <span className="text-[#FFE600]">{t('MẸO:', 'TIP:')}</span> {isEn ? activeSlide.tipEn : activeSlide.tip}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
