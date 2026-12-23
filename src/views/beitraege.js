// Seiten für Personen und Beiträge (Spec 005): Liste «Beiträge», Formular
// «Person hinzufügen» und Formular «Person bearbeiten».
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe } = require('./budgetposten');
const {
  betragFuerEingabe,
  fehlerbox,
  feldFehler,
  ariaAttribute,
  textWert,
  monatsOptionen,
} = require('./formular');
const { betragFormatieren, WAEHRUNG } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const {
  PERSON_NAME_MAX,
  beitragIn,
  gemeinsamerBeitrag,
  geplanteBeitraege,
} = require('../beitraege');

// Adresse einer Person. Die ID wird für die Adresse kodiert und danach
// escaped, weil die Adresse in einem HTML-Attribut steht.
function personAdresse(person, zusatz = '') {
  return escapeHtml(`/beitraege/${encodeURIComponent(person.id)}${zusatz}`);
}

// Eine Zeile der Liste. Rechts steht nur ein Beitrag, der im Monat gilt,
// damit die Summe darunter immer zu den sichtbaren Zahlen passt. Zählt die
// Person erst später, steht rechts nichts und darunter «Startet im …».
function personZeile(person, monat) {
  const jetzt = beitragIn(person, monat);
  let geplant = geplanteBeitraege(person, monat);
  const nebenzeilen = [];
  if (jetzt === null) {
    const [erster, ...weitere] = geplant;
    nebenzeilen.push(`Startet im ${monatAnzeigen(erster.abMonat)}: ${betragFormatieren(erster.betrag)}`);
    geplant = weitere;
  }
  for (const s of geplant) {
    nebenzeilen.push(`Ab ${monatAnzeigen(s.abMonat)}: ${betragFormatieren(s.betrag)}`);
  }
  const betrag = jetzt ? ` <span class="betrag">${escapeHtml(betragFormatieren(jetzt))}</span>` : '';
  const neben = nebenzeilen
    .map((text) => `\n          <span class="posten-neben">${escapeHtml(text)}</span>`)
    .join('');
  return `      <li class="posten">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(person.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><a class="posten-name posten-link" href="${personAdresse(person, '/bearbeiten')}">${escapeHtml(person.name)}</a>${betrag}</span>${neben}
        </span>
      </li>`;
}

// Seite «Beiträge». personen ist schon alphabetisch sortiert (Speicher).
// monat: aktueller Monat ('JJJJ-MM'), für ihn gelten die Beträge rechts.
function seiteBeitraege({ personen, monat }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/beitraege/neu"><span class="knopf-plus" aria-hidden="true">+</span>Person hinzufügen</a>`;
  const admin = `    <p class="nebentext">Admin-Bereich: Später nur für dich sichtbar.</p>`;
  let liste;
  if (personen.length === 0) {
    liste = `    <p class="nebentext">Noch keine Personen. Lege mit dem Knopf oben an, wer aufs gemeinsame Konto einzahlt.</p>`;
  } else {
    liste = `    <ul class="postenliste">
${personen.map((p) => personZeile(p, monat)).join('\n')}
    </ul>`;
    // Zahlt im Monat niemand ein, gibt es keinen gemeinsamen Beitrag (und
    // darum auch keine Summenzeile mit CHF 0.00).
    const summe = gemeinsamerBeitrag(personen, monat);
    if (summe) {
      liste += `\n    <p class="summenzeile"><span>Gemeinsamer Beitrag</span> <span class="betrag">${escapeHtml(betragFormatieren(summe))}</span></p>`;
    }
  }
  return seite({
    titel: 'Beiträge',
    nebeninfo: `Stand ${monatAnzeigen(monat)}`,
    inhalt: `${hauptknopf}\n${admin}\n${liste}`,
  });
}

// Reihenfolge der Felder für die Fehlerbox.
const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'betrag', ziel: 'feld-betrag', text: 'Beitrag pro Monat in CHF' },
  { name: 'abMonat', ziel: 'feld-abMonat', text: 'Gilt ab' },
];

