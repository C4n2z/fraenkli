// Startet den Webserver. Der Port kommt aus der Umgebungsvariable PORT,
// ohne PORT gilt 3000.
// Die Daten liegen im Arbeitsspeicher: Nach einem Neustart ist alles leer.
const { erstelleApp } = require('./app');
const { erstelleSpeicher } = require('./repository/speicher');

const app = erstelleApp({ speicher: erstelleSpeicher() });
const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Fränkli läuft auf Port ${port}`);
});
