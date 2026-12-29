# Erzeugt boards.js (alle Boards) aus den offiziellen CAD-Daten + Pin-Tabellen
# Aufruf im Projektordner:  python werkzeuge/build.py
# Liest die ZIP-Dateien aus Sources/ (von docs.arduino.cc) und schreibt boards.js neu.
# Benötigt:  pip install olefile
import json, re, math, glob, collections, sys, os, tempfile, zipfile
HIER = os.path.dirname(os.path.abspath(__file__))
PROJEKT = os.path.dirname(HIER)
sys.path.insert(0, HIER)
import lesen

SRC = tempfile.mkdtemp(prefix='arduino_cad_')
for z in glob.glob(os.path.join(PROJEKT, 'Sources', '*-cad-files.zip')):
    if '(' in os.path.basename(z): continue
    ziel = os.path.join(SRC, os.path.basename(z)[:-4]); os.makedirs(ziel, exist_ok=True)
    with zipfile.ZipFile(z) as f:
        f.extractall(ziel, [n for n in f.namelist() if not n.startswith('__MACOSX')])

# ---------------------------------------------------------------------------
# Hilfen
# ---------------------------------------------------------------------------
SUPPLY = re.compile(r'^(\+?\d+V\d*|\+?3V3|\+?5V|VCC.*|VDD.*|AVCC.*|VIN|\+?VBUS.*|USBVCC|PWR_.*|VREG_.*|5V_.*|VUCAP|DC_IN|AVDD.*|DVDD.*|VBAT.*|VCOIN|.*_3P3V|.*_1P8V|.*_3P8V|IOREF|VUSB.*|\+3V3|AREF.*|V_?USB.*|MCU_VREF\+)$', re.I)
GND = re.compile(r'^(GND|AGND|UGND|DGND|.*_GND|GND_.*|USB_SHIELD.*)$', re.I)
XTAL = re.compile(r'XT|XTAL|XIN|XOUT|OSC|XCIN|XCOUT', re.I)


def wertschoen(w):
    if not w: return ''
    w = w.strip()
    m = re.match(r'^(\d+(?:[.,]\d+)?)\s*([pnuµm]?)F?$', w, re.I)
    if m and re.search(r'[pnuµ]', w, re.I):
        e = {'p': 'pF', 'n': 'nF', 'u': 'µF', 'µ': 'µF', 'm': 'mF'}[m.group(2).lower()]
        return f"{m.group(1).replace('.', ',')} {e}"
    m = re.match(r'^(\d+)([kKmMR])(\d*)$', w)
    if m:
        z, e, r = m.groups(); z = z + (',' + r if r else '')
        return z + ' ' + {'k': 'kΩ', 'K': 'kΩ', 'M': 'MΩ', 'm': 'MΩ', 'R': 'Ω'}[e]
    return w


def wert_aus_desc(d):
    m = re.search(r'\b(\d+(?:\.\d+)?)(pF|nF|uF|µF)\b', d)
    if m: return m.group(1).replace('.', ',') + ' ' + m.group(2).replace('uF', 'µF')
    m = re.search(r'\bRES CHIP \d+ (\d+)([kKMR])(\d*)\b', d)
    if m:
        z, e, r = m.groups(); return z + (',' + r if r else '') + ' ' + {'k': 'kΩ', 'K': 'kΩ', 'M': 'MΩ', 'R': 'Ω'}[e]
    m = re.search(r'\bRES CHIP \d+ (\d+)\b', d)
    if m: return m.group(1) + ' Ω'
    m = re.search(r'(\d+(?:\.\d+)?)UH', d)
    if m: return m.group(1).replace('.', ',') + ' µH'
    return ''


def bbox(c):
    if c.get('bb'): return c['bb']
    P = c['pads']
    if not P: return None
    return [min(p['x'] - p['dx'] / 2 for p in P), min(p['y'] - p['dy'] / 2 for p in P),
            max(p['x'] + p['dx'] / 2 for p in P), max(p['y'] + p['dy'] / 2 for p in P)]


def r2(v): return round(v, 2)


class Netz:
    def __init__(self, comps):
        self.comps = comps
        self.netz = collections.defaultdict(list)
        for ref, c in comps.items():
            for p in c['pads']:
                if p['net']: self.netz[p['net']].append((ref, p))

    def nets(self, ref):
        return sorted({p['net'] for p in self.comps[ref]['pads'] if p['net']})

    def chip_pad(self, net, mcu, tiefe=2):
        """Pad des Controllers auf diesem Netz – notfalls über ein 2-poliges Bauteil (Widerstand) hinweg."""
        gesehen = {net}; stufe = [net]
        for _ in range(tiefe + 1):
            neu = []
            for n in stufe:
                for ref, p in self.netz.get(n, []):
                    if ref == mcu: return p
                for ref, p in self.netz.get(n, []):
                    c = self.comps[ref]
                    if len(c['pads']) == 2 and ref[0] in 'RL' and not ref.startswith('LED'):
                        for q in c['pads']:
                            if q['net'] and q['net'] not in gesehen and not GND.match(q['net']) and not SUPPLY.match(q['net']):
                                gesehen.add(q['net']); neu.append(q['net'])
            stufe = neu
        return None


# ---------------------------------------------------------------------------
# Texte zu Bauteilen
# ---------------------------------------------------------------------------
def info_auto(ref, c, N, leds):
    nets = N.nets(ref)
    sig = [n for n in nets if not GND.match(n) and not SUPPLY.match(n)]
    sup = [n for n in nets if SUPPLY.match(n)]
    gnd = [n for n in nets if GND.match(n)]
    w = wertschoen(c['wert']) or wert_aus_desc(c.get('desc', ''))
    pre = re.match(r'[A-Z]+', ref).group(0) if re.match(r'[A-Z]+', ref) else ref
    nachbar_led = lambda: any(r2_ in leds or 'LED' in (N.comps[r2_]['pkg'] + N.comps[r2_].get('desc', '')).upper()
                              for n in sig for r2_, _ in N.netz.get(n, []) if r2_ != ref)
    wt = f" {w}" if w else ''
    am_quarz = any(r_[0] == 'Y' for n in sig for r_, _ in N.netz.get(n, []))
    if pre == 'RN':
        return f"Widerstandsnetzwerk{wt}", f"Vier gleiche Widerstände in einem Gehäuse – spart Platz. Hier u. a. in den Leitungen {', '.join(sig[:4]) or '–'}."
    if pre == 'R':
        if any('USB' in n.upper() or n.upper() in ('D+', 'D-') for n in sig):
            return f"Widerstand{wt}", "Serienwiderstand in einer USB-Datenleitung: dämpft Reflexionen und schützt den USB-Chip."
        if (any(XTAL.search(n) for n in sig) or am_quarz) and len(sig) >= 2:
            return f"Widerstand{wt}", "Hochohmiger Widerstand parallel zum Quarz: hilft dem Oszillator beim Anschwingen."
        if nachbar_led():
            return f"Widerstand{wt}", "Vorwiderstand einer LED: begrenzt den Strom, damit die LED nicht durchbrennt."
        if any(re.search(r'CC\d', n) for n in sig) and gnd:
            return f"Widerstand{wt}", "Pull-down an einer CC-Leitung der USB-C-Buchse: meldet der Gegenseite, dass hier ein Gerät hängt, das Strom bekommen möchte."
        if sup and sig:
            return f"Widerstand{wt}", f"Pull-up-Widerstand: zieht {sig[0]} auf {sup[0]}, solange niemand die Leitung aktiv auf LOW zieht."
        if gnd and sig:
            return f"Widerstand{wt}", f"Pull-down-Widerstand: hält {sig[0]} auf LOW, solange nichts anderes treibt."
        if len(sig) == 2:
            return f"Widerstand{wt}", f"Widerstand zwischen {sig[0]} und {sig[1]} – als Schutz-, Serien- oder Teilerwiderstand."
        return f"Widerstand{wt}", "SMD-Widerstand zur Beschaltung der Elektronik."
    if pre in ('C', 'PC'):
        if pre == 'PC' or 'ELKO' in c['pkg'].upper() or 'PANASONIC' in c['pkg'].upper():
            return f"Elektrolytkondensator{wt}", "Großer Speicherkondensator: glättet die Versorgungsspannung und puffert Stromspitzen."
        if any('DTR' in n.upper() for n in sig) and any('RESET' in n.upper() for n in sig):
            return f"Kondensator{wt}", "Auto-Reset-Kondensator: Beim Öffnen der seriellen Verbindung erzeugt der USB-Chip über ihn einen kurzen Reset – so startet zum Hochladen der Bootloader."
        if (any(XTAL.search(n) for n in sig) or am_quarz) and gnd:
            return f"Kondensator{wt}", "Lastkondensator am Quarz: bestimmt zusammen mit dem Quarz die genaue Schwingfrequenz."
        if any('UCAP' in n.upper() for n in nets):
            return f"Kondensator{wt}", "Kondensator am UCAP-Pin des USB-Chips: stabilisiert dessen interne 3,3-V-Versorgung für USB."
        if sup and gnd:
            if w.endswith('nF') or not w:
                return f"Kondensator{wt}", f"Abblockkondensator an {sup[0]}: sitzt dicht am IC und fängt schnelle Stromspitzen ab, damit die Versorgung sauber bleibt."
            return f"Kondensator{wt}", f"Stütz-/Glättungskondensator an {sup[0]}: hält die Spannung stabil, z. B. am Ausgang eines Spannungsreglers."
        if sig and gnd:
            return f"Kondensator{wt}", f"Filterkondensator: glättet bzw. filtert das Signal {sig[0]} gegen Masse."
        return f"Kondensator{wt}", "Keramikkondensator zur Entstörung bzw. Kopplung von Signalen."
    if pre in ('L', 'FB'):
        d = (c['wert'] + c.get('desc', '')).upper()
        if 'BLM' in d or 'FERRITE' in d or 'MH2029' in d or pre == 'FB':
            return f"Ferritperle{wt}", "Ferritperle: lässt Gleichstrom durch, bremst aber hochfrequente Störungen aus."
        return f"Spule{wt}", "Spule (Induktivität): speichert Energie im Magnetfeld – z. B. im Schaltregler oder als Filter für eine Versorgung."
    if pre == 'Z':
        return "Varistor (ESD-Schutz)", "Schützt eine Leitung vor elektrostatischen Entladungen: Bei Überspannung wird er leitend und leitet sie nach Masse ab."
    if pre in ('Q', 'T'):
        if any('SDA' in n or 'SCL' in n for n in sig):
            return "MOSFET (Pegelwandler)", "Teil eines I²C-Pegelwandlers: übersetzt zwischen 5 V und 3,3 V in beide Richtungen."
        if any('LED' in n.upper() for n in sig):
            return "Transistor (LED-Treiber)", "Schaltet den Strom für eine LED."
        if any('VBUS' in n.upper() or 'USBVCC' in n.upper() or 'VUSB' in n.upper() for n in nets):
            return "MOSFET (Stromversorgung)", "Elektronischer Schalter in der Stromversorgung: trennt oder verbindet die USB-Spannung."
        return "Transistor", "Transistor als elektronischer Schalter."
    if pre in ('D',):
        if ref in leds or 'LED' in (c['pkg'] + c.get('desc', '')).upper():
            return "LED", "Leuchtdiode."
        if any('RESET' in n.upper() for n in nets):
            return "Diode (Reset-Schutz)", "Schützt den RESET-Eingang vor zu hohen Spannungsspitzen, die beim Auto-Reset über den Kondensator entstehen."
        return "Schutzdiode", "Diode zum Schutz vor Überspannung, elektrostatischer Entladung (ESD) oder Verpolung."
    if pre == 'F':
        return "Sicherung", "Schützt vor zu hohem Strom."
    if pre == 'Y':
        return f"Quarz{wt}", "Taktgeber: schwingt sehr genau mit einer festen Frequenz."
    if pre == 'RT':
        return "Thermistor (NTC)", "Temperaturabhängiger Widerstand: misst die Temperatur."
    if pre in ('SJ', 'SB') or c['pkg'] == 'SJ':
        return "Lötbrücke", "Lötpad-Brücke: kann mit dem Lötkolben geöffnet oder geschlossen werden, um eine Verbindung umzuschalten."
    if pre in ('U', 'IC'):
        return "Integrierte Schaltung (IC)", "Integrierter Baustein der Board-Elektronik."
    if pre.startswith('J') or pre == 'X':
        return "Steckverbinder", "Anschluss für Kabel oder Erweiterungen."
    return ref, "Bauteil der Board-Elektronik."


