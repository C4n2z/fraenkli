# Spec 005: Gemeinsamer Beitrag und Restposten

Status: Freigegeben von Can (23.12.2026)
Stand: 23.12.2026, nach Prüfung durch produkt-review
Etappe: A (siehe `docs/vision.md`)

## Ziel

Can und seine Frau zahlen jeden Monat einen festen Betrag aufs gemeinsame
Konto. Davon gehen die geplanten Posten weg (Miete, Monatsanteile der
Versicherungen, Strom …). **Was übrig bleibt, ist das Budget für
Lebensmittel.**

Heute rechnet Can das von Hand nach: Wird eine Versicherung teurer, nimmt er
den Betrag beim Lebensmittelbudget weg. Fränkli soll das selbst rechnen:
**Lebensmittel bekommt automatisch den Rest.**

Wie viel jede Person einzahlt, sieht später nur der Admin (Can). Die Summe
dürfen alle sehen.

## Umfang

### Drin

1. Seite «Beiträge»: Personen erfassen, die aufs gemeinsame Konto einzahlen,
   jede mit einem monatlichen Beitrag und Verlauf («gilt ab Monat»).
2. Gemeinsamer Beitrag eines Monats = Summe der Beiträge aller Personen.
3. Ein Budgetposten kann ab einem Monat «den Rest bekommen»
   (Restposten, gedacht für Lebensmittel).
4. Soll des Restpostens = gemeinsamer Beitrag minus Monats-Soll aller
   anderen Posten im selben Monat.
5. Monatsansicht zeigt Beitrag, Verplantes und Rest verständlich an, mit
   ruhigem Hinweis, wenn mehr verplant als eingezahlt ist. Ein Fehlbetrag
   erscheint nur einmal, nie als Minus-Soll.

### Nicht drin

- Rollen und Login: Die Seite «Beiträge» ist in dieser Version für jeden
  sichtbar, der Fränkli öffnet (Fränkli läuft nur lokal mit Testdaten). Die
  Sperre für den Viewer kommt mit Etappe B (siehe «Anforderung für Etappe B»).
- Personen löschen (umbenennen und Beitrag auf CHF 0.00 setzen genügt vorerst)
- Mehrere Restposten oder Aufteilen des Rests (zum Beispiel halb Lebensmittel,
  halb Urlaub)
- Einnahmen ausser den Beiträgen (Lohn, Rückerstattungen …)
- Töpfe, Bündel, Notizen (Spec 006 bis 008)

## Begriffe

| Begriff | Bedeutung |
|---|---|
| Person | Jemand, der aufs gemeinsame Konto einzahlt |
| Beitrag | Monatlicher Betrag einer Person, gültig ab einem Monat |
| Gemeinsamer Beitrag | Summe aller Beiträge in einem Monat |
| Verplant | Summe der Monats-Solls aller Posten ausser dem Restposten. Ab Spec 006 kommen Einzahlungen in Töpfe ohne eigenen Posten dazu (zum Beispiel Urlaub) |
| Restposten | Der Posten, der den Rest bekommt (Lebensmittel) |
| Rest | Gemeinsamer Beitrag minus Verplant, nie unter CHF 0.00. Das Soll des Restpostens |
| Fehlbetrag | Wie viel mehr verplant als eingezahlt ist, falls Verplant grösser als der Beitrag ist |

## Datenmodell

```
Person
  id                Text (zufällig, eindeutig)
  name              Text, 1–30 Zeichen, eindeutig (Gross-/Kleinschreibung
                    zählt nicht), ohne Verlauf
  beitragsStaende   Liste, mindestens einer, nach abMonat sortiert

BeitragsStand
  abMonat           'JJJJ-MM'
  betrag            { rappen: Ganzzahl >= 0, waehrung: 'CHF' }
```

Erweiterung des SollStands aus Spec 004:

```
SollStand
  ...               wie Spec 004
  rest              true | false
                    true: Der Posten bekommt ab abMonat den Rest. Dann gilt
                    zyklus 'monatlich', betrag ist null, faelligkeitsmonat
                    und ansparen sind null.
```

So hat «bekommt den Rest» denselben Verlauf wie Betrag und Rhythmus: Wird
Lebensmittel ab Februar zum Restposten, bleibt sein bisheriges Soll im Januar
unverändert.

Höchstens **ein** Budgetposten darf überhaupt Soll-Stände mit `rest: true`
haben.

Speicher wie bisher nur über das Repository, im Arbeitsspeicher.

## Regeln

### Beiträge

- Person anlegen: Name und Beitrag, gilt ab Monat (Vorgabe: aktueller Monat).
- Beitrag ändern ab einem Monat, wie beim Soll: gleicher Betrag erzeugt
  nichts Neues, frühere Monate bleiben, gibt es für den Monat schon einen
  Stand, wird er ersetzt.
- Betrag: grösser oder gleich 0, höchstens CHF 1'000'000.00, gleiche
  Eingabeformate wie beim Soll. CHF 0.00 heisst: zahlt in diesem Monat nichts.
