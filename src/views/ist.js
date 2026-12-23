// Seite «Ausgaben eintragen»: ein Formular mit einem Feld pro Posten des
// Monats (Spec 002, «Ist eintragen»).
//
// Aufbau: kompakte Feldzeilen (Name links, Feld rechts, darunter das Soll),
// am Ende eine Leiste mit «Speichern», die beim Scrollen über der Navigation
// stehen bleibt (position: sticky in public/style.css).
//
// Alles, was von aussen kommt (Namen, Eingaben), geht durch escapeHtml.

const { escapeHtml } = require('./html');
const { seite } = require('./layout');
const { betragFormatieren } = require('../betrag');
const { monatAnzeigen } = require('../monat');
const { betragFuerEingabe, rechnungText } = require('./budgetposten');
const { istFeldname } = require('../ist');
const { topfTexte, teile } = require('./toepfe');

// id des Eingabefelds eines Postens. Auch das Ziel der Sprunglinks aus der
// Monatsansicht und aus der Fehlerbox.
function istFeldId(postenId) {
  return `feld-ist-${postenId}`;
}

// Adresse der Seite. Mit postenId: springt direkt zum Feld dieses Postens.
function istAdresse(monat, postenId = null) {
  const anker = postenId ? `#${encodeURIComponent(istFeldId(postenId))}` : '';
  return escapeHtml(`/monat/${monat}/ist${anker}`);
}

function fehlerbox(zeilen, fehler) {
  const mitFehler = zeilen.filter((z) => fehler[z.posten.id]);
  if (mitFehler.length === 0) return '';
  const links = mitFehler
    .map(
      (z) =>
        `        <li><a href="#${escapeHtml(istFeldId(z.posten.id))}">${escapeHtml(z.posten.name)}: ${escapeHtml(fehler[z.posten.id])}</a></li>`,
    )
    .join('\n');
  return `    <div class="fehlerbox">
      <p>Bitte die markierten Felder prüfen.</p>
      <ul>
${links}
      </ul>
    </div>\n`;
}

// Text im Feld: was eingegeben wurde, sonst das gespeicherte Ist ohne
// Währung («645.00»), sonst leer.
function feldWert(zeile, eingabe) {
  if (Object.hasOwn(eingabe, zeile.posten.id)) return eingabe[zeile.posten.id];
  return zeile.ist ? betragFuerEingabe(zeile.ist) : '';
}

// Hilfetext unter dem Feld. Bei «monatlich ansparen» mit dem Rechnungsbetrag
// (Spec 004): «Geplant: CHF 20.00 (Anteil von CHF 240.00 jährlich)». Beide
// Teile bleiben ganz, damit «CHF» nie von der Zahl getrennt wird.
// Restposten (Spec 005): «Geplant: CHF 2'895.00 (Rest)», ohne Beiträge
// «Geplant: noch kein Rest berechnet».
function geplantText(zeile) {
  if (zeile.rest) {
    return escapeHtml(
      zeile.soll ? `Geplant: ${betragFormatieren(zeile.soll)} (Rest)` : 'Geplant: noch kein Rest berechnet',
    );
  }
  const geplant = `Geplant: ${betragFormatieren(zeile.soll)}`;
  if (zeile.stand.zyklus === 'monatlich' || !zeile.stand.ansparen) return escapeHtml(geplant);
  const anteil = `(Anteil von ${rechnungText(zeile.stand)})`;
  return `<span class="neben-teil">${escapeHtml(geplant)}</span> <span class="neben-teil">${escapeHtml(anteil)}</span>`;
}

