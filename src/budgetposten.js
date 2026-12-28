// Regeln für Budgetposten: Eingaben prüfen, Posten anlegen und ändern,
// und herausfinden, welches Soll in einem Monat gilt.
//
// Diese Datei kennt weder Express noch HTML noch den Speicher. Sie arbeitet
// nur mit einfachen Objekten. So lassen sich die Regeln direkt testen.
//
// Aufbau eines Postens (siehe Spec 004, «Datenmodell»):
// {
//   id: 'zufällige ID',
//   name: 'Rechtsschutz',
//   sollStaende: [{
//     abMonat: '2027-01',
//     betrag: { rappen: 24000, waehrung: 'CHF' },  // Rechnungsbetrag
//     zyklus: 'monatlich' | 'quartal' | 'halbjahr' | 'jaehrlich',
//     faelligkeitsmonat: 1–12, bei 'monatlich' null,
//     ansparen: true | false, bei 'monatlich' null,
//     rest: true | false (Spec 005). true: Der Posten bekommt ab abMonat den
//           Rest. Dann ist zyklus 'monatlich' und betrag null; das Soll
//           rechnet src/rest.js. Fehlt das Feld (ältere Daten), gilt false.
//     fest: true | false (Spec 007). true: «Fester Betrag jeden Monat», das
//           Ist ist normalerweise genau das Soll (z. B. ein Dauerauftrag).
//           Nur möglich, wenn das Soll jeden Monat gleich ist (siehe
//           festMoeglich). Fehlt das Feld (ältere Daten), gilt false.
//   }, …]
// }
// Höchstens ein Posten darf überhaupt Soll-Stände mit rest: true haben
// (siehe andererRestposten).
// sollStaende ist immer nach abMonat aufsteigend sortiert. Betrag, Rhythmus,
// Fälligkeitsmonat, Ansparen, Rest und Fest haben so einen gemeinsamen Verlauf: Eine
// Änderung gilt ab einem Monat, frühere Monate bleiben, wie sie waren.

const { randomUUID } = require('node:crypto');
const { betragLesen, betraegeGleich } = require('./betrag');
const { istGueltigerMonat, monatZerlegen, monatVerschieben } = require('./monat');

const NAME_MAX = 50;

// Wie viele Monate ein Rhythmus umfasst. Die Reihenfolge ist auch die
// Reihenfolge im Formular.
const ZYKLUS_MONATE = { monatlich: 1, quartal: 3, halbjahr: 6, jaehrlich: 12 };
const ZYKLEN = Object.keys(ZYKLUS_MONATE);

// Wert der fünften Wahl «Bekommt den Rest» bei «Wie oft?» (Spec 005). Kein
// Rhythmus: Im Soll-Stand steht dafür rest: true.
const ZYKLUS_REST = 'rest';

// Monate eines Rhythmus. Ein unbekannter Rhythmus ist ein Programmfehler:
// lieber laut abbrechen als falsch rechnen.
function monateDes(zyklus) {
  if (typeof zyklus !== 'string' || !Object.hasOwn(ZYKLUS_MONATE, zyklus)) {
    throw new RangeError('Unbekannter Rhythmus');
  }
  return ZYKLUS_MONATE[zyklus];
}

// Gross-/Kleinschreibung zählt nicht beim Vergleich von Namen.
function nameVergleichswert(name) {
  return name.trim().toLocaleLowerCase('de-CH');
}

