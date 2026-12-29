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

## Labor: Steckplatine mit Code

**▶ Labor öffnen:** https://flowthetensor.github.io/ArduinoDigZwilling/labor.html – oder oben auf **LABOR** klicken.

- **Steckbrett** unter dem gewählten Board, dazu **Kabel** (8 Farben), **LEDs** (5 Farben), **Widerstände** (220 Ω … 10 kΩ, mit Farbringen) und **Taster mit vier Beinen**. Werkzeug wählen und zwei Löcher anklicken; bei der LED zuerst die Anode (+). Der Taster braucht nur einen Klick und sitzt am besten über der Mittelrinne.
- **Steckbrett-Größe**: Mit **+** und **−** an der rechten Kante des Steckbretts wird es um 5 Spalten länger oder kürzer (10 bis 100 Spalten). Kürzer geht nur, wenn in den wegfallenden Spalten nichts steckt.
- **Bedienung**: Bauteile anklicken wählt sie aus, ziehen verschiebt sie (bei Kabeln am Ende ziehen versetzt nur dieses Ende), **Entf** löscht. Die rote Tasterkappe anklicken drückt den Taster – mit jedem Werkzeug. **Strg+Z** / **Strg+Y** macht rückgängig bzw. wiederholt, **Esc** schaltet zurück auf Auswahl. Kurztasten: A, K, L, W, T.
- **2D und 3D**: Umschalter oben rechts in der Ansicht (Standard: 3D). Beide Ansichten können alles. Beim Ziehen eines Bauteils leuchten die Löcher grün, mit denen es verbunden wird.
- **Editor-Bereich anpassen**: Den Rand links neben dem Editor und die Leiste unter dem Editor ziehen. **⧉ Abdocken** macht aus Editor und Monitor ein freies Fenster: Titelleiste ziehen verschiebt es, an den Rändern lässt es sich größer ziehen, Doppelklick maximiert.
- Die **TX- und RX-LEDs** am Board blinken bei `Serial`-Ausgaben bzw. wenn Text an den Arduino gesendet wird.
- Beim Überfahren eines Lochs leuchten **alle verbundenen Löcher** auf – und bei laufendem Sketch steht die Spannung dabei.
- **Sketch schreiben und ausführen**: Arduino-Befehle wie `pinMode`, `digitalWrite`, `digitalRead`, `analogWrite` (PWM), `analogRead`, `delay`, `millis`, `Serial`, `attachInterrupt`; Variablen, Funktionen, Felder, `#define`. `int`-Division und Überlauf verhalten sich wie auf dem Controller (beim AVR 16-Bit-`int`). Bei Uno und Mega gehen auch die Register `DDRx`, `PORTx`, `PINx`.
- **Taster normal oder mit Pull-up**: mit 10-kΩ-Pull-down an 5 V (gedrückt = HIGH) oder gegen GND mit `INPUT_PULLUP` (gedrückt = LOW). Ein offener Eingang liest zufällig 0 oder 1 – wie in echt.
- **Elektrische Rechnung**: Ströme durch LEDs und Widerstände werden berechnet. Ohne Vorwiderstand **brennt die LED durch**, ein überlasteter Pin und ein Kurzschluss werden gemeldet. Am UNO Q (3,3 V) leuchtet dieselbe LED schwächer. Seine eingebaute LED (`LED_BUILTIN`) leuchtet wie beim echten Board bei LOW.
- **Fehlermeldungen mit Zeilennummer**, z. B. bei fehlendem Semikolon oder Tippfehler.
- **Beispiele**: Blink, LED mit Vorwiderstand, PWM-Dimmen, Taster mit Pull-down, Taster mit `INPUT_PULLUP`, Ampel, Interrupt-Zähler, Register-Blink, Fußgängerampel (Aufbau mit Pull-up oder Pull-down), erste Schritte in Assembler.
- **Lösungen für Lehrkräfte**: Mit `labor.html?loesungen` erscheinen zusätzlich Lösungen zur Fußgängerampel (mit `delay`, mit Interrupt bei Pull-up und Pull-down, in Assembler). Ohne den Zusatz sehen die Schüler sie nicht.
- Schaltung und Code bleiben im Browser gespeichert; **⇩ Speichern** und **⇧ Öffnen** tauschen sie als Datei aus (z. B. zum Abgeben).

## Inline-Assembler (nur UNO)

Im Labor lässt sich der UNO auch in Assembler programmieren – mit `asm volatile("…");` wie in der Arduino-IDE.

- Befehle in `setup()` und `loop()`, Unterprogramme auch **außerhalb aller Funktionen** (z. B. ein eigenes `delay:` mit `rcall`/`ret`). Labels gelten im ganzen Programm.
- Der Simulator rechnet den ATmega328P nach: 32 Register, Statusregister **SREG** mit allen Flags, Stapel, und er **zählt die Takte bei 16 MHz**. Eine selbst geschriebene Zählschleife dauert deshalb so lange wie auf dem echten Board.
- Unterstützt werden die üblichen Befehle, u. a. `sbi`, `cbi`, `in`, `out`, `ldi`, `mov`, `andi`, `ori`, `cpi`, `cp`, `add`, `sub`, `inc`, `dec`, `lsl`, `lsr`, `breq`, `brne`, `brcs`/`brlo`, `brcc`/`brsh`, `rjmp`, `rcall`, `ret`, `push`, `pop`, `sbis`/`sbic`, `nop`, `sei`/`cli`, `lds`/`sts`.
- **Fehler wie beim echten Assembler**, auf Deutsch und mit Zeile: `ldi` mit r0–r15, `sbi` mit einer Adresse über 0x1F, unbekanntes Label, Label doppelt, `PORTD` statt `0x0B`, fehlendes `ret`, Stapelüberlauf.
- Operanden wie `"I" (_SFR_IO_ADDR(PORTD))` werden eingesetzt.
- Externe Interrupts auch über Register: `EICRA`, `EIMSK`, `sei()` und `ISR(INT0_vect) { … }`.
- Rechts erscheint bei Assembler-Code die Anzeige **AVR-Register** (r16–r31, SREG, Stapelzeiger, Takte). Unter „Assembler auf dem UNO“ stehen die Port-Adressen und die wichtigsten Befehle.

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
| `labor.html`, `labor/` | Labor: Steckbrett (`schaltung.js`), Sketch-Ausführung (`sketch.js`), 2D- und 3D-Ansicht, Beispiele |
| `labor/avr.js` | Inline-Assembler für den UNO: Assembler und Befehls-Interpreter des ATmega328P |
| `board3d.js` | 3D-Aufbau eines Boards für das Labor |
| `lib/codemirror/`, `lib/acorn.js` | Code-Editor CodeMirror 5 und Acorn für Syntaxfehler (MIT-Lizenz) |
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
