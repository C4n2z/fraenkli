// Seiten für Töpfe (Spec 006): Liste «Töpfe», Detailseite, die Formulare
// «Neuer Topf», «Topf bearbeiten» und «Bewegung erfassen» sowie die
// Bestätigung «Bewegung löschen?».
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { anfangsbuchstabe } = require('./budgetposten');
const { nameVergleichswert } = require('../budgetposten');
const {
  betragFuerEingabe,
  fehlerbox,
  feldFehler,
  ariaAttribute,
  textWert,
  monatsOptionen,
} = require('./formular');
const { betragFormatieren, betragMitVorzeichen } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { interneSchuldGesamt, standSumme, schuldnerSchluessel } = require('../toepfe');
const { TOPF_NAME_MAX, TEXT_MAX, SCHULDNER_TEXT_MAX, schuldnerName } = require('../toepfe-eingaben');

// Die Art als Wort (Spec 006, «Wörter»).
const ARTEN = { rechnung: 'Rechnung', sparziel: 'Sparziel', reserve: 'Reserve' };

// Die Art einer Bewegung als Wort (Spec 006b, «Begriffe»). Im Code
// bleiben die alten Namen.
const BEWEGUNGSWOERTER = {
  auszahlung: 'Rechnung bezahlt',
  entnahme: 'Ausgeliehen',
  ausgleich: 'Zurückgezahlt',
};

// Ist die Bewegung eine Rückzahlung dieses Topfs an einen anderen Topf?
// Sie gehört dem anderen Topf (Gläubiger), senkt aber diesen Stand.
function istRueckzahlung(topf, b) {
  return b.topfId !== topf.id;
}

// Gehören (irgendwann) mehrere Posten zum Topf? Dann nennt eine
// Auszahlung ihren Posten (Spec 008).
function mitMehrerenPosten(topf) {
  return new Set(topf.zugehoerigkeiten.map((z) => z.postenId)).size > 1;
}

// Wort einer Bewegung ohne Richtung: «Ausgeliehen», «Rechnung bezahlt»,
// bei einem Topf mit mehreren Posten «Rechnung bezahlt · Vignette».
// namen.postenListe: alle Posten, für den Namen
function grundWort(topf, b, namen) {
  const wort = BEWEGUNGSWOERTER[b.art];
  if (b.art !== 'auszahlung' || !b.postenId || !mitMehrerenPosten(topf)) return wort;
  const posten = (namen.postenListe ?? []).find((p) => p.id === b.postenId);
  return posten ? `${wort} · ${posten.name}` : wort;
}

// Wort einer Bewegung mit Richtung (Spec 006b): «Zurückgezahlt von Auto»
// in den Topf, «Zurückgezahlt an Notgroschen» aus diesem Topf hinaus.
// Sonst nur das Wort. Text, noch nicht escaped.
// namen: { toepfe, personen } für die Namen
function bewegungWort(topf, b, namen) {
  const wort = grundWort(topf, b, namen);
  if (istRueckzahlung(topf, b)) {
    return `${wort} an ${schuldnerName({ art: 'topf', id: b.topfId }, namen)}`;
  }
  if (b.art === 'ausgleich' && b.schuldner) return `${wort} von ${schuldnerName(b.schuldner, namen)}`;
  return wort;
}

// Trenner zwischen den Teilen einer Nebenzeile (wie in der Monatsansicht):
// Das geschützte Leerzeichen hält das «·» am Ende der Zeile, jeder Teil
// bleibt ganz.
const TRENNER = '&nbsp;· ';

// Ein Teil ist Text oder { zustand, text }. Ein Zustand bekommt vorne den
// kleinen Kreis mit Symbol und darf umbrechen (zustandTeil).
function teile(texte) {
  return texte
    .map((t) =>
      typeof t === 'string' ? `<span class="neben-teil">${escapeHtml(t)}</span>` : zustandTeil(t.zustand, t.text),
    )
    .join(TRENNER);
}

// Ruhiger Hinweis, wenn der Topf in einem Monat im Minus wäre.
function minusHinweis(monat) {
  return `Ende ${monatAnzeigen(monat)} wäre der Topf im Minus. Fehlt ein Ist oder eine Bewegung?`;
}

// «Reicht bis März 2027» oder «Bis März 2027 fehlen CHF 160.00». Hat der
// Topf mehrere Posten (Spec 008), steht der Posten dabei: «Reicht bis März
// 2027 für Autoversicherung», «Bis März 2027 fehlen CHF 189.98 für
// Autoversicherung». z: Ergebnis von topfZusammenfassung.
function reichtText(z) {
  const { reicht } = z;
  const bis = monatAnzeigen(reicht.faellig);
  const fuer = z.mehrere && z.reichtName ? ` für ${z.reichtName}` : '';
  return reicht.reicht ? `Reicht bis ${bis}${fuer}` : `Bis ${bis} fehlen ${betragFormatieren(reicht.fehlt)}${fuer}`;
}

// Namen als Aufzählung: «Vignette», «Vignette und Autosteuer»,
// «Autosteuer, Vignette und Zoll».
function aufzaehlung(namen) {
  if (namen.length <= 1) return namen.join('');
  return `${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}`;
}

// Die Namen der Rechnungen, die im Monat der Zusammenfassung fällig sind,
// alphabetisch: «Vignette und Autosteuer».
function rechnungsNamen(z) {
  const namen = z.rechnungenJetzt.map((r) => r.name);
  return aufzaehlung(namen.sort((a, b) => nameVergleichswert(a).localeCompare(nameVergleichswert(b), 'de-CH')));
}

// Im Monat bezahlt, ohne «Rechnung»: «März 2027 bezahlt», bei mehreren
// Posten mit den Namen: «Vignette Januar 2027 bezahlt» (Spec 008).
function bezahltKurz(z) {
  const monat = `${monatAnzeigen(z.monat)} bezahlt`;
  return z.mehrere ? `${rechnungsNamen(z)} ${monat}` : monat;
}

// Im Fälligkeitsmonat nach einer Auszahlung: «Rechnung März 2027 bezahlt»
// statt «Reicht es?» (Ergänzung von Can, 23.12.2026). Der Monat ist der
// der Zusammenfassung; «Reicht es?» zeigt dann schon die nächste Rechnung.
// Bei mehreren Posten: «Vignette Januar 2027 bezahlt».
function bezahltText(z) {
  return z.mehrere ? bezahltKurz(z) : `Rechnung ${bezahltKurz(z)}`;
}

// Fehlt bis zur nächsten offenen Rechnung Geld?
function fehltGeld(z) {
  return Boolean(z.reicht && !z.reicht.reicht);
}

// Zeigt der Topf «bezahlt»? Bei einem Posten ja, sobald alle Rechnungen des
// Monats bezahlt sind. Bei mehreren Posten darf «bezahlt» nicht verdecken,
// dass für eine andere Rechnung Geld fehlt (Spec 008, Teil 4a): dann
// kommt «fehlt» zuerst.
function zeigtBezahlt(z) {
  return z.bezahlt && !(z.mehrere && fehltGeld(z));
}

// Teile der Topf-Zeile in der Monatsansicht und auf «Ausgaben eintragen»:
//   «Im Topf: CHF 60.00» · «Bis März 2027 fehlen CHF 160.00»
//   «Im Topf: CHF 40.00» · «Rechnung März 2027 bezahlt»
// «Reicht bis …» steht hier nicht (Spec: nur der Hinweis, wenn es nicht
// reicht). Der Zustand ist { zustand, text } und bekommt in teile() den
// kleinen Kreis. z: Ergebnis von topfZusammenfassung.
function topfTexte(z) {
  const texte = [`Im Topf: ${betragFormatieren(z.stand)}`];
  if (zeigtBezahlt(z)) texte.push({ zustand: 'bezahlt', text: bezahltText(z) });
  else if (fehltGeld(z)) texte.push({ zustand: 'fehlt', text: reichtText(z) });
  return texte;
}

// «CHF 550.00 von CHF 2'000.00 gespart (27 %)», gleich im Chip der
// Detailseite und in der Liste.
function sparzielText(topf, z) {
  return `${betragFormatieren(z.stand)} von ${betragFormatieren(topf.zielbetrag)} gespart (${z.prozent} %)`;
}

// Teile der ersten Nebenzeile in der Liste: Art und Schuld. Startet der
// Topf erst später: Art und «Startet im …». Der Zustand steht auf einer
// eigenen Zeile (listenZustand).
function nebenTeile(topf, z) {
  const texte = [ARTEN[z.art]];
  if (z.mehrere) texte.push(`${z.anzahlPosten} Posten`);
  if (!z.gestartet) texte.push(`Startet im ${monatAnzeigen(topf.startMonat)}`);
  if (z.schuld.rappen > 0) texte.push(`Schuld ${betragFormatieren(z.schuld)}`);
  return texte;
}

// Zustand für die eigene Nebenzeile in der Liste, oder null. Wie im Chip,
// nur bei «bezahlt» ohne «Rechnung»: das steht schon in der Zeile darüber
// (Entscheid von Can, 23.12.2026).
function listenZustand(topf, z) {
  if (!z.gestartet) return null;
  if (zeigtBezahlt(z)) return { zustand: 'bezahlt', text: bezahltKurz(z) };
  return topfZustand(topf, z);
}

