// =============================================================================
// sketch.js – führt Arduino-Code (C/C++-Teilmenge) im Browser aus.
// Der Sketch wird in asynchrones JavaScript übersetzt: delay() wartet wirklich,
// Schleifen geben dem Browser regelmäßig Zeit, Zeilennummern bleiben erhalten.
// =============================================================================

const TYPEN = "int|long|float|double|bool|boolean|byte|char|word|short|String|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|int64_t|size_t|unsigned|void";
const MOD = "(?:(?:const|static|volatile|unsigned|signed|long|short)\\s+)*";
const TYP_RE = new RegExp(`\\b${MOD}(?:${TYPEN})\\b(?:\\s*[*&])?`, "y");
const GANZ = /^(int|long|byte|char|word|short|uint8_t|uint16_t|uint32_t|uint64_t|int8_t|int16_t|int32_t|int64_t|size_t|unsigned|bool|boolean)$/;

export class Uebersetzungsfehler extends Error {
  constructor(text, zeile) { super(text); this.zeile = zeile; }
}

// --- Hilfen zum Zerlegen -----------------------------------------------------
function maskieren(src) {
  // Zeichenketten, Zeichen und Kommentare schützen – Zeilenumbrüche bleiben erhalten
  const texte = [], zeichen = [];
  let out = "", i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && n === "*") {
      out += "  "; i += 2;
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; }
      out += "  "; i += 2; continue;
    }
    if (c === '"') {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== '"' && src[j] !== "\n") { if (src[j] === "\\") { s += src[j] + src[j + 1]; j += 2; } else s += src[j++]; }
      texte.push(s); out += `\u0001${texte.length - 1}\u0001`; i = j + 1; continue;
    }
    if (c === "'") {
      let j = i + 1, s = "";
      while (j < src.length && src[j] !== "'" && src[j] !== "\n") { if (src[j] === "\\") { s += src[j] + src[j + 1]; j += 2; } else s += src[j++]; }
      const wert = JSON.parse('"' + s.replace(/"/g, '\\"') + '"');
      zeichen.push(wert.charCodeAt(0) || 0); out += `\u0002${zeichen.length - 1}\u0002`; i = j + 1; continue;
    }
    out += c; i++;
  }
  return { code: out, texte, zeichen };
}
function klammerEnde(s, i) {                // s[i] === "(" | "[" | "{" → Index der passenden Klammer
  const auf = s[i], zu = { "(": ")", "[": "]", "{": "}" }[auf];
  let t = 0;
  for (let k = i; k < s.length; k++) { if (s[k] === auf) t++; else if (s[k] === zu && --t === 0) return k; }
  return -1;
}
function ausdruckEnde(s, i, stop = ";,)") {  // Ende eines Ausdrucks auf Tiefe 0
  let t = 0;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if ("([{".includes(c)) t++;
    else if (")]}".includes(c)) { if (t === 0) return k; t--; }
    else if (t === 0 && stop.includes(c)) return k;
  }
  return s.length;
}
const zeileVon = (s, i) => s.slice(0, i).split("\n").length;

