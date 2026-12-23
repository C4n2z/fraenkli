// Eingaben für Töpfe und ihre Bewegungen prüfen (Spec 006): Formular
// «Neuer Topf» und «Topf bearbeiten», Bewegung erfassen, und ob sich eine
// Bewegung löschen lässt.
//
// Wie src/toepfe.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Die Rechenregeln (Stand, Schuld) kommen aus src/toepfe.js.
//
// Rückgabe der Prüfungen wie bei postenEingabePruefen: { werte, fehler }.
// fehler ist ein Objekt { feldname: 'Meldung' }; leer heisst alles gültig.

const { randomUUID } = require('node:crypto');
const { betragLesen, betragFormatieren, WAEHRUNG } = require('./betrag');
const { istGueltigerMonat, monatAnzeigen } = require('./monat');
const { nameVergleichswert, hatRestStaende } = require('./budgetposten');
const { BEWEGUNGSARTEN, interneSchuld } = require('./toepfe');

const TOPF_NAME_MAX = 30;
const TEXT_MIN = 3;
const TEXT_MAX = 200;

// Posten, die einen neuen Topf bekommen können: ohne Topf und nie der
// Restposten (Spec 006, Kriterium 15). Reihenfolge wie geliefert.
function waehlbarePosten(posten, toepfe) {
  const vergeben = new Set(toepfe.map((t) => t.postenId));
  return posten.filter((p) => !vergeben.has(p.id) && !hatRestStaende(p));
}

// Prüft die Eingaben aus «Neuer Topf» oder «Topf bearbeiten».
//
// eingabe:    { name, postenId, startMonat, startbetrag, zielbetrag,
//               startschuld, startschuldText } als Texte
// andere:     alle bestehenden Töpfe (für doppelte Namen)
// waehlbar:   beim Anlegen die Posten aus waehlbarePosten
// topf:       beim Ändern der Topf selbst. Dann zählt postenId aus der
//             Eingabe nicht: Der Posten lässt sich nicht ändern.
// bewegungen: beim Ändern die Bewegungen des Topfs
function topfEingabePruefen(eingabe, { andere = [], waehlbar = [], topf = null, bewegungen = [] } = {}) {
  const fehler = {};
  const werte = {};

  // Name
  const name = typeof eingabe.name === 'string' ? eingabe.name.trim() : '';
  if (name === '') {
    fehler.name = 'Bitte einen Namen eingeben.';
  } else if (name.length > TOPF_NAME_MAX) {
    fehler.name = `Bitte höchstens ${TOPF_NAME_MAX} Zeichen eingeben.`;
  } else {
    const doppelt = andere.find(
      (t) => t.id !== topf?.id && nameVergleichswert(t.name) === nameVergleichswert(name),
    );
    if (doppelt) {
      fehler.name = `Bitte einen anderen Namen wählen: «${doppelt.name}» gibt es schon.`;
    }
  }
  werte.name = name;

  // Posten: beim Ändern fest, beim Anlegen nur aus der Auswahl.
  if (topf) {
    werte.postenId = topf.postenId;
  } else if (typeof eingabe.postenId === 'string' && waehlbar.some((p) => p.id === eingabe.postenId)) {
    werte.postenId = eingabe.postenId;
  } else {
    fehler.postenId = 'Bitte einen Budgetposten wählen.';
    werte.postenId = null;
  }

  // Startmonat: keine Bewegung darf davor liegen.
  if (istGueltigerMonat(eingabe.startMonat)) {
    werte.startMonat = eingabe.startMonat;
    const erste = fruehesterMonat(bewegungen);
    if (erste !== null && erste < werte.startMonat) {
      fehler.startMonat = `Es gibt schon eine Bewegung im ${monatAnzeigen(erste)}.`;
    }
  } else {
    fehler.startMonat = 'Bitte einen gültigen Monat wählen.';
    werte.startMonat = null;
  }

  // Startbetrag: Pflicht, CHF 0.00 erlaubt.
  const start = betragLesen(eingabe.startbetrag, { nullErlaubt: true });
  if (start.fehler) fehler.startbetrag = start.fehler;
  werte.startbetrag = start.betrag;

  // Zielbetrag: leer heisst kein Sparziel, sonst grösser als 0.
  if (istLeer(eingabe.zielbetrag)) {
    werte.zielbetrag = null;
  } else {
    const ziel = betragLesen(eingabe.zielbetrag);
    if (ziel.fehler) fehler.zielbetrag = ziel.fehler;
    werte.zielbetrag = ziel.betrag;
  }

  // Schon offene interne Schuld: leer heisst CHF 0.00.
  if (istLeer(eingabe.startschuld)) {
    werte.startschuld = { rappen: 0, waehrung: WAEHRUNG };
  } else {
    const schuld = betragLesen(eingabe.startschuld, { nullErlaubt: true });
    if (schuld.fehler) fehler.startschuld = schuld.fehler;
    werte.startschuld = schuld.betrag;
  }

  // Begründung: nötig, wenn eine Schuld eingetragen ist. Ohne Schuld wird
  // ein mitgeschickter Text nicht gespeichert.
  const text = textLesen(eingabe.startschuldText);
  werte.startschuldText = '';
  if (werte.startschuld && werte.startschuld.rappen > 0) {
    const meldung = textPruefen(text, { pflicht: true, leerMeldung: 'Bitte eintragen, wofür das Geld genommen wurde.' });
    if (meldung) fehler.startschuldText = meldung;
    werte.startschuldText = text;
  }

  // Beim Ändern darf die Schuld nicht negativ werden (schon erfasste
  // Ausgleiche zahlen einen Teil der Startschuld zurück).
  if (topf && werte.startschuld && !fehler.startschuld) {
    const ohneStart = interneSchuld({ ...topf, startschuld: { rappen: 0, waehrung: WAEHRUNG } }, bewegungen);
    if (werte.startschuld.rappen + ohneStart.rappen < 0) {
      const zurueck = { rappen: -ohneStart.rappen, waehrung: WAEHRUNG };
      fehler.startschuld = `So wäre die Schuld negativ: Es sind schon ${betragFormatieren(zurueck)} zurückgezahlt.`;
    }
  }

  return { werte, fehler };
}

