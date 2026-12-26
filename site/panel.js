import { unlock, decryptAnswer, publish, poll, payloadOf, readRecords, signRecord, cardKey, sealCard, openCard, pointer, readPointer, niceDate, freeTimes, iso, MAX_RECORD } from './core.js';
import { TEMPLATES, THEMES, POEMS, BLOCKS } from './templates.js';
import { qrcode } from './qrcode.js';

const $ = (id) => document.getElementById(id), HOME = new URL('./', location.href).href;
const json = async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k.startsWith('aria-') ? n.setAttribute(k, v) : (n[k] = v);
  n.append(...kids.filter((x) => x != null && x !== false)); return n;
};
const btn = (textContent, onclick, className = 'small') => el('button', { type: 'button', className, textContent, onclick });
let keys, secret, records = new Map(), cards = new Map(), mainId = null, card = null, dirty = false, say = () => {};

$('login').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('login').querySelector('button'), msg = (t) => { $('loginMsg').textContent = t; b.disabled = false; };
  b.disabled = true; $('loginMsg').textContent = 'Проверяю…';
  try { keys = await json('keys.json'); } catch { return msg('Нет связи. Попробуй ещё раз.'); }
  try { secret = await unlock(keys.box, $('pass').value); } catch { return msg('Неверный пароль.'); }
  $('pass').value = ''; $('login').hidden = true; $('panel').hidden = false; $('topic').textContent = keys.answers;
  $('templates').replaceChildren(...TEMPLATES.map((t) => el('button', { type: 'button', className: 'tpl', onclick: () => create(t) }, el('span', { textContent: t.icon }), t.name)));
  await Promise.all([loadCards(), loadAnswers()]);
};
const leave = () => !dirty || window.confirm('Есть несохранённые изменения. Выйти без сохранения?');
$('logout').onclick = () => { if (leave()) { dirty = false; location.reload(); } };
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

// --- Список открыток ---
async function loadCards() {
  $('homeMsg').textContent = 'Загружаю…';
  let saved, live = [], warn = '';
  try { saved = await json('cards.json'); } catch { $('homeMsg').textContent = 'Нет связи. Обнови страницу.'; return; }
  try { live = (await poll(keys.config)).map(payloadOf); } catch { warn = 'Последние изменения не загрузились. Обнови страницу, прежде чем что-то менять.'; }
  records = await readRecords([...saved, ...live], keys.configPub); cards = new Map(); mainId = null;
  for (const r of records.values()) {
    if (r.body === '-') continue;
    if (r.id === 'main') { [mainId] = readPointer(r.body); continue; }
    try { cards.set(r.id, { ...(await openCard(r.body, await cardKey(r.id, secret.configPriv))), id: r.id }); } catch { /* повреждённая запись */ }
  }
  $('homeMsg').textContent = warn; drawCards();
}
function drawCards() {
  const list = [...cards.values()].sort((a, b) => (b.id === mainId) - (a.id === mainId) || records.get(b.id).ts - records.get(a.id).ts);
  $('cards').replaceChildren(...list.map((c) => el('article', { className: 'item' + (c.id === mainId ? ' on' : '') },
    el('b', { textContent: `${c.icon || '💌'} ${c.name}${c.to ? ', ' + c.to : ''}` }),
    c.id === mainId && el('span', { className: 'note', textContent: 'Её показывает главный QR' }),
    el('div', { className: 'row' }, btn('Изменить', () => edit(structuredClone(c))), btn('Ссылка и QR', () => share(c)), c.id !== mainId && btn('На главный QR', (e) => act(e.target, () => setMain(c.id), 'Готово. Главный QR теперь показывает эту открытку.')), c.id !== mainId && btn('Удалить', (e) => window.confirm(`Удалить открытку «${c.name}»? Её ссылка перестанет работать.`) && act(e.target, () => put(c.id, '-'), 'Открытка удалена.'))))));
}
async function act(b, fn, done) {
  b.disabled = true; $('homeMsg').textContent = 'Сохраняю…';
  try { await fn(); drawCards(); $('homeMsg').textContent = done; } catch { b.disabled = false; $('homeMsg').textContent = 'Не сохранилось: нет связи. Попробуй ещё раз.'; }
}
async function put(id, body) {
  const ts = Math.max(Date.now(), (records.get(id)?.ts ?? 0) + 1), raw = await signRecord(id, ts, body, secret.configPriv);
  if (raw.length > MAX_RECORD) throw new RangeError();
  await publish(keys.config, 'Открытка изменена', raw);
  // Проверяем, что сайт действительно получит новую версию.
  let ok = false;
  for (let i = 0; i < 8 && !ok; i++) { await wait(1000); ok = (await poll(keys.config).catch(() => [])).some((m) => payloadOf(m) === raw); }
  if (!ok) throw new Error('not visible');
  records.set(id, { id, ts, body, raw }); if (body === '-') cards.delete(id);
}
async function setMain(id) { await put('main', pointer(id, await cardKey(id, secret.configPriv))); mainId = id; }

