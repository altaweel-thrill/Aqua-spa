"use server";

import { cookies } from "next/headers";
import { languageCookie } from "../lib/i18n";

export async function setLanguage(form: FormData) {
  const language = form.get("language");
  if (language !== "ar" && language !== "en") return;
  (await cookies()).set(languageCookie, language, {
    path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true,
  });
}