SKIP = re.compile(r'^(TP|FD|FID|ORIGIN|LOGO|QR|GND_TP|Fiducial|VUSB$|NC\d|GND\d$|3V3$|GPIO46|D[+-]1$|MOUNT|H\d)', re.I)


def teile(comps, N, overrides, leds, typen, skip_extra=()):
    out = []
    for ref, c in sorted(comps.items()):
        if SKIP.match(ref) or ref in skip_extra or 'TP-' in c['pkg'] or c['pkg'].startswith('TP'): continue
        bb = bbox(c)
        if not bb: continue
        if ref in overrides:
            titel, text = overrides[ref][:2]
        else:
            titel, text = info_auto(ref, c, N, leds)
        art = typen(ref, c)
        t = dict(ref=ref, titel=titel, text=text, bb=[r2(v) for v in bb], art=art, unten=bool(c['unten']))
        w = wertschoen(c['wert']) if c['wert'] and not re.search(r'[A-Z]{3,}', c['wert']) else wert_aus_desc(c.get('desc', ''))
        if w: t['wert'] = w
        if art in ('chip', 'dil'):
            bga = any(re.match(r'^[A-Z]{1,2}\d+$', p['n']) for p in c['pads'])
            if not bga:
                t['pads'] = [[r2(p['x']), r2(p['y']), r2(p['dx']), r2(p['dy'])] for p in c['pads']]
        if art in ('stift', 'buchse') or ref in ('JP2', 'JP5'):
            t['pads'] = [[r2(p['x']), r2(p['y']), r2(p['dx']), r2(p['dy'])] for p in c['pads']]
        out.append(t)
    return out


def typ_std(ref, c):
    pk = c['pkg'].upper(); d = (c.get('desc', '') + c['wert']).upper()
    if ref in ('X2',) or 'PN61729' in pk: return 'usbb'
    if ref == 'X1' or 'POWERSUPPLY' in pk: return 'hohl'
    if 'TYPEC' in d or ref in ('JUSB1', 'J1') and 'CX90' in pk: return 'usbc'
    if ref.startswith('PC') or 'PANASONIC' in pk: return 'elko'
    if 'DIL' in pk: return 'dil'
    if pk in ('2X03',) or ref.startswith('ICSP'): return 'stift'
    if re.match(r'^(U|IC|ZU|MCU|SOC|DRAM|EMMC|PMIC)\d+$', ref): return 'chip'
    if pk in ('1X06', '1X08', '1X10', '2X18') or 'PINHD' in pk: return 'buchse'
    if pk in ('2X03',) or ref in ('JSPI1', 'JCTL1'): return 'stift'
    if pk == '2X02': return 'loecher'
    if ref.startswith('Y') and pk == 'QS': return 'quarz'
    if ref.startswith('Y') and 'RESONATOR' in pk: return 'resonator'
    if ref.startswith('Y'): return 'quarzsmd'
    if ref in ('RESET', 'PB1', 'JBTN1') or 'TS42' in pk or 'PUSHBUTTON' in d: return 'taster'
    if ref in ('L', 'TX', 'RX', 'ON'): return 'led'   # vor 'R…', sonst wird RX zum Widerstand
    if ref.startswith('RN'): return 'rnetz'
    if ref.startswith('R'): return 'widerstand'
    if ref.startswith('C'): return 'kondensator'
    if ref.startswith('F'): return 'sicherung'
    if 'LED' in pk + d: return 'led'
    if ref.startswith('L'): return 'spule'
    if ref.startswith('Z'): return 'varistor'
    if ref.startswith('D'): return 'diode'
    if ref.startswith(('Q', 'T')): return 'transistor'
    if ref.startswith('J') or ref.startswith('QWIIC'): return 'stecker'
    if ref.startswith('ANT'): return 'antenne'
    if ref.startswith(('SJ', 'SB')) or pk == 'SJ': return 'loetbruecke'
    return 'sonst'


# ---------------------------------------------------------------------------
# AVR-Hilfen
# ---------------------------------------------------------------------------
def pcint_avr(port, bit, tabelle):
    if port in tabelle:
        basis, msk, pcie = tabelle[port]
        if basis is None: return None
        return f"PCINT{basis + bit} · {msk} Bit {bit} · {pcie}"
    return None


