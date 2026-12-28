// Feste, erfundene Testdaten für `npm run screenshots` (Spec 003).
//
// Die Bilder zeigen nur diese Daten. Sie sind so gewählt, dass auf den
// Bildern möglichst viele Fälle zu sehen sind:
// - überschritten (Lebensmittel), ohne Ist (Streaming), teilweise
//   (Mobilität), genau aufgebraucht (Miete)
// - jährlich und im Dezember fällig, mit fünfstelligem Betrag (Ferien)
// - jährlich und im Dezember nicht fällig (Versicherung, nur in der Liste)
// - geplante Änderung «ab April 2027» (Miete)
// - Spec 004: je ein Posten pro Rhythmus mit «monatlich ansparen»
//   (Strom alle 3 Monate, Zahnarzt alle 6 Monate, Rechtsschutz jährlich),
//   dazu Rechtsschutz mit geplantem Wechsel auf monatlich ab April 2027
// - langer Name mit einem langen Wort ohne Leerzeichen (Haftpflicht…)
// - Spec 005: Alex und Sam zahlen aufs gemeinsame Konto ein, Sam mit
//   geplanter Änderung ab April 2027; Lebensmittel bekommt ab Februar 2027
//   den Rest (geplanter Wechsel in der Postenliste)
// - Spec 005, Monatsansicht: Februar 2027 mit Rest; Dezember 2025 mit
//   Restposten, aber ohne Beiträge (Lebensmittel bekam dort schon den Rest,
//   die Beiträge beginnen erst im Januar 2026); Dezember 2027 mit
//   Fehlbetrag (Ferien ohne Ansparen sind fällig) und insgesamt
//   überschritten
// - Spec 006, Töpfe: je einer pro Art. Rechtsschutz (Rechnung mit
//   Anlauf-Lücke), Strom (Rechnung, Auszahlung im November ohne Ist im
//   November: Minus-Hinweis), Notgroschen (Reserve mit Entnahme und
//   Ausgleich, also offener Schuld), Neues Velo (Sparziel)
// - Spec 006, Monatsansicht: Strom mit Auszahlung im Februar 2027 (dort
//   fällig: «Rechnung Februar 2027 bezahlt»); Rechtsschutz im März 2027
//   fällig ohne Auszahlung (Block «Diesen Monat fällig»)
// - Spec 007: Miete, Streaming, Notgroschen, Neues Velo, Rechtsschutz und
//   Strom haben einen festen Betrag jeden Monat (Daueraufträge); Mobilität,
//   Haftpflicht und Zahnarzt nicht. Die Postenliste zeigt beide Fälle.
// - Spec 008: Topf «Auto» mit vier Teil-Posten wie im Beispiel der Spec
//   (Autoversicherung, Vignette, Autosteuer, Reparaturen, alle fest), ab
//   Dezember 2026. Die Vignette 2027 ist schon im Dezember bezahlt.
// Die Summe «Übrig» im Dezember 2026 bleibt trotzdem positiv, damit die
// Monatsansicht den normalen Kopf zeigt.
//
// Alle Soll-Stände beginnen im Januar 2026, nur Lebensmittel schon im
// Oktober 2025. Darum hat September 2025 keine Posten («Monat ohne Posten»).

// Das feste «Heute» der App für die Bilder.
const HEUTE = new Date('2026-12-10T12:00:00Z');
const MONAT = '2026-12';
const MONAT_OHNE_POSTEN = '2025-09';
const MONAT_REST = '2027-02';
const MONAT_REST_OHNE_BEITRAEGE = '2025-12';
const MONAT_FEHLBETRAG = '2027-12';
const MONAT_TOPF_FAELLIG = '2027-03';
// Spec 007: noch kein Ist eingetragen, für «Wie geplant übernehmen».
const MONAT_VORSCHLAG = '2027-01';

const CHF = (rappen) => ({ rappen, waehrung: 'CHF' });

