const encoder = new TextEncoder();
const random = size => crypto.getRandomValues(new Uint8Array(size));
function encode(bytes) {
  const data = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < data.length; i += 8192) {
    binary += String.fromCharCode(...data.subarray(i, i + 8192));
  }
  return btoa(binary);
}
const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const algorithm = { name: 'AES-GCM', length: 256 };
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function recoveryCode() {
  const value = Array.from(random(32), byte => alphabet[byte & 31]).join('');
  return value.match(/.{4}/g).join('-');
}

export function normalizeCode(value) {
  return value.toUpperCase().replace(/[\s-]/g, '');
}

async function wrappingKey(secret, salt) {
  const bytes = encoder.encode(secret);
  try {
    const material = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey']);
    return await crypto.subtle.deriveKey({
      name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600_000
    }, material, algorithm, false, ['encrypt', 'decrypt']);
  } finally {
    bytes.fill(0);
  }
}

async function seal(key, bytes, context) {
  const iv = random(12);
  const cipher = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: encoder.encode(context)
  }, key, bytes);
  return { iv: encode(iv), cipher: encode(cipher) };
}

async function open(key, envelope, context) {
  return new Uint8Array(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: decode(envelope.iv), additionalData: encoder.encode(context)
  }, key, decode(envelope.cipher)));
}

async function wrap(bytes, secret, context) {
  const salt = random(16);
  return { salt: encode(salt), ...await seal(await wrappingKey(secret, salt), bytes, context) };
}

async function unwrap(envelope, secret, context) {
  return open(await wrappingKey(secret, decode(envelope.salt)), envelope, context);
}

const context = (uid, purpose) => JSON.stringify(['Finance Room', 1, uid, purpose]);
const dataKey = bytes => crypto.subtle.importKey('raw', bytes, algorithm, false, ['encrypt', 'decrypt']);

export async function createVault(uid, password, code) {
  const bytes = random(32);
  try {
    return {
      version: 1,
      revision: 1,
      password: await wrap(bytes, password, context(uid, 'password')),
      recovery: await wrap(bytes, normalizeCode(code), context(uid, 'recovery'))
    };
  } finally {
    bytes.fill(0);
  }
}

export async function unlockVault(uid, vault, password) {
  if (vault.version !== 1) throw new Error('Formato archivio non supportato.');
  const bytes = await unwrap(vault.password, password, context(uid, 'password'));
  try {
    return await dataKey(bytes);
  } finally {
    bytes.fill(0);
  }
}

export async function recoverVault(uid, vault, code, newPassword) {
  if (vault.version !== 1) throw new Error('Formato archivio non supportato.');
  const bytes = await unwrap(vault.recovery, normalizeCode(code), context(uid, 'recovery'));
  try {
    return {
      ...vault, revision: vault.revision + 1,
      password: await wrap(bytes, newPassword, context(uid, 'password'))
    };
  } finally {
    bytes.fill(0);
  }
}

export async function encryptSample(key, uid, sample) {
  return seal(key, encoder.encode(JSON.stringify(sample)), context(uid, 'sample'));
}

export async function decryptSample(key, uid, sample) {
  const bytes = await open(key, sample, context(uid, 'sample'));
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally {
    bytes.fill(0);
  }
}

export async function encryptBook(key, uid, book) {
  const bytes = encoder.encode(JSON.stringify(book));
  if (bytes.length > 700_000) throw Error('Archivio troppo grande per il formato attuale. Esporta un backup.');
  return seal(key, bytes, context(uid, 'book'));
}

export async function decryptBook(key, uid, envelope) {
  return decodeJson(await open(key, envelope, context(uid, 'book')));
}

function decodeJson(bytes) {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally {
    bytes.fill(0);
  }
}

export async function createBackup(book, password) {
  return { version: 1, ...await wrap(encoder.encode(JSON.stringify(book)), password, 'Finance Room backup v1') };
}

export async function readBackup(envelope, password) {
  if (envelope.version !== 1) throw Error('Versione del backup non supportata.');
  return decodeJson(await unwrap(envelope, password, 'Finance Room backup v1'));
}