// Adresse eines Topfs, zum Beispiel /toepfe/<id>/bearbeiten.
function topfAdresse(topf, rest = '') {
  return `/toepfe/${encodeURIComponent(topf.id)}${rest}`;
}

// Eine Zeile der Liste. Rechts der Stand Ende des aktuellen Monats; ein
// Stand unter CHF 0.00 ist rötlich wie «überschritten». Startet der Topf
// erst später, steht rechts nichts. Die ganze Zeile führt zur Detailseite
// (der Link sitzt auf dem Namen, siehe .posten-link).
function topfZeile({ topf, zusammenfassung: z }) {
  const minus = z.stand && z.stand.rappen < 0 ? ' betrag-minus' : '';
  const betrag = z.stand
    ? ` <span class="betrag${minus}"><span class="nur-vorlesen">Stand: </span>${escapeHtml(betragFormatieren(z.stand))}</span>`
    : '';
  const zustand = listenZustand(topf, z);
  const zustandHtml = zustand
    ? `\n          ${zustandZeile(zustand.zustand, zustand.text)}`
    : '';
  const hinweis = z.minusMonat
    ? `\n          ${zustandZeile('minus', minusHinweis(z.minusMonat))}`
    : '';
  return `      <li class="posten">
        <span class="kreis" aria-hidden="true">${escapeHtml(anfangsbuchstabe(topf.name))}</span>
        <span class="posten-text">
          <span class="posten-kopf"><a class="posten-name posten-link" href="${topfAdresse(topf)}">${escapeHtml(topf.name)}</a>${betrag}</span>
          <span class="posten-neben">${teile(nebenTeile(topf, z))}</span>${zustandHtml}${hinweis}
        </span>
      </li>`;
}

// Kopf der Liste: Titel, Summe aller Stände und, falls vorhanden, ruhig
// die gesamte interne Schuld.
function kopfToepfe(eintraege, monat) {
  const summe = standSumme(eintraege.map((e) => e.zusammenfassung));
  const schuld = interneSchuldGesamt(eintraege);
  const schuldHtml =
    schuld.rappen > 0
      ? `\n        <p class="kopf-hinweis"><a class="kopf-link" href="/toepfe/schulden">Interne Schulden ${escapeHtml(betragFormatieren(schuld))}<span aria-hidden="true">›</span></a></p>`
      : '';
  return `<h1>Töpfe</h1>
      <div class="kopf-stand">
        <p class="kopf-zahl-titel">Stand Ende ${monatAnzeigen(monat)}</p>
        <p class="kopf-zahl">${escapeHtml(betragFormatieren(summe))}</p>${schuldHtml}
      </div>`;
}

// Seite «Töpfe».
// eintraege: [{ topf, bewegungen, zusammenfassung }], schon alphabetisch
//            (Speicher); zusammenfassung aus topfZusammenfassung
// monat:     aktueller Monat ('JJJJ-MM')
function seiteToepfe({ eintraege, monat }) {
  const hauptknopf = `    <a class="knopf knopf-haupt" href="/toepfe/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Topf</a>`;
  if (eintraege.length === 0) {
    return seite({
      titel: 'Töpfe',
      aktiv: 'toepfe',
      inhalt: `${hauptknopf}
    <p class="nebentext">Noch keine Töpfe. Ein Topf zeigt, wie viel in einem Space liegt und ob es bis zur nächsten Rechnung reicht.</p>`,
    });
  }
  return seite({
    titel: 'Töpfe',
    kopf: kopfToepfe(eintraege, monat),
    aktiv: 'toepfe',
    inhalt: `${hauptknopf}
    <ul class="postenliste">
${eintraege.map(topfZeile).join('\n')}
    </ul>`,
  });
}

// Seite «Interne Schulden» (Spec 006b): je Schuldner ein Bereich mit
// Summe, darunter die Töpfe, denen er schuldet. Jede dieser Zeilen führt
// zum Topf; dort zahlt man zurück (Hauptaktion der Seite). Schuldner
// alphabetisch nach dem angezeigten Namen.
// gruppen:          aus schuldenNachSchuldner
// toepfe, personen: für die Namen der Schuldner
function seiteInterneSchulden({ gruppen, toepfe = [], personen = [] }) {
  const zurueck = '    <a class="link-zurueck" href="/toepfe">Zurück zu den Töpfen</a>';
  if (gruppen.length === 0) {
    return seite({
      titel: 'Interne Schulden',
      aktiv: 'toepfe',
      inhalt: `    <p class="nebentext">Keine internen Schulden.</p>\n${zurueck}`,
    });
  }
  const mitNamen = gruppen
    .map((g) => ({ ...g, name: schuldnerName(g.schuldner, { toepfe, personen }) }))
    .sort((a, b) => nameVergleichswert(a.name).localeCompare(nameVergleichswert(b.name), 'de-CH'));
  const summe = mitNamen.reduce((s, g) => s + g.summe.rappen, 0);
  const kopf = `<h1>Interne Schulden</h1>
      <div class="kopf-stand">
        <p class="kopf-zahl-titel">Offen insgesamt</p>
        <p class="kopf-zahl">${escapeHtml(betragFormatieren({ rappen: summe, waehrung: 'CHF' }))}</p>
      </div>`;
  const bereiche = mitNamen.map((g) => {
    const zeilen = g.an.map(
      ({ topf, betrag }) => `        <li class="posten">
          <span class="posten-text">
            <span class="posten-kopf"><a class="posten-name posten-link" href="${topfAdresse(topf)}">an ${escapeHtml(topf.name)}</a> <span class="betrag">${escapeHtml(betragFormatieren(betrag))}<span aria-hidden="true">&nbsp;›</span></span></span>
          </span>
        </li>`,
    );
    return `    <section class="schuldner-bereich">
      <h2 class="schuldner-kopf"><span class="posten-name">${escapeHtml(g.name)} schuldet</span> <span class="betrag">${escapeHtml(betragFormatieren(g.summe))}</span></h2>
      <ul class="postenliste schuldner-liste">
${zeilen.join('\n')}
      </ul>
    </section>`;
  });
  return seite({
    titel: 'Interne Schulden',
    kopf,
    aktiv: 'toepfe',
    inhalt: `    <p class="nebentext">Tippe auf einen Topf, um dort zurückzuzahlen.</p>
${bereiche.join('\n')}
${zurueck}`,
  });
}

// Vorschlag im Kopf der Detailseite, wenn bis zur Rechnung etwas fehlt.
function vorschlagText(reicht) {
  const mehr = betragFormatieren(reicht.mehrJeMonat);
  return reicht.monate === 1
    ? `Zum Beispiel diesen Monat ${mehr} mehr einzahlen.`
    : `Zum Beispiel in den nächsten ${reicht.monate} Monaten je ${mehr} mehr einzahlen.`;
}

// Zustände eines Topfs mit Symbol (Spec 006b, Leitsatz 12: Farbe + Symbol
// + Wort). Die Farbe steckt in der Klasse zustand-<name> (style.css). Hier
// an einer Stelle für den Chip der Detailseite, die Liste «Töpfe» und die
// Topf-Nebenzeilen von Monatsansicht und «Ausgaben eintragen».
const ZUSTAENDE = {
  reicht: '●',
  fehlt: '◔',
  bezahlt: '✓',
  sparziel: '◎',
  minus: '–',
};

// Ein Zustand als Chip im Kopf: Kreis mit Symbol (nur fürs Auge) und das
// Wort als Text.
function zustandChip(zustand, text) {
  return `<p class="zustand-chip">${zustandKreis(zustand)}<span>${escapeHtml(text)}</span></p>`;
}

// Kreis mit Symbol, nur fürs Auge. klein: 18 px für Nebenzeilen.
function zustandKreis(zustand, klein = false) {
  return `<span class="zustand-kreis zustand-${zustand}${klein ? ' zustand-klein' : ''}" aria-hidden="true">${ZUSTAENDE[zustand]}</span>`;
}

// Zustand in einer Nebenzeile: kleiner Kreis und Wort. Der Text darf
// umbrechen; Kreis und erstes Wort bleiben zusammen, damit der Kreis nie
// allein am Zeilenende steht. Beträge bleiben ganz (geschütztes
// Leerzeichen nach «CHF»).
function zustandTeil(zustand, text) {
  const luecke = text.indexOf(' ');
  const erstes = luecke < 0 ? text : text.slice(0, luecke);
  const rest = luecke < 0 ? '' : text.slice(luecke);
  return `<span class="neben-zustand"><span class="neben-teil">${zustandKreis(zustand, true)}${escapeHtml(erstes)}</span>${escapeHtml(rest)}</span>`;
}

// Zustand als eigene Nebenzeile (Liste «Töpfe», Minus-Hinweis der
// Monatsansicht): Kreis links, Text daneben wie im Chip. Bricht der Text
// um, beginnt die nächste Zeile unter dem Text, nicht unter dem Kreis.
function zustandZeile(zustand, text) {
  return `<span class="posten-neben zustand-zeile">${zustandKreis(zustand, true)}<span>${escapeHtml(text)}</span></span>`;
}

