// Startseite. Bleibt bis PR B einfach; dann leitet / auf den Monat um.

const { seite } = require('./layout');

function startseite() {
  return seite({
    inhalt: `    <h1>Fränkli</h1>
    <p>Haushaltsbudget für zwei Personen.</p>`,
  });
}

module.exports = { startseite };
