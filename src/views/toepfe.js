// Seiten für Töpfe (Spec 006): Liste «Töpfe», Detailseite und die Formulare
// «Neuer Topf» und «Topf bearbeiten». Bewegungen folgen in einem eigenen Teil.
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
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { interneSchuldGesamt, standSumme } = require('../toepfe');
const { TOPF_NAME_MAX, TEXT_MAX } = require('../toepfe-eingaben');

// Die Art als Wort (Spec 006, «Wörter»).
const ARTEN = { rechnung: 'Rechnung', sparziel: 'Sparziel', reserve: 'Reserve' };

// Die Art einer Bewegung als Wort.
const BEWEGUNGSWOERTER = { auszahlung: 'Auszahlung', entnahme: 'Entnahme', ausgleich: 'Ausgleich' };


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

// «CHF 550.00 von CHF 2'000.00 (27 %)»
function sparzielText(topf, z) {
  return `${betragFormatieren(z.stand)} von ${betragFormatieren(topf.zielbetrag)} (${z.prozent} %)`;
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
    texte.push(sparzielText(topf, z));
  }
  if (z.schuld.rappen > 0) texte.push(`Schuld ${betragFormatieren(z.schuld)}`);
  return texte;
}

// Adresse eines Topfs, zum Beispiel /toepfe/<id>/bearbeiten.
function topfAdresse(topf, rest = '') {
  return `/toepfe/${encodeURIComponent(topf.id)}${rest}`;
}

// Eine Zeile der Liste. Rechts der Stand Ende des aktuellen Monats; ein
// Stand unter CHF 0.00 ist rötlich wie «überschritten». Startet der Topf
// erst später, steht rechts nichts. Die ganze Zeile führt zur Detailseite
// (der Link sitzt auf dem Namen, siehe .posten-link).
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
          <span class="posten-kopf"><a class="posten-name posten-link" href="${topfAdresse(topf)}">${escapeHtml(topf.name)}</a>${betrag}</span>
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

// «Reicht es?» im Kopf der Detailseite, mit Vorschlag, wenn etwas fehlt.
function reichtSatz(reicht) {
  if (reicht.reicht) return reichtText(reicht);
  const mehr = betragFormatieren(reicht.mehrJeMonat);
  const vorschlag =
    reicht.monate === 1
      ? `Zum Beispiel diesen Monat ${mehr} mehr einzahlen.`
      : `Zum Beispiel in den nächsten ${reicht.monate} Monaten je ${mehr} mehr einzahlen.`;
  return `${reichtText(reicht)}. ${vorschlag}`;
}

// Kopf der Detailseite: Name, Art und Posten, Stand mit Nebeninfo nach Art
// und ein allfälliger Minus-Hinweis. Startet der Topf erst später, steht
// statt des Stands «Startet im …».
function kopfTopf(topf, posten, z, monat) {
  const titel = `<h1>${escapeHtml(topf.name)}</h1>
      <p class="kopf-nebeninfo">${teile([ARTEN[z.art], `Posten «${posten.name}»`])}</p>`;
  if (!z.gestartet) {
    return `${titel}
      <p class="kopf-nebeninfo">Startet im ${monatAnzeigen(topf.startMonat)}</p>`;
  }
  const hinweise = [];
  if (z.reicht) hinweise.push(reichtSatz(z.reicht));
  else if (z.prozent !== null) hinweise.push(sparzielText(topf, z));
  if (z.minusMonat) hinweise.push(minusHinweis(z.minusMonat));
  return `${titel}
      <div class="kopf-stand">
        <p class="kopf-zahl-titel">Stand Ende ${monatAnzeigen(monat)}</p>
        <p class="kopf-zahl">${escapeHtml(betragFormatieren(z.stand))}</p>${hinweise
          .map((text) => `\n        <p class="kopf-hinweis">${escapeHtml(text)}</p>`)
          .join('')}
      </div>`;
}

// Eine Zeile im Blatt der Detailseite: links ein Text, rechts ein Betrag,
// darunter optional Nebentext (fertiges HTML). Keine Zeile ist ein Link.
function zeile(links, betragHtml, nebenHtml = '') {
  const neben = nebenHtml ? `\n          <span class="posten-neben">${nebenHtml}</span>` : '';
  return `      <li class="posten">
        <span class="posten-text">
          <span class="posten-kopf"><span class="posten-name">${escapeHtml(links)}</span> ${betragHtml}</span>${neben}
        </span>
      </li>`;
}

