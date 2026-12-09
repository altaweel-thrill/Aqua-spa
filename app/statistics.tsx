"use client";

import { useEffect, useState } from "react";
import { CalendarDays, CalendarX2, ChartNoAxesColumnIncreasing, CheckCircle2, UserRoundX } from "lucide-react";
import { useLanguage } from "./language";
import { dateLabel, dayOffset, statisticsPeriodLimit, statuses, type BookingCount, type BookingStatistics, type DateRange, type Status } from "../lib/model";

const firstDate = "2000-01-01";
const lastDate = "2099-12-31";
const presets = [
  { days: 7, label: "آخر 7 أيام" },
  { days: 30, label: "آخر 30 يومًا" },
  { days: 90, label: "آخر 90 يومًا" },
];

const statusColors: Record<Status, string> = { confirmed: "blue", arrived: "sand", completed: "mint", cancelled: "rose", noShow: "slate" };

function recentDays(end: string, days: number): DateRange {
  const from = dayOffset(end, 1 - days);
  return { from: from < firstDate ? firstDate : from, to: end };
}

export default function Statistics({ initialDate, request }: {
  initialDate: string;
  request: (url: string, init?: RequestInit) => Promise<BookingStatistics>;
}) {
  const { language, t } = useLanguage();
  const [period, setPeriod] = useState(() => recentDays(initialDate, 7));
  const [draft, setDraft] = useState(period);
  const [data, setData] = useState<BookingStatistics>();
  const [error, setError] = useState("");
  const [rangeError, setRangeError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const { from, to } = period;

  useEffect(() => {
    const controller = new AbortController();
    request("/api/admin?" + new URLSearchParams({ from, to }), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "تعذر تحميل الإحصائيات.");
      });
    return () => controller.abort();
  }, [from, to, request, attempt]);

  function apply(next: DateRange) {
    setDraft(next);
    if (next.from > next.to || dayOffset(next.from, statisticsPeriodLimit - 1) < next.to) {
      setRangeError("اختر فترة مرتبة لا تتجاوز 90 يومًا.");
      return;
    }
    setRangeError("");
    if (from === next.from && to === next.to) return;
    setData(undefined);
    setError("");
    setPeriod(next);
  }

  const formatter = new Intl.NumberFormat(language === "ar" ? "ar-SA-u-nu-latn" : "en-SA");
  const date = (value: string) => dateLabel(value, { weekday: undefined, month: "short", year: "numeric" }, language);
  const dateRange = (start: string, end: string) => start === end ? date(start) : `${date(start)} ${t("إلى")} ${date(end)}`;
  const metrics = [
    { label: "إجمالي المواعيد", value: data?.total, icon: CalendarDays, color: "blue" },
    { label: "الجلسات المكتملة", value: data?.byStatus.completed, icon: CheckCircle2, color: "mint" },
    { label: "المواعيد الملغاة", value: data?.byStatus.cancelled, icon: CalendarX2, color: "rose" },
    { label: "حالات عدم الحضور", value: data?.byStatus.noShow, icon: UserRoundX, color: "slate" },
  ];

  return <div className="statistics">
    <section className="statistics-period panel" aria-label={t("فترة الإحصائيات")}>
      <div className="statistics-period-heading"><h2>{t("فترة الإحصائيات")}</h2><p>{dateRange(from, to)}</p></div>
      <div className="statistics-presets">{presets.map(({ days, label }) => {
        const range = recentDays(initialDate, days);
        const selected = from === range.from && to === range.to;
        return <button key={days} type="button" className={selected ? "primary" : "secondary"} aria-pressed={selected} onClick={() => apply(range)}>{t(label)}</button>;
      })}</div>
      <form className="statistics-dates" onSubmit={(event) => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        apply({ from: String(values.get("from")), to: String(values.get("to")) });
      }}>
        <label>{t("من تاريخ")}<input name="from" type="date" dir="ltr" min={firstDate} max={lastDate} required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>{t("إلى تاريخ")}<input name="to" type="date" dir="ltr" min={firstDate} max={lastDate} required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit" className="secondary">{t("عرض الفترة")}</button>
      </form>
      {rangeError && <p className="error" role="alert">{t(rangeError)}</p>}
    </section>

    <div className="statistics-results" aria-busy={!data && !error}>
      <div className="stats">{metrics.map(({ label, value, icon: Icon, color }) =>
        <div className="stat" key={label}><span className={"tile-icon " + color}><Icon size={19} aria-hidden="true" /></span>
          <div><span>{t(label)}</span><strong>{value === undefined ? "—" : formatter.format(value)}</strong></div>
        </div>
      )}</div>
      {error ? <div className="statistics-feedback panel" role="alert"><p>{t(error)}</p>
        <button type="button" className="secondary" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>{t("إعادة المحاولة")}</button>
      </div> : !data ? <div className="statistics-feedback panel" role="status">{t("جاري تحميل الإحصائيات…")}</div> : !data.total ?
        <div className="empty panel"><span className="tile-icon sand"><ChartNoAxesColumnIncreasing size={22} aria-hidden="true" /></span><p>{t("لا توجد حجوزات في الفترة المحددة.")}</p></div> :
        <div className="statistics-panels">
          <BookingTrend key={from + to} days={data.days} formatRange={dateRange} formatter={formatter} />
          <section className="statistics-panel panel">
            <h2>{t("حالات الحجوزات")}</h2>
            <ul className="statistics-rows">{(Object.keys(statuses) as Status[]).map((status) =>
              <li className={statusColors[status]} key={status}>
                <div className="statistics-row"><span>{t(statuses[status])}</span><strong>{formatter.format(data.byStatus[status])}</strong></div>
                <div className="statistics-meter" aria-hidden="true"><span style={{ width: `${100 * data.byStatus[status] / data.total}%` }} /></div>
              </li>
            )}</ul>
          </section>
          <Ranking title="أكثر الخدمات حجزًا" entries={data.services} formatter={formatter} />
          <Ranking title="أكثر الأخصائيين حجزًا" entries={data.specialists} formatter={formatter} />
        </div>}
    </div>
  </div>;
}

