(() => {
"use strict";
const NS = "http://www.w3.org/2000/svg";
const app = document.getElementById("app");
const tip = document.getElementById("tip");
let NEWS = { deals: {}, week: [] };
let ANALYSIS = { deals: {} };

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
function lineChart({ x: xs, series, yFormat, xFormat = (v) => v, height = 260, zero = null, yMin = null, yMax = null, width = 640, marks = [] }) {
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
  const markAt = new Map();
  for (const m of marks) {                                  // headlines, pinned to the first trading day on or after them
    const i = xs.findIndex((v) => v >= m.d); if (i < 0) continue;
    if (!markAt.has(i)) markAt.set(i, []);
    markAt.get(i).push(m);
  }
  hover(hit, (e) => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, xs.length - 1)))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    const near = [...markAt.entries()].filter(([j]) => Math.abs(j - i) <= 1).flatMap(([, ms]) => ms);
    return `<b>${esc(xFormat(xs[i]))}</b>` + series.map((se) => `${esc(se.name)}: ${ok(se.values[i]) ? yFormat(se.values[i]) : "n/a"}`).join("<br>")
      + near.slice(0, 2).map((m) => `<span class="tip-news">${esc(m.t)} <i>${esc(m.src)}</i></span>`).join("");
  });
  hit.addEventListener("pointerleave", () => cross.setAttribute("visibility", "hidden"));
  for (const [i] of markAt) svg.append(s("path", { d: `M${(x(i) - 4.5).toFixed(1)} ${T} L${(x(i) + 4.5).toFixed(1)} ${T} L${x(i).toFixed(1)} ${T + 7} Z`, class: "newsmark" }));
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
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Completion chance priced by the market against the fitted model, one row per deal" });
  for (const t of ticks(lo, 1, 5)) {
    svg.append(s("line", { x1: x(t), x2: x(t), y1: T - 8, y2: H - B, class: "axis" }));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": "middle" }, pct(t, 0)));
  }
  svg.append(s("text", { x: W - R + 10, y: T - 10 }, "Gap"));
  rows.forEach((d, i) => {
    const y = T + i * rowH + rowH / 2, xm = x(d.implied_prob), xr = x(d.model_prob), gap = d.model_prob - d.implied_prob;
    const g = s("g", { class: "row", tabindex: 0, role: "button", "data-tk": d.ticker, "aria-label": `${d.target}${d.gulf_link !== "none" ? ", Gulf-backed" : ""}: market ${pct(d.implied_prob, 0)}, fitted model ${pct(d.model_prob, 0)}. Open details` });
    linkHover(g, d.ticker);
    g.append(s("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, class: "hit" }));
    g.append(s("text", { x: L - 14, y: y + 5, "text-anchor": "end", class: "label" + (d.gulf_link !== "none" ? " gulf-name" : "") }, d.target));
    g.append(s("line", { x1: Math.min(xm, xr), x2: Math.max(xm, xr), y1: y, y2: y, class: "gapline" }));
    g.append(s("circle", { cx: xr, cy: y, r: 6, class: "mring" }));
    g.append(s("circle", { cx: xm, cy: y, r: 6.5, class: "price" }));
    g.append(s("text", { x: W - R + 10, y: y + 5, class: "value" }, (gap >= 0 ? "+" : "−") + Math.abs(gap * 100).toFixed(0) + " pts"));
    hover(g, `<b>${esc(d.target)}</b>Market ${pct(d.implied_prob, 0)} · fitted model ${pct(d.model_prob, 0)}<br>Hand-set rule ${pct(d.rule_prob, 0)}`);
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

// ------------------------------------------------------------------ linked highlight
/** Point at a deal anywhere and it lights up on the board, the odds chart, the book and the
 *  reaction table together. */
function highlight(tk) {
  document.body.classList.toggle("hl-on", !!tk);
  document.querySelectorAll("[data-tk]").forEach((e) => e.classList.toggle("hl", e.dataset.tk === tk));
}
function linkHover(node, tk) {
  node.addEventListener("pointerenter", () => highlight(tk));
  node.addEventListener("pointerleave", () => highlight(null));
  node.addEventListener("focus", () => highlight(tk));
  node.addEventListener("blur", () => highlight(null));
}

// ------------------------------------------------------------------ the maths used in the browser
const CAP = 0.20;
function halfKelly(p, gain, loss) { return gain > 0 && loss > 0 ? Math.max(0, Math.min(CAP, 0.5 * (p / loss - (1 - p) / gain))) : 0; }
function invNorm(p) {                       // Acklam's approximation of the normal quantile
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  p = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
function rng(seed) {                         // small seeded generator, so the same book gives the same picture
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
/** The same Monte Carlo as the Python run: one shared market shock links the deal breaks. */
function simulate(pos, n = 6000, rho = 0.25, seed = 7) {
  const r = rng(seed);
  const gauss = () => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
  const th = pos.map((q) => invNorm(q.p)), out = new Float64Array(n), sr = Math.sqrt(rho), si = Math.sqrt(1 - rho);
  for (let k = 0; k < n; k++) {
    const m = gauss(); let tot = 0;
    for (let j = 0; j < pos.length; j++) tot += pos[j].w * (sr * m + si * gauss() < th[j] ? pos[j].gain : -pos[j].loss);
    out[k] = tot;
  }
  const sorted = Float64Array.from(out).sort();
  const worst = sorted.slice(0, Math.max(1, Math.floor(0.05 * n)));
  let lo = sorted[Math.floor(0.001 * n)], hi = sorted[Math.min(n - 1, Math.floor(0.999 * n))];
  if (hi - lo < 1e-6) { lo -= 0.01; hi += 0.01; }
  const edges = Array.from({ length: 31 }, (_, i) => lo + (hi - lo) * i / 30), counts = new Array(30).fill(0);
  for (const v of out) counts[Math.max(0, Math.min(29, Math.floor((v - lo) / (hi - lo) * 30)))]++;
  return { n, expected: out.reduce((a, b) => a + b, 0) / n, p_loss: out.filter((v) => v < 0).length / n,
    es5: worst.reduce((a, b) => a + b, 0) / worst.length, best_case: pos.reduce((a, q) => a + q.w * q.gain, 0), hist: { edges, counts } };
}

// ------------------------------------------------------------------ drawer
const drawer = document.getElementById("drawer"), drawerBody = document.getElementById("drawer-body"), scrim = document.getElementById("scrim");
let lastFocus = null;
const PANEL_KEYS = ["deal", "company", "analysis", "writeup"];
function setParam(k, v) {
  const u = new URL(location.href);
  if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  history.replaceState(null, "", u);
}
function openDrawer(node, param) {
  lastFocus = document.activeElement;
  for (const k of PANEL_KEYS) setParam(k, null);           // one panel in the address at a time
  if (param) setParam(param[0], param[1]);
  app.inert = true;
  drawerBody.replaceChildren(node);
  scrim.hidden = false; requestAnimationFrame(() => scrim.classList.add("on"));
  drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); drawer.scrollTop = 0; drawer.focus();
}
function closeDrawer() {
  for (const k of PANEL_KEYS) setParam(k, null);
  app.inert = false;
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
    const f = [...drawer.querySelectorAll("button, a[href], input, summary, [tabindex]:not([tabindex='-1'])")].filter((n) => !n.closest("[hidden]"));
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
// ------------------------------------------------------------------ analysis, events, model
const fmtWhen = (e) => {
  const d = new Date(e.date + "T00:00:00Z"), y = d.getUTCFullYear(), m = d.getUTCMonth();
  if (e.precision === "quarter") return `Q${Math.floor(m / 3) + 1} ${y}`;
  if (e.precision === "half") return `${m < 6 ? "H1" : "H2"} ${y}`;
  if (e.precision === "month") return `By ${d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })} ${y}`;
  return fmtDate(e.date);
};

function analysisDetail(a, d) {
  const para = (t) => h("p", { text: t });
  return h("div", { class: "analysis" },
    h("p", { class: "sub", text: d ? `${d.ticker} · ${d.country} · ${d.sector}` : "" }),
    h("h3", { text: d ? d.target : "" }),
    h("p", { class: "deck", text: a.headline }),
    d && d.status_now ? h("div", { class: "checked" }, h("b", { text: `Status, checked ${fmtDate(d.checked)}` }), h("p", { text: d.status_now })) : null,
    h("h4", { text: "The company" }), para(a.history),
    h("h4", { text: "The deal" }), para(a.deal),
    h("h4", { text: "What it changes" }), para(a.implications),
    h("h4", { text: "What could break it" }), para(a.risks),
    h("div", { class: "view" }, h("h4", { text: `View, ${fmtDate(ANALYSIS.as_of)}` }), para(a.view)),
    h("h4", { text: "What happens next" }), para(a.outlook),
    a.events && a.events.length ? h("ul", { class: "evlist" }, a.events.map((e) => h("li", {}, h("b", { text: fmtWhen(e) }), " ", e.label, e.kind === "expected" ? h("small", { text: " (expected)" }) : null))) : null,
    d ? h("button", { type: "button", class: "more", text: "Open the deal's numbers", onclick: () => openDrawer(dealDetail(d), ["deal", d.ticker]) }) : null,
    h("h4", { text: "Sources" }),
    h("ul", { class: "srcs" }, (a.sources || []).map((u) => h("li", {}, h("a", { href: u, target: "_blank", rel: "noopener", text: new URL(u).hostname.replace(/^www\./, "") })))),
    h("p", { class: "note", text: `Analysis by ${ANALYSIS.author}, a student project. Not investment advice.` }));
}

function writeupDetail(w, d) {
  return h("div", { class: "analysis" },
    h("p", { class: "sub", text: `Deal write-up · ${fmtDate(w.date)}` }),
    h("h3", { text: w.title }),
    ...w.sections.flatMap((s) => [h("h4", { text: s.h }), ...s.p.map((t) => h("p", { text: t }))]),
    d ? h("button", { type: "button", class: "more", text: "Open the deal's numbers", onclick: () => openDrawer(dealDetail(d), ["deal", d.ticker]) }) : null);
}

function analysisSection(deals) {
  const A = ANALYSIS.deals || {};
  const byTk = new Map(deals.map((d) => [d.ticker, d]));
  const open = (tk) => openDrawer(analysisDetail(A[tk], byTk.get(tk)), ["analysis", tk]);
  const W = ANALYSIS.writeup;
  const items = Object.keys(A).filter((tk) => byTk.has(tk)).sort((a, b) => byTk.get(a).target.localeCompare(byTk.get(b).target));
  return h("section", { id: "analysis" },
    h("h2", { class: "sec", text: "Behind each deal" }),
    h("p", { class: "lede", text: `For each company: where it comes from, why the buyer wants it, what could break the deal, and a dated view on whether the spread pays for the risk. Written ${fmtDate(ANALYSIS.as_of)}.` }),
    W ? h("button", { type: "button", class: "feature", "data-tk": W.ticker, onclick: () => openDrawer(writeupDetail(W, byTk.get(W.ticker)), ["writeup", W.ticker]) },
      h("small", { text: "Deal write-up" }), h("b", { text: W.title }), h("span", { text: W.sections[0].p[0] })) : null,
    h("div", { class: "agrid" }, items.map((tk) => {
      const d = byTk.get(tk);
      const b = h("button", { type: "button", class: "acard", "data-tk": tk, onclick: () => open(tk) },
        h("b", {}, d.target, d.gulf_link !== "none" ? h("span", { class: "flag", text: "Gulf" }) : null),
        h("span", { text: A[tk].headline }));
      linkHover(b, tk);
      return b;
    })));
}

function eventsSection(deals) {
  const A = ANALYSIS.deals || {}, byTk = new Map(deals.map((d) => [d.ticker, d]));
  const today = new Date().toISOString().slice(0, 10);
  const ev = [
    ...Object.entries(A).flatMap(([tk, a]) => (a.events || []).map((e) => ({ ...e, tk }))),
    ...(ANALYSIS.market_events || []).map((e) => ({ ...e, precision: "day" })),
  ].filter((e) => e.date >= today).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.precision === "day" ? -1 : 1)));
  if (!ev.length) return null;
  return h("section", { id: "events" },
    h("h2", { class: "sec", text: "Coming up" }),
    h("p", { class: "lede", text: "Dated milestones for the deals on the board, and the rate decisions that change the cost of waiting. Fixed dates are marked confirmed; windows given by the companies are marked expected." }),
    h("ol", { class: "timeline" }, ev.map((e) => {
      const d = e.tk ? byTk.get(e.tk) : null;
      const li = h("li", { "data-tk": e.tk || null, class: e.kind },
        h("time", { datetime: e.date, text: fmtWhen(e) }),
        h("div", {},
          d ? h("button", { type: "button", class: "deal-chip", text: d.target, onclick: () => openDrawer(analysisDetail(A[e.tk], d), ["analysis", e.tk]) }) : h("span", { class: "deal-chip macro", text: "Rates" }),
          h("span", { class: "evt", text: e.label }),
          e.why ? h("small", { text: e.why }) : null),
        h("span", { class: "kind", text: e.kind === "confirmed" ? "Confirmed" : "Expected" }));
      if (e.tk) linkHover(li, e.tk);
      return li;
    })));
}

function calibration(bins) {
  const W = 360, H = 260, L = 46, R = 14, T = 12, B = 40;
  const x = scale(0.4, 1, L, W - R), y = scale(0.4, 1, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Predicted against actual completion rate, out of sample" });
  for (const t of [0.4, 0.6, 0.8, 1]) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(t), y2: y(t), class: "axis" }));
    svg.append(s("text", { x: L - 8, y: y(t) + 5, "text-anchor": "end" }, pct(t, 0)));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": t === 1 ? "end" : "middle" }, pct(t, 0)));
  }
  svg.append(s("line", { x1: x(0.4), y1: y(0.4), x2: x(1), y2: y(1), class: "zero" }));
  svg.append(s("text", { x: (L + W - R) / 2, y: H - 4, "text-anchor": "middle", class: "small" }, "Predicted completion chance"));
  for (const b of bins) {
    const c = s("circle", { cx: x(Math.max(0.4, b.predicted)), cy: y(Math.max(0.4, b.actual)), r: 4 + Math.sqrt(b.n) * 1.4, class: "cal" });
    hover(c, `<b>${b.n} past offers</b>Predicted ${pct(b.predicted, 0)} · actually completed ${pct(b.actual, 0)}`);
    svg.append(c);
  }
  return svg;
}

