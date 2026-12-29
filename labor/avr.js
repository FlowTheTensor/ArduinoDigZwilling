// =============================================================================
// avr.js – Inline-Assembler für den ATmega328P (Arduino UNO)
//   assembliere(bloecke)  übersetzt die Texte aus asm volatile("…") in Befehle
//   class AVR             führt sie aus: 32 Register, SREG, Stapel, Takte bei 16 MHz
// Die Fehlermeldungen orientieren sich an dem, was avr-gcc/avr-as melden würden.
// =============================================================================

export class AsmFehler extends Error {
  constructor(text, zeile) { super(text); this.zeile = zeile; }
}

// --- Adressen des ATmega328P ---------------------------------------------------
// I/O-Adressen (für in/out/sbi/cbi); im Datenspeicher liegen sie 0x20 höher
export const IO = {
  PINB: 0x03, DDRB: 0x04, PORTB: 0x05, PINC: 0x06, DDRC: 0x07, PORTC: 0x08, PIND: 0x09, DDRD: 0x0A, PORTD: 0x0B,
  TIFR0: 0x15, TIFR1: 0x16, TIFR2: 0x17, PCIFR: 0x1B, EIFR: 0x1C, EIMSK: 0x1D, GPIOR0: 0x1E, EECR: 0x1F,
  GPIOR1: 0x2A, GPIOR2: 0x2B, SPL: 0x3D, SPH: 0x3E, SREG: 0x3F,
};
// Register, die nur über den Datenspeicher erreichbar sind (lds/sts)
export const MEM = { EICRA: 0x69, PCICR: 0x68, PCMSK0: 0x6B, PCMSK1: 0x6C, PCMSK2: 0x6D };
export const PORT_ADR = { 0x23: "PINB", 0x24: "DDRB", 0x25: "PORTB", 0x26: "PINC", 0x27: "DDRC", 0x28: "PORTC", 0x29: "PIND", 0x2A: "DDRD", 0x2B: "PORTD" };
export const BITS = {
  INT0: 0, INT1: 1, INTF0: 0, INTF1: 1, ISC00: 0, ISC01: 1, ISC10: 2, ISC11: 3,
  SREG_C: 0, SREG_Z: 1, SREG_N: 2, SREG_V: 3, SREG_S: 4, SREG_H: 5, SREG_T: 6, SREG_I: 7, RAMEND: 0x8FF,
};
for (const p of "BCD") for (let b = 0; b < 8; b++) Object.assign(BITS, { [`P${p}${b}`]: b, [`DD${p}${b}`]: b, [`PORT${p}${b}`]: b, [`PIN${p}${b}`]: b });
const REG_NAMEN = { XL: 26, XH: 27, YL: 28, YH: 29, ZL: 30, ZH: 31 };
const RAMEND = 0x8FF, F_CPU = 16e6;

