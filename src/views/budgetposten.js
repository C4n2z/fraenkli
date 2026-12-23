// Seiten für Budgetposten: Liste, Formular «Neuer Budgetposten»,
// Formular «Budgetposten bearbeiten» und Bestätigung «Posten löschen?».
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { betragFormatieren } = require('../betrag');
const { MONATSNAMEN, monatAnzeigen, monatVerschieben, istGueltigerMonat } = require('../monat');
const {
  geltenderSollStand,
  geplanteAenderungen,
  monatsanteil,
  naechsteFaelligkeit,
  NAME_MAX,
} = require('../budgetposten');

// Adresse eines Postens. Die ID wird für die Adresse kodiert und danach
// escaped, weil die Adresse in einem HTML-Attribut steht.
function postenAdresse(posten, zusatz = '') {
  return escapeHtml(`/budgetposten/${encodeURIComponent(posten.id)}${zusatz}`);
}

// Betrag für ein Eingabefeld: wie die Anzeige, aber ohne Währung
// ({ rappen: 150000 } → "1'500.00"). Die Währung steht in der Beschriftung.
function betragFuerEingabe(betrag) {
  return betragFormatieren(betrag).slice(betrag.waehrung.length + 1);
}

// Wie weit «Gilt ab» zurück und voraus wählbar ist, in Monaten.
const MONATE_ZURUECK = 12;
const MONATE_VORAUS = 24;

// Die Rhythmen in der Reihenfolge des Formulars (Spec 004).
// knopf: Text am Radioknopf und am Anfang einer Zeile
// text:  im Satz, klein geschrieben («CHF 240.00 jährlich»)
const RHYTHMEN = [
  { wert: 'monatlich', knopf: 'Monatlich', text: 'monatlich' },
  { wert: 'quartal', knopf: 'Alle 3 Monate', text: 'alle 3 Monate' },
  { wert: 'halbjahr', knopf: 'Alle 6 Monate', text: 'alle 6 Monate' },
  { wert: 'jaehrlich', knopf: 'Jährlich', text: 'jährlich' },
];

function rhythmus(zyklus) {
  const gefunden = RHYTHMEN.find((r) => r.wert === zyklus);
  if (!gefunden) throw new RangeError('Unbekannter Rhythmus');
  return gefunden;
}

// Rechnungsbetrag mit Rhythmus im Satz: «CHF 240.00 jährlich».
// Gebraucht in der Postenliste, der Monatsansicht und auf der Ist-Seite.
function rechnungText(stand) {
  return `${betragFormatieren(stand.betrag)} ${rhythmus(stand.zyklus).text}`;
}

// Ein ganzer Soll-Stand als Satzteil, für «Ab April 2027: …» in der Liste
// und «Schon geplant: …» im Formular. Beispiele:
//   «CHF 20.00 monatlich»
//   «CHF 240.00 jährlich, fällig im März, monatlich ansparen»
//   «CHF 1'200.00 jährlich, fällig im März, ohne Ansparen»
function sollStandText(stand) {
  const teile = [rechnungText(stand)];
  if (stand.zyklus !== 'monatlich') {
    teile.push(`fällig im ${MONATSNAMEN[stand.faelligkeitsmonat - 1]}`);
    teile.push(stand.ansparen ? 'monatlich ansparen' : 'ohne Ansparen');
  }
  return teile.join(', ');
}

// Teile der ersten Nebenzeile in der Postenliste: Rhythmus, Monatsanteil
// oder «ohne Ansparen», nächste Fälligkeit ab dem Monat. Bei monatlich nur
// der Rhythmus.
// Beispiel: ['Jährlich', 'CHF 20.00 pro Monat', 'fällig im März 2027']
function rhythmusTeile(posten, stand, monat) {
  const teile = [rhythmus(stand.zyklus).knopf];
  if (stand.zyklus === 'monatlich') return teile;
  teile.push(
    stand.ansparen
      ? `${betragFormatieren(monatsanteil(stand.betrag, stand.zyklus))} pro Monat`
      : 'ohne Ansparen',
  );
  const faellig = naechsteFaelligkeit(posten, monat);
  if (faellig) teile.push(`fällig im ${monatAnzeigen(faellig)}`);
  return teile;
}

