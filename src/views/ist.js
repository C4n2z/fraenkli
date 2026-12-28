// Seite «Ausgaben eintragen»: ein Formular mit einem Feld pro Posten des
// Monats (Spec 002, «Ist eintragen»).
//
// Aufbau: kompakte Feldzeilen (Name links, Feld rechts, darunter das Soll),
// am Ende eine Leiste mit «Speichern», die beim Scrollen über der Navigation
// stehen bleibt (position: sticky in public/style.css).
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { betragFuerEingabe, rechnungText } = require('./budgetposten');
const { istFeldname, hatFesteBetraege } = require('../ist');
const { topfTexte, teile } = require('./toepfe');

// Beschriftung einer Zeile: der Postenname, bei einer Topf-Zeile (Spec 008)
// der Topfname mit der Zahl der Posten, z. B. «Auto (4 Posten)». Gleich im
// Label und in der Fehlerbox.
function feldName(zeile) {
  if (zeile.art === 'topf') return `${zeile.name} (${zeile.teile.length} Posten)`;
  return zeile.name;
}

// id des Eingabefelds einer Zeile. Auch das Ziel der Sprunglinks aus der
// Monatsansicht und aus der Fehlerbox.
function istFeldId(schluessel) {
  return `feld-ist-${schluessel}`;
}

// Adresse der Seite. Mit schluessel (Posten-ID oder «topf-» und Topf-ID):
// springt direkt zum Feld dieser Zeile.
function istAdresse(monat, schluessel = null) {
  const anker = schluessel ? `#${encodeURIComponent(istFeldId(schluessel))}` : '';
  return escapeHtml(`/monat/${monat}/ist${anker}`);
}

function fehlerbox(zeilen, fehler) {
  const mitFehler = zeilen.filter((z) => fehler[z.schluessel]);
  if (mitFehler.length === 0) return '';
  const links = mitFehler
    .map(
      (z) =>
        `        <li><a href="#${escapeHtml(istFeldId(z.schluessel))}">${escapeHtml(feldName(z))}: ${escapeHtml(fehler[z.schluessel])}</a></li>`,
    )
    .join('\n');
  return `    <div class="fehlerbox">
      <p>Bitte die markierten Felder prüfen.</p>
      <ul>
${links}
      </ul>
    </div>\n`;
}

// Text im Feld: ein Vorschlag «wie geplant» (Spec 007), sonst was
// eingegeben wurde, sonst das gespeicherte Ist ohne Währung («645.00»),
// sonst leer. Vorschläge gibt es nur für leere Felder.
function feldWert(zeile, eingabe, vorschlaege) {
  const id = zeile.schluessel;
  if (vorschlaege.has(id)) return betragFuerEingabe(vorschlaege.get(id));
  if (Object.hasOwn(eingabe, id)) return eingabe[id];
  return zeile.ist ? betragFuerEingabe(zeile.ist) : '';
}

// Marke unter einem vorgefüllten Feld (Spec 007, Leitsatz 12): Kreis mit
// «=», Farbe und Wort. Der Kreis wird nicht vorgelesen.
function markeZeile(markeId) {
  return `\n        <p class="hilfe zustand-zeile wie-geplant-marke" id="${markeId}"><span class="zustand-kreis zustand-klein zustand-bezahlt" aria-hidden="true">=</span><span>wie geplant · noch nicht gespeichert</span></p>`;
}

// Hinweis oben nach «Wie geplant übernehmen». Ruhig (Leitsatz 10), als
// role="status", damit Vorleseprogramme ihn ansagen.
function vorschlagHinweis(vorschlag) {
  if (!vorschlag) return '';
  let text;
  let link = '';
  const anzahl = vorschlag.vorschlaege.size;
  if (vorschlag.festAnzahl === 0 && vorschlag.teilweiseFest > 0) {
    // Nur in Töpfen sind einzelne Posten fest (Spec 008): Ein Topf wird
    // nur vorgefüllt, wenn alle seine Posten fest sind.
    text = 'Nichts eingesetzt. Ein Topf wird nur vorgefüllt, wenn alle seine Posten einen festen Betrag haben.';
  } else if (vorschlag.festAnzahl === 0) {
    text = 'Noch kein Posten hat einen festen Betrag. Das stellst du beim Posten ein.';
    link = `\n      <a class="link-neben" href="/budgetposten">Zu den Budgetposten<span aria-hidden="true">›</span></a>`;
  } else if (anzahl === 0) {
    text = 'Alle Posten mit festem Betrag sind schon ausgefüllt.';
  } else {
    const betraege = anzahl === 1 ? '1 Betrag' : `${anzahl} Beträge`;
    text = `${betraege} wie geplant eingesetzt. Noch nicht gespeichert: bitte prüfen und speichern.`;
  }
  return `    <div class="hinweis-karte" role="status">
      <p><span class="hinweis-symbol" aria-hidden="true">ℹ</span><span>${escapeHtml(text)}</span></p>${link}
    </div>\n`;
}

