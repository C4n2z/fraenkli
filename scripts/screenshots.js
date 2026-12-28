// `npm run screenshots` (Spec 003): fotografiert jede Ansicht von Fränkli in
// vier Grössen und legt die Bilder in den Ordner screenshots/.
//
// Ablauf:
// 1. Fränkli hier im Skript starten: frischer Speicher mit erfundenen
//    Testdaten, festes Datum (10. Dezember 2026), zufälliger freier Port nur
//    auf 127.0.0.1. Kein `npm start`, kein Port 3000.
// 2. Den Ordner screenshots/ leeren.
// 3. Das installierte Microsoft Edge starten (channel 'msedge'), unsichtbar
//    und mit einem frischen, leeren Profil. Playwright lädt dafür keinen
//    eigenen Browser herunter.
// 4. Jede Anfrage, die nicht an dieses Fränkli geht, wird abgebrochen.
// 5. Für jede Grösse und Ansicht ein Bild der ganzen Seite.
// 6. Liste der Dateien ausgeben. Bei einem Fehler endet der Befehl mit Code 1.
//
// Die Bilder zeigen die Schrift und Darstellung von Edge unter Windows
// (Segoe UI), nicht die eines iPhones.

const fs = require('node:fs');
const path = require('node:path');
const { erstelleApp } = require('../src/app');
const { erstelleSpeicher } = require('../src/repository/speicher');
const { HEUTE, testdatenEinfuellen } = require('./screenshot-teile/testdaten');
const { GROESSEN, ANSICHTEN, dateiname } = require('./screenshot-teile/ansichten');

const ORDNER = path.join(__dirname, '..', 'screenshots');
const HOST = '127.0.0.1';
const MAX_TABS = 20;

// Löscht den Ordner mit allem darin und legt ihn leer neu an.
// Zur Sicherheit nur einen Ordner namens «screenshots».
function ordnerLeeren(ordner) {
  if (path.basename(ordner) !== 'screenshots') {
    throw new Error(`Ordner ${ordner} heisst nicht «screenshots», wird nicht geleert`);
  }
  fs.rmSync(ordner, { recursive: true, force: true });
  fs.mkdirSync(ordner, { recursive: true });
}

// Nur Anfragen an das Fränkli dieses Skripts sind erlaubt.
function istErlaubteAdresse(adresse, port) {
  let url;
  try {
    url = new URL(adresse);
  } catch {
    return false;
  }
  return url.protocol === 'http:' && url.hostname === HOST && url.port === String(port);
}

async function starteFraenkli() {
  const speicher = erstelleSpeicher();
  await testdatenEinfuellen(speicher);
  const app = erstelleApp({ speicher, jetzt: () => HEUTE });
  return new Promise((resolve, reject) => {
    const server = app.listen(0, HOST, () => resolve(server));
    server.on('error', reject);
  });
}

async function fokusSetzen(page, fokus) {
  if (fokus === 'erstes-feld') {
    await page.locator('input').first().focus();
  } else if (fokus === 'erstes-haekchen') {
    await page.locator('input[type="checkbox"]').first().focus();
  } else if (fokus === 'fehlerfeld') {
    await page.locator('[aria-invalid="true"]').first().focus();
  } else if (fokus === 'postenzeile') {
    // Mit der echten Tab-Taste, damit :focus-visible greift wie bei einer
    // Person mit Tastatur.
    for (let i = 0; i < MAX_TABS; i++) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.matches('.posten-link') ?? false)) {
        return;
      }
    }
    throw new Error(`Nach ${MAX_TABS} Tabs keine Postenzeile im Fokus`);
  } else if (fokus === 'aufgeklappt') {
    // Wie eine Person, die auf die erste zugeklappte Zeile tippt
    // (details/summary, Spec 008).
    await page.locator('summary').first().click();
  } else if (fokus !== undefined) {
    throw new Error(`Unbekannter Fokus «${fokus}»`);
  }
}