// Prüft die Eingaben aus dem Formular «neu» oder «ändern».
//
// eingabe: { name, betrag, zyklus, faelligkeitsmonat, ansparen, fest, abMonat }
//          als Texte. ansparen und fest sind 'ja', wenn der Schalter an ist;
//          ein Schalter, der aus ist, wird vom Browser gar nicht mitgeschickt.
//          fest gilt nur, wo es möglich ist (festMoeglich, Spec 007); sonst
//          wird es still false, ohne Fehler.
//          zyklus 'rest' heisst «Bekommt den Rest» (Spec 005): Dann
//          braucht es weder Betrag noch Fälligkeit; mitgeschickte Werte
//          werden ignoriert.
// andere: alle bestehenden Posten (für die Prüfung auf doppelte Namen und
//         darauf, dass nur ein Posten den Rest bekommt)
// eigeneId: beim Ändern die ID des Postens selbst, damit er nicht mit sich
//           selbst als «doppelt» gilt
// topfName: beim Ändern der Name des Topfs, falls der Posten einen hat
//           (Spec 006). Ein Posten mit Topf kann nicht den Rest bekommen.
//
// Rückgabe: { werte, fehler }
//   fehler ist ein Objekt { feldname: 'Meldung' }; leer heisst alles gültig.
//   werte enthält die bereinigten Werte (nur sinnvoll, wenn fehler leer ist).
function postenEingabePruefen(
  eingabe,
  { andere = [], eigeneId = null, topfName = null } = {},
) {
  const fehler = {};
  const werte = {};

  // Name
  const name = typeof eingabe.name === 'string' ? eingabe.name.trim() : '';
  if (name === '') {
    fehler.name = 'Bitte einen Namen eingeben.';
  } else if (name.length > NAME_MAX) {
    fehler.name = `Bitte höchstens ${NAME_MAX} Zeichen eingeben.`;
  } else {
    const doppelt = andere.find(
      (p) => p.id !== eigeneId && nameVergleichswert(p.name) === nameVergleichswert(name),
    );
    if (doppelt) {
      fehler.name = `Bitte einen anderen Namen wählen: «${doppelt.name}» gibt es schon.`;
    }
  }
  werte.name = name;

  // «Bekommt den Rest» (Spec 005). Nur ein Posten darf überhaupt
  // Soll-Stände mit Rest haben; der Posten selbst zählt nicht.
  werte.rest = eingabe.zyklus === ZYKLUS_REST;
  if (werte.rest) {
    const anderer = andererRestposten(andere, eigeneId);
    if (anderer) {
      fehler.zyklus = `Nur ein Posten kann den Rest bekommen. Das ist schon «${anderer.name}».`;
    } else if (topfName !== null) {
      fehler.zyklus = `Ein Posten mit Topf kann nicht den Rest bekommen. Zu diesem Posten gehört der Topf «${topfName}».`;
    }
  }

  // Betrag (Rechnungsbetrag, bei 'monatlich' der Monatsbetrag). Der
  // Restposten hat keinen Betrag: Was mitkommt, zählt nicht.
  if (werte.rest) {
    werte.betrag = null;
  } else {
    const gelesen = betragLesen(eingabe.betrag);
    if (gelesen.fehler) fehler.betrag = gelesen.fehler;
    werte.betrag = gelesen.betrag;
  }

  // Rhythmus. includes mit einem Text: eine Liste (Feld doppelt geschickt)
  // ist nie gültig. Der Restposten gilt als monatlich (siehe sollStandAus).
  if (werte.rest) {
    werte.zyklus = 'monatlich';
  } else if (typeof eingabe.zyklus === 'string' && ZYKLEN.includes(eingabe.zyklus)) {
    werte.zyklus = eingabe.zyklus;
  } else {
    fehler.zyklus = 'Bitte wählen, wie oft der Betrag anfällt.';
    werte.zyklus = null;
  }

  // Fälligkeitsmonat und Ansparen gelten nur bei den Rhythmen ausser
  // 'monatlich'. Bei 'monatlich' werden mitgeschickte Werte ignoriert.
  werte.faelligkeitsmonat = null;
  werte.ansparen = null;
  if (werte.zyklus !== null && werte.zyklus !== 'monatlich') {
    const text = typeof eingabe.faelligkeitsmonat === 'string' ? eingabe.faelligkeitsmonat : '';
    if (/^(?:[1-9]|1[0-2])$/.test(text)) {
      werte.faelligkeitsmonat = Number(text);
    } else {
      fehler.faelligkeitsmonat = 'Bitte den Monat wählen, in dem der Betrag fällig ist.';
    }
    werte.ansparen = eingabe.ansparen === 'ja';
  }

  // «Fester Betrag jeden Monat» (Spec 007). Wo das Soll nicht jeden Monat
  // gleich ist, wird ein mitgeschickter Schalter ignoriert.
  werte.fest =
    eingabe.fest === 'ja' &&
    werte.zyklus !== null &&
    festMoeglich({ rest: werte.rest, zyklus: werte.zyklus, ansparen: werte.ansparen });

  // Gilt ab
  if (istGueltigerMonat(eingabe.abMonat)) {
    werte.abMonat = eingabe.abMonat;
  } else {
    fehler.abMonat = 'Bitte einen gültigen Monat wählen.';
    werte.abMonat = null;
  }

  return { werte, fehler };
}

