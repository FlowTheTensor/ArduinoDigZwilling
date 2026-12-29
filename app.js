// =============================================================================
// app.js – Arduino-Boards als digitaler Zwilling: 3D-Board aus den offiziellen
// CAD-Daten, Pin-Steckbrief, Port-Register zum Anklicken, Bussysteme.
// =============================================================================
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { BOARDS } from "./boards.js";
import { FAEHIGKEITEN, ARCH, BUSSE } from "./pins.js";
import { pinDokumente, registerHinweis, befehlsreferenz } from "./quellen.js";

// Quellen öffnen die Herstellerdokumentation. Die Modellzuordnung einzelner
// Pins und Bauteile ist damit noch nicht unabhängig verifiziert.
function pinQuellenAnzeige(pin) {
  const dokumente = pinDokumente(B?.id);
  if (!dokumente.length) return "";
  const register = registerHinweis(B.id, pin);
  if (register && !dokumente.some((d) => d.url === register.dokument.url)) dokumente.push(register.dokument);
  return `<div class="quellen"><strong>Quellen zum Pin</strong>
    <ul>${dokumente.map((d) => `<li><a href="${d.url}" target="_blank" rel="noopener noreferrer">${d.titel} ↗</a><small>${d.art}${d.url === register?.dokument.url ? ` · S. ${register.seiten}` : ""}</small></li>`).join("")}</ul>
    ${register ? `<p><b>GPIO-Register</b> · Suchbegriffe: ${register.suchwort}<br>
      ${register.abschnitt}
      <small>Gedruckte Seitenzahlen der genannten Ausgabe.</small></p>` : `<p>Für diesen Anschluss ist kein GPIO-Register hinterlegt.</p>`}
    </div>`;
}

const $ = (s) => document.querySelector(s);
const S = 0.1;                                    // 1 mm = 0.1 Szeneneinheiten
const istDunkel = () => (window.farbschema ? window.farbschema.istDunkel() : true);
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = (h) => new THREE.Color(h);
const HOEHE_LEISTE = 2.4;                         // bewusst flach, damit nichts verdeckt wird (echt: 8,5 mm)
const PCB = 1.6;

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
let B = null;                // aktuelles Board
let arch = null;
let pinNachKey = {};
let zustand = {};            // zustand[port][bit] = { dir, out, pull }
let aussen = {};             // von außen angelegter Pegel: "B_5" -> 0/1
let gewaehlt = null;
let filter = null;
let bus = null;
let abspielen = null;
const pegelBus = {};
const intDemo = { modus: "FALLING", zaehler: 0 };
let pwmWert = 128, adcVolt = 2.5;
let hoverPin = null;

const welt = (x, y, h = 0) => new THREE.Vector3((x - B.w / 2) * S, h * S, -(y - B.h / 2) * S);
const icspName = () => (B.id === "unoq" ? "JSPI" : "ICSP");
const pinLabel = (p) => (p.icsp ? `${icspName()} ${p.icsp}` : p.id);

function zst(port, bit) {
  zustand[port] = zustand[port] || {};
  if (!zustand[port][bit]) zustand[port][bit] = { dir: B.mcu.arch === "stm32" ? 3 : 0, out: 0, pull: 0 };
  return zustand[port][bit];
}
function pegel(port, bit) {
  const z = zst(port, bit);
  if (z.dir === 1) return z.out;
  if (z.dir === 3) return 0;                                  // Analogmodus: Eingangspuffer aus
  const a = aussen[port + "_" + bit];
  if (a !== undefined) return a;
  const pull = B.mcu.arch === "avr" ? z.out : z.pull;
  return pull ? 1 : null;
}
const istAusgang = (p) => p.port && zst(p.port, p.bit).dir === 1;

// ---------------------------------------------------------------------------
// Renderer, Kamera, Licht
// ---------------------------------------------------------------------------
const szeneEl = $("#szene");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
szeneEl.prepend(renderer.domElement);
const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(38, 1, 0.05, 300);
const steuerung = new OrbitControls(kamera, renderer.domElement);
steuerung.enableDamping = true;
steuerung.minDistance = 1.5; steuerung.maxDistance = 40;
szene.add(new THREE.HemisphereLight(0xffffff, 0x6a7380, 1.5));
const sonne = new THREE.DirectionalLight(0xffffff, 1.9); sonne.position.set(-4, 9, 6); szene.add(sonne);
const gegen = new THREE.DirectionalLight(0xb8d0ff, 0.6); gegen.position.set(5, -6, -6); szene.add(gegen);

let gitter;
function gitterFaerben() {
  if (gitter) szene.remove(gitter);
  gitter = istDunkel() ? new THREE.GridHelper(24, 48, 0x6b1520, 0x1f2b38) : new THREE.GridHelper(24, 48, 0xf3cdd4, 0xd3dde6);
  gitter.position.y = -1.6;
  szene.add(gitter);
}
gitterFaerben();
document.addEventListener("farbschemawechsel", () => { gitterFaerben(); alleFarben(); renderBus(); });

let boardGruppe = new THREE.Group();
szene.add(boardGruppe);

// ---------------------------------------------------------------------------
// Materialien
// ---------------------------------------------------------------------------
const mat = (farbe, o = {}) => new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.6, metalness: 0.1, ...o });
const M = {
  metall: mat(0xc8ccd2, { metalness: 0.85, roughness: 0.3 }),
  schwarz: mat(0x15171a, { roughness: 0.75 }),
  chip: mat(0x1b1d20, { roughness: 0.7 }),
  gold: mat(0xd9b35a, { metalness: 0.9, roughness: 0.3 }),
  widerstand: mat(0x1a1a1a, { roughness: 0.5 }),
  kondensator: mat(0xb08455, { roughness: 0.6 }),
  spule: mat(0x3a3d42, { roughness: 0.5 }),
  diode: mat(0x2a2a2e, { roughness: 0.5 }),
  varistor: mat(0x6f6a62, { roughness: 0.6 }),
  sicherung: mat(0x2f8f3a), resonator: mat(0x2a6fdb), stecker: mat(0xe8e2d0, { roughness: 0.7 }),
  elko: mat(0x23262b, { roughness: 0.5 }), sockel: mat(0x24272c), loetzinn: mat(0xb9bcc2, { metalness: 0.9, roughness: 0.35 }),
  sonst: mat(0x55595f), rot: mat(0xc62c3b), weiss: mat(0xeeeeee, { roughness: 0.4 }), loch: mat(0x050505),
};
const EINHEIT = new THREE.BoxGeometry(1, 1, 1);

