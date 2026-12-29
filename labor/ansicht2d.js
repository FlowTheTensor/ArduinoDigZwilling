// =============================================================================
// ansicht2d.js – Draufsicht als SVG: Board, Steckbrett, Bauteile, Kabel
// Koordinaten: 1 SVG-Einheit = 1 mm, y wird gespiegelt (oben = größeres y).
// =============================================================================
import { LED_FARBEN, KABEL_FARBEN, farbringe, ohmText } from "./schaltung.js";

const NS = "http://www.w3.org/2000/svg";
const el = (tag, attr = {}, eltern) => {
  const e = document.createElementNS(NS, tag);
  Object.entries(attr).forEach(([k, v]) => e.setAttribute(k, v));
  if (eltern) eltern.appendChild(e);
  return e;
};
const TEIL_FARBE = {
  chip: "#1b1d20", dil: "#1b1d20", buchse: "#15171a", stift: "#15171a", usbb: "#b8bcc4", usbc: "#b8bcc4", hohl: "#15171a",
  elko: "#2a2d33", kondensator: "#b08455", widerstand: "#1a1a1a", rnetz: "#1a1a1a", led: "#d6d6c8", quarz: "#c8ccd2", quarzsmd: "#c8ccd2",
  resonator: "#2a6fdb", taster: "#c8ccd2", sicherung: "#2f8f3a", stecker: "#e8e2d0", spule: "#3a3d42", diode: "#2a2a2e", transistor: "#15171a",
  varistor: "#6f6a62", schild: "#b8bcc4", antenne: "#15171a", kastell: "#d9b35a", loecher: "#d9b35a", loetbruecke: "#d9b35a", sonst: "#55595f",
};

export class Ansicht2D {
  constructor(svg, ctrl) {
    this.svg = svg; this.ctrl = ctrl;
    this.vb = { x: 0, y: 0, w: 100, h: 100 };
    this.ziehen = null;
    this.lochEls = {};
    svg.addEventListener("wheel", (e) => {
      e.preventDefault();
      const p = this.punkt(e), f = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      const vb = this.vb;
      vb.x = p.x - (p.x - vb.x) * f; vb.y = p.y - (p.y - vb.y) * f; vb.w *= f; vb.h *= f;
      this.vbSetzen();
    }, { passive: false });
    svg.addEventListener("pointerdown", (e) => this.runter(e));
    svg.addEventListener("pointermove", (e) => this.bewegen(e));
    svg.addEventListener("pointerup", (e) => this.hoch(e));
    svg.addEventListener("pointercancel", (e) => this.hoch(e));
    svg.addEventListener("pointerleave", () => { this.ctrl.hover(null); this.vorschauLinie.setAttribute("visibility", "hidden"); });
    new ResizeObserver(() => this.einpassen(false)).observe(svg);
  }

  punkt(e) {
    const r = this.svg.getBoundingClientRect(), vb = this.vb;
    const s = Math.max(vb.w / r.width, vb.h / r.height);
    const ox = vb.x - (r.width * s - vb.w) / 2, oy = vb.y - (r.height * s - vb.h) / 2;
    return { x: ox + (e.clientX - r.left) * s, y: oy + (e.clientY - r.top) * s };
  }
  vbSetzen() { const v = this.vb; this.svg.setAttribute("viewBox", `${v.x} ${v.y} ${v.w} ${v.h}`); this.ctrl.ansichtBewegt?.(); }
  einpassen(neu = true) {
    if (!this.rahmen) return;
    if (neu || !this._eingepasst) {
      const r = this.rahmen, m = 6;
      this.vb = { x: r.x1 - m, y: -r.y2 - m, w: r.x2 - r.x1 + 2 * m, h: r.y2 - r.y1 + 2 * m };
      this._eingepasst = true;
    }
    this.vbSetzen();
  }

