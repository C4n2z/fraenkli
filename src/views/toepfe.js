// Seiten für Töpfe (Spec 006): Liste «Töpfe». Formular «Neuer Topf»,
// Detailseite, «Topf bearbeiten» und Bewegungen folgen in eigenen Teilen.
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe } = require('./budgetposten');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { interneSchuldGesamt, standSumme } = require('../toepfe');

// Die Art als Wort (Spec 006, «Wörter»).
const ARTEN = { rechnung: 'Rechnung', sparziel: 'Sparziel', reserve: 'Reserve' };


// Trenner zwischen den Teilen einer Nebenzeile (wie in der Monatsansicht):
// Das geschützte Leerzeichen hält das «·» am Ende der Zeile, jeder Teil
// bleibt ganz.
const TRENNER = '&nbsp;· ';

function teile(texte) {
  return texte.map((t) => `<span class="neben-teil">${escapeHtml(t)}</span>`).join(TRENNER);
}

// Ruhiger Hinweis, wenn der Topf in einem Monat im Minus wäre.
function minusHinweis(monat) {
  return `Ende ${monatAnzeigen(monat)} wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung?`;
}

// «Reicht bis März 2027» oder «Bis März 2027 fehlen CHF 160.00».
function reichtText(reicht) {
  const bis = monatAnzeigen(reicht.faellig);
  return reicht.reicht ? `Reicht bis ${bis}` : `Bis ${bis} fehlen ${betragFormatieren(reicht.fehlt)}`;
}

// Teile der ersten Nebenzeile: Art, Nebeninfo nach Art, Schuld.
// Startet der Topf erst später: Art und «Startet im …».
function nebenTeile(topf, z) {
  const texte = [ARTEN[z.art]];
  if (!z.gestartet) {
    texte.push(`Startet im ${monatAnzeigen(topf.startMonat)}`);
  } else if (z.reicht) {
    texte.push(reichtText(z.reicht));
  } else if (z.prozent !== null) {
    texte.push(
      `${betragFormatieren(z.stand)} von ${betragFormatieren(topf.zielbetrag)} (${z.prozent} %)`,
    );
  }
  if (z.schuld.rappen > 0) texte.push(`Schuld ${betragFormatieren(z.schuld)}`);
  return texte;
}

// Eine Zeile der Liste. Rechts der Stand Ende des aktuellen Monats; ein
// Stand unter CHF 0.00 ist rötlich wie «überschritten». Startet der Topf
// erst später, steht rechts nichts.
// Die Zeile ist noch kein Link: Die Detailseite kommt im nächsten Teil.
function topfZeile({ topf, zusammenfassung: z }) {
  const minus = z.stand && z.stand.rappen < 0 ? ' betrag-minus' : '';
  const betrag = z.stand
    ? ` <span class="betrag${minus}"><span class="nur-vorlesen">Stand: </span>${escapeHtml(betragFormatieren(z.stand))}</span>`
    : '';
  const hinweis = z.minusMonat
    ? `\n          <span class="posten-neben">${escapeHtml(minusHinweis(z.minusMonat))}</span>`
    : '';
  return `      <li class="posten">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(topf.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><span class="posten-name">${escapeHtml(topf.name)}</span>${betrag}</span>
          <span class="posten-neben">${teile(nebenTeile(topf, z))}</span>${hinweis}
        </span>
      </li>`;
}

// Kopf der Liste: Titel, Summe aller Stände und, falls vorhanden, ruhig
// die gesamte interne Schuld.
function kopfToepfe(eintraege, monat) {
  const summe = standSumme(eintraege.map((e) => e.zusammenfassung));
  const schuld = interneSchuldGesamt(eintraege);
  const schuldHtml =
    schuld.rappen > 0
      ? `\n        <p class="kopf-hinweis">Interne Schulden ${escapeHtml(betragFormatieren(schuld))}</p>`
      : '';
  return `<h1>Töpfe</h1>
      <div class="kopf-stand">
        <p class="kopf-zahl-titel">Stand Ende ${monatAnzeigen(monat)}</p>
        <p class="kopf-zahl">${escapeHtml(betragFormatieren(summe))}</p>${schuldHtml}
      </div>`;
}

// Seite «Töpfe».
// eintraege: [{ topf, bewegungen, zusammenfassung }], schon alphabetisch
//            (Speicher); zusammenfassung aus topfZusammenfassung
// monat:     aktueller Monat ('JJJJ-MM')
function seiteToepfe({ eintraege, monat }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/toepfe/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Topf</a>`;
  if (eintraege.length === 0) {
    return seite({
      titel: 'Töpfe',
      aktiv: 'toepfe',
      inhalt: `${hauptknopf}
    <p class="nebentext">Noch keine Töpfe. Ein Topf zeigt, wie viel in einem Space liegt und ob es bis zur nächsten Rechnung reicht.</p>`,
    });
  }
  return seite({
    titel: 'Töpfe',
    kopf: kopfToepfe(eintraege, monat),
    aktiv: 'toepfe',
    inhalt: `${hauptknopf}
    <ul class="postenliste">
${eintraege.map(topfZeile).join('\n')}
    </ul>`,
  });
}

module.exports = { seiteToepfe, ARTEN };
