import { encryptAnswer, publish, poll, newestConfig, freeDates, freeTimes, parseDate, niceDate, iso } from './shared.js';

const app = document.getElementById('app');
const preview = new URLSearchParams(location.search).has('preview');
const SAVED = 'otkritka-answer';
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cfg, keys, a = {}, step = 0;

const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') || k === 'role' ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((x) => x != null && x !== false));
  return n;
};
const svg = (s) => new DOMParser().parseFromString(s, 'image/svg+xml').documentElement;
const HEART = 'M32 50C14 38 12 28 16 21c4-6 12-6 16 1 4-7 12-7 16-1 4 7 2 17-16 29z';
const stamp = () => { const s = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 84"><rect x="3" y="3" width="62" height="78" fill="#fff" stroke="#f3cad7" stroke-width="5" stroke-dasharray="5 4"/><rect x="9" y="9" width="50" height="66" fill="#2b63c6"/><g transform="translate(2 7)"><path d="${HEART}" fill="#ffbfd3"/></g></svg>`); s.classList.add('stamp'); s.setAttribute('aria-hidden', 'true'); return s; };
const store = { get: () => { try { return JSON.parse(localStorage.getItem(SAVED)); } catch { return null; } }, set: (v) => { try { localStorage.setItem(SAVED, JSON.stringify(v)); } catch { /* приватный режим */ } } };

function show(...kids) {
  document.querySelectorAll('body > .no').forEach((n) => n.remove());
  app.replaceChildren(...kids);
  scrollTo(0, 0);
  const h = app.querySelector('h1');
  if (h) { h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); }
}
const card = (left, ...kids) => el('section', { className: 'card' }, el('div', { className: 'inner' }, el('div', { className: 'top' }, left ?? el('span'), stamp()), ...kids));

function envelope() {
  const pic = svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 270" aria-hidden="true"><rect x="10" y="20" width="380" height="240" rx="14" fill="#fff"/><path d="M12 252 L160 132 M388 252 L240 132" stroke="#f3cad7" stroke-width="4"/><path class="flap" d="M12 24 L200 168 L388 24 Q386 20 376 20 L24 20 Q14 20 12 24z" fill="#ffe3eb" stroke="#f3cad7" stroke-width="4" stroke-linejoin="round"/><g class="seal"><circle cx="200" cy="156" r="36" fill="#d81e4a"/><g transform="translate(168 125)"><path d="${HEART}" fill="#fff"/></g></g></svg>`);
  const b = el('button', { className: 'env', type: 'button' }, pic, el('h1', { textContent: cfg.name ? `${cfg.name}, ${cfg.hello.charAt(0).toLowerCase()}${cfg.hello.slice(1)}` : cfg.hello }), el('span', { className: 'main', textContent: 'Открыть' }));
  b.onclick = () => { b.onclick = null; b.classList.add('open'); setTimeout(mood, calm ? 0 : 480); };
  show(b);
}

function mood() {
  show(card(null, el('h1', { textContent: cfg.moodQuestion }), el('div', { className: 'opts' }, ...cfg.moods.map((m) => {
    const [label, reply = ''] = m.split('|').map((x) => x.trim());
    return el('button', { className: 'opt', type: 'button', textContent: label, onclick: () => { a.mood = label; ask(reply); } });
  }))));
}

function ask(reply) {
  let tries = 0, last = 0;
  const yes = el('button', { className: 'main', type: 'button', textContent: cfg.yes, onclick: () => { a.noCount = tries; hearts(24); step = 0; plan(); } });
  const no = el('button', { className: 'ghost no', type: 'button', textContent: cfg.no });
  const msg = el('p', { className: 'note', role: 'status' });
  const limit = Math.max(1, cfg.noPhrases.length);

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
    if (tries > limit) { no.classList.add('bye'); no.tabIndex = -1; msg.textContent = cfg.noGone; setTimeout(() => no.remove(), 350); yes.focus({ preventScroll: true }); return; }
    no.textContent = cfg.noPhrases[tries - 1] || cfg.no;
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
  show(card(null, reply && el('p', { className: 'lead', textContent: reply }), el('h1', { textContent: cfg.ask }), el('div', { className: 'duel' }, yes, no), msg));
}

