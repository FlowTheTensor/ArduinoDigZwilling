# Einheitliches Einlesen der CAD-Daten: Eagle (.brd XML), Allegro IPC-D-356, Altium PcbDoc
import xml.etree.ElementTree as ET, math, re, collections, struct
import olefile


def _rot(px, py, ang, mirror):
    if mirror: px = -px
    a = math.radians(ang); c, s = math.cos(a), math.sin(a)
    return px * c - py * s, px * s + py * c


def eagle(path):
    t = ET.parse(path).getroot()
    pk = {}
    for lib in t.iter('library'):
        for p in lib.iter('package'):
            pads, xs, ys = [], [], []
            for e in p:
                if e.tag == 'smd':
                    x, y, dx, dy = (float(e.get(k)) for k in ('x', 'y', 'dx', 'dy'))
                    if e.get('rot', 'R0') in ('R90', 'R270'): dx, dy = dy, dx
                    pads.append((e.get('name'), x, y, dx, dy, False))
                    xs += [x - dx / 2, x + dx / 2]; ys += [y - dy / 2, y + dy / 2]
                elif e.tag == 'pad':
                    x, y = float(e.get('x')), float(e.get('y'))
                    d = float(e.get('diameter') or 0) or float(e.get('drill')) * 1.8
                    pads.append((e.get('name'), x, y, d, d, True))
                    xs += [x - d / 2, x + d / 2]; ys += [y - d / 2, y + d / 2]
                elif e.tag in ('wire', 'rectangle') and e.get('layer') in ('21', '51'):
                    xs += [float(e.get('x1')), float(e.get('x2'))]; ys += [float(e.get('y1')), float(e.get('y2'))]
                elif e.tag == 'circle' and e.get('layer') in ('21', '51'):
                    x, y, r = float(e.get('x')), float(e.get('y')), float(e.get('radius'))
                    xs += [x - r, x + r]; ys += [y - r, y + r]
            pk[(lib.get('name'), p.get('name'))] = (pads, (min(xs), min(ys), max(xs), max(ys)) if xs else None)
    netz = {}
    for s in t.iter('signal'):
        for c in s.iter('contactref'):
            netz[(c.get('element'), c.get('pad'))] = s.get('name')
    comps = {}
    for e in t.iter('element'):
        pads, bb = pk.get((e.get('library'), e.get('package')), ([], None))
        x0, y0 = float(e.get('x')), float(e.get('y'))
        rot = e.get('rot', 'R0'); mir = rot.startswith('M')
        ang = float(rot.lstrip('MSR') or 0)
        P = []
        for (n, px, py, dx, dy, tht) in pads:
            rx, ry = _rot(px, py, ang, mir)
            if round(ang) % 180 == 90: dx, dy = dy, dx
            P.append(dict(n=n, x=x0 + rx, y=y0 + ry, dx=dx, dy=dy, tht=tht, net=netz.get((e.get('name'), n))))
        B = None
        if bb:
            pts = [_rot(px, py, ang, mir) for px, py in ((bb[0], bb[1]), (bb[2], bb[1]), (bb[0], bb[3]), (bb[2], bb[3]))]
            B = [x0 + min(p[0] for p in pts), y0 + min(p[1] for p in pts), x0 + max(p[0] for p in pts), y0 + max(p[1] for p in pts)]
        comps[e.get('name')] = dict(wert=e.get('value') or '', pkg=e.get('package') or '', desc='', unten=mir, pads=P, bb=B)
    um, loecher = [], []
    for w in t.find('drawing/board/plain'):
        if w.tag == 'wire' and w.get('layer') == '20':
            um.append([float(w.get(k)) for k in ('x1', 'y1', 'x2', 'y2')] + [float(w.get('curve', 0))])
        if w.tag == 'hole':
            loecher.append([float(w.get('x')), float(w.get('y')), float(w.get('drill'))])
    return comps, um, loecher


def ipc(path, transform):
    comps = collections.defaultdict(lambda: dict(wert='', pkg='', desc='', unten=False, pads=[], bb=None))
    rx = re.compile(r"A(\d\d)X([+-]\d+)Y([+-]\d+)X(\d+)Y(\d+)(?:R(\d+))?")
    for l in open(path, encoding='latin-1'):
        if not (l.startswith('327') or l.startswith('317')): continue
        net = l[3:17].strip(); ref = l[20:26].strip(); pin = l[27:31].strip()
        m = rx.search(l)
        if not m or ref == 'VIA': continue
        lay, x, y, dx, dy, r = m.groups()
        x, y, dx, dy = int(x) / 1000, int(y) / 1000, int(dx) / 1000, int(dy) / 1000
        if r in ('090', '270'): dx, dy = dy, dx
        X, Y, DX, DY = transform(x, y, dx, dy)
        c = comps[ref]
        c['pads'].append(dict(n=pin, x=X, y=Y, dx=DX, dy=DY, tht=lay == '00', net=net if net not in ('N/C',) else None))
        if lay == '08': c['unten'] = True
    return dict(comps)


def _recs(b):
    out = []; i = 0
    while i + 4 <= len(b):
        n = struct.unpack_from('<I', b, i)[0]; i += 4
        out.append(b[i:i + n].decode('latin-1').strip('\x00')); i += n
    return [dict(kv.split('=', 1) for kv in r.split('|') if '=' in kv) for r in out]


def altium(path, dx0, dy0):
    o = olefile.OleFileIO(path)
    cl = _recs(o.openstream('Components6/Data').read())
    nets = [r.get('NAME') for r in _recs(o.openstream('Nets6/Data').read())]
    b = o.openstream('Pads6/Data').read(); i = 0
    comps = {}
    for k, c in enumerate(cl):
        comps[c.get('SOURCEDESIGNATOR')] = dict(wert='', pkg=c.get('PATTERN', ''), desc=c.get('SOURCEDESCRIPTION', ''),
                                                unten=c.get('LAYER') == 'BOTTOM', pads=[], bb=None, _k=k,
                                                hoehe=float(c.get('HEIGHT', '0mil').replace('mil', '')) * 0.0254)
    nachk = {c['_k']: r for r, c in comps.items()}
    k = 0.00000254
    while i < len(b):
        i += 1
        n = struct.unpack_from('<I', b, i)[0]; i += 4
        name = b[i + 1:i + 1 + b[i]].decode('latin-1'); i += n
        for _ in range(3):
            n = struct.unpack_from('<I', b, i)[0]; i += 4 + n
        n = struct.unpack_from('<I', b, i)[0]; i += 4; s5 = b[i:i + n]; i += n
        n = struct.unpack_from('<I', b, i)[0]; i += 4 + n
        layer = s5[0]; net = struct.unpack_from('<H', s5, 3)[0]; comp = struct.unpack_from('<H', s5, 7)[0]
        x, y, tx, ty = struct.unpack_from('<iiii', s5, 13)
        hole = struct.unpack_from('<i', s5, 45)[0]
        rot = struct.unpack_from('<d', s5, 52)[0]
        tx, ty = tx * k, ty * k
        if round(rot) % 180 == 90: tx, ty = ty, tx
        if comp not in nachk: continue
        c = comps[nachk[comp]]
        nn = nets[net] if net < len(nets) else None
        c['pads'].append(dict(n=name, x=x * k - dx0, y=y * k - dy0, dx=tx, dy=ty, tht=hole > 0, net=nn, layer=layer))
    return comps