// ---------------------------------------------------------------------------
// Geometrie-Helfer
// ---------------------------------------------------------------------------
const bauteile = [];         // Meshes mit Info für Hover/Klick
function bauteil(teile, titel, text) {
  (Array.isArray(teile) ? teile : [teile]).forEach((t) => { t.userData.bauteil = { titel, text }; bauteile.push(t); });
}
// Quader im Board-Koordinatensystem (mm); unten = auf der Unterseite (nach unten wachsend)
function quader(x1, x2, y1, y2, h1, h2, m, unten = false) {
  const k = new THREE.Mesh(EINHEIT, m);
  const a = unten ? -PCB - h2 : h1, b = unten ? -PCB - h1 : h2;
  k.scale.set(Math.max(0.05, (x2 - x1)) * S, Math.max(0.02, (b - a)) * S, Math.max(0.05, (y2 - y1)) * S);
  k.position.copy(welt((x1 + x2) / 2, (y1 + y2) / 2, (a + b) / 2));
  boardGruppe.add(k); return k;
}
function zylinder(x, y, r, h1, h2, m, unten = false, achse = "y") {
  const k = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, (h2 - h1) * S, 28), m);
  const a = unten ? -PCB - h2 : h1, b = unten ? -PCB - h1 : h2;
  k.position.copy(welt(x, y, (a + b) / 2));
  if (achse === "x") k.rotation.z = Math.PI / 2;
  boardGruppe.add(k); return k;
}
function textTextur(zeilen, breite, hoehe, kerbe = true) {
  const c = document.createElement("canvas");
  const px = 40; c.width = Math.max(64, Math.round(breite * px)); c.height = Math.max(32, Math.round(hoehe * px));
  const g = c.getContext("2d");
  g.fillStyle = "#1b1d20"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#c9ccd1"; g.textAlign = "center"; g.textBaseline = "middle";
  const n = zeilen.length;
  zeilen.forEach((z, i) => {
    const fs = Math.min(c.height / (n + 1.2), c.width / Math.max(4, z.length * 0.62)) * (i === 0 ? 1 : 0.75);
    g.font = `${i === 0 ? 700 : 400} ${fs}px "JetBrains Mono", Consolas, monospace`;
    g.fillText(z, c.width / 2, c.height * (i + 1) / (n + 1));
  });
  if (kerbe) { g.fillStyle = "#0b0c0e"; g.beginPath(); g.arc(c.width - c.height * 0.18, c.height * 0.2, c.height * 0.07, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// Würfel mit Textur nur auf der Oberseite
function texturMats(map, unten = false) {
  const o = mat(0xffffff, { map, roughness: 0.7 });
  return unten ? [M.chip, M.chip, M.chip, o, M.chip, M.chip] : [M.chip, M.chip, o, M.chip, M.chip, M.chip];
}

// ---------------------------------------------------------------------------
// Platine mit Aufdruck
// ---------------------------------------------------------------------------
function platinenTextur(unten) {
  const PPM = Math.min(30, 2600 / Math.max(B.w, B.h));
  const c = document.createElement("canvas");
  c.width = Math.round(B.w * PPM); c.height = Math.round(B.h * PPM);
  const g = c.getContext("2d");
  const X = (x) => x * PPM, Y = (y) => (B.h - y) * PPM;
  const grund = C(B.farbe);
  const hell = grund.clone().offsetHSL(0, 0, 0.04).getStyle(), dunkel = grund.clone().offsetHSL(0, 0, -0.04).getStyle();
  const v = g.createLinearGradient(0, 0, c.width, c.height); v.addColorStop(0, hell); v.addColorStop(1, dunkel);
  g.fillStyle = v; g.fillRect(0, 0, c.width, c.height);
  if (!unten) {
    // Leiterbahnen: Pin → Beinchen des Controllers (nur wenn der Controller oben sitzt)
    g.strokeStyle = "rgba(140, 235, 240, .2)"; g.lineWidth = 0.45 * PPM; g.lineCap = "round"; g.lineJoin = "round";
    B.pins.filter((p) => p.chipPos && !p.chipUnten).forEach((p, i) => {
      const [cx, cy] = p.chipPos;
      const ym = p.y + (cy - p.y) * (0.35 + (i % 5) * 0.08);
      g.beginPath(); g.moveTo(X(p.x), Y(p.y)); g.lineTo(X(p.x), Y(ym)); g.lineTo(X(cx), Y(ym)); g.lineTo(X(cx), Y(cy)); g.stroke();
    });
  }
  B.loecher.forEach(([x, y, d]) => { g.fillStyle = "#c9a45a"; g.beginPath(); g.arc(X(x), Y(y), d * 0.8 * PPM, 0, 7); g.fill(); });
  g.fillStyle = "#f2f6f7"; g.textBaseline = "middle";
  const text = (t, x, y, mm, rot = 0, gew = 700, align = "center") => {
    g.save(); g.translate(X(x), Y(y)); g.rotate(rot); g.textAlign = align;
    g.font = `${gew} ${mm * PPM}px "JetBrains Mono", Consolas, monospace`; g.fillText(t, 0, 0); g.restore();
  };
  if (unten) {
    text(B.name, B.w / 2, B.h / 2 + 1.5, Math.min(5, B.h / 6), 0, 800);
    text("Unterseite", B.w / 2, B.h / 2 - 2.5, Math.min(1.6, B.h / 12), 0, 400);
  } else {
    const reihe = B.pins.filter((p) => !p.icsp && !p.klein);
    reihe.forEach((p) => {
      const nach = reihe.filter((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 2.7);
      const waagrecht = nach.length ? nach.every((q) => Math.abs(q.y - p.y) < 0.5) : true;
      const pwm = p.f.includes("pwm") ? "~" : "";
      let name = /^D\d+$/.test(p.id) ? pwm + p.id.slice(1) : p.id;
      if (name === "NC") name = "";
      const mm = B.w < 50 ? 1.0 : 1.2;
      if (waagrecht) {
        const oben = p.y > B.h / 2;
        text(name, p.x, p.y + (oben ? -1.9 : 1.9), mm, -Math.PI / 2, 700, oben ? "right" : "left");
      } else {
        const links = p.x < B.w - 4;
        text(name, p.x + (links ? -1.9 : 1.9), p.y, mm * 0.9, 0, 700, links ? "right" : "left");
      }
    });
    (B.aufdruck || []).forEach(([t, x, y, mm, gew]) => text(t, x, y, mm, 0, gew || 700));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.repeat.set(1 / B.w, 1 / B.h);
  return t;
}

function platineBauen() {
  const form = new THREE.Shape();
  const um = B.umriss && B.umriss.length > 2 ? B.umriss : [[0, 0], [B.w, 0], [B.w, B.h], [0, B.h]];
  um.forEach(([x, y], i) => (i ? form.lineTo(x, y) : form.moveTo(x, y)));
  B.loecher.forEach(([x, y, d]) => { const h = new THREE.Path(); h.absarc(x, y, d / 2, 0, Math.PI * 2, true); form.holes.push(h); });
  const rand = new THREE.Mesh(new THREE.ExtrudeGeometry(form, { depth: PCB, bevelEnabled: false, curveSegments: 24 }),
    [mat(C(B.farbe).offsetHSL(0, 0, -0.08)), mat(C(B.farbe).offsetHSL(0, 0, -0.12))]);
  const lege = (m) => { m.rotation.x = -Math.PI / 2; m.scale.setScalar(S); m.position.set(-B.w / 2 * S, 0, B.h / 2 * S); };
  lege(rand); rand.position.y = -PCB * S; boardGruppe.add(rand);
  const oben = new THREE.Mesh(new THREE.ShapeGeometry(form, 24), mat(0xffffff, { map: platinenTextur(false), roughness: 0.55 }));
  lege(oben); oben.position.y = 0.002; boardGruppe.add(oben);
  const unten = new THREE.Mesh(new THREE.ShapeGeometry(form, 24), mat(0xffffff, { map: platinenTextur(true), roughness: 0.6, side: THREE.BackSide }));
  lege(unten); unten.position.y = -PCB * S - 0.002; boardGruppe.add(unten);
}

// ---------------------------------------------------------------------------
// Bauteile
// ---------------------------------------------------------------------------
const leds = {};
const pinAn = (x, y) => B.pins.some((p) => Math.abs(p.x - x) < 0.4 && Math.abs(p.y - y) < 0.4);
function teilBauen(t) {
  const [x1, y1, x2, y2] = t.bb, u = t.unten;
  const w = x2 - x1, h = y2 - y1, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const kurz = Math.min(w, h);
  const teile = [];
  const q = (a, b, c, d, h1, h2, m) => { const k = quader(a, b, c, d, h1, h2, m, u); teile.push(k); return k; };
  switch (t.art) {
    case "usbb": q(x1, x2, y1, y2, 0, 10.9, M.metall); q(x1 - 0.1, x1 + 1.4, my - 3.5, my + 3.5, 2.5, 8.4, M.schwarz); break;
    case "hohl": { q(x1, x2, y1, y2, 0, 10.9, M.schwarz); const z = zylinder(x1 - 0.05, my, 3.2, 0, 0.5, M.loch, u, "x"); z.position.y = welt(0, 0, 6.3).y; teile.push(z); break; }
    case "usbc": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 3.2, M.metall); break;
    case "elko": { const r = kurz / 2 * 0.92; teile.push(zylinder(mx, my, r, 0, 6.2, M.elko, u)); teile.push(zylinder(mx, my, r * 0.97, 6.2, 6.3, M.metall, u)); break; }
    case "dil": {
      q(x1 - 0.6, x2 + 0.6, y1 + 0.4, y2 - 0.4, 0, 3.0, M.sockel);
      q(x1 + 0.2, x2 - 0.2, y1 + 1.7, y2 - 1.7, 3.6, 6.9, texturMats(textTextur([B.mcu.name.toUpperCase() + "-PU", "AVR · " + B.mcu.flash + " Flash"], w, h - 3.4)));
      (t.pads || []).forEach(([px, py]) => {
        const o = py > my ? -0.9 : 0.9;
        q(px - 0.25, px + 0.25, py - 0.15 + o, py + 0.15 + o, 3.0, 4.8, M.metall);
      });
      break;
    }
    case "chip": {
      const viele = (t.pads || []).length;
      const einzug = viele > 40 ? 1.3 : viele > 6 ? 0.45 : 0.1;
      const hoehe = kurz > 8 ? 1.3 : kurz > 3 ? 1.0 : 0.8;
      const m = t.titel.match(/(ATmega\w+|RA4M1|STM32\w+|QRB\d+|LPDDR4|eMMC|PM\d+|LMV358|NCP1117|LP2985|LD1117|ANX\d+)/i);
      const zeigeText = m && w > 3.2 && h > 3.2;
      q(x1 + einzug, x2 - einzug, y1 + einzug, y2 - einzug, 0.05, hoehe,
        zeigeText ? texturMats(textTextur([m[1].toUpperCase()], w - 2 * einzug, h - 2 * einzug, false), u) : M.chip);
      if (viele && viele <= 128) t.pads.forEach(([px, py, dx, dy]) => q(px - dx / 2, px + dx / 2, py - dy / 2, py + dy / 2, 0, 0.25, M.loetzinn));
      break;
    }
    case "buchse": q(x1, x2, y1, y2, 0, HOEHE_LEISTE, M.schwarz); break;
    case "stift":
      q(x1, x2, y1, y2, 0, 1.2, M.schwarz);
      (t.pads || []).forEach(([px, py]) => { if (!pinAn(px, py)) q(px - 0.32, px + 0.32, py - 0.32, py + 0.32, 1.2, 3.6, M.gold); });
      break;
    case "kastell": (t.pads || []).forEach(([px, py, dx, dy]) => { if (!pinAn(px, py)) q(px - dx / 2, px + dx / 2, py - dy / 2, py + dy / 2, 0, 0.06, M.gold); }); break;
    case "loecher":
      if (t.pads && t.pads.length) t.pads.forEach(([px, py, dx]) => teile.push(zylinder(px, py, Math.max(0.5, dx / 2), 0, 0.08, M.gold, u)));
      else q(x1, x2, y1, y2, 0, 0.06, M.gold);
      break;
    case "quarz": q(x1 + 0.3, x2 - 0.3, y1 + 0.3, y2 - 0.3, 0, 3.6, M.metall); break;
    case "quarzsmd": q(x1, x2, y1, y2, 0, 0.8, M.metall); break;
    case "resonator": q(x1, x2, y1, y2, 0, 1.2, M.resonator); break;
    case "taster":
      if (kurz > 4) { q(x1 + 1, x2 - 1, y1 + 0.5, y2 - 0.5, 0, 3.4, M.metall); teile.push(zylinder(mx, my, 1.7, 3.4, 4.2, M.rot, u)); }
      else q(x1, x2, y1, y2, 0, 1.6, M.weiss);
      break;
    case "widerstand": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.45, M.widerstand); break;
    case "rnetz": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.5, M.widerstand); break;
    case "kondensator": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.55, M.kondensator); break;
    case "spule": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.8, M.spule); break;
    case "diode": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.9, M.diode); break;
    case "varistor": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.6, M.varistor); break;
    case "transistor": q(x1 + 0.3, x2 - 0.3, y1 + 0.3, y2 - 0.3, 0, 0.9, M.schwarz); break;
    case "sicherung": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 1.4, M.sicherung); break;
    case "stecker": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 1.6, M.stecker); break;
    case "antenne": q(x1, x2, y1, y2, 0, 0.6, M.schwarz); break;
    case "schild": q(x1, x2, y1, y2, 0, 1.8, M.metall); break;
    case "loetbruecke": q(x1, x2, y1, y2, 0, 0.05, M.gold); break;
    case "led": {
      const matrix = /^D27[01]\d{2}$/.test(t.ref);
      const m = mat(matrix ? 0x6d6f66 : 0xa8a89a, { emissive: 0xffc531, emissiveIntensity: 0, roughness: 0.3 });
      const e = matrix ? Math.min(w, h) * 0.22 : 0.1;
      q(x1 + e, x2 - e, y1 + e, y2 - e, 0, matrix ? 0.35 : 0.55, m);
      leds[t.ref] = { m, x: mx, y: my, u };
      break;
    }
    default: q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.6, M.sonst);
  }
  if (teile.length) bauteil(teile, t.titel + (t.unten ? " · Unterseite" : ""), t.text);
}