function betragSpan(betrag, vorlesen = '') {
  const minus = betrag.rappen < 0 ? ' betrag-minus' : '';
  const zusatz = vorlesen ? `<span class="nur-vorlesen">${vorlesen}</span>` : '';
  return `<span class="betrag${minus}">${zusatz}${escapeHtml(betragFormatieren(betrag))}</span>`;
}

// Die Zeile «Interne Schuld» steht nur, wenn es eine Schuld gibt oder gab:
// eine Startschuld, eine Entnahme oder einen Ausgleich.
function hatSchuldGeschichte(topf, bewegungen, schuld) {
  return (
    schuld.rappen > 0 ||
    topf.startschuld.rappen > 0 ||
    bewegungen.some((b) => b.art === 'entnahme' || b.art === 'ausgleich')
  );
}

// Abschnitt «Bewegungen»: zuerst eine schon offene Schuld beim Start, dann
// die Bewegungen nach Monat, je mit ihrem Text darunter.
function bewegungenHtml(topf, bewegungen) {
  const zeilen = [];
  if (topf.startschuld.rappen > 0) {
    zeilen.push(zeile('Schon offen beim Start', betragSpan(topf.startschuld), escapeHtml(topf.startschuldText)));
  }
  for (const b of bewegungen) {
    zeilen.push(
      zeile(`${monatAnzeigen(b.monat)} · ${BEWEGUNGSWOERTER[b.art]}`, betragSpan(b.betrag), escapeHtml(b.text)),
    );
  }
  if (zeilen.length === 0) return '';
  return `
    <h2 class="zwischentitel">Bewegungen</h2>
    <ul class="postenliste">
${zeilen.join('\n')}
    </ul>`;
}

// Nebenzeile im Verlauf: Einzahlung (oder «–») und die Bewegungen des Monats.
function verlaufNeben({ einzahlung, bewegungen }) {
  const teileHtml = [
    einzahlung
      ? `<span class="neben-teil">Einzahlung ${escapeHtml(betragFormatieren(einzahlung))}</span>`
      : '<span class="neben-teil"><span aria-hidden="true">Einzahlung –</span><span class="nur-vorlesen">keine Einzahlung eingetragen</span></span>',
    ...bewegungen.map(
      (b) =>
        `<span class="neben-teil">${BEWEGUNGSWOERTER[b.art]} ${escapeHtml(betragFormatieren(b.betrag))}</span>`,
    ),
  ];
  return teileHtml.join(TRENNER);
}

// Abschnitt «Verlauf», neueste Monate zuerst. Vor dem Start nur ein Satz.
function verlaufHtml(topf, verlauf) {
  if (verlauf.length === 0) {
    return `
    <p class="nebentext">Der Verlauf beginnt im ${monatAnzeigen(topf.startMonat)}.</p>`;
  }
  return `
    <h2 class="zwischentitel">Verlauf</h2>
    <ul class="postenliste">
${verlauf.map((z) => zeile(monatAnzeigen(z.monat), betragSpan(z.stand, 'Stand: '), verlaufNeben(z))).join('\n')}
    </ul>`;
}

// Detailseite eines Topfs.
// topf, posten, bewegungen: aus dem Speicher (bewegungen nach Monat)
// zusammenfassung:          topfZusammenfassung für monat
// verlauf:                  letzterVerlauf bis monat
// monat:                    aktueller Monat ('JJJJ-MM')
// Bis die Bewegungen dazukommen, ist «Topf bearbeiten» die Hauptaktion.
// Der Knopf hat kein «+», denn er legt nichts Neues an.
function seiteTopf({ topf, posten, bewegungen, zusammenfassung: z, verlauf, monat }) {
  const schuld = hatSchuldGeschichte(topf, bewegungen, z.schuld)
    ? `\n    <p class="summenzeile"><span>Interne Schuld</span> <span class="betrag">${escapeHtml(betragFormatieren(z.schuld))}</span></p>`
    : '';
  return seite({
    titel: topf.name,
    kopf: kopfTopf(topf, posten, z, monat),
    aktiv: 'toepfe',
    inhalt: `    <a class="knopf knopf-haupt" href="${topfAdresse(topf, '/bearbeiten')}">Topf bearbeiten</a>${schuld}${bewegungenHtml(topf, bewegungen)}${verlaufHtml(topf, verlauf)}`,
  });
}

