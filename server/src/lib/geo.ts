import type { Geo } from "../types.js";

const R = 6371;
const rad = (d: number) => (d * Math.PI) / 180;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** ~5 km grid cell, so nearby users share one discovery run. */
export function cellKey(geo: Pick<Geo, "lat" | "lng">) {
  const step = 0.05;
  const lat = (Math.round(geo.lat / step) * step).toFixed(2);
  const lng = (Math.round(geo.lng / step) * step).toFixed(2);
  return `${lat},${lng}`;
}

export function describeArea(geo: Geo) {
  const parts = [geo.city, geo.region, geo.country].filter(Boolean);
  return parts.length ? parts.join(", ") : `${geo.lat.toFixed(3)}, ${geo.lng.toFixed(3)}`;
}
