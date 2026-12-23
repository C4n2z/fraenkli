# Spec 006b: Wer schuldet wem, Minus-Sperre und übersichtliche Töpfe

Status: Freigegeben von Can (23.12.2026)
Stand: 23.12.2026, nach Prüfung durch produkt-review
Etappe: A (siehe `docs/vision.md`), baut auf Spec 006 auf

## Ziel

Bei der Abnahme von Spec 006 sind Can drei Dinge aufgefallen:

1. Bei einer Entnahme fehlt, **wer das Geld zurückschuldet**. Beispiel: Der
   Space «Auto» ist leer, die Bremsen müssen bezahlt werden. Can nimmt das
   Geld aus «Rechtsschutz» und bezahlt über das gemeinsame Konto. Die Schuld
   hat aber der **Topf Auto**: «Auto schuldet Rechtsschutz CHF 200».
2. Ein Space bei neon kann **nicht ins Minus**. Fränkli darf das beim Erfassen
   auch nicht zulassen.
3. Die Detailseite eines Topfs ist **unübersichtlich**. Man sieht nicht sofort,
   was eine Einzahlung, eine bezahlte Rechnung oder eine Entnahme ist.

## Umfang

### Drin

1. Entnahme mit Pflichtfeld **«Wer schuldet es zurück?»**, Ausgleich mit
   **«Wer zahlt zurück?»**. Auch die schon offene Schuld beim Anlegen eines
   Topfs bekommt einen Schuldner.
2. Seite **«Interne Schulden»**, geordnet nach Schuldner.
3. **Sperre gegen Minus** beim Erfassen; der Hinweis aus Spec 006 bleibt nur
   für spätere Korrekturen.
4. **Neue Wörter, Farben und Symbole** für die Bewegungen und eine neu
   gegliederte Detailseite (Leitsätze 12 bis 15 in `docs/design.md`).
5. Nachträge zu Spec 006 (Entscheide von Can während der Umsetzung).

### Nicht drin

- Erkennen aus dem Kontoauszug (Etappe C)
- Externe Schulden an Personen ausserhalb des Haushalts (Spec 007, neue
  Nummerierung siehe «Nachträge»)
- Umbuchungen von Topf zu Topf ohne Schuld
- Teilweise Zuordnung einer Entnahme an mehrere Schuldner

## Begriffe (in der Oberfläche)

| Bisher | Neu in der Oberfläche | Bedeutung |
|---|---|---|
| Einzahlung (Ist) | **Eingezahlt** | Dauerauftrag in den Space |
| Auszahlung | **Rechnung bezahlt** | Geld aus dem Topf für seinen Zweck |
| Entnahme | **Ausgeliehen** | Geld aus dem Topf für etwas anderes, mit Schuldner |
| Ausgleich | **Zurückgezahlt** | Schuldner zahlt in den Topf zurück |
| – | **Schuldner** | Wer eine Entnahme zurückschuldet |

Im Code und im Datenmodell bleiben die bisherigen Namen
(`auszahlung`, `entnahme`, `ausgleich`).

## Datenmodell

Erweiterung von Spec 006:

```
Schuldner (Teil einer Bewegung oder des Topfs)
  art     'topf' | 'person' | 'konto' | 'sonstiges'
  id      bei 'topf': id eines anderen Topfs; bei 'person': id einer Person
          (Seite «Beiträge», Spec 005); sonst null
  text    bei 'sonstiges' Pflicht, 3–50 Zeichen; sonst leer

TopfBewegung
  ...            wie Spec 006
  schuldner      Pflicht bei 'entnahme' und 'ausgleich', sonst null

Topf
  ...            wie Spec 006
  startschuldner Pflicht, wenn startschuld > 0, sonst null
```

`konto` heisst in der Oberfläche «Gemeinsames Konto», `person` erscheint als
«Privat <Name>».

## Regeln

### Schuld pro Schuldner

- Schuld eines Schuldners S gegenüber Topf T = (startschuld von T, falls
  startschuldner = S) + Summe der Entnahmen aus T mit Schuldner S − Summe der
  Ausgleiche in T mit Schuldner S.
- Interne Schuld von T (wie Spec 006) = Summe über alle Schuldner.
- Ein Topf kann nicht sein eigener Schuldner sein.

### Ausgleich: wer zahlt zurück?

Auswahl nur unter den Schuldnern mit offener Schuld gegenüber diesem Topf.
Betrag höchstens die offene Schuld dieses Schuldners. Wirkung:

