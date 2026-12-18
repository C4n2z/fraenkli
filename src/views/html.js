// Hilfen für das Erzeugen von HTML.
//
// Jeder Wert, der von aussen kommt (zum Beispiel ein Name aus einem
// Formular), muss vor der Ausgabe durch escapeHtml. Sonst könnte jemand
// mit einem Namen wie <script>…</script> Code im Browser ausführen (XSS).

const ERSATZ = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

// Ersetzt die fünf Zeichen, die in HTML eine Bedeutung haben.
// null und undefined werden zu einem leeren Text.
function escapeHtml(wert) {
  if (wert === null || wert === undefined) return '';
  return String(wert).replace(/[&<>"']/g, (zeichen) => ERSATZ[zeichen]);
}

module.exports = { escapeHtml };
