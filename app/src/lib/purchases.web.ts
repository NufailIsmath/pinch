/** No purchases in the web preview. */
export type ProPackage = { id: string; period: 'month' | 'year'; price: string; pack: unknown };

const unsupported = async (): Promise<never> => {
  throw new Error('Pinch Pro is bought in the iOS and Android apps');
};

export const proPackages = async (_authId: string | null): Promise<ProPackage[]> => [];
export const buyPro = (_authId: string, _pack: unknown) => unsupported();
export const restorePro = (_authId: string) => unsupported();
