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
// postenListe: alle Posten, mindestens die Teil-Posten des Topfs; welche
//             in einem Monat dazugehören, sagt teilPostenIds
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
  monateDes,
  istFaelligkeitsmonat,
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

// Der Posten mit der ID aus der Liste. Fehlt ein Teil-Posten, hat der
// Aufrufer zu wenig Posten mitgegeben: lieber laut abbrechen als falsch
// rechnen.
function postenNachId(postenListe, id) {
  const posten = postenListe.find((p) => p.id === id);
  if (!posten) throw new RangeError('Ein Teil-Posten des Topfs fehlt');
  return posten;
}

// Die Teil-Posten im Monat, in der Reihenfolge der Zugehörigkeiten.
function teilPostenIn(topf, postenListe, monat) {
  return teilPostenIds(topf, monat).map((id) => postenNachId(postenListe, id));
}

// Alle Posten, die irgendwann zum Topf gehören, ohne doppelte, in der
// Reihenfolge der Zugehörigkeiten.
function alleTeilPosten(topf, postenListe) {
  const ids = [...new Set(topf.zugehoerigkeiten.map((z) => z.postenId))];
  return ids.map((id) => postenNachId(postenListe, id));
}

// Soll des Topfs im Monat (Spec 008): Summe der Monats-Solls aller
// Teil-Posten in diesem Monat. Die eine Stelle, die das rechnet; das Soll
// je Posten kommt nur aus monatsSoll. Ein Posten, der im Monat nicht
// erscheint, zählt CHF 0.00. Ein Topf gehört nie zum Restposten (Spec 006);
// bekäme ein Teil-Posten trotzdem den Rest, zählt er auch CHF 0.00.
// postenListe: alle Posten, mindestens die Teil-Posten
function topfSoll(topf, postenListe, monat) {
  let rappen = 0;
  for (const posten of teilPostenIn(topf, postenListe, monat)) {
    if (istRestStand(geltenderSollStand(posten, monat))) continue;
    const soll = monatsSoll(posten, monat);
    if (!soll) continue;
    pruefeWaehrung(soll);
    rappen += soll.rappen;
  }
  return chf(rappen);
}

// Art des Topfs im Monat, abgeleitet, nie gespeichert:
//   'rechnung' mindestens ein Teil-Posten hat in diesem Monat einen
//              Rhythmus mit Fälligkeit (ein Rechnungs-Teil)
//   'sparziel' sonst, wenn ein Zielbetrag gesetzt ist
//   'reserve'  sonst
function topfArt(topf, postenListe, monat) {
  if (teilPostenIn(topf, postenListe, monat).some((p) => hatFaelligkeitIn(p, monat))) return 'rechnung';
  if (topf.zielbetrag) return 'sparziel';
  return 'reserve';
}

// Geplante Einzahlung in einem Monat: das Ist, wenn eingetragen, sonst das
// Soll des Topfs (topfSoll).
function geplanteEinzahlung(topf, postenListe, ist, monat) {
  const eingetragen = ist.get(monat);
  if (eingetragen) return eingetragen.rappen;
  return topfSoll(topf, postenListe, monat).rappen;
}

// Die Rechnung des Postens im Monat: der Betrag, wenn der Posten in diesem
// Monat Teil-Posten ist und eine Fälligkeit hat, sonst null.
function rechnungIn(topf, posten, monat) {
  if (!teilPostenIds(topf, monat).includes(posten.id)) return null;
  if (!hatFaelligkeitIn(posten, monat)) return null;
  const stand = geltenderSollStand(posten, monat);
  if (!istFaelligkeitsmonat(stand, monat)) return null;
  pruefeWaehrung(stand.betrag);
  return stand.betrag;
}

// Monat verschieben; am Rand des Kalenders null statt eines Fehlers.
function verschobenOderNull(monat, anzahl) {
  try {
    return monatVerschieben(monat, anzahl);
  } catch {
    return null;
  }
}

// Wie weit eine Auszahlung höchstens von ihrer Fälligkeit entfernt liegt.
const ZUORDNUNG_MONATE = 11;

