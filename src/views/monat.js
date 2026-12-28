// Seite «Monatsansicht»: Soll, Ist und Übrig aller Posten eines Monats.
//
// Kopfbereich: Monat mit Blättern, die Summe «Übrig» gross, darunter die
// Kacheln «Geplant» (Summe Soll) und «Ausgegeben» (Summe Ist). Gibt es im
// Monat Beiträge (Spec 005), folgt eine ruhige Zeile «Beiträge … · verplant
// … · Rest …» als Link zur Seite «Beiträge» und, falls mehr verplant als
// eingezahlt ist, der Hinweis zum Fehlbetrag.
// Blatt: Hauptknopf «Ausgaben eintragen», danach eine Zeile pro Posten.
//
// Alles, was von aussen kommt (Namen), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe, rechnungText } = require('./budgetposten');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen, monatVerschieben } = require('../monat');
const { istAdresse } = require('./ist');
// teile und TRENNER: Teile einer Zeile mit «·». Jeder bleibt ganz,
// umgebrochen wird nur nach dem «·» (ein Zustand mit Kreis darf umbrechen).
const { minusHinweis, topfTexte, topfAdresse, teile, TRENNER, zustandZeile } = require('./toepfe');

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

// «Beiträge CHF 5'000.00 · verplant CHF 2'105.00 · Rest CHF 2'895.00 ›» als
// Link zur Seite «Beiträge». Ohne Beiträge entfällt die Zeile. Bei einem
// Fehlbetrag folgt genau einmal der Hinweis «Ihr habt … mehr verplant als
// eingezahlt.» (ruhig wie «überschritten», ohne Farbe und Symbol).
function budgetZeile(budget) {
  if (!budget.beitrag) return '';
  const text = teile([
    `Beiträge ${betragFormatieren(budget.beitrag)}`,
    `verplant ${betragFormatieren(budget.verplant)}`,
    `Rest ${betragFormatieren(budget.rest)}`,
  ]);
  const fehlbetrag = budget.fehlbetrag
    ? `\n      <p class="kopf-fehlbetrag">Ihr habt ${escapeHtml(betragFormatieren(budget.fehlbetrag))} mehr verplant als eingezahlt.</p>`
    : '';
  return `\n      <p class="kopf-budget"><a class="kopf-budget-link" href="/beitraege">${text}<span aria-hidden="true"> ›</span></a></p>${fehlbetrag}`;
}

