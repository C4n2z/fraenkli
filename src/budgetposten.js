// Regeln für Budgetposten: Eingaben prüfen, Posten anlegen und ändern,
// und herausfinden, welches Soll in einem Monat gilt.
//
// Diese Datei kennt weder Express noch HTML noch den Speicher. Sie arbeitet
// nur mit einfachen Objekten. So lassen sich die Regeln direkt testen.
//
// Aufbau eines Postens (siehe Spec 004, «Datenmodell»):
// {
//   id: 'zufällige ID',
//   name: 'Miete',
//   sollStaende: [{
//     abMonat: '2026-12',
//     betrag: { rappen, waehrung },
//     zyklus: 'monatlich' | 'jaehrlich',
//     faelligkeitsmonat: 1–12 bei 'jaehrlich', sonst null,
//   }, …]
// }
// sollStaende ist immer nach abMonat aufsteigend sortiert. Betrag, Rhythmus
// und Fälligkeitsmonat haben so einen gemeinsamen Verlauf: Eine Änderung
// gilt ab einem Monat, frühere Monate bleiben, wie sie waren.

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

// Ein Soll-Stand aus geprüften Werten.
function sollStandAus(werte) {
  return {
    abMonat: werte.abMonat,
    betrag: { ...werte.betrag },
    zyklus: werte.zyklus,
    faelligkeitsmonat: werte.faelligkeitsmonat,
  };
}

// Legt einen neuen Posten aus geprüften Werten an.
function neuerPosten(werte) {
  return {
    id: randomUUID(),
    name: werte.name,
    sollStaende: [sollStandAus(werte)],
  };
}

// Haben zwei Soll-Stände dieselben Werte (Betrag, Rhythmus,
// Fälligkeitsmonat)? abMonat zählt dabei nicht.
function sollWerteGleich(a, b) {
  return (
    Boolean(a && b) &&
    betraegeGleich(a.betrag, b.betrag) &&
    a.zyklus === b.zyklus &&
    a.faelligkeitsmonat === b.faelligkeitsmonat
  );
}

// Gibt einen geänderten Posten zurück. Der übergebene Posten bleibt unverändert.
//
// Der Name wird einfach ersetzt (ohne Verlauf). Betrag, Rhythmus und
// Fälligkeitsmonat haben einen Verlauf: Sind alle gleich wie im Soll-Stand,
// der im gewählten Monat ohnehin gilt, ändert sich nichts. Sonst gilt ein
// neuer Soll-Stand ab diesem Monat. Spätere, schon geplante Soll-Stände
// bleiben bestehen.
function postenAendern(posten, werte) {
  const neu = sollStandAus(werte);
  const bisher = geltenderSollStand(posten, werte.abMonat);
  const sollStaende = sollWerteGleich(bisher, neu)
    ? kopiereSollStaende(posten.sollStaende)
    : sollStandSetzen(posten.sollStaende, neu);

  return { id: posten.id, name: werte.name, sollStaende };
}

// Setzt einen Soll-Stand ab seinem abMonat. Gibt es für diesen Monat schon
// einen, wird er ersetzt. Rückgabe: neue, sortierte Liste.
function sollStandSetzen(sollStaende, stand) {
  const ohneDiesenMonat = sollStaende.filter((s) => s.abMonat !== stand.abMonat);
  return kopiereSollStaende([...ohneDiesenMonat, stand]).sort((a, b) =>
    a.abMonat < b.abMonat ? -1 : 1,
  );
}

function kopiereSollStaende(sollStaende) {
  return sollStaende.map((s) => ({ ...s, betrag: { ...s.betrag } }));
}

// Welcher Soll-Stand gilt in einem Monat? Der mit dem spätesten abMonat, der
// kleiner oder gleich dem Monat ist. Gibt es keinen: null (dann existiert
// der Posten in diesem Monat noch nicht). Rückgabe ist eine Kopie.
function geltenderSollStand(posten, monat) {
  let gefunden = null;
  for (const stand of posten.sollStaende) {
    if (stand.abMonat <= monat) gefunden = stand;
  }
  return gefunden ? kopiereSollStaende([gefunden])[0] : null;
}

// Welches Soll gilt in einem Monat? Der Betrag des geltenden Soll-Stands
// oder null.
function sollIn(posten, monat) {
  const stand = geltenderSollStand(posten, monat);
  return stand ? stand.betrag : null;
}

// Erscheint der Posten in diesem Monat? Monatliche Posten in jedem Monat ab
// ihrem Start, jährliche nur im Fälligkeitsmonat. Rhythmus und
// Fälligkeitsmonat kommen aus dem Soll-Stand, der in diesem Monat gilt.
function erscheintIn(posten, monat) {
  const stand = geltenderSollStand(posten, monat);
  if (stand === null) return false;
  if (stand.zyklus === 'monatlich') return true;
  return monatZerlegen(monat).monat === stand.faelligkeitsmonat;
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
  sollWerteGleich,
  geltenderSollStand,
  sollIn,
  erscheintIn,
  geplanteAenderungen,
};