// Zu welcher Fälligkeit des Postens gehört eine Auszahlung im Monat?
// Eigene Auslegung von Spec 008 («zählt als bezahlt»): zur nächstgelegenen
// Fälligkeit, in der der Posten Teil-Posten ist, vorher oder nachher und
// höchstens 11 Monate entfernt. Bei Gleichstand zur früheren. Beispiel
// jährlich im März: April 2026 gehört zu März 2026 (verspätet bezahlt),
// Februar 2027 zu März 2027 (früh bezahlt). Ohne passende Fälligkeit: null.
function zugeordneteFaelligkeit(topf, posten, monat) {
  for (let abstand = 0; abstand <= ZUORDNUNG_MONATE; abstand += 1) {
    const vorher = verschobenOderNull(monat, -abstand);
    if (vorher && rechnungIn(topf, posten, vorher)) return vorher;
    const nachher = verschobenOderNull(monat, abstand);
    if (nachher && rechnungIn(topf, posten, nachher)) return nachher;
  }
  return null;
}

// Ist die Rechnung des Postens, fällig im Monat faellig, schon bezahlt?
// Ja, wenn ihr mindestens eine Auszahlung dieses Postens gehört (siehe
// zugeordneteFaelligkeit).
function rechnungBezahlt(topf, posten, bewegungen, faellig) {
  return bewegungen.some(
    (b) =>
      b.topfId === topf.id &&
      b.art === 'auszahlung' &&
      b.postenId === posten.id &&
      zugeordneteFaelligkeit(topf, posten, b.monat) === faellig,
  );
}

// Nächste offene Fälligkeit des Postens ab dem Monat (der Monat zählt
// mit): ein Fälligkeitsmonat, in dem der Posten Teil-Posten ist und dessen
// Rechnung noch nicht bezahlt ist. Gibt es keine: null.
function naechsteOffeneFaelligkeit(topf, posten, bewegungen, monat) {
  let ab = monat;
  for (;;) {
    const faellig = naechsteFaelligkeit(posten, ab);
    if (faellig === null) return null;
    if (rechnungIn(topf, posten, faellig) && !rechnungBezahlt(topf, posten, bewegungen, faellig)) return faellig;
    // Weiter suchen lohnt sich nur, wenn der Posten danach noch dazugehört.
    const spaeter = topf.zugehoerigkeiten.some(
      (z) => z.postenId === posten.id && (z.bisMonat === null || z.bisMonat > faellig),
    );
    ab = verschobenOderNull(faellig, 1);
    if (!spaeter || ab === null) return null;
  }
}

// Zählt der Posten ab dem Monat als Rechnungs-Teil? Ja, wenn er im Monat
// eine Fälligkeit hat oder ab dem Monat noch eine bekommt. So erscheint
// ein jährlicher Posten, dessen erstes Soll erst später beginnt, nicht als
// «ohne Fälligkeit» (Spec 008, Teil 4c).
function istRechnungsTeilAb(posten, monat) {
  return hatFaelligkeitIn(posten, monat) || naechsteFaelligkeit(posten, monat) !== null;
}

// Nächste Fälligkeit des Postens ab dem Monat (der Monat zählt mit), für
// «fällig im …» in Postenliste und Monatsansicht (Spec 008, Teil 4c). Wie
// naechsteFaelligkeit, aber eine Fälligkeit, deren Rechnung im Topf schon
// bezahlt ist, wird übersprungen (gleiche Zuordnung wie «bezahlt», siehe
// rechnungBezahlt). So sagen Liste, Monatsansicht und die Karte «Posten in
// diesem Topf» dasselbe. Gehört der Posten in jenem Monat zu keinem Topf,
// gilt die Fälligkeit nach Kalender.
// toepfeMitBewegungen: [{ topf, bewegungen }] aller Töpfe
// Die Schleife endet: Jede Auszahlung gehört zu höchstens einer Fälligkeit.
function naechsteUnbezahlteFaelligkeit(posten, toepfeMitBewegungen, monat) {
  let ab = monat;
  for (;;) {
    const faellig = naechsteFaelligkeit(posten, ab);
    if (faellig === null) return null;
    const eintrag = toepfeMitBewegungen.find(({ topf }) =>
      topf.zugehoerigkeiten.some((z) => z.postenId === posten.id && gehoertZuIn(z, faellig)),
    );
    if (!eintrag || !rechnungBezahlt(eintrag.topf, posten, eintrag.bewegungen, faellig)) return faellig;
    ab = verschobenOderNull(faellig, 1);
    if (ab === null) return null;
  }
}

