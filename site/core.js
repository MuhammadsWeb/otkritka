// Общий код: шифрование, подпись, доставка. Работает и в браузере, и в Node.
const te = new TextEncoder(), td = new TextDecoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const DSA = { name: 'ECDSA', namedCurve: 'P-256' };
const SIG = { name: 'ECDSA', hash: 'SHA-256' };
// Открытые серверы ntfy. ntfy.sh не принимает отправку с github.io, поэтому используем три других сразу.
export const SERVERS = ['https://ntfy.adminforge.de', 'https://ntfy.hostux.net', 'https://ntfy.tedomum.fr'];

export const b64 = (buf) => {
  let s = '';
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// --- Ответы: зашифровать может кто угодно, прочитать — только владелец ---
export async function encryptAnswer(obj, pubJwk) {
  const pub = await crypto.subtle.importKey('jwk', pubJwk, EC, false, []);
  const eph = await crypto.subtle.generateKey(EC, true, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, eph.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(obj)));
  return ['a1', b64(await crypto.subtle.exportKey('raw', eph.publicKey)), b64(iv), b64(ct)].join('.');
}
export async function decryptAnswer(text, privJwk) {
  const [v, e, iv, ct] = text.split('.');
  if (v !== 'a1') throw new Error('format');
  const priv = await crypto.subtle.importKey('jwk', privJwk, EC, false, ['deriveKey']);
  const pub = await crypto.subtle.importKey('raw', unb64(e), EC, false, []);
  const key = await crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  return JSON.parse(td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct))));
}

// --- Открытки. Запись: c2.<id>.<время>.<содержимое>.<подпись>. Подписать может только владелец. ---
// Содержимое зашифровано ключом из ссылки, поэтому по одной ссылке нельзя прочитать другие открытки.
// Особая запись id=main говорит, какую открытку показывает главный QR. Содержимое "-" значит «удалена».
export const MAX_RECORD = 3900;
const aes = (k, use) => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, [use]);
export async function cardKey(id, configPriv) {
  return b64((await crypto.subtle.digest('SHA-256', te.encode(configPriv.d + '|' + id))).slice(0, 16));
}
export async function sealCard(card, key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(key, 'encrypt'), await pipe(te.encode(JSON.stringify(card)), new CompressionStream('deflate-raw'))));
  const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
  return b64(all);
}
export async function openCard(body, key) {
  const all = unb64(body);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await aes(key, 'decrypt'), all.slice(12));
  return JSON.parse(td.decode(await pipe(pt, new DecompressionStream('deflate-raw'))));
}
export const pointer = (id, key) => b64(te.encode(JSON.stringify([id, key])));
export const readPointer = (body) => JSON.parse(td.decode(unb64(body)));
export async function signRecord(id, ts, body, privJwk) {
  const key = await crypto.subtle.importKey('jwk', privJwk, DSA, false, ['sign']), head = `c2.${id}.${ts}.${body}`;
  return head + '.' + b64(await crypto.subtle.sign(SIG, key, te.encode(head)));
}
export async function readRecords(list, pubJwk) {
  const key = await crypto.subtle.importKey('jwk', pubJwk, DSA, false, ['verify']), out = new Map();
  await Promise.all([...new Set(list)].map(async (raw) => {
    try {
      const [v, id, ts, body, sig] = raw.split('.');
      if (v !== 'c2' || !(await crypto.subtle.verify(SIG, key, unb64(sig), te.encode(raw.slice(0, raw.lastIndexOf('.')))))) return;
      if (+ts > (out.get(id)?.ts ?? 0)) out.set(id, { id, ts: +ts, body, raw });
    } catch { /* чужое или битое сообщение */ }
  }));
  return out;
}

// --- Приватные ключи лежат зашифрованными паролем ---
async function passKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(password.trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lock(obj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await passKey(password, salt), te.encode(JSON.stringify(obj)));
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}
export async function unlock(box, password) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, await passKey(password, unb64(box.salt)), unb64(box.ct));
  return JSON.parse(td.decode(pt));
}

// --- Доставка ---
// Достаточно, чтобы сообщение принял хотя бы один сервер; остальные служат запасом.
export function publish(topic, title, message, timeout = 12000) {
  return Promise.any(SERVERS.map(async (s) => {
    const r = await fetch(s + '/', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, title, message }), signal: AbortSignal.timeout(timeout) });
    if (!r.ok) throw new Error('ntfy ' + r.status);
  }));
}
export async function poll(topic, timeout = 10000) {
  const all = await Promise.allSettled(SERVERS.map(async (s) => {
    const r = await fetch(`${s}/${topic}/json?poll=1&since=all`, { signal: AbortSignal.timeout(timeout), cache: 'no-store' });
    if (!r.ok) throw new Error('ntfy ' + r.status);
    return (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.event === 'message' && m.message);
  }));
  if (all.every((x) => x.status === 'rejected')) throw all[0].reason;
  return all.flatMap((x) => x.value ?? []);
}
export const payloadOf = (m) => m.message.trim().split(/\s+/).pop();


// --- Даты (всегда местное время, без сдвига часовых поясов) ---
const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s, t = '00:00') => { const [y, m, d] = s.split('-').map(Number), [h, i] = t.split(':').map(Number); return new Date(y, m - 1, d, h, i); };
export const niceDate = (s) => parseDate(s).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
export function freeTimes(cfg, date, now = new Date()) { return cfg.times.filter((t) => parseDate(date, t) > now); }
export function freeDates(cfg, now = new Date()) {
  const fixed = [...new Set(cfg.dates)].sort().filter((d) => freeTimes(cfg, d, now).length);
  if (fixed.length) return fixed;
  const out = [];
  for (let i = 0; out.length < 7 && i < 14; i++) { const d = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)); if (freeTimes(cfg, d, now).length) out.push(d); }
  return out;
}
