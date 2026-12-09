import { Booking, Catalog, today } from "./model";

const services: Catalog["services"] = [
  { id: "relax", name: "مساج استرخائي", duration: 60, buffer: 10, price: 180, color: "mint" },
  { id: "moroccan", name: "حمام مغربي", duration: 75, buffer: 15, price: 220, color: "lilac" },
  { id: "deep", name: "مساج الأنسجة العميقة", duration: 60, buffer: 10, price: 240, color: "sand" },
  { id: "skin", name: "العناية بالبشرة", duration: 45, buffer: 10, price: 150, color: "blue" },
];
const days = [0, 1, 2, 3, 4, 5, 6];
export const demoCatalog: Catalog = {
  services,
  specialists: [
    { id: "faisal", name: "فيصل العتيبي", serviceIds: ["relax", "deep"], start: "10:00", end: "22:00", days },
    { id: "anas", name: "أنس خالد", serviceIds: ["moroccan", "relax"], start: "10:00", end: "22:00", days },
    { id: "omar", name: "عمر ناصر", serviceIds: ["skin", "deep", "relax"], start: "10:00", end: "22:00", days },
    { id: "yousef", name: "يوسف سالم", serviceIds: ["relax", "moroccan", "skin"], start: "10:00", end: "22:00", days },
  ],
};

export function demoBookings(): Booking[] {
  const date = today();
  const rows: [string, string, number, string, Booking["status"]][] = [
    ["10:15", "faisal", 0, "عبدالله القحطاني", "completed"],
    ["11:30", "faisal", 2, "خالد الشهراني", "confirmed"],
    ["10:40", "anas", 1, "محمد السبيعي", "arrived"],
    ["12:40", "anas", 0, "سعد الحربي", "confirmed"],
    ["10:00", "omar", 3, "راشد الدوسري", "completed"],
    ["11:15", "omar", 2, "بندر الغامدي", "confirmed"],
    ["11:00", "yousef", 0, "نايف الزهراني", "confirmed"],
    ["13:00", "yousef", 1, "تركي الشمري", "confirmed"],
  ];
  return rows.map(([time, specialistId, index, customer, status], i) => {
    const service = services[index];
    return {
      id: "booking-" + i, date, time, customer, specialistId, status,
      phone: "050000000" + i, source: i % 2 ? "واتساب" : "الاستقبال",
      serviceId: service.id, serviceName: service.name,
      duration: service.duration, buffer: service.buffer, color: service.color,
    };
  });
}
