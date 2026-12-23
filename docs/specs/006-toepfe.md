# Spec 006: Töpfe, Auszahlungen und interne Schulden

Status: Freigegeben von Can (23.12.2026)
Stand: 23.12.2026, nach Prüfung durch produkt-review
Etappe: A (siehe `docs/vision.md`)

## Ziel

Can spart für viele Rechnungen per Dauerauftrag in neon Spaces: Rechtsschutz,
Haftpflicht, Strom, Rundfunk, Auto, aber auch Urlaub und eine allgemeine
Reserve. Fränkli weiss seit Spec 004, **wie viel** monatlich hinein soll. Es
weiss aber nicht, **wie viel drin ist**, ob es **bis zur Rechnung reicht** und
ob Geld für etwas anderes **ausgeliehen** wurde.

Spec 006 bildet die Spaces als **Töpfe** ab:

- Jeder Topf hat einen **Stand**, der sich aus den Einzahlungen und
  Auszahlungen ergibt.
- Fränkli zeigt, ob der Stand **bis zur nächsten Rechnung reicht**, und
  schlägt sonst vor, wie viel fehlt (Anlauf-Lücke aus Spec 004).
- Nimmt Can Geld aus einem Topf für etwas anderes, braucht es eine
  **Begründung**, und es entsteht eine **interne Schuld**, die später
  ausgeglichen wird.

## Umfang

### Drin

1. Töpfe anlegen und bearbeiten, je verknüpft mit genau einem Budgetposten.
2. Drei Arten, die Fränkli selbst ableitet: Rechnung (Posten mit
   Fälligkeit), Sparziel (mit Zielbetrag), Reserve (sonst).
3. Stand eines Topfs pro Monat, berechnet aus Startbetrag, Einzahlungen (= Ist
   des Postens) und Bewegungen.
4. Bewegungen erfassen: Auszahlung (Rechnung bezahlt), Entnahme (für etwas
   anderes, mit Pflicht-Begründung), Ausgleich (Schuld zurückzahlen).
   Bewegungen löschen mit Bestätigung.
5. Interne Schuld pro Topf und gesamt, inklusive einer schon bestehenden
   Schuld, die beim Anlegen des Topfs einmal erfasst wird (heute in Excel).
6. Bei Rechnungs-Töpfen: «Reicht der Stand bis zur nächsten Fälligkeit?» mit
   Hinweis und Vorschlag.
7. Neue Seite «Töpfe» mit Eintrag in der Navigation.

### Nicht drin

- Bündel wie «Auto» mit einem Topf für mehrere Posten (Spec 007)
- Notiz zur Abweichung (Spec 008)
- Automatisches Erkennen von Bewegungen aus dem Kontoauszug (Etappe C)
- Überweisungen direkt von Topf zu Topf
- Zinsen, mehrere Währungen
- Töpfe ohne Budgetposten

## Begriffe

| Begriff | Bedeutung |
|---|---|
| Topf | Ein Space bei neon, in Fränkli mit genau einem Budgetposten verknüpft |
| Art | Wird abgeleitet, nicht gewählt: Rechnung (der Posten hat eine Fälligkeit), Sparziel (ein Zielbetrag ist gesetzt), Reserve (sonst). Nur zur Anzeige |
| Startbetrag | Was am Anfang schon im Space liegt, einmal erfasst |
| Einzahlung | Das Ist des verknüpften Postens im Monat (der Dauerauftrag). Wird nicht separat erfasst |
| Auszahlung | Geld aus dem Topf für seinen Zweck, zum Beispiel die Jahresrechnung |
| Entnahme | Geld aus dem Topf für etwas anderes. Begründung Pflicht. Erzeugt eine interne Schuld |
| Ausgleich | Geld zurück in den Topf, um eine interne Schuld zu verkleinern |
| Interne Schuld | Entnahmen minus Ausgleiche eines Topfs |
| Stand | Was am Ende eines Monats im Topf liegt |

## Datenmodell

