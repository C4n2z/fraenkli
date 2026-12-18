// Erstellt die Express-App mit allen Routen.
// Startet selbst keinen Server: das macht src/server.js.
// So können die Tests die App auf einem freien Port starten.
const path = require('node:path');
const express = require('express');
const { startseite } = require('./views/startseite');
const { nichtGefunden, fehlerBehandeln } = require('./fehlerbehandlung');

// Sicherheits-Header für jede Antwort.
// - Content-Security-Policy: Der Browser lädt nur Dateien von Fränkli selbst,
//   führt kein eingeschleustes Script und keinen Inline-Style aus, schickt
//   Formulare nur an Fränkli und zeigt Fränkli nicht in fremden Rahmen.
// - X-Content-Type-Options: Der Browser rät den Dateityp nicht selbst.
// - Referrer-Policy: Beim Verlassen der Seite wird keine Adresse weitergegeben.
const SICHERHEITS_HEADER = {
  'Content-Security-Policy':
    "default-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

// speicher: das Repository (siehe src/repository/speicher.js). Die Routen
//           für Budgetposten verwenden es ab Teil A2b.
// jetzt:    liefert das aktuelle Datum. Tests geben ein festes Datum vor.
function erstelleApp({ speicher, jetzt = () => new Date() } = {}) {
  if (!speicher) throw new TypeError('erstelleApp braucht einen Speicher');
  if (typeof jetzt !== 'function') throw new TypeError('jetzt muss eine Funktion sein');

  const app = express();

  // Nicht verraten, welche Server-Software läuft.
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set(SICHERHEITS_HEADER);
    next();
  });

  // CSS und andere feste Dateien. index: false verhindert, dass ein
  // Ordner als Seite ausgeliefert wird.
  app.use('/static', express.static(path.join(__dirname, '..', 'public'), { index: false }));

  app.get('/', (req, res) => {
    res.type('html').send(startseite());
  });

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(nichtGefunden);
  app.use(fehlerBehandeln);

  return app;
}

module.exports = { erstelleApp };