// Nebenaktion «Wie geplant übernehmen» (Spec 007): nur wenn ein Posten im
// Monat einen festen Betrag hat. Schickt das Formular mit aktion=vorschlag,
// damit getippte Werte bleiben.
function vorschlagKnopf(zeilen) {
  if (!hatFesteBetraege(zeilen)) return '';
  return `      <div class="wie-geplant">
        <button class="knopf knopf-neben" type="submit" name="aktion" value="vorschlag" aria-describedby="wie-geplant-hilfe">Wie geplant übernehmen</button>
        <p class="nebentext" id="wie-geplant-hilfe">Feste Beträge in leere Felder einsetzen. Gespeichert wird erst mit «Speichern».</p>
      </div>\n`;
}

// Hilfetext unter dem Feld. Bei «monatlich ansparen» mit dem Rechnungsbetrag
// (Spec 004): «Geplant: CHF 20.00 (Anteil von CHF 240.00 jährlich)». Beide
// Teile bleiben ganz, damit «CHF» nie von der Zahl getrennt wird.
// Restposten (Spec 005): «Geplant: CHF 2'895.00 (Rest)», ohne Beiträge
// «Geplant: noch kein Rest berechnet».
function geplantText(zeile) {
  if (zeile.rest) {
    return escapeHtml(
      zeile.soll ? `Geplant: ${betragFormatieren(zeile.soll)} (Rest)` : 'Geplant: noch kein Rest berechnet',
    );
  }
  const geplant = `Geplant: ${betragFormatieren(zeile.soll)}`;
  // Topf-Zeile (Spec 008): das Soll des Topfs, ohne «Anteil von …».
  if (zeile.art === 'topf') return escapeHtml(geplant);
  if (zeile.stand.zyklus === 'monatlich' || !zeile.stand.ansparen) return escapeHtml(geplant);
  const anteil = `(Anteil von ${rechnungText(zeile.stand)})`;
  return `<span class="neben-teil">${escapeHtml(geplant)}</span> <span class="neben-teil">${escapeHtml(anteil)}</span>`;
}

// Topf-Zeile unter dem Hilfetext (Spec 006), nur bei Posten mit laufendem
// Topf: «Im Topf: CHF 60.00 · Bis März 2027 fehlen CHF 160.00», gleiche
// Texte wie in der Monatsansicht. Bewusst ohne Link (würde eingetippte Werte
// verwerfen) und ohne Minus-Hinweis (steht in der Monatsansicht). Der Stand
// zählt das gespeicherte Ist, nicht das gerade eingetippte.
function topfZeile(zeile, topfId) {
  if (!zeile.topf) return '';
  return `\n        <p class="hilfe" id="${topfId}">${teile(topfTexte(zeile.topf.zusammenfassung))}</p>`;
}

