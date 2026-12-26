import { encryptAnswer, publish, poll, payloadOf, readRecords, readPointer, openCard, freeDates, freeTimes, parseDate, niceDate, iso } from './core.js';

const app = document.getElementById('app');
const query = new URLSearchParams(location.search), preview = query.has('preview');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let card, keys, screens = [], at = 0, got = {}, comment = '', lead = '';

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((x) => x != null && x !== false && x !== ''));
  return n;
};
const svg = (s) => new DOMParser().parseFromString(s, 'image/svg+xml').documentElement;
const HEART = 'M32 50C14 38 12 28 16 21c4-6 12-6 16 1 4-7 12-7 16-1 4 7 2 17-16 29z';
const stamp = () => { const s = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 84"><rect x="3" y="3" width="62" height="78" fill="#fff" stroke="#f3cad7" stroke-width="5" stroke-dasharray="5 4"/><rect x="9" y="9" width="50" height="66" class="c-blue"/><g transform="translate(2 7)"><path d="${HEART}" class="c-pink"/></g></svg>`); s.classList.add('stamp'); s.setAttribute('aria-hidden', 'true'); return s; };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* приватный режим */ } };
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

function show(...kids) {
  document.querySelectorAll('body > .no').forEach((n) => n.remove());
  app.replaceChildren(...kids);
  scrollTo(0, 0);
  const h = app.querySelector('h1');
  if (h) { h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); }
}
const h1 = (t) => t && el('h1', { textContent: t });
const button = (textContent, onclick, className = 'main') => el('button', { type: 'button', className, textContent, onclick });
const paper = (left, ...kids) => el('section', { className: 'card' }, el('div', { className: 'inner' }, el('div', { className: 'top' }, left || el('span'), stamp()), ...kids));
const sheet = (...kids) => {
  const reply = lead; lead = '';
  return paper(el('div', {}, screens.length > 1 && screens.length < 10 && el('div', { className: 'dots', 'aria-hidden': 'true' }, ...screens.map((_, i) => el('i', { className: i <= at ? 'on' : '' }))), at > 0 && button('← Назад', () => go(at - 1), 'back')), reply && el('p', { className: 'lead', textContent: reply }), ...kids);
};
function go(i) { at = i; at < screens.length ? screens[at].draw() : review(); }
const next = () => go(at + 1);

function envelope() {
  const pic = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 270" aria-hidden="true"><rect x="10" y="20" width="380" height="240" rx="14" fill="#fff"/><path d="M12 252 L160 132 M388 252 L240 132" stroke="#f3cad7" stroke-width="4"/><path class="flap" d="M12 24 L200 168 L388 24 Q386 20 376 20 L24 20 Q14 20 12 24z" fill="#ffe3eb" stroke="#f3cad7" stroke-width="4" stroke-linejoin="round"/><g class="seal"><circle cx="200" cy="156" r="36" class="c-red"/><g transform="translate(168 125)"><path d="${HEART}" fill="#fff"/></g></g></svg>`);
  const b = el('button', { className: 'env', type: 'button' }, pic, el('h1', { textContent: card.to ? `${card.to}, ${card.hello.charAt(0).toLowerCase()}${card.hello.slice(1)}` : card.hello }), el('span', { className: 'main', textContent: 'Открыть' }));
  b.onclick = () => { b.onclick = null; b.classList.add('open'); setTimeout(() => go(0), calm ? 0 : 480); };
  show(b);
}

