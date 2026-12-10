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
const pct = (x, d = 1) => x == null ? "n/a" : (x * 100).toFixed(d) + "%";
const signed = (x, d = 1) => x == null ? "n/a" : (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(d) + "%";
const bn = (x) => x == null || !isFinite(x) ? "n/a" : x < 1e9 ? "€" + Math.round(x / 1e6) + " m" : "€" + (x / 1e9 >= 100 ? (x / 1e9).toFixed(0) : (x / 1e9).toFixed(1)) + " bn";
const fx = (x, d = 1) => x == null || !isFinite(x) ? "n/a" : x.toFixed(d);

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
  node.addEventListener("pointermove", (e) => showTip(typeof html === "function" ? html() : html, e.clientX, e.clientY));
  node.addEventListener("pointerleave", hideTip);
}

const FEATURE_LABEL = {
  mom_12_1: "12-month momentum", ret_1m: "Last month's return", vol_12: "Volatility (annual)",
  drawdown: "Distance from 12-month high", log_size: "Size (traded value)", rel_mom: "Momentum vs sector",
  sector_heat: "Deals in its sector, last 2 years", uk: "London listing", intercept: "Intercept",
};

// ------------------------------------------------------------------ charts
function scale(d0, d1, r0, r1) { const k = (r1 - r0) / ((d1 - d0) || 1); return (v) => r0 + (v - d0) * k; }
function ticks(lo, hi, n = 5) {
  const step0 = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(step0 || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= step0) || step0;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12; v += step) out.push(+v.toFixed(10)); return out;
}

