# Spec 008: Ein Topf für mehrere Posten

Status: Freigegeben von Can (28.12.2026, im Chat)
Stand: 28.12.2026
Etappe: A (siehe `docs/vision.md`)
Herkunft: Idee des Produkt-Coachs vom 27.12.2026 («Bündel als Topf mit
mehreren Posten»), von Can angenommen

## Ziel

Heute gehört ein Topf zu genau einem Budgetposten. In Wirklichkeit spart Can in
einen neon Space oft für **mehrere** Rechnungen: Aus dem Space «Auto» werden
Vignette, Autoversicherung, Autosteuer und Reparaturen bezahlt, aus dem Space
«Handy» das Gerät und der Tarif. Ein Dauerauftrag bringt **einen** Betrag in
den Space.

Fränkli soll das abbilden: Ein Topf kann zu **mehreren Posten** gehören. Sein
Soll ist die Summe dieser Posten. Auf «Ausgaben eintragen» gibt es eine Zeile
pro Topf, wie auf dem Kontoauszug. «Reicht es?» rechnet über alle Rechnungen
des Topfs.

Statt eines neuen Dings «Bündel» wird nur die Regel «ein Topf, ein Posten»
gelockert. Alles, was Töpfe schon können (Stand, Ausleihen, Schuldner,
Zurückzahlen, Sperren, Verlauf), gilt sofort auch für solche Töpfe.

## Umfang

### Drin

- Ein Topf gehört zu **einem oder mehreren** Posten. Ein Posten gehört
  höchstens zu einem Topf.
- Posten zu einem Topf hinzufügen oder herausnehmen, jeweils **ab einem Monat**
  (ohne Rückwirkung).
- Soll des Topfs pro Monat = Summe der Monats-Solls seiner Posten in diesem
  Monat.
- Ein Ist pro Topf und Monat (die Einzahlung in den Space).
- «Rechnung bezahlt erfassen» mit Wahl, **welche Rechnung** es war.
- «Reicht es?» und Zustandssymbole über alle Rechnungen des Topfs.
- Anzeige der Posten eines Topfs auf Detailseite, Liste «Töpfe», Monatsansicht
  und «Ausgaben eintragen».
- «Wie geplant übernehmen» (Spec 007) für Töpfe mit mehreren Posten.

### Nicht drin

- Ein Posten in mehreren Töpfen gleichzeitig.
- Aufteilen einer Einzahlung auf einzelne Posten.
- Tankgeld, Wertverlust oder andere Kosten, die nicht aus dem Space bezahlt
  werden: Sie sind einfach kein Teil des Topfs (normale Posten oder gar nicht
  erfasst).
- Automatisches Erkennen von Rechnungen aus dem Kontoauszug (Etappe C).
- Verschieben von Geld zwischen Teilen eines Topfs. Der Topf hat einen Stand,
  nicht einen pro Posten.

## Begriffe

- **Teil-Posten:** Ein Posten, der zu einem Topf gehört.
- **Zugehörigkeit:** Dass ein Posten ab einem Monat (und optional bis zu einem
  Monat) zu einem Topf gehört.
- **Rechnungs-Teil:** Teil-Posten mit Fälligkeit (Quartal, Halbjahr, jährlich).
- **Reserve-Teil:** Teil-Posten ohne Fälligkeit (monatlich), z. B. Rücklage für
  Reparaturen oder ein Tarif, der jeden Monat aus dem Space bezahlt wird.

## Datenmodell

- Topf: statt `postenId` eine Liste von Zugehörigkeiten
  `{ postenId, abMonat, bisMonat | null }`.
- Bestehende Töpfe: aus `postenId` wird eine Zugehörigkeit
  `{ postenId, abMonat: startMonat, bisMonat: null }`. Für Can ändert sich
  dadurch nichts.
- Ist: ein Wert pro Topf und Monat. Bestehende Ist-Werte von Topf-Posten
  bleiben unverändert sichtbar und zählen weiter. Wie das gespeichert wird,
  schlägt der Agent im Plan vor (z. B. Ist beim Topf statt beim Posten, mit
  Übernahme der bisherigen Werte). Regel: Nach der Umstellung zeigen alle
  Monate dieselben Zahlen wie vorher.
- Bewegung «Rechnung bezahlt» (`auszahlung`): neues Feld `postenId`, Pflicht
  bei Töpfen mit mehreren Teil-Posten in diesem Monat. Bei Töpfen mit genau
  einem Teil-Posten wird es automatisch gesetzt. Bestehende Bewegungen
  bekommen den einzigen Posten ihres Topfs.