| Schuldner | Topf T (Gläubiger) | Schuldner selbst | Monatsbudget |
|---|---|---|---|
| anderer Topf A | Stand steigt | **Stand von A sinkt** um den Betrag | keine Wirkung |
| Gemeinsames Konto | Stand steigt | – | zählt zu «verplant» (wie Spec 006) |
| Privat Person | Stand steigt | – | keine Wirkung (privates Geld) |
| Sonstiges | Stand steigt | – | keine Wirkung |

Für «anderer Topf» gibt es **keine zweite gespeicherte Bewegung**: Der Stand
von A wird um alle Ausgleiche mit Schuldner A (in beliebigen Töpfen)
verringert. So bleibt Löschen einfach und stimmig. Auf der Detailseite von A
erscheint dieser Ausgleich trotzdem im Verlauf («Zurückgezahlt an
Rechtsschutz»).

### Sperre gegen Minus

- **Beim Erfassen von Hand** (Rechnung bezahlt, Ausgeliehen, und Zurückgezahlt
  durch einen anderen Topf): Würde der betroffene Topf mit den heute
  gespeicherten Daten in diesem oder einem späteren Monat unter CHF 0.00
  fallen, wird **nichts gespeichert**. Meldung am Feld mit Ausweg: «Im Topf
  Rechtsschutz liegen Ende Dezember 2026 nur CHF 200.00. Fehlt ein Ist?
  Ist eintragen ›» (Link zur Ist-Seite des genannten Monats, das Formular
  verliert dabei nichts Gespeichertes). Der genannte Monat ist der früheste,
  in dem es nicht reicht.
- Die Prüfung liegt in einer **reinen Funktion** (rechnet nur, speichert
  nichts). Spätere Importe aus dem Kontoauszug (Etappe C) verwenden sie nur
  für einen Hinweis und sperren nicht, weil Buchungen dort in beliebiger
  Reihenfolge kommen.
- **Der Hinweis aus Spec 006** («… wäre der Topf im Minus. Fehlt ein Ist
  oder eine Bewegung?») bleibt für Minus, das durch **spätere Korrekturen**
  entsteht (Ist gelöscht oder kleiner, Bewegung gelöscht).
- Ersetzt Spec 006 Kriterium 5 (dort wurde gespeichert).

### Löschen

- Eine Entnahme lässt sich nur löschen, wenn die Schuld dieses Schuldners
  danach nicht negativ wird (wie Spec 006, jetzt pro Schuldner).
- Ein Ausgleich durch einen anderen Topf lässt sich immer löschen; danach
  steigt der Stand des zahlenden Topfs wieder.
- Ein Posten, dessen Topf noch **offene Schulden hat oder schuldet**, lässt
  sich nicht löschen. Meldung: «Zuerst die offenen Schulden zurückzahlen oder
  löschen.» mit Link zur Seite «Interne Schulden».
- Dasselbe gilt für eine **Person** mit offener Schuld, sobald Personen
  gelöscht werden können (heute nicht möglich, Spec 005). Der Speicher lehnt
  das schon jetzt ab.

### Seite «Interne Schulden»

- Erreichbar über die Zeile «Interne Schulden CHF …» oben auf der Seite
  «Töpfe» (wird ein Link). Kein Navigationseintrag.
- Gruppiert **nach Schuldner**, alphabetisch, je mit Summe:
  «Auto schuldet CHF 250.00» und darunter «an Rechtsschutz CHF 200.00 ·
  an Kaution CHF 50.00». Jede Zeile führt zum Gläubiger-Topf.
- Oben die Summe aller internen Schulden. Ohne Schulden: ruhiger Satz «Keine
  internen Schulden.»

### Detailseite eines Topfs (neu gegliedert)

Drei sichtbar getrennte Bereiche (Leitsatz 13):

1. **Überblick:** Stand gross, darunter die Art und je nach Art «Reicht bis …»,
   «Bis … fehlen …» mit Vorschlag, Sparziel-Fortschritt oder der Minus-Hinweis.
   Darunter, falls vorhanden: «Diesem Topf schulden: Auto CHF 200.00» und
   «Dieser Topf schuldet: Rechtsschutz CHF 200.00».
2. **Aktionen:** genau ein Hauptknopf (Leitsatz 14): bei Art Rechnung
   «Rechnung bezahlt erfassen», sonst «Ausleihen». Die übrigen zurückhaltend:
   «Ausleihen ›» (bei Rechnung), «Zurückzahlen ›» (nur bei offener Schuld),
   «Topf bearbeiten ›».
