import { pollAccount } from "../social/ingest.js";
import { refreshArea } from "../sources/offers.js";
import { store } from "../store.js";
import type { Job } from "../types.js";
import { handle, type Inbound } from "../whatsapp/bot.js";
import { checkDevice } from "./hunter.js";
import type { ScanPayload } from "./queue.js";

async function run(job: Job) {
  switch (job.kind) {
    case "scan": {
      const p = job.payload as ScanPayload;
      await refreshArea(p.geo, p.category, p.radiusKm, p.keywords);
      return;
    }
    case "device": {
      const d = await store.getDevice((job.payload as { deviceId: string }).deviceId);
      if (d) await checkDevice(d);
      return;
    }
    case "poll": {
      const acc = await store.getSocial((job.payload as { accountId: string }).accountId);
      if (acc) await pollAccount({ ...acc, lastPolledAt: null });
      return;
    }
    case "whatsapp":
      // Not retried: a second attempt could send the same replies twice.
      await handle(job.payload as Inbound).catch((e) => console.warn("[whatsapp] could not handle a message", e));
  }
}

/** Do one queued job, if any is due. */
export async function runNext(): Promise<boolean> {
  const job = await store.claimJob();
  if (!job) return false;
  let ok = true;
  try {
    await run(job);
  } catch (e) {
    ok = false;
    console.warn(`[worker] ${job.key} failed:`, (e as Error).message);
  }
  await store.finishJob(job.key, ok);
  return true;
}

/** Everything due now (tests). */
export async function drainJobs() {
  while (await runNext());
}

/** Runs in the worker process only. A few jobs at once, so one slow search doesn't hold up a chat. */
export function startWorker(lanes = 3, idleMs = 1500) {
  let stopped = false;
  const lane = async () => {
    while (!stopped) {
      const busy = await runNext().catch((e) => (console.warn("[worker]", (e as Error).message), false));
      if (!busy) await new Promise((r) => setTimeout(r, idleMs));
    }
  };
  for (let i = 0; i < lanes; i++) void lane();
  console.log("[worker] taking queued jobs");
  return () => {
    stopped = true;
  };
}
