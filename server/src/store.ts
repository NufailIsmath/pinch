import { config } from "./config.js";
import { MemoryRepo } from "./db/memory.js";
import { PgRepo } from "./db/pg.js";
import type { Repo, ScanEntry } from "./db/repo.js";

/** Postgres + PostGIS when DATABASE_URL is set; otherwise a JSON file in DATA_DIR. */
export const store: Repo = config.databaseUrl ? new PgRepo(config.databaseUrl) : new MemoryRepo(config.dataDir);

export const isFresh = (entry: ScanEntry | undefined) =>
  !!entry && Date.now() - entry.fetchedAt < config.cacheTtlMinutes * 60_000;
