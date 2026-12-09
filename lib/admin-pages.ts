export const adminPages = {
  calendar: "التقويم",
  bookings: "الحجوزات",
  specialists: "الأخصائيون",
  services: "الخدمات",
  statistics: "الإحصائيات",
} as const;

export type AdminPage = keyof typeof adminPages;

export function isAdminPage(value: string): value is AdminPage {
  return Object.hasOwn(adminPages, value);
}
