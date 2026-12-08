# Fränkli

Haushaltsbudget-App für zwei Personen: Einkommen und Ausgaben erfassen und auswerten.

## Status

In Entwicklung. Die erste Version läuft lokal; die Auslieferung in die Cloud folgt.

## Lokal starten

Voraussetzung: Node.js ab Version 20.

```bash
npm install   # Abhängigkeiten installieren (einmalig)
npm start     # Server starten
```

Danach im Browser öffnen: http://localhost:3000
Statusmeldung: http://localhost:3000/health

Anderer Port über die Umgebungsvariable `PORT`:

```powershell
# PowerShell
$env:PORT=4000; npm start
```

```bash
# Bash
PORT=4000 npm start
```

Tests ausführen:

```bash
npm test
```

## Regeln

Änderungen an main nur über Pull Request.