// Zustand nach Art: «Rechnung … bezahlt», «Reicht bis …», «Bis … fehlen …»
// oder der Sparziel-Fortschritt; bei einer Reserve ohne Fälligkeit keiner.
// Rückgabe: { zustand, text } oder null.
function topfZustand(topf, z) {
  if (zeigtBezahlt(z)) return { zustand: 'bezahlt', text: bezahltText(z) };
  if (z.reicht) return { zustand: z.reicht.reicht ? 'reicht' : 'fehlt', text: reichtText(z) };
  if (z.prozent !== null) return { zustand: 'sparziel', text: sparzielText(topf, z) };
  return null;
}

// Kopf der Detailseite (Bereich «Überblick»): Name, Art und Posten, Stand
// gross, darunter der Zustand als Chip, bei «fehlen» der Vorschlag und ein
// allfälliger Minus-Hinweis als zweiter Chip. Startet der Topf erst
// später, steht statt des Stands «Startet im …».
// Mit mehreren Posten steht statt des Postennamens «4 Posten»; die Namen
// zeigt die Karte «Posten in diesem Topf» (Spec 008).
// teile: topfTeile, die Teil-Posten im Monat
function kopfTopf(topf, teileImMonat, z, monat) {
  const posten = z.mehrere ? `${z.anzahlPosten} Posten` : `Posten «${teileImMonat.teile[0].posten.name}»`;
  const titel = `<h1>${escapeHtml(topf.name)}</h1>
      <p class="kopf-nebeninfo">${teile([ARTEN[z.art], posten])}</p>`;
  if (!z.gestartet) {
    return `${titel}
      <p class="kopf-nebeninfo">Startet im ${monatAnzeigen(topf.startMonat)}</p>`;
  }
  const zeilen = [];
  const zustand = topfZustand(topf, z);
  if (zustand) zeilen.push(zustandChip(zustand.zustand, zustand.text));
  if (zustand && zustand.zustand === 'fehlt') {
    zeilen.push(`<p class="kopf-hinweis">${escapeHtml(vorschlagText(z.reicht))}</p>`);
  }
  if (z.minusMonat) zeilen.push(zustandChip('minus', minusHinweis(z.minusMonat)));
  return `${titel}
      <div class="kopf-stand">
        <p class="kopf-zahl-titel">Stand Ende ${monatAnzeigen(monat)}</p>
        <p class="kopf-zahl">${escapeHtml(betragFormatieren(z.stand))}</p>${zeilen
          .map((html) => `\n        ${html}`)
          .join('')}
      </div>`;
}

// Symbol je Zeile im Verlauf (Spec 006b, Leitsatz 12: Farbe + Symbol +
// Wort). U+FE0E verlangt die Textform, damit Handys keine bunten Emoji
// zeigen. Die Farben der Kreise stehen in style.css (verlauf-<art>).
const VERLAUF_SYMBOLE = {
  eingezahlt: '↓\uFE0E',
  auszahlung: '✓\uFE0E',
  entnahme: '↗\uFE0E',
  ausgleich: '↩\uFE0E',
  rueckzahlung: '↪\uFE0E',
};

// Vorzeichen je Art im Verlauf (Spec 006b): «+» wenn Geld in diesen Topf
// kommt, «-» wenn es hinausgeht. Auch «Zurückgezahlt an …» ist «-»: der
// Topf zahlt einem anderen zurück, sein Stand sinkt.
const VERLAUF_RICHTUNG = {
  eingezahlt: '+',
  ausgleich: '+',
  auszahlung: '-',
  entnahme: '-',
  rueckzahlung: '-',
};

// Art einer Bewegung im Verlauf: wie b.art, nur eine Rückzahlung an einen
// anderen Topf ist 'rueckzahlung'. Einmal bestimmt, damit Kreis, Betrag und
// Vorlesetext dieselbe Richtung zeigen.
function verlaufArt(topf, b) {
  return istRueckzahlung(topf, b) ? 'rueckzahlung' : b.art;
}

// Adresse der Bestätigung «Bewegung löschen?». Sie liegt immer beim Topf,
// dem die Bewegung gehört; bei einer Rückzahlung an einen anderen Topf ist
// das der Gläubiger.
function bewegungLoeschenAdresse(b) {
  return `/toepfe/${encodeURIComponent(b.topfId)}/bewegungen/${encodeURIComponent(b.id)}/loeschen`;
}

// Wort im Verlauf: wie bewegungWort, dazu beim Ausleihen der Schuldner
// («Ausgeliehen an Auto»). Für Vorlesetexte, damit gleiche Zeilen im
// selben Monat unterscheidbar sind.
function verlaufWort(topf, b, namen) {
  if (b.art === 'entnahme' && b.schuldner) return `${grundWort(topf, b, namen)} an ${schuldnerName(b.schuldner, namen)}`;
  return bewegungWort(topf, b, namen);
}

// Link «Löschen ›» unter einer Bewegung. Vorgelesen wird zum Beispiel
// «Ausgeliehen an Auto, Dezember 2026, CHF -200.00 Löschen». Bei einer
// Rückzahlung an einen anderen Topf liegt die Bestätigung beim Gläubiger;
// ?von= führt danach zurück auf diese Seite.
function loeschenLink(topf, b, namen) {
  const betrag = betragMitVorzeichen(b.betrag, VERLAUF_RICHTUNG[verlaufArt(topf, b)]);
  const titel = escapeHtml(`${verlaufWort(topf, b, namen)}, ${monatAnzeigen(b.monat)}, ${betrag}`);
  const von = istRueckzahlung(topf, b) ? `?von=${encodeURIComponent(topf.id)}` : '';
  return `<a class="link-neben link-bewegung" href="${bewegungLoeschenAdresse(b)}${von}"><span class="nur-vorlesen">${titel} </span>Löschen<span aria-hidden="true">›</span></a>`;
}

// Karte «Posten in diesem Topf» oben im Blatt (Spec 008, «Anzeige»), nur
// bei mehreren Posten: je Posten eine Zeile mit Name und nächster offener
// Fälligkeit links, Monatsanteil rechts; zuletzt fett die Summe, das Soll
// des Topfs. Kompakt, damit die Hauptaktion auf dem Handy oben bleibt
// (Design-Review). Die Zeilen sind keine Links.
// teile: topfTeile, { teile, summe }
function postenKarte(z, { teile: liste, summe }) {
  if (!z.mehrere) return '';
  const zeilen = liste.map(({ posten, soll, rechnung, faellig }) => {
    let neben = '';
    if (!rechnung) neben = 'ohne Fälligkeit';
    else if (faellig) neben = `fällig ${monatAnzeigen(faellig)}`;
    // Die Fälligkeit bleibt ganz («fällig März 2027»), umgebrochen wird nur
    // nach dem «·».
    const nebenHtml = neben
      ? `<span class="posten-karte-neben">${TRENNER}<span class="neben-teil">${escapeHtml(neben)}</span></span>`
      : '';
    return `        <li class="posten"><span class="posten-text"><span class="posten-kopf"><span class="posten-name">${escapeHtml(posten.name)}${nebenHtml}</span> <span class="betrag">${escapeHtml(betragFormatieren(soll))}</span></span></span></li>`;
  });
  // Zugeklappt nur eine Zeile «4 Posten · CHF 183.34 im Monat», damit der
  // Hauptknopf auch auf schmalen Handys ohne Scrollen sichtbar ist
  // (Design-Review, Bilder Runde 1). Aufklappen geht ohne JavaScript.
  return `    <section class="schulden-karte posten-karte">
      <h2 class="karte-titel">Posten in diesem Topf</h2>
      <details class="posten-karte-details">
        <summary class="posten-karte-kopf"><span class="posten-name">${liste.length} Posten</span> <span class="betrag">${escapeHtml(betragFormatieren(summe))} im Monat<span class="posten-karte-pfeil" aria-hidden="true">›</span></span></summary>
        <ul class="postenliste karte-liste">
${zeilen.map((z) => `  ${z}`).join('\n')}
          <li class="posten posten-karte-summe"><span class="posten-text"><span class="posten-kopf"><span class="posten-name">Zusammen im Monat</span> <span class="betrag">${escapeHtml(betragFormatieren(summe))}</span></span></span></li>
        </ul>
      </details>
    </section>
`;
}

