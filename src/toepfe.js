// Regeln für Töpfe (Spec 006): Stand pro Monat, interne Schuld, Art des
// Topfs, «Reicht es bis zur nächsten Rechnung?» und Sparziel-Fortschritt.
//
// Ein Topf ist ein Space bei neon, verknüpft mit einem oder mehreren
// Budgetposten (Spec 008). Die Einzahlungen sind das Ist des Topfs, ein
// Betrag pro Monat. Der Stand wird nie gespeichert, sondern immer
// berechnet.
//
// Wie src/budgetposten.js kennt diese Datei weder Express noch HTML noch den
// Speicher. Sie arbeitet nur mit einfachen Objekten:
//
// topf:       { id, name, zugehoerigkeiten, startMonat, startbetrag,
//               zielbetrag, startschuld, startschuldText, startschuldner }
//               (siehe Spec 006, 006b und 008, «Datenmodell»)
// posten:     der verknüpfte Budgetposten (bis Spec 008, Teil 2: genau
//             einer, siehe einzigerPostenId)
// ist:        Map 'JJJJ-MM' → Ist-Betrag des Topfs (fehlt = kein Ist)
// bewegungen: alle Bewegungen, die den Topf betreffen (siehe
//             bewegungenFuerTopf), je { id, topfId, monat, art, betrag,
//             text, schuldner, postenId }; art ist 'auszahlung', 'entnahme'
//             oder 'ausgleich'. postenId (welche Rechnung, Spec 008) hat
//             nur eine Auszahlung. Das sind die eigenen Bewegungen (topfId ist
//             dieser Topf) und die Rückzahlungen dieses Topfs an andere
//             Töpfe (Spec 006b).
// schuldner:  wer eine Entnahme zurückschuldet oder einen Ausgleich zahlt,
//             { art, id, text }; art ist 'topf', 'person', 'konto' oder
//             'sonstiges' (Spec 006b, «Datenmodell»)

const {
  geltenderSollStand,
  istRestStand,
  monatsSoll,
  naechsteFaelligkeit,
  aufMonateVerteilen,
  nameVergleichswert,
} = require('./budgetposten');
const { WAEHRUNG } = require('./betrag');
const { monatVerschieben } = require('./monat');

const BEWEGUNGSARTEN = ['auszahlung', 'entnahme', 'ausgleich'];
const SCHULDNER_ARTEN = ['topf', 'person', 'konto', 'sonstiges'];

// Zugehörigkeiten (Spec 008): Ein Topf gehört zu einem oder mehreren
// Posten, jeder ab einem Monat und optional bis zu einem Monat:
// topf.zugehoerigkeiten = [{ postenId, abMonat, bisMonat }], bisMonat null
// heisst offen. Ein Posten, der in einem Monat dazugehört, heisst dort
// Teil-Posten.

// Gilt die Zugehörigkeit im Monat?
function gehoertZuIn(zugehoerigkeit, monat) {
  const { abMonat, bisMonat } = zugehoerigkeit;
  return abMonat <= monat && (bisMonat === null || monat <= bisMonat);
}

// Die IDs der Teil-Posten eines Topfs im Monat, in der Reihenfolge der
// Zugehörigkeiten, ohne doppelte.
function teilPostenIds(topf, monat) {
  const ids = topf.zugehoerigkeiten.filter((z) => gehoertZuIn(z, monat)).map((z) => z.postenId);
  return [...new Set(ids)];
}

// Der erste Monat ab dem Start, in dem der Topf keinen Teil-Posten hat,
// oder null, wenn ab dem Start jeden Monat einer dazugehört. Weil
// Zugehörigkeiten nur ab und bis gelten, reicht es, den Start und jeden
// Monat nach einem bisMonat zu prüfen.
function ersterMonatOhnePosten(topf) {
  const kandidaten = [topf.startMonat];
  for (const z of topf.zugehoerigkeiten) {
    // Nach dem letzten gültigen Monat gibt es keinen weiteren.
    if (z.bisMonat !== null && z.bisMonat !== '9999-12') kandidaten.push(monatVerschieben(z.bisMonat, 1));
  }
  const luecken = kandidaten
    .filter((m) => m >= topf.startMonat && teilPostenIds(topf, m).length === 0)
    .sort();
  return luecken[0] ?? null;
}