function modelSection(C) {
  if (!C) return null;
  const sig = (p) => (p < 0.01 ? "**" : p < 0.05 ? "*" : "");
  const L = C.loo;
  const row = (name, s) => h("tr", {}, h("td", { text: name }), h("td", { class: "num", text: fx(s.brier, 3) }), h("td", { class: "num", text: fx(s.logloss, 3) }), h("td", { class: "num", text: s.auc == null ? "n/a" : fx(s.auc, 2) }));
  const sample = h("details", { class: "sample" },
    h("summary", { text: `All ${C.n} past offers in the sample` }),
    h("div", { class: "table-wrap" }, h("table", { class: "why" },
      h("thead", {}, h("tr", {}, h("th", { text: "Target" }), h("th", { text: "Bidder" }), h("th", { text: "Year" }), h("th", { text: "Outcome" }), h("th", { class: "num", text: "Predicted*" }))),
      h("tbody", {}, C.sample.map((r) => h("tr", { class: r.completed ? "" : "failed" },
        h("td", {}, r.check && r.check.startsWith("http") ? h("a", { href: r.check, target: "_blank", rel: "noopener", text: r.target }) : r.target),
        h("td", { text: r.bidder }), h("td", { text: r.year }), h("td", { text: r.why }), h("td", { class: "num", text: pct(r.loo_p, 0) })))))),
    h("p", { class: "note", text: "* Leave-one-out: each offer is predicted by a model fitted on all the others. Linked names have a source checked for this site; the rest are matters of public record." }));
  return h("section", { id: "model" },
    h("h2", { class: "sec", text: "Can past deals predict which offers complete?" }),
    h("p", { class: "lede", text: `The completion chances on this page come from a logistic regression fitted on ${C.n} firm offers for listed European companies since 2012, ${C.n_failed} of which failed. It replaces an earlier rule with hand-set weights; both are kept for comparison.` }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "What moves the odds of completion" }),
        h("p", { class: "cap", text: "Logit coefficients, maximum likelihood. Negative means less likely to complete. ** p < 0.01, * p < 0.05." }),
        h("div", { class: "table-wrap" }, h("table", { class: "why coef" },
          h("thead", {}, h("tr", {}, h("th", { text: "Feature" }), h("th", { class: "num", text: "Coefficient" }), h("th", { class: "num", text: "Std. error" }), h("th", { class: "num", text: "p-value" }), h("th", { class: "num", text: "Odds ratio" }))),
          h("tbody", {}, C.coefficients.map((c) => h("tr", {}, h("td", { text: c.label }), h("td", { class: "num", text: fx(c.coef, 2) + sig(c.p) }), h("td", { class: "num", text: fx(c.se, 2) }), h("td", { class: "num", text: fx(c.p, 3) }), h("td", { class: "num", text: c.name === "const" ? "" : fx(c.odds_ratio, 2) })))))),
        h("p", { class: "note", text: `Likelihood-ratio test against a constant-only model: ${fx(C.lr_stat, 1)} on ${C.lr_df} degrees of freedom, p = ${fx(C.lr_p, 3)}. McFadden pseudo R² ${fx(C.pseudo_r2, 2)}. Predictions on the page use a lightly penalised (ridge) fit, which shrinks the noisier coefficients towards zero.` }),
        h("p", { class: "note", text: "Reading it: an offer that still has to win acceptances from shareholders, such as a German tender offer with a minimum acceptance level, is much less likely to complete than a UK scheme vote or a deal where the bidder already holds a committed majority. Paying in shares also lowers the odds. The positive sign on hostile bids is not significant and comes from a handful of contested bank deals; it should not be read as hostility helping." })),
      h("div", { class: "side" }, h("h3", { text: "Out of sample, how good is it?" }),
        h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Leave-one-out" }), h("th", { class: "num", text: "Brier" }), h("th", { class: "num", text: "Log loss" }), h("th", { class: "num", text: "AUC" }))),
          h("tbody", {}, row("Fitted model", L.model), row("Earlier hand-set rule", L.hand_rule), row("Average completion rate", L.base_rate))),
        h("p", { class: "note", text: "Lower Brier and log loss are better; AUC is the chance that a completed deal is ranked above a failed one. The fitted model ranks deals best and has the lowest log loss; on the Brier score it is level with the hand-set rule." }),
        h("h3", { text: "Calibration" }), calibration(C.calibration),
        h("p", { class: "note", text: "When the model says 90%, about 90% should complete. Circles are groups of past offers, sized by how many." }))),
    h("p", { class: "note limits", text: `Limits: the sample was built by hand. Completed deals come from the site's list of past European takeovers; failed ones were collected from notable cases and checked against sources, so famous failures may be over-represented and the average completion rate in the sample (${pct(C.base_rate, 0)}) is probably lower than in the market as a whole. With ${C.n_failed} failures the estimates are noisy. Possible offers are not in the sample; their chance is scaled down by a stated assumption (×${fx(C.possible_factor, 2)}) for the step from possible to firm.` }),
    sample);
}