// LEDs
const ledLicht = {};
function ledSetzen(rolle, an, farbe) {
  const ref = B.leds[rolle]; if (!ref || !leds[ref]) return;
  const l = leds[ref];
  if (farbe) l.m.emissive.set(farbe);
  l.m.emissiveIntensity = an ? 2.4 : 0;
  if (!ledLicht[rolle]) {
    const li = new THREE.PointLight(farbe || 0xffc531, 0, 1.0); li.position.copy(welt(l.x, l.y, l.u ? -PCB - 2 : 2)); boardGruppe.add(li); ledLicht[rolle] = li;
  }
  ledLicht[rolle].intensity = an ? 0.6 : 0;
}

// ---------------------------------------------------------------------------
// Pins (anklickbar)
// ---------------------------------------------------------------------------
const pickbar = [];
function pinsBauen() {
  const artVon = Object.fromEntries(B.parts.map((t) => [t.ref, t.art]));
  B.pins.forEach((p) => {
    const art = artVon[p.leiste] || "buchse";
    const m = new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0x000000, roughness: 0.5 });
    let mesh;
    if (art === "stift") {
      m.metalness = 0.8; m.roughness = 0.3;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.64 * S, 2.4 * S, 0.64 * S), m);
      mesh.position.copy(welt(p.x, p.y, 2.4)); p.oben = welt(p.x, p.y, 3.7);
    } else if (art === "kastell") {
      m.metalness = 0.6;
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, 0.12 * S, 1.5 * S), m);
      mesh.position.copy(welt(p.x, p.y, 0.06)); p.oben = welt(p.x, p.y, 0.2);
    } else if (p.klein) {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6 * S, 0.3 * S, 0.6 * S), m);
      mesh.position.copy(welt(p.x, p.y, 1.75)); p.oben = welt(p.x, p.y, 1.95);
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, 0.3 * S, 1.5 * S), m);
      mesh.position.copy(welt(p.x, p.y, HOEHE_LEISTE + 0.05)); p.oben = welt(p.x, p.y, HOEHE_LEISTE + 0.3);
    }
    p.art = art;
    mesh.userData.pin = p; boardGruppe.add(mesh); pickbar.push(mesh);
    p.mesh = mesh; p.mat = m;
  });
}

// Leuchtsäule, Verbindungslinien, Markierung am Controller-Pad
const saeuleMat = new THREE.MeshBasicMaterial({ color: 0xff3448, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
const saeule = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.09, 1.2, 20, 1, true), saeuleMat);
szene.add(saeule);
const padMarker = new THREE.Mesh(new THREE.BoxGeometry(0.9 * S, 0.5 * S, 0.9 * S), new THREE.MeshBasicMaterial({ color: 0xff3448, depthTest: false, transparent: true }));
padMarker.renderOrder = 5; szene.add(padMarker);
const verbindungen = [];
function verbindungenLeeren() { verbindungen.forEach((v) => szene.remove(v)); verbindungen.length = 0; }
function chipPunkt(p) {
  const [x, y] = p.chipPos;
  if (p.chipUnten) return welt(x, y, -PCB - 0.4);
  const mcu = B.parts.find((t) => t.ref === B.mcu.ref);
  if (mcu && mcu.art === "dil") return welt(x, y + (y > (mcu.bb[1] + mcu.bb[3]) / 2 ? -0.9 : 0.9), 4.8);
  return welt(x, y, 0.4);
}
function verbindung(p, farbe) {
  if (!p.chipPos) return;
  const a = p.oben.clone(), b = chipPunkt(p);
  const mitte = a.clone().add(b).multiplyScalar(0.5); mitte.y = Math.max(a.y, b.y) + 0.6 + a.distanceTo(b) * 0.22;
  const kurve = new THREE.QuadraticBezierCurve3(a, mitte, b);
  const linie = new THREE.Line(new THREE.BufferGeometry().setFromPoints(kurve.getPoints(48)),
    new THREE.LineBasicMaterial({ color: farbe, transparent: true, opacity: 0.85, depthTest: !p.chipUnten }));
  linie.renderOrder = 4;
  szene.add(linie); verbindungen.push(linie);
}

// ---------------------------------------------------------------------------
// Farben der Pins
// ---------------------------------------------------------------------------
function alleFarben() {
  if (!B) return;
  const akzent = C(css("--akzent") || "#ff3448");
  saeuleMat.color.copy(akzent); padMarker.material.color.copy(akzent);
  B.pins.forEach((p) => {
    const m = p.mat, gold = p.art === "stift" || p.art === "kastell";
    let farbe = gold ? C(0xd9b35a) : C(0x2a2e33), leucht = C(0x000000), stark = 0;
    if (p.typ === "power" && !gold) farbe = C(0x3a3f46);
    if (p.port && istAusgang(p) && pegel(p.port, p.bit) === 1) { leucht = C(0x3dff9a); stark = 0.9; }
    if (filter) {
      if (p.f.includes(filter)) { leucht = C(FAEHIGKEITEN[filter].farbe); stark = 1.2; farbe = C(FAEHIGKEITEN[filter].farbe); }
      else { farbe = C(0x15171a); stark = 0; }
    }
    if (bus && B.busse[bus].pins.includes(p.key)) {
      const f = C(FAEHIGKEITEN[bus].farbe);
      farbe = f.clone(); leucht = f; stark = 1.1;
      if (abspielen && pegelBus[p.key] !== undefined) {
        if (pegelBus[p.key]) { farbe = C(0xffffff); stark = 3.0; }
        else { farbe = C(0x101215); stark = 0.08; }
      }
    }
    if (p === gewaehlt) { farbe = akzent.clone(); leucht = akzent; stark = 1.6; }
    if (p === hoverPin && p !== gewaehlt) { stark = Math.max(stark, 0.6); if (!leucht.getHex()) leucht = C(0x8193a6); }
    m.color.copy(farbe); m.emissive.copy(leucht); m.emissiveIntensity = stark;
  });
  const lp = B.leds.ledPin && pinNachKey[B.leds.ledPin];
  if (lp) ledSetzen("L", istAusgang(lp) && pegel(lp.port, lp.bit) === 1);
}

function verbindungenAufbauen() {
  verbindungenLeeren();
  if (bus) B.busse[bus].pins.forEach((k) => { const p = pinNachKey[k]; if (p && !p.icsp) verbindung(p, FAEHIGKEITEN[bus].farbe); });
  if (gewaehlt && gewaehlt.chipPos) {
    verbindung(gewaehlt, css("--akzent") || "#ff3448");
    padMarker.visible = true; padMarker.position.copy(chipPunkt(gewaehlt));
  } else padMarker.visible = false;
}

