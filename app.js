/* Karate Einteilung – PWA (Supabase + GitHub Pages) */
'use strict';

const CFG = window.KARATE_CONFIG;
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

// ------------------------------------------------------------------ Zustand
const S = {
  me: null,            // eigenes Profil (profiles)
  profile: [],         // alle Profile
  zeitraum: { modus: 'woche', anker: new Date() },
  offen: new Set(),    // aufgeklappte Termine
};

const ROLLEN = [
  ['trainer', 'Trainer:in'], ['planer', 'Planer:in'], ['admin', 'Admin'], ['beobachter', 'Beobachter:in'],
];
const ROLLENNAME = Object.fromEntries(ROLLEN);
const WOCHENTAGE = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const WT_KURZ = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TAETIGKEITEN = [
  ['sportler', 'Sportler:in'], ['trainer', 'Trainer:in'], ['lehrwart', 'Lehrwart:in / Instruktor:in'],
  ['uebungsleiter', 'Übungsleiter:in'], ['masseur', 'Masseur:in'], ['sportarzt', 'Sportarzt / Sportärztin'],
  ['zeugwart', 'Zeugwart:in'], ['schiedsrichter', 'Schieds- / Kampfrichter:in'], ['rennleiter', 'Rennleiter:in'],
];
const STATUSNAME = { ja: 'Kann', vielleicht: 'Vielleicht', nein: 'Kann nicht' };
const KLASSEN = [
  'Übungsleiter:in und 1. Kyu oder 1. Dan',
  'Lehrwart:in und 1. Dan oder Übungsleiter:in und 2. Dan',
  'Lehrwart:in und 2. Dan oder Übungsleiter:in und 3. Dan aufwärts',
  'mindestens Lehrwart:in und ab 4. Dan',
];
const klasseText = (k) => (k ? `Klasse ${k}: ${KLASSEN[k - 1]}` : 'keine Trainerklasse angegeben');
const klasseOptionen = (gew) => KLASSEN.map((t, i) => `<option value="${i + 1}" ${gew === i + 1 ? 'selected' : ''}>Klasse ${i + 1}: ${t}</option>`).join('');
// PRAE-Betrag eines Trainings für eine Trainerklasse (ohne Klasse: Klasse 1)
const satz = (s, k) => Number((s.prae_saetze || [])[(k || 1) - 1] || 0);

// ------------------------------------------------------------------ Hilfen
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const main = () => $('#main');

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
function terminText(s) { return `${datumText(s.date)} · ${zeit(s.start_time)}–${zeit(s.end_time)}`; }

// Benutzername -> interne E-Mail (Hex-codiert, damit Umlaute und Leerzeichen gehen)
function emailVon(name) {
  const bytes = new TextEncoder().encode(name.trim().toLowerCase());
  return 'u' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('') + '@' + CFG.EMAIL_DOMAIN;
}

const hat = (r) => !!S.me && S.me.roles.includes(r);
const hatRolle = () => !!S.me && S.me.roles.length > 0;
const istTrainer = () => hat('trainer');
const darfPlanen = () => hat('planer') || hat('admin');
const istAdmin = () => hat('admin');
const istBeob = () => hat('beobachter');
const sichtAlles = () => hat('planer') || hat('admin') || hat('beobachter');

function nurAnsicht() { toast('Nur Ansicht – als Beobachter:in kannst du hier nichts ändern.'); }
const name = (id) => (S.profile.find((p) => p.id === id) || {}).username || '(gelöscht)';
const trainerListe = () => S.profile.filter((p) => p.roles.includes('trainer')).sort((a, b) => a.username.localeCompare(b.username, 'de'));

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
  S.profile = await q(sb.from('profiles').select('id, username, roles, planner_override, archive_override, trainerklasse').order('username'));
  S.me = S.profile.find((p) => p.id === S.me?.id) || S.me;
}
async function ladeTermine(archiviert, mitVerfuegbarkeit) {
  const [v, b] = zeitraumGrenzen();
  const felder = '*, assignments(user_id, klasse)' + (mitVerfuegbarkeit ? ', availability(user_id, status)' : '');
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
  { id: 'einteilung', titel: 'Einteilungsplan', gruppe: 'Allgemein', sicht: () => hatRolle(), render: seiteEinteilung },
  { id: 'veranstaltungen', titel: 'Veranstaltungen', gruppe: 'Allgemein', sicht: () => hatRolle(), render: seiteVeranstaltungen },
  { id: 'verfuegbarkeit', titel: 'Meine Verfügbarkeit', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteVerfuegbarkeit },
  { id: 'abwesenheiten', titel: 'Meine Abwesenheiten', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteAbwesenheiten },
  { id: 'uebersicht', titel: 'Meine Übersicht', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seiteUebersicht },
  { id: 'prae', titel: 'PRAE-Dokument erstellen', gruppe: 'Trainer:in', sicht: () => istTrainer() || istBeob(), render: seitePrae },
  { id: 'planung', titel: 'Verfügbarkeitsübersicht', gruppe: 'Planung', sicht: () => sichtAlles(), render: seitePlanung },
  { id: 'archiv', titel: 'Archiv', gruppe: 'Planung', sicht: () => sichtAlles(), render: seiteArchiv },
  { id: 'benutzer', titel: 'Benutzer:innen & Rollen', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteBenutzer },
  { id: 'gruppen', titel: 'Gruppen', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteGruppen },
  { id: 'trainings', titel: 'Trainings', gruppe: 'Admin', sicht: () => istAdmin() || istBeob(), render: seiteTrainings },
  { id: 'profil', titel: 'Profil', gruppe: 'Konto', sicht: () => true, render: seiteProfil },
];

function zeichneNav(aktiv) {
  const nav = $('#nav');
  let html = '', gruppe = '';
  SEITEN.filter((s) => s.sicht()).forEach((s) => {
    if (s.gruppe !== gruppe) { gruppe = s.gruppe; html += `<div class="gruppe">${esc(gruppe)}</div>`; }
    html += `<a href="#${s.id}" class="${s.id === aktiv ? 'aktiv' : ''}">${esc(s.titel)}</a>`;
  });
  html += `<a href="anleitung.html" target="_blank" rel="noopener">Anleitung</a>`;
  html += `<button id="abmelden">Abmelden</button>`;
  nav.innerHTML = html;
  $('#abmelden').onclick = async () => { await sb.auth.signOut(); location.hash = ''; start(); };
  $$('a', nav).forEach((a) => a.addEventListener('click', () => nav.classList.remove('offen')));
}

