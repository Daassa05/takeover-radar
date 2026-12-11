(() => {
"use strict";
const NS = "http://www.w3.org/2000/svg";
const app = document.getElementById("app");
const tip = document.getElementById("tip");

// ------------------------------------------------------------------ helpers
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "text") e.textContent = v; else if (k === "html") e.innerHTML = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
}
function s(tag, attrs, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) e.append(c);
  return e;
}
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const ok = (x) => x != null && isFinite(x);
const pct = (x, d = 1) => !ok(x) ? "n/a" : (x < 0 ? "−" : "") + Math.abs(x * 100).toFixed(d) + "%";
const signed = (x, d = 1) => !ok(x) ? "n/a" : (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(d) + "%";
const bn = (x) => !ok(x) ? "n/a" : x < 1e9 ? "€" + Math.round(x / 1e6) + " m" : "€" + (x / 1e9 >= 100 ? (x / 1e9).toFixed(0) : (x / 1e9).toFixed(1)) + " bn";
const fx = (x, d = 1) => !ok(x) ? "n/a" : x.toFixed(d);
const fmtDate = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "n/a";
const dayMonth = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "n/a";
const monthYear = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "n/a";
const WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
const words = (n) => WORDS[n] ?? String(n);

function money(v, ccy) {
  if (!ok(v)) return "n/a";
  if (ccy === "GBp") return (v >= 100 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2)) + "p";
  const sym = { EUR: "€", USD: "$", CHF: "CHF ", SEK: "SEK ", DKK: "DKK ", NOK: "NOK " }[ccy] ?? ccy + " ";
  return sym + v.toFixed(v >= 100 ? 0 : 2);
}

function showTip(html, x, y) {
  tip.innerHTML = html; tip.classList.add("show");
  const r = tip.getBoundingClientRect();
  let l = x + 14, t = y + 14;
  if (l + r.width > innerWidth - 8) l = x - r.width - 14;
  if (t + r.height > innerHeight - 8) t = y - r.height - 14;
  tip.style.left = Math.max(8, l) + "px"; tip.style.top = Math.max(8, t) + "px";
}
const hideTip = () => tip.classList.remove("show");
function hover(node, html) {
  node.addEventListener("pointermove", (e) => showTip(typeof html === "function" ? html(e) : html, e.clientX, e.clientY));
  node.addEventListener("pointerleave", hideTip);
}
function scale(d0, d1, r0, r1) { const k = (r1 - r0) / ((d1 - d0) || 1); return (v) => r0 + (v - d0) * k; }
function ticks(lo, hi, n = 5) {
  const step0 = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(step0 || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= step0) || step0;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) out.push(+v.toFixed(10)); return out;
}
function activate(node, fn) {
  node.addEventListener("click", fn);
  node.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fn(); } });
}

// ------------------------------------------------------------------ the deal rail
/** One drawing, used everywhere: break price (hollow ring) to offer (tick), today's price as a dot.
 *  `lo` and `hi` are shares of the offer, shared across a set of rails so they can be compared. */
