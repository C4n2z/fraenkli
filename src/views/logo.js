// Provisorisches Logo von Fränkli: eine Münze mit «F» und der Schriftzug.
//
// Das Logo ist selbst gezeichnet (kein Bild aus dem Internet) und liegt
// absichtlich in einer eigenen Datei. Für ein endgültiges Logo muss nur
// diese Datei ersetzt werden.
//
// - Der Link führt zur Startseite.
// - aria-label="Fränkli" ist der Alternativtext für Screenreader.
// - Die Grafik selbst ist mit aria-hidden versteckt, damit sie nicht
//   zusätzlich vorgelesen wird.

function logo() {
  return `<a class="logo" href="/" aria-label="Fränkli">
  <svg class="logo-muenze" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false">
    <circle cx="16" cy="16" r="15" fill="#2B6CB0"/>
    <circle cx="16" cy="16" r="12" fill="none" stroke="#FFFFFF" stroke-width="1"/>
    <path d="M12 8h9v3h-6v3.5h5V17h-5v7h-3z" fill="#FFFFFF"/>
  </svg>
  <span class="logo-text">Fränkli</span>
</a>`;
}

module.exports = { logo };
