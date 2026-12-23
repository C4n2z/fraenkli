// Regeln für Töpfe (Spec 006): Stand pro Monat, interne Schuld, Art des
// Topfs, «Reicht es bis zur nächsten Rechnung?» und Sparziel-Fortschritt.
//
// Ein Topf ist ein Space bei neon, verknüpft mit genau einem Budgetposten.
// Die Einzahlungen sind das Ist dieses Postens; sie werden nicht separat
// erfasst. Der Stand wird nie gespeichert, sondern immer berechnet.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten:
//
// topf:       { id, name, postenId, startMonat, startbetrag, zielbetrag,
//               startschuld, startschuldText } (siehe Spec 006, «Datenmodell»)
// posten:     der verknüpfte Budgetposten
// ist:        Map 'JJJJ-MM' → Ist-Betrag des Postens (fehlt = kein Ist)
// bewegungen: alle Bewegungen des Topfs, je { id, topfId, monat, art,
//             betrag, text }; art ist 'auszahlung', 'entnahme' oder
//             'ausgleich'

const {
  geltenderSollStand,
  istRestStand,
  monatsSoll,
  naechsteFaelligkeit,
  aufMonateVerteilen,
} = require('./budgetposten');
const { WAEHRUNG } = require('./betrag');
const { monatVerschieben } = require('./monat');

const BEWEGUNGSARTEN = ['auszahlung', 'entnahme', 'ausgleich'];

// Wie eine Bewegung den Stand verändert, in Rappen: Auszahlung und Entnahme
// nehmen Geld heraus, ein Ausgleich legt Geld zurück.
function wirkungAufStand(bewegung) {
  pruefeWaehrung(bewegung.betrag);
  if (bewegung.art === 'ausgleich') return bewegung.betrag.rappen;
  if (bewegung.art === 'auszahlung' || bewegung.art === 'entnahme') return -bewegung.betrag.rappen;
  throw new RangeError('Unbekannte Art der Bewegung');
}

// Der Monat, bis zu dem Fränkli den Stand prüft: der spätere von heute, der
// letzten Bewegung und dem letzten Ist. So fällt auch ein Minus auf, das
// erst durch eine schon erfasste spätere Bewegung entsteht.
function pruefenBis(topf, ist, bewegungen, heute) {
  let bis = heute;
  for (const b of bewegungen) if (b.monat > bis) bis = b.monat;
  for (const monat of ist.keys()) if (monat > bis) bis = monat;
  return bis < topf.startMonat ? topf.startMonat : bis;
}

// Verlauf vom Startmonat bis und mit bisMonat, ältester Monat zuerst:
// [{ monat, einzahlung, bewegungen, stand }]
//   einzahlung: Ist des Postens im Monat oder null (kein Ist)
//   bewegungen: die Bewegungen dieses Monats
//   stand:      Stand Ende des Monats (kann unter CHF 0.00 liegen)
// Liegt bisMonat vor dem Startmonat, ist der Verlauf leer.
function standVerlauf(topf, ist, bewegungen, bisMonat) {
  pruefeWaehrung(topf.startbetrag);
  const verlauf = [];
  let rappen = topf.startbetrag.rappen;
  for (let monat = topf.startMonat; monat <= bisMonat; monat = monatVerschieben(monat, 1)) {
    const einzahlung = ist.get(monat) ?? null;
    if (einzahlung) {
      pruefeWaehrung(einzahlung);
      rappen += einzahlung.rappen;
    }
    const imMonat = bewegungen.filter((b) => b.monat === monat);
    for (const b of imMonat) rappen += wirkungAufStand(b);
    verlauf.push({
      monat,
      einzahlung: einzahlung ? { ...einzahlung } : null,
      bewegungen: imMonat.map((b) => ({ ...b, betrag: { ...b.betrag } })),
      stand: chf(rappen),
    });
    if (monat === '9999-12') break;
  }
  return verlauf;
}

// Wie viele Monate die Detailseite im Verlauf zeigt.
const VERLAUF_MONATE = 12;

// Verlauf für die Detailseite: die letzten höchstens 12 Monate bis und mit
// heute, neueste zuerst. Er beginnt frühestens im Startmonat; startet der
// Topf erst nach heute, ist er leer. Zeilen wie bei standVerlauf.
function letzterVerlauf(topf, ist, bewegungen, heute) {
  const ab = monatVerschieben(heute, -(VERLAUF_MONATE - 1));
  return standVerlauf(topf, ist, bewegungen, heute)
    .filter((zeile) => zeile.monat >= ab)
    .reverse();
}

// Stand Ende eines Monats, oder null vor dem Startmonat.
function standEnde(topf, ist, bewegungen, monat) {
  if (monat < topf.startMonat) return null;
  return standVerlauf(topf, ist, bewegungen, monat).at(-1).stand;
}