  aufbauen(B, sb, loecher, behalteAnsicht = false) {
    this.B = B; this.sb = sb; this.loecher = loecher;
    const svg = this.svg; svg.innerHTML = "";
    el("defs", {}, svg).innerHTML = `
      <radialGradient id="glow"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".35" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <filter id="schatten" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx=".4" dy=".6" stdDeviation=".5" flood-opacity=".45"/></filter>`;
    const umriss = B.umriss && B.umriss.length > 2 ? B.umriss : [[0, 0], [B.w, 0], [B.w, B.h], [0, B.h]];
    const rb = sb.rahmen;
    this.rahmen = { x1: Math.min(0, rb.x1), x2: Math.max(B.w, rb.x2), y1: rb.y1, y2: B.h };
    const gBoard = el("g", { id: "board" }, svg);
    el("polygon", { points: umriss.map(([x, y]) => `${x},${-y}`).join(" "), fill: B.farbe, stroke: "rgba(0,0,0,.35)", "stroke-width": 0.4, filter: "url(#schatten)" }, gBoard);
    B.loecher.forEach(([x, y, d]) => { el("circle", { cx: x, cy: -y, r: d * 0.8, fill: "#c9a45a" }, gBoard); el("circle", { cx: x, cy: -y, r: d / 2, fill: "var(--bg)" }, gBoard); });
    this.boardLeds = {};
    const chipTexte = [];
    B.parts.filter((t) => !t.unten).forEach((t) => {
      const [x1, y1, x2, y2] = t.bb, f = TEIL_FARBE[t.art] || TEIL_FARBE.sonst;
      let e;
      if (t.art === "elko") e = el("circle", { cx: (x1 + x2) / 2, cy: -(y1 + y2) / 2, r: Math.min(x2 - x1, y2 - y1) / 2 * 0.92, fill: f, stroke: "#9aa", "stroke-width": 0.3 }, gBoard);
      else if (t.art === "loecher" || t.art === "kastell") return;
      else e = el("rect", { x: x1, y: -y2, width: Math.max(0.2, x2 - x1), height: Math.max(0.2, y2 - y1), rx: t.art === "buchse" ? 0.3 : 0.15, fill: f, opacity: t.art === "buchse" ? 1 : 0.92 }, gBoard);
      el("title", {}, e).textContent = `${t.titel} – ${t.text}`;
      if (t.art === "led") this.boardLeds[t.ref] = el("circle", { cx: (x1 + x2) / 2, cy: -(y1 + y2) / 2, r: 2.2, fill: "url(#glow)", opacity: 0, "pointer-events": "none" }, gBoard);
      if ((t.art === "chip" || t.art === "dil") && /ATmega|RA4M1|STM32|QRB/.test(t.titel) && x2 - x1 > 5) {
        chipTexte.push([t, x1, y1, x2, y2]);
      }
    });
    chipTexte.forEach(([t, x1, y1, x2, y2]) => {
      const tx = el("text", { x: (x1 + x2) / 2, y: -(y1 + y2) / 2 + 0.6, "text-anchor": "middle", "font-size": Math.min(2.4, (x2 - x1) / 9), fill: "#c9ccd1", "font-family": "JetBrains Mono, monospace", "font-weight": 700, "pointer-events": "none" }, gBoard);
      tx.textContent = (t.titel.match(/(ATmega\w+|RA4M1|STM32\w+|QRB\d+)/) || [""])[0].toUpperCase();
    });
    // Steckbrett
    const gBrett = el("g", { id: "brett" }, svg);
    el("rect", { x: rb.x1, y: -rb.y2, width: rb.x2 - rb.x1, height: rb.y2 - rb.y1, rx: 2, fill: "#efede7", stroke: "#cfcac0", "stroke-width": 0.4, filter: "url(#schatten)" }, gBrett);
    const ry = sb.reiheY;
    el("rect", { x: rb.x1 + 1, y: -(ry.f - 1.6), width: rb.x2 - rb.x1 - 2, height: ry.f - ry.e - 3.2, rx: 0.6, fill: "#dedad1" }, gBrett);
    Object.entries(sb.schieneY).forEach(([s, y]) => {
      const plus = s.endsWith("+");
      const yy = y + (s.startsWith("u") ? (plus ? -1.4 : 1.4) : (plus ? 1.4 : -1.4));
      el("line", { x1: rb.x1 + 3, x2: rb.x2 - 3, y1: -yy, y2: -yy, stroke: plus ? "#d92b2b" : "#2e6fd8", "stroke-width": 0.35 }, gBrett);
      [rb.x1 + 1.8, rb.x2 - 1.8].forEach((x) => { const t = el("text", { x, y: -y + 0.9, "text-anchor": "middle", "font-size": 2.4, fill: plus ? "#d92b2b" : "#2e6fd8", "font-family": "JetBrains Mono, monospace", "font-weight": 700 }, gBrett); t.textContent = plus ? "+" : "−"; });
    });
    const schrift = { "font-size": 1.5, fill: "#8a8578", "font-family": "JetBrains Mono, monospace", "text-anchor": "middle" };
    for (let c = 1; c <= sb.spalten; c++) if (c === 1 || c % 5 === 0) {
      const x = sb.x1 + (c - 1) * 2.54;
      el("text", { ...schrift, x, y: -(ry.a - 2.6) }, gBrett).textContent = c;
      el("text", { ...schrift, x, y: -(ry.j + 1.9) }, gBrett).textContent = c;
    }
    Object.entries(ry).forEach(([r, y]) => { el("text", { ...schrift, x: sb.x1 - 2.8, y: -y + 0.55 }, gBrett).textContent = r; el("text", { ...schrift, x: sb.x1 + 29 * 2.54 + 2.8, y: -y + 0.55 }, gBrett).textContent = r; });
    // Löcher
    const gL = el("g", { id: "loecher" }, svg);
    this.lochEls = {};
    Object.values(loecher).forEach((l) => {
      const gr = l.art === "pin" ? (l.pin.art === "kastell" ? 1.5 : 1.45) : 1.05;
      const e = el("rect", { x: l.x - gr / 2, y: -l.y - gr / 2, width: gr, height: gr, rx: l.art === "pin" ? 0.2 : 0.18, fill: l.art === "pin" ? (l.pin.art === "kastell" || l.pin.art === "stift" ? "#d9b35a" : "#2a2e33") : "#3d3c38", class: "loch" }, gL);
      e.dataset.id = l.id; this.lochEls[l.id] = e;
    });
    // Pin-Beschriftung
    const gT = el("g", { "pointer-events": "none" }, svg);
    const reihe = B.pins.filter((p) => !p.icsp && !p.klein);
    reihe.forEach((p) => {
      const nach = reihe.filter((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 2.7);
      const waagrecht = nach.length ? nach.every((q) => Math.abs(q.y - p.y) < 0.5) : true;
      let name = /^D\d+$/.test(p.id) ? (p.f.includes("pwm") ? "~" : "") + p.id.slice(1) : p.id;
      if (name === "NC") return;
      const mm = B.w < 50 ? 1.0 : 1.15;
      const t = el("text", { "font-size": mm, fill: "#f2f6f7", "font-family": "JetBrains Mono, monospace", "font-weight": 700, "dominant-baseline": "middle" }, gT);
      if (waagrecht) {
        const oben = p.y > B.h / 2, dy = oben ? -1.9 : 1.9;
        t.setAttribute("transform", `translate(${p.x} ${-(p.y + dy)}) rotate(-90)`);
        t.setAttribute("text-anchor", oben ? "end" : "start");
      } else {
        const links = p.x < B.w - 4;
        t.setAttribute("x", p.x + (links ? -1.9 : 1.9)); t.setAttribute("y", -p.y); t.setAttribute("text-anchor", links ? "end" : "start");
      }
      t.textContent = name;
    });
    this.gTeile = el("g", { id: "teile" }, svg);
    this.gHover = el("g", { "pointer-events": "none" }, svg);
    this.vorschauLinie = el("line", { stroke: "var(--akzent)", "stroke-width": 0.5, "stroke-dasharray": "1 .7", visibility: "hidden", "pointer-events": "none" }, svg);
    if (behalteAnsicht && this.vb) this.vbSetzen(); else this.einpassen(true);
  }
  // Bildschirmposition der rechten Brettkante (für die Knöpfe + / −)
  brettKante() {
    if (!this.sb || this.svg.style.display === "none") return null;
    const rb = this.sb.rahmen, m = this.svg.getScreenCTM(); if (!m) return null;
    const p = new DOMPoint(rb.x2, -(rb.y1 + rb.y2) / 2).matrixTransform(m);
    return { x: p.x, y: p.y };
  }

  // Bauteile zeichnen
  teileZeichnen(teile, auswahl) {
    const g = this.gTeile; g.innerHTML = "";
    this.teilEls = {};
    const L = this.loecher;
    const ordnung = [...teile].sort((a, b) => (a.typ === "kabel") - (b.typ === "kabel"));
    ordnung.forEach((t) => {
      const a = L[t.a], b = L[t.b]; if (!a || !b) return;
      const ax = a.x, ay = -a.y, bx = b.x, by = -b.y;
      const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
      const winkel = Math.atan2(dy, dx) * 180 / Math.PI;
      const gg = el("g", { class: "teil", "data-id": t.id, style: "cursor:grab" }, g);
      const sel = auswahl === t.id;
      if (t.typ === "taster" && t.c && L[t.c] && L[t.d]) {
        const P = ["a", "b", "c", "d"].map((k) => [L[t[k]].x, -L[t[k]].y]);
        const cx = P.reduce((s, q) => s + q[0], 0) / 4, cy = P.reduce((s, q) => s + q[1], 0) / 4;
        P.forEach(([x, y]) => {
          const ex = x + Math.sign(cx - x) * 0.9, ey = y + Math.sign(cy - y) * 0.9;
          el("line", { x1: x, y1: y, x2: ex, y2: ey, stroke: "#a8adb5", "stroke-width": 0.55 }, gg);
          el("circle", { cx: x, cy: y, r: 0.5, fill: "#a8adb5" }, gg);
        });
        el("rect", { x: cx - 3, y: cy - 3, width: 6, height: 6, rx: 0.6, fill: "#2b2d31", stroke: sel ? "var(--akzent)" : "#111", "stroke-width": sel ? 0.45 : 0.2 }, gg);
        [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]].forEach(([x, y]) => el("circle", { cx: cx + x, cy: cy + y, r: 0.4, fill: "#666" }, gg));
        // innen verbundene Beinpaare andeuten
        [[P[0], P[1]], [P[2], P[3]]].forEach(([p1, p2]) => el("line", { x1: p1[0] + Math.sign(cx - p1[0]) * 1.7, y1: cy - 2.3, x2: p1[0] + Math.sign(cx - p1[0]) * 1.7, y2: cy + 2.3, stroke: "#55585e", "stroke-width": 0.3 }, gg));
        this.teilEls[t.id] = { kappe: el("circle", { class: "kappe", cx, cy, r: 1.8, fill: "#e04a57", stroke: "#8a1f2a", "stroke-width": 0.25, style: "cursor:pointer" }, gg) };
        if (sel) el("rect", { x: cx - 4, y: cy - 5, width: 8, height: 10, rx: 1, fill: "none", stroke: "var(--akzent)", "stroke-width": 0.45, "stroke-dasharray": "1 .6" }, gg);
        el("title", {}, gg).textContent = this.ctrl.teilText(t) + " · Kappe anklicken = drücken";
        return;
      }
      if (t.typ === "kabel") {
        const nx = -dy / len, ny = dx / len, bog = Math.min(8, 2 + len * 0.12);
        const cx = mx + nx * bog * 0.35, cy = my + ny * bog * 0.35 - bog * 0.5;
        const d = `M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
        el("path", { d, fill: "none", stroke: "rgba(0,0,0,.45)", "stroke-width": 1.5, "stroke-linecap": "round" }, gg);
        el("path", { d, fill: "none", stroke: KABEL_FARBEN[t.farbe] || "#e0322f", "stroke-width": 1.0, "stroke-linecap": "round" }, gg);
        [[ax, ay], [bx, by]].forEach(([x, y]) => el("circle", { cx: x, cy: y, r: 0.6, fill: "#8d9096", stroke: "#3a3d42", "stroke-width": 0.15 }, gg));
        if (sel) [[ax, ay, "a"], [bx, by, "b"]].forEach(([x, y, k]) => el("circle", { cx: x, cy: y, r: 1.2, fill: "none", stroke: "var(--akzent)", "stroke-width": 0.35 }, gg));
        [[ax, ay, "a"], [bx, by, "b"]].forEach(([x, y, k]) => el("circle", { class: "ende", "data-ende": k, cx: x, cy: y, r: 1.4, fill: "transparent", style: "cursor:move" }, gg));
        if (sel) el("path", { d, fill: "none", stroke: "var(--akzent)", "stroke-width": 2.2, opacity: 0.35, "stroke-linecap": "round" }, gg);
      } else {
        el("line", { x1: ax, y1: ay, x2: mx, y2: my, stroke: "#a8adb5", "stroke-width": 0.45 }, gg);
        el("line", { x1: bx, y1: by, x2: mx, y2: my, stroke: "#a8adb5", "stroke-width": 0.45 }, gg);
        [[ax, ay], [bx, by]].forEach(([x, y]) => el("circle", { cx: x, cy: y, r: 0.45, fill: "#a8adb5" }, gg));
        const kg = el("g", { transform: `translate(${mx} ${my}) rotate(${winkel})` }, gg);
        if (t.typ === "widerstand") {
          const l = Math.min(6.4, Math.max(3.6, len - 1.6));
          el("rect", { x: -l / 2, y: -0.95, width: l, height: 1.9, rx: 0.9, fill: "#d9c7a0", stroke: "#8a7a58", "stroke-width": 0.15 }, kg);
          farbringe(t.wert).forEach((f, i) => el("rect", { x: -l / 2 + l * (0.16 + i * 0.19) + (i === 3 ? l * 0.08 : 0), y: -0.95, width: l * 0.08, height: 1.9, fill: f }, kg));
        }
        if (t.typ === "led") {
          const F = LED_FARBEN[t.farbe] || LED_FARBEN.rot;
          this.teilEls[t.id] = {};
          const koerper = el("circle", { cx: 0, cy: 0, r: 2.5, fill: F.farbe, "fill-opacity": 0.55, stroke: F.farbe, "stroke-width": 0.35 }, kg);
          el("line", { x1: 1.9, y1: -1.65, x2: 1.9, y2: 1.65, stroke: "rgba(0,0,0,.5)", "stroke-width": 0.35 }, kg);   // flache Seite = Kathode
          const plus = el("text", { x: -3.6, y: -1.3, "font-size": 1.8, fill: "var(--text)", "text-anchor": "middle", "font-family": "JetBrains Mono, monospace", "font-weight": 700, transform: `rotate(${-winkel} -3.6 -1.3)` }, kg);
          plus.textContent = "+";
          this.teilEls[t.id].koerper = koerper;
          const glowFarbe = el("circle", { cx: 0, cy: 0, r: 6, fill: F.farbe, opacity: 0, "pointer-events": "none", style: "mix-blend-mode:screen" }, kg);
          this.teilEls[t.id].glow = glowFarbe; this.teilEls[t.id].F = F;
          const x = el("text", { x: 0, y: 0.9, "font-size": 2.6, fill: "#222", "text-anchor": "middle", visibility: "hidden", "font-weight": 700, transform: `rotate(${-winkel})` }, kg);
          x.textContent = "✕"; this.teilEls[t.id].x = x;
        }
        if (t.typ === "taster") {
          el("rect", { x: -3, y: -3, width: 6, height: 6, rx: 0.6, fill: "#2b2d31", stroke: "#111", "stroke-width": 0.2 }, kg);
          [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]].forEach(([x, y]) => el("circle", { cx: x, cy: y, r: 0.4, fill: "#666" }, kg));
          this.teilEls[t.id] = { kappe: el("circle", { class: "kappe", cx: 0, cy: 0, r: 1.8, fill: "#e04a57", stroke: "#8a1f2a", "stroke-width": 0.25, style: "cursor:pointer" }, kg) };
        }
        if (sel) el("circle", { cx: 0, cy: 0, r: 4.4, fill: "none", stroke: "var(--akzent)", "stroke-width": 0.45, "stroke-dasharray": "1 .6" }, kg);
      }
      const titel = el("title", {}, gg);
      titel.textContent = this.ctrl.teilText(t);
    });
  }

  // Zustand anzeigen: LED-Helligkeit, Taster, Board-LEDs
  aktualisiere(z) {
    if (!this.teilEls) return;
    Object.entries(this.teilEls).forEach(([id, e]) => {
      if (e.glow) {
        const h = z.ledHell[id] || 0;
        e.glow.setAttribute("opacity", Math.min(0.85, h * 0.85));
        e.koerper.setAttribute("fill-opacity", 0.45 + h * 0.55);
        e.koerper.setAttribute("fill", z.kaputt.has(id) ? "#4a4a4a" : e.F.farbe);
        e.x.setAttribute("visibility", z.kaputt.has(id) ? "visible" : "hidden");
      }
      if (e.kappe) e.kappe.setAttribute("fill", z.gedrueckt.has(id) ? "#9e1e2b" : "#e04a57"), e.kappe.setAttribute("r", z.gedrueckt.has(id) ? 1.55 : 1.8);
    });
    const BL = this.B.leds;
    const setze = (rolle, an, farbe) => { const ref = BL[rolle]; const c = ref && this.boardLeds[ref]; if (c) { c.setAttribute("opacity", an ? 0.9 : 0); c.setAttribute("fill", farbe); } };
    setze("ON", true, "#35ff6a"); setze("L", z.ledL, BL.Lfarbe || "#ffc531"); setze("TX", z.ledTX, "#ffc531"); setze("RX", z.ledRX, "#ffc531");
  }

  hoverZeigen(ids) {
    this.gHover.innerHTML = "";
    ids.forEach((id) => { const l = this.loecher[id]; if (l) el("rect", { x: l.x - 1.1, y: -l.y - 1.1, width: 2.2, height: 2.2, rx: 0.4, fill: "none", stroke: "#3dff9a", "stroke-width": 0.3 }, this.gHover); });
  }

  // --- Maus ---
  ziel(e) {
    const t = e.target.closest ? e.target.closest(".teil, .loch") : null;
    if (!t) return null;
    if (t.classList.contains("teil")) return { teil: t.dataset.id, kappe: !!e.target.closest(".kappe"), ende: e.target.dataset?.ende || null };
    return { loch: t.dataset.id };
  }
  naechstesLoch(p, max = 1.8) {
    let best = null, bd = max;
    Object.values(this.loecher).forEach((l) => { const d = Math.hypot(l.x - p.x, -l.y - p.y); if (d < bd) { bd = d; best = l.id; } });
    return best;
  }
  platziert() { return !["auswahl", "loeschen"].includes(this.ctrl.werkzeug.typ); }
  runter(e) {
    if (e.button !== undefined && e.button !== 0) return;
    this.svg.setPointerCapture(e.pointerId);
    const z = this.ziel(e), p = this.punkt(e);
    this.druck = { x: e.clientX, y: e.clientY, z, vb: { ...this.vb }, p, gezogen: false, modus: null };
    // Beim Stecken eines Kabels/Bauteils (erstes Bein gesetzt) zählt der Klick für das Loch
    if (z && z.teil && !(this.platziert() && this.ctrl.erster)) {
      const r = this.ctrl.drueckeStart(z, this.naechstesLoch(p, 6));
      this.druck.modus = r && r.art;
      if (this.druck.modus === "ziehen") this.svg.style.cursor = "grabbing";
    }
  }
  bewegen(e) {
    const p = this.punkt(e), d = this.druck;
    const weit = d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4;
    if (d && d.modus === "ziehen") {
      if (weit || d.gezogen) { d.gezogen = true; this.ctrl.ziehen(this.naechstesLoch(p, 3)); }
      return;
    }
    if (d && d.modus) return;
    if (d && weit) {
      d.gezogen = true;
      const r = this.svg.getBoundingClientRect(), v0 = d.vb;
      const s = Math.max(v0.w / r.width, v0.h / r.height);
      this.vb.x = v0.x - (e.clientX - d.x) * s; this.vb.y = v0.y - (e.clientY - d.y) * s; this.vbSetzen();
      return;
    }
    const z = this.ziel(e);
    const platz = this.platziert();
    const loch = z && z.loch ? z.loch : (!z || (platz && this.ctrl.erster) ? this.naechstesLoch(p) : null);
    this.ctrl.hover(loch, e.clientX, e.clientY, z && !loch ? z.teil : null);
    const erster = this.ctrl.erster && this.loecher[this.ctrl.erster];
    if (erster) {
      const ziel = loch ? this.loecher[loch] : null;
      const zx = ziel ? ziel.x : p.x, zy = ziel ? -ziel.y : p.y;
      Object.entries({ x1: erster.x, y1: -erster.y, x2: zx, y2: zy }).forEach(([k, v]) => this.vorschauLinie.setAttribute(k, v));
      this.vorschauLinie.setAttribute("visibility", "visible");
    } else this.vorschauLinie.setAttribute("visibility", "hidden");
  }
  hoch(e) {
    const d = this.druck; this.druck = null;
    this.svg.style.cursor = "";
    if (!d) return;
    if (d.modus === "taster") { this.ctrl.tasterLos(d.z.teil); return; }
    if (d.modus === "loeschen") { this.ctrl.klickTeil(d.z.teil); return; }
    if (d.modus === "ziehen") { this.ctrl.ziehEnde(!d.gezogen); return; }
    if (d.gezogen) return;
    const z = d.z || {};
    if (this.platziert()) { const l = z.loch || this.naechstesLoch(this.punkt(e)); if (l) this.ctrl.klickLoch(l); else this.ctrl.klickLeer(); return; }
    if (z.loch) this.ctrl.klickLoch(z.loch);
    else this.ctrl.klickLeer();
  }
}