async function route() {
  if (!S.me) return;
  let id = location.hash.slice(1);
  const erlaubt = SEITEN.filter((s) => s.sicht());
  let seite = erlaubt.find((s) => s.id === id) || erlaubt[0];
  zeichneNav(seite.id);
  $('#wer').textContent = S.me.username + (S.me.roles.length ? ' · ' + S.me.roles.map((r) => ROLLENNAME[r]).join(', ') : '');
  try { await seite.render(); } catch (e) { main().innerHTML = `<p class="fehler">${esc(e.message || e)}</p>`; console.error(e); }
}

// ------------------------------------------------------------------ Anmeldung / Registrierung
function seiteAnmeldung(modus = 'login') {
  $('#kopf').hidden = true; $('#nav').hidden = true;
  main().innerHTML = `<div class="anmelde karte">
    <h1>🥋 ${esc(CFG.APP_NAME)}</h1>
    <div class="tabs">
      <button id="tLogin" class="${modus === 'login' ? 'an' : ''}">Anmelden</button>
      <button id="tReg" class="${modus === 'reg' ? 'an' : ''}">Neu registrieren</button>
    </div>
    <form id="fAuth" autocomplete="on">
      <label for="aName">Benutzername</label>
      <input id="aName" autocomplete="username" required maxlength="30">
      <label for="aPin">PIN (6 Ziffern)</label>
      <input id="aPin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required
        autocomplete="${modus === 'login' ? 'current-password' : 'new-password'}">
      ${modus === 'reg' ? `<label for="aPin2">PIN wiederholen</label>
      <input id="aPin2" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="new-password">
      <label for="aKlasse">Trainerklasse</label>
      <select id="aKlasse" required><option value="">– bitte auswählen –</option>${klasseOptionen()}</select>
      <p class="klein">Der Benutzername ist dein Anzeigename in der Einteilung. Nach der Registrierung vergibt ein:e Admin deine Rollen.</p>` : ''}
      <p style="margin-top:1rem"><button type="submit">${modus === 'login' ? 'Anmelden' : 'Registrieren'}</button></p>
      <p id="aFehler" class="fehler"></p>
    </form></div>`;
  $('#tLogin').onclick = () => seiteAnmeldung('login');
  $('#tReg').onclick = () => seiteAnmeldung('reg');
  $('#fAuth').onsubmit = async (e) => {
    e.preventDefault();
    const n = $('#aName').value.trim(), pin = $('#aPin').value;
    const f = $('#aFehler'); f.textContent = '';
    if (!/^\d{6}$/.test(pin)) { f.textContent = 'Die PIN muss aus genau 6 Ziffern bestehen.'; return; }
    if (n.length < 2 || new TextEncoder().encode(n).length > 30) { f.textContent = 'Der Benutzername muss 2 bis 30 Zeichen lang sein.'; return; }
    try {
      if (modus === 'reg') {
        if (pin !== $('#aPin2').value) { f.textContent = 'Die PINs stimmen nicht überein.'; return; }
        const klasse = $('#aKlasse').value;
        if (!klasse) { f.textContent = 'Bitte deine Trainerklasse auswählen.'; return; }
        const { data, error } = await sb.auth.signUp({ email: emailVon(n), password: pin, options: { data: { username: n, trainerklasse: klasse } } });
        if (error) {
          if (/registered|exists/i.test(error.message)) throw new Error('Dieser Benutzername ist schon vergeben.');
          throw error;
        }
        if (!data.session) throw new Error('Registrierung angelegt, aber keine Anmeldung möglich. In Supabase muss „Confirm email“ ausgeschaltet sein.');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: emailVon(n), password: pin });
        if (error) throw new Error('Benutzername oder PIN ist falsch.');
      }
      await start();
    } catch (err) { f.textContent = err.message || String(err); }
  };
}

