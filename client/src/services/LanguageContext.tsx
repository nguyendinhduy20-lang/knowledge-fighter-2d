import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getFieldTexts, type FieldDef, type FieldId } from '@shared/fields';
import { normalizeLanguage, type Language } from '@shared/i18n';
import {
  getAchievementTierLabel,
  getMissionDescription,
  getMissionName,
  getRarityLabel,
  getTitleBranchLabel,
  getTitleTexts,
  type AchievementTierKey,
  type TitleBranch,
  type TitleDef,
  type TitleRarity,
} from '@shared/missionsConfig';
import type { ArenaDef, Catalog, CharacterDef } from '@shared/types';
import { assetLoader, type CatalogEnMap } from '../engine/AssetLoader';

export const LANGUAGE_STORAGE_KEY = 'kf_lang_v1';

export function getStoredLanguage(): Language {
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return 'vi';
  }
}

interface LanguageContextValue {
  lang: Language;
  isEn: boolean;
  numLocale: string;
  setLang: (next: Language) => void;
  toggleLang: () => void;
  t: (vi: string, en: string) => string;
  fieldText: (fieldOrId: FieldDef | FieldId) => { name: string; short: string; tagline: string };
  localizeCharacter: (c: CharacterDef) => CharacterDef;
  localizeArena: (a: ArenaDef) => ArenaDef;
  localizeCatalog: (cat: Catalog) => Catalog;
  missionName: (id: string, fallbackVi: string) => string;
  missionDesc: (id: string) => string;
  titleText: (title: TitleDef) => { name: string; description: string };
  rarityLabel: (rarity: TitleRarity) => string;
  branchLabel: (branch: TitleBranch) => string;
  tierLabel: (tier: AchievementTierKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => getStoredLanguage());
  const [catalogEn, setCatalogEn] = useState<CatalogEnMap | null>(() => assetLoader.getCatalogEnSync());

  const setLang = useCallback((next: Language) => {
    const clean = normalizeLanguage(next);
    setLangState(clean);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, clean);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'vi' : 'en');
  }, [lang, setLang]);

  // Sync HTML lang attribute & document title immediately on language change
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'en'
        ? 'Knowledge Arena — 2D 1vs1 Quiz Fighting Game'
        : 'Đấu Trường Tri Thức — Game Đối Kháng Kiến Thức 2D';
  }, [lang]);

  // Load English catalog map once when English is selected (or proactively when toggled)
  useEffect(() => {
    if (lang !== 'en' || catalogEn) return;
    let alive = true;
    void assetLoader.loadCatalogEn().then((map) => {
      if (alive) setCatalogEn(map);
    });
    return () => {
      alive = false;
    };
  }, [lang, catalogEn]);

  const t = useCallback((vi: string, en: string) => (lang === 'en' ? en : vi), [lang]);

  const fieldText = useCallback((fieldOrId: FieldDef | FieldId) => getFieldTexts(fieldOrId, lang), [lang]);

  const localizeCharacter = useCallback(
    (c: CharacterDef): CharacterDef => {
      if (lang !== 'en' || !catalogEn) return c;
      const en = catalogEn.characters[c.id];
      if (!en) return c;
      const nextSkills =
        c.skills && en.skills
          ? {
              passive:
                c.skills.passive
                  ? {
                      name: en.skills.passive?.name || c.skills.passive.name,
                      desc: en.skills.passive?.desc || c.skills.passive.desc,
                    }
                  : c.skills.passive,
              tactical:
                c.skills.tactical
                  ? {
                      name: en.skills.tactical?.name || c.skills.tactical.name,
                      desc: en.skills.tactical?.desc || c.skills.tactical.desc,
                    }
                  : c.skills.tactical,
            }
          : c.skills;

      return {
        ...c,
        name: en.name || c.name,
        title: en.title || c.title,
        bio: en.bio || c.bio,
        skill: en.skill || c.skill,
        ultimate: en.ultimate || c.ultimate,
        moveset:
          en.moveset && en.moveset.length === 4
            ? (en.moveset as [string, string, string, string])
            : c.moveset,
        skills: nextSkills,
      };
    },
    [lang, catalogEn],
  );

  const localizeArena = useCallback(
    (a: ArenaDef): ArenaDef => {
      if (lang !== 'en' || !catalogEn) return a;
      const en = catalogEn.arenas[a.id];
      if (!en) return a;
      return {
        ...a,
        name: en.name || a.name,
        desc: en.desc || a.desc,
      };
    },
    [lang, catalogEn],
  );

  const localizeCatalog = useCallback(
    (cat: Catalog): Catalog => {
      if (lang !== 'en' || !catalogEn) return cat;
      return {
        ...cat,
        characters: cat.characters.map(localizeCharacter),
        arenas: cat.arenas.map(localizeArena),
      };
    },
    [lang, catalogEn, localizeCharacter, localizeArena],
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      isEn: lang === 'en',
      numLocale: lang === 'en' ? 'en-US' : 'vi-VN',
      setLang,
      toggleLang,
      t,
      fieldText,
      localizeCharacter,
      localizeArena,
      localizeCatalog,
      missionName: (id, fallbackVi) => getMissionName(id, fallbackVi, lang),
      missionDesc: (id) => getMissionDescription(id, lang),
      titleText: (title) => getTitleTexts(title, lang),
      rarityLabel: (rarity) => getRarityLabel(rarity, lang),
      branchLabel: (branch) => getTitleBranchLabel(branch, lang),
      tierLabel: (tier) => getAchievementTierLabel(tier, lang),
    }),
    [lang, setLang, toggleLang, t, fieldText, localizeCharacter, localizeArena, localizeCatalog],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