```
Topf
  id            Text (zufällig, eindeutig)
  name          Text, 1–30 Zeichen, eindeutig (Gross-/Kleinschreibung zählt
                nicht), ohne Verlauf
  postenId      Verweis auf genau einen Budgetposten. Ein Posten hat höchstens
                einen Topf. Der Restposten (Spec 005) kann keinen Topf haben.
  startMonat    'JJJJ-MM': Ab diesem Monat zählt Fränkli
  startbetrag   { rappen: Ganzzahl >= 0, waehrung: 'CHF' }: Stand am Anfang
                des Startmonats
  zielbetrag    { rappen > 0 } oder null (gesetzt heisst: Sparziel)
  startschuld   { rappen: Ganzzahl >= 0, waehrung: 'CHF' }: interne Schuld,
                die beim Start schon offen ist (Vorgabe CHF 0.00)
  startschuldText  Text, Pflicht (3–200 Zeichen), wenn startschuld > 0:
                wofür das Geld damals genommen wurde

TopfBewegung
  id            Text (zufällig, eindeutig)
  topfId        Verweis auf den Topf
  monat         'JJJJ-MM', nicht vor dem startMonat des Topfs
  art           'auszahlung' | 'entnahme' | 'ausgleich'
  betrag        { rappen: Ganzzahl > 0, waehrung: 'CHF' }
  text          Text, bei 'entnahme' Pflicht (3–200 Zeichen), sonst optional
                (höchstens 200 Zeichen)
```

Löscht man einen Budgetposten mit Topf, fragt die Bestätigung deutlich, dass
auch der Topf und alle seine Bewegungen gelöscht werden.

Speicher wie bisher nur über das Repository, im Arbeitsspeicher.

## Regeln

### Stand

Stand am Ende eines Monats M (M ≥ startMonat) =

  startbetrag
  \+ Summe der Ist-Einträge des verknüpften Postens von startMonat bis M
  − Summe der Auszahlungen und Entnahmen von startMonat bis M
  \+ Summe der Ausgleiche von startMonat bis M

Vor dem startMonat hat der Topf keinen Stand. Der Stand wird nie
gespeichert, sondern immer berechnet (wie der Monatsanteil in Spec 004).

### Art (abgeleitet)

- Hat der verknüpfte Posten im angezeigten Monat einen Rhythmus mit
  Fälligkeit (Spec 004): **Rechnung**, mit Prüfung «Reicht es bis …?».
- Sonst, wenn ein Zielbetrag gesetzt ist: **Sparziel**, mit Fortschritt.
- Sonst: **Reserve**, nur der Stand.
- Es gibt kein Feld «Art» im Formular und keinen Widerspruch zwischen Art und
  Posten.

### Bewegungen erfassen

- Betrag grösser als 0, höchstens CHF 1'000'000.00, gleiche Eingabeformate
  wie beim Soll.
- **Keine harte Sperre beim Stand.** Der Stand hängt auch an Dingen, die man
  später ändert (Ist nachtragen oder ändern, Bewegungen nachtragen oder
  löschen, später auch der Kontoauszug-Import). Darum gilt:
  - Fällt der Stand in **irgendeinem** Monat ab dem Startmonat unter
    CHF 0.00, zeigt Fränkli beim Topf (Liste, Detailseite, Monatsansicht)
    ruhig: «Ende März 2027 wäre der Topf im Minus. Fehlt ein Ist oder eine
    Bewegung?» Gemeint ist der früheste solche Monat.
  - Führt eine gespeicherte Auszahlung oder Entnahme zu einem Minus, erscheint
    derselbe Hinweis nach dem Speichern. Gespeichert wird trotzdem.
- **Entnahme:** Begründung Pflicht, 3–200 Zeichen. Hilfetext: «Wofür hast du
  das Geld gebraucht? Das hilft euch später beim Zurückzahlen.»
- **Ausgleich:** höchstens so viel wie die offene interne Schuld des Topfs.
  Meldung sonst: «Offen sind nur CHF 150.00.»