// Erstes Zeichen des Namens als Kreis-Buchstabe. Array.from, damit auch ein
// Emoji oder ein Umlaut ganz bleibt.
function anfangsbuchstabe(name) {
  return (Array.from(name)[0] ?? '').toLocaleUpperCase('de-CH');
}

// Eine Zeile der Postenliste.
// monat: aktueller Monat ('JJJJ-MM'). Gilt der Posten noch nicht, zeigen wir
// sein erstes Soll und «Startet im …».
function postenZeile(posten, monat) {
  let stand = geltenderSollStand(posten, monat);
  let geplant = geplanteAenderungen(posten, monat);
  let start = null;
  let ab = monat;

  if (stand === null) {
    stand = geplant[0];
    ab = stand.abMonat;
    start = `Startet im ${monatAnzeigen(stand.abMonat)}`;
    geplant = geplant.slice(1);
  }
  const { betrag } = stand;
  // Erste Nebenzeile: jeder Teil bleibt ganz (CSS: kein Umbruch darin),
  // umgebrochen wird nur an den Trennpunkten.
  const teile = rhythmusTeile(posten, stand, ab)
    .map((text) => `<span class="neben-teil">${escapeHtml(text)}</span>`)
    .join(' · ');
  const nebenzeilen = [];
  if (start) nebenzeilen.push(start);
  for (const s of geplant) {
    nebenzeilen.push(`Ab ${monatAnzeigen(s.abMonat)}: ${sollStandText(s)}`);
  }

  const neben =
    `\n          <span class="posten-neben">${teile}</span>` +
    nebenzeilen
      .map((text) => `\n          <span class="posten-neben">${escapeHtml(text)}</span>`)
      .join('');
  return `      <li class="posten">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(posten.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><a class="posten-name posten-link" href="${postenAdresse(posten, '/bearbeiten')}">${escapeHtml(posten.name)}</a> <span class="betrag">${escapeHtml(betragFormatieren(betrag))}</span></span>${neben}
        </span>
      </li>`;
}

