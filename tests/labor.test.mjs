import test from "node:test";
import assert from "node:assert/strict";
import { BOARDS } from "../boards.js";
import { uebersetze, Uebersetzungsfehler } from "../labor/sketch.js";
import { steckbrett, alleLoecher, berechne, beine } from "../labor/schaltung.js";
import { beispiele } from "../labor/beispiele.js";
import { assembliere, AVR } from "../labor/avr.js";

const uno = BOARDS.find((b) => b.id === "uno");

test("Übersetzung behält die Zeilennummern", () => {
  const src = "// Test\nint a = 5;\n\nvoid setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop()\n{\n  delay(10);\n}\n";
  const { js } = uebersetze(src);
  assert.equal(js.split("\n").length, src.split("\n").length);
  assert.match(js, /async function loop\(\)/);
  assert.match(js, /await delay\(10\)/);
});

test("Ganzzahlen werden wie in C behandelt", () => {
  const { js } = uebersetze("void setup() {\n  int x = 7 / 2;\n  byte b = 250;\n  b = b + 10;\n}\nvoid loop() {}\n");
  assert.match(js, /let x = __t\(\(7 \/ 2\),'int'\)/);
  assert.match(js, /b = __t\(\(b \+ 10\),'byte'\)/);
});

test("fehlendes Semikolon wird mit Zeile gemeldet", () => {
  assert.throws(() => uebersetze("void setup() {\n  pinMode(13, OUTPUT)\n}\nvoid loop() {}\n"), (e) => e instanceof Uebersetzungsfehler && e.zeile === 2);
});

test("fehlendes loop() wird gemeldet", () => {
  assert.throws(() => uebersetze("void setup() {\n}\n"), /loop/);
});

