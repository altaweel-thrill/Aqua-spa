import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { adminPages, isAdminPage } from "../../../lib/admin-pages";
import { languageCookie, translate } from "../../../lib/i18n";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ section: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { section } = await params;
  if (!isAdminPage(section)) notFound();
  const language = (await cookies()).get(languageCookie)?.value === "en" ? "en" : "ar";
  return { title: `Aqua Spa | ${translate(language, adminPages[section])}` };
}

export default async function Page({ params }: Props) {
  const { section } = await params;
  if (!isAdminPage(section)) notFound();
  return null;
}
