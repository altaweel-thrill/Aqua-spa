import type { Language } from "./i18n";

export const statuses = {
  confirmed: "مؤكد", arrived: "حضر", completed: "مكتمل",
  cancelled: "ملغى", noShow: "لم يحضر",
} as const;

export type Status = keyof typeof statuses;
export const colors = ["mint", "lilac", "sand", "blue", "rose", "peach", "amber", "olive", "teal", "indigo", "berry", "slate"] as const;
export type Color = typeof colors[number];
export const colorLabels: Record<Color, string> = {
  mint: "أخضر", lilac: "بنفسجي", sand: "بيج", blue: "أزرق",
  rose: "وردي", peach: "خوخي", amber: "كهرماني", olive: "زيتوني",
  teal: "فيروزي", indigo: "نيلي", berry: "توتي", slate: "رمادي",
};
export const weekdays = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export type Service = { id: string; name: string; nameEn?: string; category?: string; description?: string; descriptionEn?: string; duration: number; buffer: number; price: number; color: Color; active?: boolean; archived?: boolean };
export type Specialist = { id: string; name: string; serviceIds: string[]; start: string; end: string; days: number[]; active?: boolean; deleted?: boolean; allServices?: boolean };
export type Booking = {
  id: string; date: string; time: string; customer: string; phone: string;
  serviceId: string; specialistId: string; status: Status; source: string;
  duration: number; buffer: number; serviceName: string; color: Color;
  services?: BookedService[];
};
export type BookedService = Pick<Service, "id" | "name" | "nameEn" | "duration" | "buffer" | "price" | "color">;
export type Catalog = { services: Service[]; specialists: Specialist[]; priceMenuInitialized?: true; initialTeamConfigured?: true };
export type Dashboard = Catalog & { bookings: Booking[]; carriedBookings?: Booking[]; mode: "firebase" | "demo"; role: "manager" | "reception" };
export type DateRange = { from: string; to: string };
export type BookingCount = { id: string; name: string; count: number };
export type BookingStatistics = {
  total: number;
  byStatus: Record<Status, number>;
  days: { date: string; count: number }[];
  services: BookingCount[];
  specialists: BookingCount[];
};
export const statisticsPeriodLimit = 90;
export const onlineBookingDays = 30;
export const websiteSource = "الموقع";
export type OnlineCatalog = {
  services: Omit<Service, "active" | "archived">[];
  specialists: Pick<Specialist, "id" | "name" | "serviceIds">[];
};
export type OnlineConfirmation = { reference: string; date: string; time: string; serviceName: string; specialistName: string; services?: BookedService[] };
export const sources = ["الاستقبال", "اتصال هاتفي", "واتساب", websiteSource];

export function isBookableSpecialist(person: Specialist) {
  return !person.deleted && person.active !== false;
}

export function providesService(person: Specialist, serviceId: string) {
  return person.allServices === true || person.serviceIds.includes(serviceId);
}

export function isBookableService(service: Service) {
  return !service.archived && service.active !== false && service.duration > 0;
}

export function bookingServiceIds(booking: Booking) {
  return booking.services?.map(({ id }) => id) ?? [booking.serviceId];
}

export function serviceTitle(service: Pick<Service, "name" | "nameEn">, language: Language) {
  return (language === "en" ? service.nameEn : undefined) || service.name;
}

export function today(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function dayOffset(date: string, offset: number) {
  const day = new Date(date + "T00:00:00Z");
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

export function dateLabel(date: string, options?: Intl.DateTimeFormatOptions, language: Language = "ar") {
  return new Intl.DateTimeFormat(language === "en" ? "en-GB" : "ar-SA-u-ca-gregory-nu-latn", {
    weekday: "long", day: "numeric", month: "long", ...options, timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

export function minutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

export const dayMinutes = 1440;

// Workdays refer to the date on which the shift begins.
export function shiftWindows(person: Specialist, date: string) {
  const start = minutes(person.start);
  const end = minutes(person.end);
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  const overnight = end < start;
  const windows: { start: number; end: number }[] = [];
  if (overnight && end > 0 && person.days.includes((weekday + 6) % 7)) windows.push({ start: 0, end });
  if (person.days.includes(weekday)) windows.push({ start, end: end + (overnight ? dayMinutes : 0) });
  return windows;
}

export function clock(value: number) {
  return [Math.floor(value / 60), value % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

export function timeLabel(value: string, language: Language = "ar") {
  const [hour, minute] = value.split(":").map(Number);
  return (hour % 12 || 12) + ":" + String(minute).padStart(2, "0") + (language === "en" ? (hour >= 12 ? " PM" : " AM") : (hour >= 12 ? " م" : " ص"));
}

export function occupies(status: Status) {
  return status !== "cancelled" && status !== "noShow";
}