function feldZeile(zeile, { eingabe, fehler, vorschlaege, markiert }) {
  const id = zeile.schluessel;
  const feldId = escapeHtml(istFeldId(id));
  const hilfeId = escapeHtml(`hilfe-ist-${id}`);
  const markeId = escapeHtml(`marke-ist-${id}`);
  const topfId = escapeHtml(`hilfe-topf-${id}`);
  const fehlerId = escapeHtml(`fehler-ist-${id}`);
  const meldung = fehler[id];
  const marke = markiert.has(id);
  const beschrieben = [
    meldung ? fehlerId : null,
    hilfeId,
    marke ? markeId : null,
    zeile.topf ? topfId : null,
  ]
    .filter(Boolean)
    .join(' ');
  const invalid = meldung ? ' aria-invalid="true"' : '';
  const rahmenKlasse = marke ? 'feld-betrag-rahmen feld-wie-geplant' : 'feld-betrag-rahmen';
  // Die Fehlermeldung steht vor der Topf-Zeile, damit sie nah beim Feld bleibt.
  const meldungHtml = meldung
    ? `\n        <p class="feld-fehler" id="${fehlerId}">${escapeHtml(meldung)}</p>`
    : '';
  return `      <div class="ist-zeile">
        <div class="ist-kopf">
          <label class="ist-name" for="${feldId}">${escapeHtml(feldName(zeile))}<span class="nur-vorlesen">, ausgegeben in CHF</span></label>
          <span class="${rahmenKlasse}">
            <span class="feld-waehrung" aria-hidden="true">CHF</span>
            <input type="text" id="${feldId}" name="${escapeHtml(istFeldname(id))}" inputmode="decimal" autocomplete="off" value="${escapeHtml(feldWert(zeile, eingabe, vorschlaege))}"${invalid} aria-describedby="${beschrieben}">
          </span>
        </div>
        <p class="hilfe" id="${hilfeId}">${geplantText(zeile)}</p>${marke ? markeZeile(markeId) : ''}${meldungHtml}${topfZeile(zeile, topfId)}
      </div>`;
}

// monat:      'JJJJ-MM' (schon geprüft)
// uebersicht: Ergebnis von monatsUebersicht (src/monatsansicht.js)
// eingabe:    { schluessel: 'Text' } nach einem Fehler, sonst leer
// fehler:     { schluessel: 'Meldung' }
// markiert:   Set der Schlüssel mit Marke «wie geplant» aus einem früheren
//             Vorschlag (markiertLesen in src/ist.js)
// vorschlag:  nach «Wie geplant übernehmen» das Ergebnis von
//             wieGeplantVorschlagen, sonst null
function seiteIstEintragen({
  monat,
  uebersicht,
  eingabe = {},
  fehler = {},
  markiert = new Set(),
  vorschlag = null,
}) {
  const { zeilen } = uebersicht;
  const hatFehler = Object.keys(fehler).length > 0;
  const rahmen = {
    titel: 'Ausgaben eintragen',
    nebeninfo: monatAnzeigen(monat),
    aktiv: 'uebersicht',
    fehler: hatFehler,
  };

  if (zeilen.length === 0) {
    return seite({
      ...rahmen,
      inhalt: `    <p class="nebentext">In diesem Monat gibt es keine Budgetposten.</p>
    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`,
    });
  }

  const vorschlaege = vorschlag ? vorschlag.vorschlaege : new Map();
  const alleMarken = new Set([...markiert, ...vorschlaege.keys()]);
  const felder = zeilen
    .map((z) => feldZeile(z, { eingabe, fehler, vorschlaege, markiert: alleMarken }))
    .join('\n');
  // Die Reihenfolge der Marken folgt den Zeilen, damit die Seite immer
  // gleich aussieht.
  const markenText = zeilen
    .map((z) => z.schluessel)
    .filter((id) => alleMarken.has(id))
    .join(',');
  const markenFeld = markenText
    ? `\n      <input type="hidden" name="vorgeschlagen" value="${escapeHtml(markenText)}">`
    : '';
  // Enter in einem Feld löst den ersten Knopf im Formular aus. Damit Enter
  // weiter speichert und nicht «Wie geplant übernehmen» auslöst, steht
  // zuerst ein unsichtbarer Speichern-Knopf (nicht antippbar, nicht in der
  // Tab-Reihenfolge, nicht vorgelesen).
  const standardKnopf = hatFesteBetraege(zeilen)
    ? `\n      <button class="standard-knopf" type="submit" tabindex="-1" aria-hidden="true">Speichern</button>`
    : '';
  const inhalt = `${fehlerbox(zeilen, fehler)}${vorschlagHinweis(vorschlag)}    <p class="nebentext">Was habt ihr ausgegeben? Ein leeres Feld heisst: noch nichts eingetragen.</p>
    <form class="ist-formular" method="post" action="${istAdresse(monat)}" novalidate>${standardKnopf}${markenFeld}
${vorschlagKnopf(zeilen)}${felder}
      <div class="speichern-leiste">
        <button class="knopf knopf-haupt" type="submit">Speichern</button>
      </div>
      <a class="link-zurueck" href="/monat/${monat}">Abbrechen</a>
    </form>`;
  return seite({ ...rahmen, inhalt });
}

module.exports = { seiteIstEintragen, istAdresse, istFeldId };
