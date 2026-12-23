import { Hono } from "hono";
import { config } from "./config.js";
import { esc, page } from "./lib/html.js";

/** Privacy, terms and support pages. App Store review and Meta app review ask for these URLs. */
export const pages = new Hono();

const contact = () =>
  config.supportEmail ? `<a href="mailto:${esc(config.supportEmail)}">${esc(config.supportEmail)}</a>` : "the address listed with the app in the store";

const style = `<style>h2{font-size:20px;margin:32px 0 8px}p a,li a{color:inherit}</style>`;
const doc = (title: string, body: string) => page(title, `<h1>${title}<i>.</i></h1>${body}<small><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/support">Support</a></small>`, style);

pages.get("/privacy", (c) =>
  c.html(
    doc(
      "Privacy",
      `<p>What Pinch keeps, why, and how to remove it.</p>
<h2>What we keep</h2>
<ul>
<li><b>Location:</b> used to find deals near you. Your phone or chat's last location is stored so watchlist alerts work.</li>
<li><b>Watchlist, preferences, app language and notification token:</b> to send the alerts you asked for.</li>
<li><b>Account (optional):</b> if you sign in with Apple, Google or an email code, your email, name, saved deals and whether you have Pinch Pro.</li>
<li><b>WhatsApp (optional):</b> if you message us, your number, location and watchlist.</li>
<li><b>Deal activity:</b> that a deal was viewed, saved or its directions opened, so shops can see totals. Shops never see who.</li>
<li><b>Feedback and reports:</b> your answer about a deal, with a scrambled (keyed hash) form of your network address to limit abuse.</li>
</ul>
<h2>Who else processes it</h2>
<ul>
<li>An AI provider (Anthropic or Google) receives your search words and approximate area to find deals.</li>
<li>Supabase for sign-in, and RevenueCat with Apple or Google for Pinch Pro purchases. Payment details never reach us.</li>
<li>Apple and Google for sign-in, maps and notifications; Meta for WhatsApp and for reading shops' public posts.</li>
</ul>
<p>We don't sell your data or show third-party ads.</p>
<h2>Deleting it</h2>
<ul>
<li>Signed in: Settings → Delete account. This removes your data and your sign-in record. A subscription is cancelled separately, in your App Store or Google Play settings.</li>
<li>WhatsApp: send <b>STOP</b>.</li>
<li>Anything else: write to ${contact()}.</li>
</ul>`,
    ),
  ),
);

pages.get("/terms", (c) =>
  c.html(
    doc(
      "Terms",
      `<p>Pinch finds offers that shops publish and shows them to you.</p>
<h2>Check with the shop</h2><p>Deals are collected automatically and can be wrong, changed or ended. The shop's terms decide. Check the price before you buy.</p>
<h2>Fair use</h2><p>Don't misuse the service: no automated scraping, fake feedback or attempts to disrupt it.</p>
<h2>Shops and brands</h2><p>Names and posts belong to their owners. A shop can ask for a listing to be removed by writing to ${contact()}.</p>
<h2>Pinch Pro</h2>
<p>Pinch Pro is an optional monthly or annual subscription bought through the App Store or Google Play. The price and period are shown before you pay. It renews automatically unless you cancel at least 24 hours before the period ends; manage or cancel it in your store account settings. Refunds follow the store's rules. Use "Restore purchases" to get it back on a new phone.</p>
<h2>No warranty</h2><p>Pinch is provided as is. To the extent the law allows, we aren't liable for losses from relying on a listed deal.</p>`,
    ),
  ),
);

/** Google Play asks for a web page that explains how to delete an account. */
pages.get("/delete-account", (c) =>
  c.html(
    doc(
      "Delete your account",
      `<h2>In the app</h2><p>Open Pinch, go to <b>Settings</b> and tap <b>Delete account</b>. It takes effect at once.</p>
<h2>Without the app</h2><p>Write to ${contact()} from the email address on your account and ask for it to be deleted. We do it within 30 days.</p>
<h2>What is removed</h2><p>Your sign-in record, email, name, saved deals, watchlist, savings and preferences. Anonymous totals shown to shops and your "still on?" answers hold no name or email. Database backups expire on their own.</p>
<p>A Pinch Pro subscription is not cancelled by deleting the account: cancel it in your App Store or Google Play settings.</p>`,
    ),
  ),
);

pages.get("/support", (c) =>
  c.html(
    doc(
      "Support",
      `<p>Questions, a wrong deal, or a shop asking for removal: write to ${contact()}.</p>
<h2>A deal is wrong</h2><p>Open it in the app and tap <b>Report this deal</b>, or answer <b>It's ended</b>.</p>`,
    ),
  ),
);
