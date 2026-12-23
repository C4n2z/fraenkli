// Regeln für Personen und ihre Beiträge aufs gemeinsame Konto (Spec 005):
// Eingaben prüfen, Person anlegen und ändern, den Beitrag einer Person in
// einem Monat und den gemeinsamen Beitrag aller Personen finden.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten.
//
// Aufbau einer Person (siehe Spec 005, «Datenmodell»):
// {
//   id: 'zufällige ID',
//   name: 'Alex',
//   beitragsStaende: [{ abMonat: '2026-12', betrag: { rappen: 280000, waehrung: 'CHF' } }, …]
// }
// beitragsStaende ist immer nach abMonat aufsteigend sortiert und hat
// mindestens einen Eintrag. Eine Änderung gilt ab einem Monat, frühere
// Monate bleiben, wie sie waren (gleich wie das Soll eines Postens).

const { randomUUID } = require('node:crypto');
const { betragLesen, betraegeGleich, WAEHRUNG } = require('./betrag');
const { istGueltigerMonat } = require('./monat');
const { nameVergleichswert } = require('./budgetposten');

const PERSON_NAME_MAX = 30;

// Prüft die Eingaben aus dem Formular «Person hinzufügen» oder «bearbeiten».
//
// eingabe:  { name, betrag, abMonat } als Texte
// andere:   alle bestehenden Personen (für die Prüfung auf doppelte Namen)
// eigeneId: beim Ändern die ID der Person selbst
//
// Rückgabe: { werte, fehler } wie bei postenEingabePruefen. fehler ist ein
// Objekt { feldname: 'Meldung' }; leer heisst alles gültig.
function personEingabePruefen(eingabe, { andere = [], eigeneId = null } = {}) {
  const fehler = {};
  const werte = {};

  // Name
  const name = typeof eingabe.name === 'string' ? eingabe.name.trim() : '';
  if (name === '') {
    fehler.name = 'Bitte einen Namen eingeben.';
  } else if (name.length > PERSON_NAME_MAX) {
    fehler.name = `Bitte höchstens ${PERSON_NAME_MAX} Zeichen eingeben.`;
  } else {
    const doppelt = andere.find(
      (p) => p.id !== eigeneId && nameVergleichswert(p.name) === nameVergleichswert(name),
    );
    if (doppelt) {
      fehler.name = `Bitte einen anderen Namen wählen: «${doppelt.name}» gibt es schon.`;
    }
  }
  werte.name = name;

  // Beitrag: gleiche Formate und Obergrenze wie beim Soll, aber 0 ist
  // erlaubt (zahlt in diesem Monat nichts).
  const gelesen = betragLesen(eingabe.betrag, { nullErlaubt: true });
  if (gelesen.fehler) fehler.betrag = gelesen.fehler;
  werte.betrag = gelesen.betrag;

  // Gilt ab
  if (istGueltigerMonat(eingabe.abMonat)) {
    werte.abMonat = eingabe.abMonat;
  } else {
    fehler.abMonat = 'Bitte einen gültigen Monat wählen.';
    werte.abMonat = null;
  }

  return { werte, fehler };
}

// Legt eine neue Person aus geprüften Werten an.
function neuePerson(werte) {
  return {
    id: randomUUID(),
    name: werte.name,
    beitragsStaende: [{ abMonat: werte.abMonat, betrag: { ...werte.betrag } }],
  };
}

// Gibt eine geänderte Person zurück. Die übergebene Person bleibt unverändert.
//
// Der Name wird einfach ersetzt (ohne Verlauf). Der Beitrag hat einen
// Verlauf: Ist er gleich wie der, der im gewählten Monat ohnehin gilt,
// ändert sich nichts. Sonst gilt ein neuer Stand ab diesem Monat; gibt es
// für den Monat schon einen, wird er ersetzt. Spätere, schon geplante
// Stände bleiben bestehen.
function personAendern(person, werte) {
  const bisher = geltenderBeitragsStand(person, werte.abMonat);
  const staende = kopiereStaende(person.beitragsStaende);
  if (bisher && betraegeGleich(bisher.betrag, werte.betrag)) {
    return { id: person.id, name: werte.name, beitragsStaende: staende };
  }
  const neu = { abMonat: werte.abMonat, betrag: { ...werte.betrag } };
  const beitragsStaende = [...staende.filter((s) => s.abMonat !== neu.abMonat), neu].sort(
    (a, b) => (a.abMonat < b.abMonat ? -1 : 1),
  );
  return { id: person.id, name: werte.name, beitragsStaende };
}

function kopiereStaende(staende) {
  return staende.map((s) => ({ abMonat: s.abMonat, betrag: { ...s.betrag } }));
}

// Welcher Beitragsstand gilt in einem Monat? Der mit dem spätesten abMonat,
// der kleiner oder gleich dem Monat ist. Gibt es keinen: null (dann zählt
// die Person in diesem Monat nicht). Rückgabe ist eine Kopie.
function geltenderBeitragsStand(person, monat) {
  let gefunden = null;
  for (const stand of person.beitragsStaende) {
    if (stand.abMonat <= monat) gefunden = stand;
  }
  return gefunden ? kopiereStaende([gefunden])[0] : null;
}

// Beitrag einer Person in einem Monat, oder null, wenn sie noch nicht zählt.
function beitragIn(person, monat) {
  const stand = geltenderBeitragsStand(person, monat);
  return stand ? stand.betrag : null;
}

// Gemeinsamer Beitrag eines Monats: Summe der Beiträge aller Personen mit
// geltendem Stand. Zählt in diesem Monat niemand, gibt es keinen
// gemeinsamen Beitrag: null (nicht CHF 0.00). Zahlen alle Personen CHF 0.00
// ein, ist der gemeinsame Beitrag CHF 0.00.
function gemeinsamerBeitrag(personen, monat) {
  let summe = null;
  for (const person of personen) {
    const betrag = beitragIn(person, monat);
    if (betrag === null) continue;
    // Nur CHF: andere Währungen dürfen nicht einfach zusammengezählt werden.
    if (betrag.waehrung !== WAEHRUNG) throw new RangeError('Nur CHF wird unterstützt');
    summe = (summe ?? 0) + betrag.rappen;
  }
  return summe === null ? null : { rappen: summe, waehrung: WAEHRUNG };
}

// Beitragsstände, die erst nach dem Monat gelten (für «Ab April 2027: …»).
function geplanteBeitraege(person, monat) {
  return kopiereStaende(person.beitragsStaende.filter((s) => s.abMonat > monat));
}

module.exports = {
  PERSON_NAME_MAX,
  personEingabePruefen,
  neuePerson,
  personAendern,
  geltenderBeitragsStand,
  beitragIn,
  gemeinsamerBeitrag,
  geplanteBeitraege,
};