3. **Verlauf nach Monat gegliedert**, neueste oben. Kopf jeder Gruppe:
   «Dezember 2026 · Stand CHF 180.00». Darunter die Zeilen dieses Monats mit
   **allen** Bewegungen inklusive der Einzahlungen aus dem Ist. Standardmässig
   die letzten 12 Monate, dazu «Ältere ›». Jede Zeile: Symbol, Wort, Betrag mit
   Vorzeichen, bei Ausgeliehen der Schuldner und die Begründung, bei
   Zurückgezahlt wer gezahlt hat. Unterscheidung durch **Farbe + Symbol + Wort**
   (Leitsatz 12), zum Beispiel:
   - Eingezahlt: grün, Pfeil nach unten in den Topf
   - Rechnung bezahlt: blau, Häkchen
   - Ausgeliehen: orange, Pfeil aus dem Topf
   - Zurückgezahlt (Geld kommt zurück in diesen Topf): grün, Pfeil zurück
   - Zurückgezahlt an … (dieser Topf zahlt einem anderen zurück): eigene
     Kombination, zum Beispiel grau-blau, Pfeil hinaus mit Ziel
   - Schon offen beim Start: letzte, ruhige Zeile ohne Betrag im Stand
   Die genauen Farben wählt der Plan nach `docs/design.md`; Kontraste sind Muss.
   «Löschen ›» steht klein in der Zeile.

### Formulare

- «Ausleihen»: Betrag, Monat, **«Wer schuldet es zurück?»** (Auswahl: andere
  Töpfe, Privat <Person> für jede Person der Seite «Beiträge», Gemeinsames
  Konto, Sonstiges mit Textfeld), Begründung (Pflicht, wie Spec 006).
- «Zurückzahlen»: **«Wer zahlt zurück?»** (nur Schuldner mit offener Schuld,
  mit Betrag in der Auswahl, zum Beispiel «Auto (offen CHF 200.00)»), Betrag,
  Monat.
- «Neuer Topf» und «Topf bearbeiten»: bei schon offener Schuld zusätzlich
  «Wer schuldet es zurück?».
- Fehlermeldungen am Feld wie bisher.

## Nachträge zu Spec 006 (Entscheide von Can)

- Hilfetext Startbetrag: beim Anlegen «Was heute schon im Space liegt.», beim
  Bearbeiten «Was zu Beginn des Startmonats im Space lag.»
- Ist im Fälligkeitsmonat eine Auszahlung erfasst, steht «Rechnung März 2027
  bezahlt» statt «Reicht bis …»; in der Liste «Rechnung · März 2027 bezahlt».
- Der Link «Auszahlung erfassen ›» in der Monatsansicht führt direkt zum
  Formular (nicht zur Detailseite). Im Ist-Formular gibt es keinen Link.
- Neue Nummerierung von Etappe A (ersetzt die Angaben im Ausblick von Spec
  006): 006b dieses Dokument, 007 Externe Schulden (Darlehen), 008 Bündel
  (Auto), 009 Notiz zur Abweichung.
- Texte zur Entnahme mit «ihr»: Hilfetext «Wofür habt ihr das Geld gebraucht?
  Das hilft euch später beim Zurückzahlen.», Meldung «Bitte eintragen, wofür
  ihr das Geld gebraucht habt.»

## Akzeptanzkriterien

Alle Daten erfunden. Personen «Alex» und «Sam» wie in Spec 005.

1. Topf Rechtsschutz Stand CHF 300.00, Topf Auto Stand CHF 0.00. Ausleihen aus
   Rechtsschutz CHF 200.00, Schuldner «Auto», Begründung «Bremsen» → Stand
   Rechtsschutz CHF 100.00, Auto bleibt CHF 0.00. «Interne Schulden» zeigt
   «Auto schuldet CHF 200.00 · an Rechtsschutz CHF 200.00».
2. Detailseite Rechtsschutz: «Diesem Topf schulden: Auto CHF 200.00».
   Detailseite Auto: «Dieser Topf schuldet: Rechtsschutz CHF 200.00».
3. Auto erhält später Ist CHF 150.00 (Stand CHF 150.00). Zurückzahlen in
   Rechtsschutz, «Wer zahlt zurück?» Auto, CHF 150.00 → Rechtsschutz CHF
   250.00, Auto CHF 0.00, Schuld Auto CHF 50.00. Monatsbudget unverändert.
