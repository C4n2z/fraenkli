// Seiten für Töpfe (Spec 006): Liste «Töpfe» und die Formulare «Neuer Topf»
// und «Topf bearbeiten». Detailseite und Bewegungen folgen in eigenen Teilen.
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

// Adresse eines Topfs, zum Beispiel /toepfe/<id>/bearbeiten.
function topfAdresse(topf, rest = '') {
  return `/toepfe/${encodeURIComponent(topf.id)}${rest}`;
}

// Eine Zeile der Liste. Rechts der Stand Ende des aktuellen Monats; ein
// Stand unter CHF 0.00 ist rötlich wie «überschritten». Startet der Topf
// erst später, steht rechts nichts. Die ganze Zeile führt vorerst zu «Topf
// bearbeiten» wie bei den Budgetposten (der Link sitzt auf dem Namen, siehe
// .posten-link). Mit der Detailseite führt sie dorthin.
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
          <span class="posten-kopf"><a class="posten-name posten-link" href="${topfAdresse(topf, '/bearbeiten')}">${escapeHtml(topf.name)}</a>${betrag}</span>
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
// posten:    beim Ändern der verknüpfte Posten (fest), sonst null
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
        <p class="hilfe" id="hilfe-startbetrag">Was heute schon im Space liegt.</p>${feldFehler('startbetrag', fehler)}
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
      abbrechen: '/toepfe',
    }),
  });
}

module.exports = { seiteToepfe, seiteNeuerTopf, seiteTopfBearbeiten, ARTEN };