function BookingTrend({ days, formatRange, formatter }: {
  days: BookingStatistics["days"]; formatRange: (from: string, to: string) => string; formatter: Intl.NumberFormat;
}) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<number>();
  const weekly = days.length > 14;
  const step = weekly ? 7 : 1;
  const points = [];
  for (let start = 0; start < days.length; start += step) {
    const group = days.slice(start, start + step);
    points.push({ from: group[0].date, to: group[group.length - 1].date, count: group.reduce((sum, day) => sum + day.count, 0) });
  }
  const maximum = Math.max(1, ...points.map(({ count }) => count));
  const active = selected ?? points.findIndex(({ count }) => count === maximum);
  const point = points[active];
  const countLabel = (count: number) => `${formatter.format(count)} ${t(count === 1 ? "حجز" : "حجوزات")}`;

  return <section className="statistics-panel panel statistics-trend">
    <div className="statistics-panel-heading"><h2>{t("اتجاه الحجوزات")}</h2><span>{t(weekly ? "أسبوعيًا" : "يوميًا")}</span></div>
    <p className="statistics-chart-value" aria-live="polite"><strong>{countLabel(point.count)}</strong><span>{formatRange(point.from, point.to)}</span></p>
    <div className="statistics-bars">{points.map(({ from, to, count }, index) => <button type="button" key={from}
      aria-label={`${formatRange(from, to)} · ${countLabel(count)}`} title={`${formatRange(from, to)} · ${countLabel(count)}`}
      aria-pressed={active === index} onClick={() => setSelected(index)}>
      <span style={{ height: `${100 * count / maximum}%` }} />
    </button>)}</div>
    <div className="statistics-axis"><span>{formatRange(days[0].date, days[0].date)}</span>{days.length > 1 && <span>{formatRange(days[days.length - 1].date, days[days.length - 1].date)}</span>}</div>
  </section>;
}

function Ranking({ title, entries, formatter }: { title: string; entries: BookingCount[]; formatter: Intl.NumberFormat }) {
  const { t } = useLanguage();
  return <section className="statistics-panel panel">
    <h2>{t(title)}</h2>
    <p className="statistics-caption">{t("المؤكدة والحاضرة والمكتملة")}</p>
    {entries.length ? <ol className="statistics-rows">{entries.map(({ id, name, count }) =>
      <li key={id} className="statistics-row"><span>{t(name)}</span><strong>{formatter.format(count)}</strong></li>
    )}</ol> : <p className="statistics-caption">{t("لا توجد نتائج لهذه الفترة.")}</p>}
  </section>;
}
