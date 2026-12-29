// =============================================================================
// labor.js – Steckplatine: Bauteile stecken, Sketch schreiben und ausführen
// =============================================================================
import { BOARDS } from "../boards.js";
import { steckbrett, SPALTEN, SPALTEN_MIN, SPALTEN_MAX, SPALTEN_SCHRITT, alleLoecher, berechne, gruppen, pinNetz, beine, BEINE, TASTER_BREITE, TASTER_HOEHE, LED_FARBEN, KABEL_FARBEN, WIDERSTAENDE, ohmText } from "./schaltung.js";
import { Laufzeit, Uebersetzungsfehler } from "./sketch.js";
import { Ansicht2D } from "./ansicht2d.js";
import { Ansicht3D } from "./ansicht3d.js";
import { beispiele } from "./beispiele.js";

const $ = (s) => document.querySelector(s);
const speicher = {
  lies(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  schreib(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ohne Speicher */ } },
};

// ---------------------------------------------------------------------------
// Zustand
// ---------------------------------------------------------------------------
const L = {
  B: null, sb: null, loecher: {}, teile: [], auswahl: null, erster: null,
  werkzeug: { typ: "auswahl", kabel: "rot", led: "rot", wert: 220 },
  gedrueckt: new Set(), kaputt: new Set(), pinZustand: {}, ergebnis: null, ledIntern: 0,
  laufzeit: null, ansicht: "2d",
};
let editor = null;
const codeLesen = () => (editor ? editor.getValue() : $("#editor textarea").value);
const codeSetzen = (t) => (editor ? editor.setValue(t) : ($("#editor textarea").value = t));

