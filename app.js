/* Karate Einteilung – PWA (Supabase + GitHub Pages)
   Derselbe Code läuft auch für Schwester-Apps (z. B. AyDiosMio): deren Eigenheiten stehen in app-config.js (window.APP_CONFIG). */
'use strict';

// App-Einstellungen (Standard = Karate)
const APP = Object.assign({
  gruppe: 'karate', schema: 'public', name: 'Karate Einteilung', kurz: 'Karate', logo: '🥋',
  prae: true,                                                   // PRAE, Trainerklassen, Verwendungszwecke
  rollen: ['trainer', 'planer', 'admin', 'beobachter', 'abrechnung'],
  fnMail: 'wochenmail', fnKalender: 'kalender', fnReset: 'reset-pin',
  logoBild: 'icons/icon-192.png',                              // App-Icon (Anmeldeseiten)
  abZeit: false,                                                // false: Häkchen „kann bis 17:00 kommen“; true: Trainer:in trägt „kann erst ab …“ selbst ein (Spalte availability.ab_zeit)
  version: '0.6.1',
}, window.APP_CONFIG || {});
// Beispieltexte in Eingabefeldern (je App in app-config.js unter platzhalter überschreibbar)
APP.platzhalter = Object.assign({
  notiz: 'z. B. Gürtelprüfung, Pratzen mitnehmen …',
  ort: 'Name des Ortes, z. B. Turnsaal Volksschule',
  gruppe: 'Name der Gruppe',
  abwesenheit: 'z. B. Urlaub',
}, (window.APP_CONFIG || {}).platzhalter || {});
const PH = APP.platzhalter;

// Versionsnummer 0.X.Y – neue Funktion: X + 1 (Y auf 0); Fehlerkorrektur oder Anpassung: Y + 1
const VERSION = APP.version;
const NUR_PRAE = APP.prae ? '' : 'hidden';   // in HTML: Teile nur mit PRAE anzeigen

const CFG = window.KARATE_CONFIG || window.APP_KONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
  db: { schema: APP.schema },
});

// ------------------------------------------------------------------ Zustand
const S = {
  me: null,            // eigenes Profil (profiles)
  profile: [],         // alle Profile
  zeitraum: { modus: 'woche', anker: new Date() },
  offen: new Set(),    // aufgeklappte Termine
  zu: new Set(),       // eingeklappte Termine in „Einteilung planen“
  klassen: [],         // Trainerklassen
};

const ROLLEN = [
  ['trainer', 'Trainer:in'], ['planer', 'Planer:in'], ['admin', 'Admin'], ['beobachter', 'Beobachter:in'],
  ['abrechnung', 'Abrechnung'],
].filter(([r]) => APP.rollen.includes(r));
const ROLLENNAME = Object.fromEntries(ROLLEN);
const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const WT_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAETIGKEITEN = [
  ['sportler', 'Sportler:in'], ['trainer', 'Trainer:in'], ['lehrwart', 'Lehrwart:in / Instruktor:in'],
  ['uebungsleiter', 'Übungsleiter:in'], ['masseur', 'Masseur:in'], ['sportarzt', 'Sportarzt / Sportärztin'],
  ['zeugwart', 'Zeugwart:in'], ['schiedsrichter', 'Schieds- / Kampfrichter:in'], ['rennleiter', 'Rennleiter:in'],
];
const STATUSNAME = { ja: 'Kann', vielleicht: 'Vielleicht', nein: 'Kann nicht' };
// Trainerklassen kommen aus der Datenbank (S.klassen)
const klasse = (id) => S.klassen.find((k) => k.id === id);
const klasseOptionen = (gew) => S.klassen.map((k) => `<option value="${k.id}" ${gew === k.id ? 'selected' : ''}>${esc(k.name)}</option>`).join('');
async function ladeKlassen() {
  if (!APP.prae) { S.klassen = []; return; }
  S.klassen = await q(sb.from('trainerklassen').select('*').order('sortierung').order('id'));
}

// ------------------------------------------------------------------ Hilfen
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = () => $('#main');

// Strich-Symbole (lucide, 24er-Raster) statt Emojis; funktionieren auch ohne CSS, .ico in styles.css verfeinert Größe und Farbe
const ICONS = {
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  notiz: '<path d="M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z"/><path d="M15 3v4a2 2 0 0 0 2 2h4"/>',
  schloss: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  kalender: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  pokal: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  warnung: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
};
const ico = (n) => `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-.2em" aria-hidden="true">${ICONS[n] || ''}</svg>`;

function toast(text, ms = 2800) {
  const t = $('#toast'); t.textContent = text; t.classList.add('zeigen');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('zeigen'), ms);
}
function fehler(e) { console.error(e); toast('Fehler: ' + (e?.message || e), 5000); }
async function q(promise) {
  const { data, error } = await promise;
  if (error) throw error;
  return data;
}

function iso(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function vonIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function heute() { return iso(new Date()); }
function plusTage(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function datumText(s, mitWt = true) {
  if (!s) return 'ohne Datum';
  const d = vonIso(s);
  return (mitWt ? WT_KURZ[d.getDay()] + ', ' : '') + String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
}
const zeit = (t) => (t ? t.slice(0, 5) : '');
const euro = (n) => Number(n || 0).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
// PRAE einer Veranstaltung: leer oder 0 € = keine PRAE (kommt nicht in PRAE und Verwendungszwecke)
const hatPrae = (v) => v !== null && v !== undefined && v !== '' && Number(v) > 0;
const praeText = (v) => (hatPrae(v) ? euro(v) : 'ohne PRAE');
const praeWert = (feld) => (feld.value.trim() === '' ? null : Number(feld.value));
function terminText(s) { return `${datumText(s.date)} · ${zeit(s.start_time)}–${zeit(s.end_time)}`; }
const gruppenText = (s) => esc(s.group_names.join(', ') || 'ohne Gruppe');
const ABGESAGT_CHIP = ' <span class="chip nein">abgesagt</span>';
// Uhrzeit einer Veranstaltung („10:00–12:00“, „10:00“ oder leer)
const evZeit = (ev) => (ev.start_time ? zeit(ev.start_time) + (ev.end_time ? '–' + zeit(ev.end_time) : '') : '');
// Vormonat als Wert für <input type="month">
const vormonat = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const umschalten = (set, key) => (set.has(key) ? set.delete(key) : set.add(key));

const hat = (r) => !!S.me && S.me.roles.includes(r);
const hatRolle = () => !!S.me && S.me.roles.length > 0;
const istTrainer = () => hat('trainer');
const darfPlanen = () => hat('planer') || hat('admin');
const istAdmin = () => hat('admin');
const istBeob = () => hat('beobachter');
const istAbrechnung = () => hat('abrechnung');
// Sperrfristen (Admin-Reiter „Sperrfristen“)
const FRIST_STANDARD = { verfuegbarkeit: 0, abwesenheit: 14, kurzfristig: 2, mail_minuten: 5, fix_monate: 6, veranstaltung: 0 };
const frist = (n) => { const v = S.einst?.['frist_' + n]; return v === undefined || v === null ? FRIST_STANDARD[n] : Number(v); };
const kurzText = () => (frist('kurzfristig') === 0 ? 'am selben Tag' : frist('kurzfristig') === 1 ? 'heute oder morgen' : frist('kurzfristig') === 2 ? 'heute bis übermorgen' : `in den nächsten ${frist('kurzfristig')} Tagen`);
const stundenOptionen = (wert) => Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${Number(wert) === h ? 'selected' : ''}>${String(h).padStart(2, '0')}:00 Uhr</option>`).join('');
const tagOptionen = (wert) => WOCHENTAGE.map((w, i) => `<option value="${i + 1}" ${Number(wert) === i + 1 ? 'selected' : ''}>${w}</option>`).join('');
// Popup-Arten (Profil → Popups)
const POPUP_ARTEN = [
  ['einteilung', 'Neue Einteilungen', 'du wurdest seit deinem letzten Besuch eingeteilt', () => istTrainer()],
  ['absage', 'Absagen', 'ein Training oder eine Veranstaltung, für die du eingeteilt bzw. angemeldet warst, wurde abgesagt', () => true],
  ['austragung', 'Austragungen', 'jemand wurde wegen Abwesenheit ausgetragen (für Planer:innen)', () => darfPlanen()],
  ['fixe_absagen', 'Fixe Absagen bestätigen', 'Erinnerung, wenn deine fixen Absagen bestätigt werden müssen', () => istTrainer()],
  ['registrierung', 'Neue Registrierungen', `neue Personen in der App (für Admins)`, () => istAdmin()],
  ['teonet', 'TeoNet-Nachrichten', 'z. B. Zugangsanfragen (für Admins und Superadmins)', () => true],
  ['info', 'Sonstige Hinweise', 'weitere Nachrichten der App', () => true],
];
const popupAn = (art) => { const p = S.me?.popups || {}; if (p.aus) return false; return p[art] !== false; };
// Abrechnung: Schalter „Veranstaltungen bearbeiten“ (gilt für Veranstaltungen und Archiv)
const veranstaltungsSchalter = (id) => `<label class="schalter"><input type="checkbox" id="${id}" ${S.me.events_override ? 'checked' : ''}>
  <span><b>Veranstaltungen bearbeiten</b> – zukünftige und vergangene Veranstaltungen ändern</span></label>`;
function bindeVeranstaltungsSchalter(id, neuLaden) {
  const el = document.getElementById(id);
  if (!el) return;
  el.onchange = async () => {
    try { await q(sb.rpc('setze_ueberschreiben', { art: 'veranstaltungen', wert: el.checked })); S.me.events_override = el.checked; neuLaden(); }
    catch (e) { el.checked = !el.checked; fehler(e); }
  };
}
const sichtAlles = () => hat('planer') || hat('admin') || hat('beobachter');

function nurAnsicht() { toast('Nur Ansicht – als Beobachter:in kannst du hier nichts ändern.'); }
const name = (id) => (S.profile.find((p) => p.id === id) || {}).username || '(gelöscht)';
// nur aktive Trainer:innen (inaktive erscheinen nur im Archiv und in der Rollenverwaltung)
const trainerListe = () => S.profile.filter((p) => p.aktiv !== false && p.roles.includes('trainer')).sort((a, b) => a.username.localeCompare(b.username, 'de'));
const VEREIN = CFG.VEREIN || 'Goju Kan Karateverein Brunn am Gebirge';

// ------------------------------------------------------------------ Popup-Fenster
function zeigeModal(titel, inhalt, binden) {
  return new Promise((fertig) => {
    const hg = document.createElement('div');
    hg.className = 'modal-hg';
    hg.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(titel)}">
      <div class="modal-kopf"><h2>${esc(titel)}</h2><button class="icon-btn" data-zu aria-label="Schließen">${ico('x')}</button></div>
      <div class="modal-inhalt">${inhalt}</div></div>`;
    document.body.appendChild(hg);
    const zu = (wert) => { hg.remove(); fertig(wert); };
    $('[data-zu]', hg).onclick = () => zu();
    hg.addEventListener('click', (e) => { if (e.target === hg) zu(); });
    if (binden) binden($('.modal-inhalt', hg), zu);
  });
}
// Popup mit Text und OK-Knopf
const hinweisModal = (titel, inhalt) => zeigeModal(titel, inhalt + '<p><button data-ok>OK</button></p>',
  (el, zu) => { $('[data-ok]', el).onclick = () => zu(); });

// ------------------------------------------------------------------ Fixe Absagen
const SECHS_MONATE_ZURUECK = () => { const d = new Date(); d.setMonth(d.getMonth() - 6); return iso(d); };
const fixGueltig = (f) => f.bestaetigt_am > SECHS_MONATE_ZURUECK();
const fixGueltigBis = (f) => { const d = vonIso(f.bestaetigt_am); d.setMonth(d.getMonth() + 6); return iso(d); };
const isoWt = (datum) => ((vonIso(datum).getDay() + 6) % 7) + 1;   // 1 = Montag
const fixAbsage = (fix, userId, s) => fix.some((f) => f.user_id === userId && f.weekday === isoWt(s.date)
  && zeit(f.start_time) === zeit(s.start_time) && fixGueltig(f));
async function ladeFix(nurIch) {
  let r = sb.from('fixe_absagen').select('*');
  if (nurIch) r = r.eq('user_id', S.me.id);
  return q(r);
}
// Grund, warum jemand nicht verfügbar ist (oder '')
const sperre = (abw, fix, userId, s) => (abwesend(abw, userId, s.date) ? 'abwesend' : (fixAbsage(fix, userId, s) ? 'fixe Absage' : ''));

// Auswahl der Trainingszeiten für fixe Absagen
async function ladeSlots() {
  const tr = await q(sb.from('trainings').select('weekday, start_time, orte(name), training_groups(groups(name))').order('weekday').order('start_time'));
  const slots = new Map();
  tr.forEach((t) => {
    const key = t.weekday + '|' + zeit(t.start_time);
    const info = [t.orte?.name, ...t.training_groups.map((g) => g.groups?.name)].filter(Boolean);
    const alt = slots.get(key);
    slots.set(key, { weekday: t.weekday, start_time: zeit(t.start_time), info: [...new Set([...(alt ? alt.info : []), ...info])] });
  });
  return [...slots.values()];
}
const slotText = (f) => `jeden ${WOCHENTAGE[f.weekday - 1]} um ${zeit(f.start_time)} Uhr`;

// Editor für fixe Absagen (Seite und Popup)
async function fixEditor(container, mitBestaetigen, nachAenderung) {
  const darf = istTrainer();
  const [liste, slots] = await Promise.all([ladeFix(true), ladeSlots()]);
  const frei = slots.filter((sl) => !liste.some((f) => f.weekday === sl.weekday && zeit(f.start_time) === sl.start_time));
  container.innerHTML = `
    ${liste.length ? liste.sort((a, b) => a.weekday - b.weekday || a.start_time.localeCompare(b.start_time)).map((f) => `<div class="zeile fix-zeile">
      <span class="wachsen"><b>${esc(slotText(f))}</b><br><span class="klein">${fixGueltig(f)
        ? 'gültig bis ' + esc(datumText(fixGueltigBis(f), false)) : '<span class="fehler">abgelaufen – bitte bestätigen</span>'}</span></span>
      <button class="zweit klein-btn" data-fixdel="${f.id}">Entfernen</button></div>`).join('') : '<p class="leer">Keine fixen Absagen eingetragen.</p>'}
    <div class="zeile" style="margin-top:.75rem"><select data-fixneu style="flex:1"><option value="">– Trainingszeit auswählen –</option>
      ${frei.map((sl) => `<option value="${sl.weekday}|${sl.start_time}">${esc(WOCHENTAGE[sl.weekday - 1])} ${esc(sl.start_time)} Uhr${sl.info.length ? ' (' + esc(sl.info.join(', ')) + ')' : ''}</option>`).join('')}</select>
      <button class="klein-btn" data-fixplus>Hinzufügen</button></div>
    ${mitBestaetigen && liste.length ? '<p style="margin-top:1rem"><button data-fixok>Alle fixen Absagen bestätigen</button></p>' : ''}`;
  const neu = () => fixEditor(container, mitBestaetigen, nachAenderung);
  $$('[data-fixdel]', container).forEach((b) => b.onclick = async () => {
    if (!darf) return nurAnsicht();
    try { await q(sb.from('fixe_absagen').delete().eq('id', b.dataset.fixdel)); await neu(); if (nachAenderung) nachAenderung(); } catch (e) { fehler(e); }
  });
  $('[data-fixplus]', container).onclick = async () => {
    const v = $('[data-fixneu]', container).value;
    if (!v) return toast('Bitte eine Trainingszeit auswählen.');
    if (!darf) return nurAnsicht();
    const [wt, z] = v.split('|');
    try { await q(sb.from('fixe_absagen').insert({ user_id: S.me.id, weekday: Number(wt), start_time: z })); await neu(); if (nachAenderung) nachAenderung(); } catch (e) { fehler(e); }
  };
  const ok = $('[data-fixok]', container);
  if (ok) ok.onclick = async () => {
    if (!darf) return nurAnsicht();
    try { await q(sb.rpc('bestaetige_fixe_absagen')); toast('Fixe Absagen bestätigt – gültig für 6 Monate'); await neu(); if (nachAenderung) nachAenderung('bestaetigt'); } catch (e) { fehler(e); }
  };
}

// ------------------------------------------------------------------ Zeitraum-Auswahl (Woche / Monat)
function zeitraumGrenzen() {
  const a = new Date(S.zeitraum.anker);
  if (S.zeitraum.modus === 'monat') {
    return [new Date(a.getFullYear(), a.getMonth(), 1), new Date(a.getFullYear(), a.getMonth() + 1, 0)];
  }
  const tag = (a.getDay() + 6) % 7; // Montag = 0
  const von = plusTage(a, -tag);
  return [von, plusTage(von, 6)];
}
function zeitraumLabel() {
  const [v, b] = zeitraumGrenzen();
  if (S.zeitraum.modus === 'monat') return v.toLocaleDateString('de-AT', { month: 'long', year: 'numeric' });
  return `${datumText(iso(v), false)} – ${datumText(iso(b), false)}`;
}
function zeitraumHtml() {
  return `<div class="navi">
    <select id="zrModus" aria-label="Ansicht">
      <option value="woche" ${S.zeitraum.modus === 'woche' ? 'selected' : ''}>Woche</option>
      <option value="monat" ${S.zeitraum.modus === 'monat' ? 'selected' : ''}>Monat</option>
    </select>
    <button class="zweit" id="zrZurueck" aria-label="Zurück">‹</button>
    <span class="label">${esc(zeitraumLabel())}</span>
    <button class="zweit" id="zrVor" aria-label="Weiter">›</button>
    <input type="date" id="zrDatum" value="${iso(S.zeitraum.anker)}" aria-label="Woche/Monat wählen">
    <button class="zweit" id="zrHeute">Heute</button>
  </div>`;
}
function zeitraumBinden(neuLaden) {
  const schieben = (r) => {
    const a = new Date(S.zeitraum.anker);
    if (S.zeitraum.modus === 'monat') { a.setDate(1); a.setMonth(a.getMonth() + r); } else a.setDate(a.getDate() + 7 * r);
    S.zeitraum.anker = a; neuLaden();
  };
  $('#zrModus').onchange = (e) => { S.zeitraum.modus = e.target.value; neuLaden(); };
  $('#zrZurueck').onclick = () => schieben(-1);
  $('#zrVor').onclick = () => schieben(1);
  $('#zrHeute').onclick = () => { S.zeitraum.anker = new Date(); neuLaden(); };
  $('#zrDatum').onchange = (e) => { if (e.target.value) { S.zeitraum.anker = vonIso(e.target.value); neuLaden(); } };
}

// ------------------------------------------------------------------ Daten laden
async function ladeProfile() {
  S.profile = await q(sb.from('profiles').select('id, username, roles, planner_override, archive_override, events_override, trainerklasse, aktiv, zuletzt_gesehen, created_at, popups').order('username'));
  S.me = S.profile.find((p) => p.id === S.me?.id) || S.me;
}
async function ladeTermine(archiviert, mitVerfuegbarkeit) {
  const [v, b] = zeitraumGrenzen();
  const felder = '*, assignments(user_id, klasse, betrag, gruppe, created_at)' + (mitVerfuegbarkeit ? `, availability(user_id, status, ${APP.abZeit ? 'ab_zeit' : 'bis_17'})` : '');
  return q(sb.from('sessions').select(felder).eq('archived', archiviert)
    .gte('date', iso(v)).lte('date', iso(b)).order('date').order('start_time'));
}
async function ladeAbwesenheiten(nurIch) {
  const [v, b] = zeitraumGrenzen();
  let r = sb.from('absences').select('*').lte('date_from', iso(b)).gte('date_to', iso(v));
  if (nurIch) r = r.eq('user_id', S.me.id);
  return q(r);
}
const abwesend = (abw, userId, datum) => abw.some((a) => a.user_id === userId && a.date_from <= datum && datum <= a.date_to);

