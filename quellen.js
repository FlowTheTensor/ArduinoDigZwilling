// Offizielle Dokumente. Die Verweise belegen die Dokumentauswahl, nicht jede
// einzelne Zuordnung in den aus CAD-Daten erzeugten Board-Daten.
export const DOKUMENTE = {
  uno: { titel: "Arduino UNO R3", url: "https://docs.arduino.cc/hardware/uno-rev3/", art: "Board-Dokumentation" },
  mega: { titel: "Arduino Mega 2560 Rev3", url: "https://docs.arduino.cc/hardware/mega-2560/", art: "Board-Dokumentation" },
  nano: { titel: "Arduino Nano R4", url: "https://docs.arduino.cc/hardware/nano-r4/", art: "Board-Dokumentation" },
  unoq: { titel: "Arduino UNO Q", url: "https://docs.arduino.cc/hardware/uno-q/", art: "Board-Dokumentation" },
  atmega328p: { titel: "ATmega328P Datasheet", url: "https://ww1.microchip.com/downloads/en/devicedoc/atmel-7810-automotive-microcontrollers-atmega328p_datasheet.pdf", art: "Datenblatt 7810D" },
  atmega2560: { titel: "ATmega2560 Datasheet", url: "https://www.microchip.com/bin/mchp/product-ds.ATmega2560.pdf", art: "Datenblatt DS40002211A" },
  ra4m1: { titel: "RA4M1 Group Datasheet", url: "https://www.renesas.com/en/document/dst/ra4m1-group-datasheet", art: "Datenblatt" },
  stm32u585: { titel: "STM32U585 Datasheet", url: "https://www.st.com/resource/en/datasheet/stm32u585ai.pdf", art: "Datenblatt" },
  raManual: { titel: "RA4M1 Hardware Manual", url: "https://www.renesas.com/en/document/mah/renesas-ra4m1-group-users-manual-hardware?language=en", art: "Hardware-Handbuch Rev. 1.10" },
  stmManual: { titel: "STM32U5 Reference Manual (RM0456)", url: "https://www.st.com/resource/en/reference_manual/rm0456-stm32u575585-armbased-32bit-mcus-stmicroelectronics.pdf", art: "Referenzhandbuch Rev. 6" },
};

const ZUORDNUNG = {
  uno: { mcu: "atmega328p" },
  mega: { mcu: "atmega2560" },
  nano: { mcu: "ra4m1" },
  unoq: { mcu: "stm32u585" },
};

export function pinDokumente(boardId) {
  const zuordnung = ZUORDNUNG[boardId];
  if (!zuordnung) return [];
  const ids = [boardId, zuordnung.mcu];
  return [...new Set(ids)].map((id) => DOKUMENTE[id]).filter(Boolean);
}

// Gedruckte Seitenzahlen der Microchip-Ausgaben 7810D und DS40002211A.
// Bei Port H im Mega liegen die Register über zwei Seiten verteilt.
const AVR_SEITEN = {
  uno: { B: "72", C: "73", D: "73" },
  mega: { A: "96", B: "96", C: "97", D: "97", E: "97", F: "98", G: "98", H: "98–99", J: "99", K: "99", L: "100" },
};

export function registerHinweis(boardId, pin) {
  if (!pin?.port || pin.typ !== "io" || !Number.isInteger(pin.bit)) return null;
  const p = pin.port;
  if (AVR_SEITEN[boardId]?.[p]) {
    return { dokument: DOKUMENTE[ZUORDNUNG[boardId].mcu], seiten: AVR_SEITEN[boardId][p],
      suchwort: `DDR${p}, PORT${p}, PIN${p}`, abschnitt: "13.4 Register Description" };
  }
  if (boardId === "nano") {
    const bit = String(pin.bit).padStart(2, "0");
    return { dokument: DOKUMENTE.raManual, seiten: "357–358, 361",
      suchwort: `P${p}PDR, P${p}PODR, P${p}PIDR, P${p}${bit}PFS`, abschnitt: "19.2 Port Control Registers" };
  }
  if (boardId === "unoq") {
    return { dokument: DOKUMENTE.stmManual, seiten: "633, 635–636",
      suchwort: `GPIO${p}_MODER, GPIO${p}_PUPDR, GPIO${p}_IDR, GPIO${p}_ODR`, abschnitt: "13.4 GPIO registers" };
  }
  return null;
}

const BEFEHLSREFERENZEN = {
  uno: { titel: "AVR Instruction Set Manual", url: "https://onlinedocs.microchip.com/oxy/GUID-0B644D8F-67E7-49E6-82C9-1B2B9ABE6A0D-en-US-23/index.html" },
  mega: { titel: "AVR Instruction Set Manual", url: "https://onlinedocs.microchip.com/oxy/GUID-0B644D8F-67E7-49E6-82C9-1B2B9ABE6A0D-en-US-23/index.html" },
  nano: { titel: "Cortex-M4 Instruction Set", url: "https://developer.arm.com/documentation/dui0553/latest/the-cortex-m4-instruction-set" },
  unoq: { titel: "Cortex-M33 Devices Generic User Guide", url: "https://developer.arm.com/documentation/100235/latest/" },
};

export function befehlsreferenz(boardId) {
  return BEFEHLSREFERENZEN[boardId] || null;
}
