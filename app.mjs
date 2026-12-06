import {
  createVault, unlockVault, recoverVault, recoveryCode, normalizeCode, encryptSample, decryptSample
} from './crypto.mjs';
import { createSession } from './session.mjs';
import { mountWorkspace } from './workspace.mjs?v=7';

const screen = document.querySelector('#screen');
const status = document.querySelector('#status');
const demo = new URLSearchParams(location.search).get('demo') === '1';
const fakeSample = { description: 'Movimento dimostrativo', amountCents: 1234 };
let backend;
let uid;
let vault;
let session;
let locked = false;
let generation = 0;
let working = false;
let closeWorkspace;

function item(tag, text, parent = screen) {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.append(element);
  return element;
}

function view(title) {
  closeWorkspace?.();
  closeWorkspace = null;
  document.querySelector('main').classList.remove('wide');
  screen.replaceChildren();
  status.textContent = '';
  const heading = item('h2', title);
  heading.tabIndex = -1;
  heading.focus();
}

async function task(action, failure) {
  if (working) return;
  working = true;
  const stamp = generation;
  const buttons = [...screen.querySelectorAll('button')];
  for (const button of buttons) button.disabled = true;
  status.textContent = '';
  try {
    await action(() => stamp === generation);
  } catch (error) {
    if (stamp === generation) status.textContent = typeof failure === 'function' ? failure(error) : failure;
  } finally {
    working = false;
    for (const button of buttons) button.disabled = false;
  }
}

function button(text, action) {
  const element = item('button', text);
  element.type = 'button';
  element.addEventListener('click', action);
}

const passwordField = (name, label, create = false) => [
  name, label, 'password', create ? { minLength: 14, maxLength: 256, autocomplete: 'new-password' }
    : { maxLength: 256, autocomplete: 'current-password' }
];

function form(fields, label, action, failure) {
  const element = item('form', '');
  for (const [name, title, type, attributes] of fields) {
    const field = item('label', title, element);
    const input = item('input', '', field);
    Object.assign(input, { name, type, required: true, ...attributes });
  }
  item('button', label, element);
  element.addEventListener('submit', event => {
    event.preventDefault();
    if (working) return;
    const values = Object.fromEntries(new FormData(element));
    element.reset();
    void task(current => action(values, current), failure);
  });
}

function clear() {
  closeWorkspace?.();
  closeWorkspace = null;
  generation++;
  session?.clear();
  session = null;
  uid = null;
  vault = null;
  locked = false;
}

async function exit() {
  clear();
  view('Disconnessione');
  try {
    await backend.logout();
    login();
  } catch {
    view('Disconnessione da ripetere');
    button('Riprova', exit);
  }
}

function login() {
  view(demo ? 'Collaudo locale' : 'Accesso');
  if (demo) {
    item('p', 'Ambiente dimostrativo. Usa credenziali inventate. I dati durano fino alla chiusura o al ricaricamento della pagina.');
  }
  form(demo ? [] : [
    ['email', 'Email', 'email', { autocomplete: 'username' }],
    ['password', 'Password Firebase', 'password', { autocomplete: 'current-password' }]
  ], demo ? 'Avvia collaudo' : 'Accedi', async ({ email, password }, current) => {
    const account = await backend.login(email, password);
    if (!current()) return backend.logout();
    try {
      const result = await backend.vault(account);
      if (!current()) return backend.logout();
      uid = account;
      vault = result;
      if (vault) unlock();
      else setup();
    } catch (error) {
      await backend.logout();
      throw error;
    }
  }, 'Accesso o lettura dell’archivio non riusciti.');
  if (!demo) button('Reimposta password Firebase', reset);
}

function reset() {
  view('Reimposta password Firebase');
  form([['email', 'Email', 'email', { autocomplete: 'email' }]], 'Invia richiesta', async ({ email }, current) => {
    await backend.reset(email);
    if (current()) status.textContent = 'Richiesta inviata. Controlla la posta.';
  }, 'Invio non riuscito.');
  button('Torna all’accesso', login);
}