// --- Übersetzung -------------------------------------------------------------
export function uebersetze(quelle, optionen = {}) {
  const { code: m0, texte, zeichen } = maskieren(quelle.replace(/\r\n?/g, "\n"));
  let s = m0;
  pruefeSyntax(s);
  // Präprozessor
  s = s.replace(/^[ \t]*#\s*include\b.*$/gm, (z) => " ".repeat(z.length));
  s = s.replace(/^[ \t]*#\s*define\s+(\w+)\s*(.*)$/gm, (z, n, w) => `const ${n} = ${w.trim() || 1};`);
  s = s.replace(/^[ \t]*#.*$/gm, (z) => " ".repeat(z.length));
  // Arduino-Besonderheiten
  s = s.replace(/\bB([01]{1,8})\b/g, "0b$1");
  s = s.replace(/\bF\s*\(/g, "(");
  s = s.replace(/(\d+(?:\.\d+)?)[uUlLfF]+\b/g, "$1");
  s = s.replace(/\.length\s*\(\s*\)/g, ".length");
  // Typumwandlungen (int)x → __t(x,'int')
  s = s.replace(new RegExp(`\\(\\s*(${MOD}(?:${TYPEN}))\\s*\\)\\s*`, "g"), (z, t) => `\u0003${t.trim().split(/\s+/).pop()}\u0003`);
  for (let k = s.indexOf("\u0003"); k >= 0; k = s.indexOf("\u0003")) {
    const e = s.indexOf("\u0003", k + 1), typ = s.slice(k + 1, e);
    let j = e + 1;
    if (s[j] === "(") j = klammerEnde(s, j) + 1;
    else { const mm = /^[\w.\u0001\u0002]+/.exec(s.slice(j)); j += mm ? mm[0].length : 0; if (s[j] === "(" || s[j] === "[") j = klammerEnde(s, j) + 1; }
    const op = s.slice(e + 1, j);
    s = s.slice(0, k) + `__t((${op}),'${typ}')` + s.slice(j);
  }
  // Funktionsprototypen entfernen
  s = s.replace(new RegExp(`(^|[;}\\n])(\\s*${MOD}(?:${TYPEN})\\s*[*&]?\\s+)(\\w+)\\s*\\(([^()]*)\\)\\s*;`, "g"),
    (z, a) => a + z.slice(a.length).replace(/[^\n]/g, " "));
  // Funktionsdefinitionen
  const funktionen = new Set();
  s = s.replace(new RegExp(`(^|[;}\\n])(\\s*)${MOD}(?:${TYPEN})\\s*[*&]?\\s+(\\w+)\\s*\\(([^()]*)\\)(\\s*)\\{`, "g"), (z, a, ws, name, par, ws2) => {
    funktionen.add(name);
    const p = par.trim() === "void" ? "" : par.split(",").map((x) => {
      const mm = /(\w+)\s*(\[\s*\d*\s*\])?\s*(=.*)?$/.exec(x.trim()); return mm ? mm[1] + (mm[3] ? " " + mm[3] : "") : "";
    }).filter(Boolean).join(", ");
    return `${a}${ws}async function ${name}(${p})${ws2}{`;
  });
  // Variablen-Deklarationen
  const typVon = {};
  let erg = "", i = 0;
  const startRe = new RegExp(`(?<![\\w.])${MOD}(?:${TYPEN})\\b(?:\\s*[*&])?\\s+(?=[A-Za-z_])`, "y");
  while (i < s.length) {
    startRe.lastIndex = i;
    const vorher = s[i - 1];
    const mm = (i === 0 || !/[\w.]/.test(vorher)) ? startRe.exec(s) : null;
    if (!mm) { erg += s[i++]; continue; }
    const teile = mm[0].trim().split(/\s+/);
    const istConst = teile.includes("const");
    let typ = teile.filter((x) => !/^(const|static|volatile|signed)$/.test(x)).join(" ").replace(/[*&]/g, "").trim();
    if (/^unsigned( long| int)?$/.test(typ)) typ = typ === "unsigned long" ? "unsigned long" : "unsigned";
    if (/^long long$/.test(typ)) typ = "long";
    const ende = ausdruckEnde(s, i + mm[0].length, ";)");
    const rumpf = s.slice(i + mm[0].length, ende);
    // Deklaratoren trennen
    const dekl = []; let t = 0, st = 0;
    for (let k = 0; k <= rumpf.length; k++) {
      const c = rumpf[k];
      if (c && "([{".includes(c)) t++; else if (c && ")]}".includes(c)) t--;
      else if ((c === "," && t === 0) || k === rumpf.length) { dekl.push(rumpf.slice(st, k)); st = k + 1; }
    }
    const neu = dekl.map((d) => {
      const m2 = /^(\s*)(\w+)\s*((?:\[[^\]]*\])*)\s*(?:=([\s\S]*))?$/.exec(d);
      if (!m2) return d;
      const [, ws, name, feld, init] = m2;
      typVon[name] = feld ? typ + "[]" : typ;
      const ganz = GANZ.test(typ.split(" ").pop()) || typ === "unsigned long";
      if (feld) {
        const dims = [...feld.matchAll(/\[([^\]]*)\]/g)].map((x) => x[1].trim());
        if (init !== undefined) return `${ws}${name} = ${init.trim().replace(/^\{/, "[").replace(/\}$/, "]").replace(/\{/g, "[").replace(/\}/g, "]")}`;
        return `${ws}${name} = __arr(${dims.map((x) => x || 0).join(", ")})`;
      }
      if (init === undefined) return `${ws}${name} = ${typ === "String" ? '""' : typ === "float" || typ === "double" ? "0" : "0"}`;
      return ganz ? `${ws}${name} = __t((${init.trim()}),'${typ}')` : `${ws}${name} =${init}`;
    });
    erg += (istConst ? "const " : "let ") + neu.join(",");
    i = ende;
  }
  s = erg;
  // Zuweisungen an Ganzzahl-Variablen begrenzen (int-Division, Überlauf)
  const ganzNamen = Object.keys(typVon).filter((n) => GANZ.test(typVon[n].split(" ").pop()) || typVon[n] === "unsigned long");
  if (ganzNamen.length) {
    const re = new RegExp(`(?<![\\w.])(${ganzNamen.join("|")})\\s*(<<=|>>=|\\+=|-=|\\*=|\\/=|%=|&=|\\|=|\\^=|=(?!=))`, "g");
    let out = "", last = 0, mm;
    while ((mm = re.exec(s))) {
      const vor = s.slice(Math.max(0, mm.index - 4), mm.index);
      if (/let\s*$|const\s*$/.test(vor) || /,\s*$/.test(s.slice(0, mm.index).split("\n").pop()) && /let |const /.test(s.slice(0, mm.index).split("\n").pop())) continue;
      const startA = mm.index + mm[0].length, endeA = ausdruckEnde(s, startA, ";,)");
      const ausdruck = s.slice(startA, endeA), op = mm[2], name = mm[1], typ = typVon[name];
      const rechts = op === "=" ? ausdruck.trim() : `${name} ${op.slice(0, -1)} (${ausdruck.trim()})`;
      out += s.slice(last, mm.index) + `${name} = __t((${rechts}),'${typ}')`;
      last = endeA; re.lastIndex = endeA;
    }
    s = out + s.slice(last);
  }
  // Aufrufe, die warten müssen
  const warten = new Set([...funktionen, "delay", "delayMicroseconds"]);
  s = s.replace(new RegExp(`(?<![\\w.]|function\\s)(${[...warten].join("|")})\\s*\\(`, "g"), "await $1(");
  // Schleifen geben dem Browser Zeit
  s = schleifenTakt(s);
  // Serial.print(Zeichen) als Zeichen ausgeben
  const zeichenNamen = Object.keys(typVon).filter((n) => typVon[n] === "char");
  s = s.replace(/Serial\.(print|println)\s*\(\s*(\u0002\d+\u0002|\w+)\s*\)/g, (z, f, a) => (/\u0002/.test(a) || zeichenNamen.includes(a) ? `Serial.${f}Zeichen(${a})` : z));
  s = s.replace(/Serial\.write\s*\(/g, "Serial.printZeichen(");
  // Platzhalter zurück
  s = s.replace(/\u0001(\d+)\u0001/g, (z, k) => JSON.stringify(JSON.parse('"' + texte[+k].replace(/"/g, '\\"') + '"')));
  s = s.replace(/\u0002(\d+)\u0002/g, (z, k) => String(zeichen[+k]));
  if (!funktionen.has("setup")) throw new Uebersetzungsfehler("Es fehlt die Funktion void setup() { … }", 1);
  if (!funktionen.has("loop")) throw new Uebersetzungsfehler("Es fehlt die Funktion void loop() { … }", 1);
  return { js: s, funktionen, typVon };
}

function schleifenTakt(s) {
  let out = "", i = 0;
  const re = /(?<![\w.])(for|while|do)\b/g;
  let mm;
  while ((mm = re.exec(s))) {
    let k = mm.index + mm[0].length;
    while (/\s/.test(s[k])) k++;
    if (mm[1] !== "do") {
      if (s[k] !== "(") continue;
      const e = klammerEnde(s, k); if (e < 0) continue;
      k = e + 1;
      // „} while (…);“ eines do-while: nicht anfassen
      const davor = s.slice(0, mm.index).trimEnd();
      if (mm[1] === "while" && davor.endsWith("}") && istDoEnde(s, davor.length - 1)) { re.lastIndex = k; continue; }
    }
    let j = k; while (/\s/.test(s[j])) j++;
    if (s[j] === "{") { out += s.slice(i, j + 1) + " await __tick();"; i = j + 1; re.lastIndex = j + 1; }
    else if (s[j] === ";") { out += s.slice(i, j) + "{ await __tick(); }"; i = j + 1; re.lastIndex = j + 1; }
    else {
      const e = ausdruckEnde(s, j, ";");
      out += s.slice(i, j) + "{ await __tick(); " + s.slice(j, e + 1) + " }"; i = e + 1; re.lastIndex = e + 1;
    }
  }
  return out + s.slice(i);
}
function istDoEnde(s, zu) {
  let t = 0;
  for (let k = zu; k >= 0; k--) { if (s[k] === "}") t++; else if (s[k] === "{" && --t === 0) return /\bdo\s*$/.test(s.slice(0, k)); }
  return false;
}

// Typische C-Fehler finden, die JavaScript sonst stillschweigend schlucken würde
function pruefeSyntax(s) {
  let t = 0;
  const zeilen = s.split("\n");
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{") t++;
    if (s[i] === "}") { t--; if (t < 0) throw new Uebersetzungsfehler("Eine schließende Klammer } zu viel.", zeileVon(s, i)); }
  }
  if (t > 0) throw new Uebersetzungsfehler(`Es fehlen ${t} schließende Klammer(n) }.`, zeilen.length);
  const naechste = (i) => { for (let k = i + 1; k < zeilen.length; k++) { const z = zeilen[k].trim(); if (z) return z; } return ""; };
  zeilen.forEach((z0, i) => {
    const z = z0.trim();
    if (!z || z.startsWith("#")) return;
    if (/[;{}:,]$/.test(z) || /^(else|do)$/.test(z)) return;
    if (/^(if|for|while|switch|else\s+if)\b.*\)$/.test(z) || /^else$/.test(z)) return;
    if (new RegExp(`^${MOD}(?:${TYPEN})\\s*[*&]?\\s+\\w+\\s*\\(.*\\)$`).test(z)) return;   // Funktionskopf
    const n = naechste(i);
    if (/^[{.?:+\-*/%&|^)<>=]/.test(n) || /[+\-*/%&|^=<>(,]$/.test(z) || /^(case|default)\b/.test(z)) return;
    throw new Uebersetzungsfehler(`Fehlt hier ein Semikolon „;“ am Zeilenende?`, i + 1);
  });
}

// =============================================================================
// Laufzeit
// =============================================================================
class Stopp extends Error {}

export class Laufzeit {
  // hw: { pinNetz(n), setzePin(netz, zustand), liesPin(netz) -> 0|1|null, spannung(netz), seriell(text), fehler(text, zeile) }
  constructor(B, hw) { this.B = B; this.hw = hw; this.laeuft = false; }

  stoppe() { this.laeuft = false; if (this._wecker) this._wecker(); }

  async starte(quelle) {
    const B = this.B, hw = this.hw, self = this;
    const ue = uebersetze(quelle);
    const pins = {};                                        // Arduino-Nummer → Pin
    B.pins.forEach((p) => { if (p.typ === "io" && p.arduino != null && !p.icsp && !(p.arduino in pins && pins[p.arduino].kopie == null)) pins[p.arduino] = p; });
    const ledPin = B.leds.ledPin && B.pins.find((p) => p.key === B.leds.ledPin);
    const LED_BUILTIN = ledPin ? ledPin.arduino : 99;
    const vcc = B.mcu.arch === "stm32" ? 3.3 : 5;
    const bits16 = B.mcu.arch === "avr";
    const zust = {};                                        // Arduino-Nummer → { modus, wert, pwm }
    const netzVon = (n) => {
      if (n === 99) return "LED_INTERN";
      const p = pins[n];
      if (!p) throw new Error(`Pin ${n} gibt es auf dem ${B.name} nicht.`);
      return hw.pinNetz(p);
    };
    const setze = (n, z) => { zust[n] = { ...(zust[n] || { modus: "INPUT", wert: 0, pwm: null }), ...z }; hw.setzePin(netzVon(n), zust[n], n); pruefeInterrupts(); };
    let start = performance.now(), zaehler = 0, letzte = performance.now();
    const isr = {};                                          // Pin → { fn, modus, alt }
    const pruefeInterrupts = () => {
      Object.entries(isr).forEach(([n, x]) => {
        const neu = hw.liesPin(netzVon(+n)); const v = neu == null ? x.alt : neu;
        const m = x.modus;
        const feuern = (m === "CHANGE" && v !== x.alt) || (m === "RISING" && x.alt === 0 && v === 1) || (m === "FALLING" && x.alt === 1 && v === 0) || (m === 0 && v === 0);
        x.alt = v;
        if (feuern && self.laeuft && !self._imIsr) { self._imIsr = true; Promise.resolve().then(() => x.fn()).catch(fehler).finally(() => { self._imIsr = false; }); }
      });
    };
    this.pruefeInterrupts = pruefeInterrupts;
    const schlafe = (ms) => new Promise((r) => { const t = setTimeout(r, ms); this._wecker = () => { clearTimeout(t); r(); }; });
    const __tick = async () => {
      if (!self.laeuft) throw new Stopp();
      if (++zaehler % 200 === 0 || performance.now() - letzte > 15) { letzte = performance.now(); await schlafe(0); if (!self.laeuft) throw new Stopp(); }
    };
    const TYPGRENZE = {
      byte: [8, false], uint8_t: [8, false], char: [8, true], int8_t: [8, true], bool: [1, false], boolean: [1, false],
      int: [bits16 ? 16 : 32, true], short: [16, true], int16_t: [16, true], word: [16, false], uint16_t: [16, false],
      unsigned: [bits16 ? 16 : 32, false], "unsigned int": [bits16 ? 16 : 32, false],
      long: [32, true], int32_t: [32, true], "unsigned long": [32, false], uint32_t: [32, false], size_t: [bits16 ? 16 : 32, false],
    };
    const __t = (v, typ) => {
      if (typ === "float" || typ === "double") return +v;
      if (typ === "bool" || typ === "boolean") return v ? 1 : 0;
      if (typeof v === "string") return v;
      const g = TYPGRENZE[typ]; v = Math.trunc(+v || 0);
      if (!g) return v;
      const [b, vz] = g, M = 2 ** b;
      v = ((v % M) + M) % M;
      return vz && v >= M / 2 ? v - M : v;
    };
    const __arr = (...d) => { const mk = (k) => (k >= d.length ? 0 : Array.from({ length: d[k] }, () => mk(k + 1))); return mk(0); };
    const fmt = (v, basis) => {
      if (typeof v === "string") return v;
      if (basis === 16) return (v >>> 0).toString(16).toUpperCase();
      if (basis === 2) return (v >>> 0).toString(2);
      if (basis === 8) return (v >>> 0).toString(8);
      if (typeof v === "boolean") return v ? "1" : "0";
      if (!Number.isInteger(v)) return v.toFixed(basis ?? 2);
      return String(v);
    };
    const eingang = [];
    const Serial = {
      begin() {}, end() {}, flush() {},
      print(v, b) { hw.seriell(fmt(v, b), "tx"); }, println(v = "", b) { hw.seriell(fmt(v, b) + "\n", "tx"); },
      printZeichen(c) { hw.seriell(typeof c === "string" ? c : String.fromCharCode(c), "tx"); }, printlnZeichen(c) { this.printZeichen(c); hw.seriell("\n", "tx"); },
      available() { return eingang.length; }, read() { return eingang.length ? eingang.shift() : -1; }, peek() { return eingang.length ? eingang[0] : -1; },
      parseInt() { let s = ""; while (eingang.length && !/[\d-]/.test(String.fromCharCode(eingang[0]))) eingang.shift(); while (eingang.length && /[\d-]/.test(String.fromCharCode(eingang[0]))) s += String.fromCharCode(eingang.shift()); return parseInt(s) || 0; },
      readString() { const s = String.fromCharCode(...eingang); eingang.length = 0; return s; },
      [Symbol.toPrimitive]() { return 1; },
    };
    this.sende = (text) => { for (const c of text) eingang.push(c.charCodeAt(0)); };
    const pruefePin = (n, was) => { if (n !== 99 && !pins[n]) throw new Error(`${was}(${n}): Pin ${n} gibt es auf dem ${B.name} nicht.`); };
    const intPin = (num) => {
      // AVR: Interrupt-Nummer → Pin; sonst ist die Nummer der Pin
      if (B.mcu.arch === "avr") { const p = Object.values(pins).find((q) => q.irq && new RegExp(`Nummer ${num}\\)`).test(q.irq)); if (p) return p.arduino; }
      return num;
    };
    const api = {
      HIGH: 1, LOW: 0, INPUT: "INPUT", OUTPUT: "OUTPUT", INPUT_PULLUP: "INPUT_PULLUP", INPUT_PULLDOWN: "INPUT_PULLDOWN",
      CHANGE: "CHANGE", RISING: "RISING", FALLING: "FALLING", LED_BUILTIN, DEC: 10, HEX: 16, BIN: 2, OCT: 8,
      PI: Math.PI, HALF_PI: Math.PI / 2, TWO_PI: Math.PI * 2, true: true, false: false, NULL: 0,
      Serial, __t, __arr, __tick,
      pinMode(n, m) {
        pruefePin(n, "pinMode");
        if (m === "INPUT_PULLDOWN" && B.mcu.arch === "avr") throw new Error("INPUT_PULLDOWN gibt es beim AVR nicht – nur INPUT und INPUT_PULLUP.");
        setze(n, { modus: m === "INPUT_PULLDOWN" ? "INPUT" : m, pwm: null });
      },
      digitalWrite(n, v) {
        pruefePin(n, "digitalWrite");
        const z = zust[n] || { modus: "INPUT" };
        if (z.modus === "OUTPUT") setze(n, { wert: v ? 1 : 0, pwm: null });
        else if (B.mcu.arch === "avr") setze(n, { modus: v ? "INPUT_PULLUP" : "INPUT", wert: v ? 1 : 0 });   // AVR: HIGH auf Eingang schaltet den Pull-up
      },
      digitalRead(n) {
        pruefePin(n, "digitalRead");
        const z = zust[n];
        if (z && z.modus === "OUTPUT") return z.wert;
        const v = hw.liesPin(netzVon(n));
        return v == null ? (Math.random() < 0.5 ? 1 : 0) : v;     // offener Eingang: zufällig
      },
      analogWrite(n, v) {
        pruefePin(n, "analogWrite");
        const p = pins[n];
        v = Math.max(0, Math.min(255, Math.round(v)));
        if (p && !p.f.includes("pwm") && !p.adcName?.startsWith("AN09") && !(B.mcu.arch === "stm32" && (p.id === "A0" || p.id === "A1"))) {
          hw.seriell(`[Simulator] Hinweis: ${p.id} kann kein PWM – analogWrite() schaltet nur ganz an (≥128) oder aus.\n`);
          setze(n, { modus: "OUTPUT", wert: v >= 128 ? 1 : 0, pwm: null });
        } else setze(n, { modus: "OUTPUT", wert: v > 0 ? 1 : 0, pwm: v === 255 || v === 0 ? null : v / 255 });
      },
      analogRead(n) {
        if (n < (B.id === "mega" ? 54 : 14) && pins[(B.id === "mega" ? 54 : 14) + n]) n = (B.id === "mega" ? 54 : 14) + n;   // analogRead(0) = A0
        pruefePin(n, "analogRead");
        if (!pins[n].f.includes("analog")) throw new Error(`analogRead(${n}): ${pins[n].id} ist kein Analog-Eingang.`);
        const u = hw.spannung(netzVon(n));
        const bits = api.__adcBits || 10;
        if (u == null) return Math.floor(Math.random() * 2 ** bits);
        return Math.max(0, Math.min(2 ** bits - 1, Math.floor(u / (B.mcu.adcRef || vcc) * 2 ** bits)));
      },
      analogReadResolution(b) { api.__adcBits = Math.max(1, Math.min(B.mcu.adcBits || 10, b)); },
      analogWriteResolution() {}, analogReference() {},
      delay: async (ms) => {
        const ende = performance.now() + Math.max(0, ms);
        while (self.laeuft && performance.now() < ende) await schlafe(Math.min(50, ende - performance.now()));
        if (!self.laeuft) throw new Stopp();
      },
      delayMicroseconds: async (us) => { await api.delay(us / 1000); },
      millis: () => Math.floor(performance.now() - start), micros: () => Math.floor((performance.now() - start) * 1000),
      map: (x, a, b, c, d) => Math.trunc((x - a) * (d - c) / (b - a) + c),
      constrain: (x, a, b) => Math.min(Math.max(x, a), b),
      min: Math.min, max: Math.max, abs: Math.abs, pow: Math.pow, sqrt: Math.sqrt, sq: (x) => x * x,
      sin: Math.sin, cos: Math.cos, tan: Math.tan, floor: Math.floor, ceil: Math.ceil, round: Math.round,
      random: (a, b) => (b === undefined ? Math.floor(Math.random() * a) : Math.floor(a + Math.random() * (b - a))), randomSeed() {},
      bit: (n) => 1 << n, _BV: (n) => 1 << n, bitRead: (x, n) => (x >> n) & 1,
      bitSet: (x, n) => x | (1 << n), bitClear: (x, n) => x & ~(1 << n), bitWrite: (x, n, b) => (b ? x | (1 << n) : x & ~(1 << n)),
      lowByte: (x) => x & 255, highByte: (x) => (x >> 8) & 255,
      digitalPinToInterrupt(p) {
        const q = pins[p];
        if (!q || !q.f.includes("int")) throw new Error(`digitalPinToInterrupt(${p}): ${q ? q.id : "Pin " + p} hat keinen externen Interrupt auf dem ${B.name}.` +
          (B.mcu.arch === "avr" ? ` Möglich: ${Object.values(pins).filter((x) => x.f.includes("int") && !x.kopie).map((x) => x.id).join(", ")}.` : ""));
        if (B.mcu.arch === "avr") { const m = /Nummer (\d+)/.exec(q.irq || ""); return m ? +m[1] : p; }
        return p;
      },
      attachInterrupt(num, fn, modus) {
        const n = intPin(num);
        isr[n] = { fn, modus, alt: hw.liesPin(netzVon(n)) ?? 1 };
      },
      detachInterrupt(num) { delete isr[intPin(num)]; },
      noInterrupts() {}, interrupts() {}, tone() {}, noTone() {}, yield: async () => { await __tick(); },
      String: (v, b) => fmt(v ?? "", b),
    };
    for (let k = 0; k < 16; k++) { const n = (B.id === "mega" ? 54 : 14) + k; if (pins[n]) api["A" + k] = n; }
    // AVR-Register
    if (B.mcu.arch === "avr") {
      Object.entries(B.ports).forEach(([port, namen]) => {
        const nr = namen.map((nm) => { const p = B.pins.find((q) => q.id === nm && !q.kopie && !q.icsp); return p ? p.arduino : null; });
        const reg = (art) => ({
          get() {
            let v = 0;
            nr.forEach((n, b) => {
              if (n == null) return; const z = zust[n] || { modus: "INPUT", wert: 0 };
              if (art === "DDR" && z.modus === "OUTPUT") v |= 1 << b;
              if (art === "PORT" && (z.modus === "OUTPUT" ? z.wert : z.modus === "INPUT_PULLUP")) v |= 1 << b;
              if (art === "PIN") { const x = api.digitalRead(n); if (x) v |= 1 << b; }
            });
            return v;
          },
          set(v) {
            v &= 255;
            nr.forEach((n, b) => {
              if (n == null) return; const z = zust[n] || { modus: "INPUT", wert: 0 }; const bitv = (v >> b) & 1;
              if (art === "DDR") { const port1 = z.modus === "OUTPUT" ? z.wert : z.modus === "INPUT_PULLUP" ? 1 : 0; setze(n, bitv ? { modus: "OUTPUT", wert: port1, pwm: null } : { modus: port1 ? "INPUT_PULLUP" : "INPUT" }); }
              if (art === "PORT") setze(n, z.modus === "OUTPUT" ? { wert: bitv, pwm: null } : { modus: bitv ? "INPUT_PULLUP" : "INPUT", wert: bitv });
              if (art === "PIN" && bitv) { const p1 = z.modus === "OUTPUT" ? z.wert : z.modus === "INPUT_PULLUP" ? 1 : 0; setze(n, z.modus === "OUTPUT" ? { wert: 1 - p1, pwm: null } : { modus: p1 ? "INPUT" : "INPUT_PULLUP" }); }
            });
          },
        });
        Object.defineProperty(api, "DDR" + port, reg("DDR"));
        Object.defineProperty(api, "PORT" + port, reg("PORT"));
        Object.defineProperty(api, "PIN" + port, reg("PIN"));
        for (let b = 0; b < 8; b++) { api[`DD${port}${b}`] = b; api[`PORT${port}${b}`] = b; api[`PIN${port}${b}`] = b; api[`P${port}${b}`] = b; }
      });
    }
    const fehler = (e) => {
      if (e instanceof Stopp) return;
      self.laeuft = false;
      let zeile = null;
      const m = /<anonymous>:(\d+):\d+/.exec(e.stack || "");
      if (m) zeile = +m[1] - 3;
      let text = e.message;
      const ref = /^(\w+) is not defined$/.exec(text);
      if (ref) text = `„${ref[1]}“ ist nicht deklariert – Tippfehler oder Variable vergessen?`;
      if (/is not a function/.test(text)) text = `${text.replace(/ is not a function/, "")} ist keine Funktion (Tippfehler?).`;
      hw.fehler(text, zeile);
    };
    let fn;
    try {
      fn = new Function("__s", `with (__s) { return (async () => {\n${ue.js}\n;return { setup, loop }; })(); }`);
    } catch (e) {
      throw new Uebersetzungsfehler(`Syntaxfehler: ${e.message}`, syntaxZeile(ue.js));
    }
    this.laeuft = true; start = performance.now();
    try {
      const { setup, loop } = await fn(api);
      await setup();
      while (this.laeuft) { await loop(); await __tick(); await schlafe(0); }
    } catch (e) { fehler(e); }
    this.laeuft = false;
  }
}

// Zeile eines Syntaxfehlers suchen: Code zeilenweise abschneiden, bis er sich übersetzen lässt
function syntaxZeile(js) {
  const acorn = typeof window !== "undefined" ? window.acorn : null;
  if (acorn) {
    try { acorn.parse(`(async()=>{\n${js}\n})`, { ecmaVersion: 2022 }); } catch (e) { if (e.loc) return e.loc.line - 1; }
  }
  return null;
}
