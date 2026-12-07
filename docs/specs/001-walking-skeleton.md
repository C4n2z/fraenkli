# Spec 001: Walking Skeleton

## Ziel
Eine minimale, lauffähige Version von Fränkli, die technisch vollständig ist:
Server starten, Startseite anzeigen, Gesundheitsstatus melden, automatisch getestet.

## Umfang
- Webserver mit Node.js und Express
- Startseite unter /
- Statusmeldung unter /health
- Automatische Tests

## Nicht im Umfang
- Keine Datenbank
- Kein Login
- Kein Design über einfaches HTML hinaus

## Akzeptanzkriterien
1. Nach `npm install` startet `npm start` den Server.
2. Der Port kommt aus der Umgebungsvariable PORT. Ist sie nicht gesetzt, gilt Port 3000.
3. GET / antwortet mit Status 200 und einer HTML-Seite mit der Überschrift «Fränkli».
4. GET /health antwortet mit Status 200 und dem JSON {"status":"ok"}.
5. Eine unbekannte Adresse antwortet mit Status 404.
6. `npm test` prüft die Kriterien 3 bis 5 automatisch, und alle Tests sind grün.
7. Die README hat einen Abschnitt «Lokal starten» mit den nötigen Befehlen.

## Technische Vorgaben
- Möglichst wenige Pakete. Express ist erlaubt.
- Für Tests den eingebauten Test-Runner von Node.js verwenden (node --test).
- Die Datei package-lock.json wird mit committet.