// ------------------------------------------------------------------ Einteilungsplan
async function seiteEinteilung() {
  const edit = darfPlanen();
  const zeigeAuswahl = edit || istBeob();
  main().innerHTML = '<h1>Einteilungsplan</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const termine = await ladeTermine(false, zeigeAuswahl);
  const abw = zeigeAuswahl ? await ladeAbwesenheiten(false) : [];
  const ueber = S.me.planner_override;

  let html = '<h1>Einteilungsplan</h1>';
  if (zeigeAuswahl) {
    html += `<label class="schalter"><input type="checkbox" id="ueber" ${ueber ? 'checked' : ''}>
      <span><b>Überschreiben</b> – alle Trainer:innen in der Auswahl anzeigen (nicht nur Zusagen)</span></label>`;
  }
  html += zeitraumHtml();
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const ein = s.assignments.map((a) => a.user_id);
    const offen = S.offen.has(s.id);
    html += `<div class="karte termin" data-id="${s.id}">
      <div class="zeile"><div class="wachsen">
        <div class="datum">${esc(terminText(s))}</div>
        <div class="klein">${esc(s.location)} · ${esc(s.group_names.join(', ') || 'ohne Gruppe')}</div></div>
        <span class="chip ${ein.includes(S.me.id) ? 'ich' : ''}">${ein.length} eingeteilt</span></div>`;
    if (offen) {
      html += '<div class="details">';
      html += ein.length ? ein.map((u) => `<div class="zeile"><span class="wachsen">${esc(name(u))}${u === S.me.id ? ' (du)' : ''}</span>
          ${zeigeAuswahl ? `<button class="zweit klein-btn" data-raus="${u}">Austragen</button>` : ''}</div>`).join('')
        : '<p class="leer">Noch niemand eingeteilt.</p>';
      if (zeigeAuswahl) {
        const zusagen = new Set(s.availability.filter((a) => a.status === 'ja').map((a) => a.user_id));
        const kandidaten = trainerListe().filter((p) => !ein.includes(p.id) &&
          (ueber || (zusagen.has(p.id) && !abwesend(abw, p.id, s.date))));
        html += `<label>Trainer:in eintragen</label><select data-rein>
          <option value="">${kandidaten.length ? '– auswählen –' : (ueber ? 'keine weiteren Trainer:innen' : 'keine Zusagen')}</option>
          ${kandidaten.map((p) => `<option value="${p.id}">${esc(p.username)}${zusagen.has(p.id) ? ' ✓' : ''}</option>`).join('')}</select>`;
        if (istAdmin() || istBeob()) html += `<p><button class="zweit klein-btn" data-loeschen>Termin entfernen (z. B. Feiertag)</button></p>`;
      }
      html += '</div>';
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seiteEinteilung);

  const ue = $('#ueber');
  if (ue) ue.onchange = async () => {
    if (!edit) { ue.checked = !ue.checked; return nurAnsicht(); }
    try { await q(sb.rpc('setze_ueberschreiben', { art: 'planer', wert: ue.checked })); S.me.planner_override = ue.checked; seiteEinteilung(); } catch (e) { fehler(e); }
  };
  $$('.termin').forEach((k) => {
    const id = k.dataset.id;
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      S.offen.has(id) ? S.offen.delete(id) : S.offen.add(id);
      seiteEinteilung();
    });
    const sel = $('[data-rein]', k);
    if (sel) sel.onchange = async () => {
      if (!sel.value) return;
      if (!edit) { sel.value = ''; return nurAnsicht(); }
      try { await q(sb.from('assignments').insert({ session_id: id, user_id: sel.value })); seiteEinteilung(); } catch (e) { fehler(e); }
    };
    $$('[data-raus]', k).forEach((b) => b.onclick = async () => {
      if (!edit) return nurAnsicht();
      try { await q(sb.from('assignments').delete().eq('session_id', id).eq('user_id', b.dataset.raus)); seiteEinteilung(); } catch (e) { fehler(e); }
    });
    const del = $('[data-loeschen]', k);
    if (del) del.onclick = async () => {
      if (!istAdmin()) return nurAnsicht();
      if (!confirm('Diesen einzelnen Termin wirklich entfernen? Einteilungen und Meldungen dazu gehen verloren.')) return;
      try { await q(sb.from('sessions').delete().eq('id', id)); seiteEinteilung(); } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Meine Verfügbarkeit
async function seiteVerfuegbarkeit() {
  const darf = istTrainer();
  main().innerHTML = '<h1>Meine Verfügbarkeit</h1><p class="laden">Lädt …</p>';
  const termine = await ladeTermine(false, true);
  const abw = await ladeAbwesenheiten(true);
  let html = '<h1>Meine Verfügbarkeit</h1>' + zeitraumHtml();
  html += '<p class="klein">Tippe auf „Kann“, „Vielleicht“ oder „Kann nicht“. Nochmals tippen entfernt die Angabe. Längere Abwesenheiten trägst du unter „Meine Abwesenheiten“ ein.</p>';
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const meins = (s.availability.find((a) => a.user_id === S.me.id) || {}).status;
    const weg = abwesend(abw, S.me.id, s.date);
    html += `<div class="karte"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}</div>
      <div class="klein">${esc(s.location)} · ${esc(s.group_names.join(', ') || 'ohne Gruppe')}</div></div>
      ${weg ? '<span class="chip nein">abwesend</span>' : `<div class="status-btns" data-id="${s.id}">
        ${['ja', 'vielleicht', 'nein'].map((st) => `<button class="${st} ${meins === st ? 'an' : ''}" data-st="${st}">${STATUSNAME[st]}</button>`).join('')}</div>`}
      </div></div>`;
  });
  main().innerHTML = html;
  zeitraumBinden(seiteVerfuegbarkeit);
  $$('.status-btns').forEach((g) => $$('button', g).forEach((b) => b.onclick = async () => {
    if (!darf) return nurAnsicht();
    const id = g.dataset.id, st = b.dataset.st;
    try {
      if (b.classList.contains('an')) await q(sb.from('availability').delete().eq('session_id', id).eq('user_id', S.me.id));
      else await q(sb.from('availability').upsert({ session_id: id, user_id: S.me.id, status: st, updated_at: new Date().toISOString() }));
      $$('button', g).forEach((x) => x.classList.toggle('an', x === b && !b.classList.contains('an')));
    } catch (e) { fehler(e); }
  }));
}

// ------------------------------------------------------------------ Abwesenheiten
async function seiteAbwesenheiten() {
  const darf = istTrainer();
  const liste = await q(sb.from('absences').select('*').eq('user_id', S.me.id).order('date_from', { ascending: false }));
  main().innerHTML = `<h1>Meine Abwesenheiten</h1>
    <div class="karte"><form id="fAbw">
      <div class="raster">
        <div><label for="abVon">Von (inklusive)</label><input type="date" id="abVon" required></div>
        <div><label for="abBis">Bis (inklusive)</label><input type="date" id="abBis" required></div>
      </div>
      <label for="abNotiz">Notiz (optional)</label><input id="abNotiz" maxlength="200" placeholder="z. B. Urlaub">
      <p><button type="submit">Abwesenheit eintragen</button></p></form></div>
    <p class="hinweis">In diesem Zeitraum giltst du bei allen Trainings als nicht verfügbar. Für Veranstaltungen kannst du dich trotzdem anmelden.</p>
    <h2>Eingetragen</h2>
    ${liste.length ? liste.map((a) => `<div class="karte zeile"><div class="wachsen"><b>${esc(datumText(a.date_from))} – ${esc(datumText(a.date_to))}</b>
      <div class="klein">${esc(a.note || '')}</div></div><button class="zweit klein-btn" data-del="${a.id}">Löschen</button></div>`).join('') : '<p class="leer">Keine Abwesenheiten eingetragen.</p>'}`;
  $('#abVon').onchange = () => { if (!$('#abBis').value) $('#abBis').value = $('#abVon').value; };
  $('#fAbw').onsubmit = async (e) => {
    e.preventDefault();
    if (!darf) return nurAnsicht();
    const v = $('#abVon').value, b = $('#abBis').value;
    if (b < v) return toast('„Bis“ darf nicht vor „Von“ liegen.');
    try { await q(sb.from('absences').insert({ user_id: S.me.id, date_from: v, date_to: b, note: $('#abNotiz').value || null })); toast('Gespeichert'); seiteAbwesenheiten(); } catch (err) { fehler(err); }
  };
  $$('[data-del]').forEach((b) => b.onclick = async () => {
    if (!darf) return nurAnsicht();
    try { await q(sb.from('absences').delete().eq('id', b.dataset.del)); seiteAbwesenheiten(); } catch (err) { fehler(err); }
  });
}

