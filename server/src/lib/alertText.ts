/** The words in push alerts, in the phone's language. Have native readers check si and ta. */
export type Lang = "en" | "si" | "ta";

export const ALERT_TEXT = {
  en: {
    title: (discount: string, store: string) => `${discount} at ${store}`,
    away: (km: number) => `${km} km away`,
    moreTitle: "More deals on your watchlist",
    moreBody: (n: number) => `${n} more new offers near you`,
  },
  si: {
    title: (discount: string, store: string) => `${store} හි ${discount}`,
    away: (km: number) => `කි.මී. ${km}ක් දුරින්`,
    moreTitle: "ඔබේ නිරීක්ෂණ ලැයිස්තුවට තවත් දීමනා",
    moreBody: (n: number) => `ඔබ අසල තවත් නව දීමනා ${n}ක්`,
  },
  ta: {
    title: (discount: string, store: string) => `${store} இல் ${discount}`,
    away: (km: number) => `${km} கி.மீ. தொலைவில்`,
    moreTitle: "உங்கள் கண்காணிப்புப் பட்டியலில் மேலும் சலுகைகள்",
    moreBody: (n: number) => `உங்களுக்கு அருகில் மேலும் ${n} புதிய சலுகைகள்`,
  },
} satisfies Record<Lang, unknown>;