// Füllt ein Feld aus wie eine Person: Textfeld tippen, in einer Auswahl
// (select) den Eintrag wählen, bei Radioknöpfen den mit diesem Wert anklicken,
// bei Häkchen genau die aus der Liste wert setzen (alle anderen weg).
async function feldAusfuellen(page, feld, wert) {
  const felder = page.locator(`[name="${feld}"]`);
  const art = await felder.first().evaluate((el) => (el.tagName === 'SELECT' ? 'select' : el.type));
  if (art === 'checkbox') {
    for (const el of await felder.all()) {
      if (wert.includes(await el.getAttribute('value'))) await el.check();
      else await el.uncheck();
    }
  } else if (art === 'radio') {
    await page.locator(`[name="${feld}"][value="${wert}"]`).check();
  } else if (art === 'select') {
    await felder.selectOption(wert);
  } else {
    await felder.fill(wert);
  }
}

// Der Knopf, der das Formular abschickt: mit ansicht.knopf der Knopf mit
// name="aktion" und diesem value (zum Beispiel «Wie geplant übernehmen»),
// sonst «Speichern» in der Speichern-Leiste, wo es eine gibt, sonst der
// erste Knopf. Nie der unsichtbare Standard-Knopf (src/views/ist.js).
async function knopfFinden(page, ansicht) {
  if (ansicht.knopf) return page.locator(`form button[name="aktion"][value="${ansicht.knopf}"]`);
  const leiste = page.locator('form .speichern-leiste button[type="submit"]');
  if ((await leiste.count()) > 0) return leiste.first();
  return page.locator('form button[type="submit"]').first();
}

// Öffnet eine Ansicht, schickt bei Bedarf das Formular ab und setzt den Fokus.
async function ansichtVorbereiten(page, baseUrl, ansicht) {
  let antwort = await page.goto(baseUrl + ansicht.pfad);
  if (ansicht.formular) {
    for (const [feld, wert] of Object.entries(ansicht.formular)) {
      await feldAusfuellen(page, feld, wert);
    }
    [antwort] = await Promise.all([
      page.waitForNavigation(),
      (await knopfFinden(page, ansicht)).click(),
    ]);
  }
  const status = antwort ? antwort.status() : null;
  if (status !== ansicht.status) {
    throw new Error(`${ansicht.name}: Status ${status}, erwartet ${ansicht.status}`);
  }
  await fokusSetzen(page, ansicht.fokus);
}

// Macht das Fenster so hoch wie die ganze Seite. Sonst bleiben die feste
// Navigation und die Leiste «Speichern» beim ganzseitigen Bild auf Höhe des
// ursprünglichen Fensters stehen, mitten in der Seite, und verdecken dort
// Inhalt, den sie in Wirklichkeit nie verdecken. Die Breite bleibt gleich;
// das CSS hat keine Regeln, die von der Höhe abhängen.
async function hoeheAnSeiteAnpassen(page, groesse) {
  const hoehe = await page.evaluate(() => document.documentElement.scrollHeight);
  if (hoehe > groesse.hoehe) {
    await page.setViewportSize({ width: groesse.breite, height: hoehe });
  }
}

async function main() {
  // Erst hier laden: Die Tests brauchen so weder Playwright noch Edge.
  const { chromium } = require('@playwright/test');

  const server = await starteFraenkli();
  const { port } = server.address();
  const baseUrl = `http://${HOST}:${port}`;
  let browser;
  const dateien = [];
  try {
    ordnerLeeren(ORDNER);
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    for (const groesse of GROESSEN) {
      const context = await browser.newContext({
        viewport: { width: groesse.breite, height: groesse.hoehe },
        deviceScaleFactor: 1,
        locale: 'de-CH',
        serviceWorkers: 'block',
      });
      await context.route('**/*', (route) =>
        istErlaubteAdresse(route.request().url(), port) ? route.continue() : route.abort(),
      );
      for (const ansicht of ANSICHTEN) {
        const page = await context.newPage();
        page.setDefaultTimeout(10000);
        await ansichtVorbereiten(page, baseUrl, ansicht);
        await hoeheAnSeiteAnpassen(page, groesse);
        const datei = dateiname(ansicht, groesse);
        await page.screenshot({
          path: path.join(ORDNER, datei),
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
        });
        dateien.push(datei);
        await page.close();
      }
      await context.close();
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`${dateien.length} Bilder in screenshots/:`);
  for (const datei of dateien) console.log(`  ${datei}`);
}

if (require.main === module) {
  main().catch((fehler) => {
    console.error(`Screenshots fehlgeschlagen: ${fehler.message}`);
    process.exitCode = 1;
  });
}

module.exports = { ordnerLeeren, istErlaubteAdresse };
