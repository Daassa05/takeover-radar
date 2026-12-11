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
const pct = (x, d = 1) => x == null || !isFinite(x) ? "n/a" : (x * 100).toFixed(d) + "%";
const signed = (x, d = 1) => x == null || !isFinite(x) ? "n/a" : (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(d) + "%";
const bn = (x) => x == null || !isFinite(x) ? "n/a" : x < 1e9 ? "€" + Math.round(x / 1e6) + " m" : "€" + (x / 1e9 >= 100 ? (x / 1e9).toFixed(0) : (x / 1e9).toFixed(1)) + " bn";
const fx = (x, d = 1) => x == null || !isFinite(x) ? "n/a" : x.toFixed(d);
const fmtDate = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "n/a";
const monthYear = (d) => d ? new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) : "n/a";

function money(v, ccy) {
  if (v == null || !isFinite(v)) return "n/a";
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
function figure(title, cap, ...body) {
  return h("div", { class: "figure" }, h("h3", { text: title }), cap ? h("p", { class: "cap", text: cap }) : null, ...body);
}

// ------------------------------------------------------------------ charts

/** The deal ladder: for each deal, where the price sits between the break price and the offer. */
function ladder(deals, onPick) {
  const rows = deals.filter((d) => d.offer && d.price && d.fallback);
  const small = innerWidth < 640;
  const W = small ? 420 : 760, rowH = small ? 34 : 40, T = 30, B = 34, L = small ? 128 : 150, R = small ? 58 : 74, H = T + B + rows.length * rowH;
  const lo = Math.min(0.5, ...rows.map((d) => d.fallback / d.offer)) - 0.03;
  const hi = Math.max(1.04, ...rows.map((d) => d.price / d.offer)) + 0.01;
  const x = scale(lo, hi, L, W - R);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Each pending deal: break price, current price and offer, as a share of the offer" });
  for (const t of ticks(lo, hi, 6)) {
    svg.append(s("line", { x1: x(t), x2: x(t), y1: T - 6, y2: H - B, class: Math.abs(t - 1) < 1e-9 ? "zero" : "axis" }));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": "middle" }, (t * 100).toFixed(0) + "%"));
  }
  svg.append(s("text", { x: x(1), y: T - 12, "text-anchor": "middle", class: "strong" }, "Offer"));
  svg.append(s("text", { x: W - R + 10, y: T - 12, "text-anchor": "start" }, "Per year"));
  rows.forEach((d, i) => {
    const y = T + i * rowH + rowH / 2;
    const g = s("g", { class: "row", tabindex: 0, role: "button", "aria-label": `${d.target}: open deal details` });
    g.append(s("rect", { x: 0, y: y - rowH / 2, width: W, height: rowH, class: "hit" }));
    g.append(s("text", { x: L - 14, y: y + 5, "text-anchor": "end", class: "label" }, d.target + (d.status === "possible" ? "*" : "")));
    g.append(s("line", { x1: x(d.fallback / d.offer), x2: x(1), y1: y, y2: y, class: "range" }));
    g.append(s("line", { x1: x(d.price / d.offer), x2: x(1), y1: y, y2: y, class: "upside" }));
    g.append(s("circle", { cx: x(d.fallback / d.offer), cy: y, r: 6, class: "break" }));
    g.append(s("circle", { cx: x(d.price / d.offer), cy: y, r: 7, class: "price" }));
    g.append(s("text", { x: W - R + 10, y: y + 5, class: "value" }, pct(d.annualised, 1)));
    hover(g, () => `<b>${esc(d.target)}</b>Price ${money(d.price, d.currency)} · offer ${money(d.offer, d.currency)}<br>Break price ${money(d.fallback, d.currency)} (${signed(d.downside)})<br>Spread ${pct(d.spread)} · ${pct(d.annualised)} a year`);
    g.addEventListener("click", () => onPick(d));
    g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(d); } });
    svg.append(g);
  });
  return svg;
}