// --- Ссылка и QR ---
async function linkOf(c) { return `${HOME}?c=${c.id}#${await cardKey(c.id, secret.configPriv)}`; }
function drawQR(x, url, px, py, size) {
  const q = qrcode(0, 'H'); q.addData(url); q.make();
  const n = q.getModuleCount(), m = Math.floor(size / (n + 8)), o = (size - m * n) / 2;
  x.fillStyle = '#fff'; x.fillRect(px, py, size, size); x.fillStyle = '#4b0a26';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect(Math.round(px + o) + c * m, Math.round(py + o) + r * m, m, m);
}
async function share(c) {
  const url = await linkOf(c), cv = el('canvas', { width: 1200, height: 800 }), x = cv.getContext('2d');
  await Promise.all([document.fonts.load('80px Yeseva', 'Наведи'), document.fonts.load('30px Golos', 'Тут')]);
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 800);
  ['#d81e4a', '#2b63c6'].forEach((col, k) => { x.fillStyle = col; for (let i = -800 + k * 56; i < 1300; i += 112) { x.beginPath(); x.moveTo(i, 800); x.lineTo(i + 34, 800); x.lineTo(i + 834, 0); x.lineTo(i + 800, 0); x.fill(); } });
  x.fillStyle = '#fff'; x.fillRect(22, 22, 1156, 756);
  x.fillStyle = '#4b0a26'; x.font = '84px Yeseva, serif'; x.fillText('Наведи', 80, 360); x.fillText('камеру', 80, 450);
  x.fillStyle = '#8a4560'; x.font = '30px Golos, sans-serif'; x.fillText('Тут кое-что для тебя', 82, 520);
  drawQR(x, url, 560, 110, 580);
  const msg = el('p', { className: 'note' }), a = el('a', { className: 'main', href: cv.toDataURL('image/png'), download: `otkritka-${c.id}.png`, textContent: 'Скачать карточку с QR' }), field = el('input', { readOnly: true, value: url, 'aria-label': 'Ссылка' });
  $('share').replaceChildren(el('div', { className: 'stack' }, el('h2', { textContent: c.name }), cv, field, btn('Скопировать ссылку', async () => { try { await navigator.clipboard.writeText(url); msg.textContent = 'Скопировано.'; } catch { field.select(); msg.textContent = 'Скопируй ссылку из поля выше.'; } }, 'ghost'), a, msg, btn('Закрыть', () => $('share').close(), 'back')));
  $('share').showModal();
}

// --- Редактор ---
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
function create(t) {
  const last = [...cards.values()].sort((a, b) => records.get(b.id).ts - records.get(a.id).ts)[0];
  edit({ ...structuredClone(t), id: newId(), to: '', tg: last?.tg || '', wa: last?.wa || '' });
}
function edit(c) { card = c; dirty = false; $('home').hidden = true; $('edit').hidden = false; drawEditor(); scrollTo(0, 0); }
function closeEditor() { if (!leave()) return; dirty = false; card = null; $('edit').hidden = true; $('home').hidden = false; drawCards(); scrollTo(0, 0); }
const touch = () => { dirty = true; say('Есть несохранённые изменения.'); };

const field = (label, o, k, props = {}) => el('label', {}, label, el('input', { value: o[k] ?? '', oninput: (e) => { o[k] = e.target.value; touch(); }, ...props }));
const area = (label, o, k, rows = 5, props = {}) => el('label', {}, label, el('textarea', { value: o[k] ?? '', rows, oninput: (e) => { o[k] = e.target.value; touch(); }, ...props }));
const lines = (label, o, k, rows = 5) => el('label', {}, label, el('textarea', { value: o[k].join('\n'), rows, oninput: (e) => { o[k] = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); touch(); } }));
const choose = (label, options, value, onchange) => el('label', {}, label, el('select', { onchange: (e) => onchange(e.target) }, ...options.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === value }))));

