# Spec 003: Design-Review mit Screenshots

Stand: 21.12.2026
Status: Freigegeben von Can

## Ziel

Der Agent `design-review` sieht bisher nur den Plan als Text. Fehler, die erst
im Browser entstehen, findet heute nur Can: zum Beispiel das «CHF», das vom
Eingabefeld überlappt wurde (PR #32). Mit dieser Spec bekommt der Ablauf
**Augen**: Nach dem Bauen entstehen Screenshots jeder Seite, und
`design-review` prüft sie gegen `docs/design.md`, bevor der PR entsteht.

## Umfang

### Drin

1. Playwright als **Entwicklungs-Paket** (devDependency). Als Browser dient das
   bereits installierte **Microsoft Edge**, es wird kein eigener Browser
   heruntergeladen.
2. Ein Befehl `npm run screenshots`, der Fränkli im Skript selbst startet,
   jede Seite in mehreren Grössen und Zuständen fotografiert und die Bilder
   in einen Ordner legt.
3. `design-review` prüft die Bilder (zweite Aufgabe neben dem Plan).
4. Anpassung von Ablauf und Berechtigungen, damit der Entwickler-Agent genau
   diesen einen Befehl ausführen darf.

### Nicht drin

- Screenshots in der Pipeline (GitHub Actions). Kommt erst, wenn es sich lokal
  bewährt hat.
- Automatischer Bildvergleich mit früheren Screenshots («visuelle
  Regressionstests»).
- Weitere Browser (Firefox, Safari/WebKit) oder ein heruntergeladener Chromium.
- Änderungen an der App selbst.

## Sicherheit

Entscheid von Can vom 18.12.2026 (siehe Confluence, Governance):

- Paketname exakt `@playwright/test`, Version fest (`--save-exact`),
  `package-lock.json` mit Prüfsummen.
- **Can installiert** das Paket selbst, mit `--ignore-scripts` (keine
  Installationsskripte). `npm install` und `npx` bleiben für Agents gesperrt.
- **Kein Browser-Download.** Playwright steuert das vorhandene Microsoft Edge
  (`channel: 'msedge'`) mit einem frischen, leeren Profil. Damit entfällt der
  Download-Weg, in dem die bekannte Lücke CVE-2025-59288 lag, und Edge bleibt
  über Windows Update aktuell.
- **Echtheit prüfen:** Nach der Installation `npm audit signatures`. Alle
  Pakete müssen gültige Registry-Signaturen haben, `@playwright/test` einen
  gültigen Herkunftsnachweis (Provenance). Das Ergebnis steht im PR.
- Die Screenshots zeigen nur **erfundene Testdaten**. Der Ordner
  `screenshots/` steht in `.gitignore` und kommt nie ins Repo.
- Das Skript öffnet nur Fränkli auf `127.0.0.1`. Keine Seiten aus dem Internet.
- Auf der Allowlist steht nur `Bash(npm run screenshots)`, kein allgemeines
  `npm run *`.

## Der Befehl `npm run screenshots`

- Startet Fränkli **im Skript** mit `erstelleApp`, einem frischen Speicher,
  einem festen Datum (Dezember 2026) und einem zufälligen freien Port.
  Kein `npm start`, kein Port 3000.
- Füllt den Speicher mit festen, erfundenen Posten, zum Beispiel «Miete»,
  «Lebensmittel», «Streaming», «Versicherung» (jährlich, März), mit einem
  überschrittenen Posten und einem Posten ohne Ist.
- Fotografiert jede Ansicht in **vier Grössen**:

| Name | Breite × Höhe |
|---|---|
| `handy` | 390 × 844 |
| `handy-schmal` | 320 × 700 |
| `handy-quer` | 844 × 390 |
| `laptop` | 1280 × 800 |

- Jedes Bild zeigt die **ganze Seite** (auch was erst beim Scrollen sichtbar
  wird).
- Legt die Bilder in `screenshots/` ab, mit Namen wie
  `monat-ueberschritten__handy.png`. Der Ordner wird vorher geleert.
- Schreibt am Ende eine Liste der erstellten Dateien. Bei einem Fehler endet
  der Befehl mit einem Fehlercode.
- Läuft in unter einer Minute.

### Ansichten

| Ansicht | Zustand |
|---|---|
| Monatsansicht | mit Posten, einer überschritten, einer ohne Ist |
| Monatsansicht | Monat ohne Posten |
| Ausgaben eintragen | normal |
| Ausgaben eintragen | Fokus im ersten Feld |
| Ausgaben eintragen | mit Fehler («abc») und Fokus im fehlerhaften Feld |
| Postenliste | mit geplanter Änderung («ab April 2027») |
| Neuer Posten | leer |
| Neuer Posten | mit Fehlern |
| Posten bearbeiten | normal |
| Posten löschen? | Bestätigung |
| Seite nicht gefunden | 404 |
| Tastatur | Monatsansicht mit Fokusring auf einer Postenzeile |

Kommt eine neue Seite dazu, gehört sie in diese Liste. Das gilt ab jetzt für
jede künftige Spec.

## design-review mit Bildern

`design-review` bekommt eine **zweite Aufgabe**. Die erste (Plan prüfen)
bleibt gleich.

**Aufgabe 2: Ergebnis prüfen.** Nach dem Bauen ruft der Entwickler
`npm run screenshots` auf und dann `design-review` mit dem Hinweis
«Bilder prüfen». `design-review` öffnet die Bilder in `screenshots/` (Lesen
genügt, kein neues Werkzeug) und prüft jede betroffene Ansicht in allen vier
Grössen auf:

- 🔒 **Muss:** Text überlappt, ist abgeschnitten oder ragt aus seinem Kasten;
  Elemente überdecken sich; Fokusring fehlt oder ist verdeckt; zu wenig
  Kontrast; Hauptaktion nicht erkennbar; Seite auf einer Grösse nicht
  bedienbar.
- 🧭 **Soll:** Abweichung vom Fränkli-Look in `docs/design.md`; ungleiche
  Abstände; Unruhe.

Jeder Fund nennt den **Dateinamen** des Bildes und die Stelle. Das Ergebnis
endet wie bisher mit genau einer Zeile `ERGEBNIS: …`.

## Ablauf (Änderung an CLAUDE.md)

Neu zwischen «bauen» und `review`:

1. … bauen, testen, lokal committen.
2. `npm run screenshots` ausführen.
3. `design-review` mit «Bilder prüfen» aufrufen. Bei NACHBESSERN beheben,
   committen, Schritt 2 und 3 wiederholen (höchstens 3 Runden).
4. Dann wie bisher `review`.

Die PR-Beschreibung nennt im Abschnitt `## Design-Review` beide Prüfungen
(Plan und Bilder).

## Akzeptanzkriterien

1. `npm run screenshots` erzeugt für jede Ansicht der Tabelle vier Bilder in
   `screenshots/` und endet mit Code 0.
2. Die Bilder enthalten nur die erfundenen Testdaten aus dem Skript.
3. `git status` zeigt nach dem Befehl keine neuen Dateien (Ordner ignoriert).
4. Der Befehl läuft ohne Netzwerkzugriff nach aussen und ohne Port 3000.
5. `npm test` bleibt gleich schnell und braucht weder Edge noch Playwright.
6. `npm audit signatures` meldet keine fehlenden oder ungültigen Signaturen.
7. Es wurde kein Browser heruntergeladen (kein Ordner `ms-playwright` im
   Benutzerverzeichnis durch diese Spec).
8. **Abnahmetest:** Auf einem Test-Branch wird absichtlich der alte
   CHF-Fehler aus PR #32 eingebaut. `design-review` mit «Bilder prüfen» meldet
   ihn als 🔴 mit Dateiname und `ERGEBNIS: NACHBESSERN`. Danach wird der
   Test-Branch verworfen.
9. Ohne Fehler auf allen Bildern gibt `design-review` `ERGEBNIS: FREIGABE`.

## Umsetzung

| Schritt | Wer | Was |
|---|---|---|
| 1 | Can | Spec 003, Playwright installieren (feste Version, `--ignore-scripts`), `npm audit signatures`, `.gitignore`, ein PR |
| 2 | Entwickler-Agent | Skript `npm run screenshots` mit Testdaten, PR |
| 3 | Can | `.claude/settings.json` (ein Befehl), `CLAUDE.md` (Ablauf), `.claude/agents/design-review.md` (Aufgabe 2), PR |
| 4 | gemeinsam | Abnahmetest mit dem absichtlichen CHF-Fehler |