/** Line chart for one or two series sharing one axis, with a crosshair tooltip. */
function lineChart({ x: xs, series, yFormat, xFormat = (v) => v, height = 260, zero = null, yMin = null, yMax = null, width = 560 }) {
  const W = width, H = height, L = 56, R = 18, T = 14, B = 30;
  const all = series.flatMap((se) => se.values).filter((v) => v != null && isFinite(v));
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
    se.values.forEach((v, i) => { if (v == null || !isFinite(v)) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; });
    svg.append(s("path", { d, class: "line", stroke: se.colour }));
  }
  const cross = s("line", { y1: T, y2: H - B, class: "cross", visibility: "hidden" });
  svg.append(cross);
  const hit = s("rect", { x: L, y: T, width: W - L - R, height: H - T - B, class: "hit" });
  hover(hit, (e) => {
    const r = svg.getBoundingClientRect(), px = (e.clientX - r.left) * W / r.width;
    const i = Math.max(0, Math.min(xs.length - 1, Math.round((px - L) / ((W - L - R) / Math.max(1, xs.length - 1)))));
    cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
    return `<b>${esc(xFormat(xs[i]))}</b>` + series.map((se) => `${esc(se.name)}: ${se.values[i] == null ? "n/a" : yFormat(se.values[i])}`).join("<br>");
  });
  hit.addEventListener("pointerleave", () => cross.setAttribute("visibility", "hidden"));
  svg.append(hit);
  return svg;
}

/** Market-implied vs assumed completion probability. */
function probScatter(deals, onPick) {
  const W = 520, H = 440, L = 52, R = 16, T = 16, B = 50;
  const x = scale(0, 1, L, W - R), y = scale(0, 1, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Market-implied versus assumed completion probability per deal" });
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    svg.append(s("line", { x1: x(t), x2: x(t), y1: T, y2: H - B, class: "axis" }));
    svg.append(s("line", { x1: L, x2: W - R, y1: y(t), y2: y(t), class: "axis" }));
    svg.append(s("text", { x: x(t), y: H - B + 20, "text-anchor": "middle" }, pct(t, 0)));
    svg.append(s("text", { x: L - 8, y: y(t) + 5, "text-anchor": "end" }, pct(t, 0)));
  }
  svg.append(s("line", { x1: x(0), y1: y(0), x2: x(1), y2: y(1), class: "zero", "stroke-dasharray": "4 4" }));
  svg.append(s("text", { x: (L + W - R) / 2, y: H - 8, "text-anchor": "middle" }, "Probability priced by the market"));
  svg.append(s("text", { x: x(0.04), y: y(0.95), class: "small" }, "Market more worried than the risk model"));
  svg.append(s("text", { x: x(0.96), y: y(0.06), "text-anchor": "end", class: "small" }, "Market more confident"));
  const pts = deals.filter((d) => d.implied_prob != null);
  const placed = pts.map((d) => [x(d.implied_prob) - 9, y(d.model_prob) - 9, 18, 18]);
  const clash = (b) => b[0] < L || b[0] + b[2] > W - R + 30 || placed.some((p) => b[0] < p[0] + p[2] && p[0] < b[0] + b[2] && b[1] < p[1] + p[3] && p[1] < b[1] + b[3]);
  pts.forEach((d) => {
    const c = s("circle", { cx: x(d.implied_prob), cy: y(d.model_prob), r: 8, class: d.gulf_link === "none" ? "dot" : "dot gulf", tabindex: 0 });
    hover(c, `<b>${esc(d.target)}</b>Market ${pct(d.implied_prob, 0)} · risk model ${pct(d.model_prob, 0)}<br>Risk score ${d.risk}/100`);
    c.addEventListener("click", () => onPick(d));
    svg.append(c);
    const name = d.target.split(" ")[0], w = name.length * 7 + 4, cx = x(d.implied_prob), cy = y(d.model_prob);
    for (const [lx, ly, anchor] of [[cx + 11, cy + 4, "start"], [cx - 11, cy + 4, "end"], [cx, cy - 13, "middle"], [cx, cy + 22, "middle"]]) {
      const bx = anchor === "start" ? lx : anchor === "end" ? lx - w : lx - w / 2, box = [bx, ly - 12, w, 15];
      if (clash(box)) continue;
      placed.push(box); svg.append(s("text", { x: lx, y: ly, "text-anchor": anchor, class: "small" }, name)); break;
    }
  });
  return svg;
}

