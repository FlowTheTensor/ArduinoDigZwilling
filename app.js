// =============================================================================
// app.js – Arduino Uno als digitaler Zwilling: 3D-Board, Pin-Steckbrief,
// Port-Register zum Anklicken und Bussysteme mit abspielbaren Signalen.
// =============================================================================
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { PINS, PORTS, FAEHIGKEITEN, CHIP, BUSSE } from "./pins.js";

const $ = (s) => document.querySelector(s);
const S = 0.1;                                   // 1 mm = 0.1 Szeneneinheiten
const BREITE = 68.6, TIEFE = 53.3;
const welt = (x, y, h = 0) => new THREE.Vector3((x - BREITE / 2) * S, h * S, -(y - TIEFE / 2) * S);
const istDunkel = () => (window.farbschema ? window.farbschema.istDunkel() : true);
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const pinNachKey = Object.fromEntries(PINS.map((p) => [p.key, p]));

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
const reg = { B: { ddr: 0, port: 0 }, C: { ddr: 0, port: 0 }, D: { ddr: 0, port: 0 } };
const aussen = {};                     // Pegel, der von außen am Eingang anliegt: "D5" -> 0 / 1
let gewaehlt = pinNachKey.D13;
let filter = null;
let bus = null;
let abspielen = null;                  // { start, dauer, slots, signale }
const pegelBus = {};                   // key -> 0/1 während des Abspielens
const intDemo = { modus: "FALLING", zaehler: 0 };
let pwmWert = 128, adcVolt = 2.5;

function pegel(port, bit) {
  const r = reg[port];
  if (r.ddr >> bit & 1) return r.port >> bit & 1;
  const a = aussen[port + bit];
  if (a !== undefined) return a;
  return (r.port >> bit & 1) ? 1 : null;           // Pull-up oder schwebend
}
const istAusgang = (p) => p.port && (reg[p.port].ddr >> p.bit & 1);

// ---------------------------------------------------------------------------
// Renderer, Kamera, Licht
// ---------------------------------------------------------------------------
const szeneEl = $("#szene");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
szeneEl.prepend(renderer.domElement);
const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(38, 1, 0.05, 200);
kamera.position.set(0.6, 8.6, 8.4);
const steuerung = new OrbitControls(kamera, renderer.domElement);
steuerung.target.set(0.3, 0, 0.2);
steuerung.enableDamping = true;
steuerung.minDistance = 2.5; steuerung.maxDistance = 25;
steuerung.maxPolarAngle = Math.PI * 0.49;
szene.add(new THREE.HemisphereLight(0xffffff, 0x6a7380, 1.5));
const sonne = new THREE.DirectionalLight(0xffffff, 1.9);
sonne.position.set(-4, 9, 6);
szene.add(sonne);
const gegen = new THREE.DirectionalLight(0xb8d0ff, 0.5);
gegen.position.set(5, 3, -6);
szene.add(gegen);

let gitter;
function gitterFaerben() {
  if (gitter) szene.remove(gitter);
  gitter = istDunkel() ? new THREE.GridHelper(16, 32, 0x6b1520, 0x1f2b38) : new THREE.GridHelper(16, 32, 0xf3cdd4, 0xd3dde6);
  gitter.position.y = -0.9;
  szene.add(gitter);
}
gitterFaerben();
document.addEventListener("farbschemawechsel", () => { gitterFaerben(); alleFarben(); renderBus(); });

