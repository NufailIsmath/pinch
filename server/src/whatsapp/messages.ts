import type { Lang } from "../lib/lang.js";

/** What Pinch says on WhatsApp. Commands stay in English so they work on any keyboard. */
type Messages = {
  help: string;
  whereAreYou: string;
  shareToFind: string;
  textAndLocationOnly: string;
  nothingNearby: string;
  nothingYet: string;
  bestDeals: string;
  searching: string;
  stopped: string;
  cards: (list: string) => string;
  noCards: string;
  watching: (items: string) => string;
  emptyList: string;
  notWatching: (label: string) => string;
  unwatched: (label: string) => string;
  already: (label: string) => string;
  full: (max: number) => string;
  watch: (label: string) => string;
  onNow: string;
  yourCard: (banks: string) => string;
  card: (banks: string) => string;
  code: (code: string) => string;
  /** `days` left; past two weeks the date is clearer. */
  ends: (days: number, date: string) => string;
};

const day = (date: string, locale: string) => new Date(`${date}T12:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short" });

export const MESSAGES: Record<Lang, Messages> = {
  en: {
    help: `*pinch.* finds deals near you.

• Send your location (📎 → Location)
• Ask for anything: "pizza under 2000", "grocery offers"
• *card HNB* – show me that card's deals first
• *remove card HNB*
• *watch Keells* – tell me about new deals
• *unwatch Keells*
• *list* – your watchlist
• *stop* – delete everything I keep about you
• *සිංහල* / *தமிழ்* – change language`,
    whereAreYou: "First, where are you?",
    shareToFind: "Share your location and I'll find that near you.",
    textAndLocationOnly: "I can read text and locations for now.",
    nothingNearby: "Nothing matching nearby right now. Try a wider distance, or send *watch* followed by a store name and I'll tell you when something appears.",
    nothingYet: 'Got your location. I haven\'t found anything close by yet. Ask me for something specific, like "pizza".',
    bestDeals: "Got it. The best deals near you:",
    searching: "Here's what I found:",
    stopped: "Done. I've deleted your location and watchlist, and you won't get any more alerts. Message me any time to start again.",
    cards: (l) => `Your cards: ${l}. Their deals come first.`,
    noCards: "No cards saved.",
    watching: (l) => `You're watching:\n${l}`,
    emptyList: "Your watchlist is empty. Try *watch Keells*.",
    notWatching: (x) => `You weren't watching "${x}". Send *list* to see what you are.`,
    unwatched: (x) => `Stopped watching ${x}.`,
    already: (x) => `You're already watching ${x}.`,
    full: (n) => `That's the most I can watch (${n}). Remove one with *unwatch* first.`,
    watch: (x) => `Watching *${x}*. I'll message you about new deals. Reply STOP to end.`,
    onNow: "On right now:",
    yourCard: (b) => `your ${b} card`,
    card: (b) => `${b} card`,
    code: (c) => `code ${c}`,
    ends: (d, date) => (d < 0 ? "Ended" : d === 0 ? "Ends today" : d === 1 ? "Ends tomorrow" : d <= 14 ? `Ends in ${d} days` : `Until ${day(date, "en-GB")}`),
  },
  si: {
    help: `*pinch.* ඔබ අසල ඇති දීමනා සොයා දෙයි.

• ඔබේ ස්ථානය එවන්න (📎 → Location)
• ඕනෑම දෙයක් අහන්න: "පීසා", "සිල්ලර බඩු"
• *card HNB* – ඒ කාඩ්පතේ දීමනා මුලින් පෙන්වන්න
• *watch Keells* – අලුත් දීමනා දැනුම් දෙන්න
• *unwatch Keells*
• *list* – ඔබේ ලැයිස්තුව
• *stop* – මා තබාගෙන ඇති සියල්ල මකන්න
• *English* / *தமிழ்* – භාෂාව වෙනස් කරන්න`,
    whereAreYou: "මුලින්ම, ඔබ ඉන්නේ කොහේද?",
    shareToFind: "ඔබේ ස්ථානය එවන්න, මම අසලින් සොයා දෙන්නම්.",
    textAndLocationOnly: "දැනට මට කියවිය හැක්කේ පණිවිඩ සහ ස්ථාන පමණයි.",
    nothingNearby: "දැනට අසල ගැළපෙන දීමනා නැත. *watch* සමඟ කඩේ නම එවන්න, දීමනාවක් ආ විට දැනුම් දෙන්නම්.",
    nothingYet: "ඔබේ ස්ථානය ලැබුණා. තවම අසල කිසිවක් හමු වුණේ නැත. \"පීසා\" වැනි යමක් අහන්න.",
    bestDeals: "ඔබ අසල හොඳම දීමනා:",
    searching: "මට හමු වූ දීමනා:",
    stopped: "හරි. ඔබේ ස්ථානය සහ ලැයිස්තුව මකා දැම්මා. තවත් දැනුම්දීම් නොඑනු ඇත. නැවත ඇරඹීමට ඕනෑම වේලාවක පණිවිඩයක් එවන්න.",
    cards: (l) => `ඔබේ කාඩ්පත්: ${l}. ඒවායේ දීමනා මුලින් පෙන්වනවා.`,
    noCards: "කාඩ්පත් සුරැකී නැත.",
    watching: (l) => `ඔබ නිරීක්ෂණය කරන දේ:\n${l}`,
    emptyList: "ඔබේ ලැයිස්තුව හිස්ය. *watch Keells* උත්සාහ කරන්න.",
    notWatching: (x) => `"${x}" ලැයිස්තුවේ නැත. බැලීමට *list* එවන්න.`,
    unwatched: (x) => `${x} නිරීක්ෂණය නැවැත්තුවා.`,
    already: (x) => `${x} දැනටමත් ලැයිස්තුවේ ඇත.`,
    full: (n) => `උපරිමය ${n} යි. මුලින් *unwatch* මගින් එකක් ඉවත් කරන්න.`,
    watch: (x) => `*${x}* නිරීක්ෂණය කරනවා. අලුත් දීමනා ආ විට දන්වන්නම්. නවත්වන්න STOP එවන්න.`,
    onNow: "දැනට ඇති දීමනා:",
    yourCard: (b) => `ඔබේ ${b} කාඩ්පතට`,
    card: (b) => `${b} කාඩ්පතට`,
    code: (c) => `කේතය ${c}`,
    ends: (d, date) => (d < 0 ? "අවසන්" : d === 0 ? "අද අවසන්" : d === 1 ? "හෙට අවසන්" : d <= 14 ? `තව දින ${d} යි` : `${day(date, "si-LK")} දක්වා`),
  },
  ta: {
    help: `*pinch.* உங்களுக்கு அருகிலுள்ள சலுகைகளைக் கண்டுபிடிக்கும்.

• உங்கள் இருப்பிடத்தை அனுப்புங்கள் (📎 → Location)
• எதையும் கேளுங்கள்: "பீட்சா", "மளிகை சலுகைகள்"
• *card HNB* – அந்த அட்டையின் சலுகைகளை முதலில் காட்டு
• *watch Keells* – புதிய சலுகைகளைத் தெரிவி
• *unwatch Keells*
• *list* – உங்கள் பட்டியல்
• *stop* – என்னிடமுள்ள உங்கள் தகவல்களை அழி
• *English* / *සිංහල* – மொழியை மாற்று`,
    whereAreYou: "முதலில், நீங்கள் எங்கே இருக்கிறீர்கள்?",
    shareToFind: "உங்கள் இருப்பிடத்தை அனுப்புங்கள், அருகில் தேடித் தருகிறேன்.",
    textAndLocationOnly: "தற்போது செய்திகளையும் இருப்பிடத்தையும் மட்டுமே என்னால் படிக்க முடியும்.",
    nothingNearby: "இப்போது அருகில் பொருத்தமான சலுகை இல்லை. *watch* உடன் கடையின் பெயரை அனுப்புங்கள், சலுகை வந்ததும் சொல்கிறேன்.",
    nothingYet: "உங்கள் இருப்பிடம் கிடைத்தது. அருகில் இன்னும் எதுவும் கிடைக்கவில்லை. \"பீட்சா\" போன்று ஏதாவது கேளுங்கள்.",
    bestDeals: "உங்களுக்கு அருகிலுள்ள சிறந்த சலுகைகள்:",
    searching: "நான் கண்ட சலுகைகள்:",
    stopped: "சரி. உங்கள் இருப்பிடமும் பட்டியலும் அழிக்கப்பட்டன. இனி அறிவிப்புகள் வராது. மீண்டும் தொடங்க எப்போது வேண்டுமானாலும் செய்தி அனுப்புங்கள்.",
    cards: (l) => `உங்கள் அட்டைகள்: ${l}. அவற்றின் சலுகைகள் முதலில் வரும்.`,
    noCards: "அட்டைகள் எதுவும் சேமிக்கப்படவில்லை.",
    watching: (l) => `நீங்கள் கவனிப்பவை:\n${l}`,
    emptyList: "உங்கள் பட்டியல் காலியாக உள்ளது. *watch Keells* என்று முயலுங்கள்.",
    notWatching: (x) => `"${x}" பட்டியலில் இல்லை. பார்க்க *list* அனுப்புங்கள்.`,
    unwatched: (x) => `${x} கவனிப்பு நிறுத்தப்பட்டது.`,
    already: (x) => `${x} ஏற்கனவே பட்டியலில் உள்ளது.`,
    full: (n) => `அதிகபட்சம் ${n}. முதலில் *unwatch* மூலம் ஒன்றை நீக்குங்கள்.`,
    watch: (x) => `*${x}* கவனிக்கிறேன். புதிய சலுகை வந்ததும் சொல்கிறேன். நிறுத்த STOP அனுப்புங்கள்.`,
    onNow: "இப்போது உள்ள சலுகைகள்:",
    yourCard: (b) => `உங்கள் ${b} அட்டைக்கு`,
    card: (b) => `${b} அட்டைக்கு`,
    code: (c) => `குறியீடு ${c}`,
    ends: (d, date) => (d < 0 ? "முடிந்தது" : d === 0 ? "இன்று முடிகிறது" : d === 1 ? "நாளை முடிகிறது" : d <= 14 ? `இன்னும் ${d} நாட்கள்` : `${day(date, "ta-LK")} வரை`),
  },
};
