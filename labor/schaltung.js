// =============================================================================
// schaltung.js – Steckbrett, Verbindungen und elektrische Berechnung
// Koordinaten in mm im Board-System (Ursprung unten links am Board, y nach oben).
// =============================================================================

export const RASTER = 2.54;
export const SPALTEN = 30;                 // Standard: halbes Steckbrett
export const SPALTEN_MIN = 10, SPALTEN_MAX = 100, SPALTEN_SCHRITT = 5;
export const REIHEN = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
const REIHE_Y = { a: 0, b: 2.54, c: 5.08, d: 7.62, e: 10.16, f: 17.78, g: 20.32, h: 22.86, i: 25.4, j: 27.94 };
const SCHIENE_Y = { "u+": -8.89, "u-": -6.35, "o-": 34.29, "o+": 36.83 };

export const LED_FARBEN = {
  rot: { name: "rot", farbe: "#ff2b2b", uf: 1.8 },
  gelb: { name: "gelb", farbe: "#ffd21f", uf: 2.0 },
  gruen: { name: "grün", farbe: "#2bff5a", uf: 2.1 },
  blau: { name: "blau", farbe: "#2b8cff", uf: 3.0 },
  weiss: { name: "weiß", farbe: "#f4f6ff", uf: 3.0 },
};
export const KABEL_FARBEN = { rot: "#e0322f", schwarz: "#22252a", blau: "#2e6fd8", gruen: "#2fa84f", gelb: "#e8c52a", orange: "#ef7d22", weiss: "#e8e8e8", lila: "#8e5bd6" };
export const WIDERSTAENDE = [220, 330, 1000, 4700, 10000];

// Lage des Steckbretts unter dem Board
export function steckbrett(B, spalten = SPALTEN) {
  const x1 = B.w / 2 - (SPALTEN - 1) * RASTER / 2;        // x von Spalte 1 (bleibt fest, das Brett wächst nach rechts)
  const oben = -12;                                         // Oberkante des Bretts
  const y0 = oben - 39.6;                                   // y von Reihe a
  const rahmen = { x1: x1 - 5.2, x2: x1 + (spalten - 1) * RASTER + 5.2, y1: y0 - 11.6, y2: oben };
  const basisRahmen = { ...rahmen, x2: x1 + (SPALTEN - 1) * RASTER + 5.2 };
  const loecher = [];
  for (let c = 1; c <= spalten; c++) {
    const x = x1 + (c - 1) * RASTER;
    REIHEN.forEach((r) => loecher.push({ id: `b:${c}:${r}`, x, y: y0 + REIHE_Y[r], netz: `T${c}${r <= "e" ? "u" : "o"}`, art: "brett", spalte: c, reihe: r }));
    Object.entries(SCHIENE_Y).forEach(([s, dy]) => loecher.push({ id: `r:${s}:${c}`, x, y: y0 + dy, netz: `S${s}`, art: "schiene", schiene: s, spalte: c }));
  }
  return { x1, y0, rahmen, basisRahmen, spalten, loecher, schieneY: Object.fromEntries(Object.entries(SCHIENE_Y).map(([k, v]) => [k, y0 + v])), reiheY: Object.fromEntries(Object.entries(REIHE_Y).map(([k, v]) => [k, y0 + v])) };
}

// Netz eines Board-Pins: gleiche Anschlüsse teilen ein Netz
export function pinNetz(B, p) {
  if (p.id === "GND") return "GND";
  if (p.id === "5V") return "5V";
  if (p.id === "3V3") return "3V3";
  if (p.id === "IOREF") return B.mcu.arch === "stm32" ? "3V3" : "5V";
  if (p.id === "VIN") return "VIN";
  if (p.kopie) return "P:" + p.kopie;
  return "P:" + p.key;
}

export function alleLoecher(B, sb) {
  const L = {};
  sb.loecher.forEach((l) => (L[l.id] = l));
  B.pins.forEach((p) => {
    if (p.klein) return;
    L["p:" + p.key] = { id: "p:" + p.key, x: p.x, y: p.y, netz: pinNetz(B, p), art: "pin", pin: p };
  });
  return L;
}

// ---------------------------------------------------------------------------
// Union-Find
// ---------------------------------------------------------------------------
class UF {
  constructor() { this.p = new Map(); }
  f(a) { if (!this.p.has(a)) this.p.set(a, a); let r = a; while (this.p.get(r) !== r) r = this.p.get(r); this.p.set(a, r); return r; }
  u(a, b) { const x = this.f(a), y = this.f(b); if (x !== y) this.p.set(x, y); }
}

