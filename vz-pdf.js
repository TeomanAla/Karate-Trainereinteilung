/* Formular „Darstellung der Verwendungszwecke“ (Abrechnungsbeilage zur PRAE, Stand 04/2017)
 * Gefüllte Felder werden fix eingetragen, leere Felder werden als ausfüllbare
 * PDF-Formularfelder angelegt. Mehr als 21 Einträge → weitere Seiten.
 * Koordinaten in PDF-Punkten (A4, Ursprung unten links).
 */
(function (root) {
  'use strict';

  const MONATE = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli',
    'August', 'September', 'Oktober', 'November', 'Dezember'];
  const H = 841.89;
  const box = (x0, x1, top, bottom) => [x0, H - bottom, x1 - x0, bottom - top]; // [x, y, w, h]

  // Kopf
  const KOPF = {
    verein: box(248.4, 536.7, 94.2, 116.6),
    name: box(248.4, 536.7, 116.6, 143.9),
    geburtsdatum: box(248.4, 536.7, 143.9, 166.3),
    monat: box(248.4, 536.7, 166.3, 188.6),
    datum: box(72.5, 248.4, 711, 731.5),
  };
  // Tabellenzeilen (21 pro Seite)
  const ZEILEN = [215.2, 237.6, 259.9, 282.3, 304.7, 327.0, 349.4, 371.8, 394.1, 416.5, 438.9,
    461.2, 483.6, 505.9, 528.3, 550.7, 573.0, 595.4, 617.8, 640.1, 662.5, 684.9];
  const SPALTEN = [72.5, 160.4, 248.4, 536.7];
  const PRO_SEITE = ZEILEN.length - 1;
  const zelle = (z, sp) => box(SPALTEN[sp], SPALTEN[sp + 1], ZEILEN[z], ZEILEN[z + 1]);

  function leer(v) { return v === undefined || v === null || String(v).trim() === ''; }
  function euro(n) {
    return Number(n).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }
  function datumDE(d) {
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  }

  /**
   * daten = {
   *   jahr, monat (1–12),
   *   eintraege: [{ datum: 'YYYY-MM-DD', betrag: 17, zweck: 'Training' | 'Text' | '' }, ...]  (sortiert)
   *   profil: { name, geburtsdatum, verein }
   * }
   */
  async function erstelleVzPdf(PDFLib, vorlageBytes, daten) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const vorlage = await PDFDocument.load(vorlageBytes);
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const form = doc.getForm();
    const p = daten.profil || {};
    const eintraege = daten.eintraege || [];
    const seiten = Math.max(1, Math.ceil(eintraege.length / PRO_SEITE));
    let feldNr = 0;
    const datum = datumDE(new Date(daten.jahr, daten.monat, 1)); // 1. des Folgemonats (wie PRAE)

    for (let n = 0; n < seiten; n++) {
      const [seite] = await doc.copyPages(vorlage, [0]);
      doc.addPage(seite);

      const schreibe = (text, [x, y, w, h], opt = {}) => {
        let size = opt.size || 10;
        while (size > 6 && font.widthOfTextAtSize(text, size) > w - 6) size -= 0.5;
        const tw = font.widthOfTextAtSize(text, size);
        const tx = opt.mitte ? x + (w - tw) / 2 : (opt.rechts ? x + w - tw - 4 : x + 4);
        seite.drawText(text, { x: tx, y: y + (h - size * 0.72) / 2, size, font, color: rgb(0, 0, 0) });
      };
      const textfeld = (name, [x, y, w, h]) => {
        const tf = form.createTextField(name + '_' + (++feldNr));
        tf.addToPage(seite, { x: x + 1, y: y + 1, width: w - 2, height: h - 2, borderWidth: 0, backgroundColor: rgb(0.91, 0.95, 1) });
        tf.setFontSize(10);
      };
      const feld = (name, wert, opt) => {
        if (leer(wert)) textfeld(name, KOPF[name]);
        else schreibe(String(wert), KOPF[name], opt);
      };

      feld('verein', p.verein);
      feld('name', p.name);
      feld('geburtsdatum', p.geburtsdatum);
      schreibe(MONATE[daten.monat - 1] + ' ' + daten.jahr + (seiten > 1 ? `   (Seite ${n + 1} von ${seiten})` : ''), KOPF.monat);
      schreibe(datum, KOPF.datum, { mitte: true });

      const teil = eintraege.slice(n * PRO_SEITE, (n + 1) * PRO_SEITE);
      for (let z = 0; z < PRO_SEITE; z++) {
        const e = teil[z];
        if (!e) {
          // freie Zeilen bleiben ausfüllbar
          textfeld('tag', zelle(z, 0)); textfeld('betrag', zelle(z, 1)); textfeld('zweck', zelle(z, 2));
          continue;
        }
        const [j, m, t] = e.datum.split('-');
        schreibe(`${t}.${m}.${j}`, zelle(z, 0), { mitte: true });
        if (leer(e.betrag)) textfeld('betrag', zelle(z, 1)); else schreibe(euro(e.betrag), zelle(z, 1), { rechts: true });
        if (leer(e.zweck)) textfeld('zweck', zelle(z, 2)); else schreibe(String(e.zweck), zelle(z, 2));
      }
    }

    form.updateFieldAppearances(font);
    const summe = Math.round(eintraege.reduce((a, e) => a + (Number(e.betrag) || 0), 0) * 100) / 100;
    return {
      bytes: await doc.save(),
      summe,
      seiten,
      dateiname: 'Verwendungszwecke_' + daten.jahr + '_' + String(daten.monat).padStart(2, '0') + '_' +
        (leer(daten.dateiname || p.name) ? 'Trainer_in' : String(daten.dateiname || p.name).trim().replace(/[^\p{L}\p{N}]+/gu, '_')) + '.pdf',
    };
  }

  root.VzPdf = { erstelleVzPdf };
})(typeof window !== 'undefined' ? window : globalThis);