// Der früheste Monat ab dem Startmonat, an dessen Ende der Topf im Minus
// wäre, oder null. heute: aktueller Monat (siehe pruefenBis).
function ersterMinusMonat(topf, ist, bewegungen, heute) {
  const verlauf = standVerlauf(topf, ist, bewegungen, pruefenBis(topf, ist, bewegungen, heute));
  return verlauf.find((z) => z.stand.rappen < 0)?.monat ?? null;
}

// Interne Schuld eines Topfs: schon offene Schuld beim Start plus alle
// Entnahmen minus alle Ausgleiche. Es zählen alle erfassten Bewegungen.
function interneSchuld(topf, bewegungen) {
  pruefeWaehrung(topf.startschuld);
  let rappen = topf.startschuld.rappen;
  for (const b of bewegungen) {
    pruefeWaehrung(b.betrag);
    if (b.art === 'entnahme') rappen += b.betrag.rappen;
    if (b.art === 'ausgleich') rappen -= b.betrag.rappen;
  }
  return chf(rappen);
}

// Gesamte interne Schuld: Summe über alle Töpfe.
// toepfeMitBewegungen: [{ topf, bewegungen }]
function interneSchuldGesamt(toepfeMitBewegungen) {
  const rappen = toepfeMitBewegungen.reduce(
    (summe, { topf, bewegungen }) => summe + interneSchuld(topf, bewegungen).rappen,
    0,
  );
  return chf(rappen);
}

// Hat der Posten im Monat einen Rhythmus mit Fälligkeit (Spec 004)?
function hatFaelligkeitIn(posten, monat) {
  const stand = geltenderSollStand(posten, monat);
  return stand !== null && !istRestStand(stand) && stand.zyklus !== 'monatlich';
}

// Art des Topfs im Monat, abgeleitet, nie gespeichert:
//   'rechnung' der Posten hat in diesem Monat einen Rhythmus mit Fälligkeit
//   'sparziel' sonst, wenn ein Zielbetrag gesetzt ist
//   'reserve'  sonst
function topfArt(topf, posten, monat) {
  if (hatFaelligkeitIn(posten, monat)) return 'rechnung';
  if (topf.zielbetrag) return 'sparziel';
  return 'reserve';
}

// Geplante Einzahlung in einem Monat: das Ist, wenn eingetragen, sonst das
// Monats-Soll des Postens. Erscheint der Posten im Monat nicht, CHF 0.00.
// Ein Topf gehört nie zum Restposten (Spec 006); falls der Posten in einem
// Monat trotzdem den Rest bekommt, ist dort nichts geplant.
function geplanteEinzahlung(posten, ist, monat) {
  const eingetragen = ist.get(monat);
  if (eingetragen) return eingetragen.rappen;
  if (istRestStand(geltenderSollStand(posten, monat))) return 0;
  return monatsSoll(posten, monat)?.rappen ?? 0;
}

// «Reicht der Stand bis zur nächsten Rechnung?» für den Monat M.
// Nur bei Art «Rechnung» und ab dem Startmonat, sonst null. Ebenso null, wenn
// der Posten keine Fälligkeit mehr hat.
//
// Rückgabe: {
//   faellig:     nächste Fälligkeit F ('JJJJ-MM'), ab M (M zählt mit)
//   rechnung:    Rechnungsbetrag des Soll-Stands, der in F gilt
//   erwartet:    Stand Ende Vormonat von M (im Startmonat: Startbetrag)
//                plus geplante Einzahlungen von M bis und mit F
//   reicht:      erwartet >= rechnung
//   fehlt:       rechnung minus erwartet, oder null, wenn es reicht
//   monate:      Anzahl Monate von M bis und mit F
//   mehrJeMonat: Vorschlag, fehlt geteilt durch monate, aufgerundet auf
//                Rappen; null, wenn es reicht
// }
// Fränkli ändert das Soll nie selbst; das ist nur ein Vorschlag.
function reichtEs(topf, posten, ist, bewegungen, monat) {
  if (monat < topf.startMonat) return null;
  if (topfArt(topf, posten, monat) !== 'rechnung') return null;
  const faellig = naechsteFaelligkeit(posten, monat);
  if (faellig === null) return null;

  const rechnung = geltenderSollStand(posten, faellig).betrag;
  pruefeWaehrung(rechnung);
  let rappen =
    monat === topf.startMonat
      ? topf.startbetrag.rappen
      : standEnde(topf, ist, bewegungen, monatVerschieben(monat, -1)).rappen;
  let monate = 0;
  for (let m = monat; m <= faellig; m = monatVerschieben(m, 1)) {
    rappen += geplanteEinzahlung(posten, ist, m);
    monate += 1;
    if (m === '9999-12') break;
  }

  const fehltRappen = rechnung.rappen - rappen;
  const reicht = fehltRappen <= 0;
  return {
    faellig,
    rechnung: { ...rechnung },
    erwartet: chf(rappen),
    reicht,
    fehlt: reicht ? null : chf(fehltRappen),
    monate,
    mehrJeMonat: reicht ? null : aufMonateVerteilen(chf(fehltRappen), monate),
  };
}