- Beitrag einer Person in einem Monat: der Stand mit dem spätesten
  `abMonat` ≤ Monat; gibt es keinen, zählt sie in diesem Monat nicht.
- **Gemeinsamer Beitrag** eines Monats: Summe der Beiträge aller Personen.
  Zahlt in einem Monat niemand etwas ein (keine Person mit geltendem Stand),
  gibt es keinen gemeinsamen Beitrag (nicht CHF 0.00).

### Restposten

- Im Formular eines Budgetpostens gibt es bei «Wie oft?» eine fünfte Wahl:
  **«Bekommt den Rest»** mit Hilfetext «Fränkli rechnet: Beiträge minus alle
  anderen Posten. Gedacht für Lebensmittel. Posten ohne monatliches Ansparen
  machen den Rest in ihrem Fälligkeitsmonat kleiner.» Bei dieser Wahl braucht
  es keinen Betrag und keine Fälligkeit; mitgeschickte Werte werden
  ignoriert.
- Hat schon ein anderer Posten Soll-Stände mit «Bekommt den Rest», ist die Wahl
  nicht möglich: Meldung am Feld «Nur ein Posten kann den Rest bekommen. Das
  ist schon «Lebensmittel».»
- Wechsel weg vom Rest (zum Beispiel ab Juni wieder fester Betrag) geht wie
  jeder Soll-Stand-Wechsel ab einem Monat.

### Soll des Restpostens in einem Monat

- **Verplant** = Summe der Monats-Solls (Spec 004, `monatsSoll`) aller
  anderen Posten, die in diesem Monat erscheinen.
- **Rest** = gemeinsamer Beitrag minus Verplant, **aber nie unter CHF 0.00**.
  Das ist das Soll des Restpostens.
- **Fehlbetrag** = Verplant minus gemeinsamer Beitrag, falls das positiv ist.
  Er wird nur an einer Stelle gezeigt (Kopf der Monatsansicht), nicht als
  Minus-Soll und nicht doppelt im «Übrig».
- **So gewollt:** Posten ohne Ansparen (Spec 004) zählen nur in ihrem
  Fälligkeitsmonat zu Verplant. Lebensmittel trägt diese Schwankung, denn das
  Geld fehlt in dem Monat wirklich. Wer das nicht will, wählt beim Posten
  «Monatlich ansparen».
- Gibt es keinen gemeinsamen Beitrag, hat der Restposten kein Soll: Anzeige
  «–» mit Hinweis «Noch keine Beiträge erfasst» und Link zur Seite «Beiträge».
- Die Berechnung liegt in **einer** Funktion, die `monatsSoll` aus Spec 004
  verwendet. Sie soll so gebaut sein, dass Spec 006 weitere verplante Beträge
  (Einzahlungen in Töpfe ohne eigenen Posten) dazugeben kann, ohne sie
  umzuschreiben. Zum Beispiel: eine Funktion für Verplant und eine, die aus
  Beitrag und Verplant Rest und Fehlbetrag rechnet.

### Monatsansicht

- Der Restposten steht in der Liste wie jeder andere Posten (alphabetisch),
  mit Soll = Rest, Ist, Übrig. Nebeninfo: «Bekommt den Rest».
- Im Kopf zusätzlich eine ruhige Zeile: «Beiträge CHF 5'000.00 · verplant
  CHF 4'200.00 · Rest CHF 800.00». Ohne Beiträge entfällt die Zeile.
- Die Kopfzeile «Beiträge …» ist ein Link zur Seite «Beiträge».
- Summe Soll im Kopf = Verplant + Rest. Ohne Fehlbetrag ist das gleich dem
  gemeinsamen Beitrag, mit Fehlbetrag gleich Verplant.
- **Fehlbetrag:** Soll des Restpostens CHF 0.00, und im Kopf ein ruhiger,
  deutlicher Hinweis «Ihr habt CHF 120.00 mehr verplant als eingezahlt.»
  Ruhig wie bei «überschritten» (Leitsatz 10), ohne Alarm.

### Ist-Seite

- Der Restposten hat ein Ist-Feld wie jeder Posten. Hilfetext «Geplant:
  CHF 800.00 (Rest)» bzw. ohne Beiträge «Geplant: noch kein Rest berechnet».

### Postenliste

- Restposten: Nebenzeile «Bekommt den Rest», kein Betrag.

### Seite «Beiträge»

- **Kein Eintrag in der Navigation** (die Leiste bleibt frei für Bereiche,
  die oft gebraucht werden, zum Beispiel Töpfe). Erreichbar über die
  Kopfzeile «Beiträge …» der Monatsansicht, über den Link im Hinweis «Noch
  keine Beiträge erfasst» und über einen zurückhaltenden Link «Beiträge» oben
  auf der Seite «Budgetposten».
