import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldPath, getFirestore } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { priceMenu } from "./price-menu";
import { demoBookings, demoCatalog } from "./demo";
import { BookedService, Booking, BookingCount, BookingStatistics, Catalog, Color, Dashboard, DateRange, OnlineCatalog, OnlineConfirmation, Service, Specialist, Status, bookingServiceIds, clock, colors, dayMinutes, dayOffset, isBookableService, isBookableSpecialist, isCalendarDate, minutes, occupies, onlineBookingDays, providesService, shiftWindows, sources, statisticsPeriodLimit, statuses, today, websiteSource } from "./model";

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
const menuIds = new Set(priceMenu.map(({ id }) => id));

function initializePriceMenu(catalog: Catalog): Catalog {
  if (catalog.priceMenuInitialized) return catalog;

  const existing = new Map(catalog.services.map((service) => [service.id, service]));
  return {
    ...catalog,
    priceMenuInitialized: true,
    services: [
      ...priceMenu.map((service) => existing.get(service.id) ?? service),
      ...catalog.services.filter(({ id }) => !menuIds.has(id)).map((service) => ({ ...service, archived: true })),
    ],
  };
}

function initializeCatalog(stored: Catalog): Catalog {
  const catalog = initializePriceMenu(stored);
  if (catalog.initialTeamConfigured) return catalog;

  const specialists = ["Kiko", "Burni", "Genesis", "Richard"].reduce((team, name) => {
    const previous = team.find((person) => person.name.trim().toLowerCase() === name.toLowerCase());
    return upsert<Specialist>(team, {
      ...previous, id: previous?.id ?? `aqua-staff-${name.toLowerCase()}`, name, serviceIds: previous?.serviceIds ?? [],
      start: "14:00", end: "02:00", days: [0, 1, 2, 3, 4, 5, 6], active: true, deleted: false, allServices: true,
    });
  }, catalog.specialists);
  return { ...catalog, specialists, initialTeamConfigured: true };
}
const unavailable = () => new RequestError("الوقت المختار غير متاح. اختر وقتًا آخر.", 409);
const slotStep = 15;
const riyadhTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export async function readOnlineCatalog(): Promise<OnlineCatalog> {
  const stored = mode === "demo" ? demoState().catalog :
    ((await getFirestore(adminApp()).doc("settings/catalog").get()).data() as Catalog | undefined) ?? emptyCatalog;
  const catalog = initializeCatalog(stored);
  const bookable = catalog.specialists.filter(isBookableSpecialist);
  const services = catalog.services.filter((service) => !service.archived && service.active !== false);
  const activeIds = services.filter(isBookableService).map(({ id }) => id);
  return {
    services: services.map(({ id, name, nameEn, category, description, descriptionEn, duration, buffer, price, color }) =>
      ({ id, name, nameEn, category, description, descriptionEn, duration, buffer, price, color })),
    specialists: bookable.map((person) => ({ id: person.id, name: person.name, serviceIds: activeIds.filter((id) => providesService(person, id)) }))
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

function onlineSelection(catalog: Catalog, serviceIds: string[], specialistId: string) {
  const services = serviceIds.map((serviceId) => catalog.services.find(({ id }) => id === serviceId));
  const person = catalog.specialists.find(({ id }) => id === specialistId);
  if (!person || !isBookableSpecialist(person) ||
    !services.every((service): service is Service => !!service && isBookableService(service) && providesService(person, service.id))) return null;
  return { person, duration: services.reduce((total, service) => total + service.duration + service.buffer, 0) };
}

function fitsShift(person: Specialist, date: string, start: number, end: number) {
  return shiftWindows(person, date).some((window) => start >= window.start && end <= window.end);
}

function overlaps(bookings: Booking[], date: string, specialistId: string, start: number, end: number, bookingId?: string) {
  return bookings.some((other) => {
    if (other.id === bookingId || other.specialistId !== specialistId || !occupies(other.status)) return false;
    const offset = other.date === date ? 0 : other.date < date ? -dayMinutes : dayMinutes;
    const otherStart = minutes(other.time) + offset;
    return start < otherStart + other.duration + other.buffer && end > otherStart;
  });
}

export async function readOnlineSlots(params: URLSearchParams) {
  const now = new Date();
  const date = onlineDate(params.get("date"), now);
  const serviceIds = serviceIdsValue(params.getAll("serviceId"));
  const specialistId = idValue(params.get("specialistId"));
  const { catalog, days } = await readSchedule([dayOffset(date, -1), date, dayOffset(date, 1)]);
  const selection = onlineSelection(catalog, serviceIds, specialistId);
  const times: string[] = [];
  if (!selection || (days.get(date)?.length ?? 0) >= 500) return { times };
  const { person, duration } = selection;
  const earliest = date === today(now) ? minutes(riyadhTime.format(now)) + 1 : 0;
  const nearby = [...days.values()].flat();
  for (const window of shiftWindows(person, date)) {
    const shiftStart = Math.max(earliest, window.start);
    for (let start = Math.ceil(shiftStart / slotStep) * slotStep; start < dayMinutes && start + duration <= window.end; start += slotStep) {
      if (!overlaps(nearby, date, specialistId, start, start + duration)) times.push(clock(start));
    }
  }
  return { times };
}

export async function readDashboard(date: string, role: Dashboard["role"]): Promise<Dashboard> {
  const previousDate = dayOffset(date, -1);
  const { catalog, days } = await readSchedule([previousDate, date]);
  const carriedBookings = (days.get(previousDate) ?? []).filter((booking) =>
    occupies(booking.status) && minutes(booking.time) + booking.duration + booking.buffer > dayMinutes);
  return { ...catalog, bookings: days.get(date) ?? [], carriedBookings, mode, role };
}

async function readSchedule(dates: string[]): Promise<{ catalog: Catalog; days: Map<string, Booking[]> }> {
  if (mode === "demo") {
    const demo = demoState();
    return { catalog: initializeCatalog(demo.catalog), days: new Map(dates.map((date) => [date, demo.days.get(date) ?? []])) };
  }
  const db = getFirestore(adminApp());
  const [catalog, ...days] = await db.getAll(db.doc("settings/catalog"), ...dates.map((date) => db.doc("calendarDays/" + date)));
  return {
    catalog: initializeCatalog((catalog.data() as Catalog | undefined) ?? emptyCatalog),
    days: new Map(days.map((day) => [day.id, day.data()?.bookings ?? []])),
  };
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
    return summarizeBookings({ from, to }, initializeCatalog(demo.catalog), demo.days);
  }

  const db = getFirestore(adminApp());
  const dayId = FieldPath.documentId();
  const [catalog, days] = await Promise.all([
    db.doc("settings/catalog").get(),
    db.collection("calendarDays").where(dayId, ">=", from).where(dayId, "<=", to).select("bookings").get(),
  ]);
  const bookings = new Map<string, Booking[]>(days.docs.map((day) => [day.id, day.data().bookings ?? []]));
  return summarizeBookings({ from, to }, initializeCatalog((catalog.data() as Catalog | undefined) ?? emptyCatalog), bookings);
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
  catalog = initializeCatalog(catalog);
  if (action === "importPriceMenu") return catalog;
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
    if (previous?.archived) throw invalid();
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
  if (data.allServices !== undefined && typeof data.allServices !== "boolean") throw invalid();
  const allServices = data.allServices ?? previous?.allServices ?? false;
  const start = timeValue(data.start);
  const end = timeValue(data.end);
  if (start === end || !Array.isArray(data.serviceIds) || !Array.isArray(data.days)) throw invalid();
  const days = [...new Set(data.days.map((day) => number(day, 0, 6)))];
  const archivedIds = catalog.services.filter((service) => service.archived && previous?.serviceIds.includes(service.id)).map(({ id }) => id);
  const serviceIds = [...new Set([...data.serviceIds.map(idValue), ...archivedIds])];
  if (!days.length || (!allServices && !serviceIds.length) || serviceIds.some((id) => !catalog.services.some((service) => service.id === id))) throw invalid();
  const item: Specialist = { id, name, start, end, days, serviceIds, allServices, active: data.active ?? previous?.active ?? true };
  return { ...catalog, specialists: upsert(catalog.specialists, item) };
}

function upsert<T extends { id: string }>(items: T[], item: T) {
  const index = items.findIndex(({ id }) => item.id === id);
  if (index === -1) return [...items, item];
  return items.map((existing, position) => position === index ? item : existing);
}

function updateBooking(catalog: Catalog, existing: Booking[], nearby: Booking[], date: string, data: Input) {
  const previous = data.id ? existing.find(({ id }) => id === idValue(data.id)) : undefined;
  if (data.id && !previous) throw new RequestError("الموعد غير موجود.", 404);
  if (typeof data.status !== "string" || !Object.hasOwn(statuses, data.status)) throw invalid();
  const status = data.status as Status;
  const conflict = () => new RequestError("هذا الوقت محجوز عند الأخصائي. اختر وقتًا آخر.", 409);
  const checkOverlap = (item: Booking) => {
    if (!occupies(item.status)) return;
    const start = minutes(item.time);
    const end = start + item.duration + item.buffer;
    if (overlaps(nearby, date, item.specialistId, start, end, item.id)) throw conflict();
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
  if (!sameServices && services.some((service) => !isBookableService(service) && !previousIds.includes(service.id))) {
    throw new RequestError("الخدمة غير نشطة. اختر خدمة أخرى.", 409);
  }
  if (!specialist || !serviceIds.every((id) => providesService(specialist, id) || (sameServices && previous?.specialistId === specialist.id))) {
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
  if (!sameSlot && !fitsShift(specialist, date, start, end)) {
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

  return writeBookingDay(date, date, (catalog, _original, target, nearby) => {
    const person = catalog.specialists.find(({ id }) => id === specialistId);
    const matching = target.find((item) => item.time === time && item.specialistId === specialistId &&
      bookingServiceIds(item).length === serviceIds.length && bookingServiceIds(item).every((id, index) => id === serviceIds[index]) &&
      item.phone === phone && item.customer === customer && item.source === websiteSource && occupies(item.status));
    if (matching && person) return { result: onlineConfirmation(matching, person.name) };

    const now = new Date();
    onlineDate(date, now);
    const start = minutes(time);
    if (start % slotStep !== 0 || (date === today(now) && start <= minutes(riyadhTime.format(now))) || target.length >= 500) throw unavailable();
    const selection = onlineSelection(catalog, serviceIds, specialistId);
    if (!selection || !fitsShift(selection.person, date, start, start + selection.duration) ||
      overlaps(nearby, date, specialistId, start, start + selection.duration)) throw unavailable();

    const booking = updateBooking(catalog, target, nearby, date, { action: "booking", status: "confirmed", source: websiteSource, time, serviceIds, specialistId, customer, phone });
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
  await writeBookingDay(date, originalDate, (catalog, existing, target, nearby) => {
    if (target.length >= 500 && !target.some(({ id }) => id === data.id)) throw new RequestError("تم بلوغ حد حجوزات اليوم.");
    const item = updateBooking(catalog, existing, nearby, date, data);
    return {
      next: upsert(target, item),
      previous: existing.filter(({ id }) => id !== item.id),
      result: undefined,
    };
  });
}

function writeBookingDay<T>(date: string, originalDate: string, update: (catalog: Catalog, existing: Booking[], target: Booking[], nearby: Booking[]) => {
  next?: Booking[]; previous?: Booking[]; result: T;
}): Promise<T> | T {
  const sameDay = date === originalDate;
  const nearbyDates = [dayOffset(date, -1), date, dayOffset(date, 1)];
  const dates = [...new Set([...nearbyDates, originalDate])];
  const apply = (catalog: Catalog, dayBookings: (date: string) => Booking[]) =>
    update(initializeCatalog(catalog), dayBookings(originalDate), dayBookings(date), nearbyDates.flatMap(dayBookings));

  if (mode === "demo") {
    const demo = demoState();
    const { next, previous, result } = apply(demo.catalog, (date) => demo.days.get(date) ?? []);
    if (next) demo.days.set(date, next);
    if (!sameDay && previous) demo.days.set(originalDate, previous);
    return result;
  }
  const db = getFirestore(adminApp());
  const catalogRef = db.doc("settings/catalog");
  const refs = new Map(dates.map((date) => [date, db.doc("calendarDays/" + date)] as const));
  return db.runTransaction(async (tx) => {
    const [catalog, ...snapshots] = await tx.getAll(catalogRef, ...refs.values());
    const days = new Map<string, Booking[]>(snapshots.map((day) => [day.id, day.data()?.bookings ?? []]));
    const { next, previous, result } = apply((catalog.data() as Catalog | undefined) ?? emptyCatalog, (date) => days.get(date) ?? []);
    if (next) tx.set(refs.get(date)!, { bookings: next });
    if (!sameDay && previous) tx.set(refs.get(originalDate)!, { bookings: previous });
    return result;
  });
}
