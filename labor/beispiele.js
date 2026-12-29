// =============================================================================
// beispiele.js – fertige Schaltungen mit passendem Sketch, für jedes Board
// =============================================================================

export function beispiele(B, { loesungen = false } = {}) {
  const pin = (id) => B.pins.find((p) => p.id === id && !p.icsp)?.key;
  const unten = (id) => B.pins.filter((p) => p.id === id && !p.icsp).sort((a, b) => a.y - b.y)[0]?.key;
  const GND = "p:" + unten("GND");
  const VCC = "p:" + (B.mcu.arch === "stm32" ? pin("3V3") : unten("5V"));
  const vccName = B.mcu.arch === "stm32" ? "3,3 V" : "5 V";
  const k = (a, b, farbe) => ({ typ: "kabel", a, b, farbe });
  const r = (a, b, wert) => ({ typ: "widerstand", a, b, wert });
  const led = (a, b, farbe) => ({ typ: "led", a, b, farbe });
  // Taster mit 4 Beinen über der Mittelrinne: Spalte s (a/b) und Spalte s+2 (c/d), Reihen f und e
  const t = (s) => ({ typ: "taster", a: `b:${s}:f`, b: `b:${s}:e`, c: `b:${s + 2}:f`, d: `b:${s + 2}:e` });
  const ledAn = (dpin, spalte, farbe = "rot", kfarbe = "gelb") => [
    k("p:" + pin(dpin), `b:${spalte}:j`, kfarbe),
    r(`b:${spalte}:i`, `b:${spalte + 4}:i`, 220),
    led(`b:${spalte + 4}:g`, `b:${spalte + 5}:g`, farbe),
    k(`b:${spalte + 5}:j`, `r:o-:${spalte + 5}`, "schwarz"),
  ];
  // Beim UNO Q leuchtet die eingebaute LED bei LOW
  const low = !!B.leds.Llow, AN = low ? "LOW" : "HIGH", AUS = low ? "HIGH" : "LOW";
  const pegel = (p, text) => `digitalWrite(LED_BUILTIN, ${p});`.padEnd(35) + `// ${text}`;
  const lp = B.leds.ledPin && B.pins.find((p) => p.key === B.leds.ledPin);
  const liste = [
    {
      name: "Blink – eingebaute LED",
      teile: [],
      code: `// Die eingebaute LED blinkt im Sekundentakt
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  ${pegel(AN, low ? "LED an (beim UNO Q leuchtet sie bei LOW)" : "LED an")}
  delay(1000);                       // 1 Sekunde warten
  ${pegel(AUS, "LED aus")}
  delay(1000);
}
`,
    },
    {
      name: "LED mit Vorwiderstand an D9",
      teile: [k(GND, "r:o-:2", "schwarz"), ...ledAn("D9", 8)],
      code: `// LED an D9 – der 220-Ω-Widerstand begrenzt den Strom
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
`,
    },
    {
      name: "LED dimmen mit PWM (D9)",
      teile: [k(GND, "r:o-:2", "schwarz"), ...ledAn("D9", 8)],
      code: `// analogWrite() erzeugt PWM – die LED wird langsam heller und dunkler
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  for (int wert = 0; wert <= 255; wert += 5) {
    analogWrite(LED, wert);
    delay(30);
  }
  for (int wert = 255; wert >= 0; wert -= 5) {
    analogWrite(LED, wert);
    delay(30);
  }
}
`,
    },
    {
      name: "Taster mit Pull-down-Widerstand",
      teile: [k(VCC, "r:o+:2", "rot"), k(GND, "r:o-:3", "schwarz"),
        k("r:o+:18", "b:18:j", "rot"), t(18), r("b:20:h", "b:24:h", 10000), k("b:24:j", "r:o-:24", "schwarz"),
        k("p:" + pin("D2"), "b:20:i", "gelb")],
      code: `// Taster „normal“: an ${vccName}, der 10-kΩ-Widerstand zieht D2 nach GND.
// Gedrückt = HIGH, losgelassen = LOW.
const int TASTER = 2;

void setup() {
  pinMode(TASTER, INPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int zustand = digitalRead(TASTER);
  digitalWrite(LED_BUILTIN, ${low ? "!zustand);   // die LED leuchtet bei LOW" : "zustand);"}
  if (zustand == HIGH) {
    Serial.println("gedrueckt");
    delay(200);
  }
}
`,
    },
    {
      name: "Taster mit INPUT_PULLUP",
      teile: [k(GND, "r:o-:3", "schwarz"), k("b:18:j", "r:o-:18", "schwarz"), t(18), k("p:" + pin("D2"), "b:20:i", "gelb")],
      code: `// Taster gegen GND, der eingebaute Pull-up-Widerstand hält D2 sonst auf HIGH.
// Gedrückt = LOW!
const int TASTER = 2;

void setup() {
  pinMode(TASTER, INPUT_PULLUP);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  if (digitalRead(TASTER) == LOW) {
    digitalWrite(LED_BUILTIN, ${AN});
  } else {
    digitalWrite(LED_BUILTIN, ${AUS});
  }
}
`,
    },
    {
      name: "Ampel (D10, D9, D8)",
      teile: [k(GND, "r:o-:2", "schwarz"), ...ledAn("D10", 4, "rot", "orange"), ...ledAn("D9", 11, "gelb", "gelb"), ...ledAn("D8", 18, "gruen", "gruen")],
      code: `// Ampel: rot – rot/gelb – grün – gelb
const int ROT = 10;
const int GELB = 9;
const int GRUEN = 8;

void ampel(int r, int g, int gr, int dauer) {
  digitalWrite(ROT, r);
  digitalWrite(GELB, g);
  digitalWrite(GRUEN, gr);
  delay(dauer);
}

void setup() {
  pinMode(ROT, OUTPUT);
  pinMode(GELB, OUTPUT);
  pinMode(GRUEN, OUTPUT);
}

void loop() {
  ampel(HIGH, LOW, LOW, 2000);
  ampel(HIGH, HIGH, LOW, 700);
  ampel(LOW, LOW, HIGH, 2000);
  ampel(LOW, HIGH, LOW, 700);
}
`,
    },
    {
      name: "Interrupt zählt Tastendrücke (D2)",
      teile: [k(GND, "r:o-:3", "schwarz"), k("b:18:j", "r:o-:18", "schwarz"), t(18), k("p:" + pin("D2"), "b:20:i", "gelb")],
      code: `// Bei jeder fallenden Flanke an D2 springt die ISR an – auch während delay()
const int TASTER = 2;
volatile int anzahl = 0;
int gemeldet = 0;

void zaehle() {
  anzahl++;
}

void setup() {
  pinMode(TASTER, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(TASTER), zaehle, FALLING);
  Serial.begin(9600);
  Serial.println("Taster druecken ...");
}

void loop() {
  if (anzahl != gemeldet) {
    gemeldet = anzahl;
    Serial.print("Anzahl: ");
    Serial.println(anzahl);
  }
  delay(2000);   // trotzdem wird jeder Druck gezählt
}
`,
    },
  ];
  if (B.mcu.arch === "avr" && lp) {
    const P = lp.port, b = lp.bit;
    liste.push({
      name: `Register: Blink mit PORT${P}`,
      teile: [],
      code: `// Dasselbe wie Blink – aber direkt über die Port-Register.
// Die eingebaute LED hängt an ${lp.id} = P${P}${b}, also Bit ${b} von Port ${P}.

void setup() {
  DDR${P} |= (1 << DD${P}${b});     // Bit ${b} auf 1: Ausgang
}

void loop() {
  PORT${P} |= (1 << PORT${P}${b});  // Bit ${b} setzen: HIGH
  delay(500);
  PORT${P} &= ~(1 << PORT${P}${b}); // Bit ${b} löschen: LOW
  delay(500);
}
`,
    });
  }
  // ---------------------------------------------------------------------------
  // Fußgängerampel: Autoampel rot D7, gelb D3, grün D4 · Fußgänger rot D5, grün D6 · Taster D2
  // ---------------------------------------------------------------------------
  const AMPEL_PINS = ["D2", "D3", "D4", "D5", "D6", "D7"];
  if (AMPEL_PINS.every((id) => pin(id))) {
    // eine LED braucht 4 Spalten: Kabel vom Pin (j), Widerstand (h), LED (g), Kabel zu GND (j)
    const ledKurz = (dpin, s, farbe) => [
      k("p:" + pin(dpin), `b:${s}:j`, farbe === "gruen" ? "gruen" : farbe === "gelb" ? "gelb" : "rot"),
      r(`b:${s}:h`, `b:${s + 2}:h`, 220),
      led(`b:${s + 2}:g`, `b:${s + 3}:g`, farbe),
      k(`b:${s + 3}:j`, `r:o-:${s + 3}`, "schwarz"),
    ];
    const ampelLeds = [k(GND, "r:o-:2", "schwarz"),
      ...ledKurz("D7", 1, "rot"), ...ledKurz("D3", 5, "gelb"), ...ledKurz("D4", 9, "gruen"),
      ...ledKurz("D5", 14, "rot"), ...ledKurz("D6", 18, "gruen")];
    const mitPullup = [...ampelLeds, t(24), k("b:24:j", "r:o-:24", "schwarz"), k("p:" + pin("D2"), "b:26:i", "blau")];
    const mitPulldown = [...ampelLeds, k(VCC, "r:o+:3", "rot"), t(24), k("b:24:j", "r:o+:24", "rot"),
      r("b:26:h", "b:30:h", 10000), k("b:30:j", "r:o-:30", "schwarz"), k("p:" + pin("D2"), "b:26:i", "blau")];
    const kopf = (taster) => `// Fußgängerampel
//   Autoampel:      rot D7, gelb D3, grün D4
//   Fußgängerampel: rot D5, grün D6
//   Taster:         D2 ${taster}
const int AUTO_ROT = 7;
const int AUTO_GELB = 3;
const int AUTO_GRUEN = 4;
const int FUSS_ROT = 5;
const int FUSS_GRUEN = 6;
const int TASTER = 2;
`;
    liste.push({
      name: "Fußgängerampel – Aufbau (Taster mit INPUT_PULLUP)",
      teile: mitPullup,
      code: kopf("gegen GND, INPUT_PULLUP: gedrückt = LOW") + `
void setup() {
  // Ausgänge und den Eingang festlegen

}

void loop() {
  // Ablauf der Ampel mit digitalWrite() und delay() programmieren

}
`,
    });
    liste.push({
      name: "Fußgängerampel – Aufbau (Taster mit Pull-down)",
      teile: mitPulldown,
      code: kopf(`an ${vccName}, 10 kΩ nach GND: gedrückt = HIGH`) + `
void setup() {
  // Ausgänge und den Eingang festlegen

}

void loop() {
  // Ablauf der Ampel mit digitalWrite() und delay() programmieren

}
`,
    });
    if (B.id === "uno") liste.push({
      name: "Assembler – erste Schritte (UNO)",
      teile: mitPullup,
      code: `// Inline-Assembler auf dem Arduino UNO (ATmega328P)
// Jeder asm-Befehl steht in asm volatile("…");
//
// Adressen für sbi, cbi, in, out (I/O-Adressen):
//   Port D (D0–D7):  DDRD = 0x0A   PORTD = 0x0B   PIND = 0x09
//   Port B (D8–D13): DDRB = 0x04   PORTB = 0x05   PINB = 0x03
//
// sbi Adresse, Bit   setzt ein Bit auf 1     cbi Adresse, Bit   setzt es auf 0

void setup() {
  asm volatile("sbi 0x0A, 5");   // DDRD Bit 5 = 1: D5 ist Ausgang
}

void loop() {
  asm volatile("sbi 0x0B, 5");   // PORTD Bit 5 = 1: D5 HIGH
  delay(500);                    // noch mit C – später als eigenes Unterprogramm
  asm volatile("cbi 0x0B, 5");   // PORTD Bit 5 = 0: D5 LOW
  delay(500);
}
`,
    });
    if (loesungen) {
      const phase = `
// Ablauf, wenn ein Fußgänger gedrückt hat
void fussgaenger() {
  delay(1000);                       // kurz warten
  digitalWrite(AUTO_GRUEN, LOW);     // Auto: gelb
  digitalWrite(AUTO_GELB, HIGH);
  delay(1000);
  digitalWrite(AUTO_GELB, LOW);      // Auto: rot
  digitalWrite(AUTO_ROT, HIGH);
  delay(1000);
  digitalWrite(FUSS_ROT, LOW);       // Fußgänger: grün
  digitalWrite(FUSS_GRUEN, HIGH);
  delay(4000);
  digitalWrite(FUSS_GRUEN, LOW);     // Fußgänger: rot
  digitalWrite(FUSS_ROT, HIGH);
  delay(1000);
  digitalWrite(AUTO_GELB, HIGH);     // Auto: rot-gelb
  delay(1000);
  digitalWrite(AUTO_ROT, LOW);       // Auto: grün
  digitalWrite(AUTO_GELB, LOW);
  digitalWrite(AUTO_GRUEN, HIGH);
  delay(3000);                       // Mindestzeit für die Autos
}
`;
      const ausgaenge = `  pinMode(AUTO_ROT, OUTPUT);
  pinMode(AUTO_GELB, OUTPUT);
  pinMode(AUTO_GRUEN, OUTPUT);
  pinMode(FUSS_ROT, OUTPUT);
  pinMode(FUSS_GRUEN, OUTPUT);
  digitalWrite(AUTO_GRUEN, HIGH);    // Grundstellung: Autos grün, Fußgänger rot
  digitalWrite(FUSS_ROT, HIGH);`;
      liste.push({
        name: "Lösung: Fußgängerampel mit delay (Taster abfragen)",
        teile: mitPullup,
        code: kopf("gegen GND, INPUT_PULLUP: gedrückt = LOW") + phase + `
void setup() {
${ausgaenge}
  pinMode(TASTER, INPUT_PULLUP);
}

void loop() {
  if (digitalRead(TASTER) == LOW) {  // gedrückt?
    fussgaenger();
  }
}
`,
      });
      const mitIsr = (art, modus, taster, kommentar) => kopf(taster) + `volatile bool anforderung = false;   // volatile: wird in der ISR geändert
` + phase + `
// Interrupt-Service-Routine: kurz halten, nur merken
void tasterGedrueckt() {
  anforderung = true;
}

void setup() {
${ausgaenge}
  pinMode(TASTER, ${art});
  attachInterrupt(digitalPinToInterrupt(TASTER), tasterGedrueckt, ${modus});   // ${kommentar}
}

void loop() {
  if (anforderung) {
    fussgaenger();
    anforderung = false;             // Drücken während der Phase zählt nicht doppelt
  }
}
`;
      liste.push({ name: "Lösung: Fußgängerampel mit Interrupt (INPUT_PULLUP)", teile: mitPullup,
        code: mitIsr("INPUT_PULLUP", "FALLING", "gegen GND, INPUT_PULLUP: gedrückt = LOW", "HIGH → LOW beim Drücken") });
      liste.push({ name: "Lösung: Fußgängerampel mit Interrupt (Pull-down)", teile: mitPulldown,
        code: mitIsr("INPUT", "RISING", `an ${vccName}, 10 kΩ nach GND: gedrückt = HIGH`, "LOW → HIGH beim Drücken") });
      if (B.id === "uno") {
        liste.push({
          name: "Lösung: Assembler – Taster schaltet LED (UNO)",
          teile: mitPullup,
          code: `// Taster an D2 (INPUT_PULLUP), LED an D5 (Fußgänger rot)
void setup() {
  asm volatile("cbi 0x0A, 2");          // DDRD Bit 2 = 0: D2 ist Eingang
  asm volatile("sbi 0x0B, 2");          // PORTD Bit 2 = 1: Pull-up an
  asm volatile("sbi 0x0A, 5");          // DDRD Bit 5 = 1: D5 ist Ausgang
}

void loop() {
  asm volatile("in r16, 0x09");         // PIND in r16 laden
  asm volatile("andi r16, 0b00000100"); // nur Bit 2 (PIND2) behalten
  asm volatile("cpi r16, 0b00000000");  // mit 0 vergleichen
  asm volatile("breq IF");              // gleich 0: gedrückt
  asm volatile("rjmp ELSE");

  asm volatile("IF: sbi 0x0B, 5");      // D5 HIGH: LED an
  asm volatile("rjmp ENDIF");

  asm volatile("ELSE: cbi 0x0B, 5");    // D5 LOW: LED aus

  asm volatile("ENDIF:");
}
`,
        });
        liste.push({
          name: "Lösung: Assembler – Fußgängerampel mit delay-Unterprogramm (UNO)",
          teile: mitPullup,
          code: `// Fußgängerampel in Assembler
//   Auto: rot D7 (PD7), gelb D3 (PD3), grün D4 (PD4)
//   Fußgänger: rot D5 (PD5), grün D6 (PD6) · Taster D2 (PD2) mit Pull-up
void setup() {
  asm volatile("sbi 0x0A, 5");          // DDRD: D5, D6, D3, D4, D7 sind Ausgänge
  asm volatile("sbi 0x0A, 6");
  asm volatile("sbi 0x0A, 3");
  asm volatile("sbi 0x0A, 4");
  asm volatile("sbi 0x0A, 7");
  asm volatile("cbi 0x0A, 2");          // D2 ist Eingang
  asm volatile("sbi 0x0B, 2");          // mit Pull-up
}

void loop() {
  asm volatile("sbi 0x0B, 7");          // Auto rot
  asm volatile("rcall delay");
  asm volatile("in r20, 0x09");         // Taster lesen
  asm volatile("andi r20, 0b00000100"); // PD2 auswählen
  asm volatile("cpi r20, 0b00000100");  // Bit gesetzt = nicht gedrückt
  asm volatile("breq IF");

  asm volatile("rcall delay");          // gedrückt: Fußgänger grün
  asm volatile("cbi 0x0B, 5");
  asm volatile("sbi 0x0B, 6");
  asm volatile("rcall delay");

  asm volatile("IF:");
  asm volatile("rcall delay");
  asm volatile("cbi 0x0B, 6");          // Fußgänger rot
  asm volatile("sbi 0x0B, 5");
  asm volatile("rcall delay");
  asm volatile("sbi 0x0B, 3");          // Auto rot-gelb
  asm volatile("rcall delay");
  asm volatile("cbi 0x0B, 3");
  asm volatile("cbi 0x0B, 7");
  asm volatile("sbi 0x0B, 4");          // Auto grün
  asm volatile("rcall delay");
  asm volatile("rcall delay");
  asm volatile("rcall delay");
  asm volatile("cbi 0x0B, 4");
  asm volatile("sbi 0x0B, 3");          // Auto gelb
  asm volatile("rcall delay");
  asm volatile("cbi 0x0B, 3");
}

// Unterprogramm: drei verschachtelte Zählschleifen
// 64 · 255 · 255 Durchläufe der inneren Schleife à 4 Takte ≈ 16,7 Mio. Takte ≈ 1 s bei 16 MHz
asm volatile("delay:");
asm volatile("ldi r18, 64");
asm volatile("sch3:");
asm volatile("  ldi r17, 255");
asm volatile("sch2:");
asm volatile("    ldi r16, 255");
asm volatile("sch1:");
asm volatile("      nop");
asm volatile("      dec r16");
asm volatile("      brne sch1");
asm volatile("    nop");
asm volatile("    dec r17");
asm volatile("    brne sch2");
asm volatile("  nop");
asm volatile("  dec r18");
asm volatile("  brne sch3");
asm volatile("ret");
`,
        });
      }
    }
  }
  return liste;
}