// ---------------------------------------------------------------------------
// Elektrische Berechnung (Knotenpotentialverfahren, LEDs stückweise linear)
// pins: { [netzVonPin]: { modus: "INPUT"|"OUTPUT"|"INPUT_PULLUP", wert: 0|1, pwm: 0..1|null } }
// ---------------------------------------------------------------------------
export function berechne({ loecher, teile, pins, vcc, gedrueckt, kaputt }) {
  const uf = new UF();
  const netz = (id) => (loecher[id] ? loecher[id].netz : "X:" + id);
  const warn = [];
  Object.values(loecher).forEach((l) => uf.f(l.netz));
  ["GND", "5V", "3V3", "VIN"].forEach((n) => uf.f(n));
  teile.forEach((t) => {
    if (t.typ === "kabel") uf.u(netz(t.a), netz(t.b));
    if (t.typ === "taster") {
      if (t.c) { uf.u(netz(t.a), netz(t.b)); uf.u(netz(t.c), netz(t.d)); if (gedrueckt.has(t.id)) uf.u(netz(t.a), netz(t.c)); }  // 4 Beine
      else if (gedrueckt.has(t.id)) uf.u(netz(t.a), netz(t.b));
    }
  });
  const K = (id) => uf.f(netz(id));
  const knotenVonNetz = (n) => uf.f(n);

  // Quellen
  const quellen = [];                       // { k, u, g, art, pin }
  quellen.push({ k: knotenVonNetz("GND"), u: 0, g: 1e4, art: "GND" });
  quellen.push({ k: knotenVonNetz("5V"), u: 5, g: 1e4, art: "5V" });
  quellen.push({ k: knotenVonNetz("3V3"), u: 3.3, g: 1e4, art: "3V3" });
  quellen.push({ k: knotenVonNetz("VIN"), u: 4.6, g: 50, art: "VIN" });
  Object.entries(pins).forEach(([n, z]) => {
    if (!z) return;
    const k = knotenVonNetz(n);
    if (z.modus === "OUTPUT") quellen.push({ k, u: z.wert ? vcc : 0, g: 1 / 25, art: "pin", pin: n });
    else if (z.modus === "INPUT_PULLUP") quellen.push({ k, u: vcc, g: 1 / 35000, art: "pullup", pin: n });
  });
  // Kurzschluss zwischen festen Spannungen
  const fest = {};
  quellen.filter((q) => q.g >= 1e3).forEach((q) => { (fest[q.k] = fest[q.k] || new Set()).add(q.u); });
  const vText = (u) => (u === 0 ? "GND" : String(u).replace(".", ",") + " V");
  Object.values(fest).forEach((s) => {
    if (s.size < 2) return;
    const u = [...s].sort((a, b) => b - a).map(vText);
    warn.push({ art: "kurz", text: `Kurzschluss! ${u.join(" ist direkt mit ")} verbunden. Am echten Arduino fließt jetzt ein sehr großer Strom: Leiterbahnen, Spannungsregler und USB-Anschluss werden heiß, das Board kann dauerhaft kaputtgehen. Sofort die Versorgung trennen!` });
  });

  // Knoten nummerieren
  const knoten = new Map();
  const nr = (k) => { if (!knoten.has(k)) knoten.set(k, knoten.size); return knoten.get(k); };
  quellen.forEach((q) => nr(q.k));
  const elemente = [];
  teile.forEach((t) => {
    if (t.typ === "widerstand") elemente.push({ t, a: nr(K(t.a)), b: nr(K(t.b)), g: 1 / t.wert });
    if (t.typ === "led") elemente.push({ t, a: nr(K(t.a)), b: nr(K(t.b)), led: true, uf: (LED_FARBEN[t.farbe] || LED_FARBEN.rot).uf, an: false, kaputt: kaputt.has(t.id) });
  });
  const n = knoten.size;
  const keys = [...knoten.keys()];
  let U = new Float64Array(n);
  const loese = () => {
    const G = Array.from({ length: n }, () => new Float64Array(n + 1));
    for (let i = 0; i < n; i++) G[i][i] += 1e-9;
    quellen.forEach((q) => { const i = knoten.get(q.k); G[i][i] += q.g; G[i][n] += q.g * q.u; });
    elemente.forEach((e) => {
      let g = e.g, ia = 0;
      if (e.led) { if (e.kaputt || !e.an) g = 1e-9; else { g = 1 / 12; ia = e.uf * g; } }
      G[e.a][e.a] += g; G[e.b][e.b] += g; G[e.a][e.b] -= g; G[e.b][e.a] -= g;
      G[e.a][n] += ia; G[e.b][n] -= ia;   // LED als Spannungsquelle U_F mit Bahnwiderstand
    });
    for (let c = 0; c < n; c++) {                            // Gauß mit Pivotsuche
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(G[r][c]) > Math.abs(G[p][c])) p = r;
      [G[c], G[p]] = [G[p], G[c]];
      const d = G[c][c] || 1e-12;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = G[r][c] / d; if (!f) continue;
        for (let k = c; k <= n; k++) G[r][k] -= f * G[c][k];
      }
    }
    const X = new Float64Array(n);
    for (let i = 0; i < n; i++) X[i] = G[i][n] / (G[i][i] || 1e-12);
    return X;
  };
  for (let it = 0; it < 20; it++) {
    U = loese();
    let wechsel = false;
    elemente.filter((e) => e.led && !e.kaputt).forEach((e) => {
      const ud = U[e.a] - U[e.b];
      const soll = e.an ? ud > e.uf - 0.05 : ud > e.uf + 0.02;
      if (soll !== e.an) { e.an = soll; wechsel = true; }
    });
    if (!wechsel) break;
  }
  // Welche Knoten hängen an einer Quelle (sonst: offen / schwebend)?
  const leit = new UF();
  quellen.forEach((q) => leit.u(q.k, "#Q"));
  elemente.forEach((e) => { if (!e.led || (e.an && !e.kaputt)) leit.u(keys[e.a], keys[e.b]); });
  const getrieben = (k) => knoten.has(k) && leit.f(k) === leit.f("#Q");

  // Ergebnisse
  const ledHell = {}, ledStrom = {}, neuKaputt = [];
  const pwmVon = {};
  Object.entries(pins).forEach(([nn, z]) => { if (z && z.modus === "OUTPUT" && z.pwm != null) pwmVon[knotenVonNetz(nn)] = z.pwm; });
  elemente.filter((e) => e.led).forEach((e) => {
    const strom = e.an && !e.kaputt ? (U[e.a] - U[e.b] - e.uf) / 12 : 0;
    ledStrom[e.t.id] = Math.max(0, strom);
    let faktor = 1;
    const ka = keys[e.a], kb = keys[e.b];
    // PWM: über Widerstand mit dem LED-Knoten verbundener PWM-Pin dimmt die LED
    const pw = new Set();
    elemente.forEach((x) => { if (!x.led) { [[x.a, x.b], [x.b, x.a]].forEach(([p, q]) => { if (p === e.a || p === e.b) pw.add(keys[q]); }); } });
    [ka, kb, ...pw].forEach((k) => { if (pwmVon[k] != null) faktor = Math.min(faktor, pwmVon[k]); });
    ledHell[e.t.id] = Math.max(0, Math.min(1, strom / 0.012)) * faktor;
    if (strom * faktor > 0.045) {
      neuKaputt.push(e.t.id);
      warn.push({ art: "led", id: e.t.id, text: `LED durchgebrannt: ${Math.round(strom * 1000)} mA sind viel zu viel. Ein Vorwiderstand (z. B. 220 Ω) begrenzt den Strom.` });
    }
  });
  // Pin-Belastung
  quellen.filter((q) => q.art === "pin").forEach((q) => {
    const strom = Math.abs((q.u - U[knoten.get(q.k)]) * q.g);
    if (strom > 0.04) warn.push({ art: "pin", text: `Pin ${q.pin.replace("P:", "")} ist überlastet: ${Math.round(strom * 1000)} mA, erlaubt sind höchstens 20 mA. Am echten Arduino kann der Pin oder der ganze Controller dabei zerstört werden.` });
  });
  const spannung = (netzName) => {
    const k = knotenVonNetz(netzName);
    if (!knoten.has(k) || !getrieben(k)) return null;
    return U[knoten.get(k)];
  };
  const verbunden = (netzName) => uf.f(netzName);
  return { spannung, ledHell, ledStrom, warn, neuKaputt, verbunden, K };
}