// Der Topf, zu dem der Posten im Monat gehört, oder null.
// toepfe: alle Töpfe
function topfInMonat(toepfe, postenId, monat) {
  return (
    toepfe.find((t) => t.zugehoerigkeiten.some((z) => z.postenId === postenId && gehoertZuIn(z, monat))) ?? null
  );
}

// Übergang bis Spec 008, Teil 2 und 3: Detailseite, Liste, Monatsansicht
// und «Ausgaben eintragen» rechnen noch mit genau einem Posten pro Topf.
// Einen Topf mit mehreren Posten kann man in der Oberfläche noch nicht
// anlegen. Käme einer doch vor, lieber ein lauter Fehler als falsche Zahlen.
function einzigerPostenId(topf) {
  const ids = new Set(topf.zugehoerigkeiten.map((z) => z.postenId));
  if (ids.size !== 1) throw new RangeError('Töpfe mit mehreren Posten werden hier noch nicht unterstützt');
  return [...ids][0];
}

// Ist die Bewegung ein Ausgleich in einem anderen Topf, den der Topf mit
// topfId bezahlt hat? Dann sinkt sein Stand. Gespeichert ist dafür keine
// zweite Bewegung (Spec 006b).
function istRueckzahlungVon(bewegung, topfId) {
  return (
    bewegung.art === 'ausgleich' &&
    bewegung.topfId !== topfId &&
    bewegung.schuldner?.art === 'topf' &&
    bewegung.schuldner.id === topfId
  );
}

// Aus den Bewegungen aller Töpfe die, die einen Topf betreffen: seine
// eigenen und seine Rückzahlungen an andere Töpfe. Reihenfolge wie
// geliefert.
function bewegungenFuerTopf(topfId, alle) {
  return alle.filter((b) => b.topfId === topfId || istRueckzahlungVon(b, topfId));
}