function histogram(book) {
  const W = 560, H = 300, L = 16, R = 16, T = 14, B = 34;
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
    const r = s("rect", { x: x0, y: y(share), width: Math.max(1, x1 - x0), height: H - B - y(share), rx: 2,
      class: edges[i + 1] <= 0 ? "hbar loss" : "hbar" });
    hover(r, `<b>${signed(edges[i])} to ${signed(edges[i + 1])}</b>${pct(share, 1)} of ${n.toLocaleString("en-GB")} simulations`);
    svg.append(r);
  });
  return svg;
}

// ------------------------------------------------------------------ drawer
const drawer = document.getElementById("drawer"), drawerBody = document.getElementById("drawer-body"), scrim = document.getElementById("scrim");
let lastFocus = null;
function openDrawer(node) {
  lastFocus = document.activeElement;
  drawerBody.replaceChildren(node);
  drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); scrim.hidden = false; drawer.focus();
}
function closeDrawer() {
  drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); scrim.hidden = true; hideTip();
  if (lastFocus) lastFocus.focus();
}
document.getElementById("drawer-close").addEventListener("click", closeDrawer);
scrim.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drawer.classList.contains("open")) closeDrawer(); });

function dealDetail(d) {
  const hist = d.history || [];
  const parts = Object.entries(d.risk_parts || {});
  const terms = d.consideration === "stock" ? "Paid in acquirer shares" : "Cash";
  return h("div", {},
    h("p", { class: "sub", text: `${d.ticker} · ${d.country} · ${d.sector}` }),
    h("h3", { text: d.target }),
    h("p", { class: "sub", text: `${d.status === "possible" ? "Possible offer" : "Firm offer"} from ${d.acquirer} (${d.acquirer_country}, ${d.acquirer_type})` }),
    d.gulf_link !== "none" ? h("p", { class: "gulfnote", text: `Gulf capital: ${d.gulf_investor} (${d.gulf_link === "lead" ? "lead buyer" : "co-investor"})` }) : null,
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: money(d.offer, d.currency) }), h("span", { text: `Offer value · ${terms}` })),
      h("div", {}, h("b", { text: money(d.price, d.currency) }), h("span", { text: `Price, ${fmtDate(d.price_date)}` })),
      h("div", {}, h("b", { text: pct(d.spread) }), h("span", { text: `Spread · ${pct(d.annualised)} a year` })),
      h("div", {}, h("b", { text: money(d.fallback, d.currency) }), h("span", { text: `Break price · ${signed(d.downside)} if it fails` })),
      h("div", {}, h("b", { text: pct(d.implied_prob, 0) }), h("span", { text: "Completion chance priced in" })),
      h("div", {}, h("b", { text: monthYear(d.expected_close) }), h("span", { text: `Expected close · ${Math.round(d.days_to_close)} days` })),
    ),
    h("h4", { text: "Spread since the announcement" }),
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Spread to offer", colour: "var(--s1)", values: hist.map((r) => r.spread) }],
      yFormat: (v) => pct(v, 0), xFormat: monthYear, height: 230, zero: 0, width: 470 }),
    h("h4", { text: "Completion chance priced in" }),
    lineChart({ x: hist.map((r) => r.d), series: [{ name: "Implied probability", colour: "var(--s1)", values: hist.map((r) => r.p) }],
      yFormat: (v) => pct(v, 0), xFormat: monthYear, height: 210, yMin: 0, yMax: 1, width: 470 }),
    h("h4", { text: `Risk score ${d.risk} out of 100` }),
    h("table", { class: "why" }, h("tbody", {}, parts.map(([k, v]) => h("tr", {}, h("td", { text: k[0].toUpperCase() + k.slice(1) }), h("td", { class: "num", text: v + " pts" }))))),
    h("p", { class: "note", text: `Risk model probability ${pct(d.model_prob, 0)} against ${pct(d.implied_prob, 0)} priced by the market. Beta ${fx(d.beta, 2)} from ${d.beta_obs} trading days before the undisturbed date.` }),
    h("h4", { text: "Conditions" }), h("p", { text: d.conditions || "n/a" }),
    d.notes ? h("p", { class: "note", text: d.notes }) : null,
    h("p", { class: "note", text: `Announced ${fmtDate(d.announced)}. Undisturbed price ${money(d.undisturbed_price, d.currency)} on ${fmtDate(d.undisturbed_date)}, so the offer is a ${pct(d.premium, 0)} premium.` }),
    d.source ? h("p", {}, h("a", { href: d.source, target: "_blank", rel: "noopener", text: "Source for the terms" })) : null,
  );
}