// ---------------------------------------------------------------------------
// Beschriftungen über den Pins (HTML)
// ---------------------------------------------------------------------------
const etiketten = $("#etiketten");
let etikettListe = [];
function etikettenAufbauen() {
  etiketten.innerHTML = ""; etikettListe = [];
  const neu = (text, pos, klasse, farbe) => {
    const d = document.createElement("div"); d.className = "etikett " + (klasse || ""); d.textContent = text;
    if (farbe) d.style.setProperty("--c", farbe);
    etiketten.appendChild(d); etikettListe.push({ d, pos });
  };
  if (bus) {
    const b = B.busse[bus];
    b.pins.filter((k) => pinNachKey[k] && !pinNachKey[k].icsp).forEach((k, i) => {
      const p = pinNachKey[k];
      if (p !== gewaehlt) neu(`${p.id}: ${b.rollen[k] || ""}`, p.oben.clone().add(new THREE.Vector3(0, 0.1 + (i % 2) * 0.5, 0)), "rolle", FAEHIGKEITEN[bus].farbe);
    });
  }
  if (!gewaehlt) return;
  neu(pinLabel(gewaehlt), gewaehlt.oben.clone().add(new THREE.Vector3(0, 1.3, 0)));
  if (gewaehlt.chip) neu(`${B.mcu.name} · Pin ${gewaehlt.chip}${gewaehlt.chipUnten ? " (Unterseite)" : ""}`, chipPunkt(gewaehlt), "chipbein");
}
function etikettenSetzen() {
  const w = szeneEl.clientWidth, h = szeneEl.clientHeight;
  etikettListe.forEach(({ d, pos }) => {
    const v = pos.clone().project(kamera);
    d.style.left = ((v.x + 1) / 2 * w) + "px"; d.style.top = ((1 - v.y) / 2 * h) + "px";
    d.style.display = v.z < 1 ? "" : "none";
  });
}

// ---------------------------------------------------------------------------
// Maus: Pins und Bauteile
// ---------------------------------------------------------------------------
const strahl = new THREE.Raycaster(), maus = new THREE.Vector2();
let druck = null;
function treffer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  maus.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  strahl.setFromCamera(maus, kamera);
  const t = strahl.intersectObjects(pickbar)[0];
  const tb = strahl.intersectObjects(bauteile)[0];
  if (t && (!tb || t.distance <= tb.distance + 0.05)) return t.object.userData.pin;
  let best = null, bestD = 0.012 * (r.width > 900 ? 0.25 : 0.6);
  if (!tb) B.pins.forEach((p) => {
    const v = p.oben.clone().project(kamera);
    const d = (v.x - maus.x) ** 2 + (v.y - maus.y) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  });
  return best;
}
const tooltip = $("#tooltip");
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!B) return;
  const p = treffer(e);
  if (p !== hoverPin) { hoverPin = p; alleFarben(); }
  const bt = p ? null : (strahl.intersectObjects(bauteile)[0] || {}).object;
  renderer.domElement.style.cursor = p || bt ? "pointer" : "";
  if (p || bt) {
    const r = szeneEl.getBoundingClientRect();
    tooltip.hidden = false;
    tooltip.classList.toggle("bauteil", !p);
    tooltip.innerHTML = p ? `<b>${pinLabel(p)}</b> ${p.alt}` : `<b>${bt.userData.bauteil.titel}</b><span>${bt.userData.bauteil.text}</span>`;
    const x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    tooltip.style.left = Math.min(x, r.width - tooltip.offsetWidth - 8) + "px";
    tooltip.style.top = (y + tooltip.offsetHeight > r.height - 8 ? e.clientY - r.top - tooltip.offsetHeight - 10 : y) + "px";
  } else tooltip.hidden = true;
});
renderer.domElement.addEventListener("pointerleave", () => { tooltip.hidden = true; hoverPin = null; alleFarben(); });
renderer.domElement.addEventListener("pointerdown", (e) => { druck = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!druck || Math.hypot(e.clientX - druck[0], e.clientY - druck[1]) > 5) return;
  const p = treffer(e);
  if (p) { waehlen(p); return; }
  const bt = (strahl.intersectObjects(bauteile)[0] || {}).object;
  if (bt) bauteilZeigen(bt.userData.bauteil);
});
function bauteilZeigen(b) {
  $("#feldBauteil").hidden = false;
  $("#bauteilInfo").innerHTML = `<div class="pinkopf"><span class="pinname" style="font-size:20px">${b.titel}</span></div><p class="infotext">${b.text}</p>`;
  $("#sysline").textContent = `> BAUTEIL: ${b.titel}`;
  document.querySelector("aside").scrollTo({ top: 0, behavior: "smooth" });
}

// ---------------------------------------------------------------------------
// Bedienfeld: Board, Pin-Steckbrief
// ---------------------------------------------------------------------------
const hervor = (code) => code.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/(\/\/.*)$/gm, '<span class="k">$1</span>')
  .replace(/\b(0x[0-9A-Fa-f]+|0b[01]+)\b/g, '<span class="n">$1</span>');

function renderBoard() {
  const m = B.mcu;
  const referenz = befehlsreferenz(B.id);
  $("#assemblerInfo").innerHTML = referenz
    ? `<a href="${referenz.url}" target="_blank" rel="noopener noreferrer">${referenz.titel} ↗</a>`
    : "Keine Befehlsreferenz hinterlegt.";
  const zeilen = [["Controller", `${m.name} · ${ARCH[m.arch].name}`], ["Takt", m.takt], ["Flash · RAM", `${m.flash} · ${m.ram}`], ["Logikpegel", m.spannung],
    ["ADC", `bis ${m.adcBits} Bit, Referenz ${String(m.adcRef).replace(".", ",")} V`]];
  if (m.mpu) zeilen.splice(1, 0, ["Zweiter Prozessor", m.mpu]);
  zeilen.push(["Aus den CAD-Daten", `${B.pins.filter((p) => p.typ === "io" && !p.icsp).length} Pins · ${B.parts.length} Bauteile`]);
  $("#boardInfo").innerHTML = `<div class="pinkopf"><span class="pinname" style="font-size:22px">${B.titel}</span></div>
    <dl class="daten">${zeilen.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`;
}

function waehlen(p) {
  gewaehlt = p;
  $("#feldBauteil").hidden = true;
  $("#sysline").textContent = `> PIN: ${pinLabel(p)} · ${p.alt}`;
  renderPin(); renderRegister(); renderTesten(); renderListe();
  alleFarben(); verbindungenAufbauen(); etikettenAufbauen();
}

function renderPin() {
  const p = gewaehlt;
  const faehig = Object.entries(FAEHIGKEITEN).filter(([k]) => k !== "power")
    .map(([k, v]) => `<span class="${p.f.includes(k) ? "ja" : ""}" style="--c:${v.farbe}" title="${v.text}">${v.name}</span>`).join("");
  const zeilen = [];
  if (p.arduino !== undefined && p.arduino !== null) zeilen.push(["Arduino-Nummer", p.arduino + (p.adc !== undefined ? ` (A${p.adc})` : "")]);
  if (p.port) zeilen.push(["Port · Bit", `${arch.pinName(p.port, p.bit)}  (Port ${p.port}, Bit ${p.bit})`]);
  if (p.chip) zeilen.push([`Pin am ${B.mcu.name}`, `${p.chip}${p.chipUnten ? " · Controller auf der Unterseite" : ""}`]);
  if (p.adc !== undefined) zeilen.push(["ADC", `${p.adcName ? p.adcName + " · " : ""}bis ${B.mcu.adcBits} Bit`]);
  if (p.timer) zeilen.push(["PWM", `${p.timer}${p.hz ? ` · ca. ${p.hz} Hz` : ""}`]);
  if (p.irq) zeilen.push(["Ext. Interrupt", p.irq]);
  if (p.pcint) zeilen.push(["Pin-Change-Int.", p.pcint]);
  if (p.kopie) zeilen.push(["Gleicher Anschluss", p.kopie]);
  if (p.typ === "io" && !p.icsp) zeilen.push(["Belastbarkeit", B.mcu.strom]);
  $("#pinInfo").innerHTML = `
    <div class="pinkopf"><span class="pinname">${pinLabel(p)}</span><span class="pinalt">${p.alt}</span></div>
    ${p.typ === "io" ? `<div class="faehig">${faehig}</div>` : `<div class="faehig"><span class="ja" style="--c:${FAEHIGKEITEN.power.farbe};grid-column:1/5">Versorgung · nicht programmierbar</span></div>`}
    <dl class="daten">${zeilen.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    <p class="infotext">${p.info}</p>${pinQuellenAnzeige(p)}`;
}

// ---------------------------------------------------------------------------
// Bedienfeld: Register je Controller-Familie
// ---------------------------------------------------------------------------
const hexN = (v, n) => "0x" + (v >>> 0).toString(16).toUpperCase().padStart(n, "0");
const binN = (v, n) => (v >>> 0).toString(2).padStart(n, "0");
const nutzbar = (port, bit) => { const n = (B.ports[port] || [])[bit]; return !!n && /^(D|A|SDA|SCL|QW|MISO|MOSI|SCK)/.test(n); };

