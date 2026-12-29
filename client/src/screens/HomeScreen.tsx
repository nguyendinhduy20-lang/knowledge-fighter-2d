import React from 'react';
import type { Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { soundEngine } from '../engine/SoundEngine';

interface HomeScreenProps {
  catalog: Catalog;
  onStartOffline: () => void;
  onStartOnline: () => void;
  onOpenMissions: () => void;
  onOpenProfile: () => void;
}

const UI_BG = '/assets/ui_pack/bg';
const MODE_BGS = '/assets/neo_comic/modes';

export const HomeScreen: React.FC<HomeScreenProps> = ({
  catalog,
  onStartOffline,
  onStartOnline,
}) => {
  const { authError, clearAuthError, standaloneUrl } = useProfile();

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden bg-[#151B2E]">
      {/* Subtle UI GAME Background veiled with dark Neo-Comic Pop charcoal + Ben-Day Halftone */}
      <img
        src={`${UI_BG}/bg_mode_select.webp`}
        alt=""
        className="absolute inset-0 w-full h-full object-cover opacity-26"
      />
      <div className="absolute inset-0 bg-[#151B2E]/68 comic-halftone pointer-events-none" />

      {/* Diagonal Comic Background Accent Split */}
      <div
        className="absolute inset-0 pointer-events-none opacity-22"
        style={{
          background:
            'linear-gradient(112deg, rgba(0,229,255,0.45) 0%, rgba(0,229,255,0.12) 49.4%, #0B0E18 49.4%, #0B0E18 50.6%, rgba(255,42,133,0.14) 50.6%, rgba(255,42,133,0.48) 100%)',
        }}
      />

      {/* Auth Warning Banner if popup blocked */}
      {authError && (
        <div className="relative z-20 mx-auto mt-2 px-4 py-2 rounded-xl comic-panel-sm bg-[#FFE600] text-[#0B0E18] text-xs font-bold flex items-center gap-3">
          <span>{authError.message}</span>
          {authError.showStandaloneLink && (
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="comic-btn-sm px-2.5 py-1 rounded-md bg-[#0B0E18] text-[#FFE600] font-black"
            >
              Mở trình duyệt đăng nhập
            </a>
          )}
          <button onClick={clearAuthError} className="font-black text-[#0B0E18] cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Top Comic Cover Header */}
      <div className="relative z-10 pt-[clamp(6px,1.4vh,28px)] px-4 sm:px-6 flex flex-col items-center text-center shrink-0">
        <div className="mobile-hide-short inline-flex items-center gap-2 px-[clamp(12px,1.6vw,30px)] py-[clamp(3px,0.5vh,9px)] bg-[#FFE600] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew mb-[clamp(4px,0.8vh,14px)]">
          <span className="text-[clamp(9.5px,0.85vw,16px)] font-black tracking-[0.16em] text-[#0B0E18] uppercase">
            ★ GAME ĐỐI KHÁNG TRI THỨC 2D • 1VS1 ★
          </span>
        </div>
        <h1 className="font-comic-title text-[clamp(20px,min(4.3vw,7.4vh),78px)] leading-none uppercase text-[#FFFDF5] comic-stroke-lg -skew-x-6 select-none">
          <span className="text-[#FFE600]">ĐẤU TRƯỜNG</span> TRI THỨC
        </h1>
      </div>

      {/* Diagonal Split Comic Cover Panels: Fill the 19:9 / 20:9 Stage Boldly */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-[2.4%] sm:px-[3%] py-[clamp(6px,1.5vh,18px)] min-h-0">
        <div className="relative w-full h-full grid grid-cols-1 min-[540px]:grid-cols-2 gap-[clamp(10px,2.2vw,48px)] items-stretch">
          {/* Center Comic VS Starburst Badge */}
          <div className="hidden min-[540px]:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none items-center justify-center">
            <div className="relative w-[clamp(46px,min(6.2vw,13vh),132px)] h-[clamp(46px,min(6.2vw,13vh),132px)] flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full drop-shadow-[5px_5px_0_#0B0E18]">
                <polygon
                  points="50,2 62,20 84,10 80,32 98,42 82,58 94,78 72,78 64,98 48,84 28,96 28,74 6,72 18,52 4,34 26,30 22,8 42,20"
                  fill="#FFE600"
                  stroke="#0B0E18"
                  strokeWidth="5"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="relative z-10 font-comic-title text-[clamp(16px,min(2.2vw,4.5vh),44px)] text-[#0B0E18] -rotate-6">
                VS
              </span>
            </div>
          </div>

          {/* LEFT PANEL: OFFLINE PvE */}
          <button
            onClick={onStartOffline}
            onMouseEnter={() => soundEngine.playRosterHover()}
            data-testid="btn-mode-offline"
            className="comic-btn-lg group relative rounded-2xl overflow-hidden text-left bg-[#00E5FF] p-[clamp(4px,0.55vw,11px)] cursor-pointer flex flex-col focus:outline-none min-h-0"
          >
            <div className="relative flex-1 rounded-xl bg-[#0E1322] border-[3px] sm:border-[3.5px] border-[#0B0E18] overflow-hidden p-[clamp(10px,min(2.4vw,3.4vh),46px)] flex flex-col justify-between min-h-0">
              <img
                src={`${MODE_BGS}/offline.webp`}
                alt="Chế độ Đấu với Máy Offline"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[70%_center] transition-transform duration-300 group-hover:scale-105"
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(100deg, rgba(11,14,24,0.92) 0%, rgba(11,14,24,0.76) 48%, rgba(11,14,24,0.20) 76%, rgba(0,229,255,0.08) 100%)',
                }}
              />

              <div className="relative z-10 max-w-[78%] lg:max-w-[66%] space-y-[clamp(4px,1.1vh,22px)]">
                <span className="inline-block px-[clamp(8px,1.1vw,22px)] py-[clamp(2px,0.45vh,9px)] bg-[#00E5FF] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew text-[clamp(9px,min(0.9vw,2.2vh),16px)] font-black text-[#0B0E18] uppercase">
                  <span>CHẾ ĐỘ ĐƠN • PvE</span>
                </span>
                <h2 className="font-comic-title text-[clamp(18px,min(3.2vw,6.2vh),60px)] leading-[1.04] uppercase text-[#FFFDF5] comic-stroke-md -skew-x-6">
                  ĐẤU VỚI MÁY
                  <span className="block text-[#FFE600] text-[0.72em] mt-0.5 sm:mt-1">OFFLINE 1VS1</span>
                </h2>
                <ul className="space-y-[clamp(3px,0.95vh,18px)] pt-0.5 text-[clamp(10.5px,min(1.1vw,2.7vh),21px)] font-bold text-[#FFFDF5] drop-shadow-[2px_2px_0_#0B0E18]">
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#FFE600] text-[#0B0E18] text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      01
                    </span>
                    <span className="truncate">Chọn 1 trong 15 lĩnh vực (70.000+ câu &amp; Toán ∞)</span>
                  </li>
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#00E5FF] text-[#0B0E18] text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      02
                    </span>
                    <span className="truncate">Luyện phản xạ PERFECT &amp; Combo Nộ</span>
                  </li>
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#22C55E] text-[#0B0E18] text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      03
                    </span>
                    <span className="truncate">Tích EXP &amp; Know Coin mở {catalog.characters.length} tướng</span>
                  </li>
                </ul>
              </div>

              <div className="relative z-10 mt-[clamp(6px,1.2vh,16px)]">
                <span className="inline-flex items-center gap-2 px-[clamp(12px,2vw,38px)] py-[clamp(6px,1.2vh,20px)] bg-[#FFE600] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew font-black text-[clamp(11px,min(1.2vw,2.9vh),23px)] text-[#0B0E18] uppercase group-hover:bg-[#FFFDF5] transition-colors">
                  <span>CHIẾN OFFLINE NGAY →</span>
                </span>
              </div>
            </div>
          </button>

          {/* RIGHT PANEL: ONLINE PvP */}
          <button
            onClick={onStartOnline}
            onMouseEnter={() => soundEngine.playRosterHover()}
            data-testid="btn-mode-online"
            className="comic-btn-lg group relative rounded-2xl overflow-hidden text-left bg-[#FF2A85] p-[clamp(4px,0.55vw,11px)] cursor-pointer flex flex-col focus:outline-none min-h-0"
          >
            <div className="relative flex-1 rounded-xl bg-[#0E1322] border-[3px] sm:border-[3.5px] border-[#0B0E18] overflow-hidden p-[clamp(10px,min(2.4vw,3.4vh),46px)] flex flex-col justify-between min-h-0">
              <img
                src={`${MODE_BGS}/online.webp`}
                alt="Chế độ Đấu Online PvP 1vs1"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[58%_center] transition-transform duration-300 group-hover:scale-105"
              />
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(100deg, rgba(11,14,24,0.92) 0%, rgba(11,14,24,0.74) 48%, rgba(11,14,24,0.18) 76%, rgba(255,42,133,0.10) 100%)',
                }}
              />

              <div className="relative z-10 max-w-[78%] lg:max-w-[66%] space-y-[clamp(4px,1.1vh,22px)]">
                <span className="inline-block px-[clamp(8px,1.1vw,22px)] py-[clamp(2px,0.45vh,9px)] bg-[#FF2A85] border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] comic-skew text-[clamp(9px,min(0.9vw,2.2vh),16px)] font-black text-white uppercase">
                  <span>THỜI GIAN THỰC • PvP</span>
                </span>
                <h2 className="font-comic-title text-[clamp(18px,min(3.2vw,6.2vh),60px)] leading-[1.04] uppercase text-[#FFFDF5] comic-stroke-md -skew-x-6">
                  ĐẤU ONLINE
                  <span className="block text-[#FFE600] text-[0.72em] mt-0.5 sm:mt-1">PvP 1VS1 BẠN BÈ</span>
                </h2>
                <ul className="space-y-[clamp(3px,0.95vh,18px)] pt-0.5 text-[clamp(10.5px,min(1.1vw,2.7vh),21px)] font-bold text-[#FFFDF5] drop-shadow-[2px_2px_0_#0B0E18]">
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#FFE600] text-[#0B0E18] text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      01
                    </span>
                    <span className="truncate">Tìm trận nhanh hoặc tạo mã phòng 6 ký tự</span>
                  </li>
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#FF2A85] text-white text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      02
                    </span>
                    <span className="truncate">Chat bong bóng thoại bàn luận chủ đề</span>
                  </li>
                  <li className="flex items-center gap-[clamp(6px,0.7vw,14px)]">
                    <span className="px-[clamp(4px,0.55vw,10px)] py-[clamp(1px,0.25vh,5px)] rounded bg-[#00E5FF] text-[#0B0E18] text-[clamp(8.5px,0.8vw,14px)] font-black border-2 border-[#0B0E18] shrink-0">
                      03
                    </span>
                    <span className="truncate">Gộp chung sàn đấu mở khóa của 2 người</span>
                  </li>
                </ul>
              </div>

              <div className="relative z-10 mt-[clamp(6px,1.2vh,16px)]">
                <span className="inline-flex items-center gap-2 px-[clamp(12px,2vw,38px)] py-[clamp(6px,1.2vh,20px)] bg-[#FFE600] border-[3px] sm:border-[3.5px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] comic-skew font-black text-[clamp(11px,min(1.2vw,2.9vh),23px)] text-[#0B0E18] uppercase group-hover:bg-[#FFFDF5] transition-colors">
                  <span>VÀO SẢNH ONLINE →</span>
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Bottom Neo-Comic Pop Info Ticker */}
      <div className="relative z-10 pb-[clamp(6px,1.4vh,26px)] px-4 sm:px-6 flex justify-center shrink-0">
        <div className="comic-panel-sm comic-skew px-[clamp(12px,2vw,40px)] py-[clamp(3px,0.7vh,12px)] bg-[#0B0E18] border-[2.5px] sm:border-[3px] border-[#FFE600] flex items-center gap-3">
          <div className="flex items-center gap-[clamp(6px,1.2vw,22px)] font-comic-num text-[clamp(9.5px,min(0.95vw,2.4vh),18px)] font-bold text-[#FFFDF5] uppercase tracking-wider whitespace-nowrap">
            <span className="text-[#FFE600]">13 LĨNH VỰC</span>
            <span>•</span>
            <span className="text-[#00E5FF]">60.000+ CÂU &amp; TOÁN ∞</span>
            <span>•</span>
            <span className="text-[#FF2A85]">{catalog.characters.length} TƯỚNG</span>
            <span>•</span>
            <span className="text-[#22C55E]">{catalog.arenas.length} SÀN ĐẤU 19:9</span>
          </div>
        </div>
      </div>
    </div>
  );
};