/** Two sliders in the deal panel: your own completion chance and break price, and what they do
 *  to the expected return and to the position size. */
function whatIf(d) {
  const gain = d.spread, fb0 = d.fallback / d.offer, hi = Math.min(0.995, d.price / d.offer - 0.005);
  const lo = Math.max(0.2, Math.min(fb0, hi) - 0.25);
  const pIn = h("input", { type: "range", min: 0, max: 100, step: 1, value: Math.round(d.model_prob * 100), "aria-label": "Chance the deal completes" });
  const bIn = h("input", { type: "range", min: Math.round(lo * 1000), max: Math.round(hi * 1000), step: 1, value: Math.round(Math.min(hi, fb0) * 1000), "aria-label": "Break price, as a share of the offer" });
  const pOut = h("output"), bOut = h("output"), res = h("div", { class: "kv" }), railBox = h("div", { class: "rail-big" });
  function upd() {
    const p = +pIn.value / 100, fb = +bIn.value / 1000 * d.offer, loss = Math.max(0, 1 - fb / d.price);
    const exp = p * gain - (1 - p) * loss, years = Math.max(14, d.days_to_close) / 365;
    const perYear = exp > -1 ? Math.pow(1 + exp, 1 / years) - 1 : -1, be = gain + loss > 0 ? loss / (gain + loss) : null;
    pOut.textContent = pct(p, 0); bOut.textContent = `${money(fb, d.currency)}, ${signed(-loss)}`;
    railBox.replaceChildren(rail({ ...d, fallback: fb }, Math.min(0.55, lo - 0.02), Math.max(1.03, d.price / d.offer + 0.02), { W: 480, H: 70, big: true }));
    res.replaceChildren(
      h("div", {}, h("b", { class: exp < 0 ? "neg" : null, text: signed(exp) }), h("span", { text: "Expected return to the close" })),
      h("div", {}, h("b", { class: exp < 0 ? "neg" : null, text: signed(perYear) }), h("span", { text: "Expected return, per year" })),
      h("div", {}, h("b", { text: pct(halfKelly(p, gain, loss), 0) }), h("span", { text: "Position size (half-Kelly)" })),
      h("div", {}, h("b", { text: pct(be, 0) }), h("span", { text: "Break-even completion chance" })));
  }
  pIn.addEventListener("input", upd); bIn.addEventListener("input", upd);
  const reset = h("button", { class: "more", type: "button", text: "Reset to the model", onclick: () => { pIn.value = Math.round(d.model_prob * 100); bIn.value = Math.round(Math.min(hi, fb0) * 1000); upd(); } });
  upd();
  return h("div", { class: "whatif" }, railBox,
    h("label", { class: "slider" }, h("span", { text: "Chance it completes" }), pIn, pOut),
    h("label", { class: "slider" }, h("span", { text: "Break price" }), bIn, bOut),
    res,
    h("p", { class: "note", text: `Starts at the fitted model (${pct(d.model_prob, 0)}) and the model's break price. The market prices ${pct(d.implied_prob, 0)}. Below the break-even chance, holding the deal loses money on average.` }),
    reset);
}