function registerWert(port, rolle) {
  let v = 0; const st = B.mcu.arch === "stm32";
  for (let b = 0; b < arch.breite; b++) {
    const z = zst(port, b);
    if (rolle === "dir") v += (st ? z.dir : z.dir & 1) * (st ? 4 ** b : 2 ** b);
    if (rolle === "out") v += (z.out ? 1 : 0) * 2 ** b;
    if (rolle === "pull") v += (z.pull ? 1 : 0) * (st ? 4 ** b : 2 ** b);
    if (rolle === "in") v += (pegel(port, b) === 1 ? 1 : 0) * 2 ** b;
  }
  return v;
}

function codeFuer(p) {
  const pr = p.port, b = p.bit, z = zst(pr, b);
  const n = p.adc !== undefined ? "A" + p.adc : (p.arduino ?? pinNachKey[p.kopie]?.arduino ?? arch.pinName(pr, b));
  const aus = z.dir === 1, hoch = z.out, pull = B.mcu.arch === "avr" ? (!aus && z.out) : z.pull;
  if (B.mcu.arch === "avr") {
    const r = registerWert;
    return [
      aus ? `DDR${pr} |=  (1 << DD${pr}${b});   // pinMode(${n}, OUTPUT)` : `DDR${pr} &= ~(1 << DD${pr}${b});   // pinMode(${n}, ${hoch ? "INPUT_PULLUP" : "INPUT"})`,
      aus ? (hoch ? `PORT${pr} |=  (1 << PORT${pr}${b}); // digitalWrite(${n}, HIGH)` : `PORT${pr} &= ~(1 << PORT${pr}${b}); // digitalWrite(${n}, LOW)`)
          : (hoch ? `PORT${pr} |=  (1 << PORT${pr}${b}); // Pull-up an` : `PORT${pr} &= ~(1 << PORT${pr}${b}); // Pull-up aus`),
      `bool wert = PIN${pr} & (1 << PIN${pr}${b}); // digitalRead(${n})`, ``, `// ganzes Register auf einmal:`,
      `DDR${pr}  = 0b${binN(r(pr, "dir"), 8)};  // ${hexN(r(pr, "dir"), 2)}`, `PORT${pr} = 0b${binN(r(pr, "out"), 8)};  // ${hexN(r(pr, "out"), 2)}`,
    ].join("\n");
  }
  if (B.mcu.arch === "ra") {
    return [
      aus ? `R_PORT${pr}->PDR |=  (1 << ${b});   // pinMode(${n}, OUTPUT)` : `R_PORT${pr}->PDR &= ~(1 << ${b});   // pinMode(${n}, INPUT)`,
      hoch ? `R_PORT${pr}->PODR |=  (1 << ${b});  // ${aus ? `digitalWrite(${n}, HIGH)` : "wirkt erst als Ausgang"}` : `R_PORT${pr}->PODR &= ~(1 << ${b});  // ${aus ? `digitalWrite(${n}, LOW)` : "wirkt erst als Ausgang"}`,
      `R_PFS->PORT[${pr}].PIN[${b}].PmnPFS_b.PCR = ${pull ? 1 : 0}; // Pull-up ${pull ? "an (INPUT_PULLUP)" : "aus"}`,
      `bool wert = R_PORT${pr}->PIDR & (1 << ${b}); // digitalRead(${n})`, ``, `// ganzes Register auf einmal:`,
      `R_PORT${pr}->PDR  = ${hexN(registerWert(pr, "dir"), 4)};`, `R_PORT${pr}->PODR = ${hexN(registerWert(pr, "out"), 4)};`,
    ].join("\n");
  }
  const s = 2 * b;
  return [
    `RCC->AHB2ENR1 |= RCC_AHB2ENR1_GPIO${pr}EN;  // Takt für GPIO${pr} an`,
    z.dir === 1 ? `GPIO${pr}->MODER = (GPIO${pr}->MODER & ~(3U << ${s})) | (1U << ${s}); // Ausgang`
      : z.dir === 3 ? `// MODER-Feld = 11: Analogmodus (Zustand nach Reset)` : `GPIO${pr}->MODER &= ~(3U << ${s});   // Eingang = pinMode(${n}, INPUT)`,
    hoch ? `GPIO${pr}->BSRR = (1U << ${b});        // HIGH (setzt ODR-Bit ${b})` : `GPIO${pr}->BSRR = (1U << (${b} + 16)); // LOW (löscht ODR-Bit ${b})`,
    pull ? `GPIO${pr}->PUPDR = (GPIO${pr}->PUPDR & ~(3U << ${s})) | (1U << ${s}); // Pull-up` : `GPIO${pr}->PUPDR &= ~(3U << ${s});   // kein Pull-Widerstand`,
    `bool wert = (GPIO${pr}->IDR >> ${b}) & 1U;  // digitalRead(${n})`, ``,
    `GPIO${pr}->MODER = ${hexN(registerWert(pr, "dir"), 8)};`, `GPIO${pr}->ODR   = ${hexN(registerWert(pr, "out"), 4)};`,
  ].join("\n");
}

function renderRegister() {
  const p = gewaehlt, el = $("#regInfo");
  if (!p.port || p.typ !== "io") {
    el.innerHTML = `<div class="klein">Dieser Anschluss ist ein Versorgungs-, Referenz- oder Steuerpin. Er hat kein Port-Register.</div>`;
    return;
  }
  const pr = p.port, br = arch.breite, A = B.mcu.arch;
  const bits = [...Array(br).keys()].reverse();
  const namen = B.ports[pr] || [];
  const kopf = `<span></span>` + bits.map((b) => `<span class="bitkopf ${b === p.bit ? "sel" : ""}"><b>${namen[b] && namen[b] !== "–" ? namen[b] : "·"}</b>${b}</span>`).join("");
  const zelle = (rolle, b) => {
    const ok = nutzbar(pr, b), z = zst(pr, b);
    let v;
    if (rolle === "dir") v = A === "stm32" ? ["00", "01", "10", "11"][z.dir] : z.dir & 1;
    if (rolle === "out") v = z.out;
    if (rolle === "pull") v = A === "stm32" ? (z.pull ? "01" : "00") : z.pull;
    if (rolle === "in") { const l = pegel(pr, b); v = ok && l === null ? "?" : l === 1 ? 1 : 0; }
    const eins = v === 1 || v === "01" || v === "11";
    const kl = ["bit", eins ? "eins" : "", v === "?" ? "frei" : "", b === p.bit ? "sel" : "", !ok ? "aus" : "", ok && rolle !== "in" ? "klickbar" : "", String(v).length > 1 ? "zwei" : ""].join(" ");
    return `<span class="${kl}" data-rolle="${rolle}" data-bit="${b}" title="${namen[b] || "–"}">${v}</span>`;
  };
  const adr = (rolle) => (A === "avr" && B.adressen?.[pr] ? B.adressen[pr][["in", "dir", "out"].indexOf(rolle)] || "" : "");
  const regs = arch.regs.map((r) => `
    <div class="reg r${br}"><span class="rname">${r.name(pr)}<small>${adr(r.rolle)}</small></span>${bits.map((b) => zelle(r.rolle, b)).join("")}</div>
    <div class="regwert">${r.hilfe}</div>`).join("");
  const z = zst(pr, p.bit), aus = z.dir === 1, lv = pegel(pr, p.bit), vcc = A === "stm32" ? "3,3" : "5";
  let zustandText, kl;
  if (aus) { zustandText = z.out ? `Ausgang · HIGH → ${vcc} V am Pin` : `Ausgang · LOW → 0 V am Pin`; kl = z.out ? "high" : "low"; }
  else if (z.dir === 3) { zustandText = "Analogmodus (nach Reset) · digital abgeschaltet"; kl = "low"; }
  else if (lv === null) { zustandText = "Eingang · offen: Pegel schwebt (zufällig 0 oder 1)"; kl = "frei"; }
  else { const pull = A === "avr" ? z.out : z.pull; zustandText = `Eingang${pull ? " mit Pull-up" : ""} · liest ${lv ? "HIGH (1)" : "LOW (0)"}`; kl = lv ? "high" : "low"; }
  el.innerHTML = `
    <div class="klein">${arch.portText(pr)} ${p.id} ist <b style="color:var(--akzent)">Bit ${p.bit}</b>. Bits anklicken.</div>
    <div class="regscroll"><div class="reg r${br}" style="margin-top:.5rem">${kopf}</div>${regs}</div>
    ${!aus ? `<label>Was hängt von außen an ${p.id}?</label>
      <div class="seg" id="aussenSeg"><button data-a="">nichts (offen)</button><button data-a="0">Taster nach GND</button><button data-a="1">${vcc} V angelegt</button></div>` : ""}
    <div class="zustand ${kl}">${p.id}: ${zustandText}</div>
    <pre class="code">${hervor(codeFuer(p))}</pre>`;
  el.querySelectorAll(".bit.klickbar").forEach((s) => s.addEventListener("click", () => {
    const b = +s.dataset.bit, zz = zst(pr, b);
    if (s.dataset.rolle === "dir") zz.dir = zz.dir === 1 ? 0 : 1;
    if (s.dataset.rolle === "out") zz.out ^= 1;
    if (s.dataset.rolle === "pull") zz.pull ^= 1;
    registerGeaendert();
  }));
  const seg = el.querySelector("#aussenSeg");
  if (seg) {
    const a = aussen[pr + "_" + p.bit];
    seg.querySelectorAll("button").forEach((b) => {
      if (String(a ?? "") === b.dataset.a) b.classList.add("an");
      b.addEventListener("click", () => {
        if (zst(pr, p.bit).dir === 3) zst(pr, p.bit).dir = 0;
        const alt = pegel(pr, p.bit);
        if (b.dataset.a === "") delete aussen[pr + "_" + p.bit]; else aussen[pr + "_" + p.bit] = +b.dataset.a;
        flanke(p, alt, pegel(pr, p.bit));
        registerGeaendert();
      });
    });
  }
}
function registerGeaendert() { renderRegister(); renderTesten(); alleFarben(); }