// ---------------------------------------------------------------------------
// Platine mit Aufdruck
// ---------------------------------------------------------------------------
const PPM = 30;                                  // Pixel pro mm auf der Textur
function platinenTextur() {
  const c = document.createElement("canvas");
  c.width = Math.round(BREITE * PPM); c.height = Math.round(TIEFE * PPM);
  const g = c.getContext("2d");
  const X = (x) => x * PPM, Y = (y) => (TIEFE - y) * PPM;
  const verlauf = g.createLinearGradient(0, 0, c.width, c.height);
  verlauf.addColorStop(0, "#0f7e8f"); verlauf.addColorStop(1, "#0a6473");
  g.fillStyle = verlauf; g.fillRect(0, 0, c.width, c.height);
  // Leiterbahnen: jeder Pin zu seinem Beinchen am ATmega328P
  g.strokeStyle = "rgba(120, 230, 235, .22)"; g.lineWidth = 0.5 * PPM; g.lineCap = "round"; g.lineJoin = "round";
  PINS.filter((p) => p.chip).forEach((p) => {
    const z = chipBein(p.chip);
    const yMitte = p.y > 30 ? 30 + (p.x % 7) * 0.9 : 7 + (p.x % 5) * 0.6;
    g.beginPath(); g.moveTo(X(p.x), Y(p.y)); g.lineTo(X(p.x), Y(yMitte)); g.lineTo(X(z.x), Y(yMitte)); g.lineTo(X(z.x), Y(z.y)); g.stroke();
  });
  // Masseflächen-Andeutung
  g.fillStyle = "rgba(255,255,255,.035)";
  for (let i = 0; i < 60; i++) g.fillRect(X(2 + (i * 7.3) % 64), Y(15 + (i * 3.7) % 20), 1.2 * PPM, 0.4 * PPM);
  // Befestigungslöcher
  [[14.0, 2.5], [15.3, 50.7], [66.1, 7.6], [66.1, 35.5]].forEach(([x, y]) => {
    g.fillStyle = "#c9a45a"; g.beginPath(); g.arc(X(x), Y(y), 2.6 * PPM, 0, 7); g.fill();
    g.fillStyle = "#05080a"; g.beginPath(); g.arc(X(x), Y(y), 1.6 * PPM, 0, 7); g.fill();
  });
  // Aufdruck
  g.fillStyle = "#f2f6f7"; g.strokeStyle = "#f2f6f7"; g.textAlign = "center"; g.textBaseline = "middle";
  const text = (t, x, y, mm, rot = 0, gew = 700) => {
    g.save(); g.translate(X(x), Y(y)); g.rotate(rot); g.font = `${gew} ${mm * PPM}px "JetBrains Mono", Consolas, monospace`;
    g.fillText(t, 0, 0); g.restore();
  };
  PINS.filter((p) => !p.icsp).forEach((p) => {
    const pwm = p.f.includes("pwm") ? "~" : "";
    const name = p.id.startsWith("D") && p.id.length <= 3 ? pwm + p.id.slice(1) : p.id;
    if (p.y > 30) { g.textAlign = "right"; text(name, p.x, p.y - 2.4, 1.35, -Math.PI / 2); }
    else { g.textAlign = "left"; text(name === "NC" ? "" : name, p.x, p.y + 2.4, 1.35, -Math.PI / 2); }
  });
  g.textAlign = "center";
  text("DIGITAL (PWM ~)", 47, 41.2, 1.7);
  g.lineWidth = 0.25 * PPM;
  g.beginPath(); g.moveTo(X(28), Y(42.8)); g.lineTo(X(66), Y(42.8)); g.stroke();
  text("POWER", 36.8, 11.6, 1.7); text("ANALOG IN", 57.2, 11.6, 1.7);
  g.beginPath(); g.moveTo(X(29), Y(10.2)); g.lineTo(X(46), Y(10.2)); g.moveTo(X(49.5), Y(10.2)); g.lineTo(X(65), Y(10.2)); g.stroke();
  text("UNO", 40, 34.2, 4.6, 0, 800);
  text("R3 · DIGITALER ZWILLING", 40, 30.8, 1.3, 0, 600);
  text("ICSP", 65.2, 32, 1.3); text("1", 62.2, 29.2, 1.2);
  text("L", 31.2, 45.4, 1.3); text("TX", 31.6, 41.8, 1.2); text("RX", 31.6, 39.6, 1.2); text("ON", 61.4, 36.0, 1.3);
  text("RESET", 5.5, 44.0, 1.3);
  text("16 MHz", 15.5, 24.4, 1.1, 0, 600);
  text("POWER 7–12 V", 6.5, 14.2, 1.15, 0, 600);
  text("USB", 4, 30.2, 1.2, 0, 600);
  text("ICSP", 13.3, 41.4, 1.1, 0, 600);
  // Rahmen um die Leisten
  g.lineWidth = 0.2 * PPM;
  [[17.4, 43.1, 49.4], [44.3, 64.9, 49.4], [26.5, 47.1, 1.1], [49.4, 64.9, 1.1]].forEach(([a, b, y]) => g.strokeRect(X(a), Y(y + 2.85), (b - a) * PPM, 2.85 * PPM));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// Beinchen des DIP-28 (Kerbe rechts, Pin 1 oben rechts)
const CHIP_X1 = 59.0, CHIP_YM = 18.6;
function chipBein(n) {
  if (n <= 14) return { x: CHIP_X1 - (n - 1) * 2.54, y: CHIP_YM + 3.81 };
  return { x: CHIP_X1 - 13 * 2.54 + (n - 15) * 2.54, y: CHIP_YM - 3.81 };
}

const mat = (farbe, o = {}) => new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.6, metalness: 0.1, ...o });
const METALL = mat(0xc8ccd2, { metalness: 0.85, roughness: 0.3 });
const SCHWARZ = mat(0x15171a, { roughness: 0.75 });
const GOLD = mat(0xd9b35a, { metalness: 0.9, roughness: 0.3 });
function quader(x1, x2, y1, y2, h1, h2, m) {
  const k = new THREE.Mesh(new THREE.BoxGeometry((x2 - x1) * S, (h2 - h1) * S, (y2 - y1) * S), m);
  k.position.copy(welt((x1 + x2) / 2, (y1 + y2) / 2, (h1 + h2) / 2));
  szene.add(k); return k;
}
// Bauteile, zu denen beim Überfahren mit der Maus eine Info erscheint
const bauteile = [];
function bauteil(teile, titel, text) {
  (Array.isArray(teile) ? teile : [teile]).forEach((t) => { t.userData.bauteil = { titel, text }; bauteile.push(t); });
}
const INFO = {
  usb: ["USB-B-Buchse", "Stromversorgung (5 V) und Datenverbindung zum PC. Darüber wird das Programm hochgeladen und der serielle Monitor betrieben."],
  hohl: ["Hohlbuchse (Netzteil)", "Externe Versorgung mit 7 … 12 V Gleichspannung, Pluspol innen. Der Spannungsregler macht daraus 5 V."],
  elko: ["Elektrolytkondensator (47 µF)", "Glättet die Versorgungsspannung vor und hinter dem Spannungsregler und puffert kurze Stromspitzen."],
  regler: ["Spannungsregler 5 V (NCP1117)", "Linearregler: macht aus der Spannung der Hohlbuchse stabile 5 V. Überschüssige Spannung wird zu Wärme – bei 12 V und viel Last wird er heiß."],
  regler33: ["Spannungsregler 3,3 V (LP2985)", "Erzeugt die 3,3 V am Pin 3V3, höchstens 50 mA."],
  quarz: ["Schwingquarz 16 MHz", "Taktgeber für den USB-Seriell-Wandler ATmega16U2. USB braucht einen sehr genauen Takt."],
  wandler: ["USB-Seriell-Wandler (ATmega16U2)", "Eigener kleiner Mikrocontroller: übersetzt USB vom PC in die serielle Schnittstelle (UART) an D0/D1 des ATmega328P."],
  resonator: ["Keramikresonator 16 MHz", "Taktgeber des ATmega328P: 16 Millionen Takte pro Sekunde. Etwas ungenauer als ein Quarz, aber günstig und klein."],
  reset: ["Reset-Taster", "Startet das Programm neu, indem er den RESET-Pin des ATmega328P kurz auf GND zieht. Das Programm bleibt gespeichert."],
  icsp2: ["ICSP-Stecker des ATmega16U2", "Zum Programmieren des USB-Seriell-Wandlers – im Unterricht praktisch nie gebraucht."],
  icsp: ["ICSP-Stecker des ATmega328P", "In-Circuit Serial Programming: Programmieren über SPI ohne Bootloader, z. B. mit einem zweiten Arduino als Programmer."],
  L: ["LED „L“", "Hängt an D13 (über einen Verstärker). Leuchtet, wenn D13 als Ausgang HIGH ist – die Blink-LED."],
  TX: ["LED „TX“", "Blinkt, wenn Daten vom Arduino zum PC gesendet werden (Serial.print, Hochladen)."],
  RX: ["LED „RX“", "Blinkt, wenn Daten vom PC beim Arduino ankommen."],
  ON: ["LED „ON“", "Betriebsanzeige: leuchtet, sobald das Board mit 5 V versorgt ist."],
  sockel: ["IC-Sockel", "Hält den ATmega328P. So kann der Chip bei einem Defekt einfach getauscht oder in eine eigene Schaltung gesetzt werden."],
  chip: ["Mikrocontroller ATmega328P", "Das Herz des Uno: 8-Bit-AVR, 16 MHz, 32 KB Flash für das Programm, 2 KB SRAM, 1 KB EEPROM. Hier läuft dein Sketch."],
  bein: ["Anschlussbeinchen des ATmega328P", "28 Beinchen (DIP-28). Den Weg vom Arduino-Pin zum Beinchen zeigt die leuchtende Linie, wenn ein Pin gewählt ist."],
  leiste: ["Buchsenleiste", "Steckplätze für Jumperkabel und Shields. Die Löcher anklicken, um die Pins zu erkunden."],
  sicherung: ["Rückstellende Sicherung (500 mA)", "Polyfuse: schützt den USB-Anschluss des PCs vor Kurzschluss und Überlast. Kühlt sie ab, leitet sie wieder."],
  diode: ["Verpolschutzdiode (M7)", "Lässt Strom von der Hohlbuchse nur in die richtige Richtung durch – schützt bei falsch gepoltem Netzteil."],
  opv: ["Operationsverstärker (LMV358)", "Schaltet automatisch zwischen USB- und Netzteil-Versorgung um und treibt die LED „L“, damit D13 kaum belastet wird."],
};

