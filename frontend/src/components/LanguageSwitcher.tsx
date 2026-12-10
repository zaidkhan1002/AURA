import React from 'react';
import { Languages } from 'lucide-react';
import { INDIAN_LANGUAGES, IndianLangCode, useI18n } from '../i18n/I18nContext';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useI18n();

  return (
    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200">
      <Languages className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
      {!compact && <span className="hidden md:inline text-slate-400 text-[11px]">भाषा / Lang:</span>}
      <select
        aria-label="Select Indian Language"
        value={lang}
        onChange={(e) => setLang(e.target.value as IndianLangCode)}
        className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer pr-1"
      >
        {INDIAN_LANGUAGES.map((l) => (
          <option key={l.code} value={l.code} className="bg-slate-900 text-white">
            {l.nativeName} ({l.englishName})
          </option>
        ))}
      </select>
    </div>
  );
}