// Liste aller Posten. posten ist schon alphabetisch sortiert (Speicher).
function seitePostenliste({ posten, monat }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`;
  // Zurückhaltender Weg zur Seite «Beiträge» (Spec 005: kein Eintrag in der
  // Navigation). Nur «Beiträge» ist Link.
  const beitraege = `    <p class="nebentext nebentext-link">Wer wie viel einzahlt: <a class="link-neben" href="/beitraege">Beiträge<span aria-hidden="true"> ›</span></a></p>`;
  const liste = posten.length
    ? `    <ul class="postenliste">
${posten.map((p) => postenZeile(p, monat)).join('\n')}
    </ul>`
    : `    <p class="nebentext">Noch keine Budgetposten. Lege mit dem Knopf oben den ersten an, zum Beispiel für die Miete.</p>`;

  return seite({
    titel: 'Budgetposten',
    nebeninfo: posten.length ? `${posten.length} Posten` : '',
    aktiv: 'budgetposten',
    inhalt: `${hauptknopf}\n${beitraege}\n${liste}`,
  });
}

// Reihenfolge der Felder, für die Fehlerbox oben. ziel ist die id des
// Elements, zu dem der Link in der Fehlerbox springt.
const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'zyklus', ziel: 'zyklus-monatlich', text: 'Wie oft?' },
  { name: 'betrag', ziel: 'feld-betrag', text: 'Betrag in CHF' },
  { name: 'faelligkeitsmonat', ziel: 'feld-faelligkeitsmonat', text: 'Fällig im' },
  { name: 'abMonat', ziel: 'feld-abMonat', text: 'Gilt ab' },
];

function fehlerbox(fehler) {
  const mitFehler = FELDER.filter((f) => fehler[f.name]);
  if (mitFehler.length === 0) return '';
  const links = mitFehler
    .map((f) => `        <li><a href="#${f.ziel}">${escapeHtml(f.text)}: ${escapeHtml(fehler[f.name])}</a></li>`)
    .join('\n');
  return `    <div class="fehlerbox">
      <p>Bitte die markierten Felder prüfen.</p>
      <ul>
${links}
      </ul>
    </div>\n`;
}

// Meldung direkt am Feld, mit id für aria-describedby.
function feldFehler(feld, fehler) {
  return fehler[feld] ? `\n      <p class="feld-fehler" id="fehler-${feld}">${escapeHtml(fehler[feld])}</p>` : '';
}

// aria-invalid und aria-describedby für ein Feld. hilfe: id eines Hilfetexts.
function ariaAttribute(feld, fehler, hilfe = null) {
  const ids = [fehler[feld] ? `fehler-${feld}` : null, hilfe].filter(Boolean);
  const invalid = fehler[feld] ? ' aria-invalid="true"' : '';
  const beschrieben = ids.length ? ` aria-describedby="${ids.join(' ')}"` : '';
  return `${invalid}${beschrieben}`;
}

function textWert(wert) {
  return typeof wert === 'string' ? wert : '';
}

// Auswahl für «Gilt ab»: 12 Monate zurück bis 24 voraus. Ein gültiger,
// mitgeschickter Monat ausserhalb dieses Bereichs kommt zusätzlich dazu,
// damit die Eingabe erhalten bleibt.
function monatsOptionen(gewaehlt, heute) {
  const monate = [];
  for (let i = -MONATE_ZURUECK; i <= MONATE_VORAUS; i += 1) monate.push(monatVerschieben(heute, i));
  const gueltig = istGueltigerMonat(gewaehlt);
  if (gueltig && !monate.includes(gewaehlt)) {
    monate.push(gewaehlt);
    monate.sort();
  }
  const leer = gueltig ? '' : '\n        <option value="" selected>Bitte wählen</option>';
  return (
    leer +
    monate
      .map((m) => `\n        <option value="${m}"${m === gewaehlt ? ' selected' : ''}>${monatAnzeigen(m)}</option>`)
      .join('')
  );
}

function faelligOptionen(gewaehlt) {
  const leer = `\n        <option value=""${gewaehlt ? '' : ' selected'}>Bitte wählen</option>`;
  return (
    leer +
    MONATSNAMEN.map((name, i) => {
      const wert = String(i + 1);
      return `\n        <option value="${wert}"${wert === gewaehlt ? ' selected' : ''}>${name}</option>`;
    }).join('')
  );
}

// Gemeinsames Formular für «neu» und «bearbeiten».
// eingabe: die Texte im Formular
// fehler:  { feldname: 'Meldung' }
// heute:   aktueller Monat ('JJJJ-MM'), Mitte der Auswahl «Gilt ab»
// action:  Adresse, an die das Formular geht (schon escaped)
// abText, abHilfe: Beschriftung und Hilfetext für «Gilt ab» (feste Texte)
// geplant: Hinweis auf schon geplante Soll-Änderungen oder ''
function postenFormular({ eingabe, fehler, heute, action, abText, abHilfe, geplant = '' }) {
  // Ohne gültigen Rhythmus ist «Monatlich» gewählt (wie bisher).
  const zyklus = RHYTHMEN.some((r) => r.wert === eingabe.zyklus) ? eingabe.zyklus : 'monatlich';
  const abMonat = textWert(eingabe.abMonat);
  const radios = RHYTHMEN.map(
    (r) =>
      `\n        <label class="auswahl"><input type="radio" name="zyklus" id="zyklus-${r.wert}" value="${r.wert}"${
        zyklus === r.wert ? ' checked' : ''
      }${ariaAttribute('zyklus', fehler)}> ${r.knopf}</label>`,
  ).join('');
  const ansparen = eingabe.ansparen === 'ja' ? ' checked' : '';
  const abHilfen = geplant ? 'hilfe-abMonat hilfe-geplant' : 'hilfe-abMonat';
  const geplantHtml = geplant
    ? `\n        <p class="hilfe" id="hilfe-geplant">${escapeHtml(geplant)}</p>`
    : '';

  return `${fehlerbox(fehler)}    <form class="formular" method="post" action="${action}" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${NAME_MAX}" autocomplete="off" value="${escapeHtml(textWert(eingabe.name))}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
      <fieldset class="feld">
        <legend>Wie oft?</legend>${radios}${feldFehler('zyklus', fehler)}
      </fieldset>
      <div class="feld">
        <label for="feld-betrag">Betrag in CHF</label>
        <input type="text" id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="${escapeHtml(textWert(eingabe.betrag))}"${ariaAttribute('betrag', fehler, 'hilfe-betrag')}>
        <p class="hilfe" id="hilfe-betrag">Bei monatlich: Betrag pro Monat. Sonst: Betrag pro Rechnung, z. B. 1'250.50.</p>${feldFehler('betrag', fehler)}
      </div>
      <fieldset class="feld feld-rhythmus">
        <legend>Nur wenn die Rechnung nicht jeden Monat kommt</legend>
        <div class="feld">
          <label for="feld-faelligkeitsmonat">Fällig im</label>
          <select id="feld-faelligkeitsmonat" name="faelligkeitsmonat"${ariaAttribute('faelligkeitsmonat', fehler)}>${faelligOptionen(textWert(eingabe.faelligkeitsmonat))}
          </select>${feldFehler('faelligkeitsmonat', fehler)}
        </div>
        <div class="feld">
          <label class="auswahl"><input type="checkbox" name="ansparen" id="feld-ansparen" value="ja"${ansparen} aria-describedby="hilfe-ansparen"> Monatlich ansparen</label>
          <p class="hilfe" id="hilfe-ansparen">Fränkli verteilt den Betrag auf die Monate. Passend zu einem Dauerauftrag in einen Space.</p>
        </div>
      </fieldset>
      <div class="feld">
        <label for="feld-abMonat">${abText}</label>
        <select id="feld-abMonat" name="abMonat"${ariaAttribute('abMonat', fehler, abHilfen)}>${monatsOptionen(abMonat, heute)}
        </select>
        <p class="hilfe" id="hilfe-abMonat">${abHilfe}</p>${geplantHtml}${feldFehler('abMonat', fehler)}
      </div>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="/budgetposten">Abbrechen</a>
    </form>`;
}

// Formular «Neuer Budgetposten».
// eingabe: die Texte aus dem Formular (beim ersten Aufruf leer)
// fehler:  { feldname: 'Meldung' }
// heute:   aktueller Monat ('JJJJ-MM'), Vorgabe für «Gilt ab»
// Beim ersten Aufruf (ohne eingabe) ist «Monatlich ansparen» an (Entscheid
// von Can). Nach einem Fehler bleibt der Schalter, wie er geschickt wurde:
// Ein ausgeschalteter Schalter wird vom Browser gar nicht mitgeschickt.
function seiteNeuerPosten({ eingabe, fehler = {}, heute }) {
  const inhalt = postenFormular({
    eingabe: eingabe ?? { abMonat: heute, ansparen: 'ja' },
    fehler,
    heute,
    action: '/budgetposten',
    abText: 'Gilt ab',
    abHilfe: 'Vorher erscheint der Posten nicht.',
  });
  const hatFehler = Object.keys(fehler).length > 0;
  return seite({ titel: 'Neuer Budgetposten', aktiv: 'budgetposten', fehler: hatFehler, inhalt });
}

// Vorgabe für «Gilt ab» beim Bearbeiten: der aktuelle Monat. Startet
// der Posten erst später, sein erster Monat. Sonst würde schon ein reines
// Umbenennen den Start des Postens nach vorne schieben.
function bearbeitenAbMonat(posten, heute) {
  const start = posten.sollStaende[0].abMonat;
  return start > heute ? start : heute;
}

// Werte, mit denen das Formular «bearbeiten» beim ersten Aufruf gefüllt ist.
function bearbeitenEingabe(posten, heute) {
  const abMonat = bearbeitenAbMonat(posten, heute);
  // Ab dem Vorgabe-Monat gilt immer ein Soll-Stand (siehe bearbeitenAbMonat).
  const stand = geltenderSollStand(posten, abMonat);
  return {
    name: posten.name,
    betrag: betragFuerEingabe(stand.betrag),
    zyklus: stand.zyklus,
    faelligkeitsmonat: stand.faelligkeitsmonat ? String(stand.faelligkeitsmonat) : '',
    // Bei monatlich (ansparen ist null) an, damit das Umstellen auf einen
    // anderen Rhythmus «ansparen» vorschlägt.
    ansparen: stand.ansparen === false ? '' : 'ja',
    abMonat,
  };
}

// Hinweis auf Soll-Änderungen, die nach dem Vorgabe-Monat schon geplant sind.
// Er hängt am gespeicherten Posten, nicht an der Eingabe, und erscheint
// deshalb auch nach einem Fehler.
function geplantHinweis(posten, heute) {
  const abMonat = bearbeitenAbMonat(posten, heute);
  const geplant = geplanteAenderungen(posten, abMonat);
  if (geplant.length === 0) return '';
  const teile = geplant
    .map((stand) => `ab ${monatAnzeigen(stand.abMonat)} ${sollStandText(stand)}`)
    .join(' · ');
  const schluss =
    geplant.length === 1 ? 'Diese Änderung bleibt bestehen.' : 'Diese Änderungen bleiben bestehen.';
  return `Schon geplant: ${teile}. ${schluss}`;
}

// Formular «Budgetposten bearbeiten».
// posten:  der gespeicherte Posten (für Titel, Adressen und Vorgaben)
// eingabe: die Texte aus dem Formular; fehlt sie, die Werte des Postens
function seitePostenBearbeiten({ posten, eingabe, fehler = {}, heute }) {
  const formular = postenFormular({
    eingabe: eingabe ?? bearbeitenEingabe(posten, heute),
    fehler,
    heute,
    action: postenAdresse(posten),
    abText: 'Gilt ab',
    abHilfe: 'Frühere Monate behalten ihre bisherigen Werte.',
    geplant: geplantHinweis(posten, heute),
  });
  const loeschen = `    <p class="trenner"><a class="link-loeschen" href="${postenAdresse(posten, '/loeschen')}">Posten löschen</a></p>`;
  const hatFehler = Object.keys(fehler).length > 0;
  return seite({
    titel: posten.name,
    nebeninfo: 'Budgetposten bearbeiten',
    aktiv: 'budgetposten',
    fehler: hatFehler,
    inhalt: `${formular}\n${loeschen}`,
  });
}

// Bestätigung vor dem Löschen. Gelöscht wird nur mit POST; ein Link allein
// löscht nie etwas.
function seitePostenLoeschen({ posten }) {
  const inhalt = `    <p>«${escapeHtml(posten.name)}» wird gelöscht, zusammen mit allen eingetragenen Ausgaben. Das lässt sich nicht rückgängig machen.</p>
    <form method="post" action="${postenAdresse(posten, '/loeschen')}">
      <button class="knopf knopf-loeschen" type="submit">Ja, Posten löschen</button>
    </form>
    <a class="link-zurueck" href="${postenAdresse(posten, '/bearbeiten')}">Abbrechen</a>`;
  return seite({ titel: 'Posten löschen?', aktiv: 'budgetposten', inhalt });
}

module.exports = {
  seitePostenliste,
  seiteNeuerPosten,
  seitePostenBearbeiten,
  seitePostenLoeschen,
  sollStandText,
  rechnungText,
  rhythmusTeile,
  anfangsbuchstabe,
  betragFuerEingabe,
  bearbeitenAbMonat,
};