// Karte «Interne Schulden» oben im Blatt (Teil des Überblicks): wer diesem
// Topf etwas schuldet und wem er selbst schuldet. Nur offene Schulden; gibt
// es keine, fehlt die Karte.
// offen:    offeneSchulden des Topfs, [{ schuldner, betrag }]
// schuldet: schuldetAn, [{ topf, betrag }]
function schuldenKarte(offen, schuldet, namen) {
  if (offen.length === 0 && schuldet.length === 0) return '';
  // Eine Zeile: Name links (darf umbrechen), Betrag rechts (bleibt ganz).
  // Mit adresse ist die ganze Zeile ein Link (wie auf «Interne Schulden»).
  const zeileHtml = ({ name, betrag, adresse }) => {
    const betragHtml = escapeHtml(betragFormatieren(betrag));
    if (!adresse) {
      return `        <li class="posten"><span class="posten-text"><span class="posten-kopf"><span class="posten-name">${escapeHtml(name)}</span> <span class="betrag">${betragHtml}</span></span></span></li>`;
    }
    return `        <li class="posten"><span class="posten-text"><span class="posten-kopf"><a class="posten-name posten-link" href="${adresse}">${escapeHtml(name)}</a> <span class="betrag">${betragHtml}<span aria-hidden="true">&nbsp;›</span></span></span></span></li>`;
  };
  const gruppe = (titel, zeilen) => {
    if (zeilen.length === 0) return '';
    return `
      <h2 class="karte-titel">${titel}</h2>
      <ul class="postenliste karte-liste">
${zeilen.map(zeileHtml).join('\n')}
      </ul>`;
  };
  // Zurückgezahlt wird immer im Gläubiger-Topf: für «Diesem Topf
  // schulden» ist das diese Seite («Zurückzahlen ›» bei den Aktionen),
  // für «Dieser Topf schuldet» ein anderer Topf, darum führt die Zeile hin.
  const diesem = gruppe(
    'Diesem Topf schulden',
    offen.map(({ schuldner, betrag }) => ({ name: schuldnerName(schuldner, namen), betrag })),
  );
  const dieser = gruppe(
    'Dieser Topf schuldet',
    schuldet.map(({ topf, betrag }) => ({ name: topf.name, betrag, adresse: topfAdresse(topf) })),
  );
  return `    <section class="schulden-karte">${diesem}${dieser}
      <a class="link-neben" href="/toepfe/schulden">Alle internen Schulden<span aria-hidden="true">›</span></a>
    </section>
`;
}

// Nebenzeile einer Bewegung: beim Ausleihen die Richtung «an Auto», beim
// Zurückzahlen «von Auto», dann der Text (Spec 006b). Bei einer
// Rückzahlung an einen anderen Topf steht die Richtung schon im Titel.
// namen: { toepfe, personen } für die Namen der Schuldner
function bewegungNeben(topf, b, namen) {
  const texte = [];
  if (!istRueckzahlung(topf, b) && b.schuldner) {
    if (b.art === 'entnahme') texte.push(`an ${schuldnerName(b.schuldner, namen)}`);
    if (b.art === 'ausgleich') texte.push(`von ${schuldnerName(b.schuldner, namen)}`);
  }
  if (b.text) texte.push(b.text);
  return teile(texte);
}

// Eine Zeile im Verlauf: links der Kreis mit Symbol (art aus
// VERLAUF_SYMBOLE) oder ohne art ein ruhiger Punkt, dann Wort und Betrag
// (mit art samt Vorzeichen aus VERLAUF_RICHTUNG; ohne art ohne Vorzeichen),
// darunter optional Nebentext und «Löschen ›» (fertiges HTML). Die Zeile
// selbst ist kein Link.
function verlaufZeile({ art = null, wort, betrag, nebenHtml = '', linkHtml = '' }) {
  const kreis = art
    ? `<span class="verlauf-kreis verlauf-${art}" aria-hidden="true">${VERLAUF_SYMBOLE[art]}</span>`
    : '<span class="verlauf-punkt" aria-hidden="true">•</span>';
  const neben = nebenHtml ? `\n          <span class="posten-neben">${nebenHtml}</span>` : '';
  const link = linkHtml ? `\n          ${linkHtml}` : '';
  return `      <li class="posten${art ? '' : ' verlauf-start'}">
        ${kreis}
        <span class="posten-text">
          <span class="posten-kopf"><span class="posten-name">${escapeHtml(wort)}</span> <span class="betrag">${escapeHtml(art ? betragMitVorzeichen(betrag, VERLAUF_RICHTUNG[art]) : betragFormatieren(betrag))}</span></span>${neben}${link}
        </span>
      </li>`;
}

// Ein Monat im Verlauf: Kopf «Dezember 2026 · Stand CHF 180.00», darunter
// zuerst «Eingezahlt» aus dem Ist (oder bis heute ruhig «Kein Ist
// eingetragen»), dann die Bewegungen des Monats.
// heute: aktueller Monat ('JJJJ-MM')
function verlaufMonat(topf, z, heute, namen) {
  const zeilen = [];
  if (z.einzahlung) {
    zeilen.push(verlaufZeile({ art: 'eingezahlt', wort: 'Eingezahlt', betrag: z.einzahlung }));
  } else if (z.monat <= heute) {
    zeilen.push('      <li class="verlauf-leer">Kein Ist eingetragen</li>');
  }
  for (const b of z.bewegungen) {
    const art = verlaufArt(topf, b);
    const rueck = art === 'rueckzahlung';
    zeilen.push(
      verlaufZeile({
        art,
        // Bei einer Rückzahlung an einen anderen Topf steht das Ziel im
        // Wort («Zurückgezahlt an Notgroschen»), sonst in der Nebenzeile.
        wort: rueck ? bewegungWort(topf, b, namen) : grundWort(topf, b, namen),
        betrag: b.betrag,
        nebenHtml: bewegungNeben(topf, b, namen),
        linkHtml: loeschenLink(topf, b, namen),
      }),
    );
  }
  return `
    ${verlaufKopf(monatAnzeigen(z.monat), z.stand)}
    <ul class="postenliste verlauf-liste">
${zeilen.join('\n')}
    </ul>`;
}

// Ein Monat bis heute ohne Ist und ohne Bewegung (auch ohne Rückzahlung an
// einen anderen Topf): Sein Stand ist derselbe wie im Monat davor.
function leererMonat(z, heute) {
  return z.monat <= heute && !z.einzahlung && z.bewegungen.length === 0;
}

// Fasst zwei oder mehr direkt aufeinanderfolgende leere Monate zu einer
// Gruppe { von, bis, stand } zusammen (Annahme von Can, 23.12.2026). Andere
// Monate bleiben, wie sie sind. monate: neueste oben, ohne Lücken.
function leereMonateZusammenfassen(monate, heute) {
  const ergebnis = [];
  let i = 0;
  while (i < monate.length) {
    let j = i;
    while (j < monate.length && leererMonat(monate[j], heute)) j += 1;
    if (j - i >= 2) {
      ergebnis.push({ von: monate[j - 1].monat, bis: monate[i].monat, stand: monate[i].stand });
      i = j;
    } else {
      ergebnis.push(monate[i]);
      i += 1;
    }
  }
  return ergebnis;
}

// «Juli bis November 2026», über den Jahreswechsel «Dezember 2025 bis
// Februar 2026».
function monateBis(von, bis) {
  const vonText = von.slice(0, 4) === bis.slice(0, 4) ? monatAnzeigen(von).replace(/ \d{4}$/, '') : monatAnzeigen(von);
  return `${vonText} bis ${monatAnzeigen(bis)}`;
}

// Kopf einer Gruppe im Verlauf: «Dezember 2026 · Stand CHF 180.00». Der
// Stand bleibt ganz (Leitsatz 11); unter CHF 0.00 rötlich.
function verlaufKopf(titel, stand) {
  const minus = stand.rappen < 0 ? ' betrag-minus' : '';
  return `<h3 class="verlauf-monat">${escapeHtml(titel)} · Stand <span class="neben-teil${minus}">${escapeHtml(betragFormatieren(stand))}</span></h3>`;
}

// Zusammengefasste leere Monate: ein Kopf und eine ruhige Zeile.
function verlaufLeereMonate({ von, bis, stand }) {
  return `
    ${verlaufKopf(monateBis(von, bis), stand)}
    <ul class="postenliste verlauf-liste">
      <li class="verlauf-leer">In diesen Monaten kein Ist eingetragen</li>
    </ul>`;
}

// Letzte, ruhige Zeile «Schon offen beim Start»: ohne Kreis, zählt nicht
// zum Stand. Leer ohne Startschuld.
function startschuldHtml(topf, namen) {
  if (topf.startschuld.rappen <= 0) return '';
  const neben = [topf.startschuldner ? `an ${schuldnerName(topf.startschuldner, namen)}` : null, topf.startschuldText];
  return `
    <ul class="postenliste verlauf-liste verlauf-ende">
${verlaufZeile({ wort: 'Schon offen beim Start', betrag: topf.startschuld, nebenHtml: teile(neben.filter(Boolean)) })}
    </ul>`;
}

// Bereich «Verlauf» (Spec 006b, Teil 5b): nach Monat, neueste oben. Gibt es
// ältere Monate, steht unten «Ältere Monate zeigen ›». «Schon offen beim
// Start» nur, wenn der ganze Verlauf sichtbar ist. Vor dem Start nur ein
// Satz (und die Startschuld).
// verlauf: verlaufFuerSeite, { monate, aeltere, ganz }
function verlaufHtml(topf, { monate, aeltere, ganz }, heute, namen) {
  const start = ganz ? startschuldHtml(topf, namen) : '';
  if (monate.length === 0) {
    return `
    <p class="nebentext">Der Verlauf beginnt im ${monatAnzeigen(topf.startMonat)}.</p>${start}`;
  }
  const mehr = aeltere
    ? `
    <a class="link-neben verlauf-mehr" href="${topfAdresse(topf, '?verlauf=alle')}">Ältere Monate zeigen<span aria-hidden="true">›</span></a>`
    : '';
  return `
    <h2 class="zwischentitel">Verlauf</h2>${leereMonateZusammenfassen(monate, heute)
      .map((g) => (g.von ? verlaufLeereMonate(g) : verlaufMonat(topf, g, heute, namen)))
      .join('')}${mehr}${start}`;
}