# ---------------------------------------------------------------------------
# 1) UNO R3
# ---------------------------------------------------------------------------
def uno():
    comps, um, loecher = lesen.eagle(glob.glob(f'{SRC}/A000066-cad-files/*/UNO-TH_Rev3e.brd')[0])
    N = Netz(comps)
    alt = json.load(open(os.path.join(HIER, 'uno_pins.json'), encoding='utf-8'))
    pins = []
    PC = {'B': (0, 'PCMSK0', 'PCIE0'), 'C': (8, 'PCMSK1', 'PCIE1'), 'D': (16, 'PCMSK2', 'PCIE2')}
    # Pads der Stecker mit Netznamen
    hdr = {}
    for r in ('IOH', 'IOL', 'POWER', 'AD', 'ICSP'):
        for p in comps[r]['pads']: hdr[(r2(p['x']), r2(p['y']))] = (r, p)
    for p in alt['PINS']:
        q = dict(p)
        # nächstes Steckerpad suchen
        if p.get('icsp'):
            pad = next(pp for pp in comps['ICSP']['pads'] if pp['n'] == str(p['icsp'])); r = 'ICSP'; x, y = r2(pad['x']), r2(pad['y'])
        else:
            best = min(((k, v) for k, v in hdr.items() if v[0] != 'ICSP'), key=lambda kv: (kv[0][0] - p['x']) ** 2 + (kv[0][1] - p['y']) ** 2)
            (x, y), (r, pad) = best
        q['x'], q['y'] = x, y
        q['leiste'] = r
        cp = N.chip_pad(pad['net'], 'ZU4') if pad['net'] and not GND.match(pad['net']) else None
        if p['id'] == 'GND': cp = None
        if cp: q['chip'] = cp['n']; q['chipPos'] = [r2(cp['x']), r2(cp['y'])]
        else: q.pop('chip', None)
        if q.get('port') and q['typ'] == 'io':
            q['pcint'] = pcint_avr(q['port'], q['bit'], PC)
            if q.get('irq'): q['intern'] = f"EICRA ISC{q['irq'][3]}1:ISC{q['irq'][3]}0, EIMSK Bit INT{q['irq'][3]}"
        pins.append(q)
    ov = {
        'ZU4': ("Mikrocontroller ATmega328P", "Das Herz des Uno: 8-Bit-AVR, 16 MHz, 32 KB Flash für das Programm, 2 KB SRAM, 1 KB EEPROM. Hier läuft dein Sketch."),
        'U3': ("USB-Seriell-Wandler ATmega16U2", "Eigener kleiner Mikrocontroller: übersetzt USB vom PC in die serielle Schnittstelle (UART) an D0/D1 des ATmega328P."),
        'U1': ("Spannungsregler 5 V (NCP1117)", "Linearregler: macht aus der Spannung der Hohlbuchse stabile 5 V. Überschüssige Spannung wird zu Wärme – bei 12 V und viel Last wird er heiß."),
        'U2': ("Spannungsregler 3,3 V (LP2985)", "Erzeugt die 3,3 V am Pin 3V3 aus den 5 V."),
        'U5': ("Operationsverstärker (LMV358)", "Vergleicht die Netzteilspannung mit 6,6 V und schaltet über den MOSFET die USB-Versorgung ab, sobald ein Netzteil steckt. Der zweite Verstärker treibt die LED „L“, damit D13 kaum belastet wird."),
        'X2': ("USB-B-Buchse", "Stromversorgung (5 V) und Datenverbindung zum PC. Darüber wird das Programm hochgeladen und der serielle Monitor betrieben."),
        'X1': ("Hohlbuchse (Netzteil)", "Externe Versorgung mit 7 … 12 V Gleichspannung, Pluspol innen. Der Spannungsregler macht daraus 5 V."),
        'Y1': ("Schwingquarz 16 MHz", "Taktgeber für den USB-Seriell-Wandler ATmega16U2. USB braucht einen sehr genauen Takt."),
        'Y2': ("Keramikresonator 16 MHz", "Taktgeber des ATmega328P: 16 Millionen Takte pro Sekunde. Etwas ungenauer als ein Quarz, aber günstig und klein."),
        'PC1': ("Elektrolytkondensator 47 µF", "Glättet die Spannung hinter dem 5-V-Regler und puffert Stromspitzen."),
        'PC2': ("Elektrolytkondensator 47 µF", "Glättet die Eingangsspannung von der Hohlbuchse vor dem Spannungsregler."),
        'D1': ("Verpolschutzdiode (M7)", "Lässt Strom von der Hohlbuchse nur in die richtige Richtung durch – schützt bei falsch gepoltem Netzteil."),
        'F1': ("Rückstellende Sicherung (500 mA)", "Polyfuse: schützt den USB-Anschluss des PCs vor Kurzschluss und Überlast. Kühlt sie ab, leitet sie wieder."),
        'T1': ("P-Kanal-MOSFET (FDN340P)", "Elektronischer Schalter: verbindet die USB-Spannung mit 5 V – und trennt sie, sobald ein Netzteil steckt (gesteuert vom Op-Amp)."),
        'RESET': ("Reset-Taster", "Startet das Programm neu, indem er den RESET-Pin des ATmega328P kurz auf GND zieht. Das Programm bleibt gespeichert."),
        'ICSP': ("ICSP-Stecker des ATmega328P", "In-Circuit Serial Programming: Programmieren über SPI ohne Bootloader, z. B. mit einem zweiten Arduino als Programmer."),
        'ICSP1': ("ICSP-Stecker des ATmega16U2", "Zum Programmieren des USB-Seriell-Wandlers – im Unterricht praktisch nie gebraucht."),
        'JP2': ("Lötaugen 2×2 (nicht bestückt)", "Freie Pins PB4 … PB7 des ATmega16U2 – für Bastler, die den USB-Chip selbst programmieren."),
        'RESET-EN': ("Lötbrücke RESET-EN", "Verbindet den Auto-Reset. Wird sie aufgetrennt, startet der Uno beim Öffnen des seriellen Monitors nicht mehr neu."),
        'L': ("LED „L“", "Hängt an D13 (über den Op-Amp als Verstärker). Leuchtet, wenn D13 als Ausgang HIGH ist – die Blink-LED."),
        'TX': ("LED „TX“", "Blinkt, wenn Daten vom Arduino zum PC gesendet werden (Serial.print, Hochladen)."),
        'RX': ("LED „RX“", "Blinkt, wenn Daten vom PC beim Arduino ankommen."),
        'ON': ("LED „ON“", "Betriebsanzeige: leuchtet, sobald das Board mit 5 V versorgt ist."),
        'L1': ("Ferritperle (BLM21)", "Verbindet die Abschirmung der USB-Buchse mit Masse und bremst dabei hochfrequente Störungen aus."),
        'L2': ("Spule 10 µH", "Filtert die Versorgung AVCC des Analogteils, damit analogRead() ruhigere Werte liefert."),
        'IOH': ("Buchsenleiste (10-polig)", "D8 … D13, GND, AREF, SDA, SCL. Die Löcher anklicken, um die Pins zu erkunden."),
        'IOL': ("Buchsenleiste (8-polig)", "D0 … D7. Die Löcher anklicken, um die Pins zu erkunden."),
        'POWER': ("Buchsenleiste Versorgung", "IOREF, RESET, 3,3 V, 5 V, GND, VIN."),
        'AD': ("Buchsenleiste Analog", "A0 … A5 – die Analog-Eingänge."),
    }
    leds = {'L': 'L', 'TX': 'TX', 'RX': 'RX', 'ON': 'ON'}
    parts = teile(comps, N, ov, leds, typ_std, skip_extra=('GROUND',))
    aufdruck = [
        ["DIGITAL (PWM ~)", 47, 41.2, 1.7], ["POWER", 36.8, 10.35, 1.3], ["ANALOG IN", 56.0, 10.35, 1.3],
        ["UNO", 40, 34.2, 4.6, 800], ["R3", 40, 30.8, 1.3], ["ICSP", 65.2, 32.6, 1.3], ["ICSP", 18.3, 41.0, 1.0],
        ["L", 30.6, 42.2, 1.2], ["TX", 31.0, 36.6, 1.1], ["RX", 31.0, 34.3, 1.1], ["ON", 61.6, 36.6, 1.2],
        ["RESET", 6.3, 44.6, 1.2], ["16 MHz", 18.9, 22.9, 1.0],
    ]
    return dict(
        id='uno', name='UNO R3', titel='Arduino Uno R3',
        mcu=dict(name='ATmega328P', arch='avr', takt='16 MHz', flash='32 KB', ram='2 KB', eeprom='1 KB', spannung='5 V', adcBits=10, adcRef=5,
                 ref='ZU4', strom='max. 20 mA je Pin empfohlen (40 mA absolut)'),
        status='ATmega328P · 16 MHz · 5 V', farbe='#0f7e8f',
        w=68.58, h=53.34, umriss=umriss_eagle(um), loecher=loecher,
        pins=pins, parts=parts, aufdruck=aufdruck, leds=dict(L='L', TX='TX', RX='RX', ON='ON', ledPin='D13'),
        ports=dict(B=["D8", "D9", "D10", "D11", "D12", "D13", "XTAL1", "XTAL2"], C=["A0", "A1", "A2", "A3", "A4", "A5", "RESET", "–"], D=["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7"]),
        adressen=dict(B=['0x23', '0x24', '0x25'], C=['0x26', '0x27', '0x28'], D=['0x29', '0x2A', '0x2B']),
        busse=dict(uart=dict(pins=['D0', 'D1'], rollen={'D0': 'RX – empfangen', 'D1': 'TX – senden'}, tx=['D1'], rx=['D0'], serial='Serial'),
                   i2c=dict(pins=['A4', 'A5', 'SDA', 'SCL'], rollen={'A4': 'SDA – Daten', 'SDA': 'SDA – Daten', 'A5': 'SCL – Takt', 'SCL': 'SCL – Takt'}, sda=['A4', 'SDA'], scl=['A5', 'SCL']),
                   spi=dict(pins=['D10', 'D11', 'D12', 'D13', 'ICSP1', 'ICSP3', 'ICSP4'], rollen={'D10': 'SS – Auswahl', 'D11': 'MOSI – Daten zum Slave', 'D12': 'MISO – Daten vom Slave', 'D13': 'SCK – Takt'},
                            ss=['D10'], sck=['D13', 'ICSP3'], mosi=['D11', 'ICSP4'], miso=['D12', 'ICSP1'], cs=10)),
        uartHinweis="Der Uno hat nur eine Hardware-UART. Sie hängt auch am USB-Chip – deshalb blinken RX/TX beim Hochladen und Serial.print().",
    )


def umriss_eagle(um):
    pts = []
    segs = [s for s in um if not isinstance(s[0], str)]
    if not segs: return None
    # Segmente zu einem Polygon verketten
    rest = segs[:]; s = rest.pop(0); pts = [(s[0], s[1]), (s[2], s[3])]
    while rest:
        last = pts[-1]
        for i, t in enumerate(rest):
            if abs(t[0] - last[0]) < 0.05 and abs(t[1] - last[1]) < 0.05:
                pts.append((t[2], t[3])); rest.pop(i); break
            if abs(t[2] - last[0]) < 0.05 and abs(t[3] - last[1]) < 0.05:
                pts.append((t[0], t[1])); rest.pop(i); break
        else:
            break
    return [[r2(x), r2(y)] for x, y in pts]


# ---------------------------------------------------------------------------
# 2) MEGA 2560
# ---------------------------------------------------------------------------
MEGA_PORT = {0: 'E0', 1: 'E1', 2: 'E4', 3: 'E5', 4: 'G5', 5: 'E3', 6: 'H3', 7: 'H4', 8: 'H5', 9: 'H6', 10: 'B4', 11: 'B5', 12: 'B6', 13: 'B7',
             14: 'J1', 15: 'J0', 16: 'H1', 17: 'H0', 18: 'D3', 19: 'D2', 20: 'D1', 21: 'D0', 38: 'D7', 39: 'G2', 40: 'G1', 41: 'G0',
             50: 'B3', 51: 'B2', 52: 'B1', 53: 'B0'}
for i in range(8): MEGA_PORT[22 + i] = f'A{i}'; MEGA_PORT[37 - i] = f'C{i}'; MEGA_PORT[49 - i] = f'L{i}'
MEGA_PWM = {2: 'Timer3 (OC3B)', 3: 'Timer3 (OC3C)', 4: 'Timer0 (OC0B)', 5: 'Timer3 (OC3A)', 6: 'Timer4 (OC4A)', 7: 'Timer4 (OC4B)', 8: 'Timer4 (OC4C)',
            9: 'Timer2 (OC2B)', 10: 'Timer2 (OC2A)', 11: 'Timer1 (OC1A)', 12: 'Timer1 (OC1B)', 13: 'Timer0 (OC0A)', 44: 'Timer5 (OC5C)', 45: 'Timer5 (OC5B)', 46: 'Timer5 (OC5A)'}
