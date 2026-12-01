/* PRAE-PDF erstellen (Vorlage PRAE ab 2023, Stand 12/2022)
 * Gefüllte Felder werden fix eingetragen, leere Felder werden als ausfüllbare
 * PDF-Formularfelder angelegt. Koordinaten in PDF-Punkten (A4, Ursprung unten links).
 */
(function (root) {
  'use strict';

  const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
    'August', 'September', 'Oktober', 'November', 'Dezember'];

  // Textfelder: [x, y, Breite, Höhe]
  const FELD = {
    name: [150, 760, 410, 20],
    svnr: [150, 737, 56, 20],
    geburtsdatum: [269, 737, 85, 20],
    svnr_ausland: [150, 713, 174, 20],
    adresse: [150, 689, 410, 20],
    monat: [121, 619, 85, 15],
    jahr: [254, 619, 41, 15],
    verwendungszweck: [388, 619, 173, 15],
    summe: [269, 533, 115, 16],
    in_worten: [121, 510, 440, 16],
    bar_datum: [150, 311, 115, 17],
    iban: [150, 288, 292, 17],
    bic: [150, 261, 159, 17],
    datum: [31, 214, 213, 17],
    verein: [150, 152, 174, 26],
  };

  // Ankreuzkästchen: linke untere Ecke des Kästchen-Symbols
  const KAESTCHEN = {
    sportler: [29.1, 661.2], trainer: [119.9, 661.2], lehrwart: [208.8, 661.2],
    uebungsleiter: [326.4, 661.2], masseur: [445.3, 661.2],
    sportarzt: [29.1, 644.0], zeugwart: [119.9, 644.0], schiedsrichter: [208.8, 644.0],
    rennleiter: [326.4, 644.0],
    nebenberuf_ja: [29.1, 407.6], nebenberuf_nein: [119.9, 407.6],
    einfachbezug_ja: [29.1, 352.5], einfachbezug_nein: [119.9, 352.5],
    zahlung_bar: [29.1, 319.2], zahlung_ueberweisung: [29.1, 292.0],
  };
  // Lage des sichtbaren Kästchens relativ zum Symbol
  const BOX = { dx: 0.9, dy: 3.6, s: 7.8 };   // ganzes Kästchen (für Formularfeld)
  const INNEN = { dx: 1.3, dy: 4.1, s: 5.9 }; // Innenfläche (für das Kreuz)

  const TAETIGKEITEN = ['sportler', 'trainer', 'lehrwart', 'uebungsleiter', 'masseur',
    'sportarzt', 'zeugwart', 'schiedsrichter', 'rennleiter'];

  // Betragsfeld eines Kalendertags
  function tagFeld(tag) {
    const zeile = Math.floor((tag - 1) / 10);
    const spalte = (tag - 1) % 10;
    const yUnten = [601.2, 584.7, 568.1, 551.5][zeile];
    return [134 + spalte * 44.44, yUnten + 1.5, 29, 13.5];
  }

  const EINER = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn',
    'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const ZEHNER = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  function unterTausend(n) {
    const h = Math.floor(n / 100), r = n % 100;
    let s = h ? EINER[h] + 'hundert' : '';
    if (r < 20) { if (r) s += EINER[r]; }
    else { const z = Math.floor(r / 10), e = r % 10; s += (e ? EINER[e] + 'und' : '') + ZEHNER[z]; }
    return s;
  }
  function ganzInWorten(n) {
    if (n === 0) return 'null';
    const t = Math.floor(n / 1000), r = n % 1000;
    let s = (t ? unterTausend(t) + 'tausend' : '') + unterTausend(r);
    if (s.endsWith('ein')) s += 's';
    return s;
  }
  function inWorten(betrag) {
    const euro = Math.floor(betrag + 1e-9);
    const cent = Math.round((betrag - euro) * 100);
    let s = ganzInWorten(euro);
    s = s[0].toUpperCase() + s.slice(1);
    if (cent) s += ' Euro ' + ganzInWorten(cent) + ' Cent';
    return s;
  }
  function euro(n) {
    return n.toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }
  function datumDE(d) {
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  }
  function leer(v) { return v === undefined || v === null || String(v).trim() === ''; }

  /**
   * daten = {
   *   jahr, monat (1–12),
   *   tage: { 3: 17, 10: 34, ... }   // Betrag je Kalendertag
   *   profil: { name, svnr, geburtsdatum, svnr_ausland, adresse, verwendungszweck,
   *             taetigkeiten: [...], nebenberuf: 'ja'|'nein'|null, einfachbezug: 'ja'|'nein'|null,
   *             zahlungsart: 'bar'|'ueberweisung'|null, iban, bic, verein }
   * }
   */
  async function erstellePraePdf(PDFLib, vorlageBytes, daten) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.load(vorlageBytes);
    const seite = doc.getPages()[0];
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const fett = await doc.embedFont(StandardFonts.HelveticaBold);
    const form = doc.getForm();
    const p = daten.profil || {};
    let feldNr = 0;

    function schreibe(text, [x, y, w, h], opt = {}) {
      let size = opt.size || 10;
      const f = opt.fett ? fett : font;
      while (size > 6 && f.widthOfTextAtSize(text, size) > w - 4) size -= 0.5;
      const tw = f.widthOfTextAtSize(text, size);
      const tx = opt.mitte ? x + (w - tw) / 2 : (opt.rechts ? x + w - tw - 2 : x + 2);
      seite.drawText(text, { x: tx, y: y + (h - size * 0.72) / 2, size, font: f, color: rgb(0, 0, 0) });
    }
    function textfeld(name, [x, y, w, h]) {
      const tf = form.createTextField(name + '_' + (++feldNr));
      tf.addToPage(seite, { x, y, width: w, height: h, borderWidth: 0, backgroundColor: rgb(0.91, 0.95, 1) });
      tf.setFontSize(h > 20 ? 10 : 0);
    }
    function feld(name, wert, opt) {
      if (leer(wert)) textfeld(name, FELD[name]);
      else schreibe(String(wert), FELD[name], opt);
    }
    function kreuz(name) {
      const [x, y] = KAESTCHEN[name];
      const bx = x + INNEN.dx, by = y + INNEN.dy, s = INNEN.s;
      const o = { thickness: 1.1, color: rgb(0, 0, 0) };
      seite.drawLine({ start: { x: bx, y: by }, end: { x: bx + s, y: by + s }, ...o });
      seite.drawLine({ start: { x: bx, y: by + s }, end: { x: bx + s, y: by }, ...o });
    }
    function kaestchenFeld(name) {
      const [x, y] = KAESTCHEN[name];
      const cb = form.createCheckBox(name + '_' + (++feldNr));
      cb.addToPage(seite, { x: x + BOX.dx, y: y + BOX.dy, width: BOX.s, height: BOX.s, borderWidth: 0.5,
        borderColor: rgb(0.3, 0.3, 0.3), backgroundColor: rgb(0.91, 0.95, 1) });
    }
    function auswahl(gruppe, optionen, wert) {
      if (leer(wert)) optionen.forEach((o) => kaestchenFeld(gruppe + '_' + o));
      else kreuz(gruppe + '_' + wert);
    }

    // Persönliche Angaben
    feld('name', p.name);
    feld('svnr', p.svnr);
    feld('geburtsdatum', p.geburtsdatum);
    feld('svnr_ausland', p.svnr_ausland);
    feld('adresse', p.adresse);

    // Tätigkeiten
    const t = (p.taetigkeiten || []).filter((x) => TAETIGKEITEN.includes(x));
    if (t.length) t.forEach(kreuz); else TAETIGKEITEN.forEach(kaestchenFeld);

    // Monat, Jahr, Verwendungszweck
    schreibe(MONATE[daten.monat - 1], FELD.monat, { mitte: true });
    schreibe(String(daten.jahr), FELD.jahr, { mitte: true });
    feld('verwendungszweck', p.verwendungszweck);

    // Einsatztage
    let summe = 0;
    Object.keys(daten.tage || {}).forEach((k) => {
      const tag = Number(k), betrag = Number(daten.tage[k]);
      if (!betrag) return;
      summe += betrag;
      schreibe(euro(betrag), tagFeld(tag), { size: 8, rechts: true });
    });
    summe = Math.round(summe * 100) / 100;
    schreibe(euro(summe), FELD.summe, { mitte: true, fett: true });
    schreibe(inWorten(summe), FELD.in_worten, { mitte: true });

    // Bestätigungen
    auswahl('nebenberuf', ['ja', 'nein'], p.nebenberuf);
    auswahl('einfachbezug', ['ja', 'nein'], p.einfachbezug);
    auswahl('zahlung', ['bar', 'ueberweisung'], p.zahlungsart);
    textfeld('bar_datum', FELD.bar_datum); // Datum der Barauszahlung ist nie bekannt
    feld('iban', p.iban);
    feld('bic', p.bic);

    // Datum = 1. des Folgemonats (wie im Skill „Karate prae“)
    schreibe(datumDE(new Date(daten.jahr, daten.monat, 1)), FELD.datum, { mitte: true });
    feld('verein', p.verein);

    form.updateFieldAppearances(font);
    return {
      bytes: await doc.save(),
      summe,
      dateiname: 'PRAE_' + daten.jahr + '_' + String(daten.monat).padStart(2, '0') + '_' +
        (leer(p.name) ? 'Trainer_in' : String(p.name).trim().replace(/[^\p{L}\p{N}]+/gu, '_')) + '.pdf',
    };
  }

  root.PraePdf = { erstellePraePdf, inWorten, MONATE, TAETIGKEITEN };
})(typeof window !== 'undefined' ? window : globalThis);
