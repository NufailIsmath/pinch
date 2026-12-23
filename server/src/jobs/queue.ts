import { store } from "../store.js";
import type { Category, Geo } from "../types.js";

/** Slow work the API hands to the worker. Queueing only: the worker does it (see worker.ts). */

export type ScanPayload = { geo: Geo; category: Category; radiusKm: number; keywords?: string[] };

export const queueScan = (key: string, payload: ScanPayload) => store.enqueue({ key: `scan:${key}`, kind: "scan", payload });

export const queueDeviceCheck = (deviceId: string) => store.enqueue({ key: `device:${deviceId}`, kind: "device", payload: { deviceId } });

export const queuePoll = (accountId: string, delayMs = 0) =>
  store.enqueue({ key: `poll:${accountId}`, kind: "poll", payload: { accountId }, runAt: Date.now() + delayMs });