MEGA_INT = {2: (4, 0), 3: (5, 1), 18: (3, 5), 19: (2, 4), 20: (1, 3), 21: (0, 2)}
MEGA_UART = {0: 'RX0 (Serial)', 1: 'TX0 (Serial)', 19: 'RX1 (Serial1)', 18: 'TX1 (Serial1)', 17: 'RX2 (Serial2)', 16: 'TX2 (Serial2)', 15: 'RX3 (Serial3)', 14: 'TX3 (Serial3)'}
MEGA_SPI = {50: 'MISO', 51: 'MOSI', 52: 'SCK', 53: 'SS'}


def mega_pin(n):
    pb = MEGA_PORT[n]; port, bit = pb[0], int(pb[1])
    f = ['digital']; alt = [f'P{pb}']
    q = dict(id=f'D{n}', typ='io', port=port, bit=bit, arduino=n)
    if n in MEGA_PWM:
        f.append('pwm'); q['timer'] = MEGA_PWM[n]; q['hz'] = 980 if n in (4, 13) else 490; alt.append(MEGA_PWM[n].split('(')[1][:-1])
    if n in MEGA_INT:
        f.append('int'); i, nr = MEGA_INT[n]; q['irq'] = f'INT{i} (Nummer {nr})'; alt.append(f'INT{i}')
        q['intern'] = f"{'EICRA' if i < 4 else 'EICRB'} ISC{i}1:ISC{i}0, EIMSK Bit INT{i}"
    if n in MEGA_UART: f.append('uart'); alt.append(MEGA_UART[n].split(' ')[0])
    if n in (20, 21): f.append('i2c'); alt.append('SDA' if n == 20 else 'SCL')
    if n in MEGA_SPI: f.append('spi'); alt.append(MEGA_SPI[n])
    pc = {'B': (0, 'PCMSK0', 'PCIE0'), 'J': (9, 'PCMSK1', 'PCIE1')}
    if port == 'B' or (port == 'J' and bit < 7):
        q['pcint'] = pcint_avr(port, bit, pc); alt.append(q['pcint'].split(' ')[0])
    q['f'] = f; q['alt'] = ' / '.join(alt)
    info = {0: "Empfangsleitung der Haupt-UART (Serial). Hängt auch am USB-Chip.", 1: "Sendeleitung der Haupt-UART (Serial). Hängt auch am USB-Chip.",
            13: "Hier hängt die eingebaute LED „L“ (über einen Verstärker).", 20: "I²C-Datenleitung SDA (Wire).", 21: "I²C-Taktleitung SCL (Wire).",
            50: "SPI: MISO – Daten vom Slave.", 51: "SPI: MOSI – Daten zum Slave.", 52: "SPI: SCK – Takt.", 53: "SPI: SS – muss Ausgang sein, damit der Mega SPI-Master bleibt."}
    t = info.get(n, '')
    if n in MEGA_UART and n not in (0, 1): t = f"Zusätzliche Hardware-UART: {MEGA_UART[n]}. Der Mega hat vier serielle Schnittstellen."
    if not t and 22 <= n <= 49: t = "Einer der vielen zusätzlichen Digital-Pins des Mega auf der Doppelleiste."
    if not t and n in MEGA_PWM: t = f"PWM-Ausgang von {MEGA_PWM[n]}."
    if not t: t = "Digitaler Ein-/Ausgang."
    if n in MEGA_INT and n not in (20, 21): t += f" Externer Interrupt INT{MEGA_INT[n][0]}."
    q['info'] = t
    return q


def mega():
    comps, um, loecher = lesen.eagle(glob.glob(f'{SRC}/A000067-cad-files/*/MEGA2560_Rev3e.brd')[0])
    N = Netz(comps)
    pad = lambda ref, n: next(p for p in comps[ref]['pads'] if p['n'] == n)
    pins = []

    def add(q, ref, n):
        p = pad(ref, n); q['x'], q['y'] = r2(p['x']), r2(p['y']); q['leiste'] = ref
        if q['typ'] == 'io' or q['id'] in ('AREF', 'RESET'):
            cp = N.chip_pad(p['net'], 'IC3') if p['net'] else None
            if cp: q['chip'] = cp['n']; q['chipPos'] = [r2(cp['x']), r2(cp['y'])]
        q.setdefault('key', q['id']); pins.append(q)

    P = lambda **k: dict(typ='power', f=['power'], **k)
    # obere Leiste
    add(dict(id='SCL', key='SCL', typ='io', port='D', bit=0, arduino=21, kopie='D21', f=['digital', 'i2c', 'int'], alt='SCL / INT0', info='I²C-Takt – derselbe Anschluss wie D21, oben herausgeführt für Shields.'), 'JP6', '1')
    add(dict(id='SDA', key='SDA', typ='io', port='D', bit=1, arduino=20, kopie='D20', f=['digital', 'i2c', 'int'], alt='SDA / INT1', info='I²C-Daten – derselbe Anschluss wie D20.'), 'JP6', '2')
    add(P(id='AREF', alt='Analog-Referenz', info='Externe Referenzspannung für den ADC (analogReference(EXTERNAL)). Nie mehr als 5 V anlegen.'), 'JP6', '3')
    add(P(id='GND', key='GND_O', alt='Masse', info='Masse (0 V).'), 'JP6', '4')
    for i, n in enumerate([13, 12, 11, 10, 9, 8]): add(mega_pin(n), 'JP6', str(5 + i))
    for i in range(8): add(mega_pin(i), 'PWML', str(i + 1))
    for i, n in enumerate([21, 20, 19, 18, 17, 16, 15, 14]): add(mega_pin(n), 'COMMUNICATION', str(i + 1))
    for k in range(3, 35): add(mega_pin(k + 19), 'XIO', str(k))
    add(P(id='5V', key='5V_X1', alt='5 V', info='5 V an der Doppelleiste.'), 'XIO', '1'); add(P(id='5V', key='5V_X2', alt='5 V', info='5 V an der Doppelleiste.'), 'XIO', '2')
    add(P(id='GND', key='GND_X1', alt='Masse', info='Masse (0 V).'), 'XIO', '35'); add(P(id='GND', key='GND_X2', alt='Masse', info='Masse (0 V).'), 'XIO', '36')
    for i, (id_, alt, info) in enumerate([('NC', 'nicht belegt', 'Reserviert – nicht angeschlossen.'), ('IOREF', 'I/O-Referenz (5 V)', 'Zeigt Shields die Logikspannung an: 5 V.'),
                                          ('RESET', 'RESET (low-aktiv)', 'Kurz auf GND ziehen startet den Mega neu.'), ('3V3', '3,3 V, max. 50 mA', '3,3-V-Ausgang, höchstens 50 mA.'),
                                          ('5V', '5 V', 'Geregelte 5 V – aus USB oder dem Spannungsregler.'), ('GND', 'Masse', 'Masse (0 V).'), ('GND', 'Masse', 'Masse (0 V).'),
                                          ('VIN', 'Eingangsspannung 7 … 12 V', 'Spannung von der Hohlbuchse; hier kann man das Board auch versorgen.')]):
        add(P(id=id_, key=f'{id_}_P{i}' if id_ == 'GND' else id_, alt=alt, info=info), 'POWER', str(i + 1))
    for k in range(16):
        port, bit = ('F', k) if k < 8 else ('K', k - 8)
        q = dict(id=f'A{k}', typ='io', port=port, bit=bit, arduino=54 + k, adc=k, f=['digital', 'analog'],
                 alt=f'ADC{k} / P{port}{bit}' + (f' / PCINT{16 + bit}' if port == 'K' else ''),
                 info=f'Analog-Eingang {k} (digital: Pin {54 + k}).' + (' Port K kann auch Pin-Change-Interrupts auslösen.' if port == 'K' else ''))
        if port == 'K': q['pcint'] = f'PCINT{16 + bit} · PCMSK2 Bit {bit} · PCIE2'
        add(q, 'ADCL' if k < 8 else 'ADCH', str(k % 8 + 1))
    for n, (id_, kop, bit) in {'1': ('MISO', 'D50', 3), '3': ('SCK', 'D52', 1), '4': ('MOSI', 'D51', 2)}.items():
        add(dict(id=id_, key=f'ICSP{n}', typ='io', port='B', bit=bit, kopie=kop, icsp=int(n), f=['spi'], alt=f'ICSP {n} – {id_}', info=f'ICSP-Stecker Pin {n}: {id_}, verbunden mit {kop}.'), 'ICSP', n)
    add(P(id='5V', key='ICSP2', icsp=2, alt='ICSP 2 – VCC', info='ICSP-Stecker Pin 2: 5 V.'), 'ICSP', '2')
    add(P(id='RST', key='ICSP5', icsp=5, alt='ICSP 5 – RESET', info='ICSP-Stecker Pin 5: Reset.'), 'ICSP', '5')
    add(P(id='GND', key='ICSP6', icsp=6, alt='ICSP 6 – GND', info='ICSP-Stecker Pin 6: Masse.'), 'ICSP', '6')
    ov = {
        'IC3': ("Mikrocontroller ATmega2560", "Das Herz des Mega: 8-Bit-AVR, 16 MHz, 256 KB Flash, 8 KB SRAM, 4 KB EEPROM, 86 I/O-Pins, 4 UARTs, 16 Analog-Eingänge."),
        'IC4': ("USB-Seriell-Wandler ATmega16U2", "Übersetzt USB vom PC in die serielle Schnittstelle (UART 0) an D0/D1 des ATmega2560."),
        'IC1': ("Spannungsregler 5 V (LD1117)", "Linearregler: macht aus der Spannung der Hohlbuchse stabile 5 V."),
        'IC6': ("Spannungsregler 3,3 V (LP2985)", "Erzeugt die 3,3 V am Pin 3V3."),
        'IC7': ("Operationsverstärker (LMV358)", "Schaltet die USB-Versorgung ab, sobald ein Netzteil steckt, und treibt die LED „L“."),
        'X2': ("USB-B-Buchse", "Stromversorgung (5 V) und Datenverbindung zum PC."), 'X1': ("Hohlbuchse (Netzteil)", "Externe Versorgung mit 7 … 12 V, Pluspol innen."),
        'Y1': ("Keramikresonator 16 MHz", "Taktgeber des ATmega2560."), 'Y2': ("Schwingquarz 16 MHz", "Taktgeber für den USB-Seriell-Wandler ATmega16U2."),
        'PC1': ("Elektrolytkondensator 47 µF", "Glättet die Eingangsspannung vor dem Regler."), 'PC2': ("Elektrolytkondensator 47 µF", "Glättet die 5 V hinter dem Regler."),
        'D1': ("Verpolschutzdiode (M7)", "Schützt bei falsch gepoltem Netzteil."), 'F1': ("Rückstellende Sicherung (500 mA)", "Schützt den USB-Anschluss des PCs vor Kurzschluss."),
        'T1': ("P-Kanal-MOSFET (PMV48XP)", "Verbindet die USB-Spannung mit 5 V und trennt sie, sobald ein Netzteil steckt."),
        'RESET': ("Reset-Taster", "Startet das Programm neu."), 'ICSP': ("ICSP-Stecker des ATmega2560", "Programmieren über SPI ohne Bootloader."),
        'ICSP1': ("ICSP-Stecker des ATmega16U2", "Zum Programmieren des USB-Seriell-Wandlers."), 'JP5': ("Lötaugen 2×2 (nicht bestückt)", "Freie Pins des ATmega16U2."),
        'RESET-EN': ("Lötbrücke RESET-EN", "Auftrennen schaltet den Auto-Reset beim Öffnen des seriellen Monitors ab."),
        'L': ("LED „L“", "Hängt an D13. Leuchtet, wenn D13 HIGH ist."), 'TX': ("LED „TX“", "Blinkt beim Senden zum PC."), 'RX': ("LED „RX“", "Blinkt beim Empfangen vom PC."), 'ON': ("LED „ON“", "Betriebsanzeige."),
        'L1': ("Ferritperle", "Verbindet die USB-Abschirmung mit Masse und bremst Störungen aus."), 'L2': ("Spule 10 µH", "Filtert die Analogversorgung AVCC."),
        'JP6': ("Buchsenleiste (10-polig)", "D8 … D13, GND, AREF, SDA, SCL."), 'PWML': ("Buchsenleiste PWM", "D0 … D7."), 'COMMUNICATION': ("Buchsenleiste Kommunikation", "D14 … D21: drei zusätzliche UARTs und I²C."),
        'XIO': ("Doppelleiste (2 × 18)", "D22 … D53, dazu 5 V und GND."), 'POWER': ("Buchsenleiste Versorgung", "IOREF, RESET, 3,3 V, 5 V, GND, VIN."),
        'ADCL': ("Buchsenleiste Analog", "A0 … A7."), 'ADCH': ("Buchsenleiste Analog", "A8 … A15."),
    }
    parts = teile(comps, N, ov, {'L', 'TX', 'RX', 'ON'}, typ_std, skip_extra=('GROUND',))
    ports = {}
    for n, pb in MEGA_PORT.items(): ports.setdefault(pb[0], ['–'] * 8)[int(pb[1])] = f'D{n}'
    ports['F'] = [f'A{i}' for i in range(8)]; ports['K'] = [f'A{i + 8}' for i in range(8)]
    adr = {'A': 0x20, 'B': 0x23, 'C': 0x26, 'D': 0x29, 'E': 0x2C, 'F': 0x2F, 'G': 0x32, 'H': 0x100, 'J': 0x103, 'K': 0x106, 'L': 0x109}
    aufdruck = [["PWM", 54, 46.6, 1.6], ["COMMUNICATION", 77.5, 46.6, 1.6], ["POWER", 36.8, 7.6, 1.3], ["ANALOG IN", 71.1, 7.6, 1.3],
                ["MEGA 2560", 80, 22, 3.6, 800], ["R3", 80, 18.6, 1.3], ["ICSP", 65.2, 33.2, 1.3], ["L", 30.6, 42.2, 1.2], ["TX", 31.0, 36.6, 1.1], ["RX", 31.0, 34.3, 1.1], ["ON", 79.4, 36.9, 1.2]]
    return dict(
        id='mega', name='MEGA 2560', titel='Arduino Mega 2560 Rev3',
        mcu=dict(name='ATmega2560', arch='avr', takt='16 MHz', flash='256 KB', ram='8 KB', eeprom='4 KB', spannung='5 V', adcBits=10, adcRef=5, ref='IC3',
                 strom='max. 20 mA je Pin empfohlen (40 mA absolut)'),
        status='ATmega2560 · 16 MHz · 5 V', farbe='#0f7e8f',
        w=101.6, h=53.34, umriss=umriss_eagle(um), loecher=loecher,
        pins=pins, parts=parts, aufdruck=aufdruck, leds=dict(L='L', TX='TX', RX='RX', ON='ON', ledPin='D13'),
        ports={k: ports[k] for k in sorted(ports)}, adressen={k: [hex(v), hex(v + 1), hex(v + 2)] for k, v in adr.items()},
        busse=dict(uart=dict(pins=['D0', 'D1', 'D14', 'D15', 'D16', 'D17', 'D18', 'D19'], rollen={'D0': 'RX0', 'D1': 'TX0', 'D19': 'RX1', 'D18': 'TX1', 'D17': 'RX2', 'D16': 'TX2', 'D15': 'RX3', 'D14': 'TX3'},
                             tx=['D1'], rx=['D0'], serial='Serial'),
                   i2c=dict(pins=['D20', 'D21', 'SDA', 'SCL'], rollen={'D20': 'SDA – Daten', 'SDA': 'SDA – Daten', 'D21': 'SCL – Takt', 'SCL': 'SCL – Takt'}, sda=['D20', 'SDA'], scl=['D21', 'SCL']),
                   spi=dict(pins=['D50', 'D51', 'D52', 'D53', 'ICSP1', 'ICSP3', 'ICSP4'], rollen={'D53': 'SS – Auswahl', 'D51': 'MOSI', 'D50': 'MISO', 'D52': 'SCK – Takt'},
                            ss=['D53'], sck=['D52', 'ICSP3'], mosi=['D51', 'ICSP4'], miso=['D50', 'ICSP1'], cs=53)),
        uartHinweis="Der Mega hat vier Hardware-UARTs: Serial (D0/D1, auch am USB-Chip), Serial1 (D18/D19), Serial2 (D16/D17) und Serial3 (D14/D15).",
    )