// ---------------------------------------------------------------------------
// Steuerung, die beide Ansichten benutzen
// Klick auf ein Bauteil wählt es aus (in jedem Werkzeug), Ziehen verschiebt es,
// Klick auf die Tasterkappe drückt den Taster, Klick auf ein freies Loch steckt.
// ---------------------------------------------------------------------------
let knopfGeplant = false;
const neueId = () => "t" + Math.random().toString(36).slice(2, 8);
const ctrl = {
  get werkzeug() { return L.werkzeug; },
  get erster() { return L.erster; },
  istTaster: (id) => L.teile.find((t) => t.id === id)?.typ === "taster",
  teilText(t) {
    const n = (id) => lochName(id);
    if (t.typ === "kabel") return `Kabel (${t.farbe}): ${n(t.a)} → ${n(t.b)}`;
    if (t.typ === "led") return `LED ${LED_FARBEN[t.farbe]?.name || ""}: Anode (+) ${n(t.a)}, Kathode (−) ${n(t.b)}`;
    if (t.typ === "widerstand") return `Widerstand ${ohmText(t.wert)}: ${n(t.a)} – ${n(t.b)}`;
    if (t.c) return `Taster: Spalte ${L.loecher[t.a]?.spalte} ↔ Spalte ${L.loecher[t.c]?.spalte} beim Drücken`;
    return `Taster: ${n(t.a)} – ${n(t.b)}`;
  },
  hover(loch, x, y, teil) {
    const tip = $("#tip");
    if (!loch && !teil) { tip.hidden = true; ansichten().forEach((a) => a.hoverZeigen([])); return; }
    if (teil) {
      const t = L.teile.find((q) => q.id === teil); if (!t) return;
      const txt = ctrl.teilText(t);
      tip.innerHTML = `<b>${txt.split(":")[0]}</b>${txt.slice(txt.indexOf(":") + 1)}${t.typ === "taster" ? "<br>Kappe anklicken = drücken" : ""}`;
    } else {
      const gr = gruppen(L.loecher, L.teile), wurzel = gr(loch);
      const ids = Object.keys(L.loecher).filter((id) => gr(id) === wurzel);
      ansichten().forEach((a) => a.hoverZeigen(ids));
      const u = L.ergebnis && L.ergebnis.spannung(L.loecher[loch].netz);
      tip.innerHTML = `<b>${lochName(loch)}</b>${u != null && L.laufzeit?.laeuft ? ` · ${u.toFixed(2).replace(".", ",")} V` : ""}`;
    }
    const r = $("#buehne").getBoundingClientRect();
    tip.hidden = false;
    tip.style.left = Math.min(x - r.left + 14, r.width - tip.offsetWidth - 8) + "px";
    tip.style.top = (y - r.top + 16) + "px";
  },

  // Zeiger auf ein Bauteil gedrückt: { teil, kappe, ende } – Rückgabe sagt der Ansicht, was folgt
  drueckeStart(z, loch) {
    if (!z || !z.teil) return null;
    const t = L.teile.find((q) => q.id === z.teil); if (!t) return null;
    if (L.werkzeug.typ === "loeschen") return { art: "loeschen", teil: t.id };
    if (t.typ === "taster" && z.kappe) { ctrl.taster(t.id, true); return { art: "taster", teil: t.id }; }
    L.erster = null;
    if (L.auswahl !== t.id) { L.auswahl = t.id; status(`${ctrl.teilText(t)} · ziehen verschiebt, <b>Entf</b> löscht.`); zeichnen(); }
    L.zug = { teil: t.id, ende: t.typ === "kabel" ? z.ende || null : null, start: loch || t.a, ziel: null };
    return { art: "ziehen", teil: t.id };
  },
  // beim Ziehen: Loch unter dem Zeiger
  ziehen(loch) {
    $("#tip").hidden = true;
    const zg = L.zug; if (!zg || !loch || loch === zg.ziel) return;
    zg.ziel = loch;
    const t = L.teile.find((q) => q.id === zg.teil);
    const neu = verschoben(t, zg.ende, zg.start, loch);
    zg.neu = neu.ok ? neu.teil : null;
    L.vorschau = neu.ok ? L.teile.map((q) => (q.id === t.id ? neu.teil : q)) : null;
    status(neu.ok ? `${ctrl.teilText(neu.teil)}` : neu.grund);
    zeichnen();
    verbundeneZeigen(neu.ok ? neu.teil : null);
  },
  ziehEnde(abbrechen) {
    const zg = L.zug; L.zug = null;
    const vorher = L.vorschau; L.vorschau = null;
    ansichten().forEach((a) => a.hoverZeigen([]));
    if (!zg) return;
    if (!abbrechen && zg.neu && vorher && zg.ziel !== zg.start) {
      L.teile = L.teile.map((q) => (q.id === zg.teil ? zg.neu : q));
      status(`Verschoben: ${ctrl.teilText(zg.neu)}`);
      geaendert();
    } else zeichnen();
  },
  tasterLos(id) { ctrl.taster(id, false); },
  ansichtBewegt() { if (!knopfGeplant) { knopfGeplant = true; requestAnimationFrame(() => { knopfGeplant = false; brettKnoepfe(); }); } },

  klickLoch(id) {
    const wz = L.werkzeug.typ;
    if (wz === "auswahl" || wz === "loeschen") { if (L.auswahl) { L.auswahl = null; zeichnen(); } return; }
    if (wz === "taster") return tasterStecken(id);
    if (!L.erster) {
      if (belegt(id)) return status(`<b>${lochName(id)}</b> ist schon belegt – in jedes Loch passt nur ein Bein.`);
      L.erster = id;
      status(wz === "led" ? `Anode (+) in ${lochName(id)}. Jetzt das Loch für die <b>Kathode (−)</b> anklicken.` : `Erstes Ende in ${lochName(id)}. Jetzt das <b>zweite Loch</b> anklicken. (Esc bricht ab)`);
      return;
    }
    if (id === L.erster) { L.erster = null; status("Abgebrochen."); return; }
    if (belegt(id)) return status(`<b>${lochName(id)}</b> ist schon belegt.`);
    const grund = beinFehler(wz, L.erster, id);
    if (grund) return status(grund);
    const t = { id: neueId(), typ: wz, a: L.erster, b: id };
    if (wz === "kabel") t.farbe = L.werkzeug.kabel;
    if (wz === "led") t.farbe = L.werkzeug.led;
    if (wz === "widerstand") t.wert = L.werkzeug.wert;
    if (wz !== "kabel" && L.loecher[t.a].netz === L.loecher[t.b].netz) status("Achtung: Beide Beine stecken in derselben Spalte – sie sind damit kurzgeschlossen.");
    else status(`${ctrl.teilText(t)} gesteckt. Nächstes Teil stecken – oder <b>Esc</b>.`);
    L.teile.push(t); L.erster = null; L.auswahl = t.id;
    geaendert();
  },
  klickTeil(id) { if (L.werkzeug.typ === "loeschen") entfernen(id); },
  klickLeer() {
    if (L.erster) { L.erster = null; status("Abgebrochen."); }
    if (L.auswahl) { L.auswahl = null; zeichnen(); }
  },
  taster(id, an) {
    if (an) L.gedrueckt.add(id); else L.gedrueckt.delete(id);
    rechnen();
    L.laufzeit?.pruefeInterrupts?.();
  },
};
// Lösungen erscheinen nur mit labor.html?loesungen in der Beispiel-Liste
const LOESUNGEN = new URLSearchParams(location.search).has("loesungen");
const ansichten = () => [L.v2, L.v3].filter(Boolean);
function belegt(id, ausser) { return L.teile.some((t) => t.id !== ausser && beine(t).includes(id)); }
function lochName(id) {
  const l = L.loecher[id]; if (!l) return id;
  if (l.art === "pin") return `Pin ${l.pin.icsp ? "ICSP " + l.pin.icsp : l.pin.id}`;
  if (l.art === "schiene") return `Schiene ${l.schiene.endsWith("+") ? "+" : "−"} ${l.schiene.startsWith("o") ? "oben" : "unten"}, ${l.spalte}`;
  return `Reihe ${l.reihe}, Spalte ${l.spalte}`;
}
// Loch an einer Stelle (mm) suchen
function lochBei(x, y) {
  let best = null, bd = 0.35;
  for (const l of Object.values(L.loecher)) { const d = Math.hypot(l.x - x, l.y - y); if (d < bd) { bd = d; best = l.id; } }
  return best;
}
function beinFehler(typ, a, b) {
  const A = L.loecher[a], Bq = L.loecher[b], abstand = Math.hypot(A.x - Bq.x, A.y - Bq.y);
  const g = { led: [2.4, 8], widerstand: [5, 16], taster: [4.9, 8.2], kabel: [0, 1e9] }[typ];
  if (abstand < g[0] - 0.05) return typ === "widerstand" ? "So kurz lässt sich ein Widerstand nicht biegen – mindestens 2 Löcher Abstand." : "Die Beine sind zu nah beieinander.";
  if (abstand > g[1] + 0.05) return `So lang sind die Beine nicht – höchstens ${Math.round(g[1] / 2.54)} Löcher Abstand.`;
  return null;
}
// Taster mit 4 Beinen: angeklicktes Loch = Bein links oben, Raster 2 × 3 Löcher (passt auch über die Mittelrinne)
function tasterLage(id) {
  const l = L.loecher[id]; if (!l || l.art !== "brett") return null;
  const W = TASTER_BREITE, H = TASTER_HOEHE;
  for (const [dx, dy] of [[0, 0], [0, H], [-W, 0], [-W, H]]) {
    const x = l.x + dx, y = l.y + dy;
    const a = lochBei(x, y), b = lochBei(x, y - H), c = lochBei(x + W, y), d = lochBei(x + W, y - H);
    if ([a, b, c, d].every((q) => q && L.loecher[q].art === "brett")) return { a, b, c, d };
  }
  return null;
}
function tasterStecken(id) {
  const lage = tasterLage(id);
  if (!lage) return status("Hier passt kein Taster: Er braucht 2 × 3 Löcher auf dem Steckbrett – am besten über die Mittelrinne setzen.");
  const besetzt = Object.values(lage).find((q) => belegt(q));
  if (besetzt) return status(`<b>${lochName(besetzt)}</b> ist schon belegt – der Taster hat vier Beine.`);
  const t = { id: neueId(), typ: "taster", ...lage };
  L.teile.push(t); L.auswahl = t.id;
  status(`Taster gesteckt: Die Beine in Spalte ${L.loecher[t.a].spalte} und Spalte ${L.loecher[t.c].spalte} werden beim Drücken verbunden.`);
  geaendert();
}
// Bauteil (oder ein Kabelende) um den Abstand start → ziel verschieben
function verschoben(t, ende, start, ziel) {
  const s = L.loecher[start], z = L.loecher[ziel];
  if (!s || !z) return { ok: false, grund: "" };
  if (ende) {
    if (belegt(ziel, t.id)) return { ok: false, grund: `<b>${lochName(ziel)}</b> ist schon belegt.` };
    return { ok: true, teil: { ...t, [ende]: ziel } };
  }
  const dx = z.x - s.x, dy = z.y - s.y, neu = { ...t };
  for (const k of BEINE) {
    if (!t[k]) continue;
    const l = L.loecher[t[k]], q = lochBei(l.x + dx, l.y + dy);
    if (!q) return { ok: false, grund: "Dort ist kein passendes Loch für alle Beine." };
    if (t.typ === "taster" && L.loecher[q].art !== "brett") return { ok: false, grund: "Der Taster passt nur aufs Steckbrett." };
    if (belegt(q, t.id)) return { ok: false, grund: `<b>${lochName(q)}</b> ist schon belegt.` };
    neu[k] = q;
  }
  return { ok: true, teil: neu };
}
function status(t) { $("#statusZeile").innerHTML = t; }
// beim Ziehen: alle Löcher grün zeigen, die mit einem Bein des Bauteils verbunden sind
function verbundeneZeigen(t) {
  if (!t) { ansichten().forEach((a) => a.hoverZeigen([])); return; }
  const gr = gruppen(L.loecher, L.vorschau || L.teile), wurzeln = new Set(beine(t).map((q) => gr(q)));
  const ids = Object.keys(L.loecher).filter((id) => wurzeln.has(gr(id)));
  ansichten().forEach((a) => a.hoverZeigen(ids));
}
function entfernen(id) {
  L.teile = L.teile.filter((t) => t.id !== id); L.gedrueckt.delete(id); L.kaputt.delete(id);
  if (L.auswahl === id) L.auswahl = null;
  status("Entfernt. (Strg+Z holt es zurück)"); geaendert();
}

