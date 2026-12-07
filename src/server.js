// Startet den Webserver. Der Port kommt aus der Umgebungsvariable PORT,
// ohne PORT gilt 3000.
const app = require('./app');

const port = process.env.PORT || 3000;

app.listen(port, () => {
  console.log(`Fränkli läuft auf Port ${port}`);
});
