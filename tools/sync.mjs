// Запускается в GitHub Actions: сохраняет в репозиторий новые открытки и зашифрованные ответы.
import { readFileSync, writeFileSync } from 'node:fs';
import { poll, payloadOf, readRecords } from '../site/core.js';
const at = (f) => new URL('../site/' + f, import.meta.url), read = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const save = (f, x) => writeFileSync(at(f), JSON.stringify(x, null, 1) + '\n');
const get = async (t) => { for (let i = 0; ; i++) { try { return (await poll(t)).map(payloadOf); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 4000 * (i + 1))); } } };
const keys = read('keys.json');
try {
  const [c, a] = await Promise.all([get(keys.config), get(keys.answers)]);
  const old = read('cards.json'), next = [...(await readRecords([...old, ...c], keys.configPub)).values()].sort((x, y) => (x.id < y.id ? -1 : 1)).map((x) => x.raw);
  if (JSON.stringify(next) !== JSON.stringify(old)) { save('cards.json', next); console.log('Открытки обновлены'); }
  const saved = read('answers.json'), ok = /^a1\.[\w-]{80,100}\.[\w-]{16}\.[\w-]{20,3900}$/;
  const fresh = [...new Set(a)].filter((x) => ok.test(x) && !saved.includes(x));
  if (fresh.length) { save('answers.json', [...saved, ...fresh].slice(-300)); console.log('Новых ответов:', fresh.length); }
} catch (e) {
  console.log('::warning::Не удалось забрать данные: ' + e.message);
  if (process.env.GITHUB_EVENT_NAME === 'schedule') process.exit(1); // GitHub пришлёт письмо владельцу
}