// Beine eines Bauteils (Taster: 4 Beine – a/b und c/d sind innen fest verbunden, Drücken verbindet a mit c)
export const BEINE = ["a", "b", "c", "d"];
export const beine = (t) => BEINE.filter((k) => t[k]).map((k) => t[k]);
export const TASTER_BREITE = 2 * RASTER, TASTER_HOEHE = 3 * RASTER;

// Netzgruppen (für das Hervorheben verbundener Löcher)
export function gruppen(loecher, teile) {
  const uf = new UF();
  Object.values(loecher).forEach((l) => uf.f(l.netz));
  teile.filter((t) => t.typ === "kabel").forEach((t) => uf.u(loecher[t.a]?.netz, loecher[t.b]?.netz));
  teile.filter((t) => t.typ === "taster" && t.c).forEach((t) => { uf.u(loecher[t.a]?.netz, loecher[t.b]?.netz); uf.u(loecher[t.c]?.netz, loecher[t.d]?.netz); });
  return (id) => (loecher[id] ? uf.f(loecher[id].netz) : null);
}

// Farbringe eines Widerstands (4 Ringe, Toleranz Gold)
export function farbringe(ohm) {
  const F = ["#000000", "#7a4a1d", "#d92b2b", "#ff8c1a", "#f2d21b", "#2ea84f", "#2e6fd8", "#8e44ad", "#8a8a8a", "#ffffff"];
  const s = String(Math.round(ohm));
  const a = +s[0], b = +(s[1] || 0), m = Math.max(0, s.length - 2);
  return [F[a], F[b], F[m], "#c9a227"];
}
export const ohmText = (o) => (o >= 1000 ? (o / 1000).toString().replace(".", ",") + " kΩ" : o + " Ω");