4. Zurückzahlen durch Auto mit CHF 100.00, wenn Auto nur CHF 0.00 hat → nichts
   gespeichert, Meldung «Im Topf Auto liegen Ende … nur CHF 0.00.»
5. Zurückzahlen durch «Gemeinsames Konto» CHF 50.00 (bei einer Schuld des
   gemeinsamen Kontos) → zählt im Monat zu «verplant», Rest kleiner.
6. Zurückzahlen durch «Privat Alex» → Topf steigt, Monatsbudget unverändert.
7. Ausleihen CHF 500.00 bei Stand CHF 200.00 → nichts gespeichert, Meldung am
   Feld. Ebenso «Rechnung bezahlt» höher als der Stand.
8. Ein Ist im Januar löschen, sodass ein späterer Monat ins Minus fällt → der
   Hinweis aus Spec 006 erscheint (keine Sperre beim Löschen des Ist).
9. Schuldner «Sonstiges» ohne Text → Meldung am Feld. Topf als eigener
   Schuldner ist nicht wählbar.
10. «Zurückzahlen» bietet nur Schuldner mit offener Schuld an; Betrag über der
    offenen Schuld dieses Schuldners → Meldung.
11. Posten löschen, dessen Topf noch eine Schuld hat oder schuldet → nicht
    möglich, Meldung mit Link zu «Interne Schulden».
12. Ausgleich durch Topf Auto löschen → Stand Auto steigt wieder, Schuld steigt
    wieder.
13. Neuer Topf mit schon offener Schuld CHF 300.00 ohne Schuldner → Meldung.
14. Verlauf auf der Detailseite ist nach Monat gegliedert, mit Stand am
    Monatsende im Gruppenkopf, neueste oben, 12 Monate und «Ältere ›». Er zeigt
    Eingezahlt, Rechnung bezahlt, Ausgeliehen, Zurückgezahlt und Zurückgezahlt
    an … mit unterschiedlicher Farbe, Symbol und Wort. Auf der Detailseite gibt
    es genau einen Hauptknopf.
15. Sperre mit Ausweg: Die Meldung bei zu wenig Stand enthält den Link
    «Ist eintragen ›» zum genannten Monat.
16. Namen von Schuldnern, Personen und Begründungen mit Script werden als Text
    angezeigt. Unbekannte IDs liefern 404.
17. Alle Tests aus Spec 002, 004, 005 und 006 bleiben grün, ausser Spec 006
    Kriterium 5 (ersetzt durch Kriterium 7 hier).
18. Bilder: Testdaten mit Schulden von mindestens drei Schuldner-Arten; neue
    Ansichten «interne-schulden», «topf-detail» (neu gegliedert, mit allen
    vier Arten im Verlauf), «ausleihen-fehler», «zurueckzahlen» in
    `scripts/screenshot-teile/ansichten.js`. Der Fünf-Sekunden-Test des
    Design-Reviews ist für diese Ansichten bestanden.

## Hinweise für die Umsetzung

- Schuld pro Schuldner und Stand mit Ausgleichen anderer Töpfe in den reinen
  Funktionen von `src/toepfe.js`; der Speicher prüft Schuldner-Regeln selbst
  (wie in Spec 006 Teil 1b-2).
- Personen kommen aus dem Speicher der Seite «Beiträge»; keine Namen im Code.
- Keine neuen Pakete. PR-Grösse wie gewohnt unter ~500 Zeilen, selbst
  aufteilen (zum Beispiel: Regeln, Formulare, Seite «Interne Schulden»,
  Detailseite).

## Für Etappe B (bewusst entscheiden)

- Darf die Viewerin auf «Interne Schulden» Zeilen wie «Privat Alex schuldet …»
  sehen? Die Vision verbirgt heute nur die Beiträge pro Person. Entscheid
  bei der Rollen-Spec.

## Entscheide von Can (23.12.2026)

- Übernommen aus produkt-review: Verlauf nach Monat mit Stand; Person mit
  offener Schuld nicht löschbar; Sperre mit Ausweg «Ist eintragen ›» und nur
  Hinweis beim Import.
- Nicht übernommen: «Sonstiges» streichen. Can möchte «Sonstiges» mit eigenem
  Text behalten.

## Ausblick

- **Etappe C:** Eine Überweisung von einem Space aufs gemeinsame Konto ohne
  fällige Rechnung erkennt Fränkli als mögliche Entnahme und fragt «Wofür, und
  wer schuldet es zurück?».