function companyDetail(c) {
  const g = c.gulf;
  return h("div", {},
    h("p", { class: "sub", text: `${c.ticker} · ${c.country} · ${c.sector}` }),
    h("h3", { text: c.name }),
    c.in_play ? h("p", { class: "gulfnote", text: "Already under offer: see the arbitrage book." }) : null,
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: String(g.score) }), h("span", { text: "Gulf fit, out of 100" })),
      h("div", {}, h("b", { text: bn(c.market_cap_eur) }), h("span", { text: "Market value" })),
      h("div", {}, h("b", { text: fx(c.ev_ebitda) + "×" }), h("span", { text: "EV / EBITDA" })),
      h("div", {}, h("b", { text: signed(c.mom_12m, 0) }), h("span", { text: "Share price, 12 months" })),
    ),
    h("h4", { text: "Why this fit score" }),
    h("table", { class: "why" }, h("tbody", {},
      h("tr", {}, h("td", { text: "Sector demand from Gulf investors" }), h("td", { class: "num", text: `${g.sector} / 50` })),
      h("tr", {}, h("td", { text: "Ticket size" }), h("td", { class: "num", text: `${g.size} / 30` })),
      h("tr", {}, h("td", { text: "Market familiarity" }), h("td", { class: "num", text: `${g.market} / 20` })))),
    g.likely_buyers.length ? h("div", {}, h("h4", { text: "Investors focused on this sector" }), h("div", { class: "tags" }, g.likely_buyers.map((b) => h("span", { text: b })))) : null,
    h("h4", { text: "Balance sheet" }),
    h("p", { text: `Net debt / EBITDA ${fx(c.net_debt_ebitda)}×, price to book ${fx(c.pb, 2)}×, P/E ${fx(c.pe)}×, insiders own ${pct(c.insiders, 0)}.` }),
  );
}

// ------------------------------------------------------------------ sections
function bookTable(deals, onPick) {
  const cols = [
    ["target", "Target", (d) => h("td", { class: "co" }, h("b", { text: d.target }), h("small", { text: d.acquirer }))],
    ["offer", "Offer", (d) => h("td", { class: "num", text: money(d.offer, d.currency) })],
    ["price", "Price", (d) => h("td", { class: "num", text: money(d.price, d.currency) })],
    ["spread", "Spread", (d) => h("td", { class: "num", text: pct(d.spread) })],
    ["annualised", "Per year", (d) => h("td", { class: "num strong", text: pct(d.annualised) })],
    ["downside", "If it breaks", (d) => h("td", { class: "num", text: signed(d.downside) })],
    ["implied_prob", "Priced in", (d) => h("td", { class: "num", text: pct(d.implied_prob, 0) })],
    ["risk", "Risk", (d) => h("td", { class: "num", text: d.risk })],
    ["days_to_close", "Close", (d) => h("td", { class: "num hide-sm", text: monthYear(d.expected_close) })],
  ];
  let key = "annualised", dir = -1;
  const tbody = h("tbody");
  const head = h("tr");
  function draw() {
    const rows = [...deals].sort((a, b) => ((a[key] ?? -1e9) > (b[key] ?? -1e9) ? 1 : -1) * dir);
    tbody.replaceChildren(...rows.map((d) => {
      const tr = h("tr", { tabindex: 0 }, cols.map((c) => c[2](d)));
      tr.addEventListener("click", () => onPick(d));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") onPick(d); });
      return tr;
    }));
    head.replaceChildren(...cols.map(([k, label]) => h("th", { class: k === "target" ? "" : "num" + (k === "days_to_close" ? " hide-sm" : ""), "aria-sort": k === key ? (dir > 0 ? "ascending" : "descending") : null },
      h("button", { type: "button", text: label, onclick: () => { dir = key === k ? -dir : (k === "target" ? 1 : -1); key = k; draw(); } }))));
  }
  draw();
  return h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, head), tbody));
}

