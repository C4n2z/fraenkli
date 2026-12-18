// Antworten für unbekannte Adressen und für unerwartete Fehler.
// Diese beiden Funktionen kommen in der App ganz zuletzt.

const { seiteNichtGefunden, seiteServerfehler } = require('./views/fehler');

// Keine Route hat gepasst: 404 mit eigener Seite.
function nichtGefunden(req, res) {
  res.status(404).type('html').send(seiteNichtGefunden());
}

// Ein Fehler ist aufgetreten. Nach aussen nur eine allgemeine Meldung,
// damit keine internen Details (Dateipfade, Daten) sichtbar werden.
// Ins Log kommt der Fehler selbst, aber keine Formulardaten.
// Express erkennt Fehler-Middleware an den vier Parametern, deshalb
// muss «next» stehen bleiben, auch wenn es selten gebraucht wird.
function fehlerBehandeln(err, req, res, next) {
  console.error('Unerwarteter Fehler:', err);
  // Wurde die Antwort schon begonnen, kann keine Fehlerseite mehr folgen.
  // Dann bricht Express die Verbindung selbst ab.
  if (res.headersSent) return next(err);
  res.status(500).type('html').send(seiteServerfehler());
}

module.exports = { nichtGefunden, fehlerBehandeln };