// Bereich «Aktionen» (Leitsatz 14): genau ein Hauptknopf, je nach Art.
// - Rechnung: «+ Rechnung bezahlt erfassen», dazu «Ausleihen ›»
// - Reserve, Sparziel: «+ Ausleihen» (ohne Rechnung gibt es nichts zu
//   bezahlen; die Adresse /auszahlung/neu bleibt trotzdem erreichbar)
// - startet erst später: nur «Topf bearbeiten»
// Darunter zurückhaltend «Zurückzahlen ›» (nur bei offener Schuld an
// diesen Topf) und «Topf bearbeiten ›», je auf einer eigenen Zeile.
function aktionenHtml(topf, z) {
  const knopf = (rest, text, plus = true) =>
    `    <a class="knopf knopf-haupt" href="${topfAdresse(topf, rest)}">${plus ? '<span class="knopf-plus" aria-hidden="true">+</span>' : ''}${text}</a>`;
  if (!z.gestartet) return knopf('/bearbeiten', 'Topf bearbeiten', false);
  const links = [];
  let hauptknopf;
  if (z.art === 'rechnung') {
    hauptknopf = knopf('/auszahlung/neu', 'Rechnung bezahlt erfassen');
    links.push(['/entnahme/neu', 'Ausleihen']);
  } else {
    hauptknopf = knopf('/entnahme/neu', 'Ausleihen');
  }
  if (z.schuld.rappen > 0) links.push(['/ausgleich/neu', 'Zurückzahlen']);
  links.push(['/bearbeiten', 'Topf bearbeiten']);
  const zeilen = links.map(
    ([rest, text]) =>
      `      <li><a class="link-neben" href="${topfAdresse(topf, rest)}">${text}<span aria-hidden="true">›</span></a></li>`,
  );
  return `${hauptknopf}
    <ul class="aktionen-neben">
${zeilen.join('\n')}
    </ul>`;
}

// Detailseite eines Topfs, in Bereichen (Spec 006b, Leitsatz 13): oben der
// Überblick (Kopf und Karte «Interne Schulden»), dann die Aktionen, dann
// der Verlauf nach Monat.
// topf:                     aus dem Speicher
// teile:                    topfTeile für monat (Teil-Posten und Summe)
// postenListe:              alle Posten, für die Namen im Verlauf
// zusammenfassung:          topfZusammenfassung für monat
// verlauf:                  verlaufFuerSeite bis monat
// monat:                    aktueller Monat ('JJJJ-MM')
// offen:                    offeneSchulden des Topfs
// schuldet:                 schuldetAn, wem der Topf noch schuldet
// toepfe, personen:         alle Töpfe und Personen, für die Namen der
//                           Schuldner
function seiteTopf({
  topf,
  teile: teileImMonat,
  postenListe = [],
  zusammenfassung: z,
  verlauf,
  monat,
  offen = [],
  schuldet = [],
  toepfe = [],
  personen = [],
}) {
  const namen = { toepfe, personen, postenListe };
  return seite({
    titel: topf.name,
    kopf: kopfTopf(topf, teileImMonat, z, monat),
    aktiv: 'toepfe',
    inhalt: `${postenKarte(z, teileImMonat)}${schuldenKarte(offen, schuldet, namen)}${aktionenHtml(topf, z)}${verlaufHtml(topf, verlauf, monat, namen)}`,
  });
}

// Was je Art einer Bewegung im Formular steht (Wörter aus Spec 006b).
const BEWEGUNG_FORMULAR = {
  auszahlung: {
    titel: 'Rechnung bezahlt erfassen',
    erklaerung: 'Geld aus dem Topf für seine Rechnung.',
    textLabel: 'Notiz (optional)',
  },
  entnahme: {
    titel: 'Ausleihen',
    erklaerung: 'Geld aus dem Topf für etwas anderes. Es muss später zurück in den Topf.',
    textLabel: 'Wofür?',
    textHilfe: 'Wofür habt ihr das Geld gebraucht? Das hilft euch später beim Zurückzahlen.',
  },
  ausgleich: {
    titel: 'Zurückzahlen',
    erklaerung: 'Geld kommt zurück in den Topf. Die Schuld wird kleiner.',
    textLabel: 'Notiz (optional)',
  },
};

// Reihenfolge der Felder für die Fehlerbox einer Bewegung, wie im
// Formular. Beim Ausleihen kommen die Felder zum Schuldner nach dem
// Betrag, beim Zurückzahlen steht «Wer zahlt zurück?» zuerst.
function bewegungFelder(art) {
  const schuldner =
    art === 'entnahme'
      ? [
          { name: 'schuldner', ziel: 'feld-schuldner', text: 'Wer schuldet es zurück' },
          { name: 'schuldnerText', ziel: 'feld-schuldnerText', text: 'Bei «Sonstiges»: wer' },
        ]
      : [];
  const zahler = art === 'ausgleich' ? [{ name: 'schuldner', ziel: 'feld-schuldner', text: 'Wer zahlt zurück' }] : [];
  const rechnung = art === 'auszahlung' ? [{ name: 'postenId', ziel: 'feld-postenId', text: 'Welche Rechnung' }] : [];
  return [
    ...zahler,
    ...rechnung,
    { name: 'monat', ziel: 'feld-monat', text: 'Monat' },
    { name: 'betrag', ziel: 'feld-betrag', text: 'Betrag in CHF' },
    ...schuldner,
    // Ohne «?» am Ende, sonst stünde «Wofür?: …» in der Fehlerbox.
    { name: 'text', ziel: 'feld-text', text: BEWEGUNG_FORMULAR[art].textLabel.replace(/\?$/, '') },
  ];
}

// Eine Option der Auswahl «Wer schuldet es zurück?».
function schuldnerOption(wert, text, gewaehlt) {
  const selected = wert === gewaehlt ? ' selected' : '';
  return `\n          <option value="${escapeHtml(wert)}"${selected}>${escapeHtml(text)}</option>`;
}

// Auswahl «Wer schuldet es zurück?»: «Bitte wählen», dann gruppiert die
// anderen Töpfe, die Personen und «Weitere». Leere Gruppen entfallen; der
// Topf selbst ist nie dabei (Kriterium 9).
// gewaehlt: der Wert aus dem Formular ('topf:<id>', 'konto', …) oder ''
function schuldnerOptionen(topf, { toepfe, personen }, gewaehlt) {
  const andere = toepfe.filter((t) => t.id !== topf?.id);
  const gruppe = (label, optionen) =>
    optionen.length === 0 ? '' : `\n          <optgroup label="${label}">${optionen.join('')}\n          </optgroup>`;
  const weitere = [schuldnerOption('konto', 'Gemeinsames Konto', gewaehlt), schuldnerOption('sonstiges', 'Sonstiges', gewaehlt)];
  const bekannt = [...andere.map((t) => `topf:${t.id}`), ...personen.map((p) => `person:${p.id}`), 'konto', 'sonstiges'];
  const leer = `\n          <option value=""${bekannt.includes(gewaehlt) ? '' : ' selected'}>Bitte wählen</option>`;
  return (
    leer +
    gruppe('Töpfe', andere.map((t) => schuldnerOption(`topf:${t.id}`, t.name, gewaehlt))) +
    gruppe('Personen', personen.map((p) => schuldnerOption(`person:${p.id}`, `Privat ${p.name}`, gewaehlt))) +
    gruppe('Weitere', weitere)
  );
}

// Felder «Wer schuldet es zurück?» und «Bei «Sonstiges»: wer?». Das
// Textfeld ist immer sichtbar (kein JavaScript); die Hilfe sagt, wann es
// nötig ist. Beide Formulare zeigen dieselbe Auswahl.
// topf:  der Topf, dem geschuldet wird; null beim Anlegen
// name:  Feldname der Auswahl ('schuldner' beim Ausleihen,
//        'startschuldner' im Topf-Formular); das Textfeld heisst <name>Text
// hilfe: Hilfe zur Auswahl oder null
function schuldnerFelder(topf, namen, werte, fehler, { name = 'schuldner', hilfe = null } = {}) {
  const text = `${name}Text`;
  const hilfeId = hilfe ? `hilfe-${name}` : null;
  const hilfeHtml = hilfe ? `\n        <p class="hilfe" id="${hilfeId}">${escapeHtml(hilfe)}</p>` : '';
  return `
      <div class="feld">
        <label for="feld-${name}">Wer schuldet es zurück?</label>
        <select id="feld-${name}" name="${name}"${ariaAttribute(name, fehler, hilfeId)}>${schuldnerOptionen(topf, namen, textWert(werte[name]))}
        </select>${hilfeHtml}${feldFehler(name, fehler)}
      </div>
      <div class="feld">
        <label for="feld-${text}">Bei «Sonstiges»: wer?</label>
        <input type="text" id="feld-${text}" name="${text}" maxlength="${SCHULDNER_TEXT_MAX}" autocomplete="off" value="${escapeHtml(textWert(werte[text]))}"${ariaAttribute(text, fehler, `hilfe-${text}`)}>
        <p class="hilfe" id="hilfe-${text}">Nur nötig bei «Sonstiges», zum Beispiel Velo-Reparatur.</p>${feldFehler(text, fehler)}
      </div>`;
}

