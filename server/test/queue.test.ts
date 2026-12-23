import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-queue";
  require("node:fs").rmSync("./data-test-queue", { recursive: true, force: true });
});

import { config } from "../src/config.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";

describe("web search with AI on", () => {
  it("is queued for the worker, never run inside the request", async () => {
    await store.init();
    Object.assign(config, { aiEnabled: true });
    const network = vi.fn(() => Promise.reject(new Error("the API must not search")));
    vi.stubGlobal("fetch", network);
    const url = "/v1/feed?lat=6.9271&lng=79.8612&countryCode=LK&categories=groceries";
    for (let i = 0; i < 2; i++) expect(await (await api.request(url)).json()).toMatchObject({ offers: [], pending: true });
    expect(network).not.toHaveBeenCalled();
    expect((await store.claimJob())?.kind).toBe("scan");
    expect(await store.claimJob()).toBeUndefined(); // asked twice, queued once
  });
});