function newsList(items) {
  if (!items.length) return h("p", { class: "note", text: "No recent headlines name this company. The list fills in as news comes out." });
  return h("ul", { class: "news" }, items.map((n) => h("li", {},
    h("a", { href: n.url, target: "_blank", rel: "noopener", text: n.t }),
    h("small", { text: `${n.src}, ${fmtDate(n.d)}` }))));
}

function dealDetail(d) {
  const hist = d.history || [];
  const items = (NEWS.deals || {})[d.ticker] || [];
  const parts = Object.entries(d.risk_parts || {});
  const terms = d.consideration === "stock" ? "paid in the acquirer's shares" : "cash";
  return h("div", {},
    h("p", { class: "sub", text: `${d.ticker} · ${d.country} · ${d.sector}` }),
    h("h3", { text: d.target }),
    h("p", { class: "sub", text: `${d.status === "possible" ? "Possible offer" : "Firm offer"} from ${d.acquirer} (${d.acquirer_country}, ${d.acquirer_type}), ${terms}` }),
    d.gulf_link !== "none" ? h("p", { class: "gulfnote", text: `Gulf capital: ${d.gulf_investor}, ${d.gulf_link === "lead" ? "lead buyer" : "co-investor"}` }) : null,
    d.status_now ? h("div", { class: "checked" }, h("b", { text: `Status, checked ${fmtDate(d.checked)}` }), h("p", { text: d.status_now })) : null,
    (ANALYSIS.deals || {})[d.ticker] ? h("button", { type: "button", class: "more inline", text: "Read the full analysis and view", onclick: () => openDrawer(analysisDetail(ANALYSIS.deals[d.ticker], d), ["analysis", d.ticker]) }) : null,
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: pct(d.spread) }), h("span", { text: `Spread, ${pct(d.annualised)} a year` })),
      h("div", {}, h("b", { text: signed(d.downside) }), h("span", { text: "If the deal breaks" })),
      h("div", {}, h("b", { text: pct(d.implied_prob, 0) }), h("span", { text: "Completion chance priced in" })),
      h("div", {}, h("b", { text: monthYear(d.expected_close) }), h("span", { text: `Expected close, ${Math.round(d.days_to_close)} days` })),
    ),
    h("h4", { text: "What if: change the odds and the break price" }),
    whatIf(d),
    h("h4", { text: "Latest news" }), newsList(items),
    h("h4", { text: "Spread since the announcement" }),
    items.length ? h("p", { class: "cap", text: "Triangles mark days with a headline; hover the chart to read it." }) : null,
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Spread to offer", colour: "var(--s1)", values: hist.map((r) => r.spread) }],
      yFormat: (v) => pct(v, 0), xFormat: dayMonth, height: 220, zero: 0, width: 480, marks: items }),
    h("h4", { text: "Completion chance priced in" }),
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Implied probability", colour: "var(--s1)", values: hist.map((r) => r.p) }],
      yFormat: (v) => pct(v, 0), xFormat: dayMonth, height: 200, yMin: 0, yMax: 1, width: 480 }),
    h("h4", { text: `Completion chance: ${pct(d.model_prob, 0)} fitted, ${pct(d.implied_prob, 0)} priced in` }),
    h("p", { class: "note", text: `From the model fitted on past offers (see the model section). The earlier hand-set rule gives ${pct(d.rule_prob, 0)}.` }),
    h("h4", { text: `Risk score: ${d.risk} of 100` }),
    h("table", { class: "why" }, h("tbody", {}, parts.map(([k, v]) => h("tr", {}, h("td", { text: k[0].toUpperCase() + k.slice(1) }), h("td", { class: "num", text: v + " points" }))))),
    h("p", { class: "note", text: `The risk score feeds the earlier hand-set rule and stays here as a checklist. Beta ${fx(d.beta, 2)}, from ${d.beta_obs} trading days before the undisturbed date.` }),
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
/** A deal as it stood on a past date, rebuilt from its daily history. */
function asOfView(d, date) {
  if (!date) return d;
  const hist = (d.history || []).filter((r) => r.d <= date && ok(r.px));
  if (!hist.length) return { ...d, notYet: true };
  const r = hist[hist.length - 1], days = Math.max(14, (Date.parse(d.expected_close) - Date.parse(r.d)) / 864e5);
  return { ...d, price: r.px, fallback: r.fb, offer: r.o, spread: r.spread, implied_prob: r.p, downside: -Math.max(0, 1 - r.fb / r.px),
    annualised: r.spread > -1 ? Math.pow(1 + r.spread, 365 / days) - 1 : -1, days_to_close: days };
}