// ---------------------------------------------------------------------------
// Rückgängig / Wiederholen (Strg+Z / Strg+Y)
// ---------------------------------------------------------------------------
const verlauf = { liste: [], pos: -1 };
function verlaufMerken() {
  const s = JSON.stringify({ teile: L.teile, spalten: L.spalten });
  if (verlauf.liste[verlauf.pos] === s) return;
  verlauf.liste = verlauf.liste.slice(0, verlauf.pos + 1); verlauf.liste.push(s);
  if (verlauf.liste.length > 200) verlauf.liste.shift();
  verlauf.pos = verlauf.liste.length - 1;
  verlaufKnoepfe();
}
function verlaufNeu() { verlauf.liste = []; verlauf.pos = -1; verlaufMerken(); }
function zurueck(schritt) {
  const p = verlauf.pos + schritt;
  if (p < 0 || p >= verlauf.liste.length) return status(schritt < 0 ? "Nichts mehr rückgängig zu machen." : "Nichts zum Wiederholen.");
  verlauf.pos = p;
  const st = JSON.parse(verlauf.liste[p]);
  L.teile = st.teile;
  if (st.spalten !== L.spalten) brettNeu(st.spalten);
  L.auswahl = null; L.erster = null;
  L.gedrueckt.forEach((id) => { if (!L.teile.some((t) => t.id === id)) L.gedrueckt.delete(id); });
  status(schritt < 0 ? "Rückgängig gemacht." : "Wiederholt.");
  speichern(); zeichnen(); rechnen(); verlaufKnoepfe();
}
function verlaufKnoepfe() {
  const r = $("#rueckgaengig"), w = $("#wiederholen");
  if (r) r.disabled = verlauf.pos <= 0;
  if (w) w.disabled = verlauf.pos >= verlauf.liste.length - 1;
}