// Was passiert, wenn der Posten gelöscht wird, der zum Topf gehört (Spec
// 008, «Löschen»)? Die eine Stelle für diese Regel; Speicher und Seite
// «Posten löschen?» fragen beide hier.
// bewegungen: die Bewegungen des Topfs
//
// Rückgabe: {
//   topfBleibt: der Topf hat noch andere Posten und bleibt; sonst wird er
//               mitgelöscht (Spec 006, mit der Schulden-Sperre aus 006b)
//   rechnungen: Anzahl «Rechnung bezahlt» für diesen Posten im Topf; ist
//               sie grösser als 0, ist das Löschen gesperrt (nur wenn der
//               Topf bleibt)
//   luecke:     erster Monat, in dem der Topf danach keinen Posten hätte,
//               oder null; auch dann ist das Löschen gesperrt
// }
function postenLoeschFolgen(topf, postenId, bewegungen) {
  const andere = topf.zugehoerigkeiten.filter((z) => z.postenId !== postenId);
  if (andere.length === 0) return { topfBleibt: false, rechnungen: 0, luecke: null };
  const rechnungen = bewegungen.filter(
    (b) => b.topfId === topf.id && b.art === 'auszahlung' && b.postenId === postenId,
  ).length;
  return { topfBleibt: true, rechnungen, luecke: ersterMonatOhnePosten({ ...topf, zugehoerigkeiten: andere }) };
}

// Neue Zugehörigkeiten, wenn ab abMonat genau die Posten postenIds zum Topf
// gehören (Spec 008, «Posten hinzufügen oder herausnehmen»). Monate davor
// bleiben, wie sie sind:
// - endet eine Zugehörigkeit vor dem Vormonat, bleibt sie;
// - beginnt sie erst ab abMonat, fällt sie weg (auch eine geplante);
// - reicht sie bis in den Vormonat oder weiter, endet sie dort, ausser ihr Posten ist
//   gewählt: dann läuft sie offen weiter (kein Stückeln);
// - jeder andere gewählte Posten gehört ab abMonat offen dazu.
// Der übergebene Topf bleibt unverändert.
function zugehoerigkeitenAb(topf, abMonat, postenIds) {
  const vormonat = monatVerschieben(abMonat, -1);
  const gewaehlt = new Set(postenIds);
  const weiter = new Set();
  const liste = [];
  for (const z of topf.zugehoerigkeiten) {
    if (z.abMonat >= abMonat) continue;
    // Endet sie genau im Vormonat und ist ihr Posten gewählt, läuft sie
    // ebenfalls weiter.
    if (z.bisMonat !== null && z.bisMonat < vormonat) {
      liste.push({ ...z });
    } else if (gewaehlt.has(z.postenId)) {
      liste.push({ ...z, bisMonat: null });
      weiter.add(z.postenId);
    } else {
      liste.push({ ...z, bisMonat: vormonat });
    }
  }
  for (const postenId of postenIds) {
    if (!weiter.has(postenId)) liste.push({ postenId, abMonat, bisMonat: null });
  }
  return liste;
}

// «Reicht der Stand für die Rechnungen des Topfs?» für den Monat M (Spec
// 006, für mehrere Teil-Posten Spec 008).
// Nur bei Art «Rechnung» und ab dem Startmonat, sonst null. Ebenso null, wenn
// kein Teil-Posten mehr eine offene Fälligkeit hat.
//
// Gerechnet wird Monat für Monat von M bis zur spätesten nächsten offenen
// Fälligkeit aller Teil-Posten: Stand Ende Vormonat (im Startmonat der
// Startbetrag), plus die geplante Einzahlung, minus alle Auszahlungen, die
// in diesem Monat erfasst sind, minus die offenen Rechnungen dieses Monats
// (Reihenfolge der Zugehörigkeiten). Eine bezahlte Rechnung zählt nicht
// noch einmal; ihr Geld ist mit der Auszahlung schon weg. Entnahmen und
// Ausgleiche ab M zählen hier nicht (Ausleihen soll «Reicht es?» nicht
// verändern). Reserve-Teile erhöhen nur das Soll.
//
// Rückgabe: {
//   faellig:     Monat der ersten offenen Rechnung, die nicht gedeckt ist;
//                reicht alles, die nächste offene Rechnung
//   postenId:    welcher Teil-Posten diese Rechnung hat
//   rechnung:    ihr Betrag (Soll-Stand, der in faellig gilt)
//   erwartet:    was für diese Rechnung bereitliegt (siehe oben)
//   reicht:      alle offenen Rechnungen bis dahin sind gedeckt
//   fehlt:       rechnung minus erwartet, oder null, wenn es reicht
//   monate:      Anzahl Monate von M bis und mit faellig
//   mehrJeMonat: Vorschlag, fehlt geteilt durch monate, aufgerundet auf
//                Rappen; null, wenn es reicht
// }
// Fränkli ändert das Soll nie selbst; das ist nur ein Vorschlag.
function reichtEs(topf, postenListe, ist, bewegungen, monat) {
  if (monat < topf.startMonat) return null;
  if (topfArt(topf, postenListe, monat) !== 'rechnung') return null;
  const posten = alleTeilPosten(topf, postenListe);
  const offen = posten.map((p) => naechsteOffeneFaelligkeit(topf, p, bewegungen, monat)).filter((f) => f !== null);
  if (offen.length === 0) return null;
  const bis = offen.reduce((spaet, f) => (f > spaet ? f : spaet));

  let rappen =
    monat === topf.startMonat
      ? topf.startbetrag.rappen
      : standEnde(topf, ist, bewegungen, monatVerschieben(monat, -1)).rappen;
  let monate = 0;
  let naechste = null;
  for (let m = monat; m !== null && m <= bis; m = verschobenOderNull(m, 1)) {
    rappen += geplanteEinzahlung(topf, postenListe, ist, m);
    monate += 1;
    for (const b of bewegungen) {
      if (b.topfId !== topf.id || b.art !== 'auszahlung' || b.monat !== m) continue;
      pruefeWaehrung(b.betrag);
      rappen -= b.betrag.rappen;
    }
    for (const p of posten) {
      const rechnung = rechnungIn(topf, p, m);
      if (!rechnung || rechnungBezahlt(topf, p, bewegungen, m)) continue;
      const diese = { faellig: m, postenId: p.id, rechnung, erwartet: rappen, monate };
      if (rappen < rechnung.rappen) return reichtErgebnis(diese, false);
      naechste ??= diese;
      rappen -= rechnung.rappen;
    }
  }
  return reichtErgebnis(naechste, true);
}

