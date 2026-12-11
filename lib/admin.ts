import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, getFirestore } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { priceMenu } from "./price-menu";
import { demoBookings, demoCatalog } from "./demo";
import { BookedService, Booking, BookingCount, BookingStatistics, Catalog, Color, Dashboard, DateRange, OnlineCatalog, OnlineConfirmation, Service, Specialist, Status, bookingServiceIds, clock, colors, dayOffset, isBookableSpecialist, isCalendarDate, minutes, occupies, onlineBookingDays, sources, statisticsPeriodLimit, statuses, today, websiteSource } from "./model";

export class RequestError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const invalid = () => new RequestError("تأكد من البيانات المدخلة وحاول مرة ثانية.");
const forbidden = () => new RequestError("هذه العملية تتطلب صلاحية المدير.", 403);
type Input = Record<string, unknown>;
type DemoState = { catalog: Catalog; days: Map<string, Booking[]> };
const globals = globalThis as typeof globalThis & { aquaDemo?: DemoState };
export const mode = process.env.AQUA_MODE === "firebase" || process.env.NODE_ENV === "production" && process.env.AQUA_MODE !== "demo" ? "firebase" : "demo";

function demoState() {
  if (!globals.aquaDemo) {
    const bookings = demoBookings();
    globals.aquaDemo = {
      catalog: structuredClone(demoCatalog),
      days: new Map([[bookings[0].date, bookings]]),
    };
  }
  return globals.aquaDemo;
}

function adminApp() {
  return getApps()[0] ?? initializeApp({
    credential: process.env.FIRESTORE_EMULATOR_HOST ? undefined : firebaseCredential(),
    projectId: process.env.FIREBASE_PROJECT_ID || undefined,
  });
}

function firebaseCredential() {
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccount) return applicationDefault();
  try {
    return cert(JSON.parse(serviceAccount));
  } catch {
    throw new Error("Invalid FIREBASE_SERVICE_ACCOUNT_JSON configuration.");
  }
}

export async function roleFor(request: Request): Promise<Dashboard["role"]> {
  if (mode === "demo") return "manager";
  const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new RequestError("سجّل الدخول أولًا.", 401);
  const decoded = await getAuth(adminApp()).verifyIdToken(token).catch(() => null);
  if (!decoded) throw new RequestError("سجّل الدخول من جديد.", 401);
  if (decoded.role !== "manager" && decoded.role !== "reception") throw forbidden();
  return decoded.role;
}

export function dateValue(value: unknown): string {
  if (!isCalendarDate(value)) throw invalid();
  return value;
}

function label(value: unknown, max = 80): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) throw invalid();
  return value.trim();
}

function number(value: unknown, min: number, max: number, decimals = false): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (!decimals && !Number.isInteger(value))) throw invalid();
  return value;
}

function timeValue(value: unknown): string {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw invalid();
  return value;
}

function idValue(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9-]{1,80}$/i.test(value)) throw invalid();
  return value;
}

const emptyCatalog: Catalog = { services: [], specialists: [] };
const unavailable = () => new RequestError("الوقت المختار غير متاح. اختر وقتًا آخر.", 409);
const slotStep = 15;
const riyadhTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export async function readOnlineCatalog(): Promise<OnlineCatalog> {
  const catalog = mode === "demo" ? demoState().catalog :
    ((await getFirestore(adminApp()).doc("settings/catalog").get()).data() as Catalog | undefined) ?? emptyCatalog;
  const bookable = catalog.specialists.filter(isBookableSpecialist);
  const existing = new Set(catalog.services.map(({ id }) => id));
  const menu = priceMenu.map((service) => catalog.services.find(({ id }) => id === service.id) ?? service);
  const menuIds = new Set(menu.map(({ id }) => id));
  const services = [...menu, ...catalog.services.filter(({ id }) => !menuIds.has(id))]
    .filter((service) => service.active !== false);
  const activeIds = new Set(services.filter(({ id, duration }) => existing.has(id) && duration > 0).map(({ id }) => id));
  return {
    services: services.map(({ id, name, nameEn, category, description, descriptionEn, duration, buffer, price, color }) =>
      ({ id, name, nameEn, category, description, descriptionEn, duration, buffer, price, color })),
    specialists: bookable.map(({ id, name, serviceIds }) => ({ id, name, serviceIds: serviceIds.filter((serviceId) => activeIds.has(serviceId)) }))
      .filter((person) => person.serviceIds.length > 0),
  };
}

