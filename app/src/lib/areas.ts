import type { Geo } from './types';

/** Launch areas people can browse without sharing their location. Points are area centres, approximate. */
const lk = (city: string, lat: number, lng: number): Geo => ({
  lat, lng, city, country: 'Sri Lanka', countryCode: 'LK', currency: 'LKR', timezone: 'Asia/Colombo', manual: true,
});

export const AREAS: Geo[] = [
  lk('Colombo 01 · Fort', 6.9344, 79.8428),
  lk('Colombo 02 · Slave Island', 6.9217, 79.85),
  lk('Colombo 03 · Kollupitiya', 6.9106, 79.8488),
  lk('Colombo 04 · Bambalapitiya', 6.894, 79.856),
  lk('Colombo 05 · Havelock Town', 6.8823, 79.866),
  lk('Colombo 06 · Wellawatte', 6.8741, 79.8612),
  lk('Colombo 07 · Cinnamon Gardens', 6.9108, 79.865),
  lk('Colombo 08 · Borella', 6.9147, 79.8777),
  lk('Colombo 09 · Dematagoda', 6.936, 79.878),
  lk('Colombo 10 · Maradana', 6.9285, 79.864),
  lk('Colombo 11 · Pettah', 6.938, 79.85),
  lk('Colombo 12 · Hulftsdorp', 6.939, 79.859),
  lk('Colombo 13 · Kotahena', 6.948, 79.86),
  lk('Colombo 14 · Grandpass', 6.95, 79.875),
  lk('Colombo 15 · Mutwal', 6.965, 79.865),
  lk('Kandy', 7.2906, 80.6337),
  lk('Galle', 6.0535, 80.221),
  lk('Negombo', 7.2083, 79.8358),
];

export const DEFAULT_AREA = AREAS[2]!;