// Ein Soll-Stand aus geprüften Werten.
// Bei «bekommt den Rest» (werte.rest true) gibt es keinen Betrag.
function sollStandAus(werte) {
  const rest = werte.rest === true;
  return {
    abMonat: werte.abMonat,
    betrag: rest ? null : { ...werte.betrag },
    zyklus: rest ? 'monatlich' : werte.zyklus,
    faelligkeitsmonat: rest ? null : werte.faelligkeitsmonat,
    ansparen: rest ? null : werte.ansparen,
    rest,
    fest: !rest && werte.fest === true,
  };
}

// Bekommt dieser Soll-Stand den Rest? Fehlt das Feld, nein.
function istRestStand(stand) {
  return Boolean(stand) && stand.rest === true;
}

// Ist das Soll dieses Stands jeden Monat gleich, so dass «Fester Betrag jeden
// Monat» möglich ist (Spec 007)? Ja bei monatlich und bei den anderen
// Rhythmen mit Ansparen. Nein beim Restposten und ohne Ansparen: Dort gibt es
// nur im Fälligkeitsmonat ein Soll.
function festMoeglich(stand) {
  if (istRestStand(stand)) return false;
  return stand.zyklus === 'monatlich' || stand.ansparen === true;
}

// Hat dieser Soll-Stand einen festen Betrag? Fehlt das Feld, nein.
function istFestStand(stand) {
  return Boolean(stand) && stand.fest === true;
}

// Hat der Posten irgendwann einen Soll-Stand mit «bekommt den Rest»?
function hatRestStaende(posten) {
  return posten.sollStaende.some(istRestStand);
}

// Der andere Posten, der schon Soll-Stände mit «bekommt den Rest» hat, oder
// null. Es darf nur einen solchen Posten geben (Spec 005). eigeneId: beim
// Ändern zählt der Posten selbst nicht.
function andererRestposten(alle, eigeneId = null) {
  return alle.find((p) => p.id !== eigeneId && hatRestStaende(p)) ?? null;
}

// Legt einen neuen Posten aus geprüften Werten an.
function neuerPosten(werte) {
  return {
    id: randomUUID(),
    name: werte.name,
    sollStaende: [sollStandAus(werte)],
  };
}

// Haben zwei Soll-Stände dieselben Werte (Betrag, Rhythmus,
// Fälligkeitsmonat, Ansparen, Rest, Fest)? abMonat zählt dabei nicht.
// Fest zählt mit, sonst würde ein reines Umschalten nicht gespeichert.
// Zwei Rest-Stände haben beide keinen Betrag und sind damit gleich.
function sollWerteGleich(a, b) {
  if (!a || !b) return false;
  const rest = istRestStand(a);
  if (rest !== istRestStand(b)) return false;
  return (
    (rest ? a.betrag === null && b.betrag === null : betraegeGleich(a.betrag, b.betrag)) &&
    a.zyklus === b.zyklus &&
    a.faelligkeitsmonat === b.faelligkeitsmonat &&
    a.ansparen === b.ansparen &&
    istFestStand(a) === istFestStand(b)
  );
}

