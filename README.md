# Arduino Uno – Digitaler Zwilling

Interaktive 3D-Seite zum Arduino Uno R3 (ATmega328P) für den Unterricht an der Jakob-Preh-Schule – im Design von „pib 4 – Digitaler Zwilling“.

**▶ Direkt im Browser öffnen:** https://flowthetensor.github.io/ArduinoDigZwilling/

## Was die Seite kann

- **3D-Board**: Pins anklicken, Ansicht drehen und zoomen. Eine leuchtende Linie zeigt, an welchem Beinchen des ATmega328P der Pin hängt.
- **Filter**: Digital, Analog, PWM, Interrupt, UART, I²C, SPI oder Versorgung – die passenden Pins leuchten farbig.
- **Steckbrief je Pin**: Fähigkeiten, Arduino-Nummer, Port und Bit, IC-Pin, ADC-Kanal, Timer und PWM-Frequenz, externer Interrupt, Pin-Change-Interrupt (PCINT/PCMSK).
- **Register**: DDRx, PORTx und PINx mit markiertem Bit. Bits anklicken, Pegel von außen anlegen (offen, Taster nach GND, 5 V) – der passende C-Code wird mitgeschrieben. D13 schaltet die LED „L“.
- **Ausprobieren**: analogRead mit Spannungsregler, PWM mit Signalverlauf, externer Interrupt an D2/D3 mit Taster, Flankenmodus und ISR-Zähler.
- **Bussysteme**: UART, I²C und SPI mit Erklärung, eigenem Byte, Signaldiagramm zum Abspielen (die Pins blinken im 3D-Modell mit) und Beispielcode.
- **Hell/Dunkel-Schalter** oben rechts, gemeinsame Einstellung mit den anderen Lernsituationen.

## Lokal starten

Wegen der JavaScript-Module nicht per Doppelklick öffnen, sondern über einen kleinen Webserver im Ordner:

    python -m http.server 8000

und dann http://localhost:8000 aufrufen.

## Veröffentlichung

Die Seite läuft über GitHub Pages (Settings → Pages → Deploy from a branch → `main`, Ordner `/ (root)`).
Jeder Push auf `main` aktualisiert die Seite nach ein bis zwei Minuten.

## Dateien

| Datei / Ordner | Inhalt |
|---|---|
| `index.html` | Oberfläche und Design |
| `app.js` | 3D-Modell, Register-Simulation, Signaldiagramme |
| `pins.js` | alle Pindaten, Registeradressen und Bus-Erklärungen – hier lassen sich Texte bequem anpassen |
| `lib/` | three.js r170, OrbitControls, Farbschema-Schalter |
| `img/` | Schullogo, Favicon |

Ohne Internetzugang greifen Ersatzschriften statt der Google Fonts; alles andere läuft offline.

---
Christoph Rothaug · Jakob-Preh-Schule Bad Neustadt · [bsnes.de](https://www.bsnes.de)