function onlineDate(value: unknown, now: Date) {
  const date = dateValue(value);
  const first = today(now);
  if (date < first || date > dayOffset(first, onlineBookingDays - 1)) throw new RequestError("اختر تاريخًا ضمن الأيام الثلاثين القادمة.");
  return date;
}

function serviceIdsValue(value: unknown[]) {
  const ids = value.map(idValue);
  if (!ids.length || new Set(ids).size !== ids.length) throw invalid();
  return ids;
}

function onlineSelection(catalog: Catalog, date: string, serviceIds: string[], specialistId: string) {
  const services = serviceIds.map((serviceId) => catalog.services.find(({ id }) => id === serviceId));
  const person = catalog.specialists.find(({ id }) => id === specialistId);
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  if (!person || !isBookableSpecialist(person) || !person.days.includes(weekday) ||
    !services.every((service): service is Service => !!service && service.active !== false && service.duration > 0 && person.serviceIds.includes(service.id))) return null;
  return { person, duration: services.reduce((total, service) => total + service.duration + service.buffer, 0) };
}

function overlaps(bookings: Booking[], specialistId: string, start: number, end: number, bookingId?: string) {
  return bookings.some((other) => {
    if (other.id === bookingId || other.specialistId !== specialistId || !occupies(other.status)) return false;
    const otherStart = minutes(other.time);
    return start < otherStart + other.duration + other.buffer && end > otherStart;
  });
}

export async function readOnlineSlots(params: URLSearchParams) {
  const now = new Date();
  const date = onlineDate(params.get("date"), now);
  const serviceIds = serviceIdsValue(params.getAll("serviceId"));
  const specialistId = idValue(params.get("specialistId"));
  const catalog = await readDashboard(date, "reception");
  const selection = onlineSelection(catalog, date, serviceIds, specialistId);
  const times: string[] = [];
  if (!selection || catalog.bookings.length >= 500) return { times };
  const { person, duration } = selection;
  const earliest = date === today(now) ? minutes(riyadhTime.format(now)) + 1 : 0;
  const shiftStart = Math.max(earliest, minutes(person.start));
  for (let start = Math.ceil(shiftStart / slotStep) * slotStep; start + duration <= minutes(person.end); start += slotStep) {
    if (!overlaps(catalog.bookings, specialistId, start, start + duration)) times.push(clock(start));
  }
  return { times };
}

export async function readDashboard(date: string, role: Dashboard["role"]): Promise<Dashboard> {
  if (mode === "demo") {
    const demo = demoState();
    return { ...demo.catalog, bookings: demo.days.get(date) ?? [], mode, role };
  }
  const db = getFirestore(adminApp());
  const [catalog, day] = await db.getAll(db.doc("settings/catalog"), db.doc("calendarDays/" + date));
  return { ...(catalog.data() as Catalog | undefined ?? emptyCatalog), bookings: day.data()?.bookings ?? [], mode, role };
}

export async function readStatistics(fromValue: unknown, toValue: unknown, role: Dashboard["role"]): Promise<BookingStatistics> {
  if (role !== "manager") throw forbidden();
  const from = dateValue(fromValue);
  const to = dateValue(toValue);
  if (from > to || dayOffset(from, statisticsPeriodLimit - 1) < to) {
    throw new RequestError("اختر فترة مرتبة لا تتجاوز 90 يومًا.");
  }

  if (mode === "demo") {
    const demo = demoState();
    return summarizeBookings({ from, to }, demo.catalog, demo.days);
  }

  const db = getFirestore(adminApp());
  const dayId = FieldPath.documentId();
  const [catalog, days] = await Promise.all([
    db.doc("settings/catalog").get(),
    db.collection("calendarDays").where(dayId, ">=", from).where(dayId, "<=", to).select("bookings").get(),
  ]);
  const bookings = new Map<string, Booking[]>(days.docs.map((day) => [day.id, day.data().bookings ?? []]));
  return summarizeBookings({ from, to }, (catalog.data() as Catalog | undefined) ?? emptyCatalog, bookings);
}

