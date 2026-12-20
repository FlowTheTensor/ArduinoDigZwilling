import test from "node:test";
import assert from "node:assert/strict";
import { BOARDS } from "../boards.js";
import { DOKUMENTE, pinDokumente } from "../quellen.js";

test("jedes Board hat eindeutige Board- und Controller-Dokumente", () => {
  for (const board of BOARDS) {
    const dokumente = pinDokumente(board.id);
    assert.equal(dokumente.length, 2);
    assert.equal(new Set(dokumente.map((d) => d.url)).size, dokumente.length);
  }
});

test("unbekannte Boards erhalten keine falsche Quelle", () => {
  assert.deepEqual(pinDokumente("unbekannt"), []);
});

test("Dokumente verwenden HTTPS und haben einen Titel", () => {
  for (const dokument of Object.values(DOKUMENTE)) {
    assert.equal(new URL(dokument.url).protocol, "https:");
    assert.ok(dokument.titel);
  }
});