// Reihenfolge der Felder für die Fehlerbox.
const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'postenId', ziel: 'feld-postenId', text: 'Posten' },
  { name: 'startMonat', ziel: 'feld-startMonat', text: 'Startmonat' },
  { name: 'startbetrag', ziel: 'feld-startbetrag', text: 'Startbetrag in CHF' },
  { name: 'zielbetrag', ziel: 'feld-zielbetrag', text: 'Zielbetrag in CHF' },
  { name: 'startschuld', ziel: 'feld-startschuld', text: 'Schon offene Schuld in CHF' },
  { name: 'startschuldText', ziel: 'feld-startschuldText', text: 'Wofür' },
];

// Auswahl «Posten»: zuerst «Bitte wählen», dann die freien Posten.
function postenOptionen(waehlbar, gewaehlt) {
  const gefunden = waehlbar.some((p) => p.id === gewaehlt);
  const leer = `\n          <option value=""${gefunden ? '' : ' selected'}>Bitte wählen</option>`;
  return (
    leer +
    waehlbar
      .map(
        (p) =>
          `\n          <option value="${escapeHtml(p.id)}"${p.id === gewaehlt ? ' selected' : ''}>${escapeHtml(p.name)}</option>`,
      )
      .join('')
  );
}

// Feld «Posten»: beim Anlegen eine Auswahl, beim Ändern ein fester Text.
function postenFeld({ eingabe, fehler, waehlbar, posten }) {
  if (posten) {
    return `      <div class="feld">
        <p class="feld-fest">Posten: ${escapeHtml(posten.name)}</p>
        <p class="hilfe">Der Posten lässt sich nicht ändern.</p>
      </div>`;
  }
  return `      <div class="feld">
        <label for="feld-postenId">Posten</label>
        <select id="feld-postenId" name="postenId"${ariaAttribute('postenId', fehler)}>${postenOptionen(waehlbar, textWert(eingabe.postenId))}
        </select>${feldFehler('postenId', fehler)}
      </div>`;
}

// Formular für «Neuer Topf» und «Topf bearbeiten».
// aktion:    Adresse, an die das Formular geht
// abbrechen: Adresse für «Abbrechen»
// posten:    beim Ändern der verknüpfte Posten (fest), sonst null. Davon
//            hängt auch der Hilfetext beim Startbetrag ab.
function topfFormular({ eingabe, fehler, heute, waehlbar = [], posten = null, aktion, abbrechen }) {
  const feld = (name) => escapeHtml(textWert(eingabe[name]));
  return `${fehlerbox(FELDER, fehler)}    <form class="formular" method="post" action="${aktion}" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${TOPF_NAME_MAX}" autocomplete="off" value="${feld('name')}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
${postenFeld({ eingabe, fehler, waehlbar, posten })}
      <div class="feld">
        <label for="feld-startMonat">Startmonat</label>
        <select id="feld-startMonat" name="startMonat"${ariaAttribute('startMonat', fehler)}>${monatsOptionen(textWert(eingabe.startMonat), heute)}
        </select>${feldFehler('startMonat', fehler)}
      </div>
      <div class="feld">
        <label for="feld-startbetrag">Startbetrag in CHF</label>
        <input type="text" id="feld-startbetrag" name="startbetrag" inputmode="decimal" autocomplete="off" value="${feld('startbetrag')}"${ariaAttribute('startbetrag', fehler, 'hilfe-startbetrag')}>
        <p class="hilfe" id="hilfe-startbetrag">${posten ? 'Was zu Beginn des Startmonats im Space lag.' : 'Was heute schon im Space liegt.'}</p>${feldFehler('startbetrag', fehler)}
      </div>
      <div class="feld">
        <label for="feld-zielbetrag">Zielbetrag in CHF (optional)</label>
        <input type="text" id="feld-zielbetrag" name="zielbetrag" inputmode="decimal" autocomplete="off" value="${feld('zielbetrag')}"${ariaAttribute('zielbetrag', fehler, 'hilfe-zielbetrag')}>
        <p class="hilfe" id="hilfe-zielbetrag">Nur für ein Sparziel, zum Beispiel Urlaub. Sonst leer lassen.</p>${feldFehler('zielbetrag', fehler)}
      </div>
      <fieldset class="feld feld-gruppe">
        <legend>Schon offene interne Schuld (optional)</legend>
        <p class="hilfe" id="hilfe-schuld">Hast du früher schon Geld aus diesem Space für etwas anderes genommen? Dann hier eintragen.</p>
        <div class="feld">
          <label for="feld-startschuld">Betrag in CHF</label>
          <input type="text" id="feld-startschuld" name="startschuld" inputmode="decimal" autocomplete="off" value="${feld('startschuld')}"${ariaAttribute('startschuld', fehler, 'hilfe-schuld')}>${feldFehler('startschuld', fehler)}
        </div>
        <div class="feld">
          <label for="feld-startschuldText">Wofür?</label>
          <input type="text" id="feld-startschuldText" name="startschuldText" maxlength="${TEXT_MAX}" autocomplete="off" value="${feld('startschuldText')}"${ariaAttribute('startschuldText', fehler, 'hilfe-startschuldText')}>
          <p class="hilfe" id="hilfe-startschuldText">Nötig, wenn oben ein Betrag steht.</p>${feldFehler('startschuldText', fehler)}
        </div>
      </fieldset>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="${abbrechen}">Abbrechen</a>
    </form>`;
}

