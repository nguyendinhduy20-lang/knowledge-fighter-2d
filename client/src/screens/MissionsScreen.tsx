import React, { useMemo, useState } from 'react';
import {
  expForNextLevel,
  getAchievementProgress,
  getDailyMissionProgress,
  getOnboardingMissionProgress,
  getOnboardingUnlockedDays,
  getWeeklyMissionProgress,
  ECONOMY,
  type ClaimTarget,
  type MissionItemProgress,
} from '@shared/economy';
import {
  ACHIEVEMENT_TIER_LABELS,
  DAILY_MISSION_MAP,
  getMissionQuickNav,
  MISSION_DESCRIPTIONS,
  MISSIONS_CONFIG,
  TITLE_BRANCH_LABELS,
  TITLE_MAP,
  type QuickNavDestination,
  type TitleBranch,
  type TitleDef,
} from '@shared/missionsConfig';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { soundEngine } from '../engine/SoundEngine';
import { AudioSettingsControl } from '../components/AudioSettingsControl';

const ASSETS = '/assets/missions';

type MissionTab = 'daily' | 'weekly' | 'onboarding' | 'achievements';
type TitleFilter = 'all' | 'unlocked' | TitleBranch;

interface MissionsScreenProps {
  onBack: () => void;
  onQuickNavigate: (dest: QuickNavDestination) => void;
}

interface SpriteBtnProps {
  normalSrc: string;
  pressedSrc: string;
  disabledSrc?: string;
  disabled?: boolean;
  label?: string;
  testId?: string;
  onClick?: () => void;
  className?: string;
  children?: React.ReactNode;
}

const TactileSpriteBtn: React.FC<SpriteBtnProps> = ({
  normalSrc,
  pressedSrc,
  disabledSrc,
  disabled = false,
  label,
  testId,
  onClick,
  className = '',
  children,
}) => {
  const [pressed, setPressed] = useState(false);
  const src = disabled && disabledSrc ? disabledSrc : pressed ? pressedSrc : normalSrc;

  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      data-testid={testId}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onClick={() => {
        if (disabled) return;
        setPressed(false);
        onClick?.();
      }}
      className={`relative border-0 bg-transparent p-0 select-none outline-none transition-transform duration-75 ${
        disabled ? 'cursor-default opacity-80' : 'cursor-pointer hover:brightness-105 active:scale-[0.97]'
      } ${className}`}
    >
      <img
        src={src}
        alt={label || ''}
        draggable={false}
        className="w-full h-full object-contain pointer-events-none select-none"
      />
      {children}
    </button>
  );
};

interface DisplayMissionRow {
  id: string;
  kind: 'daily' | 'weekly' | 'onboarding' | 'achievement';
  name: string;
  desc: string;
  progress: MissionItemProgress;
  expReward: number;
  kcReward: number;
  activityPoints?: number;
  badgeText?: string;
  bonusTitleName?: string;
  quickNav: QuickNavDestination;
}

const RARITY_CARD_BG: Record<TitleDef['rarity'], string> = {
  common: `${ASSETS}/title_cards/title_card_common.webp`,
  rare: `${ASSETS}/title_cards/title_card_rare.webp`,
  epic: `${ASSETS}/title_cards/title_card_epic.webp`,
  legendary: `${ASSETS}/title_cards/title_card_legendary.webp`,
};

/**
 * Full-bleed 19:9 Persona 5 / Heavy-Ink Comic Missions & 42 Titles Screen
 * matching `preview_nhiem_vu_19x9_2280x1080.png` and `nhiem_vu_va_42_danh_hieu_dau_truong_tri_thuc.json`.
 */
