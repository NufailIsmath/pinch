/** Escape text for HTML. */
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The plain, on-brand page used for the business landing and shared deals. */
export const page = (title: string, body: string, head = "") => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Pinch</title>${head}
<style>
  :root{color-scheme:light dark;--ink:#111;--canvas:#fff;--muted:rgba(17,17,17,.6);--accent:#FF5A1F}
  @media (prefers-color-scheme:dark){:root{--ink:#fff;--canvas:#000;--muted:rgba(255,255,255,.6)}}
  body{margin:0;background:var(--canvas);color:var(--ink);font:17px/1.5 -apple-system,system-ui,Segoe UI,Roboto,sans-serif}
  main{max-width:560px;margin:0 auto;padding:72px 24px}
  h1{font-size:40px;letter-spacing:-.02em;margin:0 0 8px}h1 i{color:var(--accent);font-style:normal}
  p{color:var(--muted);margin:0 0 16px}ul{padding-left:20px;color:var(--muted)}li{margin:6px 0}
  a.btn{display:inline-block;margin-top:16px;background:var(--ink);color:var(--canvas);padding:16px 28px;border-radius:999px;text-decoration:none;font-weight:600}
  small{display:block;margin-top:32px;color:var(--muted)}
</style></head><body><main>${body}</main></body></html>`;
