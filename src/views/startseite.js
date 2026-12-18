// Startseite. Bleibt bis PR B einfach; dann leitet / auf den Monat um.
// Hauptaktion (Leitsatz 1): «Budgetposten verwalten». Ohne Plus, weil der
// Knopf nichts anlegt.

const { seite } = require('./layout');

function startseite() {
  return seite({
    titel: 'Fränkli',
    nebeninfo: 'Haushaltsbudget für zwei Personen.',
    aktiv: 'uebersicht',
    inhalt: `    <a class="knopf knopf-haupt" href="/budgetposten">Budgetposten verwalten<span class="knopf-pfeil" aria-hidden="true">›</span></a>
    <p class="nebentext">Hier legst du fest, wofür ihr jeden Monat wie viel ausgeben wollt.</p>`,
  });
}

module.exports = { startseite };