export const MissionsScreen: React.FC<MissionsScreenProps> = ({ onBack, onQuickNavigate }) => {
  const {
    profile,
    isGuest,
    claimableSummary,
    claimSingleReward,
    claimAllMissionRewards,
    equipTitle,
    signInWithGoogle,
  } = useProfile();
  const { isEn, numLocale, t, missionName, missionDesc, titleText, rarityLabel, branchLabel, tierLabel } = useLanguage();

  const [activeTab, setActiveTab] = useState<MissionTab>('daily');
  const [titleFilter, setTitleFilter] = useState<TitleFilter>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showAudioSettings, setShowAudioSettings] = useState(false);

  const showToastFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((cur) => (cur === msg ? null : cur));
    }, 2600);
  };

  const nextExp = expForNextLevel(profile.level);
  const unlockedDays = getOnboardingUnlockedDays(profile);
  const activityPoints = profile.progression.daily.activityPoints;
  const activityPct = Math.max(0, Math.min(100, activityPoints));

  const missionRows = useMemo<DisplayMissionRow[]>(() => {
    if (activeTab === 'daily') {
      return profile.progression.daily.activeIds
        .map((id) => DAILY_MISSION_MAP[id])
        .filter(Boolean)
        .map((def) => ({
          id: def.id,
          kind: 'daily' as const,
          name: missionName(def.id, def.name),
          desc: missionDesc(def.id) || MISSION_DESCRIPTIONS[def.id] || def.name,
          progress: getDailyMissionProgress(profile, def),
          expReward: def.rewards.exp,
          kcReward: def.rewards.kc,
          activityPoints: def.activity_points,
          badgeText:
            def.mode === 'online'
              ? `ONLINE • +${def.activity_points} ${t('Đ', 'PT')}`
              : `+${def.activity_points} ${t('Đ', 'PT')}`,
          quickNav: getMissionQuickNav(def.id),
        }))
        .sort((a, b) => {
          const score = (r: DisplayMissionRow) => (r.progress.completed && !r.progress.claimed ? 0 : r.progress.claimed ? 2 : 1);
          return score(a) - score(b);
        });
    }

    if (activeTab === 'weekly') {
      return MISSIONS_CONFIG.missions.weekly
        .map((def) => ({
          id: def.id,
          kind: 'weekly' as const,
          name: missionName(def.id, def.name),
          desc: missionDesc(def.id) || MISSION_DESCRIPTIONS[def.id] || def.name,
          progress: getWeeklyMissionProgress(profile, def),
          expReward: def.rewards.exp,
          kcReward: def.rewards.kc,
          badgeText: t('TUẦN', 'WEEKLY'),
          quickNav: getMissionQuickNav(def.id),
        }))
        .sort((a, b) => {
          const score = (r: DisplayMissionRow) => (r.progress.completed && !r.progress.claimed ? 0 : r.progress.claimed ? 2 : 1);
          return score(a) - score(b);
        });
    }

    if (activeTab === 'onboarding') {
      return MISSIONS_CONFIG.missions.onboarding_7_days.map((def) => {
        const prog = getOnboardingMissionProgress(profile, def);
        const bonusTitleDef = def.rewards.title_id ? TITLE_MAP[def.rewards.title_id] : undefined;
        const bonusTitle = bonusTitleDef ? titleText(bonusTitleDef).name : undefined;
        let nav: QuickNavDestination = getMissionQuickNav(def.id);
        if (def.id === 'NEW_01' && profile.stats.offlineWins >= 1 && isGuest) {
          nav = 'gmail';
        }
        return {
          id: def.id,
          kind: 'onboarding' as const,
          name: `${t('NGÀY', 'DAY')} ${def.day} • ${missionName(def.id, def.name)}`,
          desc: isEn ? missionDesc(def.id) : prog.subLabel || MISSION_DESCRIPTIONS[def.id] || def.name,
          progress: prog,
          expReward: def.rewards.exp,
          kcReward: def.rewards.kc,
          badgeText: prog.locked ? `🔒 ${t('NGÀY', 'DAY')} ${def.day}` : `${t('NGÀY', 'DAY')} ${def.day}/7`,
          bonusTitleName: bonusTitle,
          quickNav: nav,
        };
      });
    }

    // Achievements (8 groups x 3 tiers: Bronze -> Silver -> Gold)
    return MISSIONS_CONFIG.missions.permanent_achievements
      .map((def) => {
        const prog = getAchievementProgress(profile, def);
        const tier = prog.activeTier || def.tiers[2];
        const tLbl = tierLabel(tier.tier) || ACHIEVEMENT_TIER_LABELS[tier.tier];
        return {
          id: def.id,
          kind: 'achievement' as const,
          name: missionName(def.id, def.name),
          desc: missionDesc(def.id) || MISSION_DESCRIPTIONS[def.id] || def.name,
          progress: prog,
          expReward: tier.rewards.exp,
          kcReward: tier.rewards.kc,
          badgeText: prog.claimed ? t('★ ĐỦ 3 BẬC', '★ ALL 3 TIERS') : `${t('BẬC', 'TIER')} ${tLbl}`,
          quickNav: getMissionQuickNav(def.id),
        };
      })
      .sort((a, b) => {
        const score = (r: DisplayMissionRow) => (r.progress.completed && !r.progress.claimed ? 0 : r.progress.claimed ? 2 : 1);
        return score(a) - score(b);
      });
  }, [activeTab, profile, isGuest, isEn, t, missionName, missionDesc, titleText, tierLabel]);

  const unlockedTitlesCount = useMemo(
    () => MISSIONS_CONFIG.titles.filter((ti) => profile.progression.titles[ti.id]?.unlocked).length,
    [profile.progression.titles],
  );

  const visibleTitles = useMemo(() => {
    const list = MISSIONS_CONFIG.titles.filter((ti) => {
      if (titleFilter === 'all') return true;
      if (titleFilter === 'unlocked') return Boolean(profile.progression.titles[ti.id]?.unlocked);
      return ti.branch === titleFilter;
    });

    return [...list].sort((a, b) => {
      const rank = (ti: TitleDef) => {
        const st = profile.progression.titles[ti.id];
        if (profile.equippedTitleId === ti.id) return 0;
        if (st?.unlocked && !st.rewardClaimed) return 1;
        if (st?.unlocked) return 2;
        return 3;
      };
      return rank(a) - rank(b);
    });
  }, [titleFilter, profile.progression.titles, profile.equippedTitleId]);

  const handleClaimSingle = async (target: ClaimTarget) => {
    const key = `${target.kind}:${target.id}`;
    setBusyKey(key);
    const res = await claimSingleReward(target);
    setBusyKey(null);
    if (res.ok) {
      showToastFeedback(
        t(
          `Đã nhận +${res.expGained} EXP • +${res.kcGained} KC${
            res.activityPointsGained > 0 ? ` • +${res.activityPointsGained} Điểm Năng Động` : ''
          }!`,
          `Claimed +${res.expGained} EXP • +${res.kcGained} KC${
            res.activityPointsGained > 0 ? ` • +${res.activityPointsGained} Activity Pts` : ''
          }!`,
        ),
      );
    } else {
      soundEngine.playLocked();
      showToastFeedback(res.error);
    }
  };

  const handleClaimAll = async () => {
    if (claimableSummary.total === 0) {
      soundEngine.playLocked();
      showToastFeedback(t('Chưa có phần thưởng nào sẵn sàng để nhận.', 'No rewards ready to claim yet.'));
      return;
    }
    setBusyKey('claim_all');
    const res = await claimAllMissionRewards();
    setBusyKey(null);
    if (res.ok) {
      showToastFeedback(
        t(
          `Nhận tất cả (${res.claimedCount} quà): +${res.expGained} EXP • +${res.kcGained} KC!`,
          `Claimed all (${res.claimedCount} rewards): +${res.expGained} EXP • +${res.kcGained} KC!`,
        ),
      );
    } else {
      soundEngine.playLocked();
      showToastFeedback(res.error);
    }
  };

  const handleEquipToggle = async (title: TitleDef) => {
    const st = profile.progression.titles[title.id];
    if (!st?.unlocked) {
      soundEngine.playLocked();
      return;
    }
    const isEquipped = profile.equippedTitleId === title.id;
    const locName = titleText(title).name;
    setBusyKey(`equip:${title.id}`);
    const res = await equipTitle(isEquipped ? null : title.id);
    setBusyKey(null);
    if (res.ok) {
      if (isEquipped) {
        soundEngine.playBack();
        showToastFeedback(t(`Đã gỡ danh hiệu "${locName}".`, `Unequipped title "${locName}".`));
      } else {
        soundEngine.playCharLock();
        showToastFeedback(t(`Đã trang bị danh hiệu "${locName}"!`, `Equipped title "${locName}"!`));
      }
    } else {
      soundEngine.playLocked();
    }
  };

  const handleGoAction = async (dest: QuickNavDestination) => {
    soundEngine.playSelect();
    if (dest === 'gmail') {
      await signInWithGoogle();
      return;
    }
    onQuickNavigate(dest);
  };

  const tabs: { id: MissionTab; label: string; redCount: number }[] = [
    { id: 'daily', label: t('NHIỆM VỤ NGÀY', 'DAILY MISSIONS'), redCount: claimableSummary.dailyTabTotal },
    { id: 'weekly', label: t('NHIỆM VỤ TUẦN', 'WEEKLY MISSIONS'), redCount: claimableSummary.weekly },
    { id: 'onboarding', label: t('TÂN THỦ 7 NGÀY', '7-DAY JOURNEY'), redCount: claimableSummary.onboarding },
    { id: 'achievements', label: t('THÀNH TỰU', 'ACHIEVEMENTS'), redCount: claimableSummary.achievements },
  ];

  const titleFilters: { id: TitleFilter; label: string }[] = [
    { id: 'all', label: t('Tất cả', 'All') },
    { id: 'unlocked', label: t(`Đã mở (${unlockedTitlesCount})`, `Unlocked (${unlockedTitlesCount})`) },
    { id: 'chuyen_gia_chu_de', label: t('12 Chủ đề', '12 Fields') },
    { id: 'ky_nang_phan_xa', label: t('Kỹ năng', 'Skills') },
    { id: 'dau_truong_online', label: 'PvP' },
    { id: 'suu_tap_gan_bo', label: t('Sưu tập', 'Collection') },
    { id: 'danh_hieu_an', label: t('Ẩn', 'Secret') },
  ];

  return (
    <div
      data-testid="missions-screen"
      className="relative flex-1 w-full h-full overflow-hidden bg-[#0B0E18] flex flex-col select-none"
    >
      {/* Official 19:9 Persona 5 / Comic Split Background */}
      <img
        src={`${ASSETS}/backgrounds/missions_bg_19x9_2280x1080.webp?v=12`}
        alt=""
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none"
      />

      {/* TOP HEADER BAR (Matches 2280x1080 Preview Anchors) */}
      <div className="relative z-20 flex items-center justify-between px-[1.6%] pt-[1.4%] pb-[0.8%] h-[15.5%] shrink-0">
        {/* Left: Back Button (VI official sprite / EN Neo-Comic button) */}
        {isEn ? (
          <button
            type="button"
            data-testid="btn-missions-back"
            onClick={() => {
              soundEngine.playBack();
              onBack();
            }}
            className="comic-skew-btn h-[clamp(30px,5.8vh,56px)] px-[clamp(14px,1.8vw,28px)] bg-[#FFFDF5] text-[#0B0E18] font-comic-title text-[clamp(11px,1.3vw,20px)] uppercase cursor-pointer shrink-0"
          >
            <span>← BACK</span>
          </button>
        ) : (
          <TactileSpriteBtn
            normalSrc={`${ASSETS}/ui_kit/btn_quay_lai_normal.webp`}
            pressedSrc={`${ASSETS}/ui_kit/btn_quay_lai_pressed.webp`}
            label="Quay lại"
            testId="btn-missions-back"
            onClick={() => {
              soundEngine.playBack();
              onBack();
            }}
            className="h-[clamp(30px,5.8vh,62px)] aspect-[250/76] shrink-0"
          />
        )}

        {/* Center: Official Slanted Title Banner */}
        <div className="h-[clamp(44px,11.8vh,132px)] max-w-[44%] flex items-center justify-center pointer-events-none">
          {isEn ? (
            <div className="px-[clamp(16px,2.4vw,42px)] py-[clamp(6px,1.1vh,14px)] bg-gradient-to-r from-[#FF2A85] via-[#FF6B00] to-[#FFE600] border-[4px] border-[#0B0E18] shadow-[6px_6px_0_#0B0E18] comic-skew">
              <span className="font-comic-title text-[clamp(16px,min(2.6vw,4.8vh),44px)] leading-none text-[#FFFDF5] comic-stroke-md uppercase whitespace-nowrap">
                MISSIONS &amp; TITLES
              </span>
            </div>
          ) : (
            <img
              src={`${ASSETS}/ui_kit/title_banner_nhiem_vu_danh_hieu.webp`}
              alt="Nhiệm Vụ & Danh Hiệu"
              draggable={false}
              className="h-full w-auto object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)]"
            />
          )}
        </div>

        {/* Right: LV Pill + KC Pill + Settings Gear */}
        <div className="flex items-center gap-[clamp(6px,0.9vw,14px)] shrink-0">
          {/* Level Pill */}
          <div
            title={
              profile.level >= ECONOMY.MAX_LEVEL
                ? t('Đạt cấp tối đa LV.50!', 'Max Level LV.50 reached!')
                : t(`EXP: ${profile.exp} / ${nextExp} lên Cấp ${profile.level + 1}`, `EXP: ${profile.exp} / ${nextExp} to Lv.${profile.level + 1}`)
            }
            className="relative h-[clamp(30px,5.8vh,62px)] aspect-[182/76] flex items-center justify-center"
          >
            <img
              src={`${ASSETS}/ui_kit/pill_level_bg.webp`}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill pointer-events-none"
            />
            <span
              data-testid="missions-level-display"
              className="relative z-10 font-comic-num text-[clamp(11px,min(1.5vw,2.7vh),24px)] font-black italic text-[#00E5FF] tracking-wide"
            >
              LV.{profile.level}
            </span>
          </div>

          {/* Know Coin Pill */}
          <div className="relative h-[clamp(30px,5.8vh,62px)] aspect-[248/76] flex items-center justify-center pl-[14%] pr-[8%]">
            <img
              src={`${ASSETS}/ui_kit/pill_kc_bg.webp`}
              alt=""
              draggable={false}
              className="absolute inset-0 w-full h-full object-fill pointer-events-none"
            />
            <span
              data-testid="missions-kc-display"
              className="relative z-10 font-comic-num text-[clamp(10.5px,min(1.4vw,2.5vh),22px)] font-black italic text-[#FFE600] whitespace-nowrap"
            >
              {profile.knowCoins.toLocaleString(numLocale)} KC
            </span>
          </div>

          {/* Settings Gear Button */}
          <TactileSpriteBtn
            normalSrc={`${ASSETS}/ui_kit/btn_settings_normal.webp`}
            pressedSrc={`${ASSETS}/ui_kit/btn_settings_pressed.webp`}
            label={t('Cài đặt âm thanh & ngôn ngữ', 'Audio & language settings')}
            testId="btn-missions-settings"
            onClick={() => {
              soundEngine.playPopupOpen();
              setShowAudioSettings(true);
            }}
            className="h-[clamp(30px,5.8vh,62px)] aspect-[96/76] shrink-0"
          />
        </div>
      </div>

      {/* Transient Reward / Status Feedback Pill (upright 0° clean entrance) */}
      {feedback && (
        <div
          data-testid="missions-reward-feedback"
          className="absolute top-[15.2%] left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-1.5 rounded-lg bg-[#FFE600] border-[3px] border-[#0B0E18] shadow-[4px_4px_0_#0B0E18] anim-toast-enter text-[clamp(10px,1.05vw,15px)] font-black text-[#0B0E18] uppercase whitespace-nowrap"
        >
          <span>★ {feedback}</span>
        </div>
      )}

      {/* MAIN 3-COLUMN STAGE (Sidebar Tabs | Center Missions Panel | Right 42 Titles Panel) */}
      <div className="relative z-10 flex-1 flex items-stretch gap-[1.1%] px-[1.5%] pb-[2.6%] pt-[0.6%] min-h-0">
        {/* LEFT COLUMN: 4 Vertical Slanted Category Tabs */}
        <nav
          aria-label={t('Nhóm nhiệm vụ', 'Mission categories')}
          className="w-[15.5%] flex flex-col gap-[clamp(6px,1.5vh,18px)] pt-[2.2%] shrink-0"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`missions-tab-${tab.id}`}
                onClick={() => {
                  soundEngine.playClick();
                  setActiveTab(tab.id);
                }}
                className={`relative w-full aspect-[330/96] flex items-center justify-center px-[8%] cursor-pointer border-0 bg-transparent p-0 transition-transform duration-100 ${
                  active ? 'scale-[1.03] drop-shadow-[0_4px_12px_rgba(0,229,255,0.45)]' : 'hover:scale-[1.02] opacity-95'
                }`}
              >
                <img
                  src={active ? `${ASSETS}/ui_kit/tab_sidebar_active.webp` : `${ASSETS}/ui_kit/tab_sidebar_inactive.webp`}
                  alt=""
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                />
                <span
                  className={`relative z-10 font-comic-title italic uppercase tracking-wide text-[clamp(9px,min(1.12vw,2.15vh),20px)] leading-tight text-center ${
                    active ? 'text-[#0B0E18]' : 'text-[#FFFDF5]'
                  }`}
                >
                  {tab.label}
                </span>

                {/* Red Dot Notification Badge */}
                {tab.redCount > 0 && (
                  <span
                    data-testid={`tab-red-dot-${tab.id}`}
                    className="absolute -top-1.5 right-[4%] z-20 w-[clamp(16px,2vw,26px)] h-[clamp(16px,2vw,26px)] flex items-center justify-center"
                  >
                    <img
                      src={`${ASSETS}/icons/icon_red_dot_badge.webp`}
                      alt={t('Có quà mới', 'Unclaimed rewards')}
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-contain animate-pulse"
                    />
                    <span className="relative z-10 font-comic-num text-[clamp(8px,0.78vw,12px)] font-black text-white leading-none">
                      {tab.redCount}
                    </span>
                  </span>
                )}
              </button>
            );
          })}

          {/* Compact EXP Progress Mini-Card below tabs */}
          <div className="mt-auto px-2.5 py-2 rounded-lg bg-[#0B0E18]/85 border-2 border-[#00E5FF]/60 shadow-[3px_3px_0_#0B0E18] space-y-1">
            <div className="flex justify-between text-[clamp(8px,0.75vw,11px)] font-black uppercase">
              <span className="text-[#FFE600]">{t(`CẤP ${profile.level}/50`, `LV.${profile.level}/50`)}</span>
              <span className="font-comic-num text-[#00E5FF]">
                {profile.level >= ECONOMY.MAX_LEVEL ? 'MAX' : `${profile.exp}/${nextExp}`}
              </span>
            </div>
            <div className="h-2 rounded-sm bg-[#151B2E] border border-[#00E5FF]/40 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#00E5FF] to-[#FFE600] transition-all duration-300"
                style={{
                  width:
                    profile.level >= ECONOMY.MAX_LEVEL
                      ? '100%'
                      : `${Math.min(100, Math.round((profile.exp / Math.max(1, nextExp)) * 100))}%`,
                }}
              />
            </div>
            <div className="text-[clamp(7.5px,0.68vw,10px)] font-bold text-slate-300 leading-tight">
              {t('Đăng nhập:', 'Login:')}{' '}
              <span className="text-[#FFE600]">
                {t(`Ngày ${unlockedDays}/7`, `Day ${unlockedDays}/7`)}
              </span>
            </div>
          </div>
        </nav>

        {/* CENTER COLUMN: Activity Bar + 3 Chests (40/70/100) + CLAIM ALL + Mission List */}
        <section className="relative flex-1 min-w-0 flex flex-col overflow-hidden px-[1.9%] pt-[1.5%] pb-[1.6%]">
          <img
            src={`${ASSETS}/ui_kit/panel_missions_frame.webp`}
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
          />

          {/* Top Bar inside Missions Panel */}
          <div className="relative z-10 flex items-center justify-between gap-2 pb-[clamp(6px,1.2vh,14px)] shrink-0">
            {activeTab === 'daily' ? (
              <div className="flex-1 min-w-0 pr-2">
                <div className="flex items-center gap-2.5 mb-1">
                  <span className="font-comic-title italic text-[clamp(11px,min(1.55vw,2.7vh),25px)] text-[#FFE600] tracking-wide uppercase">
                    {t('ĐIỂM NĂNG ĐỘNG', 'ACTIVITY POINTS')}{' '}
                    <span data-testid="daily-activity-points" className="font-comic-num text-[#FFFDF5]">
                      {Math.min(100, activityPoints)}/100
                    </span>
                  </span>
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-[#0B0E18]/80 border border-[#00E5FF]/50 text-[clamp(8px,0.72vw,11px)] font-bold text-[#00E5FF]">
                    {t('Làm mới 00:00 mỗi ngày (6/10 nhiệm vụ)', 'Resets daily at 00:00 (6/10 quests)')}
                  </span>
                </div>

                {/* Activity Bar + 3 Interactive Milestone Chests (40 / 70 / 100) */}
                <div className="relative w-full max-w-[660px] pt-[clamp(10px,2vh,22px)] pb-[clamp(12px,2vh,20px)]">
                  <div className="relative w-full h-[clamp(14px,2.5vh,28px)]">
                    <img
                      src={`${ASSETS}/ui_kit/activity_bar_empty.webp`}
                      alt=""
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                    />
                    <img
                      src={`${ASSETS}/ui_kit/activity_bar_full.webp`}
                      alt=""
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none transition-[clip-path] duration-300"
                      style={{
                        clipPath: `inset(0 ${Math.max(0, 100 - activityPct)}% 0 0)`,
                        WebkitClipPath: `inset(0 ${Math.max(0, 100 - activityPct)}% 0 0)`,
                      }}
                    />
                  </div>

                  {MISSIONS_CONFIG.missions.daily_activity_chests.map((chest) => {
                    const claimed = profile.progression.daily.chestsClaimed.includes(chest.id);
                    const ready = !claimed && activityPoints >= chest.required_points;
                    const leftPct = chest.required_points === 40 ? 36 : chest.required_points === 70 ? 65 : 92;
                    const chestImg = claimed
                      ? `${ASSETS}/icons/chest_opened.webp`
                      : ready
                        ? `${ASSETS}/icons/chest_ready_glow.webp`
                        : `${ASSETS}/icons/chest_closed.webp`;

                    return (
                      <button
                        key={chest.id}
                        type="button"
                        data-testid={`activity-chest-${chest.required_points}`}
                        title={t(
                          `Rương mốc ${chest.required_points} điểm: +${chest.rewards.exp} EXP & +${chest.rewards.kc} KC`,
                          `${chest.required_points}-pt Chest: +${chest.rewards.exp} EXP & +${chest.rewards.kc} KC`,
                        )}
                        onClick={() => {
                          if (ready) {
                            void handleClaimSingle({ kind: 'chest', id: chest.id });
                          } else {
                            soundEngine.playClick();
                            showToastFeedback(
                              claimed
                                ? t(
                                    `Rương mốc ${chest.required_points} đã mở (+${chest.rewards.exp} EXP, +${chest.rewards.kc} KC).`,
                                    `${chest.required_points}-pt chest already opened (+${chest.rewards.exp} EXP, +${chest.rewards.kc} KC).`,
                                  )
                                : t(
                                    `Cần ${chest.required_points} Điểm Năng Động để nhận +${chest.rewards.exp} EXP & +${chest.rewards.kc} KC!`,
                                    `Reach ${chest.required_points} Activity Points to claim +${chest.rewards.exp} EXP & +${chest.rewards.kc} KC!`,
                                  ),
                            );
                          }
                        }}
                        style={{ left: `${leftPct}%` }}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-[54%] z-20 w-max flex flex-col items-center border-0 bg-transparent p-0 cursor-pointer transition-transform ${
                          ready ? 'scale-110 animate-bounce' : 'hover:scale-105'
                        }`}
                      >
                        <img
                          src={chestImg}
                          alt={t(`Rương ${chest.required_points}`, `Chest ${chest.required_points}`)}
                          draggable={false}
                          className="w-[clamp(36px,min(4.6vw,8.4vh),70px)] h-[clamp(36px,min(4.6vw,8.4vh),70px)] shrink-0 object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.6)]"
                        />
                        <span
                          className={`-mt-1 font-comic-num text-[clamp(9px,min(1vw,1.9vh),16px)] font-black leading-none ${
                            ready ? 'text-[#FFE600]' : claimed ? 'text-[#22C55E]' : 'text-[#FFFDF5]'
                          }`}
                        >
                          {chest.required_points}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex-1 min-w-0 pr-2">
                <div className="font-comic-title italic text-[clamp(12px,min(1.65vw,2.9vh),26px)] text-[#FFE600] uppercase leading-tight">
                  {activeTab === 'weekly'
                    ? t('NHIỆM VỤ TUẦN • 8 THỬ THÁCH', 'WEEKLY MISSIONS • 8 CHALLENGES')
                    : activeTab === 'onboarding'
                      ? t(
                          `HÀNH TRÌNH TÂN THỦ 7 NGÀY • ĐÃ MỞ NGÀY ${unlockedDays}/7`,
                          `7-DAY ROOKIE JOURNEY • DAY ${unlockedDays}/7 UNLOCKED`,
                        )
                      : t('THÀNH TỰU VĨNH VIỄN • 3 BẬC ĐỒNG → BẠC → VÀNG', 'LIFETIME ACHIEVEMENTS • BRONZE → SILVER → GOLD')}
                </div>
                <div className="text-[clamp(9px,min(0.95vw,1.8vh),14px)] font-bold text-[#E0F7FF]/90 mt-0.5 truncate">
                  {activeTab === 'weekly'
                    ? t(
                        'Tự động làm mới 00:00 Thứ Hai hàng tuần • Tổng thưởng 450–600 KC & 1.800–2.400 EXP.',
                        'Resets Mondays at 00:00 • Total rewards: 450–600 KC & 1,800–2,400 EXP.',
                      )
                    : activeTab === 'onboarding'
                      ? t(
                          'Mở dần theo từng ngày đăng nhập và không giới hạn thời gian hoàn thành • Tổng thưởng 1.150 KC & 2 Danh hiệu.',
                          'Unlocks each login day with no expiration • Total rewards: 1,150 KC & 2 exclusive Titles.',
                        )
                      : t(
                          'Tự động mở bậc kế tiếp ngay khi nhận thưởng bậc hiện tại.',
                          'Next tier unlocks automatically as soon as you claim the current tier.',
                        )}
                </div>
              </div>
            )}

            {/* Prominent CLAIM ALL / NHẬN TẤT CẢ Button */}
            {isEn ? (
              <button
                type="button"
                disabled={busyKey === 'claim_all'}
                data-testid="btn-claim-all"
                onClick={handleClaimAll}
                className={`relative comic-skew-btn h-[clamp(34px,6.2vh,62px)] px-[clamp(14px,1.8vw,28px)] bg-gradient-to-b from-[#FFE600] to-[#F97316] text-[#0B0E18] font-comic-title text-[clamp(11px,1.35vw,20px)] uppercase cursor-pointer shrink-0 ${
                  claimableSummary.total > 0
                    ? 'drop-shadow-[0_0_14px_rgba(255,208,0,0.65)]'
                    : 'opacity-55 grayscale-[30%]'
                }`}
              >
                <span>CLAIM ALL</span>
                {claimableSummary.total > 0 && (
                  <span className="absolute -top-2 -right-2 px-1.5 py-0.5 rounded-full bg-[#FF3B30] border-2 border-[#0B0E18] font-comic-num text-[10px] font-black text-white leading-none shadow-[2px_2px_0_#0B0E18]">
                    {claimableSummary.total}
                  </span>
                )}
              </button>
            ) : (
              <TactileSpriteBtn
                normalSrc={`${ASSETS}/ui_kit/btn_nhan_tat_ca_normal.webp`}
                pressedSrc={`${ASSETS}/ui_kit/btn_nhan_tat_ca_pressed.webp`}
                disabled={busyKey === 'claim_all'}
                label="Nhận tất cả"
                testId="btn-claim-all"
                onClick={handleClaimAll}
                className={`h-[clamp(34px,6.4vh,68px)] aspect-[276/86] shrink-0 ${
                  claimableSummary.total > 0
                    ? 'drop-shadow-[0_0_14px_rgba(255,208,0,0.65)]'
                    : 'opacity-55 grayscale-[30%]'
                }`}
              >
                {claimableSummary.total > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-[#FF3B30] border-2 border-[#0B0E18] font-comic-num text-[10px] font-black text-white leading-none shadow-[2px_2px_0_#0B0E18]">
                    {claimableSummary.total}
                  </span>
                )}
              </TactileSpriteBtn>
            )}
          </div>

          {/* Scrollable Mission Cards Stack */}
          <div className="relative z-10 flex-1 overflow-y-auto custom-scroll pr-1.5 space-y-[clamp(6px,1.2vh,13px)] min-h-0">
            {missionRows.map((row) => {
              const ready = row.progress.completed && !row.progress.claimed;
              const pct = Math.max(0, Math.min(100, (row.progress.current / Math.max(1, row.progress.target)) * 100));
              const cardBg = ready
                ? `${ASSETS}/ui_kit/mission_card_bg_ready.webp`
                : `${ASSETS}/ui_kit/mission_card_bg_progress.webp`;
              const fillSprite = ready
                ? `${ASSETS}/ui_kit/mission_progress_fill_gold.webp`
                : `${ASSETS}/ui_kit/mission_progress_fill_cyan.webp`;

              return (
                <div
                  key={row.id}
                  data-testid={`mission-row-${row.id}`}
                  className="relative w-full min-h-[clamp(64px,12.2vh,112px)] flex items-center justify-between gap-[2%] px-[3.2%] py-[clamp(6px,1.1vh,12px)]"
                >
                  <img
                    src={cardBg}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                  />

                  {/* Left: Mission Title, Condition & Slanted Progress Bar */}
                  <div className="relative z-10 flex-1 min-w-0 pr-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="font-comic-title italic uppercase text-[clamp(10.5px,min(1.4vw,2.5vh),22px)] text-[#0B0E18] leading-tight truncate">
                        {row.name}
                      </h3>
                      {row.badgeText && (
                        <span className="px-1.5 py-[1px] rounded bg-[#0B0E18] text-[#FFE600] font-comic-num text-[clamp(8px,0.72vw,11px)] font-black uppercase shrink-0">
                          {row.badgeText}
                        </span>
                      )}
                    </div>
                    <p className="text-[clamp(8.5px,min(0.86vw,1.65vh),13px)] font-bold text-[#1E293B] truncate mt-[1px]">
                      {row.desc}
                      {row.bonusTitleName && (
                        <span className="ml-1.5 text-[#9333EA] font-black">
                          • ★ {t('Danh hiệu:', 'Title:')} {row.bonusTitleName}
                        </span>
                      )}
                    </p>

                    {/* Slanted Progress Bar Sprite */}
                    <div className="relative mt-[clamp(3px,0.65vh,8px)] w-full max-w-[440px] h-[clamp(14px,2.4vh,25px)] flex items-center justify-center">
                      <img
                        src={`${ASSETS}/ui_kit/mission_progress_empty.webp`}
                        alt=""
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                      />
                      <img
                        src={fillSprite}
                        alt=""
                        draggable={false}
                        className="absolute inset-0 w-full h-full object-fill pointer-events-none transition-[clip-path] duration-300"
                        style={{
                          clipPath: `inset(0 ${Math.max(0, 100 - pct)}% 0 0)`,
                          WebkitClipPath: `inset(0 ${Math.max(0, 100 - pct)}% 0 0)`,
                        }}
                      />
                      <span className="relative z-10 font-comic-num text-[clamp(9px,min(1vw,1.8vh),15px)] font-black text-[#0B0E18] drop-shadow-[0_1px_0_rgba(255,255,255,0.85)]">
                        {row.progress.current}/{row.progress.target}
                      </span>
                    </div>
                  </div>

                  {/* Middle: EXP & KC Badges */}
                  <div className="relative z-10 flex flex-col justify-center gap-0.5 shrink-0 min-w-[clamp(70px,8.5vw,122px)]">
                    <div className="flex items-center gap-1">
                      <img
                        src={`${ASSETS}/icons/icon_exp_badge.webp`}
                        alt="EXP"
                        draggable={false}
                        className="w-[clamp(15px,2vh,26px)] h-[clamp(15px,2vh,26px)] object-contain shrink-0"
                      />
                      <span className="font-comic-num text-[clamp(10px,min(1.15vw,2.1vh),18px)] font-black italic text-[#0B0E18] whitespace-nowrap">
                        +{row.expReward} EXP
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <img
                        src={`${ASSETS}/icons/icon_kc_coin.webp`}
                        alt="KC"
                        draggable={false}
                        className="w-[clamp(15px,2vh,26px)] h-[clamp(15px,2vh,26px)] object-contain shrink-0"
                      />
                      <span className="font-comic-num text-[clamp(10px,min(1.15vw,2.1vh),18px)] font-black italic text-[#0B0E18] whitespace-nowrap">
                        +{row.kcReward} KC
                      </span>
                    </div>
                  </div>

                  {/* Right: CLAIM / GO PLAY / CLAIMED / LOCKED Button */}
                  <div className="relative z-10 shrink-0 flex items-center">
                    {row.progress.claimed ? (
                      isEn ? (
                        <div className="h-[clamp(28px,5.4vh,52px)] px-4 rounded-md bg-slate-700/90 border-[2.5px] border-[#0B0E18] flex items-center justify-center font-comic-title text-[clamp(10px,1.05vw,15px)] text-slate-300 uppercase">
                          ✓ CLAIMED
                        </div>
                      ) : (
                        <TactileSpriteBtn
                          normalSrc={`${ASSETS}/ui_kit/btn_da_nhan_disabled.webp`}
                          pressedSrc={`${ASSETS}/ui_kit/btn_da_nhan_disabled.webp`}
                          disabledSrc={`${ASSETS}/ui_kit/btn_da_nhan_disabled.webp`}
                          disabled
                          label="Đã nhận"
                          className="h-[clamp(28px,5.6vh,58px)] aspect-[222/84]"
                        />
                      )
                    ) : row.progress.locked ? (
                      <div className="h-[clamp(28px,5.4vh,54px)] px-3 rounded-md bg-[#0B0E18]/85 border-2 border-slate-500 flex items-center justify-center font-comic-title text-[clamp(9px,1vw,14px)] text-slate-300 uppercase">
                        🔒 {t('NGÀY', 'DAY')} {row.id.replace('NEW_0', '')}
                      </div>
                    ) : ready ? (
                      isEn ? (
                        <button
                          type="button"
                          disabled={busyKey === `${row.kind}:${row.id}`}
                          data-testid={`btn-claim-${row.id}`}
                          onClick={() => void handleClaimSingle({ kind: row.kind, id: row.id })}
                          className="comic-skew-btn h-[clamp(28px,5.4vh,52px)] px-5 bg-[#F97316] text-white font-comic-title text-[clamp(11px,1.2vw,17px)] uppercase cursor-pointer drop-shadow-[0_0_10px_rgba(249,115,22,0.65)]"
                        >
                          <span>CLAIM</span>
                        </button>
                      ) : (
                        <TactileSpriteBtn
                          normalSrc={`${ASSETS}/ui_kit/btn_nhan_normal.webp`}
                          pressedSrc={`${ASSETS}/ui_kit/btn_nhan_pressed.webp`}
                          disabled={busyKey === `${row.kind}:${row.id}`}
                          label={`Nhận ${row.name}`}
                          testId={`btn-claim-${row.id}`}
                          onClick={() => void handleClaimSingle({ kind: row.kind, id: row.id })}
                          className="h-[clamp(28px,5.6vh,58px)] aspect-[222/84] drop-shadow-[0_0_10px_rgba(249,115,22,0.65)]"
                        />
                      )
                    ) : isEn ? (
                      <button
                        type="button"
                        data-testid={`btn-go-${row.id}`}
                        onClick={() => void handleGoAction(row.quickNav)}
                        className="comic-skew-btn h-[clamp(28px,5.4vh,52px)] px-4 bg-[#00E5FF] text-[#0B0E18] font-comic-title text-[clamp(10.5px,1.15vw,16px)] uppercase cursor-pointer"
                      >
                        <span>GO PLAY</span>
                      </button>
                    ) : (
                      <TactileSpriteBtn
                        normalSrc={`${ASSETS}/ui_kit/btn_di_lam_normal.webp`}
                        pressedSrc={`${ASSETS}/ui_kit/btn_di_lam_pressed.webp`}
                        label={`Đi làm ${row.name}`}
                        testId={`btn-go-${row.id}`}
                        onClick={() => void handleGoAction(row.quickNav)}
                        className="h-[clamp(28px,5.6vh,58px)] aspect-[222/84]"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* RIGHT COLUMN: 42 TITLE CARDS PANEL */}
        <aside className="relative w-[31%] lg:w-[28.5%] shrink-0 flex flex-col overflow-hidden px-[1.3%] pt-[1.3%] pb-[1.5%]">
          <img
            src={`${ASSETS}/title_cards/panel_titles_frame.webp`}
            alt=""
            draggable={false}
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
          />

          {/* Panel Header + Unlocked Counter */}
          <div className="relative z-10 flex items-center justify-between gap-1.5 pb-1 shrink-0">
            <h2 className="font-comic-title italic text-[clamp(10.5px,min(1.45vw,2.5vh),23px)] text-[#FFE600] uppercase leading-none truncate">
              {t('THẺ DANH HIỆU', 'PLAYER TITLES')}
            </h2>
            <span className="px-1.5 sm:px-2 py-0.5 rounded bg-[#0B0E18] border border-[#FFD000]/70 font-comic-num text-[clamp(8.5px,0.85vw,13.5px)] font-black text-[#FFE600] shrink-0">
              {unlockedTitlesCount}/{MISSIONS_CONFIG.titles.length}
            </span>
          </div>

          {/* Quick Branch Filter Strip (single-row touch scroll on compact mobile, multi-row wrap on desktop) */}
          <div className="relative z-10 flex flex-nowrap lg:flex-wrap overflow-x-auto no-scrollbar items-center gap-1 pb-1 sm:pb-1.5 shrink-0 min-w-0 w-full">
            {titleFilters.map((f) => {
              const active = titleFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  data-testid={`title-filter-${f.id}`}
                  onClick={() => {
                    soundEngine.playClick();
                    setTitleFilter(f.id);
                  }}
                  className={`px-1.5 py-0.5 rounded border-[1.5px] border-[#0B0E18] text-[clamp(7.5px,0.68vw,10.5px)] font-black uppercase whitespace-nowrap cursor-pointer shrink-0 transition ${
                    active
                      ? 'bg-[#FFE600] text-[#0B0E18]'
                      : 'bg-[#151B2E] text-slate-200 hover:bg-[#1E2742]'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Scrollable 42 Title Cards — Strictly contained within neon comic frame safe area on Web & Mobile */}
          <div className="relative z-10 flex-1 overflow-y-auto custom-scroll pr-1 space-y-[clamp(6px,1.1vh,12px)] min-h-0">
            {visibleTitles.map((title) => {
              const st = profile.progression.titles[title.id] || { unlocked: false, rewardClaimed: false };
              const unlocked = st.unlocked;
              const rewardUnclaimed = unlocked && !st.rewardClaimed;
              const equipped = profile.equippedTitleId === title.id;
              const rarityStyle = MISSIONS_CONFIG.rarity_styles[title.rarity];
              const secretHidden = title.is_secret && !unlocked;
              const loc = titleText(title);
              const descText = secretHidden
                ? t('Điều kiện mở khóa bí mật: ???', 'Secret unlock condition: ???')
                : loc.description;

              return (
                <div
                  key={title.id}
                  data-testid={`title-card-${title.id}`}
                  title={`${loc.name} — ${descText}`}
                  className="mobile-title-card relative w-full min-h-[96px] sm:min-h-[112px] lg:min-h-[132px] flex flex-col justify-between gap-1 px-[9.5%] pt-[11px] pb-[10px] sm:pt-[14px] sm:pb-[13px] lg:pt-[17px] lg:pb-[15px] overflow-hidden"
                >
                  <img
                    src={RARITY_CARD_BG[title.rarity]}
                    alt=""
                    draggable={false}
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
                  />

                  {!unlocked && (
                    <img
                      src={`${ASSETS}/title_cards/title_card_locked_overlay.webp`}
                      alt=""
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none opacity-65 z-10"
                    />
                  )}

                  {/* Top Row: Rarity Tag + Branch */}
                  <div className="relative z-20 flex items-center justify-between gap-1.5 px-1 min-w-0 shrink-0">
                    <span
                      className="px-1.5 py-[1px] rounded text-[clamp(7px,0.6vw,9.5px)] font-black uppercase border shrink-0 whitespace-nowrap leading-tight"
                      style={{
                        backgroundColor: rarityStyle.bg_hex,
                        borderColor: rarityStyle.border_hex,
                        color: rarityStyle.text_hex,
                      }}
                    >
                      {rarityLabel(title.rarity)}
                    </span>
                    <span className="text-[clamp(7px,0.6vw,9.5px)] font-bold text-slate-300 truncate min-w-0 text-right pr-1">
                      {title.is_secret ? t('Ẩn', 'Secret') : branchLabel(title.branch) || TITLE_BRANCH_LABELS[title.branch]}
                    </span>
                  </div>

                  {/* Center: Title Name & Condition (Strictly inside dark ribbon & clears locked padlock on right) */}
                  <div className={`relative z-20 text-center my-auto min-w-0 overflow-hidden ${!unlocked ? 'pl-2.5 pr-7 sm:pr-8' : 'px-2.5 sm:px-3'}`}>
                    <div
                      className="font-comic-title italic uppercase text-[clamp(9px,min(1.04vw,1.85vh),16px)] leading-[1.15] truncate max-w-full"
                      style={{ color: unlocked ? rarityStyle.text_hex : '#E2E8F0' }}
                    >
                      {loc.name}
                    </div>
                    <p
                      data-testid={`title-desc-${title.id}`}
                      className="mobile-title-desc text-[clamp(7.5px,min(0.68vw,1.25vh),10.5px)] font-semibold text-slate-200/95 line-clamp-2 leading-[1.22] mt-0.5 break-words overflow-hidden"
                    >
                      {descText}
                    </p>
                  </div>

                  {/* Bottom Row: Reward / Unclaimed Claim Button & Equip / Equipped / Locked Status */}
                  <div className="relative z-20 flex items-center justify-between gap-1.5 pt-0.5 min-w-0 shrink-0">
                    {rewardUnclaimed ? (
                      <button
                        type="button"
                        data-testid={`btn-claim-title-${title.id}`}
                        disabled={busyKey === `title:${title.id}`}
                        onClick={() => void handleClaimSingle({ kind: 'title', id: title.id })}
                        className="relative px-2 py-0.5 rounded bg-[#F97316] border-[1.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-white font-black text-[clamp(7px,0.64vw,10px)] uppercase cursor-pointer hover:brightness-110 active:scale-95 whitespace-nowrap shrink-0"
                      >
                        {t('NHẬN', 'CLAIM')} +{title.rewards.kc} KC
                        <img
                          src={`${ASSETS}/icons/icon_red_dot_badge.webp`}
                          alt=""
                          draggable={false}
                          className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 object-contain"
                        />
                      </button>
                    ) : (
                      <span className="font-comic-num text-[clamp(7px,0.6vw,9.5px)] font-bold text-[#FFE600]/95 whitespace-nowrap truncate min-w-0">
                        +{title.rewards.exp} EXP • +{title.rewards.kc} KC
                      </span>
                    )}

                    {unlocked ? (
                      equipped ? (
                        isEn ? (
                          <button
                            type="button"
                            data-testid={`btn-unequip-${title.id}`}
                            onClick={() => void handleEquipToggle(title)}
                            title="Click to unequip title"
                            className="px-2 py-0.5 rounded bg-[#22C55E] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[#0B0E18] font-black text-[clamp(7px,0.7vw,10.5px)] uppercase cursor-pointer hover:brightness-110 shrink-0 whitespace-nowrap"
                          >
                            ✓ EQUIPPED
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`btn-unequip-${title.id}`}
                            onClick={() => void handleEquipToggle(title)}
                            title="Bấm để gỡ danh hiệu"
                            className="relative h-[clamp(17px,2.9vh,30px)] aspect-[156/50] border-0 bg-transparent p-0 cursor-pointer hover:brightness-110 shrink-0"
                          >
                            <img
                              src={`${ASSETS}/title_cards/badge_dang_dung.webp`}
                              alt="Đang dùng"
                              draggable={false}
                              className="w-full h-full object-contain pointer-events-none"
                            />
                          </button>
                        )
                      ) : isEn ? (
                        <button
                          type="button"
                          disabled={busyKey === `equip:${title.id}`}
                          data-testid={`btn-equip-${title.id}`}
                          onClick={() => void handleEquipToggle(title)}
                          className="px-2 py-0.5 rounded bg-[#00E5FF] border-[2px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[#0B0E18] font-black text-[clamp(7px,0.7vw,10.5px)] uppercase cursor-pointer hover:brightness-110 shrink-0 whitespace-nowrap"
                        >
                          EQUIP
                        </button>
                      ) : (
                        <TactileSpriteBtn
                          normalSrc={`${ASSETS}/title_cards/btn_trang_bi_normal.webp`}
                          pressedSrc={`${ASSETS}/title_cards/btn_trang_bi_pressed.webp`}
                          disabled={busyKey === `equip:${title.id}`}
                          label={`Trang bị ${loc.name}`}
                          testId={`btn-equip-${title.id}`}
                          onClick={() => void handleEquipToggle(title)}
                          className="h-[clamp(17px,3vh,31px)] aspect-[156/52] shrink-0"
                        />
                      )
                    ) : (
                      <span className="pr-5 sm:pr-7 text-[clamp(7px,0.6vw,9.5px)] font-black uppercase text-slate-300 whitespace-nowrap shrink-0">
                        {t('ĐANG KHÓA', 'LOCKED')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Audio & Language Settings Popup triggered by Top-Right Settings Gear */}
      {showAudioSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/80 p-4">
          <div className="comic-panel-lg rounded-2xl p-5 max-w-md w-full bg-[#151B2E] space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-comic-title text-lg text-[#FFE600] uppercase">
                {t('CÀI ĐẶT ÂM THANH & NGÔN NGỮ', 'AUDIO & LANGUAGE SETTINGS')}
              </h3>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playBack();
                  setShowAudioSettings(false);
                }}
                className="comic-btn-sm w-8 h-8 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <AudioSettingsControl />
          </div>
        </div>
      )}
    </div>
  );
};