// ---------------------------------------------------------------------------
// Bedienfeld: Ausprobieren (Analog, PWM, Interrupt)
// ---------------------------------------------------------------------------
function flanke(p, alt, neu) {
  if (!p.irq) return;
  const a = alt ?? 1, n = neu ?? 1, m = intDemo.modus;
  if ((m === "RISING" && a === 0 && n === 1) || (m === "FALLING" && a === 1 && n === 0) || (m === "CHANGE" && a !== n) || (m === "LOW" && n === 0)) intDemo.zaehler++;
}
function pwmSvg(wert, hz, vmax) {
  const w = 380, h = 74, per = 3, pw = (w - 40) / per, duty = wert / 255;
  let d = `M 30 ${h - 14}`;
  for (let i = 0; i < per; i++) {
    const x0 = 30 + i * pw, x1 = x0 + pw * duty;
    if (duty > 0) d += ` L ${x0} 12 L ${x1} 12`;
    d += ` L ${x1} ${h - 14} L ${x0 + pw} ${h - 14}`;
  }
  const mittel = h - 14 - (h - 26) * duty;
  return `<svg class="diagramm" viewBox="0 0 ${w} ${h}" font-family="JetBrains Mono, monospace">
    <text x="4" y="16" fill="var(--muted)" font-size="10">${String(vmax).replace(".", ",")} V</text>
    <text x="4" y="${h - 11}" fill="var(--muted)" font-size="10">0 V</text>
    <line x1="30" x2="${w - 10}" y1="${mittel}" y2="${mittel}" stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1"/>
    <path d="${d}" fill="none" stroke="var(--akzent)" stroke-width="2"/>
    <text x="${w - 12}" y="${mittel - 4}" text-anchor="end" fill="var(--amber)" font-size="10">Mittelwert ${(duty * vmax).toFixed(2)} V</text>
    ${hz ? `<text x="30" y="${h - 2}" fill="var(--muted)" font-size="10">Periode ${(1000 / hz).toFixed(2)} ms · ${hz} Hz</text>` : ""}
  </svg>`;
}

