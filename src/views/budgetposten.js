// Seiten für Budgetposten: Liste, Formular «Neuer Budgetposten»,
// Formular «Budgetposten bearbeiten» und Bestätigung «Posten löschen?».
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { betragFormatieren } = require('../betrag');
const { MONATSNAMEN, monatAnzeigen } = require('../monat');
const {
  betragFuerEingabe,
  fehlerbox,
  feldFehler,
  ariaAttribute,
  textWert,
  monatsOptionen,
} = require('./formular');
const {
  geltenderSollStand,
  geplanteAenderungen,
  monatsanteil,
  istRestStand,
  istFestStand,
  NAME_MAX,
  ZYKLUS_REST,
} = require('../budgetposten');
const { naechsteUnbezahlteFaelligkeit, topfInMonat } = require('../toepfe');
const { fruehesterAenderungsMonat } = require('../toepfe-eingaben');

// Text für einen Soll-Stand, der den Rest bekommt (Spec 005). Klein im Satz
// («Ab Februar 2027: bekommt den Rest»), gross am Zeilenanfang.
const REST_TEXT = 'bekommt den Rest';
const REST_KNOPF = 'Bekommt den Rest';
const REST_HILFE =
  'Fränkli rechnet: Beiträge minus alle anderen Posten. Gedacht für Lebensmittel. ' +
  'Posten ohne monatliches Ansparen machen den Rest in ihrem Fälligkeitsmonat kleiner.';

// «Fester Betrag jeden Monat» (Spec 007): Schalter im Formular, Hilfetext
// und das kurze Wort in der Postenliste.
const FEST_KNOPF = 'Fester Betrag jeden Monat';
const FEST_HILFE =
  'Zum Beispiel ein Dauerauftrag. Dann kann «Wie geplant übernehmen» den Betrag vorschlagen.';
const FEST_TEXT = 'fest';

// Adresse eines Postens. Die ID wird für die Adresse kodiert und danach
// escaped, weil die Adresse in einem HTML-Attribut steht.
function postenAdresse(posten, zusatz = '') {
  return escapeHtml(`/budgetposten/${encodeURIComponent(posten.id)}${zusatz}`);
}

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
//   «CHF 150.00 monatlich, fest»
//   «bekommt den Rest»
// «fest» (Spec 007) steht am Ende, damit ein geplantes Ein- oder Ausschalten
// sichtbar ist.
function sollStandText(stand) {
  if (istRestStand(stand)) return REST_TEXT;
  const teile = [rechnungText(stand)];
  if (stand.zyklus !== 'monatlich') {
    teile.push(`fällig im ${MONATSNAMEN[stand.faelligkeitsmonat - 1]}`);
    teile.push(stand.ansparen ? 'monatlich ansparen' : 'ohne Ansparen');
  }
  if (istFestStand(stand)) teile.push(FEST_TEXT);
  return teile.join(', ');
}