function chips(label, o, k, type, show, past = () => false) {
  const box = el('div', { className: 'chips' }), input = el('input', { type, 'aria-label': label }); if (type === 'date') input.min = iso(new Date());
  const draw = () => box.replaceChildren(...o[k].sort().map((v) => btn(show(v) + '  ×', () => { o[k].splice(o[k].indexOf(v), 1); touch(); draw(); }, 'chip' + (past(v) ? ' past' : ''))));
  const add = () => { if (input.value && !o[k].includes(input.value)) { o[k].push(input.value); touch(); draw(); } input.value = ''; };
  draw(); input.addEventListener('blur', () => setTimeout(() => input.isConnected && input.value && add(), 150));
  return el('div', { className: 'stack' }, el('label', { textContent: label }), box, el('div', { className: 'own' }, input, btn('Добавить', add, 'ghost')));
}
const FIELDS = {
  text: (s) => [field('Заголовок', s, 'title', { maxLength: 120 }), area('Текст', s, 'body', 9), choose('Вставить готовый стих', [['', 'Выбрать…'], ...Object.keys(POEMS).map((k) => [k, k])], '', (sel) => { if (sel.value && (!s.body || window.confirm('Заменить текст этим стихом?'))) { s.body = POEMS[sel.value]; touch(); drawEditor(); } else sel.value = ''; })],
  choice: (s) => [field('Вопрос', s, 'q', { maxLength: 160 }), lines('Варианты, каждый с новой строки. После черты | твоя реплика', s, 'options', 6)],
  run: (s) => [field('Вопрос', s, 'q', { maxLength: 160 }), el('div', { className: 'own even' }, field('Кнопка «да»', s, 'yes', { maxLength: 20 }), field('Кнопка «нет»', s, 'no', { maxLength: 20 })), lines('Что пишет убегающая кнопка. Сколько строк, столько раз убежит', s, 'phrases', 7), field('Когда она исчезла', s, 'gone', { maxLength: 120 })],
  input: (s) => [field('Вопрос', s, 'q', { maxLength: 160 }), field('Подсказка в поле', s, 'hint', { maxLength: 80 })],
  reveal: (s) => [field('Заголовок', s, 'title', { maxLength: 120 }), lines('Фразы, каждая с новой строки', s, 'items', 7)],
  since: (s) => [field('Заголовок', s, 'title', { maxLength: 120 }), field('Дата, от которой считать (без даты блок не показывается)', s, 'date', { type: 'date' }), area('Текст под числом', s, 'body', 3)],
  plan: (s) => [el('p', { className: 'note', textContent: 'Если дней нет или все прошли, покажутся ближайшие 7 дней.' }), chips('Дни', s, 'dates', 'date', niceDate, (d) => !freeTimes(s, d).length), chips('Время', s, 'times', 'time', (t) => t), lines('Места, каждое с новой строки', s, 'places', 6), lines('Чем заняться, каждое с новой строки', s, 'topics', 5), el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: s.own, onchange: (e) => { s.own = e.target.checked; touch(); } }), ' Можно предложить свой вариант')],
};
function drawEditor() {
  const move = (i, d) => { const [s] = card.steps.splice(i, 1); card.steps.splice(i + d, 0, s); touch(); drawEditor(); };
  const msg = el('p', { className: 'note', id: 'saveMsg', textContent: dirty ? 'Есть несохранённые изменения.' : '' }); msg.setAttribute('role', 'status');
  say = (t) => { msg.textContent = t; };
  $('edit').replaceChildren(
    btn('← Все открытки', closeEditor, 'back'),
    el('section', { className: 'panel' }, el('h2', { textContent: 'Конверт' }), field('Название для тебя', card, 'name', { maxLength: 40, required: true }), field('Имя получателя (необязательно)', card, 'to', { maxLength: 40 }), field('Надпись на конверте', card, 'hello', { maxLength: 60, required: true }), choose('Цвет', Object.entries(THEMES), card.theme, (s) => { card.theme = s.value; touch(); })),
    ...card.steps.map((s, i) => el('section', { className: 'panel block' }, el('div', { className: 'head' }, el('h2', { textContent: `${i + 1}. ${BLOCKS[s.t][0]}` }), el('div', { className: 'row' }, el('button', { type: 'button', className: 'small', textContent: '↑', disabled: i === 0, 'aria-label': 'Выше', onclick: () => move(i, -1) }), el('button', { type: 'button', className: 'small', textContent: '↓', disabled: i === card.steps.length - 1, 'aria-label': 'Ниже', onclick: () => move(i, 1) }), el('button', { type: 'button', className: 'small', textContent: '×', 'aria-label': 'Убрать блок', onclick: () => { if (window.confirm('Убрать этот блок?')) { card.steps.splice(i, 1); touch(); drawEditor(); } } }))), ...FIELDS[s.t](s))),
    el('section', { className: 'panel' }, el('h2', { textContent: 'Добавить блок' }), el('div', { className: 'row' }, ...Object.entries(BLOCKS).filter(([t]) => t !== 'plan' || !card.steps.some((s) => s.t === 'plan')).map(([t, [name, make]]) => btn('+ ' + name, () => { card.steps.push({ ...make(), t }); touch(); drawEditor(); [...document.querySelectorAll('.block')].pop().scrollIntoView(); })))),
    el('section', { className: 'panel' }, el('h2', { textContent: 'Конец' }), field('Заголовок', card, 'endTitle', { maxLength: 60, required: true }), field('Текст', card, 'endText', { maxLength: 160 }), field('Твой Telegram, чтобы тебе написали (необязательно)', card, 'tg', { maxLength: 40, placeholder: 'username' }), field('Твой WhatsApp (необязательно)', card, 'wa', { maxLength: 20, inputMode: 'tel', placeholder: '996...' })),
    el('section', { className: 'panel save' }, msg, el('a', { className: 'ghost', id: 'look', href: 'index.html?preview=1', target: '_blank', textContent: 'Посмотреть', onclick: () => localStorage.setItem('otkritka-draft', JSON.stringify(card)) }), el('button', { className: 'main', id: 'save', type: 'submit', textContent: 'Сохранить' })));
}
$('edit').onsubmit = async (e) => {
  e.preventDefault();
  if (!card.steps.length) return say('Добавь хотя бы один блок.');
  if (card.steps.some((s) => (s.t === 'choice' && !s.options.length) || (s.t === 'plan' && !s.times.length) || (s.t === 'reveal' && !s.items.length))) return say('Есть блок без вариантов, фраз или времени. Заполни его или убери.');
  if (card.steps.some((s) => s.t === 'run' && !(s.q.trim() && s.yes.trim() && s.no.trim()))) return say('В вопросе с убегающей кнопкой заполни вопрос и обе кнопки.');
  $('save').disabled = true; $('edit').inert = true; say('Сохраняю…');
  try {
    const { id, ...data } = card;
    await put(id, await sealCard(data, await cardKey(id, secret.configPriv)));
    cards.set(id, structuredClone(card)); dirty = false; if (!mainId) await setMain(id);
    say('Сохранено. Открытка уже обновилась.');
  } catch (err) { say(err instanceof RangeError ? 'Слишком много текста для одной открытки. Сократи его или раздели на две.' : 'Не сохранилось: нет связи. Попробуй ещё раз.'); } finally { $('save').disabled = false; $('edit').inert = false; }
};