// ------------------------------------------------------------------ Meine Übersicht
async function seiteUebersicht() {
  main().innerHTML = '<h1>Meine Übersicht</h1><p class="laden">Lädt …</p>';
  const ein = await q(sb.from('assignments').select('klasse, sessions!inner(id, date, start_time, end_time, location, group_names, prae_saetze, archived)').eq('user_id', S.me.id));
  const reg = await q(sb.from('event_registrations').select('events!inner(id, name, date, start_time, end_time, location, prae)').eq('user_id', S.me.id));
  const h = heute();
  const eintraege = [
    ...ein.map(({ klasse, sessions: s }) => ({ datum: s.date, art: 'Training', titel: s.group_names.join(', ') || 'Training', zeit: `${zeit(s.start_time)}–${zeit(s.end_time)}`, ort: s.location, prae: satz(s, klasse || S.me.trainerklasse) })),
    ...reg.map(({ events: e }) => ({ datum: e.date, art: 'Veranstaltung', titel: e.name, zeit: e.start_time ? `${zeit(e.start_time)}${e.end_time ? '–' + zeit(e.end_time) : ''}` : '', ort: e.location, prae: e.prae })),
  ];
  const kommend = eintraege.filter((x) => !x.datum || x.datum >= h).sort((a, b) => (a.datum || '9999').localeCompare(b.datum || '9999'));
  const vergangen = eintraege.filter((x) => x.datum && x.datum < h).sort((a, b) => b.datum.localeCompare(a.datum));
  const tabelle = (l) => l.length ? `<table><thead><tr><th>Datum</th><th>Art</th><th>Was</th><th>Ort</th><th>PRAE</th></tr></thead><tbody>
    ${l.map((x) => `<tr><td>${esc(datumText(x.datum))}<div class="klein">${esc(x.zeit)}</div></td><td>${esc(x.art)}</td><td>${esc(x.titel)}</td><td>${esc(x.ort || '')}</td><td>${euro(x.prae)}</td></tr>`).join('')}
    </tbody></table>` : '<p class="leer">Keine Einträge.</p>';
  main().innerHTML = `<h1>Meine Übersicht</h1><h2>Kommende Trainings und Veranstaltungen</h2>${tabelle(kommend)}
    <h2>Vergangene Trainings und Veranstaltungen</h2>${tabelle(vergangen)}`;
}

