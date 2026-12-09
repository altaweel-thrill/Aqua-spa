import type { Metadata } from "next";
import { cookies } from "next/headers";
import { direction, languageCookie, translate } from "../lib/i18n";
import { LanguageProvider } from "./language";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const language = (await cookies()).get(languageCookie)?.value === "en" ? "en" : "ar";
  return {
    title: "Aqua Spa | " + translate(language, "لوحة الإدارة"),
    description: translate(language, "إدارة مواعيد وخدمات وأخصائيي Aqua Spa"),
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const language = (await cookies()).get(languageCookie)?.value === "en" ? "en" : "ar";
  return <html lang={language} dir={direction(language)}>
    <body><LanguageProvider language={language}>{children}</LanguageProvider></body>
  </html>;
}