// Wie eine Bewegung den Stand des Topfs topfId verändert, in Rappen:
// Auszahlung und Entnahme nehmen Geld heraus, ein Ausgleich legt Geld
// zurück. Zahlt der Topf einem anderen Topf zurück, nimmt das Geld heraus.
// Eine Bewegung, die den Topf gar nicht betrifft, ist ein Programmfehler.
function wirkungAufStand(bewegung, topfId) {
  pruefeWaehrung(bewegung.betrag);
  if (!BEWEGUNGSARTEN.includes(bewegung.art)) throw new RangeError('Unbekannte Art der Bewegung');
  if (istRueckzahlungVon(bewegung, topfId)) return -bewegung.betrag.rappen;
  if (bewegung.topfId !== topfId) throw new RangeError('Die Bewegung betrifft den Topf nicht');
  if (bewegung.art === 'ausgleich') return bewegung.betrag.rappen;
  return -bewegung.betrag.rappen;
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
//   einzahlung: Ist des Topfs im Monat oder null (kein Ist)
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
    for (const b of imMonat) rappen += wirkungAufStand(b, topf.id);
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

// Verlauf für die Detailseite (Spec 006b, Teil 5b), neueste Monate zuerst:
// { monate, aeltere, ganz }
//   monate:  Zeilen wie bei standVerlauf, vom Startmonat bis zum späteren
//            von heute, letzter Bewegung und letztem Ist (wie die
//            Minus-Prüfung). Monate nach heute nur mit Ist oder Bewegung.
//            Ohne alle nur die letzten 12 Monate bis heute (und spätere).
//   aeltere: es gibt ältere Monate, die nicht gezeigt werden
//   ganz:    der Startmonat ist sichtbar (oder der Topf startet erst)
// Startet der Topf erst nach heute, stehen nur Monate mit Ist oder
// Bewegung darin (oft keine).
function verlaufFuerSeite(topf, ist, bewegungen, heute, alle = false) {
  const ab = monatVerschieben(heute, -(VERLAUF_MONATE - 1));
  const aeltere = !alle && topf.startMonat < ab;
  const monate = standVerlauf(topf, ist, bewegungen, pruefenBis(topf, ist, bewegungen, heute))
    .filter((z) => z.monat <= heute || z.einzahlung || z.bewegungen.length > 0)
    .filter((z) => alle || z.monat >= ab)
    .reverse();
  return { monate, aeltere, ganz: !aeltere };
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
// Entnahmen minus alle Ausgleiche. Es zählen alle erfassten eigenen
// Bewegungen, nicht die Rückzahlungen dieses Topfs an andere Töpfe.
function interneSchuld(topf, bewegungen) {
  pruefeWaehrung(topf.startschuld);
  let rappen = topf.startschuld.rappen;
  for (const b of bewegungen) {
    if (b.topfId !== topf.id) continue;
    pruefeWaehrung(b.betrag);
    if (b.art === 'entnahme') rappen += b.betrag.rappen;
    if (b.art === 'ausgleich') rappen -= b.betrag.rappen;
  }
  return chf(rappen);
}

// Schlüssel, an dem man denselben Schuldner erkennt: 'topf:<id>',
// 'person:<id>', 'konto' oder 'sonstiges:<text>'. Bei «Sonstiges» zählt
// der Text ohne Gross-/Kleinschreibung und ohne Leerzeichen am Rand.
// Ein fehlender oder ungültiger Schuldner ist ein Programmfehler.
function schuldnerSchluessel(schuldner) {
  if (!schuldner || !SCHULDNER_ARTEN.includes(schuldner.art)) {
    throw new TypeError('Ungültiger Schuldner');
  }
  if (schuldner.art === 'konto') return 'konto';
  const wert = schuldner.art === 'sonstiges' ? schuldner.text : schuldner.id;
  if (typeof wert !== 'string' || wert.trim() === '') throw new TypeError('Ungültiger Schuldner');
  if (schuldner.art === 'sonstiges') return `sonstiges:${nameVergleichswert(wert)}`;
  return `${schuldner.art}:${wert}`;
}

// Ist es derselbe Schuldner?
function gleicherSchuldner(a, b) {
  return schuldnerSchluessel(a) === schuldnerSchluessel(b);
}

// Schuld je Schuldner gegenüber einem Topf (Spec 006b, «Schuld pro
// Schuldner»): die Startschuld, falls der Schuldner sie hat, plus seine
// Entnahmen minus seine Ausgleiche. Nur eigene Bewegungen zählen.
//
// Rückgabe: [{ schuldner, betrag }] in der Reihenfolge, in der ein
// Schuldner zuerst vorkommt (Startschuld zuerst). Auch Summen von CHF 0.00
// oder darunter stehen drin (für die Prüfung beim Löschen); nur die
// offenen liefert offeneSchulden.
function schuldJeSchuldner(topf, bewegungen) {
  pruefeWaehrung(topf.startschuld);
  const summen = new Map(); // Schlüssel → { schuldner, rappen }
  const dazu = (schuldner, rappen) => {
    const schluessel = schuldnerSchluessel(schuldner);
    const bisher = summen.get(schluessel);
    if (bisher) bisher.rappen += rappen;
    else summen.set(schluessel, { schuldner, rappen });
  };
  if (topf.startschuld.rappen > 0) dazu(topf.startschuldner, topf.startschuld.rappen);
  for (const b of bewegungen) {
    if (b.topfId !== topf.id || b.art === 'auszahlung') continue;
    pruefeWaehrung(b.betrag);
    dazu(b.schuldner, b.art === 'entnahme' ? b.betrag.rappen : -b.betrag.rappen);
  }
  return [...summen.values()].map(({ schuldner, rappen }) => ({
    schuldner: { ...schuldner },
    betrag: chf(rappen),
  }));
}

// Nur die Schuldner, die noch etwas schulden (mehr als CHF 0.00).
function offeneSchulden(topf, bewegungen) {
  return schuldJeSchuldner(topf, bewegungen).filter((s) => s.betrag.rappen > 0);
}

// Schuld eines Schuldners gegenüber dem Topf; CHF 0.00, wenn er nichts
// schuldet.
function schuldVon(topf, bewegungen, schuldner) {
  const schluessel = schuldnerSchluessel(schuldner);
  const gefunden = schuldJeSchuldner(topf, bewegungen).find(
    (s) => schuldnerSchluessel(s.schuldner) === schluessel,
  );
  return gefunden ? gefunden.betrag : chf(0);
}

// Sperre gegen Minus (Spec 006b): Fiele der Topf mit der neuen Bewegung ab
// ihrem Monat an einem Monatsende unter CHF 0.00? Rechnet nur mit den
// übergebenen Daten und speichert nichts. Ob gesperrt wird, entscheidet,
// wer die Funktion aufruft (beim Import in Etappe C nur ein Hinweis).
//
// daten: { topf, ist, bewegungen } wie oben, ohne die neue Bewegung
// neue:  die Bewegung, die erfasst werden soll. Sie gehört zum Topf oder
//        ist eine Rückzahlung dieses Topfs an einen anderen.
// heute: aktueller Monat; geprüft wird bis wie bei ersterMinusMonat
//
// Rückgabe: null, wenn es reicht oder die Bewegung Geld hineinlegt. Sonst
// { monat, verfuegbar }: der früheste Monat, in dem es nicht reicht, und
// der Stand Ende dieses Monats ohne die neue Bewegung.
//
// Vor dem Startmonat gibt es den Topf noch nicht: Wer dann Geld
// herausnimmt, wird immer gesperrt, mit CHF 0.00 verfügbar (gleich wie
// verfuegbarAb). Sonst fiele etwa eine Rückzahlung eines später
// gestarteten Topfs still aus seinem Verlauf.
function zuWenigImTopf({ topf, ist, bewegungen }, neue, heute) {
  if (wirkungAufStand(neue, topf.id) >= 0) return null;
  if (neue.monat < topf.startMonat) return { monat: neue.monat, verfuegbar: chf(0) };
  const mit = [...bewegungen, neue];
  const bis = pruefenBis(topf, ist, mit, heute);
  const verlaufMit = standVerlauf(topf, ist, mit, bis);
  const verlaufOhne = standVerlauf(topf, ist, bewegungen, bis);
  const index = verlaufMit.findIndex((z) => z.monat >= neue.monat && z.stand.rappen < 0);
  if (index === -1) return null;
  return { monat: verlaufMit[index].monat, verfuegbar: verlaufOhne[index].stand };
}

// Wie viel sich ab einem Monat höchstens herausnehmen lässt, ohne dass der
// Topf an einem Monatsende ab dann unter CHF 0.00 fällt: der tiefste Stand
// ab diesem Monat (für die Hilfe am Betrag; gleiche Rechnung wie
// zuWenigImTopf). Liegt der Monat vor dem Start, gibt es den Topf noch
// nicht: dann CHF 0.00. Kann unter CHF 0.00 liegen, wenn der Topf schon im
// Minus wäre.
function verfuegbarAb({ topf, ist, bewegungen }, monat, heute) {
  if (monat < topf.startMonat) return chf(0);
  const bis = pruefenBis(topf, ist, bewegungen, monat > heute ? monat : heute);
  const staende = standVerlauf(topf, ist, bewegungen, bis)
    .filter((z) => z.monat >= monat)
    .map((z) => z.stand.rappen);
  return chf(Math.min(...staende));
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

// Seite «Interne Schulden» (Spec 006b): die offenen Schulden aller Töpfe,
// nach Schuldner zusammengefasst. Ein Schuldner, der nichts mehr schuldet,
// fehlt.
// toepfeMitBewegungen: [{ topf, bewegungen }]
//
// Rückgabe: [{ schuldner, summe, an: [{ topf, betrag }] }]. Schuldner in
// der Reihenfolge, in der sie zuerst vorkommen; die Gläubiger je Schuldner
// in der gelieferten Reihenfolge der Töpfe. Nach Namen sortiert die
// Ansicht, denn nur sie kennt die angezeigten Namen.
function schuldenNachSchuldner(toepfeMitBewegungen) {
  const gruppen = new Map(); // Schlüssel → { schuldner, rappen, an }
  for (const { topf, bewegungen } of toepfeMitBewegungen) {
    for (const { schuldner, betrag } of offeneSchulden(topf, bewegungen)) {
      const schluessel = schuldnerSchluessel(schuldner);
      if (!gruppen.has(schluessel)) gruppen.set(schluessel, { schuldner, rappen: 0, an: [] });
      const gruppe = gruppen.get(schluessel);
      gruppe.rappen += betrag.rappen;
      gruppe.an.push({ topf, betrag });
    }
  }
  return [...gruppen.values()].map(({ schuldner, rappen, an }) => ({ schuldner, summe: chf(rappen), an }));
}

// Wem schuldet ein Topf noch etwas (Detailseite, «Dieser Topf schuldet»)?
// Nur offene Schulden bei anderen Töpfen, Gläubiger in der gelieferten
// Reihenfolge der Töpfe.
// toepfeMitBewegungen: [{ topf, bewegungen }]
// Rückgabe: [{ topf, betrag }]
function schuldetAn(topfId, toepfeMitBewegungen) {
  const gruppe = schuldenNachSchuldner(toepfeMitBewegungen).find(
    ({ schuldner }) => schuldner.art === 'topf' && schuldner.id === topfId,
  );
  return gruppe ? gruppe.an : [];
}

// Löschsperre (Spec 006b, «Löschen»): Ist ein Topf oder eine Person noch
// an einer offenen Schuld beteiligt? Ein Topf ist es, wenn ihm jemand etwas
// schuldet oder wenn er selbst einem anderen Topf schuldet; eine Person,
// wenn sie einem Topf schuldet. Schulden von CHF 0.00 zählen nicht.
// beteiligter: { art: 'topf' | 'person', id }
// toepfeMitBewegungen: [{ topf, bewegungen }]
function inOffenerSchuld(beteiligter, toepfeMitBewegungen) {
  const { art, id } = beteiligter;
  return schuldenNachSchuldner(toepfeMitBewegungen).some(
    ({ schuldner, an }) =>
      (schuldner.art === art && schuldner.id === id) ||
      (art === 'topf' && an.some(({ topf }) => topf.id === id)),
  );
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

// Summe der Ausgleiche eines Monats, die das gemeinsame Konto bezahlt hat.
// Nur sie zählen in diesem Monat zu «verplant» (Spec 005). Zahlt ein
// anderer Topf, eine Person oder «Sonstiges» zurück, bleibt das
// Monatsbudget gleich (Spec 006b, «Ausgleich: wer zahlt zurück?»).
// bewegungen: Bewegungen beliebiger Töpfe
function ausgleicheIn(bewegungen, monat) {
  let rappen = 0;
  for (const b of bewegungen) {
    if (b.art !== 'ausgleich' || b.monat !== monat || b.schuldner?.art !== 'konto') continue;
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
  gehoertZuIn,
  teilPostenIds,
  ersterMonatOhnePosten,
  topfInMonat,
  einzigerPostenId,
  BEWEGUNGSARTEN,
  SCHULDNER_ARTEN,
  bewegungenFuerTopf,
  schuldnerSchluessel,
  gleicherSchuldner,
  schuldJeSchuldner,
  offeneSchulden,
  schuldVon,
  zuWenigImTopf,
  verfuegbarAb,
  standVerlauf,
  verlaufFuerSeite,
  standEnde,
  ersterMinusMonat,
  interneSchuld,
  interneSchuldGesamt,
  schuldenNachSchuldner,
  schuldetAn,
  inOffenerSchuld,
  topfArt,
  reichtEs,
  sparzielProzent,
  ausgleicheIn,
  topfZusammenfassung,
  standSumme,
};