function screenerSection(rows) {
  const sectors = [...new Set(rows.map((r) => r.sector))].sort(), countries = [...new Set(rows.map((r) => r.country))].sort();
  const q = h("input", { type: "search", placeholder: "Search a company", "aria-label": "Search a company" });
  const sec = h("select", { "aria-label": "Sector" }, h("option", { value: "", text: "All sectors" }), sectors.map((v) => h("option", { value: v, text: v })));
  const cty = h("select", { "aria-label": "Country" }, h("option", { value: "", text: "All countries" }), countries.map((v) => h("option", { value: v, text: v })));
  const count = h("span", { class: "count" });
  const tbody = h("tbody");
  let shown = 25;
  const more = h("button", { class: "more", type: "button", text: "Show more", onclick: () => { shown += 50; draw(); } });
  function draw() {
    const term = q.value.trim().toLowerCase();
    const list = rows.filter((r) => (!sec.value || r.sector === sec.value) && (!cty.value || r.country === cty.value) &&
      (!term || r.name.toLowerCase().includes(term) || r.ticker.toLowerCase().includes(term)));
    count.textContent = `${list.length} companies`;
    more.hidden = list.length <= shown;
    tbody.replaceChildren(...list.slice(0, shown).map((r) => {
      const tr = h("tr", { tabindex: 0 },
        h("td", { class: "co" }, h("b", { text: r.name }), h("small", { text: `${r.ticker} · ${r.country}` })),
        h("td", { class: "hide-sm", text: r.sector }),
        h("td", { class: "num" }, h("span", { class: "fitbar" }, h("i", { style: `width:${r.gulf.score}%` }), h("span", { text: r.gulf.score }))),
        h("td", { class: "num", text: bn(r.market_cap_eur) }),
        h("td", { class: "num hide-sm", text: r.ev_ebitda == null ? "n/a" : fx(r.ev_ebitda) + "×" }),
        h("td", { class: "num hide-sm", text: signed(r.mom_12m, 0) }),
        h("td", { class: "num", text: r.in_play ? "Under offer" : "" }));
      tr.addEventListener("click", () => openDrawer(companyDetail(r)));
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") openDrawer(companyDetail(r)); });
      return tr;
    }));
  }
  for (const el of [q, sec, cty]) el.addEventListener("input", () => { shown = 25; draw(); });
  draw();
  return h("div", {},
    h("div", { class: "filters" }, q, sec, cty, count),
    h("div", { class: "table-wrap" }, h("table", {},
      h("thead", {}, h("tr", {}, h("th", { text: "Company" }), h("th", { class: "hide-sm", text: "Sector" }), h("th", { class: "num", text: "Gulf fit" }),
        h("th", { class: "num", text: "Market value" }), h("th", { class: "num hide-sm", text: "EV / EBITDA" }), h("th", { class: "num hide-sm", text: "12 months" }), h("th", { class: "num", text: "Status" }))),
      tbody)), more);
}