// ------------------------------------------------------------------ Navigation
const SEITEN = [
  { id: 'start', titel: 'Start', gruppe: 'Allgemein', sicht: () => hatRolle(), render: seiteStart },
  { id: 'einteilung', titel: 'Einteilung', gruppe: 'Allgemein', sicht: () => hatRolle(), render: seiteEinteilung },
  { id: 'veranstaltungen', titel: 'Veranstaltungen', gruppe: 'Allgemein', sicht: () => hatRolle(), render: seiteVeranstaltungen },
  { id: 'verfuegbarkeit', titel: 'Meine Verfügbarkeit', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteVerfuegbarkeit },
  { id: 'abwesenheiten', titel: 'Abwesenheiten & Absagen', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteAbwesenheiten },
  { id: 'uebersicht', titel: 'Meine Übersicht', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteUebersicht },
  { id: 'prae', titel: 'PRAE-Dokument erstellen', gruppe: 'Trainer:in', sicht: () => APP.prae && (istTrainer() || istBeob()), render: seitePrae },
  { id: 'planen', titel: 'Einteilung planen', gruppe: 'Planung', sicht: () => sichtAlles(), render: seitePlanen },
  { id: 'planung', titel: 'Verfügbarkeitsübersicht', gruppe: 'Planung', sicht: () => sichtAlles(), render: seitePlanung },
  { id: 'nachricht', titel: 'Nachricht senden', gruppe: 'Planung', sicht: () => sichtAlles(), render: seiteNachricht },
  { id: 'archiv', titel: 'Archiv', gruppe: 'Planung', sicht: () => sichtAlles() || istAbrechnung(), render: seiteArchiv },
  { id: 'abrechnung', titel: 'PRAE & Verwendungszwecke', gruppe: 'Abrechnung', sicht: () => APP.prae && (istAbrechnung()), render: seiteAbrechnung },
  { id: 'benutzer', titel: 'Benutzer:innen & Rollen', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteBenutzer },
  { id: 'gruppen', titel: 'Gruppen', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteGruppen },
  { id: 'trainings', titel: 'Trainings', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteTrainings },
  { id: 'orte', titel: 'Trainingsorte', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteOrte },
  { id: 'trainerklassen', titel: 'Trainerklassen & PRAE', gruppe: 'Admin', sicht: () => APP.prae && (istAdmin() || istBeob()), render: seiteKlassen },
  { id: 'sperrfristen', titel: 'Sperrfristen', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteSperrfristen },
  { id: 'konto', titel: 'TeoNet-Konto', gruppe: 'Konto', sicht: () => true, render: () => TeoNet.kontoSeite() },
  { id: 'profil', titel: 'Profil', gruppe: 'Konto', sicht: () => true, render: seiteProfil },
];

// eingeklappte Menügruppen (im Browser gemerkt)
function navZu() { try { return JSON.parse(localStorage.getItem('navZu') || '[]'); } catch { return []; } }
function zeichneNav(aktiv) {
  const nav = $('#nav');
  const zu = navZu();
  let html = '', gruppe = '';
  SEITEN.filter((s) => s.sicht()).forEach((s) => {
    if (s.gruppe !== gruppe) {
      if (gruppe) html += '</div>';
      gruppe = s.gruppe;
      const offen = !zu.includes(gruppe);
      html += `<button type="button" class="gruppe" data-gruppe="${esc(gruppe)}" aria-expanded="${offen}">
        <span>${esc(gruppe)}</span><span class="pfeil">${ico('chevron')}</span></button>
        <div class="gruppe-inhalt" ${offen ? '' : 'hidden'}>`;
    }
    html += `<a href="#${s.id}" class="${s.id === aktiv ? 'aktiv' : ''}">${esc(s.titel)}</a>`;
  });
  if (gruppe) html += '</div>';
  html += `<a href="anleitung.html" target="_blank" rel="noopener" class="nav-hell">Anleitung</a>`;
  html += `<button id="abmelden" class="nav-hell">Abmelden</button>`;
  html += `<div class="version">Version ${VERSION} · <a href="changelog.html" target="_blank" rel="noopener">Änderungen</a></div>`;
  nav.innerHTML = html;
  $('#abmelden').onclick = async () => { await sb.auth.signOut(); location.hash = ''; start(); };
  $$('button.gruppe', nav).forEach((b) => b.onclick = () => {
    const offen = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(offen));
    b.nextElementSibling.hidden = !offen;
    const g = b.dataset.gruppe;
    const liste = navZu().filter((x) => x !== g);
    if (!offen) liste.push(g);
    try { localStorage.setItem('navZu', JSON.stringify(liste)); } catch (e) { /* egal */ }
  });
  $$('a', nav).forEach((a) => a.addEventListener('click', () => nav.classList.remove('offen')));
}

function zeigeWer() {
  $('#wer').textContent = S.me.username + (S.me.roles.length ? ' · ' + S.me.roles.map((r) => ROLLENNAME[r]).join(', ') : '');
}
async function route() {
  if (!S.me) return;
  let id = location.hash.slice(1);
  const erlaubt = SEITEN.filter((s) => s.sicht());
  let seite = erlaubt.find((s) => s.id === id) || erlaubt[0];
  zeichneNav(seite.id);
  zeigeWer();
  try { await seite.render(); } catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; console.error(e); }
}

// ------------------------------------------------------------------ Anmeldung / Registrierung (TeoNet)
const INAKTIV_TEXT = `Du bist in der App „${APP.name}“ inaktiv geschaltet. Bitte wende dich an eine:n Admin.`;
TeoNet.init({
  sb, gruppe: APP.gruppe, appName: APP.name, logo: APP.logo, logoBild: APP.logoBild, main,
  // Pflichtdaten der App
  pflichtHtml: async (vorschlag) => {
    try { await ladeKlassen(); } catch (e) { fehler(e); }
    return `<label for="pfName">Name in der Einteilung</label>
      <input id="pfName" maxlength="30" value="${esc(vorschlag || '')}" required placeholder="so sehen dich die anderen">
      ${APP.prae ? `<label for="pfKlasse">Trainerklasse</label>
      <select id="pfKlasse" required><option value="">– bitte auswählen –</option>${klasseOptionen()}</select>
      ${S.klassen.length ? '' : '<p class="fehler klein">Es sind noch keine Trainerklassen angelegt.</p>'}` : ''}`;
  },
  pflichtLesen: () => {
    const anzeigename = $('#pfName').value.trim();
    if (anzeigename.length < 2) throw new Error('Bitte einen Namen für die Einteilung angeben (mindestens 2 Zeichen).');
    if (!APP.prae) return { anzeigename };
    const trainerklasse = $('#pfKlasse').value;
    if (!trainerklasse) throw new Error('Bitte deine Trainerklasse auswählen.');
    return { anzeigename, trainerklasse };
  },
  nachAnmeldung: () => start(),
});
const seiteAnmeldung = (modus, meldung) => TeoNet.anmeldeSeite(modus, meldung);