function board(deals, onPick) {
  const priced = deals.filter((d) => d.offer && d.price && d.fallback);
  const dates = [...new Set(priced.flatMap((d) => (d.history || []).filter((r) => ok(r.px)).map((r) => r.d)))].sort().slice(-130);
  let asOf = null;
  const lo = Math.max(0.4, Math.min(...priced.map((d) => d.fallback / d.offer)) - 0.03);
  const hi = Math.max(1.03, ...priced.map((d) => d.price / d.offer)) + 0.01;
  const cols = [
    ["target", "Deal", "", (d) => h("td", { class: "co" },
      h("b", {}, d.target, d.status === "possible" ? h("span", { class: "flag soft", text: "possible" }) : null, d.gulf_link !== "none" ? h("span", { class: "flag", text: "Gulf" }) : null),
      h("small", { class: "clip", title: d.acquirer, text: d.acquirer }), d.price > d.offer ? h("small", { class: "above", text: "Trades above the offer: the market expects a higher bid" }) : null)],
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
    const views = priced.filter((d) => !onlyGulf || d.gulf_link !== "none").map((d) => asOfView(d, asOf));
    const rows = views.filter((v) => !v.notYet).sort((a, b) => (val(a, key) > val(b, key) ? 1 : -1) * dir);
    const later = views.filter((v) => v.notYet);
    tbody.classList.toggle("drawn", first); first = false;
    tbody.replaceChildren(...rows.map((v, i) => {
      const d = priced.find((x) => x.ticker === v.ticker);
      const tr = h("tr", { tabindex: 0, "data-tk": v.ticker, "aria-label": `${v.target}: open details` }, cols.map((c) => c[3](v, i)));
      activate(tr, () => onPick(d)); linkHover(tr, v.ticker);
      return tr;
    }), ...(later.length ? [h("tr", { class: "later" }, h("td", { colspan: cols.length, text: `Not yet announced on this date: ${later.map((v) => v.target).join(", ")}.` }))] : []));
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
  // Time scrubber: drag back through recent weeks and watch each spread close in on its offer.
  const scrub = h("input", { type: "range", min: 0, max: Math.max(0, dates.length - 1), step: 1, value: Math.max(0, dates.length - 1), "aria-label": "Date shown on the deal board" });
  const when = h("output", { text: "Today" });
  const play = h("button", { type: "button", class: "play", text: "Replay the last six months" });
  let timer = null;
  const stop = () => { clearInterval(timer); timer = null; play.textContent = "Replay the last six months"; };
  const setDate = (i) => { scrub.value = i; asOf = i >= dates.length - 1 ? null : dates[i]; when.textContent = asOf ? fmtDate(asOf) : "Today"; draw(); };
  scrub.addEventListener("input", () => { stop(); setDate(+scrub.value); });
  play.addEventListener("click", () => {
    if (timer) { stop(); return; }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setDate(0); return; }
    let i = 0; play.textContent = "Pause"; setDate(0);
    timer = setInterval(() => { i += 1; setDate(i); if (i >= dates.length - 1) stop(); }, 70);
  });
  const scrubber = dates.length > 5 ? h("div", { class: "scrubber" }, h("span", { class: "lbl", text: "Prices on" }), when, scrub, play) : null;

  return h("div", { class: "board" },
    h("div", { class: "board-head" },
      h("h2", { text: "The deal board" }),
      h("div", { class: "seg", role: "group", "aria-label": "Show deals" }, segAll, segGulf),
      h("div", { class: "key", "aria-hidden": "true" },
        h("span", {}, h("i", { class: "ring-k" }), "Break price (model)"),
        h("span", {}, h("i", { class: "dot" }), "Today's price"),
        h("span", {}, h("i", { class: "tick" }), "Offer"))),
    scrubber,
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

/** Book builder: tick deals in or out and the Monte Carlo reruns in the browser. */
function bookBuilder(deals, book) {
  const live = deals.filter((d) => ok(d.spread) && ok(d.model_prob) && ok(d.downside) && (book.weights || []).some((w) => w.ticker === d.ticker));
  const on = new Set(live.map((d) => d.ticker));
  const fig = h("div", { class: "figure" }), stats = h("div", { class: "kv" }), tbody = h("tbody"), cashRow = h("tr");
  function run() {
    const pick = live.filter((d) => on.has(d.ticker));
    let w = pick.map((d) => Math.min(CAP, 0.5 * Math.max(0, d.kelly || 0)));
    const tot = w.reduce((a, b) => a + b, 0); if (tot > 1) w = w.map((x) => x / tot);
    const pos = pick.map((d, i) => ({ p: d.model_prob, gain: d.spread, loss: -d.downside, w: w[i] }));
    const res = simulate(pos, 6000, book.rho ?? 0.25);
    const wt = new Map(pick.map((d, i) => [d.ticker, w[i]]));
    tbody.querySelectorAll("tr[data-tk]").forEach((tr) => { tr.lastChild.textContent = on.has(tr.dataset.tk) ? pct(wt.get(tr.dataset.tk) || 0, 0) : "out"; });
    cashRow.replaceChildren(h("td", { text: "Kept in cash" }), h("td", { class: "num", text: pct(1 - w.reduce((a, b) => a + b, 0), 0) }));
    fig.replaceChildren(h("h3", { text: "Return of the book to each deal's close" }), h("p", { class: "cap", text: "Claret bars are losses. Built from your ticked deals, 6,000 simulations." }),
      pos.some((q) => q.w > 0) ? histogram(res) : h("p", { class: "empty", text: "No money is allocated: the ticked deals do not pay for their risk, or none are ticked." }));
    stats.replaceChildren(
      h("div", {}, h("b", { text: signed(res.expected) }), h("span", { text: "Average outcome" })),
      h("div", {}, h("b", { text: signed(res.best_case) }), h("span", { text: "If every deal closes" })),
      h("div", {}, h("b", { text: pct(res.p_loss, 0) }), h("span", { text: "Chance of losing money" })),
      h("div", {}, h("b", { text: signed(res.es5) }), h("span", { text: "Average of the worst 5%" })));
  }
  for (const d of live) {
    const box = h("input", { type: "checkbox", checked: true, "aria-label": `Include ${d.target}` });
    box.addEventListener("change", () => { box.checked ? on.add(d.ticker) : on.delete(d.ticker); run(); });
    const tr = h("tr", { "data-tk": d.ticker }, h("td", {}, h("label", { class: "pick" }, box, d.target)), h("td", { class: "num" }));
    linkHover(tr, d.ticker); tbody.append(tr);
  }
  tbody.append(cashRow); run();
  return h("div", { class: "cols" }, fig,
    h("div", { class: "side" }, h("h3", { text: "Build your own book" }), stats,
      h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Deal" }), h("th", { class: "num", text: "Weight" }))), tbody),
      h("p", { class: "note", text: "A deal gets no money when its spread does not pay for the risk the model sees. Probabilities come from the fitted completion model, not the market: with the market's own odds the average would be close to zero by construction." })));
}

function weekStrip(deals, onPick) {
  const items = NEWS.week || [];
  if (!items.length) return null;
  const byTk = new Map(deals.map((d) => [d.ticker, d]));
  return h("section", { class: "week", "aria-label": "Deal news this week" },
    h("h2", { class: "sec small", text: "This week in the deals" }),
    h("ul", {}, items.map((n) => {
      const d = byTk.get(n.ticker);
      return h("li", { "data-tk": n.ticker },
        d ? h("button", { type: "button", class: "deal-chip", text: d.target, onclick: () => onPick(d) }) : null,
        h("a", { href: n.url, target: "_blank", rel: "noopener", text: n.t }),
        h("small", { text: `${n.src}, ${dayMonth(n.d)}` }));
    })));
}

function render(D) {
  const A = D.arb, deals = A.deals.filter((d) => !d.error), book = A.book, R = A.reaction;
  const pick = (d) => openDrawer(dealDetail(d), ["deal", d.ticker]);
  const med = (a) => { const v = a.filter(ok).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const gulfDeals = deals.filter((d) => d.gulf_link !== "none");

  document.getElementById("stamp").textContent = `Prices ${fmtDate(D.meta.as_of)}`;
  document.getElementById("lead").replaceChildren(...[
    h("h1", { text: `${words(deals.length)} European takeovers are still pending. Here is what each one pays, and what it risks.` }),
    h("div", { class: "intro" },
      h("p", {}, h("b", { text: "The idea. " }), "When a company agrees to be bought, its shares usually trade a little below the offer price. That gap is the price the market charges for two things: the chance the deal falls apart, and the months of waiting until it closes. Reading that gap is called merger arbitrage."),
      h("p", {}, h("b", { text: "The landscape. " }), "Europe is in a wave of take-privates: buyout funds, rival companies and, more and more, Gulf sovereign funds such as ADIA and Mubadala are buying listed European companies. This page follows every pending offer for a listed European company that I track, from an £89 million tin developer to a £14 billion property group."),
      h("p", {}, h("b", { text: "The goal. " }), "To read each deal the way an M&A or event-driven desk would: what the price says about the odds, what history says, and whether the gap pays for the risk. I built it as an econometrics student in Strasbourg aiming for cross-border M&A between the Gulf and Europe. ",
        h("a", { href: "?writeup=DHER.DE", text: "Start with the Delivery Hero write-up" }), "."),
      h("button", { type: "button", class: "intro-more", "aria-expanded": "false", text: "Why these deals, and the goal",
        onclick: (e) => { const box = e.currentTarget.closest(".intro"); const open = box.classList.toggle("open"); e.currentTarget.setAttribute("aria-expanded", String(open)); e.currentTarget.textContent = open ? "Show less" : "Why these deals, and the goal"; } })),
    h("p", {}, "The median deal pays ", h("b", { text: pct(med(deals.map((d) => d.annualised)), 1) + " a year" }), " to wait for the close. ",
      h("b", { text: words(gulfDeals.length) }), gulfDeals.length === 1 ? " has" : " have", " Gulf money in the buyer group. Prices from ",
      h("b", { text: fmtDate(D.meta.as_of) }), ", refreshed every Monday."),
    D.meta.as_of && (Date.now() - Date.parse(D.meta.as_of + "T00:00:00Z")) / 864e5 > 10
      ? h("p", { class: "stale", role: "status", text: `These prices are more than ten days old: the weekly update has not run since ${fmtDate(D.meta.as_of)}.` }) : null].filter(Boolean));

  const boardEl = board(deals, pick);
  const week = weekStrip(deals, pick);
  const closed = A.closed.length ? h("p", { class: "note", text: "Recently completed: " + A.closed.map((c) => `${c.target} (${c.acquirer}, ${money(c.cash_per_share + c.dividend_kept, c.currency)})`).join("; ") + "." }) : null;

  const odds = h("section", { id: "odds" },
    h("h2", { class: "sec", text: "What the market prices in, and what past deals say" }),
    h("p", { class: "lede", text: "A spread can be read as a probability: how far the price has travelled from the break price towards the offer. Set against a model fitted on past offers, the gap shows where the market is more nervous, or more relaxed, than history suggests." }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "Market odds against the fitted model" }),
        h("div", { class: "legend" }, h("span", {}, h("i", { class: "kdot" }), "Priced in by the market"), h("span", {}, h("i", { class: "kring" }), "Fitted model"), h("span", {}, h("i", { class: "kgulf", text: "Bold" }), "Gulf money in the buyer group")),
        h("p", { class: "cap", text: "Top rows: the market is more worried than the model. Select a deal for its details." }), oddsRows(deals, pick)),
      h("div", { class: "side" }, h("h3", { text: "How the two numbers are built" }),
        h("p", { text: "Priced in = (price − break price) ÷ (offer − break price). The break price is the undisturbed share price, moved by the market since then and scaled by the stock's own beta, measured over the year before any news." }),
        h("p", { text: "Fitted model = a logistic regression of completion on six features known on announcement day, estimated on past European offers. The section below shows the coefficients and how well it predicts deals it has not seen." }),
        h("p", { class: "note", text: "The priced-in figure ignores time: on a deal that closes in a year, part of the spread is simply payment for waiting, so long deals look riskier than they are." }))));

  const sim = book.n ? h("section", { id: "simulation" },
    h("h2", { class: "sec", text: "Simulate the whole book, then change it" }),
    h("p", { class: "lede", text: `Each deal is held at half its Kelly size (the bet size that grows money fastest for given odds, halved because the odds are uncertain), capped at ${pct(book.cap, 0)}. The simulation decides which deals close, with failures linked through a shared market shock, because bad news tends to arrive together. Untick a deal to see what it adds.` }),
    bookBuilder(deals, book)) : null;

  const react = R.n ? h("section", { id: "reactions" },
    h("h2", { class: "sec", text: "How the targets moved on the news" }),
    h("p", { class: "lede", text: `Return above the market around the first public news, averaged over ${R.n} deals${R.n_gulf ? `, with the ${R.n_gulf} Gulf-backed deals drawn apart` : ""}. With so few deals this describes; it does not prove.` }),
    h("div", { class: "cols" },
      h("div", { class: "figure" }, h("h3", { text: "Return above the market, trading days around the news" }),
        h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--muted)" }), "All deals"), R.n_gulf ? h("span", {}, h("i", { style: "background:var(--s1)" }), "Gulf-backed") : null),
        lineChart({ x: R.average_path.map((p) => p.t), series: [{ name: "All deals", colour: "var(--muted)", values: R.average_path.map((p) => p.all) },
          ...(R.n_gulf ? [{ name: "Gulf-backed", colour: "var(--s1)", values: R.average_path.map((p) => p.gulf) }] : [])],
          yFormat: (v) => signed(v, 0), xFormat: (t) => (t > 0 ? "+" : "") + t, zero: 0 })),
      h("div", { class: "side" }, h("h3", { text: "Premium, and how much of it came on day one" }),
        h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Target" }), h("th", { class: "num", text: "Premium" }), h("th", { class: "num", text: "Day one" }))),
          h("tbody", {}, R.deals.map((r) => h("tr", { "data-tk": r.ticker, onpointerenter: () => highlight(r.ticker), onpointerleave: () => highlight(null) }, h("td", { text: r.target }), h("td", { class: "num", text: pct(r.premium, 0) }), h("td", { class: "num", text: ok(r.captured_day1) ? pct(r.captured_day1, 0) + (r.run_up ? "*" : "") : "n/a" }))))),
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
       ["Completion odds are fitted, on a small sample", "The completion chances come from a logistic regression on about ninety past European offers, built by hand. It beats a constant guess out of sample, but with fewer than twenty failures it is a disciplined estimate, not a forecast to trust to the percentage point."],
       ["The break price is a model", "Nobody knows where a stock would trade after a failed deal. The undisturbed price moved by the market is the textbook approach. Failed targets often trade above it, because a bid reveals value, so the downside shown is conservative."],
       ["Annual figures flatter short deals", "A small spread over a few weeks becomes a large yearly number. The time to close is itself uncertain, and delays are the most common way an arbitrage trade disappoints."],
       ["Not investment advice", "This is a student portfolio project that shows a method. Trading costs, borrowing for hedges on share offers, taxes and liquidity are ignored."],
       ["Open source", "All the code and data lists are on GitHub, and every number on this page can be rebuilt with one command."]]
        .map(([t, d]) => h("div", {}, h("dt", { text: t }), h("dd", { text: d })))));

  app.replaceChildren(...[boardEl, week, closed, eventsSection(deals), analysisSection(deals), odds, modelSection(A.completion), sim, react, scr, gulf, method].filter(Boolean));
  const P = new URLSearchParams(location.search);                       // open a shared link
  const dl = deals.find((d) => d.ticker === P.get("deal"));
  const co = D.screener.find((r) => r.ticker === P.get("company"));
  const an = deals.find((d) => d.ticker === P.get("analysis"));
  const wu = ANALYSIS.writeup && P.get("writeup") === ANALYSIS.writeup.ticker;
  if (dl) pick(dl); else if (an && ANALYSIS.deals[an.ticker]) openDrawer(analysisDetail(ANALYSIS.deals[an.ticker], an), ["analysis", an.ticker]);
  else if (wu) openDrawer(writeupDetail(ANALYSIS.writeup, deals.find((d) => d.ticker === ANALYSIS.writeup.ticker)), ["writeup", ANALYSIS.writeup.ticker]);
  else if (co) openDrawer(companyDetail(co), ["company", co.ticker]);
  document.getElementById("foot").replaceChildren(
    h("span", { text: `Built by Mohamad Assaad. Data generated ${D.meta.generated}.` }),
    h("span", { text: "Headlines via Yahoo Finance, linked to each publisher." }),
    h("a", { id: "repo-link", href: "https://github.com/Daassa05/takeover-radar", text: "Code and data on GitHub" }));
}

const news = fetch("data/news.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const analysis = fetch("data/analysis.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
fetch("data/radar.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((D) => Promise.all([news, analysis]).then(([N, An]) => { if (N && N.deals) NEWS = N; if (An && An.deals) ANALYSIS = An; render(D); }))
  .catch(() => app.replaceChildren(h("div", { class: "board" }, h("p", { class: "empty", text: "The data for this page has not been built yet. It appears after the next weekly run." }))));
})();