// Feld «Wer zahlt zurück?» (Spec 006b, Kriterium 10): nur die Schuldner
// mit offener Schuld, je mit Betrag («Auto · offen CHF 200.00»). Der Wert
// ist der Schuldner-Schlüssel. Gibt es nur einen, ist er vorgewählt.
// offene:   offeneSchulden des Topfs
// gewaehlt: der Schlüssel aus dem Formular oder ''
function zahlerFeld(offene, namen, gewaehlt, fehler) {
  const schluessel = offene.map((s) => schuldnerSchluessel(s.schuldner));
  const bekannt = schluessel.includes(gewaehlt);
  const leer = `\n          <option value=""${bekannt ? '' : ' selected'}>Bitte wählen</option>`;
  const optionen = offene.map((s, i) =>
    schuldnerOption(schluessel[i], `${schuldnerName(s.schuldner, namen)} · offen ${betragFormatieren(s.betrag)}`, gewaehlt),
  );
  return `
      <div class="feld">
        <label for="feld-schuldner">Wer zahlt zurück?</label>
        <select id="feld-schuldner" name="schuldner"${ariaAttribute('schuldner', fehler)}>${leer}${optionen.join('')}
        </select>${feldFehler('schuldner', fehler)}
      </div>`;
}

// Text einer Option von «Welche Rechnung?» (Spec 008, Teil 4b):
// «Vignette · fällig Januar 2028», «Reparaturen · ohne Fälligkeit» oder
// «Autosteuer · keine Fälligkeit offen». Reiner Text, noch nicht escaped.
function rechnungOptionText({ posten, rechnung, faellig }) {
  if (!rechnung) return `${posten.name} · ohne Fälligkeit`;
  if (!faellig) return `${posten.name} · keine Fälligkeit offen`;
  return `${posten.name} · fällig ${monatAnzeigen(faellig)}`;
}

// Feld «Welche Rechnung?»: ein Radioknopf je Posten aus rechnungsAuswahl
// (src/toepfe.js), wie «Wie oft?» bei den Budgetposten. Radioknöpfe statt
// einer Auswahlliste, weil ein langer Text wie «Autoversicherung · fällig
// März 2027» dort auf dem schmalen Handy abgeschnitten würde; hier bricht
// er um (Bild-Review Teil 4b). Keine Vorauswahl: Eine falsche Vorgabe wäre
// schlimmer als ein Klick mehr. Der erste Knopf hat die id für den Link
// der Fehlerbox.
// gewaehlt: die ID aus dem Formular oder ''
function rechnungFeld(auswahl, gewaehlt, fehler) {
  const knoepfe = auswahl.map((e, i) => {
    const id = i === 0 ? 'feld-postenId' : `feld-postenId-${i + 1}`;
    const checked = e.posten.id === gewaehlt ? ' checked' : '';
    return `\n        <label class="auswahl"><input type="radio" name="postenId" id="${id}" value="${escapeHtml(e.posten.id)}"${checked}${ariaAttribute('postenId', fehler)}> <span>${escapeHtml(rechnungOptionText(e))}</span></label>`;
  });
  return `
      <fieldset class="feld">
        <legend>Welche Rechnung?</legend>${knoepfe.join('')}${feldFehler('postenId', fehler)}
      </fieldset>`;
}

// Hilfe am Betrag: beim Zurückzahlen die Obergrenze (mit Betrag, wenn es
// nur einen Schuldner gibt), sonst was ab dem gewählten Monat verfügbar
// ist (gleiche Rechnung wie die Sperre). Unter CHF 0.00 zeigt sie
// CHF 0.00.
function betragHilfeText(art, offene, verfuegbar) {
  if (art === 'ausgleich') {
    if (offene.length === 1) return `Höchstens ${betragFormatieren(offene[0].betrag)}.`;
    return 'Höchstens der offene Betrag aus der Auswahl oben.';
  }
  if (!verfuegbar) return '';
  const betrag = { ...verfuegbar.betrag, rappen: Math.max(0, verfuegbar.betrag.rappen) };
  return `Ab ${monatAnzeigen(verfuegbar.monat)} verfügbar: ${betragFormatieren(betrag)}.`;
}

// Ausweg bei der Sperre gegen Minus: Link zur Ist-Seite des Monats, in dem
// es nicht reicht (Kriterium 15).
function istEintragenLink(monat) {
  return `\n        <a class="link-neben" href="/monat/${encodeURIComponent(monat)}/ist">Ist eintragen<span class="nur-vorlesen"> für ${monatAnzeigen(monat)}</span><span aria-hidden="true">›</span></a>`;
}

// Formular «Rechnung bezahlt erfassen», «Ausleihen» oder «Zurückzahlen».
// topf:       der Topf (Titel, Adressen, Startmonat)
// art:        'auszahlung', 'entnahme' oder 'ausgleich'
// eingabe:    die Texte aus dem Formular (beim ersten Aufruf leer)
// heute:      aktueller Monat. Vorgabe für den Monat; startet der Topf
//             später, ist es sein Startmonat.
// offene:     beim Zurückzahlen die offenen Schulden je Schuldner
//             (offeneSchulden). Ist keine offen, steht statt des Formulars
//             ein Hinweis.
// vorgabe:    vorgewählter Monat (schon geprüft) oder null
// verfuegbar: { monat, betrag } für die Hilfe am Betrag, sonst null
// sperre:     Monat für «Ist eintragen ›», wenn die Sperre gegen Minus
//             gegriffen hat, sonst null
// toepfe, personen: für die Auswahl «Wer schuldet es zurück?»
// rechnungen: bei «Rechnung bezahlt erfassen» die Auswahl «Welche
//             Rechnung?» (rechnungsAuswahl); leer heisst kein Feld
function seiteBewegungNeu({
  topf,
  art,
  eingabe,
  fehler = {},
  heute,
  offene = [],
  vorgabe = null,
  verfuegbar = null,
  sperre = null,
  toepfe = [],
  personen = [],
  rechnungen = [],
}) {
  const text = BEWEGUNG_FORMULAR[art];
  if (art === 'ausgleich' && offene.length === 0) {
    return seite({
      titel: text.titel,
      nebeninfo: topf.name,
      aktiv: 'toepfe',
      inhalt: `    <p class="nebentext">Bei diesem Topf ist keine interne Schuld offen.</p>
    <a class="knopf knopf-haupt" href="${topfAdresse(topf)}">Zurück zum Topf</a>`,
    });
  }
  // Beim ersten Aufruf: Monat vorgewählt, und beim Zurückzahlen der
  // Schuldner, wenn es nur einen gibt.
  const einziger = art === 'ausgleich' && offene.length === 1 ? schuldnerSchluessel(offene[0].schuldner) : '';
  const werte = eingabe ?? { monat: vorgabe ?? (heute < topf.startMonat ? topf.startMonat : heute), schuldner: einziger };
  const feld = (name) => escapeHtml(textWert(werte[name]));
  const hilfe = betragHilfeText(art, offene, verfuegbar);
  const betragHilfe = hilfe ? `\n        <p class="hilfe" id="hilfe-betrag">${escapeHtml(hilfe)}</p>` : '';
  const ausweg = sperre ? istEintragenLink(sperre) : '';
  const textHilfe = text.textHilfe ? `\n        <p class="hilfe" id="hilfe-text">${text.textHilfe}</p>` : '';
  const schuldner = art === 'entnahme' ? schuldnerFelder(topf, { toepfe, personen }, werte, fehler) : '';
  const zahler = art === 'ausgleich' ? zahlerFeld(offene, { toepfe, personen }, textWert(werte.schuldner), fehler) : '';
  const rechnung =
    art === 'auszahlung' && rechnungen.length > 0 ? rechnungFeld(rechnungen, textWert(werte.postenId), fehler) : '';
  const inhalt = `${fehlerbox(bewegungFelder(art), fehler)}    <p class="nebentext">${text.erklaerung}</p>
    <form class="formular" method="post" action="${topfAdresse(topf, `/${art}`)}" novalidate>${zahler}${rechnung}
      <div class="feld">
        <label for="feld-monat">Monat</label>
        <select id="feld-monat" name="monat"${ariaAttribute('monat', fehler)}>${monatsOptionen(textWert(werte.monat), heute, topf.startMonat)}
        </select>${feldFehler('monat', fehler)}
      </div>
      <div class="feld">
        <label for="feld-betrag">Betrag in CHF</label>
        <input type="text" id="feld-betrag" name="betrag" inputmode="decimal" autocomplete="off" value="${feld('betrag')}"${ariaAttribute('betrag', fehler, betragHilfe ? 'hilfe-betrag' : null)}>${betragHilfe}${feldFehler('betrag', fehler)}${ausweg}
      </div>${schuldner}
      <div class="feld">
        <label for="feld-text">${text.textLabel}</label>
        <input type="text" id="feld-text" name="text" maxlength="${TEXT_MAX}" autocomplete="off" value="${feld('text')}"${ariaAttribute('text', fehler, textHilfe ? 'hilfe-text' : null)}>${textHilfe}${feldFehler('text', fehler)}
      </div>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="${topfAdresse(topf)}">Abbrechen</a>
    </form>`;
  return seite({
    titel: text.titel,
    nebeninfo: topf.name,
    aktiv: 'toepfe',
    fehler: Object.keys(fehler).length > 0,
    inhalt,
  });
}

