# Spec 004: Rhythmus, Fälligkeit und monatliches Ansparen

Status: Freigegeben von Can (21.12.2026)
Stand: 23.12.2026, Rundung geändert (Entscheid Can, siehe unten)
Etappe: A (siehe `docs/vision.md`)

## Ziel

Viele Kosten kommen nicht jeden Monat, sondern pro Quartal, pro Halbjahr oder
einmal im Jahr: Rechtsschutz, Haftpflicht, Rundfunk, Strom. Can zahlt sie nicht
im Fälligkeitsmonat «aus dem Nichts», sondern spart jeden Monat per
Dauerauftrag einen Teil in einen neon Space.

Fränkli soll das abbilden: Man erfasst den **Rechnungsbetrag** und den
**Rhythmus**, und Fränkli rechnet das **monatliche Soll** selbst aus. Jeder
Monat zeigt dann, was zur Seite gelegt werden muss und wann die nächste
Rechnung fällig ist.

Das Ist bleibt wie bisher von Hand: Es ist die monatliche Einzahlung in den
Space. Die Rechnung selbst wird später aus dem Topf bezahlt und zählt nicht
nochmals.

## Umfang

### Drin

1. Rhythmus am Budgetposten: monatlich, alle 3 Monate, alle 6 Monate, jährlich.
2. Bei allen Rhythmen ausser «monatlich»: Fälligkeitsmonat und ein Schalter
   «Monatlich ansparen».
3. Fränkli rechnet das monatliche Soll aus dem Rechnungsbetrag aus.
4. Betrag, Rhythmus, Fälligkeitsmonat und Ansparen haben **einen gemeinsamen
   Verlauf** («gilt ab Monat»). Vergangene Monate ändern sich nie rückwirkend.
5. Monatsansicht, Ist-Seite und Postenliste zeigen Rechnungsbetrag, Rhythmus
   und nächste Fälligkeit verständlich an.

### Nicht drin

- Tag der Fälligkeit (kommt mit Etappe D, wenn Fränkli Verträge liest und
  erinnert). Bis dahin: «fällig im März 2027».
- Gemeinsamer Beitrag und Restposten (Spec 005)
- Töpfe mit Stand, Einzahlungen, Auszahlungen, internen Schulden (Spec 006)
- Bündel wie «Auto» (Spec 007), Notiz zur Abweichung (Spec 008)
- Erinnerungen per Mail oder Push, Bank-Import, Anmeldung, Datenbank
- Andere Rhythmen (zum Beispiel alle 2 Monate, alle 2 Jahre)
- Verlauf des Namens (bleibt wie in Spec 002 ohne Verlauf)

## Begriffe

| Begriff | Bedeutung |
|---|---|
| Rhythmus | Wie oft eine Rechnung kommt: monatlich, alle 3 Monate, alle 6 Monate, jährlich |
| Rechnungsbetrag | Der Betrag pro Fälligkeit, zum Beispiel CHF 240.00 pro Jahr. Bei «monatlich» der Monatsbetrag |
| Fälligkeitsmonat | Monat, in dem die Rechnung bezahlt wird |
| Monatlich ansparen | Der Rechnungsbetrag wird auf die Monate des Rhythmus verteilt |
| Monatsanteil | Rechnungsbetrag geteilt durch die Monate des Rhythmus, aufgerundet auf ganze Rappen |
| Soll-Stand | Was ab einem Monat gilt: Betrag, Rhythmus, Fälligkeitsmonat, Ansparen |

In der Oberfläche heisst es «Wie oft?» bzw. «Rhythmus», nicht «Zyklus»
(Leitsatz 7).

## Datenmodell

Änderung gegenüber Spec 002: Rhythmus und Fälligkeit wandern vom Posten in
den Soll-Stand. Beträge bleiben ganze Rappen mit Währung.

```
Budgetposten
  id               Text (zufällig, eindeutig)
  name             Text, 1–50 Zeichen (ohne Verlauf)
  sollStaende      Liste von SollStand, mindestens einer, nach abMonat sortiert

SollStand
  abMonat            'JJJJ-MM'
  betrag             { rappen: Ganzzahl > 0, waehrung: 'CHF' }
                     = Rechnungsbetrag (bei 'monatlich' der Monatsbetrag)
  zyklus             'monatlich' | 'quartal' | 'halbjahr' | 'jaehrlich'
  faelligkeitsmonat  1–12, Pflicht ausser bei 'monatlich', sonst null
  ansparen           true | false, nur ausser bei 'monatlich', sonst null
```

Die Felder `zyklus` und `faelligkeitsmonat` am Posten selbst fallen weg. Es
gibt keine Übernahme alter Daten: Der Speicher ist im Arbeitsspeicher und nach
jedem Neustart leer. Tests und Screenshot-Testdaten werden angepasst.

## Regeln

