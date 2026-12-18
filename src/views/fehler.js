// Fehlerseiten: «nicht gefunden» (404), «Fehler auf dem Server» (500) und
// abgelehnte Anfragen (zum Beispiel 400 oder 413 aus dem Formular-Parser).
// Alle zeigen bewusst keine technischen Details.

const { seite } = require('./layout');

function fehlerSeite(titel, text) {
  return seite({
    titel,
    inhalt: `    <p>${text}</p>
    <a class="knopf knopf-haupt" href="/">Zur Startseite</a>`,
  });
}

function seiteNichtGefunden() {
  return fehlerSeite('Seite nicht gefunden', 'Diese Seite gibt es nicht oder nicht mehr.');
}

function seiteServerfehler() {
  return fehlerSeite('Etwas ist schiefgelaufen', 'Bitte später nochmals versuchen.');
}

// status: HTTP-Status der abgelehnten Anfrage (400–499).
function seiteAnfrageFehler(status) {
  if (status === 413) {
    return fehlerSeite('Die Eingabe ist zu gross', 'Bitte weniger Text eingeben.');
  }
  return fehlerSeite('Das hat nicht geklappt', 'Bitte nochmals versuchen.');
}

module.exports = { seiteNichtGefunden, seiteServerfehler, seiteAnfrageFehler };