// --- Блоки открытки. draw рисует экран, rows отдаёт ответы ---
const DRAW = {
  text: (s) => [{ draw: () => show(sheet(h1(s.title), s.body && el('p', { className: 'verse', textContent: s.body }), button('Дальше', next))) }],
  choice: (s, k) => [{
    draw: () => show(sheet(h1(s.q), el('div', { className: 'opts' }, ...s.options.map((o) => { const [label, reply = ''] = o.split('|').map((x) => x.trim()); return el('button', { className: 'opt', type: 'button', textContent: label, 'aria-pressed': String(got[k] === label), onclick: () => { got[k] = label; next(); if (reply) { lead = reply; go(at); } } }); })))),
    rows: () => [[s.q, got[k]]],
  }],
  input: (s, k) => [{
    draw: () => { const i = el('textarea', { maxLength: 300, value: got[k] || '', placeholder: s.hint || '', 'aria-label': s.q }); show(sheet(h1(s.q), i, button('Дальше', () => { got[k] = i.value.trim(); next(); }))); },
    rows: () => [[s.q, got[k]]],
  }],
  reveal: (s) => [{
    draw: () => {
      let n = 0; const box = el('ol', { className: 'reveal', 'aria-live': 'polite' }), more = button('Открыть', () => { if (n >= s.items.length) return next(); box.append(el('li', { textContent: s.items[n++] })); more.textContent = n < s.items.length ? `Ещё (${s.items.length - n})` : 'Дальше'; more.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); });
      show(sheet(h1(s.title), box, more));
    },
  }],
  since: (s) => (s.date ? [{
    draw: () => {
      const now = new Date(), n = Math.round((parseDate(iso(now)) - parseDate(s.date)) / 864e5), d = Math.abs(n);
      show(sheet(h1(s.title), el('p', { className: 'count' }, el('b', { textContent: d.toLocaleString('ru-RU') }), ' ' + plural(d, 'день', 'дня', 'дней')), s.body && el('p', { className: 'verse', textContent: s.body }), button('Дальше', next)));
    },
  }] : []),
  run: (s, k) => [{ draw: () => runaway(s, k), rows: () => [[s.q, got[k]]] }],
  plan: (s, k) => [
    { key: 'date', q: 'В какой день?', two: true, list: () => freeDates(s).map((d) => ({ v: d, t: parseDate(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }), s: parseDate(d).toLocaleDateString('ru-RU', { weekday: 'long' }) })), type: 'date', own: 'Другой день' },
    { key: 'time', q: 'Во сколько?', two: true, list: () => freeTimes(s, got[k + 'date']).map((v) => ({ v, t: v })), type: 'time', own: 'Другое время' },
    { key: 'place', q: 'Где встретимся?', list: () => s.places.map((v) => ({ v, t: v })), type: 'text', own: 'Своё место' },
    { key: 'topic', q: 'Чем займёмся?', list: () => s.topics.map((v) => ({ v, t: v })), type: 'text', own: 'Своя идея' },
  ].filter((p) => p.two || p.list().length || s.own).map((p) => ({ draw: () => pickPlan(s, k, p), rows: () => [[{ date: 'День', time: 'Время', place: 'Место', topic: 'План' }[p.key], p.key === 'date' ? got[k + 'date'] && niceDate(got[k + 'date']) : got[k + p.key]]] })),
};

function runaway(s, k) {
  let tries = 0, last = 0;
  const yes = button(s.yes, () => { got[k] = s.yes; got.no = tries; hearts(24); next(); });
  const no = button(s.no, null, 'ghost no');
  const msg = el('p', { className: 'note', role: 'status' });
  const limit = Math.max(1, s.phrases.length);
  function dodge(px, py) {
    if (Date.now() - last < 220 || no.classList.contains('bye')) return;
    last = Date.now(); tries++;
    const from = no.getBoundingClientRect();
    if (!no.classList.contains('run')) {
      // Кнопка уходит в body: внутри карточки position:fixed считался бы от неё.
      no.style.left = from.left + 'px'; no.style.top = from.top + 'px';
      no.classList.add('run'); document.body.append(no); no.getBoundingClientRect();
    }
    yes.style.setProperty('--s', Math.min(1.6, 1 + tries * 0.09));
    if (tries > limit) { no.classList.add('bye'); no.tabIndex = -1; msg.textContent = s.gone; setTimeout(() => no.remove(), 350); yes.focus({ preventScroll: true }); return; }
    no.textContent = s.phrases[tries - 1] || s.no;
    const { width: w, height: h } = no.getBoundingClientRect(), W = document.documentElement.clientWidth, H = innerHeight, y = yes.getBoundingClientRect(), pad = 26;
    let best = null, score = -1;
    for (let i = 0; i < 80; i++) {
      const l = 12 + Math.random() * Math.max(0, W - w - 24), t = 12 + Math.random() * Math.max(0, H - h - 24);
      if (l < y.right + pad && l + w > y.left - pad && t < y.bottom + pad && t + h > y.top - pad) continue;
      const d = Math.min(260, Math.hypot(l + w / 2 - px, t + h / 2 - py)) + Math.random() * 40;
      if (d > score) { score = d; best = [l, t]; }
    }
    if (best) { no.style.left = best[0] + 'px'; no.style.top = best[1] + 'px'; }
  }
  no.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && dodge(e.clientX, e.clientY));
  no.addEventListener('pointerdown', (e) => { e.preventDefault(); dodge(e.clientX, e.clientY); });
  no.addEventListener('click', (e) => { if (e.detail === 0) { const r = no.getBoundingClientRect(); dodge(r.left, r.top); no.focus(); } });
  show(sheet(h1(s.q), el('div', { className: 'duel' }, yes, no), msg));
}

