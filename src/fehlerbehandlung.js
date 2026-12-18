// Antworten für unbekannte Adressen und für Fehler.
// Diese beiden Funktionen kommen in der App ganz zuletzt.

const { seiteNichtGefunden, seiteServerfehler, seiteAnfrageFehler } = require('./views/fehler');

// Keine Route hat gepasst: 404 mit eigener Seite.
function nichtGefunden(req, res) {
  res.status(404).type('html').send(seiteNichtGefunden());
}

// Fehler, die der Browser verursacht hat, zum Beispiel ein zu grosses oder
// kaputtes Formular. Der Formular-Parser von Express meldet sie mit einem
// Status zwischen 400 und 499 und expose = true.
function istAnfrageFehler(err) {
  const status = err && (err.status ?? err.statusCode);
  return Number.isInteger(status) && status >= 400 && status < 500 && err.expose === true;
}

// Ein Fehler ist aufgetreten. Nach aussen nur eine allgemeine Meldung,
// damit keine internen Details (Dateipfade, Daten) sichtbar werden.
// Express erkennt Fehler-Middleware an den vier Parametern, deshalb
// muss «next» stehen bleiben, auch wenn es selten gebraucht wird.
function fehlerBehandeln(err, req, res, next) {
  // Wurde die Antwort schon begonnen, kann keine Fehlerseite mehr folgen.
  // Dann bricht Express die Verbindung selbst ab.
  if (res.headersSent) {
    console.error('Unerwarteter Fehler:', err);
    return next(err);
  }

  if (istAnfrageFehler(err)) {
    // Kein Fehler im Programm: Ins Log kommt nur die Art, nie Formulardaten.
    console.warn('Anfrage abgelehnt:', err.status ?? err.statusCode, err.type ?? '');
    const status = err.status ?? err.statusCode;
    return res.status(status).type('html').send(seiteAnfrageFehler(status));
  }

  console.error('Unerwarteter Fehler:', err);
  res.status(500).type('html').send(seiteServerfehler());
}

module.exports = { nichtGefunden, fehlerBehandeln, istAnfrageFehler };