// ---------------------------------------------------------------------------
// Rechnen und Anzeigen
// ---------------------------------------------------------------------------
const vcc = () => (L.B.mcu.arch === "stm32" ? 3.3 : 5);
function rechnen() {
  const e = berechne({ loecher: L.loecher, teile: L.teile, pins: L.pinZustand, vcc: vcc(), gedrueckt: L.gedrueckt, kaputt: L.kaputt });
  e.neuKaputt.forEach((id) => L.kaputt.add(id));
  L.ergebnis = e;
  planeAnzeige();
}
// TX/RX-LEDs: leuchten kurz bei jeder Übertragung (wie auf dem echten Board)
L.serLed = { TX: 0, RX: 0 };
const serTimer = {};
function blinken(rolle) {
  if (!L.serLed[rolle]) { L.serLed[rolle] = 1; planeAnzeige(); }
  clearTimeout(serTimer[rolle]);
  serTimer[rolle] = setTimeout(() => { L.serLed[rolle] = 0; planeAnzeige(); }, 90);
}
let anzeigeGeplant = false;
function planeAnzeige() {
  if (anzeigeGeplant) return; anzeigeGeplant = true;
  requestAnimationFrame(() => { anzeigeGeplant = false; anzeigen(); });
}
function anzeigen() {
  const e = L.ergebnis; if (!e) return;
  const lp = L.B.leds.ledPin;
  const zL = lp ? L.pinZustand["P:" + lp] : null;
  const ledL = lp ? !!(zL && zL.modus === "OUTPUT" && zL.wert) : !!L.ledIntern;
  const z = { ledHell: e.ledHell, kaputt: L.kaputt, gedrueckt: L.gedrueckt, ledL, ledTX: !!L.serLed.TX, ledRX: !!L.serLed.RX };
  ansichten().forEach((a) => a.aktualisiere(z));
  const warn = [...new Map(e.warn.map((w) => [w.text, w])).values()];
  $("#warnungen").innerHTML = warn.map((w) => `<div class="warnung">⚠ ${w.text}</div>`).join("");
  pinTabelle();
}
function pinTabelle() {
  const zeilen = [];
  Object.entries(L.pinZustand).forEach(([netz, z]) => {
    if (!z || netz === "LED_INTERN") return;
    const p = L.B.pins.find((q) => "P:" + q.key === netz); if (!p) return;
    let pegel = "";
    if (z.modus === "OUTPUT") pegel = z.pwm != null ? `<span class="h">PWM ${Math.round(z.pwm * 100)} %</span>` : z.wert ? `<span class="h">HIGH</span>` : `<span class="l">LOW</span>`;
    else { const u = L.ergebnis?.spannung(netz); pegel = u == null ? `<span class="f">offen (schwebt)</span>` : u > vcc() * 0.6 ? `<span class="h">liest HIGH</span>` : u < vcc() * 0.3 ? `<span class="l">liest LOW</span>` : `<span class="f">unklar (${u.toFixed(1)} V)</span>`; }
    zeilen.push(`<tr><td>${p.id}</td><td>${z.modus}</td><td>${pegel}</td></tr>`);
  });
  if (L.pinZustand.LED_INTERN) zeilen.push(`<tr><td>LED_BUILTIN</td><td>OUTPUT</td><td>${L.pinZustand.LED_INTERN.wert ? '<span class="h">HIGH</span>' : '<span class="l">LOW</span>'}</td></tr>`);
  $("#pinTabelle").innerHTML = zeilen.join("");
  $("#pinLeer").hidden = zeilen.length > 0;
}
function zeichnen() {
  ansichten().forEach((a) => a.teileZeichnen(L.vorschau || L.teile, L.auswahl));
  planeAnzeige();
}
function geaendert() { verlaufMerken(); speichern(); zeichnen(); rechnen(); }
function speichern() { speicher.schreib("arduino-labor-" + L.B.id, { teile: L.teile, code: codeLesen(), spalten: L.spalten }); }

// ---------------------------------------------------------------------------
// Größe des Steckbretts (Knöpfe + / − an der rechten Kante)
// ---------------------------------------------------------------------------
function brettNeu(spalten, behalte = true) {
  L.spalten = spalten;
  L.sb = steckbrett(L.B, spalten);
  L.loecher = alleLoecher(L.B, L.sb);
  L.v2.aufbauen(L.B, L.sb, L.loecher, false);          // 2D: neu einpassen, damit das ganze Brett zu sehen ist
  if (L.v3) L.v3.aufbauen(L.B, L.sb, L.loecher, behalte);
  $("#brettSpalten").textContent = spalten;
  $("#brettPlus").disabled = spalten >= SPALTEN_MAX;
  $("#brettMinus").disabled = spalten <= SPALTEN_MIN;
  zeichnen(); rechnen(); ctrl.ansichtBewegt();
}
function brettGroesse(richtung) {
  const neu = Math.max(SPALTEN_MIN, Math.min(SPALTEN_MAX, L.spalten + richtung * SPALTEN_SCHRITT));
  if (neu === L.spalten) return;
  if (neu < L.spalten) {
    const belegt = L.teile.flatMap(beine).map((q) => L.loecher[q]).filter((l) => l && l.art !== "pin" && l.spalte > neu);
    if (belegt.length) return status(`Das Steckbrett kann nicht kürzer werden: In Spalte ${Math.max(...belegt.map((l) => l.spalte))} steckt noch etwas.`);
  }
  brettNeu(neu);
  verlaufMerken(); speichern();
  status(`Steckbrett mit ${neu} Spalten.`);
}
function brettKnoepfe() {
  const k = $("#brettGroesse"), a = L.ansicht === "3d" ? L.v3 : L.v2, p = a && a.brettKante();
  const r = $("#buehne").getBoundingClientRect();
  if (!p) { k.hidden = true; return; }
  k.hidden = false;
  // an der Brettkante – liegt sie außerhalb, bleiben die Knöpfe am Rand sichtbar
  k.style.left = Math.max(4, Math.min(r.width - k.offsetWidth - 4, p.x - r.left + 8)) + "px";
  k.style.top = Math.max(50, Math.min(r.height - k.offsetHeight - 40, p.y - r.top - k.offsetHeight / 2)) + "px";
}