const platine = new THREE.Mesh(new THREE.BoxGeometry(BREITE * S, 1.6 * S, TIEFE * S), [
  mat(0x0a5562), mat(0x0a5562), mat(0x0f7e8f, { map: platinenTextur(), roughness: 0.55 }), mat(0x07343c), mat(0x0a5562), mat(0x0a5562),
]);
platine.position.y = -0.8 * S;
szene.add(platine);

// USB-B-Buchse, Hohlbuchse, Bauteile
bauteil([quader(-6.35, 9.9, 31.5, 43.5, 0, 10.9, METALL), quader(-6.45, -5.0, 34.0, 41.0, 2.5, 8.4, SCHWARZ)], ...INFO.usb);
bauteil(quader(-1.9, 12.4, 3.3, 12.2, 0, 10.9, SCHWARZ), ...INFO.hohl);
{ const r = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 24), mat(0x050505)); r.rotation.z = Math.PI / 2;
  r.position.copy(welt(-1.95, 7.75, 6.3)); szene.add(r); bauteil(r, ...INFO.hohl);
  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 16), METALL); st.rotation.z = Math.PI / 2;
  st.position.copy(welt(-2.0, 7.75, 6.3)); szene.add(st); }
[[17.5, 6.5], [23.0, 6.5]].forEach(([x, y]) => {            // Elkos
  const e = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.62, 28), mat(0x23262b, { roughness: 0.5 }));
  e.position.copy(welt(x, y, 3.1)); szene.add(e);
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 28), METALL); d.position.copy(welt(x, y, 6.25)); szene.add(d); bauteil([e, d], ...INFO.elko);
});
bauteil([quader(8.5, 15.0, 15.5, 20.5, 0, 1.8, SCHWARZ), quader(9.5, 14.0, 20.5, 22.4, 0, 0.4, METALL)], ...INFO.regler);
bauteil(quader(47.0, 49.6, 7.4, 9.0, 0, 1.0, SCHWARZ), ...INFO.regler33);
bauteil(quader(15.5, 19.8, 12.6, 14.4, 0, 1.6, SCHWARZ), ...INFO.diode);
bauteil(quader(11.0, 14.6, 44.0, 45.8, 0, 1.2, mat(0x2f8f3a)), ...INFO.sicherung);
bauteil(quader(20.0, 23.2, 40.2, 42.6, 0, 1.1, SCHWARZ), ...INFO.opv);
bauteil(quader(11.0, 20.5, 26.2, 30.6, 0, 3.6, METALL), ...INFO.quarz);                                                  // Quarz 16 MHz
bauteil(quader(16.5, 23.0, 33.0, 39.0, 0, 1.0, SCHWARZ), ...INFO.wandler);                                                  // ATmega16U2
bauteil(quader(22.0, 25.5, 25.6, 27.2, 0, 1.2, mat(0x2a6fdb)), ...INFO.resonator);                                            // Resonator
bauteil(quader(2.6, 8.6, 45.8, 51.8, 0, 3.4, METALL), ...INFO.reset);                                                  // Reset-Taster
{ const k = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24), mat(0xc62c3b)); k.position.copy(welt(5.6, 48.8, 4.0)); szene.add(k); bauteil(k, ...INFO.reset); }
const ICSP2 = ["MISO", "5 V", "SCK", "MOSI", "RESET", "GND"];                                       // ICSP des 16U2
for (let i = 0; i < 6; i++) {
  const x = 12.0 + (i % 2) * 2.54, y = 38.6 - Math.floor(i / 2) * 2.54;
  bauteil(quader(x - 1.27, x + 1.27, y - 1.27, y + 1.27, 0, 1.2, SCHWARZ), ...INFO.icsp2);
  bauteil(quader(x - 0.32, x + 0.32, y - 0.32, y + 0.32, 1.2, 3.6, GOLD), `${INFO.icsp2[0]} · Pin ${i + 1}: ${ICSP2[i]}`,
    `Gehört zum USB-Seriell-Wandler ATmega16U2, nicht zum ATmega328P – mit den Arduino-Pins ist er nicht verbunden. ${INFO.icsp2[1]}`);
}

// LEDs
const leds = {};
[["L", 28.6, 45.4, 0xffc531], ["TX", 28.6, 41.8, 0xffc531], ["RX", 28.6, 39.6, 0xffc531], ["ON", 58.8, 36.0, 0x35ff6a]].forEach(([n, x, y, f]) => {
  const m = mat(0x8f8f86, { emissive: f, emissiveIntensity: 0, roughness: 0.3 });
  bauteil(quader(x - 0.9, x + 0.9, y - 0.5, y + 0.5, 0, 0.7, m), ...INFO[n]);
  const licht = new THREE.PointLight(f, 0, 0.9); licht.position.copy(welt(x, y, 2)); szene.add(licht);
  leds[n] = { m, licht };
});
const ledSetzen = (n, an) => { leds[n].m.emissiveIntensity = an ? 2.4 : 0; leds[n].licht.intensity = an ? 0.6 : 0; };
ledSetzen("ON", true);

// ATmega328P im Sockel
const beine = {};
bauteil(quader(24.0, 61.2, CHIP_YM - 5.0, CHIP_YM + 5.0, 0, 3.0, mat(0x24272c)), ...INFO.sockel);
{
  const c = document.createElement("canvas"); c.width = 1024; c.height = 208;
  const g = c.getContext("2d");
  g.fillStyle = "#1b1d20"; g.fillRect(0, 0, 1024, 208);
  g.fillStyle = "#c9ccd1"; g.font = '700 54px "JetBrains Mono", Consolas, monospace'; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("ATMEGA328P-PU", 470, 82); g.font = '400 30px "JetBrains Mono", Consolas, monospace'; g.fillText("AVR · 32 KB Flash · 2 KB SRAM", 470, 146);
  g.fillStyle = "#0b0c0e"; g.beginPath(); g.arc(1024, 104, 34, 0, 7); g.fill();
  g.beginPath(); g.arc(975, 40, 11, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const korpus = new THREE.Mesh(new THREE.BoxGeometry(35.6 * S, 3.3 * S, 7.0 * S),
    [SCHWARZ, SCHWARZ, mat(0x1b1d20, { map: t, roughness: 0.7 }), SCHWARZ, SCHWARZ, SCHWARZ]);
  korpus.position.copy(welt(CHIP_X1 - 6.5 * 2.54, CHIP_YM, 3.0 + 0.6 + 1.65)); szene.add(korpus); bauteil(korpus, ...INFO.chip);
}
for (let n = 1; n <= 28; n++) {
  const z = chipBein(n), oben = z.y > CHIP_YM;
  const m = METALL.clone(); m.emissive = new THREE.Color(0x000000);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.5 * S, 0.3 * S, 1.6 * S), m);
  b.position.copy(welt(z.x, z.y + (oben ? -0.8 : 0.8), 4.6)); szene.add(b);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.5 * S, 1.8 * S, 0.3 * S), m);
  b2.position.copy(welt(z.x, z.y, 3.8)); szene.add(b2);
  bauteil([b, b2], INFO.bein[0] + " · Pin " + n, CHIP[n] + ". " + INFO.bein[1]);
  const zuPin = PINS.find((p) => p.chip === n && p.typ === "io" && !p.icsp && p.arduino !== undefined && !p.kopie)
    || PINS.find((p) => p.chip === n && !p.icsp);
  if (zuPin) b.userData.pinKey = b2.userData.pinKey = zuPin.key;
  beine[n] = { m, pos: welt(z.x, z.y, 4.8) };
}

