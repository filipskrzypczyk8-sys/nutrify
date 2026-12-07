'use strict';
/* Nutrify AI — prywatny licznik kalorii (PWA). Wszystkie dane w localStorage na urządzeniu. */

// ---------- Narzędzia ----------
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = n => Math.round(n || 0);
const r1 = n => Math.round((n || 0) * 10) / 10;
const fmt = n => r0(n).toLocaleString('pl-PL');
const fmt1 = n => r1(n).toLocaleString('pl-PL');
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const ic = id => `<svg><use href="#${id}"/></svg>`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const nowHM = () => `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`;
const norm = s => String(s).toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[̀-ͯ]/g, '');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const MEALS = [
  { id: 'breakfast', name: 'Śniadanie', ic: 'm-breakfast', t: '08:00' },
  { id: 'brunch', name: 'Drugie śniadanie', ic: 'm-brunch', t: '11:00' },
  { id: 'lunch', name: 'Obiad', ic: 'm-lunch', t: '14:00' },
  { id: 'tea', name: 'Podwieczorek', ic: 'm-tea', t: '17:00' },
  { id: 'dinner', name: 'Kolacja', ic: 'm-dinner', t: '19:30' },
  { id: 'snack', name: 'Przekąski', ic: 'm-snack', t: '21:00' },
];
const mealName = id => MEALS.find(m => m.id === id)?.name || id;
function guessMeal() {
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  return h < 10 ? 'breakfast' : h < 12.5 ? 'brunch' : h < 16 ? 'lunch' : h < 18.5 ? 'tea' : h < 21.5 ? 'dinner' : 'snack';
}

// ---------- Dane ----------
const KEY = 'nutrify-ai.v1';
const VERSION = '1.0.0';
const defaults = () => ({
  v: 1,
  profile: { onboarded: false, sex: 'm', age: 30, height: 178, weight: 75, activity: 1.55, diet: 'standard', dietNote: '', goalType: 'maintain' },
  goals: { kcal: 2000, p: 120, c: 230, f: 65 },
  days: {}, weights: [], products: {}, meals: [],
  settings: {
    theme: 'dark', accent: 'violet', off: true, lastBackup: null,
    ai: { provider: 'gemini', keys: {}, models: {}, endpoint: 'http://localhost:11434/v1', consent: false },
    rem: { on: false, meals: { breakfast: true, lunch: true, dinner: true }, times: {} },
  },
});
function deepMerge(a, b) {
  for (const k in b) {
    const x = a[k], y = b[k];
    if (y && typeof y === 'object' && !Array.isArray(y) && x && typeof x === 'object' && !Array.isArray(x)) deepMerge(x, y);
    else a[k] = y;
  }
  return a;
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v) return deepMerge(defaults(), s); } catch (e) { /* uszkodzone dane -> start od zera */ }
  return defaults();
}
let S = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Brak miejsca na dane! Zrób kopię zapasową w Profilu.'); }
}

const BASE = (window.BASE_FOODS || []).map((r, i) => ({
  id: 'b' + i, name: r[0], per100: { kcal: r[1], p: r[2], c: r[3], f: r[4] }, cat: r[5],
  portion: r[6] ? { label: r[6], g: r[7] } : null, src: 'base',
}));
const getProduct = id => S.products[id] || BASE.find(p => p.id === id);
function remember(p, patch = {}) {
  const cur = S.products[p.id] || {};
  S.products[p.id] = { ...p, ...cur, ...patch, per100: (patch.per100 || cur.per100 || p.per100) };
  save();
  return S.products[p.id];
}

const mac = e => { const k = e.grams / 100; return { kcal: e.per100.kcal * k, p: e.per100.p * k, c: e.per100.c * k, f: e.per100.f * k }; };
const sum = list => list.reduce((a, e) => { const m = mac(e); a.kcal += m.kcal; a.p += m.p; a.c += m.c; a.f += m.f; return a; }, { kcal: 0, p: 0, c: 0, f: 0 });
const entries = d => S.days[d]?.entries || [];
function setEntries(d, list) { if (list.length) S.days[d] = { entries: list }; else delete S.days[d]; save(); }
function addEntries(d, list) { setEntries(d, entries(d).concat(list)); }

// ---------- UI: stan, toast, arkusze ----------
const UI = { tab: 'home', date: today(), range: 7, favSeg: 'products', filter: 'all', target: { date: today(), meal: guessMeal() }, onb: 0 };

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); }

const stack = [];
function openSheet(html, { full = false, onClose } = {}) {
  const bd = document.createElement('div'); bd.className = 'backdrop';
  const sh = document.createElement('div'); sh.className = 'sheet' + (full ? ' full' : '');
  sh.innerHTML = (full ? '' : '<div class="grab" data-act="close"></div>') + html;
  bd.addEventListener('click', closeSheet);
  $('#sheets').append(bd, sh);
  stack.push({ bd, sh, onClose });
  return sh;
}
function closeSheet() {
  const s = stack.pop(); if (!s) return;
  s.onClose?.();
  s.sh.classList.add('closing'); s.bd.classList.add('closing');
  setTimeout(() => { s.sh.remove(); s.bd.remove(); }, 220);
}
const closeAll = () => { while (stack.length) closeSheet(); };
const sheetHead = (title, extra = '') => `<div class="sheet-h"><h2>${title}</h2>${extra}<button class="iconbtn sm" data-act="close" aria-label="Zamknij">${ic('i-x')}</button></div>`;

function menuSheet(title, items) {
  const sh = openSheet(sheetHead(esc(title)) + `<div class="card" style="padding:4px 16px">${items.map((it, i) =>
    `<button class="list-row" data-i="${i}" style="${it.danger ? 'color:var(--danger)' : ''}">${ic(it.ic || 'i-right')}<span class="grow">${esc(it.label)}</span></button>`).join('')}</div>`);
  sh.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { closeSheet(); items[+b.dataset.i].fn(); } });
}

