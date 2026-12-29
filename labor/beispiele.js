// =============================================================================
// beispiele.js – fertige Schaltungen mit passendem Sketch, für jedes Board
// =============================================================================

export function beispiele(B) {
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
  return liste;
}