- Bewegungen löschen nur per POST mit Bestätigungsseite.
- **Eine Entnahme lässt sich nur löschen, wenn die interne Schuld danach
  nicht negativ wird** (zum Beispiel weil schon ein Ausgleich dazu erfasst
  ist). Meldung sonst: «Zuerst den Ausgleich löschen, sonst wäre die Schuld
  negativ.»

### Topf bearbeiten

- **Änderbar:** Name, Zielbetrag (setzen oder entfernen), schon offene
  Schuld mit Begründung (die Schuld darf dadurch nicht negativ werden),
  Startmonat und Startbetrag.
- Startmonat höchstens bis zum Monat der ersten Bewegung (keine Bewegung darf
  vor dem Start liegen). Meldung sonst: «Es gibt schon eine Bewegung im
  Januar 2027.»
- Danach gilt der Minus-Hinweis wie oben.
- **Nicht änderbar:** der verknüpfte Posten. Wer das will, legt einen neuen
  Topf an. Hinweis im Formular: «Der Posten lässt sich nicht ändern.»

### Interne Schuld

- Interne Schuld eines Topfs = startschuld + Summe Entnahmen − Summe
  Ausgleiche (bis heute).
- Die startschuld verändert den Stand nicht (das Geld fehlt im Startbetrag
  ja schon). Sie erscheint auf der Detailseite als erste Zeile «Schon offen
  beim Start: CHF 300.00 · <Begründung>».
- Gesamte interne Schuld = Summe über alle Töpfe.
- Eine Entnahme verändert das **Monatsbudget nicht**: Das Geld deckt eine
  Ausgabe ausserhalb des Plans.
- Ein **Ausgleich zählt im Monat, in dem er erfasst ist, zu «verplant»**
  (Spec 005). Er macht den Rest (Lebensmittel) in diesem Monat kleiner, denn
  das Geld kommt vom gemeinsamen Konto. Die Erweiterung geht über die
  Funktionen in `src/rest.js`, ohne sie umzuschreiben.

### Reicht es bis zur nächsten Rechnung? (nur bei Art «Rechnung»)

Für einen angezeigten Monat M und den verknüpften Posten:

- Nächste Fälligkeit F = `naechsteFaelligkeit` aus Spec 004, ab M.
- Rechnungsbetrag R = Betrag des Soll-Stands, der in F gilt.
- Erwartet in F = Stand Ende des Vormonats von M (bzw. Startbetrag, wenn M der
  startMonat ist) + geplante Einzahlungen von M bis und mit F. Geplant heisst:
  das Ist, wenn schon eingetragen, sonst das Monats-Soll.
- **Reicht**, wenn Erwartet ≥ R: Nebeninfo «Reicht bis März 2027».
- **Reicht nicht**: ruhiger Hinweis «Bis März 2027 fehlen CHF 160.00.» und
  Vorschlag «Zum Beispiel in den nächsten 4 Monaten je CHF 40.00 mehr
  einzahlen.» (Fehlbetrag geteilt durch die Monate von M bis F, aufgerundet
  auf Rappen.) Fränkli ändert das Soll nie selbst.
- Hat der Posten keine Fälligkeit mehr (zum Beispiel inzwischen monatlich),
  entfällt die Prüfung.

### Sparziel und Reserve

- Sparziel: Nebeninfo «CHF 1'200.00 von CHF 3'000.00 (40 %)».
- Reserve: nur der Stand.

### Seite «Töpfe»

- Eintrag «Töpfe» in der Navigation (danach 3 Einträge, Leitsatz 2: höchstens
  5).
- Oben die Summe aller Stände und, falls vorhanden, ruhig «Interne Schulden
  CHF 350.00».
- Pro Topf: Name, Art (abgeleitet, als Wort), Stand (Ende aktueller Monat),
  Nebeninfo nach Art
  («Reicht bis …», «Bis … fehlen …», Sparziel-Fortschritt), bei offener
  Schuld «Schuld CHF 200.00».
