import React, { useState } from 'react';
import { ECONOMY, expForNextLevel } from '@shared/economy';
import { FIELDS } from '@shared/fields';
import { MISSIONS_CONFIG } from '@shared/missionsConfig';
import { getCurrentSeasonInfo, normalizeRankingState, RANKING_RULES } from '@shared/ranking';
import type { Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { useLanguage } from '../services/LanguageContext';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { soundEngine } from '../engine/SoundEngine';
import { getPublicPageUrl, openExternalUrl } from '../services/nativeAndroid';
import { AudioSettingsControl } from './AudioSettingsControl';
import { RankBadge } from './RankBadge';
import { TitleBadge } from './TitleBadge';

interface ProfileModalProps {
  catalog: Catalog;
  onClose: () => void;
  onOpenMissions?: () => void;
  onOpenLeaderboard?: (tab?: 'leaderboard' | 'roadmap') => void;
  onAccountDeleted?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  catalog,
  onClose,
  onOpenMissions,
  onOpenLeaderboard,
  onAccountDeleted,
}) => {
  const {
    profile,
    isGuest,
    recentMatches,
    signInWithGoogle,
    signOut,
    deleteAccount,
    updateDisplayProfile,
    authError,
    standaloneUrl,
  } = useProfile();
  const { t, fieldText } = useLanguage();

  const [name, setName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

  // Delete account modal state (requires exact "DELETE" confirmation)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteInput, setDeleteInput] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const unlockedCharDefs = catalog.characters.filter((c) => c.free || profile.unlockedChars.includes(c.id));
  const winRate = profile.stats.totalMatches
    ? Math.round((profile.stats.wins / profile.stats.totalMatches) * 100)
    : 0;
  const accuracy = profile.stats.totalAnswered
    ? Math.round((profile.stats.totalCorrect / profile.stats.totalAnswered) * 100)
    : 0;
  const nextExp = expForNextLevel(profile.level);
  const isMaxLv = profile.level >= ECONOMY.MAX_LEVEL || nextExp <= 0;
  const unlockedTitlesCount = MISSIONS_CONFIG.titles.filter(
    (tDef) => profile.progression.titles[tDef.id]?.unlocked,
  ).length;
  const ranking = normalizeRankingState(profile.ranking);
  const season = getCurrentSeasonInfo();

  const handleSave = async () => {
    soundEngine.playSelect();
    setSaving(true);
    await updateDisplayProfile(name, avatar);
    setSaving(false);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 1800);
  };

  const handleClose = () => {
    soundEngine.playBack();
    onClose();
  };

  const handleConfirmDeleteAccount = async () => {
    if (deleteInput.trim() !== 'DELETE' || deleting) return;
    soundEngine.playClick();
    setDeleting(true);
    setDeleteError(null);
    const res = await deleteAccount(deleteInput.trim());
    setDeleting(false);
    if (!res.ok) {
      setDeleteError(res.error);
      return;
    }
    setShowDeleteConfirm(false);
    setDeleteInput('');
    onClose();
    onAccountDeleted?.();
  };

  return (
    <div className="mobile-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/82 p-2 sm:p-4">
      <div className="mobile-modal-shell relative comic-panel-lg rounded-2xl w-[min(96%,1540px)] max-h-[94dvh] flex flex-col overflow-hidden bg-[#151B2E]">
        <img
          src="/assets/ui_pack/bg/bg_player_profile.webp?v=12"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-18 pointer-events-none"
        />

        {/* Comic Header */}
        <div className="mobile-modal-header relative z-10 flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2 sm:py-3.5 bg-[#00E5FF] border-b-[3px] sm:border-b-[4px] border-[#0B0E18] shrink-0">
          <div className="min-w-0">
            <h2 className="font-comic-title text-xs sm:text-xl text-[#0B0E18] uppercase leading-tight truncate">
              {t('THẺ ĐẤU SĨ & CHIẾN TÍCH', 'FIGHTER PROFILE & STATS')}
            </h2>
            <p className="mobile-hide-short text-xs font-bold text-[#0B0E18]/80 truncate">
              {isGuest
                ? t(
                    'Chế độ Khách — Đăng nhập Gmail để lưu đám mây xuyên suốt mọi thiết bị',
                    'Guest Mode — Sign in with Gmail to sync your progress across devices',
                  )
                : t(`Đồng bộ đám mây: ${profile.email}`, `Cloud synced: ${profile.email}`)}
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isGuest ? (
              <button
                onClick={() => {
                  soundEngine.playClick();
                  void signInWithGoogle();
                }}
                className="comic-btn-sm px-2.5 sm:px-4 py-1 sm:py-1.5 rounded-lg bg-[#FFE600] text-[#0B0E18] font-black text-[9.5px] sm:text-xs uppercase cursor-pointer whitespace-nowrap"
              >
                {t('ĐỒNG BỘ GMAIL', 'SYNC GMAIL')}
              </button>
            ) : (
              <button
                onClick={() => {
                  soundEngine.playBack();
                  void signOut();
                }}
                data-testid="btn-sign-out"
                className="comic-btn-sm px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#FF3B30] text-white font-black text-[9.5px] sm:text-xs uppercase cursor-pointer whitespace-nowrap"
              >
                {t('ĐĂNG XUẤT', 'SIGN OUT')}
              </button>
            )}
            <button
              type="button"
              data-testid="btn-delete-account"
              onClick={() => {
                soundEngine.playPopupOpen();
                setDeleteInput('');
                setDeleteError(null);
                setShowDeleteConfirm(true);
              }}
              className="comic-btn-sm px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#0B0E18] text-[#FF6B6B] border-[#FF3B30] font-black text-[9.5px] sm:text-xs uppercase cursor-pointer hover:bg-[#7F1D1D] hover:text-white transition-colors whitespace-nowrap"
            >
              {t('XÓA TÀI KHOẢN', 'DELETE ACCOUNT')}
            </button>
            <button
              onClick={handleClose}
              className="comic-btn-sm w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-xs sm:text-sm cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {authError && (
          <div className="relative z-10 mx-3 sm:mx-5 mt-2 px-3 py-2 rounded-xl comic-panel-sm bg-[#FFE600] text-xs font-bold text-[#0B0E18] flex items-center justify-between gap-3">
            <span>{authError.message}</span>
            {authError.showStandaloneLink && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="comic-btn-sm px-3 py-1 rounded-lg bg-[#0B0E18] text-[#FFE600] font-black shrink-0"
              >
                {t('Mở trong trình duyệt', 'Open in browser')}
              </a>
            )}
          </div>
        )}

        <div className="mobile-modal-body relative z-10 p-3 sm:p-5 overflow-y-auto custom-scroll grid grid-cols-1 min-[620px]:grid-cols-12 gap-3 sm:gap-4 comic-halftone">
          {/* Left: Identity, Avatar Picker & Settings */}
          <div className="min-[620px]:col-span-5 flex flex-col gap-2.5 sm:gap-3.5">
            <div className="comic-panel-sm rounded-xl p-2.5 sm:p-3 bg-[#FFFDF5] text-[#0B0E18] flex flex-col gap-1.5 sm:gap-2">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <img
                  src={resolveAvatarUrl(avatar)}
                  alt={name}
                  className="w-12 h-12 sm:w-16 sm:h-16 rounded-xl object-cover border-[2.5px] sm:border-[3px] border-[#0B0E18] bg-[#0B0E18] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <label className="text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider text-slate-600">
                    {t('Tên hiển thị', 'Display Name')}
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={32}
                    className="mobile-compact-input mt-0.5 w-full px-2.5 py-1 sm:py-1.5 rounded-lg bg-white border-[2px] sm:border-[2.5px] border-[#0B0E18] outline-none text-xs sm:text-sm font-black text-[#0B0E18]"
                  />
                </div>
              </div>

              {/* Equipped Title right below player name — dedicated showcase strip prevents overflow on Web & Mobile */}
              <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-300">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase text-slate-600 shrink-0">
                    {t('Danh hiệu đang dùng:', 'Equipped Title:')}
                  </span>
                  {onOpenMissions && (
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playSelect();
                        onClose();
                        onOpenMissions();
                      }}
                      className="px-2 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] text-[10px] font-black text-[#0B0E18] uppercase cursor-pointer shrink-0 hover:brightness-105"
                    >
                      ★ {t('ĐỔI', 'CHANGE')} ({unlockedTitlesCount}/42)
                    </button>
                  )}
                </div>
                <div
                  data-testid="profile-mini-title-box"
                  className="w-full rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] px-2 py-1.5 flex items-center justify-center overflow-hidden min-h-[44px]"
                >
                  {profile.equippedTitleId ? (
                    <TitleBadge titleId={profile.equippedTitleId} size="md" framed />
                  ) : (
                    <span className="text-[11px] font-bold text-slate-400 italic">
                      {t('Chưa trang bị danh hiệu', 'No title equipped yet')}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="comic-panel-sm rounded-xl p-3 bg-[#1E2742]">
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">
                {t(`Chọn Avatar từ tướng đã mở (${unlockedCharDefs.length})`, `Pick Avatar from Unlocked Fighters (${unlockedCharDefs.length})`)}
              </div>
              <div className="grid grid-cols-6 gap-1.5 max-h-32 overflow-y-auto custom-scroll pr-1">
                {unlockedCharDefs.map((c) => {
                  const active = avatar === c.avatar;
                  return (
                    <button
                      key={c.id}
                      onMouseEnter={() => soundEngine.playRosterHover()}
                      onClick={() => {
                        soundEngine.playClick();
                        setAvatar(c.avatar);
                      }}
                      className={`rounded-lg overflow-hidden border-[2.5px] transition cursor-pointer ${
                        active ? 'border-[#FFE600] comic-sticker scale-105' : 'border-[#0B0E18]'
                      }`}
                    >
                      <img src={resolveAvatarUrl(c.avatar)} alt={c.name} className="w-full aspect-square object-cover bg-[#0B0E18]" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={handleSave}
              disabled={saving}
              className="comic-skew-btn w-full py-2.5 bg-[#FFE600] text-[#0B0E18] font-black text-sm uppercase cursor-pointer"
            >
              <span>
                {saving
                  ? t('ĐANG LƯU...', 'SAVING...')
                  : savedMsg
                    ? t('✓ ĐÃ CẬP NHẬT HỒ SƠ!', '✓ PROFILE UPDATED!')
                    : t('LƯU THAY ĐỔI HỒ SƠ', 'SAVE PROFILE CHANGES')}
              </span>
            </button>

            <AudioSettingsControl compact />

            {/* Level & Collection Progress */}
            <div className="comic-panel-sm rounded-xl p-3.5 bg-[#1E2742] space-y-2">
              <div className="flex justify-between text-xs font-black">
                <span className="text-[#FFE600] uppercase">
                  {t('CẤP ĐỘ', 'LEVEL')} {profile.level} / {ECONOMY.MAX_LEVEL}
                </span>
                <span className="font-comic-num text-[#00E5FF]">
                  {isMaxLv ? 'MAX LEVEL' : `${profile.exp} / ${nextExp} EXP`}
                </span>
              </div>
              <div className="h-2.5 rounded-sm bg-[#0B0E18] p-[1.5px] overflow-hidden comic-skew">
                <div
                  className="h-full bg-[#00E5FF]"
                  style={{ width: isMaxLv ? '100%' : `${Math.min(100, Math.round((profile.exp / nextExp) * 100))}%` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="p-2 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18]">
                  <div className="text-[10px] font-bold text-slate-300 uppercase">{t('TƯỚNG ĐÃ MỞ', 'UNLOCKED FIGHTERS')}</div>
                  <div className="font-comic-num text-sm font-bold text-[#00E5FF]">
                    {profile.unlockedChars.length} / {catalog.characters.length}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18]">
                  <div className="text-[10px] font-bold text-slate-300 uppercase">{t('SÀN ĐẤU ĐÃ MỞ', 'UNLOCKED ARENAS')}</div>
                  <div className="font-comic-num text-sm font-bold text-[#FFE600]">
                    {profile.unlockedArenas.length} / {catalog.arenas.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Legal & Play Store Policy Links (Privacy Policy / Terms) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0E1322] border-2 border-[#0B0E18] text-[10.5px] font-black">
              <button
                type="button"
                data-testid="btn-open-privacy"
                onClick={() => {
                  soundEngine.playClick();
                  openExternalUrl(getPublicPageUrl('/privacy'));
                }}
                className="text-[#00E5FF] hover:underline uppercase cursor-pointer bg-transparent border-0 p-0"
              >
                🔒 {t('Chính sách bảo mật', 'Privacy Policy')}
              </button>
              <button
                type="button"
                data-testid="btn-open-terms"
                onClick={() => {
                  soundEngine.playClick();
                  openExternalUrl(getPublicPageUrl('/terms'));
                }}
                className="text-slate-300 hover:text-white hover:underline uppercase cursor-pointer bg-transparent border-0 p-0"
              >
                📜 {t('Điều khoản', 'Terms')}
              </button>
            </div>
          </div>

          {/* Right: Stats, Field Accuracy & Recent Matches */}
          <div className="min-[620px]:col-span-7 flex flex-col gap-2.5 sm:gap-3.5">
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {[
                { label: t('Tổng trận', 'Matches'), val: profile.stats.totalMatches, bar: '#00E5FF' },
                { label: t('Tỷ lệ thắng', 'Win Rate'), val: `${winRate}%`, bar: '#22C55E' },
                { label: t('Chính xác', 'Accuracy'), val: `${accuracy}%`, bar: '#FFE600' },
                { label: t('Combo max', 'Max Combo'), val: `x${profile.stats.maxCombo}`, bar: '#FF2A85' },
              ].map((s) => (
                <div key={s.label} className="comic-panel-sm rounded-xl p-1.5 sm:p-2.5 bg-[#FFFDF5] text-[#0B0E18] text-center relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1.5 border-b border-[#0B0E18]" style={{ backgroundColor: s.bar }} />
                  <div className="text-[9px] sm:text-[10px] font-black uppercase text-slate-600 pt-0.5 truncate">{s.label}</div>
                  <div className="font-comic-num text-sm sm:text-lg font-bold text-[#0B0E18] mt-0.5">{s.val}</div>
                </div>
              ))}
            </div>

            {/* Season Online Ranking & Knowledge Point (KP) Card */}
            <div className="comic-panel-sm rounded-xl p-3 bg-[#1E2742] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-black text-[#FFE600] uppercase">
                  🏆 {t(`BẬC XẾP HẠNG ONLINE • MÙA ${season.seasonNumber} (CÒN ${season.daysRemaining} NGÀY)`, `ONLINE RANK • SEASON ${season.seasonNumber} (${season.daysRemaining}D LEFT)`)}
                </div>
                {onOpenLeaderboard && (
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playSelect();
                      onOpenLeaderboard('leaderboard');
                    }}
                    className="comic-btn-sm px-2.5 py-0.5 rounded bg-[#FFE600] text-[#0B0E18] font-black text-[10px] uppercase cursor-pointer"
                  >
                    🏆 {t('TOP 100 →', 'TOP 100 →')}
                  </button>
                )}
              </div>
              {isGuest ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <div data-testid="profile-mini-rank-box" className="shrink-0 max-w-full">
                    <RankBadge masteredCount={0} size="md" showCount singleLang framed />
                  </div>
                  <div className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] text-[10.5px] sm:text-[11px] font-bold text-slate-300 leading-snug">
                    🔒{' '}
                    {t(
                      'Đăng nhập Gmail để tích lũy Bậc Xếp Hạng (5 bậc × 5 danh hiệu), Điểm Tri Thức (KP) và tranh tài Top 100 mỗi ngày!',
                      'Sign in with Gmail to earn Online Rank (5 tiers × 5 titles), Knowledge Points (KP), and compete in the daily Top 100!',
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div data-testid="profile-mini-rank-box" className="shrink-0 max-w-full">
                    <RankBadge masteredCount={ranking.masteredCount} size="md" showCount singleLang framed />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[10.5px] sm:text-[11px] font-black">
                    <span className="px-2 py-1 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] text-[#22C55E]">
                      ⚔ {ranking.winsInTitle}/{RANKING_RULES.WINS_PER_TITLE} {t('thắng', 'wins')}
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] text-[#00E5FF]">
                      ✦ {ranking.kpBuffer}/{RANKING_RULES.KP_PER_TITLE} KP
                    </span>
                    <span className="px-2 py-1 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18] text-[#FFE600] font-comic-num">
                      {ranking.seasonKpTotal.toLocaleString()} KP ({ranking.seasonWins}W-{ranking.seasonLosses}L)
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Accuracy by Knowledge Fields */}
            <div className="comic-panel-sm rounded-xl p-3.5 bg-[#1E2742]">
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">
                {t(`Tỷ lệ trả lời đúng theo ${FIELDS.length} lĩnh vực`, `Accuracy Across ${FIELDS.length} Knowledge Fields`)}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FIELDS.map((f) => {
                  const fs = profile.stats.byField[f.id] || { matches: 0, wins: 0, answered: 0, correct: 0 };
                  const pct = fs.answered ? Math.round((fs.correct / fs.answered) * 100) : 0;
                  const ft = fieldText(f);
                  return (
                    <div key={f.id} className="px-2.5 py-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18]">
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="font-black text-[#FFFDF5] truncate">{ft.short}</span>
                        <span className="font-comic-num font-bold" style={{ color: f.accent2 }}>
                          {fs.answered ? `${pct}% (${fs.correct}/${fs.answered})` : t('Chưa đấu', 'No battles')}
                        </span>
                      </div>
                      <div className="h-2 rounded-sm bg-[#0B0E18] p-[1px] overflow-hidden">
                        <div className="h-full" style={{ width: `${pct}%`, backgroundColor: f.accent }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Match History */}
            <div className="comic-panel-sm rounded-xl p-3.5 bg-[#1E2742]">
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">
                {t('Lịch sử trận gần đây', 'Recent Match History')}
              </div>
              {recentMatches.length === 0 ? (
                <div className="text-xs font-semibold text-slate-300 py-3 text-center">
                  {t('Chưa có trận đấu nào. Hãy vào võ đài ngay!', 'No matches yet. Step into the arena now!')}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scroll pr-1">
                  {recentMatches.slice(0, 8).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#FFFDF5] border-2 border-[#0B0E18] text-xs text-[#0B0E18]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded border-2 border-[#0B0E18] font-black text-[10px] uppercase ${
                            m.won ? 'bg-[#22C55E] text-[#0B0E18]' : 'bg-[#FF3B30] text-white'
                          }`}
                        >
                          {m.won ? t('THẮNG', 'WIN') : t('THUA', 'LOSS')}
                        </span>
                        <span className="font-black truncate">vs {m.opponentName}</span>
                        <span className="text-[10px] font-bold uppercase text-slate-600">({m.mode})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-comic-num text-[11px] font-bold">
                        <span className="text-[#2563EB]">
                          {m.correct}/{m.answered} {t('đúng', 'correct')}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-[#FFE600] border border-[#0B0E18] text-[#0B0E18]">
                          +{m.kcGained} KC
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* High-Contrast Delete Account Confirmation Overlay (Requires typing DELETE) */}
        {showDeleteConfirm && (
          <div
            data-testid="delete-account-modal"
            className="absolute inset-0 z-40 flex items-center justify-center bg-[#0B0E18]/90 p-4"
          >
            <div className="comic-panel-lg rounded-2xl w-full max-w-md bg-[#151B2E] overflow-hidden">
              <div className="px-4 py-3 bg-[#FF3B30] border-b-[3.5px] border-[#0B0E18] flex items-center justify-between">
                <h3 className="font-comic-title text-sm sm:text-base text-white uppercase">
                  ⚠ {t('XÁC NHẬN XÓA TÀI KHOẢN', 'CONFIRM ACCOUNT DELETION')}
                </h3>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    soundEngine.playBack();
                    setShowDeleteConfirm(false);
                  }}
                  className="comic-btn-sm w-7 h-7 rounded bg-[#FFFDF5] text-[#0B0E18] font-black text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>
              <div className="p-4 sm:p-5 space-y-3.5 text-slate-100">
                <p className="text-xs sm:text-sm font-bold leading-relaxed">
                  {t(
                    'Hành động này sẽ xóa vĩnh viễn tài khoản của bạn cùng toàn bộ cấp độ, EXP, Know Coin, nhân vật, sàn đấu đã mở, nhiệm vụ, danh hiệu và lịch sử đấu. Không thể khôi phục sau khi xóa!',
                    'This action will permanently delete your account along with all levels, EXP, Know Coins, unlocked fighters & arenas, missions, titles, and match history. This cannot be undone!',
                  )}
                </p>

                <div className="space-y-1.5">
                  <label className="block text-xs font-black uppercase text-[#FFE600]">
                    {t('Nhập chính xác chữ DELETE để xác nhận:', 'Type DELETE below to confirm:')}
                  </label>
                  <input
                    type="text"
                    value={deleteInput}
                    onChange={(e) => setDeleteInput(e.target.value)}
                    placeholder="DELETE"
                    autoComplete="off"
                    spellCheck={false}
                    data-testid="input-delete-confirm"
                    className="w-full px-3 py-2 rounded-xl bg-[#0B0E18] border-[3px] border-[#FF3B30] text-white font-comic-num text-base font-black tracking-widest uppercase outline-none focus:border-[#FFE600]"
                  />
                </div>

                {deleteError && (
                  <div className="px-3 py-2 rounded-lg bg-[#FF3B30]/20 border-2 border-[#FF3B30] text-xs font-bold text-[#FCA5A5]">
                    {deleteError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => {
                      soundEngine.playBack();
                      setShowDeleteConfirm(false);
                    }}
                    className="comic-btn-sm px-4 py-2 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-xs uppercase cursor-pointer"
                  >
                    {t('HỦY BỎ', 'CANCEL')}
                  </button>
                  <button
                    type="button"
                    data-testid="btn-confirm-delete-account"
                    disabled={deleteInput.trim() !== 'DELETE' || deleting}
                    onClick={() => void handleConfirmDeleteAccount()}
                    className="comic-btn-sm px-4 py-2 rounded-lg bg-[#FF3B30] text-white font-black text-xs uppercase cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {deleting
                      ? t('ĐANG XÓA...', 'DELETING...')
                      : t('XÁC NHẬN XÓA VĨNH VIỄN', 'PERMANENTLY DELETE')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