# ---------------------------------------------------------------------------
# 3) NANO R4 (Renesas RA4M1)
# ---------------------------------------------------------------------------
def nano():
    comps = lesen.altium(glob.glob(f'{SRC}/ABX00142-cad-files/*/PCB.PcbDoc')[0], 39.4, 45.4)
    for c in comps.values():
        # bei durchkontaktierten Pads nur eine Lage behalten (oben/unten liegen übereinander)
        seen = {}; P = []
        for p in c['pads']:
            k = (round(p['x'], 2), round(p['y'], 2), p['n'])
            if k in seen: continue
            seen[k] = 1; P.append(p)
        c['pads'] = P
    N = Netz(comps)
    pins = []

    def lage(ref, n):
        ps = [p for p in comps[ref]['pads'] if p['n'] == n]
        x = sum(p['x'] for p in ps) / len(ps); y = sum(p['y'] for p in ps) / len(ps)
        # Kastell-Pads: die Stelle am Platinenrand nehmen (äußere Hälfte)
        y = min(p['y'] for p in ps) if y < 9 else max(p['y'] for p in ps)
        return x, y, ps[0]['net']

    def add(q, ref, n):
        x, y, net = lage(ref, n); q['x'], q['y'] = r2(x), r2(y); q['leiste'] = ref
        if q['typ'] == 'io':
            cp = N.chip_pad(net, 'U1') if net else None
            if cp: q['chip'] = cp['n']; q['chipPos'] = [r2(cp['x']), r2(cp['y'])]
        q.setdefault('key', q['id']); pins.append(q)

    def io(id_, pp, arduino, f, alt, info, **k):
        port, bit = pp[1], int(pp[2:])
        return dict(id=id_, typ='io', port=port, bit=bit, arduino=arduino, f=f, alt=alt, info=info, **k)
    P = lambda **k: dict(typ='power', f=['power'], **k)
    D = [
        ('1', io('D1', 'P302', 1, ['digital', 'uart'], 'TX / P302 / SCI2_TXD', 'Sendeleitung von Serial1. Der USB-Anschluss ist beim R4 eigenständig – D0/D1 sind frei.')),
        ('2', io('D0', 'P301', 0, ['digital', 'uart'], 'RX / P301 / SCI2_RXD', 'Empfangsleitung von Serial1.')),
        ('3', P(id='RESET', key='RESET', alt='RESET (low-aktiv)', info='Kurz auf GND ziehen startet den Nano neu.')),
        ('4', P(id='GND', key='GND_D', alt='Masse', info='Masse (0 V).')),
        ('5', io('D2', 'P105', 2, ['digital', 'int'], 'P105 / IRQ0 / GPT1_A', 'Externer Interrupt IRQ0.', irq='IRQ0', intern='ICU: IRQ0, Flanke in IRQCR0')),
        ('6', io('D3', 'P104', 3, ['digital', 'pwm', 'int'], 'P104 / IRQ1 / GPT1_B', 'Externer Interrupt IRQ1 und PWM.', irq='IRQ1', intern='ICU: IRQ1, Flanke in IRQCR1', timer='GPT1 (GTIOC1B)')),
        ('7', io('D4', 'P103', 4, ['digital'], 'P103 / GPT2_A / CAN_TX', 'Digitaler Pin, alternativ CAN-TX.')),
        ('8', io('D5', 'P102', 5, ['digital', 'pwm'], 'P102 / GPT2_B / CAN_RX', 'PWM-Ausgang, alternativ CAN-RX.', timer='GPT2 (GTIOC2B)')),
        ('9', io('D6', 'P106', 6, ['digital', 'pwm'], 'P106 / GPT0_B', 'PWM-Ausgang.', timer='GPT0 (GTIOC0B)')),
        ('10', io('D7', 'P107', 7, ['digital'], 'P107 / GPT0_A', 'Digitaler Pin.')),
        ('11', io('D8', 'P304', 8, ['digital'], 'P304 / GPT7_A', 'Digitaler Pin.')),
        ('12', io('D9', 'P303', 9, ['digital', 'pwm'], 'P303 / GPT7_B', 'PWM-Ausgang.', timer='GPT7 (GTIOC7B)')),
        ('13', io('D10', 'P112', 10, ['digital', 'pwm', 'spi'], 'SS / P112 / GPT3_B', 'SPI-Chip-Select und PWM.', timer='GPT3 (GTIOC3B)')),
        ('14', io('D11', 'P109', 11, ['digital', 'pwm', 'spi'], 'MOSI / P109 / GPT1_A', 'SPI: MOSI – Daten zum Slave. Auch PWM.', timer='GPT1 (GTIOC1A)')),
        ('15', io('D12', 'P110', 12, ['digital', 'spi'], 'MISO / P110', 'SPI: MISO – Daten vom Slave.')),
    ]
    for n, q in D: add(q, 'JP2', n)
    A = [
        ('1', io('D13', 'P111', 13, ['digital', 'spi'], 'SCK / P111 / GPT3_A', 'SPI-Takt SCK. Beim Nano R4 hängt die eingebaute LED nicht hier, sondern an P204.')),
        ('2', P(id='3V3', key='3V3', alt='3,3 V', info='3,3-V-Ausgang des Spannungsreglers (bis 600 mA laut Regler).')),
        ('3', P(id='AREF', key='AREF', alt='Analog-Referenz', info='Externe Referenz für den ADC.')),
        ('4', io('A0', 'P014', 14, ['digital', 'analog'], 'P014 / AN09 / DAC', 'Analog-Eingang 0 – und echter Analog-Ausgang: DAC mit 12 Bit über analogWrite(A0, …).', adc=0, adcName='AN09')),
        ('5', io('A1', 'P000', 15, ['digital', 'analog'], 'P000 / AN00 / OPAMP+', 'Analog-Eingang 1, auch Eingang + des Operationsverstärkers.', adc=1, adcName='AN00')),
        ('6', io('A2', 'P001', 16, ['digital', 'analog'], 'P001 / AN01 / OPAMP−', 'Analog-Eingang 2, auch Eingang − des Operationsverstärkers.', adc=2, adcName='AN01')),
        ('7', io('A3', 'P002', 17, ['digital', 'analog'], 'P002 / AN02 / OPAMP OUT', 'Analog-Eingang 3, auch Ausgang des Operationsverstärkers.', adc=3, adcName='AN02')),
        ('8', io('A4', 'P101', 18, ['digital', 'analog', 'i2c'], 'P101 / AN21 / SDA', 'Analog-Eingang 4 und I²C-Daten (Wire).', adc=4, adcName='AN21')),
        ('9', io('A5', 'P100', 19, ['digital', 'analog', 'i2c'], 'P100 / AN22 / SCL', 'Analog-Eingang 5 und I²C-Takt (Wire).', adc=5, adcName='AN22')),
        ('10', io('A6', 'P004', 20, ['digital', 'analog'], 'P004 / AN04', 'Analog-Eingang 6.', adc=6, adcName='AN04')),
        ('11', io('A7', 'P003', 21, ['digital', 'analog'], 'P003 / AN03', 'Analog-Eingang 7.', adc=7, adcName='AN03')),
        ('12', P(id='5V', key='5V', alt='5 V', info='5 V – aus USB oder vom Schaltregler (bei VIN).')),
        ('13', P(id='BOOT', key='BOOT', alt='MD (Boot-Modus)', info='Mode-Pin des RA4M1: beim Reset auf GND gezogen startet der Renesas-Bootmodus.')),
        ('14', P(id='GND', key='GND_A', alt='Masse', info='Masse (0 V).')),
        ('15', P(id='VIN', key='VIN', alt='Eingangsspannung 6 … 21 V', info='Versorgung über den eingebauten Schaltregler.')),
    ]
    for n, q in A: add(q, 'JP1', n)
    # Qwiic (Wire1, 3,3 V über Pegelwandler)
    for n, (id_, bit, rolle) in {'3': ('QW-SDA', 1, 'SDA'), '4': ('QW-SCL', 0, 'SCL')}.items():
        p = next(pp for pp in comps['J2']['pads'] if pp['n'] == n)
        q = dict(id=id_, key=id_, typ='io', port='4', bit=bit, f=['i2c'], alt=f'Qwiic {rolle} / P40{bit} (Wire1)', x=r2(p['x']), y=r2(p['y']), leiste='J2', klein=True,
                 info=f'{rolle} am Qwiic-Stecker (Wire1), 3,3 V – über den Pegelwandler mit P40{bit} des RA4M1 verbunden.')
        cp = N.chip_pad(f'P40{bit}_IIC0_{rolle}_1', 'U1')
        if cp: q['chip'] = cp['n']; q['chipPos'] = [r2(cp['x']), r2(cp['y'])]
        pins.append(q)
    ov = {
        'U1': ("Mikrocontroller Renesas RA4M1", "32-Bit-ARM Cortex-M4 mit 48 MHz, 256 KB Flash, 32 KB RAM, 14-Bit-ADC, 12-Bit-DAC, CAN, USB direkt im Chip – derselbe Controller wie im UNO R4."),
        'U2': ("Schaltregler (Step-down)", "Macht aus VIN (6 … 21 V) sehr effizient 5 V – wird viel weniger heiß als ein Linearregler."),
        'U3': ("Spannungsregler 3,3 V (LDO)", "Erzeugt 3,3 V aus 5 V, bis 600 mA."),
        'J1': ("USB-C-Buchse", "Strom und Daten. Der RA4M1 spricht USB selbst – es gibt keinen extra USB-Seriell-Wandler."),
        'J2': ("Qwiic-Stecker", "I²C-Anschluss (Wire1) mit 3,3 V für Qwiic-/STEMMA-QT-Sensoren – ganz ohne Löten."),
        'PB1': ("Reset-Taster", "Startet das Programm neu. Zweimal schnell drücken startet den Bootloader."),
        'DL1': ("RGB-LED", "Dreifarbige LED (rot, grün, blau), vom Sketch frei steuerbar."),
        'DL2': ("LED_BUILTIN", "Die eingebaute LED – hängt an P204 des RA4M1, nicht an D13 wie beim alten Nano."),
        'DL3': ("Power-LED", "Leuchtet grün, sobald das Board versorgt ist."),
        'Y1': ("Quarz 16 MHz", "Genauer Takt für den RA4M1 – wichtig für USB."),
        'Q1': ("MOSFET (I²C-Pegelwandler)", "Übersetzt die SCL-Leitung zwischen 5 V (RA4M1) und 3,3 V (Qwiic)."),
        'Q3': ("MOSFET (I²C-Pegelwandler)", "Übersetzt die SDA-Leitung zwischen 5 V (RA4M1) und 3,3 V (Qwiic)."),
        'Q2': ("P-Kanal-MOSFET (Stromweiche)", "Schaltet zwischen USB- und VIN-Versorgung um, damit beide nicht gegeneinander arbeiten."),
        'D1': ("Schottky-Diode", "Schutzdiode in der Stromversorgung mit sehr kleinem Spannungsverlust."),
        'L3': ("Spule 4,7 µH", "Energiespeicher des Schaltreglers."),
        'J3': ("Lötpunkt SCL", "I²C-Takt (3,3 V) zum Anlöten."), 'J4': ("Lötpunkt SDA", "I²C-Daten (3,3 V) zum Anlöten."),
        'J5': ("Lötpunkt VBATT", "Anschluss für eine Pufferbatterie der Echtzeituhr (RTC)."),
        'C16': ("Kondensator 4,7 nF (1000 V)", "Verbindet die Abschirmung der USB-Buchse hochfrequent mit Masse."),
        'JP1': ("Anschlussleiste Analog-Seite", "Kastell-Pads: zum Einstecken mit Stiftleiste oder direkt auf eine Platine löten."),
        'JP2': ("Anschlussleiste Digital-Seite", "Kastell-Pads: zum Einstecken mit Stiftleiste oder direkt auf eine Platine löten."),
    }
    def typ(ref, c):
        if ref == 'J1': return 'usbc'
        if ref == 'J2': return 'stecker'
        if ref in ('JP1', 'JP2'): return 'kastell'
        if ref in ('J3', 'J4', 'J5'): return 'loecher'
        if ref.startswith('DL'): return 'led'
        if ref == 'Y1': return 'quarzsmd'
        return typ_std(ref, c)
    parts = teile(comps, N, ov, {'DL1', 'DL2', 'DL3'}, typ)
    ports = {}
    for q in pins:
        if q['typ'] == 'io' and q.get('port'): ports.setdefault(q['port'], ['–'] * 16)[q['bit']] = q['id']
    return dict(
        id='nano', name='NANO R4', titel='Arduino Nano R4',
        mcu=dict(name='Renesas RA4M1', arch='ra', takt='48 MHz', flash='256 KB', ram='32 KB', eeprom='8 KB Data-Flash', spannung='5 V', adcBits=14, adcRef=5, ref='U1',
                 strom='max. 8 mA je Pin empfohlen'),
        status='RA4M1 · 48 MHz · 5 V', farbe='#0f7e8f',
        w=43.18, h=17.78, umriss=[[0, 0], [43.18, 0], [43.18, 17.78], [0, 17.78], [0, 0]], loecher=[],
        pins=pins, parts=parts, aufdruck=[["NANO R4", 24.0, 9.0, 1.4, 800]], leds=dict(L='DL2', ON='DL3'),
        ports={k: ports[k] for k in sorted(ports)},
        busse=dict(uart=dict(pins=['D0', 'D1'], rollen={'D0': 'RX – empfangen', 'D1': 'TX – senden'}, tx=['D1'], rx=['D0'], serial='Serial1'),
                   i2c=dict(pins=['A4', 'A5', 'QW-SDA', 'QW-SCL'], rollen={'A4': 'SDA – Daten', 'A5': 'SCL – Takt', 'QW-SDA': 'SDA (Wire1)', 'QW-SCL': 'SCL (Wire1)'}, sda=['A4'], scl=['A5']),
                   spi=dict(pins=['D10', 'D11', 'D12', 'D13'], rollen={'D10': 'SS', 'D11': 'MOSI', 'D12': 'MISO', 'D13': 'SCK'}, ss=['D10'], sck=['D13'], mosi=['D11'], miso=['D12'], cs=10)),
        uartHinweis="Beim Nano R4 ist „Serial“ die USB-Verbindung direkt im RA4M1. Die Pins D0/D1 sind eine eigene UART: Serial1.",
    )


