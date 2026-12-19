# Arduino Uno – Digitaler Zwilling

Interaktive 3D-Seite zum Arduino Uno R3 (ATmega328P) für den Unterricht – im Design von „pib 4 – Digitaler Zwilling“.

- **3D-Board**: Pins anklicken, Ansicht drehen/zoomen. Eine Linie zeigt, an welchem Beinchen des ATmega328P der Pin hängt.
- **Steckbrief je Pin**: Digital, Analog, PWM, Interrupt, UART, I²C, SPI; Port und Bit, IC-Pin, ADC-Kanal, Timer, PCINT.
- **Register**: DDRx, PORTx und PINx mit markiertem Bit – Bits anklicken, Pegel von außen anlegen, passender C-Code wird erzeugt.
- **Ausprobieren**: analogRead mit Spannungsregler, PWM mit Signalverlauf, externer Interrupt mit Taster und Flankenmodus.
- **Bussysteme**: UART, I²C, SPI mit Erklärung, eigenem Byte, Signaldiagramm zum Abspielen und Beispielcode.

## Starten
Wegen der JavaScript-Module nicht per Doppelklick öffnen, sondern über einen Webserver, z. B. im Ordner:

    python -m http.server 8000

und dann http://localhost:8000 aufrufen – oder einfach als GitHub-Pages-Repo veröffentlichen.

Dateien: `index.html` (Oberfläche), `app.js` (3D und Logik), `pins.js` (alle Pindaten – hier lässt sich alles anpassen),
`lib/` (three.js r170, OrbitControls, Farbschema-Schalter), `img/` (Logo, Favicon).
