// =============================================================================
// labor.js – Steckplatine: Bauteile stecken, Sketch schreiben und ausführen
// =============================================================================
import { BOARDS } from "../boards.js";
import { steckbrett, alleLoecher, berechne, gruppen, pinNetz, LED_FARBEN, KABEL_FARBEN, WIDERSTAENDE, ohmText } from "./schaltung.js";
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
// ---------------------------------------------------------------------------
const ctrl = {
  get werkzeug() { return L.werkzeug; },
  get erster() { return L.erster; },
  istTaster: (id) => L.teile.find((t) => t.id === id)?.typ === "taster",
  teilText(t) {
    const n = (id) => lochName(id);
    if (t.typ === "kabel") return `Kabel (${t.farbe}): ${n(t.a)} → ${n(t.b)}`;
    if (t.typ === "led") return `LED ${LED_FARBEN[t.farbe]?.name || ""}: Anode (+) ${n(t.a)}, Kathode (−) ${n(t.b)}`;
    if (t.typ === "widerstand") return `Widerstand ${ohmText(t.wert)}: ${n(t.a)} – ${n(t.b)}`;
    return `Taster: ${n(t.a)} – ${n(t.b)}`;
  },
  hover(loch, x, y, teil) {
    const tip = $("#tip");
    if (!loch && !teil) { tip.hidden = true; ansichten().forEach((a) => a.hoverZeigen([])); return; }
    if (teil) {
      const t = L.teile.find((q) => q.id === teil);
      tip.innerHTML = `<b>${ctrl.teilText(t).split(":")[0]}</b>${ctrl.teilText(t).slice(ctrl.teilText(t).indexOf(":") + 1)}`;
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
  klickLoch(id) {
    const wz = L.werkzeug.typ;
    if (wz === "auswahl" || wz === "loeschen") { L.auswahl = null; zeichnen(); return; }
    if (!L.erster) {
      if (belegt(id)) return status(`<b>${lochName(id)}</b> ist schon belegt – in jedes Loch passt nur ein Bein.`);
      L.erster = id;
      status(wz === "led" ? `Anode (+) in ${lochName(id)}. Jetzt das Loch für die <b>Kathode (−)</b> anklicken.` : `Erstes Bein in ${lochName(id)}. Jetzt das <b>zweite Loch</b> anklicken. (Esc bricht ab)`);
      return;
    }
    if (id === L.erster) { L.erster = null; status("Abgebrochen."); return; }
    if (belegt(id)) return status(`<b>${lochName(id)}</b> ist schon belegt.`);
    const a = L.loecher[L.erster], b = L.loecher[id], abstand = Math.hypot(a.x - b.x, a.y - b.y);
    const grenzen = { led: [2.4, 8], widerstand: [5, 16], taster: [4.9, 8.2], kabel: [0, 1e9] }[wz];
    if (abstand < grenzen[0] - 0.05) return status(wz === "widerstand" ? "So kurz lässt sich ein Widerstand nicht biegen – mindestens 2 Löcher Abstand." : "Die Beine sind zu nah beieinander.");
    if (abstand > grenzen[1] + 0.05) return status(`So lang sind die Beine nicht – höchstens ${Math.round(grenzen[1] / 2.54)} Löcher Abstand.`);
    const t = { id: "t" + Math.random().toString(36).slice(2, 8), typ: wz, a: L.erster, b: id };
    if (wz === "kabel") t.farbe = L.werkzeug.kabel;
    if (wz === "led") t.farbe = L.werkzeug.led;
    if (wz === "widerstand") t.wert = L.werkzeug.wert;
    if ((wz === "led" || wz === "taster" || wz === "widerstand") && L.gedrueckt) { /* nichts */ }
    if (wz !== "kabel" && L.loecher[t.a].netz === L.loecher[t.b].netz) status("Achtung: Beide Beine stecken in derselben Spalte – sie sind damit kurzgeschlossen.");
    else status(`${ctrl.teilText(t)} gesteckt.`);
    L.teile.push(t); L.erster = null;
    geaendert();
  },
  klickTeil(id) {
    if (L.werkzeug.typ === "loeschen") { entfernen(id); return; }
    L.auswahl = L.auswahl === id ? null : id;
    const t = L.teile.find((q) => q.id === id);
    if (t) status(`${ctrl.teilText(t)} · <b>Entf</b> entfernt es.`);
    zeichnen();
  },
  klickLeer() { if (L.erster) { L.erster = null; status("Abgebrochen."); } L.auswahl = null; zeichnen(); },
  taster(id, an) {
    if (an) L.gedrueckt.add(id); else L.gedrueckt.delete(id);
    rechnen();
    L.laufzeit?.pruefeInterrupts?.();
  },
};
const ansichten = () => [L.v2, L.v3].filter(Boolean);
function belegt(id) { return L.teile.some((t) => t.a === id || t.b === id); }
function lochName(id) {
  const l = L.loecher[id]; if (!l) return id;
  if (l.art === "pin") return `Pin ${l.pin.icsp ? "ICSP " + l.pin.icsp : l.pin.id}`;
  if (l.art === "schiene") return `Schiene ${l.schiene.endsWith("+") ? "+" : "−"} ${l.schiene.startsWith("o") ? "oben" : "unten"}, ${l.spalte}`;
  return `Reihe ${l.reihe}, Spalte ${l.spalte}`;
}
function status(t) { $("#statusZeile").innerHTML = t; }
function entfernen(id) {
  L.teile = L.teile.filter((t) => t.id !== id); L.gedrueckt.delete(id); L.kaputt.delete(id);
  if (L.auswahl === id) L.auswahl = null;
  status("Entfernt."); geaendert();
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
  const z = { ledHell: e.ledHell, kaputt: L.kaputt, gedrueckt: L.gedrueckt, ledL };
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
  if (L.pinZustand.LED_INTERN) zeilen.push(`<tr><td>LED_BUILTIN</td><td>OUTPUT</td><td>${L.ledIntern ? '<span class="h">HIGH</span>' : '<span class="l">LOW</span>'}</td></tr>`);
  $("#pinTabelle").innerHTML = zeilen.join("");
  $("#pinLeer").hidden = zeilen.length > 0;
}
function zeichnen() {
  ansichten().forEach((a) => a.teileZeichnen(L.teile, L.auswahl));
  planeAnzeige();
}
function geaendert() { speichern(); zeichnen(); rechnen(); }
function speichern() { speicher.schreib("arduino-labor-" + L.B.id, { teile: L.teile, code: codeLesen() }); }

// ---------------------------------------------------------------------------
// Sketch ausführen
// ---------------------------------------------------------------------------
const hw = {
  pinNetz: (p) => pinNetz(L.B, p),
  setzePin(netz, z) {
    if (netz === "LED_INTERN") { L.ledIntern = z.modus === "OUTPUT" && z.wert; L.pinZustand.LED_INTERN = z; planeAnzeige(); return; }
    L.pinZustand[netz] = { ...z }; rechnen();
  },
  liesPin(netz) {
    if (netz === "LED_INTERN") return L.ledIntern ? 1 : 0;
    const u = L.ergebnis?.spannung(netz);
    if (u == null) return null;
    return u > vcc() * 0.6 ? 1 : u < vcc() * 0.3 ? 0 : Math.random() < 0.5 ? 1 : 0;
  },
  spannung: (netz) => L.ergebnis?.spannung(netz),
  seriell(text) {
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
  try { await lz.starte(codeLesen()); }
  catch (e) {
    if (e instanceof Uebersetzungsfehler) fehlerZeigen(e.message, e.zeile);
    else fehlerZeigen(e.message);
  }
  if (L.laufzeit === lz) laufAnzeige(false);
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
  L.sb = steckbrett(L.B);
  L.loecher = alleLoecher(L.B, L.sb);
  L.gedrueckt.clear(); L.kaputt.clear(); L.auswahl = null; L.erster = null;
  const gespeichert = speicher.lies("arduino-labor-" + L.B.id);
  const bsp = beispiele(L.B);
  $("#beispiel").innerHTML = `<option value="">Beispiel laden …</option>` + bsp.map((b, i) => `<option value="${i}">${b.name}</option>`).join("");
  if (gespeichert && Array.isArray(gespeichert.teile)) { L.teile = gespeichert.teile.filter((t) => L.loecher[t.a] && L.loecher[t.b]); codeSetzen(gespeichert.code || bsp[0].code); }
  else beispielLaden(bsp[1], false);
  L.v2.aufbauen(L.B, L.sb, L.loecher);
  if (L.v3) L.v3.aufbauen(L.B, L.sb, L.loecher);
  zeichnen(); rechnen();
  status(`${L.B.titel}: Werkzeug wählen und Bauteile stecken – oder ein Beispiel laden.`);
}
function beispielLaden(b, mitAufbau = true) {
  stoppen();
  L.teile = b.teile.filter((t) => L.loecher[t.a] && L.loecher[t.b]).map((t) => ({ ...t, id: "t" + Math.random().toString(36).slice(2, 8) }));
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
  const waehle = (typ) => {
    L.werkzeug.typ = typ; L.erster = null; markieren();
    const hilfe = { auswahl: "Hand: Taster drücken, Bauteile auswählen, Ansicht verschieben.", kabel: "Kabel: Anfang und Ende anklicken – Steckbrett oder Board-Pin.",
      led: "LED: erst das Loch für die Anode (+, langes Bein), dann für die Kathode (−).", widerstand: "Widerstand: beide Löcher anklicken (2 bis 6 Löcher Abstand).",
      taster: "Taster: beide Anschlüsse anklicken, z. B. über zwei Spalten hinweg.", loeschen: "Entfernen: Bauteil oder Kabel anklicken." };
    status(hilfe[typ]);
  };
  document.querySelectorAll(".wz").forEach((b) => b.addEventListener("click", () => waehle(b.dataset.wz)));
  $("#kabelFarben").addEventListener("click", (e) => { if (e.target.dataset.farbe) { L.werkzeug.kabel = e.target.dataset.farbe; waehle("kabel"); } });
  $("#ledFarben").addEventListener("click", (e) => { if (e.target.dataset.farbe) { L.werkzeug.led = e.target.dataset.farbe; waehle("led"); } });
  $("#widerstandWert").addEventListener("change", (e) => { L.werkzeug.wert = +e.target.value; waehle("widerstand"); });
  markieren();
}
function ansichtWaehlen(a) {
  L.ansicht = a;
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

function start() {
  editorAufbauen();
  L.v2 = new Ansicht2D($("#ansicht2d"), ctrl);
  werkzeugeAufbauen();
  document.querySelectorAll("#ansichtWahl button").forEach((b) => b.addEventListener("click", () => ansichtWaehlen(b.dataset.ansicht)));
  document.querySelectorAll("#boardWahl button").forEach((b) => b.addEventListener("click", () => boardLaden(b.dataset.board)));
  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (BOARDS.some((b) => b.id === id) && id !== L.B.id) boardLaden(id); });
  $("#start").addEventListener("click", starten);
  $("#stopp").addEventListener("click", stoppen);
  $("#beispiel").addEventListener("change", (e) => { const b = beispiele(L.B)[+e.target.value]; if (b) beispielLaden(b); e.target.value = ""; });
  $("#leeren").addEventListener("click", () => { stoppen(); L.teile = []; L.gedrueckt.clear(); L.kaputt.clear(); geaendert(); status("Steckbrett geleert."); });
  $("#exportieren").addEventListener("click", () => {
    const daten = JSON.stringify({ format: "arduino-labor", version: 1, board: L.B.id, teile: L.teile, code: codeLesen() }, null, 1);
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
      stoppen(); L.teile = (d.teile || []).filter((t) => L.loecher[t.a] && L.loecher[t.b]); codeSetzen(d.code || ""); geaendert();
      status(`„${f.name}“ geladen.`);
    } catch (err) { status(`Datei konnte nicht geladen werden: ${err.message}`); }
    e.target.value = "";
  });
  $("#senden").addEventListener("click", () => { const t = $("#sendeText").value; if (L.laufzeit?.sende) { L.laufzeit.sende(t + "\n"); hw.seriell(`> ${t}\n`); } $("#sendeText").value = ""; });
  $("#sendeText").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#senden").click(); });
  $("#monitorLeeren").addEventListener("click", () => ($("#monitor").textContent = ""));
  document.addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest(".CodeMirror, input, textarea, select")) return;
    if ((e.key === "Delete" || e.key === "Backspace") && L.auswahl) { e.preventDefault(); entfernen(L.auswahl); }
    if (e.key === "Escape") { L.erster = null; L.auswahl = null; zeichnen(); status("Abgebrochen."); }
  });
  let id = location.hash.slice(1);
  if (!BOARDS.some((b) => b.id === id)) { try { id = localStorage.getItem("arduino-zwilling-board"); } catch (e) { id = null; } }
  boardLaden(id || "uno");
  if (speicher.lies("arduino-labor-ansicht") === "3d") ansichtWaehlen("3d");
}
start();
window.__labor = { L, ctrl, starten, stoppen, boardLaden };
