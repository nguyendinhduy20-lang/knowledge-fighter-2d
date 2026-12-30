export type Language = 'vi' | 'en';

export const DEFAULT_LANGUAGE: Language = 'vi';

export function isLanguage(v: unknown): v is Language {
  return v === 'vi' || v === 'en';
}

export function normalizeLanguage(v: unknown): Language {
  return v === 'en' ? 'en' : 'vi';
}

export function pickLang<T>(lang: Language, vi: T, en: T): T {
  return lang === 'en' ? en : vi;
}
