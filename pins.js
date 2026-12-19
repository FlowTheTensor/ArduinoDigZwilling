// =============================================================================
// pins.js – gemeinsame Definitionen für alle Boards:
// Fähigkeiten (Filter), Register der Controller-Familien, Texte zu den Bussen.
// Die Board-Daten selbst (Pins, Bauteile, Lage) stehen in boards.js.
// =============================================================================

export const FAEHIGKEITEN = {
  digital: { name: "Digital", farbe: "#3dff9a", text: "Kann als digitaler Eingang oder Ausgang benutzt werden (pinMode, digitalWrite, digitalRead)." },
  analog:  { name: "Analog",  farbe: "#ffbf3c", text: "Analog-Eingang: analogRead() liefert einen Zahlenwert für die Spannung am Pin." },
  pwm:     { name: "PWM",     farbe: "#ff3448", text: "Hardware-PWM: analogWrite(pin, 0…255) erzeugt ein Rechtecksignal mit einstellbarem Tastgrad." },
  int:     { name: "Interrupt", farbe: "#c77dff", text: "Externer Interrupt: attachInterrupt(digitalPinToInterrupt(pin), isr, modus)." },
  uart:    { name: "UART",    farbe: "#38c6ff", text: "Serielle Schnittstelle (RX/TX)." },
  i2c:     { name: "I²C",     farbe: "#6f86ff", text: "I²C-Bus mit SDA und SCL – Bibliothek Wire." },
  spi:     { name: "SPI",     farbe: "#ff8fd0", text: "SPI-Bus mit MOSI, MISO, SCK, SS – Bibliothek SPI." },
  power:   { name: "Versorgung", farbe: "#8193a6", text: "Spannungsversorgung, Masse oder Referenz – kein programmierbarer Pin." },
};

// Register je Controller-Familie
export const ARCH = {
  avr: {
    name: "AVR (8 Bit)", breite: 8,
    regs: [
      { rolle: "dir", name: (p) => `DDR${p}`, hilfe: "Richtung: 1 = Ausgang, 0 = Eingang" },
      { rolle: "out", name: (p) => `PORT${p}`, hilfe: "Ausgang: 1 = HIGH · Eingang: 1 = Pull-up an" },
      { rolle: "in", name: (p) => `PIN${p}`, hilfe: "nur lesen: tatsächlicher Pegel an den Pins (? = schwebt)" },
    ],
    portText: (p) => `Port ${p} steuert acht Pins gleichzeitig – jedes Bit gehört zu einem Pin.`,
    pinName: (p, b) => `P${p}${b}`,
  },
  ra: {
    name: "Renesas RA (32 Bit)", breite: 16,
    regs: [
      { rolle: "dir", name: (p) => `PORT${p}.PDR`, hilfe: "Port Direction: 1 = Ausgang, 0 = Eingang" },
      { rolle: "out", name: (p) => `PORT${p}.PODR`, hilfe: "Port Output Data: 1 = HIGH" },
      { rolle: "pull", name: (p) => `PCR (PFS)`, hilfe: "Pull-up: steht beim RA in einem eigenen Register je Pin (PmnPFS.PCR)" },
      { rolle: "in", name: (p) => `PORT${p}.PIDR`, hilfe: "Port Input Data – nur lesen (? = schwebt)" },
    ],
    portText: (p) => `Port ${p} hat 16 Pins (P${p}00 … P${p}15) – jedes Bit eines 16-Bit-Registers gehört zu einem Pin.`,
    pinName: (p, b) => `P${p}${String(b).padStart(2, "0")}`,
  },
  stm32: {
    name: "STM32 (32 Bit)", breite: 16,
    regs: [
      { rolle: "dir", name: (p) => `GPIO${p}->MODER`, hilfe: "2 Bit je Pin: 00 Eingang · 01 Ausgang · 10 Sonderfunktion · 11 Analog (nach Reset)", zwei: true },
      { rolle: "out", name: (p) => `GPIO${p}->ODR`, hilfe: "Output Data: 1 = HIGH" },
      { rolle: "pull", name: (p) => `GPIO${p}->PUPDR`, hilfe: "2 Bit je Pin: 00 kein Widerstand · 01 Pull-up · 10 Pull-down", zwei: true },
      { rolle: "in", name: (p) => `GPIO${p}->IDR`, hilfe: "Input Data – nur lesen (? = schwebt)" },
    ],
    portText: (p) => `GPIO${p} hat 16 Pins (P${p}0 … P${p}15). MODER und PUPDR brauchen 2 Bit je Pin, ODR und IDR 1 Bit.`,
    pinName: (p, b) => `P${p}${b}`,
  },
};