// Gibt einen geänderten Posten zurück. Der übergebene Posten bleibt unverändert.
//
// Der Name wird einfach ersetzt (ohne Verlauf). Betrag, Rhythmus,
// Fälligkeitsmonat, Ansparen, Rest und Fest haben einen Verlauf: Sind alle Werte
// gleich wie im Soll-Stand, der im gewählten Monat ohnehin gilt, ändert sich nichts.
// Sonst gilt ein neuer Soll-Stand ab diesem Monat. Spätere, schon geplante
// Soll-Stände bleiben bestehen.
function postenAendern(posten, werte) {
  const neu = sollStandAus(werte);
  const bisher = geltenderSollStand(posten, werte.abMonat);
  const sollStaende = sollWerteGleich(bisher, neu)
    ? kopiereSollStaende(posten.sollStaende)
    : sollStandSetzen(posten.sollStaende, neu);

  return { id: posten.id, name: werte.name, sollStaende };
}

// Setzt einen Soll-Stand ab seinem abMonat. Gibt es für diesen Monat schon
// einen, wird er ersetzt. Rückgabe: neue, sortierte Liste.
function sollStandSetzen(sollStaende, stand) {
  const ohneDiesenMonat = sollStaende.filter((s) => s.abMonat !== stand.abMonat);
  return kopiereSollStaende([...ohneDiesenMonat, stand]).sort((a, b) =>
    a.abMonat < b.abMonat ? -1 : 1,
  );
}

// betrag ist bei einem Rest-Stand null und bleibt null (nicht {}).
function kopiereSollStaende(sollStaende) {
  return sollStaende.map((s) => ({ ...s, betrag: s.betrag ? { ...s.betrag } : null }));
}

// Welcher Soll-Stand gilt in einem Monat? Der mit dem spätesten abMonat, der
// kleiner oder gleich dem Monat ist. Gibt es keinen: null (dann existiert
// der Posten in diesem Monat noch nicht). Rückgabe ist eine Kopie.
function geltenderSollStand(posten, monat) {
  let gefunden = null;
  for (const stand of posten.sollStaende) {
    if (stand.abMonat <= monat) gefunden = stand;
  }
  return gefunden ? kopiereSollStaende([gefunden])[0] : null;
}

// Teilt einen Betrag auf mehrere Monate auf, aufgerundet auf ganze Rappen.
// Aufrunden, damit im Space nie zu wenig liegt. Das ist die einzige Stelle,
// an der Fränkli rundet: der Monatsanteil unten und der Vorschlag «je … mehr
// einzahlen» der Töpfe (Spec 006, src/toepfe.js) rechnen damit.
// Nur mit ganzen Zahlen gerechnet, damit keine Kommazahl-Fehler entstehen:
// (a + b - 1) / b, abgerundet, ist a / b aufgerundet.
function aufMonateVerteilen(betrag, monate) {
  if (!Number.isSafeInteger(monate) || monate < 1) throw new RangeError('Ungültige Anzahl Monate');
  if (!Number.isSafeInteger(betrag.rappen) || betrag.rappen < 0) throw new RangeError('Ungültiger Betrag');
  const rappen = Math.floor((betrag.rappen + monate - 1) / monate);
  return { rappen, waehrung: betrag.waehrung };
}

// Monatsanteil: Rechnungsbetrag geteilt durch die Monate des Rhythmus,
// aufgerundet auf ganze Rappen (siehe aufMonateVerteilen).
// Beispiele: CHF 240.00 jährlich → CHF 20.00, CHF 380.00 jährlich → CHF 31.67,
// CHF 100.00 jährlich → CHF 8.34.
// Bei 'monatlich' bleibt der Betrag genau, wie er ist.
function monatsanteil(betrag, zyklus) {
  const monate = monateDes(zyklus);
  if (monate === 1) return { ...betrag };
  return aufMonateVerteilen(betrag, monate);
}

// Ist der Monat ein Fälligkeitsmonat dieses Soll-Stands? Das ist er, wenn
// seine Monatsnummer zum Fälligkeitsmonat im Abstand des Rhythmus passt.
// Beispiel: 'quartal' mit Fälligkeitsmonat 2 → Februar, Mai, August, November.
// Bei 'monatlich' ist jeder Monat fällig.
function istFaelligkeitsmonat(stand, monat) {
  const monate = monateDes(stand.zyklus);
  if (monate === 1) return true;
  const abstand = monatZerlegen(monat).monat - stand.faelligkeitsmonat;
  return ((abstand % monate) + monate) % monate === 0;
}

