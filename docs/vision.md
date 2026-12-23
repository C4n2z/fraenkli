# Produktvision Fränkli (Kurzfassung für Agents)

Hauptquelle ist die Confluence-Seite «Produktvision Fränkli». Diese Datei
ändert nur Can.

## Wofür
Fränkli wächst vom Haushaltsbudget zur persönlichen Finanz-Zentrale:
Budget, Rücklagen, Verträge, Versicherungen, Vermögen und Vorsorge an einem
Ort. Ziel: jederzeit wissen, wo wir stehen, warum ein Monat anders war und
was auf uns zukommt, ohne von Hand nachzurechnen.

## Für wen
- Can: Admin, legt an, ändert, bestätigt.
- Seine Frau: Viewer, eigenes Login, sieht alles ausser dem Admin-Bereich
  (Beiträge pro Person; die Summe darf sie sehen), ändert nichts. Nutzt
  vor allem das Handy.

## Leitplanken
- Echte Daten erst nach Etappe B. Bis dahin nur erfundene Testdaten.
- Die App schlägt vor, Can bestätigt. Nichts ändert sich ohne Bestätigung.
- Aktionen nach aussen (zum Beispiel E-Mails) nur auf Knopfdruck.
- Hochrechnungen sind Rechenwerkzeuge, keine Anlageberatung: mehrere
  Szenarien, Inflation berücksichtigt, Annahmen sichtbar.
- Etappe für Etappe. Jede Etappe bringt für sich Nutzen.
- Design nach `docs/design.md`.

## Etappen
- **A · Töpfe und Jahreskosten:** Jahresbetrag auf 12 Monate verteilen mit
  Fälligkeitsdatum; Töpfe (wie neon Spaces) mit Stand, Einzahlung als Ist,
  Entnahme nur mit Begründung, interne Schulden und Ausgleich; Posten
  bündeln (zum Beispiel Auto); Notiz zur Abweichung von Soll und Ist.
- **B · Fundament:** Datenbank, Login mit Rollen Admin und Viewer, Hosting
  auf Azure (eigener Tenant), Backups, Verschlüsselung. Danach echte Zahlen.
- **C · Kontoauszug-Import:** Buchungen erkennen und Posten oder Töpfen
  zuordnen, als Vorschlag; bei dauerhaft neuem Betrag neues Soll vorschlagen.
- **D · Verträge, Versicherungen, Rechnungen:** Verträge hochladen, Betrag,
  Fälligkeit und Kündigungsfrist auslesen, Erinnerungen; Rechnungen an
  Posten hängen und Abweichungen erklären lassen.
- **E · Vermögen und Vorsorge, Assistent:** Gesamtvermögen, Sparpläne,
  Hochrechnung, Pensionskasse, 3. Säule, AHV; Assistent bereitet zum
  Beispiel Schadenmeldungen vor. Offen: in Fränkli oder eigene App.

## Bereits auf dem Parkplatz
Mehrere Währungen; Überweisungen zwischen Töpfen hin und her; Ist-Eintrag
gezielt entfernen und Änderungsverlauf; Zusatzbild «sichtbarer Ausschnitt»;
Betragsfelder einheitlich.