const STEPS = [
  { key: 'date', q: 'В какой день?', two: true, list: () => freeDates(cfg).map((d) => ({ v: d, t: parseDate(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }), s: parseDate(d).toLocaleDateString('ru-RU', { weekday: 'long' }) })), type: 'date', own: 'Другой день' },
  { key: 'time', q: 'Во сколько?', two: true, list: () => freeTimes(cfg, a.date).map((v) => ({ v, t: v })), type: 'time', own: 'Другое время' },
  { key: 'place', q: 'Где встретимся?', list: () => cfg.places.map((v) => ({ v, t: v })), type: 'text', own: 'Своё место' },
  { key: 'topic', q: 'Чем займёмся?', list: () => cfg.topics.map((v) => ({ v, t: v })), type: 'text', own: 'Своя идея' },
];

function plan() {
  if (step >= STEPS.length) return confirm();
  const s = STEPS[step], items = s.list();
  if (!items.length && !cfg.allowCustom && s.key !== 'time') { a[s.key] = ''; step++; return plan(); }
  const pick = (v) => { a[s.key] = v; if (s.key === 'date') delete a.time; step++; plan(); };
  const err = el('p', { className: 'note', role: 'status' });
  const input = el('input', { type: s.type, maxLength: 80, 'aria-label': s.own, value: a[s.key] && !items.some((i) => i.v === a[s.key]) ? a[s.key] : '' });
  if (s.type === 'text') input.placeholder = s.own;
  if (s.type === 'date') input.min = iso(new Date());
  const own = (cfg.allowCustom || !items.length) && el('div', { className: 'stack' }, el('p', { className: 'note', textContent: s.own + ':' }), el('form', { className: 'own', onsubmit: (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v) return void (err.textContent = 'Заполни поле или выбери вариант выше.');
    if (s.key === 'date' && v < iso(new Date())) return void (err.textContent = 'Этот день уже прошёл.');
    if (s.key === 'time' && parseDate(a.date, v) < new Date()) return void (err.textContent = 'Это время уже прошло.');
    pick(v);
  } }, input, el('button', { className: 'ghost', type: 'submit', textContent: 'Выбрать' })), err);
  const back = el('div', {}, el('div', { className: 'dots', 'aria-hidden': 'true' }, ...STEPS.map((_, i) => el('i', { className: i <= step ? 'on' : '' }))), step > 0 && el('button', { className: 'back', type: 'button', textContent: '← Назад', onclick: () => { step--; plan(); } }));
  show(card(back, el('h1', { textContent: s.q }), el('div', { className: 'opts' + (s.two ? ' two' : '') }, ...items.map((i) => el('button', { className: 'opt', type: 'button', 'aria-pressed': String(a[s.key] === i.v), onclick: () => pick(i.v) }, i.t, i.s && el('small', { textContent: i.s })))), own));
}

const rows = (x) => [['День', niceDate(x.date)], ['Время', x.time], ['Место', x.place], ['План', x.topic], ['Привет', x.comment]].filter((r) => r[1]);
const table = (x) => el('dl', {}, ...rows(x).map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));

function confirm() {
  const c = el('textarea', { maxLength: 300, value: a.comment || '', placeholder: 'Например: заберёшь меня?' });
  const send = el('button', { className: 'main', type: 'button', textContent: 'Отправить ответ' });
  send.onclick = async () => {
    a.comment = c.value.trim(); send.disabled = true; send.textContent = 'Отправляю…';
    a.id = crypto.randomUUID(); a.ts = Date.now();
    const ok = await deliver(a);
    a.sent = ok; if (!preview) store.set(a);
    hearts(40); final(a);
  };
  show(card(el('button', { className: 'back', type: 'button', textContent: '← Назад', onclick: () => { a.comment = c.value; step = STEPS.length - 1; plan(); } }), el('h1', { textContent: 'Всё верно?' }), table({ ...a, comment: '' }), el('label', {}, 'Хочешь что-то добавить?', c), send));
}

async function deliver(x) {
  if (preview) return true;
  const { sent, ...data } = x;
  try {
    const body = 'Открой админку, чтобы прочитать.\n\n' + await encryptAnswer(data, keys.answerPub);
    for (let i = 0; i < 3; i++) {
      try { await publish(keys.answers, 'Она ответила на открытку 💌', body); return true; } catch { await new Promise((r) => setTimeout(r, 700 * (i + 1))); }
    }
  } catch { /* ниже предложим отправить вручную */ }
  return false;
}