- Oben der Hinweis «Admin-Bereich: Später nur für dich sichtbar.»
- Liste der Personen mit aktuellem Beitrag und geplanter Änderung
  («ab April 2027: CHF 2'700.00»), darunter die Summe «Gemeinsamer Beitrag».
- Hauptaktion «Person hinzufügen». Name antippen führt zum Bearbeiten.
- Formulare und Fehlermeldungen wie bei den Budgetposten.
- Unbekannte ID → 404. Namen werden escaped.

## Anforderung für Etappe B (nicht jetzt bauen, nicht vergessen)

- Die Seite «Beiträge» und alles darunter ist **nur für die Rolle Admin**
  erreichbar. Der Viewer sieht die Links dorthin nicht (Kopfzeile ohne Link,
  kein Link auf «Budgetposten») und bekommt beim direkten Aufruf 404 oder 403.
- Der Viewer sieht in der Monatsansicht die Summe (Zeile «Beiträge …») und den
  Rest, nie die Beiträge pro Person.
- Damit das später einfach ist: alle Routen der Seite «Beiträge» unter einem
  gemeinsamen Pfad (`/beitraege…`) und in einer eigenen Datei.

## Akzeptanzkriterien

Alle Daten erfunden. Personen in Tests und Screenshots: «Alex» und «Sam».

1. Alex CHF 2'800.00 und Sam CHF 2'200.00 ab Dezember 2026 → gemeinsamer
   Beitrag Dezember 2026 CHF 5'000.00.
2. Posten: Miete CHF 2'000.00 monatlich, Rechtsschutz CHF 240.00 jährlich mit
   Ansparen (CHF 20.00), Strom CHF 255.00 alle 3 Monate mit Ansparen
   (CHF 85.00), Lebensmittel «Bekommt den Rest» → verplant CHF 2'105.00,
   Rest = Soll Lebensmittel CHF 2'895.00. Kopfzeile «Beiträge CHF 5'000.00 ·
   verplant CHF 2'105.00 · Rest CHF 2'895.00».
3. Rechtsschutz ab März 2027 CHF 360.00 (CHF 30.00 pro Monat) → ab März 2027
   Rest CHF 2'885.00, Februar 2027 bleibt CHF 2'895.00.
4. Sam ab April 2027 CHF 2'000.00 → ab April 2027 Rest um CHF 200.00 kleiner,
   März unverändert.
5. Miete auf CHF 5'500.00 → Soll Lebensmittel CHF 0.00 (nicht negativ),
   Hinweis «Ihr habt CHF 605.00 mehr verplant als eingezahlt.» genau einmal.
   Ein Ist Lebensmittel von CHF 600.00 zeigt Übrig CHF -600.00.
6. Posten ohne Ansparen: «Vignette» CHF 40.00 jährlich, fällig im Januar,
   ansparen aus (Daten aus Kriterium 2) → Rest im Januar 2027 CHF 2'855.00, im
   Februar 2027 CHF 2'895.00.
7. Keine Personen erfasst → Lebensmittel zeigt «–» und «Noch keine Beiträge
   erfasst», keine Kopfzeile «Beiträge …».
8. Zweiter Posten mit «Bekommt den Rest» → Meldung am Feld, nichts gespeichert.
9. Lebensmittel bis Januar 2027 fest CHF 900.00, ab Februar 2027 «Bekommt den
   Rest» → Januar zeigt CHF 900.00, Februar den Rest.
10. Ein Ist beim Restposten zeigt Übrig = Rest minus Ist, wie bei jedem Posten.
11. Seite «Beiträge»: Person anlegen, umbenennen, Beitrag ab Monat ändern,
    doppelter Name abgelehnt, ungültiger Betrag mit Meldung am Feld, Name mit
    Script als Text, unbekannte ID 404.
12. Alle Tests aus Spec 002 und 004 bleiben grün.
13. Bilder: Die Screenshot-Testdaten enthalten Alex und Sam, einen Restposten
    und einen Monat mit Fehlbetrag. Neue Ansichten «beitraege»,
    «person-neu», «person-bearbeiten» sind in
    `scripts/screenshot-teile/ansichten.js` eingetragen.

## Hinweise für die Umsetzung

- Regeln (Beitrag eines Monats, gemeinsamer Beitrag, Rest) in reinen
  Funktionen ohne Express und HTML, eigene Datei für Personen und Beiträge.
- Keine neuen Pakete.
- PR-Grösse wie gewohnt: über ~500 Zeilen selbst aufteilen (zum Beispiel
  zuerst Personen und Beiträge, dann Restposten und Monatsansicht).

## Entscheide von Can (23.12.2026)

Übernommen aus produkt-review: Rest nie unter CHF 0.00, Fehlbetrag nur einmal
im Kopf; kein Navigationseintrag für «Beiträge»; Schwankung durch Posten ohne
Ansparen ist gewollt; Verplant ist für Töpfe aus Spec 006 erweiterbar.

## Ausblick

- **Etappe B:** Admin-Sperre der Seite «Beiträge» (siehe oben).
- **Spec 006 «Töpfe»:** Die Einzahlungen in die Spaces stammen aus demselben
  gemeinsamen Beitrag. Der Rest bleibt fürs Leben übrig, was nicht in Töpfe
  oder feste Posten geht.
- **Parkplatz:** Rest aufteilen auf mehrere Posten; Einnahmen ausser Beiträgen.
