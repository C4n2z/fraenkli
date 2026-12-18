# Spec 002: Budgetposten und Monatsansicht

Status: Entwurf
Stand: 18.12.2026

## Ziel

Can und seine Frau pflegen ihr Haushaltsbudget heute in Excel: eine Liste von
Budgetposten mit Soll-Betrag und pro Monat ein kopiertes Blatt mit Soll, Ist
und Differenz. Fränkli ersetzt das Kopieren: Budgetposten werden **einmal**
gepflegt, jeder Monat zeigt automatisch Soll gegen Ist.

Das Ist wird in dieser Version von Hand eingetragen. Ein Bank-Import folgt in
einer späteren Spec.

## Umfang

### Drin

1. Budgetposten anlegen, ändern und löschen.
2. Monatsansicht mit Soll, Ist und «Übrig» pro Posten und einer Summe.
3. Zwischen Monaten blättern.
4. Ist pro Posten und Monat von Hand eintragen und ändern.
5. Kopfzeile mit provisorischem Fränkli-Logo.

### Nicht drin

- Bank-Import und automatische Zuordnung
- Mehrere Konten
- Einnahmen
- Mehrere Währungen (das Datenmodell ist aber vorbereitet)
- Verlauf von Name, Zyklus und Fälligkeitsmonat (nur das Soll hat einen Verlauf)
- Endgültiges Logo und Farbkonzept
- Anmeldung, Datenbank, Betrieb im Internet
- Diagramme, Export, Kategorien oder Gruppen von Posten

## Begriffe

| Begriff | Bedeutung |
|---|---|
| Budgetposten | Ein geplanter Ausgabenbereich, zum Beispiel «Miete» |
| Soll | Geplanter Betrag eines Postens, gültig ab einem bestimmten Monat |
| Soll-Stand | Ein Soll-Betrag mit dem Monat, ab dem er gilt |
| Zyklus | `monatlich` oder `jaehrlich` (dann mit Fälligkeitsmonat 1–12) |
| Ist | Tatsächlich ausgegebener Betrag eines Postens in einem Monat |
| Übrig | Soll minus Ist. Positiv heisst noch verfügbar, negativ heisst überschritten |

In der Oberfläche heisst es «Übrig», nicht «Delta» (Leitsatz 7: Alltagssprache).

## Datenmodell

Beträge werden immer als **ganze Rappen** mit **Währungscode** gespeichert.
Beispiel: CHF 1'250.50 → `{ rappen: 125050, waehrung: 'CHF' }`.
In dieser Version gibt es nur `CHF`.

```
Budgetposten
  id               Text (zufällig, eindeutig)
  name             Text, 1–50 Zeichen
  sollStaende      Liste von SollStand, mindestens einer
  zyklus           'monatlich' | 'jaehrlich'
  faelligkeitsmonat  1–12, nur bei 'jaehrlich', sonst leer

SollStand
  abMonat          'JJJJ-MM'
  betrag           { rappen: Ganzzahl > 0, waehrung: 'CHF' }

IstEintrag
  postenId         Verweis auf Budgetposten
  monat            'JJJJ-MM', zum Beispiel '2026-12'
  betrag           { rappen: Ganzzahl >= 0, waehrung: 'CHF' }
```

Pro Posten und Monat gibt es höchstens einen IstEintrag.
Pro Posten und `abMonat` gibt es höchstens einen SollStand.

**Welches Soll gilt in einem Monat?** Der SollStand mit dem spätesten
`abMonat`, der kleiner oder gleich dem angezeigten Monat ist. Gibt es keinen,
existiert der Posten in diesem Monat noch nicht und wird nicht angezeigt.

### Speicher

- Zugriff nur über ein **Repository** (zum Beispiel `src/repository/`) mit
  klaren Funktionen wie `postenAlle()`, `postenSpeichern()`, `istSetzen()`.
- Umsetzung in dieser Version: im Arbeitsspeicher. Nach einem Neustart ist
  alles leer. Das ist gewollt.
- Später wird nur das Repository gegen eine Datenbank getauscht.

## Regeln

### Budgetposten

- Name: Pflicht, 1–50 Zeichen nach Entfernen von Leerzeichen am Anfang und Ende.
  Gross-/Kleinschreibung zählt nicht beim Vergleich: zwei Posten dürfen nicht
  gleich heissen.
- Soll: Pflicht, grösser als 0, höchstens CHF 1'000'000.00, höchstens 2
  Nachkommastellen.
