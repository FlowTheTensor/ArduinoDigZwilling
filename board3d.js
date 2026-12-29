// =============================================================================
// board3d.js – baut ein Arduino-Board aus boards.js als 3D-Modell (three.js).
// Gemeinsam genutzt vom Labor (labor.html); dieselbe Darstellung wie in app.js.
// =============================================================================
import * as THREE from "three";

export const S = 0.1;                     // 1 mm = 0.1 Szeneneinheiten
export const PCB = 1.6;
export const HOEHE_LEISTE = 2.4;          // bewusst flach (echt: 8,5 mm)
const C = (h) => new THREE.Color(h);

// gruppe: THREE.Group, in die das Board gebaut wird. ursprung: Lage der Board-Ecke (mm) im Labor.
export function baueBoard(B, gruppe, ursprung = { x: 0, y: 0 }, mitte = { x: B.w / 2, y: B.h / 2 }) {
  const welt = (x, y, h = 0) => new THREE.Vector3((x + ursprung.x - mitte.x) * S, h * S, -(y + ursprung.y - mitte.y) * S);
  const bauteile = [], leds = {}, ledLicht = {}, pickbar = [];
  // ---------------------------------------------------------------------------
  // Materialien
  // ---------------------------------------------------------------------------
  const mat = (farbe, o = {}) => new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.6, metalness: 0.1, ...o });
  const M = {
    metall: mat(0xc8ccd2, { metalness: 0.85, roughness: 0.3 }),
    schwarz: mat(0x15171a, { roughness: 0.75 }),
    chip: mat(0x1b1d20, { roughness: 0.7 }),
    gold: mat(0xd9b35a, { metalness: 0.9, roughness: 0.3 }),
    widerstand: mat(0x1a1a1a, { roughness: 0.5 }),
    kondensator: mat(0xb08455, { roughness: 0.6 }),
    spule: mat(0x3a3d42, { roughness: 0.5 }),
    diode: mat(0x2a2a2e, { roughness: 0.5 }),
    varistor: mat(0x6f6a62, { roughness: 0.6 }),
    sicherung: mat(0x2f8f3a), resonator: mat(0x2a6fdb), stecker: mat(0xe8e2d0, { roughness: 0.7 }),
    elko: mat(0x23262b, { roughness: 0.5 }), sockel: mat(0x24272c), loetzinn: mat(0xb9bcc2, { metalness: 0.9, roughness: 0.35 }),
    sonst: mat(0x55595f), rot: mat(0xc62c3b), weiss: mat(0xeeeeee, { roughness: 0.4 }), loch: mat(0x050505),
  };
  const EINHEIT = new THREE.BoxGeometry(1, 1, 1);

  // ---------------------------------------------------------------------------
  // Geometrie-Helfer
  // ---------------------------------------------------------------------------

  function bauteil(teile, titel, text) {
    (Array.isArray(teile) ? teile : [teile]).forEach((t) => { t.userData.bauteil = { titel, text }; bauteile.push(t); });
  }
  // Quader im Board-Koordinatensystem (mm); unten = auf der Unterseite (nach unten wachsend)
  function quader(x1, x2, y1, y2, h1, h2, m, unten = false) {
    const k = new THREE.Mesh(EINHEIT, m);
    const a = unten ? -PCB - h2 : h1, b = unten ? -PCB - h1 : h2;
    k.scale.set(Math.max(0.05, (x2 - x1)) * S, Math.max(0.02, (b - a)) * S, Math.max(0.05, (y2 - y1)) * S);
    k.position.copy(welt((x1 + x2) / 2, (y1 + y2) / 2, (a + b) / 2));
    gruppe.add(k); return k;
  }
  function zylinder(x, y, r, h1, h2, m, unten = false, achse = "y") {
    const k = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, (h2 - h1) * S, 28), m);
    const a = unten ? -PCB - h2 : h1, b = unten ? -PCB - h1 : h2;
    k.position.copy(welt(x, y, (a + b) / 2));
    if (achse === "x") k.rotation.z = Math.PI / 2;
    gruppe.add(k); return k;
  }
  function textTextur(zeilen, breite, hoehe, kerbe = true) {
    const c = document.createElement("canvas");
    const px = 40; c.width = Math.max(64, Math.round(breite * px)); c.height = Math.max(32, Math.round(hoehe * px));
    const g = c.getContext("2d");
    g.fillStyle = "#1b1d20"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#c9ccd1"; g.textAlign = "center"; g.textBaseline = "middle";
    const n = zeilen.length;
    zeilen.forEach((z, i) => {
      const fs = Math.min(c.height / (n + 1.2), c.width / Math.max(4, z.length * 0.62)) * (i === 0 ? 1 : 0.75);
      g.font = `${i === 0 ? 700 : 400} ${fs}px "JetBrains Mono", Consolas, monospace`;
      g.fillText(z, c.width / 2, c.height * (i + 1) / (n + 1));
    });
    if (kerbe) { g.fillStyle = "#0b0c0e"; g.beginPath(); g.arc(c.width - c.height * 0.18, c.height * 0.2, c.height * 0.07, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  // Würfel mit Textur nur auf der Oberseite
  function texturMats(map, unten = false) {
    const o = mat(0xffffff, { map, roughness: 0.7 });
    return unten ? [M.chip, M.chip, M.chip, o, M.chip, M.chip] : [M.chip, M.chip, o, M.chip, M.chip, M.chip];
  }

  // ---------------------------------------------------------------------------
  // Platine mit Aufdruck
  // ---------------------------------------------------------------------------
  function platinenTextur(unten) {
    const PPM = Math.min(30, 2600 / Math.max(B.w, B.h));
    const c = document.createElement("canvas");
    c.width = Math.round(B.w * PPM); c.height = Math.round(B.h * PPM);
    const g = c.getContext("2d");
    const X = (x) => x * PPM, Y = (y) => (B.h - y) * PPM;
    const grund = C(B.farbe);
    const hell = grund.clone().offsetHSL(0, 0, 0.04).getStyle(), dunkel = grund.clone().offsetHSL(0, 0, -0.04).getStyle();
    const v = g.createLinearGradient(0, 0, c.width, c.height); v.addColorStop(0, hell); v.addColorStop(1, dunkel);
    g.fillStyle = v; g.fillRect(0, 0, c.width, c.height);
    if (!unten) {
      // Leiterbahnen: Pin → Beinchen des Controllers (nur wenn der Controller oben sitzt)
      g.strokeStyle = "rgba(140, 235, 240, .2)"; g.lineWidth = 0.45 * PPM; g.lineCap = "round"; g.lineJoin = "round";
      B.pins.filter((p) => p.chipPos && !p.chipUnten).forEach((p, i) => {
        const [cx, cy] = p.chipPos;
        const ym = p.y + (cy - p.y) * (0.35 + (i % 5) * 0.08);
        g.beginPath(); g.moveTo(X(p.x), Y(p.y)); g.lineTo(X(p.x), Y(ym)); g.lineTo(X(cx), Y(ym)); g.lineTo(X(cx), Y(cy)); g.stroke();
      });
    }
    B.loecher.forEach(([x, y, d]) => { g.fillStyle = "#c9a45a"; g.beginPath(); g.arc(X(x), Y(y), d * 0.8 * PPM, 0, 7); g.fill(); });
    g.fillStyle = "#f2f6f7"; g.textBaseline = "middle";
    const text = (t, x, y, mm, rot = 0, gew = 700, align = "center") => {
      g.save(); g.translate(X(x), Y(y)); g.rotate(rot); g.textAlign = align;
      g.font = `${gew} ${mm * PPM}px "JetBrains Mono", Consolas, monospace`; g.fillText(t, 0, 0); g.restore();
    };
    if (unten) {
      text(B.name, B.w / 2, B.h / 2 + 1.5, Math.min(5, B.h / 6), 0, 800);
      text("Unterseite", B.w / 2, B.h / 2 - 2.5, Math.min(1.6, B.h / 12), 0, 400);
    } else {
      const reihe = B.pins.filter((p) => !p.icsp && !p.klein);
      reihe.forEach((p) => {
        const nach = reihe.filter((q) => q !== p && Math.hypot(q.x - p.x, q.y - p.y) < 2.7);
        const waagrecht = nach.length ? nach.every((q) => Math.abs(q.y - p.y) < 0.5) : true;
        const pwm = p.f.includes("pwm") ? "~" : "";
        let name = /^D\d+$/.test(p.id) ? pwm + p.id.slice(1) : p.id;
        if (name === "NC") name = "";
        const mm = B.w < 50 ? 1.0 : 1.2;
        if (waagrecht) {
          const oben = p.y > B.h / 2;
          text(name, p.x, p.y + (oben ? -1.9 : 1.9), mm, -Math.PI / 2, 700, oben ? "right" : "left");
        } else {
          const links = p.x < B.w - 4;
          text(name, p.x + (links ? -1.9 : 1.9), p.y, mm * 0.9, 0, 700, links ? "right" : "left");
        }
      });
      (B.aufdruck || []).forEach(([t, x, y, mm, gew]) => text(t, x, y, mm, 0, gew || 700));
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    t.repeat.set(1 / B.w, 1 / B.h);
    return t;
  }

  function platineBauen() {
    const form = new THREE.Shape();
    const um = B.umriss && B.umriss.length > 2 ? B.umriss : [[0, 0], [B.w, 0], [B.w, B.h], [0, B.h]];
    um.forEach(([x, y], i) => (i ? form.lineTo(x, y) : form.moveTo(x, y)));
    B.loecher.forEach(([x, y, d]) => { const h = new THREE.Path(); h.absarc(x, y, d / 2, 0, Math.PI * 2, true); form.holes.push(h); });
    const rand = new THREE.Mesh(new THREE.ExtrudeGeometry(form, { depth: PCB, bevelEnabled: false, curveSegments: 24 }),
      [mat(C(B.farbe).offsetHSL(0, 0, -0.08)), mat(C(B.farbe).offsetHSL(0, 0, -0.12))]);
    const lege = (m) => { m.rotation.x = -Math.PI / 2; m.scale.setScalar(S); m.position.set((ursprung.x - mitte.x) * S, 0, -(ursprung.y - mitte.y) * S); };
    lege(rand); rand.position.y = -PCB * S; gruppe.add(rand);
    const oben = new THREE.Mesh(new THREE.ShapeGeometry(form, 24), mat(0xffffff, { map: platinenTextur(false), roughness: 0.55 }));
    lege(oben); oben.position.y = 0.002; gruppe.add(oben);
    const unten = new THREE.Mesh(new THREE.ShapeGeometry(form, 24), mat(0xffffff, { map: platinenTextur(true), roughness: 0.6, side: THREE.BackSide }));
    lege(unten); unten.position.y = -PCB * S - 0.002; gruppe.add(unten);
  }

  // ---------------------------------------------------------------------------
  // Bauteile
  // ---------------------------------------------------------------------------

  const pinAn = (x, y) => B.pins.some((p) => Math.abs(p.x - x) < 0.4 && Math.abs(p.y - y) < 0.4);
  function teilBauen(t) {
    const [x1, y1, x2, y2] = t.bb, u = t.unten;
    const w = x2 - x1, h = y2 - y1, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const kurz = Math.min(w, h);
    const teile = [];
    const q = (a, b, c, d, h1, h2, m) => { const k = quader(a, b, c, d, h1, h2, m, u); teile.push(k); return k; };
    switch (t.art) {
      case "usbb": q(x1, x2, y1, y2, 0, 10.9, M.metall); q(x1 - 0.1, x1 + 1.4, my - 3.5, my + 3.5, 2.5, 8.4, M.schwarz); break;
      case "hohl": { q(x1, x2, y1, y2, 0, 10.9, M.schwarz); const z = zylinder(x1 - 0.05, my, 3.2, 0, 0.5, M.loch, u, "x"); z.position.y = welt(0, 0, 6.3).y; teile.push(z); break; }
      case "usbc": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 3.2, M.metall); break;
      case "elko": { const r = kurz / 2 * 0.92; teile.push(zylinder(mx, my, r, 0, 6.2, M.elko, u)); teile.push(zylinder(mx, my, r * 0.97, 6.2, 6.3, M.metall, u)); break; }
      case "dil": {
        q(x1 - 0.6, x2 + 0.6, y1 + 0.4, y2 - 0.4, 0, 3.0, M.sockel);
        q(x1 + 0.2, x2 - 0.2, y1 + 1.7, y2 - 1.7, 3.6, 6.9, texturMats(textTextur([B.mcu.name.toUpperCase() + "-PU", "AVR · " + B.mcu.flash + " Flash"], w, h - 3.4)));
        (t.pads || []).forEach(([px, py]) => {
          const o = py > my ? -0.9 : 0.9;
          q(px - 0.25, px + 0.25, py - 0.15 + o, py + 0.15 + o, 3.0, 4.8, M.metall);
        });
        break;
      }
      case "chip": {
        const viele = (t.pads || []).length;
        const einzug = viele > 40 ? 1.3 : viele > 6 ? 0.45 : 0.1;
        const hoehe = kurz > 8 ? 1.3 : kurz > 3 ? 1.0 : 0.8;
        const m = t.titel.match(/(ATmega\w+|RA4M1|STM32\w+|QRB\d+|LPDDR4|eMMC|PM\d+|LMV358|NCP1117|LP2985|LD1117|ANX\d+)/i);
        const zeigeText = m && w > 3.2 && h > 3.2;
        q(x1 + einzug, x2 - einzug, y1 + einzug, y2 - einzug, 0.05, hoehe,
          zeigeText ? texturMats(textTextur([m[1].toUpperCase()], w - 2 * einzug, h - 2 * einzug, false), u) : M.chip);
        if (viele && viele <= 128) t.pads.forEach(([px, py, dx, dy]) => q(px - dx / 2, px + dx / 2, py - dy / 2, py + dy / 2, 0, 0.25, M.loetzinn));
        break;
      }
      case "buchse": q(x1, x2, y1, y2, 0, HOEHE_LEISTE, M.schwarz); break;
      case "stift":
        q(x1, x2, y1, y2, 0, 1.2, M.schwarz);
        (t.pads || []).forEach(([px, py]) => { if (!pinAn(px, py)) q(px - 0.32, px + 0.32, py - 0.32, py + 0.32, 1.2, 3.6, M.gold); });
        break;
      case "kastell": (t.pads || []).forEach(([px, py, dx, dy]) => { if (!pinAn(px, py)) q(px - dx / 2, px + dx / 2, py - dy / 2, py + dy / 2, 0, 0.06, M.gold); }); break;
      case "loecher":
        if (t.pads && t.pads.length) t.pads.forEach(([px, py, dx]) => teile.push(zylinder(px, py, Math.max(0.5, dx / 2), 0, 0.08, M.gold, u)));
        else q(x1, x2, y1, y2, 0, 0.06, M.gold);
        break;
      case "quarz": q(x1 + 0.3, x2 - 0.3, y1 + 0.3, y2 - 0.3, 0, 3.6, M.metall); break;
      case "quarzsmd": q(x1, x2, y1, y2, 0, 0.8, M.metall); break;
      case "resonator": q(x1, x2, y1, y2, 0, 1.2, M.resonator); break;
      case "taster":
        if (kurz > 4) { q(x1 + 1, x2 - 1, y1 + 0.5, y2 - 0.5, 0, 3.4, M.metall); teile.push(zylinder(mx, my, 1.7, 3.4, 4.2, M.rot, u)); }
        else q(x1, x2, y1, y2, 0, 1.6, M.weiss);
        break;
      case "widerstand": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.45, M.widerstand); break;
      case "rnetz": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.5, M.widerstand); break;
      case "kondensator": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.55, M.kondensator); break;
      case "spule": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.8, M.spule); break;
      case "diode": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.9, M.diode); break;
      case "varistor": q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.6, M.varistor); break;
      case "transistor": q(x1 + 0.3, x2 - 0.3, y1 + 0.3, y2 - 0.3, 0, 0.9, M.schwarz); break;
      case "sicherung": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 1.4, M.sicherung); break;
      case "stecker": q(x1 + 0.2, x2 - 0.2, y1 + 0.2, y2 - 0.2, 0, 1.6, M.stecker); break;
      case "antenne": q(x1, x2, y1, y2, 0, 0.6, M.schwarz); break;
      case "schild": q(x1, x2, y1, y2, 0, 1.8, M.metall); break;
      case "loetbruecke": q(x1, x2, y1, y2, 0, 0.05, M.gold); break;
      case "led": {
        const matrix = /^D27[01]\d{2}$/.test(t.ref);
        const m = mat(matrix ? 0x6d6f66 : 0xa8a89a, { emissive: 0xffc531, emissiveIntensity: 0, roughness: 0.3 });
        const e = matrix ? Math.min(w, h) * 0.22 : 0.1;
        q(x1 + e, x2 - e, y1 + e, y2 - e, 0, matrix ? 0.35 : 0.55, m);
        leds[t.ref] = { m, x: mx, y: my, u };
        break;
      }
      default: q(x1 + 0.1, x2 - 0.1, y1 + 0.1, y2 - 0.1, 0, 0.6, M.sonst);
    }
    if (teile.length) bauteil(teile, t.titel + (t.unten ? " · Unterseite" : ""), t.text);
  }

  // LEDs

  function ledSetzen(rolle, an, farbe) {
    const ref = B.leds[rolle]; if (!ref || !leds[ref]) return;
    const l = leds[ref];
    if (farbe) l.m.emissive.set(farbe);
    l.m.emissiveIntensity = an ? 2.4 : 0;
    if (!ledLicht[rolle]) {
      const li = new THREE.PointLight(farbe || 0xffc531, 0, 1.0); li.position.copy(welt(l.x, l.y, l.u ? -PCB - 2 : 2)); gruppe.add(li); ledLicht[rolle] = li;
    }
    if (farbe) ledLicht[rolle].color.set(farbe);
    ledLicht[rolle].intensity = an ? (B.leds.Lfarbe ? 0.05 : 0.6) : 0;   // UNO Q: vier LEDs dicht nebeneinander, nur eine leuchtet
  }

  // ---------------------------------------------------------------------------
  // Pins (anklickbar)
  // ---------------------------------------------------------------------------

  function pinsBauen() {
    const artVon = Object.fromEntries(B.parts.map((t) => [t.ref, t.art]));
    B.pins.forEach((p) => {
      const art = artVon[p.leiste] || "buchse";
      const m = new THREE.MeshStandardMaterial({ color: 0x2a2e33, emissive: 0x000000, roughness: 0.5 });
      let mesh;
      if (art === "stift") {
        m.metalness = 0.8; m.roughness = 0.3;
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.64 * S, 2.4 * S, 0.64 * S), m);
        mesh.position.copy(welt(p.x, p.y, 2.4)); p.oben = welt(p.x, p.y, 3.7);
      } else if (art === "kastell") {
        m.metalness = 0.6;
        mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, 0.12 * S, 1.5 * S), m);
        mesh.position.copy(welt(p.x, p.y, 0.06)); p.oben = welt(p.x, p.y, 0.2);
      } else if (p.klein) {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6 * S, 0.3 * S, 0.6 * S), m);
        mesh.position.copy(welt(p.x, p.y, 1.75)); p.oben = welt(p.x, p.y, 1.95);
      } else {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(1.5 * S, 0.3 * S, 1.5 * S), m);
        mesh.position.copy(welt(p.x, p.y, HOEHE_LEISTE + 0.05)); p.oben = welt(p.x, p.y, HOEHE_LEISTE + 0.3);
      }
      p.art = art;
      mesh.userData.pin = p; gruppe.add(mesh); pickbar.push(mesh);
      p.mesh = mesh; p.mat = m;
    });
  }


  platineBauen();
  B.parts.forEach(teilBauen);
  pinsBauen();
  ledSetzen("ON", true, 0x35ff6a);
  ["L", "TX", "RX"].forEach((r) => ledSetzen(r, false, 0xffc531));
  return { welt, bauteile, leds, pickbar, ledSetzen };
}
