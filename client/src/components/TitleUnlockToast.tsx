import React, { useEffect } from 'react';
import { MISSIONS_CONFIG, TITLE_MAP } from '@shared/missionsConfig';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { soundEngine } from '../engine/SoundEngine';

const ASSETS = '/assets/missions';

/**
 * Top-edge slide-down notification banners:
 * 1) Newly unlocked Title banner (`toast_unlock_title_bg.webp`) with instant `TRANG BỊ NGAY` / `EQUIP NOW` CTA.
 * 2) Level-Up celebration banner when claiming missions/chests triggers a level-up (+50 / +150 KC).
 */
export const TitleUnlockToast: React.FC = () => {
  const {
    pendingTitleToasts,
    dismissTitleToast,
    equipTitle,
    levelUpNotice,
    dismissLevelUpNotice,
  } = useProfile();
  const { t, titleText, rarityLabel } = useLanguage();

  const activeTitleId = pendingTitleToasts[0];
  const activeTitle = activeTitleId ? TITLE_MAP[activeTitleId] : null;
  const activeTitleLoc = activeTitle ? titleText(activeTitle) : null;

  useEffect(() => {
    if (!activeTitleId) return;
    const tmr = window.setTimeout(() => dismissTitleToast(activeTitleId), 8500);
    return () => clearTimeout(tmr);
  }, [activeTitleId, dismissTitleToast]);

  useEffect(() => {
    if (!levelUpNotice) return;
    const tmr = window.setTimeout(() => dismissLevelUpNotice(), 5200);
    return () => clearTimeout(tmr);
  }, [levelUpNotice, dismissLevelUpNotice]);

  const handleEquipNow = async () => {
    if (!activeTitleId) return;
    soundEngine.playCharLock();
    await equipTitle(activeTitleId);
    dismissTitleToast(activeTitleId);
  };

  return (
    <div className="fixed top-2 sm:top-3 left-1/2 -translate-x-1/2 z-[90] flex flex-col items-center gap-2 pointer-events-none w-[min(94vw,660px)]">
      {levelUpNotice && (
        <div
          data-testid="level-up-toast"
          className="pointer-events-auto relative w-full max-w-[520px] px-4 py-2.5 rounded-xl bg-[#0B0E18] border-[3px] border-[#FFD000] shadow-[5px_5px_0_#0B0E18] flex items-center justify-between gap-3 anim-toast-enter"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-lg bg-[#FFD000] border-2 border-[#0B0E18] flex items-center justify-center font-comic-title text-lg text-[#0B0E18] shrink-0">
              LV.{levelUpNotice.levelAfter}
            </span>
            <div className="min-w-0">
              <div className="font-comic-title text-sm sm:text-base text-[#FFD000] uppercase leading-tight truncate">
                ★ {t(`CHÚC MỪNG LÊN CẤP ${levelUpNotice.levelAfter}!`, `LEVEL UP! REACHED LV.${levelUpNotice.levelAfter}!`)}
              </div>
              <div className="text-[11px] font-bold text-[#E0F7FF]">
                {t('Thưởng thăng cấp:', 'Level-up reward:')}{' '}
                <span className="font-comic-num text-[#FFE600] font-black">+{levelUpNotice.levelUpKc} KC</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              dismissLevelUpNotice();
            }}
            className="comic-btn-sm px-2.5 py-1 rounded bg-[#FFE600] text-[#0B0E18] text-xs font-black cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {activeTitle && activeTitleLoc && (
        <div
          data-testid="title-unlock-toast"
          className="pointer-events-auto relative w-full aspect-[820/106] max-h-[84px] flex items-center justify-between px-[6%] gap-2 anim-toast-enter"
        >
          <img
            src={`${ASSETS}/title_cards/toast_unlock_title_bg.webp`}
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]"
          />

          <div className="relative z-10 flex flex-col min-w-0 flex-1 pr-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[9px] sm:text-[11px] font-black uppercase tracking-wider text-[#FFD000]">
                ★ {t('MỞ KHÓA DANH HIỆU MỚI', 'NEW TITLE UNLOCKED')}
              </span>
              <span
                className="px-1.5 py-[1px] rounded text-[8.5px] sm:text-[9.5px] font-black uppercase border"
                style={{
                  backgroundColor: MISSIONS_CONFIG.rarity_styles[activeTitle.rarity].bg_hex,
                  borderColor: MISSIONS_CONFIG.rarity_styles[activeTitle.rarity].border_hex,
                  color: MISSIONS_CONFIG.rarity_styles[activeTitle.rarity].text_hex,
                }}
              >
                {rarityLabel(activeTitle.rarity)}
              </span>
            </div>
            <div className="font-comic-title text-[clamp(12px,1.5vw,20px)] text-white uppercase leading-tight truncate comic-stroke-xs">
              {activeTitleLoc.name}
            </div>
            <div className="text-[9px] sm:text-[10.5px] font-bold text-[#E0F7FF] truncate">
              {t(
                `Thưởng mở khóa: +${activeTitle.rewards.exp} EXP • +${activeTitle.rewards.kc} KC (nhận tại mục Nhiệm Vụ)`,
                `Unlock reward: +${activeTitle.rewards.exp} EXP • +${activeTitle.rewards.kc} KC (claim in Missions)`,
              )}
            </div>
          </div>

          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="btn-toast-equip-now"
              onClick={handleEquipNow}
              className="relative h-[clamp(28px,4.5vh,40px)] px-3 sm:px-4 rounded-md bg-[#00E5FF] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[#0B0E18] font-black text-[10px] sm:text-xs uppercase cursor-pointer hover:brightness-110 active:scale-95 transition"
            >
              {t('TRANG BỊ NGAY', 'EQUIP NOW')}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playBack();
                dismissTitleToast(activeTitle.id);
              }}
              className="w-7 h-7 rounded bg-[#0B0E18]/85 border border-white/40 text-white font-black text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