// Feste IDs in der Form, die auch die App vergibt (UUID).
const ID = {
  ferien: '00000000-0000-4000-8000-000000000001',
  haftpflicht: '00000000-0000-4000-8000-000000000002',
  lebensmittel: '00000000-0000-4000-8000-000000000003',
  miete: '00000000-0000-4000-8000-000000000004',
  mobilitaet: '00000000-0000-4000-8000-000000000005',
  streaming: '00000000-0000-4000-8000-000000000006',
  versicherung: '00000000-0000-4000-8000-000000000007',
  rechtsschutz: '00000000-0000-4000-8000-000000000008',
  strom: '00000000-0000-4000-8000-000000000009',
  zahnarzt: '00000000-0000-4000-8000-000000000010',
  alex: '00000000-0000-4000-8000-000000000011',
  sam: '00000000-0000-4000-8000-000000000012',
  notgroschen: '00000000-0000-4000-8000-000000000013',
  velo: '00000000-0000-4000-8000-000000000014',
  topfRechtsschutz: '00000000-0000-4000-8000-000000000021',
  topfStrom: '00000000-0000-4000-8000-000000000022',
  topfNotgroschen: '00000000-0000-4000-8000-000000000023',
  topfVelo: '00000000-0000-4000-8000-000000000024',
  topfZahnarzt: '00000000-0000-4000-8000-000000000025',
  entnahme: '00000000-0000-4000-8000-000000000031',
  ausgleich: '00000000-0000-4000-8000-000000000032',
  auszahlung: '00000000-0000-4000-8000-000000000033',
  auszahlungFebruar: '00000000-0000-4000-8000-000000000034',
  entnahmeVelo: '00000000-0000-4000-8000-000000000035',
  entnahmeVerein: '00000000-0000-4000-8000-000000000036',
  rueckzahlungVelo: '00000000-0000-4000-8000-000000000037',
  autoversicherung: '00000000-0000-4000-8000-000000000041',
  vignette: '00000000-0000-4000-8000-000000000042',
  autosteuer: '00000000-0000-4000-8000-000000000043',
  reparaturen: '00000000-0000-4000-8000-000000000044',
  topfAuto: '00000000-0000-4000-8000-000000000045',
  auszahlungVignette: '00000000-0000-4000-8000-000000000046',
  handyGeraet: '00000000-0000-4000-8000-000000000051',
  handyTarif: '00000000-0000-4000-8000-000000000052',
  topfHandy: '00000000-0000-4000-8000-000000000053',
};

// Ein Soll-Stand (Spec 004). Ohne Angaben: monatlich ab Januar 2026.
function stand(rappen, felder = {}) {
  return {
    abMonat: '2026-01',
    betrag: CHF(rappen),
    zyklus: 'monatlich',
    faelligkeitsmonat: null,
    ansparen: null,
    ...felder,
  };
}

// Ein Soll-Stand «Bekommt den Rest» (Spec 005): ohne Betrag.
function restStand(abMonat) {
  return { abMonat, betrag: null, zyklus: 'monatlich', faelligkeitsmonat: null, ansparen: null, rest: true };
}

// Jährlich ohne Ansparen: erscheint nur im Fälligkeitsmonat.
const jaehrlich = (faelligkeitsmonat) => ({ zyklus: 'jaehrlich', faelligkeitsmonat, ansparen: false });

// Mit «monatlich ansparen»: erscheint jeden Monat mit dem Monatsanteil.
const ansparen = (zyklus, faelligkeitsmonat) => ({ zyklus, faelligkeitsmonat, ansparen: true });

// «Fester Betrag jeden Monat» (Spec 007).
const FEST = { fest: true };

function posten(id, name, sollStaende) {
  return { id, name, sollStaende };
}

const POSTEN = [
  posten(ID.autosteuer, 'Autosteuer', [stand(36000, { ...ansparen('jaehrlich', 6), ...FEST })]),
  posten(ID.autoversicherung, 'Autoversicherung', [stand(120000, { ...ansparen('jaehrlich', 3), ...FEST })]),
  posten(ID.ferien, 'Ferien', [stand(1250000, jaehrlich(12))]),
  posten(ID.haftpflicht, 'Haftpflichtversicherungsprämie Familie und Hausrat', [stand(41230)]),
  posten(ID.lebensmittel, 'Lebensmittel', [
    restStand('2025-10'),
    stand(80000),
    restStand(MONAT_REST),
  ]),
  posten(ID.handyGeraet, 'Handy-Gerät', [stand(4000, FEST)]),
  posten(ID.handyTarif, 'Handy-Tarif mit Ausland und Datenpaket', [stand(3900, FEST)]),
  posten(ID.miete, 'Miete', [stand(185000, FEST), stand(192000, { abMonat: '2027-04', ...FEST })]),
  posten(ID.mobilitaet, 'Mobilität', [stand(15000)]),
  posten(ID.velo, 'Neues Velo', [stand(15000, FEST)]),
  posten(ID.notgroschen, 'Notgroschen', [stand(10000, FEST)]),
  posten(ID.reparaturen, 'Reparaturen', [stand(5000, FEST)]),
  posten(ID.rechtsschutz, 'Rechtsschutz', [
    stand(24000, { ...ansparen('jaehrlich', 3), ...FEST }),
    stand(2000, { abMonat: '2027-04', ...FEST }),
  ]),
  posten(ID.strom, 'Strom', [stand(25500, { ...ansparen('quartal', 2), ...FEST })]),
  posten(ID.streaming, 'Streaming', [stand(3500, FEST)]),
  posten(ID.versicherung, 'Versicherung', [stand(120000, jaehrlich(3))]),
  posten(ID.vignette, 'Vignette', [stand(4000, { ...ansparen('jaehrlich', 1), ...FEST })]),
  posten(ID.zahnarzt, 'Zahnarzt', [stand(30000, ansparen('halbjahr', 6))]),
];

