# CLAUDE.md – Regeln für Fränkli

## Projekt
Fränkli ist eine private Haushaltsbudget-App für zwei Personen: Einkommen und Ausgaben erfassen und auswerten.
Die App verarbeitet sensible Finanzdaten. Sicherheit und Datenschutz haben Vorrang vor Geschwindigkeit.
Der Besitzer prüft jede Änderung selbst, bevor sie in main kommt.
Geplanter Stack: Node.js, Express, serverseitig gerendertes HTML, SQL-Datenbank. Hosting später in Azure.

## Arbeitsweise
- Nie auf main arbeiten. Für jede Aufgabe einen eigenen Branch: feature/, fix/, docs/ oder chore/.
- Kleine Schritte: ein Pull Request pro Aufgabe, in 10 bis 15 Minuten prüfbar.
- Vor dem Bauen einen kurzen Plan zeigen und auf Freigabe warten.
- Commit-Nachrichten: kurz, auf Deutsch, als Befehl formuliert (z. B. «Startseite hinzufügen»).
- Pull-Request-Beschreibung immer nach der Vorlage .github/pull_request_template.md, mit den Überschriften ## Was, ## Warum, ## Wie getestet und ## Risiken / offene Punkte.
- Änderungen so erklären, dass ein Einsteiger sie versteht.

## Sicherheit
- Nie Secrets, Passwörter, Tokens oder echte Daten in Dateien, Commits, Logs oder Pull-Request-Texte schreiben.
- Secrets nur über Umgebungsvariablen. Die Datei .env bleibt in der .gitignore.
- Keine neuen npm-Pakete ohne Begründung im Pull Request. Wenn nötig, nur bewährte, verbreitete Pakete.
- Datenbankabfragen nur parametrisiert, nie mit zusammengesetzten Strings.
- Tests nie abschwächen oder löschen, um sie grün zu bekommen.
- Keine Änderungen an .github/workflows, Rulesets oder Repo-Einstellungen ohne ausdrückliche Anweisung.
- Kein git push --force und kein direktes Löschen von Branches.

## Tests
- Jede neue Funktion bekommt mindestens einen Test.
- Vor jedem Commit die Tests lokal ausführen.

## Ablauf mit Review-Agent

Für jede Code-Änderung gilt dieser Ablauf:

1. Plan zeigen und auf Freigabe von Can warten.
2. Auf einem Feature-Branch bauen, Tests schreiben, `npm test` ausführen, lokal committen.
3. Den Subagent `review` aufrufen. Er prüft `git diff main...HEAD`.
4. Bei `ERGEBNIS: NACHBESSERN`: alle 🔴 und 🟡 beheben, committen, `review` erneut aufrufen.
5. Höchstens 3 Review-Runden. Ist danach noch ein 🔴 offen: anhalten, nicht pushen, Can fragen.
6. Bei `ERGEBNIS: FREIGABE`: Branch pushen (`git push -u origin <branch>`) und PR mit `gh pr create` erstellen. Die PR-Beschreibung folgt der Vorlage und hat zusätzlich den Abschnitt `## Review-Agent` mit Anzahl Runden, Funden, Behebungen und offenen Punkten.
7. Nie mergen. Das Mergen macht nur Can.
8. Bei `ERGEBNIS: ABLEHNEN`: anhalten und Can fragen.