// Ergebnis von reichtEs für eine Rechnung.
function reichtErgebnis({ faellig, postenId, rechnung, erwartet, monate }, reicht) {
  const fehlt = reicht ? null : chf(rechnung.rappen - erwartet);
  return {
    faellig,
    postenId,
    rechnung: { ...rechnung },
    erwartet: chf(erwartet),
    reicht,
    fehlt,
    monate,
    mehrJeMonat: reicht ? null : aufMonateVerteilen(fehlt, monate),
  };
}

// Die Rechnungen, die im Monat fällig sind, je Teil-Posten:
// [{ postenId, name, rechnung, bezahlt }] in der Reihenfolge der
// Zugehörigkeiten. name ist der Name des Postens (für die Anzeige).
function rechnungenIn(topf, postenListe, bewegungen, monat) {
  const liste = [];
  for (const p of alleTeilPosten(topf, postenListe)) {
    const rechnung = rechnungIn(topf, p, monat);
    if (!rechnung) continue;
    liste.push({
      postenId: p.id,
      name: p.name,
      rechnung: { ...rechnung },
      bezahlt: rechnungBezahlt(topf, p, bewegungen, monat),
    });
  }
  return liste;
}

// Nach Name sortiert, gleiche Regel wie die Postenliste.
function nachName(liste, name = (e) => e.name) {
  return [...liste].sort((a, b) => nameVergleichswert(name(a)).localeCompare(nameVergleichswert(name(b)), 'de-CH'));
}

// Die Teil-Posten für die Karte «Posten in diesem Topf» der Detailseite
// (Spec 008, «Anzeige»), im Monat; vor dem Start im Startmonat.
// daten: { topf, postenListe, bewegungen } wie bei topfZusammenfassung
//
// Rückgabe: { teile, summe }
//   teile: [{ posten, soll, faellig }] alphabetisch nach Name
//          soll:    Monatsanteil (monatsSoll), CHF 0.00, wenn der Posten im
//                   Monat nicht erscheint
//          faellig: nächste offene Fälligkeit ab dem Monat (eine bezahlte
//                   Rechnung zählt nicht mehr), oder null: bei einem
//                   Reserve-Teil (rechnung false) oder wenn im Topf keine
//                   mehr offen ist
//          rechnung: der Posten hat im Monat eine Fälligkeit oder bekommt
//                   noch eine (istRechnungsTeilAb)
//   summe: Soll des Topfs (topfSoll)
function topfTeile({ topf, postenListe, bewegungen }, monat) {
  const m = monat < topf.startMonat ? topf.startMonat : monat;
  const teile = teilPostenIn(topf, postenListe, m).map((posten) => {
    const rechnung = istRechnungsTeilAb(posten, m);
    const soll = istRestStand(geltenderSollStand(posten, m)) ? null : monatsSoll(posten, m);
    return {
      posten: { ...posten },
      soll: soll ? { ...soll } : chf(0),
      rechnung,
      faellig: rechnung ? naechsteOffeneFaelligkeit(topf, posten, bewegungen, m) : null,
    };
  });
  return { teile: nachName(teile, (t) => t.posten.name), summe: topfSoll(topf, postenListe, m) };
}