// Teile der ersten Nebenzeile in der Postenliste: Rhythmus, Monatsanteil
// oder «ohne Ansparen», nächste Fälligkeit ab dem Monat. Bei monatlich nur
// der Rhythmus. Am Ende «fest», wenn der Stand einen festen Betrag hat
// (Spec 007): Diese Posten füllt «Wie geplant übernehmen» vor.
// Beispiele: ['Jährlich', 'CHF 20.00 pro Monat', 'fällig im März 2027', 'fest'],
// ['Monatlich', 'fest']
// Beim Restposten nur ['Bekommt den Rest'].
// toepfe: [{ topf, bewegungen }] aller Töpfe. Eine Fälligkeit, deren
// Rechnung im Topf schon bezahlt ist, zählt dann nicht (Spec 008, Teil 4c);
// ohne Töpfe gilt die Fälligkeit nach Kalender.
function rhythmusTeile(posten, stand, monat, toepfe = []) {
  if (istRestStand(stand)) return [REST_KNOPF];
  const teile = [rhythmus(stand.zyklus).knopf];
  if (stand.zyklus !== 'monatlich') {
    teile.push(
      stand.ansparen
        ? `${betragFormatieren(monatsanteil(stand.betrag, stand.zyklus))} pro Monat`
        : 'ohne Ansparen',
    );
    const faellig = naechsteUnbezahlteFaelligkeit(posten, toepfe, monat);
    if (faellig) teile.push(`fällig im ${monatAnzeigen(faellig)}`);
  }
  if (istFestStand(stand)) teile.push(FEST_TEXT);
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
// Ein Restposten hat keinen festen Betrag: rechts steht dann nichts.
// toepfe: [{ topf, bewegungen }] aller Töpfe. Gehört der Posten im
// gezeigten Monat zu einem Topf, steht darunter «Im Topf Auto» (Spec 008).
// Kein Link: Die ganze Zeile ist schon der Link zum Bearbeiten.
function postenZeile(posten, monat, toepfe = []) {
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
  const betragHtml = stand.betrag
    ? ` <span class="betrag">${escapeHtml(betragFormatieren(stand.betrag))}</span>`
    : '';
  // Erste Nebenzeile: jeder Teil bleibt ganz (CSS: kein Umbruch darin),
  // umgebrochen wird nur an den Trennpunkten.
  const teile = rhythmusTeile(posten, stand, ab, toepfe)
    .map((text) => `<span class="neben-teil">${escapeHtml(text)}</span>`)
    .join(' · ');
  const nebenzeilen = [];
  const topf = topfInMonat(toepfe.map((e) => e.topf), posten.id, ab);
  if (topf) nebenzeilen.push(`Im Topf ${topf.name}`);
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
          <span class="posten-kopf"><a class="posten-name posten-link" href="${postenAdresse(posten, '/bearbeiten')}">${escapeHtml(posten.name)}</a>${betragHtml}</span>${neben}
        </span>
      </li>`;
}

// Liste aller Posten. posten ist schon alphabetisch sortiert (Speicher).
// toepfe: [{ topf, bewegungen }] aller Töpfe (für «Im Topf …» und die
// Fälligkeit)
function seitePostenliste({ posten, monat, toepfe = [] }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`;
  // Zurückhaltender Weg zur Seite «Beiträge» (Spec 005: kein Eintrag in der
  // Navigation). Nur «Beiträge» ist Link.
  const beitraege = `    <p class="nebentext nebentext-link">Wer wie viel einzahlt: <a class="link-neben" href="/beitraege">Beiträge<span aria-hidden="true">›</span></a></p>`;
  const liste = posten.length
    ? `    <ul class="postenliste">
${posten.map((p) => postenZeile(p, monat, toepfe)).join('\n')}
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
  // Ohne gültige Wahl ist «Monatlich» gewählt (wie bisher).
  const gueltig = eingabe.zyklus === ZYKLUS_REST || RHYTHMEN.some((r) => r.wert === eingabe.zyklus);
  const zyklus = gueltig ? eingabe.zyklus : 'monatlich';
  const abMonat = textWert(eingabe.abMonat);
  const radio = (wert, knopf, hilfe = null) =>
    `\n        <label class="auswahl"><input type="radio" name="zyklus" id="zyklus-${wert}" value="${wert}"${
      zyklus === wert ? ' checked' : ''
    }${ariaAttribute('zyklus', fehler, hilfe)}> ${knopf}</label>`;
  // Fünfte Wahl (Spec 005) mit Hilfetext, der nur an diesem Knopf hängt.
  // Die Meldung am Feld folgt direkt danach (Ende des Fieldsets).
  const radios =
    RHYTHMEN.map((r) => radio(r.wert, r.knopf)).join('') +
    radio(ZYKLUS_REST, REST_KNOPF, 'hilfe-rest') +
    `\n        <p class="hilfe hilfe-auswahl" id="hilfe-rest">${REST_HILFE}</p>`;
  // Bei «Bekommt den Rest» springt der Link der Fehlerbox zu diesem Knopf.
  const felder = FELDER.map((f) =>
    f.name === 'zyklus' && zyklus === ZYKLUS_REST ? { ...f, ziel: `zyklus-${ZYKLUS_REST}` } : f,
  );
  const ansparen = eingabe.ansparen === 'ja' ? ' checked' : '';
  const fest = eingabe.fest === 'ja' ? ' checked' : '';
  const abHilfen = geplant ? 'hilfe-abMonat hilfe-geplant' : 'hilfe-abMonat';
  const geplantHtml = geplant
    ? `\n        <p class="hilfe" id="hilfe-geplant">${escapeHtml(geplant)}</p>`
    : '';

  return `${fehlerbox(felder, fehler)}    <form class="formular" method="post" action="${action}" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${NAME_MAX}" autocomplete="off" value="${escapeHtml(textWert(eingabe.name))}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
      <fieldset class="feld">
        <legend>Wie oft?</legend>${radios}${feldFehler('zyklus', fehler)}
      </fieldset>
      <div class="feld feld-betrag">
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
      <div class="feld feld-fester-betrag">
        <label class="auswahl"><input type="checkbox" name="fest" id="feld-fest" value="ja"${fest} aria-describedby="hilfe-fest"> ${FEST_KNOPF}</label>
        <p class="hilfe" id="hilfe-fest">${escapeHtml(FEST_HILFE)}</p>
      </div>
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
  // Ein Restposten hat keinen Betrag; gewählt ist «Bekommt den Rest».
  return {
    name: posten.name,
    betrag: stand.betrag ? betragFuerEingabe(stand.betrag) : '',
    zyklus: istRestStand(stand) ? ZYKLUS_REST : stand.zyklus,
    faelligkeitsmonat: stand.faelligkeitsmonat ? String(stand.faelligkeitsmonat) : '',
    // Bei monatlich (ansparen ist null) an, damit das Umstellen auf einen
    // anderen Rhythmus «ansparen» vorschlägt.
    ansparen: stand.ansparen === false ? '' : 'ja',
    fest: istFestStand(stand) ? 'ja' : '',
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

// Grund und Weg bei einer Löschsperre, als Absätze und Hauptknopf.
//   'schulden':   offene Schulden des Topfs (Spec 006b)
//   'rechnungen': für den Posten ist im Topf «Rechnung bezahlt» erfasst
//                 (Spec 008, Kriterium 11). Der Knopf zeigt den ganzen
//                 Verlauf, damit auch ältere Rechnungen zu sehen sind.
//   'luecke':     der Topf hätte danach einen Monat ohne Posten. Die
//                 Topf-Seite zeigt, welche Posten ab wann dazugehören.
//                 Liegt diese Lücke ab heute, führt der Knopf direkt zum
//                 Formular «Posten hinzufügen oder herausnehmen».
// heute: aktueller Monat
function sperreText(posten, topf, folgen, sperre, heute) {
  if (sperre === 'schulden') {
    return `    <p>Zuerst die offenen Schulden zurückzahlen oder löschen.</p>
    <a class="knopf knopf-haupt" href="/toepfe/schulden">Interne Schulden ansehen</a>`;
  }
  const name = escapeHtml(posten.name);
  const topfName = escapeHtml(topf.name);
  const id = encodeURIComponent(topf.id);
  let saetze;
  let ziel = escapeHtml(`/toepfe/${id}`);
  if (sperre === 'rechnungen') {
    const eine = folgen.rechnungen === 1;
    saetze = eine
      ? `    <p>Im Topf «${topfName}» ist eine bezahlte Rechnung für ${name} erfasst.</p>
    <p>Zuerst diese Rechnung im Verlauf des Topfs löschen.</p>`
      : `    <p>Im Topf «${topfName}» sind ${folgen.rechnungen} bezahlte Rechnungen für ${name} erfasst.</p>
    <p>Zuerst diese Rechnungen im Verlauf des Topfs löschen.</p>`;
    ziel = escapeHtml(`/toepfe/${id}?verlauf=alle`);
  } else {
    const monat = monatAnzeigen(folgen.luecke);
    const ohne = `    <p>Ohne ${name} hätte der Topf «${topfName}» im ${monat} keinen Posten.</p>`;
    // Ab heute (oder ab dem Start) lässt sich das im Formular «Posten
    // hinzufügen oder herausnehmen» beheben (Spec 008, Teil 5b). Frühere
    // Monate nicht mehr: dann keine Anleitung, die sich nicht befolgen
    // lässt (Bild-Review Teil 5b).
    if (folgen.luecke >= fruehesterAenderungsMonat(topf, heute)) {
      return `${ohne}
    <p>Zuerst einen anderen Posten ab ${monat} zum Topf «${topfName}» nehmen.</p>
    <a class="knopf knopf-haupt" href="${escapeHtml(`/toepfe/${id}/posten`)}">Posten im Topf ${topfName} ändern</a>`;
    }
    saetze = `${ohne}
    <p>Der ${monat} ist vorbei, dort lässt sich der Topf nicht mehr ändern. Darum bleibt ${name}.</p>`;
  }
  return `${saetze}
    <a class="knopf knopf-haupt" href="${ziel}">Topf ${topfName} ansehen</a>`;
}

// Bestätigung vor dem Löschen. Gelöscht wird nur mit POST; ein Link allein
// löscht nie etwas.
// toepfe: die Töpfe des Postens als [{ topf, folgen }] (folgen:
//       postenLoeschFolgen in src/toepfe.js), leer ohne Topf. Nacheinander
//       können es mehrere sein (Spec 008). Hat ein Topf keine anderen
//       Posten, wird er mitgelöscht (Spec 006), sonst bleibt er (Spec 008).
//       Die Seite nennt das je Topf in einem eigenen Absatz.
// sperre: null oder { art, topf, folgen }: warum nicht gelöscht werden
//       kann und welcher Topf sperrt (siehe postenZumLoeschen in
//       src/app.js). art: 'schulden' (Spec 006b), 'rechnungen' oder
//       'luecke' (Spec 008). Dann gibt es keinen Löschknopf, nur den Grund
//       und den Weg dorthin, wo man ihn behebt.
function seitePostenLoeschen({ posten, toepfe = [], sperre = null, heute }) {
  if (sperre) {
    const inhalt = `    <p>«${escapeHtml(posten.name)}» lässt sich noch nicht löschen.</p>
${sperreText(posten, sperre.topf, sperre.folgen, sperre.art, heute)}
    <a class="link-zurueck" href="${postenAdresse(posten, '/bearbeiten')}">Zurück zum Posten</a>`;
    return seite({ titel: 'Posten löschen?', aktiv: 'budgetposten', inhalt });
  }
  const topfSaetze = toepfe
    .map(({ topf, folgen }) =>
      folgen.topfBleibt
        ? `\n    <p>Der Topf «${escapeHtml(topf.name)}» bleibt mit seinem Stand und seinen Bewegungen. ` +
          `Sein Soll ist danach ohne ${escapeHtml(posten.name)}, auch in früheren Monaten.</p>`
        : `\n    <p>Auch der Topf «${escapeHtml(topf.name)}» und alle seine Bewegungen werden gelöscht.</p>`,
    )
    .join('');
  const inhalt = `    <p>«${escapeHtml(posten.name)}» wird gelöscht, zusammen mit allen eingetragenen Ausgaben. Das lässt sich nicht rückgängig machen.</p>${topfSaetze}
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
