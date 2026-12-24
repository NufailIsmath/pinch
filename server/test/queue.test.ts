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

  it("lets one network start only so many searches an hour", async () => {
    vi.stubEnv("TRUST_PROXY", "true");
    const feed = async (lat: number, ip = "203.0.113.7") =>
      (await (await api.request(`/v1/feed?lat=${lat}&lng=80&countryCode=LK&categories=groceries`, { headers: { "x-forwarded-for": ip } })).json()) as { pending: boolean };
    for (let i = 0; i < 60; i++) expect((await feed(6 + i / 10)).pending).toBe(true);
    expect((await feed(20)).pending).toBe(false);
    expect((await feed(20)).pending).toBe(false); // refused stays refused
    expect((await feed(6)).pending).toBe(true); // one it already started
    expect((await feed(20, "198.51.100.1")).pending).toBe(true); // someone else
  });
});