// Das Soll eines Postens in einem Monat. Die eine Funktion dafür: die
// Monatsansicht und später die Restposten (Spec 005) rechnen damit.
//
// - kein geltender Soll-Stand: null (Posten existiert noch nicht)
// - 'monatlich': der Betrag
// - ansparen an: der Monatsanteil, in jedem Monat
// - ansparen aus: der volle Betrag, aber nur im Fälligkeitsmonat, sonst null
// null heisst: Der Posten erscheint in diesem Monat nicht.
// Bekommt der Posten im Monat den Rest, hängt sein Soll von allen anderen
// Posten und den Beiträgen ab; das rechnet src/rest.js. Wer hier trotzdem
// fragt, hat einen Programmfehler: lieber laut abbrechen als falsch rechnen.
function monatsSoll(posten, monat) {
  const stand = geltenderSollStand(posten, monat);
  if (stand === null) return null;
  if (istRestStand(stand)) throw new RangeError('Das Soll des Restpostens rechnet src/rest.js');
  if (stand.zyklus === 'monatlich') return stand.betrag;
  if (stand.ansparen) return monatsanteil(stand.betrag, stand.zyklus);
  return istFaelligkeitsmonat(stand, monat) ? stand.betrag : null;
}

// Bekommt der Posten in diesem Monat den Rest?
function bekommtRestIn(posten, monat) {
  return istRestStand(geltenderSollStand(posten, monat));
}

// Erscheint der Posten in diesem Monat? Ein Restposten erscheint in jedem
// Monat, in dem er den Rest bekommt.
function erscheintIn(posten, monat) {
  return bekommtRestIn(posten, monat) || monatsSoll(posten, monat) !== null;
}

// Nächste Fälligkeit ab einem Monat (der Monat selbst zählt mit), als
// 'JJJJ-MM'. Jeder Monat wird mit dem Soll-Stand geprüft, der in jenem Monat
// gilt. Monate mit 'monatlich' oder ohne Soll-Stand zählen nicht.
// Gibt es keine (zum Beispiel weil der Posten ab jetzt monatlich ist): null.
function naechsteFaelligkeit(posten, monat) {
  // Ab dem letzten Soll-Stand gilt nur noch einer. Hat er einen Rhythmus,
  // kommt die Fälligkeit spätestens 11 Monate danach. Weiter suchen lohnt
  // sich nicht.
  const letzterStart = posten.sollStaende.at(-1)?.abMonat ?? monat;
  const ab = letzterStart > monat ? letzterStart : monat;
  let grenze;
  try {
    grenze = monatVerschieben(ab, 11);
  } catch {
    grenze = '9999-12'; // am Ende des Kalenders
  }

  let pruefen = monat;
  while (pruefen <= grenze) {
    const stand = geltenderSollStand(posten, pruefen);
    if (stand && stand.zyklus !== 'monatlich' && istFaelligkeitsmonat(stand, pruefen)) {
      return pruefen;
    }
    if (pruefen === '9999-12') break;
    pruefen = monatVerschieben(pruefen, 1);
  }
  return null;
}

// Soll-Stände, die erst nach dem Monat gelten (für «ab April 2027: …»).
function geplanteAenderungen(posten, monat) {
  return kopiereSollStaende(posten.sollStaende.filter((s) => s.abMonat > monat));
}

module.exports = {
  NAME_MAX,
  ZYKLUS_REST,
  nameVergleichswert,
  postenEingabePruefen,
  neuerPosten,
  postenAendern,
  sollStandSetzen,
  sollWerteGleich,
  istRestStand,
  festMoeglich,
  istFestStand,
  hatRestStaende,
  andererRestposten,
  bekommtRestIn,
  geltenderSollStand,
  aufMonateVerteilen,
  monatsanteil,
  istFaelligkeitsmonat,
  monatsSoll,
  erscheintIn,
  naechsteFaelligkeit,
  geplanteAenderungen,
};
