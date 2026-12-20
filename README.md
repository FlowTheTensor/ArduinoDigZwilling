# Arduino – Digitaler Zwilling

Interaktive 3D-Seite zu vier Arduino-Boards für den Unterricht an der Jakob-Preh-Schule – im Design von „pib 4 – Digitaler Zwilling“.

**▶ Direkt im Browser öffnen:** https://flowthetensor.github.io/ArduinoDigZwilling/

| Board | Controller | Direkt-Link |
|---|---|---|
| UNO R3 | ATmega328P (AVR, 8 Bit, 5 V) | [#uno](https://flowthetensor.github.io/ArduinoDigZwilling/#uno) |
| MEGA 2560 | ATmega2560 (AVR, 8 Bit, 5 V) | [#mega](https://flowthetensor.github.io/ArduinoDigZwilling/#mega) |
| NANO R4 | Renesas RA4M1 (ARM Cortex-M4, 5 V) | [#nano](https://flowthetensor.github.io/ArduinoDigZwilling/#nano) |
| UNO Q | STM32U585 (ARM Cortex-M33, 3,3 V) + Qualcomm QRB2210 (Linux) | [#unoq](https://flowthetensor.github.io/ArduinoDigZwilling/#unoq) |

## Was die Seite kann

- **Board-Auswahl** oben rechts. Die Wahl steht auch in der Adresse (`#mega` …) – so lassen sich Links für die Klasse verschicken.
- **3D-Board aus den offiziellen CAD-Daten**: Platinenumriss, Bohrungen und alle Bauteile liegen genau dort, wo sie auf dem echten Board sitzen – auch die kleinen Widerstände, Kondensatoren, Dioden und Ferrite. Mit der Maus über ein Bauteil fahren zeigt, was es ist und wozu es dient; ein Klick öffnet die Info im Bedienfeld.
- **Ober- und Unterseite**: Knopf „↻ Unterseite“ dreht das Board um (wichtig beim UNO Q, dessen Mikrocontroller unten sitzt).
- **Steckbrief je Pin**: Digital, Analog, PWM, Interrupt, UART, I²C, SPI; Port und Bit, Pin-Nummer am Controller (mit Linie zum Beinchen), ADC, Timer, Interrupt-Quelle.
- **Register je Controller-Familie** zum Anklicken, mit passendem C-Code:
  - AVR (Uno, Mega): `DDRx`, `PORTx`, `PINx`
  - Renesas RA (Nano R4): `PORTn.PDR`, `PODR`, `PIDR`, Pull-up über `PmnPFS.PCR`
  - STM32 (UNO Q): `GPIOx->MODER`, `ODR`, `PUPDR`, `IDR`
- **Ausprobieren**: analogRead mit Spannungsregler (10 und 14 Bit), PWM mit Signalverlauf, externer Interrupt mit Taster und Flankenmodus.
- **Bussysteme** UART, I²C und SPI mit Erklärung, eigenem Byte, Signaldiagramm zum Abspielen (die Pins blinken im 3D-Modell mit) und Beispielcode für das gewählte Board.
- **Quellen** sind ausschließlich im Pin-Steckbrief sichtbar. Die Links führen zu den Herstellerunterlagen. Beim Pin und bei den Registern stehen Suchbegriffe für die Dokumente dabei.
- **Hell/Dunkel-Schalter**, gemeinsame Einstellung mit den anderen Lernsituationen.

## Lokal starten

Wegen der JavaScript-Module nicht per Doppelklick öffnen, sondern über einen kleinen Webserver im Ordner:

    python -m http.server 8000

und dann http://localhost:8000 aufrufen.

## Daten neu erzeugen

`boards.js` wird aus den offiziellen CAD-Dateien erzeugt, die im Ordner `Sources/` liegen
(Download von [docs.arduino.cc](https://docs.arduino.cc), Lizenz CC BY-SA 4.0):

    pip install olefile
    python werkzeuge/build.py

Gelesen werden Eagle (`.brd`, Uno und Mega), Altium (`PCB.PcbDoc`, Nano R4) und die IPC-D-356-Netzliste (UNO Q).
Die Pin-Zuordnungen und Erklärtexte stehen in `werkzeuge/build.py` und lassen sich dort anpassen.
Der Ordner `Sources/` muss nicht mit veröffentlicht werden.

## Veröffentlichung

GitHub Pages: Settings → Pages → Deploy from a branch → `main`, Ordner `/ (root)`.
Jeder Push auf `main` aktualisiert die Seite nach ein bis zwei Minuten.

## Dateien

| Datei / Ordner | Inhalt |
|---|---|
| `index.html` | Oberfläche und Design |
| `app.js` | 3D-Aufbau, Register-Simulation, Signaldiagramme |
| `boards.js` | alle Board-Daten (automatisch erzeugt) |
| `pins.js` | gemeinsame Definitionen: Fähigkeiten, Register je Controller-Familie, Bus-Texte |
| `quellen.js` | Herstellerdokumente und Zuordnung zu den vier Boards |
| `werkzeuge/` | `build.py`, `lesen.py` (CAD-Leser), `uno_pins.json` |
| `lib/` | three.js r170, OrbitControls, Farbschema-Schalter |
| `img/` | Schullogo, Favicon |

Ohne Internetzugang greifen Ersatzschriften statt der Google Fonts; alles andere läuft offline.

Die Quellenlinks benötigen Internetzugang. Die Dokumente sind nach Board und Controller zugeordnet. Einzelne Pin- und Bauteilzuordnungen wurden für diese Erweiterung nicht unabhängig gegen die Herstellerunterlagen geprüft. Für konkrete elektrische Grenzwerte und Verdrahtung die jeweilige Board-Dokumentation und das Datenblatt heranziehen.

Die Leiterplattendaten stammen von Arduino (CC BY-SA 4.0). Die 3D-Darstellung ist vereinfacht: Bauteile als Quader in echter Lage und Größe, Steckleisten bewusst flacher als in echt.

## Lizenz

[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de) – Namensnennung: Christoph Rothaug, Jakob-Preh-Schule Bad Neustadt.
Ausgenommen: Board-Daten (`Sources/`, `boards.js`) CC BY-SA 4.0 von Arduino, `lib/` (three.js) MIT, Schullogo in `img/`. Details in [LICENSE](LICENSE).

---
Christoph Rothaug · Jakob-Preh-Schule Bad Neustadt · [bsnes.de](https://www.bsnes.de)