// ---------------------------------------------------------------------------
// Sketch ausführen
// ---------------------------------------------------------------------------
const hw = {
  pinNetz: (p) => pinNetz(L.B, p),
  setzePin(netz, z) {
    if (netz === "LED_INTERN") { L.ledIntern = z.modus === "OUTPUT" && (L.B.leds.Llow ? !z.wert || z.pwm != null : z.wert); L.pinZustand.LED_INTERN = z; planeAnzeige(); return; }
    L.pinZustand[netz] = { ...z }; rechnen();
  },
  liesPin(netz) {
    if (netz === "LED_INTERN") return L.pinZustand.LED_INTERN?.wert ? 1 : 0;
    const u = L.ergebnis?.spannung(netz);
    if (u == null) return null;
    return u > vcc() * 0.6 ? 1 : u < vcc() * 0.3 ? 0 : Math.random() < 0.5 ? 1 : 0;
  },
  spannung: (netz) => L.ergebnis?.spannung(netz),
  seriell(text, quelle) {
    if (quelle === "tx") blinken("TX");
    const m = $("#monitor");
    const unten = m.scrollTop + m.clientHeight >= m.scrollHeight - 4;
    m.textContent = (m.textContent + text).slice(-20000);
    if (unten) m.scrollTop = m.scrollHeight;
  },
  fehler(text, zeile) { fehlerZeigen(text, zeile); laufAnzeige(false); },
};
let fehlerMarke = null;
function fehlerZeigen(text, zeile) {
  const f = $("#fehler");
  f.hidden = false; f.innerHTML = `<b>Fehler${zeile ? " in Zeile " + zeile : ""}:</b> ${text}`;
  if (editor && zeile) { fehlerMarke = zeile - 1; editor.addLineClass(fehlerMarke, "background", "cm-fehlerzeile"); editor.scrollIntoView({ line: fehlerMarke, ch: 0 }, 60); }
}
function fehlerWeg() {
  $("#fehler").hidden = true;
  if (editor && fehlerMarke != null) { editor.removeLineClass(fehlerMarke, "background", "cm-fehlerzeile"); fehlerMarke = null; }
}
function laufAnzeige(an) {
  $("#laufStatus").classList.toggle("laeuft", an);
  $("#laufText").textContent = an ? "läuft" : "gestoppt";
  $("#start").textContent = an ? "↻ Neu starten" : "▶ Starten";
  $("#stopp").disabled = !an;
}
async function starten() {
  stoppen();
  fehlerWeg();
  L.pinZustand = {}; L.ledIntern = 0; L.kaputt.clear();
  $("#monitor").textContent = "";
  rechnen();
  const lz = new Laufzeit(L.B, hw);
  L.laufzeit = lz;
  laufAnzeige(true);
  const lauf = lz.starte(codeLesen());               // läuft bis zum ersten await synchron: danach ist lz.avr da
  registerAnzeigen(lz, true);
  const uhr = setInterval(() => registerAnzeigen(lz), 120);
  try { await lauf; }
  catch (e) {
    if (e instanceof Uebersetzungsfehler) fehlerZeigen(e.message, e.zeile);
    else fehlerZeigen(e.message);
  }
  clearInterval(uhr); registerAnzeigen(lz);
  if (L.laufzeit === lz) laufAnzeige(false);
}
// Register r0–r31, SREG und Takte während Assembler läuft
let regAlt = [];
function registerAnzeigen(lz, neu) {
  const feld = $("#asmFeld");
  if (neu) { feld.hidden = !lz.hatAsm; regAlt = []; }
  if (!lz.hatAsm || !lz.avr) return;
  const m = lz.avr.mem;
  const liste = [...new Set([...[...lz.avr.benutzt].filter((r) => r < 16), ...Array.from({ length: 16 }, (_, i) => 16 + i)])].sort((a, b) => a - b);
  $("#asmReg").innerHTML = liste.map((r) => {
    const v = m[r], geaendert = regAlt[r] != null && regAlt[r] !== v;
    return `<div class="r${geaendert ? " neu" : ""}" title="r${r} = ${v} = 0b${v.toString(2).padStart(8, "0")}"><b>r${r}</b><span>0x${v.toString(16).toUpperCase().padStart(2, "0")}</span><span>${v}</span></div>`;
  }).join("");
  liste.forEach((r) => { regAlt[r] = m[r]; });
  const sreg = m[0x5F];
  $("#asmFlags").innerHTML = "<em>SREG</em>" + "ITHSVNZC".split("").map((f, i) => `<span class="${(sreg >> (7 - i)) & 1 ? "an" : ""}" title="${{ I: "Interrupts an", T: "Bit-Speicher", H: "halber Übertrag", S: "Vorzeichen", V: "Überlauf", N: "negativ", Z: "Null (zero)", C: "Übertrag (carry)" }[f]}">${f}</span>`).join("");
  const t = lz.avr.takte, sp = lz.avr.SP;
  $("#asmInfo").innerHTML = `Takte: ${t.toLocaleString("de-DE")} = ${(t / 16e6).toLocaleString("de-DE", { maximumFractionDigits: 3 })} s bei 16 MHz<br>SP: 0x${sp.toString(16).toUpperCase().padStart(4, "0")}${sp < 0x8FF ? ` (${(0x8FF - sp)} Byte auf dem Stapel)` : ""}${lz.avr.letzteZeile ? ` · Zeile ${lz.avr.letzteZeile}` : ""}`;
}
function stoppen() {
  if (L.laufzeit) { L.laufzeit.stoppe(); L.laufzeit = null; }
  L.pinZustand = {}; L.ledIntern = 0;
  laufAnzeige(false);
  if (L.B) rechnen();
}