// ---------- Wykresy i pierścienie ----------
function ring(size, stroke, pct, color, inner = '', grad = false) {
  const r = (size - stroke) / 2, C = 2 * Math.PI * r, off = C * (1 - clamp(pct || 0, 0, 1));
  const gid = 'g' + uid();
  return `<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}">
    ${grad ? `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--accent)"/><stop offset="1" style="stop-color:var(--accent2)"/></linearGradient></defs>` : ''}
    <circle class="track" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
    <circle class="bar" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke="${grad ? `url(#${gid})` : color}" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-off="${off}"/>
    </svg><div class="center">${inner}</div></div>`;
}
function animateRings(root) { requestAnimationFrame(() => requestAnimationFrame(() => $$('.ring .bar', root).forEach(b => b.style.strokeDashoffset = b.dataset.off))); }

function barChart(vals, labels, goal) {
  const W = 340, H = 170, L = 34, B = 22, T = 8, iw = W - L - 4, ih = H - B - T;
  const max = Math.max(goal * 1.15, ...vals, 10);
  const bw = iw / vals.length, every = Math.ceil(vals.length / 8);
  const y = v => T + ih - (v / max) * ih;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  [0, 0.5, 1].forEach(k => { const v = max * k; s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${fmt(v)}</text>`; });
  vals.forEach((v, i) => {
    const h = Math.max(v ? 2 : 0, (v / max) * ih), x = L + i * bw + bw * 0.18;
    s += `<rect x="${x}" y="${T + ih - h}" width="${bw * 0.64}" height="${h}" rx="${Math.min(4, bw * 0.3)}" fill="${v > goal * 1.05 ? 'var(--accent2)' : 'var(--accent)'}" opacity="${v ? 1 : 0.2}"><title>${labels[i]}: ${fmt(v)} kcal</title></rect>`;
    if (i % every === 0 || i === vals.length - 1) s += `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${labels[i]}</text>`;
  });
  s += `<line x1="${L}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" stroke="var(--text)" stroke-dasharray="4 4" stroke-width="1.2" opacity=".6"/>`;
  return s + '</svg>';
}
function lineChart(series, labels, unit = 'g') {
  const W = 340, H = 160, L = 34, B = 22, T = 8, iw = W - L - 8, ih = H - B - T;
  const all = series.flatMap(s => s.vals.filter(v => v != null));
  if (!all.length) return '<div class="empty small">Brak danych w tym okresie</div>';
  let lo = Math.min(...all), hi = Math.max(...all);
  if (unit === 'kg') { lo -= 1; hi += 1; } else { lo = 0; hi = hi * 1.1 || 10; }
  const x = i => L + (labels.length < 2 ? iw / 2 : (i / (labels.length - 1)) * iw);
  const y = v => T + ih - ((v - lo) / (hi - lo || 1)) * ih;
  const every = Math.ceil(labels.length / 7);
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}">`;
  [lo, (lo + hi) / 2, hi].forEach(v => { s += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${unit === 'kg' ? fmt1(v) : fmt(v)}</text>`; });
  labels.forEach((l, i) => { if (i % every === 0 || i === labels.length - 1) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="middle">${l}</text>`; });
  series.forEach(se => {
    let d = '', pen = false;
    se.vals.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`;
    se.vals.forEach((v, i) => { if (v != null && (se.vals.length <= 31)) s += `<circle cx="${x(i)}" cy="${y(v)}" r="2.6" fill="${se.color}"><title>${labels[i]}: ${unit === 'kg' ? fmt1(v) : fmt(v)} ${unit}</title></circle>`; });
  });
  return s + '</svg>';
}

// ---------- Widoki ----------
function render() {
  document.body.classList.toggle('onboarding', !S.profile.onboarded);
  const v = $('#view');
  if (!S.profile.onboarded) { v.innerHTML = viewOnboarding(); return; }
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === UI.tab));
  v.innerHTML = { home: viewHome, history: viewHistory, stats: viewStats, favs: viewFavs, profile: viewProfile }[UI.tab]();
  animateRings(v);
}
function go(tab) {
  UI.tab = tab; render(); window.scrollTo(0, 0);
  const v = $('#view'); v.style.animation = 'none'; v.offsetHeight; v.style.animation = '';
}

function dayLabel(d) {
  const t = today();
  if (d === t) return 'Dziś';
  if (d === addDays(t, -1)) return 'Wczoraj';
  if (d === addDays(t, 1)) return 'Jutro';
  return parseYmd(d).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
}
const longDate = d => parseYmd(d).toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dots = m => `<span class="dots num"><span><i class="dp"></i>${fmt(m.p)}</span><span><i class="dc"></i>${fmt(m.c)}</span><span><i class="df"></i>${fmt(m.f)}</span></span>`;

function viewHome() {
  const d = UI.date, list = entries(d), t = sum(list), g = S.goals, left = g.kcal - t.kcal;
  const macro = (k, label, color) => `<div class="card macro">${ring(66, 7, t[k] / (g[k] || 1), color, `<b class="small num">${r0(t[k] / (g[k] || 1) * 100)}%</b>`)}
    <div class="tiny muted">${label}</div><div class="v num">${fmt(t[k])}<span class="muted small"> / ${fmt(g[k])} g</span></div></div>`;
  return `
  <div class="dayhead">
    <button class="iconbtn" data-act="day" data-n="-1" aria-label="Poprzedni dzień">${ic('i-left')}</button>
    <label class="title" style="position:relative;text-align:center">
      <span class="tiny muted">${esc(longDate(d))}</span><b>${dayLabel(d)}</b>
      <input type="date" data-change="setdate" value="${d}" style="position:absolute;inset:0;opacity:0;width:100%">
    </label>
    <button class="iconbtn" data-act="day" data-n="1" aria-label="Następny dzień">${ic('i-right')}</button>
    <button class="iconbtn" data-act="daymenu" aria-label="Opcje dnia">${ic('i-more')}</button>
  </div>
  <div class="card hero">
    ${ring(150, 14, t.kcal / (g.kcal || 1), '', `<div><div class="big num ${left < 0 ? 'over' : ''}">${fmt(Math.abs(left))}</div><div class="small muted">${left >= 0 ? 'kcal pozostało' : 'kcal ponad cel'}</div></div>`, true)}
    <div class="stats">
      <div><div class="tiny muted">Kalorie</div><div class="v num">${fmt(t.kcal)} <span class="muted small">/ ${fmt(g.kcal)} kcal</span></div></div>
      <div><div class="tiny muted">Postęp celu</div><div class="v num ${left < 0 ? 'over' : ''}">${r0(t.kcal / (g.kcal || 1) * 100)}%</div>
        <div class="goalbar" style="margin-top:6px"><i style="width:${clamp(t.kcal / (g.kcal || 1) * 100, 0, 100)}%"></i></div></div>
    </div>
  </div>
  <div class="grid3">${macro('p', 'Białko', 'var(--p)')}${macro('c', 'Węglowodany', 'var(--c)')}${macro('f', 'Tłuszcze', 'var(--f)')}</div>
  <div class="row between section-title"><h2>Posiłki</h2><span class="small muted">${list.length} ${list.length === 1 ? 'pozycja' : 'pozycji'}</span></div>
  ${MEALS.map(m => mealCard(m, list.filter(e => e.meal === m.id))).join('')}`;
}
function mealCard(m, list) {
  const t = sum(list);
  list.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  return `<div class="card meal">
    <div class="meal-h"><div class="meal-ic">${ic(m.ic)}</div>
      <div class="grow"><h3>${m.name}</h3><div class="small muted num">${list.length ? `${fmt(t.kcal)} kcal · ` : ''}${list.length ? dots(t) : 'Brak wpisów'}</div></div>
      <button class="iconbtn sm" data-act="mealmenu" data-meal="${m.id}" aria-label="Opcje posiłku">${ic('i-more')}</button></div>
    ${list.map(e => `<button class="entry" data-act="entry" data-id="${e.id}">
      <div class="grow"><div class="ellip">${esc(e.name)}</div><div class="small muted ellip num">${fmt(e.grams)} g · ${esc(e.time || '')}${e.brand ? ' · ' + esc(e.brand) : ''}${e.src === 'ai' ? ' · AI' : ''}</div></div>
      <div class="kc num">${fmt(mac(e).kcal)}</div></button>`).join('')}
    <button class="addline" data-act="add" data-meal="${m.id}">${ic('i-plus')} Dodaj</button>
  </div>`;
}

function viewHistory() {
  const days = Object.keys(S.days).filter(d => entries(d).length).sort().reverse();
  if (!days.length) return `<h1>Historia</h1><div class="card empty">${ic('i-clock')}<div>Brak zapisanych dni.<br>Dodaj pierwszy posiłek na ekranie Home.</div></div>`;
  let month = '', html = `<h1>Historia</h1><p class="muted small" style="margin:-8px 4px 14px">Zapisane dni: ${days.length}. Dotknij dnia, aby go zobaczyć i edytować.</p>`;
  for (const d of days) {
    const m = parseYmd(d).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' });
    if (m !== month) { html += `<div class="tiny muted section-title">${esc(m)}</div>`; month = m; }
    const t = sum(entries(d)), pct = t.kcal / (S.goals.kcal || 1) * 100;
    html += `<button class="card" style="display:block;width:100%;text-align:left" data-act="openday" data-d="${d}">
      <div class="row between"><div><b>${dayLabel(d)}</b> <span class="muted small">${esc(parseYmd(d).toLocaleDateString('pl-PL', { weekday: 'long' }))}</span></div>
      <div class="num"><b class="${pct > 105 ? 'over' : ''}">${fmt(t.kcal)}</b> <span class="muted small">/ ${fmt(S.goals.kcal)} kcal</span></div></div>
      <div class="goalbar" style="margin:10px 0 8px"><i style="width:${clamp(pct, 0, 100)}%"></i></div>${dots(t)}<span class="small muted"> · ${entries(d).length} wpisów</span></button>`;
  }
  return html;
}

function rangeDays(n) { const t = today(); return Array.from({ length: n }, (_, i) => addDays(t, i - n + 1)); }
function viewStats() {
  const n = UI.range, ds = rangeDays(n), tot = ds.map(d => sum(entries(d))), has = ds.map(d => entries(d).length > 0);
  const labels = ds.map(d => { const x = parseYmd(d); return n <= 7 ? x.toLocaleDateString('pl-PL', { weekday: 'short' }) : `${x.getDate()}.${pad(x.getMonth() + 1)}`; });
  const logged = tot.filter((_, i) => has[i]), cnt = logged.length || 1;
  const avg = k => logged.reduce((a, t) => a + t[k], 0) / cnt;
  const inGoal = logged.filter(t => Math.abs(t.kcal - S.goals.kcal) <= S.goals.kcal * 0.1).length;
  const ser = k => tot.map((t, i) => has[i] ? r0(t[k]) : null);
  const from = ds[0];
  const ws = S.weights.filter(w => w.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const wAll = [...S.weights].sort((a, b) => b.date.localeCompare(a.date));
  return `<h1>Statystyki</h1>
  <div class="seg">${[7, 30, 90].map(r => `<button class="${UI.range === r ? 'on' : ''}" data-act="range" data-r="${r}">${r} dni</button>`).join('')}</div>
  <div class="grid2">
    <div class="card"><div class="tiny muted">Średnio dziennie</div><div class="big num" style="font-size:30px;margin-top:6px">${fmt(avg('kcal'))}</div><div class="small muted">kcal (dni z wpisami)</div></div>
    <div class="card"><div class="tiny muted">Dni w celu ±10%</div><div class="big num" style="font-size:30px;margin-top:6px">${inGoal}<span class="muted small"> / ${logged.length}</span></div><div class="small muted">zapisanych dni</div></div>
  </div>
  <div class="card"><div class="row between"><h3>Kalorie</h3><span class="small muted">linia = cel ${fmt(S.goals.kcal)}</span></div><div style="margin-top:10px">${barChart(tot.map(t => r0(t.kcal)), labels, S.goals.kcal)}</div></div>
  <div class="card"><h3>Makroskładniki (g)</h3><div style="margin-top:10px">${lineChart([{ vals: ser('p'), color: 'var(--p)' }, { vals: ser('c'), color: 'var(--c)' }, { vals: ser('f'), color: 'var(--f)' }], labels)}</div>
    <div class="legend"><span><span class="dots"><i class="dp"></i></span>Białko ⌀ ${fmt(avg('p'))} g</span><span><span class="dots"><i class="dc"></i></span>Węgl. ⌀ ${fmt(avg('c'))} g</span><span><span class="dots"><i class="df"></i></span>Tł. ⌀ ${fmt(avg('f'))} g</span></div></div>
  <div class="card"><div class="row between"><h3>Masa ciała</h3><span class="small muted">${wAll[0] ? `ostatnio ${fmt1(wAll[0].kg)} kg` : ''}</span></div>
    <div style="margin-top:10px">${lineChart([{ vals: ws.map(w => w.kg), color: 'var(--accent)' }], ws.map(w => { const x = parseYmd(w.date); return `${x.getDate()}.${pad(x.getMonth() + 1)}`; }), 'kg')}</div>
    <div class="row" style="margin-top:12px"><input class="in grow" id="wKg" inputmode="decimal" placeholder="Waga (kg)"><input class="in" id="wDate" type="date" value="${today()}" style="width:150px"><button class="btn primary sm" data-act="addweight">${ic('i-plus')}</button></div>
    ${wAll.slice(0, 6).map(w => `<div class="list-row"><span class="grow num">${esc(longDate(w.date))}</span><b class="num">${fmt1(w.kg)} kg</b><button class="iconbtn sm" data-act="delweight" data-id="${w.id}" aria-label="Usuń">${ic('i-trash')}</button></div>`).join('')}
  </div>
  <div class="card"><h3>Historia dzienna</h3>${ds.slice().reverse().filter((d, i) => has[n - 1 - i]).map(d => { const t = sum(entries(d)); return `<button class="list-row" data-act="openday" data-d="${d}"><span class="grow">${esc(dayLabel(d))}</span>${dots(t)}<b class="num">${fmt(t.kcal)}</b></button>`; }).join('') || '<div class="empty small">Brak wpisów w tym okresie</div>'}</div>`;
}

function prodRow(p, act = 'product') {
  const thumb = p.img ? `<img class="thumb" src="${esc(p.img)}" alt="" loading="lazy">` : `<div class="thumb">${esc((p.name || '?')[0].toUpperCase())}</div>`;
  const badge = { off: '<span class="badge off">OFF</span>', custom: '<span class="badge custom">Mój</span>', base: '', ai: '<span class="badge ai">AI</span>' }[p.src] || '';
  return `<button class="list-row" data-act="${act}" data-id="${esc(p.id)}">${thumb}<div class="grow"><div class="ellip">${esc(p.name)} ${p.fav ? '<span style="color:var(--c)">★</span>' : ''}</div>
    <div class="small muted ellip num">${p.brand ? esc(p.brand) + ' · ' : ''}${fmt(p.per100.kcal)} kcal · B ${fmt1(p.per100.p)} W ${fmt1(p.per100.c)} T ${fmt1(p.per100.f)} /100 g</div></div>${badge}</button>`;
}
function viewFavs() {
  const prods = Object.values(S.products);
  const seg = UI.favSeg;
  let body = '';
  if (seg === 'products') {
    const l = prods.filter(p => p.fav).sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    body = l.length ? `<div class="card" style="padding:4px 16px">${l.map(p => prodRow(p)).join('')}</div>` : `<div class="card empty">${ic('i-star')}<div>Brak ulubionych produktów.<br>Oznacz produkt gwiazdką podczas dodawania.</div></div>`;
  } else if (seg === 'meals') {
    body = S.meals.length ? `<div class="card" style="padding:4px 16px">${S.meals.map(m => { const t = sum(m.items); return `<button class="list-row" data-act="savedmeal" data-id="${m.id}"><div class="thumb">${ic('m-lunch')}</div><div class="grow"><div class="ellip">${esc(m.name)}</div><div class="small muted">${m.items.length} skł. · ${fmt(t.kcal)} kcal · ${dots(t)}</div></div></button>`; }).join('')}</div>`
      : `<div class="card empty">${ic('m-lunch')}<div>Brak zapisanych posiłków.<br>Na ekranie Home wybierz ⋯ przy posiłku → „Zapisz jako ulubiony posiłek”.</div></div>`;
  } else if (seg === 'mine') {
    const l = prods.filter(p => p.src === 'custom').sort((a, b) => a.name.localeCompare(b.name, 'pl'));
    body = `<button class="btn primary block" data-act="newproduct" style="margin-bottom:12px">${ic('i-plus')} Nowy własny produkt</button>` +
      (l.length ? `<div class="card" style="padding:4px 16px">${l.map(p => prodRow(p)).join('')}</div>` : `<div class="card empty small">Tu pojawią się produkty dodane przez Ciebie.</div>`);
  } else {
    const l = prods.filter(p => p.last).sort((a, b) => b.last - a.last).slice(0, 40);
    body = l.length ? `<div class="card" style="padding:4px 16px">${l.map(p => prodRow(p)).join('')}</div>` : `<div class="card empty small">Brak ostatnio używanych produktów.</div>`;
  }
  return `<h1>Ulubione</h1><div class="seg">${[['products', 'Produkty'], ['meals', 'Posiłki'], ['mine', 'Moje'], ['recent', 'Ostatnie']].map(([k, l]) => `<button class="${seg === k ? 'on' : ''}" data-act="favseg" data-s="${k}">${l}</button>`).join('')}</div>${body}`;
}

// ---------- Profil, cele, ustawienia ----------
const ACT = [[1.2, 'Siedzący tryb życia'], [1.375, 'Lekka aktywność (1–3×/tydz.)'], [1.55, 'Umiarkowana (3–5×/tydz.)'], [1.725, 'Wysoka (6–7×/tydz.)'], [1.9, 'Bardzo wysoka / praca fizyczna']];
const DIETS = [['standard', 'Standardowa'], ['vege', 'Wegetariańska'], ['vegan', 'Wegańska'], ['lactose', 'Bez laktozy'], ['gluten', 'Bezglutenowa'], ['lowcarb', 'Niskowęglowodanowa'], ['highprotein', 'Wysokobiałkowa']];
const opt = (list, val) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${l}</option>`).join('');

function suggestGoals(pr) {
  const w = num(pr.weight), h = num(pr.height), a = num(pr.age);
  const bmr = 10 * w + 6.25 * h - 5 * a + (pr.sex === 'm' ? 5 : -161);
  const tdee = bmr * num(pr.activity || 1.4);
  const factor = { maintain: 1, lose: 0.9, gain: 1.1 }[pr.goalType] || 1;
  const kcal = Math.round(Math.max(tdee * factor, bmr, 1200) / 10) * 10; // nigdy poniżej podstawowej przemiany materii
  const fatPct = pr.diet === 'lowcarb' ? 0.4 : 0.3;
  const pPerKg = pr.diet === 'highprotein' ? 2 : 1.6;
  const p = Math.round(Math.min(pPerKg * w, kcal * 0.35 / 4));
  const f = Math.round(kcal * fatPct / 9);
  const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
  return { kcal, p, c, f, bmr: Math.round(bmr), tdee: Math.round(tdee) };
}

const AI = {
  gemini: { name: 'Google Gemini', model: 'gemini-3.5-flash-lite', key: true,
    cost: 'Darmowy limit w Google AI Studio (bez karty płatniczej) — wystarcza na kilkadziesiąt zdjęć dziennie. Uwaga: w darmowym planie Google może wykorzystywać przesłane zdjęcia do ulepszania swoich usług. Po włączeniu płatności: ok. 0,2 centa (ok. 1 grosz) za zdjęcie.' },
  openai: { name: 'OpenAI', model: 'gpt-5.4-mini', key: true, endpoint: 'https://api.openai.com/v1',
    cost: 'Płatne z góry (doładowanie konta OpenAI, min. kilka dolarów). Ok. 0,3–0,5 centa za zdjęcie (ok. 1–2 grosze). Brak darmowego planu.' },
  custom: { name: 'Lokalny model (Ollama / LM Studio)', model: 'qwen2.5vl:7b', key: false,
    cost: 'Całkowicie darmowe i prywatne — model działa na Twoim komputerze. Wymaga mocnego PC (najlepiej karta graficzna 8 GB+). Działa, gdy aplikacja jest otwarta na tym komputerze (adres localhost). Na iPhonie wymaga tunelu HTTPS — opis w instrukcji.' },
};
function aiCfg() {
  const a = S.settings.ai, P = AI[a.provider] || AI.gemini;
  return { prov: a.provider, P, key: (a.keys[a.provider] || '').trim(), model: (a.models[a.provider] || P.model).trim(),
    endpoint: (a.provider === 'openai' ? P.endpoint : a.endpoint || '').replace(/\/+$/, '') };
}
const aiReady = () => { const c = aiCfg(); return c.P.key ? !!c.key : !!c.endpoint; };

function viewProfile() {
  const pr = S.profile, g = S.goals, st = S.settings, c = aiCfg();
  const kcalM = g.p * 4 + g.c * 4 + g.f * 9;
  const pct = v => kcalM ? r0(v / kcalM * 100) : 0;
  const rem = st.rem;
  return `<h1>Profil</h1>
  <div class="card"><h2 style="margin-bottom:14px">Twoje dane</h2>
    <div class="grid2">
      <label class="f"><span>Płeć</span><select class="in" data-bind="profile.sex">${opt([['m', 'Mężczyzna'], ['k', 'Kobieta']], pr.sex)}</select></label>
      <label class="f"><span>Wiek</span><input class="in" type="number" inputmode="numeric" data-bind="profile.age" value="${pr.age}"></label>
      <label class="f"><span>Wzrost (cm)</span><input class="in" type="number" inputmode="numeric" data-bind="profile.height" value="${pr.height}"></label>
      <label class="f"><span>Waga (kg)</span><input class="in" type="number" inputmode="decimal" step="0.1" data-bind="profile.weight" value="${pr.weight}"></label>
    </div>
    <label class="f"><span>Poziom aktywności</span><select class="in" data-bind="profile.activity">${opt(ACT, pr.activity)}</select></label>
    <label class="f"><span>Preferencje żywieniowe</span><select class="in" data-bind="profile.diet">${opt(DIETS, pr.diet)}</select></label>
    <label class="f" style="margin:0"><span>Uwagi (alergie, nielubiane produkty)</span><input class="in" data-bind="profile.dietNote" value="${esc(pr.dietNote)}" placeholder="np. bez orzechów"></label>
  </div>

  <div class="card"><h2 style="margin-bottom:14px">Cele dzienne</h2>
    <label class="f"><span>Kalorie (kcal)</span><input class="in num" type="number" inputmode="numeric" data-bind="goals.kcal" value="${g.kcal}"></label>
    <div class="grid3">
      <label class="f"><span style="color:var(--p)">Białko (g)</span><input class="in" type="number" inputmode="numeric" data-bind="goals.p" value="${g.p}"></label>
      <label class="f"><span style="color:var(--c)">Węgl. (g)</span><input class="in" type="number" inputmode="numeric" data-bind="goals.c" value="${g.c}"></label>
      <label class="f"><span style="color:var(--f)">Tłuszcze (g)</span><input class="in" type="number" inputmode="numeric" data-bind="goals.f" value="${g.f}"></label>
    </div>
    <div class="small muted num">Makro = ${fmt(kcalM)} kcal · B ${pct(g.p * 4)}% · W ${pct(g.c * 4)}% · T ${pct(g.f * 9)}%${Math.abs(kcalM - g.kcal) > g.kcal * 0.08 ? ' — <span style="color:var(--c)">różni się od celu kalorii</span>' : ''}</div>
    <label class="f" style="margin-top:14px"><span>Kierunek</span><select class="in" data-bind="profile.goalType">${opt([['maintain', 'Utrzymanie wagi'], ['lose', 'Łagodna redukcja (−10%)'], ['gain', 'Łagodny przyrost (+10%)']], pr.goalType)}</select></label>
    <button class="btn block" data-act="suggest">${ic('i-ai')} Zaproponuj cele na podstawie profilu</button>
    <div class="note">Propozycja to szacunek (wzór Mifflin-St Jeor) i nigdy nie schodzi poniżej Twojej podstawowej przemiany materii. Cele możesz wpisać ręcznie — najlepiej skonsultuj je z dietetykiem lub lekarzem.</div>
  </div>

  <div class="card" id="ai"><h2 style="margin-bottom:6px">AI — rozpoznawanie zdjęć</h2>
    <div class="small" style="margin-bottom:14px;color:${aiReady() ? 'var(--f)' : 'var(--c)'}">${aiReady() ? '● Skonfigurowane' : '● Nieskonfigurowane — rozpoznawanie zdjęć nie zadziała'}</div>
    <label class="f"><span>Dostawca</span><select class="in" data-bind="settings.ai.provider" data-rerender="1">${opt(Object.entries(AI).map(([k, v]) => [k, v.name]), c.prov)}</select></label>
    <div class="note">${esc(c.P.cost)}</div>
    ${c.P.key ? `<label class="f"><span>Klucz API (zapisany tylko na tym urządzeniu)</span><input class="in" type="password" autocomplete="off" data-bind="settings.ai.keys.${c.prov}" data-rerender="1" value="${esc(c.key)}" placeholder="${c.prov === 'gemini' ? 'AIza…' : 'sk-…'}"></label>` : ''}
    ${c.prov === 'custom' ? `<label class="f"><span>Adres serwera (OpenAI-compatible)</span><input class="in" data-bind="settings.ai.endpoint" data-rerender="1" value="${esc(S.settings.ai.endpoint)}"></label>` : ''}
    <label class="f"><span>Model</span><input class="in" data-bind="settings.ai.models.${c.prov}" value="${esc(c.model)}"></label>
    <button class="btn block" data-act="aitest">${ic('i-check')} Sprawdź połączenie</button>
    <div class="note">Zdjęcie jest wysyłane do wybranego dostawcy tylko po naciśnięciu „Analizuj” i po Twojej zgodzie. Klucz nie trafia do kodu aplikacji ani do kopii zapasowej.</div>
  </div>

  <div class="card"><div class="row between"><h2>Przypomnienia</h2><label class="switch"><input type="checkbox" data-bind="settings.rem.on" data-rerender="1" ${rem.on ? 'checked' : ''}><i></i></label></div>
    ${rem.on ? MEALS.map(m => `<div class="list-row"><label class="switch"><input type="checkbox" data-bind="settings.rem.meals.${m.id}" ${rem.meals[m.id] ? 'checked' : ''}><i></i></label><span class="grow">${m.name}</span><input class="in" type="time" style="width:120px;height:40px" data-bind="settings.rem.times.${m.id}" value="${rem.times[m.id] || m.t}"></div>`).join('') +
      `<div class="grid2" style="margin-top:8px"><button class="btn sm" data-act="ics">${ic('i-cal')} Do kalendarza</button><button class="btn sm" data-act="testnotif">Test powiadomienia</button></div>
      <div class="note">Powiadomienia z aplikacji działają, gdy jest otwarta (na iPhonie: iOS 16.4+ i aplikacja dodana do ekranu głównego). Najpewniejsze są przypomnienia w Kalendarzu iPhone'a — przycisk „Do kalendarza” tworzy codzienne alarmy o wybranych godzinach.</div>` : '<p class="small muted" style="margin:8px 0 0">Włącz, aby ustawić godziny posiłków.</p>'}
  </div>

  <div class="card"><h2 style="margin-bottom:14px">Wygląd</h2>
    <div class="seg" style="background:var(--card2)">${[['dark', 'Ciemny'], ['oled', 'OLED'], ['light', 'Jasny']].map(([k, l]) => `<button class="${st.theme === k ? 'on' : ''}" data-act="theme" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="row">${[['violet', '#a855f7'], ['pink', '#ec4899'], ['blue', '#3b82f6'], ['lime', '#84cc16']].map(([k, c]) => `<button data-act="accent" data-v="${k}" aria-label="Kolor ${k}" style="width:42px;height:42px;border-radius:50%;background:${c};outline:${st.accent === k ? '3px solid var(--text)' : 'none'};outline-offset:3px"></button>`).join('')}</div>
  </div>

  <div class="card"><div class="row between"><div class="grow"><h2>Open Food Facts</h2><div class="small muted">Wyszukiwanie i skaner kodów w otwartej bazie (darmowe)</div></div><label class="switch"><input type="checkbox" data-bind="settings.off" ${st.off ? 'checked' : ''}><i></i></label></div>
    <div class="note">Do bazy wysyłany jest tylko wpisany tekst lub kod kreskowy — żadne dane osobowe.</div></div>

  <div class="card"><h2 style="margin-bottom:6px">Dane i kopia zapasowa</h2>
    <div class="small muted" style="margin-bottom:14px">Dane są tylko na tym urządzeniu. Ostatnia kopia: ${st.lastBackup ? esc(longDate(st.lastBackup)) : '<span style="color:var(--c)">nigdy</span>'}</div>
    <div class="grid2"><button class="btn sm" data-act="backup">${ic('i-copy')} Kopia (JSON)</button><button class="btn sm" data-act="restore">Przywróć kopię</button>
    <button class="btn sm" data-act="csv">CSV — wpisy</button><button class="btn sm" data-act="csvdays">CSV — dni</button></div>
    <button class="btn danger block" style="margin-top:10px" data-act="wipe">${ic('i-trash')} Usuń wszystkie dane</button>
    <input type="file" id="restoreFile" accept="application/json,.json" class="hidden" data-change="restorefile">
  </div>
  <p class="small dim" style="text-align:center">Nutrify AI ${VERSION} · bez reklam, kont i subskrypcji</p>`;
}

function viewOnboarding() {
  const pr = S.profile, st = UI.onb;
  const steps = `<div class="steps">${[0, 1, 2].map(i => `<i class="${i <= st ? 'on' : ''}"></i>`).join('')}</div>`;
  if (st === 0) return `<div class="onb"><div class="logo">${ic('i-ai')}</div><h1 style="font-size:36px;margin:0 0 10px">Nutrify AI</h1>
    <p class="muted" style="font-size:17px;margin:0 0 26px">Twój prywatny licznik kalorii. Skaner kodów, baza produktów i rozpoznawanie posiłków ze zdjęć.</p>
    <div class="card"><div class="row" style="margin-bottom:10px">${ic('i-check')}<span>Dane tylko na Twoim telefonie</span></div><div class="row" style="margin-bottom:10px">${ic('i-check')}<span>Bez konta, reklam i subskrypcji</span></div><div class="row">${ic('i-check')}<span>Działa offline</span></div></div>
    <button class="btn primary block" style="margin-top:14px" data-act="onbnext">Zaczynamy</button>
    <button class="btn block" style="margin-top:8px;background:none" data-act="onbskip">Pomiń — ustawię później</button></div>`;
  if (st === 1) return `<div class="onb">${steps}<h1>O Tobie</h1><p class="muted" style="margin-top:-8px">Potrzebne tylko do zaproponowania celu. Zostaje na urządzeniu.</p>
    <div class="grid2">
      <label class="f"><span>Płeć</span><select class="in" data-bind="profile.sex">${opt([['m', 'Mężczyzna'], ['k', 'Kobieta']], pr.sex)}</select></label>
      <label class="f"><span>Wiek</span><input class="in" type="number" inputmode="numeric" data-bind="profile.age" value="${pr.age}"></label>
      <label class="f"><span>Wzrost (cm)</span><input class="in" type="number" inputmode="numeric" data-bind="profile.height" value="${pr.height}"></label>
      <label class="f"><span>Waga (kg)</span><input class="in" type="number" inputmode="decimal" step="0.1" data-bind="profile.weight" value="${pr.weight}"></label>
    </div>
    <label class="f"><span>Poziom aktywności</span><select class="in" data-bind="profile.activity">${opt(ACT, pr.activity)}</select></label>
    <label class="f"><span>Preferencje żywieniowe</span><select class="in" data-bind="profile.diet">${opt(DIETS, pr.diet)}</select></label>
    <button class="btn primary block" data-act="onbnext">Dalej</button></div>`;
  const s = suggestGoals(pr);
  return `<div class="onb">${steps}<h1>Twój cel</h1>
    <div class="seg">${[['maintain', 'Utrzymanie'], ['lose', 'Redukcja −10%'], ['gain', 'Przyrost +10%']].map(([k, l]) => `<button class="${pr.goalType === k ? 'on' : ''}" data-act="onbgoal" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="card" style="text-align:center"><div class="tiny muted">Proponowany cel</div><div class="big num" style="margin:8px 0" id="onbK">${fmt(s.kcal)}</div><div class="muted small">kcal dziennie · zapotrzebowanie ok. ${fmt(s.tdee)} kcal</div></div>
    <div class="grid3">
      <label class="f"><span style="color:var(--p)">Białko (g)</span><input class="in" id="oP" type="number" value="${s.p}"></label>
      <label class="f"><span style="color:var(--c)">Węgl. (g)</span><input class="in" id="oC" type="number" value="${s.c}"></label>
      <label class="f"><span style="color:var(--f)">Tłuszcze (g)</span><input class="in" id="oF" type="number" value="${s.f}"></label>
    </div>
    <label class="f"><span>Kalorie (możesz zmienić)</span><input class="in" id="oK" type="number" value="${s.kcal}"></label>
    <div class="note">To łagodna, bezpieczna propozycja — nigdy poniżej podstawowej przemiany materii (${fmt(s.bmr)} kcal). Cele zmienisz w każdej chwili w Profilu. W razie wątpliwości skonsultuj je z dietetykiem.</div>
    <button class="btn primary block" data-act="onbdone">Gotowe</button></div>`;
}

// ---------- Dodawanie: menu PLUS ----------
function openAdd(meal) {
  UI.target = { date: UI.date, meal: meal || (UI.date === today() ? guessMeal() : 'lunch') };
  const sh = openSheet(sheetHead('Dodaj posiłek') + `
    <div class="chips" id="mealChips" style="margin-bottom:16px">${mealChips(UI.target.meal)}</div>
    <button class="bigopt" data-l="search"><div class="ic" style="background:linear-gradient(135deg,#8b5cf6,#6d28d9)">${ic('i-search')}</div><div><b>Wyszukaj produkt</b><span class="small muted">Baza podstawowa, Twoje produkty i Open Food Facts</span></div></button>
    <button class="bigopt" data-l="scan"><div class="ic" style="background:linear-gradient(135deg,#3b82f6,#0ea5e9)">${ic('i-barcode')}</div><div><b>Skanuj kod kreskowy</b><span class="small muted">EAN-13 i EAN-8 aparatem</span></div></button>
    <button class="bigopt" data-l="ai"><div class="ic" style="background:linear-gradient(135deg,var(--accent2),#f97316)">${ic('i-camera')}</div><div><b>Zrób zdjęcie posiłku AI</b><span class="small muted">${aiReady() ? 'Rozpoznanie składników i kalorii' : 'Wymaga konfiguracji AI w Profilu'}</span></div></button>
    <div class="grid2"><button class="btn sm" data-l="quick">${ic('i-edit')} Wpis ręczny</button><button class="btn sm" data-l="newprod">${ic('i-plus')} Własny produkt</button></div>`);
  sh.addEventListener('click', e => {
    const c = e.target.closest('[data-meal-chip]');
    if (c) { UI.target.meal = c.dataset.mealChip; $('#mealChips', sh).innerHTML = mealChips(UI.target.meal); return; }
    const l = e.target.closest('[data-l]')?.dataset.l; if (!l) return;
    closeSheet();
    ({ search: openSearch, scan: openScanner, ai: openAI, quick: openQuick, newprod: () => openProductForm(null) })[l]();
  });
}
const mealChips = sel => MEALS.map(m => `<button class="chip ${m.id === sel ? 'on' : ''}" data-meal-chip="${m.id}">${m.name}</button>`).join('');
const defaultTime = (date, meal) => date === today() ? nowHM() : (MEALS.find(m => m.id === meal)?.t || '12:00');

// ---------- Wyszukiwarka ----------
let offTimer, offCtrl;
function openSearch() {
  const sh = openSheet(`<div class="sheet-h"><button class="iconbtn sm" data-act="close">${ic('i-left')}</button><h2>Dodaj: ${esc(mealName(UI.target.meal))}</h2></div>
    <div style="position:sticky;top:-8px;background:var(--bg);padding:4px 0 10px;z-index:2">
      <input class="in" id="q" type="search" placeholder="Szukaj produktu…" autocomplete="off" enterkeyhint="search">
      <div class="chips" id="filters" style="margin-top:10px">${[['all', 'Wszystko'], ['fav', 'Ulubione'], ['mine', 'Moje'], ['recent', 'Ostatnie'], ['base', 'Podstawowe'], ['off', 'Open Food Facts'], ['highp', 'Białko 15 g+']].map(([k, l]) => `<button class="chip ${UI.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
    </div><div id="results"></div>`, { full: true, onClose: () => { clearTimeout(offTimer); offCtrl?.abort(); } });
  const q = $('#q', sh), res = $('#results', sh);
  const run = () => renderResults(q.value.trim(), res);
  q.addEventListener('input', run);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { q.blur(); run(); } });
  sh.addEventListener('click', e => {
    const f = e.target.closest('[data-f]');
    if (f) { UI.filter = f.dataset.f; $$('#filters .chip', sh).forEach(c => c.classList.toggle('on', c === f)); run(); }
  });
  run();
  setTimeout(() => q.focus(), 350);
}
function localSearch(q) {
  const all = new Map();
  BASE.forEach(p => all.set(p.id, p));
  Object.values(S.products).forEach(p => all.set(p.id, p));
  let list = [...all.values()];
  const f = UI.filter;
  if (f === 'fav') list = list.filter(p => p.fav);
  if (f === 'mine') list = list.filter(p => p.src === 'custom');
  if (f === 'recent') list = list.filter(p => p.last);
  if (f === 'base') list = list.filter(p => p.src === 'base');
  if (f === 'off') list = list.filter(p => p.src === 'off');
  if (f === 'highp') list = list.filter(p => p.per100.p >= 15);
  if (q) {
    const words = norm(q).split(/\s+/).filter(Boolean);
    list = list.filter(p => { const h = norm(p.name + ' ' + (p.brand || '') + ' ' + (p.barcode || '')); return words.every(w => h.includes(w)); });
    list.sort((a, b) => (b.fav ? 2 : 0) + (b.last ? 1 : 0) - (a.fav ? 2 : 0) - (a.last ? 1 : 0) || norm(a.name).indexOf(norm(q)) - norm(b.name).indexOf(norm(q)));
  } else if (f === 'all') {
    list = list.filter(p => p.fav || p.last).sort((a, b) => (b.last || 0) - (a.last || 0));
  } else list.sort((a, b) => (b.last || 0) - (a.last || 0) || a.name.localeCompare(b.name, 'pl'));
  return list.slice(0, 60);
}
function renderResults(q, el) {
  const list = localSearch(q);
  let html = '';
  if (!q && UI.filter === 'all') html += `<div class="tiny muted section-title" style="margin-top:4px">Ulubione i ostatnie</div>`;
  html += list.length ? `<div class="card" style="padding:4px 16px">${list.map(p => prodRow(p, 'pickprod')).join('')}</div>`
    : (q || UI.filter !== 'all' ? '' : `<div class="card empty small">Zacznij pisać, np. „kurczak”, „jogurt”, „banan”.</div>`);
  const useOff = S.settings.off && q.length >= 3 && ['all', 'off'].includes(UI.filter);
  if (useOff) html += `<div class="tiny muted section-title">Open Food Facts</div><div id="offRes"><div class="card small muted">${navigator.onLine ? 'Szukam…' : 'Brak internetu — pokazuję tylko produkty zapisane na urządzeniu.'}</div></div>`;
  if (q) html += `<button class="btn block" data-act="newproduct" style="margin-top:8px">${ic('i-plus')} Nie ma? Dodaj „${esc(q)}” jako własny produkt</button>`;
  el.innerHTML = html;
  clearTimeout(offTimer); offCtrl?.abort();
  if (useOff && navigator.onLine) offTimer = setTimeout(() => offSearch(q), 650);
}
const OFF = 'https://world.openfoodfacts.org';
const OFF_FIELDS = 'code,product_name,product_name_pl,brands,nutriments,image_front_small_url,image_small_url,serving_quantity';
function parseOff(p) {
  const n = p.nutriments || {};
  let kcal = num(n['energy-kcal_100g']);
  if (!kcal && n.energy_100g) kcal = num(n.energy_100g) / 4.184;
  const name = (p.product_name_pl || p.product_name || '').trim();
  if (!name || (!kcal && !n.proteins_100g)) return null;
  return {
    id: 'off:' + p.code, src: 'off', barcode: p.code, name, brand: (p.brands || '').split(',')[0].trim(),
    img: p.image_front_small_url || p.image_small_url || '',
    per100: { kcal: r1(kcal), p: r1(num(n.proteins_100g)), c: r1(num(n.carbohydrates_100g)), f: r1(num(n.fat_100g)) },
    portion: num(p.serving_quantity) > 0 ? { label: 'porcja', g: r0(num(p.serving_quantity)) } : null,
  };
}
const offTemp = {};
async function offSearch(q) {
  offCtrl = new AbortController();
  const box = () => $('#offRes');
  try {
    const url = `${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&lc=pl&fields=${OFF_FIELDS}`;
    const r = await fetch(url, { signal: offCtrl.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const list = (j.products || []).map(parseOff).filter(Boolean);
    list.forEach(p => offTemp[p.id] = S.products[p.id] || p);
    if (box()) box().innerHTML = list.length ? `<div class="card" style="padding:4px 16px">${list.map(p => prodRow(offTemp[p.id], 'pickprod')).join('')}</div>` : '<div class="card small muted">Brak wyników w Open Food Facts.</div>';
  } catch (e) {
    if (e.name === 'AbortError') return;
    if (box()) box().innerHTML = `<div class="card small muted">Open Food Facts nie odpowiada (${esc(e.message)}). Spróbuj za chwilę — baza ma limit zapytań.</div>`;
  }
}

// ---------- Karta produktu ----------
function openProduct(p) {
  const tgt = UI.target;
  let grams = p.portion?.g || 100, meal = tgt.meal;
  const sh = openSheet(`${sheetHead('', `<button class="iconbtn sm" data-l="fav" aria-label="Ulubione" style="color:${p.fav ? 'var(--c)' : 'inherit'}">${ic('i-star')}</button><button class="iconbtn sm" data-l="edit" aria-label="Edytuj">${ic('i-edit')}</button>`)}
    <div class="row" style="margin:-6px 0 16px">${p.img ? `<img class="thumb" style="width:64px;height:64px" src="${esc(p.img)}" alt="">` : ''}
      <div class="grow"><h2 style="font-size:22px">${esc(p.name)}</h2><div class="muted small">${esc(p.brand || '')} ${p.barcode ? '· ' + esc(p.barcode) : ''} ${p.src === 'base' ? '· wartości przybliżone' : ''}</div></div></div>
    <div class="grid4 card" style="text-align:center">${[['kcal', 'kcal', ''], ['p', 'białko', 'var(--p)'], ['c', 'węgl.', 'var(--c)'], ['f', 'tłuszcz', 'var(--f)']].map(([k, l, col]) => `<div><b class="num" style="color:${col}">${fmt1(p.per100[k])}</b><div class="tiny muted">${l}</div></div>`).join('')}<div class="tiny dim" style="grid-column:1/-1">na 100 g</div></div>
    <label class="f"><span>Ilość (g)</span><div class="row"><button class="iconbtn" data-l="minus">−</button><input class="in grow num" id="g" type="number" inputmode="decimal" value="${grams}" style="text-align:center;font-size:22px;font-weight:700"><button class="iconbtn" data-l="plus">+</button></div></label>
    <div class="chips" style="margin-bottom:14px">${p.portion ? `<button class="chip" data-g="${p.portion.g}">${esc(p.portion.label)} (${p.portion.g} g)</button>` : ''}${[50, 100, 150, 200, 250].map(v => `<button class="chip" data-g="${v}">${v} g</button>`).join('')}</div>
    <div class="chips" id="pm" style="margin-bottom:14px">${mealChips(meal)}</div>
    <label class="f"><span>Godzina</span><input class="in" id="tm" type="time" value="${defaultTime(tgt.date, meal)}"></label>
    <div class="card hero" style="padding:16px" id="tot"></div>
    <button class="btn primary block" data-l="add">${ic('i-plus')} Dodaj do dziennika (${esc(dayLabel(tgt.date))})</button>`);
  const gIn = $('#g', sh);
  const upd = () => {
    grams = Math.max(0, num(gIn.value));
    const m = mac({ grams, per100: p.per100 });
    $('#tot', sh).innerHTML = `<div class="grow"><div class="tiny muted">Razem</div><div class="big num">${fmt(m.kcal)} <span class="small muted">kcal</span></div></div>${dots(m)}`;
  };
  gIn.addEventListener('input', upd); upd();
  sh.addEventListener('click', e => {
    const g = e.target.closest('[data-g]'); if (g) { gIn.value = g.dataset.g; upd(); return; }
    const mc = e.target.closest('[data-meal-chip]'); if (mc) { meal = mc.dataset.mealChip; $('#pm', sh).innerHTML = mealChips(meal); return; }
    const l = e.target.closest('[data-l]')?.dataset.l;
    if (l === 'minus' || l === 'plus') { gIn.value = Math.max(0, r0(num(gIn.value) + (l === 'plus' ? 10 : -10))); upd(); }
    if (l === 'fav') { const np = remember(p, { fav: !S.products[p.id]?.fav }); p.fav = np.fav; e.target.closest('[data-l]').style.color = np.fav ? 'var(--c)' : 'inherit'; toast(np.fav ? 'Dodano do ulubionych' : 'Usunięto z ulubionych'); }
    if (l === 'edit') { closeSheet(); openProductForm(p); }
    if (l === 'add') {
      if (!(grams > 0)) return toast('Podaj ilość w gramach');
      const sp = remember(p, { last: Date.now(), used: (S.products[p.id]?.used || 0) + 1 });
      addEntries(tgt.date, [{ id: uid(), pid: sp.id, name: sp.name, brand: sp.brand || '', meal, time: $('#tm', sh).value || nowHM(), grams, per100: { ...sp.per100 }, src: sp.src }]);
      closeAll(); UI.date = tgt.date; go('home'); toast(`Dodano: ${sp.name} (${fmt(grams)} g)`);
    }
  });
}

// ---------- Własny produkt / wpis ręczny ----------
function openProductForm(p, barcode = '') {
  const isCustom = p?.src === 'custom';
  const q = $('#q')?.value?.trim() || '';
  const v = p || { name: q, brand: '', barcode, per100: { kcal: '', p: '', c: '', f: '' }, portion: null };
  const sh = openSheet(sheetHead(isCustom ? 'Edytuj produkt' : p ? 'Edytuj wartości (własna kopia)' : 'Nowy produkt') + `
    ${barcode ? `<div class="note warn">Produktu o kodzie <b>${esc(barcode)}</b> nie ma w bazie. Uzupełnij dane z etykiety — następnym razem skaner go rozpozna.</div>` : ''}
    <label class="f"><span>Nazwa *</span><input class="in" id="pn" value="${esc(v.name)}" placeholder="np. Jogurt naturalny"></label>
    <div class="grid2"><label class="f"><span>Producent</span><input class="in" id="pb" value="${esc(v.brand || '')}"></label>
    <label class="f"><span>Kod kreskowy</span><input class="in" id="pe" inputmode="numeric" value="${esc(v.barcode || '')}"></label></div>
    <div class="tiny muted" style="margin:6px 4px 8px">Wartości na 100 g</div>
    <div class="grid2">
      <label class="f"><span>Kalorie (kcal) *</span><input class="in" id="pk" inputmode="decimal" value="${v.per100.kcal}"></label>
      <label class="f"><span style="color:var(--p)">Białko (g)</span><input class="in" id="pp" inputmode="decimal" value="${v.per100.p}"></label>
      <label class="f"><span style="color:var(--c)">Węglowodany (g)</span><input class="in" id="pc" inputmode="decimal" value="${v.per100.c}"></label>
      <label class="f"><span style="color:var(--f)">Tłuszcze (g)</span><input class="in" id="pf" inputmode="decimal" value="${v.per100.f}"></label>
    </div>
    <div class="grid2"><label class="f"><span>Porcja — nazwa</span><input class="in" id="pln" value="${esc(v.portion?.label || '')}" placeholder="np. kubek"></label>
    <label class="f"><span>Porcja — gramy</span><input class="in" id="plg" inputmode="decimal" value="${v.portion?.g || ''}"></label></div>
    <p class="small muted" id="hint"></p>
    <button class="btn primary block" data-l="save">${ic('i-check')} Zapisz produkt</button>
    ${isCustom ? `<button class="btn danger block" style="margin-top:8px" data-l="del">${ic('i-trash')} Usuń produkt</button>` : ''}`);
  const val = id => $(id, sh).value;
  const hint = () => { const k = num(val('#pp')) * 4 + num(val('#pc')) * 4 + num(val('#pf')) * 9; $('#hint', sh).textContent = k ? `Z makroskładników wychodzi ok. ${fmt(k)} kcal / 100 g.` : ''; };
  sh.addEventListener('input', hint); hint();
  sh.addEventListener('click', e => {
    const l = e.target.closest('[data-l]')?.dataset.l;
    if (l === 'del') { if (!confirm('Usunąć ten produkt? Wpisy w dzienniku zostaną.')) return; delete S.products[p.id]; save(); closeSheet(); render(); toast('Usunięto produkt'); }
    if (l !== 'save') return;
    const per100 = { kcal: num(val('#pk')), p: num(val('#pp')), c: num(val('#pc')), f: num(val('#pf')) };
    const name = val('#pn').trim();
    if (!name) return toast('Podaj nazwę produktu');
    if (!(per100.kcal > 0) || per100.kcal > 950 || [per100.p, per100.c, per100.f].some(x => x < 0 || x > 100)) return toast('Sprawdź wartości: kcal 1–950, makro 0–100 g na 100 g');
    const pg = num(val('#plg'));
    const prod = { id: isCustom ? p.id : 'c:' + uid(), src: 'custom', name, brand: val('#pb').trim(), barcode: val('#pe').replace(/\D/g, ''), per100,
      portion: pg > 0 ? { label: val('#pln').trim() || 'porcja', g: pg } : null, img: p?.img || '', fav: p?.fav || false, last: p?.last };
    S.products[prod.id] = { ...(S.products[prod.id] || {}), ...prod };
    save(); closeSheet(); toast('Zapisano produkt'); render();
    if (!isCustom) openProduct(S.products[prod.id]);
  });
}

function openQuick() {
  const tgt = UI.target;
  const sh = openSheet(sheetHead('Wpis ręczny') + `
    <label class="f"><span>Nazwa *</span><input class="in" id="qn" placeholder="np. Obiad u mamy"></label>
    <label class="f"><span>Ilość (g)</span><input class="in" id="qg" inputmode="decimal" value="100"></label>
    <div class="tiny muted" style="margin:6px 4px 8px">Wartości dla całej porcji</div>
    <div class="grid2">
      <label class="f"><span>Kalorie (kcal) *</span><input class="in" id="qk" inputmode="decimal"></label>
      <label class="f"><span style="color:var(--p)">Białko (g)</span><input class="in" id="qp" inputmode="decimal"></label>
      <label class="f"><span style="color:var(--c)">Węglowodany (g)</span><input class="in" id="qc" inputmode="decimal"></label>
      <label class="f"><span style="color:var(--f)">Tłuszcze (g)</span><input class="in" id="qf" inputmode="decimal"></label>
    </div>
    <div class="chips" id="qm" style="margin-bottom:14px">${mealChips(tgt.meal)}</div>
    <button class="btn primary block" data-l="add">${ic('i-plus')} Dodaj</button>`);
  let meal = tgt.meal;
  sh.addEventListener('click', e => {
    const mc = e.target.closest('[data-meal-chip]'); if (mc) { meal = mc.dataset.mealChip; $('#qm', sh).innerHTML = mealChips(meal); return; }
    if (e.target.closest('[data-l]')?.dataset.l !== 'add') return;
    const v = id => num($(id, sh).value), name = $('#qn', sh).value.trim(), g = v('#qg') || 100;
    if (!name || !(v('#qk') > 0)) return toast('Podaj nazwę i kalorie');
    const k = 100 / g;
    addEntries(tgt.date, [{ id: uid(), name, meal, time: defaultTime(tgt.date, meal), grams: g, src: 'manual',
      per100: { kcal: v('#qk') * k, p: v('#qp') * k, c: v('#qc') * k, f: v('#qf') * k } }]);
    closeAll(); UI.date = tgt.date; go('home'); toast('Dodano wpis');
  });
}

// ---------- Edycja wpisu ----------
function openEntry(id) {
  const d = UI.date, list = entries(d), e = list.find(x => x.id === id); if (!e) return;
  let meal = e.meal;
  const sh = openSheet(sheetHead('Edytuj wpis') + `
    <label class="f"><span>Nazwa</span><input class="in" id="en" value="${esc(e.name)}"></label>
    <div class="grid2"><label class="f"><span>Ilość (g)</span><input class="in num" id="eg" type="number" inputmode="decimal" value="${r1(e.grams)}"></label>
    <label class="f"><span>Godzina</span><input class="in" id="et" type="time" value="${esc(e.time || '')}"></label></div>
    <div class="chips" id="em" style="margin-bottom:14px">${mealChips(meal)}</div>
    <div class="tiny muted" style="margin:6px 4px 8px">Wartości na 100 g</div>
    <div class="grid4">${[['kcal', 'kcal'], ['p', 'białko'], ['c', 'węgl.'], ['f', 'tłuszcz']].map(([k, l]) => `<label><input class="in" style="text-align:center;padding:0 6px" id="e_${k}" inputmode="decimal" value="${r1(e.per100[k])}"><span class="tiny muted" style="display:block;text-align:center;margin-top:4px">${l}</span></label>`).join('')}</div>
    <div class="card hero" style="padding:16px;margin-top:12px" id="etot"></div>
    <button class="btn primary block" data-l="save">${ic('i-check')} Zapisz zmiany</button>
    <div class="grid2" style="margin-top:8px"><button class="btn sm" data-l="copy">${ic('i-copy')} Kopiuj…</button><button class="btn sm danger" data-l="del">${ic('i-trash')} Usuń</button></div>`);
  const read = () => ({ grams: Math.max(0, num($('#eg', sh).value)), per100: { kcal: num($('#e_kcal', sh).value), p: num($('#e_p', sh).value), c: num($('#e_c', sh).value), f: num($('#e_f', sh).value) } });
  const upd = () => { const m = mac(read()); $('#etot', sh).innerHTML = `<div class="grow"><div class="tiny muted">Razem</div><div class="big num">${fmt(m.kcal)} <span class="small muted">kcal</span></div></div>${dots(m)}`; };
  sh.addEventListener('input', upd); upd();
  sh.addEventListener('click', ev => {
    const mc = ev.target.closest('[data-meal-chip]'); if (mc) { meal = mc.dataset.mealChip; $('#em', sh).innerHTML = mealChips(meal); return; }
    const l = ev.target.closest('[data-l]')?.dataset.l;
    if (l === 'save') {
      const r = read(); if (!(r.grams > 0)) return toast('Podaj ilość w gramach');
      Object.assign(e, r, { name: $('#en', sh).value.trim() || e.name, time: $('#et', sh).value, meal });
      setEntries(d, list); closeSheet(); render(); toast('Zapisano zmiany');
    }
    if (l === 'del') { setEntries(d, list.filter(x => x.id !== id)); closeSheet(); render(); toast('Usunięto wpis'); }
    if (l === 'copy') { closeSheet(); openCopy([e]); }
  });
}
function openCopy(items, title = 'Kopiuj do…') {
  let meal = items[0]?.meal || 'lunch';
  const sh = openSheet(sheetHead(esc(title)) + `<p class="small muted" style="margin-top:-6px">${items.length} poz. · ${fmt(sum(items).kcal)} kcal</p>
    <label class="f"><span>Dzień</span><input class="in" type="date" id="cd" value="${today()}"></label>
    <div class="chips" id="cm" style="margin-bottom:16px">${mealChips(meal)}</div>
    <button class="btn primary block" data-l="go">${ic('i-copy')} Kopiuj</button>`);
  sh.addEventListener('click', e => {
    const mc = e.target.closest('[data-meal-chip]'); if (mc) { meal = mc.dataset.mealChip; $('#cm', sh).innerHTML = mealChips(meal); return; }
    if (e.target.closest('[data-l]')?.dataset.l !== 'go') return;
    const d = $('#cd', sh).value || today();
    addEntries(d, items.map(x => ({ ...x, id: uid(), meal, per100: { ...x.per100 } })));
    closeAll(); UI.date = d; go('home'); toast(`Skopiowano do: ${dayLabel(d)}, ${mealName(meal)}`);
  });
}

function openSavedMeal(id) {
  const m = S.meals.find(x => x.id === id); if (!m) return;
  let meal = guessMeal();
  const t = sum(m.items);
  const sh = openSheet(sheetHead(esc(m.name)) + `
    <div class="card hero" style="padding:16px"><div class="grow"><div class="tiny muted">Razem</div><div class="big num">${fmt(t.kcal)} <span class="small muted">kcal</span></div></div>${dots(t)}</div>
    <div class="card" style="padding:4px 16px">${m.items.map(e => `<div class="list-row"><span class="grow ellip">${esc(e.name)}</span><span class="small muted num">${fmt(e.grams)} g</span><b class="num">${fmt(mac(e).kcal)}</b></div>`).join('')}</div>
    <div class="chips" id="sm" style="margin-bottom:14px">${mealChips(meal)}</div>
    <button class="btn primary block" data-l="add">${ic('i-plus')} Dodaj do: ${esc(dayLabel(UI.date))}</button>
    <button class="btn danger block" style="margin-top:8px" data-l="del">${ic('i-trash')} Usuń z ulubionych</button>`);
  sh.addEventListener('click', e => {
    const mc = e.target.closest('[data-meal-chip]'); if (mc) { meal = mc.dataset.mealChip; $('#sm', sh).innerHTML = mealChips(meal); return; }
    const l = e.target.closest('[data-l]')?.dataset.l;
    if (l === 'add') { addEntries(UI.date, m.items.map(x => ({ ...x, id: uid(), meal, time: defaultTime(UI.date, meal), per100: { ...x.per100 } }))); closeAll(); go('home'); toast(`Dodano: ${m.name}`); }
    if (l === 'del' && confirm(`Usunąć „${m.name}” z ulubionych?`)) { S.meals = S.meals.filter(x => x.id !== id); save(); closeSheet(); render(); }
  });
}

// ---------- Skaner kodów kreskowych ----------
let scan = null, zxPromise = null;
function loadZXing() {
  // shortcut: ZXing z CDN (zapamiętywany offline przez service worker); bez niego działa wbudowany dekoder EAN
  return zxPromise ||= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
    s.onload = () => {
      try {
        const Z = window.ZXing, hints = new Map();
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A]);
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
        const r = new Z.MultiFormatReader(); r.setHints(hints);
        res((g, w, h) => {
          const bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.RGBLuminanceSource(g, w, h)));
          return (r.decodeWithState ? r.decodeWithState(bmp) : r.decode(bmp, hints)).getText();
        });
      } catch (e) { rej(e); }
    };
    s.onerror = () => { zxPromise = null; rej(new Error('ZXing niedostępny')); };
    document.head.append(s);
  });
}
function closeScanner() {
  if (!scan) return;
  scan.stop = true; scan.stream?.getTracks().forEach(t => t.stop()); scan.el.remove(); scan = null;
}
async function openScanner() {
  const el = document.createElement('div'); el.className = 'scanner';
  el.innerHTML = `<video playsinline muted autoplay></video><div class="frame"></div>
    <div class="top"><b>Skanuj kod kreskowy</b><button class="iconbtn" data-act="scanclose" aria-label="Zamknij" style="background:rgba(40,40,40,.8)">${ic('i-x')}</button></div>
    <div class="bottom"><p class="small" id="scanStatus" style="text-align:center;opacity:.9">Uruchamiam aparat…</p>
    <div class="row"><input class="in grow" id="eanIn" inputmode="numeric" maxlength="13" placeholder="lub wpisz kod EAN ręcznie"><button class="btn primary sm" data-act="eanmanual">Szukaj</button></div></div>`;
  document.body.append(el);
  scan = { el, stream: null, stop: false, last: null };
  const me = scan, status = t => { const s = $('#scanStatus', el); if (s) s.textContent = t; };
  if (!navigator.mediaDevices?.getUserMedia) return status('Aparat niedostępny — aplikacja musi być otwarta przez HTTPS. Wpisz kod ręcznie.');
  try {
    me.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
  } catch (e) {
    return status(e.name === 'NotAllowedError' ? 'Brak zgody na aparat. Zezwól w Ustawienia → Safari → Aparat. Możesz wpisać kod ręcznie.' : 'Nie udało się uruchomić aparatu. Wpisz kod ręcznie.');
  }
  if (me.stop) return me.stream.getTracks().forEach(t => t.stop());
  const v = $('video', el); v.srcObject = me.stream; await v.play().catch(() => {});
  let detector = null, zx = null;
  if ('BarcodeDetector' in window) {
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('ean_13')) detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] }); } catch (e) { /* brak wsparcia */ }
  }
  if (!detector) zx = await loadZXing().catch(() => null);
  status('Skieruj aparat na kod kreskowy w ramce');
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  const tick = async () => {
    if (me.stop) return;
    let code = null;
    try {
      if (v.readyState >= 2 && v.videoWidth) {
        if (detector) code = (await detector.detect(v))[0]?.rawValue || null;
        else {
          const vw = v.videoWidth, vh = v.videoHeight, band = Math.round(vh * 0.36), k = Math.min(1, 1280 / vw);
          cv.width = Math.round(vw * k); cv.height = Math.round(band * k);
          ctx.drawImage(v, 0, Math.round(vh * 0.42 - band / 2), vw, band, 0, 0, cv.width, cv.height);
          const d = ctx.getImageData(0, 0, cv.width, cv.height).data, g = new Uint8ClampedArray(cv.width * cv.height);
          for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
          if (zx) { try { code = zx(g, cv.width, cv.height); } catch (e) { /* nie znaleziono w tej klatce */ } }
          if (!code) { const c2 = EAN.decodeImage(g, cv.width, cv.height); if (c2 && c2 === me.last) code = c2; me.last = c2; }
        }
      }
    } catch (e) { /* błąd klatki — próbujemy dalej */ }
    if (code && /^\d{12}$/.test(code)) code = '0' + code;
    if (code && EAN.checksumOk(code)) { navigator.vibrate?.(60); closeScanner(); lookupBarcode(code); return; }
    setTimeout(tick, detector ? 120 : 160);
  };
  tick();
}
async function lookupBarcode(code) {
  UI.target.date ||= UI.date;
  const local = Object.values(S.products).find(p => p.barcode === code && p.src === 'custom') || Object.values(S.products).find(p => p.barcode === code);
  if (local) return openProduct(local);
  if (!S.settings.off) return openProductForm(null, code);
  if (!navigator.onLine) { toast('Brak internetu — dodaj produkt ręcznie'); return openProductForm(null, code); }
  toast('Szukam produktu ' + code + '…');
  try {
    const r = await fetch(`${OFF}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
    const j = await r.json().catch(() => ({}));
    const p = j.status === 1 && j.product ? parseOff({ ...j.product, code }) : null;
    if (!p) { toast('Nie znaleziono w Open Food Facts'); return openProductForm(null, code); }
    openProduct(S.products[p.id] || p);
  } catch (e) { toast('Błąd połączenia z Open Food Facts'); openProductForm(null, code); }
}

// ---------- AI: rozpoznawanie posiłku ze zdjęcia ----------
const AI_PROMPT = `Jesteś doświadczonym dietetykiem. Przeanalizuj zdjęcie posiłku.
Rozpoznaj każdy widoczny składnik lub potrawę. Oszacuj wagę każdej porcji w gramach na podstawie wielkości (typowy talerz ma ok. 26 cm średnicy, widelec ok. 19 cm).
Dla KAŻDEGO składnika podaj wartości dla CAŁEJ oszacowanej porcji (nie na 100 g). Uwzględnij tłuszcz użyty do smażenia, sosy i dodatki, jeśli są widoczne.
Nazwy po polsku. Odpowiedz WYŁĄCZNIE poprawnym JSON bez komentarzy, w formacie:
{"dish":"nazwa całego dania","items":[{"name":"Pierś z kurczaka grillowana","type":"mięso","portion":"średnia porcja","grams":150,"kcal":248,"protein":46,"carbs":0,"fat":5}],"confidence":"low|medium|high","note":"krótka uwaga o niepewności"}
Jeśli na zdjęciu nie ma jedzenia, zwróć "items": [] i wyjaśnij w "note".`;

async function callAI(prompt, b64) {
  const c = aiCfg(), ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 90000);
  try {
    let r, j;
    if (c.prov === 'gemini') {
      const parts = [{ text: prompt }];
      if (b64) parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model)}:generateContent`, {
        method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': c.key },
        body: JSON.stringify({ contents: [{ parts }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }) });
      j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error?.message || 'HTTP ' + r.status);
      return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
    }
    const content = b64 ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b64 } }] : prompt;
    const h = { 'Content-Type': 'application/json' }; if (c.key) h.Authorization = 'Bearer ' + c.key;
    r = await fetch(c.endpoint + '/chat/completions', { method: 'POST', signal: ctrl.signal, headers: h, body: JSON.stringify({ model: c.model, messages: [{ role: 'user', content }] }) });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || 'HTTP ' + r.status);
    return j.choices?.[0]?.message?.content || '';
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('Przekroczono czas oczekiwania na odpowiedź AI');
    if (e instanceof TypeError) throw new Error(c.prov === 'custom' ? 'Brak połączenia z lokalnym serwerem (sprawdź adres i OLLAMA_ORIGINS)' : 'Brak połączenia z internetem');
    throw e;
  } finally { clearTimeout(to); }
}
function parseAI(txt) {
  const s = txt.indexOf('{'), e = txt.lastIndexOf('}');
  if (s < 0 || e < s) throw new Error('AI nie zwróciło danych w oczekiwanym formacie');
  const j = JSON.parse(txt.slice(s, e + 1));
  const items = (Array.isArray(j.items) ? j.items : []).map(it => ({
    name: String(it.name || 'Składnik').slice(0, 80), grams: Math.max(1, r0(num(it.grams)) || 100),
    kcal: Math.max(0, num(it.kcal ?? it.calories)), p: Math.max(0, num(it.protein ?? it.p)), c: Math.max(0, num(it.carbs ?? it.c)), f: Math.max(0, num(it.fat ?? it.f)),
  }));
  return { dish: String(j.dish || ''), items, confidence: j.confidence || '', note: String(j.note || '') };
}
function shrinkImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1024 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
      cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url); res(cv.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Nie udało się wczytać zdjęcia')); };
    img.src = url;
  });
}
function openAI() {
  const st = { img: null, res: null, meal: UI.target.meal, busy: false };
  const sh = openSheet('', { full: true });
  const draw = () => {
    const ready = aiReady();
    let body = '';
    if (!ready) body += `<div class="note warn"><b>AI nie jest skonfigurowane.</b> Aby rozpoznawać posiłki ze zdjęć, wybierz dostawcę w Profilu (np. darmowy klucz Google Gemini). Bez tego aplikacja nie będzie zgadywać — możesz użyć wyszukiwarki lub skanera.</div><button class="btn primary block" data-l="cfg">Skonfiguruj AI</button>`;
    if (!st.img) body += `<div class="grid2" style="margin-top:12px">
        <label class="bigopt" style="flex-direction:column;text-align:center"><div class="ic" style="background:linear-gradient(135deg,var(--accent),var(--accent2))">${ic('i-camera')}</div><b>Aparat</b><input type="file" accept="image/*" capture="environment" class="hidden" data-l-file></label>
        <label class="bigopt" style="flex-direction:column;text-align:center"><div class="ic" style="background:linear-gradient(135deg,#3b82f6,#0ea5e9)">${ic('i-image')}</div><b>Galeria</b><input type="file" accept="image/*" class="hidden" data-l-file></label></div>
        <div class="note">Wskazówka: fotografuj z góry, w dobrym świetle, cały talerz. Wynik to szacunek — zawsze możesz poprawić gramaturę.</div>`;
    else {
      body += `<img class="preview" src="${st.img}" alt="Zdjęcie posiłku">`;
      if (st.busy) body += `<div class="spinner"></div><p class="muted" style="text-align:center">Analizuję posiłek…</p>`;
      else if (!st.res) body += `<label class="f"><span>Dodatkowa informacja dla AI (opcjonalnie)</span><input class="in" id="aih" placeholder="np. ryż smażony na oleju, duża porcja"></label>
          <button class="btn primary block" data-l="go" ${ready ? '' : 'disabled'}>${ic('i-ai')} Analizuj zdjęcie</button><button class="btn block" style="margin-top:8px" data-l="reset">Wybierz inne zdjęcie</button>`;
      else body += aiResultHtml(st);
    }
    sh.innerHTML = `<div class="sheet-h"><button class="iconbtn sm" data-act="close">${ic('i-left')}</button><h2>Posiłek ze zdjęcia</h2><span class="badge ai">AI</span></div>${body}`;
  };
  const totals = () => st.res.items.reduce((a, x) => ({ kcal: a.kcal + x.kcal, p: a.p + x.p, c: a.c + x.c, f: a.f + x.f }), { kcal: 0, p: 0, c: 0, f: 0 });
  const updTot = () => { const t = totals(), el = $('#aitot', sh); if (el) el.innerHTML = `<div class="grow"><div class="tiny muted">Łącznie</div><div class="big num">${fmt(t.kcal)} <span class="small muted">kcal</span></div></div>${dots(t)}`; };
  draw();
  sh.addEventListener('change', async e => {
    if (!e.target.matches('[data-l-file]') || !e.target.files[0]) return;
    try { st.img = await shrinkImage(e.target.files[0]); st.res = null; draw(); } catch (err) { toast(err.message); }
  });
  sh.addEventListener('input', e => {
    const it = e.target.closest('[data-ai]'); if (!it || !st.res) return;
    const x = st.res.items[+it.dataset.ai], k = e.target.dataset.k, v = Math.max(0, num(e.target.value));
    if (k === 'grams' && x.grams > 0 && v > 0) { // zmiana gramatury skaluje wartości proporcjonalnie
      const f = v / x.grams; x.kcal *= f; x.p *= f; x.c *= f; x.f *= f; x.grams = v;
      ['kcal', 'p', 'c', 'f'].forEach(q => { const inp = $(`[data-k="${q}"]`, it); if (inp) inp.value = r0(x[q]); });
    } else if (k === 'name') x.name = e.target.value; else if (k) x[k] = v;
    updTot();
  });
  sh.addEventListener('click', async e => {
    const mc = e.target.closest('[data-meal-chip]'); if (mc) { st.meal = mc.dataset.mealChip; $('#aim', sh).innerHTML = mealChips(st.meal); return; }
    const l = e.target.closest('[data-l]')?.dataset.l;
    if (l === 'cfg') { closeAll(); go('profile'); setTimeout(() => $('#ai')?.scrollIntoView({ behavior: 'smooth' }), 100); }
    if (l === 'reset') { st.img = null; st.res = null; draw(); }
    if (l === 'go') {
      const c = aiCfg();
      if (!S.settings.ai.consent) {
        if (!confirm(`Zdjęcie zostanie wysłane do: ${c.P.name}${c.prov === 'custom' ? ' (' + c.endpoint + ')' : ''} w celu analizy. Nie wysyłamy żadnych innych danych. Kontynuować?\n\n(Ta zgoda zostanie zapamiętana.)`)) return;
        S.settings.ai.consent = true; save();
      }
      const hint = $('#aih', sh)?.value?.trim();
      st.busy = true; draw();
      try {
        const txt = await callAI(AI_PROMPT + (hint ? `\nInformacja od użytkownika: ${hint}` : '') + (S.profile.dietNote ? `\n(Dieta użytkownika: ${S.profile.dietNote})` : ''), st.img.split(',')[1]);
        st.res = parseAI(txt);
        if (!st.res.items.length) toast(st.res.note || 'AI nie rozpoznało jedzenia na zdjęciu');
      } catch (err) { toast('AI: ' + err.message); }
      st.busy = false; draw(); if (st.res) updTot();
    }
    if (l === 'additem') { st.res.items.push({ name: 'Składnik', grams: 100, kcal: 0, p: 0, c: 0, f: 0 }); draw(); updTot(); }
    if (l === 'rm') { st.res.items.splice(+e.target.closest('[data-ai]').dataset.ai, 1); draw(); updTot(); }
    if (l === 'save') {
      const items = st.res.items.filter(x => x.grams > 0 && x.name.trim());
      if (!items.length) return toast('Brak składników do zapisania');
      const d = UI.target.date || UI.date, time = defaultTime(d, st.meal);
      addEntries(d, items.map(x => ({ id: uid(), name: x.name.trim(), meal: st.meal, time, grams: x.grams, src: 'ai',
        per100: { kcal: x.kcal * 100 / x.grams, p: x.p * 100 / x.grams, c: x.c * 100 / x.grams, f: x.f * 100 / x.grams } })));
      closeAll(); UI.date = d; go('home'); toast(`Zapisano posiłek (${items.length} skł.)`);
    }
  });
  function aiResultHtml(st) {
    const r = st.res;
    return `<div class="row between" style="margin-bottom:10px"><h2>${esc(r.dish || 'Wynik analizy')}</h2>${r.confidence ? `<span class="badge">pewność: ${esc({ low: 'niska', medium: 'średnia', high: 'wysoka' }[r.confidence] || r.confidence)}</span>` : ''}</div>
      ${r.note ? `<div class="note">${esc(r.note)}</div>` : ''}
      <div class="card hero" style="padding:16px" id="aitot"></div>
      <p class="small muted">Sprawdź i popraw składniki. Zmiana gramów przelicza wartości proporcjonalnie.</p>
      ${r.items.map((x, i) => `<div class="ai-item" data-ai="${i}"><div class="row" style="margin-bottom:8px"><input class="in grow" style="height:40px" data-k="name" value="${esc(x.name)}"><button class="iconbtn sm" data-l="rm" aria-label="Usuń składnik">${ic('i-trash')}</button></div>
        <div class="grid4" style="grid-template-columns:repeat(5,1fr)">${[['grams', 'gramy'], ['kcal', 'kcal'], ['p', 'białko'], ['c', 'węgl.'], ['f', 'tłuszcz']].map(([k, l]) => `<div><input class="in num" inputmode="decimal" data-k="${k}" value="${r0(x[k])}" style="height:40px;padding:0 4px;text-align:center"><span class="tiny muted" style="display:block;text-align:center;margin-top:3px">${l}</span></div>`).join('')}</div></div>`).join('')}
      <button class="btn block" data-l="additem">${ic('i-plus')} Dodaj składnik</button>
      <div class="chips" id="aim" style="margin:16px 0 12px">${mealChips(st.meal)}</div>
      <button class="btn primary block" data-l="save">${ic('i-check')} Zapisz posiłek</button>
      <button class="btn block" style="margin-top:8px" data-l="reset">Nowe zdjęcie</button>`;
  }
}