function validateNewPassword(values) {
  if (values.password.length < 14 || values.password !== values.confirm) {
    throw new Error('Password non valida.');
  }
}

const newPassword = [
  passwordField('password', 'Nuova password di cifratura (almeno 14 caratteri)', true),
  passwordField('confirm', 'Ripeti la password di cifratura', true)
];
const codeField = ['code', 'Codice di recupero', 'password', { autocomplete: 'off', maxLength: 80 }];
const pinField = ['pin', 'PIN di sei cifre', 'password', { inputMode: 'numeric', pattern: '[0-9]{6}', maxLength: 6, autocomplete: 'off' }];

function setup() {
  view('Configura l’archivio');
  item('p', 'Scegli una password di cifratura diversa da quella Firebase. Copia il codice mostrato qui e incollalo nel campo Codice di recupero per confermare.');
  const code = recoveryCode();
  item('output', code);
  button('Copia codice', () => task(async () => {
    await navigator.clipboard.writeText(code);
    status.textContent = 'Codice copiato.';
  }, 'Copia non riuscita.'));
  button('Scarica codice', () => {
    const url = URL.createObjectURL(new Blob([code + '\n'], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'finance-room-recupero.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  button('Stampa codice', () => window.print());
  form([...newPassword, codeField], 'Crea archivio', async (values, current) => {
    if (values.password.length < 14 || values.password !== values.confirm) {
      status.textContent = 'Le due password di cifratura devono coincidere e contenere almeno 14 caratteri.';
      return;
    }
    if (normalizeCode(values.code) !== normalizeCode(code)) {
      status.textContent = 'Il codice inserito non corrisponde. Copia il codice mostrato in questa pagina e riprova.';
      return;
    }
    const account = uid;
    const result = await createVault(account, values.password, code);
    if (!current()) return;
    await backend.saveVault(account, result, 0);
    if (!current()) return;
    vault = result;
    unlock();
  }, error => {
    if (error.code === 'permission-denied') return 'Firestore ha rifiutato il salvataggio per questo account.';
    if (error.code === 'unavailable' || error.code === 'deadline-exceeded') {
      return 'Firestore non è raggiungibile. Verifica la connessione e riprova.';
    }
    if (error.code === 'vault-conflict') return 'L’archivio esiste già. Esci e accedi di nuovo per aprirlo.';
    return 'Creazione interrotta. Esci e accedi di nuovo per verificare se l’archivio è stato salvato.';
  });
  button('Esci', exit);
}

function unlock() {
  view('Apri l’archivio');
  form([passwordField('password', 'Password di cifratura'), pinField,
    ['confirm', 'Ripeti il PIN', 'password', pinField[3]]
  ], 'Sblocca', async ({ password, pin, confirm }, current) => {
    if (pin !== confirm) throw new Error('PIN non confermato.');
    const key = await unlockVault(uid, vault, password);
    if (!current()) return;
    session = createSession(key, pin);
    locked = false;
    workspace();
  }, 'Sblocco non riuscito. Controlla password e conferma del PIN.');
  button('Recupera password di cifratura', recovery);
  button('Esci', exit);
}

function recovery() {
  view('Recupera l’archivio');
  form([codeField, ...newPassword], 'Aggiorna password', async (values, current) => {
    validateNewPassword(values);
    const account = uid;
    const previous = vault;
    const next = await recoverVault(account, previous, values.code, values.password);
    if (!current()) return;
    await backend.saveVault(account, next, previous.revision);
    if (!current()) return;
    vault = next;
    unlock();
    status.textContent = 'Password di cifratura aggiornata.';
  }, 'Recupero non riuscito. Controlla codice e password. Se l’archivio è cambiato, esci e accedi di nuovo.');
  button('Indietro', unlock);
  button('Esci', exit);
}

function workspace() {
  view('Archivio finanziario');
  document.querySelector('main').classList.add('wide');
  mountWorkspace({
    root: screen, status, backend, uid,
    guardedKey: () => session?.key,
    lock: () => { session?.lock(); check(); },
    exit, security: sampleView, onClose: action => { closeWorkspace = action; }
  });
}

function sampleView() {
  view('Collaudo con dati fittizi');
  item('p', 'Salva, rileggi o elimina un movimento dimostrativo.');
  button('Salva esempio cifrato', () => task(async current => {
    const key = session?.key;
    if (!key) return;
    const account = uid;
    const sample = await encryptSample(key, account, fakeSample);
    if (!current() || !session?.key) return;
    await backend.saveSample(account, sample);
    if (current() && session?.key) status.textContent = 'Esempio cifrato salvato.';
  }, 'Salvataggio non riuscito.'));
  button('Leggi esempio', () => task(async current => {
    const account = uid;
    const sample = await backend.sample(account);
    if (!current() || !session?.key) return;
    const result = sample ? await decryptSample(session.key, account, sample) : null;
    if (current() && session?.key) status.textContent = result
      ? result.description + ' · ' + (result.amountCents / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' })
      : 'Nessun esempio salvato.';
  }, 'Lettura non riuscita.'));
  button('Elimina esempio', () => task(async current => {
    if (!session?.key) return;
    await backend.deleteSample(uid);
    if (current() && session?.key) status.textContent = 'Esempio eliminato.';
  }, 'Eliminazione non riuscita.'));
  button('Blocca', () => {
    session.lock();
    check();
  });
  button('Torna alla dashboard', workspace);
  button('Esci', exit);
}

function check() {
  if (!session?.check() || locked) return;
  locked = true;
  generation++;
  view('Sessione bloccata');
  form([pinField], 'Sblocca', async ({ pin }) => {
    if (session.unlock(pin)) {
      locked = false;
      workspace();
    } else if (session.remainingLockMs) {
      status.textContent = 'PIN sospeso per 15 minuti dopo cinque errori. Puoi uscire e autenticarti di nuovo.';
    } else {
      status.textContent = 'PIN errato.';
    }
  }, 'Sblocco non riuscito.');
  button('Esci e accedi di nuovo', exit);
}

for (const event of ['pointerdown', 'keydown', 'scroll']) {
  window.addEventListener(event, () => {
    check();
    session?.touch();
  }, { passive: true });
}
document.addEventListener('visibilitychange', check);
setInterval(check, 500);
window.addEventListener('pagehide', () => {
  clear();
  screen.replaceChildren();
  status.textContent = '';
  void backend?.logout().catch(() => {});
});
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

try {
  if (!crypto.subtle) throw new Error('Contesto non sicuro.');
  ({ backend } = await import(demo ? './demo.mjs' : './firebase.mjs'));
  login();
} catch {
  view('Avvio non riuscito');
  item('p', 'Apri con HTTPS o localhost e verifica la disponibilità dei moduli.');
}

if ('serviceWorker' in navigator && !demo) {
  let switching = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (switching) location.reload();
  });
  void navigator.serviceWorker.register('./sw.js').then(registration => {
    const showUpdate = () => {
      if (!registration.waiting || document.querySelector('#update')) return;
      const notice = item('aside', '', document.querySelector('main'));
      notice.id = 'update';
      item('p', 'Aggiornamento disponibile. Salva il lavoro prima di applicarlo.', notice);
      const apply = item('button', 'Aggiorna e riapri la sessione', notice);
      const later = item('button', 'Più tardi', notice);
      apply.addEventListener('click', () => {
        switching = true;
        registration.waiting?.postMessage('apply-update');
      });
      later.addEventListener('click', () => notice.remove());
    };
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', showUpdate);
    });
    showUpdate();
  }).catch(() => {});
}