### Welcher Soll-Stand gilt?

Wie in Spec 002: der Soll-Stand mit dem spätesten `abMonat` ≤ angezeigter
Monat. Gibt es keinen, existiert der Posten in diesem Monat noch nicht. Alle
weiteren Regeln verwenden **die Werte dieses Soll-Stands**.

### Monate des Rhythmus

| Rhythmus | Monate | Fälligkeiten pro Jahr |
|---|---|---|
| monatlich | 1 | 12 |
| quartal | 3 | 4 |
| halbjahr | 6 | 2 |
| jaehrlich | 12 | 1 |

Ein Monat ist ein **Fälligkeitsmonat**, wenn seine Monatsnummer zum
`faelligkeitsmonat` im Abstand des Rhythmus passt. Beispiel: quartal mit
faelligkeitsmonat 2 → Februar, Mai, August, November.

### Soll in einem Monat

- **monatlich:** Soll = Betrag.
- **ansparen = true:** Der Posten erscheint **jeden Monat**.
  Soll = Monatsanteil = Betrag ÷ Monate des Rhythmus, **aufgerundet auf ganze
  Rappen** (zwei Nachkommastellen). Beispiele: CHF 240.00 jährlich → CHF 20.00;
  CHF 380.00 jährlich → CHF 31.67; CHF 100.00 jährlich → CHF 8.34;
  CHF 126.00 jährlich → CHF 10.50. Aufrunden, damit im Space nie zu wenig
  liegt; der Überschuss ist höchstens wenige Rappen pro Jahr.
- **ansparen = false:** Der Posten erscheint **nur in Fälligkeitsmonaten**,
  Soll = voller Betrag.

Die Berechnung des Monats-Solls liegt in **einer** Funktion. Spec 005
(Restposten) braucht genau diese Monats-Solls.

### Nächste Fälligkeit

Für einen angezeigten Monat: der erste Fälligkeitsmonat **ab** diesem Monat
(der Monat selbst zählt mit), berechnet mit dem Soll-Stand, der in jenem Monat
gilt. Anzeige: «fällig im März 2027».

### Soll-Stand ändern

- Beim Bearbeiten gibt es wie heute das Feld «Gilt ab» (Vorgabe: aktueller
  Monat, beziehungsweise der Startmonat, wenn der Posten später beginnt).
- Ändern sich Betrag, Rhythmus, Fälligkeitsmonat oder Ansparen, entsteht ein
  neuer Soll-Stand ab diesem Monat. Gibt es für diesen Monat schon einen, wird
  er ersetzt. Sind alle vier Werte gleich wie im geltenden Soll-Stand, entsteht
  nichts Neues.
- Frühere Monate bleiben unverändert. Beispiel: «Rechtsschutz» ab April 2027
  auf monatlich umgestellt → Januar bis März 2027 zeigen weiterhin CHF 20.00
  als Anteil von CHF 240.00 jährlich.
- Umbenennen erzeugt keinen Soll-Stand (wie heute).

### Formular (neu und bearbeiten)

- Feld «Wie oft?» mit den vier Rhythmen (Radioknöpfe wie heute).
- Feld «Betrag» mit Hilfetext: «Bei monatlich: Betrag pro Monat. Sonst: Betrag
  pro Rechnung.»
- «Fällig im» (Monat): Pflicht bei allen Rhythmen ausser monatlich.
- Schalter «Monatlich ansparen» bei allen Rhythmen ausser monatlich, Vorgabe
  an, mit Hilfetext «Fränkli verteilt den Betrag auf die Monate. Passend zu
  einem Dauerauftrag in einen Space.»
- Bei monatlich werden mitgeschickter Fälligkeitsmonat und Schalter ignoriert.
- Ohne JavaScript bedienbar (CSP: kein Inline-Script). Felder, die nur für
  andere Rhythmen gelten, sind als solche beschriftet.
- Fehlermeldungen am Feld wie in Spec 002: fehlender Rhythmus, fehlender
  Fälligkeitsmonat.

### Monatsansicht

- Pro Posten wie bisher Name, Soll, Ist, Übrig. Soll ist bei «ansparen» der
  Monatsanteil.
- Unter dem Namen eine ruhige Nebeninfo, zum Beispiel
  «CHF 240.00 jährlich · fällig im März 2027». Im Fälligkeitsmonat selbst:
  «Rechnung diesen Monat fällig». Kein Alarm, keine rote Farbe (Leitsatz 10).
- Summen im Kopf: Summe der Monats-Solls.

### Ist-Seite

- Bedienung unverändert. Bei «ansparen»-Posten zeigt die Zeile
  «Geplant: CHF 20.00 (Anteil von CHF 240.00 jährlich)».

### Postenliste