- Hauptaktion «Neuer Topf».
- Topf antippen → Detailseite: Stand, Verlauf der letzten 12 Monate als
  einfache Liste (Monat, Einzahlung, Bewegungen, Stand), Bewegungen mit Text,
  Aktionen «Auszahlung erfassen», «Entnahme erfassen», «Ausgleich erfassen»
  (nur bei offener Schuld), «Topf bearbeiten».
- Formular «Neuer Topf»: Name, Posten (Auswahl: nur Posten ohne Topf,
  ohne Restposten), Startmonat (Vorgabe aktueller Monat), Startbetrag,
  Zielbetrag (nur Sparziel, optional), «Schon offene interne Schuld»
  (optional, Vorgabe CHF 0.00) mit Begründung. Hinweise: «Startbetrag: was
  heute schon im Space liegt.» und «Hast du früher schon Geld aus diesem
  Space für etwas anderes genommen? Dann hier eintragen.»
- Unbekannte ID → 404. Alle Namen und Begründungen werden escaped.

### Monatsansicht und Ist-Seite

- Bei Posten mit Topf zusätzliche ruhige Nebeninfo «Im Topf: CHF 180.00»
  (Stand Ende des angezeigten Monats) und, bei «Reicht nicht», der Hinweis
  «Bis März 2027 fehlen CHF 160.00».
- Im Fälligkeitsmonat eines Rechnungs-Topfs ohne Auszahlung in diesem Monat:
  Link «Auszahlung erfassen ›» zur Detailseite.

## Akzeptanzkriterien

Alle Daten erfunden.

1. Posten «Rechtsschutz» CHF 240.00 jährlich, fällig im März, ansparen an
   (CHF 20.00). Topf «Rechtsschutz» (Rechnung), Start Dezember 2026,
   Startbetrag CHF 0.00. Ist je CHF 20.00 im Dezember, Januar, Februar →
   Stand Ende Februar 2027 CHF 60.00.
2. Anlauf-Lücke: In Dezember 2026 (noch kein Ist) zeigt der Topf «Bis März
   2027 fehlen CHF 160.00.» (0 + 4 × 20 = 80, Rechnung 240) und den Vorschlag
   «in den nächsten 4 Monaten je CHF 40.00 mehr».
3. Gleicher Topf mit Startbetrag CHF 200.00 → «Reicht bis März 2027».
4. Mit Startbetrag CHF 200.00 und Ist je CHF 20.00 von Dezember bis März:
   Auszahlung März 2027 CHF 240.00 → Stand Ende März CHF 40.00. Im April 2027
   zeigt der Topf «Reicht bis März 2028» (40 + 12 × 20 = 280 ≥ 240).
5. Auszahlung höher als der Stand → wird gespeichert, danach Hinweis «Ende
   März 2027 wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung?» auf
   Liste, Detailseite und Monatsansicht. Ein nachgetragenes Ist, das den Stand
   wieder über 0 bringt, lässt den Hinweis verschwinden.
6. Ein Ist im Januar nachträglich löschen, sodass Ende März ein Minus
   entsteht → derselbe Hinweis erscheint.
7. Entnahme löschen, zu der schon ein Ausgleich erfasst ist, sodass die
   Schuld negativ würde → Meldung, nichts gelöscht.
8. Topf bearbeiten: Startmonat hinter eine bestehende Bewegung verschieben →
   Meldung, nichts gespeichert. Der verknüpfte Posten ist im Formular nicht
   änderbar. Zielbetrag entfernen → Art wird Reserve.
9. Posten «Kaution» CHF 10.00 monatlich (ohne Ist), Topf «Kaution»
   (Reserve), Startbetrag CHF 1'000.00. Entnahme April 2027
   CHF 200.00, Begründung «Waschmaschine repariert» → Stand CHF 800.00,
   interne Schuld CHF 200.00, auf der Seite «Töpfe» «Interne Schulden
   CHF 200.00».
10. Entnahme ohne Begründung oder mit 2 Zeichen → Meldung am Feld.
11. Ausgleich Mai 2027 CHF 50.00 → Schuld CHF 150.00, Stand CHF 850.00, und im
    Mai 2027 ist «verplant» (Spec 005) um CHF 50.00 höher, der Rest
    entsprechend kleiner. April bleibt unverändert.
