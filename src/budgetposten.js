// Regeln für Budgetposten: Eingaben prüfen, Posten anlegen und ändern,
// und herausfinden, welches Soll in einem Monat gilt.
//
// Diese Datei kennt weder Express noch HTML noch den Speicher. Sie arbeitet
// nur mit einfachen Objekten. So lassen sich die Regeln direkt testen.
//
// Aufbau eines Postens (siehe Spec 002, «Datenmodell»):
// {
//   id: 'zufällige ID',
//   name: 'Miete',
//   zyklus: 'monatlich' | 'jaehrlich',
//   faelligkeitsmonat: 1–12 bei 'jaehrlich', sonst null,
//   sollStaende: [{ abMonat: '2026-12', betrag: { rappen, waehrung } }, …]
// }
// sollStaende ist immer nach abMonat aufsteigend sortiert.

const { randomUUID } = require('node:crypto');
const { betragLesen, betraegeGleich } = require('./betrag');
const { istGueltigerMonat, monatZerlegen } = require('./monat');

const NAME_MAX = 50;
const ZYKLEN = ['monatlich', 'jaehrlich'];

// Gross-/Kleinschreibung zählt nicht beim Vergleich von Namen.
function nameVergleichswert(name) {
  return name.trim().toLocaleLowerCase('de-CH');
}

// Prüft die Eingaben aus dem Formular «neu» oder «ändern».
//
// eingabe: { name, betrag, zyklus, faelligkeitsmonat, abMonat } als Texte
// andere: alle bestehenden Posten (für die Prüfung auf doppelte Namen)
// eigeneId: beim Ändern die ID des Postens selbst, damit er nicht mit sich
//           selbst als «doppelt» gilt
//
// Rückgabe: { werte, fehler }
//   fehler ist ein Objekt { feldname: 'Meldung' }; leer heisst alles gültig.
//   werte enthält die bereinigten Werte (nur sinnvoll, wenn fehler leer ist).
function postenEingabePruefen(eingabe, { andere = [], eigeneId = null } = {}) {
  const fehler = {};
  const werte = {};

  // Name
  const name = typeof eingabe.name === 'string' ? eingabe.name.trim() : '';
  if (name === '') {
    fehler.name = 'Bitte einen Namen eingeben.';
  } else if (name.length > NAME_MAX) {
    fehler.name = `Bitte höchstens ${NAME_MAX} Zeichen eingeben.`;
  } else {
    const doppelt = andere.find(
      (p) => p.id !== eigeneId && nameVergleichswert(p.name) === nameVergleichswert(name),
    );
    if (doppelt) {
      fehler.name = `Bitte einen anderen Namen wählen: «${doppelt.name}» gibt es schon.`;
    }
  }
  werte.name = name;

  // Betrag (Soll)
  const gelesen = betragLesen(eingabe.betrag);
  if (gelesen.fehler) fehler.betrag = gelesen.fehler;
  werte.betrag = gelesen.betrag;

  // Zyklus und Fälligkeitsmonat
  if (!ZYKLEN.includes(eingabe.zyklus)) {
    fehler.zyklus = 'Bitte wählen, wie oft der Betrag anfällt.';
    werte.zyklus = null;
  } else {
    werte.zyklus = eingabe.zyklus;
  }

  werte.faelligkeitsmonat = null;
  if (werte.zyklus === 'jaehrlich') {
    const text = typeof eingabe.faelligkeitsmonat === 'string' ? eingabe.faelligkeitsmonat : '';
    if (/^(?:[1-9]|1[0-2])$/.test(text)) {
      werte.faelligkeitsmonat = Number(text);
    } else {
      fehler.faelligkeitsmonat = 'Bitte den Monat wählen, in dem der Betrag fällig ist.';
    }
  }
  // Bei 'monatlich' wird ein mitgeschickter Fälligkeitsmonat ignoriert.

  // Gilt ab
  if (istGueltigerMonat(eingabe.abMonat)) {
    werte.abMonat = eingabe.abMonat;
  } else {
    fehler.abMonat = 'Bitte einen gültigen Monat wählen.';
    werte.abMonat = null;
  }

  return { werte, fehler };
}

// Legt einen neuen Posten aus geprüften Werten an.
function neuerPosten(werte) {
  return {
    id: randomUUID(),
    name: werte.name,
    zyklus: werte.zyklus,
    faelligkeitsmonat: werte.faelligkeitsmonat,
    sollStaende: [{ abMonat: werte.abMonat, betrag: { ...werte.betrag } }],
  };
}

// Gibt einen geänderten Posten zurück. Der übergebene Posten bleibt unverändert.
//
// Name, Zyklus und Fälligkeitsmonat werden einfach ersetzt (ohne Verlauf).
// Das Soll hat einen Verlauf: Ist der neue Betrag gleich dem Soll, das im
// gewählten Monat ohnehin gilt, ändert sich nichts. Sonst gilt der neue Betrag
// ab diesem Monat. Spätere, schon geplante Soll-Stände bleiben bestehen.
function postenAendern(posten, werte) {
  const bisher = sollIn(posten, werte.abMonat);
  const sollStaende = betraegeGleich(bisher, werte.betrag)
    ? kopiereSollStaende(posten.sollStaende)
    : sollStandSetzen(posten.sollStaende, werte.abMonat, werte.betrag);

  return {
    id: posten.id,
    name: werte.name,
    zyklus: werte.zyklus,
    faelligkeitsmonat: werte.faelligkeitsmonat,
    sollStaende,
  };
}

// Setzt das Soll ab einem Monat. Gibt es für diesen Monat schon einen
// Soll-Stand, wird er ersetzt. Rückgabe: neue, sortierte Liste.
function sollStandSetzen(sollStaende, abMonat, betrag) {
  const ohneDiesenMonat = sollStaende.filter((s) => s.abMonat !== abMonat);
  return kopiereSollStaende([...ohneDiesenMonat, { abMonat, betrag }]).sort((a, b) =>
    a.abMonat < b.abMonat ? -1 : 1,
  );
}

function kopiereSollStaende(sollStaende) {
  return sollStaende.map((s) => ({ abMonat: s.abMonat, betrag: { ...s.betrag } }));
}

// Welches Soll gilt in einem Monat? Der Soll-Stand mit dem spätesten abMonat,
// der kleiner oder gleich dem Monat ist. Gibt es keinen: null
// (dann existiert der Posten in diesem Monat noch nicht).
function sollIn(posten, monat) {
  let gefunden = null;
  for (const stand of posten.sollStaende) {
    if (stand.abMonat <= monat) gefunden = stand;
  }
  return gefunden ? { ...gefunden.betrag } : null;
}

// Erscheint der Posten in diesem Monat? Monatliche Posten in jedem Monat ab
// ihrem Start, jährliche nur im Fälligkeitsmonat.
function erscheintIn(posten, monat) {
  if (sollIn(posten, monat) === null) return false;
  if (posten.zyklus === 'monatlich') return true;
  return monatZerlegen(monat).monat === posten.faelligkeitsmonat;
}

// Soll-Stände, die erst nach dem Monat gelten (für «ab April 2027: …»).
function geplanteAenderungen(posten, monat) {
  return kopiereSollStaende(posten.sollStaende.filter((s) => s.abMonat > monat));
}

module.exports = {
  NAME_MAX,
  nameVergleichswert,
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  sollStandSetzen,
  sollIn,
  erscheintIn,
  geplanteAenderungen,
};