- Pro Posten: Rhythmus in Alltagssprache («jährlich», «alle 3 Monate»),
  Rechnungsbetrag, bei «ansparen» zusätzlich «CHF 20.00 pro Monat», die nächste
  Fälligkeit ab dem aktuellen Monat und, falls vorhanden, eine geplante
  Änderung («ab April 2027: monatlich, CHF 20.00»).

### Darstellung von Beträgen

Wie bisher immer mit Währung im Format `CHF 1'250.50` (Leitsatz 11).

## Akzeptanzkriterien

Alle Daten erfunden.

1. «Rechtsschutz», jährlich, CHF 240.00, fällig im März, ansparen an, ab Januar
   2027 → jeder Monat ab Januar 2027 zeigt Soll CHF 20.00. Nebeninfo im Januar
   2027 «CHF 240.00 jährlich · fällig im März 2027», im März 2027 «Rechnung
   diesen Monat fällig», im April 2027 «… fällig im März 2028».
2. Gleicher Posten mit ansparen aus → erscheint nur im März, Soll CHF 240.00.
3. «Strom», alle 3 Monate, CHF 255.00, fällig im Februar, ansparen an → Soll
   CHF 85.00 in jedem Monat. Fälligkeitsmonate Februar, Mai, August, November.
4. «Haftpflicht», jährlich, CHF 100.00, ansparen an → Soll CHF 8.34.
   «IPTV», jährlich, CHF 126.00 → Soll CHF 10.50.
   «Rechtsschutz», jährlich, CHF 380.00 → Soll CHF 31.67.
5. Ein monatlicher Posten verhält sich genau wie in Spec 002.
6. Soll-Änderung: «Rechtsschutz» ab Januar 2028 CHF 264.00 → ab Januar 2028
   Soll CHF 22.00, 2027 bleibt CHF 20.00.
7. Rhythmus-Wechsel ohne Rückwirkung: «Rechtsschutz» ab April 2027 auf monatlich
   CHF 20.00 → Januar bis März 2027 unverändert (Anteil von CHF 240.00
   jährlich), ab April 2027 monatlich CHF 20.00 ohne Fälligkeits-Nebeninfo.
8. Ansparen-Wechsel ohne Rückwirkung: ab Juli 2027 ansparen aus → Januar bis
   Juni 2027 zeigen weiterhin CHF 20.00, ab Juli erscheint der Posten nur noch
   im März.
9. Gleiche Werte speichern erzeugt keinen neuen Soll-Stand.
10. Summen im Kopf rechnen mit den Monatsanteilen.
11. Fehler: Rhythmus jährlich ohne Fälligkeitsmonat → Meldung am Feld, Eingaben
    bleiben erhalten, nichts gespeichert.
12. Bilder: Die Screenshot-Testdaten (`scripts/screenshot-teile/testdaten.js`)
    enthalten mindestens einen Posten pro Rhythmus mit «ansparen», einen ohne
    «ansparen» und einen mit geplantem Rhythmus-Wechsel, damit design-review
    die neuen Nebeninfos auf allen Grössen sieht.

## Hinweise für die Umsetzung

- Die Regeln (geltender Soll-Stand, Monatsanteil, Fälligkeitsmonate, nächste
  Fälligkeit) gehören in reine Funktionen ohne Express und HTML, wie
  `src/budgetposten.js` und `src/monatsansicht.js` heute. Rundung nur an einer
  Stelle.
- Keine neuen Pakete.
- Der Begriff «Zyklus» im Code darf bleiben.
- PR-Grösse wie gewohnt: über ~500 Zeilen selbst aufteilen (zum Beispiel
  Datenmodell und Regeln mit Tests zuerst, dann Seiten).

## Entscheide von Can (21.12.2026)

- Neue Posten mit Rhythmus haben «Monatlich ansparen» als Vorgabe an.
- Monatsanteile werden auf ganze Rappen aufgerundet (zwei Nachkommastellen).
  Geändert am 23.12.2026; vorher ganze Franken.
- Übernommen aus produkt-review: Rhythmus, Fälligkeit und Ansparen gehören in
  den Soll-Stand (Verlauf ohne Rückwirkung); Tag der Fälligkeit erst in
  Etappe D; keine Regel für Altbestand.

## Ausblick

- **Spec 005 «Gemeinsamer Beitrag und Restposten»:** Lebensmittel bekommt den
  Rest aus Beitrag minus allen Monats-Solls dieser Spec.
- **Anlauf-Lücke (für Spec 006 «Töpfe»):** Beginnt das Ansparen mitten im
  Rhythmus, reicht der Space bis zur ersten Fälligkeit nicht (Beispiel: ab
  Januar 3 × CHF 20.00 = CHF 60.00 bis März, Rechnung CHF 240.00). Spec 006
  zeigt pro Topf, ob der Stand bis zur nächsten Fälligkeit reicht, und schlägt
  einen Ausgleich vor. Fränkli erhöht den Monatsanteil nie selbst.
