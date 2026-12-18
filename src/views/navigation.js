// Navigation unten auf jeder Seite (Leitsatz 2: höchstens 5 Einträge).
//
// Der aktive Eintrag ist blau und fett und hat aria-current="page", damit
// Screenreader ihn ansagen. Die Symbole sind selbst gezeichnet und für
// Screenreader versteckt; der Text daneben reicht.

const SYMBOL_HAUS = `<svg class="nav-symbol" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

const SYMBOL_LISTE = `<svg class="nav-symbol" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><circle cx="5" cy="6" r="1.5" fill="currentColor"/><circle cx="5" cy="12" r="1.5" fill="currentColor"/><circle cx="5" cy="18" r="1.5" fill="currentColor"/><path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

const EINTRAEGE = [
  { schluessel: 'uebersicht', text: 'Übersicht', adresse: '/', symbol: SYMBOL_HAUS },
  { schluessel: 'budgetposten', text: 'Budgetposten', adresse: '/budgetposten', symbol: SYMBOL_LISTE },
];

// aktiv: Schlüssel des aktiven Eintrags oder null (zum Beispiel auf der 404-Seite).
function navigation(aktiv = null) {
  const punkte = EINTRAEGE.map((e) => {
    const aktuell = e.schluessel === aktiv ? ' aria-current="page"' : '';
    return `      <li><a class="nav-link" href="${e.adresse}"${aktuell}>${e.symbol}<span>${e.text}</span></a></li>`;
  }).join('\n');
  return `<nav class="navigation" aria-label="Hauptnavigation">
    <ul class="nav-liste">
${punkte}
    </ul>
  </nav>`;
}

module.exports = { navigation, EINTRAEGE };