// Legt einen neuen Topf aus geprüften Werten an.
function neuerTopf(werte) {
  return { id: randomUUID(), ...topfFelder(werte, werte.postenId) };
}

// Gibt einen geänderten Topf zurück. ID und Posten bleiben; der übergebene
// Topf bleibt unverändert.
function topfAendern(topf, werte) {
  return { id: topf.id, ...topfFelder(werte, topf.postenId) };
}

function topfFelder(werte, postenId) {
  return {
    name: werte.name,
    postenId,
    startMonat: werte.startMonat,
    startbetrag: { ...werte.startbetrag },
    zielbetrag: werte.zielbetrag ? { ...werte.zielbetrag } : null,
    startschuld: { ...werte.startschuld },
    startschuldText: werte.startschuldText,
  };
}

// Prüft die Eingaben aus «Auszahlung/Entnahme/Ausgleich erfassen».
//
// art:        'auszahlung', 'entnahme' oder 'ausgleich' (kommt aus der
//             Route, nicht vom Benutzer; unbekannt ist ein Programmfehler)
// eingabe:    { monat, betrag, text } als Texte
// topf:       der Topf
// bewegungen: die schon erfassten Bewegungen des Topfs
function bewegungEingabePruefen(art, eingabe, { topf, bewegungen = [] }) {
  if (!BEWEGUNGSARTEN.includes(art)) throw new RangeError('Unbekannte Art der Bewegung');
  const fehler = {};
  const werte = { art };

  // Monat: nicht vor dem Start des Topfs.
  if (!istGueltigerMonat(eingabe.monat)) {
    fehler.monat = 'Bitte einen gültigen Monat wählen.';
    werte.monat = null;
  } else if (eingabe.monat < topf.startMonat) {
    fehler.monat = `Bitte einen Monat ab ${monatAnzeigen(topf.startMonat)} wählen.`;
    werte.monat = null;
  } else {
    werte.monat = eingabe.monat;
  }

  // Betrag: grösser als 0, gleiche Formate wie beim Soll.
  const gelesen = betragLesen(eingabe.betrag);
  if (gelesen.fehler) fehler.betrag = gelesen.fehler;
  werte.betrag = gelesen.betrag;

  // Ein Ausgleich höchstens so gross wie die offene Schuld.
  if (art === 'ausgleich' && werte.betrag) {
    const offen = interneSchuld(topf, bewegungen);
    if (werte.betrag.rappen > offen.rappen) {
      fehler.betrag = `Offen sind nur ${betragFormatieren(offen)}.`;
    }
  }

  // Text: bei einer Entnahme Pflicht, sonst freiwillig.
  const text = textLesen(eingabe.text);
  const meldung = textPruefen(text, {
    pflicht: art === 'entnahme',
    leerMeldung: 'Bitte eintragen, wofür ihr das Geld gebraucht habt.',
  });
  if (meldung) fehler.text = meldung;
  werte.text = text;

  return { werte, fehler };
}

// Legt eine neue Bewegung aus geprüften Werten an.
function neueBewegung(topfId, werte) {
  return {
    id: randomUUID(),
    topfId,
    monat: werte.monat,
    art: werte.art,
    betrag: { ...werte.betrag },
    text: werte.text,
  };
}

// Lässt sich die Bewegung löschen? Nein, wenn die interne Schuld danach
// negativ wäre (zum Beispiel eine Entnahme, zu der schon ein Ausgleich
// erfasst ist). bewegungen: alle Bewegungen des Topfs, mit dieser.
function bewegungLoeschbar(topf, bewegungen, bewegungId) {
  const uebrig = bewegungen.filter((b) => b.id !== bewegungId);
  return interneSchuld(topf, uebrig).rappen >= 0;
}

function fruehesterMonat(bewegungen) {
  let erste = null;
  for (const b of bewegungen) if (erste === null || b.monat < erste) erste = b.monat;
  return erste;
}

function istLeer(eingabe) {
  return eingabe === undefined || (typeof eingabe === 'string' && eingabe.trim() === '');
}

// Ein Text aus dem Formular, ohne Leerzeichen am Rand. Eine Liste (Feld
// doppelt geschickt) gilt als leer.
function textLesen(eingabe) {
  return typeof eingabe === 'string' ? eingabe.trim() : '';
}

function textPruefen(text, { pflicht, leerMeldung }) {
  if (text === '') return pflicht ? leerMeldung : null;
  if (pflicht && text.length < TEXT_MIN) return `Bitte mindestens ${TEXT_MIN} Zeichen eingeben.`;
  if (text.length > TEXT_MAX) return `Bitte höchstens ${TEXT_MAX} Zeichen eingeben.`;
  return null;
}

module.exports = {
  TOPF_NAME_MAX,
  TEXT_MAX,
  waehlbarePosten,
  topfEingabePruefen,
  neuerTopf,
  topfAendern,
  bewegungEingabePruefen,
  neueBewegung,
  bewegungLoeschbar,
};
