// Один раз создаёт ключи и пароль. Повторный запуск с --force сделает старые ответы нечитаемыми.
import { writeFileSync, existsSync } from 'node:fs';
import { randomInt, randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { lock } from '../site/shared.js';
const out = new URL('../site/keys.json', import.meta.url), passFile = `${homedir()}/Projects/otkritka-parol.txt`;
if ((existsSync(out) || existsSync(passFile)) && !process.argv.includes('--force')) { console.error('Ключи уже есть. Для замены: --force'); process.exit(1); }
const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
const password = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => abc[randomInt(abc.length)]).join('')).join('-');
const pair = async (name, use) => { const k = await crypto.subtle.generateKey({ name, namedCurve: 'P-256' }, true, use); const j = async (x) => { const { kty, crv, x: X, y, d } = await crypto.subtle.exportKey('jwk', x); return d ? { kty, crv, x: X, y, d } : { kty, crv, x: X, y }; }; return [await j(k.publicKey), await j(k.privateKey)]; };
const [answerPub, answerPriv] = await pair('ECDH', ['deriveKey']), [configPub, configPriv] = await pair('ECDSA', ['sign', 'verify']);
const id = randomBytes(8).toString('hex');
writeFileSync(out, JSON.stringify({ answers: `otkritka-${id}-a`, config: `otkritka-${id}-c`, answerPub, configPub, box: await lock({ answerPriv, configPriv }, password) }, null, 2) + '\n');
writeFileSync(passFile, `Админка: https://muhammadsweb.github.io/otkritka/admin.html\nПароль: ${password}\n`, { mode: 0o600 });
console.log('Готово. Пароль записан в', passFile);
