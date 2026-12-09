"use client";

import { createContext, useContext } from "react";
import { Languages } from "lucide-react";
import { translate, type Language } from "../lib/i18n";
import { setLanguage } from "./language-action";

const LanguageContext = createContext<Language>("ar");

export function LanguageProvider({ language, children }: { language: Language; children: React.ReactNode }) {
  return <LanguageContext.Provider value={language}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const language = useContext(LanguageContext);
  return { language, t: (label: string) => translate(language, label) };
}

export function LanguageSwitch() {
  const { language } = useLanguage();
  const next = language === "ar" ? "en" : "ar";
  return <form className="language-switch" action={setLanguage}>
    <input type="hidden" name="language" value={next} />
    <button className="secondary" type="submit">
      <Languages size={16} aria-hidden="true" />
      <span lang={next}>{next === "en" ? "English" : "العربية"}</span>
    </button>
  </form>;
}