- Eingabe von Beträgen akzeptiert `1250.50`, `1250,50`, `1'250.50` und `1250`.
  Alles andere ist ein Fehler.
- Zyklus `jaehrlich` braucht einen Fälligkeitsmonat. Bei `monatlich` wird ein
  mitgeschickter Fälligkeitsmonat ignoriert.
- Beim Anlegen gibt man an, ab welchem Monat der Posten gilt. Vorgabe ist der
  aktuelle Monat. Davor erscheint der Posten nicht.
- Ein neues Soll gilt **ab einem gewählten Monat** (Vorgabe: aktueller Monat).
  Frühere Monate behalten ihr bisheriges Soll. So bleiben vergangene Monate
  unverändert, und eine bekannte Erhöhung (zum Beispiel Miete ab April) kann
  im Voraus erfasst werden. Gibt es für diesen Monat schon einen SollStand,
  wird er ersetzt.
- Name, Zyklus und Fälligkeitsmonat gelten ohne Verlauf für alle Monate. Das
  ist eine bewusste Vereinfachung dieser Version.
- Die Liste der Budgetposten zeigt pro Posten das aktuell gültige Soll und,
  falls vorhanden, eine geplante Änderung («ab April 2027: CHF 1'600.00»).
- Löschen braucht eine Bestätigung. Dabei werden auch alle Ist-Einträge dieses
  Postens gelöscht. Die Bestätigung sagt das deutlich.

### Monatsansicht

- Zeigt alle monatlichen Posten und alle jährlichen Posten, deren
  Fälligkeitsmonat dem angezeigten Monat entspricht.
- Reihenfolge: alphabetisch nach Name.
- Pro Posten: Name, Soll, Ist, Übrig. Fehlt ein Ist, steht «–» und Übrig ist
  gleich dem Soll.
- Summenzeile: Summe Soll, Summe Ist, Summe Übrig.
- Überschrittene Posten (Übrig < 0) sind erkennbar markiert, ruhig und ohne
  Alarmstimmung (Leitsatz 10).
- Ohne Angabe wird der aktuelle Monat angezeigt.
- Blättern zum Vor- und Folgemonat ist immer möglich, auch über Jahresgrenzen.
- Ein ungültiger Monat in der Adresse (zum Beispiel `2026-13`) führt zu 404.

### Ist eintragen

- Pro Posten und Monat ein Betrag, grösser oder gleich 0, gleiche Eingabeformate
  und Obergrenze wie beim Soll.
- Ein leeres Feld löscht den Ist-Eintrag (zurück zu «–»).

### Kopfzeile und Logo

- Jede Seite hat eine Kopfzeile mit einem provisorischen Logo: Schriftzug
  «Fränkli» und ein einfaches, selbst gezeichnetes Symbol (zum Beispiel eine
  Münze als Kreis). Kein Bild aus dem Internet, keine Ähnlichkeit mit Logos
  von Banken oder anderen Marken.
- Das Logo liegt in einer eigenen Datei (zum Beispiel `src/views/logo.js` oder
  eine SVG-Datei), damit es später mit einem Handgriff ersetzt werden kann.
- Das Logo führt zur Startseite und hat einen Alternativtext «Fränkli».

### Darstellung von Beträgen

Immer mit Währung und im gleichen Format: `CHF 1'250.50`, `CHF 0.00`,
`CHF -45.00` (Leitsatz 11).

## Seiten und Adressen

Serverseitig gerendertes HTML wie bisher. Formulare nach dem Muster
**Post/Redirect/Get**: Nach erfolgreichem Speichern wird umgeleitet, damit ein
Neuladen nichts doppelt speichert.

| Methode | Adresse | Zweck |
|---|---|---|
| GET | `/` | Leitet auf den aktuellen Monat um |
| GET | `/monat/JJJJ-MM` | Monatsansicht |
| POST | `/monat/JJJJ-MM/ist` | Ist-Beträge eines Monats speichern |
| GET | `/budgetposten` | Liste aller Posten |
| GET | `/budgetposten/neu` | Formular neuer Posten |
| POST | `/budgetposten` | Neuen Posten speichern |
| GET | `/budgetposten/:id/bearbeiten` | Formular Posten ändern |
| POST | `/budgetposten/:id` | Änderung speichern |
| GET | `/budgetposten/:id/loeschen` | Bestätigungsseite |
| POST | `/budgetposten/:id/loeschen` | Löschen ausführen |
| GET | `/health` | Unverändert |

Unbekannte `:id` → 404. Bei Fehlern in Formularen wird das Formular erneut
angezeigt, mit den eingegebenen Werten und einer verständlichen Meldung direkt
am betroffenen Feld (Status 400).

Die genaue Gestaltung schlägt der Entwickler im Plan mit Seitenskizze vor.
Sie wird vom `design-review` gegen `docs/design.md` geprüft.

## Sicherheit

- Alle Ausgaben von Benutzereingaben werden HTML-escaped (Schutz vor XSS).
- Alle Eingaben werden auf dem Server geprüft, nicht nur im Browser.
- Formulardaten haben eine Grössenbegrenzung.
- Keine neuen Pakete ohne Begründung im Plan.
- Keine echten Finanzdaten, auch nicht in Tests oder Beispielen. Testdaten
  verwenden erfundene Posten wie «Miete», «Lebensmittel», «Streaming».
- Bekannte Lücke, bewusst offen bis Phase 5: kein Schutz vor CSRF und keine
  Anmeldung. Die App läuft bis dahin nur lokal.

## Akzeptanzkriterien

1. Ein neuer Posten «Miete», CHF 1'500.00, monatlich, gültig ab Dezember 2026,
   erscheint in der Liste und in jedem Monat ab Dezember 2026, aber nicht im
   November 2026.
2. Ein Posten «Versicherung», CHF 600.00, jährlich, fällig im März, gültig ab
   Januar 2027, erscheint nur im März, in jedem Jahr ab 2027.
3. Ein Name, der schon existiert (auch in anderer Gross-/Kleinschreibung),
   wird abgelehnt.
4. Ungültige Beträge (`abc`, `0`, `-5`, `12.345`, über CHF 1'000'000.00)
   werden mit einer Meldung am Feld abgelehnt; die Eingaben bleiben erhalten.
5. Wird bei «Lebensmittel» (Soll CHF 600.00) für Dezember 2026 ein Ist von
   CHF 645.00 eingetragen, zeigt Dezember Übrig `CHF -45.00` und markiert den
   Posten als überschritten. November bleibt unverändert.
6. Die Summenzeile stimmt für Soll, Ist und Übrig.
7. Ein leeres Ist-Feld setzt den Monat für diesen Posten zurück auf «–».
8. Löschen eines Postens fragt nach und entfernt danach Posten und alle seine
   Ist-Einträge.
9. Ein Name wie `<script>alert(1)</script>` wird als Text angezeigt, nicht
   ausgeführt.
10. `/monat/2026-13` und `/budgetposten/gibt-es-nicht` liefern 404.
11. Von Dezember 2026 führt «Folgemonat» zu Januar 2027.
12. `/` leitet auf den aktuellen Monat um. `/health` funktioniert unverändert.
13. Alle Beträge erscheinen im Format `CHF 1'250.50`.
14. Wird das Soll von «Miete» ab April 2027 auf CHF 1'600.00 geändert, zeigen
    Dezember 2026 bis März 2027 weiterhin CHF 1'500.00, ab April 2027
    CHF 1'600.00. Die Postenliste zeigt die geplante Änderung.
15. Jede Seite zeigt die Kopfzeile mit dem provisorischen Logo, das zur
    Startseite führt und den Alternativtext «Fränkli» hat.

## Tests

- Jedes Akzeptanzkriterium hat mindestens einen automatischen Test.
- Zusätzlich Einzeltests für das Umrechnen von Eingaben in Rappen und für die
  Formatierung von Beträgen, inklusive Randfällen (`0`, `0.05`, `1'000'000`).
- Tests verwenden nur erfundene Daten und ein frisches Repository pro Test.

## Umsetzung in zwei PRs

Damit jeder PR in 10 bis 15 Minuten prüfbar bleibt:

- **PR A:** Datenmodell, Repository, Beträge (Umrechnen und Formatieren),
  Soll-Verlauf, Budgetposten anlegen, ändern, löschen, Kopfzeile mit Logo.
  Kriterien 1–4, 8, 9, 13, 14 (Teil Postenliste), 15.
- **PR B:** Monatsansicht, Blättern, Ist eintragen, Umleitung von `/`.
  Kriterien 5–7, 10–12, 14 (Teil Monatsansicht).

Für jeden PR gilt der Ablauf aus `CLAUDE.md` (Plan mit Skizze, `design-review`,
Freigabe durch Can, bauen, `review`, PR, Can merged).