/** Multi-series line chart with a crosshair tooltip. series: [{name, colour, values:[number], band?:[[lo,hi]]}] */
function lineChart({ labels, series, yFormat = (v) => v, height = 300, zero = null, xTick = (l, i) => l, markX = null }) {
  const W = 760, H = height, L = 52, R = 90, T = 12, B = 30;
  const all = series.flatMap((s) => s.values.concat((s.band || []).flat())).filter((v) => v != null);
  let lo = Math.min(...all, zero ?? Infinity), hi = Math.max(...all, zero ?? -Infinity);
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const x = scale(0, labels.length - 1, L, W - R), y = scale(lo, hi, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (const v of ticks(lo, hi, 5)) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === zero ? "zero" : "axis", "stroke-width": 1 }));
    svg.append(s("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, yFormat(v)));
  }
  const every = Math.max(1, Math.round(labels.length / 7));
  labels.forEach((l, i) => { if (i % every === 0) svg.append(s("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, xTick(l, i))); });
  if (markX != null) svg.append(s("line", { x1: x(markX), x2: x(markX), y1: T, y2: H - B, stroke: "var(--faint)", "stroke-dasharray": "3 4" }));
  for (const sr of series) {
    if (sr.band) {
      const top = sr.band.map((b, i) => `${x(i)},${y(b[1])}`).join(" "), bot = sr.band.map((b, i) => `${x(i)},${y(b[0])}`).reverse().join(" ");
      svg.append(s("polygon", { points: top + " " + bot, fill: "var(--band)" }));
    }
    svg.append(s("polyline", { points: sr.values.map((v, i) => `${x(i)},${y(v)}`).join(" "), fill: "none", stroke: sr.colour, "stroke-width": 2.2, "stroke-linejoin": "round" }));
    const last = sr.values.length - 1;
    svg.append(s("text", { x: x(last) + 8, y: y(sr.values[last]) + 4, style: "fill:var(--ink);font-weight:600;font-size:15px" }, sr.name));
  }
  const guide = s("line", { y1: T, y2: H - B, stroke: "var(--ink)", "stroke-opacity": 0.25, visibility: "hidden" });
  const dots = series.map((sr) => s("circle", { r: 4.5, fill: sr.colour, stroke: "var(--panel)", "stroke-width": 2, visibility: "hidden" }));
  svg.append(guide, ...dots);
  const hit = s("rect", { x: L, y: T, width: W - R - L, height: H - B - T, fill: "transparent" });
  hit.addEventListener("pointermove", (e) => {
    const box = svg.getBoundingClientRect(), px = (e.clientX - box.left) * W / box.width;
    const i = Math.max(0, Math.min(labels.length - 1, Math.round((px - L) / ((W - R - L) / (labels.length - 1 || 1)))));
    guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("visibility", "visible");
    dots.forEach((d, k) => { d.setAttribute("cx", x(i)); d.setAttribute("cy", y(series[k].values[i])); d.setAttribute("visibility", "visible"); });
    showTip(`<b>${esc(labels[i])}</b>` + series.map((sr) => `${esc(sr.name)}: ${yFormat(sr.values[i], true)}`).join("<br>"), e.clientX, e.clientY);
  });
  hit.addEventListener("pointerleave", () => { hideTip(); guide.setAttribute("visibility", "hidden"); dots.forEach((d) => d.setAttribute("visibility", "hidden")); });
  svg.append(hit);
  return svg;
}

function barChart({ items, value, label, format, height = 220, ref = null, refLabel = "" }) {
  const W = 760, H = height, L = 44, R = 10, T = 12, B = 30;
  const vals = items.map(value), hi = Math.max(...vals, ref ?? 0) * 1.1, lo = Math.min(0, ...vals);
  const y = scale(lo, hi, H - B, T), bw = (W - L - R) / items.length;
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
  for (const v of ticks(lo, hi, 4)) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "axis" }));
    svg.append(s("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, format(v)));
  }
  items.forEach((it, i) => {
    const v = value(it), top = y(Math.max(v, 0)), hgt = Math.abs(y(v) - y(0));
    const r = s("rect", { x: L + i * bw + 3, y: top, width: bw - 6, height: Math.max(hgt, 1), rx: 3, fill: "var(--s1)" });
    hover(r, `<b>${esc(label(it))}</b>${format(v)}`);
    svg.append(r, s("text", { x: L + i * bw + bw / 2, y: H - 8, "text-anchor": "middle" }, label(it)));
  });
  if (ref != null) {
    svg.append(s("line", { x1: L, x2: W - R, y1: y(ref), y2: y(ref), stroke: "var(--ink)", "stroke-dasharray": "4 4", "stroke-opacity": .6 }));
    svg.append(s("text", { x: L + 4, y: y(ref) - 6, style: "fill:var(--ink);paint-order:stroke;stroke:var(--panel);stroke-width:4px" }, refLabel));
  }
  return svg;
}

// ------------------------------------------------------------------ render
fetch("data/radar.json", { cache: "no-store" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(render, (err) => {
    console.warn("no data yet", err);
    app.innerHTML = "";
    app.append(h("p", { class: "empty", text: "No results yet. The data pipeline writes them on its first run (python -m radar.run, or the weekly GitHub Action)." }));
  });

function render(D) {
  app.innerHTML = "";
  const M = D.meta, bt = D.backtest || {}, ev = (D.events || {}).summary || {}, mdl = D.model;
  const active = bt.active_return ? bt.active_return.mean_annual : null;

  // --------------------------------------------------------------- hero
  const proof = h("div", { class: "proof" },
    h("div", {}, h("b", { text: mdl.auc_oos != null ? mdl.auc_oos.toFixed(2) : "n/a" }),
      h("span", { text: "out-of-sample AUC: chance a future target ranks above a non-target (0.5 is a coin flip)" })),
    h("div", {}, h("b", { text: active != null ? signed(active) : "n/a" }),
      h("span", { text: "a year, top-decile portfolio versus the whole universe, " + (bt.strategy ? bt.strategy.months + " months" : "") })),
    h("div", {}, h("b", { text: ev.jump ? signed(ev.jump.mean, 0) : "n/a" }),
      h("span", { text: `average abnormal return on announcement day and the next, across ${ev.deals || 0} bids` })));
  const hero = h("div", { class: "hero" },
    h("div", {},
      h("h1", { text: "Who gets bought next in Europe?" }),
      h("p", { class: "intro", text: `This screener estimates, for ${M.universe} large listed European companies, the probability of a takeover bid within the next 12 months. It is trained on ${M.deals_with_prices} real public takeovers since 2016, tested walk-forward, back-tested as a portfolio, and read through the lens of what Gulf sovereign and strategic buyers have been acquiring in Europe.` }),
      h("p", { class: "asof", text: `Data as of ${M.as_of}. Refreshed every week.` }),
      proof),
    h("div", { class: "figure" }, h("h3", { text: "Bid probability against Gulf-buyer fit" }),
      h("p", { class: "cap", text: "Each dot is a company. Up means more likely to receive a bid; right means a closer match to Gulf buyers' sectors, ticket sizes and markets. Click a dot for the detail." }),
      scatter(D)));
  app.append(hero);

  // ----------------------------------------------------------- screener
  app.append(screener(D));

  // ----------------------------------------------------------- back-test
  if (bt.curve && bt.curve.length) {
    const labels = bt.curve.map((c) => c.date);
    const curve = lineChart({ labels, series: [
      { name: "Top decile", colour: "var(--s1)", values: bt.curve.map((c) => c.strategy) },
      { name: "Universe", colour: "var(--s2)", values: bt.curve.map((c) => c.universe) }],
      yFormat: (v, exact) => exact ? "×" + v.toFixed(2) : "×" + v.toFixed(1), xTick: (l) => l.slice(0, 4) });
    const st = bt.strategy, un = bt.universe;
    const regRows = (rows) => h("table", { class: "reg" }, h("tr", {}, ["", "Coefficient", "t-stat"].map((t) => h("th", { text: t }))),
      rows.filter((r) => r.term !== "R2").map((r) => h("tr", {}, h("td", { text: r.term === "alpha" ? "Alpha (monthly)" : r.term.replace("_", "-") }),
        h("td", { class: "num", text: r.term === "alpha" ? signed(r.coef, 2) : r.coef.toFixed(2) }), h("td", { class: "num", text: r.t != null ? r.t.toFixed(2) : "" }))));
    app.append(h("section", { id: "backtest" }, h("h2", { text: "Would it have made money?" }),
      h("p", { class: "lede", text: "Every month, using only the model as it stood at the time, buy an equal-weighted portfolio of the 10% of companies with the highest bid probability and hold it for a month. Compare with buying every company in the universe." }),
      h("div", { class: "grid2" },
        h("div", { class: "figure" }, h("h3", { text: "Growth of €1" }), h("p", { class: "cap", text: "Hover for the value at any month." }), curve),
        h("div", { class: "figure" }, h("h3", { text: "Risk and return" }),
          h("div", { class: "kv" },
            h("div", {}, h("b", { text: pct(st.cagr) }), h("span", { text: `a year (universe ${pct(un.cagr)})` })),
            h("div", {}, h("b", { text: fx(st.sharpe, 2) }), h("span", { text: `Sharpe ratio (universe ${fx(un.sharpe, 2)})` })),
            h("div", {}, h("b", { text: pct(st.max_drawdown) }), h("span", { text: `worst drawdown (universe ${pct(un.max_drawdown)})` })),
            h("div", {}, h("b", { text: pct(bt.hit_rate) }), h("span", { text: `of held names were bid for within a year, against ${pct(bt.base_rate)} for an average company` }))),
          bt.fama_french ? h("div", {}, h("p", { class: "note", text: "Regression of monthly excess returns on the European Fama-French factors (market, size, value, momentum), Newey-West t-statistics:" }), regRows(bt.fama_french))
            : h("div", {}, h("p", { class: "note", text: "Regression on the universe portfolio, Newey-West t-statistics:" }), regRows(bt.vs_universe || []))))));
  }

  // ------------------------------------------------------------- events
  if (D.events && D.events.average_path && D.events.average_path.length) {
    const p = D.events.average_path;
    const chart = lineChart({ labels: p.map((r) => `Day ${r.day}`), series: [{ name: "Average", colour: "var(--s1)", values: p.map((r) => r.car), band: p.map((r) => [r.lo, r.hi]) }],
      yFormat: (v) => signed(v, 0), zero: 0, xTick: (l) => l.replace("Day ", ""), markX: p.findIndex((r) => r.day === 0), height: 280 });
    const rows = [...D.events.deals].sort((a, b) => b.event_date.localeCompare(a.event_date));
    const table = h("div", { class: "table-wrap", style: "max-height:420px;overflow:auto;margin-top:22px" }, h("table", {},
      h("thead", {}, h("tr", {}, ["Target", "Buyer", "Announced", "Run-up (−20 to −1)", "Jump (0 to +1)"].map((t, i) => h("th", { class: i > 2 ? "num" : null, text: t })))),
      h("tbody", {}, rows.map((r) => h("tr", { style: "cursor:default" },
        h("td", { class: "co" }, h("b", { text: r.target }), h("small", { text: `${r.sector}, ${r.country}` })),
        h("td", {}, r.acquirer, r.gulf ? h("span", { class: "tags", style: "display:inline-flex;margin:0 0 0 8px" }, h("span", { text: "Gulf buyer" })) : null),
        h("td", { class: "num", text: r.event_date }),
        h("td", { class: "num", text: signed(r.run_up) }), h("td", { class: "num", text: signed(r.jump) }))))));
    app.append(h("section", { id: "events" }, h("h2", { text: "What a bid does to the share price" }),
      h("p", { class: "lede", text: "Abnormal returns are what a target earned beyond what the market explained, using a market model estimated on the year before. A rise before day 0 suggests the news leaked or was anticipated." }),
      h("div", { class: "grid2" },
        h("div", { class: "figure" }, h("h3", { text: "Average cumulative abnormal return around the announcement" }),
          h("p", { class: "cap", text: `${ev.deals} bids, 95% confidence band shaded. Day 0 is the announcement.` }), chart),
        h("div", { class: "figure" }, h("h3", { text: "In numbers" }), h("div", { class: "kv" },
          h("div", {}, h("b", { text: signed(ev.jump.mean) }), h("span", { text: `announcement jump, t = ${fx(ev.jump.t)}` })),
          h("div", {}, h("b", { text: signed(ev.run_up.mean) }), h("span", { text: `run-up over the 20 days before, t = ${fx(ev.run_up.t)}` })),
          h("div", {}, h("b", { text: signed(ev.total.mean) }), h("span", { text: "whole window, day −20 to +5" }))),
          h("p", { class: "note", text: "Average jump by type of buyer:" }),
          h("table", { class: "reg" }, (ev.by_buyer || []).map((b) => h("tr", {}, h("td", { text: b.acquirer_type[0].toUpperCase() + b.acquirer_type.slice(1) + " buyers" }),
            h("td", { class: "num", text: signed(b.mean) }), h("td", { class: "num", text: `${b.count} bids` })))))),
      table));
  }

  // -------------------------------------------------------------- model
  app.append(modelSection(D));
  app.append(gulfSection(D));
  app.append(methodSection(D));
  app.append(h("footer", {}, h("span", { html: "Built by Mohamad Assaad. Code and data lists on <a href=\"https://github.com/\" id=\"repo-link\">GitHub</a>." }),
    h("span", { text: `Prices: Yahoo Finance. Factors: Kenneth French Data Library. Last run ${M.generated}. Not investment advice.` })));
}

// ------------------------------------------------------------------ scatter
function scatter(D) {
  const W = 700, H = 470, L = 46, R = 16, T = 14, B = 40, rows = D.screener.filter((r) => r.prob != null);
  const maxP = Math.max(...rows.map((r) => r.prob)) * 1.08;
  const x = scale(0, 100, L, W - R), y = scale(0, maxP, H - B, T);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Scatter of bid probability against Gulf-buyer fit" });
  for (const v of ticks(0, maxP, 5)) { svg.append(s("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), class: "axis" })); svg.append(s("text", { x: L - 8, y: y(v) + 4, "text-anchor": "end" }, pct(v, 0))); }
  for (const v of [0, 25, 50, 75, 100]) svg.append(s("text", { x: x(v), y: H - 18, "text-anchor": "middle" }, v));
  svg.append(s("text", { x: (L + W - R) / 2, y: H - 2, "text-anchor": "middle", style: "fill:var(--ink)" }, "Gulf-buyer fit (0 to 100)"));
  svg.append(s("text", { x: 4, y: T - 2, style: "fill:var(--ink)" }, "Bid probability, next 12 months"));
  const topN = new Set(rows.slice(0, 10).map((r) => r.ticker));
  const sorted = [...rows].sort((a, b) => topN.has(a.ticker) - topN.has(b.ticker) || b.rank - a.rank);
  const placed = [];
  for (const r of sorted) {
    const top = topN.has(r.ticker);
    const c = s("circle", { cx: x(r.gulf.score), cy: y(r.prob), r: top ? 7 : 5, fill: top ? "var(--s1)" : "var(--faint)", "fill-opacity": top ? 1 : .45,
      stroke: "var(--panel)", "stroke-width": 1.5, tabindex: 0, style: "cursor:pointer" });
    hover(c, `<b>${esc(r.name)}</b>${esc(r.sector)}, ${esc(r.country)}<br>Bid probability ${pct(r.prob)}<br>Gulf fit ${r.gulf.score}`);
    c.addEventListener("click", () => openCompany(r, D)); c.addEventListener("keydown", (e) => { if (e.key === "Enter") openCompany(r, D); });
    svg.append(c);
    if (top && r.rank <= 6 && !placed.some(([px, py]) => Math.abs(px - x(r.gulf.score)) < 120 && Math.abs(py - y(r.prob)) < 16) && placed.push([x(r.gulf.score), y(r.prob)])) svg.append(s("text", { x: x(r.gulf.score) + 10, y: y(r.prob) + 4, style: "fill:var(--ink);font-weight:600;font-size:14px;paint-order:stroke;stroke:var(--panel);stroke-width:4px" }, r.name));
  }
  return h("div", {}, svg, h("div", { class: "legend" }, h("span", {}, h("i", { style: "background:var(--s1);height:10px;width:10px;border-radius:50%" }), "Ten highest probabilities"),
    h("span", {}, h("i", { style: "background:var(--faint);height:10px;width:10px;border-radius:50%;opacity:.6" }), "Other companies")));
}

// ------------------------------------------------------------------ screener
function screener(D) {
  const rows = D.screener;
  const sectors = [...new Set(rows.map((r) => r.sector))].sort(), countries = [...new Set(rows.map((r) => r.country))].sort();
  const state = { q: "", sector: "", country: "", gulf: false, sort: "prob", dir: -1, limit: 25 };
  const maxP = Math.max(...rows.map((r) => r.prob || 0));
  const tbody = h("tbody"), count = h("span", { class: "count" }), more = h("button", { class: "more", type: "button" });
  const cols = [
    ["rank", "#", (r) => r.rank, "num"], ["name", "Company", null, null], ["sector", "Sector", null, "hide-sm"],
    ["prob", "Bid probability", (r) => r.prob, null], ["lift", "vs average", (r) => r.lift, "num hide-sm"],
    ["gulf", "Gulf fit", (r) => r.gulf.score, "num"], ["mcap", "Market cap", (r) => r.market_cap_eur, "num hide-sm"],
    ["ev", "EV / EBITDA", (r) => r.ev_ebitda, "num hide-sm"]];
  const head = h("tr", {}, cols.map(([key, label, , cls]) => h("th", { class: cls, "data-key": key },
    h("button", { type: "button", text: label, onclick: () => { state.dir = state.sort === key ? -state.dir : (key === "name" || key === "rank" ? 1 : -1); state.sort = key; draw(); } }))));
  const fitColour = (v) => `background:color-mix(in srgb, var(--brand) ${Math.round(v * 0.55)}%, transparent);color:${v > 62 ? "#fff" : "var(--ink)"}`;
  function draw() {
    const q = state.q.toLowerCase();
    let list = rows.filter((r) => (!q || (r.name + " " + r.ticker).toLowerCase().includes(q)) && (!state.sector || r.sector === state.sector)
      && (!state.country || r.country === state.country) && (!state.gulf || r.gulf.score >= 60));
    const col = cols.find((c) => c[0] === state.sort);
    list.sort((a, b) => { const va = col[2] ? col[2](a) : a.name, vb = col[2] ? col[2](b) : b.name;
      if (va == null) return 1; if (vb == null) return -1; return (va > vb ? 1 : va < vb ? -1 : 0) * state.dir; });
    head.querySelectorAll("th").forEach((th) => th.dataset.key === state.sort ? th.setAttribute("aria-sort", state.dir > 0 ? "ascending" : "descending") : th.removeAttribute("aria-sort"));
    tbody.innerHTML = "";
    for (const r of list.slice(0, state.limit)) {
      const tr = h("tr", { tabindex: 0, onclick: () => openCompany(r, D), onkeydown: (e) => { if (e.key === "Enter") openCompany(r, D); } },
        h("td", { class: "num", text: r.rank }),
        h("td", { class: "co" }, h("b", { text: r.name }), h("small", { text: `${r.ticker}, ${r.country}` })),
        h("td", { class: "hide-sm", text: r.sector }),
        h("td", {}, h("div", { class: "prob" }, h("i", { style: `width:${Math.round((r.prob || 0) / maxP * 90)}px` }), h("span", { text: pct(r.prob) }))),
        h("td", { class: "num hide-sm", text: r.lift != null ? "×" + r.lift.toFixed(1) : "n/a" }),
        h("td", { class: "num" }, h("span", { class: "fit", style: fitColour(r.gulf.score), text: r.gulf.score })),
        h("td", { class: "num hide-sm", text: bn(r.market_cap_eur) }),
        h("td", { class: "num hide-sm", text: r.ev_ebitda != null ? fx(r.ev_ebitda) + "×" : "n/a" }));
      tbody.append(tr);
    }
    count.textContent = `${Math.min(list.length, state.limit)} of ${list.length} companies`;
    more.textContent = state.limit >= list.length ? "Show fewer" : `Show all ${list.length}`;
    more.hidden = list.length <= 25;
  }
  more.addEventListener("click", () => { state.limit = state.limit >= 1000 ? 25 : 1000; draw(); });
  const sel = (label, opts, key) => h("select", { "aria-label": label, onchange: (e) => { state[key] = e.target.value; draw(); } },
    h("option", { value: "", text: label }), opts.map((o) => h("option", { value: o, text: o })));
  const filters = h("div", { class: "filters" },
    h("input", { type: "search", placeholder: "Search a company or ticker", "aria-label": "Search", oninput: (e) => { state.q = e.target.value; draw(); } }),
    sel("All sectors", sectors, "sector"), sel("All countries", countries, "country"),
    h("label", {}, h("input", { type: "checkbox", onchange: (e) => { state.gulf = e.target.checked; draw(); } }), "Strong Gulf fit only (60+)"), count);
  draw();
  return h("section", { id: "screener" }, h("h2", { text: "The screener" }),
    h("p", { class: "lede", text: `Ranked by the model's probability of a bid within 12 months. An average company has about ${pct(D.meta.base_rate, 1)} a year; "vs average" shows how many times more likely each one is. Click a company to see why it scores as it does.` }),
    filters, h("div", { class: "table-wrap" }, h("table", {}, h("thead", {}, head), tbody)), more);
}

// ------------------------------------------------------------------ drawer
const drawer = document.getElementById("drawer"), scrim = document.getElementById("scrim"), body = document.getElementById("drawer-body");
function closeDrawer() { drawer.classList.remove("open"); drawer.setAttribute("aria-hidden", "true"); scrim.hidden = true; }
document.getElementById("drawer-close").addEventListener("click", closeDrawer);
scrim.addEventListener("click", closeDrawer);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

function openCompany(r, D) {
  const coefs = Object.fromEntries(D.model.coefficients.map((c) => [c.feature, c.coef]));
  const sc = D.model.scaling || {};
  const contrib = Object.entries(r.features).map(([f, v]) => {
    const m = sc[f]; if (!m || v == null || !m.std) return null;
    return { f, v, c: coefs[f] * (v - m.mean) / m.std };
  }).filter(Boolean).sort((a, b) => Math.abs(b.c) - Math.abs(a.c));
  const maxC = Math.max(...contrib.map((c) => Math.abs(c.c)), 0.01);
  const fmtFeature = (f, v) => ["mom_12_1", "ret_1m", "vol_12", "drawdown", "rel_mom"].includes(f) ? signed(v, 0).replace("+-", "−")
    : f === "log_size" ? bn(Math.exp(v)) + " traded a month" : f === "uk" ? (v ? "yes" : "no") : fx(v, 0);
  const why = h("table", { class: "why" }, contrib.map((c) => h("tr", {},
    h("td", { style: "width:46%" }, FEATURE_LABEL[c.f], h("div", { style: "color:var(--muted);font-size:13px", text: fmtFeature(c.f, c.v) })),
    h("td", {}, h("div", { style: "position:relative;height:12px;background:var(--rule);border-radius:0" },
      h("div", { style: `position:absolute;top:0;height:12px;${c.c >= 0 ? "left:50%" : "right:50%"};width:${Math.abs(c.c) / maxC * 50}%;background:${c.c >= 0 ? "var(--s1)" : "var(--s2)"};border-radius:${c.c >= 0 ? "0 3px 3px 0" : "3px 0 0 3px"}` }))))));
  const spark = (() => {
    if (!r.spark || r.spark.length < 3) return null;
    const W = 440, H = 90, lo = Math.min(...r.spark), hi = Math.max(...r.spark);
    const x = scale(0, r.spark.length - 1, 0, W), y = scale(lo, hi, H - 6, 6);
    return s("svg", { viewBox: `0 0 ${W} ${H}`, style: "width:100%;height:auto" },
      s("polyline", { points: r.spark.map((v, i) => `${x(i)},${y(v)}`).join(" "), fill: "none", stroke: "var(--ink)", "stroke-width": 2 }));
  })();
  const g = r.gulf;
  body.innerHTML = "";
  body.append(
    h("div", { class: "sub", text: `${r.ticker}, ${r.sector}, ${r.country}` }),
    h("h3", { text: r.name }),
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: pct(r.prob) }), h("span", { text: "bid probability, 12 months" })),
      h("div", {}, h("b", { text: r.lift != null ? "×" + r.lift.toFixed(1) : "n/a" }), h("span", { text: "versus an average company" })),
      h("div", {}, h("b", { text: "#" + r.rank }), h("span", { text: `of ${D.screener.length}` }))),
    h("h4", { text: "Why the model scores it this way" }),
    h("p", { class: "note", style: "margin-top:0", text: "Each bar is that feature's push on the log-odds of a bid compared with an average company: blue raises the probability, orange lowers it." }),
    why,
    h("h4", { text: "Valuation today" }),
    h("div", { class: "kv" },
      h("div", {}, h("b", { text: bn(r.market_cap_eur) }), h("span", { text: "market cap" })),
      h("div", {}, h("b", { text: r.ev_ebitda != null ? fx(r.ev_ebitda) + "×" : "n/a" }), h("span", { text: "EV / EBITDA" })),
      h("div", {}, h("b", { text: r.pb != null ? fx(r.pb) + "×" : "n/a" }), h("span", { text: "price / book" })),
      h("div", {}, h("b", { text: r.net_debt_ebitda != null ? fx(r.net_debt_ebitda) + "×" : "n/a" }), h("span", { text: "net debt / EBITDA" }))),
    spark ? h("div", {}, h("h4", { text: "Share price, last two years" }), spark) : null,
    h("h4", { text: `Gulf-buyer fit: ${g.score} / 100` }),
    h("table", { class: "reg" },
      h("tr", {}, h("td", { text: "Sector matches Gulf buyers' focus" }), h("td", { class: "num", text: `${g.sector} / 50` })),
      h("tr", {}, h("td", { text: "Size within the usual ticket (€2 to 60 bn)" }), h("td", { class: "num", text: `${g.size} / 30` })),
      h("tr", {}, h("td", { text: "Market where Gulf buyers have dealt before" }), h("td", { class: "num", text: `${g.market} / 20` }))),
    g.likely_buyers.length ? h("div", {}, h("p", { class: "note", text: "Gulf investors focused on this sector:" }), h("div", { class: "tags" }, g.likely_buyers.map((b) => h("span", { text: b })))) : null,
    h("p", { class: "note", style: "margin-top:26px", text: "A statistical screen, not a prediction about any specific company and not investment advice." }));
  drawer.classList.add("open"); drawer.setAttribute("aria-hidden", "false"); scrim.hidden = false; drawer.focus();
}

// ------------------------------------------------------------------ model / gulf / method
function modelSection(D) {
  const m = D.model, coefs = m.coefficients.filter((c) => c.feature !== "intercept");
  const W = 700, H = 34 * coefs.length + 40, L = 230, R = 20, lo = Math.min(...coefs.map((c) => c.coef - 1.96 * c.se), -0.1), hi = Math.max(...coefs.map((c) => c.coef + 1.96 * c.se), 0.1);
  const x = scale(lo, hi, L, W - R);
  const dw = s("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Model coefficients with 95% confidence intervals" });
  dw.append(s("line", { x1: x(0), x2: x(0), y1: 4, y2: H - 26, class: "zero" }));
  for (const v of ticks(lo, hi, 5)) dw.append(s("text", { x: x(v), y: H - 6, "text-anchor": "middle" }, v.toFixed(1)));
  [...coefs].sort((a, b) => b.coef - a.coef).forEach((c, i) => {
    const yy = 20 + i * 34, sig = c.p < 0.05, col = sig ? (c.coef > 0 ? "var(--s1)" : "var(--s2)") : "var(--faint)";
    dw.append(s("text", { x: L - 12, y: yy + 4, "text-anchor": "end", style: "fill:var(--ink);font-size:15px" }, FEATURE_LABEL[c.feature] || c.feature));
    dw.append(s("line", { x1: x(c.coef - 1.96 * c.se), x2: x(c.coef + 1.96 * c.se), y1: yy, y2: yy, stroke: col, "stroke-width": 2.5, "stroke-linecap": "round" }));
    const dot = s("circle", { cx: x(c.coef), cy: yy, r: 6, fill: col, stroke: "var(--panel)", "stroke-width": 2 });
    hover(dot, `<b>${esc(FEATURE_LABEL[c.feature])}</b>Coefficient ${c.coef.toFixed(3)} (per standard deviation)<br>Odds ratio ${c.odds_ratio}<br>z = ${c.z}, p = ${c.p}`);
    dw.append(dot);
  });
  const wf = m.walk_forward.filter((y) => y.auc != null);
  const auc = wf.length ? barChart({ items: wf, value: (y) => y.auc, label: (y) => String(y.year), format: (v) => v.toFixed(2), ref: 0.5, refLabel: "coin flip" }) : null;
  const cal = m.calibration;
  const calChart = cal.length ? barChart({ items: cal, value: (c) => c.observed, label: (c) => `D${c.decile}`, format: (v) => pct(v, 0), height: 200 }) : null;
  return h("section", { id: "model" }, h("h2", { text: "Inside the model" }),
    h("p", { class: "lede", text: `A logistic regression on ${m.n.toLocaleString("en")} company-months, ${m.events.toLocaleString("en")} of which were followed by a bid within a year, written from scratch so every number can be traced. Features are standardised: each coefficient is the effect of a one-standard-deviation move on the log-odds of a bid. McFadden pseudo R² ${fx(m.pseudo_r2, 3)}.` }),
    h("div", { class: "grid2" },
      h("div", { class: "figure" }, h("h3", { text: "What raises or lowers the chance of a bid" }), h("p", { class: "cap", text: "Dots are estimates, lines 95% confidence intervals. Coloured when significant at 5%: blue raises the probability, orange lowers it." }), dw),
      h("div", {},
        auc ? h("div", { class: "figure" }, h("h3", { text: "Out-of-sample accuracy, year by year" }), h("p", { class: "cap", text: "Each year is scored by a model trained only on earlier years. AUC above 0.5 means the ranking beats chance." }), auc) : null,
        calChart ? h("div", { class: "figure", style: "margin-top:22px" }, h("h3", { text: "Do higher scores really get more bids?" }), h("p", { class: "cap", text: "Share of company-months followed by a bid, by decile of out-of-sample probability (D10 = highest)." }), calChart) : null)));
}

function gulfSection(D) {
  const G = D.gulf, interest = Object.entries(G.sector_interest).sort((a, b) => b[1] - a[1]);
  const maxI = Math.max(...interest.map((e) => e[1]));
  const bars = h("table", { class: "reg" }, interest.map(([sec, n]) => h("tr", {}, h("td", { style: "width:42%", text: sec }),
    h("td", {}, h("div", { style: `height:10px;width:${n / maxI * 100}%;background:var(--s1);border-radius:0 3px 3px 0` })), h("td", { class: "num", text: n }))));
  return h("section", { id: "gulf" }, h("h2", { text: "Gulf capital in Europe" }),
    h("p", { class: "lede", text: "The Gulf-buyer fit is built from what these investors have actually done in Europe: their focus sectors, the size of their tickets and the markets where they have already bought or taken large stakes." }),
    h("div", { class: "grid2" },
      h("div", { class: "figure" }, h("h3", { text: "How many of these investors target each sector" }), h("p", { class: "cap", text: "Count of the investors below whose focus includes the sector." }), bars),
      h("div", { class: "figure" }, h("h3", { text: "Gulf-led takeovers in the training data" }), h("table", { class: "reg" },
        G.deals.map((d) => h("tr", {}, h("td", {}, h("b", { text: d.target }), h("div", { class: "note", style: "margin:0", text: d.acquirer })), h("td", { class: "num", text: d.announced })))))),
    h("div", { class: "investors" }, G.investors.map((i) => h("div", { class: "investor" },
      h("b", { text: i.investor }), h("span", { class: "where", text: `${i.country}, ${i.type}` }), h("p", { text: i.european_track_record }),
      h("div", { class: "tags" }, String(i.focus_sectors).split(";").map((t) => h("span", { text: t })))))));
}

function methodSection(D) {
  const M = D.meta;
  const item = (t, txt) => h("div", {}, h("h3", { text: t }), h("p", { style: "margin:0", text: txt }));
  return h("section", { id: "method" }, h("h2", { text: "Method and limits" }),
    h("div", { class: "method" },
      item("Data", `Daily prices for ${M.universe} listed companies and past targets from Yahoo Finance, from ${M.first_month}. ${M.deals_with_prices} of the ${M.deals_listed} hand-collected takeovers still have price history available and are used. Factor returns from the Kenneth French Data Library${M.fama_french ? "" : " (unavailable in this run)"}.`),
      item("No look-ahead", "Every feature at a month-end uses only prices known at that date. Valuation ratios are today's snapshot, so they are shown but never used to train or back-test the model."),
      item("Walk-forward validation", "To score a year, the model is trained only on months whose 12-month outcome was already known before that year started. Accuracy and the back-test use these out-of-sample scores only."),
      item("Event study", "Market model on trading days −250 to −30, abnormal returns from −20 to +5. When the announcement date is only known to the month, day 0 is set to the largest abnormal move nearby."),
      item("Survivorship bias", "The universe is today's listed companies plus past targets. Firms that left the market for other reasons are missing, which flatters returns of the whole universe and the strategy alike."),
      item("Small sample", "Public takeovers are rare: a few dozen events. Coefficients have wide intervals and the out-of-sample accuracy varies a lot from year to year; both are shown rather than hidden."),
      item("The Gulf lens", "A transparent heuristic, not a model: it summarises public deal history and does not predict who will bid."),
      item("Not advice", "A research project built to learn and show the methods. Nothing here is a recommendation about any security.")));
}
})();
