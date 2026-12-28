# Spec 007: «Wie geplant übernehmen» auf der Ist-Seite

Status: Entwurf, zur Freigabe durch Can
Stand: 28.12.2026
Etappe: A (siehe `docs/vision.md`)
Herkunft: Idee des Produkt-Coachs vom 27.12.2026, von Can angenommen

## Ziel

Jeden Monat tippt Can auf «Ausgaben eintragen» viele Beträge ein, die jeden
Monat gleich sind: die Daueraufträge in die Spaces und andere feste Beträge.
Diese Beträge sind genau das Soll.

Fränkli soll diese Arbeit abnehmen: Ein Knopf «Wie geplant übernehmen» füllt
die **leeren** Felder von Posten mit festem Betrag mit ihrem Soll vor.
Gespeichert wird erst, wenn Can die Werte geprüft und auf «Speichern» getippt
hat. Die App schlägt vor, Can bestätigt.

Bis zum Kontoauszug-Import (Etappe C) spart das jeden Monat Tipparbeit und
Tippfehler.

## Umfang

### Drin

- Neuer Schalter am Budgetposten: **«Fester Betrag jeden Monat»**, Teil des
  Soll-Stands (mit «gilt ab», ohne Rückwirkung, wie Rhythmus und Ansparen).
- Neuer Knopf **«Wie geplant übernehmen»** auf der Seite «Ausgaben eintragen».
- Vorgefüllte Felder sind sichtbar markiert, bis gespeichert ist.
- Hinweis, dass noch nichts gespeichert ist.

### Nicht drin

- Automatisches Speichern ohne Bestätigung.
- Vorfüllen ohne Knopfdruck beim Öffnen der Seite.
- Vorfüllen über mehrere Monate auf einmal.
- Erkennen von Beträgen aus dem Kontoauszug (Etappe C).
- Änderungen an der Monatsansicht.

## Begriffe

- **Fester Betrag:** Ein Posten, dessen Ist normalerweise jeden Monat genau
  dem Soll entspricht, zum Beispiel ein Dauerauftrag in einen Space.
- **Vorschlag:** Ein vorgefüllter, noch nicht gespeicherter Wert im Formular.

## Datenmodell

Der Soll-Stand bekommt ein neues Feld:

- `fest`: `true` | `false`. Standard `false`.

Bestehende Soll-Stände gelten als `fest: false`. Es ändert sich also nichts,
bis Can den Schalter selbst einschaltet.

`fest` gehört zum Soll-Stand und nicht direkt zum Posten, damit es wie Rhythmus
und Ansparen einen Verlauf hat: Wer den Dauerauftrag ab einem Monat beendet,
schaltet `fest` ab diesem Monat aus, frühere Monate bleiben unverändert.

## Regeln

### Wann ist der Schalter möglich?

`fest` ist nur möglich, wenn das Soll **jeden Monat gleich** ist:

- Rhythmus **monatlich**, oder
- Rhythmus Quartal, Halbjahr oder jährlich **mit Ansparen** (dann ist das Soll
  der Monatsanteil).

Nicht möglich:

- beim Restposten («Bekommt den Rest»),
- bei Quartal, Halbjahr oder jährlich **ohne Ansparen**. Dort gibt es nur im
  Fälligkeitsmonat ein Soll, und solche Rechnungen weichen oft ab. Entscheid
  von Can: leer lassen.

Ist der Schalter in diesen Fällen trotzdem an (z. B. nach dem Umstellen des
Rhythmus), speichert der Server `fest: false`. Der Speicher prüft diese Regel
selbst noch einmal.

### Was macht «Wie geplant übernehmen»?

Für den angezeigten Monat:

1. Jeder Posten, dessen geltender Soll-Stand `fest: true` hat **und** dessen
   Feld **leer** ist, bekommt sein Monats-Soll als Vorschlag (`monatsSoll`, auf
   Rappen genau, wie überall).
2. Felder, die schon etwas enthalten, bleiben genau so: ein gespeichertes Ist,
   ein gerade getippter Wert, auch ein getipptes «0».
3. Alle anderen Posten bleiben leer.
4. **Nichts wird gespeichert.** Die Seite zeigt das Formular wieder an, mit den
   Vorschlägen und den bisher getippten Werten.

Gerade getippte, noch nicht gespeicherte Werte dürfen beim Tippen auf den Knopf
**nicht verloren gehen**. Der Knopf schickt deshalb das Formular mit (ohne
JavaScript im Browser), und der Server unterscheidet «Vorschlag» von
«Speichern».

### Anzeige nach dem Vorschlag

- Oben ein ruhiger Hinweis: «3 Beträge wie geplant eingesetzt. Noch nicht
  gespeichert: bitte prüfen und speichern.» (Zahl passend.)