function summarizeBookings({ from, to }: DateRange, catalog: Catalog, bookings: Map<string, Booking[]>): BookingStatistics {
  const result: BookingStatistics = {
    total: 0, byStatus: { confirmed: 0, arrived: 0, completed: 0, cancelled: 0, noShow: 0 }, days: [], services: [], specialists: [],
  };
  const services = new Map<string, BookingCount>();
  const specialists = new Map<string, BookingCount>();
  const serviceNames = new Map(catalog.services.map(({ id, name }) => [id, name]));
  const specialistNames = new Map(catalog.specialists.map(({ id, name }) => [id, name]));

  function count(items: Map<string, BookingCount>, id: string, name: string) {
    items.set(id, { id, name, count: (items.get(id)?.count ?? 0) + 1 });
  }

  for (let date = from; date <= to; date = dayOffset(date, 1)) {
    const entries = bookings.get(date) ?? [];
    result.days.push({ date, count: entries.length });
    result.total += entries.length;
    for (const booking of entries) {
      result.byStatus[booking.status]++;
      if (occupies(booking.status)) {
        for (const service of booking.services ?? [{ id: booking.serviceId, name: booking.serviceName }]) {
          count(services, service.id, serviceNames.get(service.id) ?? service.name);
        }
        count(specialists, booking.specialistId, specialistNames.get(booking.specialistId) ?? "أخصائي غير معروف");
      }
    }
  }

  const topFive = (items: Map<string, BookingCount>) => [...items.values()]
    .sort((first, second) => second.count - first.count || first.name.localeCompare(second.name) || first.id.localeCompare(second.id)).slice(0, 5);
  result.services = topFive(services);
  result.specialists = topFive(specialists);
  return result;
}

function updateCatalog(catalog: Catalog, action: string, data: Input): Catalog {
  if (action === "importPriceMenu") {
    const ids = new Set(catalog.services.map(({ id }) => id));
    return { ...catalog, services: [...catalog.services, ...priceMenu.filter(({ id }) => !ids.has(id))] };
  }
  if (action === "deleteSpecialist" || action === "restoreSpecialist") {
    const id = idValue(data.id);
    const person = catalog.specialists.find((person) => person.id === id);
    if (!person) throw new RequestError("الأخصائي غير موجود.", 404);
    const deleted = action === "deleteSpecialist";
    return Boolean(person.deleted) === deleted ? catalog : {
      ...catalog, specialists: upsert(catalog.specialists, { ...person, deleted }),
    };
  }
  const id = data.id ? idValue(data.id) : randomUUID();
  const name = label(data.name);
  if (action === "service") {
    if (!colors.includes(data.color as Color) || (data.active !== undefined && typeof data.active !== "boolean")) throw invalid();
    const previous = catalog.services.find((service) => service.id === id);
    const nameEn = typeof data.nameEn === "string" && data.nameEn.trim() ? label(data.nameEn) : "";
    const item: Service = {
      ...previous, id, name, ...(data.nameEn !== undefined ? { nameEn } : {}), duration: number(data.duration, 5, 480), buffer: number(data.buffer, 0, 120),
      price: number(data.price, 0, 99999, true), color: data.color as Color,
      active: data.active ?? previous?.active ?? true,
    };
    return { ...catalog, services: upsert(catalog.services, item) };
  }
  const previous = catalog.specialists.find((person) => person.id === id);
  if (previous?.deleted) throw new RequestError("الأخصائي غير موجود.", 404);
  if (data.active !== undefined && typeof data.active !== "boolean") throw invalid();
  const start = timeValue(data.start);
  const end = timeValue(data.end);
  if (minutes(start) >= minutes(end) || !Array.isArray(data.serviceIds) || !Array.isArray(data.days)) throw invalid();
  const days = [...new Set(data.days.map((day) => number(day, 0, 6)))];
  const serviceIds = [...new Set(data.serviceIds.map(idValue))];
  if (!days.length || !serviceIds.length || serviceIds.some((id) => !catalog.services.some((service) => service.id === id))) throw invalid();
  const item: Specialist = { id, name, start, end, days, serviceIds, active: data.active ?? previous?.active ?? true };
  return { ...catalog, specialists: upsert(catalog.specialists, item) };
}

function upsert<T extends { id: string }>(items: T[], item: T) {
  const index = items.findIndex(({ id }) => item.id === id);
  if (index === -1) return [...items, item];
  return items.map((existing, position) => position === index ? item : existing);
}

