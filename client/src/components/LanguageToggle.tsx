import React from 'react';
import { soundEngine } from '../engine/SoundEngine';
import { useLanguage } from '../services/LanguageContext';

interface LanguageToggleProps {
  compact?: boolean;
  className?: string;
  testId?: string;
}

/**
 * Tactile Neo-Comic VI / EN language toggle pill.
 * Immediately switches all UI text, settings, fighter/arena catalog, missions, titles, and quiz banks.
 */
export const LanguageToggle: React.FC<LanguageToggleProps> = ({
  compact = false,
  className = '',
  testId = 'btn-lang-toggle',
}) => {
  const { lang, setLang, t } = useLanguage();

  if (compact) {
    return (
      <button
        type="button"
        data-testid={testId}
        onClick={() => {
          soundEngine.unlock();
          soundEngine.playClick();
          setLang(lang === 'vi' ? 'en' : 'vi');
        }}
        title={t('Đổi ngôn ngữ sang Tiếng Anh (EN)', 'Switch language to Vietnamese (VI)')}
        className={`comic-btn-sm mobile-topbar-lang h-7 sm:h-9 px-2 sm:px-2.5 rounded-lg flex items-center justify-center gap-1 font-black text-[10px] sm:text-xs uppercase cursor-pointer bg-[#FFFDF5] text-[#0B0E18] hover:bg-[#FFE600] transition-colors shrink-0 ${className}`}
      >
        <span aria-hidden="true">{lang === 'en' ? '🇬🇧' : '🇻🇳'}</span>
        <span>{lang === 'en' ? 'EN' : 'VI'}</span>
      </button>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`inline-flex items-center p-0.5 rounded-xl bg-[#0B0E18] border-[2.5px] border-[#0B0E18] shadow-[3px_3px_0_#0B0E18] ${className}`}
      role="group"
      aria-label={t('Chọn ngôn ngữ', 'Select Language')}
    >
      <button
        type="button"
        data-testid="btn-lang-vi"
        onClick={() => {
          soundEngine.unlock();
          soundEngine.playClick();
          setLang('vi');
        }}
        className={`px-2.5 sm:px-3 py-1 rounded-lg font-black text-[10px] sm:text-xs uppercase cursor-pointer transition-all ${
          lang === 'vi'
            ? 'bg-[#FFE600] text-[#0B0E18] shadow-[1px_1px_0_#0B0E18]'
            : 'bg-transparent text-slate-300 hover:text-white'
        }`}
      >
        🇻🇳 Tiếng Việt
      </button>
      <button
        type="button"
        data-testid="btn-lang-en"
        onClick={() => {
          soundEngine.unlock();
          soundEngine.playClick();
          setLang('en');
        }}
        className={`px-2.5 sm:px-3 py-1 rounded-lg font-black text-[10px] sm:text-xs uppercase cursor-pointer transition-all ${
          lang === 'en'
            ? 'bg-[#00E5FF] text-[#0B0E18] shadow-[1px_1px_0_#0B0E18]'
            : 'bg-transparent text-slate-300 hover:text-white'
        }`}
      >
        🇬🇧 English
      </button>
    </div>
  );
};