// Texte zu den Bussen (Beispielcode wird je Board angepasst)
export const BUSSE = {
  uart: {
    titel: "UART – serielle Schnittstelle",
    text: `Zwei Geräte, zwei Leitungen, kein Takt: Jede Seite sendet auf <b>TX</b> und empfängt auf <b>RX</b> –
      deshalb werden die Leitungen <b>über Kreuz</b> verbunden (TX → RX). Weil kein Takt mitläuft, müssen beide dieselbe
      <b>Baudrate</b> einstellen (z. B. 9600 Bit/s). Jedes Byte steckt in einem Rahmen: <b>Startbit</b> (LOW),
      8 Datenbits mit dem <b>niederwertigsten Bit zuerst</b>, <b>Stoppbit</b> (HIGH). In Ruhe ist die Leitung HIGH.`,
    code: (s) => `void setup() {
  ${s}.begin(9600);        // 9600 Bit/s, 8N1
}

void loop() {
  ${s}.print('A');         // sendet 0x41 auf TX
  if (${s}.available()) {  // Byte auf RX angekommen?
    char c = ${s}.read();
    ${s}.println(c);
  }
  delay(1000);
}`,
  },
  i2c: {
    titel: "I²C – Zweidraht-Bus",
    text: `Zwei Leitungen für <b>viele Geräte</b>: <b>SDA</b> (Daten) und <b>SCL</b> (Takt, vom Master erzeugt).
      Jeder Slave hat eine <b>7-Bit-Adresse</b> (z. B. 0x27 für ein LCD, 0x76 für einen BME280).
      Ablauf: <b>Start</b> (SDA fällt, während SCL HIGH ist) → Adresse + R/W-Bit → <b>ACK</b> vom Slave (zieht SDA auf LOW) →
      Datenbytes, jeweils mit ACK → <b>Stopp</b> (SDA steigt, während SCL HIGH ist). Das höchstwertige Bit kommt zuerst.`,
    hinweis: "Die Leitungen sind Open-Drain: Geräte ziehen nur auf LOW, Pull-up-Widerstände (meist 4,7 kΩ) ziehen auf HIGH. Viele Module haben sie schon drauf.",
    code: () => `#include <Wire.h>

void setup() {
  Wire.begin();                    // Arduino ist Master
}

void loop() {
  Wire.beginTransmission(0x27);    // Adresse des Slaves
  Wire.write(0x41);                // ein Datenbyte
  byte fehler = Wire.endTransmission(); // 0 = ACK erhalten
  delay(1000);
}`,
  },
  spi: {
    titel: "SPI – schneller Vierdraht-Bus",
    text: `Vier Leitungen, <b>Vollduplex</b>: Mit jedem Taktimpuls auf <b>SCK</b> schiebt der Master ein Bit über
      <b>MOSI</b> hinaus und bekommt gleichzeitig ein Bit über <b>MISO</b> zurück. Welcher Slave antwortet, bestimmt die
      <b>SS</b>-Leitung (Chip Select, LOW = ausgewählt) – jeder Slave braucht eine eigene. Im <b>Modus 0</b> wird bei
      steigender Flanke gelesen, das höchstwertige Bit kommt zuerst.`,
    hinweis: "Typisch für SD-Karten, Displays und RFID-Leser (RC522).",
    code: (cs) => `#include <SPI.h>
const int CS = ${cs};

void setup() {
  pinMode(CS, OUTPUT);
  digitalWrite(CS, HIGH);           // kein Slave ausgewählt
  SPI.begin();
}

void loop() {
  SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0));
  digitalWrite(CS, LOW);            // Slave auswählen
  byte antwort = SPI.transfer(0x41);// senden und gleichzeitig empfangen
  digitalWrite(CS, HIGH);
  SPI.endTransaction();
  delay(1000);
}`,
  },
};