- Jedes vorgefüllte Feld trägt dabei den Text **«wie geplant»** (nicht nur eine
  Farbe, Leitsatz 12).
- Die Hauptaktion bleibt **«Speichern»**. «Wie geplant übernehmen» ist eine
  Nebenaktion und tritt zurück (Leitsätze 5 und 14).
- Gibt es nichts vorzufüllen, steht dort: «Alle Posten mit festem Betrag sind
  schon ausgefüllt.» Hat kein Posten einen festen Betrag: «Noch kein Posten hat
  einen festen Betrag. Das stellst du beim Posten ein.» mit Link zu den
  Budgetposten.

### Wo steht der Knopf?

Oben auf «Ausgaben eintragen», vor den Feldern, damit man ihn vor dem Tippen
sieht. Er wird nur gezeigt, wenn mindestens ein Posten in diesem Monat
`fest: true` hat.

### Formular des Budgetpostens

- Schalter «Fester Betrag jeden Monat», Hilfetext: «Zum Beispiel ein
  Dauerauftrag. Dann kann «Wie geplant übernehmen» den Betrag vorschlagen.»
- Sichtbar nur, wenn er möglich ist (siehe oben). Ohne `:has()`-Unterstützung
  ist er immer sichtbar, der Server setzt dann `fest: false`, wo er nicht
  möglich ist.
- Beim Bearbeiten gilt die Änderung ab «gilt ab», wie bei allen Soll-Änderungen.
- Postenliste: Posten mit festem Betrag zeigen in der Nebenzeile «fest», damit
  man sieht, welche vorgefüllt werden.

## Akzeptanzkriterien

1. Ein bestehender Posten hat nach dem Update `fest: false`, nichts wird
   vorgefüllt.
2. Posten monatlich CHF 150.00 mit Schalter an: Auf «Ausgaben eintragen» füllt
   der Knopf das leere Feld mit 150.00 und markiert es mit «wie geplant».
3. Jährlich CHF 380.00 mit Ansparen und Schalter an: Vorschlag 31.67.
4. Jährlich ohne Ansparen: Der Schalter wird nicht angeboten. Kommt er
   trotzdem an, speichert der Server `fest: false`. Im Fälligkeitsmonat bleibt
   das Feld leer.
5. Restposten: kein Schalter, nie vorgefüllt.
6. Ein Feld mit gespeichertem Ist bleibt nach dem Knopf unverändert.
7. Ein gerade getippter, noch nicht gespeicherter Wert (auch «0») bleibt nach
   dem Knopf erhalten.
8. Nach dem Knopf ist nichts gespeichert: Monatsansicht und Topf-Stände sind
   unverändert, bis Can «Speichern» tippt.
9. Nach «Speichern» sind die Vorschläge als Ist gespeichert, Töpfe zeigen die
   Einzahlung.
10. Hinweis oben nennt die Zahl der eingesetzten Beträge und «Noch nicht
    gespeichert».
11. Nichts vorzufüllen: passender Hinweis statt Vorschlag. Kein Posten mit
    festem Betrag: Knopf fehlt.
12. Schalter ab einem Monat ausgeschaltet: frühere Monate füllen weiter vor,
    spätere nicht.
13. Funktioniert ohne JavaScript im Browser, auf Handy und Laptop.

## Hinweise für die Umsetzung

- `monatsSoll` ist die einzige Quelle für das Monats-Soll. Nicht neu rechnen.
- Beim Vergleich zweier Soll-Stände («hat sich etwas geändert?») muss `fest`
  mitzählen, sonst wird ein Umschalten nicht gespeichert.
- Der Vorschlag ist eine reine Funktion: Eingaben (Posten, Monat, Formularwerte)
  rein, Formularwerte mit Vorschlägen raus. Gut testbar.
- Screenshot-Testdaten: einige Posten mit festem Betrag, eine Ansicht
  «ist-vorschlag» nach dem Knopf.
- Kein neues npm-Paket.

## Entscheide von Can (28.12.2026)

- Idee 1 des Produkt-Coachs umsetzen.
- Pro Posten wählbar (Schalter), nicht für alle Posten automatisch.
- Jahresrechnungen ohne Ansparen werden nicht vorgefüllt.
- Neue Nummerierung: 007 diese Spec, 008 Ein Topf für mehrere Posten (Bündel,
  Idee 2 des Coachs), 009 Darlehen, 010 Notiz zur Abweichung.

## Ausblick

- Etappe C: Der Kontoauszug-Import liefert die echten Beträge. Dann wird
  «Wie geplant übernehmen» seltener gebraucht, bleibt aber für Monate ohne
  Import nützlich.