12. Ausgleich CHF 200.00 bei offener Schuld CHF 150.00 → Meldung, nichts
    gespeichert.
13. Topf «Rücklagen» (Reserve), Startbetrag CHF 500.00, schon offene Schuld
    CHF 300.00 «Möbel vorgestreckt» → Stand CHF 500.00, Schuld CHF 300.00.
    Schuld > 0 ohne Begründung → Meldung am Feld. Ausgleich CHF 100.00 →
    Schuld CHF 200.00, Stand CHF 600.00.
14. Topf «Urlaub» (Sparziel), Ziel CHF 3'000.00, verknüpft mit Posten
    «Urlaub» CHF 200.00 monatlich, Startbetrag CHF 800.00, Ist CHF 200.00 im
    Dezember 2026 → «CHF 1'000.00 von CHF 3'000.00 (33 %)» (Prozent abgerundet).
15. Ein Posten kann nur einen Topf haben; der Restposten kann keinen Topf
    haben (nicht in der Auswahl).
16. Bewegung löschen: Bestätigung, erst POST löscht, Stand stimmt danach wieder.
17. Posten mit Topf löschen: Bestätigung nennt den Topf, danach sind Posten,
    Topf und Bewegungen weg.
18. Name und Begründung mit Script werden als Text angezeigt. Unbekannte IDs
    liefern 404.
19. Alle Tests aus Spec 002, 004 und 005 bleiben grün.
20. Bilder: Screenshot-Testdaten mit je einem Topf pro Art, einem Topf mit
    Anlauf-Lücke, einem Topf mit Minus-Hinweis, einer Entnahme mit Schuld und
    einem Ausgleich. Neue Ansichten
    «toepfe», «topf-detail», «topf-neu», «bewegung-neu», «bewegung-fehler»,
    «bewegung-loeschen» sind in `scripts/screenshot-teile/ansichten.js`
    eingetragen.

## Hinweise für die Umsetzung

- Regeln (Stand, Schuld, «reicht es», Vorschlag) in reinen Funktionen in einer
  eigenen Datei, zum Beispiel `src/toepfe.js`. Rundung nur an einer Stelle
  (der Vorschlag nutzt dieselbe Aufrundung auf Rappen wie der Monatsanteil).
- Ausgleiche fliessen über `src/rest.js` in «verplant» ein.
- Routen der Töpfe in einer eigenen Datei unter `/toepfe…`.
- Keine neuen Pakete.
- PR-Grösse wie gewohnt unter ~500 Zeilen, selbst aufteilen (zum Beispiel:
  Regeln, Seite Töpfe, Bewegungen, Monatsansicht und Ist-Seite).

## Entscheide von Can (23.12.2026)

- Schon offene interne Schulden (heute in Excel) werden beim Anlegen eines
  Topfs mit Begründung erfasst. Echte Beträge erst nach Etappe B.
- Übernommen aus produkt-review: Hinweis statt harter Sperre beim Stand;
  feste Regeln für «Topf bearbeiten»; Art wird abgeleitet statt gewählt.
- Externe Schulden (Darlehen) bekommen eine eigene Spec.

## Ausblick

- **Externe Schulden (eigene Spec, Vorschlag 009):** Rückzahlungen an Personen
  ausserhalb des Haushalts als Budgetposten mit Restschuld, die mit jedem Ist
  sinkt. Nutzt dieselbe Idee wie ein Topf (Start, Stand aus Ist), nur
  rückwärts.

- **Spec 007 Bündel:** Ein Topf gehört dann zu einem Bündel statt zu einem
  einzelnen Posten (zum Beispiel «Auto»). Das Datenmodell soll das nicht
  verbauen: `postenId` kann später durch einen Verweis auf ein Bündel ergänzt
  werden.
- **Etappe C Kontoauszug:** Auszahlung = Paar aus «+Betrag vom Space» und
  «−Betrag an die Firma»; Einzahlung = Dauerauftrag. Beides kann Fränkli dann
  als Vorschlag erkennen.