// Die Auswahl «Welche Rechnung?» im Formular «Rechnung bezahlt erfassen»
// (Spec 008, Teil 4b). Ohne JavaScript kann sie nicht auf den gewählten
// Monat reagieren: Darum stehen alle Posten darin, die irgendwann zum Topf
// gehören; ob der gewählte im Monat dazugehört, prüft
// bewegungEingabePruefen.
// daten: { topf, postenListe, bewegungen } wie bei topfZusammenfassung
// monat: der vorgewählte oder gewählte Monat, für die Fälligkeit
//
// Rückgabe: [{ posten, rechnung, faellig }] alphabetisch nach Name
//   rechnung: der Posten hat im Monat eine Fälligkeit oder bekommt noch
//             eine (istRechnungsTeilAb; sonst «ohne Fälligkeit»)
//   faellig:  nächste offene Fälligkeit ab dem Monat, oder null
// Gehören weniger als zwei Posten zum Topf, ist die Liste leer: Dann gibt
// es kein Feld, der Posten wird automatisch gesetzt.
function rechnungsAuswahl({ topf, postenListe, bewegungen }, monat) {
  const posten = alleTeilPosten(topf, postenListe);
  if (posten.length < 2) return [];
  const liste = posten.map((p) => {
    const rechnung = istRechnungsTeilAb(p, monat);
    return {
      posten: { ...p },
      rechnung,
      faellig: rechnung ? naechsteOffeneFaelligkeit(topf, p, bewegungen, monat) : null,
    };
  });
  return nachName(liste, (e) => e.posten.name);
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

// Alles, was Liste und Detailseite über einen Topf im Monat zeigen.
// daten: { topf, postenListe, ist, bewegungen } wie oben; postenListe:
//        alle Posten, mindestens die Teil-Posten des Topfs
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
//   monat:      der Monat der Zusammenfassung
//   rechnungenJetzt: die Rechnungen, die in monat fällig sind (ab dem
//               Start), siehe rechnungenIn: [{ postenId, rechnung, bezahlt }]
//   faelligJetzt: Art «Rechnung», und in monat ist eine Rechnung fällig
//   bezahlt:    faelligJetzt, und alle Rechnungen von monat sind bezahlt.
//               Dann zeigt der Topf «Rechnung … bezahlt» statt «Reicht
//               es?» (Ergänzung von Can, 23.12.2026). reicht zeigt dann
//               schon auf die nächste offene Rechnung.
//   anzahlPosten: wie viele Teil-Posten der Topf im Monat hat (vor dem
//               Start im Startmonat)
//   mehrere:    anzahlPosten ist 2 oder mehr. Dann nennen die Texte die
//               Posten (Spec 008, Teil 4a); mit einem Posten bleibt alles
//               wie vorher.
//   reichtName: Name des Postens, um dessen Rechnung es bei reicht geht,
//               oder null
// }
function topfZusammenfassung({ topf, postenListe, ist, bewegungen }, monat) {
  const gestartet = monat >= topf.startMonat;
  const art = topfArt(topf, postenListe, gestartet ? monat : topf.startMonat);
  const stand = standEnde(topf, ist, bewegungen, monat);
  const reicht = reichtEs(topf, postenListe, ist, bewegungen, monat);
  const rechnungenJetzt = gestartet ? rechnungenIn(topf, postenListe, bewegungen, monat) : [];
  const faelligJetzt = art === 'rechnung' && rechnungenJetzt.length > 0;
  const anzahlPosten = teilPostenIds(topf, gestartet ? monat : topf.startMonat).length;
  return {
    gestartet,
    art,
    stand,
    reicht,
    reichtName: reicht ? postenNachId(postenListe, reicht.postenId).name : null,
    anzahlPosten,
    mehrere: anzahlPosten >= 2,
    monat,
    rechnungenJetzt,
    faelligJetzt,
    bezahlt: faelligJetzt && rechnungenJetzt.every((r) => r.bezahlt),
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
  topfSoll,
  topfArt,
  reichtEs,
  sparzielProzent,
  ausgleicheIn,
  topfZusammenfassung,
  topfTeile,
  rechnungsAuswahl,
  naechsteUnbezahlteFaelligkeit,
  postenLoeschFolgen,
  zugehoerigkeitenAb,
  standSumme,
};
