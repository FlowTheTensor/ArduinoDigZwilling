// =============================================================================
// ansicht3d.js – dieselbe Schaltung in 3D: Board aus den CAD-Daten, Steckbrett,
// Kabel, LEDs, Widerstände, Taster. Stecken und Taster drücken geht auch hier.
// =============================================================================
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { baueBoard, S } from "../board3d.js";
import { LED_FARBEN, KABEL_FARBEN, farbringe } from "./schaltung.js";

const istDunkel = () => (window.farbschema ? window.farbschema.istDunkel() : true);

export class Ansicht3D {
  constructor(el, ctrl) {
    this.el = el; this.ctrl = ctrl; this.aktiv = false;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, 2)); r.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(r.domElement);
    this.szene = new THREE.Scene();
    this.kamera = new THREE.PerspectiveCamera(38, 1, 0.05, 400);
    this.steuerung = new OrbitControls(this.kamera, r.domElement);
    this.steuerung.enableDamping = true; this.steuerung.maxPolarAngle = Math.PI * 0.49;
    this.szene.add(new THREE.HemisphereLight(0xffffff, 0x6a7380, 1.5));
    const sonne = new THREE.DirectionalLight(0xffffff, 1.8); sonne.position.set(-4, 10, 6); this.szene.add(sonne);
    this.strahl = new THREE.Raycaster(); this.maus = new THREE.Vector2();
    new ResizeObserver(() => this.groesse()).observe(el);
    r.domElement.addEventListener("pointerdown", (e) => this.runter(e));
    r.domElement.addEventListener("pointermove", (e) => this.bewegen(e));
    r.domElement.addEventListener("pointerup", (e) => this.hoch(e));
    r.domElement.addEventListener("pointercancel", (e) => this.hoch(e));
    r.domElement.addEventListener("pointerleave", () => this.ctrl.hover(null));
    document.addEventListener("farbschemawechsel", () => this.gitterFaerben());
    // Nur zeichnen, wenn sich etwas geändert hat – so bleibt Rechenzeit für den Sketch (wichtig bei langsamen Rechnern)
    this.schmutzig = true;
    let zuletzt = 0;
    this.steuerung.addEventListener("change", () => { this.schmutzig = true; });
    const schleife = (t) => {
      requestAnimationFrame(schleife);
      if (!this.aktiv) return;
      const bewegt = this.steuerung.update();
      if (bewegt || this.schmutzig || t - zuletzt > 1000) { this.renderer.render(this.szene, this.kamera); this.schmutzig = false; zuletzt = t || 0; this.ctrl.ansichtBewegt?.(); }
    };
    schleife();
  }
  groesse() {
    this.schmutzig = true;
    const w = this.el.clientWidth, h = this.el.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.kamera.aspect = w / h; this.kamera.updateProjectionMatrix();
  }
  zeigen(an) {  this.schmutzig = true;this.aktiv = an; this.el.hidden = !an; if (an) this.groesse(); }
  gitterFaerben() {
    if (this.gitter) this.szene.remove(this.gitter);
    this.gitter = istDunkel() ? new THREE.GridHelper(40, 80, 0x6b1520, 0x1f2b38) : new THREE.GridHelper(40, 80, 0xf3cdd4, 0xd3dde6);
    this.gitter.position.y = -0.95; this.szene.add(this.gitter);
  }

  aufbauen(B, sb, loecher, behalteAnsicht = false) {
    this.schmutzig = true;
    this.B = B; this.sb = sb; this.loecher = loecher;
    if (this.gruppe) { this.szene.remove(this.gruppe); this.gruppe.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    this.gruppe = new THREE.Group(); this.szene.add(this.gruppe);
    const rb = sb.rahmen, basis = sb.basisRahmen || rb;
    this.mitte = { x: (Math.min(0, basis.x1) + Math.max(B.w, basis.x2)) / 2, y: (basis.y1 + B.h) / 2 };   // fest: das Brett wächst nach rechts
    const M = this.mitte;
    this.welt = (x, y, h = 0) => new THREE.Vector3((x - M.x) * S, h * S, -(y - M.y) * S);
    this.modell = baueBoard(B, this.gruppe, { x: 0, y: 0 }, M);
    this.gitterFaerben();
    // Steckbrett
    const c = document.createElement("canvas"), PPM = 16;
    c.width = Math.round((rb.x2 - rb.x1) * PPM); c.height = Math.round((rb.y2 - rb.y1) * PPM);
    const g = c.getContext("2d");
    const X = (x) => (x - rb.x1) * PPM, Y = (y) => (rb.y2 - y) * PPM;
    g.fillStyle = "#efede7"; g.fillRect(0, 0, c.width, c.height);
    const ry = sb.reiheY;
    g.fillStyle = "#d8d4ca"; g.fillRect(X(rb.x1 + 1), Y(ry.f - 1.6), (rb.x2 - rb.x1 - 2) * PPM, (ry.f - ry.e - 3.2) * PPM);
    Object.entries(sb.schieneY).forEach(([s, y]) => {
      const plus = s.endsWith("+"); const yy = y + (s.startsWith("u") ? (plus ? -1.4 : 1.4) : (plus ? 1.4 : -1.4));
      g.strokeStyle = plus ? "#d92b2b" : "#2e6fd8"; g.lineWidth = 0.35 * PPM;
      g.beginPath(); g.moveTo(X(rb.x1 + 3), Y(yy)); g.lineTo(X(rb.x2 - 3), Y(yy)); g.stroke();
      g.fillStyle = g.strokeStyle; g.font = `700 ${2.4 * PPM}px JetBrains Mono, monospace`; g.textAlign = "center"; g.textBaseline = "middle";
      [rb.x1 + 1.8, rb.x2 - 1.8].forEach((x) => g.fillText(plus ? "+" : "−", X(x), Y(y)));
    });
    g.fillStyle = "#8a8578"; g.font = `${1.5 * PPM}px JetBrains Mono, monospace`;
    for (let k = 1; k <= sb.spalten; k++) if (k === 1 || k % 5 === 0) { const x = sb.x1 + (k - 1) * 2.54; g.fillText(k, X(x), Y(ry.a - 2.6)); g.fillText(k, X(x), Y(ry.j + 2.0)); }
    Object.entries(ry).forEach(([r, y]) => { g.fillText(r, X(sb.x1 - 2.8), Y(y)); g.fillText(r, X(sb.x1 + (sb.spalten - 1) * 2.54 + 2.8), Y(y)); });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const weiss = new THREE.MeshStandardMaterial({ color: 0xe6e3db, roughness: 0.8 });
    const brett = new THREE.Mesh(new THREE.BoxGeometry((rb.x2 - rb.x1) * S, 0.85, (rb.y2 - rb.y1) * S),
      [weiss, weiss, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), weiss, weiss, weiss]);
    brett.position.copy(this.welt((rb.x1 + rb.x2) / 2, (rb.y1 + rb.y2) / 2, -4.25));
    this.gruppe.add(brett);
    // Löcher des Bretts als Instanzen (anklickbar)
    const brettL = Object.values(loecher).filter((l) => l.art !== "pin");
    this.brettL = brettL;
    const lochGeo = new THREE.BoxGeometry(1.05 * S, 0.05 * S, 1.05 * S);
    this.lochMesh = new THREE.InstancedMesh(lochGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), brettL.length);
    const m4 = new THREE.Matrix4();
    brettL.forEach((l, i) => { m4.setPosition(this.welt(l.x, l.y, 0.03)); this.lochMesh.setMatrixAt(i, m4); this.lochMesh.setColorAt(i, new THREE.Color(0x3d3c38)); });
    this.gruppe.add(this.lochMesh);
    this.teilGruppe = new THREE.Group(); this.gruppe.add(this.teilGruppe);
    this.vorschau = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineDashedMaterial({ color: 0xff3448, dashSize: 0.12, gapSize: 0.08 }));
    this.vorschau.visible = false; this.gruppe.add(this.vorschau);
    // Kamera
    if (behalteAnsicht) return;
    const breite = (Math.max(B.w, rb.x2) - Math.min(0, rb.x1)) * S, tiefe = (B.h - rb.y1) * S;
    const f = Math.max(breite, tiefe * 1.15) * Math.max(1, 1.4 / Math.max(0.3, this.kamera.aspect || 1.5));
    this.kamera.position.set(0.05 * f, 1.05 * f, 0.95 * f); this.steuerung.target.set(0, 0, 0.05 * f); this.steuerung.update();
    this.steuerung.maxDistance = f * 4; this.steuerung.minDistance = 1;
  }

  // Bildschirmposition der rechten Brettkante (für die Knöpfe + / −)
  brettKante() {
    if (!this.aktiv || !this.sb) return null;
    const rb = this.sb.rahmen, q = this.welt(rb.x2, (rb.y1 + rb.y2) / 2, 0).project(this.kamera);
    if (q.z > 1) return null;
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (q.x + 1) / 2 * r.width, y: r.top + (1 - q.y) / 2 * r.height };
  }

  // Lage eines Lochs (Oberkante) in der Szene
  lochPunkt(id) {
    const l = this.loecher[id]; if (!l) return new THREE.Vector3();
    if (l.art === "pin") return l.pin.oben ? l.pin.oben.clone() : this.welt(l.x, l.y, 2.7);
    return this.welt(l.x, l.y, 0.05);
  }

  teileZeichnen(teile, auswahl) {
    this.schmutzig = true;
    const g = this.teilGruppe; if (!g) return;
    g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    g.clear(); this.teilObj = {}; this.teilPick = [];
    const draht = new THREE.MeshStandardMaterial({ color: 0xb8bcc4, metalness: 0.85, roughness: 0.3 });
    teile.forEach((t) => {
      const a = this.lochPunkt(t.a), b = this.lochPunkt(t.b);
      const tg = new THREE.Group(); tg.userData.teil = t.id; g.add(tg);
      const pick = (m, extra = {}) => { m.userData.teil = t.id; Object.assign(m.userData, extra); this.teilPick.push(m); return m; };
      const sel = auswahl === t.id;
      if (t.typ === "taster" && t.c) { this.taster4(t, tg, pick, sel, draht); return; }
      const mitte = a.clone().add(b).multiplyScalar(0.5);
      const len = a.distanceTo(b);
      const rohr = (punkte, r, mat) => tg.add(pick(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(punkte), 40, r, 8, false), mat)));
      if (t.typ === "kabel") {
        const hoch = 0.35 + len * 0.18;
        const pts = [a, a.clone().add(new THREE.Vector3(0, 0.3, 0)), mitte.clone().add(new THREE.Vector3(0, hoch, 0)), b.clone().add(new THREE.Vector3(0, 0.3, 0)), b];
        rohr(pts, 0.045, new THREE.MeshStandardMaterial({ color: KABEL_FARBEN[t.farbe] || "#e0322f", roughness: 0.5, emissive: sel ? 0x441015 : 0 }));
        [a, b].forEach((p) => { const k = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2, 10), draht); k.position.copy(p).add(new THREE.Vector3(0, 0.05, 0)); tg.add(k); });
        // Griffe an den Enden: dort ziehen versetzt nur dieses Ende
        [[a, "a"], [b, "b"]].forEach(([p, k]) => {
          const griff = pick(new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff3448, transparent: true, opacity: sel ? 0.55 : 0, depthWrite: false })), { ende: k });
          griff.position.copy(p).add(new THREE.Vector3(0, 0.22, 0)); tg.add(griff);
        });
        return;
      }
      // Beine
      const hoehe = t.typ === "led" ? 0.45 : t.typ === "widerstand" ? 0.3 : 0.05;
      const ka = mitte.clone(); ka.y = Math.max(a.y, b.y) + hoehe;
      [a, b].forEach((p) => {
        const oben = p.clone(); oben.y = ka.y;
        const zu = ka.clone().lerp(p, t.typ === "led" ? 0.75 : t.typ === "widerstand" ? 0.05 : 0.6); zu.y = ka.y;
        rohr([p, oben.clone().lerp(p, 0.3), zu], 0.022, draht);
      });
      if (t.typ === "led") {
        const F = LED_FARBEN[t.farbe] || LED_FARBEN.rot;
        const mat = new THREE.MeshStandardMaterial({ color: F.farbe, transparent: true, opacity: 0.78, roughness: 0.15, emissive: F.farbe, emissiveIntensity: 0.05 });
        const koerper = pick(new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.42, 24), mat));
        koerper.position.copy(ka).add(new THREE.Vector3(0, 0.21, 0)); tg.add(koerper);
        const kuppel = pick(new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat));
        kuppel.position.copy(ka).add(new THREE.Vector3(0, 0.42, 0)); tg.add(kuppel);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.05, 24), mat); ring.position.copy(ka); tg.add(ring);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTextur(), color: F.farbe, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
        glow.position.copy(ka).add(new THREE.Vector3(0, 0.35, 0)); glow.scale.setScalar(1.6); tg.add(glow);
        this.teilObj[t.id] = { mat, glow, F };
        if (sel) { mat.emissive.set(0xff3448); }
      }
      if (t.typ === "widerstand") {
        const l = Math.min(0.64, Math.max(0.36, len * 10 * 0.1 - 0.16));
        const k = pick(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, l, 20), new THREE.MeshStandardMaterial({ map: ringTextur(t.wert), roughness: 0.6, emissive: sel ? 0x441015 : 0 })));
        k.position.copy(ka); const dir = b.clone().sub(a); dir.y = 0; dir.normalize();
        k.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); tg.add(k);
      }
      if (t.typ === "taster") {
        const koerper = pick(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.6), new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, emissive: sel ? 0x441015 : 0 })));
        koerper.position.copy(mitte).setY(Math.max(a.y, b.y) + 0.175); tg.add(koerper);
        const kappe = pick(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0xe04a57, roughness: 0.4 })), { kappe: true });
        kappe.position.copy(koerper.position).add(new THREE.Vector3(0, 0.26, 0)); tg.add(kappe);
        this.teilObj[t.id] = { kappe, y0: kappe.position.y };
      }
    });
  }

  // Taster mit vier Beinen: Körper 6 × 6 mm mittig, Beine in die vier Löcher
  taster4(t, tg, pick, sel, draht) {
    const P = ["a", "b", "c", "d"].map((k) => this.lochPunkt(t[k]));
    const m = P.reduce((s, q) => s.add(q), new THREE.Vector3()).multiplyScalar(0.25);
    const boden = Math.max(...P.map((q) => q.y)) + 0.05;
    P.forEach((p) => {
      const innen = p.clone().lerp(m, 0.18); innen.y = boden + 0.05;
      const r = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, p.clone().setY(boden), innen]), 12, 0.03, 6, false), draht);
      tg.add(r);
    });
    const koerper = pick(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.6), new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, emissive: sel ? 0x55141c : 0 })));
    koerper.position.copy(m).setY(boden + 0.175); tg.add(koerper);
    // Metallplatte mit vier Nieten wie beim echten Taster
    const platte = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.02, 0.58), new THREE.MeshStandardMaterial({ color: 0x9da2aa, metalness: 0.8, roughness: 0.35 }));
    platte.position.copy(koerper.position).add(new THREE.Vector3(0, 0.185, 0)); tg.add(platte);
    const kappe = pick(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0xe04a57, roughness: 0.4 })), { kappe: true });
    kappe.position.copy(koerper.position).add(new THREE.Vector3(0, 0.27, 0)); tg.add(kappe);
    if (sel) {
      const rahmen = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.66, 0.4, 0.66)), new THREE.LineBasicMaterial({ color: 0xff3448 }));
      rahmen.position.copy(koerper.position); tg.add(rahmen);
    }
    this.teilObj[t.id] = { kappe, y0: kappe.position.y };
  }

  aktualisiere(z) {
    this.schmutzig = true;
    if (!this.teilObj) return;
    Object.entries(this.teilObj).forEach(([id, o]) => {
      if (o.mat) {
        const h = z.kaputt.has(id) ? 0 : z.ledHell[id] || 0;
        o.mat.emissiveIntensity = 0.05 + h * 2.2; o.mat.color.set(z.kaputt.has(id) ? 0x3a3a3a : o.F.farbe);
        o.glow.material.opacity = h * 0.9; o.glow.scale.setScalar(0.8 + h * 1.4);
      }
      if (o.kappe) o.kappe.position.y = o.y0 - (z.gedrueckt.has(id) ? 0.09 : 0);
    });
    if (this.modell) { this.modell.ledSetzen("L", z.ledL, this.B.leds.Lfarbe || 0xffc531); this.modell.ledSetzen("TX", z.ledTX, 0xffc531); this.modell.ledSetzen("RX", z.ledRX, 0xffc531); }
  }

  hoverZeigen(ids) {
    this.schmutzig = true;
    if (!this.lochMesh) return;
    const an = new Set(ids);
    const c1 = new THREE.Color(0x3d3c38), c2 = new THREE.Color(0x3dff9a);
    this.brettL.forEach((l, i) => this.lochMesh.setColorAt(i, an.has(l.id) ? c2 : c1));
    this.lochMesh.instanceColor.needsUpdate = true;
    this.B.pins.forEach((p) => { if (p.mat) p.mat.emissive.set(an.has("p:" + p.key) ? 0x3dff9a : 0x000000), p.mat.emissiveIntensity = an.has("p:" + p.key) ? 1 : 0; });
  }

  // --- Maus ---
  strahlSetzen(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.maus.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.strahl.setFromCamera(this.maus, this.kamera);
  }
  platziert() { return !["auswahl", "loeschen"].includes(this.ctrl.werkzeug.typ); }
  // nächstes Loch zum Schnittpunkt des Mausstrahls mit der Steckbrett-Ebene
  lochAmZeiger(e, max = 1.6, hoehe = 0.05) {
    this.strahlSetzen(e);
    const ebene = new THREE.Plane(new THREE.Vector3(0, 1, 0), -hoehe), p = new THREE.Vector3();
    if (!this.strahl.ray.intersectPlane(ebene, p)) return null;
    const x = p.x / S + this.mitte.x, y = -p.z / S + this.mitte.y;
    let best = null, bd = max;
    Object.values(this.loecher).forEach((l) => { const d = Math.hypot(l.x - x, l.y - y); if (d < bd) { bd = d; best = l.id; } });
    return best;
  }
  treffer(e) {
    this.strahlSetzen(e);
    const teil = this.strahl.intersectObjects(this.teilPick || [])[0];
    const loch = this.strahl.intersectObject(this.lochMesh)[0];
    const pin = this.strahl.intersectObjects(this.modell ? this.modell.pickbar : [])[0];
    const nurLoch = this.platziert() && this.ctrl.erster;   // zweites Bein setzen: Bauteile ignorieren
    const kandidaten = [];
    if (teil && !nurLoch) { const u = teil.object.userData; kandidaten.push({ d: teil.distance - 0.02, teil: u.teil, kappe: !!u.kappe, ende: u.ende || null, hoehe: teil.point.y }); }
    if (loch) kandidaten.push({ d: loch.distance, loch: this.brettL[loch.instanceId].id });
    if (pin && pin.object.userData.pin && !pin.object.userData.pin.klein) kandidaten.push({ d: pin.distance - 0.05, loch: "p:" + pin.object.userData.pin.key });
    kandidaten.sort((a, b) => a.d - b.d);
    let z = kandidaten[0] || null;
    if (!z) { const l = this.lochAmZeiger(e); if (l) z = { loch: l }; }
    return z;
  }
  runter(e) {
    if (e.button !== undefined && e.button !== 0) { this.druck = null; return; }
    const z = this.treffer(e);
    this.druck = { x: e.clientX, y: e.clientY, z, modus: null, gezogen: false };
    if (z && z.teil) {
      // Ebene in Höhe des Griffpunkts: so bleibt das Bauteil beim Ziehen unter dem Zeiger
      this.druck.hoehe = z.ende ? 0.05 : z.hoehe;
      const r = this.ctrl.drueckeStart(z, this.lochAmZeiger(e, 8, this.druck.hoehe));
      this.druck.modus = r && r.art;
      if (this.druck.modus) { this.steuerung.enabled = false; this.renderer.domElement.setPointerCapture?.(e.pointerId); }
      if (this.druck.modus === "ziehen") this.renderer.domElement.style.cursor = "grabbing";
    }
  }
  bewegen(e) {
    const d = this.druck;
    if (d && d.modus === "ziehen") {
      if (d.gezogen || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) { d.gezogen = true; this.ctrl.ziehen(this.lochAmZeiger(e, 3, d.hoehe)); }
      return;
    }
    if (d && d.modus) return;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) { this.ctrl.hover(null); return; }   // Ansicht wird gedreht
    const z = this.treffer(e);
    this.ctrl.hover(z && z.loch, e.clientX, e.clientY, z && !z.loch ? z.teil : null);
    const c = this.renderer.domElement;
    c.style.cursor = z && z.teil ? (z.kappe ? "pointer" : z.ende ? "move" : "grab") : "";
    const erster = this.ctrl.erster;
    if (erster && z && z.loch) {
      const pos = this.vorschau.geometry.attributes.position;
      const a = this.lochPunkt(erster), b = this.lochPunkt(z.loch);
      pos.setXYZ(0, a.x, a.y + 0.05, a.z); pos.setXYZ(1, b.x, b.y + 0.05, b.z); pos.needsUpdate = true;
      this.vorschau.computeLineDistances(); this.vorschau.visible = true;
    } else if (!erster) this.vorschau.visible = false;
  }
  hoch(e) {
    const d = this.druck; this.druck = null; this.steuerung.enabled = true;
    this.renderer.domElement.style.cursor = "";
    if (!d) return;
    if (d.modus === "taster") { this.ctrl.tasterLos(d.z.teil); return; }
    if (d.modus === "loeschen") { this.ctrl.klickTeil(d.z.teil); return; }
    if (d.modus === "ziehen") { this.ctrl.ziehEnde(!d.gezogen); return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    const z = d.z;
    if (!z) { this.ctrl.klickLeer(); return; }
    if (z.loch) this.ctrl.klickLoch(z.loch); else this.ctrl.klickLeer();
  }
}

let _glow;
function glowTextur() {
  if (_glow) return _glow;
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), v = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(0.3, "rgba(255,255,255,.5)"); v.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = v; g.fillRect(0, 0, 64, 64);
  return (_glow = new THREE.CanvasTexture(c));
}
function ringTextur(ohm) {
  const c = document.createElement("canvas"); c.width = 16; c.height = 128;
  const g = c.getContext("2d"); g.fillStyle = "#d9c7a0"; g.fillRect(0, 0, 16, 128);
  farbringe(ohm).forEach((f, i) => { g.fillStyle = f; g.fillRect(0, 128 - (20 + i * 22 + (i === 3 ? 10 : 0)) - 10, 16, 10); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