// ---------------------------------------------------------------------------
// Board laden
// ---------------------------------------------------------------------------
function boardLaden(id) {
  stoppen();
  if (L.B) speichern();
  L.B = BOARDS.find((b) => b.id === id) || BOARDS[0];
  try { localStorage.setItem("arduino-zwilling-board", L.B.id); } catch (e) { /* */ }
  if (location.hash !== "#" + L.B.id) history.replaceState(null, "", "#" + L.B.id);
  document.querySelectorAll("#boardWahl button").forEach((b) => b.classList.toggle("an", b.dataset.board === L.B.id));
  document.querySelector('#modusWahl a[data-modus="pinout"]').href = "index.html#" + L.B.id;
  $("#brandName").textContent = L.B.titel.replace("Arduino ", "").replace(" Rev3", "");
  document.title = `${L.B.titel} – Labor`;
  const gespeichert = speicher.lies("arduino-labor-" + L.B.id);
  L.spalten = Math.max(SPALTEN_MIN, Math.min(SPALTEN_MAX, +gespeichert?.spalten || SPALTEN));
  L.sb = steckbrett(L.B, L.spalten);
  L.loecher = alleLoecher(L.B, L.sb);
  L.gedrueckt.clear(); L.kaputt.clear(); L.auswahl = null; L.erster = null;
  const bsp = beispiele(L.B, { loesungen: LOESUNGEN });
  $("#beispiel").innerHTML = `<option value="">Beispiel laden …</option>` + bsp.map((b, i) => `<option value="${i}">${b.name}</option>`).join("");
  if (gespeichert && Array.isArray(gespeichert.teile)) { L.teile = gespeichert.teile.filter((t) => beine(t).every((q) => L.loecher[q])); codeSetzen(gespeichert.code || bsp[0].code); }
  else beispielLaden(bsp[1], false);
  verlaufNeu();
  $("#asmHilfe").hidden = L.B.id !== "uno"; $("#asmFeld").hidden = true;
  L.v2.aufbauen(L.B, L.sb, L.loecher);
  if (L.v3) L.v3.aufbauen(L.B, L.sb, L.loecher);
  $("#brettSpalten").textContent = L.spalten;
  $("#brettPlus").disabled = L.spalten >= SPALTEN_MAX; $("#brettMinus").disabled = L.spalten <= SPALTEN_MIN;
  zeichnen(); rechnen(); ctrl.ansichtBewegt();
  status(`${L.B.titel}: Werkzeug wählen und Bauteile stecken – oder ein Beispiel laden.`);
}
function beispielLaden(b, mitAufbau = true) {
  stoppen();
  if (L.spalten < SPALTEN) brettNeu(SPALTEN);           // Beispiele brauchen 30 Spalten
  L.teile = b.teile.filter((t) => beine(t).every((q) => L.loecher[q])).map((t) => ({ ...t, id: "t" + Math.random().toString(36).slice(2, 8) }));
  codeSetzen(b.code); fehlerWeg();
  L.gedrueckt.clear(); L.kaputt.clear();
  if (mitAufbau) { geaendert(); status(`Beispiel „${b.name}“ geladen – mit ▶ Starten ausprobieren.`); }
}

// ---------------------------------------------------------------------------
// Oberfläche
// ---------------------------------------------------------------------------
function werkzeugeAufbauen() {
  $("#kabelFarben").innerHTML = Object.entries(KABEL_FARBEN).map(([k, f]) => `<i data-farbe="${k}" title="${k}" style="background:${f}"></i>`).join("");
  $("#ledFarben").innerHTML = Object.entries(LED_FARBEN).map(([k, f]) => `<i data-farbe="${k}" title="${f.name}" style="background:${f.farbe}"></i>`).join("");
  $("#widerstandWert").innerHTML = WIDERSTAENDE.map((w) => `<option value="${w}">${ohmText(w)}</option>`).join("");
  const markieren = () => {
    document.querySelectorAll(".wz").forEach((b) => b.classList.toggle("an", b.dataset.wz === L.werkzeug.typ));
    document.querySelectorAll("#kabelFarben i").forEach((i) => i.classList.toggle("an", i.dataset.farbe === L.werkzeug.kabel));
    document.querySelectorAll("#ledFarben i").forEach((i) => i.classList.toggle("an", i.dataset.farbe === L.werkzeug.led));
    $("#widerstandWert").value = L.werkzeug.wert;
  };
  const waehle = (typ, umschalten = false) => {
    if (umschalten && typ !== "auswahl" && L.werkzeug.typ === typ) typ = "auswahl";  // zweiter Klick auf dasselbe Werkzeug schaltet zurück
    L.werkzeug.typ = typ; L.erster = null; markieren();
    const hilfe = { auswahl: "Auswahl: Bauteil anklicken und ziehen zum Verschieben · Tasterkappe anklicken zum Drücken · Hintergrund ziehen bewegt die Ansicht.",
      kabel: "Kabel: Anfang und Ende anklicken – Steckbrett oder Board-Pin. Bleibt aktiv, bis du <b>Esc</b> drückst.",
      led: "LED: erst das Loch für die Anode (+, langes Bein), dann für die Kathode (−).", widerstand: "Widerstand: beide Löcher anklicken (2 bis 6 Löcher Abstand).",
      taster: "Taster (4 Beine): ein Loch anklicken – der Taster belegt 2 × 3 Löcher, am besten über die Mittelrinne.", loeschen: "Entfernen: Bauteil oder Kabel anklicken." };
    status(hilfe[typ]);
  };
  document.querySelectorAll(".wz").forEach((b) => b.addEventListener("click", () => waehle(b.dataset.wz, true)));
  $("#kabelFarben").addEventListener("click", (e) => { if (e.target.dataset.farbe) { L.werkzeug.kabel = e.target.dataset.farbe; waehle("kabel"); } });
  $("#ledFarben").addEventListener("click", (e) => { if (e.target.dataset.farbe) { L.werkzeug.led = e.target.dataset.farbe; waehle("led"); } });
  $("#widerstandWert").addEventListener("change", (e) => { L.werkzeug.wert = +e.target.value; waehle("widerstand"); });
  markieren();
  ctrl.waehle = (typ) => waehle(typ);
}
function ansichtWaehlen(a) {
  L.ansicht = a;
  setTimeout(() => ctrl.ansichtBewegt(), 0);
  document.querySelectorAll("#ansichtWahl button").forEach((b) => b.classList.toggle("an", b.dataset.ansicht === a));
  if (a === "3d" && !L.v3) {
    L.v3 = new Ansicht3D($("#ansicht3d"), ctrl);
    L.v3.zeigen(true);
    L.v3.aufbauen(L.B, L.sb, L.loecher); zeichnen();
  }
  $("#ansicht2d").style.display = a === "2d" ? "" : "none";
  if (L.v3) L.v3.zeigen(a === "3d");
  speicher.schreib("arduino-labor-ansicht", a);
}