// Buchsenleisten mit anklickbaren Löchern, ICSP-Stecker mit Stiften
const pickbar = [];
const HOEHE_LEISTE = 2.4;                      // bewusst flach, damit nichts verdeckt wird (echt: 8,5 mm)
function leiste(x1, x2, y) { bauteil(quader(x1 - 1.27, x2 + 1.27, y - 1.27, y + 1.27, 0, HOEHE_LEISTE, SCHWARZ), ...INFO.leiste); }
leiste(18.80, 41.66, 50.8); leiste(45.72, 63.50, 50.8); leiste(27.94, 45.72, 2.54); leiste(50.80, 63.50, 2.54);
bauteil(quader(62.6, 67.7, 22.8, 30.5, 0, 1.2, SCHWARZ), ...INFO.icsp);
PINS.forEach((p) => {
  const m = new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0x000000, roughness: 0.5 });
  let mesh;
  if (p.icsp) {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(0.64 * S, 2.4 * S, 0.64 * S), m);
    mesh.position.copy(welt(p.x, p.y, 2.4));
    p.oben = welt(p.x, p.y, 3.7);
    m.metalness = 0.8; m.roughness = 0.3;
  } else {
    mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, 0.3 * S, 1.5 * S), m);
    mesh.position.copy(welt(p.x, p.y, HOEHE_LEISTE + 0.05));
    p.oben = welt(p.x, p.y, HOEHE_LEISTE + 0.3);
  }
  mesh.userData.pin = p;
  szene.add(mesh); pickbar.push(mesh);
  p.mesh = mesh; p.mat = m;
});

// Leuchtsäule über dem gewählten Pin
const saeuleMat = new THREE.MeshBasicMaterial({ color: 0xff3448, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
const saeule = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.09, 1.2, 20, 1, true), saeuleMat);
szene.add(saeule);

// Verbindungslinien Pin → Beinchen am Chip
const verbindungen = [];
function verbindungenLeeren() {
  verbindungen.forEach((v) => szene.remove(v.linie));
  verbindungen.length = 0;
}
function verbindung(p, farbe) {
  if (!p.chip) return;
  const a = p.oben.clone(), b = beine[p.chip].pos.clone();
  const mitte = a.clone().add(b).multiplyScalar(0.5); mitte.y += 1.1 + a.distanceTo(b) * 0.25;
  const kurve = new THREE.QuadraticBezierCurve3(a, mitte, b);
  const linie = new THREE.Line(new THREE.BufferGeometry().setFromPoints(kurve.getPoints(48)),
    new THREE.LineBasicMaterial({ color: farbe, transparent: true, opacity: 0.85 }));
  szene.add(linie);
  verbindungen.push({ linie, p });
}

// ---------------------------------------------------------------------------
// Farben der Pins
// ---------------------------------------------------------------------------
const C = (h) => new THREE.Color(h);
function alleFarben() {
  const akzent = C(css("--akzent") || "#ff3448");
  saeuleMat.color.copy(akzent);
  PINS.forEach((p) => {
    const m = p.mat;
    let farbe = p.icsp ? C(0xd9b35a) : C(0x2a2e33), leucht = C(0x000000), stark = 0;
    if (p.typ === "power" && !p.icsp) farbe = C(0x3a3f46);
    const lv = p.port ? pegel(p.port, p.bit) : null;
    if (p.port && istAusgang(p) && lv === 1) { leucht = C(0x3dff9a); stark = 0.9; }
    if (filter) {
      if (p.f.includes(filter)) { leucht = C(FAEHIGKEITEN[filter].farbe); stark = 1.2; farbe = C(FAEHIGKEITEN[filter].farbe); }
      else { farbe = C(0x15171a); stark = 0; }
    }
    if (bus && BUSSE[bus].pins.includes(p.key)) {
      const f = C(FAEHIGKEITEN[bus].farbe);
      farbe = f.clone(); leucht = f; stark = 1.1;
      if (abspielen) {                     // beim Abspielen: HIGH hell leuchtend, LOW fast schwarz
        if (pegelBus[p.key]) { farbe = C(0xffffff); stark = 3.0; }
        else { farbe = C(0x101215); leucht = f; stark = 0.08; }
      }
    }
    if (p === gewaehlt) { farbe = akzent.clone(); leucht = akzent; stark = 1.6; }
    if (p === hoverPin && p !== gewaehlt) stark = Math.max(stark, 0.6), leucht = leucht.getHex() ? leucht : C(0x8193a6);
    m.color.copy(farbe); m.emissive.copy(leucht); m.emissiveIntensity = stark;
  });
  for (let n = 1; n <= 28; n++) { beine[n].m.emissive.set(0x000000); }
  if (gewaehlt.chip) { beine[gewaehlt.chip].m.emissive.copy(akzent); beine[gewaehlt.chip].m.emissiveIntensity = 1.2; }
  if (bus) BUSSE[bus].pins.forEach((k) => { const p = pinNachKey[k]; if (p.chip && p !== gewaehlt) { beine[p.chip].m.emissive.set(FAEHIGKEITEN[bus].farbe); beine[p.chip].m.emissiveIntensity = 1; } });
  const l13 = pegel("B", 5);
  ledSetzen("L", (reg.B.ddr >> 5 & 1) && l13 === 1);
}

