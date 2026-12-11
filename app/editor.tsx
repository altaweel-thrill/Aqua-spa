"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./language";
import { CalendarPlus, HandHeart, UserRound, X } from "lucide-react";
import { Booking, Color, Dashboard, Service, Specialist, bookingServiceIds, colorLabels, colors, serviceTitle, isBookableService, isBookableSpecialist, providesService, sources, statuses, weekdays } from "../lib/model";

export type EditorState =
  | { type: "booking"; item?: Booking; date: string; time?: string; specialistId?: string }
  | { type: "service"; item?: Service }
  | { type: "specialist"; item?: Specialist };

export default function Editor({ state, data, onClose, onSave }: {
  state: EditorState; data: Dashboard; onClose: () => void;
  onSave: (body: Record<string, unknown>) => Promise<void>;
}) {
  const { language, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [allServices, setAllServices] = useState(state.type === "specialist" && state.item?.allServices === true);
  const [serviceId, setServiceId] = useState(state.type === "booking" ? state.item?.serviceId ?? "" : "");
  const [specialistId, setSpecialistId] = useState(state.type === "booking" ? state.item?.specialistId ?? state.specialistId ?? "" : "");
  const [color, setColor] = useState<Color>(state.type === "service" ? state.item?.color ?? "mint" : "mint");
  const item = state.item;
  const booking = state.type === "booking" ? state.item : undefined;
  const service = state.type === "service" ? state.item : undefined;
  const specialist = state.type === "specialist" ? state.item : undefined;
  const title = t(confirmDelete ? "حذف الأخصائي" : item
    ? { booking: "تعديل موعد", service: "تعديل خدمة", specialist: "تعديل أخصائي" }[state.type]
    : { booking: "إضافة موعد", service: "إضافة خدمة", specialist: "إضافة أخصائي" }[state.type]);
  const Icon = { booking: CalendarPlus, service: HandHeart, specialist: UserRound }[state.type];
  const multiple = booking?.services && booking.services.length > 1 ? booking.services : undefined;
  const requiredServices = multiple && booking ? bookingServiceIds(booking) : serviceId ? [serviceId] : [];
  const available = data.specialists.filter((person) =>
    (person.id === booking?.specialistId && serviceId === booking.serviceId) ||
    (isBookableSpecialist(person) && requiredServices.every((id) => providesService(person, id))));
  const bookingServices = data.services.filter((service) => service.id === booking?.serviceId || isBookableService(service));
  const assignableServices = data.services.filter((service) => !service.archived);

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirmDelete || busy) return;
    const values = new FormData(event.currentTarget);
    const body: Record<string, unknown> = { action: state.type, id: item?.id, ...Object.fromEntries(values) };
    if (state.type === "booking") {
      body.originalDate = booking?.date ?? body.date;
      if (multiple) body.serviceIds = multiple.map(({ id }) => id);
    }
    if (state.type === "service") {
      for (const key of ["duration", "buffer", "price"]) body[key] = Number(values.get(key));
      body.color = color;
      body.active = values.get("active") === "true";
    }
    if (state.type === "specialist") {
      body.days = values.getAll("days").map(Number);
      body.serviceIds = values.getAll("serviceIds");
      body.allServices = allServices;
      body.active = values.get("active") === "true";
    }
    await save(body, "تعذر حفظ التغييرات.");
  }

  async function save(body: Record<string, unknown>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      await onSave(body);
    } catch (error) {
      setError(error instanceof Error ? error.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }} aria-labelledby="editor-title">
      <div className="dialog-head">
        <span className="tile-icon"><Icon size={19} /></span>
        <h2 id="editor-title">{title}</h2>
        <button className="icon-button dialog-close" type="button" aria-label={t("إغلاق")} onClick={onClose} disabled={busy}><X size={19} /></button>
      </div>
      {confirmDelete && specialist ? <>
        <div className="dialog-body">
          <strong>{specialist.name}</strong>
          <p>{t("يمكن استعادة الأخصائي من قسم الأخصائيين المحذوفين. تبقى بياناته ومواعيده محفوظة.")}</p>
          {error && <p className="error" role="alert">{t(error)}</p>}
        </div>
        <div className="dialog-actions">
          <button type="button" className="secondary" autoFocus disabled={busy} onClick={() => { setError(""); setConfirmDelete(false); }}>{t("رجوع")}</button>
          <button type="button" className="danger" disabled={busy} onClick={() => void save({ action: "deleteSpecialist", id: specialist.id }, "تعذر حذف الأخصائي.")}>{t(busy ? "جاري الحذف…" : "تأكيد الحذف")}</button>
        </div>
      </> : null}
      <form hidden={confirmDelete} onSubmit={submit}>
        <div className="dialog-body">
          {state.type === "booking" && <>
            {(!bookingServices.length || !data.specialists.some(isBookableSpecialist)) && <p className="notice">{t("يلزم توفر خدمة نشطة وأخصائي يقدمها لإضافة موعد.")}</p>}
            <div className="field-grid">
              <label>{t("اسم العميل")}<input name="customer" defaultValue={booking?.customer} required maxLength={80} /></label>
              <label>{t("رقم الجوال")}<input name="phone" type="tel" dir="ltr" placeholder="05XXXXXXXX" defaultValue={booking?.phone} maxLength={20} required /></label>
              {multiple ? <label>{t("الخدمات")}<span>{multiple.map((service) => `${serviceTitle(service, language)} (${service.duration} ${t("دقيقة")})`).join(" + ")}</span></label> :
              <label>{t("الخدمة")}<select name="serviceId" value={serviceId} onChange={(event) => {
                const next = event.target.value;
                setServiceId(next);
                if (!data.specialists.some((person) => person.id === specialistId && providesService(person, next) && (isBookableSpecialist(person) || next === booking?.serviceId))) setSpecialistId("");
              }} required>
                <option value="">{t("اختر خدمة")}</option>
                {bookingServices.map((service) => <option key={service.id} value={service.id}>
                  {serviceTitle(service, language)} · {service.duration} {t("دقيقة")}{service.active === false && " · " + t("غير نشطة")}
                </option>)}
              </select></label>}
              <label>{t("الأخصائي")}<select name="specialistId" value={specialistId} onChange={(event) => setSpecialistId(event.target.value)} required>
                <option value="">{t("اختر أخصائيًا")}</option>
                {available.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select></label>
              <label>{t("التاريخ")}<input type="date" name="date" dir="ltr" defaultValue={booking?.date ?? state.date} min="2000-01-01" max="2099-12-31" required /></label>
              <label>{t("الوقت")}<input type="time" name="time" dir="ltr" defaultValue={booking?.time ?? state.time ?? "10:00"} required /></label>
              <label>{t("مصدر الحجز")}<select name="source" defaultValue={booking?.source ?? sources[0]}>{sources.map((source) => <option key={source} value={source}>{t(source)}</option>)}</select></label>
              <label>{t("حالة الحجز")}<select name="status" defaultValue={booking?.status ?? "confirmed"}>{Object.entries(statuses).map(([value, label]) => <option value={value} key={value}>{t(label)}</option>)}</select></label>
            </div>
          </>}
          {state.type === "service" && <>
            <label>{t("اسم الخدمة")}<input name="name" defaultValue={service?.name} required maxLength={80} /></label>
            <label>{t("اسم الخدمة بالإنجليزي")}<input name="nameEn" dir="ltr" defaultValue={service?.nameEn} maxLength={80} /></label>
            <div className="field-grid">
              <label>{t("مدة الجلسة بالدقائق")}<input name="duration" type="number" min={5} max={480} defaultValue={service?.duration === 0 ? "" : service?.duration ?? 60} required /></label>
              <label>{t("التجهيز بعد الجلسة بالدقائق")}<input name="buffer" type="number" min={0} max={120} defaultValue={service?.buffer ?? 10} required /></label>
              <label>{t("السعر بالريال")}<input name="price" type="number" min={0} max={99999} step="0.01" defaultValue={service?.price} required /></label>
              <label>{t("حالة الخدمة")}<select name="active" defaultValue={service?.active === false ? "false" : "true"}>
                <option value="true">{t("نشطة")}</option>
                <option value="false">{t("غير نشطة")}</option>
              </select></label>
            </div>
            <fieldset><legend>{t("لون الخدمة في التقويم")}</legend><div className="swatches">{colors.map((value) =>
              <button key={value} type="button" className={'swatch ' + value} aria-label={t(colorLabels[value])} title={t(colorLabels[value])} aria-pressed={color === value} onClick={() => setColor(value)} />
            )}</div></fieldset>
          </>}
          {state.type === "specialist" && <>
            <label>{t("اسم الأخصائي")}<input name="name" defaultValue={specialist?.name} required maxLength={80} /></label>
            <label>{t("حالة الأخصائي")}<select name="active" defaultValue={specialist?.active === false ? "false" : "true"}>
              <option value="true">{t("نشط")}</option>
              <option value="false">{t("غير نشط")}</option>
            </select></label>
            <div className="field-grid">
              <label>{t("بداية الدوام")}<input type="time" name="start" dir="ltr" defaultValue={specialist?.start ?? "10:00"} required /></label>
              <label>{t("نهاية الدوام")}<input type="time" name="end" dir="ltr" defaultValue={specialist?.end ?? "22:00"} required /></label>
            </div>
            <fieldset><legend>{t("أيام الدوام")}</legend><div className="check-list">{weekdays.map((day, index) =>
              <label key={day}><input type="checkbox" name="days" value={index} defaultChecked={specialist ? specialist.days.includes(index) : true} />{t(day)}</label>
            )}</div></fieldset>
            <fieldset><legend>{t("الخدمات التي يقدمها")}</legend>
              {!assignableServices.length && <p className="notice">{t("أضف خدمة أولًا من صفحة الخدمات.")}</p>}
              <div className="check-list"><label><input type="checkbox" checked={allServices} onChange={(event) => setAllServices(event.target.checked)} />{t("كل الخدمات")}</label></div>
              {!allServices && <div className="check-list">{assignableServices.map((service) =>
                <label key={service.id}><input type="checkbox" name="serviceIds" value={service.id} defaultChecked={specialist?.serviceIds.includes(service.id)} />{serviceTitle(service, language)}{service.duration > 0 ? ` · ${service.duration} ${t("دقيقة")}` : ""}</label>
              )}</div>}
            </fieldset>
          </>}
          {error && <p className="error" role="alert">{t(error)}</p>}
        </div>
        <div className="dialog-actions">
          <button type="submit" className="primary" disabled={busy}>{t(busy ? "جاري الحفظ…" : item ? "حفظ التعديلات" : "حفظ")}</button>
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>{t("إغلاق")}</button>
          {booking && booking.status !== "cancelled" && <button type="button" className="danger" onClick={() => void save({ action: "status", id: booking.id, date: booking.date, status: "cancelled" }, "تعذر تحديث الموعد.")} disabled={busy}>{t("إلغاء الموعد")}</button>}
          {specialist && <button type="button" className="danger" onClick={() => { setError(""); setConfirmDelete(true); }} disabled={busy}>{t("حذف الأخصائي")}</button>}
        </div>
      </form>
    </dialog>
  );
}
