import type { Metadata } from "next";
import Image from "next/image";
import { cookies } from "next/headers";
import { languageCookie, translate } from "../../lib/i18n";
import { today } from "../../lib/model";
import { LanguageSwitch } from "../language";
import BookingForm from "./booking-form";

export async function generateMetadata(): Promise<Metadata> {
  const language = (await cookies()).get(languageCookie)?.value === "en" ? "en" : "ar";
  return { title: `${translate(language, "احجز موعدك")} | Aqua Spa` };
}

export default async function BookingPage() {
  const language = (await cookies()).get(languageCookie)?.value === "en" ? "en" : "ar";
  return <div className="public-booking">
    <header className="booking-header">
      <div className="booking-header-inner">
        <Image src="/brand/aqua-spa-logo.jpg" alt="Aqua Spa" width={104} height={88} unoptimized />
        <LanguageSwitch />
      </div>
    </header>
    <main className="booking-layout">
      <div className="booking-intro">
        <h1>{translate(language, "احجز موعدك")}</h1>
        <p>{translate(language, "اختر خدمتك والوقت المناسب لك في أكوا سبا.")}</p>
      </div>
      <BookingForm initialDate={today()} />
    </main>
  </div>;
}
