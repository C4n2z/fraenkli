// Seitengerüst, das jede Seite verwendet (Fränkli-Look, docs/design.md):
// - blauer Kopfbereich mit Logo, Seitentitel und optional einer Nebeninfo
// - weisses Blatt mit dem Inhalt der Seite
// - Navigation unten
//
// Unterseiten zeigen im Kopf den Seitentitel. Die Monatsansicht bringt einen
// eigenen Kopf mit (Monat, grosse Zahl, Kacheln) und gibt ihn als «kopf» mit.

const { escapeHtml } = require('./html');
const { logo } = require('./logo');
const { navigation } = require('./navigation');

// titel:     Seitentitel, im Kopfbereich (h1) und im Browser-Tab (wird escaped).
// nebeninfo: kurzer Text unter dem Titel, optional (wird escaped).
// inhalt:    fertiges HTML für das Blatt. Wer es erzeugt, muss selbst escapen.
// aktiv:     welcher Navigationseintrag aktiv ist ('uebersicht', 'budgetposten',
//            'toepfe' oder nichts).
// fehler:    true, wenn ein Formular Fehler hat. Der Tab-Titel beginnt dann
//            mit «Fehler: », damit Screenreader es sofort ansagen.
// kopf:      fertiges HTML für den Kopfbereich unter dem Logo, optional.
//            Ersetzt Titel und Nebeninfo im Kopf und muss selbst ein h1
//            enthalten. Der Titel gilt dann nur noch für den Browser-Tab.
function seite({ titel = '', nebeninfo = '', inhalt, aktiv = null, fehler = false, kopf = null }) {
  const tabTitel = `${fehler ? 'Fehler: ' : ''}${
    titel && titel !== 'Fränkli' ? `${escapeHtml(titel)} – Fränkli` : 'Fränkli'
  }`;
  const nebeninfoHtml = nebeninfo
    ? `\n      <p class="kopf-nebeninfo">${escapeHtml(nebeninfo)}</p>`
    : '';
  const kopfHtml = kopf ?? `<h1>${escapeHtml(titel || 'Fränkli')}</h1>${nebeninfoHtml}`;
  return `<!DOCTYPE html>
<html lang="de-CH">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light">
  <title>${tabTitel}</title>
  <link rel="stylesheet" href="/static/style.css">
</head>
<body>
  <header class="kopfzeile">
    <div class="kopfzeile-inhalt">
      ${logo()}
      ${kopfHtml}
    </div>
  </header>
  <main class="inhalt">
${inhalt}
  </main>
  ${navigation(aktiv)}
</body>
</html>
`;
}

module.exports = { seite };
