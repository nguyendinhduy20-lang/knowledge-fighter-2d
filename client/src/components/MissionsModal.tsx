import React from 'react';
import { getMetricValue, MISSIONS } from '@shared/economy';
import { useProfile } from '../services/ProfileContext';
import { soundEngine } from '../engine/SoundEngine';

export const MissionsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { profile } = useProfile();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0E18]/82 p-2 sm:p-4">
      <div className="relative comic-panel-lg rounded-xl sm:rounded-2xl w-[min(94%,1240px)] max-h-[92dvh] flex flex-col overflow-hidden bg-[#151B2E]">
        <img
          src="/assets/ui_pack/bg/bg_missions_board.webp"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-18 pointer-events-none"
        />

        {/* Comic Header */}
        <div className="relative z-10 flex items-center justify-between px-3.5 sm:px-5 py-2 sm:py-3.5 bg-[#FFE600] border-b-[3px] sm:border-b-[4px] border-[#0B0E18] shrink-0">
          <div>
            <h2 className="font-comic-title text-sm sm:text-xl text-[#0B0E18] uppercase leading-tight">
              ★ BẢNG NHIỆM VỤ &amp; THÀNH TỰU
            </h2>
            <p className="mobile-hide-short text-xs font-bold text-[#0B0E18]/80">
              Hoàn thành nhiệm vụ để nhận thưởng tự động EXP &amp; Know Coin mở khóa Tướng và Sàn đấu mới.
            </p>
          </div>
          <button
            onClick={() => {
              soundEngine.playBack();
              onClose();
            }}
            className="comic-btn-sm w-9 h-9 rounded-lg bg-[#FFFDF5] text-[#0B0E18] font-black text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="relative z-10 p-4 sm:p-5 overflow-y-auto custom-scroll space-y-2.5 comic-halftone">
          {MISSIONS.map((m) => {
            const ms = profile.missions[m.id] || { progress: 0, claimed: false };
            const cur = Math.min(m.target, Math.max(ms.progress, getMetricValue(profile, m.metric)));
            const pct = Math.min(100, Math.round((cur / m.target) * 100));
            return (
              <div
                key={m.id}
                className={`comic-panel-sm rounded-xl p-3.5 flex items-center justify-between gap-4 ${
                  ms.claimed ? 'bg-[#DCFCE7] text-[#0B0E18]' : 'bg-[#FFFDF5] text-[#0B0E18]'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded border-2 border-[#0B0E18] text-[9.5px] font-black uppercase ${
                        m.category === 'daily'
                          ? 'bg-[#00E5FF] text-[#0B0E18]'
                          : 'bg-[#FF2A85] text-white'
                      }`}
                    >
                      {m.category === 'daily' ? 'HẰNG NGÀY' : 'THÀNH TỰU'}
                    </span>
                    <span className="text-sm font-black text-[#0B0E18] truncate">{m.title}</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-700 mt-0.5">{m.desc}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex-1 h-2.5 rounded-sm bg-[#0B0E18] p-[1.5px] overflow-hidden comic-skew">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: ms.claimed ? '#22C55E' : '#FFE600',
                        }}
                      />
                    </div>
                    <span className="font-comic-num text-xs font-bold text-[#0B0E18]">
                      {cur}/{m.target}
                    </span>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  {ms.claimed ? (
                    <span className="inline-block px-3 py-1.5 rounded-lg bg-[#22C55E] border-[3px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] font-comic-title text-xs text-[#0B0E18] -rotate-3">
                      ✓ ĐÃ NHẬN
                    </span>
                  ) : (
                    <div className="flex flex-col items-end gap-1">
                      <span className="px-2.5 py-0.5 rounded bg-[#FFE600] border-2 border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-num text-xs font-bold text-[#0B0E18]">
                        +{m.kcReward} KC
                      </span>
                      <span className="font-comic-num text-[11px] font-bold text-[#2563EB]">
                        +{m.expReward} EXP
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
