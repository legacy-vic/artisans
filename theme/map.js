// The world map: zoom, pan, layers, search and the card for a place.
{
  const atlas = document.getElementById("atlas"), svg = atlas.querySelector("svg"), card = atlas.querySelector(".atlas-card");
  const info = JSON.parse(document.getElementById("atlas-info").textContent);
  const W = +atlas.dataset.width, H = +atlas.dataset.height;
  const pins = [...svg.querySelectorAll(".m-places a")], realms = [...svg.querySelectorAll(".m-realms a")];
  const names = svg.querySelector(".m-names");
  const MAX = 9;
  let view = { x: 0, y: 0, w: W, h: H };

  // ---- View ----
  const ratio = () => atlas.clientHeight / atlas.clientWidth || .75;   // .75 while the map has no size yet
  const whole = () => {                       // the smallest view that shows the whole map
    const w = Math.max(W, H / ratio());
    return { x: (W - w) / 2, y: (H - w * ratio()) / 2, w, h: w * ratio() };
  };
  function clamp(v) {
    const most = whole().w;
    const w = Math.min(most, Math.max(W / MAX / 1.6, v.w)), h = w * ratio();
    const cx = v.x + v.w / 2, cy = v.y + v.h / 2;
    const hold = (c, size, full) => size >= full ? full / 2 : Math.min(full - size / 2, Math.max(size / 2, c));
    return { x: hold(cx, w, W) - w / 2, y: hold(cy, h, H) - h / 2, w, h };
  }
  function show(v) {
    view = clamp(v);
    svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    const px = view.w / atlas.clientWidth;    // map units per screen pixel
    const zoom = whole().w / view.w, small = atlas.clientWidth < 620;
    atlas.style.setProperty("--pin", px * Math.min(1.35, (small ? .62 : .8) + zoom * .1));
    atlas.style.setProperty("--px", px);
    atlas.dataset.level = zoom < (small ? 1.8 : 1.35) ? 1 : zoom < (small ? 3.4 : 2.4) ? 2 : 3;
    names.style.opacity = zoom > 5 ? .25 : 1;
    if (typeof flows !== "undefined" && flows.length) layoutFlows();
    if (typeof drawScale === "function") drawScale();
    if (typeof sizeAreas === "function") sizeAreas();
    if (typeof tidyNames === "function") tidyNames();
  }
  function zoomAt(factor, cx, cy) {           // cx, cy: 0 to 1 across the box
    const w = view.w / factor, h = w * ratio();
    show({ x: view.x + (view.w - w) * cx, y: view.y + (view.h - h) * cy, w, h });
  }
  let gliding = 0;
  // Short moves slide. Long ones pull back, sweep across and dive in (van Wijk and Nuij's smooth zoom).
  function glide(to) {
    to = clamp(to);
    cancelAnimationFrame(gliding);
    if (document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return show(to);
    const from = { ...view }, start = performance.now();
    const c0 = [from.x + from.w / 2, from.y + from.h / 2], c1 = [to.x + to.w / 2, to.y + to.h / 2];
    const w0 = from.w, w1 = to.w, u1 = Math.hypot(c1[0] - c0[0], c1[1] - c0[1]);
    let at;                                   // t from 0 to 1 -> [cx, cy, w]
    let time = 450;
    if (u1 < Math.max(w0, w1) * .8) {
      at = t => {
        const e = 1 - (1 - t) ** 3;
        return [c0[0] + (c1[0] - c0[0]) * e, c0[1] + (c1[1] - c0[1]) * e, w0 + (w1 - w0) * e];
      };
    } else {
      const rho = 1.42, b = i => (w1 * w1 - w0 * w0 + (i ? -1 : 1) * rho ** 4 * u1 * u1) / (2 * (i ? w1 : w0) * rho * rho * u1);
      const r = i => Math.log(-b(i) + Math.sqrt(b(i) ** 2 + 1)), r0 = r(0), S = (r(1) - r0) / rho;
      time = Math.min(1900, Math.max(700, S * 420));
      at = t => {
        const e = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, s = e * S;
        const u = w0 / rho ** 2 * (Math.cosh(r0) * Math.tanh(rho * s + r0) - Math.sinh(r0));
        return [c0[0] + (c1[0] - c0[0]) * u / u1, c0[1] + (c1[1] - c0[1]) * u / u1, w0 * Math.cosh(r0) / Math.cosh(rho * s + r0)];
      };
    }
    const step = now => {
      const t = Math.min(1, (now - start) / time), [cx, cy, w] = t < 1 ? at(t) : [c1[0], c1[1], w1], h = w * ratio();
      show({ x: cx - w / 2, y: cy - h / 2, w, h });
      if (t < 1) gliding = requestAnimationFrame(step);
    };
    gliding = requestAnimationFrame(step);
  }

  // ---- The card ----
  function select(id, go) {
    const p = info[id];
    if (!p) return;
    for (const el of [...pins, ...realms]) el.classList.toggle("on", el.dataset.id === id);
    const title = document.createElement("strong"), kind = document.createElement("small");
    const text = document.createElement("p"), link = document.createElement("a"), close = document.createElement("button");
    title.textContent = p.t;
    kind.textContent = [p.k, p.r].filter(Boolean).join(" · ");
    text.textContent = p.s || "Little has been written about this place yet.";
    link.href = p.u;
    link.textContent = "Read the article";
    close.type = "button";
    close.className = "close";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    close.onclick = deselect;
    card.replaceChildren(close, title, kind, text, link, ...travelPanel(id), ...lorePanel(id), ...tradePanel(id));
    card.hidden = false;
    card.scrollTop = 0;
    showRoutes(id, null);
    ripple(p.x, p.y);
    if (goodPick) goodPick.value = "";
    if (!go) return;
    if (p.b) {
      const w = Math.max((p.b[2] - p.b[0]) * 1.25, (p.b[3] - p.b[1]) * 1.25 / ratio());
      glide({ x: (p.b[0] + p.b[2] - w) / 2, y: (p.b[1] + p.b[3] - w * ratio()) / 2, w, h: w * ratio() });
    } else {
      const w = Math.min(view.w, 480);
      glide({ x: p.x - w / 2, y: p.y - w * ratio() / 2, w, h: w * ratio() });
    }
  }
  function deselect() {
    card.hidden = true;
    clearJourney();
    for (const el of [...pins, ...realms]) el.classList.remove("on");
    showRoutes(null, null);
    if (goodPick) goodPick.value = "";
  }

  // ---- Trade ----
  // A settlement lists its goods under its card, grouped by sells, self-sufficient and buys.
  // Its routes show as white lines. Choosing a good colours that good's routes, orange for
  // exports and blue for imports, with arrows flowing from seller to buyer, names the towns
  // at the other end and fits them all in view. A good can also be shown across the whole
  // world, and clicking any route lists every good it carries.
  const trade = JSON.parse(document.getElementById("atlas-trade")?.textContent || "{}");
  const LEVEL = { 2: "Surplus", 1: "Gain", 0: "Equilibrium", "-1": "Shortfall", "-2": "Deficit" };
  const PROSPERITY = { 2: ["Booming", "▲▲"], 1: ["Rising", "▲"], 0: ["Steady", "▬"], "-1": ["Declining", "▼"], "-2": ["Failing", "▼▼"] };
  const SVGNS = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(SVGNS, "g");
  layer.setAttribute("class", "m-trade");
  svg.insertBefore(layer, svg.querySelector(".m-places"));
  const routes = trade.routes || [], goods = trade.goods || [];
  const routesOf = {}, routesFor = {};
  routes.forEach((r, i) => {
    for (const p of [r[0], r[1]]) (routesOf[p] ||= []).push(i);
    (routesFor[r[2]] ||= []).push(i);
  });
  const pinOf = Object.fromEntries(pins.map(a => [a.dataset.id, a]));
  const boxOf = (trade.lines || []).map(d => {
    const pts = d.slice(1).split("L").map(s => s.split(",").map(Number));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const levelOf = (id, g) => trade.have?.[id]?.find(h => h[0] === g)?.[1];
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const routeTip = atlas.querySelector(".atlas-route"), goodPick = atlas.querySelector("[data-good]");
  let flows = [], flowing = 0;

  // Each settlement's pin is ringed orange if it sells more goods than it buys, blue if the reverse.
  for (const [id, have] of Object.entries(trade.have || {})) {
    const sells = have.filter(h => h[1] > 0).length, buys = have.filter(h => h[1] < 0).length;
    pinOf[id]?.classList.add(sells > buys ? "t-sells" : buys > sells ? "t-buys" : "t-even");
  }
  if (goodPick) {
    const order = goods.map((g, i) => i).filter(i => routesFor[i]).sort((a, b) => goods[a][0].localeCompare(goods[b][0]));
    for (const i of order) {
      const o = make("option", "", `${goods[i][1]} ${goods[i][0]}`);
      o.value = i;
      goodPick.append(o);
    }
    goodPick.addEventListener("change", () => goodPick.value === "" ? deselect() : showGood(+goodPick.value, true));
  }

  function goodButton(g, label, cls, onpick) {
    const b = make("button", cls);
    const icon = make("span", "icon", goods[g][1]), cap = make("span", "cap", label);
    icon.setAttribute("aria-hidden", "true");
    b.type = "button";
    b.append(icon, make("span", "", goods[g][0]), cap);
    b.onclick = onpick;
    return b;
  }

  function tradePanel(id) {
    const have = trade.have?.[id];
    if (!have) return [];
    const mine = routesOf[id] || [];
    const partners = new Set(mine.map(i => routes[i][0] === id ? routes[i][1] : routes[i][0]));
    const stats = make("dl", "trade-stats");
    for (const [k, v] of [["Sells", have.filter(h => h[1] > 0).length], ["Buys", have.filter(h => h[1] < 0).length], ["Partners", partners.size]])
      stats.append(make("dt", "", k), make("dd", "", v));
    const pros = trade.pros?.[id], top = [];
    if (pros !== undefined) {
      const [word, mark] = PROSPERITY[pros];
      const line = make("p", "trade-pros"), value = make("b", "p" + pros), arrow = make("span", "", mark);
      arrow.setAttribute("aria-hidden", "true");
      value.append(arrow, " " + word);
      line.append("Prosperity ", value);
      top.push(line);
    }
    const key = make("div", "trade-key");
    key.hidden = true;
    const out = [make("h3", "", "Trade"), ...top, stats];
    for (const [label, test] of [["Sells", l => l > 0], ["Self-sufficient", l => l === 0], ["Buys", l => l < 0]]) {
      const items = have.filter(h => test(h[1]));
      if (!items.length) continue;
      const list = make("ul", "trade-goods");
      for (const [g, level] of items) {
        const count = mine.filter(i => routes[i][2] === g).length;
        const b = goodButton(g, LEVEL[level], level > 0 ? "out" : level < 0 ? "in" : "even", () => {
          const on = !b.classList.contains("picked");
          for (const x of card.querySelectorAll(".trade-goods button")) { x.classList.remove("picked"); x.setAttribute("aria-pressed", "false"); }
          b.classList.toggle("picked", on);
          b.setAttribute("aria-pressed", on);
          key.hidden = !on;
          if (on) {
            const all = make("button", "trade-all", `See all ${goods[g][0].toLowerCase()} trade`);
            all.type = "button";
            all.onclick = () => showGood(g, true);
            key.replaceChildren(make("span", "", ""), all);
            key.firstChild.innerHTML = count
              ? '<span class="out">Orange</span>: sold from here. <span class="in">Blue</span>: bought here. '
              : "No routes for this good: it is made and used here. ";
          }
          showRoutes(id, on ? g : null, on);
        });
        b.dataset.good = g;
        b.title = count ? `${count} route${count > 1 ? "s" : ""}` : "No routes";
        b.setAttribute("aria-pressed", "false");
        const li = make("li");
        li.append(b);
        list.append(li);
      }
      out.push(make("h4", "", label), list);
    }
    out.push(key);
    return out;
  }

  function clearTrade() {
    layer.replaceChildren();
    flows = [];
    cancelAnimationFrame(flowing);
    routeTip.hidden = true;
    atlas.classList.remove("good-view");
    for (const a of pins) a.classList.remove("partner", "g-sell", "g-buy");
  }

  // Draws lines: each is [line index, kind], kind being white, out or in.
  function paint(lines) {
    lines.sort((a, b) => (a[1] !== "white") - (b[1] !== "white"));
    const hits = [];
    for (const [line, kind] of lines) {
      const path = document.createElementNS(SVGNS, "path");
      path.setAttribute("d", trade.lines[line]);
      path.setAttribute("class", "tr-" + kind);
      path.id = "trl-" + line;
      layer.append(path);
      const hit = document.createElementNS(SVGNS, "path");
      hit.setAttribute("d", trade.lines[line]);
      hit.setAttribute("class", "tr-hit");
      hit.dataset.line = line;
      hits.push(hit);
      if (kind === "white") continue;
      const text = document.createElementNS(SVGNS, "text"), along = document.createElementNS(SVGNS, "textPath");
      text.setAttribute("class", "tr-arrows tr-" + kind);
      along.setAttribute("href", "#trl-" + line);
      text.append(along);
      layer.append(text);
      flows.push({ path, along, length: path.getTotalLength(), step: 0, count: 0 });
    }
    layer.append(...hits);
    layoutFlows();
    if (flows.length && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const start = performance.now();
      const tick = now => {
        for (const f of flows) if (f.step) f.along.setAttribute("startOffset", ((now - start) / 1000 * f.step * 1.4) % f.step - f.step);
        flowing = requestAnimationFrame(tick);
      };
      flowing = requestAnimationFrame(tick);
    }
  }

  function showRoutes(id, good, fitting) {
    clearTrade();
    if (!id || !routesOf[id]) return;
    const drawn = new Map(), ends = [id];
    for (const i of routesOf[id]) {
      const [from, to, g, line] = routes[i];
      const hot = good !== null && g === good;
      const kind = !hot ? "white" : from === id ? "out" : "in";
      if (hot) {
        const other = from === id ? to : from;
        pinOf[other]?.classList.add("partner");
        ends.push(other);
      }
      const was = drawn.get(line);
      if (was && (was !== "white" || kind === "white")) continue;
      drawn.set(line, kind);
    }
    paint([...drawn]);
    if (fitting && ends.length > 1) fit(ends, [...drawn].filter(d => d[1] !== "white").map(d => d[0]));
  }

  // One good across the whole world: sellers ringed orange, buyers blue, arrows seller to buyer.
  function showGood(g, fitting) {
    for (const el of [...pins, ...realms]) el.classList.remove("on");
    clearTrade();
    atlas.classList.add("good-view");
    if (goodPick) goodPick.value = g;
    const lines = new Set(), ends = new Set();
    for (const i of routesFor[g] || []) {
      lines.add(routes[i][3]);
      ends.add(routes[i][0]);
      ends.add(routes[i][1]);
    }
    const sellers = [], buyers = [];
    for (const [id, have] of Object.entries(trade.have || {})) {
      const l = levelOf(id, g);
      if (l > 0) sellers.push([id, l]);
      if (l < 0) buyers.push([id, l]);
    }
    for (const [id] of sellers) pinOf[id]?.classList.add("g-sell", "partner");
    for (const [id] of buyers) pinOf[id]?.classList.add("g-buy", "partner");
    const close = make("button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = deselect;
    const title = make("strong", "", `${goods[g][1]} ${goods[g][0]}`);
    const out = [close, title, make("small", "", "Trade good · whole world"),
      make("p", "trade-key", "Orange arrows run from seller to buyer. Choose a place to see its trade.")];
    for (const [label, list, cls] of [["Sells", sellers, "out"], ["Buys", buyers, "in"]]) {
      if (!list.length) continue;
      list.sort((a, b) => cls === "out" ? b[1] - a[1] : a[1] - b[1]);
      const ul = make("ul", "trade-goods");
      for (const [id, l] of list) {
        const b = make("button", cls);
        b.type = "button";
        b.append(make("span", "", info[id]?.t || id), make("span", "cap", LEVEL[l]));
        b.onclick = () => { select(id, true); history.replaceState(null, "", "#" + id); };
        const li = make("li");
        li.append(b);
        ul.append(li);
      }
      out.push(make("h4", "", `${label} (${list.length})`), ul);
    }
    card.replaceChildren(...out);
    card.hidden = false;
    card.scrollTop = 0;
    paint([...lines].map(l => [l, "out"]));
    if (fitting) fit([...ends], [...lines]);
  }

  // Moves the view so these places and lines sit in the part of the map the card doesn't cover.
  function fit(ids, lines, extra = []) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const add = (x0, y0, x1, y1) => { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); };
    for (const id of ids) if (info[id]) add(info[id].x, info[id].y, info[id].x, info[id].y);
    for (const l of lines) add(...boxOf[l]);
    for (const [x, y] of extra) add(x, y, x, y);
    if (!isFinite(b[0])) return;
    const cw = atlas.clientWidth, ch = atlas.clientHeight, pad = 36;
    let left = 0, bottom = 0;
    if (!card.hidden) {
      if (matchMedia("(max-width: 640px)").matches) bottom = ch - card.offsetTop;
      else left = card.offsetLeft + card.offsetWidth;
    }
    let aw = cw - left - 2 * pad, ah = ch - bottom - 2 * pad;
    if (aw < 120 || ah < 120) { left = bottom = 0; aw = cw - 2 * pad; ah = ch - 2 * pad; }
    const s = Math.max((b[2] - b[0]) / aw, (b[3] - b[1]) / ah, 260 / cw);   // map units per pixel
    const w = s * cw, h = w * ratio();
    glide({ x: b[0] - (left + pad) * s - (aw * s - (b[2] - b[0])) / 2, y: b[1] - pad * s - (ah * s - (b[3] - b[1])) / 2, w, h });
  }

  // Clicking a route lists every good carried between its two ends, both ways.
  function showRouteTip(line, e) {
    const [a, b] = [routes.find(r => r[3] === line)[0], routes.find(r => r[3] === line)[1]];
    const between = routes.filter(r => (r[0] === a && r[1] === b) || (r[0] === b && r[1] === a));
    const parts = [];
    for (const [from, to] of [[a, b], [b, a]]) {
      const carried = between.filter(r => r[0] === from && r[1] === to).map(r => r[2]);
      if (!carried.length) continue;
      const head = make("strong", "", `${info[from]?.t || from} → ${info[to]?.t || to}`);
      const ul = make("ul");
      for (const g of carried) ul.append(make("li", "", `${goods[g][1]} ${goods[g][0]}`));
      parts.push(head, ul);
    }
    routeTip.replaceChildren(...parts);
    routeTip.hidden = false;
    const box = atlas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    routeTip.style.left = Math.min(x + 12, box.width - routeTip.offsetWidth - 8) + "px";
    routeTip.style.top = Math.min(y + 12, box.height - routeTip.offsetHeight - 8) + "px";
  }

  function layoutFlows() {                    // arrows keep their size on screen at any zoom
    const px = view.w / (atlas.clientWidth || 1), size = 8.5 * px;
    for (const f of flows) {
      f.along.parentNode.setAttribute("font-size", size);
      const step = size * 2.2, count = Math.ceil(f.length / step) + 2;
      if (Math.abs(step - f.step) < step * .02 && f.count === count) continue;
      f.along.textContent = "▶".repeat(count);
      f.along.parentNode.setAttribute("letter-spacing", 0);
      const glyph = f.along.getComputedTextLength() / count || size;
      f.along.parentNode.setAttribute("letter-spacing", step - glyph);
      f.step = step;
      f.count = count;
    }
  }


  // ---- Ink: realm borders drawn in on hover, and a ripple where a place is chosen ----
  const SVGNS2 = "http://www.w3.org/2000/svg";
  const fx = document.createElementNS(SVGNS2, "g");
  fx.setAttribute("class", "m-fx");
  svg.append(fx);
  function ripple(x, y) {
    if (x === undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = document.createElementNS(SVGNS2, "circle");
    c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", 26 * view.w / atlas.clientWidth);
    c.setAttribute("class", "ripple");
    fx.append(c);
    setTimeout(() => c.remove(), 900);
  }
  for (const r of realms) r.addEventListener("pointerenter", e => {
    if (e.pointerType !== "mouse" || r.classList.contains("inking")) return;
    for (const path of r.querySelectorAll(":scope > path")) {
      if (!path.dataset.len) path.dataset.len = Math.ceil(path.getTotalLength());
      path.style.setProperty("--len", path.dataset.len);
    }
    r.classList.add("inking");
    setTimeout(() => r.classList.remove("inking"), 1100);
  });

  // ---- Lore: tales, places of interest, and each place's dated history ----
  const lore = JSON.parse(document.getElementById("atlas-lore")?.textContent || "{}");
  const tales = lore.tales || [], points = lore.points || [], pastOf = lore.history || {};
  const KIND = { war: "War", massacre: "Massacre", beast: "Dra'iq attack", crowning: "Crowning", founding: "Founding",
    burning: "Burning", death: "Death", tale: "Tale" };
  const GLYPH = {             // small ink drawings, in a box from -5 to 5
    war: "M-4 4L4-4M-4-4L4 4M-4.5 1.5l3 3M1.5 4.5l3-3",
    massacre: "M0-4.5C2 -1 3.5 1 3.5 2.3A3.5 3.5 0 0 1-3.5 2.3C-3.5 1-2-1 0-4.5Z",
    beast: "M-4.5 3C-3-1 0-3 4.5-4C2-2 1.5 0 2 2C0 0-2 1-4.5 3ZM-1 3.5l1 1.5",
    crowning: "M-4.5 3.5h9l.5-7-3 3-2-4-2 4-3-3z",
    founding: "M-3 4.5V-4.5M-3-4.5h6l-1.5 2 1.5 2h-6",
    burning: "M0 4.5C-3 4.5-4 2-3-.5-2.5 1-1.5 1-1.5 1-2-2 0-3.5.5-4.5 1-2 3.5-1 3.5 1.5 3.5 3.5 2 4.5 0 4.5Z",
    death: "M-3 4.5V-1A3 3 0 0 1 3-1V4.5ZM0-2.5V1.5M-1.5-1h3",
    tale: "M-4.5-3.5C-2-4.5 0-3.5 0-3.5S2-4.5 4.5-3.5V3.5C2 2.5 0 3.5 0 3.5S-2 2.5-4.5 3.5ZM0-3.5V3.5",
  };
  const loreLayer = document.createElementNS(SVGNS2, "g");
  loreLayer.setAttribute("class", "m-lore");
  svg.insertBefore(loreLayer, fx);
  const mark = (cls, x, y, data, name, kind, inner) => {
    const a = document.createElementNS(SVGNS2, "a");
    a.setAttribute("class", cls);
    a.setAttribute("transform", `translate(${x} ${y})`);
    a.setAttribute("tabindex", "0");
    a.setAttribute("role", "button");
    a.setAttribute("aria-label", name);
    Object.assign(a.dataset, data, { name, kind });
    const g = document.createElementNS(SVGNS2, "g");
    g.setAttribute("class", "mk");
    g.innerHTML = inner;
    a.append(g);
    loreLayer.append(a);
    return a;
  };
  const tidy = s => s.replace(/[<>&"]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]);
  for (const [pid, list] of Object.entries(pastOf)) {
    const p = info[pid];
    if (p) mark("m-event", p.x - 9, p.y - 8, { hist: pid }, `${p.t}: ${list.length} dated event${list.length > 1 ? "s" : ""}`, "History",
      '<circle r="4"/><path d="M0-2.6l.8 1.8 1.8.8-1.8.8L0 2.6l-.8-1.8-1.8-.8 1.8-.8z"/>');
  }
  // Wide places (rivers, ranges, seas) are written across the land, and can't be clicked.
  const areaLayer = document.createElementNS(SVGNS2, "g");
  areaLayer.setAttribute("class", "m-areas");
  areaLayer.setAttribute("aria-hidden", "true");
  svg.insertBefore(areaLayer, svg.querySelector(".m-places"));
  // Each follows its own line, and grows to fill it as the map is zoomed (see sizeAreas).
  var areaNames = points.filter(q => q.a).map((q, n) => {
    const p = q.l, at = i => p[Math.max(0, Math.min(p.length - 1, i))];
    let curve = "", long = 0;
    for (let i = 0; i < p.length - 1; i++) {    // a smooth curve through every point
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      curve += `C${b[0] + (c[0] - a[0]) / 6},${b[1] + (c[1] - a[1]) / 6} ${c[0] - (d[0] - b[0]) / 6},${c[1] - (d[1] - b[1]) / 6} ${c[0]},${c[1]}`;
      long += Math.hypot(c[0] - b[0], c[1] - b[1]);
    }
    const past = (a, b) => {                    // straight on past the end, for when the name is wider than its line
      const k = long / Math.hypot(b[0] - a[0], b[1] - a[1]);
      return `${b[0] + (b[0] - a[0]) * k},${b[1] + (b[1] - a[1]) * k}`;
    };
    const line = document.createElementNS(SVGNS2, "path"), t = document.createElementNS(SVGNS2, "text"), along = document.createElementNS(SVGNS2, "textPath");
    line.id = "area-" + n;
    line.setAttribute("d", `M${past(at(1), at(0))}L${at(0)}${curve}L${past(at(p.length - 2), at(p.length - 1))}`);
    along.setAttribute("href", "#area-" + n);
    along.setAttribute("startOffset", "50%");
    along.textContent = q.t;
    t.setAttribute("class", q.i);
    t.setAttribute("dy", ".32em");
    t.append(along);
    areaLayer.append(line, t);
    return { t, line, along, long, chars: q.t.length, name: q.t, water: q.i.includes("water"), wide: 0 };
  });
  function measureAreas() {
    const pen = document.createElement("canvas").getContext("2d"), face = getComputedStyle(atlas).getPropertyValue("--display");
    for (const a of areaNames) {                // the name's width, in ems
      pen.font = `${a.water ? "italic" : "small-caps"} 600 100px ${face}`;
      a.wide = pen.measureText(a.name).width / 100;
    }
    sizeAreas();
  }
  function sizeAreas() {
    const px = view.w / atlas.clientWidth;
    for (const a of areaNames || []) {
      const fit = a.long * .8 / (a.wide + a.chars * .06), size = Math.max(13.5 * px, Math.min(25 * px, fit));
      const space = Math.max(.04, Math.min(.5, (a.long * .95 / size - a.wide) / a.chars));
      a.t.style.display = size * a.wide > a.long * 1.6 ? "none" : "";     // it waits until there's room for it
      a.size = size; a.run = size * (a.wide + a.chars * space);
      a.t.style.fontSize = size + "px";
      a.t.style.letterSpacing = size * space + "px";
      a.t.style.strokeWidth = size * .2 + "px";
    }
  }
  measureAreas();
  document.fonts?.ready.then(measureAreas);
  points.forEach((q, i) => q.a || mark("m-poi" + (q.p ? " bead" : ""), q.x, q.y, { poi: i }, q.t, "Place of interest",
    `<path class="d" d="M0-4.5L4.5 0 0 4.5-4.5 0Z"/><text y="-8">${tidy(q.t)}</text>`));
  tales.forEach((t, i) => mark("m-tale k-" + t.k + (t.f ? " fable" : ""), t.x + 10, t.y - 10, { tale: i }, t.t, KIND[t.k] || "Tale",
    `<circle r="7.5"/><path d="${GLYPH[t.k] || GLYPH.tale}"/>`));

  // ---- Keeping names apart ----
  // Names that would collide move to another side of their icon, or wait until there's room.
  // The more important a place, the earlier it chooses. Everything here is in screen pixels.
  const RADIUS = { capital: 9, city: 7, town: 5, castle: 5, temple: 7 }, RANK = { capital: 0, city: 1, town: 2, castle: 3, temple: 4 };
  const pen = document.createElement("canvas").getContext("2d");
  const spots = [...pins.map(a => {
    const kind = Object.keys(RADIUS).find(k => a.classList.contains("m-" + k)), p = info[a.dataset.id];
    return { a, x: p.x, y: p.y, r: RADIUS[kind], rank: RANK[kind], label: a.querySelector("text"), up: 11 };
  }), ...[...loreLayer.querySelectorAll("a")].map(a => {
    const at = a.transform.baseVal[0].matrix, poi = a.classList.contains("m-poi");
    return { a, x: at.e, y: at.f, r: poi ? 4.5 : a.classList.contains("m-tale") ? 7.5 : 4, rank: 5,
      label: poi && !a.classList.contains("bead") ? a.querySelector("text") : null, up: 8 };
  })];
  const written = [...svg.querySelectorAll(".m-names text, .m-seas text")].map(t => ({
    t, along: t.firstElementChild, line: t.previousElementSibling, moves: !!t.closest(".m-names") }));
  const overlap = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const total = (boxes, others) => { let n = 0; for (const a of boxes) for (const b of others) n += overlap(a, b); return n; };
  function measureNames() {
    for (const s of spots) if (s.label) {
      const f = getComputedStyle(s.label);
      s.size = parseFloat(f.fontSize);
      pen.font = `${f.fontWeight} ${s.size}px ${f.fontFamily}`;
      s.w = pen.measureText(s.label.textContent).width + 3;
    }
    for (const n of [...written, ...areaNames]) if (!n.pts) {      // walk each line once; asking the browser every time is slow
      n.full = n.line.getTotalLength();
      n.pts = Array.from({ length: 401 }, (_, i) => { const p = n.line.getPointAtLength(n.full * i / 400); return [p.x, p.y]; });
    }
  }
  // Boxes along a curve for a name `run` wide and `high` tall, moved `by` along it and `off` across it.
  function curved(name, run, high, by, off, px) {
    const mid = name.full / 2, point = at => {
      const f = Math.max(0, Math.min(399.999, at / name.full * 400)), i = Math.floor(f), [a, b] = [name.pts[i], name.pts[i + 1]];
      return { x: a[0] + (b[0] - a[0]) * (f - i), y: a[1] + (b[1] - a[1]) * (f - i) };
    };
    const n = Math.max(1, Math.ceil(run / high)), out = [];
    for (let i = 0; i < n; i++) {
      const at = mid + (by + ((i + .5) / n - .5) * run) * px, p = point(at), q = point(at + px);
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1, x = (p.x - (q.y - p.y) / d * off * px) / px, y = (p.y + (q.x - p.x) / d * off * px) / px;
      out.push([x - high * .56, y - high * .56, x + high * .56, y + high * .56]);
    }
    return out;
  }
  function layNames() {
    const px = view.w / atlas.clientWidth, k = parseFloat(atlas.style.getPropertyValue("--pin")) / px, level = +atlas.dataset.level;
    const shown = spots.filter(s => getComputedStyle(s.a).display !== "none"), icons = [], taken = [];
    for (const s of shown) {
      s.X = s.x / px; s.Y = s.y / px;
      s.box = [s.X - s.r * k, s.Y - s.r * k, s.X + s.r * k, s.Y + s.r * k];
      icons.push(s.box);
      s.first = s.a.matches(".on, .partner");
    }
    // Where a name can go, best first: above, below, right, left, then the corners
    const seats = s => {
      const w = s.w, h = s.size, r = s.r + 3;
      return [[0, -s.up, "middle"], [0, r + h * .8, "middle"], [r, h * .35, "start"], [-r, h * .35, "end"],
        [r * .6, -r * .7, "start"], [-r * .6, -r * .7, "end"], [r * .6, r * .7 + h * .7, "start"], [-r * .6, r * .7 + h * .7, "end"]].map(([x, y, side]) => {
        const left = side === "middle" ? x - w / 2 : side === "start" ? x : x - w;
        return { x, y, side, box: [s.X + left * k, s.Y + (y - h * .8) * k, s.X + (left + w) * k, s.Y + (y + h * .24) * k] };
      });
    };
    const capitals = shown.filter(s => s.rank === 0).map(s => seats(s)[0].box);
    // Names on curves: realms and wide places may slide a little along their line; seas stay put
    const slide = (n, run, high, most) => {
      let best = null;
      const side = Math.min(high * .8, 40 / px);  // never so far that it leaves its land
      for (const off of most ? [0, -side, side] : [0]) for (let by = -most; by <= most; by += Math.max(12, most / 4)) {
        const boxes = curved(n, run, high, by, off, px), area = run * high;
        const cost = (total(boxes, icons) + 3 * total(boxes, capitals) + 15 * total(boxes, taken)) / area + (Math.abs(by) + Math.abs(off) * 1.5) / 400;
        if (!best || cost < best.cost - 1e-6) best = { cost, boxes, by, off };
        if (!most) break;
      }
      n.along.setAttribute("startOffset", n.full / 2 + best.by * px);
      n.t.setAttribute("dy", `${(best.off * px / n.em) + .35}em`);
      const wait = !!n.chars && total(best.boxes, taken) / (run * high) > .004;   // a wide place that would cross another name
      n.t.toggleAttribute("data-wait", wait);
      if (!wait) taken.push(...best.boxes);
    };
    if (names.style.opacity !== "0.25") for (const n of written) {
      if (getComputedStyle(n.t.parentNode).display === "none") continue;
      const f = getComputedStyle(n.t), size = parseFloat(f.fontSize) / px;
      n.em = size * px;
      pen.font = `${f.fontStyle} ${f.fontWeight} 100px ${f.fontFamily}`;
      const word = f.textTransform === "uppercase" ? n.t.textContent.toUpperCase() : n.t.textContent;
      slide(n, size * pen.measureText(word).width / 100 + word.length * parseFloat(f.letterSpacing) / px, size, n.moves ? Math.min(48, 70 / px) : 0);
    }
    if (getComputedStyle(areaLayer).display !== "none") for (const n of areaNames) {
      if (n.t.style.display === "none") continue;
      n.em = n.size;
      slide(n, n.run / px, n.size / px, Math.min(40, n.run / px * .2));
    }
    // Then the places, the important ones first
    const wanted = shown.filter(s => s.label && (s.first || s.rank === 0 || (s.rank === 1 ? level > 1 : level > 2)))
      .sort((a, b) => b.first - a.first || a.rank - b.rank);
    for (const s of wanted) {
      const others = icons.filter(b => b !== s.box), size = s.w * s.size * 1.04 * k * k;
      let best = null;
      seats(s).forEach((seat, i) => {
        const names = total([seat.box], taken) / size, marks = total([seat.box], others) / size;
        const cut = seat.box[0] < 0 || seat.box[2] > W / px ? 2 : 0;       // it would run off the map
        const cost = cut + names * 8 + marks * 3 + i * .02 - (s.seat === i ? .03 : 0);
        if (!best || cost < best.cost) best = { ...seat, i, cost, names, marks };
      });
      const wait = !s.first && s.rank > 0 && (best.names > .008 || best.marks > .16);
      s.a.toggleAttribute("data-wait", wait);
      s.seat = best.i;
      s.label.setAttribute("x", best.x);
      s.label.setAttribute("y", best.y);
      s.label.style.textAnchor = best.side;
      if (!wait) taken.push(best.box);
    }
  }
  let laid = 0, due = 0;
  function tidyNames(again) {                   // only a change of scale or of what's shown needs it, not a pan
    const scale = view.w / atlas.clientWidth;
    if (!again && Math.abs(scale / laid - 1) < 1e-4) return;
    if (due) return;
    due = setTimeout(() => { due = 0; laid = view.w / atlas.clientWidth; layNames(); }, laid ? 90 : 0);
  }
  measureNames();
  tidyNames(true);
  document.fonts?.ready.then(() => { measureNames(); tidyNames(true); });
  new MutationObserver(list => list.some(m => m.oldValue !== m.target.getAttribute("class")) && tidyNames(true))
    .observe(atlas, { subtree: true, attributes: true, attributeFilter: ["class"], attributeOldValue: true });

  function lorePanel(id) {
    const out = [], list = pastOf[id], here = points.map((q, i) => [q, i]).filter(([q]) => q.p === id);
    const told = tales.map((t, i) => [t, i]).filter(([t]) => t.p === id);
    if (list) {
      const ul = make("ul", "lore-history");
      list.forEach(([when, text, url, page], n) => {
        const li = make("li", n >= 4 ? "more" : "");
        const a = make("a", "", page);
        a.href = url;
        li.append(make("b", "", when), " ", make("span", "", text), " ", a);
        ul.append(li);
      });
      out.push(make("h3", "", "History"), ul);
      if (list.length > 4) {
        const more = make("button", "lore-more", `Show all ${list.length}`);
        more.type = "button";
        more.onclick = () => { ul.classList.add("all"); more.remove(); };
        out.push(more);
      }
    }
    if (here.length || told.length) {
      const ul = make("ul", "lore-here");
      for (const [t, i] of told) {
        const b = make("button", "", t.t);
        b.type = "button";
        b.onclick = () => showTale(i);
        const li = make("li");
        li.append(make("small", "", (KIND[t.k] || "Tale") + " · "), b);
        ul.append(li);
      }
      for (const [q, i] of here) {
        const b = make("button", "", q.t);
        b.type = "button";
        b.onclick = () => showPoint(i);
        const li = make("li");
        li.append(make("small", "", "Place · "), b);
        ul.append(li);
      }
      out.push(make("h3", "", "Tales and places here"), ul);
    }
    return out;
  }

  function loreCard(item, kindText, linkText, at) {
    for (const el of [...pins, ...realms]) el.classList.remove("on");
    clearTrade();
    clearJourney();
    const close = make("button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = deselect;
    const link = make("a", "", linkText);
    link.href = item.u;
    const out = [close, make("strong", "", item.t), make("small", "", kindText),
      make("p", "", item.s || "Little has been written about this yet."), link];
    if (at && info[at]) {
      const b = make("button", "lore-at", `At ${info[at].t}`);
      b.type = "button";
      b.onclick = () => { select(at, true); history.replaceState(null, "", "#" + at); };
      out.push(make("br"), b);
    }
    card.replaceChildren(...out);
    card.hidden = false;
    card.scrollTop = 0;
    ripple(item.x, item.y);
    const w = Math.min(view.w, 420);
    glide({ x: item.x - w / 2, y: item.y - w * ratio() / 2, w, h: w * ratio() });
  }
  function showTale(i) {
    const t = tales[i];
    loreCard(t, [t.f ? "Legend" : "Tale", KIND[t.k]].filter((v, n, a) => v && a.indexOf(v) === n).join(" · "), "Read the tale", t.p);
  }
  function showPoint(i) {
    const q = points[i];
    loreCard(q, ["Place of interest", q.r].filter(Boolean).join(" · "), "Read the article", q.p);
  }

  // ---- Travel: journeys, reach and the scale ----
  const TRAVEL = JSON.parse(document.getElementById("atlas-travel")?.textContent || "{}");
  const net = trade.travel || { nodes: [], edges: [] };
  const per = TRAVEL.per_unit || 1, unit = TRAVEL.unit || "miles";
  const MODES = TRAVEL.modes || [{ name: "On foot", day: 20, sand: 1 }];
  const nodeOf = {}, links = net.nodes.map(() => []);
  net.nodes.forEach((n, i) => { if (n[2]) nodeOf[n[2]] = i; });
  net.edges.forEach((e, i) => { links[e[0]].push(i); links[e[1]].push(i); });
  const journeyLayer = document.createElementNS(SVGNS2, "g");
  journeyLayer.setAttribute("class", "m-journey");
  svg.insertBefore(journeyLayer, svg.querySelector(".m-places"));
  let picking = null, trip = null;

  function days(e, mode) {                    // how long one edge takes
    const [, , kind, len, sandy] = e;
    if (kind === "sea") return len * per / (TRAVEL.ship || 90);
    const factor = kind === "track" ? TRAVEL.track || .75 : kind === "trail" ? TRAVEL.trail || .6 : 1;
    return ((len - sandy) + sandy / (mode.sand || 1)) * per / (mode.day * factor);
  }
  function route(start, mode, goal) {        // Dijkstra over the travel graph, in days
    const zoneOk = z => !z || z === net.nodes[start][3] || (goal !== undefined && z === net.nodes[goal][3]);
    const dist = new Float64Array(net.nodes.length).fill(Infinity), via = new Int32Array(net.nodes.length).fill(-1);
    const heap = [[0, start]];
    dist[start] = 0;
    while (heap.length) {
      let best = 0;
      for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[best][0]) best = i;
      const [d, u] = heap[best];
      heap[best] = heap[heap.length - 1];
      heap.pop();
      if (d > dist[u]) continue;
      if (u === goal) break;
      for (const ei of links[u]) {
        const e = net.edges[ei], v = e[0] === u ? e[1] : e[0];
        if (!zoneOk(net.nodes[v][3])) continue;
        const nd = d + days(e, mode);
        if (nd < dist[v]) { dist[v] = nd; via[v] = ei; heap.push([nd, v]); }
      }
    }
    return { dist, via };
  }
  function edgePoints(e, from) {              // an edge's points, starting at node `from`
    const n = net.nodes, pts = [[n[e[0]][0], n[e[0]][1]]];
    for (let i = 0; i < e[5].length; i += 2) pts.push([e[5][i], e[5][i + 1]]);
    pts.push([n[e[1]][0], n[e[1]][1]]);
    return e[0] === from ? pts : pts.reverse();
  }
  const WEEK = TRAVEL.week || 4, HOURS = TRAVEL.hours || 32;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const say = d => {                        // in Artisans days and weeks
    if (d < 1) return `about ${plural(Math.max(1, Math.round(d * HOURS)), "hour")}`;
    if (d < WEEK) return `${Math.round(d * 2) / 2} day${d >= 1.25 ? "s" : ""}`;
    const n = Math.round(d), w = Math.floor(n / WEEK), r = n % WEEK;
    return plural(w, "week") + (r ? `, ${plural(r, "day")}` : "");
  };
  const far = u => `${Math.round(u * per).toLocaleString()} ${unit}`;

  function travelPanel(id) {
    if (nodeOf[id] === undefined) return [];
    const row = make("div", "travel-row");
    const go = make("button", "", "Travel from here"), reach = make("button", "", "How far in two weeks?");
    go.type = reach.type = "button";
    go.onclick = () => {
      picking = id;
      clearJourney(true);
      row.replaceChildren(make("span", "travel-pick", "Now choose where to go on the map."));
      const cancel = make("button", "", "Cancel");
      cancel.type = "button";
      cancel.onclick = () => { picking = null; select(id, false); };
      row.append(cancel);
      atlas.classList.add("picking");
    };
    reach.onclick = () => showReach(id, 0);
    row.append(go, reach);
    return [row];
  }

  function clearJourney(keepCard) {
    journeyLayer.replaceChildren();
    atlas.classList.remove("picking", "reaching");
    trip = null;
    if (!keepCard) picking = null;
  }

  function finishJourney(to) {
    const from = picking;
    picking = null;
    atlas.classList.remove("picking");
    if (from === to) return select(to, false);
    journey(from, to, 0, true);
  }

  function journey(from, to, m, fitting) {
    const a = nodeOf[from], b = nodeOf[to];
    if (a === undefined || b === undefined) {
      if (info[from]) select(from, true);
      return;
    }
    clearTrade();
    clearJourney();
    for (const el of [...pins, ...realms]) el.classList.toggle("on", el.dataset.id === from || el.dataset.id === to);
    const mode = MODES[m] || MODES[0];
    const { dist, via } = route(a, mode, b);
    if (!isFinite(dist[b])) {
      card.replaceChildren(make("strong", "", "No way through"), make("p", "", `Nothing joins ${info[from].t} and ${info[to].t} by road, track or sea.`));
      card.hidden = false;
      return;
    }
    const legs = [], stops = [];
    for (let u = b; u !== a;) {
      const e = net.edges[via[u]], v = e[0] === u ? e[1] : e[0];
      legs.unshift([e, v]);
      u = v;
    }
    const pts = [], by = { road: 0, track: 0, trail: 0, sea: 0 };
    let sandy = 0;
    for (const [e, v] of legs) {
      const run = edgePoints(e, v);
      pts.push(...(pts.length ? run.slice(1) : run));
      by[e[2]] += e[3];
      if (e[2] !== "sea") sandy += e[4];
      const u = e[0] === v ? e[1] : e[0], n = net.nodes[u];
      if (n[2] && n[2] !== to && info[n[2]]) stops.push(n[2]);
    }
    trip = { from, to, m };
    const d = "M" + pts.map(p => p.join(",")).join("L");
    for (const cls of ["j-under", "j-line"]) {
      const path = document.createElementNS(SVGNS2, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", cls);
      journeyLayer.append(path);
    }
    // the card
    const close = make("button", "close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.onclick = () => { deselect(); history.replaceState(null, "", location.pathname); };
    const title = make("strong", "", `${info[from].t} to ${info[to].t}`);
    const chips = make("div", "travel-modes");
    MODES.forEach((md, i) => {
      const t = i === m ? dist[b] : route(a, md, b).dist[b];
      const c = make("button", i === m ? "on" : "");
      c.type = "button";
      c.append(make("span", "", md.name), make("b", "", say(t)));
      c.onclick = () => { journey(from, to, i, false); history.replaceState(null, "", `#from=${from}&to=${to}&by=${i}`); };
      chips.append(c);
    });
    const total = Object.values(by).reduce((x, y) => x + y, 0);
    const parts = make("ul", "travel-legs");
    for (const [k, label] of [["road", "by road"], ["track", "on tracks"], ["trail", "across open country"], ["sea", "by sea"]])
      if (by[k] > 1) parts.append(make("li", "k-" + k, `${far(by[k])} ${label}`));
    const via_ = stops.length ? make("p", "travel-via", "By way of " + stops.map(s => info[s].t).join(", ") + ".") : null;
    const note = make("p", "travel-note", `About ${far(total)} in all. Sea legs assume a ship at ${TRAVEL.ship || 90} ${unit} a day.` +
      (sandy > 1 ? ` ${far(sandy)} of it crosses the sands of Bali, where zarbuck struggle.` : ""));
    card.replaceChildren(close, title, make("small", "", "Journey"), chips, parts, ...(via_ ? [via_] : []), note);
    card.hidden = false;
    card.scrollTop = 0;
    if (fitting) fit([from, to], [], pts);
    if (fitting) history.replaceState(null, "", `#from=${from}&to=${to}&by=${m}`);
  }

  // Reach: the roads and seas within 1, 3 and 7 days of a place.
  function showReach(id, m) {
    const a = nodeOf[id];
    if (a === undefined) return;
    clearTrade();
    clearJourney();
    atlas.classList.add("reaching");
    const mode = MODES[m] || MODES[0];
    const { dist } = route(a, mode);
    const L = [1, WEEK, 2 * WEEK], bands = [[L[2], "r7"], [L[1], "r3"], [L[0], "r1"]], within = { [L[0]]: 0, [L[1]]: 0, [L[2]]: 0 };
    for (const [limit, cls] of bands) {
      let d = "";
      for (const e of net.edges) {
        if (e[2] !== "trail" && dist[e[0]] <= limit && dist[e[1]] <= limit) d += "M" + edgePoints(e, e[0]).map(p => p.join(",")).join("L");
      }
      const path = document.createElementNS(SVGNS2, "path");
      path.setAttribute("d", d);
      path.setAttribute("class", "reach " + cls);
      journeyLayer.append(path);
    }
    for (const [pid, n] of Object.entries(nodeOf)) {
      if (pid === id) continue;
      for (const l of L) if (dist[n] <= l) within[l]++;
    }
    const row = card.querySelector(".travel-row");
    if (row) {
      const box = make("div", "reach-key");
      const chips = make("div", "travel-modes");
      MODES.forEach((md, i) => {
        const c = make("button", i === m ? "on" : "", md.name);
        c.type = "button";
        c.onclick = () => showReach(id, i);
        chips.append(c);
      });
      box.append(chips);
      for (const [l, cls] of [[L[0], "r1"], [L[1], "r3"], [L[2], "r7"]]) {
        const li = make("p", "");
        li.append(make("i", cls), ` Within ${["a day", "a week", "two weeks"][L.indexOf(l)]}: ${within[l]} place${within[l] === 1 ? "" : "s"}`);
        box.append(li);
      }
      card.querySelector(".reach-key")?.remove();
      row.after(box);
    }
    const near = net.nodes.filter((n, i) => dist[i] <= L[2]).map(n => [n[0], n[1]]);
    fit([id], [], near);
  }

  // The scale bar, and a ruler for straight-line distances.
  const scale = make("div", "atlas-scale");
  atlas.append(scale);
  function drawScale() {
    const pxPerUnit = atlas.clientWidth / view.w;
    let best = 1;
    for (const n of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) if (n / per * pxPerUnit <= 130) best = n;
    scale.replaceChildren(make("i"), make("span", "", `${best} ${unit}`));
    scale.firstChild.style.width = `${best / per * pxPerUnit}px`;
  }
  let measuring = false, ruler = [];
  const rulerBtn = make("button", "", "📏");
  rulerBtn.type = "button";
  rulerBtn.title = "Measure a distance";
  rulerBtn.setAttribute("aria-label", "Measure a distance");
  rulerBtn.setAttribute("aria-pressed", "false");
  atlas.querySelector(".atlas-tools")?.append(rulerBtn);
  const rulerLayer = document.createElementNS(SVGNS2, "g");
  rulerLayer.setAttribute("class", "m-ruler");
  svg.append(rulerLayer);
  rulerBtn.onclick = () => {
    measuring = !measuring;
    rulerBtn.setAttribute("aria-pressed", measuring);
    atlas.classList.toggle("measuring", measuring);
    ruler = [];
    rulerLayer.replaceChildren();
  };
  function measureAt(e) {
    const box = atlas.getBoundingClientRect();
    ruler.push([view.x + (e.clientX - box.left) / box.width * view.w, view.y + (e.clientY - box.top) / box.height * view.h]);
    let total = 0;
    for (let i = 1; i < ruler.length; i++) total += Math.hypot(ruler[i][0] - ruler[i - 1][0], ruler[i][1] - ruler[i - 1][1]);
    const px = view.w / atlas.clientWidth, last = ruler[ruler.length - 1];
    const flip = last[0] > view.x + view.w * .62, tx = last[0] + (flip ? -8 : 8) * px;   // keep the words inside the map
    rulerLayer.innerHTML = `<path d="M${ruler.map(p => p.join(",")).join("L")}" style="stroke-width:${2 * px}px;stroke-dasharray:${6 * px} ${4 * px}"/>` +
      ruler.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${3.5 * px}"/>`).join("") +
      (ruler.length > 1 ? `<text x="${tx}" y="${last[1] - 8 * px}" text-anchor="${flip ? "end" : "start"}" style="font-size:${13 * px}px;stroke-width:${3 * px}px">${far(total)} as the crow flies` +
        // how long the straight line takes at each pace, as if there were a road all the way
        [...MODES.map(m => [m.name, total * per / m.day]), ["Under sail", total * per / (TRAVEL.ship || 90)]]
          .map(([name, d]) => `<tspan class="pace" x="${tx}" dy="${15 * px}" style="font-size:${11.5 * px}px">${name}: ${say(d)}</tspan>`).join("") +
        "</text>" : "");
  }
  addEventListener("keydown", e => { if (e.key === "Escape" && measuring) rulerBtn.click(); });

  // ---- Pointer ----
  const held = new Map();
  let moved = 0, pinch = 0;
  svg.addEventListener("pointerdown", e => {
    if (e.button) return;
    if (!held.size) moved = 0;
    held.set(e.pointerId, [e.clientX, e.clientY]);
    cancelAnimationFrame(gliding);
    pinch = 0;
  });
  addEventListener("pointermove", e => {
    const was = held.get(e.pointerId);
    if (!was) return;
    const box = atlas.getBoundingClientRect(), px = view.w / box.width;
    if (held.size === 1) {
      const dx = e.clientX - was[0], dy = e.clientY - was[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4) show({ ...view, x: view.x - dx * px, y: view.y - dy * px });
    }
    held.set(e.pointerId, [e.clientX, e.clientY]);
    if (held.size === 2) {
      const [a, b] = [...held.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoomAt(gap / pinch, ((a[0] + b[0]) / 2 - box.left) / box.width, ((a[1] + b[1]) / 2 - box.top) / box.height);
      pinch = gap;
      moved = 99;
    }
  });
  for (const kind of ["pointerup", "pointercancel"]) addEventListener(kind, e => { held.delete(e.pointerId); pinch = 0; });
  svg.addEventListener("dragstart", e => e.preventDefault());
  svg.addEventListener("click", e => {
    const el = e.target.closest("a");
    if (e.ctrlKey || e.metaKey) return;       // opens the article in a new tab
    e.preventDefault();
    if (moved > 4) return;
    if (measuring) return measureAt(e);
    const mark = e.target.closest(".m-lore a");
    if (mark) {
      routeTip.hidden = true;
      if (mark.dataset.tale) return showTale(+mark.dataset.tale);
      if (mark.dataset.poi) return showPoint(+mark.dataset.poi);
      if (mark.dataset.hist) { select(mark.dataset.hist, false); card.querySelector(".lore-history")?.scrollIntoView({ block: "nearest" }); return; }
    }
    if (picking) return el && el.closest(".m-places") ? finishJourney(el.dataset.id) : undefined;   // only a place ends the choice
    const hit = e.target.closest(".tr-hit");
    if (hit) return showRouteTip(+hit.dataset.line, e);
    routeTip.hidden = true;
    if (e.shiftKey) {                         // for adding pins to wiki.toml
      const box = atlas.getBoundingClientRect();
      const x = Math.round(view.x + (e.clientX - box.left) / box.width * view.w);
      const y = Math.round(view.y + (e.clientY - box.top) / box.height * view.h);
      card.replaceChildren(`x = ${x}, y = ${y}`);
      card.hidden = false;
      return;
    }
    if (!el) return deselect();
    // Enter or a second click on the chosen place opens its article.
    if (e.detail === 0 && el.classList.contains("on")) location.href = info[el.dataset.id].u;
    else if (e.detail === 2) location.href = info[el.dataset.id].u;
    else select(el.dataset.id, e.detail === 0);
    history.replaceState(null, "", "#" + el.dataset.id);
  });
  // ---- The name under the mouse ----
  const tip = atlas.querySelector(".atlas-tip");
  function named(target) {
    const mark = target.closest(".m-lore a");
    if (mark) return [mark.dataset.name, mark.dataset.kind];
    const pin = target.closest(".m-places a");
    if (pin) return [info[pin.dataset.id]?.t, info[pin.dataset.id]?.k];
    const realm = target.closest(".m-realms a"), title = realm && info[realm.dataset.id]?.t;
    const land = target.closest("[data-name]");
    if (land) return [land.dataset.name, title];
    return realm ? [title, ""] : [];
  }
  svg.addEventListener("pointermove", e => {
    const [name, under] = e.pointerType === "mouse" && !held.size ? named(e.target) : [];
    if (!name) return void (tip.hidden = true);
    if (tip.dataset.name !== name + under) {
      const small = document.createElement("small");
      small.textContent = under || "";
      tip.replaceChildren(name, ...(under ? [small] : []));
      tip.dataset.name = name + under;
    }
    tip.hidden = false;
    const box = atlas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    const left = x + 16 + tip.offsetWidth > box.width ? x - 12 - tip.offsetWidth : x + 16;
    const top = y + 18 + tip.offsetHeight > box.height ? y - 10 - tip.offsetHeight : y + 18;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  });
  svg.addEventListener("pointerleave", () => { tip.hidden = true; });
  svg.addEventListener("pointerdown", () => { tip.hidden = true; });

  // The wheel zooms, but the page can still be scrolled past a fully zoomed-out map.
  atlas.addEventListener("wheel", e => {
    if (e.target.closest(".atlas-card, .atlas-layers")) return;
    const out = e.deltaY > 0;
    if (out && view.w >= whole().w - 1) return;
    e.preventDefault();
    cancelAnimationFrame(gliding);
    const box = atlas.getBoundingClientRect();
    zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)), (e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height);
  }, { passive: false });

  // ---- Buttons, layers, search ----
  for (const b of atlas.querySelectorAll("[data-zoom]")) b.addEventListener("click", () => {
    const f = +b.dataset.zoom;
    if (!f) return glide(whole());
    const w = view.w / f, h = w * ratio();
    glide({ x: view.x + (view.w - w) / 2, y: view.y + (view.h - h) / 2, w, h });
  });
  for (const box of atlas.querySelectorAll("[data-layer]")) {
    const apply = () => atlas.classList.toggle("no-" + box.dataset.layer, !box.checked);
    box.addEventListener("change", apply);
    apply();
  }
  if (atlas.clientWidth < 620) atlas.querySelector(".atlas-layers").open = false;
  const find = document.querySelector(".atlas-find"), field = find.querySelector("input");
  const flat = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "").toLowerCase().trim();
  function search(exact) {
    const q = flat(field.value), ids = Object.keys(info);
    if (!q) return;
    const id = ids.find(i => flat(info[i].t) === q) ?? (exact ? null : ids.find(i => flat(info[i].t).startsWith(q)) ?? ids.find(i => flat(info[i].t).includes(q)));
    if (id) { select(id, true); history.replaceState(null, "", "#" + id); }
  }
  find.addEventListener("submit", e => { e.preventDefault(); search(false); });
  field.addEventListener("input", () => search(true));
  for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", () => {
    select(b.dataset.go, true);
    atlas.scrollIntoView({ block: "center" });
  });
  const fromHash = () => {
    const raw = decodeURIComponent(location.hash.slice(1)), q = new URLSearchParams(raw);
    if (q.get("from") && q.get("to")) return journey(q.get("from"), q.get("to"), +(q.get("by") || 0), true);
    if (info[raw]) select(raw, true);
  };
  addEventListener("hashchange", fromHash);
  let width = atlas.clientWidth;
  new ResizeObserver(() => {
    const full = view.w >= W - 1 && width === atlas.clientWidth;
    width = atlas.clientWidth;
    show(full ? whole() : { ...view, h: view.w * ratio() });
  }).observe(atlas);
  show(whole());
  fromHash();
}
