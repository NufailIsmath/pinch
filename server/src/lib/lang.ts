/**
 * Sinhala and Tamil: which language someone wrote in, and the words they search with.
 * Translations should be checked by native readers before launch.
 */
export const LANGS = ["en", "si", "ta"] as const;
export type Lang = (typeof LANGS)[number];

/** By script. Returns null for text without Sinhala or Tamil letters (English, numbers). */
export function scriptOf(text: string): "si" | "ta" | null {
  if (/[\u0D80-\u0DFF]/.test(text)) return "si";
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  return null;
}

/** Sinhala / Tamil words -> the English search word they mean. Stems, so endings still match. */
const WORDS: [string[], string][] = [
  [["පීසා", "பீட்சா", "பிட்சா"], "pizza"],
  [["බර්ගර්", "பர்கர்"], "burger"],
  [["කොත්තු", "கொத்து"], "kottu"],
  [["බිරියානි", "பிரியாணி"], "biryani"],
  [["කෑම", "ආහාර", "අවන්හල", "රෑ කෑම", "දවල් කෑම", "உணவு", "சாப்பாடு", "உணவக", "ஹோட்டல் சாப்பாடு"], "food"],
  [["සිල්ලර", "සුපර් මාකට්", "එළවළු", "பலசரக்கு", "மளிகை", "சூப்பர் மார்க்கெட்", "காய்கறி"], "grocery"],
  [["පලතුරු", "பழ"], "fruit"],
  [["කිරි", "பால்"], "milk"],
  [["පාන්", "ரொட்டி", "பாண்"], "bread"],
  [["හාල්", "සහල්", "அரிசி"], "rice"],
  [["බිත්තර", "முட்டை"], "eggs"],
  [["කෝපි", "காபி", "கோப்பி"], "coffee"],
  [["කේක්", "கேக்"], "cake"],
  [["ඇඳුම්", "ආඩයිත්තම්", "ஆடை", "துணி", "உடை"], "clothes"],
  [["සපත්තු", "காலணி", "செருப்பு"], "shoes"],
  [["දුරකථන", "ෆෝන්", "தொலைபேசி", "போன்"], "phone"],
  [["රූපලාවන්‍ය", "සැලෝන්", "அழகு", "சலூன்"], "salon"],
  [["බෙහෙත්", "ෆාමසි", "மருந்து", "பார்மசி"], "pharmacy"],
  [["පෙට්‍රල්", "ඩීසල්", "ඉන්ධන", "பெட்ரோல்", "டீசல்", "எரிபொருள்"], "petrol"],
  [["චිත්‍රපට", "சினிமா", "திரைப்பட"], "movie"],
];

/** Append the English words for any Sinhala / Tamil ones, so keyword search works on them. */
export function withEnglish(text: string): string {
  if (!scriptOf(text)) return text;
  const found = WORDS.filter(([local]) => local.some((w) => text.includes(w))).map(([, en]) => en);
  return found.length ? `${text} ${found.join(" ")}` : text;
}