## Regeln

### Zugehörigkeit

- Ein Posten gehört in einem Monat höchstens zu einem Topf. Der Speicher prüft
  das selbst.
- Hinzufügen: ab einem Monat (Standard: aktueller Monat). Davor hat der Posten
  sein eigenes Ist wie bisher.
- Herausnehmen: bis zu einem Monat (Standard: Vormonat des aktuellen Monats,
  also gilt ab diesem Monat nicht mehr). Frühere Monate, Ist und Bewegungen
  bleiben genau so. Danach ist der Posten wieder ein normaler Posten.
- Ein Topf hat in jedem Monat ab seinem Start mindestens einen Teil-Posten.
  Den letzten kann man nicht herausnehmen (dann den Topf löschen, mit den
  Sperren aus Spec 006b).
- Der Restposten («Bekommt den Rest») kann kein Teil-Posten sein.

### Soll und Ist

- Soll des Topfs im Monat = Summe von `monatsSoll` aller Teil-Posten, die in
  diesem Monat dazugehören. Eine Stelle, die rechnet.
- Ist des Topfs = Einzahlung in den Space in diesem Monat. Es zählt für den
  Stand wie bisher.
- In der Rest-Rechnung (Spec 005) zählt das Soll des Topfs wie bisher die
  Solls der einzelnen Posten.

### Art des Topfs

- **Rechnung**, wenn mindestens ein Rechnungs-Teil dazugehört.
- **Sparziel**, wenn ein Zielbetrag gesetzt ist und kein Rechnungs-Teil.
- **Reserve** sonst.

### «Reicht es?»

- Rechnet über alle Rechnungs-Teile: Stand plus geplante Einzahlungen
  (Soll des Topfs) minus die fälligen Rechnungen, Monat für Monat.
- Der Zustand zeigt die **nächste** Rechnung, die nicht gedeckt ist
  («◔ Bis Januar 2027 fehlen CHF 20.00 für Vignette»), sonst
  «● Reicht bis …» mit der nächsten Fälligkeit.
- Reserve-Teile erhöhen das Soll, haben aber keine Fälligkeit.
- Eine bezahlte Rechnung zählt für ihren Teil-Posten als bezahlt
  («✓ Vignette Januar 2027 bezahlt»).

### Rechnung bezahlt erfassen

- Bei mehreren Teil-Posten: Pflichtfeld **«Welche Rechnung?»** mit allen
  Teil-Posten dieses Monats. Rechnungs-Teile mit ihrer Fälligkeit, Reserve-Teile
  mit «ohne Fälligkeit».
- Ist im Monat nur ein Teil-Posten dabei: kein Feld, automatisch.
- Die Sperre gegen Minus (Spec 006b) gilt für den ganzen Topf.

### Anzeige

- **Detailseite, Überblick:** unter dem Stand die Teil-Posten mit Monatsanteil
  und nächster Fälligkeit, z. B. «Vignette · CHF 3.34 im Monat · fällig
  Januar». Die Summe ist das Soll des Topfs.
- **Detailseite, Aktionen:** Hauptknopf wie bisher nach Art. Neu als
  Nebenaktion «Posten hinzufügen oder herausnehmen» (über «Topf bearbeiten»).
- **Detailseite, Verlauf:** «Rechnung bezahlt» zeigt den Teil-Posten
  («Rechnung bezahlt · Vignette»).
- **Liste «Töpfe»:** bei mehreren Teil-Posten «4 Posten» in der Nebenzeile.
- **Monatsansicht:** Ein Topf mit mehreren Teil-Posten ist eine Zeile mit
  Soll, Ist und Übrig des Topfs. Darunter klein die Namen der Teil-Posten.
- **Ausgaben eintragen:** eine Zeile pro Topf, Beschriftung mit Topfname und
  «(4 Posten)», Soll = Summe.
- **Budgetposten:** Bei Teil-Posten steht «im Topf Auto». Bearbeiten und
  Löschen gehen wie bisher.
- **Neuer Topf / Topf bearbeiten:** Auswahl der Posten mit Häkchen (nur Posten
  ohne Topf in diesem Monat), mindestens einer.

### «Wie geplant übernehmen» (Spec 007)

- Die Topf-Zeile wird vorgefüllt, wenn **alle** Teil-Posten dieses Monats einen
  festen Betrag haben. Wert = Soll des Topfs.
- Ist nur ein Teil fest, wird die Zeile nicht vorgefüllt (ein Dauerauftrag ist
  ein Betrag, eine Teilsumme wäre falsch).

### Löschen

