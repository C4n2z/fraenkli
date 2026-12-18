// Seiten für Budgetposten: Liste und Formular «Neuer Budgetposten».
// Bearbeiten und Löschen folgen in Teil A2c.
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { betragFormatieren } = require('../betrag');
const { MONATSNAMEN, monatAnzeigen, monatVerschieben, istGueltigerMonat } = require('../monat');
const { sollIn, geplanteAenderungen, NAME_MAX } = require('../budgetposten');

// Wie weit «Gilt ab» zurück und voraus wählbar ist, in Monaten.
const MONATE_ZURUECK = 12;
const MONATE_VORAUS = 24;

// Wie oft ein Posten anfällt, in Alltagssprache.
function zyklusText(posten) {
  if (posten.zyklus === 'jaehrlich') {
    return `Einmal im Jahr, fällig im ${MONATSNAMEN[posten.faelligkeitsmonat - 1]}`;
  }
  return 'Jeden Monat';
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
  const aktuell = sollIn(posten, monat);
  const nebenzeilen = [zyklusText(posten)];
  let geplant = geplanteAenderungen(posten, monat);
  let betrag = aktuell;

  if (aktuell === null) {
    const erster = geplant[0];
    betrag = erster.betrag;
    nebenzeilen.push(`Startet im ${monatAnzeigen(erster.abMonat)}`);
    geplant = geplant.slice(1);
  }
  for (const stand of geplant) {
    nebenzeilen.push(`Ab ${monatAnzeigen(stand.abMonat)}: ${betragFormatieren(stand.betrag)}`);
  }

  const neben = nebenzeilen
    .map((text) => `\n          <span class="posten-neben">${escapeHtml(text)}</span>`)
    .join('');
  return `      <li class="posten">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(posten.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><span class="posten-name">${escapeHtml(posten.name)}</span> <span class="betrag">${escapeHtml(betragFormatieren(betrag))}</span></span>${neben}
        </span>
      </li>`;
}

// Liste aller Posten. posten ist schon alphabetisch sortiert (Speicher).
function seitePostenliste({ posten, monat }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`;
  const liste = posten.length
    ? `    <ul class="postenliste">
${posten.map((p) => postenZeile(p, monat)).join('\n')}
    </ul>`
    : `    <p class="nebentext">Noch keine Budgetposten. Lege mit dem Knopf oben den ersten an, zum Beispiel für die Miete.</p>`;

  return seite({
    titel: 'Budgetposten',
    nebeninfo: posten.length ? `${posten.length} Posten` : '',
    aktiv: 'budgetposten',
    inhalt: `${hauptknopf}\n${liste}`,
  });
}

// Reihenfolge der Felder, für die Fehlerbox oben. ziel ist die id des
// Elements, zu dem der Link in der Fehlerbox springt.
const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'betrag', ziel: 'feld-betrag', text: 'Geplanter Betrag in CHF' },
  { name: 'zyklus', ziel: 'zyklus-monatlich', text: 'Wie oft?' },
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

// Formular «Neuer Budgetposten».
// eingabe: die Texte aus dem Formular (beim ersten Aufruf leer)
// fehler:  { feldname: 'Meldung' }
// heute:   aktueller Monat ('JJJJ-MM'), Vorgabe für «Gilt ab»
function seiteNeuerPosten({ eingabe = {}, fehler = {}, heute }) {
  const zyklus = eingabe.zyklus === 'jaehrlich' ? 'jaehrlich' : 'monatlich';
  const abMonat = eingabe.abMonat === undefined ? heute : textWert(eingabe.abMonat);
  const hatFehler = Object.keys(fehler).length > 0;
  const radio = (wert, text) =>
    `\n        <label class="auswahl"><input type="radio" name="zyklus" id="zyklus-${wert}" value="${wert}"${
      zyklus === wert ? ' checked' : ''
    }${ariaAttribute('zyklus', fehler)}> ${text}</label>`;

  const inhalt = `${fehlerbox(fehler)}    <form class="formular" method="post" action="/budgetposten" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${NAME_MAX}" autocomplete="off" value="${escapeHtml(textWert(eingabe.name))}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
      <div class="feld">
        <label for="feld-betrag">Geplanter Betrag in CHF</label>
        <input type="text" id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="${escapeHtml(textWert(eingabe.betrag))}"${ariaAttribute('betrag', fehler, 'hilfe-betrag')}>
        <p class="hilfe" id="hilfe-betrag">z. B. 1'250.50</p>${feldFehler('betrag', fehler)}
      </div>
      <fieldset class="feld">
        <legend>Wie oft?</legend>${radio('monatlich', 'Jeden Monat')}${radio('jaehrlich', 'Einmal im Jahr')}${feldFehler('zyklus', fehler)}
      </fieldset>
      <div class="feld feld-faellig">
        <label for="feld-faelligkeitsmonat">Fällig im</label>
        <select id="feld-faelligkeitsmonat" name="faelligkeitsmonat"${ariaAttribute('faelligkeitsmonat', fehler, 'hilfe-faellig')}>${faelligOptionen(textWert(eingabe.faelligkeitsmonat))}
        </select>
        <p class="hilfe" id="hilfe-faellig">Nur bei «Einmal im Jahr».</p>${feldFehler('faelligkeitsmonat', fehler)}
      </div>
      <div class="feld">
        <label for="feld-abMonat">Gilt ab</label>
        <select id="feld-abMonat" name="abMonat"${ariaAttribute('abMonat', fehler, 'hilfe-abMonat')}>${monatsOptionen(abMonat, heute)}
        </select>
        <p class="hilfe" id="hilfe-abMonat">Vorher erscheint der Posten nicht.</p>${feldFehler('abMonat', fehler)}
      </div>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="/budgetposten">Abbrechen</a>
    </form>`;

  return seite({ titel: 'Neuer Budgetposten', aktiv: 'budgetposten', fehler: hatFehler, inhalt });
}

module.exports = { seitePostenliste, seiteNeuerPosten, zyklusText, anfangsbuchstabe };
