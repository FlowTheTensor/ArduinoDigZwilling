// =============================================================================
// pins.js – Daten aller Anschlüsse des Arduino Uno R3 (ATmega328P)
// Lage auf der Platine in mm, Ursprung unten links (USB-Buchse links oben).
// =============================================================================

// Port-Register des ATmega328P (Adressen im I/O-Bereich bzw. Datenspeicher)
export const PORTS = {
  B: { ddr: "DDRB", port: "PORTB", pin: "PINB", adr: { PIN: "0x23", DDR: "0x24", PORT: "0x25" },
       bits: ["D8", "D9", "D10", "D11", "D12", "D13", "XTAL1", "XTAL2"] },
  C: { ddr: "DDRC", port: "PORTC", pin: "PINC", adr: { PIN: "0x26", DDR: "0x27", PORT: "0x28" },
       bits: ["A0", "A1", "A2", "A3", "A4", "A5", "RESET", "–"] },
  D: { ddr: "DDRD", port: "PORTD", pin: "PIND", adr: { PIN: "0x29", DDR: "0x2A", PORT: "0x2B" },
       bits: ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"] },
};

// Fähigkeiten, nach denen gefiltert werden kann
export const FAEHIGKEITEN = {
  digital: { name: "Digital", farbe: "#3dff9a", text: "Kann als digitaler Eingang oder Ausgang benutzt werden (pinMode, digitalWrite, digitalRead)." },
  analog:  { name: "Analog",  farbe: "#ffbf3c", text: "Analog-Eingang des 10-Bit-ADC: analogRead() liefert 0 … 1023 für 0 … 5 V." },
  pwm:     { name: "PWM",     farbe: "#ff3448", text: "Hardware-PWM: analogWrite(pin, 0…255) erzeugt ein Rechtecksignal mit einstellbarem Tastgrad." },
  int:     { name: "Interrupt", farbe: "#c77dff", text: "Externer Interrupt (INT0/INT1): attachInterrupt(digitalPinToInterrupt(pin), isr, modus)." },
  uart:    { name: "UART",    farbe: "#38c6ff", text: "Serielle Schnittstelle (RX/TX) – auch mit dem USB-Chip verbunden." },
  i2c:     { name: "I²C",     farbe: "#6f86ff", text: "I²C-Bus (TWI) mit SDA und SCL – Bibliothek Wire." },
  spi:     { name: "SPI",     farbe: "#ff8fd0", text: "SPI-Bus mit MOSI, MISO, SCK, SS – Bibliothek SPI." },
  power:   { name: "Versorgung", farbe: "#8193a6", text: "Spannungsversorgung, Masse oder Referenz – kein programmierbarer Pin." },
};

const Y_OBEN = 50.8, Y_UNTEN = 2.54;

// typ: "io" = programmierbarer Pin, "power" = Versorgung
export const PINS = [
  // ---- obere Leiste, 10-polig ------------------------------------------------
  { id: "SCL", x: 18.80, y: Y_OBEN, typ: "io", port: "C", bit: 5, chip: 28, arduino: 19, kopie: "A5",
    f: ["digital", "analog", "i2c"], alt: "SCL / ADC5 / PCINT13",
    info: "Taktleitung des I²C-Busses. Elektrisch derselbe Anschluss wie A5 – nur zusätzlich oben herausgeführt, damit neuere Shields ihn finden." },
  { id: "SDA", x: 21.34, y: Y_OBEN, typ: "io", port: "C", bit: 4, chip: 27, arduino: 18, kopie: "A4",
    f: ["digital", "analog", "i2c"], alt: "SDA / ADC4 / PCINT12",
    info: "Datenleitung des I²C-Busses. Elektrisch derselbe Anschluss wie A4." },
  { id: "AREF", x: 23.88, y: Y_OBEN, typ: "power", chip: 21, f: ["power"], alt: "Analog-Referenz",
    info: "Externe Referenzspannung für den ADC. Nur mit analogReference(EXTERNAL) benutzen und nie mehr als 5 V anlegen." },
  { id: "GND", key: "GND_O", x: 26.42, y: Y_OBEN, typ: "power", chip: 8, f: ["power"], alt: "Masse",
    info: "Masse (0 V). Alle Schaltungen müssen eine gemeinsame Masse mit dem Arduino haben." },
  { id: "D13", x: 28.96, y: Y_OBEN, typ: "io", port: "B", bit: 5, chip: 19, arduino: 13,
    f: ["digital", "spi"], alt: "SCK / PCINT5", led: true,
    info: "Hier hängt die eingebaute LED „L“. Gleichzeitig der SPI-Takt SCK." },
  { id: "D12", x: 31.50, y: Y_OBEN, typ: "io", port: "B", bit: 4, chip: 18, arduino: 12,
    f: ["digital", "spi"], alt: "MISO / PCINT4",
    info: "SPI: Master In, Slave Out – hier kommen die Daten vom Slave zum Arduino." },
  { id: "D11", x: 34.04, y: Y_OBEN, typ: "io", port: "B", bit: 3, chip: 17, arduino: 11,
    f: ["digital", "pwm", "spi"], alt: "MOSI / OC2A / PCINT3", timer: "Timer2 (OC2A)", hz: 490,
    info: "SPI: Master Out, Slave In. Außerdem PWM-Ausgang von Timer 2." },
  { id: "D10", x: 36.58, y: Y_OBEN, typ: "io", port: "B", bit: 2, chip: 16, arduino: 10,
    f: ["digital", "pwm", "spi"], alt: "SS / OC1B / PCINT2", timer: "Timer1 (OC1B)", hz: 490,
    info: "SPI: Slave Select. Muss als Ausgang geschaltet sein, damit der Arduino SPI-Master bleibt." },
  { id: "D9", x: 39.12, y: Y_OBEN, typ: "io", port: "B", bit: 1, chip: 15, arduino: 9,
    f: ["digital", "pwm"], alt: "OC1A / PCINT1", timer: "Timer1 (OC1A)", hz: 490,
    info: "PWM-Ausgang von Timer 1 (16 Bit). Die Servo-Bibliothek belegt Timer 1 – dann geht hier und an D10 kein analogWrite." },
  { id: "D8", x: 41.66, y: Y_OBEN, typ: "io", port: "B", bit: 0, chip: 14, arduino: 8,
    f: ["digital"], alt: "ICP1 / CLKO / PCINT0",
    info: "Rein digitaler Pin. Eingang „Input Capture“ von Timer 1 – damit lassen sich Pulslängen genau messen." },
  // ---- obere Leiste, 8-polig -------------------------------------------------
  { id: "D7", x: 45.72, y: Y_OBEN, typ: "io", port: "D", bit: 7, chip: 13, arduino: 7,
    f: ["digital"], alt: "AIN1 / PCINT23",
    info: "Rein digitaler Pin. Negativer Eingang des Analog-Komparators." },
  { id: "D6", x: 48.26, y: Y_OBEN, typ: "io", port: "D", bit: 6, chip: 12, arduino: 6,
    f: ["digital", "pwm"], alt: "OC0A / AIN0 / PCINT22", timer: "Timer0 (OC0A)", hz: 980,
    info: "PWM von Timer 0 mit ca. 980 Hz. Timer 0 zählt auch millis() und delay()." },
  { id: "D5", x: 50.80, y: Y_OBEN, typ: "io", port: "D", bit: 5, chip: 11, arduino: 5,
    f: ["digital", "pwm"], alt: "OC0B / T1 / PCINT21", timer: "Timer0 (OC0B)", hz: 980,
    info: "PWM von Timer 0 mit ca. 980 Hz." },
  { id: "D4", x: 53.34, y: Y_OBEN, typ: "io", port: "D", bit: 4, chip: 6, arduino: 4,
    f: ["digital"], alt: "XCK / T0 / PCINT20",
    info: "Rein digitaler Pin. Externer Takteingang für Timer 0." },
  { id: "D3", x: 55.88, y: Y_OBEN, typ: "io", port: "D", bit: 3, chip: 5, arduino: 3,
    f: ["digital", "pwm", "int"], alt: "INT1 / OC2B / PCINT19", timer: "Timer2 (OC2B)", hz: 490, irq: "INT1 (Nummer 1)",
    info: "Externer Interrupt INT1 und PWM-Ausgang von Timer 2." },
  { id: "D2", x: 58.42, y: Y_OBEN, typ: "io", port: "D", bit: 2, chip: 4, arduino: 2,
    f: ["digital", "int"], alt: "INT0 / PCINT18", irq: "INT0 (Nummer 0)",
    info: "Externer Interrupt INT0 – der klassische Pin für Taster oder Drehgeber mit attachInterrupt()." },
  { id: "D1", x: 60.96, y: Y_OBEN, typ: "io", port: "D", bit: 1, chip: 3, arduino: 1,
    f: ["digital", "uart"], alt: "TXD / PCINT17",
    info: "UART-Sendeleitung (TX). Hängt über einen Widerstand am USB-Wandler – beim Hochladen nichts anschließen." },
  { id: "D0", x: 63.50, y: Y_OBEN, typ: "io", port: "D", bit: 0, chip: 2, arduino: 0,
    f: ["digital", "uart"], alt: "RXD / PCINT16",
    info: "UART-Empfangsleitung (RX). Belegt, solange der serielle Monitor benutzt wird." },
  // ---- untere Leiste: Versorgung ---------------------------------------------
  { id: "NC", x: 27.94, y: Y_UNTEN, typ: "power", f: ["power"], alt: "nicht belegt",
    info: "Reserviert für künftige Erweiterungen – nicht angeschlossen." },
  { id: "IOREF", x: 30.48, y: Y_UNTEN, typ: "power", f: ["power"], alt: "I/O-Referenz (5 V)",
    info: "Zeigt Shields die Logikspannung des Boards an. Beim Uno 5 V." },
  { id: "RESET", x: 33.02, y: Y_UNTEN, typ: "power", port: "C", bit: 6, chip: 1, f: ["power"], alt: "RESET / PC6 / PCINT14",
    info: "Low-aktiv: kurz auf GND ziehen startet den Mikrocontroller neu – wie der Reset-Taster. Bit 6 von Port C, aber durch die Fuses als Reset belegt." },
  { id: "3V3", x: 35.56, y: Y_UNTEN, typ: "power", f: ["power"], alt: "3,3 V, max. 50 mA",
    info: "3,3-V-Ausgang des Spannungsreglers, höchstens 50 mA. Für Sensoren, die nur 3,3 V vertragen." },
  { id: "5V", x: 38.10, y: Y_UNTEN, typ: "power", chip: 7, f: ["power"], alt: "5 V",
    info: "Geregelte 5 V – aus USB oder aus dem Spannungsregler. Nicht für Motoren!" },
  { id: "GND", key: "GND_U1", x: 40.64, y: Y_UNTEN, typ: "power", chip: 8, f: ["power"], alt: "Masse", info: "Masse (0 V)." },
  { id: "GND", key: "GND_U2", x: 43.18, y: Y_UNTEN, typ: "power", chip: 22, f: ["power"], alt: "Masse", info: "Masse (0 V)." },
  { id: "VIN", x: 45.72, y: Y_UNTEN, typ: "power", f: ["power"], alt: "Eingangsspannung 7 … 12 V",
    info: "Spannung von der Hohlbuchse (hinter der Schutzdiode). Hier kann man das Board auch mit 7 … 12 V versorgen." },
  // ---- untere Leiste: analog -------------------------------------------------
  { id: "A0", x: 50.80, y: Y_UNTEN, typ: "io", port: "C", bit: 0, chip: 23, arduino: 14, adc: 0,
    f: ["digital", "analog"], alt: "ADC0 / PCINT8", info: "Analog-Eingang 0. Kann auch als digitaler Pin 14 benutzt werden." },
  { id: "A1", x: 53.34, y: Y_UNTEN, typ: "io", port: "C", bit: 1, chip: 24, arduino: 15, adc: 1,
    f: ["digital", "analog"], alt: "ADC1 / PCINT9", info: "Analog-Eingang 1 (digital: Pin 15)." },
  { id: "A2", x: 55.88, y: Y_UNTEN, typ: "io", port: "C", bit: 2, chip: 25, arduino: 16, adc: 2,
    f: ["digital", "analog"], alt: "ADC2 / PCINT10", info: "Analog-Eingang 2 (digital: Pin 16)." },
  { id: "A3", x: 58.42, y: Y_UNTEN, typ: "io", port: "C", bit: 3, chip: 26, arduino: 17, adc: 3,
    f: ["digital", "analog"], alt: "ADC3 / PCINT11", info: "Analog-Eingang 3 (digital: Pin 17)." },
  { id: "A4", x: 60.96, y: Y_UNTEN, typ: "io", port: "C", bit: 4, chip: 27, arduino: 18, adc: 4, kopie: "SDA",
    f: ["digital", "analog", "i2c"], alt: "ADC4 / SDA / PCINT12", info: "Analog-Eingang 4 und zugleich I²C-Daten (SDA)." },
  { id: "A5", x: 63.50, y: Y_UNTEN, typ: "io", port: "C", bit: 5, chip: 28, arduino: 19, adc: 5, kopie: "SCL",
    f: ["digital", "analog", "i2c"], alt: "ADC5 / SCL / PCINT13", info: "Analog-Eingang 5 und zugleich I²C-Takt (SCL)." },
  // ---- ICSP-Stecker des ATmega328P (2×3) -------------------------------------
  { id: "MISO", key: "ICSP1", x: 63.9, y: 29.2, typ: "io", port: "B", bit: 4, chip: 18, kopie: "D12", icsp: 1,
    f: ["spi"], alt: "ICSP 1 – MISO", info: "ICSP-Stecker Pin 1: SPI-MISO, verbunden mit D12. Zum Programmieren ohne Bootloader." },
  { id: "5V", key: "ICSP2", x: 66.44, y: 29.2, typ: "power", icsp: 2, f: ["power"], alt: "ICSP 2 – VCC", info: "ICSP-Stecker Pin 2: 5 V." },
  { id: "SCK", key: "ICSP3", x: 63.9, y: 26.66, typ: "io", port: "B", bit: 5, chip: 19, kopie: "D13", icsp: 3,
    f: ["spi"], alt: "ICSP 3 – SCK", info: "ICSP-Stecker Pin 3: SPI-Takt, verbunden mit D13." },
  { id: "MOSI", key: "ICSP4", x: 66.44, y: 26.66, typ: "io", port: "B", bit: 3, chip: 17, kopie: "D11", icsp: 4,
    f: ["spi"], alt: "ICSP 4 – MOSI", info: "ICSP-Stecker Pin 4: SPI-MOSI, verbunden mit D11." },
  { id: "RST", key: "ICSP5", x: 63.9, y: 24.12, typ: "power", icsp: 5, f: ["power"], alt: "ICSP 5 – RESET", info: "ICSP-Stecker Pin 5: Reset des ATmega328P." },
  { id: "GND", key: "ICSP6", x: 66.44, y: 24.12, typ: "power", icsp: 6, f: ["power"], alt: "ICSP 6 – GND", info: "ICSP-Stecker Pin 6: Masse." },
];
PINS.forEach((p) => { if (!p.key) p.key = p.id; });

// Beinchen des ATmega328P im DIP-28-Gehäuse
export const CHIP = {
  1: "PC6 / RESET", 2: "PD0 / RXD", 3: "PD1 / TXD", 4: "PD2 / INT0", 5: "PD3 / INT1", 6: "PD4", 7: "VCC",
  8: "GND", 9: "PB6 / XTAL1", 10: "PB7 / XTAL2", 11: "PD5", 12: "PD6", 13: "PD7", 14: "PB0",
  15: "PB1", 16: "PB2 / SS", 17: "PB3 / MOSI", 18: "PB4 / MISO", 19: "PB5 / SCK", 20: "AVCC", 21: "AREF",
  22: "GND", 23: "PC0 / ADC0", 24: "PC1 / ADC1", 25: "PC2 / ADC2", 26: "PC3 / ADC3", 27: "PC4 / SDA", 28: "PC5 / SCL",
};

// Bussysteme
export const BUSSE = {
  uart: {
    titel: "UART – serielle Schnittstelle",
    pins: ["D0", "D1"],
    rollen: { D0: "RX – empfangen", D1: "TX – senden" },
    text: `Zwei Geräte, zwei Leitungen, kein Takt: Jede Seite sendet auf <b>TX</b> und empfängt auf <b>RX</b> –
      deshalb werden die Leitungen <b>über Kreuz</b> verbunden (TX → RX). Weil kein Takt mitläuft, müssen beide dieselbe
      <b>Baudrate</b> einstellen (z. B. 9600 Bit/s). Jedes Byte steckt in einem Rahmen: <b>Startbit</b> (LOW),
      8 Datenbits mit dem <b>niederwertigsten Bit zuerst</b>, <b>Stoppbit</b> (HIGH). In Ruhe ist die Leitung HIGH.`,
    hinweis: "Der Uno hat nur eine Hardware-UART. Sie hängt auch am USB-Chip – deshalb blinken RX/TX beim Hochladen und Serial.print().",
    code: `void setup() {
  Serial.begin(9600);        // 9600 Bit/s, 8N1
}

void loop() {
  Serial.print('A');         // sendet 0x41 auf D1 (TX)
  if (Serial.available()) {  // Byte auf D0 (RX) angekommen?
    char c = Serial.read();
    Serial.println(c);
  }
  delay(1000);
}`,
  },
  i2c: {
    titel: "I²C – Zweidraht-Bus",
    pins: ["A4", "A5", "SDA", "SCL"],
    rollen: { A4: "SDA – Daten", SDA: "SDA – Daten", A5: "SCL – Takt", SCL: "SCL – Takt" },
    text: `Zwei Leitungen für <b>viele Geräte</b>: <b>SDA</b> (Daten) und <b>SCL</b> (Takt, vom Master erzeugt).
      Jeder Slave hat eine <b>7-Bit-Adresse</b> (z. B. 0x27 für ein LCD, 0x76 für einen BME280).
      Ablauf: <b>Start</b> (SDA fällt, während SCL HIGH ist) → Adresse + R/W-Bit → <b>ACK</b> vom Slave (zieht SDA auf LOW) →
      Datenbytes, jeweils mit ACK → <b>Stopp</b> (SDA steigt, während SCL HIGH ist). Das höchstwertige Bit kommt zuerst.`,
    hinweis: "Die Leitungen sind Open-Drain: Geräte ziehen nur auf LOW, Pull-up-Widerstände (meist 4,7 kΩ) ziehen auf HIGH. Viele Module haben sie schon drauf.",
    code: `#include <Wire.h>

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
    pins: ["D10", "D11", "D12", "D13", "ICSP1", "ICSP3", "ICSP4"],
    rollen: { D10: "SS – Auswahl", D11: "MOSI – Daten zum Slave", D12: "MISO – Daten vom Slave", D13: "SCK – Takt",
      ICSP1: "MISO", ICSP3: "SCK", ICSP4: "MOSI" },
    text: `Vier Leitungen, <b>Vollduplex</b>: Mit jedem Taktimpuls auf <b>SCK</b> schiebt der Master ein Bit über
      <b>MOSI</b> hinaus und bekommt gleichzeitig ein Bit über <b>MISO</b> zurück. Welcher Slave antwortet, bestimmt die
      <b>SS</b>-Leitung (Chip Select, LOW = ausgewählt) – jeder Slave braucht eine eigene. Im <b>Modus 0</b> wird bei
      steigender Flanke gelesen, das höchstwertige Bit kommt zuerst. Bis zu 8 MHz auf dem Uno.`,
    hinweis: "Typisch für SD-Karten, Displays und RFID-Leser (RC522). Die SPI-Pins liegen auch auf dem ICSP-Stecker.",
    code: `#include <SPI.h>
const int CS = 10;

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
