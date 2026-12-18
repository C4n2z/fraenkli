// Seitengerüst, das jede Seite verwendet: Kopf mit Titel und CSS,
// Kopfzeile mit Logo und der Inhalt der Seite.

const { escapeHtml } = require('./html');
const { logo } = require('./logo');

// titel: Text für den Browser-Tab (wird escaped). Ohne Titel nur «Fränkli».
// inhalt: fertiges HTML der Seite. Wer es erzeugt, muss selbst escapen.
function seite({ titel = '', inhalt }) {
  const tabTitel = titel ? `${escapeHtml(titel)} – Fränkli` : 'Fränkli';
  return `<!DOCTYPE html>
<html lang="de-CH">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <title>${tabTitel}</title>
  <link rel="stylesheet" href="/static/style.css">
</head>
<body>
  <header class="kopfzeile">
    <div class="kopfzeile-inhalt">
      ${logo()}
    </div>
  </header>
  <main class="inhalt">
${inhalt}
  </main>
</body>
</html>
`;
}

module.exports = { seite };