function editorAufbauen() {
  const box = $("#editor");
  if (window.CodeMirror) {
    editor = window.CodeMirror(box, { mode: "text/x-c++src", lineNumbers: true, indentUnit: 2, tabSize: 2, matchBrackets: true, extraKeys: { "Ctrl-Enter": () => starten(), "Cmd-Enter": () => starten() } });
    editor.on("change", () => { fehlerWeg(); clearTimeout(editor._t); editor._t = setTimeout(speichern, 600); });
  } else {
    box.innerHTML = `<textarea spellcheck="false" aria-label="Sketch"></textarea>`;
    box.querySelector("textarea").addEventListener("input", () => { fehlerWeg(); speichern(); });
  }
}

// ---------------------------------------------------------------------------
// Fenster: Breite/Höhe ziehen, Editor abdocken (wie Fenster unter Windows)
// ---------------------------------------------------------------------------
function ziehen(el, klasse, start, bewege, ende) {
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault(); el.setPointerCapture(e.pointerId);
    const s = start(e); if (s === false) return;
    el.classList.add("zieht"); document.body.classList.add(klasse);
    const mv = (ev) => bewege(ev, s);
    const up = () => { el.classList.remove("zieht"); document.body.classList.remove(klasse); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); ende && ende(); };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  });
}
const EDITOR_STD = 360;
function editorHoehe(h) {
  h = Math.max(120, Math.min(2400, Math.round(h)));
  if (editor) editor.setSize(null, h); else $("#editor textarea").style.height = h + "px";
  L.fenster.editorH = h;
}
function fensterSpeichern() { speicher.schreib("arduino-labor-fenster", L.fenster); }
function fensterAufbauen() {
  const lab = $("#labor"), seite = $("#codeSeite");
  L.fenster = { breite: null, editorH: EDITOR_STD, frei: false, x: null, y: null, w: 540, h: null, max: false, ...(speicher.lies("arduino-labor-fenster") || {}) };
  const breiteSetzen = (w) => {
    if (w == null) { lab.style.removeProperty("--codeBreite"); L.fenster.breite = null; return; }
    w = Math.max(300, Math.min(innerWidth - 360, Math.round(w)));
    lab.style.setProperty("--codeBreite", w + "px"); L.fenster.breite = w;
  };
  const nachher = () => { editor && editor.refresh(); fensterSpeichern(); };
  // Breite: Trenner links neben dem Editor
  const ts = $("#trennerSeite");
  ziehen(ts, "zieht-x", () => ({ rechts: lab.getBoundingClientRect().right }), (e, s) => breiteSetzen(s.rechts - e.clientX - 3), nachher);
  ts.addEventListener("dblclick", () => { breiteSetzen(null); nachher(); });
  // Höhe des Editors: Leiste darunter
  const te = $("#trennerEditor");
  ziehen(te, "zieht-y", (e) => ({ y: e.clientY, h: (editor ? editor.getWrapperElement() : $("#editor textarea")).offsetHeight }), (e, s) => editorHoehe(s.h + e.clientY - s.y), nachher);
  te.addEventListener("dblclick", () => { editorHoehe(EDITOR_STD); nachher(); });

  // Freies Fenster
  const F = L.fenster;
  const lage = () => {
    if (!F.frei) { ["left", "top", "width", "height"].forEach((k) => seite.style.removeProperty(k)); return; }
    const oben = 4, W = innerWidth, H = innerHeight;
    let x, y, w, h;
    if (F.max) { x = 6; y = oben + 50; w = W - 12; h = H - y - 6; }
    else {
      w = Math.max(320, Math.min(W - 8, F.w || 540)); h = Math.max(240, Math.min(H - oben - 4, F.h || H - 120));
      x = F.x ?? W - w - 24; y = F.y ?? 80;
      x = Math.max(-w + 120, Math.min(W - 120, x)); y = Math.max(oben, Math.min(H - 40, y));   // Titelleiste bleibt erreichbar
      F.x = x; F.y = y; F.w = w; F.h = h;
    }
    Object.assign(seite.style, { left: x + "px", top: y + "px", width: w + "px", height: h + "px" });
  };
  const frei = (an) => {
    F.frei = an; seite.classList.toggle("frei", an); lab.classList.toggle("frei", an);
    lage(); nachher();
    status(an ? "Editor abgedockt – Titelleiste ziehen zum Verschieben, Ränder ziehen zum Vergrößern." : "Editor angedockt.");
  };
  $("#abdocken").addEventListener("click", () => frei(true));
  $("#andocken").addEventListener("click", () => frei(false));
  const maxi = () => { F.max = !F.max; lage(); nachher(); };
  $("#maximieren").addEventListener("click", maxi);
  const kopf = $("#fensterKopf");
  kopf.addEventListener("dblclick", (e) => { if (!e.target.closest("button")) maxi(); });
  ziehen(kopf, "zieht-frei", (e) => {
    if (F.max) { const r = seite.getBoundingClientRect(), anteil = (e.clientX - r.left) / r.width; F.max = false; lage(); F.x = e.clientX - F.w * anteil; F.y = e.clientY - 15; lage(); }
    return { mx: e.clientX, my: e.clientY, x: F.x, y: F.y };
  }, (e, s) => { F.x = s.x + e.clientX - s.mx; F.y = s.y + e.clientY - s.my; lage(); }, nachher);
  document.querySelectorAll("#codeSeite .rand").forEach((r) => {
    const rich = r.dataset.r;
    ziehen(r, "zieht-frei", (e) => {
      if (F.max) return false;
      return { mx: e.clientX, my: e.clientY, x: F.x, y: F.y, w: F.w, h: F.h };
    }, (e, s) => {
      const dx = e.clientX - s.mx, dy = e.clientY - s.my;
      if (rich.includes("e")) F.w = Math.max(320, s.w + dx);
      if (rich.includes("s")) F.h = Math.max(240, s.h + dy);
      if (rich.includes("w")) { F.w = Math.max(320, s.w - dx); F.x = s.x + s.w - F.w; }
      if (rich.includes("n")) { F.h = Math.max(240, s.h - dy); F.y = s.y + s.h - F.h; }
      lage();
    }, nachher);
  });
  addEventListener("resize", () => { lage(); if (F.breite) breiteSetzen(F.breite); });
  // gespeicherten Zustand wiederherstellen
  if (F.breite) breiteSetzen(F.breite);
  editorHoehe(F.editorH || EDITOR_STD);
  if (F.frei && matchMedia("(min-width: 901px)").matches) frei(true); else F.frei = false;
}