// --- Zahlen und Ausdrücke -----------------------------------------------------
// erlaubt: 0x1F, 0b0101, 017 (oktal), 42, 'A', Namen aus BITS/IO/MEM, + - * / % << >> & | ^ ~ ( )
export function wert(text, zeile, extraNamen = {}) {
  const t = String(text).trim();
  if (!t) throw new AsmFehler("Hier fehlt eine Zahl.", zeile);
  const js = t.replace(/'(\\?.)'/g, (z, c) => String((c.length === 2 ? { n: 10, t: 9, 0: 0 }[c[1]] ?? c.charCodeAt(1) : c.charCodeAt(0))))
    .replace(/\b0[bB]([01]+)\b/g, (z, b) => String(parseInt(b, 2)))
    .replace(/\b0[xX]([0-9a-fA-F]+)\b/g, (z, h) => String(parseInt(h, 16)))
    .replace(/\b0([0-7]+)\b/g, (z, o) => String(parseInt(o, 8)))
    .replace(/\b(lo8|hi8|_BV|_SFR_IO_ADDR|_SFR_MEM_ADDR)\s*\(/g, "$1(")
    .replace(/\b[A-Za-z_]\w*\b(?!\()/g, (n) => {
      if (n in extraNamen) return String(extraNamen[n]);
      if (n in BITS) return String(BITS[n]);
      if (n in IO) throw new AsmFehler(`„${n}“ kennt der Assembler nicht. Im Inline-Assembler die Adresse als Zahl schreiben, z. B. ${"0x" + IO[n].toString(16).toUpperCase().padStart(2, "0")} für ${n}.`, zeile);
      if (n in MEM) throw new AsmFehler(`„${n}“ kennt der Assembler nicht. ${n} liegt im Datenspeicher bei 0x${MEM[n].toString(16).toUpperCase()} (lds/sts).`, zeile);
      throw new AsmFehler(`„${n}“ ist kein bekannter Name.`, zeile);
    });
  if (!/^[\d\s+\-*/%<>&|^~()a-zA-Z_]*$/.test(js)) throw new AsmFehler(`„${t}“ ist keine gültige Zahl.`, zeile);
  let v;
  try {
    v = Function("lo8", "hi8", "_BV", "_SFR_IO_ADDR", "_SFR_MEM_ADDR", `"use strict"; return (${js});`)(
      (x) => x & 255, (x) => (x >> 8) & 255, (b) => 1 << b, (a) => a, (a) => a);
  } catch { throw new AsmFehler(`„${t}“ ist keine gültige Zahl.`, zeile); }
  if (!Number.isFinite(v)) throw new AsmFehler(`„${t}“ ist keine gültige Zahl.`, zeile);
  return Math.trunc(v);
}
// Namen für Operanden wie "I" (_SFR_IO_ADDR(PORTD)) – dort ist PORTD als C-Name erlaubt
export function operandWert(text, zeile) {
  const namen = {};
  const t = text.replace(/_SFR_IO_ADDR\s*\(\s*(\w+)\s*\)/g, (z, n) => {
    if (n in IO) return String(IO[n]);
    if (n in MEM) throw new AsmFehler(`${n} hat keine I/O-Adresse – mit lds/sts und _SFR_MEM_ADDR(${n}) arbeiten.`, zeile);
    throw new AsmFehler(`_SFR_IO_ADDR(${n}): unbekanntes Register.`, zeile);
  }).replace(/_SFR_MEM_ADDR\s*\(\s*(\w+)\s*\)/g, (z, n) => {
    if (n in IO) return String(IO[n] + 0x20);
    if (n in MEM) return String(MEM[n]);
    throw new AsmFehler(`_SFR_MEM_ADDR(${n}): unbekanntes Register.`, zeile);
  });
  Object.entries(MEM).forEach(([n, a]) => { namen[n] = a; });
  Object.entries(IO).forEach(([n, a]) => { namen[n] = a + 0x20; });     // in C ist PORTD die Datenadresse
  return wert(t, zeile, namen);
}

// --- Befehlstabelle -----------------------------------------------------------
// Formen: d = Register, D = r16–r31, K = 0…255, A = I/O 0…63, a = I/O 0…31, b = Bit, k = Sprungziel, m = Datenadresse
const FORM = {
  add: "dr", adc: "dr", sub: "dr", sbc: "dr", and: "dr", or: "dr", eor: "dr", cp: "dr", cpc: "dr", cpse: "dr", mov: "dr", mul: "dr",
  subi: "DK", sbci: "DK", andi: "DK", ori: "DK", cpi: "DK", ldi: "DK", sbr: "DK", cbr: "DK",
  adiw: "WK", sbiw: "WK", movw: "PP",
  inc: "d", dec: "d", com: "d", neg: "d", tst: "d", clr: "d", ser: "D", lsl: "d", lsr: "d", rol: "d", ror: "d", asr: "d", swap: "d", push: "d", pop: "d",
  in: "dA", out: "Ad", sbi: "ab", cbi: "ab", sbic: "ab", sbis: "ab", sbrc: "db", sbrs: "db", bst: "db", bld: "db",
  lds: "dm", sts: "md", ld: "dX", st: "Xd", ldd: "dQ", std: "Qd",
  rjmp: "k", jmp: "k", rcall: "k", call: "k", brbs: "sk", brbc: "sk",
  ret: "", reti: "", nop: "", sleep: "", wdr: "", break: "",
};
const BR = { breq: [1, 1], brne: [1, 0], brcs: [0, 1], brlo: [0, 1], brcc: [0, 0], brsh: [0, 0], brmi: [2, 1], brpl: [2, 0], brvs: [3, 1], brvc: [3, 0],
  brlt: [4, 1], brge: [4, 0], brhs: [5, 1], brhc: [5, 0], brts: [6, 1], brtc: [6, 0], brie: [7, 1], brid: [7, 0] };
const FLAG = { c: 0, z: 1, n: 2, v: 3, s: 4, h: 5, t: 6, i: 7 };
const ZWEI_WORTE = new Set(["jmp", "call", "lds", "sts"]);
const OPS = [...Object.keys(FORM), "brx", "bset", "bclr", "ende"];
const OP = Object.fromEntries(OPS.map((n, i) => [n, i]));

// Register lesen: r0…r31, XL…ZH
function register(t, zeile, nurOben = false, befehl = "") {
  const s = t.trim(), m = /^r(\d{1,2})$/i.exec(s);
  let n = m ? +m[1] : REG_NAMEN[s.toUpperCase()];
  if (n == null || n > 31) throw new AsmFehler(`„${s}“ ist kein Register (r0 bis r31).`, zeile);
  if (nurOben && n < 16) throw new AsmFehler(`${befehl} geht nur mit den Registern r16 bis r31, nicht mit r${n}.`, zeile);
  return n;
}

// --- Assembler ---------------------------------------------------------------
// bloecke: [{ zeilen: [{ text, zeile }] }] – jeder Block endet mit „ende“ (zurück zu C)
export function assembliere(bloecke) {
  const prog = [], start = [], labels = {}, lokal = [];   // lokal: { n, index } für 1: / 1b / 1f
  const offen = [];
  let adr = 0;
  bloecke.forEach((blk, bi) => {
    start[bi] = prog.length;
    for (const { text, zeile } of blk.zeilen) {
      for (let roh of text.split(/\n|\$/)) {
        roh = roh.replace(/;.*$/, "").replace(/\/\/.*$/, "").trim();
        // Labels vorn (auch mehrere)
        let m;
        while ((m = /^([A-Za-z_.][\w.$]*|\d+)\s*:\s*/.exec(roh))) {
          const n = m[1];
          if (/^\d+$/.test(n)) lokal.push({ n, index: prog.length });
          else {
            if (n in labels) throw new AsmFehler(`Das Label „${n}“ gibt es schon (Zeile ${labels[n].zeile}). Labels im Assembler müssen im ganzen Programm eindeutig sein.`, zeile);
            labels[n] = { index: prog.length, zeile };
          }
          roh = roh.slice(m[0].length);
        }
        if (!roh) continue;
        if (/^\./.test(roh)) continue;                 // .global, .section … ignorieren
        m = /^([a-zA-Z]+)\s*(.*)$/.exec(roh);
        if (!m) throw new AsmFehler(`„${roh}“ verstehe ich nicht.`, zeile);
        const name = m[1].toLowerCase(), ops = m[2].trim() ? m[2].split(",").map((x) => x.trim()) : [];
        const ins = befehl(name, ops, zeile);
        ins.adr = adr; ins.z = zeile; ins.n = name;
        adr += ZWEI_WORTE.has(name) ? 2 : 1;
        prog.push(ins);
        if (ins.ziel != null) offen.push(ins);
      }
    }
    prog.push({ o: OP.ende, adr, z: blk.zeilen.at(-1)?.zeile, n: "ende", global: !!blk.global });
  });
  // Sprungziele auflösen und Reichweite prüfen
  for (const ins of offen) {
    const z = ins.ziel; let idx;
    const lm = /^(\d+)([bf])$/i.exec(z);
    const self = prog.indexOf(ins);
    if (lm) {
      const kand = lokal.filter((l) => l.n === lm[1]);
      const l = lm[2].toLowerCase() === "b" ? kand.filter((q) => q.index <= self).at(-1) : kand.find((q) => q.index > self);
      if (!l) throw new AsmFehler(`Das lokale Label „${lm[1]}“ ${lm[2] === "b" ? "davor" : "danach"} fehlt.`, ins.z);
      idx = l.index;
    } else if (z in labels) idx = labels[z].index;
    else if (/^[+-]?\d+$/.test(z) || /^\./.test(z)) throw new AsmFehler(`Bitte ein Label als Sprungziel verwenden, nicht „${z}“.`, ins.z);
    else throw new AsmFehler(`Das Label „${z}“ gibt es nicht. Tippfehler, oder fehlt die Zeile „${z}:“?`, ins.z);
    ins.k = idx;
    const weite = prog[idx].adr - (ins.adr + 1);
    if ((ins.o === OP.brx || ins.o === OP.brbs || ins.o === OP.brbc) && (weite < -64 || weite > 63))
      throw new AsmFehler(`${ins.n} ${z}: Das Ziel ist ${Math.abs(weite)} Befehle entfernt. Bedingte Sprünge reichen nur 64 Befehle weit – mit rjmp überbrücken.`, ins.z);
    if ((ins.o === OP.rjmp || ins.o === OP.rcall) && (weite < -2048 || weite > 2047))
      throw new AsmFehler(`${ins.n} ${z}: Ziel zu weit weg – jmp/call verwenden.`, ins.z);
  }
  const adrIndex = new Map(prog.map((p, i) => [p.adr, i]));
  return { prog, start, labels, adrIndex };
}

function befehl(name, ops, zeile) {
  const fehl = (t) => { throw new AsmFehler(t, zeile); };
  if (name in BR) {
    if (ops.length !== 1) fehl(`${name} braucht genau ein Sprungziel (Label).`);
    return { o: OP.brx, s: BR[name][0], v: BR[name][1], ziel: ops[0] };
  }
  const f2 = /^(se|cl)([cznvshti])$/.exec(name);
  if (f2 && !(name in FORM)) { if (ops.length) fehl(`${name} hat keine Operanden.`); return { o: f2[1] === "se" ? OP.bset : OP.bclr, s: FLAG[f2[2]] }; }
  if (name === "bset" || name === "bclr") { const s = wert(ops[0], zeile); if (s < 0 || s > 7) fehl("Bit 0 bis 7."); return { o: OP[name], s }; }
  const form = FORM[name];
  if (form == null) fehl(`„${name}“ ist kein AVR-Befehl. Tippfehler?`);
  const erwartet = form.length;
  if (ops.length !== erwartet) fehl(`${name} braucht ${erwartet === 0 ? "keine Operanden" : erwartet === 1 ? "einen Operanden" : erwartet + " Operanden, durch Komma getrennt"} (gefunden: ${ops.length}).`);
  const ins = { o: OP[name] };
  const zahl = (t, lo, hi, was) => { const v = wert(t, zeile); if (v < lo || v > hi) fehl(`${name}: ${was} muss zwischen ${lo} und ${hi} liegen (hier: ${v}).`); return v; };
  [...form].forEach((art, i) => {
    const t = ops[i];
    switch (art) {
      case "d": ins[i === 0 ? "d" : "r"] = register(t, zeile); break;
      case "r": ins.r = register(t, zeile); break;
      case "D": ins.d = register(t, zeile, true, name); break;
      case "K": {
        let v = wert(t, zeile);
        if (v < -128 || v > 255) fehl(`${name}: Die Zahl ${v} passt nicht in ein Register (0 bis 255).`);
        ins.k = v & 255; break;
      }
      case "W": { const r = register(t, zeile); if (![24, 26, 28, 30].includes(r)) fehl(`${name} geht nur mit r24, r26, r28 oder r30.`); ins.d = r; break; }
      case "P": { const r = register(t, zeile); if (r % 2) fehl(`${name} braucht gerade Registernummern.`); ins[i === 0 ? "d" : "r"] = r; break; }
      case "A": ins.a = zahl(t, 0, 63, "Die I/O-Adresse"); break;
      case "a": {
        const v = wert(t, zeile);
        if (v > 31 && v <= 0x3F) fehl(`${name} erreicht nur die I/O-Adressen 0x00 bis 0x1F. Für 0x${v.toString(16).toUpperCase()} in/out verwenden.`);
        if (v > 0x3F && PORT_ADR[v]) fehl(`${name}: 0x${v.toString(16).toUpperCase()} ist die Datenadresse von ${PORT_ADR[v]}. Bei sbi/cbi/in/out die I/O-Adresse nehmen: 0x${(v - 0x20).toString(16).toUpperCase().padStart(2, "0")}.`);
        if (v < 0 || v > 31) fehl(`${name}: I/O-Adresse muss zwischen 0x00 und 0x1F liegen.`);
        ins.a = v; break;
      }
      case "b": ins.b = zahl(t, 0, 7, "Die Bitnummer"); break;
      case "s": ins.s = zahl(t, 0, 7, "Das Flag"); break;
      case "m": ins.m = zahl(t, 0, 0xFFFF, "Die Adresse"); break;
      case "k": if (!/^[A-Za-z_.\d][\w.$]*$/.test(t)) fehl(`„${t}“ ist kein gültiges Sprungziel.`); ins.ziel = t; break;
      case "X": case "Q": {
        const m = /^(-?)\s*([XYZ])\s*(\+?)\s*(\d*)$/i.exec(t);
        if (!m) fehl(`„${t}“: erwartet X, Y oder Z (auch X+ oder -X).`);
        const zeiger = { X: 26, Y: 28, Z: 30 }[m[2].toUpperCase()];
        if (art === "Q") { if (m[2].toUpperCase() === "X" || !m[3]) fehl(`${name} geht nur mit Y+q oder Z+q.`); ins.p = zeiger; ins.q = zahl(m[4] || "0", 0, 63, "Der Abstand q"); }
        else { if (m[4]) fehl(`Für Y+q bitte ${name}d verwenden.`); ins.p = zeiger; ins.mod = m[1] ? -1 : m[3] ? 1 : 0; }
        break;
      }
    }
  });
  if (name === "in" || name === "out") {
    const a = ins.a;
    if (a == null) fehl("Adresse fehlt.");
  }
  return ins;
}

// --- Ausführung --------------------------------------------------------------
// io: { lies(name), schreib(name, wert) } für die Port-Register, istLaufend(), schlafe(ms), warteAufIsr(istIsr)
export class AVR {
  constructor(code, io) {
    this.c = code; this.io = io;
    this.mem = new Uint8Array(RAMEND + 1);
    this.setzeSP(RAMEND);
    this.mem[0x5F] = 0x80;                 // Arduino: Interrupts sind nach init() eingeschaltet
    this.takte = 0;
    this.basis = { takt: 0, zeit: performance.now() };
    this.letzteZeile = null;
    this.benutzt = new Set();
  }
  get SREG() { return this.mem[0x5F]; }
  set SREG(v) { this.mem[0x5F] = v & 255; }
  get SP() { return this.mem[0x5D] | (this.mem[0x5E] << 8); }
  setzeSP(v) { this.mem[0x5D] = v & 255; this.mem[0x5E] = (v >> 8) & 255; }
  lies(a) {
    const n = PORT_ADR[a];
    if (n) return this.io.lies(n) & 255;
    return this.mem[a];
  }
  schreib(a, v) {
    v &= 255;
    const n = PORT_ADR[a];
    if (n) { this.io.schreib(n, v); return; }
    if (a === 0x3C) { this.mem[a] &= ~v; return; }     // EIFR: 1 schreiben löscht
    this.mem[a] = v;
  }
  push(v) {
    const sp = this.SP;
    if (sp < 0x100 + 32) throw new AsmFehler("Stapelüberlauf: Es wird immer weiter gepusht oder mit rcall gesprungen, ohne zurückzukehren (fehlt ein ret oder pop?).", this.letzteZeile);
    this.mem[sp] = v & 255; this.setzeSP(sp - 1);
  }
  pop() {
    const sp = this.SP + 1;
    if (sp > RAMEND) throw new AsmFehler("pop/ret bei leerem Stapel – mehr pop als push?", this.letzteZeile);
    this.setzeSP(sp); return this.mem[sp];
  }

  // Block ab Index starten, bis „ende“ erreicht ist (zurück in den C-Code)
  async lauf(blockNr, istIsr = false) {
    const prog = this.c.prog, m = this.mem, adrIndex = this.c.adrIndex;
    let pc = this.c.start[blockNr], tiefe = 0, zaehler = 0, takte = this.takte;
    let letzterSchlaf = performance.now();
    const fehl = (t, ins) => { this.takte = takte; throw new AsmFehler(t, ins.z); };
    const sync = async () => {
      this.takte = takte;
      if (!this.io.istLaufend()) throw this.io.stopp();
      let jetzt = performance.now();
      let vor = (takte - this.basis.takt) / (F_CPU / 1000) - (jetzt - this.basis.zeit);
      // Simulator zu langsam (z. B. schwacher Rechner): Rückstand vergessen, sonst holt er ihn nachher im Zeitraffer auf
      if (vor < -250) { this.basis = { takt: takte, zeit: jetzt }; vor = 0; }
      // zu schnell: erst ab 10 ms Vorsprung schlafen – kleinere Pausen macht der Browser ungenau
      if (vor > 10) { await this.io.schlafe(vor); letzterSchlaf = performance.now(); }
      else if (jetzt - letzterSchlaf > 15) { await this.io.schlafe(0); letzterSchlaf = performance.now(); }
      if (!this.io.istLaufend()) throw this.io.stopp();
      if (!istIsr) await this.io.warteAufIsr();
    };
    const flagsLogik = (r) => {                              // and, or, eor, tst …: V = 0
      let s = m[0x5F] & ~0x1E;
      if (r & 0x80) s |= 0x04 | 0x10; if (r === 0) s |= 0x02;
      m[0x5F] = s;
    };
    const flagsAdd = (a, b, r) => {
      const R = r & 255, h = ((a & b) | (b & ~R) | (~R & a)) & 0x08, c = ((a & b) | (b & ~R) | (~R & a)) & 0x80;
      const v = ((a & b & ~R) | (~a & ~b & R)) & 0x80;
      let s = m[0x5F] & ~0x3F;
      if (c) s |= 1; if (R === 0) s |= 2; if (R & 0x80) s |= 4; if (v) s |= 8; if (!!(R & 0x80) !== !!v) s |= 16; if (h) s |= 32;
      m[0x5F] = s; return R;
    };
    const flagsSub = (a, b, r, behalteZ) => {
      const R = r & 255, h = ((~a & b) | (b & R) | (R & ~a)) & 0x08, c = ((~a & b) | (b & R) | (R & ~a)) & 0x80;
      const v = ((a & ~b & ~R) | (~a & b & R)) & 0x80;
      const zAlt = m[0x5F] & 2;
      let s = m[0x5F] & ~0x3F;
      if (c) s |= 1; if (R === 0 && (!behalteZ || zAlt)) s |= 2; if (R & 0x80) s |= 4; if (v) s |= 8; if (!!(R & 0x80) !== !!v) s |= 16; if (h) s |= 32;
      m[0x5F] = s; return R;
    };
    const schiebeFlags = (R, c) => {                         // lsr, ror, asr
      let s = m[0x5F] & ~0x1F;
      const n = R & 0x80 ? 1 : 0, v = n ^ c;
      if (c) s |= 1; if (R === 0) s |= 2; if (n) s |= 4; if (v) s |= 8; if (n ^ v) s |= 16;
      m[0x5F] = s;
    };
    const springeZurueck = (ins) => {
      const hi = this.pop(), lo = this.pop(), a = (hi << 8) | lo, i = adrIndex.get(a);
      if (i == null) fehl("ret springt an eine ungültige Adresse – wurde im Unterprogramm ein push ohne pop gemacht?", ins);
      return i;
    };
    const benutzt = this.benutzt;
    for (;;) {
      const ins = prog[pc];
      this.letzteZeile = ins.z;
      let next = pc + 1;
      switch (ins.o) {
        case OP.nop: case OP.sleep: case OP.wdr: case OP.break: takte += 1; break;
        case OP.ldi: m[ins.d] = ins.k; benutzt.add(ins.d); takte += 1; break;
        case OP.ser: m[ins.d] = 255; benutzt.add(ins.d); takte += 1; break;
        case OP.mov: m[ins.d] = m[ins.r]; benutzt.add(ins.d); takte += 1; break;
        case OP.movw: m[ins.d] = m[ins.r]; m[ins.d + 1] = m[ins.r + 1]; takte += 1; break;
        case OP.clr: m[ins.d] = 0; flagsLogik(0); benutzt.add(ins.d); takte += 1; break;
        case OP.dec: { const r = (m[ins.d] - 1) & 255; m[ins.d] = r; let s = m[0x5F] & ~0x1E; if (r === 0) s |= 2; if (r & 0x80) s |= 4; if (r === 0x7F) s |= 8; if (!!(r & 0x80) !== (r === 0x7F)) s |= 16; m[0x5F] = s; takte += 1; break; }
        case OP.inc: { const r = (m[ins.d] + 1) & 255; m[ins.d] = r; let s = m[0x5F] & ~0x1E; if (r === 0) s |= 2; if (r & 0x80) s |= 4; if (r === 0x80) s |= 8; if (!!(r & 0x80) !== (r === 0x80)) s |= 16; m[0x5F] = s; takte += 1; break; }
        case OP.brx: if (((m[0x5F] >> ins.s) & 1) === ins.v) { next = ins.k; takte += 2; } else takte += 1; break;
        case OP.brbs: if ((m[0x5F] >> ins.s) & 1) { next = ins.k; takte += 2; } else takte += 1; break;
        case OP.brbc: if (!((m[0x5F] >> ins.s) & 1)) { next = ins.k; takte += 2; } else takte += 1; break;
        case OP.rjmp: next = ins.k; takte += 2; break;
        case OP.jmp: next = ins.k; takte += 3; break;
        case OP.rcall: case OP.call: {
          const ret = ins.adr + (ins.o === OP.call ? 2 : 1);
          this.push(ret & 255); this.push(ret >> 8);
          tiefe++; next = ins.k; takte += ins.o === OP.call ? 4 : 3; break;
        }
        case OP.ret: case OP.reti:
          takte += 4;
          if (ins.o === OP.reti) m[0x5F] |= 0x80;
          if (tiefe === 0) { this.takte = takte; return; }      // ret ohne rcall: zurück aus der C-Funktion
          tiefe--; next = springeZurueck(ins); break;
        case OP.ende:
          if (tiefe === 0 && !ins.global) { this.takte = takte; return; }
          fehl(ins.global ? "Das Programm läuft über das Ende des Assembler-Codes hinaus – fehlt am Ende des Unterprogramms ein ret?"
            : "Das Unterprogramm ist zu Ende, ohne dass ret kam: Der Prozessor würde einfach weiterlaufen. Fehlt ein ret?", ins);
          break;
        case OP.add: m[ins.d] = flagsAdd(m[ins.d], m[ins.r], m[ins.d] + m[ins.r]); benutzt.add(ins.d); takte += 1; break;
        case OP.adc: m[ins.d] = flagsAdd(m[ins.d], m[ins.r], m[ins.d] + m[ins.r] + (m[0x5F] & 1)); takte += 1; break;
        case OP.lsl: m[ins.d] = flagsAdd(m[ins.d], m[ins.d], m[ins.d] << 1); takte += 1; break;
        case OP.rol: m[ins.d] = flagsAdd(m[ins.d], m[ins.d], (m[ins.d] << 1) | (m[0x5F] & 1)); takte += 1; break;
        case OP.sub: m[ins.d] = flagsSub(m[ins.d], m[ins.r], m[ins.d] - m[ins.r]); takte += 1; break;
        case OP.sbc: m[ins.d] = flagsSub(m[ins.d], m[ins.r], m[ins.d] - m[ins.r] - (m[0x5F] & 1), true); takte += 1; break;
        case OP.subi: m[ins.d] = flagsSub(m[ins.d], ins.k, m[ins.d] - ins.k); takte += 1; break;
        case OP.sbci: m[ins.d] = flagsSub(m[ins.d], ins.k, m[ins.d] - ins.k - (m[0x5F] & 1), true); takte += 1; break;
        case OP.cp: flagsSub(m[ins.d], m[ins.r], m[ins.d] - m[ins.r]); takte += 1; break;
        case OP.cpc: flagsSub(m[ins.d], m[ins.r], m[ins.d] - m[ins.r] - (m[0x5F] & 1), true); takte += 1; break;
        case OP.cpi: flagsSub(m[ins.d], ins.k, m[ins.d] - ins.k); takte += 1; break;
        case OP.and: m[ins.d] &= m[ins.r]; flagsLogik(m[ins.d]); takte += 1; break;
        case OP.andi: m[ins.d] &= ins.k; flagsLogik(m[ins.d]); benutzt.add(ins.d); takte += 1; break;
        case OP.cbr: m[ins.d] &= ~ins.k & 255; flagsLogik(m[ins.d]); takte += 1; break;
        case OP.or: m[ins.d] |= m[ins.r]; flagsLogik(m[ins.d]); takte += 1; break;
        case OP.ori: case OP.sbr: m[ins.d] |= ins.k; flagsLogik(m[ins.d]); takte += 1; break;
        case OP.eor: m[ins.d] ^= m[ins.r]; flagsLogik(m[ins.d]); takte += 1; break;
        case OP.tst: flagsLogik(m[ins.d]); takte += 1; break;
        case OP.com: { const r = ~m[ins.d] & 255; m[ins.d] = r; flagsLogik(r); m[0x5F] |= 1; takte += 1; break; }
        case OP.neg: {
          const a = m[ins.d], r = (-a) & 255; m[ins.d] = r;
          let s = m[0x5F] & ~0x3F;
          if (r !== 0) s |= 1; if (r === 0) s |= 2; if (r & 0x80) s |= 4; if (r === 0x80) s |= 8; if (!!(r & 0x80) !== (r === 0x80)) s |= 16; if ((r | a) & 0x08) s |= 32;
          m[0x5F] = s; takte += 1; break;
        }
        case OP.lsr: { const a = m[ins.d], r = a >> 1; m[ins.d] = r; schiebeFlags(r, a & 1); takte += 1; break; }
        case OP.ror: { const a = m[ins.d], r = (a >> 1) | ((m[0x5F] & 1) << 7); m[ins.d] = r; schiebeFlags(r, a & 1); takte += 1; break; }
        case OP.asr: { const a = m[ins.d], r = (a & 0x80) | (a >> 1); m[ins.d] = r; schiebeFlags(r, a & 1); takte += 1; break; }
        case OP.swap: m[ins.d] = ((m[ins.d] << 4) | (m[ins.d] >> 4)) & 255; takte += 1; break;
        case OP.mul: { const r = m[ins.d] * m[ins.r]; m[0] = r & 255; m[1] = r >> 8; let s = m[0x5F] & ~3; if (r & 0x8000) s |= 1; if (r === 0) s |= 2; m[0x5F] = s; takte += 2; break; }
        case OP.adiw: case OP.sbiw: {
          const a = m[ins.d] | (m[ins.d + 1] << 8), r = (ins.o === OP.adiw ? a + ins.k : a - ins.k) & 0xFFFF;
          m[ins.d] = r & 255; m[ins.d + 1] = r >> 8;
          const hi7 = a & 0x8000, r15 = r & 0x8000;
          let s = m[0x5F] & ~0x1F, v, c;
          if (ins.o === OP.adiw) { v = !hi7 && r15; c = !r15 && hi7; } else { v = hi7 && !r15; c = r15 && !hi7; }
          if (c) s |= 1; if (r === 0) s |= 2; if (r15) s |= 4; if (v) s |= 8; if (!!r15 !== !!v) s |= 16;
          m[0x5F] = s; takte += 2; break;
        }
        case OP.in: m[ins.d] = this.lies(ins.a + 0x20); benutzt.add(ins.d); takte += 1; break;
        case OP.out: this.schreib(ins.a + 0x20, m[ins.r]); takte += 1; break;
        case OP.sbi: case OP.cbi: {
          const a = ins.a + 0x20, maske = 1 << ins.b;
          if (PORT_ADR[a]?.startsWith("PIN")) { if (ins.o === OP.sbi) this.schreib(a, maske); }   // PINx: 1 schreiben schaltet um
          else this.schreib(a, ins.o === OP.sbi ? this.lies(a) | maske : this.lies(a) & ~maske);
          takte += 2; break;
        }
        case OP.sbic: case OP.sbis: case OP.sbrc: case OP.sbrs: case OP.cpse: {
          let spring;
          if (ins.o === OP.cpse) spring = m[ins.d] === m[ins.r];
          else {
            const v = ins.o === OP.sbic || ins.o === OP.sbis ? this.lies(ins.a + 0x20) : m[ins.d];
            const bit = (v >> ins.b) & 1;
            spring = ins.o === OP.sbis || ins.o === OP.sbrs ? bit === 1 : bit === 0;
          }
          if (spring) { const w = ZWEI_WORTE.has(prog[pc + 1]?.n) ? 2 : 1; next = pc + 2; takte += 1 + w; } else takte += 1;
          break;
        }
        case OP.bst: m[0x5F] = (m[0x5F] & ~0x40) | (((m[ins.d] >> ins.b) & 1) << 6); takte += 1; break;
        case OP.bld: m[ins.d] = (m[ins.d] & ~(1 << ins.b)) | (((m[0x5F] >> 6) & 1) << ins.b); takte += 1; break;
        case OP.bset: m[0x5F] |= 1 << ins.s; takte += 1; break;
        case OP.bclr: m[0x5F] &= ~(1 << ins.s); takte += 1; break;
        case OP.push: this.push(m[ins.d]); takte += 2; break;
        case OP.pop: m[ins.d] = this.pop(); takte += 2; break;
        case OP.lds: m[ins.d] = this.lies(ins.m); takte += 2; break;
        case OP.sts: this.schreib(ins.m, m[ins.r]); takte += 2; break;
        case OP.ld: case OP.st: {
          let z = m[ins.p] | (m[ins.p + 1] << 8);
          if (ins.mod < 0) z = (z - 1) & 0xFFFF;
          if (z > RAMEND) fehl(`Zeiger zeigt auf 0x${z.toString(16)} – außerhalb des Speichers.`, ins);
          if (ins.o === OP.ld) m[ins.d] = this.lies(z); else this.schreib(z, m[ins.r]);
          if (ins.mod > 0) z = (z + 1) & 0xFFFF;
          m[ins.p] = z & 255; m[ins.p + 1] = z >> 8;
          takte += 2; break;
        }
        case OP.ldd: case OP.std: {
          const z = (m[ins.p] | (m[ins.p + 1] << 8)) + ins.q;
          if (z > RAMEND) fehl(`Zeiger zeigt auf 0x${z.toString(16)} – außerhalb des Speichers.`, ins);
          if (ins.o === OP.ldd) m[ins.d] = this.lies(z); else this.schreib(z, m[ins.r]);
          takte += 2; break;
        }
        default: fehl(`Befehl ${ins.n} wird im Simulator nicht unterstützt.`, ins);
      }
      pc = next;
      if (++zaehler >= 4096) { zaehler = 0; await sync(); }
    }
  }
}