function kopfbereich(monat, summe, budget) {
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
      </div>${budgetZeile(budget)}`;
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

// Restposten, für den es mangels Beiträgen keinen Rest gibt (Spec 005).
function ohneBeitraege(zeile) {
  return zeile.rest && zeile.soll === null;
}

// Restposten ohne Beiträge: Es gibt kein Soll, darum statt «– von –» der
// Hinweis «Noch keine Beiträge erfasst · Beiträge erfassen ›». Der zweite
// Teil ist in Hauptblau, weil die ganze Zeile dann zur Seite «Beiträge»
// führt. Ein schon eingetragenes Ist steht vorne, damit es nicht verschwindet.
function nebenzeileOhneBeitraege(zeile) {
  const ist = zeile.ist ? `${teile([`Ausgegeben ${betragFormatieren(zeile.ist)}`])}${TRENNER}` : '';
  return `${ist}${teile(['Noch keine Beiträge erfasst'])}${TRENNER}<span class="neben-teil neben-ziel">Beiträge erfassen<span aria-hidden="true"> ›</span></span>`;
}

// «CHF 645.00 von CHF 600.00». Ohne Ist steht laut Spec «–»; Screenreader
// hören stattdessen «noch nichts eingetragen».
function nebenzeile(zeile) {
  if (ohneBeitraege(zeile)) return nebenzeileOhneBeitraege(zeile);
  const ist = betragOderStrich(zeile.ist, 'noch nichts eingetragen');
  const soll = escapeHtml(betragFormatieren(zeile.soll));
  const zusatz = zeile.ueberschritten ? ' · überschritten' : '';
  return `<span class="nur-vorlesen">Ausgegeben: </span>${ist} von ${soll}${zusatz}`;
}

// Zweite Nebenzeile, nur bei Posten mit Rhythmus (Spec 004):
//   «CHF 240.00 jährlich · fällig im März 2027»
//   «CHF 240.00 jährlich · Rechnung diesen Monat fällig» (im Fälligkeitsmonat)
// Ruhig wie die erste Nebenzeile, ohne Farbe und Symbol. Jeder Teil bleibt
// ganz, umgebrochen wird nur am «·». Bei monatlichen Posten: leer.
// Beim Restposten steht hier stattdessen «Bekommt den Rest» (Spec 005).
function rechnungZeile(zeile, monat) {
  if (zeile.rest) return `\n          <span class="posten-neben">${teile(['Bekommt den Rest'])}</span>`;
  if (zeile.art === 'topf') return teilPostenZeile(zeile);
  if (zeile.stand.zyklus === 'monatlich') return '';
  const texte = [rechnungText(zeile.stand)];
  // Schon bezahlt (Topf mit Auszahlung, Spec 006): «diesen Monat fällig»
  // entfällt, die Topf-Zeile darunter sagt «Rechnung … bezahlt». Eine
  // bezahlte Rechnung zählt für naechsteFaelligkeit nicht mehr; dann steht
  // hier die nächste («fällig im März 2028», Spec 008, Teil 4c).
  const bezahlt = Boolean(zeile.topf?.zusammenfassung.bezahlt);
  if (zeile.naechsteFaelligkeit === monat) {
    if (!bezahlt) texte.push('Rechnung diesen Monat fällig');
  } else if (zeile.naechsteFaelligkeit) {
    texte.push(`fällig im ${monatAnzeigen(zeile.naechsteFaelligkeit)}`);
  }
  return `\n          <span class="posten-neben"><span class="nur-vorlesen">Rechnung: </span>${teile(texte)}</span>`;
}

// Topf-Zeile mit mehreren Posten (Spec 008): statt der Rechnungs-Nebenzeile
// klein die Namen der Teil-Posten, alphabetisch, z. B. «Autosteuer ·
// Autoversicherung · Reparaturen · Vignette». Die Fälligkeiten gehören zu
// den einzelnen Posten; «Reicht es?» steht in der Topf-Nebenzeile darunter.
function teilPostenZeile(zeile) {
  const namen = zeile.teile.map((z) => z.posten.name);
  return `\n          <span class="posten-neben"><span class="nur-vorlesen">Posten: </span>${teile(namen)}</span>`;
}

// Topf-Nebenzeilen (Spec 006), nur bei Posten mit laufendem Topf:
//   «Im Topf: CHF 60.00 · Bis März 2027 fehlen CHF 160.00»
//   «Im Topf: CHF 40.00 · Rechnung März 2027 bezahlt»
// (Texte aus topfTexte in src/views/toepfe.js). Ein allfälliger Minus-Hinweis folgt als eigene Nebenzeile.
// Ruhig wie die anderen Nebenzeilen; nur der Zustand hat davor einen kleinen
// Kreis mit Symbol (Spec 006b, Leitsatz 12), wie in der Liste «Töpfe».
function topfZeilen(zeile) {
  if (!zeile.topf) return '';
  const z = zeile.topf.zusammenfassung;
  const texte = topfTexte(z);
  const minus = z.minusMonat
    ? `\n          ${zustandZeile('minus', minusHinweis(z.minusMonat))}`
    : '';
  return `\n          <span class="posten-neben">${teile(texte)}</span>${minus}`;
}

// Block «Diesen Monat fällig» unter der Liste: je Rechnungs-Topf, der in
// diesem Monat fällig und noch nicht bezahlt ist, ein zurückhaltender Link
// zum Formular «Rechnung bezahlt erfassen» mit vorgewähltem Monat. Die Postenzeile
// selbst bleibt ein einziger Link. Ohne solche Töpfe: kein Block.
// Text und «›» stehen in einem gemeinsamen span: .link-neben ist ein
// Flex-Container, sonst wäre «›» ein eigenes Element und stünde beim
// Umbruch allein am Rand. Das geschützte Leerzeichen hält «›» beim Text.
function faelligBlock(zeilen, monat) {
  const faellig = zeilen.filter(
    (z) => z.topf && z.topf.zusammenfassung.faelligJetzt && !z.topf.zusammenfassung.bezahlt,
  );
  if (faellig.length === 0) return '';
  const links = faellig.map(({ topf: { topf } }) => {
    const ziel = escapeHtml(topfAdresse(topf, `/auszahlung/neu?monat=${monat}`));
    return `      <li><a class="link-neben" href="${ziel}"><span>${escapeHtml(topf.name)}: Rechnung bezahlt erfassen<span aria-hidden="true">&nbsp;›</span></span></a></li>`;
  });
  return `
    <h2 class="zwischentitel">Diesen Monat fällig</h2>
    <ul class="aktionen-neben">
${links.join('\n')}
    </ul>`;
}

// Eine Zeile pro Posten. Die ganze Zeile ist antippbar und führt direkt zum
// Feld dieses Postens auf «Ausgaben eintragen». Sichtbar ist nur der Name;
// Screenreader hören dazu das Ziel. Ein Restposten ohne Beiträge führt
// stattdessen zur Seite «Beiträge»: Ein zweiter Link in der Zeile hätte eine
// zu kleine Tippfläche.
function postenZeile(zeile, monat) {
  const klasse = zeile.ueberschritten ? 'posten posten-ueberschritten' : 'posten';
  const [ziel, zielText] = ohneBeitraege(zeile)
    ? ['/beitraege', 'Beiträge erfassen']
    : [istAdresse(monat, zeile.schluessel), 'Ausgaben eintragen'];
  return `      <li class="${klasse}">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(zeile.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><a class="posten-name posten-link" href="${ziel}">${escapeHtml(zeile.name)}<span class="nur-vorlesen">, ${zielText}</span></a> <span class="betrag"><span class="nur-vorlesen">Übrig: </span>${betragOderStrich(zeile.uebrig, 'kein Rest berechnet')}</span></span>
          ${balken(zeile.anteil)}
          <span class="posten-neben">${nebenzeile(zeile)}</span>${rechnungZeile(zeile, monat)}${topfZeilen(zeile)}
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
    </ul>${faelligBlock(uebersicht.zeilen, monat)}`
    : `    <p class="nebentext">In diesem Monat gibt es keine Budgetposten.</p>`;

  return seite({
    titel: monatAnzeigen(monat),
    kopf: kopfbereich(monat, uebersicht.summe, uebersicht.budget),
    aktiv: 'uebersicht',
    inhalt: `${hauptknopf}\n${liste}`,
  });
}

module.exports = { seiteMonat };
