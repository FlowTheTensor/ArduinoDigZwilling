import test from "node:test";
import assert from "node:assert/strict";
import { BOARDS } from "../boards.js";
import { uebersetze, Uebersetzungsfehler } from "../labor/sketch.js";
import { steckbrett, alleLoecher, berechne, beine } from "../labor/schaltung.js";
import { beispiele } from "../labor/beispiele.js";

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
    for (const b of beispiele(B)) {
      for (const t of b.teile) assert.ok(beine(t).every((q) => loecher[q]), `${B.id}: ${b.name}: ${beine(t).join(" → ")}`);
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

test("Beispiel Blink schaltet die eingebaute LED passend zum Board", () => {
  const an = (id) => /digitalWrite\(LED_BUILTIN, (\w+)\);\s*\/\/ LED an/.exec(beispiele(BOARDS.find((b) => b.id === id))[0].code)[1];
  assert.equal(an("unoq"), "LOW");
  ["uno", "mega", "nano"].forEach((id) => assert.equal(an(id), "HIGH"));
});
