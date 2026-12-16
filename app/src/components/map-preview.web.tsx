export const hasNativeMap = false;

/** No native map on web: StoreMap shows its placeholder card instead. */
export function MapPreview(_: { lat: number; lng: number; name: string }) {
  return null;
}
