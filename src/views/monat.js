// Seite «Monatsansicht»: Soll, Ist und Übrig aller Posten eines Monats.
//
// Kopfbereich: Monat mit Blättern, die Summe «Übrig» gross, darunter die
// Kacheln «Geplant» (Summe Soll) und «Ausgegeben» (Summe Ist).
// Blatt: Hauptknopf «Ausgaben eintragen», danach eine Zeile pro Posten.
//
// Alles, was von aussen kommt (Namen), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe, rechnungText } = require('./budgetposten');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen, monatVerschieben } = require('../monat');
const { istAdresse } = require('./ist');

// Nachbarmonat oder null, wenn es keinen mehr gibt (nach 9999-12 oder vor
// 1000-01). So stürzt die Seite am Rand nicht ab.
function nachbarmonat(monat, anzahl) {
  try {
    return monatVerschieben(monat, anzahl);
  } catch {
    return null;
  }
}

// Pfeil zum Blättern. Fehlt der Monat, steht ein leerer Platzhalter gleicher
// Breite da: kein Link, nicht mit der Tastatur erreichbar, für Screenreader
// versteckt.
function pfeil(ziel, zeichen, text) {
  if (!ziel) return `<span class="blaettern" aria-hidden="true"></span>`;
  const beschriftung = `${text}: ${monatAnzeigen(ziel)}`;
  return `<a class="blaettern" href="/monat/${ziel}" aria-label="${beschriftung}"><span aria-hidden="true">${zeichen}</span></a>`;
}

function kachel(titel, betrag) {
  return `<div class="kachel">
          <span class="kachel-titel">${titel}</span>
          <span class="kachel-betrag">${escapeHtml(betragFormatieren(betrag))}</span>
        </div>`;
}

function kopfbereich(monat, summe) {
  const ueberschritten = summe.uebrig.rappen < 0
    ? `\n      <p class="kopf-hinweis">überschritten</p>`
    : '';
  return `<div class="monat-wahl">
        ${pfeil(nachbarmonat(monat, -1), '‹', 'Vormonat')}
        <h1 class="monat-titel">${monatAnzeigen(monat)}</h1>
        ${pfeil(nachbarmonat(monat, 1), '›', 'Folgemonat')}
      </div>
      <p class="kopf-zahl-titel">Übrig</p>
      <p class="kopf-zahl">${escapeHtml(betragFormatieren(summe.uebrig))}</p>${ueberschritten}
      <div class="kacheln">
        ${kachel('Geplant', summe.soll)}
        ${kachel('Ausgegeben', summe.ist)}
      </div>`;
}

// Balken: Anteil Ist am Soll. Als SVG mit width-Attribut, weil die CSP
// Inline-Styles verbietet. Für Screenreader versteckt: der Text darunter
// nennt die Zahlen.
function balken(anteil) {
  const prozent = Math.round(anteil * 1000) / 10;
  return `<svg class="balken" width="100%" height="6" aria-hidden="true" focusable="false"><rect class="balken-leer" width="100%" height="6" rx="3"/><rect class="balken-voll" width="${prozent}%" height="6" rx="3"/></svg>`;
}

// Betrag oder «–», wenn es keinen gibt. Screenreader hören statt des
// Strichs den Text vorlesen.
function betragOderStrich(betrag, vorlesen) {
  return betrag
    ? escapeHtml(betragFormatieren(betrag))
    : `<span aria-hidden="true">–</span><span class="nur-vorlesen">${vorlesen}</span>`;
}

// «CHF 645.00 von CHF 600.00». Ohne Ist steht laut Spec «–»; Screenreader
// hören stattdessen «noch nichts eingetragen». Ein Restposten ohne Beiträge
// hat kein Soll (Spec 005): auch dort «–».
function nebenzeile(zeile) {
  const ist = betragOderStrich(zeile.ist, 'noch nichts eingetragen');
  const soll = betragOderStrich(zeile.soll, 'kein Rest berechnet');
  const zusatz = zeile.ueberschritten ? ' · überschritten' : '';
  return `<span class="nur-vorlesen">Ausgegeben: </span>${ist} von ${soll}${zusatz}`;
}

// Zweite Nebenzeile, nur bei Posten mit Rhythmus (Spec 004):
//   «CHF 240.00 jährlich · fällig im März 2027»
//   «CHF 240.00 jährlich · Rechnung diesen Monat fällig» (im Fälligkeitsmonat)
// Ruhig wie die erste Nebenzeile, ohne Farbe und Symbol. Jeder Teil bleibt
// ganz, umgebrochen wird nur am «·». Bei monatlichen Posten: leer.
function rechnungZeile(zeile, monat) {
  if (zeile.stand.zyklus === 'monatlich') return '';
  const teile = [rechnungText(zeile.stand)];
  if (zeile.naechsteFaelligkeit === monat) {
    teile.push('Rechnung diesen Monat fällig');
  } else if (zeile.naechsteFaelligkeit) {
    teile.push(`fällig im ${monatAnzeigen(zeile.naechsteFaelligkeit)}`);
  }
  const text = teile
    .map((t) => `<span class="neben-teil">${escapeHtml(t)}</span>`)
    .join(' · ');
  return `\n          <span class="posten-neben"><span class="nur-vorlesen">Rechnung: </span>${text}</span>`;
}

// Eine Zeile pro Posten. Die ganze Zeile ist antippbar und führt direkt zum
// Feld dieses Postens auf «Ausgaben eintragen». Sichtbar ist nur der Name;
// Screenreader hören dazu das Ziel.
function postenZeile(zeile, monat) {
  const klasse = zeile.ueberschritten ? 'posten posten-ueberschritten' : 'posten';
  return `      <li class="${klasse}">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(zeile.posten.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><a class="posten-name posten-link" href="${istAdresse(monat, zeile.posten.id)}">${escapeHtml(zeile.posten.name)}<span class="nur-vorlesen">, Ausgaben eintragen</span></a> <span class="betrag"><span class="nur-vorlesen">Übrig: </span>${betragOderStrich(zeile.uebrig, 'kein Rest berechnet')}</span></span>
          ${balken(zeile.anteil)}
          <span class="posten-neben">${nebenzeile(zeile)}</span>${rechnungZeile(zeile, monat)}
        </span>
      </li>`;
}

// monat:      'JJJJ-MM' (schon geprüft)
// uebersicht: Ergebnis von monatsUebersicht (src/monatsansicht.js)
// Ohne Posten gibt es nichts einzutragen; dann ist «Neuer Budgetposten» die
// Hauptaktion.
function seiteMonat({ monat, uebersicht }) {
  const hauptknopf = uebersicht.zeilen.length
    ? `    <a class="knopf knopf-haupt" href="${istAdresse(monat)}"><span class="knopf-plus" aria-hidden="true">+</span>Ausgaben eintragen</a>`
    : `    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`;
  const liste = uebersicht.zeilen.length
    ? `    <div class="spaltenkopf" aria-hidden="true"><span>Posten</span><span>Übrig</span></div>
    <ul class="postenliste postenliste-monat">
${uebersicht.zeilen.map((z) => postenZeile(z, monat)).join('\n')}
    </ul>`
    : `    <p class="nebentext">In diesem Monat gibt es keine Budgetposten.</p>`;

  return seite({
    titel: monatAnzeigen(monat),
    kopf: kopfbereich(monat, uebersicht.summe),
    aktiv: 'uebersicht',
    inhalt: `${hauptknopf}\n${liste}`,
  });
}

module.exports = { seiteMonat };