function shareLink(x) {
  const text = 'Я согласна 💌\n' + rows(x).map(([k, v]) => `${k}: ${v}`).join('\n');
  const t = encodeURIComponent(text), tg = cfg.telegram.replace(/^@/, ''), wa = cfg.whatsapp.replace(/\D/g, '');
  const link = (href, label) => el('a', { className: 'ghost', href, target: '_blank', rel: 'noopener', textContent: label });
  return [tg || !wa ? link(tg ? `https://t.me/${encodeURIComponent(tg)}?text=${t}` : `https://t.me/share/url?url=${encodeURIComponent('💌')}&text=${t}`, 'Написать в Telegram') : null, wa || !tg ? link(`https://wa.me/${wa}?text=${t}`, 'Написать в WhatsApp') : null].filter(Boolean);
}

function ics(x) {
  const f = (d) => iso(d).replace(/-/g, '') + 'T' + d.toTimeString().slice(0, 8).replace(/:/g, '');
  const esc = (s) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
  const s = parseDate(x.date, x.time), e = new Date(+s + 2 * 3600e3);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//otkritka//RU', 'BEGIN:VEVENT', `UID:${x.id}@otkritka`, `DTSTAMP:${new Date(x.ts).toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${f(s)}`, `DTEND:${f(e)}`, 'SUMMARY:Свидание 💌', `LOCATION:${esc(x.place)}`, `DESCRIPTION:${esc(x.topic)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Свидание', 'TRIGGER:-PT2H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].join('\r\n');
}

function final(x) {
  const left = parseDate(x.date, x.time) - Date.now(), days = Math.floor(left / 864e5), hours = Math.floor(left / 36e5) % 24;
  const plural = (n, f) => f[n % 10 === 1 && n % 100 !== 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2];
  const until = days > 0 ? `Осталось ${days} ${plural(days, ['день', 'дня', 'дней'])}` : hours > 0 ? `Осталось ${hours} ${plural(hours, ['час', 'часа', 'часов'])}` : 'Уже совсем скоро';
  const cal = el('button', { className: 'main', type: 'button', textContent: 'Добавить в календарь', onclick: () => { const u = URL.createObjectURL(new Blob([ics(x)], { type: 'text/calendar;charset=utf-8' })); el('a', { href: u, download: 'svidanie.ics' }).click(); setTimeout(() => URL.revokeObjectURL(u), 5000); } });
  const again = el('button', { className: 'back', type: 'button', textContent: 'Изменить планы', onclick: () => { a = { ...x }; step = 0; plan(); } });
  show(card(el('p', { className: 'note', textContent: until }), el('h1', { textContent: cfg.finalTitle }), el('p', { className: 'lead', textContent: cfg.finalText }), table(x),
    x.noCount > 0 && el('p', { className: 'note', textContent: `Попыток нажать «${cfg.no}»: ${x.noCount}. Не вышло.` }),
    !x.sent && el('p', { className: 'warn', role: 'alert', textContent: 'Ответ не отправился сам из-за связи. Отправь его сообщением:' }),
    el('div', { className: 'stack' }, ...(x.sent ? [cal, ...shareLink(x)] : [...shareLink(x), cal]), again)));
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

async function start() {
  const json = async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
  try {
    [cfg, keys] = await Promise.all([json('config.json'), json('keys.json')]);
  } catch {
    return show(card(null, el('h1', { textContent: 'Открытка не загрузилась' }), el('p', { textContent: 'Проверь интернет и попробуй ещё раз.' }), el('button', { className: 'main', type: 'button', textContent: 'Попробовать снова', onclick: () => location.reload() })));
  }
  if (preview) {
    try { cfg = { ...cfg, ...JSON.parse(localStorage.getItem('otkritka-draft')) }; } catch { /* нет черновика */ }
    document.body.append(el('div', { className: 'preview', textContent: 'Просмотр: ответы не отправляются' }));
  } else {
    try { cfg = await newestConfig(await poll(keys.config, 2500), cfg, keys.configPub); } catch { /* берём сохранённые настройки */ }
    const old = store.get();
    if (old?.date && old.time && parseDate(old.date, old.time) > new Date()) return final(old);
  }
  envelope();
}
start();
