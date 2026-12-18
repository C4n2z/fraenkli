// Seiten für «nicht gefunden» (404) und «Fehler auf dem Server» (500).
// Beide zeigen bewusst keine technischen Details.

const { seite } = require('./layout');

function seiteNichtGefunden() {
  return seite({
    titel: 'Seite nicht gefunden',
    inhalt: `    <h1>Seite nicht gefunden</h1>
    <p>Diese Seite gibt es nicht oder nicht mehr.</p>
    <p><a class="knopf knopf-haupt" href="/">Zur Startseite</a></p>`,
  });
}

function seiteServerfehler() {
  return seite({
    titel: 'Etwas ist schiefgelaufen',
    inhalt: `    <h1>Etwas ist schiefgelaufen</h1>
    <p>Bitte später nochmals versuchen.</p>
    <p><a class="knopf knopf-haupt" href="/">Zur Startseite</a></p>`,
  });
}

module.exports = { seiteNichtGefunden, seiteServerfehler };