function start() {
  editorAufbauen();
  fensterAufbauen();
  L.v2 = new Ansicht2D($("#ansicht2d"), ctrl);
  werkzeugeAufbauen();
  document.querySelectorAll("#ansichtWahl button").forEach((b) => b.addEventListener("click", () => ansichtWaehlen(b.dataset.ansicht)));
  document.querySelectorAll("#boardWahl button").forEach((b) => b.addEventListener("click", () => boardLaden(b.dataset.board)));
  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (BOARDS.some((b) => b.id === id) && id !== L.B.id) boardLaden(id); });
  $("#start").addEventListener("click", starten);
  $("#stopp").addEventListener("click", stoppen);
  $("#beispiel").addEventListener("change", (e) => { const b = beispiele(L.B, { loesungen: LOESUNGEN })[+e.target.value]; if (b) beispielLaden(b); e.target.value = ""; });
  $("#brettPlus").addEventListener("click", () => brettGroesse(+1));
  $("#brettMinus").addEventListener("click", () => brettGroesse(-1));
  $("#rueckgaengig").addEventListener("click", () => zurueck(-1));
  $("#wiederholen").addEventListener("click", () => zurueck(+1));
  $("#leeren").addEventListener("click", () => { stoppen(); L.teile = []; L.gedrueckt.clear(); L.kaputt.clear(); geaendert(); status("Steckbrett geleert."); });
  $("#exportieren").addEventListener("click", () => {
    const daten = JSON.stringify({ format: "arduino-labor", version: 1, board: L.B.id, spalten: L.spalten, teile: L.teile, code: codeLesen() }, null, 1);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([daten], { type: "application/json" }));
    a.download = `labor-${L.B.id}.json`; a.click(); URL.revokeObjectURL(a.href);
  });
  $("#importieren").addEventListener("click", () => $("#datei").click());
  $("#datei").addEventListener("change", async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== "arduino-labor") throw new Error("Das ist keine Labor-Datei.");
      if (d.board && d.board !== L.B.id) boardLaden(d.board);
      const sp = Math.max(SPALTEN_MIN, Math.min(SPALTEN_MAX, +d.spalten || SPALTEN));
      if (sp !== L.spalten) brettNeu(sp);
      stoppen(); L.teile = (d.teile || []).filter((t) => beine(t).every((q) => L.loecher[q])); codeSetzen(d.code || ""); geaendert();
      status(`„${f.name}“ geladen.`);
    } catch (err) { status(`Datei konnte nicht geladen werden: ${err.message}`); }
    e.target.value = "";
  });
  $("#senden").addEventListener("click", () => { const t = $("#sendeText").value; if (L.laufzeit?.sende) { L.laufzeit.sende(t + "\n"); blinken("RX"); hw.seriell(`> ${t}\n`); } $("#sendeText").value = ""; });
  $("#sendeText").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#senden").click(); });
  $("#monitorLeeren").addEventListener("click", () => ($("#monitor").textContent = ""));
  document.addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest(".CodeMirror, input, textarea, select")) return;
    const strg = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (strg && k === "z" && !e.shiftKey) { e.preventDefault(); zurueck(-1); return; }
    if (strg && (k === "y" || (k === "z" && e.shiftKey))) { e.preventDefault(); zurueck(+1); return; }
    if ((e.key === "Delete" || e.key === "Backspace") && L.auswahl) { e.preventDefault(); entfernen(L.auswahl); return; }
    if (e.key === "Escape") {
      if (L.zug) { ctrl.ziehEnde(true); return; }
      if (L.erster) { L.erster = null; status("Abgebrochen."); return; }
      if (L.auswahl) { L.auswahl = null; zeichnen(); status("Auswahl aufgehoben."); return; }
      if (L.werkzeug.typ !== "auswahl") ctrl.waehle("auswahl");
      return;
    }
    // Kurztasten für Werkzeuge
    if (!strg && !e.altKey) {
      const wz = { a: "auswahl", k: "kabel", l: "led", w: "widerstand", t: "taster" }[k];
      if (wz) ctrl.waehle(wz);
    }
  });
  let id = location.hash.slice(1);
  if (!BOARDS.some((b) => b.id === id)) { try { id = localStorage.getItem("arduino-zwilling-board"); } catch (e) { id = null; } }
  boardLaden(id || "uno");
  ansichtWaehlen(speicher.lies("arduino-labor-ansicht") === "2d" ? "2d" : "3d");   // Standard: 3D
}
start();
window.__labor = { L, ctrl, zurueck, verlauf, starten, stoppen, boardLaden };
