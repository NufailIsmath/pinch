import { Platform } from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

/** Pinch Pro through Apple In-App Purchase / Google Play Billing, via RevenueCat. */

const apiKey = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY : process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
const ENTITLEMENT = process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT || 'pro';

export type ProPackage = { id: string; period: 'month' | 'year'; price: string; pack: PurchasesPackage };

type Sdk = typeof import('react-native-purchases').default;
let sdk: Sdk | null | undefined;
let user: string | null = null;

/** Prices can be read by anyone; a purchase is tied to the signed-in account. */
async function connect(authId: string | null): Promise<Sdk | null> {
  if (sdk === undefined) {
    sdk = null;
    if (apiKey) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const mod = (require('react-native-purchases') as typeof import('react-native-purchases')).default;
        mod.configure({ apiKey, appUserID: authId });
        sdk = mod;
        user = authId;
      } catch {
        sdk = null;
      }
    }
  }
  if (sdk && user !== authId) {
    if (authId) await sdk.logIn(authId);
    else await sdk.logOut().catch(() => {});
    user = authId;
  }
  return sdk;
}

/** The current offering's monthly and annual plans, with the store's own localized prices. */
export async function proPackages(authId: string | null): Promise<ProPackage[]> {
  const s = await connect(authId);
  if (!s) return [];
  const current = (await s.getOfferings()).current;
  const out: ProPackage[] = [];
  for (const [pack, period] of [[current?.monthly, 'month'], [current?.annual, 'year']] as const) {
    if (pack) out.push({ id: pack.identifier, period, price: pack.product.priceString, pack });
  }
  return out;
}

/** True once the store says Pro is active; false if the shopper backed out. */
export async function buyPro(authId: string, pack: PurchasesPackage): Promise<boolean> {
  const s = await connect(authId);
  if (!s) throw new Error('Purchases aren’t set up in this build');
  try {
    const { customerInfo } = await s.purchasePackage(pack);
    return !!customerInfo.entitlements.active[ENTITLEMENT];
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return false;
    throw e;
  }
}

export async function restorePro(authId: string): Promise<boolean> {
  const s = await connect(authId);
  if (!s) throw new Error('Purchases aren’t set up in this build');
  return !!(await s.restorePurchases()).entitlements.active[ENTITLEMENT];
}