- Teil-Posten löschen, wenn der Topf noch andere Teil-Posten hat: Der Posten
  wird gelöscht, der Topf bleibt. Gesperrt, solange Bewegungen «Rechnung
  bezahlt» für diesen Posten bestehen (Meldung mit Weg zum Topf).
- Letzten Teil-Posten löschen: wie bisher, der Topf wird mitgelöscht, mit
  allen Sperren aus Spec 006b.

## Akzeptanzkriterien

Beispiel mit erfundenen Zahlen, Topf «Auto» ab Dezember 2026:
Autoversicherung jährlich CHF 1'200.00 fällig März mit Ansparen,
Vignette jährlich CHF 40.00 fällig Januar mit Ansparen,
Autosteuer jährlich CHF 360.00 fällig Juni mit Ansparen,
Reparaturen monatlich CHF 50.00.

1. Bestehende Töpfe zeigen nach dem Update überall dieselben Zahlen wie vorher.
2. Neuer Topf «Auto» mit den vier Posten: Soll pro Monat CHF 183.34
   (100.00 + 3.34 + 30.00 + 50.00).
3. Ein Posten, der schon zu einem Topf gehört, wird bei einem anderen Topf
   nicht angeboten. Kommt er trotzdem an, lehnt der Server ab.
4. «Ausgaben eintragen» zeigt eine Zeile «Auto (4 Posten)» mit Soll
   CHF 183.34, kein Feld für die einzelnen Teil-Posten.
5. Monatsansicht: eine Zeile «Auto» mit Soll, Ist und Übrig, darunter die
   Namen der Teil-Posten.
6. «Rechnung bezahlt erfassen» verlangt «Welche Rechnung?». Ohne Wahl wird
   nichts gespeichert.
7. Nach «Rechnung bezahlt · Vignette» im Januar zeigt der Topf die nächste
   Fälligkeit (Autoversicherung März).
8. «Reicht es?» meldet die erste nicht gedeckte Rechnung mit Namen.
9. Posten ab März herausnehmen: Dezember bis Februar unverändert, ab März ist
   der Posten wieder normal mit eigenem Ist, das Soll des Topfs sinkt ab März.
10. Den letzten Teil-Posten kann man nicht herausnehmen.
11. Teil-Posten mit erfasster Rechnung kann man nicht löschen; ohne Rechnung
    geht es, der Topf bleibt.
12. «Wie geplant übernehmen»: Sind alle vier Teil-Posten fest, wird
    CHF 183.34 vorgefüllt. Ist einer nicht fest, bleibt die Zeile leer.
13. Ausleihen, Zurückzahlen, Schuldner, Sperre gegen Minus und Löschsperren
    aus Spec 006b funktionieren für Töpfe mit mehreren Posten genau wie vorher.
14. Der Restposten kann nicht Teil eines Topfs werden.
15. Alles funktioniert ohne JavaScript im Browser, auf Handy und Laptop.

## Hinweise für die Umsetzung

- Wahrscheinlich in mehrere PRs teilen, z. B.: 1) Datenmodell, Umstellung
  bestehender Daten und Regeln, 2) Formulare Topf und Zugehörigkeit,
  3) Ist pro Topf auf «Ausgaben eintragen» und Monatsansicht, 4) «Reicht es?»
  und «Welche Rechnung?», 5) Anzeige und Spec 007.
- Die Umstellung bestehender Daten zuerst mit Tests absichern: gleiche Zahlen
  vorher und nachher (Kriterium 1).
- `monatsSoll` bleibt die einzige Quelle für das Soll eines Postens.
- Screenshot-Testdaten: Topf «Auto» mit vier Teil-Posten wie im Beispiel.
- Kein neues npm-Paket.

## Entscheide von Can (28.12.2026)

- Idee 2 des Produkt-Coachs umsetzen, als Ersatz für das frühere «Bündel».
- Eine Zeile pro Space auf «Ausgaben eintragen» (ein Dauerauftrag, ein Betrag).
- Von Can im Chat bestätigt (28.12.2026):
  - «Welche Rechnung?» ist Pflicht bei mehreren Teil-Posten.
  - Hinzufügen und Herausnehmen gelten ab einem Monat, ohne Rückwirkung.
  - «Wie geplant übernehmen» füllt nur, wenn alle Teil-Posten fest sind.

## Ausblick

- Etappe C: Der Kontoauszug-Import erkennt Zahlungen aus dem Space und schlägt
  vor, welche Rechnung es war.
- Spec 009 Darlehen, Spec 010 Notiz zur Abweichung.
