import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.DATA_DIR = "./data-test-whatsapp";
  process.env.PUBLIC_URL = "https://api.pinch.test";
  process.env.WHATSAPP_TOKEN = "test-token";
  process.env.WHATSAPP_PHONE_NUMBER_ID = "555000";
  process.env.WHATSAPP_APP_SECRET = "test-secret";
  process.env.WHATSAPP_VERIFY_TOKEN = "verify-me";
  require("node:fs").rmSync("./data-test-whatsapp", { recursive: true, force: true });
});

import { checkDevice } from "../src/jobs/hunter.js";
import { api } from "../src/routes.js";
import { store } from "../src/store.js";
import { sendAlerts } from "../src/whatsapp/alerts.js";
import { countryOfNumber } from "../src/whatsapp/bot.js";
import { idle, whatsapp } from "../src/whatsapp/routes.js";

type Sent = { to: string; type: string; text?: { body: string }; interactive?: { type: string; body: { text: string } } };
let sent: Sent[] = [];
const realFetch = globalThis.fetch;

beforeAll(async () => {
  await store.init();
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).includes("graph.facebook.com")) return realFetch(url, init);
    sent.push(JSON.parse(String(init?.body)) as Sent);
    return new Response("{}", { status: 200 });
  });
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => void (sent = []));

let n = 0;
const payload = (from: string, msg: object, id = `wamid.${++n}`) =>
  JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "555000" }, messages: [{ from, id, ...msg }] } }] }] });
const post = async (body: string, secret = "test-secret") => {
  const res = await whatsapp.request("/v1/whatsapp/webhook", {
    method: "POST",
    headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` },
    body,
  });
  await idle();
  return res;
};
const say = (from: string, body: string) => post(payload(from, { type: "text", text: { body } }));
const share = (from: string) => post(payload(from, { type: "location", location: { latitude: 6.9271, longitude: 79.8612 } }));
const PHONE = "94771234567";

describe("whatsapp webhook", () => {
  it("answers Meta's verification only with the right token", async () => {
    const ok = await whatsapp.request("/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=42");
    expect(await ok.text()).toBe("42");
    expect((await whatsapp.request("/v1/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42")).status).toBe(403);
  });

  it("rejects unsigned or wrongly signed messages", async () => {
    expect((await post(payload(PHONE, { type: "text", text: { body: "hi" } }), "wrong")).status).toBe(401);
    expect(sent).toEqual([]);
  });

  it("asks where you are, then answers the question you asked", async () => {
    await say(PHONE, "grocery offers");
    expect(sent[0].interactive?.type).toBe("location_request_message");
    sent = [];
    await share(PHONE);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(PHONE);
    expect(sent[0].text!.body).toMatch(/https:\/\/api\.pinch\.test\/o\/\S+/);
    expect(sent[0].text!.body).toContain("Rs"); // local money from the +94 number
    expect(sent[0].text!.body).toMatch(/Ends |Until /);
  });

  it("handles a redelivered message once", async () => {
    const body = payload(PHONE, { type: "text", text: { body: "help" } }, "wamid.same");
    await post(body);
    await post(body);
    expect(sent).toHaveLength(1);
  });

  it("keeps a watchlist and sends alerts", async () => {
    await say(PHONE, "watch groceries");
    expect(sent[0].text!.body).toContain("Watching *groceries*");
    sent = [];
    await say(PHONE, "list");
    expect(sent[0].text!.body).toContain("• groceries");

    // Deals already shown aren't repeated; forget that to see an alert go out.
    sent = [];
    const id = `wa:${PHONE}`;
    expect(await checkDevice((await store.getDevice(id))!)).toEqual([]);
    await store.upsertDevice(id, { notifiedOfferIds: [] });
    const alerts = await checkDevice((await store.getDevice(id))!);
    expect(alerts.length).toBeGreaterThan(0);
    expect(sent[0].text!.body).toContain("New on your watchlist");

    // After 24 hours only an approved template is allowed, and none is configured.
    sent = [];
    await sendAlerts((await store.getDevice(id))!, alerts, Date.now() + 25 * 3_600_000);
    expect(sent).toEqual([]);

    await say(PHONE, "unwatch Groceries");
    expect((await store.getDevice(id))!.watchlist).toEqual([]);
  });

  it("keeps chats out of the public device API", async () => {
    for (const path of [`/v1/devices/wa:${PHONE}/watchlist`, `/v1/devices/wa:${PHONE}/alerts`, `/v1/devices/wa%3A${PHONE}/watchlist`]) {
      expect((await api.request(path)).status).toBe(404);
    }
    const put = await api.request(`/v1/devices/wa:${PHONE}`, { method: "PUT", headers: { "content-type": "application/json" }, body: "{}" });
    expect(put.status).toBe(404);
  });

  it("remembers bank cards and puts their deals first", async () => {
    await say(PHONE, "card HNB credit card");
    expect(sent[0].text!.body).toContain("HNB");
    sent = [];
    await say(PHONE, "grocery offers");
    expect(sent[0].text!.body.split("\n\n")[1]).toContain("your HNB card");
    await say(PHONE, "remove card hnb");
    expect((await store.getDevice(`wa:${PHONE}`))!.whatsapp!.cards).toEqual([]);
  });

  it("answers in Sinhala or Tamil when that's what you write", async () => {
    await say(PHONE, "සිල්ලර බඩු");
    expect(sent[0].text!.body.split("\n")[0]).toBe("මට හමු වූ දීමනා:");
    sent = [];
    await say(PHONE, "list"); // an English command keeps the chosen language
    expect(sent[0].text!.body).toContain("ලැයිස්තුව");
    sent = [];
    await say(PHONE, "தமிழ்");
    expect(sent[0].text!.body).toContain("சலுகைகளைக்");
    sent = [];
    await say(PHONE, "english");
    expect(sent[0].text!.body).toContain("finds deals near you");
  });

  it("forgets you on STOP", async () => {
    await say(PHONE, "STOP");
    expect(await store.getDevice(`wa:${PHONE}`)).toBeUndefined();
    expect(sent[0].text!.body).toContain("deleted");
  });

  it("guesses the country from the dialling code", () => {
    expect(countryOfNumber(PHONE).countryCode).toBe("LK");
    expect(countryOfNumber("9607712345").countryCode).toBe("MV");
    expect(countryOfNumber("9999999")).toEqual({});
  });
});