const RAIL_W = () => (innerWidth < 640 ? 160 : 300);
function rail(d, lo, hi, { W = RAIL_W(), H = 30, i = 0, big = false } = {}) {
  const x = scale(lo, hi, 8, W - 8), y = H / 2;
  const b = d.fallback / d.offer, p = d.price / d.offer;
  const xb = x(Math.max(lo, b)), xp = x(Math.min(hi, p)), xo = x(1);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${d.target}: break price ${money(d.fallback, d.currency)}, price ${money(d.price, d.currency)}, offer ${money(d.offer, d.currency)}` });
  svg.style.setProperty("--i", i);
  const track = s("line", { x1: xb, x2: Math.max(xo, xp), y1: y, y2: y, class: "track" });
  track.style.setProperty("--len", Math.abs(Math.max(xo, xp) - xb).toFixed(1));
  svg.append(track);
  if (xp < xo) {
    const reach = s("line", { x1: xp, x2: xo, y1: y, y2: y, class: "reach" });
    reach.style.setProperty("--len", (xo - xp).toFixed(1));
    svg.append(reach);
  }
  svg.append(s("line", { x1: xo, x2: xo, y1: y - (big ? 14 : 9), y2: y + (big ? 14 : 9), class: "offer" }));
  svg.append(s("circle", { cx: xb, cy: y, r: big ? 7 : 5, class: "ring" }));
  svg.append(s("circle", { cx: xp, cy: y, r: big ? 8.5 : 6, class: "price" }));
  if (big) {
    svg.append(s("text", { x: xb, y: H - 2, "text-anchor": "middle" }, `Break ${money(d.fallback, d.currency)}`));
    svg.append(s("text", { x: xp, y: 12, "text-anchor": "middle", style: "fill:var(--ink);font-weight:600" }, `Price ${money(d.price, d.currency)}`));
    svg.append(s("text", { x: xo, y: H - 2, "text-anchor": "end" }, `Offer ${money(d.offer, d.currency)}`));
  }
  return svg;
}

// ------------------------------------------------------------------ charts
function lineChart({ x: xs, series, yFormat, xFormat = (v) => v, height = 260, zero = null, yMin = null, yMax = null, width = 640 }) {
  const W = width, H = height, L = 52, R = 14, T = 12, B = 30;
  const all = series.flatMap((se) => se.values).filter(ok);
  if (!all.length) return h("p", { class: "note", text: "Not enough price history yet." });
  let lo = yMin ?? Math.min(...all, zero ?? Infinity), hi = yMax ?? Math.max(...all, zero ?? -Infinity);
  if (lo === hi) { lo -= 0.01; hi += 0.01; }
  const pad = (hi - lo) * 0.06; if (yMin == null) lo -= pad; if (yMax == null) hi += pad;
  const x = scale(0, Math.max(1, xs.length - 1), L, W - R), y = scale(lo, hi, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (const t of ticks(lo, hi, 4)) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(t), y2: y(t), class: zero != null && Math.abs(t - zero) < 1e-12 ? "zero" : "axis" }));
    svg.append(s("text", { x: L - 8, y: y(t) + 5, "text-anchor": "end" }, yFormat(t)));
  }
  const nT = Math.min(5, xs.length);
  for (let k = 0; k < nT; k++) {
    const i = Math.round(k * (xs.length - 1) / Math.max(1, nT - 1));
    svg.append(s("text", { x: x(i), y: H - 8, "text-anchor": k === 0 ? "start" : k === nT - 1 ? "end" : "middle" }, xFormat(xs[i])));
  }
  for (const se of series) {
    let d = "", pen = false;
    se.values.forEach((v, i) => { if (!ok(v)) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; });
    svg.append(s("path", { d, class: "line", stroke: se.colour }));
  }
  const cross = s("line", { y1: T, y2: H - B, class: "cross", visibility: "hidden" });
  svg.append(cross);
  const hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, class: "hit" });
  hover(hit, (e) => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, xs.length - 1)))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    return `<b>${esc(xFormat(xs[i]))}</b>` + series.map((se) => `${esc(se.name)}: ${ok(se.values[i]) ? yFormat(se.values[i]) : "n/a"}`).join("<br>");
  });
  hit.addEventListener("pointerleave", () => cross.setAttribute("visibility", "hidden"));
  svg.append(hit);
  return svg;
}

/** One row per deal: the completion chance the market prices in (blue dot) against the risk
 *  model (grey ring), sorted by the gap. Replaces a scatter where most deals overlapped. */
function oddsRows(deals, onPick) {
  const rows = deals.filter((d) => ok(d.implied_prob) && ok(d.model_prob))
    .sort((a, b) => (b.model_prob - b.implied_prob) - (a.model_prob - a.implied_prob));
  const lo = Math.max(0, Math.floor(Math.min(...rows.flatMap((d) => [d.implied_prob, d.model_prob])) * 10) / 10 - 0.05);
  const W = 560, rowH = 34, T = 24, B = 34, L = 140, R = 62, H = T + B + rows.length * rowH;
  const x = scale(lo, 1, L, W - R);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Completion chance priced by the market against the risk model, one row per deal" });
  for (const t of ticks(lo, 1, 5)) {
    svg.append(s("line", { x1: x(t), x2: x(t), y1: T - 8, y2: H - B, class: "axis" }));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": "middle" }, pct(t, 0)));
  }
  svg.append(s("text", { x: W - R + 10, y: T - 10 }, "Gap"));
  rows.forEach((d, i) => {
    const y = T + i * rowH + rowH / 2, xm = x(d.implied_prob), xr = x(d.model_prob), gap = d.model_prob - d.implied_prob;
    const g = s("g", { class: "row", tabindex: 0, role: "button", "aria-label": `${d.target}: market ${pct(d.implied_prob, 0)}, risk model ${pct(d.model_prob, 0)}. Open details` });
    g.append(s("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, class: "hit" }));
    g.append(s("text", { x: L - 14, y: y + 5, "text-anchor": "end", class: "label" + (d.gulf_link !== "none" ? " gulf-name" : "") }, d.target));
    g.append(s("line", { x1: Math.min(xm, xr), x2: Math.max(xm, xr), y1: y, y2: y, class: "gapline" }));
    g.append(s("circle", { cx: xr, cy: y, r: 6, class: "ring" }));
    g.append(s("circle", { cx: xm, cy: y, r: 6.5, class: "price" }));
    g.append(s("text", { x: W - R + 10, y: y + 5, class: "value" }, (gap >= 0 ? "+" : "−") + Math.abs(gap * 100).toFixed(0) + " pts"));
    hover(g, `<b>${esc(d.target)}</b>Market ${pct(d.implied_prob, 0)} · risk model ${pct(d.model_prob, 0)}<br>Risk score ${d.risk} of 100`);
    activate(g, () => onPick(d));
    svg.append(g);
  });
  return svg;
}

function histogram(book) {
  const W = 640, H = 300, L = 16, R = 16, T = 14, B = 34;
  const { edges, counts } = book.hist, n = counts.reduce((a, b) => a + b, 0);
  const x = scale(edges[0], edges[edges.length - 1], L, W - R), top = Math.max(...counts) / n;
  const y = scale(0, top * 1.08, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Distribution of simulated returns of the arbitrage book" });
  for (const t of ticks(edges[0], edges[edges.length - 1], 6)) {
    svg.append(s("line", { x1: x(t), x2: x(t), y1: T, y2: H - B, class: Math.abs(t) < 1e-12 ? "zero" : "axis" }));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": "middle" }, signed(t, 0)));
  }
  counts.forEach((c, i) => {
    if (!c) return;
    const x0 = x(edges[i]) + 1, x1 = x(edges[i + 1]) - 1, share = c / n;
    const r = s("rect", { x: x0, y: y(share), width: Math.max(1, x1 - x0), height: H - B - y(share), rx: 2, class: edges[i + 1] <= 0 ? "hbar loss" : "hbar" });
    hover(r, `<b>${signed(edges[i])} to ${signed(edges[i + 1])}</b>${pct(share, 1)} of ${n.toLocaleString("en-GB")} simulations`);
    svg.append(r);
  });
  return svg;
}

// ------------------------------------------------------------------ drawer
const drawer = document.getElementById("drawer"), drawerBody = document.getElementById("drawer-body"), scrim = document.getElementById("scrim");
let lastFocus = null;
function setParam(k, v) {
  const u = new URL(location.href);
  if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  history.replaceState(null, "", u);
}
function openDrawer(node, param) {
  lastFocus = document.activeElement;
  if (param) setParam(param[0], param[1]);
  app.inert = true;
  drawerBody.replaceChildren(node);
  scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add("on"));
  drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); drawer.scrollTop = 0; drawer.focus();
}
function closeDrawer() {
  setParam("deal", null); setParam("company", null); app.inert = false;
  drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); scrim.classList.remove("on"); hideTip();
  setTimeout(() => { if (!drawer.classList.contains("open")) scrim.hidden = true; }, 260);
  if (lastFocus) lastFocus.focus();
}
document.getElementById("drawer-close").addEventListener("click", closeDrawer);
scrim.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => {
  if (!drawer.classList.contains("open")) return;
  if (e.key === "Escape") { closeDrawer(); return; }
  if (e.key === "Tab") {                                   // keep focus inside the open panel
    const f = [...drawer.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])")].filter((n) => !n.closest("[hidden]"));
    if (!f.length) return;
    const firstEl = f[0], lastEl = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === firstEl || document.activeElement === drawer)) { e.preventDefault(); lastEl.focus(); }
    else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); firstEl.focus(); }
  }
});

function copyLink() {
  const b = h("button", { class: "more", type: "button", text: "Copy link to this deal" });
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(location.href); b.textContent = "Link copied"; }
    catch { b.textContent = "Copy the address bar to share this deal"; }
    setTimeout(() => { b.textContent = "Copy link to this deal"; }, 2200);
  });
  return h("p", {}, b);
}
function dealDetail(d) {
  const hist = d.history || [];
  const parts = Object.entries(d.risk_parts || {});
  const terms = d.consideration === "stock" ? "paid in the acquirer's shares" : "cash";
  return h("div", {},
    h("p", { class: "sub", text: `${d.ticker} · ${d.country} · ${d.sector}` }),
    h("h3", { text: d.target }),
    h("p", { class: "sub", text: `${d.status === "possible" ? "Possible offer" : "Firm offer"} from ${d.acquirer} (${d.acquirer_country}, ${d.acquirer_type}), ${terms}` }),
    d.gulf_link !== "none" ? h("p", { class: "gulfnote", text: `Gulf capital: ${d.gulf_investor}, ${d.gulf_link === "lead" ? "lead buyer" : "co-investor"}` }) : null,
    h("div", { class: "rail-big" }, rail(d, Math.min(0.55, d.fallback / d.offer - 0.04), Math.max(1.03, d.price / d.offer + 0.02), { W: 480, H: 70, big: true })),
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: pct(d.spread) }), h("span", { text: `Spread, ${pct(d.annualised)} a year` })),
      h("div", {}, h("b", { text: signed(d.downside) }), h("span", { text: "If the deal breaks" })),
      h("div", {}, h("b", { text: pct(d.implied_prob, 0) }), h("span", { text: "Completion chance priced in" })),
      h("div", {}, h("b", { text: monthYear(d.expected_close) }), h("span", { text: `Expected close, ${Math.round(d.days_to_close)} days` })),
    ),
    h("h4", { text: "Spread since the announcement" }),
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Spread to offer", colour: "var(--s1)", values: hist.map((r) => r.spread) }],
      yFormat: (v) => pct(v, 0), xFormat: dayMonth, height: 220, zero: 0, width: 480 }),
    h("h4", { text: "Completion chance priced in" }),
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Implied probability", colour: "var(--s1)", values: hist.map((r) => r.p) }],
      yFormat: (v) => pct(v, 0), xFormat: dayMonth, height: 200, yMin: 0, yMax: 1, width: 480 }),
    h("h4", { text: `Risk score: ${d.risk} of 100` }),
    h("table", { class: "why" }, h("tbody", {}, parts.map(([k, v]) => h("tr", {}, h("td", { text: k[0].toUpperCase() + k.slice(1) }), h("td", { class: "num", text: v + " points" }))))),
    h("p", { class: "note", text: `The risk model gives ${pct(d.model_prob, 0)}, the market ${pct(d.implied_prob, 0)}. Beta ${fx(d.beta, 2)}, from ${d.beta_obs} trading days before the undisturbed date.` }),
    h("h4", { text: "Conditions" }), h("p", { text: d.conditions || "n/a" }),
    d.notes ? h("p", { class: "note", text: d.notes }) : null,
    h("p", { class: "note", text: `Announced ${fmtDate(d.announced)}. Undisturbed price ${money(d.undisturbed_price, d.currency)} on ${fmtDate(d.undisturbed_date)}, so the offer is a ${pct(d.premium, 0)} premium.` }),
    d.source ? h("p", {}, h("a", { href: d.source, target: "_blank", rel: "noopener", text: "Read the source for the terms" })) : null,
    copyLink(),
  );
}

function companyDetail(c) {
  const g = c.gulf;
  return h("div", {},
    h("p", { class: "sub", text: `${c.ticker} · ${c.country} · ${c.sector}` }),
    h("h3", { text: c.name }),
    c.in_play ? h("p", { class: "gulfnote", text: "Already under offer: it is on the deal board." }) : null,
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: String(g.score) }), h("span", { text: "Gulf fit, out of 100" })),
      h("div", {}, h("b", { text: bn(c.market_cap_eur) }), h("span", { text: "Market value" })),
      h("div", {}, h("b", { text: ok(c.ev_ebitda) ? fx(c.ev_ebitda) + "×" : "n/a" }), h("span", { text: "EV / EBITDA" })),
      h("div", {}, h("b", { text: signed(c.mom_12m, 0) }), h("span", { text: "Share price, 12 months" })),
    ),
    h("h4", { text: "Why this fit score" }),
    h("table", { class: "why" }, h("tbody", {},
      h("tr", {}, h("td", { text: "Sector demand from Gulf investors" }), h("td", { class: "num", text: `${g.sector} of 50` })),
      h("tr", {}, h("td", { text: "Ticket size" }), h("td", { class: "num", text: `${g.size} of 30` })),
      h("tr", {}, h("td", { text: "Market familiarity" }), h("td", { class: "num", text: `${g.market} of 20` })))),
    g.likely_buyers.length ? h("div", {}, h("h4", { text: "Investors focused on this sector" }), h("div", { class: "tags" }, g.likely_buyers.map((b) => h("span", { text: b })))) : null,
    h("h4", { text: "Balance sheet" }),
    h("p", { text: `Net debt / EBITDA ${fx(c.net_debt_ebitda)}×, price to book ${fx(c.pb, 2)}×, P/E ${fx(c.pe)}×, insiders own ${pct(c.insiders, 0)}.` }),
  );
}

// ------------------------------------------------------------------ the board
function board(deals, onPick) {
  const priced = deals.filter((d) => d.offer && d.price && d.fallback);
  const lo = Math.max(0.4, Math.min(...priced.map((d) => d.fallback / d.offer)) - 0.03);
  const hi = Math.max(1.03, ...priced.map((d) => d.price / d.offer)) + 0.01;
  const cols = [
    ["target", "Deal", "", (d) => h("td", { class: "co" },
      h("b", {}, d.target, d.status === "possible" ? h("span", { class: "flag soft", text: "possible" }) : null, d.gulf_link !== "none" ? h("span", { class: "flag", text: "Gulf" }) : null),
      h("small", { class: "clip", title: d.acquirer, text: d.acquirer }))],
    ["spread", "From break to offer", "rail-head", (d, i) => h("td", { class: "rail" }, rail(d, lo, hi, { i }))],
    ["annualised", "Per year", "num", (d) => h("td", { class: "num big" + (d.annualised < 0 ? " neg" : ""), text: pct(d.annualised) })],
    ["spread", "Spread", "num hide-sm", (d) => h("td", { class: "num hide-sm", text: pct(d.spread) })],
    ["downside", "If it breaks", "num hide-sm", (d) => h("td", { class: "num hide-sm", text: signed(d.downside) })],
    ["implied_prob", "Priced in", "num hide-md", (d) => h("td", { class: "num hide-md", text: pct(d.implied_prob, 0) })],
    ["risk", "Risk", "num hide-md", (d) => h("td", { class: "num hide-md", text: d.risk })],
    ["expected_close", "Close", "num hide-md", (d) => h("td", { class: "num hide-md", text: monthYear(d.expected_close) })],
  ];
  const HINT = { annualised: "The spread as a yearly rate, if the deal closes on the expected date",
    spread: "How far the price sits below the offer", downside: "The fall to the break price if the deal fails",
    implied_prob: "The chance of completion implied by today's price", risk: "0 to 100, from the deal's conditions: regulation, offer status, hostility, payment in shares, time to close",
    expected_close: "Expected completion date, from the companies or estimated", target: "Target company and buyer" };
  let key = "annualised", dir = -1, first = true, onlyGulf = false;
  const tbody = h("tbody"), head = h("tr");
  const val = (d, k) => k === "expected_close" ? Date.parse(d[k] || "2100-01-01") : (d[k] ?? -1e9);
  function draw() {
    const rows = priced.filter((d) => !onlyGulf || d.gulf_link !== "none").sort((a, b) => (val(a, key) > val(b, key) ? 1 : -1) * dir);
    tbody.classList.toggle("drawn", first); first = false;
    tbody.replaceChildren(...rows.map((d, i) => {
      const tr = h("tr", { tabindex: 0, "aria-label": `${d.target}: open details` }, cols.map((c) => c[3](d, i)));
      activate(tr, () => onPick(d));
      return tr;
    }));
    head.replaceChildren(...cols.map(([k, label, cls], ci) => {
      if (ci === 1) {
        const W = RAIL_W(), x = scale(lo, hi, 8, W - 8);
        return h("th", { class: "rail-head", scope: "col" }, h("span", { class: "rail-scale" },
          h("span", { style: `left:${(x(lo) / W * 100).toFixed(2)}%`, text: pct(lo, 0) + " of offer" }),
          h("span", { class: "at-offer", style: `left:${(x(1) / W * 100).toFixed(2)}%`, text: "Offer" })));
      }
      return h("th", { class: cls, scope: "col", "aria-sort": k === key ? (dir > 0 ? "ascending" : "descending") : null },
        h("button", { type: "button", text: label, title: HINT[k], "aria-description": HINT[k], onclick: () => { dir = key === k ? -dir : (k === "target" || k === "expected_close" || k === "risk" ? 1 : -1); key = k; draw(); } }));
    }));
  }
  draw();
  const segAll = h("button", { type: "button", "aria-pressed": "true", text: "All deals" });
  const segGulf = h("button", { type: "button", "aria-pressed": "false", text: "Gulf-backed" });
  const setGulf = (v) => { onlyGulf = v; segAll.setAttribute("aria-pressed", String(!v)); segGulf.setAttribute("aria-pressed", String(v)); draw(); };
  segAll.addEventListener("click", () => setGulf(false)); segGulf.addEventListener("click", () => setGulf(true));
  return h("div", { class: "board" },
    h("div", { class: "board-head" },
      h("h2", { text: "The deal board" }),
      h("div", { class: "seg", role: "group", "aria-label": "Show deals" }, segAll, segGulf),
      h("div", { class: "key", "aria-hidden": "true" },
        h("span", {}, h("i", { class: "ring-k" }), "Break price (model)"),
        h("span", {}, h("i", { class: "dot" }), "Today's price"),
        h("span", {}, h("i", { class: "tick" }), "Offer"))),
    h("p", { class: "defs" }, h("b", { text: "Per year" }), " the spread as a yearly rate if the deal closes on time. ",
      h("b", { text: "If it breaks" }), " the fall to the break price. ", h("b", { text: "Priced in" }), " the completion chance in today's price. ",
      h("b", { text: "Risk" }), " a score from 0 to 100 built from the deal's conditions."),
    h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, head), tbody)));
}

function screenerSection(rows) {
  const sectors = [...new Set(rows.map((r) => r.sector))].sort(), countries = [...new Set(rows.map((r) => r.country))].sort();
  const q = h("input", { type: "search", name: "q", autocomplete: "off", spellcheck: "false", placeholder: "Search a company…", "aria-label": "Search a company" });
  const sec = h("select", { "aria-label": "Sector" }, h("option", { value: "", text: "All sectors" }), sectors.map((v) => h("option", { value: v, text: v })));
  const cty = h("select", { "aria-label": "Country" }, h("option", { value: "", text: "All countries" }), countries.map((v) => h("option", { value: v, text: v })));
  const count = h("span", { class: "count", "aria-live": "polite" });
  const tbody = h("tbody");
  let shown = 20;
  const more = h("button", { class: "more", type: "button", text: "Show 50 more", onclick: () => { shown += 50; draw(); } });
  function draw() {
    const term = q.value.trim().toLowerCase();
    const list = rows.filter((r) => (!sec.value || r.sector === sec.value) && (!cty.value || r.country === cty.value) &&
      (!term || r.name.toLowerCase().includes(term) || r.ticker.toLowerCase().includes(term)));
    count.textContent = list.length ? `${list.length} companies` : "No company matches. Clear the search or pick another sector.";
    more.hidden = list.length <= shown;
    tbody.replaceChildren(...list.slice(0, shown).map((r) => {
      const tr = h("tr", { tabindex: 0, "aria-label": `${r.name}: open details` },
        h("td", { class: "co" }, h("b", {}, r.name, r.in_play ? h("span", { class: "flag soft", text: "under offer" }) : null), h("small", { text: `${r.ticker} · ${r.country}` })),
        h("td", { class: "hide-sm", text: r.sector }),
        h("td", { class: "num" }, h("span", { class: "fitbar" }, h("i", { style: `--w:${r.gulf.score}%` }), h("span", { text: r.gulf.score }))),
        h("td", { class: "num", text: bn(r.market_cap_eur) }),
        h("td", { class: "num hide-sm", text: ok(r.ev_ebitda) ? fx(r.ev_ebitda) + "×" : "n/a" }),
        h("td", { class: "num hide-md", text: signed(r.mom_12m, 0) }));
      activate(tr, () => openDrawer(companyDetail(r), ["company", r.ticker]));
      return tr;
    }));
  }
  const P = new URLSearchParams(location.search);
  q.value = P.get("q") || ""; sec.value = sectors.includes(P.get("sector")) ? P.get("sector") : ""; cty.value = countries.includes(P.get("country")) ? P.get("country") : "";
  for (const el of [q, sec, cty]) el.addEventListener("input", () => { shown = 20; setParam("q", q.value.trim()); setParam("sector", sec.value); setParam("country", cty.value); draw(); });
  draw();
  return h("div", { class: "panel" },
    h("div", { class: "filters" }, q, sec, cty, count),
    h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Company" }), h("th", { class: "hide-sm", scope: "col", text: "Sector" }), h("th", { class: "num", scope: "col", text: "Gulf fit" }),
        h("th", { class: "num", scope: "col", text: "Market value" }), h("th", { class: "num hide-sm", scope: "col", text: "EV / EBITDA" }), h("th", { class: "num hide-md", scope: "col", text: "12 months" }))),
      tbody)), more);
}

function render(D) {
  const A = D.arb, deals = A.deals.filter((d) => !d.error), book = A.book, R = A.reaction;
  const pick = (d) => openDrawer(dealDetail(d), ["deal", d.ticker]);
  const med = (a) => { const v = a.filter(ok).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const gulfDeals = deals.filter((d) => d.gulf_link !== "none");

  document.getElementById("stamp").textContent = `Prices ${fmtDate(D.meta.as_of)}`;
  document.getElementById("lead").replaceChildren(...[
    h("h1", { text: `${words(deals.length)} European takeovers are still pending. Here is what each one pays, and what it risks.` }),
    h("p", {}, "The median deal pays ", h("b", { text: pct(med(deals.map((d) => d.annualised)), 1) + " a year" }), " to wait for the close. ",
      h("b", { text: words(gulfDeals.length) }), gulfDeals.length === 1 ? " has" : " have", " Gulf money in the buyer group. Prices from ",
      h("b", { text: fmtDate(D.meta.as_of) }), ", refreshed every Monday."),
    D.meta.as_of && (Date.now() - Date.parse(D.meta.as_of + "T00:00:00Z")) / 864e5 > 10
      ? h("p", { class: "stale", role: "status", text: `These prices are more than ten days old: the weekly update has not run since ${fmtDate(D.meta.as_of)}.` }) : null].filter(Boolean));

  const boardEl = board(deals, pick);
  const closed = A.closed.length ? h("p", { class: "note", text: "Recently completed: " + A.closed.map((c) => `${c.target} (${c.acquirer}, ${money(c.cash_per_share + c.dividend_kept, c.currency)})`).join("; ") + "." }) : null;

  const odds = h("section", { id: "odds" },
    h("h2", { class: "sec", text: "What the market prices in, and what the paperwork says" }),
    h("p", { class: "lede", text: "A spread can be read as a probability: how far the price has travelled from the break price towards the offer. Set against a risk model built from each deal's conditions, the gap shows where the market is more nervous, or more relaxed, than the documents suggest." }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "Market odds against the risk model" }),
        h("div", { class: "legend" }, h("span", {}, h("i", { class: "kdot" }), "Priced in by the market"), h("span", {}, h("i", { class: "kring" }), "Risk model"), h("span", {}, h("i", { class: "kgulf" }), "Gulf money in the buyer group")),
        h("p", { class: "cap", text: "Top rows: the market is more worried than the model. Select a deal for its details." }), oddsRows(deals, pick)),
      h("div", { class: "side" }, h("h3", { text: "How the two numbers are built" }),
        h("p", { text: "Priced in = (price − break price) ÷ (offer − break price). The break price is the undisturbed share price, moved by the market since then and scaled by the stock's own beta, measured over the year before any news." }),
        h("p", { text: `Risk model = a prior of ${pct(A.assumptions.prior.firm, 0)} for a firm offer (${pct(A.assumptions.prior.possible, 0)} for a possible one), minus up to ${pct(A.assumptions.risk_penalty, 0)} for the risk score:` }),
        h("table", { class: "why" }, h("tbody", {}, Object.entries(A.assumptions.risk_weights).map(([k, v]) => h("tr", {}, h("td", { text: k[0].toUpperCase() + k.slice(1) }), h("td", { class: "num", text: v }))))),
        h("p", { class: "note", text: "The prior and the weights are stated assumptions, not fitted values. They make the reasoning visible and easy to challenge." }))));

  const sim = book.n ? h("section", { id: "simulation" },
    h("h2", { class: "sec", text: "Twenty thousand futures for the whole book" }),
    h("p", { class: "lede", text: `Each deal is held at half its Kelly size (the bet size that grows money fastest for given odds, halved because the odds are uncertain), capped at ${pct(book.cap, 0)}. The simulation decides which deals close, with failures linked through a shared market shock, because bad news tends to arrive together.` }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "Return of the book to each deal's close" }), h("p", { class: "cap", text: "Grey bars are losses." }), histogram(book)),
      h("div", { class: "side" }, h("h3", { text: "What the simulation says" }),
        h("div", { class: "kv" },
          h("div", {}, h("b", { text: signed(book.expected) }), h("span", { text: "Average outcome" })),
          h("div", {}, h("b", { text: signed(book.best_case) }), h("span", { text: "If every deal closes" })),
          h("div", {}, h("b", { text: pct(book.p_loss, 0) }), h("span", { text: "Chance of losing money" })),
          h("div", {}, h("b", { text: signed(book.es5) }), h("span", { text: "Average of the worst 5%" }))),
        h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Position" }), h("th", { class: "num", text: "Weight" }))),
          h("tbody", {}, book.weights.filter((w) => w.weight > 0.0005).sort((a, b) => b.weight - a.weight).map((w) =>
            h("tr", {}, h("td", { text: w.target }), h("td", { class: "num", text: pct(w.weight, 0) }))),
            ok(book.cash) ? h("tr", {}, h("td", { text: "Kept in cash" }), h("td", { class: "num", text: pct(book.cash, 0) })) : null)),
        h("p", { class: "note", text: "A deal gets no money when its spread does not pay for the risk the model sees. Probabilities come from the risk model, not the market: with the market's own odds the average would be close to zero by construction." })))) : null;

  const react = R.n ? h("section", { id: "reactions" },
    h("h2", { class: "sec", text: "How the targets moved on the news" }),
    h("p", { class: "lede", text: `Return above the market around the first public news, averaged over ${R.n} deals${R.n_gulf ? `, with the ${R.n_gulf} Gulf-backed deals drawn apart` : ""}. With so few deals this describes; it does not prove.` }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "Return above the market, trading days around the news" }),
        h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1)" }), "All deals"), R.n_gulf ? h("span", {}, h("i", { style: "background:var(--s2)" }), "Gulf-backed") : null),
        lineChart({ x: R.average_path.map((p) => p.t), series: [{ name: "All deals", colour: "var(--s1)", values: R.average_path.map((p) => p.all) },
          ...(R.n_gulf ? [{ name: "Gulf-backed", colour: "var(--s2)", values: R.average_path.map((p) => p.gulf) }] : [])],
          yFormat: (v) => signed(v, 0), xFormat: (t) => (t > 0 ? "+" : "") + t, zero: 0 })),
      h("div", { class: "side" }, h("h3", { text: "Premium, and how much of it came on day one" }),
        h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Target" }), h("th", { class: "num", text: "Premium" }), h("th", { class: "num", text: "Day one" }))),
          h("tbody", {}, R.deals.map((r) => h("tr", {}, h("td", { text: r.target }), h("td", { class: "num", text: pct(r.premium, 0) }), h("td", { class: "num", text: ok(r.captured_day1) ? pct(r.captured_day1, 0) + (r.run_up ? "*" : "") : "n/a" }))))),
        h("p", { class: "note", text: "Day one: the share of the final premium already in the price the day after the first public news." + (R.deals.some((r) => r.run_up) ? " * The price had already risen on reports for weeks before this date, so the figure is not comparable with the others." : "") })))) : null;

  const scr = h("section", { id: "screener" },
    h("h2", { class: "sec", text: "Who could be next: the Gulf-fit screener" }),
    h("p", { class: "lede", text: "Gulf sovereign funds now sit in a growing share of European take-privates, as lead buyer or co-investor. This list ranks today's listed European companies by how closely they match what that money has been buying: sector, ticket size and market. It is for generating ideas, not a forecast." }),
    screenerSection(D.screener));

  const gulf = h("section", { id: "gulf" },
    h("h2", { class: "sec", text: "The Gulf investors behind the screener" }),
    h("div", { class: "investors table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { scope: "col", text: "Investor" }), h("th", { scope: "col", class: "hide-sm", text: "Track record in Europe" }), h("th", { scope: "col", text: "Sectors it buys" }))),
      h("tbody", {}, D.gulf.investors.map((i) => h("tr", {},
        h("td", { class: "co" }, h("b", { text: i.investor }), h("small", { text: `${i.country} · ${i.type}` })),
        h("td", { class: "hide-sm", text: i.european_track_record }),
        h("td", { class: "sectors", text: String(i.focus_sectors).split(";").map((t) => t.trim()).join(", ") })))))));

  const method = h("section", { id: "method" },
    h("h2", { class: "sec", text: "Method and limits" }),
    h("dl", { class: "method" },
      [["Deal terms are curated by hand", "Offer prices, dates, conditions and expected closing dates come from company announcements and press coverage, with a source link on each deal. Some expected closing dates and undisturbed prices are estimates, and the data marks them as such."],
       ["Prices are free and delayed", "Daily closing prices come from Yahoo Finance and are refreshed every Monday. Share offers are revalued every day with the acquirer's price and the exchange rate."],
       ["The break price is a model", "Nobody knows where a stock would trade after a failed deal. The undisturbed price moved by the market is the textbook approach. Failed targets often trade above it, because a bid reveals value, so the downside shown is conservative."],
       ["Annual figures flatter short deals", "A small spread over a few weeks becomes a large yearly number. The time to close is itself uncertain, and delays are the most common way an arbitrage trade disappoints."],
       ["Not investment advice", "This is a student portfolio project that shows a method. Trading costs, borrowing for hedges on share offers, taxes and liquidity are ignored."],
       ["Open source", "All the code and data lists are on GitHub, and every number on this page can be rebuilt with one command."]]
        .map(([t, d]) => h("div", {}, h("dt", { text: t }), h("dd", { text: d })))));

  app.replaceChildren(...[boardEl, closed, odds, sim, react, scr, gulf, method].filter(Boolean));
  const P = new URLSearchParams(location.search);                       // open a shared link
  const dl = deals.find((d) => d.ticker === P.get("deal"));
  const co = D.screener.find((r) => r.ticker === P.get("company"));
  if (dl) pick(dl); else if (co) openDrawer(companyDetail(co), ["company", co.ticker]);
  document.getElementById("foot").replaceChildren(
    h("span", { text: `Built by Mohamad Assaad. Data generated ${D.meta.generated}.` }),
    h("a", { id: "repo-link", href: "https://github.com/Daassa05/takeover-radar", text: "Code and data on GitHub" }));
}

fetch("data/radar.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(render)
  .catch(() => app.replaceChildren(h("div", { class: "board" }, h("p", { class: "empty", text: "The data for this page has not been built yet. It appears after the next weekly run." }))));
})();
