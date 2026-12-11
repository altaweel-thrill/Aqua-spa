"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation";
import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth, onIdTokenChanged, signInWithEmailAndPassword, signOut, User } from "firebase/auth";
import {
  ArrowRight, ArrowUpLeft, ChartNoAxesColumnIncreasing, CalendarDays, CalendarCheck, CalendarClock, CheckCircle2, ChevronLeft, ChevronRight,
  CircleAlert, ClipboardList, Eye, EyeOff, HandHeart, LayoutGrid, List, LoaderCircle, LockKeyhole, LogOut, Mail, Menu, Plus, Search, SlidersHorizontal,
  RotateCcw, Timer, UserRound, UsersRound, X,
} from "lucide-react";
import Editor, { EditorState } from "./editor";
import Statistics from "./statistics";
import { LanguageSwitch, useLanguage } from "./language";
import { adminPages, isAdminPage, type AdminPage } from "../lib/admin-pages";
import type { Language } from "../lib/i18n";
import {
  Booking, Dashboard as DashboardData, clock, dateLabel, dayMinutes, dayOffset, isBookableService, isBookableSpecialist, isCalendarDate, minutes,
  occupies, serviceTitle, shiftWindows, statuses, timeLabel, today, weekdays,
} from "../lib/model";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const staffAuth = () => firebaseConfig.apiKey
  ? getAuth(getApps().length ? getApp() : initializeApp(firebaseConfig))
  : null;

const tabs = [
  { key: "calendar", icon: CalendarDays },
  { key: "bookings", icon: ClipboardList },
  { key: "specialists", icon: UsersRound },
  { key: "services", icon: HandHeart },
  { key: "statistics", icon: ChartNoAxesColumnIncreasing },
] as const;
const copy: Record<AdminPage, { heading: string; description: string; add?: string }> = {
  calendar: { heading: "تقويم المواعيد", description: "تابع جدول الأخصائيين وأدر مواعيد المركز من مكان واحد.", add: "موعد جديد" },
  bookings: { heading: "الحجوزات", description: "اطّلع على مواعيد اليوم وابحث باسم العميل أو رقم جواله.", add: "موعد جديد" },
  specialists: { heading: "الأخصائيون", description: "أدر فريق المركز وحدد أوقات الدوام والخدمات لكل أخصائي.", add: "أخصائي جديد" },
  services: { heading: "الخدمات", description: "أدر قائمة الخدمات والأسعار ومدد الجلسات.", add: "خدمة جديدة" },
  statistics: { heading: "الإحصائيات", description: "تابع أداء الحجوزات والخدمات والأخصائيين خلال الفترة التي تختارها." },
};

const numberLabel = new Intl.NumberFormat("en-SA");
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join(" ");

export default function AdminDashboard({ initialDate, requiresAuth }: { initialDate: string; requiresAuth: boolean }) {
  const section = useSelectedLayoutSegment();
  if (!section || !isAdminPage(section)) return null;
  return <Dashboard initialDate={initialDate} requiresAuth={requiresAuth} tab={section} />;
}

