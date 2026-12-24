/**
 * The dashboard a shop sees. The key travels in the address after "#", which browsers
 * never send to the server, so it stays out of access logs. All text is set with textContent.
 */
export const dashboardHead = `<meta name="robots" content="noindex">
<style>
  main{max-width:720px;padding-top:48px}
  h2{font-size:17px;margin:32px 0 12px}
  .tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
  .tile{border:1px solid rgba(127,127,127,.25);border-radius:16px;padding:14px}
  .tile b{display:block;font-size:30px;letter-spacing:-.02em}
  .tile span{color:var(--muted);font-size:14px}
  .chart{display:flex;align-items:flex-end;gap:2px;height:140px;border-bottom:1px solid rgba(127,127,127,.35)}
  .col{flex:1;height:100%;display:flex;align-items:flex-end}
  .col i{display:block;width:100%;background:var(--accent);border-radius:4px 4px 0 0}
  .col:hover,.col:focus{background:rgba(127,127,127,.15);outline:none}
  .axis{display:flex;justify-content:space-between;color:var(--muted);font-size:13px;margin-top:4px}
  #tip{min-height:1.5em;margin:0 0 4px;font-size:14px}
  table{width:100%;border-collapse:collapse;font-size:15px}
  th,td{text-align:right;padding:10px 0 10px 12px;border-bottom:1px solid rgba(127,127,127,.2);font-variant-numeric:tabular-nums}
  th{color:var(--muted);font-weight:500;font-size:13px}
  th:first-child,td:first-child{text-align:left;padding-left:0}
</style>`;

export const dashboardBody = `
<h1 id="name">Your deals<i>.</i></h1>
<p id="status">Loading…</p>
<div id="report" hidden>
  <div class="tiles">
    <div class="tile"><b id="view">0</b><span>Views</span></div>
    <div class="tile"><b id="save">0</b><span>Saves</span></div>
    <div class="tile"><b id="directions">0</b><span>Direction taps</span></div>
  </div>
  <h2>Views per day</h2>
  <p id="tip"></p>
  <div class="chart" id="chart"></div>
  <div class="axis"><span id="from"></span><span id="to"></span></div>
  <h2>By deal</h2>
  <table><thead><tr><th>Deal</th><th>Views</th><th>Saves</th><th>Directions</th></tr></thead><tbody id="rows"></tbody></table>
  <small>Last 30 days, in the Pinch app and on shared links. Each phone or network counts once per deal per day. Days are in UTC.</small>
</div>
<script>
(async () => {
  const $ = (id) => document.getElementById(id);
  const q = new URLSearchParams(location.hash.slice(1));
  const name = q.get("store") || "";
  const res = await fetch("/v1/business/stats?store=" + encodeURIComponent(name), { headers: { authorization: "Bearer " + q.get("key") } }).catch(() => null);
  if (!res || !res.ok) { $("status").textContent = res && res.status === 401 ? "This link isn't valid. Ask us for a new one." : "Couldn't load. Try again."; return; }
  const s = await res.json();
  $("name").firstChild.textContent = name;
  $("status").textContent = s.deals.length ? "How shoppers used your deals." : "Nothing to show yet. Numbers appear once shoppers open your deals.";
  $("report").hidden = false;
  for (const k of ["view", "save", "directions"]) $(k).textContent = s.totals[k].toLocaleString();
  const date = (d) => new Date(d + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const max = Math.max(1, ...s.days.map((d) => d.view));
  for (const d of s.days) {
    const col = document.createElement("div"), bar = document.createElement("i");
    const label = date(d.day) + ": " + d.view + " views, " + d.save + " saves, " + d.directions + " direction taps";
    col.className = "col"; col.tabIndex = 0; col.setAttribute("aria-label", label);
    col.onmouseenter = col.onfocus = col.onclick = () => { $("tip").textContent = label; };
    bar.style.height = (d.view / max) * 100 + "%";
    col.append(bar); $("chart").append(col);
  }
  $("tip").textContent = s.totals.view ? "Busiest day: " + max + " views" : "No views yet";
  $("from").textContent = date(s.days[0].day);
  $("to").textContent = date(s.days[s.days.length - 1].day);
  for (const d of s.deals) {
    const tr = document.createElement("tr");
    for (const v of [d.title, d.view, d.save, d.directions]) { const td = document.createElement("td"); td.textContent = v; tr.append(td); }
    $("rows").append(tr);
  }
})();
</script>`;