# ---------------------------------------------------------------------------
# 4) UNO Q (STM32U585 + Qualcomm QRB2210)
# ---------------------------------------------------------------------------
def unoq():
    W = 68.58
    tr = lambda x, y, dx, dy: (W - y, x, dy, dx)
    comps = lesen.ipc(glob.glob(f'{SRC}/ABX00162-cad-files/*/*.ipc')[0], tr)
    # abgeschnittene Namen in der IPC-Datei
    for a, b in (('JDIGIT', 'JDIGITAL1'), ('JANALO', 'JANALOG1')):
        if a in comps: comps[b] = comps.pop(a)
    N = Netz(comps)
    pins = []

    def add(q, ref, n):
        p = next(pp for pp in comps[ref]['pads'] if pp['n'] == n)
        q['x'], q['y'] = r2(p['x']), r2(p['y']); q['leiste'] = ref
        if q['typ'] == 'io':
            cp = N.chip_pad(p['net'], 'MCU1') if p['net'] else None
            if cp: q['chip'] = cp['n']; q['chipPos'] = [r2(cp['x']), r2(cp['y'])]; q['chipUnten'] = True
        q.setdefault('key', q['id']); pins.append(q)

    def io(id_, pb, arduino, f, alt, info, **k):
        return dict(id=id_, typ='io', port=pb[1], bit=int(pb[2:]), arduino=arduino, f=f + ['int'], alt=alt, info=info,
                    irq=f'EXTI{int(pb[2:])}', intern=f'EXTI-Leitung {int(pb[2:])}: Flanke in EXTI->RTSR1/FTSR1, freigeben in EXTI->IMR1', **k)
    P = lambda **k: dict(typ='power', f=['power'], **k)
    DIG = [
        ('1', io('D0', 'PB7', 0, ['digital', 'uart'], 'PB7 / USART1_RX / TIM4_CH2', 'Empfangsleitung der UART an D0/D1.')),
        ('2', io('D1', 'PB6', 1, ['digital', 'uart'], 'PB6 / USART1_TX / TIM4_CH1', 'Sendeleitung der UART an D0/D1.')),
        ('3', io('D2', 'PB3', 2, ['digital'], 'PB3 / TIM2_CH2', 'Digitaler Pin.')),
        ('4', io('D3', 'PB0', 3, ['digital', 'pwm'], 'PB0 / TIM3_CH3 / OPAMP2_OUT', 'PWM-Ausgang.', timer='TIM3_CH3')),
        ('5', io('D4', 'PA12', 4, ['digital'], 'PA12 / FDCAN1_TX', 'Digitaler Pin, alternativ CAN-TX.')),
        ('6', io('D5', 'PA11', 5, ['digital', 'pwm'], 'PA11 / TIM1_CH4 / FDCAN1_RX', 'PWM-Ausgang, alternativ CAN-RX.', timer='TIM1_CH4')),
        ('7', io('D6', 'PB1', 6, ['digital', 'pwm'], 'PB1 / TIM3_CH4', 'PWM-Ausgang.', timer='TIM3_CH4')),
        ('8', io('D7', 'PB2', 7, ['digital'], 'PB2', 'Digitaler Pin.')),
        ('9', io('D8', 'PB4', 8, ['digital'], 'PB4 / TIM3_CH1', 'Digitaler Pin.')),
        ('10', io('D9', 'PB8', 9, ['digital', 'pwm'], 'PB8 / TIM4_CH3', 'PWM-Ausgang.', timer='TIM4_CH3')),
        ('11', io('D10', 'PB9', 10, ['digital', 'pwm', 'spi'], 'SS / PB9 / TIM4_CH4', 'SPI-Chip-Select und PWM.', timer='TIM4_CH4')),
        ('12', io('D11', 'PB15', 11, ['digital', 'pwm', 'spi'], 'MOSI / PB15 / TIM1_CH3N', 'SPI2: MOSI – Daten zum Slave. Auch PWM.', timer='TIM1_CH3N')),
        ('13', io('D12', 'PB14', 12, ['digital', 'spi'], 'MISO / PB14', 'SPI2: MISO – Daten vom Slave.')),
        ('14', io('D13', 'PB13', 13, ['digital', 'spi'], 'SCK / PB13', 'SPI2: Takt SCK.')),
        ('15', P(id='GND', key='GND_O', alt='Masse', info='Masse (0 V).')),
        ('16', P(id='AREF', key='AREF', alt='Analog-Referenz', info='Referenzspannung des ADC (MCU_VREF+).')),
        ('17', io('SDA', 'PB11', 20, ['digital', 'i2c'], 'D20 / PB11 / I2C2_SDA', 'I²C-Daten (Wire) – beim UNO Q ein eigener Pin D20, nicht mit A4 verbunden.')),
        ('18', io('SCL', 'PB10', 21, ['digital', 'i2c'], 'D21 / PB10 / I2C2_SCL', 'I²C-Takt (Wire) – eigener Pin D21, nicht mit A5 verbunden.')),
    ]
    for n, q in DIG: add(q, 'JDIGITAL1', n)
    ANA = [
        ('1', P(id='BOOT', key='BOOT', alt='BOOT0 des MCU', info='Boot-Pin des STM32: beim Reset HIGH startet der eingebaute ST-Bootloader.')),
        ('2', P(id='IOREF', key='IOREF', alt='I/O-Referenz (3,3 V)', info='Zeigt Shields die Logikspannung an: beim UNO Q 3,3 V!')),
        ('3', P(id='RESET', key='RESET', alt='RESET des MCU', info='Setzt den Mikrocontroller STM32 zurück (nicht den Linux-Prozessor).')),
        ('4', P(id='3V3', key='3V3', alt='3,3 V', info='3,3-V-Versorgung.')),
        ('5', P(id='5V', key='5V', alt='5 V', info='5 V aus USB-C oder dem Schaltregler.')),
        ('6', P(id='GND', key='GND_U1', alt='Masse', info='Masse (0 V).')), ('7', P(id='GND', key='GND_U2', alt='Masse', info='Masse (0 V).')),
        ('8', P(id='VIN', key='VIN', alt='Eingangsspannung 7 … 24 V', info='Versorgung über den eingebauten 5-V-Schaltregler.')),
        ('9', io('A0', 'PA4', 14, ['digital', 'analog'], 'PA4 / DAC1_OUT1', 'Analog-Eingang 0 und DAC-Ausgang. Achtung: nicht 5-V-tolerant!', adc=0)),
        ('10', io('A1', 'PA5', 15, ['digital', 'analog'], 'PA5 / DAC1_OUT2 / TIM2_CH1', 'Analog-Eingang 1 und DAC-Ausgang. Achtung: nicht 5-V-tolerant!', adc=1)),
        ('11', io('A2', 'PA6', 16, ['digital', 'analog'], 'PA6 / OPAMP2+ / TIM3_CH1', 'Analog-Eingang 2, auch Eingang + des Operationsverstärkers.', adc=2)),
        ('12', io('A3', 'PA7', 17, ['digital', 'analog'], 'PA7 / OPAMP2− / TIM3_CH2', 'Analog-Eingang 3, auch Eingang − des Operationsverstärkers.', adc=3)),
        ('13', io('A4', 'PC1', 18, ['digital', 'analog', 'i2c'], 'PC1 / I2C3_SDA', 'Analog-Eingang 4, auch SDA eines zweiten I²C-Busses (I2C3).', adc=4)),
        ('14', io('A5', 'PC0', 19, ['digital', 'analog', 'i2c'], 'PC0 / I2C3_SCL', 'Analog-Eingang 5, auch SCL von I2C3.', adc=5)),
    ]
    for n, q in ANA: add(q, 'JANALOG1', n)
    for n, (id_, pb, rolle) in {'1': ('MISO', 'PC2', 'MISO'), '3': ('SCK', 'PD1', 'SCK'), '4': ('MOSI', 'PC3', 'MOSI')}.items():
        q = io(id_, pb, None, ['spi'], f'JSPI {n} – {rolle} / {pb}', f'SPI-Stecker JSPI Pin {n}: {rolle}. Nutzt denselben SPI2-Baustein wie D11 … D13 – nicht gleichzeitig verwenden.')
        q['key'] = f'ICSP{n}'; q['icsp'] = int(n); q['f'] = ['spi']; q.pop('arduino')
        add(q, 'JSPI1', n)
    add(P(id='5V', key='ICSP2', icsp=2, alt='JSPI 2 – 5 V', info='5 V.'), 'JSPI1', '2')
    add(P(id='RST', key='ICSP5', icsp=5, alt='JSPI 5 – RESET', info='Reset des MCU.'), 'JSPI1', '5')
    add(P(id='GND', key='ICSP6', icsp=6, alt='JSPI 6 – GND', info='Masse.'), 'JSPI1', '6')
    for n, (id_, pb, rolle) in {'3': ('QW-SDA', 'PD13', 'SDA'), '4': ('QW-SCL', 'PD12', 'SCL')}.items():
        q = io(id_, pb, None, ['i2c'], f'Qwiic {rolle} / {pb} / I2C4', f'{rolle} am Qwiic-Stecker (I2C4, 3,3 V) für Qwiic-/STEMMA-QT-Sensoren.')
        q['f'] = ['i2c']; q.pop('arduino'); q['klein'] = True
        add(q, 'QWIIC1', n)
    ov = {
        'SOC1': ("Linux-Prozessor Qualcomm QRB2210", "Mikroprozessor (MPU) mit 4 Kernen ARM Cortex-A53 bis 2 GHz und Grafikprozessor – darauf läuft Debian Linux. Er arbeitet mit dem Mikrocontroller zusammen."),
        'DRAM1': ("Arbeitsspeicher LPDDR4", "2 GB bzw. 4 GB RAM für den Linux-Prozessor."),
        'EMMC1': ("eMMC-Flashspeicher", "16 GB bzw. 32 GB Speicher für Linux, Programme und Daten – wie eine kleine eingebaute SSD."),
        'MCU1': ("Mikrocontroller STM32U585", "ARM Cortex-M33 mit 160 MHz, 2 MB Flash, 786 KB RAM. Er steuert die Arduino-Pins in Echtzeit (Zephyr-Betriebssystem). Er sitzt auf der Unterseite."),
        'PMIC1': ("Power-Management-IC PM4125", "Erzeugt die vielen Versorgungsspannungen für Prozessor und Speicher und enthält den Audio-Codec."),
        'U2901': ("WLAN-/Bluetooth-Modul", "WCBN3536A: WLAN 5 (2,4 und 5 GHz) und Bluetooth 5.1 für den Linux-Teil."),
        'ANT1': ("Antenne", "Eingebaute Antenne für WLAN und Bluetooth."),
        'U3001': ("USB-C-Brücke ANX7625", "Gibt das Bild des Prozessors über USB-C aus (DisplayPort) – so lässt sich ein Monitor anschließen."),
        'JUSB1': ("USB-C-Buchse", "Strom, Daten und Bildausgabe. Mit einem USB-C-Hub wird der UNO Q zum kleinen PC."),
        'JBTN1': ("Power-Taster", "Ein- und Ausschalten des Linux-Prozessors."),
        'JCTL1': ("Stecker JCTL (1,8 V)", "Steuer- und Debug-Pins des Linux-Prozessors: serielle Konsole, USB-Boot, Lautstärke, Reset. Achtung: nur 1,8 V!"),
        'JMEDIA1': ("Stecker JMEDIA (Unterseite)", "Hochgeschwindigkeits-Stecker für Kameras (MIPI-CSI) und Displays (MIPI-DSI)."),
        'JMISC1': ("Stecker JMISC (Unterseite)", "Weitere Pins von MCU und MPU, Audio und Stromversorgung."),
        'QWIIC1': ("Qwiic-Stecker", "I²C (I2C4) mit 3,3 V für Qwiic-/STEMMA-QT-Sensoren."),
        'JSPI1': ("SPI-Stecker JSPI", "SPI-Anschluss in ICSP-Form, wie beim Uno."),
        'JDIGITAL1': ("Buchsenleiste Digital", "D0 … D13, GND, AREF, SDA, SCL – 3,3-V-Logik, 5-V-tolerant."),
        'JANALOG1': ("Buchsenleiste Analog/Versorgung", "BOOT, IOREF, RESET, 3,3 V, 5 V, GND, VIN, A0 … A5."),
        'U2803': ("Schaltregler 5 V", "Macht aus VIN (7 … 24 V) effizient 5 V."),
        'U2801': ("Schaltregler (Unterseite)", "Erzeugt eine Systemspannung aus 5 V."), 'U2802': ("Schaltregler 3,8 V (Unterseite)", "Erzeugt 3,8 V für das Power-Management."),
        'U2501': ("Referenzspannung (Unterseite)", "Liefert eine genaue Referenzspannung für den ADC des Mikrocontrollers."),
        'U1101': ("Pegelwandler (Unterseite)", "Übersetzt Signale zwischen 1,8 V (Linux-Prozessor) und 3,3 V (Mikrocontroller)."),
        'U1102': ("Pegelwandler (Unterseite)", "Übersetzt Signale zwischen 1,8 V und 3,3 V."),
        'U3004': ("Spannungsregler 3,0 V", "Versorgung der USB-C-Brücke."),
        'Y2501': ("Quarz 16 MHz (Unterseite)", "Takt für den STM32-Mikrocontroller."), 'Y2502': ("Uhrenquarz 32,768 kHz (Unterseite)", "Takt für die Echtzeituhr (RTC) des Mikrocontrollers."),
        'Y3001': ("Quarz", "Takt der USB-C-Brücke ANX7625."), 'Y701': ("Quarz", "Haupttakt des Power-Management-ICs und des Prozessors."),
        'RT1901': ("Thermistor (NTC)", "Temperaturfühler für die Überwachung durch das Power-Management."),
    }
    for k in ('U2601', 'U2602', 'U2604'): ov[k] = ("ESD-Schutz USB-C", "Schützt die Leitungen der USB-C-Buchse vor elektrostatischen Entladungen.")
    for k in comps:
        if re.match(r'^U26(0[5-9]|1[0-2])$', k): ov[k] = ("ESD-Schutz (Unterseite)", "Schützt die Kamera-/Display-Leitungen vor elektrostatischen Entladungen.")
        m = re.match(r'^D27(\d{3})$', k)
        if m and int(m.group(1)) <= 104: ov[k] = (f"LED-Matrix: LED {int(m.group(1))}", "Eine von 104 LEDs der 8 × 13-Matrix. Der Mikrocontroller steuert sie per Charlieplexing – mit wenigen Pins sehr viele LEDs.")
        if re.match(r'^D27[34]0[12]$', k): ov[k] = ("RGB-LED", "Dreifarbige Status-LED (rot, grün, blau). Zwei gehören zum Linux-Prozessor, zwei zum Mikrocontroller.")
        if k == 'D27401': ov[k] = ("LED_BUILTIN (RGB-LED 3)", "Dreifarbige LED 3 am Mikrocontroller (rot PH10, grün PH11, blau PH12). Der rote Teil ist LED_BUILTIN. Achtung: Er leuchtet bei LOW.")
        if re.match(r'^Q270[789]$', k): ov[k] = ("Transistor (LED-Treiber, Unterseite)", "Schaltet die Farben einer RGB-LED.")

    def typ(ref, c):
        if ref == 'JUSB1': return 'usbc'
        if ref in ('JDIGITAL1', 'JANALOG1'): return 'buchse'
        if ref in ('JSPI1', 'JCTL1'): return 'stift'
        if ref == 'JBTN1': return 'taster'
        if ref == 'U2901': return 'schild'
        if re.match(r'^D27\d{3}$', ref): return 'led'
        if ref in ('SOC1', 'DRAM1', 'EMMC1', 'MCU1', 'PMIC1'): return 'chip'
        if ref.startswith('Y'): return 'quarzsmd'
        return typ_std(ref, c)
    parts = teile(comps, N, ov, set(), typ, skip_extra=())
    # BGA-Chips: Pads nicht als Beinchen ausgeben
    ports = {}
    for q in pins:
        if q['typ'] == 'io' and q.get('port'): ports.setdefault(q['port'], ['–'] * 16)[q['bit']] = q['id']
    return dict(
        id='unoq', name='UNO Q', titel='Arduino UNO Q',
        mcu=dict(name='STM32U585', arch='stm32', takt='160 MHz', flash='2 MB', ram='786 KB', eeprom='–', spannung='3,3 V (5-V-tolerant außer A0/A1)', adcBits=14, adcRef=3.3,
                 ref='MCU1', strom='max. 20 mA je Pin (STM32), Logik 3,3 V', mpu='Qualcomm QRB2210 (Linux)'),
        status='STM32U585 + QRB2210 · 3,3 V', farbe='#13343f',
        w=68.58, h=53.34, umriss=[[1, 0], [65.04, 0], [66.04, 1], [66.04, 2.54], [68.58, 5.08], [68.58, 37.85], [66.04, 40.39], [66.04, 51.82], [64.52, 53.34], [1, 53.34], [0, 52.34], [0, 1], [1, 0]],
        loecher=[[66.04, 35.56, 3.2], [66.04, 7.62, 3.2], [15.24, 50.8, 3.2], [13.97, 2.54, 3.2]],
        pins=pins, parts=parts, aufdruck=[["UNO Q", 33, 46.5, 3.0, 800]], leds=dict(L='D27401', Lfarbe='#ff3b30', Llow=True),  # Llow: leuchtet bei LOW
        ports={k: ports[k] for k in sorted(ports)},
        busse=dict(uart=dict(pins=['D0', 'D1'], rollen={'D0': 'RX – empfangen', 'D1': 'TX – senden'}, tx=['D1'], rx=['D0'], serial='Serial1'),
                   i2c=dict(pins=['SDA', 'SCL', 'A4', 'A5', 'QW-SDA', 'QW-SCL'], rollen={'SDA': 'SDA – Daten (I2C2)', 'SCL': 'SCL – Takt (I2C2)', 'A4': 'SDA (I2C3)', 'A5': 'SCL (I2C3)', 'QW-SDA': 'SDA (I2C4)', 'QW-SCL': 'SCL (I2C4)'},
                            sda=['SDA'], scl=['SCL']),
                   spi=dict(pins=['D10', 'D11', 'D12', 'D13', 'ICSP1', 'ICSP3', 'ICSP4'], rollen={'D10': 'SS', 'D11': 'MOSI', 'D12': 'MISO', 'D13': 'SCK'}, ss=['D10'], sck=['D13'], mosi=['D11'], miso=['D12'], cs=10)),
        uartHinweis="Beim UNO Q läuft die Verbindung zum PC über den Linux-Teil. Die Pins D0/D1 sind eine eigene UART des Mikrocontrollers (USART1). Achtung: 3,3-V-Logik!",
    )


B = [uno(), mega(), nano(), unoq()]
for b in B:
    print(b['id'], len(b['pins']), 'Pins', len(b['parts']), 'Teile', sum(1 for p in b['pins'] if p.get('chipPos')), 'mit Chip-Pad')
open(os.path.join(PROJEKT, 'boards.js'), 'w', encoding='utf-8').write('// Automatisch erzeugt aus den offiziellen CAD-Daten (docs.arduino.cc) – build.py\nexport const BOARDS = ' + json.dumps(B, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(round(os.path.getsize(os.path.join(PROJEKT, 'boards.js')) / 1024), 'KB')