function Dashboard({ initialDate, tab, requiresAuth }: { initialDate: string; tab: AdminPage; requiresAuth: boolean }) {
  const { language, t } = useLanguage();
  const params = useSearchParams();
  const requestedDate = params.get("date");
  const date = isCalendarDate(requestedDate) ? requestedDate : initialDate;
  const [view, setView] = useState<"grid" | "list">("grid");
  const [data, setData] = useState<DashboardData>();
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const [previousTab, setPreviousTab] = useState(tab);
  const manager = data?.role === "manager";

  if (previousTab !== tab) {
    setPreviousTab(tab);
    setView("grid");
    setFilter("all");
    setQuery("");
    setEditor(null);
    setMobileNav(false);
    setToast("");
  }

  useEffect(() => {
    const auth = requiresAuth ? staffAuth() : null;
    if (!auth) { setUser(null); return; }
    return onIdTokenChanged(auth, (nextUser) => {
      if (!nextUser) {
        setData(undefined);
        setError("");
      }
      setUser(nextUser);
    });
  }, [requiresAuth]);

  const request = useCallback(async (url: string, options?: RequestInit) => {
    const headers = new Headers(options?.headers);
    if (user) headers.set("Authorization", "Bearer " + await user.getIdToken());
    const response = await fetch(url, { ...options, headers, cache: "no-store" });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? "تعذر الاتصال بالخادم.");
    return body;
  }, [user]);

  useEffect(() => {
    if (user === undefined || (requiresAuth && user === null)) return;
    let active = true;
    setLoading(true);
    setError("");
    request("/api/admin?date=" + date).then((body) => {
      if (active) setData(body);
    }).catch((failure: Error) => {
      if (active) { setError(failure.message); setData(undefined); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [date, request, requiresAuth, user]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  const bookings = (data?.bookings ?? []).filter((item) => item.date === date);
  const carriedBookings = (data?.carriedBookings ?? []).filter((item) => item.date === dayOffset(date, -1));
  const allSpecialists = data?.specialists ?? [];
  const team = allSpecialists.filter((person) => !person.deleted);
  const bookingSpecialists = new Set([...bookings, ...carriedBookings].map((booking) => booking.specialistId));
  const scheduleSpecialists = allSpecialists.filter((person) => isBookableSpecialist(person) || bookingSpecialists.has(person.id));
  const selectedSpecialist = scheduleSpecialists.some((person) => person.id === filter) ? filter : "all";
  const visibleBookings = bookings.filter((item) => (selectedSpecialist === "all" || selectedSpecialist === item.specialistId)
    && (!query.trim() || item.customer.toLowerCase().includes(query.trim().toLowerCase()) || item.phone.includes(query.trim())));
  const specialists = scheduleSpecialists.filter((person) => selectedSpecialist === "all" || selectedSpecialist === person.id);
  const working = team.filter((person) => isBookableSpecialist(person) && shiftWindows(person, date).length).length;
  const stats = [
    { label: "إجمالي المواعيد", value: bookings.length, icon: CalendarDays, color: "mint" },
    { label: "المواعيد المؤكدة", value: bookings.filter((booking) => booking.status === "confirmed").length, icon: CalendarCheck, color: "lilac" },
    { label: "الجلسات المكتملة", value: bookings.filter((booking) => booking.status === "completed").length, icon: CheckCircle2, color: "sand" },
    { label: "الأخصائيون على الدوام", value: working, icon: UsersRound, color: "blue" },
  ];

  function hrefFor(page: AdminPage, selectedDate = date) {
    return "/" + page + (selectedDate === initialDate ? "" : "?date=" + selectedDate);
  }

  function setDate(selectedDate: string) {
    if (isCalendarDate(selectedDate)) window.history.replaceState(null, "", hrefFor(tab, selectedDate));
  }

  function add() {
    if (tab === "services") setEditor({ type: "service" });
    else if (tab === "specialists") setEditor({ type: "specialist" });
    else setEditor({ type: "booking", date });
  }

  async function save(body: Record<string, unknown>) {
    await request("/api/admin", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    setEditor(null);
    const messages = { deleteSpecialist: "تم حذف الأخصائي", restoreSpecialist: "تمت استعادة الأخصائي" };
    const { action } = body;
    setToast(action === "deleteSpecialist" || action === "restoreSpecialist" ? messages[action] : "تم الحفظ بنجاح");
    const destination = typeof body.date === "string" ? body.date : date;
    if (destination !== date) {
      setDate(destination);
    } else {
      try { setData(await request("/api/admin?date=" + date)); }
      catch { setToast("تم الحفظ. تعذر تحديث العرض، أعد تحميل الصفحة."); }
    }
  }

  const currentServices = (data?.services ?? []).filter((service) => !service.archived);
  const editBooking = (item: Booking) => setEditor({ type: "booking", item, date });
  const calendarTab = tab === "calendar";
  const scheduleTab = calendarTab || tab === "bookings";
  const restricted = data?.role === "reception" && !scheduleTab;
  const addLabel = copy[tab].add;

  if (requiresAuth && user === null) return <Login />;
  if (error && !data) return <main className="login-screen"><div className="login-card"><Brand /><LanguageSwitch /><p className="error" role="alert">{t(error)}</p>
    {user ? <button className="secondary" onClick={() => { const auth = staffAuth(); if (auth) void signOut(auth); }}>{t("تسجيل الخروج")}</button>
      : <button className="secondary" onClick={() => location.reload()}>{t("إعادة المحاولة")}</button>}</div></main>;
  if (requiresAuth && !data) return <main className="login-screen"><div className="login-card">
    <Brand /><p role="status">{t("جاري التحقق من الجلسة…")}</p>
  </div></main>;

  return (
    <div className="app-shell">
      {mobileNav && <button className="nav-overlay" onClick={() => setMobileNav(false)} aria-label={t("إغلاق القائمة")} />}
      <aside className={'sidebar ' + (mobileNav ? "open" : "")}>
        <Brand />
        <nav aria-label={t("القائمة الرئيسية")}>
          {tabs.filter(({ key }) => data?.role !== "reception" || key === "calendar" || key === "bookings").map(({ key, icon: Icon }) =>
            <Link key={key} href={hrefFor(key)} onNavigate={() => setMobileNav(false)} className={tab === key ? "active" : ""} aria-current={tab === key ? "page" : undefined}>
              <Icon size={19} strokeWidth={1.8} />{t(adminPages[key])}{tab === key && <span className="nav-dot" />}
            </Link>
          )}
        </nav>
        <div className="sidebar-profile">
          <span className="profile-avatar"><UserRound size={18} /></span>
          <div><strong>{t(data?.role === "reception" ? "الاستقبال" : "إدارة المركز")}</strong><span>{t(data?.mode === "demo" ? "وضع تجريبي" : "لوحة الإدارة")}</span></div>
          {user && <button aria-label={t("تسجيل الخروج")} title={t("تسجيل الخروج")} onClick={() => { const auth = staffAuth(); if (auth) void signOut(auth); }}><LogOut size={17} /></button>}
        </div>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><button className="icon-button mobile-toggle" onClick={() => setMobileNav(!mobileNav)} aria-label={t("فتح القائمة")}><Menu size={20} /></button>
            <span>{t("لوحة الإدارة")}</span><ChevronLeft className="directional" size={14} /><strong>{t(adminPages[tab])}</strong>
          </div>
          <div className="top-actions"><span className="top-date"><CalendarDays size={16} />{dateLabel(initialDate, undefined, language)}</span><LanguageSwitch /></div>
        </header>
        <main>
          <div className="page-heading">
            <div><h1>{t(copy[tab].heading)}</h1><p>{t(copy[tab].description)}</p></div>
            {addLabel && (scheduleTab || manager) && <button className="primary" onClick={add} disabled={!data}><Plus size={19} />{t(addLabel)}</button>}
          </div>

          {tab === "statistics" && manager && <Statistics initialDate={initialDate} request={request} />}

          {calendarTab && <div className="stats">{stats.map(({ label, value, icon: Icon, color }) =>
            <div className="stat" key={label}>
              <span className={'tile-icon ' + color}><Icon size={19} strokeWidth={1.8} /></span>
              <div><span>{t(label)}</span><strong>{loading ? "—" : numberLabel.format(value)}</strong></div>
            </div>
          )}</div>}

          {scheduleTab && <section className="panel" aria-label={t(calendarTab ? "جدول المواعيد" : "قائمة الحجوزات")} aria-busy={loading}>
            <div className="panel-top">
              <div className="calendar-title"><div className="tile-icon calendar-icon"><CalendarClock size={20} /></div>
                <div><h2>{t(calendarTab ? "جدول المواعيد" : "قائمة الحجوزات")}</h2><p>{dateLabel(date, { year: "numeric" }, language)}</p></div>
              </div>
              {calendarTab && <div className="view-switch" aria-label={t("طريقة العرض")}>
                <button className={view === "grid" ? "selected" : ""} onClick={() => setView("grid")} aria-pressed={view === "grid"}><LayoutGrid size={15} />{t("تقويم")}</button>
                <button className={view === "list" ? "selected" : ""} onClick={() => setView("list")} aria-pressed={view === "list"}><List size={17} />{t("قائمة")}</button>
              </div>}
            </div>
            <div className="calendar-toolbar">
              <div className="date-controls">
                <button className="icon-button" aria-label={t("اليوم السابق")} title={t("اليوم السابق")} onClick={() => setDate(dayOffset(date, -1))} disabled={date <= "2000-01-01"}><ChevronRight className="directional" size={18} /></button>
                <button className="secondary today-button" onClick={() => setDate(today())}>{t("اليوم")}</button>
                <button className="icon-button" aria-label={t("اليوم التالي")} title={t("اليوم التالي")} onClick={() => setDate(dayOffset(date, 1))} disabled={date >= "2099-12-31"}><ChevronLeft className="directional" size={18} /></button>
                <input className="date-input" aria-label={t("اختر التاريخ")} type="date" dir="ltr" value={date} min="2000-01-01" max="2099-12-31" onChange={(event) => {
                  const value = event.target.value;
                  if (event.target.validity.valid) setDate(value);
                }} />
              </div>
              <div className="filters">
                {(!calendarTab || view === "list") && <label className="filter-control"><Search size={15} /><input aria-label={t("البحث في الحجوزات")} placeholder={t("اسم العميل أو الجوال")} value={query} onChange={(event) => setQuery(event.target.value)} /></label>}
                <label className="filter-control"><SlidersHorizontal size={15} /><select aria-label={t("تصفية حسب الأخصائي")} value={selectedSpecialist} onChange={(event) => setFilter(event.target.value)}>
                  <option value="all">{t("كل الأخصائيين")}</option>
                  {scheduleSpecialists.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}
                </select></label>
              </div>
            </div>
            {!data && loading ? <Empty icon={CalendarClock} title={t("جاري تحميل المواعيد…")} /> :
              calendarTab && view === "grid" ? <Timeline date={date} specialists={specialists} bookings={[...visibleBookings, ...carriedBookings]} edit={editBooking}
                add={(specialistId, time) => setEditor({ type: "booking", date, specialistId, time })} /> :
                <BookingList bookings={visibleBookings} specialists={allSpecialists} edit={editBooking} />}
            {calendarTab && view === "grid" && <div className="legend">
              {currentServices.filter(isBookableService).map((service) => <span key={service.id}><i className={service.color} />{serviceTitle(service, language)}</span>)}
            </div>}
          </section>}

          {restricted && <p className="notice" role="status">{t("هذه الصفحة تتطلب صلاحية المدير.")}</p>}

          {tab === "services" && manager && <>
            {currentServices.some(({ duration }) => duration === 0) && <p className="menu-help">{t("حدد المدة للخدمات التي لا تذكر مدتها القائمة، ثم اربط الخدمات بالأخصائيين لإتاحتها للحجز.")}</p>}
            <section className="catalog">
            {currentServices.length ? currentServices.map((service) => <article className="catalog-card" key={service.id}>
              <div className="catalog-head">
                <span className={'tile-icon ' + service.color}><HandHeart size={20} aria-hidden="true" /></span>
                <span className={'status service-status' + (service.active === false ? '' : ' confirmed')}>
                  {t(service.active === false ? "غير نشطة" : "نشطة")}
                </span>
                <button className="icon-button" aria-label={t("تعديل") + " " + service.name} onClick={() => setEditor({ type: "service", item: service })}><ArrowUpLeft className="directional" size={18} /></button>
              </div>
              <h2>{serviceTitle(service, language)}</h2>
              <p><Timer size={16} />{service.duration > 0 ? `${service.duration} ${t("دقيقة")}${service.buffer > 0 ? " · " + service.buffer + " " + t("دقائق تجهيز") : ""}` : t("المدة غير محددة")}</p>
              <strong>{numberLabel.format(service.price)} {t("ر.س")}</strong>
            </article>) : <Empty icon={HandHeart} title={t("ما فيه خدمات مضافة")} />}
            </section>
          </>}

          {tab === "specialists" && manager && <section className="catalog">
            {team.length ? team.map((person) => <article className="catalog-card" key={person.id}>
              <div className="catalog-head"><span className="tile-icon mint">{initials(person.name)}</span>
                <span className={'status' + (person.active === false ? '' : ' confirmed')}>{t(person.active === false ? "غير نشط" : "نشط")}</span>
                <button className="icon-button" aria-label={t("تعديل") + " " + person.name} onClick={() => setEditor({ type: "specialist", item: person })}><ArrowUpLeft className="directional" size={18} /></button>
              </div>
              <h2>{person.name}</h2>
              <p><Timer size={16} />{timeLabel(person.start, language)} {t("إلى")} {timeLabel(person.end, language)}{person.end < person.start && ` (${t("اليوم التالي")})`}</p>
              <div className="tags">{person.days.length === 7 ? <span>{t("كل الأيام")}</span> : person.days.map((day) => <span key={day}>{t(weekdays[day])}</span>)}</div>
              <div className="tags">{person.allServices ? <span>{t("كل الخدمات")}</span> : currentServices.filter(({ id }) => person.serviceIds.includes(id)).map((service) => <span className={service.color} key={service.id}>{serviceTitle(service, language)}</span>)}</div>
            </article>) : <Empty icon={UsersRound} title={t("ما فيه أخصائيون مضافون")} />}
          </section>}
          {tab === "specialists" && manager && <SpecialistArchive specialists={allSpecialists.filter((person) => person.deleted)}
            onRestore={(id) => save({ action: "restoreSpecialist", id })} />}
        </main>
      </div>
      {editor && data && <Editor state={editor} data={data} onClose={() => setEditor(null)} onSave={save} />}
      {toast && <div className="toast" role="status"><CheckCircle2 size={19} />{t(toast)}<button aria-label={t("إخفاء الإشعار")} onClick={() => setToast("")}><X size={16} /></button></div>}
    </div>
  );
}

function SpecialistArchive({ specialists, onRestore }: {
  specialists: DashboardData["specialists"]; onRestore: (id: string) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [restoring, setRestoring] = useState<string>();
  const [error, setError] = useState("");

  async function restore(id: string) {
    setRestoring(id);
    setError("");
    try {
      await onRestore(id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "تعذرت استعادة الأخصائي.");
    } finally {
      setRestoring(undefined);
    }
  }

  return <details className="specialist-archive">
    <summary>{t("الأخصائيون المحذوفون")} <span className="status">{specialists.length}</span></summary>
    {specialists.length ? <ul>
      {specialists.map((person) => <li key={person.id}>
        <span className="archive-person"><strong>{person.name}</strong><span className="status">{t(person.active === false ? "غير نشط" : "نشط")}</span></span>
        <button className="secondary" type="button" disabled={restoring !== undefined}
          aria-label={t("استعادة") + " " + person.name} onClick={() => void restore(person.id)}>
          <RotateCcw aria-hidden="true" size={16} />{t(restoring === person.id ? "جاري الاستعادة…" : "استعادة")}
        </button>
      </li>)}
    </ul> : <p>{t("لا يوجد أخصائيون محذوفون.")}</p>}
    {error && <p className="error" role="alert">{t(error)}</p>}
  </details>;
}

function Brand() {
  const { t } = useLanguage();
  return <div className="brand">
    <Image className="brand-logo" src="/brand/aqua-spa-logo.jpg" alt="Aqua Spa" width={156} height={132} unoptimized />
    <span>{t("إدارة المركز")}</span>
  </div>;
}

function Empty({ icon: Icon, title }: { icon: typeof CalendarDays; title: string }) {
  return <div className="empty"><span className="tile-icon mint"><Icon size={21} /></span><p>{title}</p></div>;
}

function appointmentCount(count: number, language: Language) {
  return language === "ar" ? count + " مواعيد" : count + (count === 1 ? " appointment" : " appointments");
}

function Timeline({ date, specialists, bookings, edit, add }: {
  date: string; specialists: DashboardData["specialists"]; bookings: Booking[];
  edit: (booking: Booking) => void; add: (id: string, time: string) => void;
}) {
  const { language, t } = useLanguage();
  if (!specialists.length) return <Empty icon={UsersRound} title={t("أضف الأخصائيين لعرض تقويم المواعيد.")} />;
  const tracks = new Map(specialists.map((person) => [person.id, shiftWindows(person, date)]));
  const windows = [...tracks.values()].flat();
  const timelineBookings = bookings.filter((booking) => occupies(booking.status)).map((booking) => {
    const continuation = booking.date !== date;
    const start = minutes(booking.time) - (continuation ? dayMinutes : 0);
    const end = start + booking.duration + (continuation ? booking.buffer : 0);
    return { booking, continuation, start: Math.max(0, start), end: Math.min(dayMinutes, end) };
  });
  const startHour = Math.floor(Math.min(600, ...windows.map(({ start }) => start), ...timelineBookings.map(({ start }) => start)) / 60);
  const endHour = Math.ceil(Math.min(dayMinutes, Math.max(1320, ...windows.map(({ end }) => end), ...timelineBookings.map(({ end }) => end))) / 60);
  const hours = Array.from({ length: endHour - startHour }, (_, index) => startHour + index);
  const size = 68;
  const height = size * hours.length;
  const position = (time: number) => (time - startHour * 60) * size / 60;
  return <div className="timeline-scroll">
    <div className="timeline" style={{ gridTemplateColumns: '74px repeat(' + specialists.length + ', minmax(155px, 1fr))' }}>
      <div className="hour-head">{t("الوقت")}</div>
      {specialists.map((person, index) => <div className="person-head" key={person.id}>
        <span className={'person-avatar ' + ["mint", "lilac", "sand", "blue"][index % 4]}>{initials(person.name)}</span>
        <div><strong>{person.name}</strong><span>{appointmentCount(bookings.filter((booking) => booking.specialistId === person.id && occupies(booking.status)).length, language)}</span></div>
      </div>)}
      <div className="hour-col">{hours.map((hour) => <div key={hour} style={{ height: size }}>{timeLabel(clock(hour * 60), language)}</div>)}</div>
      {specialists.map((person) => <div className="person-track" key={person.id} style={{ height }}>
        {hours.map((hour) => {
          const hourStart = hour * 60;
          const window = tracks.get(person.id)?.find(({ start, end }) => start < hourStart + 60 && end > hourStart);
          const possible = Math.max(hourStart, window?.start ?? 0);
          const canBook = isBookableSpecialist(person) && Boolean(window);
          return <button type="button" tabIndex={canBook ? 0 : -1} key={hour} disabled={!canBook} className="slot" style={{ height: size }}
            aria-label={t("إضافة موعد مع") + " " + person.name + " " + t("الساعة") + " " + timeLabel(clock(possible), language)} onClick={() => add(person.id, clock(possible))}><Plus size={17} /></button>;
        })}
        {timelineBookings.filter(({ booking }) => booking.specialistId === person.id).map(({ booking, continuation, start, end }) =>
          <button onClick={() => edit(booking)} key={booking.id} className={'booking-card ' + booking.color} title={booking.customer + ' · ' + booking.serviceName + ' · ' + t(statuses[booking.status])}
            style={{ top: position(start) + 2, height: Math.max(5, position(end) - position(start) - 3) }}>
            <span><b>{continuation ? t("متابعة من اليوم السابق") : timeLabel(booking.time, language)}</b>{booking.status === "completed" && <CheckCircle2 size={13} />}</span>
            {booking.duration >= 30 && <strong>{booking.customer}</strong>}
            {booking.duration >= 45 && <small>{booking.serviceName}</small>}
          </button>
        )}
      </div>)}
    </div>
  </div>;
}

function BookingList({ bookings, specialists, edit }: {
  bookings: Booking[]; specialists: DashboardData["specialists"]; edit: (booking: Booking) => void;
}) {
  const { language, t } = useLanguage();
  if (!bookings.length) return <Empty icon={CalendarDays} title={t("ما فيه حجوزات تطابق العرض الحالي.")} />;
  return <div className="table-scroll"><table>
    <thead><tr><th>{t("العميل")}</th><th>{t("الوقت")}</th><th>{t("الخدمة")}</th><th>{t("الأخصائي")}</th><th>{t("الحالة")}</th><th>{t("المصدر")}</th><th>{t("الإجراء")}</th></tr></thead>
    <tbody>{[...bookings].sort((a, b) => a.time.localeCompare(b.time)).map((booking) => <tr key={booking.id}>
      <td><strong>{booking.customer}</strong><small dir="ltr">{booking.phone}</small></td><td>{timeLabel(booking.time, language)}</td>
      <td>{booking.serviceName}</td><td>{specialists.find(({ id }) => id === booking.specialistId)?.name ?? "—"}</td>
      <td><span className={'status ' + booking.status}>{t(statuses[booking.status])}</span></td><td>{t(booking.source)}</td>
      <td><button className="icon-button" aria-label={t("تعديل حجز") + " " + booking.customer} onClick={() => edit(booking)}><ArrowUpLeft className="directional" size={16} /></button></td>
    </tr>)}</tbody>
  </table></div>;
}

function Login() {
  const { t } = useLanguage();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const auth = staffAuth();
    if (!auth) { setError("لم تُضبط إعدادات Firebase لواجهة تسجيل الدخول."); return; }
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try { await signInWithEmailAndPassword(auth, String(fields.get("email")).trim(), String(fields.get("password"))); }
    catch { setError("تعذر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور."); }
    finally { setBusy(false); }
  }
  return <main className="login-screen login-page">
    <div className="login-shell">
      <div className="login-brand">
        <Image className="login-brand-logo" src="/brand/aqua-spa-logo.jpg" alt="Aqua Spa" width={304} height={304} unoptimized />
      </div>
      <div className="login-content">
        <div className="login-toolbar"><LanguageSwitch /></div>
        <div className="login-body">
          <div className="login-heading">
            <h1 id="login-title">{t("تسجيل الدخول")}</h1>
            <p>{t("استخدم حساب العمل للوصول إلى لوحة الإدارة.")}</p>
          </div>
          <form className="login-form" aria-labelledby="login-title" onSubmit={submit}>
            <div className="login-field">
              <label htmlFor="login-email">{t("البريد الإلكتروني")}</label>
              <div className="login-input">
                <Mail size={18} aria-hidden="true" />
                <input id="login-email" name="email" type="email" dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
              </div>
            </div>
            <div className="login-field">
              <label htmlFor="login-password">{t("كلمة المرور")}</label>
              <div className="login-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input id="login-password" name="password" type={showPassword ? "text" : "password"} dir="ltr" autoComplete="current-password" autoCapitalize="none" spellCheck={false} required />
                <button className="password-toggle" type="button" aria-controls="login-password"
                  aria-label={t(showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور")}
                  onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                </button>
              </div>
            </div>
            {error && <p className="error login-error" role="alert"><CircleAlert size={17} aria-hidden="true" />{t(error)}</p>}
            <button type="submit" className="primary login-submit" disabled={busy}>
              {t(busy ? "جاري تسجيل الدخول…" : "دخول")}
              {busy ? <LoaderCircle size={18} className="login-spinner" aria-hidden="true" /> : <ArrowRight size={18} aria-hidden="true" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  </main>;
}