// Fortschritt eines Sparziels in ganzen Prozent, abgerundet (33.3 % → 33).
// Ein Stand unter CHF 0.00 zählt als 0 %. Über dem Ziel geht es über 100 %.
function sparzielProzent(stand, zielbetrag) {
  pruefeWaehrung(stand);
  pruefeWaehrung(zielbetrag);
  if (stand.rappen <= 0) return 0;
  return Math.floor((stand.rappen * 100) / zielbetrag.rappen);
}

// Summe der Ausgleiche eines Monats. Sie zählt in diesem Monat zu
// «verplant» (Spec 005), denn das Geld kommt vom gemeinsamen Konto.
// bewegungen: Bewegungen beliebiger Töpfe
function ausgleicheIn(bewegungen, monat) {
  let rappen = 0;
  for (const b of bewegungen) {
    if (b.art !== 'ausgleich' || b.monat !== monat) continue;
    pruefeWaehrung(b.betrag);
    rappen += b.betrag.rappen;
  }
  return chf(rappen);
}

// Ist im Monat schon eine Auszahlung erfasst?
function auszahlungIn(bewegungen, monat) {
  return bewegungen.some((b) => b.art === 'auszahlung' && b.monat === monat);
}

// Alles, was Liste und Detailseite über einen Topf im Monat zeigen.
// daten: { topf, posten, ist, bewegungen } wie oben
// monat: der angezeigte Monat ('JJJJ-MM'), meist der aktuelle
//
// Rückgabe: {
//   gestartet:  monat liegt ab dem Startmonat
//   art:        siehe topfArt; vor dem Start die Art im Startmonat
//   stand:      Stand Ende monat, oder null vor dem Start
//   reicht:     Ergebnis von reichtEs (null ausser bei «Rechnung»)
//   prozent:    Fortschritt bei «Sparziel» ab dem Start, sonst null
//   schuld:     interne Schuld (alle erfassten Bewegungen)
//   minusMonat: siehe ersterMinusMonat, oder null
//   faelligJetzt: Art «Rechnung», und die nächste Fälligkeit ist monat
//   bezahlt:    faelligJetzt, und in monat ist schon eine Auszahlung
//               erfasst. Dann zeigt der Topf «Rechnung … bezahlt» statt
//               «Reicht es?» (Ergänzung von Can, 23.12.2026).
// }
function topfZusammenfassung({ topf, posten, ist, bewegungen }, monat) {
  const gestartet = monat >= topf.startMonat;
  const art = topfArt(topf, posten, gestartet ? monat : topf.startMonat);
  const stand = standEnde(topf, ist, bewegungen, monat);
  const reicht = reichtEs(topf, posten, ist, bewegungen, monat);
  const faelligJetzt = reicht !== null && reicht.faellig === monat;
  return {
    gestartet,
    art,
    stand,
    reicht,
    faelligJetzt,
    bezahlt: faelligJetzt && auszahlungIn(bewegungen, monat),
    prozent: art === 'sparziel' && stand ? sparzielProzent(stand, topf.zielbetrag) : null,
    schuld: interneSchuld(topf, bewegungen),
    minusMonat: ersterMinusMonat(topf, ist, bewegungen, monat),
  };
}

// Summe der Stände aus topfZusammenfassung. Töpfe, die erst später starten
// (stand null), zählen nicht.
function standSumme(zusammenfassungen) {
  let rappen = 0;
  for (const { stand } of zusammenfassungen) {
    if (!stand) continue;
    pruefeWaehrung(stand);
    rappen += stand.rappen;
  }
  return chf(rappen);
}

// In dieser Version gibt es nur CHF (wie in src/monatsansicht.js).
function pruefeWaehrung(betrag) {
  if (!betrag || betrag.waehrung !== WAEHRUNG) throw new RangeError('Nur CHF wird unterstützt');
}

function chf(rappen) {
  return { rappen, waehrung: WAEHRUNG };
}

module.exports = {
  BEWEGUNGSARTEN,
  standVerlauf,
  letzterVerlauf,
  standEnde,
  ersterMinusMonat,
  interneSchuld,
  interneSchuldGesamt,
  topfArt,
  reichtEs,
  sparzielProzent,
  ausgleicheIn,
  topfZusammenfassung,
  standSumme,
};