// ---------- Przypomnienia ----------
function buildICS() {
  const r = S.settings.rem, stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', d = today().replace(/-/g, '');
  const ev = MEALS.filter(m => r.meals[m.id]).map(m => {
    const t = (r.times[m.id] || m.t).replace(':', '');
    return ['BEGIN:VEVENT', `UID:nutrify-${m.id}@nutrify.local`, `DTSTAMP:${stamp}`, `DTSTART:${d}T${t}00`, 'DURATION:PT10M', 'RRULE:FREQ=DAILY',
      `SUMMARY:${m.name} — zapisz w Nutrify`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${m.name}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nutrify AI//PL', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR'].join('\r\n');
}
async function notify(title, body) {
  if (!('Notification' in window)) return false;
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') return false;
  const reg = await navigator.serviceWorker?.getRegistration?.();
  if (reg) await reg.showNotification(title, { body, icon: 'icon-192.png', badge: 'icon-192.png', tag: title });
  else new Notification(title, { body });
  return true;
}
function checkReminders() {
  const r = S.settings.rem; if (!r.on || !('Notification' in window) || Notification.permission !== 'granted') return;
  const t = nowHM(), d = today();
  for (const m of MEALS) {
    if (!r.meals[m.id] || (r.times[m.id] || m.t) !== t) continue;
    const k = `nf-${d}-${m.id}`;
    if (sessionStorage.getItem(k)) continue;
    sessionStorage.setItem(k, 1);
    if (!entries(d).some(e => e.meal === m.id)) notify(`${m.name} 🍽`, 'Pamiętaj, aby dodać posiłek do dziennika.');
  }
}

// ---------- Eksport / kopia ----------
async function download(name, text, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], name, { type });
  if (/iPhone|iPad|Android/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
const csvCell = v => typeof v === 'number' ? String(r1(v)).replace('.', ',') : `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = rows => '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n');
function exportEntries() {
  const rows = [['Data', 'Posiłek', 'Godzina', 'Produkt', 'Producent', 'Gramy', 'kcal', 'Białko (g)', 'Węglowodany (g)', 'Tłuszcze (g)', 'Źródło']];
  Object.keys(S.days).sort().forEach(d => entries(d).forEach(e => { const m = mac(e); rows.push([d, mealName(e.meal), e.time || '', e.name, e.brand || '', e.grams, m.kcal, m.p, m.c, m.f, e.src || '']); }));
  download(`nutrify-wpisy-${today()}.csv`, csv(rows), 'text/csv');
}
function exportDays() {
  const rows = [['Data', 'kcal', 'Cel kcal', 'Białko (g)', 'Węglowodany (g)', 'Tłuszcze (g)', 'Liczba wpisów', 'Waga (kg)']];
  const days = new Set([...Object.keys(S.days), ...S.weights.map(w => w.date)]);
  [...days].sort().forEach(d => { const t = sum(entries(d)), w = S.weights.find(x => x.date === d); rows.push([d, t.kcal, S.goals.kcal, t.p, t.c, t.f, entries(d).length, w ? w.kg : '']); });
  download(`nutrify-dni-${today()}.csv`, csv(rows), 'text/csv');
}
function backup() {
  const data = JSON.parse(JSON.stringify(S));
  data.settings.ai.keys = {}; // klucze API nie trafiają do kopii
  download(`nutrify-kopia-${today()}.json`, JSON.stringify({ app: 'nutrify-ai', version: VERSION, exported: new Date().toISOString(), data }, null, 1), 'application/json');
  S.settings.lastBackup = today(); save(); render();
}
function restoreFrom(text) {
  let j;
  try { j = JSON.parse(text); } catch (e) { return toast('To nie jest poprawny plik kopii'); }
  const d = j?.data;
  if (j?.app !== 'nutrify-ai' || !d || typeof d.days !== 'object') return toast('To nie jest kopia Nutrify AI');
  if (!confirm(`Przywrócić kopię z ${String(j.exported || '').slice(0, 10)}? Obecne dane zostaną zastąpione (${Object.keys(d.days).length} dni w kopii).`)) return;
  const keys = S.settings.ai.keys;
  S = deepMerge(defaults(), d); S.settings.ai.keys = keys; save(); applyTheme(); render(); toast('Przywrócono dane z kopii');
}

// ---------- Motyw ----------
function applyTheme() {
  const r = document.documentElement, st = S.settings;
  r.dataset.theme = st.theme; r.dataset.accent = st.accent;
  $('meta[name="theme-color"]').content = { dark: '#050505', oled: '#000000', light: '#f2f2f7' }[st.theme] || '#050505';
}

// ---------- Zdarzenia ----------
function setPath(obj, path, val) {
  const ks = path.split('.'); let o = obj;
  ks.slice(0, -1).forEach(k => { o[k] ??= {}; o = o[k]; });
  o[ks[ks.length - 1]] = val;
}
const A = {
  close: () => closeSheet(),
  day: d => { UI.date = addDays(UI.date, +d.n); render(); },
  setdate: (d, el) => { if (el.value) { UI.date = el.value; render(); } },
  openday: d => { UI.date = d.d; go('home'); },
  add: d => openAdd(d.meal),
  entry: d => openEntry(d.id),
  product: d => { UI.target = { date: UI.date, meal: guessMeal() }; openProduct(getProduct(d.id)); },
  pickprod: d => openProduct(getProduct(d.id) || offTemp[d.id]),
  newproduct: () => openProductForm(null),
  savedmeal: d => openSavedMeal(d.id),
  range: d => { UI.range = +d.r; render(); },
  favseg: d => { UI.favSeg = d.s; render(); },
  daymenu: () => menuSheet(longDate(UI.date), [
    { label: 'Kopiuj cały dzień z poprzedniego dnia', ic: 'i-copy', fn: () => {
      const prev = entries(addDays(UI.date, -1)); if (!prev.length) return toast('Poprzedni dzień jest pusty');
      addEntries(UI.date, prev.map(x => ({ ...x, id: uid(), per100: { ...x.per100 } }))); render(); toast(`Skopiowano ${prev.length} wpisów`); } },
    { label: 'Dodaj pomiar wagi', ic: 'i-scale', fn: () => go('stats') },
    { label: 'Przejdź do dziś', ic: 'i-cal', fn: () => { UI.date = today(); render(); } },
    { label: 'Wyzeruj ten dzień (usuń wpisy)', ic: 'i-trash', danger: true, fn: () => { if (confirm('Usunąć wszystkie wpisy z tego dnia?')) { setEntries(UI.date, []); render(); toast('Dzień wyzerowany'); } } },
  ]),
  mealmenu: d => {
    const m = d.meal, list = () => entries(UI.date).filter(e => e.meal === m);
    menuSheet(mealName(m), [
      { label: 'Kopiuj z poprzedniego dnia', ic: 'i-copy', fn: () => {
        const prev = entries(addDays(UI.date, -1)).filter(e => e.meal === m); if (!prev.length) return toast('Wczoraj nie było tego posiłku');
        addEntries(UI.date, prev.map(x => ({ ...x, id: uid(), per100: { ...x.per100 } }))); render(); toast('Skopiowano'); } },
      { label: 'Kopiuj do innego dnia / posiłku…', ic: 'i-copy', fn: () => list().length ? openCopy(list(), `Kopiuj: ${mealName(m)}`) : toast('Posiłek jest pusty') },
      { label: 'Zapisz jako ulubiony posiłek', ic: 'i-star', fn: () => {
        if (!list().length) return toast('Posiłek jest pusty');
        const name = prompt('Nazwa posiłku:', `${mealName(m)} ${dayLabel(UI.date).toLowerCase()}`); if (!name) return;
        S.meals.unshift({ id: uid(), name: name.trim(), items: list().map(({ id, ...x }) => ({ ...x, per100: { ...x.per100 } })) }); save(); toast('Zapisano w Ulubionych'); } },
      { label: 'Dodaj produkt', ic: 'i-plus', fn: () => openAdd(m) },
      { label: 'Wyczyść posiłek', ic: 'i-trash', danger: true, fn: () => { if (confirm(`Usunąć wszystkie wpisy z: ${mealName(m)}?`)) { setEntries(UI.date, entries(UI.date).filter(e => e.meal !== m)); render(); } } },
    ]);
  },
  addweight: () => {
    const kg = num($('#wKg').value), date = $('#wDate').value || today();
    if (!(kg >= 25 && kg <= 350)) return toast('Podaj wagę w kg (25–350)');
    S.weights = S.weights.filter(w => w.date !== date).concat({ id: uid(), date, kg: r1(kg) });
    const latest = [...S.weights].sort((a, b) => b.date.localeCompare(a.date))[0]; S.profile.weight = latest.kg;
    save(); render(); toast('Zapisano wagę');
  },
  delweight: d => { S.weights = S.weights.filter(w => w.id !== d.id); save(); render(); },
  suggest: () => {
    const s = suggestGoals(S.profile);
    const sh = openSheet(sheetHead('Proponowane cele') + `<div class="card" style="text-align:center"><div class="big num">${fmt(s.kcal)}</div><div class="muted small">kcal · zapotrzebowanie ok. ${fmt(s.tdee)} · PPM ${fmt(s.bmr)}</div>
      <div class="grid3" style="margin-top:14px"><div><b style="color:var(--p)">${s.p} g</b><div class="tiny muted">białko</div></div><div><b style="color:var(--c)">${s.c} g</b><div class="tiny muted">węgl.</div></div><div><b style="color:var(--f)">${s.f} g</b><div class="tiny muted">tłuszcze</div></div></div></div>
      <div class="note">Szacunek na podstawie wieku, wzrostu, wagi i aktywności. Skonsultuj z dietetykiem, zwłaszcza przy chorobach, ciąży lub intensywnym treningu.</div>
      <button class="btn primary block" data-l="ok">Zastosuj</button>`);
    sh.addEventListener('click', e => { if (e.target.closest('[data-l="ok"]')) { S.goals = { kcal: s.kcal, p: s.p, c: s.c, f: s.f }; save(); closeSheet(); render(); toast('Zastosowano cele'); } });
  },
  aitest: async (d, el) => {
    if (!aiReady()) return toast('Najpierw podaj klucz API / adres serwera');
    el.disabled = true; el.textContent = 'Sprawdzam…';
    try { const t = await callAI('Odpowiedz wyłącznie JSON: {"ok":true}'); toast(/ok/i.test(t) ? '✓ Połączenie z AI działa' : 'AI odpowiedziało: ' + t.slice(0, 60)); }
    catch (e) { toast('Błąd: ' + e.message); }
    render();
  },
  ics: () => download('nutrify-przypomnienia.ics', buildICS(), 'text/calendar'),
  testnotif: async () => { if (!(await notify('Nutrify AI', 'Powiadomienia działają ✓'))) toast('Powiadomienia niedostępne — na iPhonie dodaj aplikację do ekranu głównego (iOS 16.4+).'); },
  theme: d => { S.settings.theme = d.v; save(); applyTheme(); render(); },
  accent: d => { S.settings.accent = d.v; save(); applyTheme(); render(); },
  backup, csv: exportEntries, csvdays: exportDays,
  restore: () => $('#restoreFile').click(),
  restorefile: async (d, el) => { const f = el.files[0]; if (f) restoreFrom(await f.text()); el.value = ''; },
  wipe: () => {
    if (!confirm('Na pewno usunąć WSZYSTKIE dane (dziennik, produkty, profil)? Tej operacji nie da się cofnąć.')) return;
    if (!confirm('Ostatnie ostrzeżenie. Zrobiłeś kopię zapasową?')) return;
    localStorage.removeItem(KEY); S = defaults(); UI.onb = 0; UI.tab = 'home'; applyTheme(); render();
  },
  scanclose: () => closeScanner(),
  eanmanual: () => { const c = ($('#eanIn')?.value || '').replace(/\D/g, ''); if (!/^\d{8}$|^\d{12,13}$/.test(c)) return toast('Kod EAN ma 8 lub 13 cyfr'); closeScanner(); lookupBarcode(c.length === 12 ? '0' + c : c); },
  onbnext: () => { UI.onb++; render(); },
  onbskip: () => { S.profile.onboarded = true; save(); render(); },
  onbgoal: d => { S.profile.goalType = d.v; save(); render(); },
  onbdone: () => {
    S.goals = { kcal: r0(num($('#oK').value)) || 2000, p: r0(num($('#oP').value)), c: r0(num($('#oC').value)), f: r0(num($('#oF').value)) };
    S.profile.onboarded = true;
    if (!S.weights.length) S.weights.push({ id: uid(), date: today(), kg: r1(num(S.profile.weight)) });
    save(); render(); toast('Gotowe! Dodaj pierwszy posiłek przyciskiem +');
  },
};

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act],[data-tab]');
  if (!t) return;
  if (t.id === 'fab') return;
  if (t.dataset.tab) return go(t.dataset.tab);
  A[t.dataset.act]?.(t.dataset, t, e);
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.change) return setTimeout(() => A[t.dataset.change]?.(t.dataset, t, e));
  if (!t.dataset.bind) return;
  const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? num(t.value) : t.value;
  setPath(S, t.dataset.bind, t.dataset.bind === 'profile.activity' ? num(v) : v);
  save();
  if (t.dataset.bind === 'settings.rem.on' && t.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  // render po zakończeniu zdarzenia: 'change' potrafi odpalić się w trakcie innego renderu (blur pola)
  if (t.dataset.rerender || t.dataset.bind.startsWith('goals.') || (!S.profile.onboarded && t.dataset.bind.startsWith('profile.'))) setTimeout(render);
});
$('#fab').addEventListener('click', () => openAdd());

// ---------- Start ----------
applyTheme();
render();
navigator.storage?.persist?.();
setInterval(checkReminders, 20000);
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
window.addEventListener('online', () => toast('Połączono z internetem'));
// Odśwież widok po północy / po powrocie do aplikacji
let lastToday = today();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (lastToday !== today()) { if (UI.date === lastToday) UI.date = today(); lastToday = today(); }
  if (UI.tab === 'home' && !stack.length) render();
});
