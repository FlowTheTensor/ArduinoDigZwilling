// Offizielle Dokumente. Die Verweise belegen die Dokumentauswahl, nicht jede
// einzelne Zuordnung in den aus CAD-Daten erzeugten Board-Daten.
export const DOKUMENTE = {
  uno: { titel: "Arduino UNO R3", url: "https://docs.arduino.cc/hardware/uno-rev3/", art: "Board-Dokumentation" },
  mega: { titel: "Arduino Mega 2560 Rev3", url: "https://docs.arduino.cc/hardware/mega-2560/", art: "Board-Dokumentation" },
  nano: { titel: "Arduino Nano R4", url: "https://docs.arduino.cc/hardware/nano-r4/", art: "Board-Dokumentation" },
  unoq: { titel: "Arduino UNO Q", url: "https://docs.arduino.cc/hardware/uno-q/", art: "Board-Dokumentation" },
  atmega328p: { titel: "ATmega328P Datasheet", url: "https://ww1.microchip.com/downloads/en/devicedoc/atmel-7810-automotive-microcontrollers-atmega328p_datasheet.pdf", art: "Datenblatt" },
  atmega2560: { titel: "ATmega2560 Datasheet", url: "https://www.microchip.com/bin/mchp/product-ds.ATmega2560.pdf", art: "Datenblatt" },
  ra4m1: { titel: "RA4M1 Group Datasheet", url: "https://www.renesas.com/en/document/dst/ra4m1-group-datasheet", art: "Datenblatt" },
  stm32u585: { titel: "STM32U585 Datasheet", url: "https://www.st.com/resource/en/datasheet/stm32u585ai.pdf", art: "Datenblatt" },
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