// Bestätigung «Bewegung löschen?». Gelöscht wird nur mit POST.
// loeschbar: false, wenn die interne Schuld danach negativ wäre. Dann gibt
//            es keinen Löschknopf, nur einen ruhigen Satz und den Weg
//            zurück zum Topf.
// toepfe, personen: für den Namen bei «Zurückgezahlt von …»
// von:       der Topf, der zurückgezahlt hat, wenn man von seiner Seite
//            kam (?von=, Spec 006b, Teil 5b), sonst null. Dann führen
//            Abbrechen und der Rückweg dorthin, und der Satz nennt beide.
// postenListe: alle Posten, für «Rechnung bezahlt · Vignette» (Spec 008)
function seiteBewegungLoeschen({ topf, bewegung, loeschbar, von = null, toepfe = [], personen = [], postenListe = [] }) {
  // «Ausgeliehen, November 2026, über CHF 150.00» oder «Zurückgezahlt von
  // Auto, …», mit von «Zurückgezahlt von Auto an Rechtsschutz, …». Der
  // Betrag bleibt ganz: kein Umbruch zwischen «CHF» und der Zahl
  // (Leitsatz 11).
  const wort = bewegungWort(topf, bewegung, { toepfe, personen, postenListe });
  const titel = `${von ? `${wort} an ${topf.name}` : wort}, ${monatAnzeigen(bewegung.monat)},`;
  const zurueck = topfAdresse(von ?? topf);
  const aktion = `${bewegungLoeschenAdresse(bewegung)}${von ? `?von=${encodeURIComponent(von.id)}` : ''}`;
  const was = `${escapeHtml(titel)} über <span class="neben-teil">${escapeHtml(betragFormatieren(bewegung.betrag))}</span>`;
  const inhalt = loeschbar
    ? `    <p>${was} wird gelöscht. Der Stand wird neu berechnet. Das lässt sich nicht rückgängig machen.</p>
    <form method="post" action="${aktion}">
      <button class="knopf knopf-loeschen" type="submit">Ja, Bewegung löschen</button>
    </form>
    <a class="link-zurueck" href="${zurueck}">Abbrechen</a>`
    : `    <p class="nebentext">${was}.</p>
    <p>Zuerst die Rückzahlung löschen, sonst wäre die Schuld negativ.</p>
    <a class="knopf knopf-haupt" href="${zurueck}">Zurück zum Topf</a>`;
  return seite({ titel: 'Bewegung löschen?', nebeninfo: topf.name, aktiv: 'toepfe', inhalt });
}

// Reihenfolge der Felder für die Fehlerbox.
const FELDER = [
  { name: 'name', ziel: 'feld-name', text: 'Name' },
  { name: 'postenId', ziel: 'feld-postenId', text: 'Für welche Posten' },
  { name: 'startMonat', ziel: 'feld-startMonat', text: 'Startmonat' },
  { name: 'startbetrag', ziel: 'feld-startbetrag', text: 'Startbetrag in CHF' },
  { name: 'zielbetrag', ziel: 'feld-zielbetrag', text: 'Zielbetrag in CHF' },
  { name: 'startschuld', ziel: 'feld-startschuld', text: 'Schon offene Schuld in CHF' },
  { name: 'startschuldner', ziel: 'feld-startschuldner', text: 'Wer schuldet es zurück' },
  { name: 'startschuldnerText', ziel: 'feld-startschuldnerText', text: 'Bei «Sonstiges»: wer' },
  { name: 'startschuldText', ziel: 'feld-startschuldText', text: 'Wofür' },
];

// Die IDs der Häkchen, die gesetzt bleiben: das Feld postenId als Text
// (ein Häkchen) oder Liste (mehrere), sonst keine.
function gewaehltePosten(wert) {
  if (Array.isArray(wert)) return wert.filter((id) => typeof id === 'string');
  return typeof wert === 'string' ? [wert] : [];
}

// Häkchen für Posten (Spec 008, Teile 5a und 5b): eines je Eintrag, in der
// gegebenen Reihenfolge. Gleicher Baustein wie die Radioknöpfe von «Welche
// Rechnung?»; lange Namen brechen um. Das erste Häkchen hat die id für den
// Link der Fehlerbox, die Hilfe wird an jedem Häkchen vorgelesen.
// eintraege: [{ posten, gewaehlt, neben }]; neben ist ein kurzer Text hinter
//            dem Namen («bis Februar 2027») oder null
function postenHaekchen(eintraege, fehler, { legende, hilfe }) {
  const haekchen = eintraege.map(({ posten, gewaehlt, neben }, i) => {
    const id = i === 0 ? 'feld-postenId' : `feld-postenId-${i + 1}`;
    const checked = gewaehlt ? ' checked' : '';
    // Der Zusatz ist leiser als der Name (Nebentext, Bild-Review Teil 5b).
    const nebenHtml = neben ? ` <span class="auswahl-neben">· ${escapeHtml(neben)}</span>` : '';
    return `\n        <label class="auswahl"><input type="checkbox" name="postenId" id="${id}" value="${escapeHtml(posten.id)}"${checked}${ariaAttribute('postenId', fehler, 'hilfe-postenId')}> <span>${escapeHtml(posten.name)}${nebenHtml}</span></label>`;
  });
  return `      <fieldset class="feld">
        <legend>${legende}</legend>
        <p class="hilfe" id="hilfe-postenId">${hilfe}</p>${haekchen.join('')}${feldFehler('postenId', fehler)}
      </fieldset>`;
}

// Feld «Posten»: beim Anlegen Häkchen «Für welche Posten?» (keines
// vorgewählt), beim Ändern ein fester Text mit allen Teil-Posten und
// zurückhaltend der Weg zum eigenen Formular (Spec 008, Teil 5b).
function postenFeld({ eingabe, fehler, waehlbar, posten, topf }) {
  if (posten) {
    return `      <div class="feld">
        <p class="feld-fest">Posten: ${escapeHtml(posten.map((p) => p.name).join(', '))}</p>
        <a class="link-neben" href="${topfAdresse(topf, '/posten')}"><span>Posten hinzufügen oder herausnehmen<span aria-hidden="true">&nbsp;›</span></span></a>
      </div>`;
  }
  const gewaehlt = gewaehltePosten(eingabe.postenId);
  const eintraege = waehlbar.map((p) => ({ posten: p, gewaehlt: gewaehlt.includes(p.id), neben: null }));
  return postenHaekchen(eintraege, fehler, {
    legende: 'Für welche Posten?',
    hilfe: 'Ein Topf kann für mehrere Posten sein, zum Beispiel Vignette und Autoversicherung.',
  });
}