test("Schleifen geben dem Browser Zeit", () => {
  const { js } = uebersetze("void setup() {\n  while (digitalRead(2) == HIGH);\n  for (int i = 0; i < 3; i++) {\n  }\n}\nvoid loop() {}\n");
  assert.match(js, /while \(digitalRead\(2\) == HIGH\)\{ await __tick\(\); \}/);
  assert.match(js, /for \(let i = .*\) \{ await __tick\(\);/);
});

const schaltung = (B, teile, pins) => {
  const sb = steckbrett(B), loecher = alleLoecher(B, sb);
  return berechne({ loecher, teile, pins, vcc: B.mcu.arch === "stm32" ? 3.3 : 5, gedrueckt: new Set(), kaputt: new Set() });
};

test("LED mit 220 Ω an 5 V: etwa 12 mA", () => {
  const b = beispiele(uno).find((x) => x.name.startsWith("LED mit"));
  const e = schaltung(uno, b.teile.map((t, i) => ({ ...t, id: "t" + i })), { "P:D9": { modus: "OUTPUT", wert: 1, pwm: null } });
  const led = Object.values(e.ledStrom)[0];
  assert.ok(led > 0.011 && led < 0.014, `Strom ${led}`);
  assert.equal(e.warn.length, 0);
});

test("LED ohne Vorwiderstand brennt durch", () => {
  const teile = [{ id: "l", typ: "led", a: "p:D13", b: "p:GND_O", farbe: "rot" }];
  const e = schaltung(uno, teile, { "P:D13": { modus: "OUTPUT", wert: 1, pwm: null } });
  assert.deepEqual(e.neuKaputt, ["l"]);
});

test("offener Eingang schwebt, Pull-up liest HIGH", () => {
  assert.equal(schaltung(uno, [], { "P:D2": { modus: "INPUT" } }).spannung("P:D2"), null);
  assert.ok(schaltung(uno, [], { "P:D2": { modus: "INPUT_PULLUP" } }).spannung("P:D2") > 4.9);
});

test("alle Beispiele passen auf jedes Board", () => {
  for (const B of BOARDS) {
    const loecher = alleLoecher(B, steckbrett(B));
    for (const b of beispiele(B, { loesungen: true })) {
      for (const t of b.teile) assert.ok(beine(t).every((q) => loecher[q]), `${B.id}: ${b.name}: ${beine(t).join(" → ")}`);
      const belegt = b.teile.flatMap(beine);
      assert.equal(new Set(belegt).size, belegt.length, `${B.id}: ${b.name}: ein Loch doppelt belegt`);
      uebersetze(b.code);
    }
  }
});

test("Taster mit 4 Beinen: Pull-down liest LOW, gedrückt HIGH", () => {
  const b = beispiele(uno).find((x) => x.name.includes("Pull-down"));
  const teile = b.teile.map((t, i) => ({ ...t, id: "t" + i }));
  const taster = teile.find((t) => t.typ === "taster");
  assert.ok(taster.c && taster.d, "Taster hat vier Beine");
  const sb = steckbrett(uno), loecher = alleLoecher(uno, sb);
  const rechne = (gedrueckt) => berechne({ loecher, teile, pins: { "P:D2": { modus: "INPUT" } }, vcc: 5, gedrueckt, kaputt: new Set() });
  assert.ok(rechne(new Set()).spannung("P:D2") < 0.1);
  assert.ok(rechne(new Set([taster.id])).spannung("P:D2") > 4.9);
});

test("Taster: Beinpaare a/b und c/d sind immer verbunden", () => {
  const sb = steckbrett(uno), loecher = alleLoecher(uno, sb);
  const teile = [{ id: "t", typ: "taster", a: "b:5:f", b: "b:5:e", c: "b:7:f", d: "b:7:e" }, { id: "k", typ: "kabel", a: "p:5V", b: "b:5:a" }];
  const e = berechne({ loecher, teile, pins: {}, vcc: 5, gedrueckt: new Set(), kaputt: new Set() });
  assert.ok(e.spannung(loecher["b:5:j"].netz) > 4.9, "obere Hälfte über das Beinpaar verbunden");
  assert.equal(e.spannung(loecher["b:7:j"].netz), null, "andere Seite offen");
});

test("alter Taster mit 2 Beinen funktioniert weiter", () => {
  const sb = steckbrett(uno), loecher = alleLoecher(uno, sb);
  const teile = [{ id: "t", typ: "taster", a: "b:5:f", b: "b:7:f" }, { id: "k", typ: "kabel", a: "p:5V", b: "b:5:j" }];
  const r = (g) => berechne({ loecher, teile, pins: {}, vcc: 5, gedrueckt: g, kaputt: new Set() }).spannung(loecher["b:7:j"].netz);
  assert.equal(r(new Set()), null);
  assert.ok(r(new Set(["t"])) > 4.9);
});

// --- Inline-Assembler --------------------------------------------------------
const asmLauf = async (zeilen, regs = {}) => {
  const code = assembliere([{ zeilen: zeilen.map((text, i) => ({ text, zeile: i + 1 })) }]);
  const ports = { PORTD: 0, DDRD: 0, PIND: 0b100 };
  const m = new AVR(code, { lies: (n) => ports[n], schreib: (n, v) => { ports[n] = v; }, istLaufend: () => true, stopp: () => new Error("stopp"), schlafe: async () => {}, warteAufIsr: async () => {} });
  m.basis = { takt: -1e12, zeit: 0 };     // nicht auf Echtzeit warten
  Object.entries(regs).forEach(([r, v]) => { m.mem[+r] = v; });
  await m.lauf(0);
  return { m, ports };
};

test("Assembler: Delay-Unterprogramm dauert etwa 1 s bei 16 MHz", async () => {
  const { m } = await asmLauf(["rcall delay", "rjmp ende", "delay: ldi r18, 64", "sch3: ldi r17, 255", "sch2: ldi r16, 255",
    "sch1: nop", "dec r16", "brne sch1", "nop", "dec r17", "brne sch2", "nop", "dec r18", "brne sch3", "ret", "ende:"]);
  const s = m.takte / 16e6;
  assert.ok(s > 1.03 && s < 1.06, `${s} s`);
});

test("Assembler: in/andi/cpi/breq und sbi/cbi", async () => {
  const { ports } = await asmLauf(["sbi 0x0A, 5", "in r20, 0x09", "andi r20, 0b00000100", "cpi r20, 0b00000100", "breq AUS", "sbi 0x0B, 5", "rjmp ENDE", "AUS: cbi 0x0B, 5", "ENDE:"]);
  assert.equal(ports.DDRD, 0b100000);
  assert.equal(ports.PORTD & 0b100000, 0, "Taster nicht gedrückt (PD2 = 1) → LED aus");
});

test("Assembler: Flags von add, sub, cp wie im Datenblatt", async () => {
  const { m } = await asmLauf(["ldi r16, 200", "ldi r17, 100", "add r16, r17", "in r18, 0x3F", "ldi r19, 5", "cpi r19, 7", "in r20, 0x3F", "ldi r21, 0x80", "dec r21", "in r22, 0x3F"]);
  assert.equal(m.mem[16], 44);
  assert.equal(m.mem[18] & 1, 1, "Übertrag C bei 200 + 100");
  assert.equal(m.mem[20] & 0b10101, 0b10101, "5 − 7: C, N und S gesetzt");
  assert.equal(m.mem[22] & 0b1000, 0b1000, "0x80 − 1: Überlauf V");
});

test("Assembler: typische Fehler werden verständlich gemeldet", () => {
  const fehler = (z) => { try { assembliere([{ zeilen: [{ text: z, zeile: 7 }] }]); } catch (e) { return [e.message, e.zeile]; } return null; };
  assert.match(fehler("ldi r5, 3")[0], /r16 bis r31/);
  assert.match(fehler("sbi 0x2B, 5")[0], /0x00 bis 0x1F/);
  assert.match(fehler("sbi PORTD, 5")[0], /0x0B/);
  assert.match(fehler("brne weg")[0], /Label „weg“/);
  assert.equal(fehler("ldi r5, 3")[1], 7);
  assert.match(fehler("x: nop\nx: nop")[0], /gibt es schon/);
});

test("Assembler im Sketch: Zeilen bleiben, Label über mehrere asm-Zeilen", () => {
  const src = 'void setup() {\n  asm volatile("sbi 0x0A, 5");\n}\nvoid loop() {\n  asm volatile("rcall warte");\n}\nasm volatile("warte:");\nasm volatile("ret");\n';
  const ue = uebersetze(src);
  assert.equal(ue.js.split("\n").length, src.split("\n").length);
  assert.ok(ue.asm.code.labels.warte);
  assert.throws(() => uebersetze('void setup(){}\nvoid loop(){\n  asm volatile("ldi r1, 5");\n}\n'), (e) => e instanceof Uebersetzungsfehler && e.zeile === 3);
});

test("Steckbrett-Größe: mehr Spalten, Spalte 1 bleibt an ihrem Platz", () => {
  const B = BOARDS[0], a = steckbrett(B), b = steckbrett(B, 45);
  assert.equal(Object.keys(alleLoecher(B, b)).filter((k) => k.startsWith("b:")).length, 45 * 10);
  assert.equal(a.loecher.find((l) => l.id === "b:1:a").x, b.loecher.find((l) => l.id === "b:1:a").x);
  assert.ok(b.rahmen.x2 > a.rahmen.x2);
  assert.deepEqual(b.basisRahmen, a.rahmen);
});

test("Beispiel Blink schaltet die eingebaute LED passend zum Board", () => {
  const an = (id) => /digitalWrite\(LED_BUILTIN, (\w+)\);\s*\/\/ LED an/.exec(beispiele(BOARDS.find((b) => b.id === id))[0].code)[1];
  assert.equal(an("unoq"), "LOW");
  ["uno", "mega", "nano"].forEach((id) => assert.equal(an(id), "HIGH"));
});
