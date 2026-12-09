"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, Clock3, UserRound } from "lucide-react";
import { dayOffset, dateLabel, onlineBookingDays, timeLabel, type OnlineCatalog, type OnlineConfirmation } from "../../lib/model";
import { useLanguage } from "../language";

class BookingError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new BookingError(data?.error ?? "تعذر إتمام العملية. حاول مرة ثانية.", response.status);
  return data;
}

export default function BookingForm({ initialDate }: { initialDate: string }) {
  const { language, t } = useLanguage();
  const [catalog, setCatalog] = useState<OnlineCatalog>();
  const [catalogError, setCatalogError] = useState("");
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [serviceId, setService] = useState("");
  const [specialistId, setSpecialist] = useState("");
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState("");
  const [times, setTimes] = useState<string[]>();
  const [slotsError, setSlotsError] = useState("");
  const [slotsAttempt, setSlotsAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<OnlineConfirmation>();
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const maxDate = dayOffset(initialDate, onlineBookingDays - 1);
  const service = catalog?.services.find(({ id }) => id === serviceId);
  const specialists = catalog?.specialists.filter((person) => person.serviceIds.includes(serviceId)) ?? [];
  const canLoadTimes = Boolean(serviceId && specialistId && date);
  const number = new Intl.NumberFormat(language === "ar" ? "ar-SA-u-nu-latn" : "en-SA");

  useEffect(() => {
    const controller = new AbortController();
    request<OnlineCatalog>("/api/book", { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setCatalog(result);
    }).catch((failure: Error) => { if (!controller.signal.aborted) setCatalogError(failure.message); });
    return () => controller.abort();
  }, [catalogAttempt]);

  useEffect(() => {
    if (!serviceId || !specialistId || !date) return;
    const controller = new AbortController();
    request<{ times: string[] }>("/api/book?" + new URLSearchParams({ serviceId, specialistId, date }), { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setTimes(result.times);
    }).catch((failure: Error) => { if (!controller.signal.aborted) setSlotsError(failure.message); });
    return () => controller.abort();
  }, [date, serviceId, specialistId, slotsAttempt]);

  useEffect(() => {
    if (confirmation) confirmationHeading.current?.focus();
  }, [confirmation]);

  function clearTimes() {
    setTime("");
    setTimes(undefined);
    setSlotsError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !times?.includes(time)) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const result = await request<OnlineConfirmation>("/api/book", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId, specialistId, date, time, customer: fields.get("customer"), phone: fields.get("phone") }),
      });
      setConfirmation(result);
    } catch (failure) {
      setError(failure instanceof BookingError ? failure.message : "تعذر إتمام العملية. حاول مرة ثانية.");
      if (failure instanceof BookingError && failure.status === 409) {
        clearTimes();
        setSlotsAttempt((attempt) => attempt + 1);
      }
    } finally {
      setBusy(false);
    }
  }

  if (confirmation) return <section className="booking-form panel booking-confirmation">
    <span className="tile-icon mint"><CheckCircle2 size={24} aria-hidden="true" /></span>
    <h2 ref={confirmationHeading} tabIndex={-1}>{t("تم تأكيد موعدك")}</h2>
    <dl className="booking-details">
      <div><dt>{t("الخدمة")}</dt><dd>{confirmation.serviceName}</dd></div>
      <div><dt>{t("الأخصائي")}</dt><dd>{confirmation.specialistName}</dd></div>
      <div><dt>{t("التاريخ")}</dt><dd>{dateLabel(confirmation.date, { year: "numeric" }, language)}</dd></div>
      <div><dt>{t("الوقت")}</dt><dd>{timeLabel(confirmation.time, language)}</dd></div>
      <div><dt>{t("رقم الحجز")}</dt><dd dir="ltr">{confirmation.reference}</dd></div>
    </dl>
    <button type="button" className="secondary" onClick={() => {
      setConfirmation(undefined); setService(""); setSpecialist(""); setDate(initialDate); clearTimes();
    }}>{t("حجز موعد آخر")}</button>
  </section>;

  if (!catalog) return <div className="booking-form panel">
    {catalogError ? <><p role="alert" className="error">{t(catalogError)}</p><button type="button" className="secondary" onClick={() => { setCatalogError(""); setCatalogAttempt((attempt) => attempt + 1); }}>{t("إعادة المحاولة")}</button></> : <p role="status">{t("جاري تحميل الخدمات…")}</p>}
  </div>;

  if (!catalog.services.length) return <div className="booking-form panel"><p role="status">{t("لا توجد خدمات متاحة للحجز الآن.")}</p></div>;

  return <form className="booking-form panel" onSubmit={submit} aria-busy={busy}>
    <fieldset className="booking-fields" disabled={busy}>
      <div className="booking-section-heading"><CalendarDays size={19} aria-hidden="true" /><h2>{t("تفاصيل الموعد")}</h2></div>
      <div className="field-grid booking-inputs">
        <label className="booking-service">{t("الخدمة")}<select required value={serviceId} onChange={(event) => {
          const value = event.target.value;
          setService(value);
          setSpecialist("");
          clearTimes();
          setError("");
        }}>
          <option value="">{t("اختر خدمة")}</option>
          {catalog.services.map(({ id, name, duration, price }) => <option key={id} value={id}>{name} · {number.format(duration)} {t("دقيقة")} · {number.format(price)} {t("ر.س")}</option>)}
        </select></label>
        <label>{t("الأخصائي")}<select required disabled={!service} value={specialistId} onChange={(event) => { setSpecialist(event.target.value); clearTimes(); setError(""); }}>
          <option value="">{t("اختر أخصائيًا")}</option>
          {specialists.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>{t("التاريخ")}<input required type="date" dir="ltr" min={initialDate} max={maxDate} value={date}
          onInput={(event) => { if (event.currentTarget.value === date) return; setDate(event.currentTarget.value); clearTimes(); setError(""); }} /></label>
      </div>
      {service && service.buffer > 0 && <p className="booking-duration">
        <Clock3 size={16} aria-hidden="true" />
        <span>{t("الوقت المطلوب للحجز")} <strong>{number.format(service.duration + service.buffer)} {t("دقيقة")}</strong>
          {" · "}{t("وقت التجهيز")}{" "}{number.format(service.buffer)} {t("دقيقة")}<br />
          {t("تظهر الأوقات التي تتّسع للجلسة ووقت التجهيز.")}
        </span>
      </p>}
      {canLoadTimes && <fieldset className="booking-times">
        <legend>{t("الأوقات المتاحة")}</legend>
        {slotsError ? <div className="booking-slot-error"><p className="error" role="alert">{t(slotsError)}</p><button type="button" className="secondary" onClick={() => { clearTimes(); setSlotsAttempt((attempt) => attempt + 1); }}>{t("إعادة المحاولة")}</button></div> :
          times === undefined ? <p role="status">{t("جاري التحقق من الأوقات…")}</p> : !times.length ? <p role="status">{t("لا توجد أوقات متاحة. اختر تاريخًا أو أخصائيًا آخر.")}</p> :
          <div className="booking-time-grid">{times.map((slot) => <label key={slot}><input type="radio" name="time" value={slot} checked={time === slot} onChange={() => { setTime(slot); setError(""); }} /><span>{timeLabel(slot, language)}</span></label>)}</div>}
      </fieldset>}
      <div className="booking-section-heading booking-contact-heading"><UserRound size={19} aria-hidden="true" /><h2>{t("بيانات التواصل")}</h2></div>
      <div className="field-grid booking-inputs">
        <label>{t("الاسم الكامل")}<input name="customer" autoComplete="name" maxLength={80} required /></label>
        <label>{t("رقم الجوال")}<input name="phone" type="tel" autoComplete="tel" dir="ltr" maxLength={20} required /></label>
      </div>
    </fieldset>
    {error && <p className="error" role="alert">{t(error)}</p>}
    <button className="primary booking-submit" type="submit" disabled={busy || !times?.includes(time)}>
      <Clock3 size={18} aria-hidden="true" />{t(busy ? "جاري تأكيد الحجز…" : "تأكيد الحجز")}
    </button>
  </form>;
}