// ------------------------------------------------------------------ Einteilung (Übersicht für alle)
// „kann bis 17:00 kommen“ bzw. „kann erst ab …“ (APP.abZeit) als Zusatz in Klammern
const bis17 = (s, uid) => {
  const a = (s.availability || []).find((x) => x.user_id === uid && x.status !== 'nein');
  if (!a) return '';
  if (APP.abZeit) return a.ab_zeit ? ` (ab ${zeit(a.ab_zeit)})` : '';
  return a.bis_17 ? ' (bis 17:00)' : '';
};
function trainerChips(s) {
  if (!s.assignments.length) return '<span class="leer">noch niemand</span>';
  return s.assignments.slice().sort((a, b) => name(a.user_id).localeCompare(name(b.user_id), 'de'))
    .map((a) => `<span class="chip ${a.user_id === S.me.id ? 'ich-orange' : ''}">${esc(name(a.user_id) + bis17(s, a.user_id))}${a.gruppe ? ' · ' + esc(a.gruppe) : ''}</span>`).join('');
}
async function seiteEinteilung() {
  main().innerHTML = '<h1>Einteilung</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const termine = await ladeTermine(false, true);
  let html = '<h1>Einteilung</h1>' + zeitraumHtml();
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  else {
    html += `<div class="tabelle-scroll"><table class="einteilung"><thead><tr><th>Datum</th><th>Tag</th><th>Uhrzeit</th><th>Trainer:innen</th><th>Ort</th><th>Gruppen</th></tr></thead><tbody>
      ${termine.map((s) => {
        const d = vonIso(s.date);
        return `<tr class="${s.abgesagt ? 'abgesagt' : ''} ${s.assignments.some((a) => a.user_id === S.me.id) ? 'meins' : ''}">
          <td>${esc(datumText(s.date, false))}</td><td>${WOCHENTAGE[(d.getDay() + 6) % 7]}</td>
          <td>${zeit(s.start_time)}–${zeit(s.end_time)}</td>
          <td class="trainer-spalte">${s.abgesagt ? '<span class="chip nein">abgesagt</span> ' : ''}${trainerChips(s)}
            ${s.notiz ? `<div class="notiz">${ico('notiz')}<span>${esc(s.notiz)}</span></div>` : ''}</td>
          <td>${esc(s.location)}</td><td>${esc(s.group_names.join(', ') || '–')}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
  main().innerHTML = html;
  zeitraumBinden(seiteEinteilung);
}

// ------------------------------------------------------------------ Einteilung planen (Planer:in)
function meldungenKategorien(s, abw, fix) {
  const kat = { ja: [], vielleicht: [], nein: [], keine: [] };
  trainerListe().forEach((p) => {
    const grund = sperre(abw, fix, p.id, s);
    const st = grund ? 'nein' : (s.availability.find((a) => a.user_id === p.id) || {}).status;
    kat[st || 'keine'].push({ id: p.id, grund });
  });
  return kat;
}
function zeigeMeldungen(s, abw, fix) {
  const kat = meldungenKategorien(s, abw, fix);
  const block = (titel, cls, l) => `<h3 class="meld-titel">${titel} (${l.length})</h3><div>${l.length
    ? l.map((x) => `<span class="chip ${cls}">${esc(name(x.id) + bis17(s, x.id))}${x.grund ? ' · ' + esc(x.grund) : ''}</span>`).join('') : '<span class="leer">niemand</span>'}</div>`;
  zeigeModal(`Meldungen · ${terminText(s)}`, `<p class="klein">${esc(s.location)} · ${gruppenText(s)}</p>
    ${block('Kann', 'ja', kat.ja)}${block('Kann vielleicht', 'vielleicht', kat.vielleicht)}${block('Kann nicht', 'nein', kat.nein)}${block('Noch nicht gemeldet', '', kat.keine)}`);
}

async function seitePlanen() {
  const edit = darfPlanen();
  main().innerHTML = '<h1>Einteilung planen</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const termine = await ladeTermine(false, true);
  const [abw, fix] = await Promise.all([ladeAbwesenheiten(false), ladeFix(false)]);
  const ueber = S.me.planner_override;

  let html = `<h1>Einteilung planen</h1>
    <label class="schalter"><input type="checkbox" id="ueber" ${ueber ? 'checked' : ''}>
      <span><b>Überschreiben</b> – alle Trainer:innen in der Auswahl anzeigen (nicht nur Zusagen)</span></label>
    <p><button id="einzelNeu">+ Einzelnes Training anlegen</button></p><div id="einzelForm"></div>`;
  html += zeitraumHtml();
  if (termine.length) html += `<div class="zeile" style="margin-bottom:.75rem">
    <button class="zweit klein-btn" id="alleAuf">Alle Trainings ausklappen</button>
    <button class="zweit klein-btn" id="alleZu">Alle Trainings einklappen</button></div>`;
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const ein = s.assignments.map((a) => a.user_id);
    const offen = !S.zu.has(s.id);   // Standard: ausgeklappt
    const zusagen = s.availability.filter((a) => a.status === 'ja' && !sperre(abw, fix, a.user_id, s)).length;
    html += `<div class="karte termin ${s.abgesagt ? 'abgesagt' : ''}" data-id="${s.id}">
      <div class="zeile"><div class="wachsen">
        <div class="datum">${esc(terminText(s))}${s.training_id ? '' : ' <span class="chip">einzeln</span>'}${s.abgesagt ? ABGESAGT_CHIP : ''}</div>
        <div class="klein">${esc(s.location)} · ${gruppenText(s)}</div>
        ${offen ? '' : `<div class="eingeklappt-namen">${trainerChips(s)}</div>`}
        ${s.notiz ? `<div class="notiz">${ico('notiz')}<span>${esc(s.notiz)}</span></div>` : ''}</div>
        <span class="chip ja">${zusagen} kann</span>
        <span class="chip ${ein.includes(S.me.id) ? 'ich' : ''}">${ein.length} eingeteilt</span>
        <button class="zweit klein-btn" data-meldungen>Meldungen</button></div>`;
    if (offen) {
      const mehrereGruppen = s.group_names.length >= 2;
      html += '<div class="details">';
      html += ein.length ? s.assignments.map((a) => `<div class="zeile"><span class="wachsen">${esc(name(a.user_id) + bis17(s, a.user_id))}${a.user_id === S.me.id ? ' (du)' : ''}</span>
          ${mehrereGruppen ? `<select data-gruppe="${a.user_id}" style="width:auto" aria-label="Gruppe">
            <option value="">alle Gruppen</option>${s.group_names.map((g) => `<option ${a.gruppe === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>` : ''}
          <button class="zweit klein-btn" data-raus="${a.user_id}">Austragen</button></div>`).join('')
        : '<p class="leer">Noch niemand eingeteilt.</p>';
      const zusagenSet = new Set(s.availability.filter((a) => a.status === 'ja').map((a) => a.user_id));
      const kandidaten = trainerListe().filter((p) => !ein.includes(p.id) &&
        (ueber || (zusagenSet.has(p.id) && !sperre(abw, fix, p.id, s))));
      html += s.abgesagt ? '<p class="klein">Abgesagt – hier kann niemand eingeteilt werden.</p>' : '';
      html += `<label ${s.abgesagt ? 'hidden' : ''}>Trainer:in eintragen</label><select data-rein ${s.abgesagt ? 'hidden' : ''}>
        <option value="">${kandidaten.length ? '– auswählen –' : (ueber ? 'keine weiteren Trainer:innen' : 'keine Zusagen')}</option>
        ${kandidaten.map((p) => `<option value="${p.id}">${esc(p.username + bis17(s, p.id))}${zusagenSet.has(p.id) ? ' ✓' : ''}${sperre(abw, fix, p.id, s) ? ' (' + sperre(abw, fix, p.id, s) + ')' : ''}</option>`).join('')}</select>
        <label for="notiz-${s.id}">Notiz zum Training</label>
        <textarea id="notiz-${s.id}" data-notiz rows="2" placeholder="${esc(PH.notiz)}">${esc(s.notiz || '')}</textarea>
        <div class="zeile" style="margin-top:.5rem">
          <button class="klein-btn" data-notizok>Notiz speichern</button>
          <label class="check" style="margin:0 0 0 auto"><input type="checkbox" data-abgesagt ${s.abgesagt ? 'checked' : ''}>Training abgesagt</label>
          <button class="zweit klein-btn" data-loeschen>Training löschen</button></div>`;
      html += '</div>';
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seitePlanen);
  if ($('#alleAuf')) {
    $('#alleAuf').onclick = () => { termine.forEach((x) => S.zu.delete(x.id)); seitePlanen(); };
    $('#alleZu').onclick = () => { termine.forEach((x) => S.zu.add(x.id)); seitePlanen(); };
  }

  const ue = $('#ueber');
  ue.onchange = async () => {
    if (!edit) { ue.checked = !ue.checked; return nurAnsicht(); }
    try { await q(sb.rpc('setze_ueberschreiben', { art: 'planer', wert: ue.checked })); S.me.planner_override = ue.checked; seitePlanen(); } catch (e) { fehler(e); }
  };
  $('#einzelNeu').onclick = async () => {
    const [orte, gruppen] = await Promise.all([q(sb.from('orte').select('*').order('name')), q(sb.from('groups').select('*').order('name'))]);
    $('#einzelForm').innerHTML = `<div class="karte"><form id="fEinzel"><h2 style="margin-top:0">Einzelnes Training anlegen</h2>
      <p class="klein">Für ein zusätzliches Training, das nicht jede Woche stattfindet.</p>
      <div class="raster">
        <div><label for="ezDatum">Datum</label><input id="ezDatum" type="date" required value="${heute()}"></div>
        <div><label for="ezVon">Uhrzeit von</label><input id="ezVon" type="time" required></div>
        <div><label for="ezBis">Uhrzeit bis</label><input id="ezBis" type="time" required></div>
      </div>
      <label for="ezOrt">Ort</label><select id="ezOrt" required><option value="">– Ort auswählen –</option>
        ${orte.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select>
      <label>Gruppe(n)</label>
      <div>${gruppen.map((g) => `<label class="check"><input type="checkbox" name="ezGr" value="${g.id}">${esc(g.name)}</label>`).join('') || '<span class="leer">keine Gruppen angelegt</span>'}</div>
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="ezAbbr">Abbrechen</button></p></form></div>`;
    $('#ezAbbr').onclick = () => { $('#einzelForm').innerHTML = ''; };
    $('#fEinzel').onsubmit = async (e) => {
      e.preventDefault();
      if (!edit) return nurAnsicht();
      const datum = $('#ezDatum').value;
      try {
        const id = await q(sb.rpc('termin_anlegen', { p_date: datum, p_start: $('#ezVon').value, p_end: $('#ezBis').value,
          p_ort: $('#ezOrt').value, p_groups: $$('input[name=ezGr]:checked').map((x) => x.value) }));
        toast('Training angelegt'); S.zeitraum.anker = vonIso(datum); S.zu.delete(id); seitePlanen();
      } catch (err) { fehler(err); }
    };
  };
  $$('.termin').forEach((k) => {
    const id = k.dataset.id;
    const s = termine.find((x) => x.id === id);
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details') || e.target.closest('[data-meldungen]')) return;
      umschalten(S.zu, id);
      seitePlanen();
    });
    $('[data-meldungen]', k).onclick = () => zeigeMeldungen(s, abw, fix);
    const sel = $('[data-rein]', k);
    if (sel) sel.onchange = async () => {
      if (!sel.value) return;
      if (!edit) { sel.value = ''; return nurAnsicht(); }
      try { await q(sb.from('assignments').insert({ session_id: id, user_id: sel.value })); seitePlanen(); } catch (e) { fehler(e); }
    };
    $$('[data-gruppe]', k).forEach((g) => g.onchange = async () => {
      if (!edit) { seitePlanen(); return nurAnsicht(); }
      try { await q(sb.rpc('einteilung_gruppe', { p_session: id, p_user: g.dataset.gruppe, p_gruppe: g.value || null })); toast('Gruppe gespeichert'); } catch (e) { fehler(e); }
    });
    $$('[data-raus]', k).forEach((b) => b.onclick = async () => {
      if (!edit) return nurAnsicht();
      try {
        const weg = await q(sb.from('assignments').delete().eq('session_id', id).eq('user_id', b.dataset.raus).select('user_id'));
        if (!weg.length) toast('Austragen hat nicht geklappt: keine Berechtigung für dieses Training.', 5000);
        seitePlanen();
      } catch (e) { fehler(e); }
    });
    const nok = $('[data-notizok]', k);
    if (nok) nok.onclick = async () => {
      if (!edit) return nurAnsicht();
      try { await q(sb.rpc('termin_aendern', { p_id: id, p_abgesagt: null, p_notiz: $('[data-notiz]', k).value })); toast('Notiz gespeichert'); seitePlanen(); } catch (e) { fehler(e); }
    };
    const abg = $('[data-abgesagt]', k);
    if (abg) abg.onchange = async () => {
      if (!edit) { abg.checked = !abg.checked; return nurAnsicht(); }
      if (abg.checked && s.assignments.length && !confirm(`Training absagen?\n\nAusgetragen werden: ${s.assignments.map((x) => name(x.user_id)).join(', ')}.\n`
        + 'Sie bekommen eine Nachricht in der App, bei kurzfristigen Trainings (bis übermorgen) nach 5 Minuten auch eine E-Mail.\n'
        + 'Nimmst du die Absage innerhalb von 5 Minuten zurück, wird die Einteilung wiederhergestellt.')) { abg.checked = false; return; }
      try { await q(sb.rpc('termin_aendern', { p_id: id, p_abgesagt: abg.checked, p_notiz: $('[data-notiz]', k).value })); toast(abg.checked ? 'Training als abgesagt markiert' : 'Absage zurückgenommen'); seitePlanen(); } catch (e) { fehler(e); }
    };
    const del = $('[data-loeschen]', k);
    if (del) del.onclick = async () => {
      if (!edit) return nurAnsicht();
      if (!confirm('Dieses Training wirklich löschen? Einteilungen und Meldungen dazu gehen verloren. (Zum Absagen stattdessen „Training abgesagt“ anhaken.)')) return;
      try { await q(sb.from('sessions').delete().eq('id', id)); seitePlanen(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Meine Verfügbarkeit
const sperrText = () => (frist('verfuegbarkeit') > 0
  ? `Du kannst deine Verfügbarkeit nur bis ${frist('verfuegbarkeit')} Tag${frist('verfuegbarkeit') === 1 ? '' : 'e'} vor dem Training ändern. Gib in der Trainer-WA-Gruppe Bescheid.`
  : 'Dieses Training ist schon vorbei.');
const EINGETEILT_TEXT = 'Du bist für dieses Training schon eingeteilt. Deine Verfügbarkeit kannst du nicht mehr ändern – gib in der Trainer-WA-Gruppe Bescheid!';
const tageBis = (datum) => Math.round((vonIso(datum) - vonIso(heute())) / 86400000);

async function seiteVerfuegbarkeit() {
  const darf = istTrainer();
  main().innerHTML = '<h1>Meine Verfügbarkeit</h1><p class="laden">Lädt …</p>';
  const termine = await ladeTermine(false, true);
  const [abw, fix] = await Promise.all([ladeAbwesenheiten(true), ladeFix(true)]);
  let html = '<h1>Meine Verfügbarkeit</h1>' + zeitraumHtml();
  html += `<p class="klein">Tippe auf „Kann“, „Vielleicht“ oder „Kann nicht“. Nochmals tippen entfernt die Angabe.
    Ändern kannst du deine Angabe, bis du für das Training eingeteilt bist${frist('verfuegbarkeit') > 0 ? ` (spätestens ${frist('verfuegbarkeit')} Tag${frist('verfuegbarkeit') === 1 ? '' : 'e'} vorher)` : ''}.
    Abwesenheiten und fixe Absagen trägst du unter „Abwesenheiten & Absagen“ ein.</p>`;
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const meinEintrag = s.availability.find((a) => a.user_id === S.me.id) || {};
    const meins = meinEintrag.status;
    const eingeteilt = s.assignments.some((a) => a.user_id === S.me.id);
    const weg = s.abgesagt ? 'Training abgesagt' : sperre(abw, fix, S.me.id, s);
    const gesperrt = eingeteilt || tageBis(s.date) < frist('verfuegbarkeit');
    let knoepfe;
    if (weg) knoepfe = `<span class="chip nein">${esc(weg)}</span>`;
    else if (gesperrt) {
      knoepfe = `<div class="status-btns" data-id="${s.id}" data-gesperrt="${eingeteilt ? 'eingeteilt' : 'frist'}">${meins
        ? `<button class="${meins} an" data-st="${meins}">${STATUSNAME[meins]} ${ico('schloss')}</button>`
        : `<button class="an ja" data-st="">eingeteilt ${ico('schloss')}</button>`}</div>`;
    } else {
      knoepfe = `<div class="status-btns" data-id="${s.id}" ${eingeteilt ? 'data-eingeteilt="1"' : ''}>
        ${['ja', 'vielleicht', 'nein'].map((st) => `<button class="${st} ${meins === st ? 'an' : ''}" data-st="${st}">${STATUSNAME[st]}</button>`).join('')}</div>`;
    }
    const sperr17 = !!(weg || gesperrt || eingeteilt);
    const zeig17 = !weg && (meins === 'ja' || meins === 'vielleicht');
    html += `<div class="karte"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}${eingeteilt ? ' <span class="chip ich-orange">eingeteilt</span>' : ''}</div>
      <div class="klein">${esc(s.location)} · ${gruppenText(s)}</div></div>
      ${knoepfe}</div>
      ${APP.abZeit
    ? `<label class="check bis17" data-bis17="${s.id}" ${zeig17 ? '' : 'hidden'}>kann erst ab <input type="time" class="ab-zeit" value="${zeit(meinEintrag.ab_zeit || '')}" ${sperr17 ? 'disabled' : ''}> Uhr <span class="klein">(leer lassen = ganze Zeit)</span></label>`
    : `<label class="check bis17" data-bis17="${s.id}" ${zeig17 ? '' : 'hidden'}><input type="checkbox" ${meinEintrag.bis_17 ? 'checked' : ''} ${sperr17 ? 'disabled' : ''}>kann bis 17:00 kommen</label>`}</div>`;
  });
  main().innerHTML = html;
  zeitraumBinden(seiteVerfuegbarkeit);
  $$('[data-bis17] input.ab-zeit').forEach((inp) => {
    let alt = inp.value;
    inp.onchange = async () => {
      if (!darf) { inp.value = alt; return nurAnsicht(); }
      const id = inp.closest('[data-bis17]').dataset.bis17;
      try {
        await q(sb.from('availability').update({ ab_zeit: inp.value || null, updated_at: new Date().toISOString() }).eq('session_id', id).eq('user_id', S.me.id));
        alt = inp.value;
        toast(inp.value ? `Vermerkt: kann erst ab ${inp.value} Uhr` : 'Vermerk entfernt');
      } catch (e) { inp.value = alt; fehler(e); }
    };
  });
  $$('[data-bis17] input[type=checkbox]').forEach((cb) => cb.onchange = async () => {
    if (!darf) { cb.checked = !cb.checked; return nurAnsicht(); }
    const id = cb.closest('[data-bis17]').dataset.bis17;
    try {
      await q(sb.from('availability').update({ bis_17: cb.checked, updated_at: new Date().toISOString() }).eq('session_id', id).eq('user_id', S.me.id));
      toast(cb.checked ? 'Vermerkt: kann bis 17:00 kommen' : 'Vermerk entfernt');
    } catch (e) { cb.checked = !cb.checked; fehler(e); }
  });
  $$('.status-btns').forEach((g) => $$('button', g).forEach((b) => b.onclick = async () => {
    if (!darf) return nurAnsicht();
    const id = g.dataset.id, st = b.dataset.st;
    const neu = b.classList.contains('an') ? null : st;   // nochmals tippen = Angabe entfernen
    if (g.dataset.gesperrt) {
      return hinweisModal('Änderung nicht mehr möglich', `<p>${esc(g.dataset.gesperrt === 'eingeteilt' ? EINGETEILT_TEXT : sperrText())}</p>`);
    }
    try {
      const box = $(`[data-bis17="${id}"]`);
      const mit17 = neu === 'ja' || neu === 'vielleicht';
      if (neu === null) await q(sb.from('availability').delete().eq('session_id', id).eq('user_id', S.me.id));
      else await q(sb.from('availability').upsert({ session_id: id, user_id: S.me.id, status: neu, updated_at: new Date().toISOString(),
        ...(mit17 ? {} : APP.abZeit ? { ab_zeit: null } : { bis_17: false }) }));
      $$('button', g).forEach((x) => x.classList.toggle('an', x === b && neu !== null));
      if (box) { box.hidden = !mit17; if (!mit17) { const i = $('input', box); i.checked = false; if (i.type === 'time') i.value = ''; } }
    } catch (e) { fehler(e); }
  }));
}

// ------------------------------------------------------------------ Abwesenheiten
async function seiteAbwesenheiten() {
  const darf = istTrainer();
  const liste = await q(sb.from('absences').select('*').eq('user_id', S.me.id).order('date_from', { ascending: false }));
  main().innerHTML = `<h1>Abwesenheiten & Absagen</h1>
    <h2>Fixe Absagen</h2>
    <p class="hinweis">Für Trainingszeiten, zu denen du <b>nie</b> kannst, z. B. jeden Dienstag um 17:00 Uhr. Du giltst dann bei allen Trainings
      an diesem Wochentag zu dieser Uhrzeit als „kann nicht“. Fixe Absagen müssen alle ${frist('fix_monate')} Monate bestätigt werden, sonst verfallen sie.</p>
    <div class="karte" id="fixBox"><p class="laden">Lädt …</p></div>
    <h2>Abwesenheit eintragen</h2>
    <div class="karte"><form id="fAbw">
      <div class="seg" role="radiogroup" aria-label="Art der Abwesenheit">
        <label><input type="radio" name="abArt" value="tag" checked> Ein Tag</label>
        <label><input type="radio" name="abArt" value="dauer"> Zeitraum</label></div>
      <div class="raster">
        <div><label for="abVon" id="abVonL">Datum</label><input type="date" id="abVon" required></div>
        <div id="abBisBox" hidden><label for="abBis">Bis (inklusive)</label><input type="date" id="abBis"></div>
      </div>
      <label for="abNotiz">Notiz (optional)</label><input id="abNotiz" maxlength="200" placeholder="${esc(PH.abwesenheit)}">
      <p><button type="submit">Abwesenheit eintragen</button></p></form></div>
    <p class="hinweis">An diesem Tag bzw. in diesem Zeitraum giltst du bei allen Trainings als nicht verfügbar. Für Veranstaltungen kannst du dich trotzdem anmelden.
      Bist du schon für ein Training eingeteilt, wirst du ausgetragen – das geht bis ${frist('abwesenheit')} Tage vor dem Training.</p>
    <h2>Eingetragene Abwesenheiten</h2>
    ${liste.length ? liste.map((a) => `<div class="karte zeile"><div class="wachsen"><b>${esc(datumText(a.date_from))} – ${esc(datumText(a.date_to))}</b>
      <div class="klein">${esc(a.note || '')}</div></div><button class="zweit klein-btn" data-del="${a.id}">Löschen</button></div>`).join('') : '<p class="leer">Keine Abwesenheiten eingetragen.</p>'}`;
  fixEditor($('#fixBox'), true);
  const dauer = () => $('input[name=abArt]:checked').value === 'dauer';
  $$('input[name=abArt]').forEach((r) => r.onchange = () => {
    $('#abBisBox').hidden = !dauer(); $('#abBis').required = dauer(); $('#abVonL').textContent = dauer() ? 'Von (inklusive)' : 'Datum';
  });
  $('#abVon').onchange = () => { if (!$('#abBis').value) $('#abBis').value = $('#abVon').value; };
  $('#fAbw').onsubmit = async (e) => {
    e.preventDefault();
    if (!darf) return nurAnsicht();
    const v = $('#abVon').value, b = dauer() ? $('#abBis').value : v;
    if (b < v) return toast('„Bis“ darf nicht vor „Von“ liegen.');
    try {
      await q(sb.rpc('abwesenheit_eintragen', { p_von: v, p_bis: b, p_notiz: $('#abNotiz').value || null }));
      toast('Gespeichert'); seiteAbwesenheiten();
    } catch (err) {
      const m = /ABWESENHEIT_FRIST:(\d+)/.exec(err?.message || '');
      if (!m) return fehler(err);
      const n = Number(m[1]);
      hinweisModal('Abwesenheit nicht möglich', `<p>${dauer() ? 'In diesem Zeitraum' : 'An diesem Tag'} bist du für ein oder mehrere Trainings eingeteilt, und mindestens eines davon ist weniger als ${n} Tage entfernt. Gib in der Trainer-WA-Gruppe Bescheid.</p>
        <p class="klein">Die Abwesenheit wurde nicht eingetragen.</p>`);
    }
  };
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!darf) return nurAnsicht();
    try { await q(sb.from('absences').delete().eq('id', b.dataset.del)); seiteAbwesenheiten(); } catch (err) { fehler(err); }
  });
}

// ------------------------------------------------------------------ Meine Übersicht
async function seiteUebersicht() {
  main().innerHTML = '<h1>Meine Übersicht</h1><p class="laden">Lädt …</p>';
  const ein = await q(sb.from('assignments').select('klasse, betrag, gruppe, sessions!inner(id, date, start_time, end_time, location, group_names, archived, abgesagt)').eq('user_id', S.me.id));
  const reg = await q(sb.from('event_registrations').select('events!inner(id, name, date, start_time, end_time, location, prae)').eq('user_id', S.me.id));
  const h = heute();
  const eintraege = [
    ...ein.map(({ betrag, gruppe, sessions: s }) => ({ datum: s.date, art: s.abgesagt ? 'Training (abgesagt)' : 'Training', titel: (s.group_names.join(', ') || 'Training') + (gruppe ? ` – du: ${gruppe}` : ''), zeit: `${zeit(s.start_time)}–${zeit(s.end_time)}`, ort: s.location, prae: s.abgesagt ? 0 : (betrag ?? (klasse(S.me.trainerklasse) || {}).prae) })),
    ...reg.map(({ events: e }) => ({ datum: e.date, art: 'Veranstaltung', titel: e.name, zeit: evZeit(e), ort: e.location, prae: e.prae })),
  ];
  const kommend = eintraege.filter((x) => !x.datum || x.datum >= h).sort((a, b) => (a.datum || '9999').localeCompare(b.datum || '9999'));
  const vergangen = eintraege.filter((x) => x.datum && x.datum < h).sort((a, b) => b.datum.localeCompare(a.datum));
  const tabelle = (l) => l.length ? `<table><thead><tr><th>Datum</th><th>Art</th><th>Was</th><th>Ort</th>${APP.prae ? '<th>PRAE</th>' : ''}</tr></thead><tbody>
    ${l.map((x) => `<tr><td>${esc(datumText(x.datum))}<div class="klein">${esc(x.zeit)}</div></td><td>${esc(x.art)}</td><td>${esc(x.titel)}</td><td>${esc(x.ort || '')}</td>${APP.prae ? `<td>${x.art === 'Veranstaltung' ? praeText(x.prae) : euro(x.prae)}</td>` : ''}</tr>`).join('')}
    </tbody></table>` : '<p class="leer">Keine Einträge.</p>';
  main().innerHTML = `<h1>Meine Übersicht</h1>
    <div class="karte" id="kalBox"><p class="laden">Kalender-Link wird geladen …</p></div>
    <h2>Kommende Trainings und Veranstaltungen</h2>${tabelle(kommend)}
    <h2>Vergangene Trainings und Veranstaltungen</h2>${tabelle(vergangen)}`;
  kalenderBox($('#kalBox'));
}

// Persönlicher Kalender-Link (iCal-Abo)
async function kalenderBox(box, neu = false) {
  try {
    if (neu) await q(sb.from('kalender_tokens').delete().eq('user_id', S.me.id));
    let t = await q(sb.from('kalender_tokens').select('token').eq('user_id', S.me.id).maybeSingle());
    if (!t) t = await q(sb.from('kalender_tokens').insert({ user_id: S.me.id }).select('token').single());
    const url = `${CFG.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/${APP.fnKalender}?token=${t.token}`;
    const webcal = url.replace(/^https?:/, 'webcal:');
    box.innerHTML = `<b>${ico('kalender')} Meine Trainings im eigenen Kalender</b>
      <p class="klein">Abonniere diesen Link in deiner Kalender-App. Neue Einteilungen, Änderungen und Absagen erscheinen dann automatisch.
        Wie oft aktualisiert wird, bestimmt die Kalender-App (iPhone meist stündlich, Google Kalender alle paar Stunden).</p>
      <div class="zeile"><input readonly value="${esc(url)}" id="kalUrl" style="flex:1;min-width:12rem">
        <button class="klein-btn" id="kalKopie">Link kopieren</button>
        <a class="btn klein-btn" href="${esc(webcal)}">Kalender abonnieren</a></div>
      <details class="klein" style="margin-top:.5rem"><summary>So geht's</summary>
        <p><b>iPhone/iPad:</b> „Kalender abonnieren“ antippen → „Abonnieren“.<br>
        <b>Google Kalender:</b> Link kopieren → am Computer calendar.google.com → links „Weitere Kalender +“ → „Per URL“ → Link einfügen.<br>
        <b>Outlook:</b> Kalender → „Kalender hinzufügen“ → „Aus dem Internet abonnieren“ → Link einfügen.</p>
        <p>Der Link ist persönlich. Wenn du glaubst, dass ihn jemand anderer hat: <button class="zweit klein-btn" id="kalNeu">Neuen Link erzeugen</button> (der alte funktioniert dann nicht mehr).</p>
      </details>`;
    $('#kalKopie').onclick = async () => {
      try { await navigator.clipboard.writeText(url); toast('Link kopiert'); } catch { $('#kalUrl').select(); toast('Bitte den markierten Link kopieren.'); }
    };
    $('#kalNeu').onclick = () => { if (confirm('Neuen Kalender-Link erzeugen? Der alte Link funktioniert danach nicht mehr.')) kalenderBox(box, true); };
  } catch (e) { box.innerHTML = `<p class="fehler">Kalender-Link konnte nicht geladen werden: ${esc(e.message || e)}</p>`; }
}

// ------------------------------------------------------------------ Veranstaltungen
async function seiteVeranstaltungen(bearbeiteId) {
  // „planer“ = darf Veranstaltungen bearbeiten (Planer:in oder Abrechnung mit eingeschaltetem Schalter)
  const abrSchalter = istAbrechnung() && !hat('planer');
  const planer = hat('planer') || (istAbrechnung() && !!S.me.events_override);
  const zeigePlaner = planer || istBeob();
  await ladeProfile();
  const evs = await q(sb.from('events').select('*, event_registrations(user_id)').eq('archived', false).order('date', { ascending: true, nullsFirst: false }));
  const orteVorschlag = zeigePlaner ? await q(sb.from('orte').select('name').order('name')) : [];
  const h = heute();
  let html = '<h1>Veranstaltungen</h1>';
  if (abrSchalter) html += veranstaltungsSchalter('evSchalter');
  if (zeigePlaner) html += `<p><button id="evNeu">+ Neue Veranstaltung</button></p><div id="evForm"></div>`;
  html += '<p class="hinweis">Bei Veranstaltungen werden längere Abwesenheiten nicht berücksichtigt.</p>';
  if (!evs.length) html += '<p class="leer">Noch keine Veranstaltungen.</p>';
  evs.forEach((ev) => {
    const ang = ev.event_registrations.map((r) => r.user_id);
    const ich = ang.includes(S.me.id);
    const vorbei = ev.date && ev.date < h;
    const fristVorbei = ev.date && tageBis(ev.date) < frist('veranstaltung');
    const offen = S.offen.has(ev.id);
    html += `<div class="karte termin${ev.abgesagt ? ' abgesagt' : ''}" data-id="${ev.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${ev.abgesagt ? `<s>${esc(ev.name)}</s> <span class="chip nein">abgesagt</span>` : esc(ev.name)}${ev.anmeldung_gesperrt && !ev.abgesagt ? ` <span class="chip">${ico('schloss')} Anmeldung gesperrt</span>` : ''}</div>
      <div class="klein">${esc(datumText(ev.date))}${ev.start_time ? ' · ' + evZeit(ev) : ''}${ev.location ? ' · ' + esc(ev.location) : ''}</div></div>
      ${ich ? '<span class="chip ich">angemeldet</span>' : ''}${APP.prae ? `<span class="chip">${praeText(ev.prae)}</span>` : ''}</div>`;
    if (offen) {
      html += `<div class="details">
        <p><b>Wann:</b> ${esc(datumText(ev.date))}${ev.start_time ? ', ' + evZeit(ev) + ' Uhr' : ''}<br>
        ${APP.prae ? `<b>PRAE:</b> ${praeText(ev.prae)}` : ''}${ev.location ? `${APP.prae ? '<br>' : ''}<b>Ort:</b> ${esc(ev.location)}` : ''}${ev.verwendungszweck && APP.prae ? `<br><b>Für Verwendungszweck:</b> ${esc(ev.verwendungszweck)}` : ''}</p>
        ${ev.info ? `<p style="white-space:pre-wrap">${esc(ev.info)}</p>` : ''}
        <p><b>Angemeldet (${ang.length}):</b> ${ang.length ? ang.map((u) => `<span class="chip">${esc(name(u))}${zeigePlaner ? ` <a href="#" data-ab="${u}" title="abmelden" aria-label="abmelden">${ico('x')}</a>` : ''}</span>`).join('') : '<span class="leer">niemand</span>'}</p>
        ${(istTrainer() || istBeob()) ? (ev.abgesagt ? '<p class="klein">Die Veranstaltung wurde abgesagt.</p>'
          : vorbei ? '<p class="klein">Die Veranstaltung ist vorbei.</p>'
          : ev.anmeldung_gesperrt ? `<p class="klein">${ico('schloss')} Die Anmeldung ist gesperrt – nur Planer:innen können noch ein- oder austragen.</p>`
          : fristVorbei ? `<p class="klein">An- und Abmelden geht nur bis ${frist('veranstaltung')} Tage vorher – gib in der Trainer-WA-Gruppe Bescheid.</p>`
          : `<button data-anmelden="${ich ? 'ab' : 'an'}">${ich ? 'Abmelden' : 'Anmelden'}</button>`) : ''}
        ${zeigePlaner ? `${ev.abgesagt ? '' : `<label>Trainer:in anmelden</label><select data-plus><option value="">– auswählen –</option>
          ${trainerListe().filter((p) => !ang.includes(p.id)).map((p) => `<option value="${p.id}">${esc(p.username)}</option>`).join('')}</select>
          <label class="check"><input type="checkbox" data-sperre ${ev.anmeldung_gesperrt ? 'checked' : ''}>Anmeldung sperren (nur Planer:innen können ein- und austragen)</label>`}
          <p><button class="zweit klein-btn" data-bearb>Bearbeiten</button> <button class="zweit klein-btn" data-absage="${ev.abgesagt ? 'zurueck' : 'ab'}">${ev.abgesagt ? 'Absage zurücknehmen' : 'Absagen'}</button>
            <button class="zweit klein-btn" data-loe>Löschen</button></p>` : ''}
      </div>`;
    }
    html += '</div>';
  });
  main().innerHTML = html;

  const formular = (ev = {}) => {
    $('#evForm').innerHTML = `<div class="karte"><form id="fEv"><h2 style="margin-top:0">${ev.id ? 'Veranstaltung bearbeiten' : 'Neue Veranstaltung'}</h2>
      <label for="evName">Name der Veranstaltung *</label><input id="evName" required value="${esc(ev.name || '')}">
      <div ${NUR_PRAE}><label for="evPrae">PRAE in Euro</label><input id="evPrae" type="number" min="0" step="0.01" value="${ev.prae ?? ''}" placeholder="leer oder 0 = ohne PRAE"></div>
      <div class="raster">
        <div><label for="evDatum">Datum</label><input id="evDatum" type="date" value="${ev.date || ''}"></div>
        <div><label for="evVon">Uhrzeit von</label><input id="evVon" type="time" value="${zeit(ev.start_time)}"></div>
        <div><label for="evBis">Uhrzeit bis</label><input id="evBis" type="time" value="${zeit(ev.end_time)}"></div>
      </div>
      <label for="evOrt">Ort (frei eingeben oder Trainingsort wählen)</label><input id="evOrt" list="evOrte" value="${esc(ev.location || '')}">
      <datalist id="evOrte">${orteVorschlag.map((o) => `<option value="${esc(o.name)}">`).join('')}</datalist>
      <div ${NUR_PRAE}><label for="evZweck">Für Verwendungszweck</label><input id="evZweck" value="${esc(ev.verwendungszweck || '')}" placeholder="z. B. Landesmeisterschaft – Betreuung"></div>
      <label for="evInfo">Infos</label><textarea id="evInfo" rows="3">${esc(ev.info || '')}</textarea>
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="evAbbr">Abbrechen</button></p></form></div>`;
    $('#evAbbr').onclick = () => { $('#evForm').innerHTML = ''; };
    $('#fEv').onsubmit = async (e) => {
      e.preventDefault();
      if (!planer) return nurAnsicht();
      const d = { name: $('#evName').value.trim(), prae: praeWert($('#evPrae')), date: $('#evDatum').value || null,
        start_time: $('#evVon').value || null, end_time: $('#evBis').value || null,
        location: $('#evOrt').value.trim() || null, info: $('#evInfo').value.trim() || null,
        verwendungszweck: $('#evZweck').value.trim() || null };
      try {
        if (ev.id) await q(sb.from('events').update(d).eq('id', ev.id)); else await q(sb.from('events').insert(d));
        toast('Gespeichert'); seiteVeranstaltungen();
      } catch (err) { fehler(err); }
    };
    $('#evForm').scrollIntoView({ behavior: 'smooth' });
  };
  bindeVeranstaltungsSchalter('evSchalter', () => seiteVeranstaltungen());
  if ($('#evNeu')) $('#evNeu').onclick = () => formular();
  if (bearbeiteId) formular(evs.find((x) => x.id === bearbeiteId));

  $$('.termin').forEach((k) => {
    const id = k.dataset.id, ev = evs.find((x) => x.id === id);
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      umschalten(S.offen, id);
      seiteVeranstaltungen();
    });
    const b = $('[data-anmelden]', k);
    if (b) b.onclick = async () => {
      if (!istTrainer()) return nurAnsicht();
      try {
        if (b.dataset.anmelden === 'an') await q(sb.from('event_registrations').insert({ event_id: id, user_id: S.me.id }));
        else await q(sb.from('event_registrations').delete().eq('event_id', id).eq('user_id', S.me.id));
        seiteVeranstaltungen();
      } catch (e) { fehler(e); }
    };
    const plus = $('[data-plus]', k);
    if (plus) plus.onchange = async () => {
      if (!plus.value) return;
      if (!planer) { plus.value = ''; return nurAnsicht(); }
      try { await q(sb.from('event_registrations').insert({ event_id: id, user_id: plus.value })); seiteVeranstaltungen(); } catch (e) { fehler(e); }
    };
    $$('[data-ab]', k).forEach((a) => a.onclick = async (e) => {
      e.preventDefault();
      if (!planer) return nurAnsicht();
      try { await q(sb.from('event_registrations').delete().eq('event_id', id).eq('user_id', a.dataset.ab)); seiteVeranstaltungen(); } catch (err) { fehler(err); }
    });
    const bearb = $('[data-bearb]', k);
    if (bearb) bearb.onclick = () => formular(ev);
    const sperre = $('[data-sperre]', k);
    if (sperre) sperre.onchange = async () => {
      if (!planer) { sperre.checked = !sperre.checked; return nurAnsicht(); }
      try { await q(sb.from('events').update({ anmeldung_gesperrt: sperre.checked }).eq('id', id)); toast(sperre.checked ? 'Anmeldung gesperrt' : 'Anmeldung wieder offen'); seiteVeranstaltungen(); }
      catch (e) { sperre.checked = !sperre.checked; fehler(e); }
    };
    const absage = $('[data-absage]', k);
    if (absage) absage.onclick = async () => {
      if (!planer) return nurAnsicht();
      const ab = absage.dataset.absage === 'ab';
      if (ab && !confirm(`„${ev.name}“ absagen? Alle Angemeldeten werden benachrichtigt und abgemeldet.\nInnerhalb von ${frist('mail_minuten')} Minuten kannst du die Absage zurücknehmen (die Anmeldungen kommen dann zurück).`)) return;
      try { await q(sb.rpc('veranstaltung_absagen', { p_id: id, p_abgesagt: ab })); toast(ab ? 'Veranstaltung abgesagt' : 'Absage zurückgenommen'); seiteVeranstaltungen(); }
      catch (e) { fehler(e); }
    };
    const loe = $('[data-loe]', k);
    if (loe) loe.onclick = async () => {
      if (!planer) return nurAnsicht();
      if (!confirm(`„${ev.name}“ wirklich löschen? Alle Anmeldungen gehen verloren.`)) return;
      try { await q(sb.from('events').delete().eq('id', id)); seiteVeranstaltungen(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ PRAE erstellen
let praeLink = null;
function praeLinkEntfernen() {
  if (!praeLink) return;
  URL.revokeObjectURL(praeLink.href); praeLink.remove(); praeLink = null;
  document.removeEventListener('click', praeKlickAnderswo, true);
}
function praeKlickAnderswo(e) { if (praeLink && !praeLink.contains(e.target)) praeLinkEntfernen(); }
window.addEventListener('hashchange', praeLinkEntfernen);

// PDF-Bibliothek: lokal aus vendor/, sonst Ersatz aus dem Internet laden
function pdfLibLaden() {
  if (window.PDFLib) return Promise.resolve();
  return new Promise((ok, nein) => {
    const sc = document.createElement('script');
    sc.src = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
    sc.onload = () => (window.PDFLib ? ok() : nein(new Error('PDF-Bibliothek konnte nicht geladen werden.')));
    sc.onerror = () => nein(new Error('PDF-Bibliothek fehlt (Ordner „vendor“ auf GitHub hochladen).'));
    document.head.appendChild(sc);
  });
}

// Einsätze einer Person in einem Monat: Trainings (je eine Zeile) und Veranstaltungen
async function praeDatenLaden(userId, jahr, monat) {
  const mm = String(monat).padStart(2, '0');
  const von = `${jahr}-${mm}-01`, bis = iso(new Date(jahr, monat, 0));
  const grenze = bis < heute() ? bis : heute();
  const [ein, reg, prof] = await Promise.all([
    q(sb.from('assignments').select('betrag, sessions!inner(date, start_time, abgesagt)').eq('user_id', userId).eq('sessions.abgesagt', false)
      .gte('sessions.date', von).lte('sessions.date', grenze)),
    q(sb.from('event_registrations').select('events!inner(name, date, start_time, prae, verwendungszweck, abgesagt)').eq('user_id', userId)
      .gte('events.date', von).lte('events.date', bis)),
    userId === S.me.id ? q(sb.from('prae_profile').select('*').eq('user_id', userId).maybeSingle())
      : q(sb.rpc('prae_angaben', { p_user: userId })).then((x) => (Array.isArray(x) ? x[0] : x) || {}),
  ]);
  const person = S.profile.find((p) => p.id === userId) || (userId === S.me.id ? S.me : {});
  const aktuell = klasse(person.trainerklasse);
  let ohneBetrag = 0;
  const eintraege = [];
  ein.forEach(({ betrag, sessions: s }) => {
    if (betrag === null || betrag === undefined) { ohneBetrag++; betrag = aktuell ? aktuell.prae : 0; }
    eintraege.push({ datum: s.date, zeit: s.start_time || '', betrag: Number(betrag), zweck: 'Training' });
  });
  // Veranstaltungen ohne PRAE (leer oder 0 €) werden nicht aufgelistet
  reg.filter(({ events: ev }) => hatPrae(ev.prae) && !ev.abgesagt).forEach(({ events: ev }) => eintraege.push({ datum: ev.date, zeit: ev.start_time || '', betrag: Number(ev.prae), zweck: ev.verwendungszweck || '', name: ev.name }));
  eintraege.sort((a, b) => (a.datum + a.zeit).localeCompare(b.datum + b.zeit));
  const tage = {};
  eintraege.forEach((e) => { const t = Number(e.datum.slice(8, 10)); tage[t] = Math.round(((tage[t] || 0) + e.betrag) * 100) / 100; });
  return { eintraege, tage, ohneBetrag, aktuell, prof: prof || {}, person };
}

async function vorlageLaden(datei) {
  const antwort = await fetch(datei);
  if (!antwort.ok) throw new Error(`Die Datei „${datei}“ fehlt auf GitHub. Bitte im Repository hochladen.`);
  return antwort.arrayBuffer();
}

async function praePdfBauen(daten, jahr, monat) {
  await pdfLibLaden();
  const vorlage = await vorlageLaden('prae-vorlage.pdf');
  const pdf = await PraePdf.erstellePraePdf(PDFLib, vorlage, { jahr, monat, tage: daten.tage, profil: { ...daten.prof, iban: null, bic: null, verein: VEREIN } });
  if (!String(daten.prof.name || '').trim() && daten.person.username) pdf.dateiname = pdf.dateiname.replace('Trainer_in', daten.person.username.replace(/[^\p{L}\p{N}]+/gu, '_'));
  return pdf;
}

function praeZusammenfassung(daten, pdf, jahr, monat, satzText, klasseWo) {
  const { tage, ohneBetrag, aktuell } = daten;
  const warn = [];
  Object.entries(tage).forEach(([t, b]) => { if (b > 120) warn.push(`${t}. ${PraePdf.MONATE[monat - 1]}: ${euro(b)} (Tageshöchstsatz 120 €)`); });
  if (pdf.summe > 720) warn.push(`Monatssumme ${euro(pdf.summe)} (Höchstgrenze 720 €)`);
  if (ohneBetrag) warn.push(aktuell
    ? `Bei ${ohneBetrag} Training(s) war beim Eintragen keine Trainerklasse hinterlegt. Es wurde ${satzText} (${euro(aktuell.prae)}) verwendet.`
    : `Bei ${ohneBetrag} Training(s) ist keine Trainerklasse bekannt. Dafür wurden 0 € eingetragen. Bitte die Trainerklasse ${klasseWo} eintragen.`);
  return `<p><b>${PraePdf.MONATE[monat - 1]} ${jahr}:</b> ${Object.keys(tage).length} Einsatztage, Summe ${euro(pdf.summe)}</p>
    <p class="klein">${Object.keys(tage).sort((a, b) => a - b).map((t) => `${t}.: ${euro(tage[t])}`).join(' · ')}</p>
    ${warn.length ? `<div class="warnung">Achtung:<br>${warn.map(esc).join('<br>')}</div>` : ''}`;
}

// Download nur einmal anbieten; verschwindet beim nächsten Klick woanders
function downloadAnbieten(ziel, bytes, dateiname) {
  praeLinkEntfernen();
  const a = document.createElement('a');
  a.className = 'btn download'; a.innerHTML = ico('download') + ' ' + esc(dateiname) + ' herunterladen';
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  a.download = dateiname;
  a.onclick = () => setTimeout(praeLinkEntfernen, 500);
  ziel.appendChild(a); praeLink = a;
  setTimeout(() => document.addEventListener('click', praeKlickAnderswo, true), 0);
}

async function seitePrae() {
  praeLinkEntfernen();
  await ladeKlassen();
  main().innerHTML = `<h1>PRAE-Dokument erstellen</h1>
    <div class="karte">
      <label for="praeMonat">Monat und Jahr</label>
      <input type="month" id="praeMonat" value="${vormonat()}" style="max-width:220px">
      <p><button id="praeLos">PDF erstellen</button></p>
      <div id="praeErgebnis"></div>
    </div>
    <div class="hinweis"><b>So entsteht deine PRAE</b>
      <ul class="liste">
        <li><b>Trainings:</b> Gezählt werden alle Trainings im gewählten Monat, bei denen du eingeteilt warst, jeweils mit dem Betrag deiner Trainerklasse. Abgesagte Trainings zählen nicht.</li>
        <li><b>Veranstaltungen:</b> Dazu kommen alle Veranstaltungen im gewählten Monat, bei denen du angemeldet warst.</li>
        <li><b>Deine Angaben:</b> Name, Adresse, Sozialversicherungsnummer und die übrigen Angaben kommen aus deinem <a href="#profil">Profil</a>.
          Was dort fehlt, bleibt im PDF leer. Du kannst es direkt im PDF ausfüllen (hellblaue Felder). IBAN und BIC trägst du immer im PDF ein.</li>
        <li><b>Verein:</b> Als Verein ist „${esc(VEREIN)}“ eingetragen.</li>
        <li><b>Unterschrift:</b> Das Formular musst du noch selbst unterschreiben.</li>
      </ul></div>
    <p class="warnung">${ico('warnung')} <b>Gleich speichern:</b> Das PDF wird nirgends gespeichert. Der Download wird nur einmal angeboten und verschwindet, sobald du woanders hintippst.</p>`;
  $('#praeLos').onclick = async (e) => {
    e.stopPropagation();
    praeLinkEntfernen();
    const wert = $('#praeMonat').value;
    if (!wert) return toast('Bitte Monat wählen.');
    const [jahr, monat] = wert.split('-').map(Number);
    const erg = $('#praeErgebnis');
    erg.innerHTML = '<p class="laden">Wird erstellt …</p>';
    try {
      const daten = await praeDatenLaden(S.me.id, jahr, monat);
      if (!daten.eintraege.length) { erg.innerHTML = '<p class="warnung">In diesem Monat gibt es keine Einsätze. Es wurde kein PDF erstellt.</p>'; return; }
      const pdf = await praePdfBauen(daten, jahr, monat);
      erg.innerHTML = praeZusammenfassung(daten, pdf, jahr, monat, 'dein aktueller Satz', 'im Profil');
      downloadAnbieten(erg, pdf.bytes, pdf.dateiname);
    } catch (err) { erg.innerHTML = ''; fehler(err); }
  };
}

// ------------------------------------------------------------------ Abrechnung
async function seiteAbrechnung() {
  praeLinkEntfernen();
  await ladeProfile();
  await ladeKlassen();
  const personen = S.profile.filter((p) => p.roles.includes('trainer'))
    .sort((a, b) => (a.aktiv === false) - (b.aktiv === false) || a.username.localeCompare(b.username, 'de'));
  main().innerHTML = `<h1>PRAE & Verwendungszwecke</h1>
    <div class="karte">
      <div class="raster">
        <div><label for="abrPerson">Trainer:in</label><select id="abrPerson">${personen.map((p) => `<option value="${p.id}" ${p.id === S.abrPerson ? 'selected' : ''}>${esc(p.username)}${p.aktiv === false ? ' (inaktiv)' : ''}</option>`).join('')}</select></div>
        <div><label for="abrMonat">Monat und Jahr</label><input type="month" id="abrMonat" value="${S.abrMonat || vormonat()}"></div>
      </div>
      <p><button id="abrPrae">PRAE erstellen</button> <button id="abrVz">Verwendungszwecke erstellen</button></p>
      <div id="abrErgebnis"></div>
    </div>
    <div class="hinweis"><b>So entstehen die Dokumente</b>
      <ul class="liste">
        <li><b>PRAE:</b> wie bei „PRAE-Dokument erstellen“, nur für die gewählte Person: alle Trainings, bei denen sie eingeteilt war (ohne abgesagte), und alle Veranstaltungen, bei denen sie angemeldet war.</li>
        <li><b>Verwendungszwecke:</b> Formular „Darstellung der Verwendungszwecke“ mit Verein, Name, Geburtsdatum, Monat und Jahr.
          Jedes Training bekommt eine eigene Zeile mit „Training“, auch wenn es zwei am selben Tag gibt. Veranstaltungen bekommen den Text aus „Für Verwendungszweck“.
          Bei mehr als 21 Einträgen kommt eine weitere Seite dazu.</li>
        <li><b>Leere Angaben</b> (z. B. fehlendes Geburtsdatum oder Veranstaltung ohne Verwendungszweck) werden im PDF als hellblaue Felder zum Ausfüllen angelegt.</li>
      </ul></div>
    <p class="warnung">${ico('warnung')} <b>Gleich speichern:</b> Die PDFs werden nirgends gespeichert. Der Download wird nur einmal angeboten und verschwindet, sobald du woanders hintippst.</p>`;
  if (!personen.length) { $('#abrErgebnis').innerHTML = '<p class="leer">Es gibt noch keine Trainer:innen.</p>'; return; }

  const erstelle = async (art, e) => {
    e.stopPropagation();
    praeLinkEntfernen();
    const userId = $('#abrPerson').value, wert = $('#abrMonat').value;
    if (!wert) return toast('Bitte Monat wählen.');
    S.abrPerson = userId; S.abrMonat = wert;
    const [jahr, monat] = wert.split('-').map(Number);
    const wer = name(userId);
    const erg = $('#abrErgebnis');
    erg.innerHTML = '<p class="laden">Wird erstellt …</p>';
    try {
      const daten = await praeDatenLaden(userId, jahr, monat);
      if (!daten.eintraege.length) { erg.innerHTML = `<p class="warnung">${esc(wer)} hat in diesem Monat keine Einsätze. Es wurde kein PDF erstellt.</p>`; return; }
      if (art === 'prae') {
        const pdf = await praePdfBauen(daten, jahr, monat);
        erg.innerHTML = `<p class="klein" style="margin-bottom:0">PRAE für <b>${esc(wer)}</b></p>` + praeZusammenfassung(daten, pdf, jahr, monat, 'der aktuelle Satz der Person', 'im Profil der Person');
        downloadAnbieten(erg, pdf.bytes, pdf.dateiname);
      } else {
        await pdfLibLaden();
        const vorlage = await vorlageLaden('vz-vorlage.pdf');
        const pdf = await VzPdf.erstelleVzPdf(PDFLib, vorlage, {
          jahr, monat, eintraege: daten.eintraege, dateiname: daten.prof.name || wer,
          profil: { name: daten.prof.name, geburtsdatum: daten.prof.geburtsdatum, verein: VEREIN },
        });
        const ohneZweck = daten.eintraege.filter((x) => !x.zweck);
        erg.innerHTML = `<p><b>Verwendungszwecke für ${esc(wer)}, ${PraePdf.MONATE[monat - 1]} ${jahr}:</b> ${daten.eintraege.length} Einträge, Summe ${euro(pdf.summe)}${pdf.seiten > 1 ? `, ${pdf.seiten} Seiten` : ''}</p>
          <div class="tabelle-scroll"><table><thead><tr><th>Datum</th><th>Betrag</th><th>Verwendungszweck</th></tr></thead><tbody>
          ${daten.eintraege.map((x) => `<tr><td>${esc(datumText(x.datum))}</td><td>${euro(x.betrag)}</td><td>${x.zweck ? esc(x.zweck) : `<span class="leer">leer – ${esc(x.name || '')}</span>`}</td></tr>`).join('')}
          </tbody></table></div>
          ${ohneZweck.length ? `<div class="warnung">Achtung: ${ohneZweck.length} Veranstaltung(en) ohne „Für Verwendungszweck“ (${ohneZweck.map((x) => esc(x.name)).join(', ')}). Das Feld bleibt im PDF zum Ausfüllen leer.</div>` : ''}`;
        downloadAnbieten(erg, pdf.bytes, pdf.dateiname);
      }
    } catch (err) { erg.innerHTML = ''; fehler(err); }
  };
  $('#abrPrae').onclick = (e) => erstelle('prae', e);
  $('#abrVz').onclick = (e) => erstelle('vz', e);
}

// ------------------------------------------------------------------ Profil
async function seiteProfil() {
  const p = (await q(sb.from('prae_profile').select('*').eq('user_id', S.me.id).maybeSingle())) || {};
  const radio = (feld, optionen) => optionen.map(([w, l]) => `<label class="check"><input type="radio" name="${feld}" value="${w}" ${(p[feld] || '') === w ? 'checked' : ''}>${l}</label>`).join('');
  const txt = (id, label, ph = '') => `<div><label for="p_${id}">${label}</label><input id="p_${id}" value="${esc(p[id] || '')}" placeholder="${ph}"></div>`;
  main().innerHTML = `<h1>Profil</h1>
    <div class="karte"><form id="fAnzeige">
      <label for="pAnzeige" style="margin-top:0">Name in der Einteilung</label>
      <div class="zeile"><input id="pAnzeige" maxlength="30" value="${esc(S.me.username)}" style="flex:1"><button type="submit">Speichern</button></div>
      <p class="klein">So erscheinst du in der Einteilung, bei Veranstaltungen und in den Listen. Anmeldename, E-Mail und Passwort änderst du unter <a href="#konto">TeoNet-Konto</a>.</p>
      <div class="klein">Rollen: ${S.me.roles.length ? S.me.roles.map((r) => ROLLENNAME[r]).join(', ') : 'noch keine – ein:e Admin muss dich freischalten.'}</div></form></div>
    <div ${NUR_PRAE}><h2>Trainerklasse</h2>
    <div class="karte"><form id="fKlasse">
      <label for="pKlasse" style="margin-top:0">Deine Trainerklasse bestimmt den PRAE-Satz pro Training${klasse(S.me.trainerklasse) ? ` (derzeit ${euro(klasse(S.me.trainerklasse).prae)})` : ''}</label>
      <select id="pKlasse" required>${S.me.trainerklasse ? '' : '<option value="">– bitte auswählen –</option>'}${klasseOptionen(S.me.trainerklasse)}</select>
      <p class="klein">Eine Änderung gilt für alle Trainings ab heute. Bereits vergangene Trainings behalten die bisherige Klasse.</p>
      <p><button type="submit">Trainerklasse speichern</button></p></form></div></div>
    <h2>E-Mails</h2>
    <div class="karte"><form id="fMail">
      <p class="klein" style="margin-top:0">Die Adresse sieht nur du. Sie wird nur für diese E-Mails verwendet.</p>
      <label for="pMail">E-Mail-Adresse</label><input id="pMail" type="email" autocomplete="email" value="${esc(p.email || '')}" placeholder="name@beispiel.at">
      ${TeoNet.spamHinweis}
      <p class="klein" style="margin-bottom:0">Welche E-Mails möchtest du bekommen?</p>
      <div class="mail-option"><div class="wachsen"><label class="check"><input type="checkbox" id="pWoche" ${p.wochenmail ? 'checked' : ''}><span><b>Wochenübersicht:</b> deine Trainings und Veranstaltungen der nächsten Tage (Datum, Uhrzeit, Ort, Gruppen, wer noch eingeteilt ist und Notizen)</span></label>
          <div class="mail-zeit"><select id="pWTag" aria-label="Tag">${tagOptionen(p.woche_tag ?? 7)}</select><select id="pWStunde" aria-label="Uhrzeit">${stundenOptionen(p.woche_stunde ?? 18)}</select>
            <label class="klein">für <input id="pWTage" type="number" min="1" max="31" value="${p.woche_tage ?? 7}" style="width:4.2rem"> Tage</label></div></div>
        <button type="button" class="zweit klein-btn" data-mailtest="woche">Testen</button></div>
      ${istTrainer() ? `<div class="mail-option"><div class="wachsen"><label class="check"><input type="checkbox" id="pErinnerung" ${p.erinnerung !== false ? 'checked' : ''}><span><b>Erinnerung Verfügbarkeit:</b> wenn dir für die nächste Woche (Mo–So) noch mindestens eine Meldung fehlt – mit Link zur Verfügbarkeit</span></label>
          <div class="mail-zeit"><select id="pETag" aria-label="Tag">${tagOptionen(p.erinnerung_tag ?? 4)}</select><select id="pEStunde" aria-label="Uhrzeit">${stundenOptionen(p.erinnerung_stunde ?? 18)}</select></div></div>
        <button type="button" class="zweit klein-btn" data-mailtest="erinnerung">Testen</button></div>` : ''}
      <div class="mail-option"><label class="check"><input type="checkbox" id="pAbsage" ${p.mail_absage !== false ? 'checked' : ''}><span><b>Kurzfristige Absage:</b> ein Training oder eine Veranstaltung, für die du eingeteilt bzw. angemeldet bist, wird kurzfristig (${esc(kurzText())}) abgesagt</span></label>
        <button type="button" class="zweit klein-btn" data-mailtest="absage">Testen</button></div>
      <div class="mail-option"><label class="check"><input type="checkbox" id="pEinteilung" ${p.mail_einteilung !== false ? 'checked' : ''}><span><b>Kurzfristige Änderung der Einteilung:</b> du wirst kurzfristig (${esc(kurzText())}) eingetragen oder ausgetragen, oder du wirst ohne deine Zusage eingeteilt</span></label>
        <button type="button" class="zweit klein-btn" data-mailtest="einteilung">Testen</button></div>
      <p class="klein">Uhrzeiten sind Wiener Zeit. Absagen und Änderungen kommen ${frist('mail_minuten')} Minuten nach der letzten Änderung, mehrere gesammelt in einer E-Mail; wird eine Änderung in dieser Zeit rückgängig gemacht, kommt keine E-Mail.
        Der Test schickt dir sofort eine Beispiel-E-Mail (vorher speichern).</p>
      <div class="zeile" style="margin-top:.5rem"><button type="submit">Speichern</button></div></form></div>
    <h2>Popups</h2>
    <div class="karte"><form id="fPopups">
      <label class="check" style="margin-top:0"><input type="checkbox" id="popAn" ${S.me.popups?.aus ? '' : 'checked'}><b>Popups beim Öffnen der App anzeigen</b></label>
      <div id="popArten" ${S.me.popups?.aus ? 'hidden' : ''}>
        ${POPUP_ARTEN.filter(([, , , sicht]) => sicht()).map(([id, titel, text]) => `<label class="check" style="display:flex;align-items:flex-start"><input type="checkbox" data-popup="${id}" ${S.me.popups?.[id] === false ? '' : 'checked'} style="margin-top:.25rem"><span><b>${esc(titel)}:</b> ${esc(text)}</span></label>`).join('')}
      </div>
      <p class="klein">Nachrichten von Planer:innen werden immer angezeigt. Popups zu Tagen, die schon vorbei sind, werden nicht mehr gezeigt.</p>
      <p><button type="submit">Speichern</button></p></form></div>
    <div ${NUR_PRAE}><h2>Angaben für das PRAE-Formular</h2>
    <p class="hinweis">Alles ist freiwillig. Was du hier leer lässt, bleibt im PDF leer und kann dort ausgefüllt werden. Diese Angaben sehen nur du und die Abrechnung (für deine PRAE und die Verwendungszwecke).</p>
    <div class="karte"><form id="fPrae">
      <div class="raster">
        ${txt('name', 'Familien- und Vorname', 'NACHNAME Vorname')}
        ${txt('svnr', 'Sozialversicherungsnummer')}
        ${txt('geburtsdatum', 'Geburtsdatum', 'TT.MM.JJJJ')}
        ${txt('svnr_ausland', 'Ausländische Sozialversicherungsnummer')}
      </div>
      ${txt('adresse', 'Wohnanschrift', 'Straße Nr., PLZ Ort, Land')}
      <label>Tätigkeit(en)</label>
      <div>${TAETIGKEITEN.map(([w, l]) => `<label class="check"><input type="checkbox" name="taet" value="${w}" ${(p.taetigkeiten || []).includes(w) ? 'checked' : ''}>${l}</label>`).join('')}</div>
      ${txt('verwendungszweck', 'Verwendungszweck', 'z. B. Übungsleiter:in')}
      <label>Nachweis der Nebenberuflichkeit</label>
      <div>${radio('nebenberuf', [['ja', 'Ja (Nebenberuf)'], ['nein', 'Nein (Hauptberuf)'], ['', 'keine Angabe']])}</div>
      <label>Einfachbezug</label>
      <div>${radio('einfachbezug', [['ja', 'Ja (Einfachbezug)'], ['nein', 'Nein (Mehrfachbezug)'], ['', 'keine Angabe']])}</div>
      <label>Zahlungsmodalität</label>
      <div>${radio('zahlungsart', [['ueberweisung', 'Überweisung'], ['bar', 'Bar'], ['', 'keine Angabe']])}</div>
      <p><button type="submit">Angaben speichern</button></p></form></div></div>`;

  $('#fKlasse').onsubmit = async (e) => {
    e.preventDefault();
    const k = Number($('#pKlasse').value);
    if (!k) return toast('Bitte eine Trainerklasse auswählen.');
    try { await q(sb.rpc('setze_trainerklasse', { k })); S.me.trainerklasse = k; toast('Trainerklasse gespeichert'); } catch (err) { fehler(err); }
  };
  $('#fMail').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('#pMail').value.trim(), woche = $('#pWoche').checked;
    if (!email && (woche || $('#pAbsage').checked || $('#pEinteilung').checked)) toast('Ohne E-Mail-Adresse bekommst du keine E-Mails.', 4000);
    const daten = { user_id: S.me.id, email: email || null, wochenmail: woche && !!email,
      woche_tag: Number($('#pWTag').value), woche_stunde: Number($('#pWStunde').value), woche_tage: Math.min(31, Math.max(1, Number($('#pWTage').value) || 7)),
      mail_absage: $('#pAbsage').checked, mail_einteilung: $('#pEinteilung').checked };
    if ($('#pErinnerung')) Object.assign(daten, { erinnerung: $('#pErinnerung').checked, erinnerung_tag: Number($('#pETag').value), erinnerung_stunde: Number($('#pEStunde').value) });
    try {
      await q(sb.from('prae_profile').upsert(daten));
      if (email) toast('Gespeichert');
    }
    catch (err) { fehler(err); }
  };
  $('#popAn').onchange = () => { $('#popArten').hidden = !$('#popAn').checked; };
  $('#fPopups').onsubmit = async (e) => {
    e.preventDefault();
    const popups = { aus: !$('#popAn').checked };
    $$('[data-popup]').forEach((cb) => { if (!cb.checked) popups[cb.dataset.popup] = false; });
    try { await q(sb.rpc('setze_popups', { p_popups: popups })); S.me.popups = popups; toast('Gespeichert'); } catch (err) { fehler(err); }
  };
  $$('[data-mailtest]').forEach((b) => b.onclick = async () => {
    const email = $('#pMail').value.trim();
    if (!email) return toast('Bitte zuerst eine E-Mail-Adresse eintragen und speichern.');
    b.disabled = true;
    try {
      await q(sb.from('prae_profile').upsert({ user_id: S.me.id, email }));
      const { data, error } = await sb.functions.invoke(APP.fnMail, { body: { test: b.dataset.mailtest } });
      if (error) {
        let t = ''; try { const b = await error.context.json(); t = b.error || ''; } catch { /* leer */ }
        throw new Error(t || (error.context?.status === 404 ? `Die Edge Function „${APP.fnMail}“ ist noch nicht eingerichtet.` : error.message));
      }
      toast(data?.gesendet ? `Test-E-Mail an ${email} verschickt` : (data?.hinweis || 'Keine E-Mail verschickt'), 5000);
    } catch (err) { fehler(err); } finally { b.disabled = false; }
  });
  $('#fAnzeige').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await q(sb.rpc('setze_anzeigename', { p_name: $('#pAnzeige').value }));
      await ladeProfile(); toast('Name gespeichert');
      zeigeWer();
    } catch (err) { fehler(err); }
  };
  $('#fPrae').onsubmit = async (e) => {
    e.preventDefault();
    const wert = (id) => $('#p_' + id).value.trim() || null;
    const r = (n) => ($(`input[name=${n}]:checked`) || {}).value || null;
    const d = {
      user_id: S.me.id, name: wert('name'), svnr: wert('svnr'), geburtsdatum: wert('geburtsdatum'),
      svnr_ausland: wert('svnr_ausland'), adresse: wert('adresse'), verwendungszweck: wert('verwendungszweck'),
      taetigkeiten: $$('input[name=taet]:checked').map((x) => x.value),
      nebenberuf: r('nebenberuf'), einfachbezug: r('einfachbezug'), zahlungsart: r('zahlungsart'),
      updated_at: new Date().toISOString(),
    };
    try { await q(sb.from('prae_profile').upsert(d)); toast('Gespeichert'); } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Verfügbarkeitsübersicht (Planer:in)
async function seitePlanung() {
  main().innerHTML = '<h1>Verfügbarkeitsübersicht</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const termine = await ladeTermine(false, true);
  const [abw, fix] = await Promise.all([ladeAbwesenheiten(false), ladeFix(false)]);
  const trainer = trainerListe();
  let html = '<h1>Verfügbarkeitsübersicht</h1>' + zeitraumHtml();
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const kat = { eingeteilt: [], ja: [], vielleicht: [], nein: [], keine: [] };
    s.assignments.forEach((a) => kat.eingeteilt.push(a.user_id));
    trainer.forEach((p) => {
      const st = sperre(abw, fix, p.id, s) ? 'nein' : (s.availability.find((a) => a.user_id === p.id) || {}).status;
      kat[st || 'keine'].push(p.id);
    });
    const offen = S.offen.has('p' + s.id);
    html += `<div class="karte termin" data-id="${s.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}${s.abgesagt ? ABGESAGT_CHIP : ''}</div><div class="klein">${esc(s.location)} · ${gruppenText(s)}</div></div>
      <div class="zahlen"><span class="chip ich">${kat.eingeteilt.length} eingeteilt</span><span class="chip ja">${kat.ja.length} kann</span>
      <span class="chip vielleicht">${kat.vielleicht.length} vielleicht</span><span class="chip nein">${kat.nein.length} kann nicht</span>
      <span class="chip">${kat.keine.length} keine Angabe</span></div></div>`;
    if (offen) {
      const zeile = (t, ids, extra = () => '') => `<p><b>${t}:</b> ${ids.length ? ids.map((u) => `<span class="chip">${esc(name(u))}${extra(u)}</span>`).join('') : '<span class="leer">–</span>'}</p>`;
      html += `<div class="details">${zeile('Eingeteilt', kat.eingeteilt)}${zeile('Kann', kat.ja)}${zeile('Vielleicht', kat.vielleicht)}
        ${zeile('Kann nicht', kat.nein, (u) => (sperre(abw, fix, u, s) ? ' (' + sperre(abw, fix, u, s) + ')' : ''))}${zeile('Keine Angabe', kat.keine)}</div>`;
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seitePlanung);
  $$('.termin').forEach((k) => k.addEventListener('click', (e) => {
    if (e.target.closest('.details')) return;
    const id = 'p' + k.dataset.id;
    umschalten(S.offen, id);
    seitePlanung();
  }));
}

// ------------------------------------------------------------------ Nachricht senden (Planer:innen)
async function seiteNachricht() {
  await ladeProfile();
  const personen = S.profile.filter((p) => p.aktiv !== false && p.roles.length && p.id !== S.me.id);
  main().innerHTML = `<h1>Nachricht senden</h1>
    <p class="hinweis">Die Nachricht erscheint beim nächsten Öffnen der App als Popup. Dieses Popup kann man nicht ausschalten.
      Optional geht sie zusätzlich per E-Mail – auch an Personen, die E-Mails im Profil abgeschaltet haben.</p>
    <div class="karte"><form id="fNachr">
      <label for="nText" style="margin-top:0">Nachricht *</label><textarea id="nText" rows="4" maxlength="1000" required></textarea>
      <label>An wen?</label>
      <div class="seg" role="radiogroup"><label><input type="radio" name="nAn" value="alle" checked> Alle</label>
        <label><input type="radio" name="nAn" value="liste"> Ausgewählte Personen</label></div>
      <div id="nListe" hidden><p class="klein"><a href="#" id="nAlleT">alle Trainer:innen anhaken</a> · <a href="#" id="nKeine">keine</a></p>
        <div class="trainer-haken">${personen.map((p) => `<label class="check"><input type="checkbox" name="nPers" value="${p.id}" data-trainer="${p.roles.includes('trainer') ? 1 : ''}">${esc(p.username)}</label>`).join('')}</div></div>
      <label class="check"><input type="checkbox" id="nMail"><span><b>Auch per E-Mail senden</b> (geht an alle Empfänger:innen, unabhängig von ihren Mail-Einstellungen; innerhalb von etwa einer Minute)</span></label>
      <p><button type="submit">Senden</button></p></form></div>`;
  const liste = () => $('input[name=nAn]:checked').value === 'liste';
  $$('input[name=nAn]').forEach((r) => r.onchange = () => { $('#nListe').hidden = !liste(); });
  $('#nAlleT').onclick = (e) => { e.preventDefault(); $$('input[name=nPers]').forEach((c) => { c.checked = !!c.dataset.trainer; }); };
  $('#nKeine').onclick = (e) => { e.preventDefault(); $$('input[name=nPers]').forEach((c) => { c.checked = false; }); };
  $('#fNachr').onsubmit = async (e) => {
    e.preventDefault();
    if (!darfPlanen()) return nurAnsicht();
    const ids = liste() ? $$('input[name=nPers]:checked').map((c) => c.value) : null;
    if (ids && !ids.length) return toast('Bitte mindestens eine Person auswählen.');
    const mail = $('#nMail').checked;
    if (!confirm((ids ? `Nachricht an ${ids.length} Person${ids.length === 1 ? '' : 'en'} senden?` : 'Nachricht an alle senden?') + (mail ? '\nZusätzlich per E-Mail.' : ''))) return;
    try {
      const erg = await q(sb.rpc('nachricht_senden', { p_text: $('#nText').value.trim(), p_empfaenger: ids, p_mail: mail }));
      const n = typeof erg === 'number' ? erg : erg?.anzahl ?? 0, ohne = erg?.ohne_mail ?? 0;
      toast(`Nachricht an ${n} Person${n === 1 ? '' : 'en'} gesendet${mail ? ' (auch per E-Mail)' : ''}.`
        + (ohne ? ` ${ohne} ${ohne === 1 ? 'Person hat' : 'Personen haben'} keine E-Mail-Adresse und ${ohne === 1 ? 'bekommt' : 'bekommen'} nur das Popup.` : ''), ohne ? 6000 : 3000);
      $('#nText').value = ''; $('#nMail').checked = false;
    } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Archiv
// Trainer:innen fürs Archiv: auch inaktive (gekennzeichnet)
const archivTrainer = () => S.profile.filter((p) => p.roles.includes('trainer'))
  .sort((a, b) => (b.aktiv !== false) - (a.aktiv !== false) || a.username.localeCompare(b.username, 'de'));
const archivOptionen = (ohne) => archivTrainer().filter((p) => !ohne.includes(p.id))
  .map((p) => `<option value="${p.id}">${esc(p.username)}${p.aktiv === false ? ' (inaktiv)' : ''}</option>`).join('');
const trainerHaken = (feld) => `<div class="trainer-haken">${archivTrainer().map((p) => `<label class="check"><input type="checkbox" name="${feld}" value="${p.id}">${esc(p.username)}${p.aktiv === false ? ' <span class="klein">(inaktiv)</span>' : ''}</label>`).join('') || '<span class="leer">keine Trainer:innen</span>'}</div>`;

async function seiteArchiv() {
  main().innerHTML = '<h1>Archiv</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  await ladeKlassen();
  const admin = istAdmin();
  const ueber = admin && S.me.archive_override;
  const zeigeEdit = ueber || istBeob();
  const abr = istAbrechnung();
  const evUeber = ueber || (abr && S.me.events_override);   // Veranstaltungen bearbeiten
  const zeigeEvEdit = evUeber || istBeob();
  const [v, b] = zeitraumGrenzen();
  const gestern = iso(plusTage(new Date(), -1));
  const [termine, evs] = await Promise.all([
    ladeTermine(true, false),
    q(sb.from('events').select('*, event_registrations(user_id)').eq('archived', true).gte('date', iso(v)).lte('date', iso(b)).order('date')),
  ]);
  let html = '<h1>Archiv</h1>';
  if (admin || istBeob()) {
    html += `<label class="schalter"><input type="checkbox" id="archUeber" ${S.me.archive_override && admin ? 'checked' : ''}>
      <span><b>Überschreiben</b> – Archiv bearbeiten</span></label>`;
  }
  if (abr) html += veranstaltungsSchalter('archEvSchalter');
  if (!(admin || istBeob() || abr)) html += '<p class="hinweis">Das Archiv kann nur von Admins bearbeitet werden.</p>';
  if (zeigeEdit || zeigeEvEdit) {
    html += `<p>${zeigeEdit ? '<button id="archNeu">+ Vergangenes Training hinzufügen</button> ' : ''}${zeigeEvEdit ? '<button id="archEvNeu">+ Vergangene Veranstaltung erfassen</button>' : ''}</p><div id="archForm"></div>`;
  }
  if (admin) html += `<details class="karte" id="archCsv"><summary><b>Export / Import (CSV)</b></summary>
      <h3>Export</h3>
      <div class="zeile"><label class="check" style="margin:0">Von <input type="date" id="exVon" value="${new Date().getFullYear()}-01-01" style="width:auto;margin-left:.4rem"></label>
        <label class="check" style="margin:0">Bis <input type="date" id="exBis" value="${heute()}" style="width:auto;margin-left:.4rem"></label>
        <button class="klein-btn" id="exLos">CSV herunterladen</button></div>
      <p class="klein">Enthält alle archivierten Trainings und vergangenen Veranstaltungen im Zeitraum, eine Zeile pro eingeteilter Person. Öffnet sich direkt in Excel.</p>
      <h3>Import</h3>
      <p class="klein">Eine CSV-Datei im selben Aufbau wie beim Export einlesen (z. B. eine bearbeitete Export-Datei oder Daten aus einer alten Liste).
        Bereits vorhandene Trainings (gleiches Datum, gleiche Startzeit, gleicher Ort) und Veranstaltungen (gleicher Name, gleiches Datum) werden ergänzt, nicht doppelt angelegt.
        Trainer:innen werden über den Benutzernamen gefunden. Dafür muss „Überschreiben“ eingeschaltet sein.</p>
      <div class="zeile"><input type="file" id="imDatei" accept=".csv,text/csv" style="flex:1"><button class="klein-btn" id="imLos">Importieren</button></div>
      <div id="imErgebnis"></div></details>`;
  html += zeitraumHtml();
  if (!termine.length && !evs.length) html += '<p class="leer">Keine archivierten Trainings oder Veranstaltungen in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const ein = s.assignments.map((a) => a.user_id);
    const offen = S.offen.has('a' + s.id);
    html += `<div class="karte termin ${s.abgesagt ? 'abgesagt' : ''}" data-id="${s.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}${s.abgesagt ? ABGESAGT_CHIP : ''}</div>
      <div class="klein">${esc(s.location)} · ${gruppenText(s)}</div>
      ${offen ? '' : `<div class="eingeklappt-namen">${trainerChips(s)}</div>`}
      ${s.notiz ? `<div class="notiz">${ico('notiz')}<span>${esc(s.notiz)}</span></div>` : ''}</div>
      <span class="chip">${ein.length} eingeteilt</span></div>`;
    if (offen) {
      const ass = (u) => s.assignments.find((a) => a.user_id === u) || {};
      html += '<div class="details">' + (ein.length ? ein.map((u) => `<div class="zeile"><span class="wachsen">${esc(name(u))}
        <span class="klein">${APP.prae ? `· ${esc(klasse(ass(u).klasse) ? klasse(ass(u).klasse).name : 'ohne Trainerklasse')} · ${ass(u).betrag == null ? 'kein Betrag' : euro(ass(u).betrag)}` : ''}${ass(u).gruppe ? ' · ' + esc(ass(u).gruppe) : ''}</span></span>
        ${zeigeEdit ? `<button class="zweit klein-btn" data-raus="${u}">Austragen</button>` : ''}</div>`).join('') : '<p class="leer">Niemand eingeteilt.</p>');
      if (zeigeEdit) {
        html += `<label>Trainer:in eintragen</label><select data-rein><option value="">– auswählen –</option>
          ${archivOptionen(ein)}</select>
          <p><button class="zweit klein-btn" data-loeschen>Termin aus dem Archiv löschen</button></p>`;
      }
      html += '</div>';
    }
    html += '</div>';
  });
  if (evs.length) html += '<h2>Vergangene Veranstaltungen</h2>';
  evs.forEach((ev) => {
    const ang = ev.event_registrations.map((r) => r.user_id);
    const offen = S.offen.has('e' + ev.id);
    html += `<div class="karte termin" data-ev="${ev.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${ico('pokal')} ${esc(ev.name)}</div>
      <div class="klein">${esc(datumText(ev.date))}${ev.start_time ? ' · ' + evZeit(ev) : ''}${ev.location ? ' · ' + esc(ev.location) : ''}${APP.prae ? ' · ' + praeText(ev.prae) : ''}</div>
      ${offen ? '' : `<div class="eingeklappt-namen">${ang.length ? ang.map((u) => `<span class="chip ${u === S.me.id ? 'ich-orange' : ''}">${esc(name(u))}</span>`).join('') : '<span class="leer">niemand</span>'}</div>`}</div>
      <span class="chip">${ang.length} dabei</span></div>`;
    if (offen) {
      html += '<div class="details">' + (ang.length ? ang.map((u) => `<div class="zeile"><span class="wachsen">${esc(name(u))}</span>
        ${zeigeEvEdit ? `<button class="zweit klein-btn" data-evraus="${u}">Entfernen</button>` : ''}</div>`).join('') : '<p class="leer">Niemand erfasst.</p>');
      if (ev.verwendungszweck && APP.prae) html += `<p class="klein"><b>Für Verwendungszweck:</b> ${esc(ev.verwendungszweck)}</p>`;
      if (ev.info) html += `<p class="klein" style="white-space:pre-wrap">${esc(ev.info)}</p>`;
      if (zeigeEvEdit) {
        html += `<label>Trainer:in hinzufügen</label><select data-evrein><option value="">– auswählen –</option>
          ${archivOptionen(ang)}</select>
          <p><button class="zweit klein-btn" data-evbearb>Bearbeiten</button> <button class="zweit klein-btn" data-evloeschen>Veranstaltung löschen</button></p>`;
      }
      html += '</div>';
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seiteArchiv);

  // --- Vergangenes Training
  const neu = $('#archNeu');
  if (neu) neu.onclick = async () => {
    const gruppen = await q(sb.from('groups').select('*').order('name'));
    const vorlagen = await q(sb.from('trainings').select('*, orte(name), training_groups(group_id)').order('weekday').order('start_time'));
    const orte = await q(sb.from('orte').select('*').order('name'));
    $('#archForm').innerHTML = `<div class="karte"><form id="fArch"><h2 style="margin-top:0">Vergangenes Training hinzufügen</h2>
      ${vorlagen.length ? `<label for="arVorlage">Werte aus einem bestehenden Training übernehmen (optional)</label>
        <select id="arVorlage"><option value="">– keine Vorlage –</option>${vorlagen.map((t) => `<option value="${t.id}">${WOCHENTAGE[t.weekday - 1]} ${zeit(t.start_time)}–${zeit(t.end_time)} · ${esc(t.orte?.name || '')}</option>`).join('')}</select>` : ''}
      <div class="raster">
        <div><label for="arDatum">Datum</label><input id="arDatum" type="date" required max="${heute()}" value="${gestern}"></div>
        <div><label for="arVon">Uhrzeit von</label><input id="arVon" type="time" required></div>
        <div><label for="arBis">Uhrzeit bis</label><input id="arBis" type="time" required></div>
      </div>
      <label for="arOrt">Ort</label><select id="arOrt" required><option value="">– Ort auswählen –</option>
        ${orte.map((o) => `<option value="${esc(o.name)}">${esc(o.name)}</option>`).join('')}</select>
      <label>Welche Gruppe(n) haben trainiert?</label>
      <div>${gruppen.map((g) => `<label class="check"><input type="checkbox" name="arGr" value="${g.id}">${esc(g.name)}</label>`).join('') || '<span class="leer">keine Gruppen angelegt</span>'}</div>
      <label>Welche Trainer:innen waren dabei?</label>
      ${trainerHaken('arTr')}
      <p class="klein" ${NUR_PRAE}>Der PRAE-Betrag ergibt sich aus der aktuellen Trainerklasse der eingetragenen Trainer:innen.</p>
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="arAbbr">Abbrechen</button></p></form></div>`;
    $('#arAbbr').onclick = () => { $('#archForm').innerHTML = ''; };
    const vs = $('#arVorlage');
    if (vs) vs.onchange = () => {
      const t = vorlagen.find((x) => x.id === vs.value);
      if (!t) return;
      $('#arVon').value = zeit(t.start_time); $('#arBis').value = zeit(t.end_time); $('#arOrt').value = t.orte?.name || '';
      const gew = t.training_groups.map((x) => x.group_id);
      $$('input[name=arGr]').forEach((cb) => { cb.checked = gew.includes(cb.value); });
      let d = plusTage(new Date(), -1);
      while (((d.getDay() + 6) % 7) + 1 !== t.weekday) d = plusTage(d, -1);
      $('#arDatum').value = iso(d);
    };
    $('#fArch').onsubmit = async (e) => {
      e.preventDefault();
      if (!ueber) return nurAnsicht();
      const datum = $('#arDatum').value;
      try {
        const id = await q(sb.rpc('archiv_termin_anlegen', {
          p_date: datum, p_start: $('#arVon').value, p_end: $('#arBis').value, p_location: $('#arOrt').value,
          p_groups: $$('input[name=arGr]:checked').map((x) => x.value), p_trainer: $$('input[name=arTr]:checked').map((x) => x.value),
        }));
        toast('Training im Archiv angelegt');
        S.zeitraum.anker = vonIso(datum); S.offen.add('a' + id);
        seiteArchiv();
      } catch (err) { fehler(err); }
    };
    $('#archForm').scrollIntoView({ behavior: 'smooth' });
  };

  // --- Vergangene Veranstaltung
  const evNeu = $('#archEvNeu');
  const evFormular = async (ev = null) => {
    const orte = await q(sb.from('orte').select('name').order('name'));
    const dabei = ev ? ev.event_registrations.map((x) => x.user_id) : [];
    $('#archForm').innerHTML = `<div class="karte"><form id="fArchEv"><h2 style="margin-top:0">${ev ? 'Vergangene Veranstaltung bearbeiten' : 'Vergangene Veranstaltung erfassen'}</h2>
      <label for="aeName">Name der Veranstaltung *</label><input id="aeName" required value="${esc(ev?.name || '')}">
      <div class="raster">
        <div ${NUR_PRAE}><label for="aePrae">PRAE in Euro</label><input id="aePrae" type="number" min="0" step="0.01" value="${ev && ev.prae != null ? ev.prae : ''}" placeholder="leer = ohne PRAE"></div>
        <div><label for="aeDatum">Datum *</label><input id="aeDatum" type="date" required max="${heute()}" value="${ev?.date || gestern}"></div>
        <div><label for="aeVon">Uhrzeit von</label><input id="aeVon" type="time" value="${zeit(ev?.start_time)}"></div>
        <div><label for="aeBis">Uhrzeit bis</label><input id="aeBis" type="time" value="${zeit(ev?.end_time)}"></div>
      </div>
      <label for="aeOrt">Ort</label><input id="aeOrt" list="aeOrte" value="${esc(ev?.location || '')}"><datalist id="aeOrte">${orte.map((o) => `<option value="${esc(o.name)}">`).join('')}</datalist>
      <div ${NUR_PRAE}><label for="aeZweck">Für Verwendungszweck</label><input id="aeZweck" value="${esc(ev?.verwendungszweck || '')}" placeholder="z. B. Landesmeisterschaft – Betreuung"></div>
      <label for="aeInfo">Infos</label><textarea id="aeInfo" rows="2">${esc(ev?.info || '')}</textarea>
      <label>Welche Trainer:innen waren dabei?</label>
      ${trainerHaken('aeTr')}
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="aeAbbr">Abbrechen</button></p></form></div>`;
    $('#aeAbbr').onclick = () => { $('#archForm').innerHTML = ''; };
    $$('input[name=aeTr]').forEach((cb) => { cb.checked = dabei.includes(cb.value); });
    $('#fArchEv').onsubmit = async (e) => {
      e.preventDefault();
      if (!evUeber) return nurAnsicht();
      const datum = $('#aeDatum').value;
      if (datum > heute()) return toast('Das Datum muss heute oder in der Vergangenheit liegen.');
      const gewaehlt = $$('input[name=aeTr]:checked').map((x) => x.value);
      if (ev) {
        try {
          await q(sb.from('events').update({
            name: $('#aeName').value.trim(), prae: praeWert($('#aePrae')), date: datum,
            start_time: $('#aeVon').value || null, end_time: $('#aeBis').value || null,
            location: $('#aeOrt').value.trim() || null, info: $('#aeInfo').value.trim() || null,
            verwendungszweck: $('#aeZweck').value.trim() || null,
          }).eq('id', ev.id));
          const neu = gewaehlt.filter((u) => !dabei.includes(u)), weg = dabei.filter((u) => !gewaehlt.includes(u));
          if (neu.length) await q(sb.from('event_registrations').insert(neu.map((u) => ({ event_id: ev.id, user_id: u }))));
          if (weg.length) await q(sb.from('event_registrations').delete().eq('event_id', ev.id).in('user_id', weg));
          toast('Veranstaltung gespeichert');
          S.zeitraum.anker = vonIso(datum); S.offen.add('e' + ev.id);
          seiteArchiv();
        } catch (err) { fehler(err); }
        return;
      }
      try {
        const id = await q(sb.rpc('archiv_veranstaltung_anlegen', {
          p_name: $('#aeName').value, p_prae: praeWert($('#aePrae')), p_date: datum,
          p_start: $('#aeVon').value || null, p_end: $('#aeBis').value || null, p_location: $('#aeOrt').value, p_info: $('#aeInfo').value,
          p_trainer: gewaehlt, p_zweck: $('#aeZweck').value,
        }));
        toast('Veranstaltung im Archiv erfasst');
        S.zeitraum.anker = vonIso(datum); S.offen.add('e' + id);
        seiteArchiv();
      } catch (err) { fehler(err); }
    };
    $('#archForm').scrollIntoView({ behavior: 'smooth' });
  };
  if (evNeu) evNeu.onclick = () => evFormular();

  // --- Export / Import
  if ($('#exLos')) {
    $('#exLos').onclick = async () => {
      const von = $('#exVon').value, bis = $('#exBis').value;
      if (!von || !bis || bis < von) return toast('Bitte einen gültigen Zeitraum wählen.');
      try { await archivExport(von, bis); } catch (err) { fehler(err); }
    };
    $('#imLos').onclick = async () => {
      if (!ueber) return toast('Für den Import zuerst „Überschreiben“ einschalten.');
      const datei = $('#imDatei').files[0];
      if (!datei) return toast('Bitte eine CSV-Datei auswählen.');
      const erg = $('#imErgebnis');
      try {
        const zeilen = csvZuZeilen(await datei.text());
        if (!zeilen.length) throw new Error('Die Datei enthält keine Datenzeilen.');
        if (!confirm(`${zeilen.length} Zeilen importieren?`)) return;
        erg.innerHTML = '<p class="laden">Wird importiert …</p>';
        const r = await q(sb.rpc('archiv_import', { p_zeilen: zeilen }));
        erg.innerHTML = `<div class="hinweis">Import fertig: ${r.trainings} Training(s) und ${r.veranstaltungen} Veranstaltung(en) neu angelegt,
          ${r.einteilungen} Einteilung(en) eingetragen${r.schon_vorhanden ? `, ${r.schon_vorhanden} waren schon vorhanden` : ''}.</div>
          ${r.unbekannt.length ? `<div class="warnung">Diese Namen wurden nicht gefunden und daher nicht eingetragen: ${r.unbekannt.map(esc).join(', ')}.
            Sie müssen genau dem Benutzernamen in der App entsprechen.</div>` : ''}`;
      } catch (err) { erg.innerHTML = `<p class="fehler">${esc(err.message || err)}</p>`; }
    };
  }

  bindeVeranstaltungsSchalter('archEvSchalter', seiteArchiv);
  const au = $('#archUeber');
  if (au) au.onchange = async () => {
    if (!admin) { au.checked = !au.checked; return nurAnsicht(); }
    try { await q(sb.rpc('setze_ueberschreiben', { art: 'archiv', wert: au.checked })); S.me.archive_override = au.checked; seiteArchiv(); } catch (e) { fehler(e); }
  };
  $$('.termin[data-id]').forEach((k) => {
    const id = k.dataset.id;
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      umschalten(S.offen, 'a' + id);
      seiteArchiv();
    });
    const sel = $('[data-rein]', k);
    if (sel) sel.onchange = async () => {
      if (!sel.value) return;
      if (!ueber) { sel.value = ''; return nurAnsicht(); }
      try { await q(sb.from('assignments').insert({ session_id: id, user_id: sel.value })); seiteArchiv(); } catch (e) { fehler(e); }
    };
    $$('[data-raus]', k).forEach((b) => b.onclick = async () => {
      if (!ueber) return nurAnsicht();
      try { await q(sb.from('assignments').delete().eq('session_id', id).eq('user_id', b.dataset.raus)); seiteArchiv(); } catch (e) { fehler(e); }
    });
    const del = $('[data-loeschen]', k);
    if (del) del.onclick = async () => {
      if (!ueber) return nurAnsicht();
      if (!confirm('Diesen Termin endgültig aus dem Archiv löschen? Das kann nicht rückgängig gemacht werden.')) return;
      try { await q(sb.from('sessions').delete().eq('id', id)); seiteArchiv(); } catch (e) { fehler(e); }
    };
  });
  $$('.termin[data-ev]').forEach((k) => {
    const id = k.dataset.ev;
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      umschalten(S.offen, 'e' + id);
      seiteArchiv();
    });
    const sel = $('[data-evrein]', k);
    if (sel) sel.onchange = async () => {
      if (!sel.value) return;
      if (!evUeber) { sel.value = ''; return nurAnsicht(); }
      try { await q(sb.from('event_registrations').insert({ event_id: id, user_id: sel.value })); seiteArchiv(); } catch (e) { fehler(e); }
    };
    $$('[data-evraus]', k).forEach((b) => b.onclick = async () => {
      if (!evUeber) return nurAnsicht();
      try { await q(sb.from('event_registrations').delete().eq('event_id', id).eq('user_id', b.dataset.evraus)); seiteArchiv(); } catch (e) { fehler(e); }
    });
    const bearb = $('[data-evbearb]', k);
    if (bearb) bearb.onclick = () => { if (!evUeber) return nurAnsicht(); evFormular(evs.find((x) => x.id === id)); };
    const del = $('[data-evloeschen]', k);
    if (del) del.onclick = async () => {
      if (!evUeber) return nurAnsicht();
      if (!confirm('Diese Veranstaltung endgültig löschen? Das kann nicht rückgängig gemacht werden.')) return;
      try { await q(sb.from('events').delete().eq('id', id)); seiteArchiv(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ CSV Export / Import (Archiv)
const CSV_SPALTEN = ['Typ', 'Datum', 'Von', 'Bis', 'Ort', 'Gruppen', 'Bezeichnung', 'Trainer:in', 'Für Gruppe', 'Trainerklasse', 'Betrag', 'Abgesagt', 'Notiz'];
const csvFeld = (v) => { const t = String(v ?? ''); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const zahlDE = (n) => (n == null || n === '' ? '' : Number(n).toFixed(2).replace('.', ','));

async function alleSeiten(abfrage) {   // mehr als 1000 Zeilen seitenweise laden
  const alle = [];
  for (let ab = 0; ; ab += 1000) {
    const teil = await q(abfrage().range(ab, ab + 999));
    alle.push(...teil);
    if (teil.length < 1000) return alle;
  }
}

async function archivExport(von, bis) {
  const [termine, evs] = await Promise.all([
    alleSeiten(() => sb.from('sessions').select('*, assignments(user_id, klasse, betrag, gruppe)').eq('archived', true)
      .gte('date', von).lte('date', bis).order('date').order('start_time')),
    alleSeiten(() => sb.from('events').select('*, event_registrations(user_id)').eq('archived', true)
      .gte('date', von).lte('date', bis).order('date')),
  ]);
  const zeilen = [CSV_SPALTEN];
  const datum = (d) => datumText(d, false);
  termine.forEach((s) => {
    const basis = ['Training', datum(s.date), zeit(s.start_time), zeit(s.end_time), s.location, s.group_names.join(' | '), ''];
    const ende = [s.abgesagt ? 'ja' : 'nein', s.notiz || ''];
    if (!s.assignments.length) zeilen.push([...basis, '', '', '', '', ...ende]);
    s.assignments.forEach((a) => zeilen.push([...basis, name(a.user_id), a.gruppe || '', klasse(a.klasse)?.name || '', zahlDE(a.betrag), ...ende]));
  });
  evs.forEach((ev) => {
    const basis = ['Veranstaltung', datum(ev.date), zeit(ev.start_time), zeit(ev.end_time), ev.location || '', '', ev.name];
    const ende = ['nein', ev.info || ''];
    if (!ev.event_registrations.length) zeilen.push([...basis, '', '', '', zahlDE(ev.prae), ...ende]);
    ev.event_registrations.forEach((r) => zeilen.push([...basis, name(r.user_id), '', '', zahlDE(ev.prae), ...ende]));
  });
  const text = '﻿' + zeilen.map((z) => z.map(csvFeld).join(';')).join('\r\n') + '\r\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = `Archiv_${von}_bis_${bis}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(`${zeilen.length - 1} Zeilen exportiert`);
}

// CSV-Text -> Zeilen für archiv_import
function csvParsen(text) {
  text = text.replace(/^﻿/, '');
  const erste = text.split(/\r?\n/)[0] || '';
  const trenner = (erste.match(/;/g) || []).length >= (erste.match(/,/g) || []).length ? ';' : ',';
  const zeilen = []; let zeile = [], feld = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { feld += '"'; i++; } else if (c === '"') inQ = false; else feld += c;
    } else if (c === '"') inQ = true;
    else if (c === trenner) { zeile.push(feld); feld = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      zeile.push(feld); feld = '';
      if (zeile.some((x) => x.trim() !== '')) zeilen.push(zeile);
      zeile = [];
    } else feld += c;
  }
  zeile.push(feld);
  if (zeile.some((x) => x.trim() !== '')) zeilen.push(zeile);
  return zeilen;
}
function csvZuZeilen(text) {
  const roh = csvParsen(text);
  if (roh.length < 2) return [];
  const kopf = roh[0].map((h) => h.trim().toLowerCase());
  const spalte = (...namen) => kopf.findIndex((h) => namen.includes(h));
  const idx = {
    typ: spalte('typ'), datum: spalte('datum'), von: spalte('von'), bis: spalte('bis'), ort: spalte('ort'),
    gruppen: spalte('gruppen'), bezeichnung: spalte('bezeichnung', 'name'), trainer: spalte('trainer:in', 'trainer', 'trainerin'),
    gruppe: spalte('für gruppe', 'fuer gruppe', 'gruppe'), betrag: spalte('betrag', 'prae'), abgesagt: spalte('abgesagt'), notiz: spalte('notiz', 'infos', 'info'),
  };
  if (idx.datum < 0) throw new Error('In der ersten Zeile fehlt die Spalte „Datum“.');
  const wert = (z, i) => (i >= 0 ? (z[i] || '').trim() : '');
  const datumIso = (t, nr) => {
    let m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return t;
    throw new Error(`Zeile ${nr}: Datum „${t}“ nicht lesbar (erwartet TT.MM.JJJJ).`);
  };
  const zeitOk = (t, nr) => {
    if (!t) return '';
    const m = t.match(/^(\d{1,2}):(\d{2})/);
    if (!m) throw new Error(`Zeile ${nr}: Uhrzeit „${t}“ nicht lesbar (erwartet HH:MM).`);
    return `${m[1].padStart(2, '0')}:${m[2]}`;
  };
  return roh.slice(1).map((z, i) => {
    const nr = i + 2;
    const betrag = wert(z, idx.betrag).replace(/[€\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '');
    if (betrag && isNaN(Number(betrag.replace(',', '.')))) throw new Error(`Zeile ${nr}: Betrag „${wert(z, idx.betrag)}“ ist keine Zahl.`);
    return {
      typ: wert(z, idx.typ) || 'Training', datum: datumIso(wert(z, idx.datum), nr),
      von: zeitOk(wert(z, idx.von), nr), bis: zeitOk(wert(z, idx.bis), nr), ort: wert(z, idx.ort),
      gruppen: wert(z, idx.gruppen).split(/\s*[|,]\s*/).filter(Boolean), bezeichnung: wert(z, idx.bezeichnung),
      trainer: wert(z, idx.trainer), gruppe: wert(z, idx.gruppe), betrag,
      abgesagt: /^(ja|j|x|true|1)$/i.test(wert(z, idx.abgesagt)), notiz: wert(z, idx.notiz),
    };
  });
}

// ------------------------------------------------------------------ Benutzer:innen & Rollen (Admin)
// Edge Function „reset-pin“ aufrufen und eine verständliche Fehlermeldung liefern
async function benutzerFunktion(userId, aktion) {
  const { data, error } = await sb.functions.invoke(APP.fnReset, { body: { user_id: userId, aktion } });
  if (!error) { if (data?.error) throw new Error(data.error); return data; }
  let status = error.context?.status, text = '';
  try { const b = await error.context.json(); text = b.error || b.message || b.msg || JSON.stringify(b); }
  catch { try { text = await error.context.text(); } catch { /* leer */ } }
  if (status === 404) throw new Error(`Die Edge Function „${APP.fnReset}“ wurde nicht gefunden. Name in Supabase prüfen.`);
  if (status === 401 && !text.includes('angemeldet')) throw new Error(`Die Edge Function lehnt den Aufruf ab (401). In Supabase bei „${APP.fnReset}“ „Verify JWT“ ausschalten.`);
  if (/benutzer_aktiv_setzen/.test(text)) throw new Error('In der Datenbank fehlt die Funktion benutzer_aktiv_setzen. (' + text + ')');
  throw new Error(text ? `${text} (Status ${status})` : (error.message || 'Unbekannter Fehler'));
}
async function seiteBenutzer() {
  const admin = istAdmin();
  await ladeProfile();
  await ladeKlassen();
  main().innerHTML = `<h1>Benutzer:innen & Rollen</h1>
    <div id="regEinst"></div>
    <p class="klein">Wer freigeschaltet werden muss (siehe oben), erscheint als
      <span class="chip vielleicht">Anfrage</span> ohne Rolle: Rolle anhaken gibt den Zugang frei, „Ablehnen“ entfernt die Anfrage. Alle anderen bekommen sofort die Standardrolle (Trainer:in).
      Häkchen setzen speichert sofort. Inaktive Personen können diese App nicht mehr nutzen (andere TeoNet-Apps schon) und erscheinen nur noch im Archiv und hier.</p>
    <div class="tabelle-scroll"><table><thead><tr><th>Benutzername</th><th>Aktiv</th>${APP.prae ? '<th>Trainerklasse</th>' : ''}${ROLLEN.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>
    ${S.profile.slice().sort((a, b) => (b.aktiv !== false) - (a.aktiv !== false) || a.username.localeCompare(b.username, 'de')).map((p) => `<tr data-id="${p.id}" class="${p.aktiv === false ? 'inaktiv' : ''}">
      <td>${esc(p.username)}${p.beantragt ? ' <span class="chip vielleicht">Anfrage</span>' : (p.created_at > (S.vorher || '') && p.id !== S.me.id ? ' <span class="chip ja">neu</span>' : '')}</td>
      <td><input type="checkbox" data-aktiv ${p.aktiv !== false ? 'checked' : ''} aria-label="aktiv"></td>
      ${APP.prae ? `<td class="klein">${klasse(p.trainerklasse) ? esc(klasse(p.trainerklasse).name) : '–'}</td>` : ''}
      ${ROLLEN.map(([r]) => `<td><input type="checkbox" data-rolle="${r}" ${p.roles.includes(r) ? 'checked' : ''} aria-label="${ROLLENNAME[r]}"></td>`).join('')}
      <td>${p.beantragt ? '<button class="zweit klein-btn" data-ablehnen>Ablehnen</button>' : '<button class="zweit klein-btn" data-reset>Passwort zurücksetzen</button>'}</td></tr>`).join('')}
    </tbody></table></div>`;
  TeoNet.registrierungKarte($('#regEinst'), { nurAnsicht: !admin }).catch(console.error);
  $$('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    const ak = $('[data-aktiv]', tr);
    ak.onchange = async () => {
      if (!admin) { ak.checked = !ak.checked; return nurAnsicht(); }
      const aktiv = ak.checked;
      if (!aktiv && !confirm(`${name(id)} inaktiv schalten? Die Person kann diese App nicht mehr nutzen. Ihre zukünftigen Einteilungen, Meldungen und Veranstaltungs-Anmeldungen werden entfernt.`)) { ak.checked = true; return; }
      try {
        await benutzerFunktion(id, aktiv ? 'aktiv' : 'inaktiv');
        toast(`${name(id)} ist jetzt ${aktiv ? 'aktiv' : 'inaktiv'}`); seiteBenutzer();
      } catch (e) { ak.checked = !aktiv; fehler(e); }
    };
    $$('[data-rolle]', tr).forEach((cb) => cb.onchange = async () => {
      if (!admin) { cb.checked = !cb.checked; return nurAnsicht(); }
      const rollen = $$('[data-rolle]', tr).filter((x) => x.checked).map((x) => x.dataset.rolle);
      try { await q(sb.rpc('setze_rollen', { p_user: id, p_roles: rollen })); toast('Rollen gespeichert'); await ladeProfile(); zeichneNav('benutzer'); }
      catch (e) { cb.checked = !cb.checked; fehler(e); }
    });
    if ($('[data-reset]', tr)) $('[data-reset]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm(`Passwort von ${name(id)} auf 000000 zurücksetzen? Es gilt für das ganze TeoNet-Konto; beim nächsten Anmelden muss ein neues gewählt werden.`)) return;
      try {
        await benutzerFunktion(id, 'reset');
        toast(`Passwort von ${name(id)} ist jetzt 000000`);
      } catch (e) { fehler(e); }
    };
    if ($('[data-ablehnen]', tr)) $('[data-ablehnen]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm(`Zugangsanfrage von ${name(id)} ablehnen?`)) return;
      try { await q(sb.rpc('zugang_ablehnen', { p_user: id })); toast('Anfrage abgelehnt'); seiteBenutzer(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Gruppen (Admin)
async function seiteGruppen() {
  const admin = istAdmin();
  const gruppen = await q(sb.from('groups').select('*').order('name'));
  main().innerHTML = `<h1>Gruppen</h1>
    <div class="karte"><form id="fGr" class="zeile"><input id="grName" class="wachsen" placeholder="${esc(PH.gruppe)}" required style="flex:1">
      <button type="submit">Anlegen</button></form></div>
    ${gruppen.length ? gruppen.map((g) => `<div class="karte zeile" data-id="${g.id}"><input value="${esc(g.name)}" style="flex:1" data-name>
      <button class="zweit klein-btn" data-speichern>Umbenennen</button><button class="zweit klein-btn" data-loe>Löschen</button></div>`).join('') : '<p class="leer">Noch keine Gruppen.</p>'}`;
  $('#fGr').onsubmit = async (e) => {
    e.preventDefault();
    if (!admin) return nurAnsicht();
    try { await q(sb.from('groups').insert({ name: $('#grName').value.trim() })); seiteGruppen(); } catch (err) { fehler(err); }
  };
  $$('[data-id]').forEach((k) => {
    const id = k.dataset.id;
    $('[data-speichern]', k).onclick = async () => {
      if (!admin) return nurAnsicht();
      try { await q(sb.from('groups').update({ name: $('[data-name]', k).value.trim() }).eq('id', id)); toast('Gespeichert'); } catch (err) { fehler(err); }
    };
    $('[data-loe]', k).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm('Gruppe löschen? Sie wird auch aus allen Trainings entfernt.')) return;
      try { await q(sb.from('groups').delete().eq('id', id)); seiteGruppen(); } catch (err) { fehler(err); }
    };
  });
}

// ------------------------------------------------------------------ Trainings (Admin)
async function seiteTrainings(bearbeiteId) {
  const admin = istAdmin();
  const gruppen = await q(sb.from('groups').select('*').order('name'));
  await ladeProfile();
  const trainings = await q(sb.from('trainings').select('*, orte(name), training_groups(group_id), training_trainer(user_id)').order('weekday').order('start_time'));
  const orte = await q(sb.from('orte').select('*').order('name'));
  const jahr = new Date().getFullYear();
  const gname = (id) => (gruppen.find((g) => g.id === id) || {}).name || '?';
  main().innerHTML = `<h1>Trainings</h1>
    <p class="hinweis">${APP.prae ? 'Die PRAE pro Training legst du unter „Trainerklassen“ fest. ' : ''}Ein angelegtes Training wird ab heute jede Woche bis Jahresende in die Einteilung übernommen.
      Änderungen gelten für alle zukünftigen Termine. Vergangene und archivierte Termine bleiben unverändert.</p>
    <p><button id="trNeu">+ Neues Training</button></p><div id="trForm"></div>
    ${trainings.length ? `<table><thead><tr><th>Wochentag</th><th>Zeit</th><th>Ort</th><th>Gruppen</th><th>Fixe Trainer:innen</th><th></th></tr></thead><tbody>
      ${trainings.map((t) => `<tr data-id="${t.id}"><td>${WOCHENTAGE[t.weekday - 1]}</td><td>${zeit(t.start_time)}–${zeit(t.end_time)}</td>
        <td>${esc(t.orte?.name || '')}</td><td>${esc(t.training_groups.map((x) => gname(x.group_id)).join(', '))}</td>
        <td>${esc((t.training_trainer || []).map((x) => name(x.user_id)).join(', ')) || '<span class="leer">–</span>'}</td>
        <td><button class="zweit klein-btn" data-bearb>Bearbeiten</button> <button class="zweit klein-btn" data-loe>Löschen</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="leer">Noch keine Trainings.</p>'}
    <h2>Neues Jahr</h2>
    <div class="karte"><div class="zeile"><label for="jahrNeu" style="margin:0">Termine aller Trainings erzeugen für das Jahr</label>
      <input id="jahrNeu" type="number" value="${jahr + 1}" min="${jahr}" style="width:7rem"><button id="jahrLos">Erzeugen</button></div></div>`;

  const formular = (t = {}) => {
    const gew = (t.training_groups || []).map((x) => x.group_id);
    const fixT = (t.training_trainer || []).map((x) => x.user_id);
    $('#trForm').innerHTML = `<div class="karte"><form id="fTr"><h2 style="margin-top:0">${t.id ? 'Training bearbeiten' : 'Neues Training'}</h2>
      <div class="raster">
        <div><label for="trWt">Wochentag</label><select id="trWt">${WOCHENTAGE.map((w, i) => `<option value="${i + 1}" ${t.weekday === i + 1 ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
        <div><label for="trVon">Uhrzeit von</label><input id="trVon" type="time" required value="${zeit(t.start_time)}"></div>
        <div><label for="trBis">Uhrzeit bis</label><input id="trBis" type="time" required value="${zeit(t.end_time)}"></div>
      </div>
      <label for="trOrt">Ort</label><select id="trOrt" required><option value="">– Ort auswählen –</option>
        ${orte.map((o) => `<option value="${o.id}" ${t.ort_id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
      ${orte.length ? '' : '<p class="klein fehler">Lege zuerst unter „Trainingsorte“ einen Ort an.</p>'}
      <label>Welche Gruppe(n) trainieren?</label>
      <div>${gruppen.length ? gruppen.map((g) => `<label class="check"><input type="checkbox" name="trGr" value="${g.id}" ${gew.includes(g.id) ? 'checked' : ''}>${esc(g.name)}</label>`).join('') : '<span class="leer">Lege zuerst unter „Gruppen“ Gruppen an.</span>'}</div>
      <label>Fixe Trainer:innen</label>
      <p class="klein" style="margin-top:0">Werden automatisch in alle zukünftigen Termine eingeteilt (außer sie sind an dem Tag abwesend oder haben eine fixe Absage).
        Bereits eingeteilte Trainer:innen und Notizen bleiben erhalten. Wird jemand entfernt, wird er/sie aus den zukünftigen Terminen ausgetragen.</p>
      <div class="trainer-haken">${trainerListe().map((p) => `<label class="check"><input type="checkbox" name="trTr" value="${p.id}" ${fixT.includes(p.id) ? 'checked' : ''}>${esc(p.username)}</label>`).join('') || '<span class="leer">keine Trainer:innen</span>'}</div>
      <label for="trJahr">Termine erzeugen für das Kalenderjahr</label><input id="trJahr" type="number" value="${jahr}" min="${jahr}" style="max-width:8rem">
      ${t.id ? '<p class="warnung">Änderungen werden in alle zukünftigen Termine übernommen. Wird der Wochentag geändert, werden die Termine verschoben: Einteilungen und Notizen bleiben, die Verfügbarkeits-Meldungen werden zurückgesetzt.</p>' : ''}
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="trAbbr">Abbrechen</button></p></form></div>`;
    $('#trAbbr').onclick = () => { $('#trForm').innerHTML = ''; };
    $('#fTr').onsubmit = async (e) => {
      e.preventDefault();
      if (!admin) return nurAnsicht();
      try {
        await q(sb.rpc('speichere_training', {
          p_id: t.id || null, p_weekday: Number($('#trWt').value), p_start: $('#trVon').value, p_end: $('#trBis').value,
          p_ort: $('#trOrt').value,
          p_groups: $$('input[name=trGr]:checked').map((x) => x.value), p_jahr: Number($('#trJahr').value),
          p_trainer: $$('input[name=trTr]:checked').map((x) => x.value),
        }));
        toast('Training gespeichert'); seiteTrainings();
      } catch (err) { fehler(err); }
    };
    $('#trForm').scrollIntoView({ behavior: 'smooth' });
  };
  $('#trNeu').onclick = () => formular();
  if (bearbeiteId) formular(trainings.find((t) => t.id === bearbeiteId));
  $$('tr[data-id]').forEach((tr) => {
    const t = trainings.find((x) => x.id === tr.dataset.id);
    $('[data-bearb]', tr).onclick = () => formular(t);
    $('[data-loe]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm('Training löschen? Alle zukünftigen Termine verschwinden aus der Einteilung. Das Archiv bleibt erhalten.')) return;
      try { await q(sb.rpc('loesche_training', { p_id: t.id })); seiteTrainings(); } catch (err) { fehler(err); }
    };
  });
  $('#jahrLos').onclick = async () => {
    if (!admin) return nurAnsicht();
    try { const n = await q(sb.rpc('erzeuge_jahr', { p_jahr: Number($('#jahrNeu').value) })); toast(`${n} Termine erzeugt`); } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Trainingsorte (Admin)
async function seiteOrte() {
  const admin = istAdmin();
  const orte = await q(sb.from('orte').select('*').order('name'));
  main().innerHTML = `<h1>Trainingsorte</h1>
    <p class="klein">Diese Orte stehen beim Anlegen von Trainings zur Auswahl. Eine Umbenennung gilt auch für alle offenen Termine.</p>
    <div class="karte"><form id="fOrt" class="zeile"><input id="ortName" placeholder="${esc(PH.ort)}" required style="flex:1">
      <button type="submit">Anlegen</button></form></div>
    ${orte.length ? orte.map((o) => `<div class="karte zeile" data-id="${o.id}"><input value="${esc(o.name)}" style="flex:1" data-name>
      <button class="zweit klein-btn" data-speichern>Umbenennen</button><button class="zweit klein-btn" data-loe>Löschen</button></div>`).join('') : '<p class="leer">Noch keine Orte.</p>'}`;
  $('#fOrt').onsubmit = async (e) => {
    e.preventDefault();
    if (!admin) return nurAnsicht();
    try { await q(sb.from('orte').insert({ name: $('#ortName').value.trim() })); seiteOrte(); } catch (err) { fehler(err); }
  };
  $$('[data-id]').forEach((k) => {
    const id = k.dataset.id;
    $('[data-speichern]', k).onclick = async () => {
      if (!admin) return nurAnsicht();
      try { await q(sb.from('orte').update({ name: $('[data-name]', k).value.trim() }).eq('id', id)); toast('Gespeichert'); } catch (err) { fehler(err); }
    };
    $('[data-loe]', k).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm('Ort löschen?')) return;
      try { await q(sb.from('orte').delete().eq('id', id)); seiteOrte(); }
      catch (err) { if (/foreign key/i.test(err.message || '')) toast('Dieser Ort wird noch von einem Training verwendet. Ändere oder lösche zuerst das Training.', 5000); else fehler(err); }
    };
  });
}

// ------------------------------------------------------------------ Trainerklassen & PRAE (Admin)
async function seiteKlassen() {
  const admin = istAdmin();
  await ladeKlassen();
  await ladeProfile();
  const anzahl = (id) => S.profile.filter((p) => p.trainerklasse === id).length;
  main().innerHTML = `<h1>Trainerklassen & PRAE</h1>
    <p class="hinweis">Der Betrag ist die PRAE pro Training für alle Trainer:innen dieser Klasse.
      Eine Änderung gilt für alle Trainings ab heute. Vergangene und archivierte Trainings behalten ihren Betrag.
      Die Trainer:innen wählen ihre Klasse bei der Registrierung und können sie im Profil ändern.</p>
    <table><thead><tr><th>Reihenfolge</th><th>Bezeichnung</th><th>PRAE pro Training (€)</th><th>Personen</th><th></th></tr></thead><tbody>
    ${S.klassen.map((k) => `<tr data-id="${k.id}">
      <td><input type="number" value="${k.sortierung}" data-sort style="width:5rem"></td>
      <td style="width:55%"><input value="${esc(k.name)}" data-name></td>
      <td><input type="number" min="0" step="0.01" value="${k.prae}" data-prae style="width:7rem"></td>
      <td>${anzahl(k.id)}</td>
      <td><button class="klein-btn" data-speichern>Speichern</button> <button class="zweit klein-btn" data-loe>Löschen</button></td></tr>`).join('')}
    </tbody></table>
    <h2>Neue Trainerklasse</h2>
    <div class="karte"><form id="fKl"><div class="raster">
      <div><label for="klName">Bezeichnung</label><input id="klName" required placeholder="z. B. Lehrwart:in und 3. Dan"></div>
      <div><label for="klPrae">PRAE pro Training (€)</label><input id="klPrae" type="number" min="0" step="0.01" required value="17"></div>
      <div><label for="klSort">Reihenfolge</label><input id="klSort" type="number" value="${S.klassen.length + 1}"></div>
    </div><p><button type="submit">Anlegen</button></p></form></div>`;
  $('#fKl').onsubmit = async (e) => {
    e.preventDefault();
    if (!admin) return nurAnsicht();
    try {
      await q(sb.from('trainerklassen').insert({ name: $('#klName').value.trim(), prae: Number($('#klPrae').value), sortierung: Number($('#klSort').value) || 0 }));
      toast('Trainerklasse angelegt'); seiteKlassen();
    } catch (err) { fehler(err); }
  };
  $$('tr[data-id]').forEach((tr) => {
    const id = Number(tr.dataset.id);
    $('[data-speichern]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      const d = { name: $('[data-name]', tr).value.trim(), prae: Number($('[data-prae]', tr).value), sortierung: Number($('[data-sort]', tr).value) || 0 };
      if (!d.name) return toast('Bitte eine Bezeichnung eingeben.');
      try { await q(sb.from('trainerklassen').update(d).eq('id', id)); toast('Gespeichert – gilt für alle Trainings ab heute'); seiteKlassen(); } catch (err) { fehler(err); }
    };
    $('[data-loe]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      const n = anzahl(id);
      if (!confirm(n ? `${n} Person(en) haben diese Klasse. Sie haben danach keine Trainerklasse mehr und müssen im Profil eine neue wählen. Trotzdem löschen?` : 'Trainerklasse löschen?')) return;
      try { await q(sb.from('trainerklassen').delete().eq('id', id)); seiteKlassen(); } catch (err) { fehler(err); }
    };
  });
}

// ------------------------------------------------------------------ Sperrfristen (Admin)
async function seiteSperrfristen() {
  const admin = istAdmin();
  S.einst = await q(sb.from('einstellungen').select('*').eq('id', 1).single());
  const FELDER = [
    ['verfuegbarkeit', 'Verfügbarkeit ändern', 'Tage vor dem Training', 0, 60,
      'Bis wie viele Tage vor dem Training darf man „Kann / Vielleicht / Kann nicht“ noch ändern? Unabhängig davon geht es nicht mehr, sobald man eingeteilt ist. 0 = bis zum Trainingstag.'],
    ['abwesenheit', 'Abwesenheit trotz Einteilung', 'Tage vor dem Training', 0, 90,
      'Wer eingeteilt ist, kann sich über eine Abwesenheit nur bis so viele Tage vorher austragen. Danach gibt es den Hinweis, in der Trainer-WA-Gruppe Bescheid zu geben.'],
    ['veranstaltung', 'Selbst an- und abmelden bei Veranstaltungen', 'Tage vor der Veranstaltung', 0, 90,
      'Bis wann sich Trainer:innen selbst an- oder abmelden können (Planer:innen jederzeit). 0 = bis zum Veranstaltungstag.'],
    ['kurzfristig', '„Kurzfristig“ für E-Mails', 'Tage ab heute', 0, 14,
      'Einteilungen, Austragungen und Absagen in diesem Zeitraum lösen eine Sofort-E-Mail aus (2 = heute bis übermorgen).'],
    ['mail_minuten', 'Wartezeit für Sofort-E-Mails', 'Minuten', 1, 120,
      'So lange wartet die App, bevor sie eine Sofort-E-Mail verschickt. In dieser Zeit lässt sich eine Absage noch zurücknehmen (die Einteilung wird dann wiederhergestellt).'],
    ['fix_monate', 'Fixe Absagen bestätigen', 'Monate', 1, 24,
      'Nach so vielen Monaten müssen fixe Absagen bestätigt werden, sonst gelten sie nicht mehr.'],
  ];
  main().innerHTML = `<h1>Sperrfristen</h1>
    <p class="hinweis">Hier stellst du alle Fristen der App ein. Änderungen gelten sofort für alle.</p>
    <form id="fFrist">${FELDER.map(([id, titel, einheit, min, max, text]) => `<div class="karte">
      <label for="f_${id}" style="margin-top:0"><b>${esc(titel)}</b></label>
      <div class="zeile"><input id="f_${id}" type="number" min="${min}" max="${max}" value="${frist(id)}" style="width:6rem" required> <span>${esc(einheit)}</span>
        <span class="klein">(Standard: ${FRIST_STANDARD[id]})</span></div>
      <p class="klein" style="margin-bottom:0">${esc(text)}</p></div>`).join('')}
      <p><button type="submit">Speichern</button></p></form>`;
  $('#fFrist').onsubmit = async (e) => {
    e.preventDefault();
    if (!admin) return nurAnsicht();
    const daten = {};
    FELDER.forEach(([id, , , min, max]) => { daten['frist_' + id] = Math.min(max, Math.max(min, Math.round(Number($('#f_' + id).value) || 0))); });
    try { await q(sb.from('einstellungen').update(daten).eq('id', 1)); Object.assign(S.einst, daten); toast('Sperrfristen gespeichert'); seiteSperrfristen(); }
    catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Start (Dashboard)
async function seiteStart() {
  main().innerHTML = '<h1>Start</h1><p class="laden">Lädt …</p>';
  const jetzt = new Date(), h = heute(), bis14 = iso(plusTage(jetzt, 14));
  const jahrVon = `${jetzt.getFullYear()}-01-01`, jahrBis = `${jetzt.getFullYear()}-12-31`;
  const monat = h.slice(0, 7);
  const ein = await q(sb.from('assignments').select('gruppe, sessions!inner(id, date, start_time, end_time, location, group_names, abgesagt, notiz)')
    .eq('user_id', S.me.id).gte('sessions.date', jahrVon).lte('sessions.date', bis14 > jahrBis ? bis14 : jahrBis));
  const liste = ein.map((a) => ({ ...a.sessions, gruppe: a.gruppe }));
  // Veranstaltungen der nächsten 14 Tage (alle, eigene Anmeldung markiert)
  const evs = await q(sb.from('events').select('id, name, date, start_time, end_time, location, prae, event_registrations(user_id)')
    .eq('archived', false).eq('abgesagt', false).gte('date', h).lte('date', bis14).order('date').order('start_time', { nullsFirst: true }));
  const gueltig = liste.filter((s) => !s.abgesagt);
  const zaehle = (von, bis) => ({
    gehalten: gueltig.filter((s) => s.date >= von && s.date <= bis && s.date < h).length,
    eingetragen: gueltig.filter((s) => s.date >= von && s.date <= bis && s.date >= h).length,
  });
  const mo = zaehle(monat + '-01', monat + '-31'), ja = zaehle(jahrVon, jahrBis);
  const naechste = liste.filter((s) => s.date >= h && s.date <= bis14).sort((a, b) => (a.date + a.start_time).localeCompare(b.date + b.start_time));
  const monatsname = jetzt.toLocaleDateString('de-AT', { month: 'long' });
  main().innerHTML = `<h1>Meine Übersicht</h1>
    <div class="kacheln">
      <div class="kachel"><div class="zahl">${mo.gehalten}</div><div class="klein">Trainings gehalten im ${esc(monatsname)}</div></div>
      <div class="kachel"><div class="zahl">${mo.eingetragen}</div><div class="klein">noch eingeteilt im ${esc(monatsname)}</div></div>
      <div class="kachel"><div class="zahl">${ja.gehalten}</div><div class="klein">Trainings gehalten ${jetzt.getFullYear()}</div></div>
      <div class="kachel"><div class="zahl">${ja.eingetragen}</div><div class="klein">noch eingeteilt ${jetzt.getFullYear()}</div></div>
    </div>
    <h2>Deine nächsten Trainings (14 Tage)</h2>
    ${naechste.length ? naechste.map((s) => `<div class="karte ${s.abgesagt ? 'abgesagt' : ''}">
      <div class="zeile"><div class="wachsen"><div class="datum">${esc(terminText(s))}${s.abgesagt ? ABGESAGT_CHIP : ''}</div>
      <div class="klein">${esc(s.location)} · ${gruppenText(s)}${s.gruppe ? ` · <b>du: ${esc(s.gruppe)}</b>` : ''}</div>
      ${s.notiz ? `<div class="notiz">${ico('notiz')}<span>${esc(s.notiz)}</span></div>` : ''}</div></div></div>`).join('')
      : '<p class="leer">In den nächsten 14 Tagen bist du nicht eingeteilt.</p>'}
    <p><a href="#einteilung">Zur ganzen Einteilung →</a></p>
    <h2>Nächste Veranstaltungen (14 Tage)</h2>
    ${evs.length ? evs.map((ev) => {
      const ich = (ev.event_registrations || []).some((x) => x.user_id === S.me.id);
      const n = (ev.event_registrations || []).length;
      return `<div class="karte"><div class="zeile"><div class="wachsen">
        <div class="datum">${esc(ev.name)}${ich ? ' <span class="chip ja">angemeldet</span>' : ''}</div>
        <div class="klein">${esc(datumText(ev.date))}${ev.start_time ? ' · ' + evZeit(ev) : ''}${ev.location ? ' · ' + esc(ev.location) : ''}
          · ${n} ${n === 1 ? 'Person' : 'Personen'} angemeldet</div></div>
        <a class="btn zweit klein-btn" href="#veranstaltungen">Details</a></div></div>`;
    }).join('') : '<p class="leer">In den nächsten 14 Tagen gibt es keine Veranstaltungen.</p>'}
    <p><a href="#veranstaltungen">Alle Veranstaltungen →</a></p>`;
}

// ------------------------------------------------------------------ Benachrichtigungen nach der Anmeldung
async function benachrichtigungen() {
  const vorher = S.vorher;
  if (popupAn('teonet')) { try { await TeoNet.nachrichten(zeigeModal); } catch (e) { console.error(e); } }
  try {
    // 1) neu eingeteilt
    if (istTrainer() && popupAn('einteilung')) {
      const neu = await q(sb.from('assignments').select('gruppe, created_at, sessions!inner(date, start_time, end_time, group_names, archived)')
        .eq('user_id', S.me.id).gt('created_at', vorher).eq('sessions.archived', false).gte('sessions.date', heute()));
      if (neu.length) {
        neu.sort((a, b) => (a.sessions.date + a.sessions.start_time).localeCompare(b.sessions.date + b.sessions.start_time));
        await zeigeModal('Neue Einteilungen', `<p><b>Du wurdest seit deiner letzten Anmeldung eingeteilt:</b></p>
          <ul class="liste">${neu.map((a) => `<li>${esc(terminText(a.sessions))} – ${esc(a.sessions.group_names.join(', ') || 'Training')}${a.gruppe ? ` (du: ${esc(a.gruppe)})` : ''}</li>`).join('')}</ul>
          <p><a href="#einteilung" data-weiter>Zur Einteilung →</a></p>`, (el, zu) => { $('[data-weiter]', el).onclick = () => zu(); });
      }
    }
    // 2) neue Registrierungen (Admins)
    if (istAdmin() && popupAn('registrierung')) {
      const neueUser = S.profile.filter((p) => p.created_at > vorher && p.id !== S.me.id);
      if (neueUser.length) {
        await zeigeModal('Neue Registrierungen', `<p>Seit deiner letzten Anmeldung haben sich registriert:</p>
          <ul class="liste">${neueUser.map((p) => `<li>${esc(p.username)}</li>`).join('')}</ul>
          <p><button data-rollen>Zu den Rollen</button></p>`, (el, zu) => { $('[data-rollen]', el).onclick = () => { location.hash = '#benutzer'; zu(); }; });
      }
    }
    // 3) Nachrichten (z. B. an Planer:innen: jemand hat sich ausgetragen)
    //    Nachrichten von Planer:innen immer; andere je nach Popup-Einstellung; vergangene Tage nicht mehr
    const alle = await q(sb.from('nachrichten').select('*').eq('empfaenger', S.me.id).eq('gelesen', false).order('erstellt'));
    const nachr = alle.filter((n) => (n.art || 'info') === 'planer' || ((!n.bezug_datum || n.bezug_datum >= heute()) && popupAn(n.art || 'info')));
    if (nachr.length) {
      const vonPlaner = nachr.some((n) => n.art === 'planer');
      await zeigeModal(vonPlaner ? 'Nachricht' : 'Nachrichten', `<ul class="liste">${nachr.map((n) => `<li><span class="klein">${esc(new Date(n.erstellt).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' }))}</span><br><span style="white-space:pre-wrap">${esc(n.text)}</span></li>`).join('')}</ul>
        ${darfPlanen() && nachr.some((n) => n.art === 'austragung' || n.art === 'info') ? '<p><button data-planen>Zu „Einteilung planen“</button></p>' : '<p><button data-ok>OK</button></p>'}`,
      (el, zu) => { const b = $('[data-planen]', el); if (b) b.onclick = () => { location.hash = '#planen'; zu(); }; const o = $('[data-ok]', el); if (o) o.onclick = () => zu(); });
    }
    if (alle.length) await q(sb.from('nachrichten').update({ gelesen: true }).in('id', alle.map((n) => n.id)));
    // 4) fixe Absagen bestätigen
    if (istTrainer() && popupAn('fixe_absagen')) {
      const fix = await ladeFix(true);
      if (fix.some((f) => !fixGueltig(f))) {
        await zeigeModal('Fixe Absagen bestätigen', `<p>Deine fixen Absagen sind älter als ${frist('fix_monate')} Monate und gelten erst wieder, wenn du sie bestätigst.
          Passe sie bei Bedarf an und tippe dann auf „Alle fixen Absagen bestätigen“.</p><div data-fixbox></div>`,
        (el, zu) => fixEditor($('[data-fixbox]', el), true, (art) => { if (art === 'bestaetigt') setTimeout(zu, 400); }));
      }
    }
    await q(sb.rpc('markiere_gesehen'));
  } catch (e) { console.error(e); }
}

// ------------------------------------------------------------------ Start
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { S.me = null; return seiteAnmeldung(); }
  // TeoNet: Konto gesperrt? Passwort neu? Zugang zu dieser App?
  let st;
  try { st = await TeoNet.status(); }
  catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; return; }
  if (!st.konto) { main().innerHTML = '<p class="fehler">Zu deinem Login gibt es kein TeoNet-Konto. Bitte wende dich an eine:n Superadmin.</p>'; return; }
  if (!st.konto.aktiv) { await sb.auth.signOut(); S.me = null; return seiteAnmeldung('login', 'Dein TeoNet-Konto ist gesperrt. Bitte wende dich an eine:n Superadmin.'); }
  if (st.konto.passwort_aendern) { S.me = null; return TeoNet.passwortSeite(st.konto); }
  if (!st.mitglied) { S.me = null; return TeoNet.zugangSeite(st.konto); }
  if (st.mitglied.status === 'beantragt') { S.me = null; return TeoNet.warteSeite(st.konto); }
  S.konto = st.konto;
  S.me = { id: session.user.id, roles: [] };
  try { await ladeProfile(); await ladeKlassen(); } catch (e) { fehler(e); }
  try { S.einst = await q(sb.from('einstellungen').select('*').eq('id', 1).maybeSingle()); } catch (e) { S.einst = null; }
  if (!S.me.username) { // Profil fehlt (z. B. Trigger nicht eingerichtet)
    main().innerHTML = '<p class="fehler">Dein Profil wurde nicht gefunden. Bitte wende dich an eine:n Admin.</p>';
    return;
  }
  if (S.me.aktiv === false) { await sb.auth.signOut(); S.me = null; return seiteAnmeldung('login', INAKTIV_TEXT); }
  S.vorher = S.me.zuletzt_gesehen || new Date().toISOString();
  $('#kopf').hidden = false; $('#nav').hidden = false;
  if (!hatRolle()) location.hash = '#profil';
  else if (!location.hash) location.hash = '#start';
  await route();
  benachrichtigungen();
}

$('#menuBtn').onclick = () => $('#nav').classList.toggle('offen');
window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT' && S.me) { S.me = null; seiteAnmeldung(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