// Formular für «Neuer Topf» und «Topf bearbeiten».
// aktion:    Adresse, an die das Formular geht
// abbrechen: Adresse für «Abbrechen»
// posten:    beim Ändern die Teil-Posten (fest, als Liste), sonst null. Davon
//            hängt auch der Hilfetext beim Startbetrag ab.
// topf:      beim Ändern der Topf (er ist nicht sein eigener Schuldner)
// namen:     { toepfe, personen } für «Wer schuldet es zurück?»
function topfFormular({ eingabe, fehler, heute, waehlbar = [], posten = null, topf = null, namen, aktion, abbrechen }) {
  const feld = (name) => escapeHtml(textWert(eingabe[name]));
  return `${fehlerbox(FELDER, fehler)}    <form class="formular" method="post" action="${aktion}" novalidate>
      <div class="feld">
        <label for="feld-name">Name</label>
        <input type="text" id="feld-name" name="name" maxlength="${TOPF_NAME_MAX}" autocomplete="off" value="${feld('name')}"${ariaAttribute('name', fehler)}>${feldFehler('name', fehler)}
      </div>
${postenFeld({ eingabe, fehler, waehlbar, posten, topf })}
      <div class="feld">
        <label for="feld-startMonat">Startmonat</label>
        <select id="feld-startMonat" name="startMonat"${ariaAttribute('startMonat', fehler)}>${monatsOptionen(textWert(eingabe.startMonat), heute)}
        </select>${feldFehler('startMonat', fehler)}
      </div>
      <div class="feld">
        <label for="feld-startbetrag">Startbetrag in CHF</label>
        <input type="text" id="feld-startbetrag" name="startbetrag" inputmode="decimal" autocomplete="off" value="${feld('startbetrag')}"${ariaAttribute('startbetrag', fehler, 'hilfe-startbetrag')}>
        <p class="hilfe" id="hilfe-startbetrag">${posten ? 'Was zu Beginn des Startmonats im Space lag.' : 'Was heute schon im Space liegt.'}</p>${feldFehler('startbetrag', fehler)}
      </div>
      <div class="feld">
        <label for="feld-zielbetrag">Zielbetrag in CHF (optional)</label>
        <input type="text" id="feld-zielbetrag" name="zielbetrag" inputmode="decimal" autocomplete="off" value="${feld('zielbetrag')}"${ariaAttribute('zielbetrag', fehler, 'hilfe-zielbetrag')}>
        <p class="hilfe" id="hilfe-zielbetrag">Nur für ein Sparziel, zum Beispiel Urlaub. Sonst leer lassen.</p>${feldFehler('zielbetrag', fehler)}
      </div>
      <fieldset class="feld feld-gruppe">
        <legend>Schon offene interne Schuld (optional)</legend>
        <p class="hilfe" id="hilfe-schuld">Hast du früher schon Geld aus diesem Space für etwas anderes genommen? Dann hier eintragen.</p>
        <div class="feld">
          <label for="feld-startschuld">Betrag in CHF</label>
          <input type="text" id="feld-startschuld" name="startschuld" inputmode="decimal" autocomplete="off" value="${feld('startschuld')}"${ariaAttribute('startschuld', fehler, 'hilfe-schuld')}>${feldFehler('startschuld', fehler)}
        </div>${schuldnerFelder(topf, namen, eingabe, fehler, { name: 'startschuldner', hilfe: 'Nötig, wenn oben ein Betrag steht.' })}
        <div class="feld">
          <label for="feld-startschuldText">Wofür?</label>
          <input type="text" id="feld-startschuldText" name="startschuldText" maxlength="${TEXT_MAX}" autocomplete="off" value="${feld('startschuldText')}"${ariaAttribute('startschuldText', fehler, 'hilfe-startschuldText')}>
          <p class="hilfe" id="hilfe-startschuldText">Nötig, wenn oben ein Betrag steht.</p>${feldFehler('startschuldText', fehler)}
        </div>
      </fieldset>
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="${abbrechen}">Abbrechen</a>
    </form>`;
}

// Formular «Neuer Topf».
// waehlbar: Posten ohne Topf und ohne Restposten (waehlbarePosten)
// eingabe:  die Texte aus dem Formular (beim ersten Aufruf leer)
// heute:    aktueller Monat, Vorgabe für den Startmonat
// Gibt es keinen freien Posten, steht statt des Formulars ein Hinweis und
// «Neuer Budgetposten» ist die Hauptaktion.
function seiteNeuerTopf({ waehlbar, eingabe, fehler = {}, heute, toepfe = [], personen = [] }) {
  let inhalt;
  if (waehlbar.length === 0) {
    inhalt = `    <p class="nebentext">Alle Budgetposten haben schon einen Topf, oder es gibt noch keine. Ein Topf gehört immer zu mindestens einem Budgetposten.</p>
    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>
    <a class="link-zurueck" href="/toepfe">Zurück zu den Töpfen</a>`;
  } else {
    inhalt = topfFormular({
      eingabe: eingabe ?? { startMonat: heute, startschuld: '0.00' },
      fehler,
      heute,
      waehlbar,
      namen: { toepfe, personen },
      aktion: '/toepfe',
      abbrechen: '/toepfe',
    });
  }
  // Ohne freien Posten gibt es kein Formular und damit keine Meldungen.
  // Darum dann auch kein «Fehler:» im Tab-Titel.
  const hatFehler = waehlbar.length > 0 && Object.keys(fehler).length > 0;
  return seite({ titel: 'Neuer Topf', aktiv: 'toepfe', fehler: hatFehler, inhalt });
}

// Gespeicherter Schuldner als Wert der Auswahl ('topf:<id>', 'person:<id>',
// 'konto', 'sonstiges') und Text für «Bei «Sonstiges»: wer?».
function schuldnerAlsEingabe(schuldner) {
  if (!schuldner) return { auswahl: '', text: '' };
  if (schuldner.art === 'konto') return { auswahl: 'konto', text: '' };
  if (schuldner.art === 'sonstiges') return { auswahl: 'sonstiges', text: schuldner.text };
  return { auswahl: `${schuldner.art}:${schuldner.id}`, text: '' };
}

// Gespeicherte Werte eines Topfs als Texte für das Formular.
function topfAlsEingabe(topf) {
  const schuldner = schuldnerAlsEingabe(topf.startschuldner);
  return {
    name: topf.name,
    startMonat: topf.startMonat,
    startbetrag: betragFuerEingabe(topf.startbetrag),
    zielbetrag: topf.zielbetrag ? betragFuerEingabe(topf.zielbetrag) : '',
    startschuld: betragFuerEingabe(topf.startschuld),
    startschuldner: schuldner.auswahl,
    startschuldnerText: schuldner.text,
    startschuldText: topf.startschuldText,
  };
}

// Formular «Topf bearbeiten». Die Posten stehen als Text da (posten: Liste).
// eingabe: beim ersten Aufruf leer, dann gelten die gespeicherten Werte
function seiteTopfBearbeiten({ topf, posten, eingabe, fehler = {}, heute, toepfe = [], personen = [] }) {
  return seite({
    titel: 'Topf bearbeiten',
    nebeninfo: topf.name,
    aktiv: 'toepfe',
    fehler: Object.keys(fehler).length > 0,
    inhalt: topfFormular({
      eingabe: eingabe ?? topfAlsEingabe(topf),
      fehler,
      heute,
      posten,
      topf,
      namen: { toepfe, personen },
      aktion: topfAdresse(topf),
      abbrechen: topfAdresse(topf),
    }),
  });
}

// Reihenfolge der Felder für die Fehlerbox von «Posten hinzufügen oder
// herausnehmen».
const POSTEN_AENDERN_FELDER = [
  { name: 'abMonat', ziel: 'feld-abMonat', text: 'Ab welchem Monat' },
  { name: 'postenId', ziel: 'feld-postenId', text: 'Welche Posten' },
];

// Formular «Posten hinzufügen oder herausnehmen» (Spec 008, Teil 5b):
// zuerst der Monat, dann ein Häkchen je wählbarem Posten. Ab dem Monat
// gehören genau die angehakten Posten zum Topf, davor bleibt alles.
// haekchen: postenZumAendern (src/toepfe-eingaben.js), Stand im monat
// monat:    frühester wählbarer Monat und Vorgabe (heute oder der Start)
// eingabe:  nach einem Fehler die Texte aus dem Formular; dann zählen die
//           mitgeschickten Häkchen statt des Stands
function seitePostenAendern({ topf, haekchen, monat, heute, eingabe = null, fehler = {} }) {
  const gewaehlt = eingabe ? gewaehltePosten(eingabe.postenId) : null;
  const eintraege = haekchen.map((e) => (gewaehlt ? { ...e, gewaehlt: gewaehlt.includes(e.posten.id) } : e));
  const abMonat = eingabe ? textWert(eingabe.abMonat) : monat;
  // Nach einem Fehler zeigen die Häkchen die eigene Auswahl, nicht den
  // Stand (Bild-Review Teil 5b).
  const standHilfe = eingabe
    ? 'Frühere Monate bleiben, wie sie sind.'
    : `Frühere Monate bleiben, wie sie sind. Die Häkchen zeigen den Stand im ${monatAnzeigen(monat)}.`;
  const haekchenHtml = postenHaekchen(eintraege, fehler, {
    legende: 'Welche Posten gehören ab dann dazu?',
    hilfe: 'Häkchen weg: Der Posten ist ab diesem Monat wieder ein normaler Posten mit eigenem Ist.',
  });
  const inhalt = `${fehlerbox(POSTEN_AENDERN_FELDER, fehler)}    <form class="formular" method="post" action="${topfAdresse(topf, '/posten')}" novalidate>
      <div class="feld">
        <label for="feld-abMonat">Ab welchem Monat?</label>
        <select id="feld-abMonat" name="abMonat"${ariaAttribute('abMonat', fehler, 'hilfe-abMonat')}>${monatsOptionen(abMonat, heute, monat)}
        </select>
        <p class="hilfe" id="hilfe-abMonat">${standHilfe}</p>${feldFehler('abMonat', fehler)}
      </div>
${haekchenHtml}
      <button class="knopf knopf-haupt" type="submit">Speichern</button>
      <a class="link-zurueck" href="${topfAdresse(topf, '/bearbeiten')}">Abbrechen</a>
    </form>`;
  return seite({
    titel: 'Posten hinzufügen oder herausnehmen',
    nebeninfo: topf.name,
    aktiv: 'toepfe',
    fehler: Object.keys(fehler).length > 0,
    inhalt,
  });
}

module.exports = {
  seitePostenAendern,
  seiteToepfe,
  seiteTopf,
  seiteNeuerTopf,
  seiteTopfBearbeiten,
  seiteBewegungNeu,
  seiteBewegungLoeschen,
  seiteInterneSchulden,
  ARTEN,
  minusHinweis,
  reichtText,
  bezahltText,
  topfTexte,
  teile,
  TRENNER,
  zustandTeil,
  zustandZeile,
  topfAdresse,
  leereMonateZusammenfassen,
};