// Ist-Beträge im Dezember 2026. Streaming hat absichtlich keines.
const IST = [
  [ID.ferien, 987000],
  [ID.haftpflicht, 41230],
  [ID.lebensmittel, 84520],
  [ID.miete, 185000],
  [ID.mobilitaet, 9860],
  [ID.velo, 15000],
  [ID.notgroschen, 10000],
  [ID.rechtsschutz, 2000],
  [ID.strom, 8500],
  [ID.zahnarzt, 5000],
  [ID.handyTarif, 3900],
];

// Ist-Beträge im Dezember 2027 (Fehlbetrag). Zusammen mehr als die Summe
// Soll, damit der Kopf zugleich «überschritten» zeigt. Lebensmittel hat dort
// ein Soll von CHF 0.00 und ist mit CHF 600.00 überschritten (Kriterium 5).
const IST_FEHLBETRAG = [
  [ID.ferien, 1400000],
  [ID.miete, 192000],
  [ID.lebensmittel, 60000],
];

// Personen mit Beiträgen (Spec 005). Gemeinsamer Beitrag im Dezember 2026:
// CHF 5'000.00.
const beitrag = (abMonat, rappen) => ({ abMonat, betrag: CHF(rappen) });
const PERSONEN = [
  { id: ID.alex, name: 'Alex', beitragsStaende: [beitrag('2026-01', 280000)] },
  {
    id: ID.sam,
    name: 'Sam',
    beitragsStaende: [beitrag('2026-01', 220000), beitrag('2027-04', 200000)],
  },
];