function updateBooking(catalog: Catalog, existing: Booking[], target: Booking[], date: string, data: Input) {
  const previous = data.id ? existing.find(({ id }) => id === idValue(data.id)) : undefined;
  if (data.id && !previous) throw new RequestError("الموعد غير موجود.", 404);
  if (typeof data.status !== "string" || !Object.hasOwn(statuses, data.status)) throw invalid();
  const status = data.status as Status;
  const conflict = () => new RequestError("هذا الوقت محجوز عند الأخصائي. اختر وقتًا آخر.", 409);
  const checkOverlap = (item: Booking) => {
    if (!occupies(item.status)) return;
    const start = minutes(item.time);
    const end = start + item.duration + item.buffer;
    if (overlaps(target, item.specialistId, start, end, item.id)) throw conflict();
  };
  if (data.action === "status" && previous) {
    const item = { ...previous, status };
    checkOverlap(item);
    return item;
  }
  const serviceIds = serviceIdsValue(Array.isArray(data.serviceIds) ? data.serviceIds : [data.serviceId]);
  const previousIds = previous ? bookingServiceIds(previous) : [];
  const sameServices = serviceIds.length === previousIds.length && serviceIds.every((id, index) => id === previousIds[index]);
  const specialist = catalog.specialists.find(({ id }) => id === data.specialistId);
  const services = serviceIds.map((id) => catalog.services.find((service) => service.id === id));
  if (!services.every((service): service is Service => !!service && service.duration > 0)) throw invalid();
  if (!sameServices && services.some((service) => service.active === false && !previousIds.includes(service.id))) {
    throw new RequestError("الخدمة غير نشطة. اختر خدمة أخرى.", 409);
  }
  if (!specialist || !serviceIds.every((id) => specialist.serviceIds.includes(id) || (sameServices && previous?.specialistId === specialist.id))) {
    throw new RequestError("اختر أخصائيًا يقدم كل الخدمات المحددة.");
  }
  const time = timeValue(data.time);
  const start = minutes(time);
  const service = services[0];
  const snapshots: BookedService[] = services.map(({ id, name, nameEn, duration, buffer, price, color }) =>
    ({ id, name, ...(nameEn ? { nameEn } : {}), duration, buffer, price, color }));
  const details = previous && sameServices ? previous : {
    duration: snapshots.reduce((sum, item) => sum + item.duration, 0),
    buffer: snapshots.reduce((sum, item) => sum + item.buffer, 0),
    serviceName: snapshots.map(({ name, duration }) => snapshots.length > 1 ? `${name} (${duration})` : name).join(" + "),
    color: service.color,
    services: snapshots,
  };
  const end = start + details.duration + details.buffer;
  const sameSlot = previous && previous.date === date && previous.time === time && previous.specialistId === specialist.id && sameServices;
  if (!sameSlot && !isBookableSpecialist(specialist)) {
    throw new RequestError("الأخصائي غير متاح للحجز. اختر أخصائيًا نشطًا.", 409);
  }
  const weekday = new Date(date + "T00:00:00Z").getUTCDay();
  if (!sameSlot && (!specialist.days.includes(weekday) || start < minutes(specialist.start) || end > minutes(specialist.end))) {
    throw new RequestError("الوقت خارج دوام الأخصائي أو لا يكفي لمدة الجلسة والتجهيز.");
  }
  const phone = phoneValue(data.phone);
  if (!sources.includes(data.source as string)) throw invalid();
  const item: Booking = {
    id: previous?.id ?? randomUUID(), date, time, customer: label(data.customer), phone,
    serviceId: service.id, specialistId: specialist.id, status, source: data.source as string,
    duration: details.duration, buffer: details.buffer, serviceName: details.serviceName, color: details.color,
    ...(details.services ? { services: details.services } : {}),
  };
  checkOverlap(item);
  return item;
}

function phoneValue(value: unknown) {
  const phone = label(value, 20).replace(/[ ()-]/g, "");
  if (!/^\+?\d{8,15}$/.test(phone)) throw invalid();
  return phone;
}

