// Bausteine, die mehrere Formulare teilen (Budgetposten und Personen):
// Fehlerbox mit Sprunglinks, Meldung am Feld, aria-Attribute, Auswahl
// «Gilt ab» und Beträge für Eingabefelder.
//
// Alles, was von aussen kommt, geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen, monatVerschieben, istGueltigerMonat } = require('../monat');

// Wie weit «Gilt ab» zurück und voraus wählbar ist, in Monaten.
const MONATE_ZURUECK = 12;
const MONATE_VORAUS = 24;

// Betrag für ein Eingabefeld: wie die Anzeige, aber ohne Währung
// ({ rappen: 150000 } → "1'500.00"). Die Währung steht in der Beschriftung.
function betragFuerEingabe(betrag) {
  return betragFormatieren(betrag).slice(betrag.waehrung.length + 1);
}

// Fehlerbox oben im Formular, mit einem Link pro Feld mit Fehler.
// felder: Reihenfolge der Felder, je { name, ziel, text }. ziel ist die id
//         des Elements, zu dem der Link springt.
// fehler: { feldname: 'Meldung' }
function fehlerbox(felder, fehler) {
  const mitFehler = felder.filter((f) => fehler[f.name]);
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

// aria-invalid und aria-describedby für ein Feld. hilfe: id(s) eines Hilfetexts.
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
// abMonat: (optional) frühester wählbarer Monat, zum Beispiel der Start
//          eines Topfs. Auch ein mitgeschickter Monat davor fällt weg.
function monatsOptionen(gewaehlt, heute, abMonat = null) {
  const monate = [];
  for (let i = -MONATE_ZURUECK; i <= MONATE_VORAUS; i += 1) {
    const m = monatVerschieben(heute, i);
    if (!abMonat || m >= abMonat) monate.push(m);
  }
  // Startet ein Topf später als die Liste reicht, beginnt sie beim Start.
  if (abMonat && monate.length === 0) monate.push(abMonat);
  const gueltig = istGueltigerMonat(gewaehlt) && (!abMonat || gewaehlt >= abMonat);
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

module.exports = {
  betragFuerEingabe,
  fehlerbox,
  feldFehler,
  ariaAttribute,
  textWert,
  monatsOptionen,
};
