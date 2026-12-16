/**
 * Local currency from location. ISO 3166-1 alpha-2 country -> ISO 4217 currency.
 * Kept in sync with app/src/lib/currency.ts.
 */
const DATA =
  "AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN " +
  "BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:BGN BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL BS:BSD " +
  "BT:BTN BW:BWP BY:BYN BZ:BZD CA:CAD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP CM:XAF CN:CNY CO:COP CR:CRC " +
  "CU:CUP CV:CVE CW:ANG CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP DZ:DZD EC:USD EE:EUR EG:EGP ER:ERN ES:EUR " +
  "ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK " +
  "GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GT:GTQ GU:USD GW:XOF GY:GYD HK:HKD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR " +
  "IL:ILS IM:GBP IN:INR IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF " +
  "KN:XCD KP:KPW KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR " +
  "LY:LYD MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU " +
  "MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NG:NGN NI:NIO NL:EUR NO:NOK NP:NPR " +
  "NR:AUD NZ:NZD OM:OMR PA:PAB PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PR:USD PS:ILS PT:EUR PW:USD PY:PYG " +
  "QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG SE:SEK SG:SGD SI:EUR SK:EUR SL:SLE SM:EUR " +
  "SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:ANG SY:SYP SZ:SZL TC:USD TD:XAF TG:XOF TH:THB TJ:TJS TL:USD TM:TMT " +
  "TN:TND TO:TOP TR:TRY TT:TTD TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD " +
  "VI:USD VN:VND VU:VUV WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:USD";

const BY_COUNTRY = new Map(DATA.split(" ").map((p) => p.split(":") as [string, string]));

let byName: Map<string, string> | null = null;
/** Country name (as reverse geocoders return it, e.g. "Sri Lanka") -> alpha-2 code. */
export function countryCodeFromName(name: string): string | null {
  if (!byName) {
    byName = new Map();
    try {
      const dn = new Intl.DisplayNames(["en"], { type: "region" });
      for (const code of BY_COUNTRY.keys()) {
        const n = dn.of(code);
        if (n) byName.set(n.toLowerCase(), code);
      }
    } catch {
      /* no ICU data: name lookup unavailable */
    }
    for (const [alias, code] of [["usa", "US"], ["united states of america", "US"], ["uk", "GB"], ["england", "GB"], ["uae", "AE"]] as const) {
      byName.set(alias, code);
    }
  }
  return byName.get(name.trim().toLowerCase()) ?? null;
}

export function currencyForCountry(code: string | null | undefined): string | null {
  return code ? BY_COUNTRY.get(code.toUpperCase()) ?? null : null;
}

const ISO = /^[A-Z]{3}$/;

/** Best guess at the shopper's currency: explicit > country code > country name. */
export function localCurrency(geo: { currency?: string; countryCode?: string; country?: string }): string | null {
  const explicit = geo.currency?.toUpperCase();
  if (explicit && ISO.test(explicit)) return explicit;
  return (
    currencyForCountry(geo.countryCode) ??
    (geo.country ? currencyForCountry(countryCodeFromName(geo.country)) : null)
  );
}

export function countryCode(geo: { countryCode?: string; country?: string }): string | null {
  if (geo.countryCode && /^[a-z]{2}$/i.test(geo.countryCode)) return geo.countryCode.toUpperCase();
  return geo.country ? countryCodeFromName(geo.country) : null;
}

/**
 * Rough number of local units per US dollar of shelf price. Only used to make
 * demo-mode prices look plausible; real offers carry the advertised amount.
 */
const DEMO_RATE: Record<string, number> = {
  EUR: 0.95, GBP: 0.8, CHF: 0.9, CAD: 1.4, AUD: 1.5, NZD: 1.7, JPY: 150, CNY: 7, HKD: 7.8, SGD: 1.35,
  INR: 85, LKR: 300, PKR: 280, BDT: 120, NPR: 135, AED: 3.7, SAR: 3.75, QAR: 3.65, KWD: 0.3, BHD: 0.38,
  OMR: 0.38, MYR: 4.5, THB: 35, IDR: 16000, PHP: 58, VND: 25000, KRW: 1400, TWD: 32, ZAR: 18, NGN: 1500,
  KES: 130, EGP: 50, TRY: 35, BRL: 5.5, MXN: 18, ARS: 1000, CLP: 950, COP: 4000, SEK: 10.5, NOK: 11,
  DKK: 7, PLN: 4, CZK: 23, HUF: 380, RON: 4.7, ILS: 3.7, RUB: 95, UAH: 41, MVR: 15.4,
};

/** Demo only: a US-dollar amount as a plausible round amount of local money. */
export function demoAmount(usd: number, currency: string): number {
  const v = usd * (DEMO_RATE[currency] ?? 1);
  if (v < 1) return Math.round(v * 100) / 100; // e.g. 8¢ per litre
  return demoPrice(usd, currency)!;
}

/** Compact money for badges: "$5", "Rs. 1,500", "€0.08". */
export function formatMoney(amount: number, currency: string): string {
  const whole = Number.isInteger(amount);
  try {
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

export function demoPrice(usd: number | null, currency: string): number | null {
  if (usd == null) return null;
  const v = usd * (DEMO_RATE[currency] ?? 1);
  if (v < 20) return Math.round(v * 2) / 2; // .50 steps for small amounts
  const step = v < 200 ? 1 : v < 2000 ? 10 : v < 20000 ? 50 : 1000;
  return Math.round(v / step) * step;
}