function pickPlan(s, k, p) {
  const key = k + p.key, items = p.list(), today = iso(new Date());
  const pick = (v) => { got[key] = v; if (p.key === 'date') delete got[k + 'time']; next(); };
  const err = el('p', { className: 'note', role: 'status' });
  const input = el('input', { type: p.type, maxLength: 80, 'aria-label': p.own, value: got[key] && !items.some((i) => i.v === got[key]) ? got[key] : '' });
  if (p.type === 'text') input.placeholder = p.own;
  if (p.type === 'date') input.min = today;
  const own = (s.own || !items.length) && el('div', { className: 'stack' }, el('p', { className: 'note', textContent: p.own + ':' }), el('form', { className: 'own', onsubmit: (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v) return void (err.textContent = 'Заполни поле или выбери вариант выше.');
    if (p.key === 'date' && v < today) return void (err.textContent = 'Этот день уже прошёл.');
    if (p.key === 'time' && parseDate(got[k + 'date'], v) < new Date()) return void (err.textContent = 'Это время уже прошло.');
    pick(v);
  } }, input, el('button', { className: 'ghost', type: 'submit', textContent: 'Выбрать' })), err);
  show(sheet(h1(p.q), el('div', { className: 'opts' + (p.two ? ' two' : '') }, ...items.map((i) => el('button', { className: 'opt', type: 'button', 'aria-pressed': String(got[key] === i.v), onclick: () => pick(i.v) }, i.t, i.s && el('small', { textContent: i.s })))), own));
}

