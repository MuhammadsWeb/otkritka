// Создаёт cards.json с первой открыткой «Свидание» на главном QR. Нужен пароль владельца.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { unlock, cardKey, sealCard, signRecord, pointer } from '../site/core.js';
import { TEMPLATES } from '../site/templates.js';
const out = new URL('../site/cards.json', import.meta.url);
if (existsSync(out)) { console.error('cards.json уже есть'); process.exit(1); }
const keys = JSON.parse(readFileSync(new URL('../site/keys.json', import.meta.url))), pass = readFileSync(`${homedir()}/Projects/otkritka-parol.txt`, 'utf8').match(/Пароль: (\S+)/)[1];
const { configPriv } = await unlock(keys.box, pass), id = 'svidanie', key = await cardKey(id, configPriv);
writeFileSync(out, JSON.stringify([await signRecord('main', 1, pointer(id, key), configPriv), await signRecord(id, 1, await sealCard({ ...TEMPLATES[0], to: '', tg: '', wa: '' }, key), configPriv)], null, 1) + '\n');