// Formular «Neuer Topf».
// waehlbar: Posten ohne Topf und ohne Restposten (waehlbarePosten)
// eingabe:  die Texte aus dem Formular (beim ersten Aufruf leer)
// heute:    aktueller Monat, Vorgabe für den Startmonat
// Gibt es keinen freien Posten, steht statt des Formulars ein Hinweis und
// «Neuer Budgetposten» ist die Hauptaktion.
function seiteNeuerTopf({ waehlbar, eingabe, fehler = {}, heute }) {
  let inhalt;
  if (waehlbar.length === 0) {
    inhalt = `    <p class="nebentext">Alle Budgetposten haben schon einen Topf, oder es gibt noch keine. Ein Topf gehört immer zu einem Budgetposten.</p>
    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>
    <a class="link-zurueck" href="/toepfe">Zurück zu den Töpfen</a>`;
  } else {
    inhalt = topfFormular({
      eingabe: eingabe ?? { startMonat: heute, startschuld: '0.00' },
      fehler,
      heute,
      waehlbar,
      aktion: '/toepfe',
      abbrechen: '/toepfe',
    });
  }
  // Ohne freien Posten gibt es kein Formular und damit keine Meldungen.
  // Darum dann auch kein «Fehler:» im Tab-Titel.
  const hatFehler = waehlbar.length > 0 && Object.keys(fehler).length > 0;
  return seite({ titel: 'Neuer Topf', aktiv: 'toepfe', fehler: hatFehler, inhalt });
}

// Gespeicherte Werte eines Topfs als Texte für das Formular.
function topfAlsEingabe(topf) {
  return {
    name: topf.name,
    startMonat: topf.startMonat,
    startbetrag: betragFuerEingabe(topf.startbetrag),
    zielbetrag: topf.zielbetrag ? betragFuerEingabe(topf.zielbetrag) : '',
    startschuld: betragFuerEingabe(topf.startschuld),
    startschuldText: topf.startschuldText,
  };
}

// Formular «Topf bearbeiten». Der Posten steht als Text da.
// eingabe: beim ersten Aufruf leer, dann gelten die gespeicherten Werte
function seiteTopfBearbeiten({ topf, posten, eingabe, fehler = {}, heute }) {
  return seite({
    titel: 'Topf bearbeiten',
    nebeninfo: topf.name,
    aktiv: 'toepfe',
    fehler: Object.keys(fehler).length > 0,
    inhalt: topfFormular({
      eingabe: eingabe ?? topfAlsEingabe(topf),
      fehler,
      heute,
      posten,
      aktion: topfAdresse(topf),
      abbrechen: topfAdresse(topf),
    }),
  });
}

module.exports = { seiteToepfe, seiteTopf, seiteNeuerTopf, seiteTopfBearbeiten, ARTEN };