// Töpfe (Spec 006). Stand Ende Dezember 2026:
// - Rechtsschutz CHF 20.00; bis März 2027 fehlen CHF 160.00
// - Strom CHF -50.00 (Ende November CHF -135.00: Minus-Hinweis); startet
//   im Oktober 2025, damit der Verlauf «Ältere Monate zeigen ›» hat (Spec
//   006b, Teil 5b)
// - Notgroschen CHF 860.00, Schuld CHF 240.00 bei drei Schuldnern
//   (Spec 006b, Teil 2c): Gemeinsames Konto CHF 150.00, Neues Velo
//   CHF 50.00 (CHF 80.00 ausgeliehen, CHF 30.00 zurückgezahlt) und
//   «Vereinskasse Turnverein (Sonstiges)» CHF 40.00
// - Neues Velo CHF 520.00 von CHF 2'000.00 (26 %; CHF 30.00 an Notgroschen
//   zurückgezahlt), Schuld CHF 100.00 schon beim Start, Schuldner «Privat
//   Alex» (Spec 006b)
// - Zahnarzt startet erst im Februar 2027 (kein Stand, kein Verlauf)
// - Handy CHF 40.00 (Reserve): Handy-Gerät bis Februar 2027, danach
//   Handy-Tarif (Spec 008, Teil 5b)
// - Auto (Spec 008) CHF 460.00: Start CHF 400.00, Ist Dezember CHF 100.00
//   von CHF 183.34, Vignette CHF 40.00 bezahlt; bis März 2027 fehlen
//   CHF 189.98 für Autoversicherung
// Jeder Topf gehört ab seinem Start zu einem Posten (Spec 008). Das Ist
// wird vorher beim Posten eingetragen; topfSpeichern übernimmt es zum Topf.
function topf(id, name, postenIds, felder) {
  const ids = Array.isArray(postenIds) ? postenIds : [postenIds];
  const zugehoerigkeiten = ids.map((postenId) => ({ postenId, abMonat: felder.startMonat, bisMonat: null }));
  return { id, name, zugehoerigkeiten, startschuld: CHF(0), startschuldner: null, startschuldText: '', zielbetrag: null, ...felder };
}
const TOEPFE = [
  topf(ID.topfAuto, 'Auto', [ID.autoversicherung, ID.vignette, ID.autosteuer, ID.reparaturen], {
    startMonat: MONAT,
    startbetrag: CHF(40000),
  }),
  topf(ID.topfRechtsschutz, 'Rechtsschutz', ID.rechtsschutz, { startMonat: MONAT, startbetrag: CHF(0) }),
  topf(ID.topfStrom, 'Strom', ID.strom, { startMonat: '2025-10', startbetrag: CHF(12000) }),
  topf(ID.topfNotgroschen, 'Notgroschen', ID.notgroschen, {
    startMonat: '2026-11',
    startbetrag: CHF(100000),
  }),
  topf(ID.topfVelo, 'Neues Velo', ID.velo, {
    startMonat: '2026-06',
    startbetrag: CHF(40000),
    zielbetrag: CHF(200000),
    startschuld: CHF(10000),
    startschuldner: { art: 'person', id: ID.alex, text: '' },
    startschuldText: 'Brille',
  }),
  topf(ID.topfZahnarzt, 'Zahnarzt', ID.zahnarzt, { startMonat: '2027-02', startbetrag: CHF(5000) }),
  // Spec 008, Teil 5b: Das Gerät gehört bis Februar 2027 dazu, der Tarif
  // ist ab März 2027 geplant (Formular «Posten hinzufügen oder
  // herausnehmen» und Sperre «Monat ohne Posten» beim Löschen).
  topf(ID.topfHandy, 'Handy', ID.handyGeraet, {
    startMonat: '2026-11',
    startbetrag: CHF(0),
    zugehoerigkeiten: [
      { postenId: ID.handyGeraet, abMonat: '2026-11', bisMonat: '2027-02' },
      { postenId: ID.handyTarif, abMonat: '2027-03', bisMonat: null },
    ],
  }),
];
// Entnahmen und Ausgleiche haben einen Schuldner (Spec 006b), ohne Angabe
// das gemeinsame Konto.
const KONTO = { art: 'konto', id: null, text: '' };
const VELO = { art: 'topf', id: ID.topfVelo, text: '' };
const VEREIN = { art: 'sonstiges', id: null, text: 'Vereinskasse Turnverein' };
// postenId: welche Rechnung (Spec 008), nur bei einer Auszahlung eines
// Topfs mit mehreren Posten; sonst setzt der Speicher sie selbst.
const bewegung = (id, topfId, monat, art, rappen, text, schuldner = KONTO, postenId = null) => ({
  id,
  topfId,
  monat,
  art,
  betrag: CHF(rappen),
  text,
  schuldner: art === 'auszahlung' ? null : { ...schuldner },
  ...(postenId ? { postenId } : {}),
});
const BEWEGUNGEN = [
  bewegung(ID.auszahlung, ID.topfStrom, '2026-11', 'auszahlung', 25500, 'Rechnung November'),
  bewegung(ID.entnahme, ID.topfNotgroschen, '2026-11', 'entnahme', 20000, 'Waschmaschine repariert'),
  bewegung(ID.entnahmeVelo, ID.topfNotgroschen, '2026-11', 'entnahme', 8000, 'Velo-Schloss', VELO),
  bewegung(ID.entnahmeVerein, ID.topfNotgroschen, '2026-11', 'entnahme', 4000, 'Vorschuss Ausflug', VEREIN),
  bewegung(ID.ausgleich, ID.topfNotgroschen, MONAT, 'ausgleich', 5000, ''),
  // Neues Velo zahlt an Notgroschen zurück: senkt den Stand von Neues Velo.
  bewegung(ID.rueckzahlungVelo, ID.topfNotgroschen, MONAT, 'ausgleich', 3000, '', VELO),
  bewegung(ID.auszahlungVignette, ID.topfAuto, MONAT, 'auszahlung', 4000, 'Vignette 2027', null, ID.vignette),
  bewegung(ID.auszahlungFebruar, ID.topfStrom, MONAT_REST, 'auszahlung', 25500, 'Rechnung Februar'),
];

// Füllt einen frischen Speicher (siehe src/repository/speicher.js).
async function testdatenEinfuellen(speicher) {
  for (const p of POSTEN) await speicher.postenSpeichern(p);
  for (const [postenId, rappen] of IST) await speicher.istSetzen(postenId, MONAT, CHF(rappen));
  for (const [postenId, rappen] of IST_FEHLBETRAG) {
    await speicher.istSetzen(postenId, MONAT_FEHLBETRAG, CHF(rappen));
  }
  for (const p of PERSONEN) await speicher.personSpeichern(p);
  for (const t of TOEPFE) await speicher.topfSpeichern(t);
  // Auto hat mehrere Posten: sein Ist gehört direkt dem Topf (Spec 008).
  await speicher.topfIstSetzen(ID.topfAuto, MONAT, CHF(10000));
  await speicher.topfIstSetzen(ID.topfHandy, MONAT, CHF(4000));
  for (const b of BEWEGUNGEN) await speicher.bewegungSpeichern(b);
}

module.exports = {
  HEUTE,
  MONAT,
  MONAT_OHNE_POSTEN,
  MONAT_REST,
  MONAT_REST_OHNE_BEITRAEGE,
  MONAT_FEHLBETRAG,
  MONAT_TOPF_FAELLIG,
  MONAT_VORSCHLAG,
  ID,
  POSTEN,
  PERSONEN,
  TOEPFE,
  testdatenEinfuellen,
};