// --- Конец: проверить, отправить, показать итог ---
const table = (rows) => rows.length > 0 && el('dl', { className: rows.some((r) => r[0].length > 9) ? 'long' : '' }, ...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
function result() {
  const i = card.steps.findIndex((s) => s.t === 'plan'), k = i + '.';
  return { id: crypto.randomUUID(), ts: Date.now(), card: card.id, name: card.name, rows: screens.flatMap((s) => s.rows?.() ?? []).filter((r) => r[1]), comment, no: got.no || 0, when: i >= 0 && got[k + 'date'] ? { date: got[k + 'date'], time: got[k + 'time'], place: got[k + 'place'] || '', topic: got[k + 'topic'] || '' } : null };
}
function review() {
  const rows = result().rows;
  const c = el('textarea', { maxLength: 300, value: comment, placeholder: 'Необязательно', oninput: () => { comment = c.value.trim(); err.textContent = ''; } });
  const err = el('p', { className: 'note', role: 'status' });
  const send = button('Отправить ответ', async () => {
    const x = result();
    if (!x.rows.length && !x.comment) return void (err.textContent = 'Напиши пару слов или закончи без ответа.');
    send.disabled = true; send.textContent = 'Отправляю…';
    x.sent = await deliver(x); remember(x); hearts(40); final(x);
  });
  show(sheet(h1(rows.length ? 'Всё верно?' : 'Хочешь ответить?'), table(rows), el('label', {}, rows.length ? 'Хочешь что-то добавить?' : 'Твои слова', c), err, el('div', { className: 'stack' }, send, !rows.length && button('Закончить без ответа', () => { hearts(24); final(null); }, 'ghost'))));
}
const remember = (x) => { if (!preview) save('otkritka:' + card.id, x); };

async function deliver(x) {
  if (preview) return true;
  try {
    // Сервер принимает короткие сообщения, поэтому очень длинные ответы подрезаем.
    let body = '';
    for (const n of [600, 250, 100, 40]) {
      const cut = (s) => (s.length > n ? s.slice(0, n) + '…' : s);
      body = await encryptAnswer({ ...x, rows: x.rows.map((r) => r.map(cut)) }, keys.answerPub);
      if (body.length <= 3800) break;
    }
    for (let i = 0; i < 3; i++) {
      try { await publish(keys.answers, 'Новый ответ на открытку 💌', 'Открой админку, чтобы прочитать.\n\n' + body); return true; } catch { await new Promise((r) => setTimeout(r, 700 * (i + 1))); }
    }
  } catch { /* ниже предложим отправить вручную */ }
  return false;
}

function shareLinks(x) {
  const t = encodeURIComponent([`💌 ${x.name}`, ...x.rows.map(([k, v]) => `${k} ${v}`), x.comment].filter(Boolean).join('\n')), tg = (card.tg || '').replace(/^@/, ''), wa = (card.wa || '').replace(/\D/g, '');
  const link = (href, label) => el('a', { className: 'ghost', href, target: '_blank', rel: 'noopener', textContent: label });
  return [(tg || !wa) && link(tg ? `https://t.me/${encodeURIComponent(tg)}?text=${t}` : `https://t.me/share/url?url=${encodeURIComponent('💌')}&text=${t}`, 'Написать в Telegram'), (wa || !tg) && link(`https://wa.me/${wa}?text=${t}`, 'Написать в WhatsApp')];
}
function ics(x) {
  const w = x.when, f = (d) => iso(d).replace(/-/g, '') + 'T' + d.toTimeString().slice(0, 8).replace(/:/g, '');
  const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const s = parseDate(w.date, w.time), e = new Date(+s + 2 * 3600e3);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//otkritka//RU', 'BEGIN:VEVENT', `UID:${x.id}@otkritka`, `DTSTAMP:${new Date(x.ts).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${f(s)}`, `DTEND:${f(e)}`, `SUMMARY:${esc(x.name)} 💌`, `LOCATION:${esc(w.place)}`, `DESCRIPTION:${esc(w.topic)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Встреча', 'TRIGGER:-PT2H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}
function final(x) {
  let until = '';
  if (x?.when) {
    const left = parseDate(x.when.date, x.when.time) - Date.now(), d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24;
    until = d > 0 ? `Осталось ${d} ${plural(d, 'день', 'дня', 'дней')}` : h > 0 ? `Осталось ${h} ${plural(h, 'час', 'часа', 'часов')}` : 'Уже совсем скоро';
  }
  const cal = x?.when && button('Добавить в календарь', () => { const u = URL.createObjectURL(new Blob([ics(x)], { type: 'text/calendar;charset=utf-8' })); el('a', { href: u, download: 'vstrecha.ics' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
  show(paper(until && el('p', { className: 'note', textContent: until }), h1(card.endTitle), card.endText && el('p', { className: 'lead', textContent: card.endText }), x && table([...x.rows, ...(x.comment ? [['Привет', x.comment]] : [])]),
    x?.no > 0 && el('p', { className: 'note', textContent: `Попыток нажать другую кнопку: ${x.no}. Не вышло.` }),
    x && !x.sent && el('p', { className: 'warn', role: 'alert', textContent: 'Ответ не отправился сам из-за связи. Отправь его сообщением:' }),
    x && el('div', { className: 'stack' }, ...(x.sent ? [cal, ...shareLinks(x)] : [...shareLinks(x), cal]).filter(Boolean)), button('Открыть ещё раз', () => { got = {}; comment = ''; go(0); }, 'back')));
}

function hearts(n) {
  if (calm) return;
  const colors = ['#d81e4a', '#2b63c6', '#ffffff', '#ff7fa3'];
  for (let i = 0; i < n; i++) {
    const h = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 14 44 40"><path d="${HEART}" fill="${colors[i % 4]}"/></svg>`);
    h.classList.add('heart'); h.style.left = Math.random() * 100 + 'vw';
    h.style.animationDuration = 1.8 + Math.random() * 2 + 's'; h.style.animationDelay = Math.random() * 0.6 + 's';
    h.addEventListener('animationend', () => h.remove()); document.body.append(h);
  }
}

const sorry = (title, body) => show(paper(null, h1(title), el('p', { textContent: body }), button('Попробовать снова', () => location.reload())));

async function find() {
  const json = async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
  const [saved, k] = await Promise.all([json('cards.json'), json('keys.json')]); keys = k;
  const live = await poll(keys.config, 2500).then((m) => m.map(payloadOf), () => []);
  const all = await readRecords([...saved, ...live], keys.configPub);
  let id = query.get('c'), key = location.hash.slice(1);
  if (!id) { const m = all.get('main'); if (!m || m.body === '-') return null; [id, key] = readPointer(m.body); }
  const rec = all.get(id);
  if (!rec || rec.body === '-') return null;
  try { return { ...(await openCard(rec.body, key)), id }; } catch { return null; }
}
async function start() {
  if (preview) {
    card = load('otkritka-draft');
    document.body.append(el('div', { className: 'preview', textContent: 'Просмотр: ответы не отправляются' }));
  } else {
    try { card = await find(); } catch { return sorry('Открытка не загрузилась', 'Проверь интернет и попробуй ещё раз.'); }
  }
  if (!card) return sorry('Открытки здесь нет', 'Возможно, её убрали или ссылка скопирована не целиком.');
  document.documentElement.dataset.theme = card.theme;
  screens = card.steps.flatMap((s, i) => DRAW[s.t]?.(s, i + '.') ?? []);
  if (!preview) {
    let old = load('otkritka:' + card.id);
    const v1 = card.id === 'svidanie' && !old && load('otkritka-answer'); // ответ, данный в первой версии сайта
    if (v1?.date) old = { ...v1, name: card.name, rows: [['День', niceDate(v1.date)], ['Время', v1.time], ['Место', v1.place], ['План', v1.topic]].filter((r) => r[1]), no: v1.noCount || 0, when: { date: v1.date, time: v1.time, place: v1.place || '', topic: v1.topic || '' } };
    if (old && (!old.when || parseDate(old.when.date, old.when.time) > new Date())) return final(old);
  }
  envelope();
}
addEventListener('hashchange', () => location.reload());
start();
