// Erstellt die Express-App mit allen Routen.
// Startet selbst keinen Server: das macht src/server.js.
// So können die Tests die App auf einem freien Port starten.
const express = require('express');

const app = express();

// Nicht verraten, welche Server-Software läuft.
app.disable('x-powered-by');

const startseite = `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fränkli</title>
</head>
<body>
  <h1>Fränkli</h1>
  <p>Haushaltsbudget für zwei Personen.</p>
</body>
</html>
`;

app.get('/', (req, res) => {
  res.type('html').send(startseite);
});

app.get('/health', (req, res) => {
  res.json({ status: 'kaputt' });
});

// Unbekannte Adressen: Express antwortet automatisch mit 404.

module.exports = app;
