import type { Color, Service } from "./model";

type MenuItem = [id: string, name: string, nameEn: string, price: number, duration?: number, description?: string, descriptionEn?: string];

function section(category: string, color: Color, items: MenuItem[]): Service[] {
  return items.map(([id, name, nameEn, price, duration = 0, description, descriptionEn]) => ({
    id: `menu-${id}`, name, nameEn, category, price, duration, buffer: 10, color, active: true,
    ...(description && descriptionEn ? { description, descriptionEn } : {}),
  }));
}

const massage: [string, string, string, (number | null)[]][] = [
  ["swedish", "مساج سويدي", "Swedish Massage", [150, 200, 280]],
  ["shiatsu", "مساج شياتسو", "Shiatsu Massage", [200, 250, 300]],
  ["thai", "مساج تايلندي", "Thai Massage", [200, 250, 300]],
  ["deep-tissue", "مساج الأنسجة العميقة", "Deep Tissue Massage", [200, 250, 300]],
  ["therapeutic", "مساج علاجي", "Therapeutic Massage", [null, 300, 380]],
  ["mixed", "مساج مكس", "Mixed Massage", [200, 250, 300]],
  ["cupping", "مساج بالكؤوس", "Cupping Massage", [null, 250, 300]],
  ["hot-stone", "مساج بالأحجار الساخنة", "Hot Stone Massage", [null, 250, 300]],
  ["bamboo", "مساج بالخيزران", "Bamboo Massage", [null, 250, 300]],
];

const packages: [number, number, number | undefined, string, string][] = [
  [1, 300, 90, "حمام مغربي", "Moroccan bath"],
  [2, 380, 90, "حمام مغربي ملكي", "Royal Moroccan bath"],
  [3, 600, undefined, "حمام مغربي + مانيكير وباديكير", "Moroccan bath + manicure & pedicure"],
  [4, 700, undefined, "حمام مغربي ملكي + مانيكير وباديكير مع تقشير القدمين", "Royal Moroccan bath + manicure & pedicure with foot scrub"],
];

export const priceMenu: Service[] = [
  ...section("جلسات المساج", "mint", massage.flatMap(([id, name, nameEn, prices]) => prices.flatMap((price, index): MenuItem[] => {
    const duration = [45, 60, 90][index];
    return price === null ? [] : [[`${id}-${duration}`, name, nameEn, price, duration]];
  }))),
  ...section("ريفلكسولوجي", "teal", [
    ["foot", "مساج القدمين", "Foot Massage", 120, 30],
    ["head-foot", "مساج الرأس والقدمين", "Head & Foot Massage", 150, 40],
  ]),
  ...section("الحمام المغربي", "blue", [
    ["bath-classic", "حمام مغربي كلاسيكي", "Classic Moroccan Bath", 150],
    ["bath-royal", "حمام مغربي ملكي", "Royal Moroccan Bath", 200],
  ]),
  ...section("العناية بالأظافر", "rose", [
    ["pedicure", "باديكير", "Pedicure", 130], ["manicure", "مانيكير", "Manicure", 130],
    ["nails-traditional", "عناية تقليدية", "Traditional", 180, undefined, "عناية باليدين والقدمين", "Hand & foot care"],
    ["nails-classic", "عناية كلاسيكية", "Classic", 250, undefined, "عناية باليدين والقدمين مع تقشير القدمين", "Hand & foot care with foot scrub"],
  ]),
  ...section("العناية بالبشرة", "lilac", [
    ["facial-quick", "تنظيف سريع", "Quick Facial Cleansing", 90], ["facial-deep", "تنظيف عميق", "Deep Facial Cleansing", 220],
  ]),
  ...section("الواكس", "peach", [
    ["wax-face-neck", "واكس الوجه أو الرقبة", "Face or Neck Wax", 50],
    ["wax-single", "واكس منطقة واحدة", "Single Area Wax", 100],
    ["wax-arms-legs", "واكس الذراعين أو الساقين", "Arms or Legs Wax", 230],
    ["wax-full", "واكس الجسم كامل", "Full Body Wax", 450],
  ]),
  ...section("باقات كبار الزوار", "sand", packages.flatMap(([id, price, duration, description, descriptionEn]): MenuItem[] => [
    [`vip-${id}-swedish`, `باقة ${id} · مساج سويدي`, `VIP Package ${id} · Swedish Massage`, price, duration, description, descriptionEn],
    [`vip-${id}-thai`, `باقة ${id} · مساج تايلندي`, `VIP Package ${id} · Thai Massage`, price, duration, description, descriptionEn],
  ])),
];
