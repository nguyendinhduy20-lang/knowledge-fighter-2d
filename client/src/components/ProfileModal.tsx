import React, { useState } from 'react';
import { ECONOMY, expForNextLevel } from '@shared/economy';
import { FIELDS } from '@shared/fields';
import { MISSIONS_CONFIG } from '@shared/missionsConfig';
import type { Catalog } from '@shared/types';
import { useProfile } from '../services/ProfileContext';
import { resolveAvatarUrl } from '../engine/AssetLoader';
import { soundEngine } from '../engine/SoundEngine';
import { AudioSettingsControl } from './AudioSettingsControl';
import { TitleBadge } from './TitleBadge';

interface ProfileModalProps {
  catalog: Catalog;
  onClose: () => void;
  onOpenMissions?: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ catalog, onClose, onOpenMissions }) => {
  const {
    profile,
    isGuest,
    recentMatches,
    signInWithGoogle,
    signOut,
    updateDisplayProfile,
    authError,
    standaloneUrl,
  } = useProfile();

  const [name, setName] = useState(profile.displayName);
  const [avatar, setAvatar] = useState(profile.avatar);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState(false);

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
    (t) => profile.progression.titles[t.id]?.unlocked,
  ).length;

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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/82 p-2 sm:p-4">
      <div className="relative comic-panel-lg rounded-2xl w-[min(96%,1540px)] max-h-[94dvh] flex flex-col overflow-hidden bg-[#151B2E]">
        <img
          src="/assets/ui_pack/bg/bg_player_profile.webp"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-18 pointer-events-none"
        />

        {/* Comic Header */}
        <div className="relative z-10 flex items-center justify-between px-3.5 sm:px-5 py-2 sm:py-3.5 bg-[#00E5FF] border-b-[3px] sm:border-b-[4px] border-[#0B0E18] shrink-0">
          <div className="min-w-0">
            <h2 className="font-comic-title text-sm sm:text-xl text-[#0B0E18] uppercase leading-tight truncate">
              THẺ ĐẤU SĨ &amp; CHIẾN TÍCH
            </h2>
            <p className="mobile-hide-short text-xs font-bold text-[#0B0E18]/80 truncate">
              {isGuest
                ? 'Chế độ Khách — Đăng nhập Gmail để lưu đám mây xuyên suốt mọi thiết bị'
                : `Đồng bộ đám mây: ${profile.email}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isGuest ? (
              <button
                onClick={() => {
                  soundEngine.playClick();
                  void signInWithGoogle();
                }}
                className="comic-btn-sm px-4 py-1.5 rounded-lg bg-[#FFE600] text-[#0B0E18] font-black text-xs uppercase cursor-pointer"
              >
                ĐỒNG BỘ GMAIL
              </button>
            ) : (
              <button
                onClick={() => {
                  soundEngine.playBack();
                  void signOut();
                }}
                className="comic-btn-sm px-3 py-1.5 rounded-lg bg-[#FF3B30] text-white font-black text-xs uppercase cursor-pointer"
              >
                ĐĂNG XUẤT
              </button>
            )}
            <button
              onClick={handleClose}
              className="comic-btn-sm w-9 h-9 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-sm cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {authError && (
          <div className="relative z-10 mx-5 mt-3 px-4 py-2.5 rounded-xl comic-panel-sm bg-[#FFE600] text-xs font-bold text-[#0B0E18] flex items-center justify-between gap-3">
            <span>{authError.message}</span>
            {authError.showStandaloneLink && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="comic-btn-sm px-3 py-1 rounded-lg bg-[#0B0E18] text-[#FFE600] font-black shrink-0"
              >
                Mở trong trình duyệt
              </a>
            )}
          </div>
        )}

        <div className="relative z-10 p-5 overflow-y-auto custom-scroll grid grid-cols-1 md:grid-cols-12 gap-4 comic-halftone">
          {/* Left: Identity & Avatar Picker */}
          <div className="md:col-span-5 flex flex-col gap-3.5">
            <div className="comic-panel-sm rounded-xl p-3 bg-[#FFFDF5] text-[#0B0E18] flex flex-col gap-2">
              <div className="flex items-center gap-3">
                <img
                  src={resolveAvatarUrl(avatar)}
                  alt={name}
                  className="w-16 h-16 rounded-xl object-cover border-[3px] border-[#0B0E18] bg-[#0B0E18] shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-600">Tên hiển thị</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={32}
                    className="mt-0.5 w-full px-2.5 py-1.5 rounded-lg bg-white border-[2.5px] border-[#0B0E18] outline-none text-sm font-black text-[#0B0E18]"
                  />
                </div>
              </div>

              {/* Equipped Title right below player name */}
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-300">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-black uppercase text-slate-600 shrink-0">Danh hiệu:</span>
                  {profile.equippedTitleId ? (
                    <TitleBadge titleId={profile.equippedTitleId} size="sm" />
                  ) : (
                    <span className="text-[11px] font-bold text-slate-500 italic">Chưa trang bị</span>
                  )}
                </div>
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
                    ★ ĐỔI ({unlockedTitlesCount}/42)
                  </button>
                )}
              </div>
            </div>

            <div className="comic-panel-sm rounded-xl p-3 bg-[#1E2742]">
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">
                Chọn Avatar từ tướng đã mở ({unlockedCharDefs.length})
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
              <span>{saving ? 'ĐANG LƯU...' : savedMsg ? '✓ ĐÃ CẬP NHẬT HỒ SƠ!' : 'LƯU THAY ĐỔI HỒ SƠ'}</span>
            </button>

            <AudioSettingsControl compact />

            {/* Level & Collection Progress */}
            <div className="comic-panel-sm rounded-xl p-3.5 bg-[#1E2742] space-y-2">
              <div className="flex justify-between text-xs font-black">
                <span className="text-[#FFE600] uppercase">CẤP ĐỘ {profile.level} / {ECONOMY.MAX_LEVEL}</span>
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
                  <div className="text-[10px] font-bold text-slate-300 uppercase">TƯỚNG ĐÃ MỞ</div>
                  <div className="font-comic-num text-sm font-bold text-[#00E5FF]">
                    {profile.unlockedChars.length} / {catalog.characters.length}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18]">
                  <div className="text-[10px] font-bold text-slate-300 uppercase">SÀN ĐẤU ĐÃ MỞ</div>
                  <div className="font-comic-num text-sm font-bold text-[#FFE600]">
                    {profile.unlockedArenas.length} / {catalog.arenas.length}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Stats, 8-Field Accuracy & Recent Matches */}
          <div className="md:col-span-7 flex flex-col gap-3.5">
            <div className="grid grid-cols-4 gap-2">
              {[
                { label: 'Tổng trận', val: profile.stats.totalMatches, bar: '#00E5FF' },
                { label: 'Tỷ lệ thắng', val: `${winRate}%`, bar: '#22C55E' },
                { label: 'Chính xác', val: `${accuracy}%`, bar: '#FFE600' },
                { label: 'Combo max', val: `x${profile.stats.maxCombo}`, bar: '#FF2A85' },
              ].map((s) => (
                <div key={s.label} className="comic-panel-sm rounded-xl p-2.5 bg-[#FFFDF5] text-[#0B0E18] text-center relative overflow-hidden">
                  <div className="absolute top-0 left-0 right-0 h-1.5 border-b border-[#0B0E18]" style={{ backgroundColor: s.bar }} />
                  <div className="text-[10px] font-black uppercase text-slate-600 pt-0.5">{s.label}</div>
                  <div className="font-comic-num text-lg font-bold text-[#0B0E18] mt-0.5">{s.val}</div>
                </div>
              ))}
            </div>

            {/* Accuracy by 8 Knowledge Fields */}
            <div className="comic-panel-sm rounded-xl p-3.5 bg-[#1E2742]">
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">
                Tỷ lệ trả lời đúng theo {FIELDS.length} lĩnh vực
              </div>
              <div className="grid grid-cols-2 gap-2">
                {FIELDS.map((f) => {
                  const fs = profile.stats.byField[f.id] || { matches: 0, wins: 0, answered: 0, correct: 0 };
                  const pct = fs.answered ? Math.round((fs.correct / fs.answered) * 100) : 0;
                  return (
                    <div key={f.id} className="px-2.5 py-1.5 rounded-lg bg-[#0E1322] border-2 border-[#0B0E18]">
                      <div className="flex justify-between text-[11px] mb-1">
                        <span className="font-black text-[#FFFDF5] truncate">{f.short}</span>
                        <span className="font-comic-num font-bold" style={{ color: f.accent2 }}>
                          {fs.answered ? `${pct}% (${fs.correct}/${fs.answered})` : 'Chưa đấu'}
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
              <div className="text-xs font-black text-[#FFE600] uppercase mb-2">Lịch sử trận gần đây</div>
              {recentMatches.length === 0 ? (
                <div className="text-xs font-semibold text-slate-300 py-3 text-center">
                  Chưa có trận đấu nào. Hãy vào võ đài ngay!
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
                          {m.won ? 'THẮNG' : 'THUA'}
                        </span>
                        <span className="font-black truncate">vs {m.opponentName}</span>
                        <span className="text-[10px] font-bold uppercase text-slate-600">({m.mode})</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-comic-num text-[11px] font-bold">
                        <span className="text-[#2563EB]">
                          {m.correct}/{m.answered} đúng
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
      </div>
    </div>
  );
};