// ------------------------------------------------------------------ Veranstaltungen
async function seiteVeranstaltungen(bearbeiteId) {
  const planer = hat('planer');
  const zeigePlaner = planer || istBeob();
  await ladeProfile();
  const evs = await q(sb.from('events').select('*, event_registrations(user_id)').order('date', { ascending: true, nullsFirst: false }));
  const h = heute();
  let html = '<h1>Veranstaltungen</h1>';
  if (zeigePlaner) html += `<p><button id="evNeu">+ Neue Veranstaltung</button></p><div id="evForm"></div>`;
  html += '<p class="hinweis">Bei Veranstaltungen werden längere Abwesenheiten nicht berücksichtigt.</p>';
  if (!evs.length) html += '<p class="leer">Noch keine Veranstaltungen.</p>';
  evs.forEach((ev) => {
    const ang = ev.event_registrations.map((r) => r.user_id);
    const ich = ang.includes(S.me.id);
    const vorbei = ev.date && ev.date < h;
    const offen = S.offen.has(ev.id);
    html += `<div class="karte termin" data-id="${ev.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(ev.name)}</div>
      <div class="klein">${esc(datumText(ev.date))}${ev.start_time ? ' · ' + zeit(ev.start_time) + (ev.end_time ? '–' + zeit(ev.end_time) : '') : ''}${ev.location ? ' · ' + esc(ev.location) : ''}</div></div>
      ${ich ? '<span class="chip ich">angemeldet</span>' : ''}<span class="chip">${euro(ev.prae)}</span></div>`;
    if (offen) {
      html += `<div class="details">
        <p><b>Wann:</b> ${esc(datumText(ev.date))}${ev.start_time ? ', ' + zeit(ev.start_time) + (ev.end_time ? '–' + zeit(ev.end_time) : '') + ' Uhr' : ''}<br>
        <b>PRAE:</b> ${euro(ev.prae)}${ev.location ? `<br><b>Ort:</b> ${esc(ev.location)}` : ''}</p>
        ${ev.info ? `<p style="white-space:pre-wrap">${esc(ev.info)}</p>` : ''}
        <p><b>Angemeldet (${ang.length}):</b> ${ang.length ? ang.map((u) => `<span class="chip">${esc(name(u))}${zeigePlaner ? ` <a href="#" data-ab="${u}" title="abmelden">✕</a>` : ''}</span>`).join('') : '<span class="leer">niemand</span>'}</p>
        ${(istTrainer() || istBeob()) ? (vorbei ? '<p class="klein">Die Veranstaltung ist vorbei.</p>'
          : `<button data-anmelden="${ich ? 'ab' : 'an'}">${ich ? 'Abmelden' : 'Anmelden'}</button>`) : ''}
        ${zeigePlaner ? `<label>Trainer:in anmelden</label><select data-plus><option value="">– auswählen –</option>
          ${trainerListe().filter((p) => !ang.includes(p.id)).map((p) => `<option value="${p.id}">${esc(p.username)}</option>`).join('')}</select>
          <p><button class="zweit klein-btn" data-bearb>Bearbeiten</button> <button class="zweit klein-btn" data-loe>Löschen</button></p>` : ''}
      </div>`;
    }
    html += '</div>';
  });
  main().innerHTML = html;

  const formular = (ev = {}) => {
    $('#evForm').innerHTML = `<div class="karte"><form id="fEv"><h2 style="margin-top:0">${ev.id ? 'Veranstaltung bearbeiten' : 'Neue Veranstaltung'}</h2>
      <label for="evName">Name der Veranstaltung *</label><input id="evName" required value="${esc(ev.name || '')}">
      <label for="evPrae">PRAE in Euro *</label><input id="evPrae" type="number" min="0" step="0.01" required value="${ev.prae ?? ''}">
      <div class="raster">
        <div><label for="evDatum">Datum</label><input id="evDatum" type="date" value="${ev.date || ''}"></div>
        <div><label for="evVon">Uhrzeit von</label><input id="evVon" type="time" value="${zeit(ev.start_time)}"></div>
        <div><label for="evBis">Uhrzeit bis</label><input id="evBis" type="time" value="${zeit(ev.end_time)}"></div>
      </div>
      <label for="evOrt">Ort</label><input id="evOrt" value="${esc(ev.location || '')}">
      <label for="evInfo">Infos</label><textarea id="evInfo" rows="3">${esc(ev.info || '')}</textarea>
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="evAbbr">Abbrechen</button></p></form></div>`;
    $('#evAbbr').onclick = () => { $('#evForm').innerHTML = ''; };
    $('#fEv').onsubmit = async (e) => {
      e.preventDefault();
      if (!planer) return nurAnsicht();
      const d = { name: $('#evName').value.trim(), prae: Number($('#evPrae').value), date: $('#evDatum').value || null,
        start_time: $('#evVon').value || null, end_time: $('#evBis').value || null,
        location: $('#evOrt').value.trim() || null, info: $('#evInfo').value.trim() || null };
      try {
        if (ev.id) await q(sb.from('events').update(d).eq('id', ev.id)); else await q(sb.from('events').insert(d));
        toast('Gespeichert'); seiteVeranstaltungen();
      } catch (err) { fehler(err); }
    };
    $('#evForm').scrollIntoView({ behavior: 'smooth' });
  };
  if ($('#evNeu')) $('#evNeu').onclick = () => formular();
  if (bearbeiteId) formular(evs.find((x) => x.id === bearbeiteId));

  $$('.termin').forEach((k) => {
    const id = k.dataset.id, ev = evs.find((x) => x.id === id);
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      S.offen.has(id) ? S.offen.delete(id) : S.offen.add(id);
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
function praeKlickAnderswo(e) { if (praeLink && e.target !== praeLink) praeLinkEntfernen(); }
window.addEventListener('hashchange', praeLinkEntfernen);

async function seitePrae() {
  praeLinkEntfernen();
  const vor = new Date(); vor.setDate(1); vor.setMonth(vor.getMonth() - 1);
  main().innerHTML = `<h1>PRAE-Dokument erstellen</h1>
    <div class="karte">
      <label for="praeMonat">Monat und Jahr</label>
      <input type="month" id="praeMonat" value="${vor.getFullYear()}-${String(vor.getMonth() + 1).padStart(2, '0')}" style="max-width:220px">
      <p><button id="praeLos">PDF erstellen</button></p>
      <div id="praeErgebnis"></div>
    </div>
    <p class="hinweis">Die Daten werden aus deinem Profil ausgelesen. Wenn diese leer sind, dann werden diese Felder leer gelassen,
      können aber im PDF selbst eingetragen werden.<br>
      Gezählt werden alle Trainings, bei denen du im gewählten Monat eingeteilt warst (aus dem Archiv und bereits vergangene Termine der laufenden Woche),
      sowie alle Veranstaltungen, für die du in diesem Monat angemeldet bist.<br>
      Das PDF wird nirgends gespeichert: Der Download wird nur einmal angeboten und verschwindet, sobald du woanders hinklickst.</p>`;
  $('#praeLos').onclick = async (e) => {
    e.stopPropagation();
    praeLinkEntfernen();
    const wert = $('#praeMonat').value;
    if (!wert) return toast('Bitte Monat wählen.');
    const [jahr, monat] = wert.split('-').map(Number);
    const von = `${wert}-01`, bis = iso(new Date(jahr, monat, 0));
    const grenze = bis < heute() ? bis : heute();
    const erg = $('#praeErgebnis');
    erg.innerHTML = '<p class="laden">Wird erstellt …</p>';
    try {
      const ein = await q(sb.from('assignments').select('klasse, sessions!inner(date, prae_saetze)').eq('user_id', S.me.id)
        .gte('sessions.date', von).lte('sessions.date', grenze));
      const reg = await q(sb.from('event_registrations').select('events!inner(name, date, prae)').eq('user_id', S.me.id)
        .gte('events.date', von).lte('events.date', bis));
      const prof = (await q(sb.from('prae_profile').select('*').eq('user_id', S.me.id).maybeSingle())) || {};
      const tage = {};
      const plus = (datum, betrag) => { const t = Number(datum.slice(8, 10)); tage[t] = Math.round(((tage[t] || 0) + Number(betrag)) * 100) / 100; };
      let ohneKlasse = 0;
      ein.forEach(({ klasse, sessions: s }) => {
        const k = klasse || S.me.trainerklasse;
        if (!k) ohneKlasse++;
        plus(s.date, satz(s, k));
      });
      reg.forEach(({ events: ev }) => plus(ev.date, ev.prae));
      if (!Object.keys(tage).length) { erg.innerHTML = '<p class="warnung">In diesem Monat gibt es keine Einsätze. Es wurde kein PDF erstellt.</p>'; return; }

      const vorlage = await (await fetch('prae-vorlage.pdf')).arrayBuffer();
      const { bytes, summe, dateiname } = await PraePdf.erstellePraePdf(PDFLib, vorlage, { jahr, monat, tage, profil: prof });
      const warn = [];
      Object.entries(tage).forEach(([t, b]) => { if (b > 120) warn.push(`${t}. ${PraePdf.MONATE[monat - 1]}: ${euro(b)} (Tageshöchstsatz 120 €)`); });
      if (summe > 720) warn.push(`Monatssumme ${euro(summe)} (Höchstgrenze 720 €)`);
      if (ohneKlasse) warn.push(`Bei ${ohneKlasse} Training(s) ist keine Trainerklasse bekannt. Es wurde der Satz der Klasse 1 verwendet. Bitte die Trainerklasse im Profil eintragen.`);

      erg.innerHTML = `<p><b>${PraePdf.MONATE[monat - 1]} ${jahr}:</b> ${Object.keys(tage).length} Einsatztage, Summe ${euro(summe)}</p>
        <p class="klein">${Object.keys(tage).sort((a, b) => a - b).map((t) => `${t}.: ${euro(tage[t])}`).join(' · ')}</p>
        ${warn.length ? `<div class="warnung">Achtung:<br>${warn.map(esc).join('<br>')}</div>` : ''}`;
      const a = document.createElement('a');
      a.className = 'btn download'; a.textContent = '⬇ ' + dateiname + ' herunterladen';
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = dateiname;
      a.onclick = () => setTimeout(praeLinkEntfernen, 500);
      erg.appendChild(a); praeLink = a;
      setTimeout(() => document.addEventListener('click', praeKlickAnderswo, true), 0);
    } catch (err) { erg.innerHTML = ''; fehler(err); }
  };
}

// ------------------------------------------------------------------ Profil
async function seiteProfil() {
  const p = (await q(sb.from('prae_profile').select('*').eq('user_id', S.me.id).maybeSingle())) || {};
  const radio = (feld, optionen) => optionen.map(([w, l]) => `<label class="check"><input type="radio" name="${feld}" value="${w}" ${(p[feld] || '') === w ? 'checked' : ''}>${l}</label>`).join('');
  const txt = (id, label, ph = '') => `<div><label for="p_${id}">${label}</label><input id="p_${id}" value="${esc(p[id] || '')}" placeholder="${ph}"></div>`;
  main().innerHTML = `<h1>Profil</h1>
    <div class="karte"><b>${esc(S.me.username)}</b><div class="klein">Rollen: ${S.me.roles.length ? S.me.roles.map((r) => ROLLENNAME[r]).join(', ') : 'noch keine – ein:e Admin muss dich freischalten.'}</div></div>
    <h2>Trainerklasse</h2>
    <div class="karte"><form id="fKlasse">
      <label for="pKlasse" style="margin-top:0">Deine Trainerklasse bestimmt den PRAE-Satz pro Training</label>
      <select id="pKlasse" required>${S.me.trainerklasse ? '' : '<option value="">– bitte auswählen –</option>'}${klasseOptionen(S.me.trainerklasse)}</select>
      <p class="klein">Eine Änderung gilt für alle Trainings ab heute. Bereits vergangene Trainings behalten die bisherige Klasse.</p>
      <p><button type="submit">Trainerklasse speichern</button></p></form></div>
    <h2>PIN ändern</h2>
    <div class="karte"><form id="fPin" class="raster">
      <div><label for="pin1">Neue PIN (6 Ziffern)</label><input id="pin1" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="new-password"></div>
      <div><label for="pin2">Neue PIN wiederholen</label><input id="pin2" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="new-password"></div>
      <div style="align-self:end"><button type="submit">PIN speichern</button></div></form></div>
    <h2>Angaben für das PRAE-Formular</h2>
    <p class="hinweis">Alles ist freiwillig. Was du hier leer lässt, bleibt im PDF leer und kann dort ausgefüllt werden. Diese Daten sieht nur du.</p>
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
      <div class="raster">${txt('iban', 'IBAN')}${txt('bic', 'BIC')}</div>
      ${txt('verein', 'Name des Vereins / Verbands')}
      <p><button type="submit">Angaben speichern</button></p></form></div>`;

  $('#fKlasse').onsubmit = async (e) => {
    e.preventDefault();
    const k = Number($('#pKlasse').value);
    if (!k) return toast('Bitte eine Trainerklasse auswählen.');
    try { await q(sb.rpc('setze_trainerklasse', { k })); S.me.trainerklasse = k; toast('Trainerklasse gespeichert'); } catch (err) { fehler(err); }
  };
  $('#fPin').onsubmit = async (e) => {
    e.preventDefault();
    const a = $('#pin1').value, b = $('#pin2').value;
    if (!/^\d{6}$/.test(a)) return toast('Die PIN muss aus genau 6 Ziffern bestehen.');
    if (a !== b) return toast('Die PINs stimmen nicht überein.');
    try { const { error } = await sb.auth.updateUser({ password: a }); if (error) throw error; toast('PIN geändert'); e.target.reset(); } catch (err) { fehler(err); }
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
      iban: wert('iban'), bic: wert('bic'), verein: wert('verein'), updated_at: new Date().toISOString(),
    };
    try { await q(sb.from('prae_profile').upsert(d)); toast('Gespeichert'); } catch (err) { fehler(err); }
  };
}

// ------------------------------------------------------------------ Verfügbarkeitsübersicht (Planer:in)
async function seitePlanung() {
  main().innerHTML = '<h1>Verfügbarkeitsübersicht</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const termine = await ladeTermine(false, true);
  const abw = await ladeAbwesenheiten(false);
  const trainer = trainerListe();
  let html = '<h1>Verfügbarkeitsübersicht</h1>' + zeitraumHtml();
  if (!termine.length) html += '<p class="leer">Keine Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const kat = { eingeteilt: [], ja: [], vielleicht: [], nein: [], keine: [] };
    s.assignments.forEach((a) => kat.eingeteilt.push(a.user_id));
    trainer.forEach((p) => {
      const st = abwesend(abw, p.id, s.date) ? 'nein' : (s.availability.find((a) => a.user_id === p.id) || {}).status;
      kat[st || 'keine'].push(p.id);
    });
    const offen = S.offen.has('p' + s.id);
    html += `<div class="karte termin" data-id="${s.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}</div><div class="klein">${esc(s.location)} · ${esc(s.group_names.join(', ') || 'ohne Gruppe')}</div></div>
      <div class="zahlen"><span class="chip ich">${kat.eingeteilt.length} eingeteilt</span><span class="chip ja">${kat.ja.length} kann</span>
      <span class="chip vielleicht">${kat.vielleicht.length} vielleicht</span><span class="chip nein">${kat.nein.length} kann nicht</span>
      <span class="chip">${kat.keine.length} keine Angabe</span></div></div>`;
    if (offen) {
      const zeile = (t, ids, extra = () => '') => `<p><b>${t}:</b> ${ids.length ? ids.map((u) => `<span class="chip">${esc(name(u))}${extra(u)}</span>`).join('') : '<span class="leer">–</span>'}</p>`;
      html += `<div class="details">${zeile('Eingeteilt', kat.eingeteilt)}${zeile('Kann', kat.ja)}${zeile('Vielleicht', kat.vielleicht)}
        ${zeile('Kann nicht', kat.nein, (u) => (abwesend(abw, u, s.date) ? ' (abwesend)' : ''))}${zeile('Keine Angabe', kat.keine)}</div>`;
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seitePlanung);
  $$('.termin').forEach((k) => k.addEventListener('click', (e) => {
    if (e.target.closest('.details')) return;
    const id = 'p' + k.dataset.id;
    S.offen.has(id) ? S.offen.delete(id) : S.offen.add(id);
    seitePlanung();
  }));
}

// ------------------------------------------------------------------ Archiv
async function seiteArchiv() {
  main().innerHTML = '<h1>Archiv</h1><p class="laden">Lädt …</p>';
  await ladeProfile();
  const admin = istAdmin();
  const ueber = admin && S.me.archive_override;
  const termine = await ladeTermine(true, false);
  let html = '<h1>Archiv</h1>';
  if (admin || istBeob()) {
    html += `<label class="schalter"><input type="checkbox" id="archUeber" ${S.me.archive_override && admin ? 'checked' : ''}>
      <span><b>Überschreiben</b> – Archiv bearbeiten</span></label>`;
  } else html += '<p class="hinweis">Das Archiv kann nur von Admins bearbeitet werden.</p>';
  html += zeitraumHtml();
  if (!termine.length) html += '<p class="leer">Keine archivierten Trainings in diesem Zeitraum.</p>';
  termine.forEach((s) => {
    const ein = s.assignments.map((a) => a.user_id);
    const offen = S.offen.has('a' + s.id);
    const zeigeEdit = ueber || istBeob();
    html += `<div class="karte termin" data-id="${s.id}"><div class="zeile"><div class="wachsen">
      <div class="datum">${esc(terminText(s))}</div><div class="klein">${esc(s.location)} · ${esc(s.group_names.join(', ') || 'ohne Gruppe')}</div></div>
      <span class="chip">${ein.length} eingeteilt</span></div>`;
    if (offen) {
      const klasseVon = (u) => (s.assignments.find((a) => a.user_id === u) || {}).klasse;
      html += '<div class="details">' + (ein.length ? ein.map((u) => `<div class="zeile"><span class="wachsen">${esc(name(u))}
        <span class="klein">· ${klasseVon(u) ? 'Klasse ' + klasseVon(u) : 'ohne Klasse'} · ${euro(satz(s, klasseVon(u)))}</span></span>
        ${zeigeEdit ? `<button class="zweit klein-btn" data-raus="${u}">Austragen</button>` : ''}</div>`).join('') : '<p class="leer">Niemand eingeteilt.</p>');
      if (zeigeEdit) {
        html += `<label>Trainer:in eintragen</label><select data-rein><option value="">– auswählen –</option>
          ${trainerListe().filter((p) => !ein.includes(p.id)).map((p) => `<option value="${p.id}">${esc(p.username)}</option>`).join('')}</select>
          <p><button class="zweit klein-btn" data-loeschen>Termin aus dem Archiv löschen</button></p>`;
      }
      html += '</div>';
    }
    html += '</div>';
  });
  main().innerHTML = html;
  zeitraumBinden(seiteArchiv);
  const au = $('#archUeber');
  if (au) au.onchange = async () => {
    if (!admin) { au.checked = !au.checked; return nurAnsicht(); }
    try { await q(sb.rpc('setze_ueberschreiben', { art: 'archiv', wert: au.checked })); S.me.archive_override = au.checked; seiteArchiv(); } catch (e) { fehler(e); }
  };
  $$('.termin').forEach((k) => {
    const id = k.dataset.id;
    k.addEventListener('click', (e) => {
      if (e.target.closest('.details')) return;
      S.offen.has('a' + id) ? S.offen.delete('a' + id) : S.offen.add('a' + id);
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
}

// ------------------------------------------------------------------ Benutzer:innen & Rollen (Admin)
async function seiteBenutzer() {
  const admin = istAdmin();
  await ladeProfile();
  main().innerHTML = `<h1>Benutzer:innen & Rollen</h1>
    <p class="klein">Neue Benutzer:innen haben keine Rollen. Häkchen setzen speichert sofort.</p>
    <table><thead><tr><th>Benutzername</th><th>Klasse</th>${ROLLEN.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>
    ${S.profile.map((p) => `<tr data-id="${p.id}"><td>${esc(p.username)}${p.roles.length ? '' : ' <span class="chip nein">neu</span>'}</td>
      <td title="${esc(klasseText(p.trainerklasse))}">${p.trainerklasse || '–'}</td>
      ${ROLLEN.map(([r]) => `<td><input type="checkbox" data-rolle="${r}" ${p.roles.includes(r) ? 'checked' : ''} aria-label="${ROLLENNAME[r]}"></td>`).join('')}
      <td><button class="zweit klein-btn" data-reset>PIN zurücksetzen</button></td></tr>`).join('')}
    </tbody></table>`;
  $$('tr[data-id]').forEach((tr) => {
    const id = tr.dataset.id;
    $$('[data-rolle]', tr).forEach((cb) => cb.onchange = async () => {
      if (!admin) { cb.checked = !cb.checked; return nurAnsicht(); }
      const rollen = $$('[data-rolle]', tr).filter((x) => x.checked).map((x) => x.dataset.rolle);
      try { await q(sb.rpc('setze_rollen', { p_user: id, p_roles: rollen })); toast('Rollen gespeichert'); await ladeProfile(); zeichneNav('benutzer'); }
      catch (e) { cb.checked = !cb.checked; fehler(e); }
    });
    $('[data-reset]', tr).onclick = async () => {
      if (!admin) return nurAnsicht();
      if (!confirm(`PIN von ${name(id)} auf 000000 zurücksetzen?`)) return;
      try {
        const { data, error } = await sb.functions.invoke('reset-pin', { body: { user_id: id } });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        toast(`PIN von ${name(id)} ist jetzt 000000`);
      } catch (e) { fehler(e); }
    };
  });
}

// ------------------------------------------------------------------ Gruppen (Admin)
async function seiteGruppen() {
  const admin = istAdmin();
  const gruppen = await q(sb.from('groups').select('*').order('name'));
  main().innerHTML = `<h1>Gruppen</h1>
    <div class="karte"><form id="fGr" class="zeile"><input id="grName" class="wachsen" placeholder="Name der Gruppe" required style="flex:1">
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
  const trainings = await q(sb.from('trainings').select('*, training_groups(group_id)').order('weekday').order('start_time'));
  const jahr = new Date().getFullYear();
  const gname = (id) => (gruppen.find((g) => g.id === id) || {}).name || '?';
  main().innerHTML = `<h1>Trainings</h1>
    <p class="hinweis">Ein angelegtes Training wird ab heute jede Woche bis Jahresende in die Einteilung übernommen.
      Änderungen gelten für alle zukünftigen Termine. Vergangene und archivierte Termine bleiben unverändert.</p>
    <p><button id="trNeu">+ Neues Training</button></p><div id="trForm"></div>
    ${trainings.length ? `<table><thead><tr><th>Wochentag</th><th>Zeit</th><th>Ort</th><th>Gruppen</th><th>PRAE je Klasse 1/2/3/4</th><th></th></tr></thead><tbody>
      ${trainings.map((t) => `<tr data-id="${t.id}"><td>${WOCHENTAGE[t.weekday - 1]}</td><td>${zeit(t.start_time)}–${zeit(t.end_time)}</td>
        <td>${esc(t.location)}</td><td>${esc(t.training_groups.map((x) => gname(x.group_id)).join(', '))}</td><td>${t.prae_saetze.map((x) => euro(x)).join(' / ')}</td>
        <td><button class="zweit klein-btn" data-bearb>Bearbeiten</button> <button class="zweit klein-btn" data-loe>Löschen</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="leer">Noch keine Trainings.</p>'}
    <h2>Neues Jahr</h2>
    <div class="karte"><div class="zeile"><label for="jahrNeu" style="margin:0">Termine aller Trainings erzeugen für das Jahr</label>
      <input id="jahrNeu" type="number" value="${jahr + 1}" min="${jahr}" style="width:7rem"><button id="jahrLos">Erzeugen</button></div></div>`;

  const formular = (t = {}) => {
    const gew = (t.training_groups || []).map((x) => x.group_id);
    $('#trForm').innerHTML = `<div class="karte"><form id="fTr"><h2 style="margin-top:0">${t.id ? 'Training bearbeiten' : 'Neues Training'}</h2>
      <div class="raster">
        <div><label for="trWt">Wochentag</label><select id="trWt">${WOCHENTAGE.map((w, i) => `<option value="${i + 1}" ${t.weekday === i + 1 ? 'selected' : ''}>${w}</option>`).join('')}</select></div>
        <div><label for="trVon">Uhrzeit von</label><input id="trVon" type="time" required value="${zeit(t.start_time)}"></div>
        <div><label for="trBis">Uhrzeit bis</label><input id="trBis" type="time" required value="${zeit(t.end_time)}"></div>
      </div>
      <label>PRAE pro Einsatz je Trainerklasse (€)</label>
      <div class="raster" style="align-items:end">${KLASSEN.map((k, i) => `<div><label for="trSatz${i}" class="klein" style="margin-top:0">Klasse ${i + 1}: ${esc(k)}</label>
        <input id="trSatz${i}" type="number" min="0" step="0.01" required value="${(t.prae_saetze || [])[i] ?? 17}"></div>`).join('')}</div>
      <label for="trOrt">Ort</label><input id="trOrt" required value="${esc(t.location || '')}">
      <label>Welche Gruppe(n) trainieren?</label>
      <div>${gruppen.length ? gruppen.map((g) => `<label class="check"><input type="checkbox" name="trGr" value="${g.id}" ${gew.includes(g.id) ? 'checked' : ''}>${esc(g.name)}</label>`).join('') : '<span class="leer">Lege zuerst unter „Gruppen“ Gruppen an.</span>'}</div>
      <label for="trJahr">Termine erzeugen für das Kalenderjahr</label><input id="trJahr" type="number" value="${jahr}" min="${jahr}" style="max-width:8rem">
      ${t.id ? '<p class="warnung">Wird der Wochentag geändert, werden alle zukünftigen Termine dieses Trainings samt Meldungen und Einteilungen neu angelegt.</p>' : ''}
      <p><button type="submit">Speichern</button> <button type="button" class="zweit" id="trAbbr">Abbrechen</button></p></form></div>`;
    $('#trAbbr').onclick = () => { $('#trForm').innerHTML = ''; };
    $('#fTr').onsubmit = async (e) => {
      e.preventDefault();
      if (!admin) return nurAnsicht();
      try {
        await q(sb.rpc('speichere_training', {
          p_id: t.id || null, p_weekday: Number($('#trWt').value), p_start: $('#trVon').value, p_end: $('#trBis').value,
          p_location: $('#trOrt').value.trim(), p_saetze: [0, 1, 2, 3].map((i) => Number($('#trSatz' + i).value)),
          p_groups: $$('input[name=trGr]:checked').map((x) => x.value), p_jahr: Number($('#trJahr').value),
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

// ------------------------------------------------------------------ Start
async function start() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { S.me = null; return seiteAnmeldung(); }
  S.me = { id: session.user.id, roles: [] };
  try { await ladeProfile(); } catch (e) { fehler(e); }
  if (!S.me.username) { // Profil fehlt (z. B. Trigger nicht eingerichtet)
    main().innerHTML = '<p class="fehler">Dein Profil wurde nicht gefunden. Bitte wende dich an eine:n Admin.</p>';
    return;
  }
  $('#kopf').hidden = false; $('#nav').hidden = false;
  if (!hatRolle()) location.hash = '#profil';
  route();
}

$('#menuBtn').onclick = () => $('#nav').classList.toggle('offen');
window.addEventListener('hashchange', route);
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') { S.me = null; seiteAnmeldung(); } });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
start();