// --- Ответы ---
async function loadAnswers() {
  $('ansMsg').textContent = 'Загружаю…';
  const [saved, live] = await Promise.allSettled([json('answers.json'), poll(keys.answers)]);
  const raw = new Set([...(saved.value ?? []), ...(live.value ?? []).map(payloadOf)]), byId = new Map();
  for (const t of raw) { try { const x = await decryptAnswer(t, secret.answerPriv); if (x.id && (Array.isArray(x.rows) || x.date)) byId.set(x.id, x); } catch { /* не ответ */ } }
  const list = [...byId.values()].sort((p, q) => q.ts - p.ts);
  $('ansMsg').textContent = live.status === 'rejected' ? 'Нет связи с сервером ответов: показаны только сохранённые.' : list.length ? '' : 'Пока ответов нет. Они появятся здесь, когда на открытку ответят.';
  $('answers').replaceChildren(...list.map((x) => {
    // Ответы первой версии сайта хранят поля отдельно.
    const rows = x.rows ? [...x.rows, ['Привет', x.comment], ['Жала другую кнопку', x.no]] : [['День', niceDate(String(x.date))], ['Время', x.time], ['Место', x.place], ['План', x.topic], ['Привет', x.comment], ['Как она', x.mood], ['Жала «нет»', x.noCount]];
    return el('article', { className: 'ans' }, el('p', { className: 'note', textContent: `${x.name || 'Свидание'}, ${new Date(x.ts).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}` }), el('dl', { className: 'long' }, ...rows.filter((r) => r[1]).map(([k, v]) => el('div', {}, el('dt', { textContent: String(k) }), el('dd', { textContent: String(v) })))));
  }));
}
$('refresh').onclick = loadAnswers;