export async function createOnlineBooking(data: Input): Promise<OnlineConfirmation> {
  const date = onlineDate(data.date, new Date());
  const time = timeValue(data.time);
  const serviceIds = serviceIdsValue(Array.isArray(data.serviceIds) ? data.serviceIds : [data.serviceId]);
  const specialistId = idValue(data.specialistId);
  const customer = label(data.customer);
  const phone = phoneValue(label(data.phone, 20).replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15)));

  return writeBookingDay(date, date, (catalog, _original, target) => {
    const person = catalog.specialists.find(({ id }) => id === specialistId);
    const matching = target.find((item) => item.time === time && item.specialistId === specialistId &&
      bookingServiceIds(item).length === serviceIds.length && bookingServiceIds(item).every((id, index) => id === serviceIds[index]) &&
      item.phone === phone && item.customer === customer && item.source === websiteSource && occupies(item.status));
    if (matching && person) return { result: onlineConfirmation(matching, person.name) };

    const now = new Date();
    onlineDate(date, now);
    const start = minutes(time);
    if (start % slotStep !== 0 || (date === today(now) && start <= minutes(riyadhTime.format(now))) || target.length >= 500) throw unavailable();
    const selection = onlineSelection(catalog, date, serviceIds, specialistId);
    if (!selection || start < minutes(selection.person.start) || start + selection.duration > minutes(selection.person.end) ||
      overlaps(target, specialistId, start, start + selection.duration)) throw unavailable();

    const booking = updateBooking(catalog, target, target, date, { action: "booking", status: "confirmed", source: websiteSource, time, serviceIds, specialistId, customer, phone });
    return { next: [...target, booking], result: onlineConfirmation(booking, selection.person.name) };
  });
}

function onlineConfirmation(booking: Booking, specialistName: string): OnlineConfirmation {
  return { reference: booking.id, date: booking.date, time: booking.time, serviceName: booking.serviceName, specialistName, ...(booking.services ? { services: booking.services } : {}) };
}

export async function mutate(data: Input, role: Dashboard["role"]) {
  const action = data.action;
  if (action === "service" || action === "specialist" || action === "importPriceMenu" || action === "deleteSpecialist" || action === "restoreSpecialist") {
    if (role !== "manager") throw forbidden();
    if (mode === "demo") {
      const demo = demoState();
      demo.catalog = updateCatalog(demo.catalog, action, data);
      return;
    }
    const db = getFirestore(adminApp());
    const ref = db.doc("settings/catalog");
    await db.runTransaction(async (tx) => {
      const current = (await tx.get(ref)).data() as Catalog | undefined;
      tx.set(ref, updateCatalog(current ?? emptyCatalog, action, data));
    });
    return;
  }
  if (action !== "booking" && action !== "status") throw invalid();
  const date = dateValue(data.date);
  const originalDate = dateValue(data.id ? data.originalDate ?? date : date);
  if (action === "status" && (!data.id || date !== originalDate)) throw invalid();
  await writeBookingDay(date, originalDate, (catalog, existing, target) => {
    if (target.length >= 500 && !target.some(({ id }) => id === data.id)) throw new RequestError("تم بلوغ حد حجوزات اليوم.");
    const item = updateBooking(catalog, existing, target, date, data);
    return {
      next: upsert(target, item),
      previous: existing.filter(({ id }) => id !== item.id),
      result: undefined,
    };
  });
}

function writeBookingDay<T>(date: string, originalDate: string, update: (catalog: Catalog, existing: Booking[], target: Booking[]) => {
  next?: Booking[]; previous?: Booking[]; result: T;
}): Promise<T> | T {
  const sameDay = date === originalDate;

  if (mode === "demo") {
    const demo = demoState();
    const target = demo.days.get(date) ?? [];
    const { next, previous, result } = update(demo.catalog, demo.days.get(originalDate) ?? [], target);
    if (next) demo.days.set(date, next);
    if (!sameDay && previous) demo.days.set(originalDate, previous);
    return result;
  }
  const db = getFirestore(adminApp());
  const catalogRef = db.doc("settings/catalog");
  const dayRef = db.doc("calendarDays/" + date);
  const originalRef = db.doc("calendarDays/" + originalDate);
  return db.runTransaction(async (tx) => {
    const [catalog, target, original] = await tx.getAll(catalogRef, dayRef, ...(!sameDay ? [originalRef] : []));
    const data = target.data()?.bookings ?? [];
    const { next, previous, result } = update((catalog.data() as Catalog | undefined) ?? emptyCatalog, original ? original.data()?.bookings ?? [] : data, data);
    if (next) tx.set(dayRef, { bookings: next });
    if (!sameDay && previous) tx.set(originalRef, { bookings: previous });
    return result;
  });
}