function verbindungenAufbauen() {
  verbindungenLeeren();
  if (bus) BUSSE[bus].pins.forEach((k) => { const p = pinNachKey[k]; if (!p.icsp) verbindung(p, FAEHIGKEITEN[bus].farbe); });
  if (gewaehlt.chip) verbindung(gewaehlt, css("--akzent") || "#ff3448");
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
    const b = BUSSE[bus];
    b.pins.filter((k) => !pinNachKey[k].icsp).forEach((k, i) => { const p = pinNachKey[k]; if (p !== gewaehlt) neu(`${p.id}: ${b.rollen[k] || ""}`, p.oben.clone().add(new THREE.Vector3(0, 0.1 + (i % 2) * 0.5, 0)), "rolle", FAEHIGKEITEN[bus].farbe); });
  }
  neu(gewaehlt.icsp ? `ICSP ${gewaehlt.icsp} · ${gewaehlt.id}` : gewaehlt.id, gewaehlt.oben.clone().add(new THREE.Vector3(0, 1.3, 0)));
  if (gewaehlt.chip) neu(`IC-Pin ${gewaehlt.chip} · ${CHIP[gewaehlt.chip]}`, beine[gewaehlt.chip].pos.clone(), "chipbein");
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
// Maus: Pins anklicken und Hover
// ---------------------------------------------------------------------------
const strahl = new THREE.Raycaster(), maus = new THREE.Vector2();
let hoverPin = null, druck = null;
function treffer(e) {
  const r = renderer.domElement.getBoundingClientRect();
  maus.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  strahl.setFromCamera(maus, kamera);
  const t = strahl.intersectObjects(pickbar)[0];
  if (t) return t.object.userData.pin;
  // Nähe statt exakter Treffer – die Löcher sind klein
  let best = null, bestD = 0.012;
  PINS.forEach((p) => {
    const v = p.oben.clone().project(kamera);
    const d = (v.x - maus.x) ** 2 + (v.y - maus.y) ** 2;
    if (d < bestD * (r.width > 900 ? 0.25 : 0.6)) { bestD = d; best = p; }
  });
  return best;
}
const tooltip = $("#tooltip");
renderer.domElement.addEventListener("pointermove", (e) => {
  const p = treffer(e);
  if (p !== hoverPin) { hoverPin = p; alleFarben(); }
  renderer.domElement.style.cursor = p ? "pointer" : "";
  const bt = p ? null : (strahl.intersectObjects(bauteile)[0] || {}).object;
  if (!p) renderer.domElement.style.cursor = "";
  if (p || bt) {
    const r = szeneEl.getBoundingClientRect();
    tooltip.hidden = false;
    tooltip.classList.toggle("bauteil", !p);
    tooltip.innerHTML = p ? `<b>${p.icsp ? "ICSP " + p.icsp + " · " : ""}${p.id}</b> ${p.alt}`
      : `<b>${bt.userData.bauteil.titel}</b><span>${bt.userData.bauteil.text}</span>`;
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
  if (!bt) return;
  if (bt.userData.pinKey) { waehlen(pinNachKey[bt.userData.pinKey]); return; }
  bauteilZeigen(bt.userData.bauteil);
});
function bauteilZeigen(b) {
  $("#feldBauteil").hidden = false;
  $("#bauteilInfo").innerHTML = `<div class="pinkopf"><span class="pinname" style="font-size:20px">${b.titel}</span></div>
    <p class="infotext">${b.text}</p>`;
  $("#sysline").textContent = `> BAUTEIL: ${b.titel}`;
  document.querySelector("aside").scrollTo({ top: 0, behavior: "smooth" });
}

// ---------------------------------------------------------------------------
// Bedienfeld: Pin-Steckbrief
// ---------------------------------------------------------------------------
const hervor = (code) => code.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/(\/\/.*)$/gm, '<span class="k">$1</span>')
  .replace(/\b(0x[0-9A-Fa-f]+|0b[01]+)\b/g, '<span class="n">$1</span>');

function waehlen(p) {
  gewaehlt = p;
  $("#feldBauteil").hidden = true;
  $("#sysline").textContent = `> PIN: ${p.icsp ? "ICSP " + p.icsp + " · " : ""}${p.id} · ${p.alt}`;
  renderPin(); renderRegister(); renderTesten(); renderListe();
  alleFarben(); verbindungenAufbauen(); etikettenAufbauen();
}

function renderPin() {
  const p = gewaehlt;
  const pc = p.port && p.bit !== undefined && p.id !== "RESET" ? (p.port === "B" ? p.bit : p.port === "C" ? 8 + p.bit : 16 + p.bit) : null;
  const msk = { B: ["PCMSK0", "PCIE0"], C: ["PCMSK1", "PCIE1"], D: ["PCMSK2", "PCIE2"] }[p.port] || [];
  const faehig = Object.entries(FAEHIGKEITEN).filter(([k]) => k !== "power")
    .map(([k, v]) => {
      let ja = p.f.includes(k);
      if (k === "int" && !ja && pc !== null) ja = false;
      return `<span class="${ja ? "ja" : ""}" style="--c:${v.farbe}" title="${v.text}">${v.name}</span>`;
    }).join("");
  const zeilen = [];
  if (p.arduino !== undefined) zeilen.push(["Arduino-Nummer", p.arduino + (p.adc !== undefined ? ` (A${p.adc})` : "")]);
  if (p.port) zeilen.push(["Port · Bit", `P${p.port}${p.bit}  (Port ${p.port}, Bit ${p.bit})`]);
  if (p.chip) zeilen.push(["IC-Pin ATmega328P", `${p.chip} · ${CHIP[p.chip]}`]);
  if (p.adc !== undefined || (p.f.includes("analog") && p.port === "C")) zeilen.push(["ADC-Kanal", `ADC${p.bit} · 10 Bit · 0 … 1023`]);
  if (p.timer) zeilen.push(["PWM", `${p.timer} · ca. ${p.hz} Hz`]);
  if (p.irq) zeilen.push(["Ext. Interrupt", p.irq]);
  if (pc !== null) zeilen.push(["Pin-Change-Int.", `PCINT${pc} · ${msk[0]} Bit ${p.bit} · ${msk[1]}`]);
  if (p.kopie) zeilen.push(["Gleicher Anschluss", p.kopie]);
  if (p.typ === "io" && !p.icsp) zeilen.push(["Belastbarkeit", "max. 20 mA empfohlen (40 mA absolut)"]);
  $("#pinInfo").innerHTML = `
    <div class="pinkopf"><span class="pinname">${p.icsp ? "ICSP " + p.icsp : p.id}</span><span class="pinalt">${p.alt}</span></div>
    ${p.typ === "io" ? `<div class="faehig">${faehig}</div>` : `<div class="faehig"><span class="ja" style="--c:${FAEHIGKEITEN.power.farbe};grid-column:1/5">Versorgung · nicht programmierbar</span></div>`}
    <dl class="daten">${zeilen.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    <p class="infotext">${p.info}</p>`;
}

// ---------------------------------------------------------------------------
// Bedienfeld: Register DDRx, PORTx, PINx
// ---------------------------------------------------------------------------
const nutzbar = (port, bit) => /^(D|A)\d/.test(PORTS[port].bits[bit]);
const bin8 = (v) => v.toString(2).padStart(8, "0");
const hex2 = (v) => "0x" + v.toString(16).toUpperCase().padStart(2, "0");

