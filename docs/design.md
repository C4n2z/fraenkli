# Design-Leitsätze

Leitplanken, keine Schienen. Gilt für Plan, Mockup und Umsetzung.

- 🔒 **Muss**: gilt immer. Ein Verstoss ist 🔴.
- 🧭 **Soll**: gibt die Richtung vor. Abweichen ist erlaubt, wenn es im Plan
  oder PR in einem Satz begründet wird. Ohne Begründung ist es 🟡.

Die Nummern der Leitsätze bleiben fest. Neue Leitsätze bekommen die nächste
freie Nummer.

Die Leitsätze beschreiben, **wie** etwas aussieht und sich bedient.
**Was** auf einer Seite steht, entscheidet die Spec.

Vorbilder in den Prinzipien (nicht im Aussehen): einfache Banking-Apps wie
Trade Republic. Gegenbeispiel: überladene Oberflächen mit vielen
gleichwertigen Tabs. Keine Marken, Logos oder Bildschirme nachbauen.

## Allgemein (für alle Apps)

### 🔒 Muss

1. **Erkennbare Hauptaktion.** Jede Seite hat eine Hauptaktion, die sofort ins Auge fällt.
2. **Kurze Handy-Leiste.** Die Hauptnavigation auf dem Handy hat höchstens 5 Einträge.
3. **Bedienbar für alle.** Genug Kontrast, jedes Eingabefeld beschriftet, alles auch mit der Tastatur bedienbar.
4. **Handy und Laptop.** Jede Seite funktioniert auf beiden.
12. **Arten auf einen Blick unterscheidbar.** Verschiedene Arten von Dingen
    (zum Beispiel Bewegungen wie «Eingezahlt», «Rechnung bezahlt»,
    «Ausgeliehen», «Zurückgezahlt», oder Zustände wie «reicht», «fehlt»)
    unterscheiden sich durch **Farbe + Symbol + Wort**. Nie durch Farbe allein.

### 🧭 Soll

5. **Nebensachen treten zurück.** Weitere Aktionen sind zurückhaltender gestaltet, Details erscheinen erst bei Bedarf.
6. **Übersichtliche Navigation.** Die wichtigsten Bereiche sind direkt erreichbar, alles Weitere ist geordnet dahinter.
7. **Sofort verständlich.** Alltagssprache statt Fachbegriffe. Man findet sich ohne Erklärung zurecht.
8. **Ruhig und modern.** Viel Weissraum, abgerundete Ecken, wenige Farben, gut lesbare Zahlen.
9. **Handy zuerst gedacht.** Mit dem Daumen bedienbar. Auf dem Laptop breiter, aber nicht voller.
10. **Ruhige Hinweise.** Warnungen und Fehler sind klar erkennbar, aber ohne Alarmstimmung.
13. **Klare Bereiche.** Eine Seite ist in wenige, sichtbar getrennte Bereiche
    gegliedert, zum Beispiel oben der Überblick, dann die Aktionen, dann der
    Verlauf. Was zusammengehört, steht nah beieinander; was nicht
    zusammengehört, ist durch Abstand oder eine eigene Karte getrennt.
14. **Knöpfe, die Sinn ergeben.** Pro Bereich höchstens eine Hauptaktion.
    Eine Aktion steht bei dem Bereich, den sie betrifft. Die Beschriftung sagt,
    was passiert (Verb + Ding, zum Beispiel «Rechnung bezahlt erfassen»).
15. **Fünf-Sekunden-Test.** Wer die Seite zum ersten Mal sieht, versteht in
    fünf Sekunden, was sie zeigt und was man hier tun kann.

## Nur Fränkli

### 🔒 Muss

11. **Beträge immer eindeutig.** Jeder Betrag steht mit seiner Währung und ist immer gleich formatiert.

## Fränkli-Look (Vorlage: Variante «C2 · sattes Blau»)

Entschieden von Can am 18.12.2026. Der Look ist **🧭 Soll**: Abweichungen
sind mit Begründung erlaubt. Die Kontraste unten sind **🔒 Muss** (Leitsatz 3).

### Aufbau einer Hauptseite (Handy)

1. **Blauer Kopfbereich** oben: Logo, Monat mit Blättern, die wichtigste Zahl
   gross in Weiss, darunter höchstens zwei Infokacheln (zum Beispiel
   «Geplant» und «Ausgegeben»).
2. Darüber geschoben ein **weisses Blatt** mit oben abgerundeten Ecken.
   Darin zuerst die Hauptaktion, dann die Liste.
3. Unten die **Navigation** mit höchstens 5 Einträgen (Leitsatz 2).
   Der aktive Eintrag ist blau und fett.

Auf dem Laptop bleibt der Inhalt in einer Spalte von höchstens 560 px Breite,
mittig. Der blaue Kopfbereich geht über die ganze Breite.

### Farben

| Rolle | Wert |
|---|---|
| Kopfbereich, Verlauf von oben nach unten | `#1D4ED8` → `#1E40AF` (bei 200 px) → `#1E3A8A` (ab 400 px) |
| Glanzlicht im Kopfbereich | weisser Schein oben rechts, höchstens 32 % Deckkraft, nie hinter Text |
| Hauptblau: Balken, Links, aktive Navigation, Logo | `#1E40AF` |
| Babyblau: Hauptknopf auf dem Blatt, Kreise | `#DBEAFE` (Knopf mit leichtem Verlauf von `#E8F1FF`) |
| Infokacheln im Kopfbereich | dunkles Blau, halbtransparent, feiner heller Rand |
| Text | `#1A202C` |
| Nebentext | `#4A5568` |
| Linien und leere Balken | `#E2E8F0` |
| Überschritten: Text / Balken / Kreis | `#9B2C2C` / `#C05621` / `#FDE8E8` |

Kontraste (nachgerechnet, WCAG): Weiss auf `#1E40AF` 8.7:1 · Weiss auf
`#1D4ED8` 6.7:1 · `#1E40AF` auf Babyblau 7.2:1 · Text auf Weiss 16.3:1 ·
Nebentext auf Weiss 7.5:1 · `#9B2C2C` auf Weiss 7.5:1.

### Formen und Schrift

- Rundungen: Blatt 28 px, Knöpfe und Karten 16 px, Infokacheln 14 px,
  Kreise und Balken ganz rund.
- Schrift: Systemschrift (`system-ui, -apple-system, 'Segoe UI', Roboto,
  sans-serif`). Keine Schriften von fremden Servern (CSP und Datenschutz).
- Zahlen mit gleich breiten Ziffern (`font-variant-numeric: tabular-nums`).
- Seitentitel im Kopfbereich (zum Beispiel «Budgetposten»): 22 px fett.
- Grössen: wichtigste Zahl 46 px fett · Monatstitel 16 px halbfett ·
  Zeilen 15 px halbfett · Nebentext 12–13 px.
- Tippflächen mindestens 44 px hoch.

### Bausteine

- **Hauptknopf auf dem Blatt:** volle Breite, 52 px hoch, Babyblau mit
  dunkelblauer Schrift, Plus-Symbol davor.
- **Postenzeile:** Kreis mit Anfangsbuchstabe links, Name und Betrag in einer
  Zeile, darunter ein dünner Balken (gefüllt = Anteil Ist am Soll). Die ganze
  Zeile ist antippbar, der Link sitzt auf dem Namen.
- **Überschrittene Posten:** Betrag und Kreis rötlich, Balken orange, ruhig,
  ohne Ausrufezeichen oder Blinken (Leitsatz 10).