function render(D) {
  const A = D.arb, deals = A.deals.filter((d) => !d.error), book = A.book, R = A.reaction;
  const pick = (d) => openDrawer(dealDetail(d));
  const med = (a) => { const v = a.filter((x) => x != null).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
  const gulfDeals = deals.filter((d) => d.gulf_link !== "none");

  const hero = h("div", { class: "hero" },
    h("div", {},
      h("h1", { text: "Takeover Radar" }),
      h("p", { class: "intro", text: "Every pending takeover of a listed European company, priced against today's market. How much is left on the table, what the market thinks the odds are, and what an arbitrage book built from them could earn or lose." }),
      h("p", { class: "asof", text: `Prices as of ${fmtDate(D.meta.as_of)}. Updated every Monday from free market data.` }),
      h("div", { class: "proof" },
        h("div", {}, h("b", { text: String(deals.length) }), h("span", { text: "pending deals tracked" })),
        h("div", {}, h("b", { text: pct(med(deals.map((d) => d.annualised)), 1) }), h("span", { text: "median spread, per year" })),
        h("div", {}, h("b", { text: String(gulfDeals.length) }), h("span", { text: "backed by Gulf capital" })))),
    figure("Where each deal trades", "Blue dot: today's price. Orange ring: where it would probably fall if the deal broke. Line ends at the offer. * possible offer, not yet firm. Click a deal for its details.", ladder(deals, pick)));

  const bookSec = h("section", { id: "book" },
    h("h2", { text: "The arbitrage book" }),
    h("p", { class: "lede", text: "Buying a target below the offer earns the spread if the deal closes and loses the drop to the break price if it fails. The table puts both sides next to each other. Sort by any column, click a row for the spread's history, the risk breakdown and the conditions." }),
    h("div", { style: "margin-top:26px" }, bookTable(deals, pick)),
    A.closed.length ? h("p", { class: "note", text: "Recently completed: " + A.closed.map((c) => `${c.target} (${c.acquirer}, ${money(c.cash_per_share + c.dividend_kept, c.currency)})`).join("; ") + "." }) : null);

  const odds = h("section", { id: "odds" },
    h("h2", { text: "What the market prices in" }),
    h("p", { class: "lede", text: "The spread can be turned into a completion probability: how far the price has travelled from the break price towards the offer. Set against a simple risk model built from each deal's features, gaps show where the market is more nervous, or more relaxed, than the deal's paperwork suggests." }),
    h("div", { class: "grid2" },
      figure("Market odds against the risk model", "Each dot is a deal; orange dots have Gulf money in the buyer group.", probScatter(deals, pick)),
      h("div", { class: "figure" }, h("h3", { text: "How the two numbers are built" }),
        h("p", { text: "Priced in = (price − break price) ÷ (offer − break price). The break price is the undisturbed share price moved by the market since then, scaled by the stock's own beta measured over the year before any news." }),
        h("p", { text: `Risk model = a prior of ${pct(A.assumptions.prior.firm, 0)} for a firm offer (${pct(A.assumptions.prior.possible, 0)} for a possible one), minus up to ${pct(A.assumptions.risk_penalty, 0)} for the risk score.` }),
        h("table", { class: "why" }, h("tbody", {}, Object.entries(A.assumptions.risk_weights).map(([k, v]) => h("tr", {}, h("td", { text: k[0].toUpperCase() + k.slice(1) }), h("td", { class: "num", text: v }))))),
        h("p", { class: "note", text: "The prior and the weights are stated assumptions, not fitted values: they are there to make the reasoning visible and easy to challenge." }))));

  const sim = book.n ? h("section", { id: "simulation" },
    h("h2", { text: "Simulating the whole book" }),
    h("p", { class: "lede", text: `Each deal is held at half its Kelly size (capped at ${pct(book.cap, 0)}). ${book.n.toLocaleString("en-GB")} simulated futures decide which deals close, with breaks linked through a shared market shock so bad news arrives together.` }),
    h("div", { class: "grid2" },
      figure("Return of the book to each deal's close", "Orange bars are losses.", histogram(book)),
      h("div", { class: "figure" }, h("h3", { text: "What the simulation says" }),
        h("div", { class: "kv" },
          h("div", {}, h("b", { text: signed(book.expected) }), h("span", { text: "Average outcome" })),
          h("div", {}, h("b", { text: signed(book.best_case) }), h("span", { text: "If every deal closes" })),
          h("div", {}, h("b", { text: pct(book.p_loss, 0) }), h("span", { text: "Chance of losing money" })),
          h("div", {}, h("b", { text: signed(book.es5) }), h("span", { text: "Average of the worst 5%" }))),
        h("h4", { text: "Weights" }),
        h("table", { class: "why" }, h("tbody", {}, book.weights.slice().sort((a, b) => b.weight - a.weight).map((w) =>
          h("tr", {}, h("td", { text: w.target }), h("td", { class: "num", text: pct(w.weight, 0) }))))),
        h("p", { class: "note", text: "Probabilities come from the risk model, not from the market; with market probabilities the average would be close to zero by construction." })))) : null;

  const react = R.n ? h("section", { id: "reactions" },
    h("h2", { text: "How targets reacted to the news" }),
    h("p", { class: "lede", text: `Return above the market around the first public news, averaged over ${R.n} deals${R.n_gulf ? `, with the ${R.n_gulf} Gulf-backed deals shown apart` : ""}. With so few deals this describes, it does not prove.` }),
    h("div", { class: "grid2" },
      figure("Return above the market, trading days around the news", null,
        h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1)" }), "All deals"), R.n_gulf ? h("span", {}, h("i", { style: "background:var(--s2)" }), "Gulf-backed") : null),
        lineChart({ x: R.average_path.map((p) => p.t), series: [{ name: "All deals", colour: "var(--s1)", values: R.average_path.map((p) => p.all) },
          ...(R.n_gulf ? [{ name: "Gulf-backed", colour: "var(--s2)", values: R.average_path.map((p) => p.gulf) }] : [])],
          yFormat: (v) => signed(v, 0), xFormat: (t) => (t > 0 ? "+" : "") + t, zero: 0 })),
      h("div", { class: "figure" }, h("h3", { text: "Premium and first-day move" }),
        h("table", { class: "why" }, h("thead", {}, h("tr", {}, h("th", { text: "Target" }), h("th", { class: "num", text: "Premium" }), h("th", { class: "num", text: "Captured day 1" }))),
          h("tbody", {}, R.deals.map((r) => h("tr", {}, h("td", { text: r.target }), h("td", { class: "num", text: pct(r.premium, 0) }), h("td", { class: "num", text: pct(r.captured_day1, 0) }))))),
        h("p", { class: "note", text: "Captured day 1: the share of the final premium already in the price the day after the first news." })))) : null;

  const scr = h("section", { id: "screener" },
    h("h2", { text: "Who could be next: the Gulf-fit screener" }),
    h("p", { class: "lede", text: "Gulf sovereign funds now sit in a growing share of European take-privates, as lead buyer or co-investor. This screener ranks today's listed European companies by how closely they match what that capital has been buying: sector, ticket size and market. It is a lens for idea generation, not a forecast." }),
    screenerSection(D.screener));

  const gulf = h("section", { id: "gulf" },
    h("h2", { text: "The Gulf investors behind the lens" }),
    h("div", { class: "investors" }, D.gulf.investors.map((i) => h("div", { class: "investor" },
      h("b", { text: i.investor }), h("span", { class: "where", text: `${i.country} · ${i.type}` }),
      h("p", { text: i.european_track_record }),
      h("div", { class: "tags" }, String(i.focus_sectors).split(";").map((t) => h("span", { text: t.trim() })))))));

  const method = h("section", { id: "method" },
    h("h2", { text: "Method and limits" }),
    h("div", { class: "method" },
      h("div", {}, h("h3", { text: "Deal terms are curated by hand" }), h("p", { text: "Offer prices, dates, conditions and expected closing dates come from company announcements and press coverage, with a source link on each deal. Some expected closing dates and undisturbed prices are estimates and are marked as such." })),
      h("div", {}, h("h3", { text: "Prices are free and delayed" }), h("p", { text: "Daily closing prices come from Yahoo Finance and are refreshed every Monday. Share offers are revalued daily with the acquirer's price and the exchange rate." })),
      h("div", {}, h("h3", { text: "The break price is a model" }), h("p", { text: "Nobody knows where a stock would trade after a failed deal. Using the undisturbed price moved by the market is the textbook approach; failed targets often trade above it because a bid reveals value, so the downside shown is conservative." })),
      h("div", {}, h("h3", { text: "Annualised spreads flatter short deals" }), h("p", { text: "A small spread over a few weeks becomes a large yearly number. The time to close is itself uncertain, and delays are the most common way an arbitrage trade disappoints." })),
      h("div", {}, h("h3", { text: "Not investment advice" }), h("p", { text: "This is a student portfolio project that shows a method. Costs, borrowing for short hedges on share deals, taxes and liquidity are ignored." })),
      h("div", {}, h("h3", { text: "Open source" }), h("p", {}, "All code and data lists are on GitHub, and every number on this page can be rebuilt with one command."))));

  app.replaceChildren(hero, bookSec, odds, sim, react, scr, gulf, method,
    h("footer", {}, h("span", { text: `Generated ${D.meta.generated}.` }), h("a", { id: "repo-link", href: "https://github.com/Daassa05/takeover-radar", text: "Code on GitHub" })));
}

fetch("data/radar.json", { cache: "no-cache" })
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(render)
  .catch(() => app.replaceChildren(h("p", { class: "empty", text: "The data for this page has not been built yet. It appears after the next weekly run." })));
})();
