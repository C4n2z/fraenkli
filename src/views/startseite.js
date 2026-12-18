// Startseite. Bleibt bis PR B einfach; dann leitet / auf den Monat um.
//
// Bewusster Zwischenstand, von Can am 18.12.2026 entschieden: In A2a hat
// diese Seite noch keine Hauptaktion (Leitsatz 1), weil /budgetposten erst
// mit A2b existiert. A2b ergänzt den Hauptknopf «Budgetposten verwalten».

const { seite } = require('./layout');

function startseite() {
  return seite({
    inhalt: `    <h1>Fränkli</h1>
    <p>Haushaltsbudget für zwei Personen.</p>`,
  });
}

module.exports = { startseite };
