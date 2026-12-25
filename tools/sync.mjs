// Запускается в GitHub Actions: сохраняет в репозиторий новые настройки и зашифрованные ответы.
import { readFileSync, writeFileSync } from 'node:fs';
import { poll, payloadOf, newestConfig } from '../site/shared.js';
const at = (f) => new URL('../site/' + f, import.meta.url), read = (f) => JSON.parse(readFileSync(at(f), 'utf8'));
const get = async (t) => { for (let i = 0; ; i++) { try { return await poll(t); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, 4000 * (i + 1))); } } };
const keys = read('keys.json');
try {
  const [c, a] = await Promise.all([get(keys.config), get(keys.answers)]);
  const old = read('config.json'), cfg = await newestConfig(c, old, keys.configPub);
  if (cfg.ts > old.ts) { writeFileSync(at('config.json'), JSON.stringify(cfg, null, 2) + '\n'); console.log('Настройки обновлены'); }
  const saved = read('answers.json'), ok = /^a1\.[\w-]{80,100}\.[\w-]{16}\.[\w-]{20,3800}$/;
  const fresh = [...new Set(a.map(payloadOf))].filter((x) => ok.test(x) && !saved.includes(x));
  if (fresh.length) { writeFileSync(at('answers.json'), JSON.stringify([...saved, ...fresh].slice(-300), null, 1) + '\n'); console.log('Новых ответов:', fresh.length); }
} catch (e) {
  console.log('::warning::Не удалось забрать данные: ' + e.message);
  if (process.env.GITHUB_EVENT_NAME === 'schedule') process.exit(1); // GitHub пришлёт письмо владельцу
}