// Gemeinsames Formular für «hinzufügen» und «bearbeiten».
// action:  Adresse, an die das Formular geht (schon escaped)
// abHilfe: Hilfetext unter «Gilt ab» (fester Text)
// geplant: Hinweis auf schon geplante Beiträge oder ''
function personFormular({ eingabe, fehler, heute, action, abHilfe, geplant = '' }) {
  const abHilfen = geplant ? 'hilfe-abMonat hilfe-geplant' : 'hilfe-abMonat';
  const geplantHtml = geplant
    ? `\n        <p class="hilfe" id="hilfe-geplant">${escapeHtml(geplant)}</p>`
    : '';
  return `${fehlerbox(FELDER, fehler)}    <form class="formular" method="post" action="${action}" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${PERSON_NAME_MAX}" autocomplete="off" value="${escapeHtml(textWert(eingabe.name))}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
      <div class="feld">
        <label for="feld-betrag">Beitrag pro Monat in CHF</label>
        <input type="text" id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="${escapeHtml(textWert(eingabe.betrag))}"${ariaAttribute('betrag', fehler, 'hilfe-betrag')}>
        <p class="hilfe" id="hilfe-betrag">z. B. 2'800.00. Bei ${escapeHtml(betragFormatieren({ rappen: 0, waehrung: WAEHRUNG }))} zahlt die Person in diesem Monat nichts ein.</p>${feldFehler('betrag', fehler)}
      </div>
      <div class="feld">
        <label for="feld-abMonat">Gilt ab</label>
        <select id="feld-abMonat" name="abMonat"${ariaAttribute('abMonat', fehler, abHilfen)}>${monatsOptionen(textWert(eingabe.abMonat), heute)}
        </select>
        <p class="hilfe" id="hilfe-abMonat">${abHilfe}</p>${geplantHtml}${feldFehler('abMonat', fehler)}
      </div>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="/beitraege">Abbrechen</a>
    </form>`;
}

// Formular «Person hinzufügen». Vorgabe für «Gilt ab»: der aktuelle Monat.
function seitePersonNeu({ eingabe, fehler = {}, heute }) {
  const inhalt = personFormular({
    eingabe: eingabe ?? { abMonat: heute },
    fehler,
    heute,
    action: '/beitraege',
    abHilfe: 'Vorher zählt die Person nicht.',
  });
  const hatFehler = Object.keys(fehler).length > 0;
  return seite({ titel: 'Person hinzufügen', fehler: hatFehler, inhalt });
}

// Vorgabe für «Gilt ab» beim Bearbeiten: der aktuelle Monat. Zählt die
// Person erst später, ihr erster Monat, damit ein reines Umbenennen ihren
// Start nicht nach vorne schiebt (gleich wie bei den Budgetposten).
function personAbMonat(person, heute) {
  const start = person.beitragsStaende[0].abMonat;
  return start > heute ? start : heute;
}

// Werte, mit denen «Person bearbeiten» beim ersten Aufruf gefüllt ist.
function bearbeitenEingabe(person, heute) {
  const abMonat = personAbMonat(person, heute);
  // Ab dem Vorgabe-Monat gilt immer ein Stand (siehe personAbMonat).
  return { name: person.name, betrag: betragFuerEingabe(beitragIn(person, abMonat)), abMonat };
}

// Hinweis auf Beiträge, die nach dem Vorgabe-Monat schon geplant sind.
// Er hängt an der gespeicherten Person und erscheint auch nach einem Fehler.
function geplantHinweis(person, heute) {
  const geplant = geplanteBeitraege(person, personAbMonat(person, heute));
  if (geplant.length === 0) return '';
  const teile = geplant
    .map((s) => `ab ${monatAnzeigen(s.abMonat)} ${betragFormatieren(s.betrag)}`)
    .join(' · ');
  const schluss =
    geplant.length === 1 ? 'Diese Änderung bleibt bestehen.' : 'Diese Änderungen bleiben bestehen.';
  return `Schon geplant: ${teile}. ${schluss}`;
}

// Formular «Person bearbeiten».
// person:  die gespeicherte Person (für Titel, Adresse und Vorgaben)
// eingabe: die Texte aus dem Formular; fehlt sie, die Werte der Person
function seitePersonBearbeiten({ person, eingabe, fehler = {}, heute }) {
  const inhalt = personFormular({
    eingabe: eingabe ?? bearbeitenEingabe(person, heute),
    fehler,
    heute,
    action: personAdresse(person),
    abHilfe: 'Frühere Monate behalten ihren bisherigen Beitrag.',
    geplant: geplantHinweis(person, heute),
  });
  const hatFehler = Object.keys(fehler).length > 0;
  return seite({ titel: person.name, nebeninfo: 'Person bearbeiten', fehler: hatFehler, inhalt });
}

module.exports = { seiteBeitraege, seitePersonNeu, seitePersonBearbeiten, personAbMonat };
