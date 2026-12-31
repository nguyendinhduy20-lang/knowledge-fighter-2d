import React, { useEffect } from 'react';
import type { Difficulty, PublicQuestion } from '@shared/types';
import { COMBAT_CONFIG } from '@shared/combat';
import { useLanguage } from '../services/LanguageContext';

interface QuizOverlayProps {
  question: PublicQuestion | null;
  fieldName: string;
  accentColor: string;
  timeRemainingMs: number;
  timeLimitMs: number;
  selectedIndex: number | null;
  correctIndex: number | null;
  /** true -> slide cleanly off bottom so grounded fighters & VFX showcase unobstructed */
  showcaseMode: boolean;
  explanation?: string;
  onAnswer: (idx: number) => void;
}

const LETTERS = ['A', 'B', 'C', 'D'] as const;

const DIFF_META: Record<Difficulty, { labelVi: string; labelEn: string; bg: string; text: string }> = {
  easy: { labelVi: 'DỄ • ĐÁNH NHANH', labelEn: 'EASY • QUICK STRIKE', bg: '#22C55E', text: '#0B0E18' },
  medium: { labelVi: 'VỪA • CHIÊU THỨC', labelEn: 'MEDIUM • SKILL', bg: '#FFE600', text: '#0B0E18' },
  hard: { labelVi: 'KHÓ • TRỌNG KÍCH', labelEn: 'HARD • HEAVY HIT', bg: '#FF2A85', text: '#FFFFFF' },
};

