import { unlock, decryptAnswer, signConfig, publish, poll, payloadOf, newestConfig, niceDate, freeTimes, iso } from './shared.js';

const $ = (id) => document.getElementById(id);
const json = async (f) => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let keys, secret, cfg, dates = [], times = [], dirty = false;

$('login').onsubmit = async (e) => {
  e.preventDefault();
  const btn = e.submitter ?? $('login').querySelector('button');
  btn.disabled = true; $('loginMsg').textContent = 'Проверяю…';
  try { keys = await json('keys.json'); } catch { $('loginMsg').textContent = 'Нет связи. Попробуй ещё раз.'; btn.disabled = false; return; }
  try { secret = await unlock(keys.box, $('pass').value); } catch { $('loginMsg').textContent = 'Неверный пароль.'; btn.disabled = false; return; }
  $('pass').value = ''; $('login').hidden = true; $('panel').hidden = false; $('topic').textContent = keys.answers;
  await Promise.all([loadConfig(), loadAnswers()]);
};
$('logout').onclick = () => { if (!dirty || window.confirm('Есть несохранённые изменения. Выйти?')) { dirty = false; location.reload(); } };
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });

async function loadConfig() {
  const base = await json('config.json');
  try { cfg = await newestConfig(await poll(keys.config), base, keys.configPub); $('saveMsg').textContent = ''; } catch { cfg = base; $('saveMsg').textContent = 'Не удалось проверить последние изменения. Перед сохранением обнови страницу.'; }
  dates = [...cfg.dates]; times = [...cfg.times];
  document.querySelectorAll('[data-f]').forEach((i) => { i.type === 'checkbox' ? (i.checked = cfg[i.dataset.f]) : (i.value = cfg[i.dataset.f]); });
  document.querySelectorAll('[data-list]').forEach((i) => { i.value = cfg[i.dataset.list].join('\n'); });
  $('dateIn').min = iso(new Date());
  chips();
}
function chips() {
  const make = (box, arr, label, past) => box.replaceChildren(...arr.sort().map((v) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip' + (past(v) ? ' past' : ''); b.textContent = label(v) + '  ×'; b.setAttribute('aria-label', 'Убрать ' + label(v));
    b.onclick = () => { arr.splice(arr.indexOf(v), 1); changed(); chips(); };
    return b;
  }));
  make($('dates'), dates, niceDate, (d) => !freeTimes({ times }, d).length);
  make($('times'), times, (t) => t, () => false);
}
const add = (input, arr) => { const v = input.value; if (v && !arr.includes(v)) { arr.push(v); changed(); chips(); } input.value = ''; };
$('dateAdd').onclick = () => add($('dateIn'), dates);
$('timeAdd').onclick = () => add($('timeIn'), times);
const changed = () => { dirty = true; $('saveMsg').textContent = 'Есть несохранённые изменения.'; };
$('edit').addEventListener('input', (e) => { if (e.target.matches('[data-f],[data-list]')) changed(); });

function collect() {
  add($('dateIn'), dates); add($('timeIn'), times);
  const c = { ...cfg, dates: [...dates], times: [...times] };
  document.querySelectorAll('[data-f]').forEach((i) => { c[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
  document.querySelectorAll('[data-list]').forEach((i) => { c[i.dataset.list] = i.value.split('\n').map((x) => x.trim()).filter(Boolean); });
  return c;
}
$('look').onclick = () => localStorage.setItem('otkritka-draft', JSON.stringify(collect()));

$('edit').onsubmit = async (e) => {
  e.preventDefault();
  const c = collect(), say = (t) => { $('saveMsg').textContent = t; };
  if (!c.times.length) return say('Добавь хотя бы одно время.');
  if (!c.moods.length) return say('Добавь хотя бы один ответ на первый вопрос.');
  c.ts = Math.max(Date.now(), cfg.ts + 1);
  $('save').disabled = true; say('Сохраняю…');
  try {
    const packed = await signConfig(c, secret.configPriv);
    if (packed.length > 3900) return say('Слишком много текста. Сократи списки и сохрани снова.');
    await publish(keys.config, 'Настройки', packed);
    // Проверяем, что сайт действительно получит новую версию.
    for (let i = 0; i < 8; i++) {
      await wait(1000);
      const got = await newestConfig(await poll(keys.config).catch(() => []), null, keys.configPub);
      if (got?.ts === c.ts) { cfg = c; dirty = false; return say('Сохранено. Она уже увидит новую версию.'); }
    }
    say('Отправлено, но проверить не удалось. Обнови страницу через минуту.');
  } catch { say('Не сохранилось: нет связи. Попробуй ещё раз.'); } finally { $('save').disabled = false; }
};

async function loadAnswers() {
  $('ansMsg').textContent = 'Загружаю…';
  const [saved, live] = await Promise.allSettled([json('answers.json'), poll(keys.answers)]);
  const raw = new Set([...(saved.value ?? []), ...(live.value ?? []).map(payloadOf)]), byId = new Map();
  for (const t of raw) { try { const x = await decryptAnswer(t, secret.answerPriv); if (x.id && x.date) byId.set(x.id, x); } catch { /* не ответ */ } }
  const list = [...byId.values()].sort((p, q) => q.ts - p.ts);
  $('ansMsg').textContent = live.status === 'rejected' ? 'Нет связи с сервером ответов: показаны только сохранённые.' : list.length ? '' : 'Пока ответов нет. Они появятся здесь, когда она отправит ответ.';
  $('answers').replaceChildren(...list.map((x, i) => {
    const box = document.createElement('article'), h = document.createElement('p'), dl = document.createElement('dl');
    box.className = 'ans'; h.className = 'note'; h.textContent = (i === 0 ? 'Последний ответ, ' : 'Раньше, ') + new Date(x.ts).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
    for (const [k, v] of [['День', niceDate(String(x.date))], ['Время', x.time], ['Место', x.place], ['План', x.topic], ['Привет', x.comment], ['Как она', x.mood], ['Жала «нет»', x.noCount ? String(x.noCount) : '']]) {
      if (!v) continue;
      const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.append(d);
    }
    box.append(h, dl); return box;
  }));
}
$('refresh').onclick = loadAnswers;
