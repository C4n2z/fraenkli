// Seiten für Personen und Beiträge (Spec 005): Liste «Beiträge».
// Die Formulare «Person hinzufügen» und «Person bearbeiten» folgen in
// Teil 1c.
//
// Alles, was von aussen kommt (Namen), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe } = require('./budgetposten');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { beitragIn, gemeinsamerBeitrag, geplanteBeitraege } = require('../beitraege');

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

module.exports = { seiteBeitraege };