function renderRegister() {
  const p = gewaehlt, el = $("#regInfo");
  if (!p.port || p.id === "RESET" || p.id === "RST") {
    el.innerHTML = `<div class="klein">${p.id === "RESET"
      ? "RESET ist zwar Bit 6 von Port C (PC6), wird aber durch die Fuse-Einstellung als Reset-Eingang benutzt – kein normaler I/O-Pin."
      : "Dieser Anschluss ist ein Versorgungs- oder Referenzpin. Er hat kein DDR-, PORT- oder PIN-Register."}</div>`;
    return;
  }
  const P = PORTS[p.port], r = reg[p.port];
  let pinWert = 0, frei = [];
  for (let b = 0; b < 8; b++) { const l = pegel(p.port, b); if (l === 1) pinWert |= 1 << b; if (l === null && nutzbar(p.port, b)) frei.push(b); }
  const kopf = `<span></span>` + [7, 6, 5, 4, 3, 2, 1, 0].map((b) =>
    `<span class="bitkopf ${b === p.bit ? "sel" : ""}"><b>${P.bits[b]}</b>Bit ${b}</span>`).join("");
  const zeile = (name, adr, wert, art) => `<span class="rname">${name}<small>${adr}</small></span>` + [7, 6, 5, 4, 3, 2, 1, 0].map((b) => {
    const ok = nutzbar(p.port, b);
    const v = art === "pin" && frei.includes(b) ? "?" : (wert >> b & 1);
    const kl = ["bit", v === 1 ? "eins" : "", v === "?" ? "frei" : "", b === p.bit ? "sel" : "", !ok ? "aus" : "", ok && art !== "pin" ? "klickbar" : ""].join(" ");
    return `<span class="${kl}" data-art="${art}" data-bit="${b}" title="${P.bits[b]}${ok ? "" : " – nicht als I/O nutzbar"}">${v}</span>`;
  }).join("");
  const n = p.arduino ?? p.kopie;
  const aus = r.ddr >> p.bit & 1, hoch = r.port >> p.bit & 1, lv = pegel(p.port, p.bit);
  const B = p.bit, pr = p.port;
  let zustand, kl;
  if (aus) { zustand = hoch ? `Ausgang · HIGH → 5 V am Pin` : `Ausgang · LOW → 0 V am Pin`; kl = hoch ? "high" : "low"; }
  else if (lv === null) { zustand = "Eingang · offen: Pegel schwebt (zufällig 0 oder 1)"; kl = "frei"; }
  else zustand = `Eingang${hoch ? " mit Pull-up" : ""} · liest ${lv ? "HIGH (1)" : "LOW (0)"}`, kl = lv ? "high" : "low";
  const arduinoName = p.adc !== undefined ? "A" + p.adc : (p.arduino ?? pinNachKey[p.kopie].arduino);
  const code = [
    aus ? `DDR${pr} |=  (1 << DD${pr}${B});   // pinMode(${arduinoName}, OUTPUT)`
        : `DDR${pr} &= ~(1 << DD${pr}${B});   // pinMode(${arduinoName}, ${hoch ? "INPUT_PULLUP" : "INPUT"})`,
    aus ? (hoch ? `PORT${pr} |=  (1 << PORT${pr}${B}); // digitalWrite(${arduinoName}, HIGH)`
                : `PORT${pr} &= ~(1 << PORT${pr}${B}); // digitalWrite(${arduinoName}, LOW)`)
        : (hoch ? `PORT${pr} |=  (1 << PORT${pr}${B}); // Pull-up an`
                : `PORT${pr} &= ~(1 << PORT${pr}${B}); // Pull-up aus`),
    `bool wert = PIN${pr} & (1 << PIN${pr}${B}); // digitalRead(${arduinoName})`,
    ``,
    `// ganzes Register auf einmal:`,
    `DDR${pr}  = 0b${bin8(r.ddr)};  // ${hex2(r.ddr)}`,
    `PORT${pr} = 0b${bin8(r.port)};  // ${hex2(r.port)}`,
  ].join("\n");
  el.innerHTML = `
    <div class="klein">Port ${pr} steuert acht Pins gleichzeitig – jedes Bit gehört zu einem Pin. ${p.id} ist <b style="color:var(--akzent)">Bit ${B}</b>.
      Bits in DDR und PORT anklicken.</div>
    <div class="reg" style="margin-top:.5rem">${kopf}</div>
    <div class="reg">${zeile(P.ddr, P.adr.DDR, r.ddr, "ddr")}</div>
    <div class="regwert">Richtung: 1 = Ausgang, 0 = Eingang</div>
    <div class="reg">${zeile(P.port, P.adr.PORT, r.port, "port")}</div>
    <div class="regwert">Ausgang: 1 = HIGH · Eingang: 1 = Pull-up an</div>
    <div class="reg">${zeile(P.pin, P.adr.PIN, pinWert, "pin")}</div>
    <div class="regwert">nur lesen: tatsächlicher Pegel an den Pins (? = schwebt)</div>
    ${!aus ? `<label>Was hängt von außen an ${p.id}?</label>
      <div class="seg" id="aussenSeg">
        <button data-a="">nichts (offen)</button><button data-a="0">Taster nach GND</button><button data-a="1">5 V angelegt</button>
      </div>` : ""}
    <div class="zustand ${kl}">${p.id}: ${zustand}</div>
    <pre class="code">${hervor(code)}</pre>`;
  el.querySelectorAll(".bit.klickbar").forEach((s) => s.addEventListener("click", () => {
    const b = +s.dataset.bit, art = s.dataset.art;
    reg[p.port][art] ^= 1 << b;
    registerGeaendert();
  }));
  const seg = el.querySelector("#aussenSeg");
  if (seg) {
    const a = aussen[p.port + p.bit];
    seg.querySelectorAll("button").forEach((b) => {
      if (String(a ?? "") === b.dataset.a) b.classList.add("an");
      b.addEventListener("click", () => {
        const alt = pegel(p.port, p.bit);
        if (b.dataset.a === "") delete aussen[p.port + p.bit]; else aussen[p.port + p.bit] = +b.dataset.a;
        flanke(p, alt, pegel(p.port, p.bit));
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
  const a = alt ?? 1, n = neu ?? 1;
  const m = intDemo.modus;
  if ((m === "RISING" && a === 0 && n === 1) || (m === "FALLING" && a === 1 && n === 0) || (m === "CHANGE" && a !== n) || (m === "LOW" && n === 0)) intDemo.zaehler++;
}

function pwmSvg(wert, hz) {
  const w = 380, h = 74, per = 3, pw = (w - 40) / per, duty = wert / 255;
  let d = `M 30 ${h - 14}`;
  for (let i = 0; i < per; i++) {
    const x0 = 30 + i * pw, x1 = x0 + pw * duty;
    if (duty > 0) d += ` L ${x0} 12 L ${x1} 12`;
    d += ` L ${x1} ${h - 14} L ${x0 + pw} ${h - 14}`;
  }
  const mittel = h - 14 - (h - 26) * duty;
  return `<svg class="diagramm" viewBox="0 0 ${w} ${h}">
    <text x="4" y="16" fill="var(--muted)" font-family="JetBrains Mono, monospace" font-size="10">5 V</text>
    <text x="4" y="${h - 11}" fill="var(--muted)" font-family="JetBrains Mono, monospace" font-size="10">0 V</text>
    <line x1="30" x2="${w - 10}" y1="${mittel}" y2="${mittel}" stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1"/>
    <path d="${d}" fill="none" stroke="var(--akzent)" stroke-width="2"/>
    <text x="${w - 12}" y="${mittel - 4}" text-anchor="end" fill="var(--amber)" font-family="JetBrains Mono, monospace" font-size="10">Mittelwert ${(duty * 5).toFixed(2)} V</text>
    <text x="30" y="${h - 2}" fill="var(--muted)" font-family="JetBrains Mono, monospace" font-size="10">Periode ${(1000 / hz).toFixed(2)} ms · ${hz} Hz</text>
  </svg>`;
}

function renderTesten() {
  const p = gewaehlt, feld = $("#feldTesten"), el = $("#testen");
  const teile = [];
  if (p.typ === "io" && !p.icsp && p.f.includes("analog")) {
    const wert = Math.min(1023, Math.floor(adcVolt * 1024 / 5));
    teile.push(`<h3>Analog lesen – ADC${p.bit}</h3>
      <label for="adcR">Spannung am Pin: <b style="color:var(--amber)">${adcVolt.toFixed(2)} V</b></label>
      <input id="adcR" type="range" min="0" max="5" step="0.01" value="${adcVolt}">
      <div class="zeile" style="margin-top:.2rem"><span class="gross">${wert}</span><span class="klein">= analogRead(A${p.bit})<br>0b${wert.toString(2).padStart(10, "0")} (10 Bit: ADCH:ADCL)</span></div>
      <pre class="code">${hervor(`ADMUX = (1 << REFS0) | ${p.bit};    // AVcc als Referenz, Kanal ADC${p.bit}\nADCSRA |= (1 << ADSC);          // Wandlung starten\nwhile (ADCSRA & (1 << ADSC));   // warten (ca. 100 µs)\nint wert = ADC;                 // ${wert}  -> ${adcVolt.toFixed(2)} V`)}</pre>
      <div class="klein" style="margin-top:.3rem">Formel: Wert = U · 1024 / 5 V, Auflösung ca. 4,9 mV je Stufe.</div>`);
  }
  if (p.f.includes("pwm")) {
    const oc = p.alt.match(/OC(\d)([AB])/);
    const ocr = oc ? `OCR${oc[1]}${oc[2]}` : "OCR";
    teile.push(`<h3>PWM – ${p.timer}</h3>
      <label for="pwmR">analogWrite(${p.arduino}, <b style="color:var(--akzent)">${pwmWert}</b>) · Tastgrad ${(pwmWert / 2.55).toFixed(0)} %</label>
      <input id="pwmR" type="range" min="0" max="255" step="1" value="${pwmWert}">
      ${pwmSvg(pwmWert, p.hz)}
      <pre class="code">${hervor(`pinMode(${p.arduino}, OUTPUT);\nanalogWrite(${p.arduino}, ${pwmWert});   // schreibt intern ${ocr} = ${pwmWert}`)}</pre>
      <div class="klein" style="margin-top:.3rem">Der Timer zählt 0 … 255. Solange der Zählerstand unter ${ocr} liegt, ist der Pin HIGH.</div>`);
  }
  if (p.irq) {
    const nr = p.id === "D2" ? 0 : 1;
    const isc = { LOW: "00", CHANGE: "01", FALLING: "10", RISING: "11" }[intDemo.modus];
    teile.push(`<h3>Externer Interrupt – INT${nr}</h3>
      <div class="seg" id="intSeg">${["RISING", "FALLING", "CHANGE", "LOW"].map((m) => `<button data-m="${m}" class="${m === intDemo.modus ? "an" : ""}">${m}</button>`).join("")}</div>
      <div class="zeile"><button id="tasterBtn" class="haupt">Taster drücken</button><button id="tasterLos">loslassen</button>
        <span class="klein">ISR-Aufrufe: <b class="gross" style="font-size:18px">${intDemo.zaehler}</b></span></div>
      <div class="klein" style="margin-top:.3rem">Taster nach GND, Pin mit Pull-up: Drücken = fallende Flanke, Loslassen = steigende Flanke.</div>
      <pre class="code">${hervor(`volatile int zaehler = 0;\n\nvoid isr() { zaehler++; }        // so kurz wie möglich!\n\nvoid setup() {\n  pinMode(${p.arduino}, INPUT_PULLUP);\n  attachInterrupt(digitalPinToInterrupt(${p.arduino}), isr, ${intDemo.modus});\n}\n\n// intern: EICRA ISC${nr}1:ISC${nr}0 = ${isc}, EIMSK |= (1 << INT${nr});`)}</pre>`);
  }
  if (p.typ === "io" && !p.icsp && !p.irq) {
    teile.push(`<h3>Pin-Change-Interrupt</h3><div class="klein">Auch ${p.id} kann einen Interrupt auslösen – aber nur „irgendeine Änderung“ und
      gemeinsam für den ganzen Port. Ausgewertet wird er in einer ISR(PCINTx_vect), z. B. mit der Bibliothek <i>PinChangeInterrupt</i>.</div>`);
  }
  feld.hidden = !teile.length;
  el.innerHTML = teile.join("");
  const adcR = el.querySelector("#adcR"); if (adcR) adcR.addEventListener("input", (e) => { adcVolt = +e.target.value; renderTesten(); el.querySelector("#adcR").focus(); });
  const pwmR = el.querySelector("#pwmR"); if (pwmR) pwmR.addEventListener("input", (e) => { pwmWert = +e.target.value; renderTesten(); el.querySelector("#pwmR").focus(); });
  el.querySelectorAll("#intSeg button").forEach((b) => b.addEventListener("click", () => { intDemo.modus = b.dataset.m; intDemo.zaehler = 0; renderTesten(); }));
  const druecken = (an) => {
    reg[p.port].ddr &= ~(1 << p.bit); reg[p.port].port |= 1 << p.bit;          // INPUT_PULLUP
    const alt = pegel(p.port, p.bit);
    if (an) aussen[p.port + p.bit] = 0; else delete aussen[p.port + p.bit];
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
const bits = (v, n, msb) => { const a = []; for (let i = 0; i < n; i++) a.push(v >> (msb ? n - 1 - i : i) & 1); return a; };

// Ein Slot = 4 Teilschritte; jedes Signal hat dort 4 Pegel
function busSlots() {
  const s = [];
  if (bus === "uart") {
    const v = byteAus(busEingabe.uart);
    const add = (label, typ, b, wert) => s.push({ label, typ, wert, sig: { TX: [b, b, b, b], RX: [1, 1, 1, 1] } });
    add("", "ruhe", 1, ""); add("Start", "start", 0, "0");
    bits(v, 8, false).forEach((b, i) => add("b" + i, "daten", b, String(b)));
    add("Stopp", "stopp", 1, "1"); add("", "ruhe", 1, "");
    return { slots: s, signale: [["TX", "TX (D1)", ["D1"]], ["RX", "RX (D0)", ["D0"]]], v };
  }
  if (bus === "i2c") {
    const a = byteAus(busEingabe.i2cAdr) & 127, v = byteAus(busEingabe.i2c);
    const bit = (label, typ, b) => s.push({ label, typ, wert: String(b), sig: { SDA: [b, b, b, b], SCL: [0, 1, 1, 0] } });
    s.push({ label: "", typ: "ruhe", wert: "", sig: { SDA: [1, 1, 1, 1], SCL: [1, 1, 1, 1] } });
    s.push({ label: "S", typ: "start", wert: "", sig: { SDA: [1, 1, 0, 0], SCL: [1, 1, 1, 0] } });
    bits(a, 7, true).forEach((b, i) => bit("A" + (6 - i), "adresse", b));
    bit("W", "rw", 0); bit("ACK", "ack", 0);
    bits(v, 8, true).forEach((b, i) => bit("D" + (7 - i), "daten", b));
    bit("ACK", "ack", 0);
    s.push({ label: "P", typ: "stopp", wert: "", sig: { SDA: [0, 0, 1, 1], SCL: [0, 1, 1, 1] } });
    return { slots: s, signale: [["SDA", "SDA (A4)", ["A4", "SDA"]], ["SCL", "SCL (A5)", ["A5", "SCL"]]], v, a };
  }
  const v = byteAus(busEingabe.spi), m = byteAus(busEingabe.spiAntwort);
  s.push({ label: "", typ: "ruhe", wert: "", sig: { SS: [1, 1, 1, 0], SCK: [0, 0, 0, 0], MOSI: [1, 1, 1, 1], MISO: [1, 1, 1, 1] } });
  const mo = bits(v, 8, true), mi = bits(m, 8, true);
  for (let i = 0; i < 8; i++) s.push({ label: "b" + (7 - i), typ: "daten", wert: `${mo[i]}/${mi[i]}`,
    sig: { SS: [0, 0, 0, 0], SCK: [0, 0, 1, 1], MOSI: Array(4).fill(mo[i]), MISO: Array(4).fill(mi[i]) } });
  s.push({ label: "", typ: "ruhe", wert: "", sig: { SS: [0, 1, 1, 1], SCK: [0, 0, 0, 0], MOSI: [1, 1, 1, 1], MISO: [1, 1, 1, 1] } });
  return { slots: s, signale: [["SS", "SS (D10)", ["D10"]], ["SCK", "SCK (D13)", ["D13", "ICSP3"]], ["MOSI", "MOSI (D11)", ["D11", "ICSP4"]], ["MISO", "MISO (D12)", ["D12", "ICSP1"]]], v, m };
}

const TYPFARBE = { start: "var(--akzent)", stopp: "var(--akzent)", adresse: "#38c6ff", rw: "var(--amber)", ack: "var(--green)", daten: "var(--text)", ruhe: "transparent" };
function diagrammSvg(daten) {
  const { slots, signale } = daten;
  const L = 74, W = 400, sw = (W - L - 6) / slots.length, hs = 34, top = 30;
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
    const farbe = FAEHIGKEITEN[bus].farbe;
    o += `<text x="4" y="${y0 + hs / 2}" font-size="9" fill="var(--text)">${name}</text>`;
    let d = "", vor = null;
    slots.forEach((sl, i) => sl.sig[k].forEach((l, q) => {
      const x = L + i * sw + q * sw / 4, y = l ? yH : yL;
      if (vor === null) d = `M ${x} ${y}`; else if (vor !== l) d += ` L ${x} ${l ? yL : yH} L ${x} ${y}`;
      d += ` L ${x + sw / 4} ${y}`; vor = l;
    }));
    o += `<path d="${d}" fill="none" stroke="${farbe}" stroke-width="1.6" stroke-linejoin="round"/>`;
  });
  o += `<line id="cursor" x1="${L}" x2="${L}" y1="2" y2="${H - 2}" stroke="var(--akzent)" stroke-width="1.2" opacity="0"/>`;
  return o + `</svg>`;
}

function renderBus() {
  document.querySelectorAll("#busTabs button").forEach((b) => b.classList.toggle("an", b.dataset.bus === bus));
  const el = $("#busInhalt");
  if (!bus) { el.innerHTML = `<div class="klein">Einen Bus wählen – die beteiligten Pins leuchten auf dem Board, das Signal lässt sich abspielen.</div>`; return; }
  const B = BUSSE[bus], d = busSlots();
  let eingabe = "";
  if (bus === "uart") eingabe = `<label for="be1">Zeichen oder Byte senden (z. B. A, 0x55)</label><input id="be1" type="text" value="${busEingabe.uart}" maxlength="4">`;
  if (bus === "i2c") eingabe = `<div class="zeile" style="margin:0;flex-wrap:nowrap"><div style="flex:1"><label for="be2">Slave-Adresse (7 Bit)</label><input id="be2" type="text" value="${busEingabe.i2cAdr}" maxlength="4"></div>
    <div style="flex:1"><label for="be1">Datenbyte</label><input id="be1" type="text" value="${busEingabe.i2c}" maxlength="4"></div></div>`;
  if (bus === "spi") eingabe = `<div class="zeile" style="margin:0;flex-wrap:nowrap"><div style="flex:1"><label for="be1">Master sendet (MOSI)</label><input id="be1" type="text" value="${busEingabe.spi}" maxlength="4"></div>
    <div style="flex:1"><label for="be2">Slave antwortet (MISO)</label><input id="be2" type="text" value="${busEingabe.spiAntwort}" maxlength="4"></div></div>`;
  const zus = bus === "uart" ? `Byte ${hex2(d.v)} = 0b${bin8(d.v)} · gesendet wird von rechts nach links (LSB zuerst) · 10 Bit je Zeichen → bei 9600 Baud ca. 1,04 ms`
    : bus === "i2c" ? `Adresse ${hex2(d.a)} + W → erstes Byte auf dem Bus ${hex2(d.a << 1)} · Daten ${hex2(d.v)} · MSB zuerst`
    : `Master → Slave ${hex2(d.v)}, gleichzeitig Slave → Master ${hex2(d.m)} · Modus 0, MSB zuerst · Wert über den Bits: MOSI/MISO`;
  el.innerHTML = `<h3 style="margin-top:0">${B.titel}</h3>
    <p class="bustext">${B.text}</p>
    ${eingabe}
    ${diagrammSvg(d)}
    <div class="klein" style="margin-top:.3rem">${zus}</div>
    <div class="zeile"><button id="abspielen" class="haupt">▶ Signal abspielen</button><span class="klein">Die Pins auf dem Board blinken im Takt mit.</span></div>
    <pre class="code">${hervor(B.code)}</pre>
    <div class="hinweis">${B.hinweis}</div>`;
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
    const L = 74, W = 400, x = L + Math.max(0, t) * (W - L - 6);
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
  el.innerHTML = PINS.map((p) => `<button data-k="${p.key}" class="${p === gewaehlt ? "sel" : ""} ${filter && !p.f.includes(filter) ? "ab" : ""}"
    title="${p.alt}">${p.icsp ? "ICSP" + p.icsp : p.id}</button>`).join("");
  el.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => waehlen(pinNachKey[b.dataset.k])));
}

// ---------------------------------------------------------------------------
// Größe und Schleife
// ---------------------------------------------------------------------------
function groesse() {
  const w = szeneEl.clientWidth, h = szeneEl.clientHeight;
  renderer.setSize(w, h, false); kamera.aspect = w / h;
  // Board passend einrahmen
  kamera.updateProjectionMatrix();
}
new ResizeObserver(groesse).observe(szeneEl);
groesse();

const uhr = new THREE.Clock();
function schleife(jetzt) {
  requestAnimationFrame(schleife);
  uhr.getDelta(); const t = uhr.elapsedTime;
  steuerung.update();
  abspielSchritt(jetzt);
  saeule.position.copy(gewaehlt.oben).add(new THREE.Vector3(0, 0.62, 0));
  saeuleMat.opacity = 0.35 + 0.2 * Math.sin(t * 3);
  renderer.render(szene, kamera);
  etikettenSetzen();
}

renderFilter();
waehlen(gewaehlt);
renderBus();
requestAnimationFrame(schleife);
window.__uno = { waehlen, busWaehlen, pinNachKey, reg };