// Topf-Zeile unter dem Hilfetext (Spec 006), nur bei Posten mit laufendem
// Topf: «Im Topf: CHF 60.00 · Bis März 2027 fehlen CHF 160.00», gleiche
// Texte wie in der Monatsansicht. Bewusst ohne Link (würde eingetippte Werte
// verwerfen) und ohne Minus-Hinweis (steht in der Monatsansicht). Der Stand
// zählt das gespeicherte Ist, nicht das gerade eingetippte.
function topfZeile(zeile, topfId) {
  if (!zeile.topf) return '';
  return `\n        <p class="hilfe" id="${topfId}">${teile(topfTexte(zeile.topf.zusammenfassung))}</p>`;
}

function feldZeile(zeile, eingabe, fehler) {
  const id = zeile.posten.id;
  const feldId = escapeHtml(istFeldId(id));
  const hilfeId = escapeHtml(`hilfe-ist-${id}`);
  const topfId = escapeHtml(`hilfe-topf-${id}`);
  const fehlerId = escapeHtml(`fehler-ist-${id}`);
  const meldung = fehler[id];
  const beschrieben = [meldung ? fehlerId : null, hilfeId, zeile.topf ? topfId : null]
    .filter(Boolean)
    .join(' ');
  const invalid = meldung ? ' aria-invalid="true"' : '';
  // Die Fehlermeldung steht vor der Topf-Zeile, damit sie nah beim Feld bleibt.
  const meldungHtml = meldung
    ? `\n        <p class="feld-fehler" id="${fehlerId}">${escapeHtml(meldung)}</p>`
    : '';
  return `      <div class="ist-zeile">
        <div class="ist-kopf">
          <label class="ist-name" for="${feldId}">${escapeHtml(zeile.posten.name)}<span class="nur-vorlesen">, ausgegeben in CHF</span></label>
          <span class="feld-betrag-rahmen">
            <span class="feld-waehrung" aria-hidden="true">CHF</span>
            <input type="text" id="${feldId}" name="${escapeHtml(istFeldname(id))}" inputmode="decimal" autocomplete="off" value="${escapeHtml(feldWert(zeile, eingabe))}"${invalid} aria-describedby="${beschrieben}">
          </span>
        </div>
        <p class="hilfe" id="${hilfeId}">${geplantText(zeile)}</p>${meldungHtml}${topfZeile(zeile, topfId)}
      </div>`;
}

// monat:      'JJJJ-MM' (schon geprüft)
// uebersicht: Ergebnis von monatsUebersicht (src/monatsansicht.js)
// eingabe:    { postenId: 'Text' } nach einem Fehler, sonst leer
// fehler:     { postenId: 'Meldung' }
function seiteIstEintragen({ monat, uebersicht, eingabe = {}, fehler = {} }) {
  const { zeilen } = uebersicht;
  const hatFehler = Object.keys(fehler).length > 0;
  const rahmen = {
    titel: 'Ausgaben eintragen',
    nebeninfo: monatAnzeigen(monat),
    aktiv: 'uebersicht',
    fehler: hatFehler,
  };

  if (zeilen.length === 0) {
    return seite({
      ...rahmen,
      inhalt: `    <p class="nebentext">In diesem Monat gibt es keine Budgetposten.</p>
    <a class="knopf knopf-haupt" href="/budgetposten/neu"><span class="knopf-plus" aria-hidden="true">+</span>Neuer Budgetposten</a>`,
    });
  }

  const felder = zeilen.map((z) => feldZeile(z, eingabe, fehler)).join('\n');
  const inhalt = `${fehlerbox(zeilen, fehler)}    <p class="nebentext">Was habt ihr ausgegeben? Ein leeres Feld heisst: noch nichts eingetragen.</p>
    <form class="ist-formular" method="post" action="${istAdresse(monat)}" novalidate>
${felder}
      <div class="speichern-leiste">
        <button class="knopf knopf-haupt" type="submit">Speichern</button>
      </div>
      <a class="link-zurueck" href="/monat/${monat}">Abbrechen</a>
    </form>`;
  return seite({ ...rahmen, inhalt });
}

module.exports = { seiteIstEintragen, istAdresse, istFeldId };