export const QuizOverlay: React.FC<QuizOverlayProps> = ({
  question,
  fieldName,
  accentColor,
  timeRemainingMs,
  timeLimitMs,
  selectedIndex,
  correctIndex,
  showcaseMode,
  explanation,
  onAnswer,
}) => {
  const { isEn, t } = useLanguage();

  // Keyboard shortcuts: A/B/C/D and 1/2/3/4
  useEffect(() => {
    if (!question || showcaseMode || selectedIndex !== null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === '1') onAnswer(0);
      else if (k === 'b' || k === '2') onAnswer(1);
      else if (k === 'c' || k === '3') onAnswer(2);
      else if (k === 'd' || k === '4') onAnswer(3);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [question, showcaseMode, selectedIndex, onAnswer]);

  if (!question) return null;

  const ratioLeft = Math.max(0, Math.min(1, timeRemainingMs / Math.max(1, timeLimitMs)));
  const elapsedRatio = 1 - ratioLeft;
  const inPerfectZone = elapsedRatio < COMBAT_CONFIG.PERFECT_RATIO;
  const secLeft = (timeRemainingMs / 1000).toFixed(1);
  const diff = DIFF_META[question.difficulty] || DIFF_META.medium;

  return (
    <div
      className={`mobile-quiz-wrap absolute left-1/2 bottom-[2%] lg:bottom-[4.2%] z-30 w-[min(92%,1460px)] lg:w-[min(68%,1460px)] ${
        showcaseMode ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
      style={{
        opacity: showcaseMode ? 0 : 1,
        transform: showcaseMode ? 'translate(-50%, 118%) scale(0.95)' : 'translate(-50%, 0%) scale(1)',
        transition: 'transform 220ms cubic-bezier(0.22, 1.35, 0.36, 1), opacity 180ms ease-out',
      }}
    >
      {/* Top Comic Meta Stickers */}
      <div className="flex items-end justify-between gap-1.5 sm:gap-2 mb-1 sm:mb-1.5 px-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="px-2 sm:px-3 py-0.5 border-[2.5px] sm:border-[3px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] sm:shadow-[3px_3px_0_#0B0E18] comic-skew text-[clamp(9px,0.88vw,12.5px)] font-black text-white uppercase truncate max-w-[180px] sm:max-w-[260px]"
            style={{ backgroundColor: accentColor }}
          >
            <span>{fieldName}</span>
          </span>
          {question.subject_name && (
            <span className="mobile-hide-short px-2.5 py-0.5 bg-[#FFFDF5] border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] text-[clamp(9.5px,0.8vw,11.5px)] font-black text-[#0B0E18] truncate max-w-[240px] hidden sm:inline">
              {question.subject_name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {inPerfectZone && selectedIndex === null && !showcaseMode && (
            <span className="px-2 sm:px-2.5 py-0.5 bg-[#00E5FF] border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[#0B0E18] text-[clamp(8.5px,0.8vw,12px)] font-black tracking-wide animate-pulse">
              <span>⚡ PERFECT ×1.5</span>
            </span>
          )}
          <span className="px-2 sm:px-2.5 py-0.5 bg-[#0B0E18] border-[2px] sm:border-[2.5px] border-[#FFE600] shadow-[2px_2px_0_#0B0E18] font-comic-num text-[clamp(10px,0.92vw,13.5px)] font-bold text-[#FFE600]">
            ⏱ {secLeft}s
          </span>
          <span
            className="px-2 sm:px-3 py-0.5 border-[2px] sm:border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] comic-skew text-[clamp(8.5px,0.8vw,11.5px)] font-black tracking-wide uppercase"
            style={{ backgroundColor: diff.bg, color: diff.text }}
          >
            <span>{isEn ? diff.labelEn : diff.labelVi}</span>
          </span>
        </div>
      </div>

      {/* Main Neo-Comic Pop Paper Cream (#FFFDF5) Quiz Card */}
      <div className="comic-cream-card relative rounded-xl sm:rounded-2xl overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none comic-halftone-dark opacity-35"
          style={{
            WebkitMaskImage: 'linear-gradient(180deg, transparent 55%, #000 100%)',
            maskImage: 'linear-gradient(180deg, transparent 55%, #000 100%)',
          }}
        />

        <div className="relative h-2 sm:h-3 w-full bg-[#0B0E18] border-b-[2px] sm:border-b-[3px] border-[#0B0E18] overflow-hidden">
          <div
            className="absolute top-0 bottom-0 w-1 bg-[#FFFDF5] z-10"
            style={{ left: `${(1 - COMBAT_CONFIG.PERFECT_RATIO) * 100}%` }}
          />
          <div
            className="h-full transition-[width] duration-75 linear"
            style={{
              width: `${ratioLeft * 100}%`,
              backgroundColor: inPerfectZone ? '#00E5FF' : ratioLeft < 0.25 ? '#FF3B30' : '#FFE600',
            }}
          />
        </div>

        <div className="relative z-10 px-3 sm:px-6 pt-[clamp(5px,1.3vh,12px)] pb-[clamp(4px,1vh,10px)] text-center">
          <p className="text-[clamp(11.5px,min(1.58vw,3.1vh),24px)] font-bold text-[#0B0E18] leading-[1.24] sm:leading-[1.35] line-clamp-2 sm:line-clamp-3">
            {question.question}
          </p>
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-x-2 sm:gap-x-3.5 gap-y-1.5 sm:gap-y-2.5 px-2.5 sm:px-5 pb-[clamp(6px,1.4vh,16px)] pt-0.5">
          {question.options.map((opt, idx) => {
            const isSelected = selectedIndex === idx;
            const isCorrect = correctIndex !== null && idx === correctIndex;
            const isWrong = correctIndex !== null && isSelected && idx !== correctIndex;

            let btnColors = 'bg-[#FFFFFF] hover:bg-[#FFF6B8] text-[#0B0E18]';
            let animClass = '';
            let inlineStyle: React.CSSProperties | undefined;
            if (isCorrect) {
              btnColors = 'bg-[#22C55E] text-[#0B0E18]';
              inlineStyle = { backgroundColor: '#22C55E', color: '#0B0E18' };
            } else if (isWrong) {
              btnColors = 'bg-[#FF3B30] text-white';
              animClass = 'anim-quiz-wrong';
              inlineStyle = { backgroundColor: '#FF3B30', color: '#FFFFFF' };
            } else if (isSelected) {
              btnColors = 'bg-[#00E5FF] text-[#0B0E18]';
              inlineStyle = { backgroundColor: '#00E5FF', color: '#0B0E18' };
            }

            return (
              <button
                key={idx}
                disabled={selectedIndex !== null || showcaseMode}
                onClick={() => onAnswer(idx)}
                data-testid={`answer-btn-${idx}`}
                className={`mobile-quiz-answer comic-btn group relative flex items-center gap-2 sm:gap-3 px-2 sm:px-3.5 py-[clamp(4px,1vh,10px)] min-h-[38px] sm:min-h-[46px] rounded-xl text-left cursor-pointer disabled:cursor-default ${btnColors} ${animClass}`}
                style={inlineStyle}
              >
                <span
                  className={`w-[clamp(20px,min(2.3vw,5.2vh),36px)] h-[clamp(20px,min(2.3vw,5.2vh),36px)] rounded-md border-2 border-[#0B0E18] flex items-center justify-center font-comic-title text-[clamp(10.5px,min(1.2vw,2.7vh),18px)] leading-none shrink-0 ${
                    isWrong ? 'bg-[#FFFDF5] text-[#FF3B30]' : 'bg-[#0B0E18] text-[#FFFDF5]'
                  }`}
                >
                  {LETTERS[idx]}
                </span>

                <span className="text-[clamp(10px,min(1.15vw,2.5vh),18px)] font-semibold leading-[1.2] sm:leading-[1.32] line-clamp-3 flex-1">
                  {opt}
                </span>

                {isCorrect && (
                  <span className="anim-quiz-stamp absolute -top-2.5 right-2 px-2 py-0.5 bg-[#FFE600] border-[2.5px] border-[#0B0E18] shadow-[2px_2px_0_#0B0E18] font-comic-title text-[10px] text-[#0B0E18] uppercase">
                    ✓ {t('ĐÚNG!', 'CORRECT!')}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {explanation && correctIndex !== null && !showcaseMode && (
          <div className="relative z-10 px-4 sm:px-5 pb-2 pt-1 text-center text-[11px] sm:text-xs font-semibold text-[#0B0E18] bg-[#FFE600]/45 border-t-[2.5px] border-[#0B0E18] truncate">
            💡 {explanation}
          </div>
        )}
      </div>
    </div>
  );
};