function renderTesten() {
  const p = gewaehlt, feld = $("#feldTesten"), el = $("#testen");
  const teile = [], vref = B.mcu.adcRef, A = B.mcu.arch;
  if (p.typ === "io" && !p.icsp && p.f.includes("analog")) {
    adcVolt = Math.min(adcVolt, vref);
    const wert = Math.min(1023, Math.floor(adcVolt * 1024 / vref));
    const w14 = Math.min(16383, Math.floor(adcVolt * 16384 / vref));
    teile.push(`<h3>Analog lesen – A${p.adc}</h3>
      <label for="adcR">Spannung am Pin: <b style="color:var(--amber)">${adcVolt.toFixed(2)} V</b></label>
      <input id="adcR" type="range" min="0" max="${vref}" step="0.01" value="${adcVolt}">
      <div class="zeile" style="margin-top:.2rem"><span class="gross">${wert}</span><span class="klein">= analogRead(A${p.adc}) mit 10 Bit<br>0b${wert.toString(2).padStart(10, "0")}</span></div>
      ${B.mcu.adcBits > 10 ? `<div class="klein" style="margin-top:.2rem">Mit <code>analogReadResolution(14);</code> liefert derselbe Pin <b>${w14}</b> (0 … 16383).</div>` : ""}
      ${A === "avr" ? `<pre class="code">${hervor(`ADMUX = (1 << REFS0) | ${p.adc & 7};    // AVcc als Referenz, Kanal ${p.adc}${p.adc > 7 ? "\nADCSRB |= (1 << MUX5);          // Kanäle 8 … 15" : ""}\nADCSRA |= (1 << ADSC);          // Wandlung starten\nwhile (ADCSRA & (1 << ADSC));   // warten (ca. 100 µs)\nint wert = ADC;                 // ${wert}  -> ${adcVolt.toFixed(2)} V`)}</pre>` : ""}
      <div class="klein" style="margin-top:.3rem">Formel: Wert = U · 1024 / ${String(vref).replace(".", ",")} V – eine Stufe sind ca. ${(vref / 1024 * 1000).toFixed(1).replace(".", ",")} mV.</div>`);
  }
  if (p.f.includes("pwm")) {
    const oc = p.alt.match(/OC(\d)([ABC])/) || (p.timer || "").match(/OC(\d)([ABC])/);
    teile.push(`<h3>PWM – ${p.timer}</h3>
      <label for="pwmR">analogWrite(${p.arduino}, <b style="color:var(--akzent)">${pwmWert}</b>) · Tastgrad ${(pwmWert / 2.55).toFixed(0)} %</label>
      <input id="pwmR" type="range" min="0" max="255" step="1" value="${pwmWert}">
      ${pwmSvg(pwmWert, p.hz, A === "stm32" ? 3.3 : 5)}
      <pre class="code">${hervor(`pinMode(${p.arduino}, OUTPUT);\nanalogWrite(${p.arduino}, ${pwmWert});${A === "avr" && oc ? `   // schreibt intern OCR${oc[1]}${oc[2]} = ${pwmWert}` : `   // Timer ${p.timer}`}`)}</pre>
      <div class="klein" style="margin-top:.3rem">Der Timer zählt im Kreis. Solange der Zählerstand unter dem Vergleichswert liegt, ist der Pin HIGH.</div>`);
  }
  if (p.irq && p.f.includes("int") && !p.icsp && p.arduino !== undefined) {
    teile.push(`<h3>Externer Interrupt – ${p.irq}</h3>
      <div class="seg" id="intSeg">${["RISING", "FALLING", "CHANGE", "LOW"].map((m) => `<button data-m="${m}" class="${m === intDemo.modus ? "an" : ""}">${m}</button>`).join("")}</div>
      <div class="zeile"><button id="tasterBtn" class="haupt">Taster drücken</button><button id="tasterLos">loslassen</button>
        <span class="klein">ISR-Aufrufe: <b class="gross" style="font-size:18px">${intDemo.zaehler}</b></span></div>
      <div class="klein" style="margin-top:.3rem">Taster nach GND, Pin mit Pull-up: Drücken = fallende Flanke, Loslassen = steigende Flanke.</div>
      <pre class="code">${hervor(`volatile int zaehler = 0;\n\nvoid isr() { zaehler++; }        // so kurz wie möglich!\n\nvoid setup() {\n  pinMode(${p.arduino}, INPUT_PULLUP);\n  attachInterrupt(digitalPinToInterrupt(${p.arduino}), isr, ${intDemo.modus});\n}\n\n// intern: ${p.intern || p.irq}`)}</pre>`);
  }
  if (p.typ === "io" && !p.icsp && !p.f.includes("int") && A === "avr" && p.pcint) {
    teile.push(`<h3>Pin-Change-Interrupt</h3><div class="klein">Auch ${p.id} kann einen Interrupt auslösen (${p.pcint.split(" ")[0]}) – aber nur „irgendeine Änderung“ und
      gemeinsam für mehrere Pins. Ausgewertet wird er in einer ISR(PCINTx_vect), z. B. mit der Bibliothek <i>PinChangeInterrupt</i>.</div>`);
  }
  feld.hidden = !teile.length;
  el.innerHTML = teile.join("");
  const adcR = el.querySelector("#adcR"); if (adcR) adcR.addEventListener("input", (e) => { adcVolt = +e.target.value; renderTesten(); el.querySelector("#adcR").focus(); });
  const pwmR = el.querySelector("#pwmR"); if (pwmR) pwmR.addEventListener("input", (e) => { pwmWert = +e.target.value; renderTesten(); el.querySelector("#pwmR").focus(); });
  el.querySelectorAll("#intSeg button").forEach((b) => b.addEventListener("click", () => { intDemo.modus = b.dataset.m; intDemo.zaehler = 0; renderTesten(); }));
  const druecken = (an) => {
    const z = zst(p.port, p.bit); z.dir = 0;
    if (A === "avr") z.out = 1; else z.pull = 1;                   // INPUT_PULLUP
    const alt = pegel(p.port, p.bit);
    if (an) aussen[p.port + "_" + p.bit] = 0; else delete aussen[p.port + "_" + p.bit];
    flanke(p, alt, pegel(p.port, p.bit));
    registerGeaendert();
  };
  const t1 = el.querySelector("#tasterBtn"); if (t1) t1.addEventListener("click", () => druecken(true));
  const t2 = el.querySelector("#tasterLos"); if (t2) t2.addEventListener("click", () => druecken(false));
}

// ---------------------------------------------------------------------------
// Bussysteme: Signaldiagramm, Abspielen
// ---------------------------------------------------------------------------
const busEingabe = { uart: "A", i2c: "A", i2cAdr: "0x27", spi: "A", spiAntwort: "0x5A" };
function byteAus(s) {
  s = String(s).trim();
  if (/^0x[0-9a-f]{1,2}$/i.test(s)) return parseInt(s, 16);
  if (/^\d{1,3}$/.test(s) && +s < 256 && s.length > 1) return +s;
  return s.length ? s.charCodeAt(0) & 255 : 0;
}
const bitsVon = (v, n, msb) => { const a = []; for (let i = 0; i < n; i++) a.push(v >> (msb ? n - 1 - i : i) & 1); return a; };
const hex2 = (v) => hexN(v, 2), bin8 = (v) => binN(v, 8);
const pinName = (keys) => { const p = pinNachKey[keys[0]]; return p ? p.id : keys[0]; };

function busSlots() {
  const s = [], bb = B.busse[bus];
  if (bus === "uart") {
    const v = byteAus(busEingabe.uart);
    const add = (label, typ, b, wert) => s.push({ label, typ, wert, sig: { TX: [b, b, b, b], RX: [1, 1, 1, 1] } });
    add("", "ruhe", 1, ""); add("Start", "start", 0, "0");
    bitsVon(v, 8, false).forEach((b, i) => add("b" + i, "daten", b, String(b)));
    add("Stopp", "stopp", 1, "1"); add("", "ruhe", 1, "");
    return { slots: s, signale: [["TX", `TX (${pinName(bb.tx)})`, bb.tx], ["RX", `RX (${pinName(bb.rx)})`, bb.rx]], v };
  }
  if (bus === "i2c") {
    const a = byteAus(busEingabe.i2cAdr) & 127, v = byteAus(busEingabe.i2c);
    const bit = (label, typ, b) => s.push({ label, typ, wert: String(b), sig: { SDA: [b, b, b, b], SCL: [0, 1, 1, 0] } });
    s.push({ label: "", typ: "ruhe", wert: "", sig: { SDA: [1, 1, 1, 1], SCL: [1, 1, 1, 1] } });
    s.push({ label: "S", typ: "start", wert: "", sig: { SDA: [1, 1, 0, 0], SCL: [1, 1, 1, 0] } });
    bitsVon(a, 7, true).forEach((b, i) => bit("A" + (6 - i), "adresse", b));
    bit("W", "rw", 0); bit("ACK", "ack", 0);
    bitsVon(v, 8, true).forEach((b, i) => bit("D" + (7 - i), "daten", b));
    bit("ACK", "ack", 0);
    s.push({ label: "P", typ: "stopp", wert: "", sig: { SDA: [0, 0, 1, 1], SCL: [0, 1, 1, 1] } });
    return { slots: s, signale: [["SDA", `SDA (${pinName(bb.sda)})`, bb.sda], ["SCL", `SCL (${pinName(bb.scl)})`, bb.scl]], v, a };
  }
  const v = byteAus(busEingabe.spi), m = byteAus(busEingabe.spiAntwort);
  s.push({ label: "", typ: "ruhe", wert: "", sig: { SS: [1, 1, 1, 0], SCK: [0, 0, 0, 0], MOSI: [1, 1, 1, 1], MISO: [1, 1, 1, 1] } });
  const mo = bitsVon(v, 8, true), mi = bitsVon(m, 8, true);
  for (let i = 0; i < 8; i++) s.push({ label: "b" + (7 - i), typ: "daten", wert: `${mo[i]}/${mi[i]}`,
    sig: { SS: [0, 0, 0, 0], SCK: [0, 0, 1, 1], MOSI: Array(4).fill(mo[i]), MISO: Array(4).fill(mi[i]) } });
  s.push({ label: "", typ: "ruhe", wert: "", sig: { SS: [0, 1, 1, 1], SCK: [0, 0, 0, 0], MOSI: [1, 1, 1, 1], MISO: [1, 1, 1, 1] } });
  return { slots: s, signale: [["SS", `SS (${pinName(bb.ss)})`, bb.ss], ["SCK", `SCK (${pinName(bb.sck)})`, bb.sck], ["MOSI", `MOSI (${pinName(bb.mosi)})`, bb.mosi], ["MISO", `MISO (${pinName(bb.miso)})`, bb.miso]], v, m };
}

const TYPFARBE = { start: "var(--akzent)", stopp: "var(--akzent)", adresse: "#38c6ff", rw: "var(--amber)", ack: "var(--green)", daten: "var(--text)", ruhe: "transparent" };
function diagrammSvg(daten) {
  const { slots, signale } = daten;
  const L = 78, W = 400, sw = (W - L - 6) / slots.length, hs = 34, top = 30;
  const H = top + signale.length * hs + 6;
  let o = `<svg class="diagramm" id="busSvg" viewBox="0 0 ${W} ${H}" font-family="JetBrains Mono, monospace">`;
  slots.forEach((sl, i) => {
    const x = L + i * sw;
    if (sl.typ !== "ruhe") o += `<rect x="${x + 0.5}" y="2" width="${sw - 1}" height="${H - 4}" rx="2" fill="${TYPFARBE[sl.typ]}" opacity=".08"/>`;
    o += `<text x="${x + sw / 2}" y="12" text-anchor="middle" font-size="${sl.label.length > 3 ? 6.5 : 8}" fill="${TYPFARBE[sl.typ] === "transparent" ? "var(--muted)" : TYPFARBE[sl.typ]}">${sl.label}</text>`;
    o += `<text x="${x + sw / 2}" y="23" text-anchor="middle" font-size="7.5" fill="var(--muted)">${sl.wert}</text>`;
  });
  signale.forEach(([k, name], j) => {
    const y0 = top + j * hs, yH = y0 + 5, yL = y0 + hs - 9;
    o += `<text x="4" y="${y0 + hs / 2}" font-size="8.5" fill="var(--text)">${name}</text>`;
    let d = "", vor = null;
    slots.forEach((sl, i) => sl.sig[k].forEach((l, q) => {
      const x = L + i * sw + q * sw / 4, y = l ? yH : yL;
      if (vor === null) d = `M ${x} ${y}`; else if (vor !== l) d += ` L ${x} ${l ? yL : yH} L ${x} ${y}`;
      d += ` L ${x + sw / 4} ${y}`; vor = l;
    }));
    o += `<path d="${d}" fill="none" stroke="${FAEHIGKEITEN[bus].farbe}" stroke-width="1.6" stroke-linejoin="round"/>`;
  });
  o += `<line id="cursor" x1="${L}" x2="${L}" y1="2" y2="${H - 2}" stroke="var(--akzent)" stroke-width="1.2" opacity="0"/>`;
  return o + `</svg>`;
}

function renderBus() {
  document.querySelectorAll("#busTabs button").forEach((b) => b.classList.toggle("an", b.dataset.bus === bus));
  const el = $("#busInhalt");
  if (!bus || !B) { el.innerHTML = `<div class="klein">Einen Bus wählen – die beteiligten Pins leuchten auf dem Board, das Signal lässt sich abspielen.</div>`; return; }
  const T = BUSSE[bus], bb = B.busse[bus], d = busSlots();
  let eingabe = "";
  if (bus === "uart") eingabe = `<label for="be1">Zeichen oder Byte senden (z. B. A, 0x55)</label><input id="be1" type="text" value="${busEingabe.uart}" maxlength="4">`;
  if (bus === "i2c") eingabe = `<div class="zeile" style="margin:0;flex-wrap:nowrap"><div style="flex:1"><label for="be2">Slave-Adresse (7 Bit)</label><input id="be2" type="text" value="${busEingabe.i2cAdr}" maxlength="4"></div>
    <div style="flex:1"><label for="be1">Datenbyte</label><input id="be1" type="text" value="${busEingabe.i2c}" maxlength="4"></div></div>`;
  if (bus === "spi") eingabe = `<div class="zeile" style="margin:0;flex-wrap:nowrap"><div style="flex:1"><label for="be1">Master sendet (MOSI)</label><input id="be1" type="text" value="${busEingabe.spi}" maxlength="4"></div>
    <div style="flex:1"><label for="be2">Slave antwortet (MISO)</label><input id="be2" type="text" value="${busEingabe.spiAntwort}" maxlength="4"></div></div>`;
  const zus = bus === "uart" ? `Byte ${hex2(d.v)} = 0b${bin8(d.v)} · gesendet wird LSB zuerst · 10 Bit je Zeichen → bei 9600 Baud ca. 1,04 ms`
    : bus === "i2c" ? `Adresse ${hex2(d.a)} + W → erstes Byte auf dem Bus ${hex2(d.a << 1)} · Daten ${hex2(d.v)} · MSB zuerst`
    : `Master → Slave ${hex2(d.v)}, gleichzeitig Slave → Master ${hex2(d.m)} · Modus 0, MSB zuerst · Wert über den Bits: MOSI/MISO`;
  const code = bus === "uart" ? T.code(bb.serial) : bus === "spi" ? T.code(bb.cs) : T.code();
  const hinweis = bus === "uart" ? B.uartHinweis : T.hinweis + (B.mcu.arch === "stm32" ? " Beim UNO Q arbeiten alle Busse mit 3,3 V." : "");
  el.innerHTML = `<h3 style="margin-top:0">${T.titel}</h3>
    <p class="bustext">${T.text}</p>
    <div class="klein" style="margin:.4rem 0">Auf dem ${B.name}: ${bb.pins.filter((k) => pinNachKey[k] && !pinNachKey[k].icsp).map((k) => `<b>${pinNachKey[k].id}</b> ${bb.rollen[k] || ""}`).join(" · ")}</div>
    ${eingabe}
    ${diagrammSvg(d)}
    <div class="klein" style="margin-top:.3rem">${zus}</div>
    <div class="zeile"><button id="abspielen" class="haupt">▶ Signal abspielen</button><span class="klein">Die Pins auf dem Board blinken im Takt mit.</span></div>
    <pre class="code">${hervor(code)}</pre>
    <div class="hinweis">${hinweis}</div>`;
  ["be1", "be2"].forEach((id) => {
    const inp = el.querySelector("#" + id); if (!inp) return;
    inp.addEventListener("change", () => {
      const k = id === "be1" ? bus : (bus === "i2c" ? "i2cAdr" : "spiAntwort");
      busEingabe[k] = inp.value || (id === "be1" ? "A" : "0x00");
      renderBus();
    });
  });
  el.querySelector("#abspielen").addEventListener("click", starteAbspielen);
}

function busWaehlen(b) {
  bus = bus === b ? null : b;
  abspielen = null; Object.keys(pegelBus).forEach((k) => delete pegelBus[k]);
  ledSetzen("TX", false); ledSetzen("RX", false);
  renderBus(); alleFarben(); verbindungenAufbauen(); etikettenAufbauen();
}
document.querySelectorAll("#busTabs button").forEach((b) => b.addEventListener("click", () => busWaehlen(b.dataset.bus)));

function starteAbspielen() {
  const d = busSlots();
  abspielen = { start: performance.now(), dauer: d.slots.length * 380, ...d };
}
function abspielSchritt(jetzt) {
  if (!abspielen) return;
  const { slots, signale, start, dauer } = abspielen;
  const t = (jetzt - start) / dauer;
  const svg = document.getElementById("busSvg");
  if (t >= 1) {
    abspielen = null; Object.keys(pegelBus).forEach((k) => delete pegelBus[k]);
    ledSetzen("TX", false); ledSetzen("RX", false);
    if (svg) svg.querySelector("#cursor").setAttribute("opacity", 0);
    alleFarben(); return;
  }
  const n = slots.length * 4, idx = Math.max(0, Math.min(n - 1, Math.floor(t * n)));
  const sl = slots[Math.floor(idx / 4)];
  signale.forEach(([k, , pins]) => pins.forEach((p) => { pegelBus[p] = sl.sig[k][idx % 4]; }));
  if (bus === "uart") ledSetzen("TX", sl.sig.TX[0] === 0);
  if (svg) {
    const L = 78, W = 400, x = L + Math.max(0, t) * (W - L - 6);
    const c = svg.querySelector("#cursor"); c.setAttribute("x1", x); c.setAttribute("x2", x); c.setAttribute("opacity", 1);
  }
  alleFarben();
}

// ---------------------------------------------------------------------------
// Filterleiste und Pinliste
// ---------------------------------------------------------------------------
function renderFilter() {
  $("#filter").innerHTML = Object.entries(FAEHIGKEITEN).map(([k, v]) =>
    `<button class="chip ${filter === k ? "an" : ""}" data-f="${k}" style="--c:${v.farbe}" title="${v.text}"><i></i>${v.name}</button>`).join("");
  document.querySelectorAll("#filter .chip").forEach((c) => c.addEventListener("click", () => {
    filter = filter === c.dataset.f ? null : c.dataset.f;
    renderFilter(); renderListe(); alleFarben();
  }));
}
function renderListe() {
  const el = $("#pinliste");
  el.innerHTML = B.pins.map((p) => `<button data-k="${p.key}" class="${p === gewaehlt ? "sel" : ""} ${filter && !p.f.includes(filter) ? "ab" : ""}"
    title="${p.alt}">${p.icsp ? icspName() + p.icsp : p.id}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => waehlen(pinNachKey[b.dataset.k])));
}

// ---------------------------------------------------------------------------
// Board wechseln
// ---------------------------------------------------------------------------
function boardLaden(id) {
  B = BOARDS.find((b) => b.id === id) || BOARDS[0];
  arch = ARCH[B.mcu.arch];
  try { localStorage.setItem("arduino-zwilling-board", B.id); } catch (e) { /* ohne Speicher */ }
  if (location.hash !== "#" + B.id) history.replaceState(null, "", "#" + B.id);
  document.querySelectorAll("#boardWahl button").forEach((b) => b.classList.toggle("an", b.dataset.board === B.id));
  document.title = `${B.titel} – Digitaler Zwilling`;
  $("#brandName").textContent = B.titel.replace("Arduino ", "").replace(" Rev3", "");
  // alte Szene leeren
  szene.remove(boardGruppe);
  boardGruppe.traverse((o) => {
    if (o.geometry && o.geometry !== EINHEIT) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    ms.forEach((m) => { if (m && m.map) m.map.dispose(); });
  });
  boardGruppe = new THREE.Group(); szene.add(boardGruppe);
  bauteile.length = 0; pickbar.length = 0;
  Object.keys(leds).forEach((k) => delete leds[k]); Object.keys(ledLicht).forEach((k) => delete ledLicht[k]);
  zustand = {}; aussen = {}; filter = null; bus = null; abspielen = null; hoverPin = null;
  pinNachKey = Object.fromEntries(B.pins.map((p) => [p.key, p]));
  platineBauen();
  B.parts.forEach(teilBauen);
  pinsBauen();
  ledSetzen("ON", true, 0x35ff6a);
  ["L", "TX", "RX"].forEach((r) => ledSetzen(r, false, 0xffc531));
  // Kamera einpassen
  const f = Math.max(B.w, B.h * 1.3) * S * Math.max(1, 1.45 / Math.max(0.3, kamera.aspect));
  kamera.position.set(0.09 * f, 1.25 * f, 1.22 * f);
  steuerung.target.set(0, 0, 0.03 * f); steuerung.update();
  $("#ansichtBtn").textContent = "↻ Unterseite";
  renderBoard(); renderFilter(); renderBus();
  waehlen(pinNachKey[B.leds.ledPin] || B.pins.find((p) => p.id === "D13") || B.pins.find((p) => p.typ === "io"));
}
document.querySelectorAll("#boardWahl button").forEach((b) => b.addEventListener("click", () => boardLaden(b.dataset.board)));
window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (BOARDS.some((b) => b.id === id) && id !== B.id) boardLaden(id); });

// Ansicht Oberseite/Unterseite
$("#ansichtBtn").addEventListener("click", () => {
  const v = kamera.position.clone().sub(steuerung.target);
  v.y = -v.y; kamera.position.copy(steuerung.target.clone().add(v));
  $("#ansichtBtn").textContent = kamera.position.y < 0 ? "↻ Oberseite" : "↻ Unterseite";
});

// ---------------------------------------------------------------------------
// Größe und Schleife
// ---------------------------------------------------------------------------
function groesse() {
  const w = szeneEl.clientWidth, h = szeneEl.clientHeight;
  renderer.setSize(w, h, false); kamera.aspect = w / h; kamera.updateProjectionMatrix();
}
new ResizeObserver(groesse).observe(szeneEl);
groesse();

const uhr = new THREE.Clock();
function schleife(jetzt) {
  requestAnimationFrame(schleife);
  uhr.getDelta(); const t = uhr.elapsedTime;
  steuerung.update();
  abspielSchritt(jetzt);
  if (gewaehlt && gewaehlt.oben) {
    saeule.visible = kamera.position.y > 0;
    saeule.position.copy(gewaehlt.oben).add(new THREE.Vector3(0, 0.62, 0));
    saeuleMat.opacity = 0.35 + 0.2 * Math.sin(t * 3);
    padMarker.material.opacity = 0.6 + 0.4 * Math.sin(t * 4);
  }
  gitter.visible = kamera.position.y > 0;
  renderer.render(szene, kamera);
  etikettenSetzen();
}

let start = location.hash.slice(1);
if (!BOARDS.some((b) => b.id === start)) { try { start = localStorage.getItem("arduino-zwilling-board"); } catch (e) { start = null; } }
boardLaden(start || "uno");
requestAnimationFrame(schleife);
window.__zw = { waehlen, busWaehlen, boardLaden, get pinNachKey() { return pinNachKey; }, get B() { return B; } };
