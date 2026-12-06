import { decryptBook, encryptBook, createBackup, readBackup } from './crypto.mjs';
import { today, month, newBook, cents, records, balances, totals, addMonths, scheduleEntries, amortize, monthlyBalance,
  currentDeadline, pendingDeadlines, postponeDeadline, payDeadline, reminderAt } from './ledger.mjs?v=9';
import { schemas, labels, viewGroups } from './schema.mjs?v=9';
import { calendarFile, googleCalendarLink } from './calendar.mjs?v=9';

const currency = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always' });
const wholeCurrency = new Intl.NumberFormat('it-IT', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 0, useGrouping: 'always'
});
const amountInput = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2, useGrouping: 'always' });
const format = value => (value % 100 ? currency : wholeCurrency).format(value / 100);
const trashDays = 30 * 86400000;
const names = { income: 'Entrata', expense: 'Uscita', transfer: 'Trasferimento' };
const parentLink = 'https://centrodicontrollo.github.io/ControlRoom/';
const auditLimit = 2000;
const dashboardMetrics = ['Saldo complessivo', 'Disponibilità libera', 'Entrate', 'Uscite',
  'Avanzo o disavanzo', 'Risparmi accantonati', 'Patrimonio netto'];
const defaultAccent = '#56ad91';
const calendarMonth = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const calendarDay = new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeZone: 'UTC' });
const percentage = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1 });
const svgNamespace = 'http://www.w3.org/2000/svg';
const accountIcons = new Map([
  ['', ['Nessuna', 'M5 12h14']],
  ['preset:bank', ['Banca', 'M3 9h18L12 3 3 9Zm2 11h14M7 10v7m5-7v7m5-7v7M3 21h18']],
  ['preset:wallet', ['Portafoglio', 'M4 6h14a2 2 0 0 1 2 2v10H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h12m3 5h-5a2 2 0 0 0 0 4h5m-5-2h1']],
  ['preset:cash', ['Contanti', 'M3 6h18v12H3z m12 6a3 3 0 1 0-6 0 3 3 0 0 0 6 0Zm-9 0h1m10 0h1']],
  ['preset:card', ['Carta', 'M3 5h18v14H3z m0 5h18M6 15h4']],
  ['preset:credit', ['Carta di credito', 'M3 5h18v14H3z m0 5h18M6 15h4m5 0h3m-1.5-1.5v3']],
  ['preset:debit', ['Carta di debito', 'M3 5h18v14H3z m0 5h18M6 15h4m5 0h3']],
  ['preset:prepaid', ['Carta prepagata', 'M3 5h18v14H3z m0 5h18M6 15h3m4 0 2 2 3-4']],
  ['preset:savings', ['Risparmi', 'M4 10a6 6 0 0 1 6-4h3l4-2v4l3 2h2v5h-2l-2 2v3h-3l-1-2H8l-1 2H4v-4a5 5 0 0 1 0-6Zm11 0h1M4 11H2']],
  ['preset:safe', ['Conto deposito', 'M3 4h18v15H3z m3 15v2m12-2v2m-5-9a2 2 0 1 0-4 0 2 2 0 0 0 4 0Zm3-3v6']],
  ['preset:chart', ['Investimenti', 'M3 4v16h18M6 15l4-4 4 2 6-7m-5 0h5v5']],
  ['preset:phone', ['Digitale', 'M7 3h10v18H7z m4 15h2']],
  ['preset:other', ['Altri conti', 'M4 5h16v14H4z m4-7h.01m4 0h.01m4 0h.01']]
]);
const validAccent = value => /^#[\da-f]{6}$/i.test(value ?? '');
const position = (saved, id, fallback) => Number.isInteger(saved?.[id]?.position) && saved[id].position > 0
  ? saved[id].position : fallback;

function element(tag, value = '', parent, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  parent?.append(node);
  return node;
}

function button(parent, title, action, className) {
  const node = element('button', title, parent, className);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

function panel(parent, title) {
  const result = element('section', '', parent, 'glass-panel panel');
  if (title) element('h2', title, result);
  return result;
}

function table(parent, headers, rows) {
  if (!rows.length) {
    element('p', 'Nessun dato da mostrare.', parent, 'muted');
    return;
  }
  const scroll = element('div', '', parent, 'table-scroll');
  const grid = element('table', '', scroll);
  grid.setAttribute('role', 'table');
  const head = element('tr', '', element('thead', '', grid));
  head.setAttribute('role', 'row');
  for (const header of headers) {
    const th = element('th', header, head);
    th.scope = 'col';
    th.setAttribute('role', 'columnheader');
  }
  const body = element('tbody', '', grid);
  for (const row of rows) {
    const tr = element('tr', '', body);
    tr.setAttribute('role', 'row');
    for (const [index, value] of row.entries()) {
      const td = element('td', typeof value === 'string' ? value : '', tr);
      td.setAttribute('role', 'cell');
      td.dataset.label = headers[index];
      if (typeof value === 'function') value(td);
    }
  }
}

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = element('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function field(parent, spec, value, book, editing) {
  const [name, title, type, optional] = spec;
  if (type === 'accountIcon') {
    const picker = element('fieldset', '', parent, 'account-icon-picker');
    element('legend', title, picker);
    const choices = element('div', '', picker, 'account-icon-options');
    const selected = typeof value === 'string' ? value : '';
    const icons = new Map(accountIcons);
    if (!icons.has(selected)) icons.set(selected, ['Icona esistente']);
    for (const [id, [caption, path]] of icons) {
      const option = element('label', '', choices, 'account-icon-choice');
      const radio = element('input', '', option);
      Object.assign(radio, { type: 'radio', name, value: id, checked: id === selected });
      const tile = element('span', '', option, 'account-icon-tile');
      if (path) drawAccountIcon(tile, path);
      else element('span', id, tile, 'account-icon-legacy');
      element('span', caption, tile);
    }
    return picker;
  }
  const label = element('label', title, parent);
  const options = typeof type === 'object' ? Object.entries(type) : typeof type === 'string' && type.startsWith('@')
    ? records(book, type.slice(1)).filter(row => row.id !== editing && (!row.archived || row.id === value)).map(row => [row.id, row.name]) : null;
  let input;
  if (options) {
    input = element('select', '', label);
    if (optional || !options.length) element('option', '—', input).value = '';
    for (const [id, text] of options) element('option', text, input).value = id;
    if (value !== undefined) input.value = value;
  } else {
    input = element('input', '', label);
    input.type = ({ money: 'text', integer: 'number', decimal: 'number' })[type] || type;
    if (type === 'money') input.inputMode = 'decimal';
    if (type === 'integer' || type === 'decimal') input.step = type === 'integer' ? '1' : '0.01';
    if (type === 'checkbox') {
      label.className = 'toggle';
      input.checked = Boolean(value);
    } else {
      input.value = value === undefined ? ({ date: optional ? '' : today(), color: '#56ad91' }[type] || '')
        : type === 'money' ? amountInput.format(value / 100) : value;
    }
  }
  input.name = name;
  input.required = !optional && type !== 'checkbox';
  if (input.type === 'text') input.maxLength = 180;
  return input;
}

function values(form, specs) {
  const raw = new FormData(form);
  return Object.fromEntries(specs.map(([name, , type, optional]) => {
    const value = raw.get(name);
    if (type === 'accountIcon') return [name, value ?? ''];
    if (type === 'checkbox') return [name, value === 'on'];
    if (type === 'money') return [name, value ? cents(value) : optional ? 0 : cents(value)];
    if (type === 'decimal' || type === 'integer') return [name, value ? Number(value) : 0];
    return [name, String(value ?? '').trim()];
  }));
}

function drawAccountIcon(parent, path) {
  const svg = document.createElementNS(svgNamespace, 'svg');
  for (const [name, value] of Object.entries({
    viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.65', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
  })) svg.setAttribute(name, value);
  const shape = document.createElementNS(svgNamespace, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  parent.append(svg);
}

function validate(row, book) {
  const fields = schemas[row.kind][1];
  for (const [key, title, type, optional] of fields) {
    const value = row[key];
    if (!optional && ['text', 'date'].includes(type) && !value) throw Error(title + ' obbligatorio.');
    if (typeof type === 'string' && type.startsWith('@') && (!optional || value)) {
      if (!records(book, type.slice(1)).some(ref => ref.id === value)) throw Error(title + ' non disponibile.');
    }
    if (type === 'money' && key !== 'initial' && (value < 0 || (!optional && value === 0))) {
      throw Error(title + ' deve essere positivo.');
    }
  }
  if (row.end && row.end < row.date) throw Error('La data finale precede quella iniziale.');
  if (row.kind === 'entry') {
    const account = book.records.find(ref => ref.id === row.account);
    if (row.date < account.date || row.date > today()) throw Error('Usa una data tra il saldo iniziale del conto e oggi.');
    if (row.type === 'transfer') {
      const target = records(book, 'account').find(ref => ref.id === row.target);
      if (!target || target.id === row.account || row.date < target.date) throw Error('Scegli un conto di destinazione diverso e attivo alla data del trasferimento.');
      row.category = '';
    } else row.target = '';
  }
  if (row.kind === 'account' && records(book, 'entry').some(entry =>
    (entry.account === row.id || entry.target === row.id) && entry.date < row.date)) {
    throw Error('La data del saldo iniziale non può superare la data di un movimento associato.');
  }
  if (row.kind === 'category' && row.parent) {
    const parent = records(book, 'category').find(category => category.id === row.parent);
    if (parent.parent || records(book, 'category').some(category => category.parent === row.id)) {
      throw Error('È previsto un solo livello di sottocategorie.');
    }
  }
  if (row.kind === 'schedule' && row.frequency === 'custom' && row.interval < 1) throw Error('Imposta un intervallo di almeno un giorno.');
  if (row.kind === 'schedule' && row.date < records(book, 'account').find(ref => ref.id === row.account).date) {
    throw Error('La ricorrenza non può iniziare prima del saldo iniziale del conto.');
  }
  if (row.kind === 'deadline') {
    if (row.deadlineType === 'recurring' && !row.frequency) throw Error('Scegli una frequenza.');
    if (row.deadlineType === 'recurring' && row.frequency === 'custom' &&
        (!Number.isInteger(row.interval) || row.interval < 1 || row.interval > 3650)) {
      throw Error('Imposta una frequenza personalizzata da 1 a 3.650 giorni.');
    }
    if (row.reminderAt && row.reminderAt.slice(0, 10) > row.date) throw Error('Il promemoria deve precedere o coincidere con la scadenza.');
    if (row.date < records(book, 'account').find(ref => ref.id === row.account).date) {
      throw Error('La scadenza precede il saldo iniziale del conto.');
    }
  }
  if (row.kind === 'asset' && (row.share <= 0 || row.share > 100)) throw Error('La quota di proprietà deve essere tra 0 e 100%.');
  if (row.kind === 'debt' && row.mode === 'advanced') amortize(row.principal, row.rate, row.months);
  if (row.kind === 'debtPayment' && row.capital > row.amount) throw Error('La quota capitale supera il pagamento.');
  if (row.kind === 'saving') {
    const goal = book.records.find(ref => ref.id === row.goal);
    const total = goalTotal(book, goal.id, row.id) + row.amount * (row.type === 'deposit' ? 1 : -1);
    const other = records(book, 'goal').filter(ref => ref.id !== goal.id && ref.account === goal.account)
      .reduce((sum, ref) => sum + goalTotal(book, ref.id), 0);
    if (total < 0 || (row.type === 'deposit' && total + other > (balances(book).get(goal.account) || 0))) {
      throw Error('Accantonamento incompatibile con la disponibilità del conto.');
    }
  }
}

function goalTotal(book, id, exclude) {
  return records(book, 'saving').filter(row => row.goal === id && row.id !== exclude && row.date <= today())
    .reduce((total, row) => total + row.amount * (row.type === 'deposit' ? 1 : -1), 0);
}

function debtTotal(book, row) {
  const paid = records(book, 'debtPayment').filter(payment => payment.debt === row.id && payment.date <= today())
    .reduce((total, payment) => total + payment.capital, 0);
  return Math.max(0, (row.balance || row.principal) - paid);
}

function assetValue(book, asset) {
  const newest = records(book, 'valuation').filter(row => row.asset === asset.id && row.date >= asset.date && row.date <= today())
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return Math.round((newest?.value ?? asset.value) * asset.share / 100);
}

function netWorth(book) {
  return [...balances(book).values()].reduce((sum, value) => sum + value, 0) +
    records(book, 'asset').reduce((sum, row) => sum + assetValue(book, row), 0) -
    records(book, 'debt').reduce((sum, row) => sum + debtTotal(book, row), 0);
}

function checkBook(book) {
  if (book?.version !== 1 || !Array.isArray(book.records) || !Array.isArray(book.trash) ||
      !Array.isArray(book.audit) || !book.preferences || typeof book.preferences !== 'object') {
    throw Error('Formato archivio non riconosciuto.');
  }
  const ids = new Set();
  for (const row of book.records) {
    if (!row || typeof row.id !== 'string' || ids.has(row.id) || !Object.hasOwn(schemas, row.kind)) {
      throw Error('L’archivio contiene record non validi.');
    }
    ids.add(row.id);
    for (const [key, , type] of schemas[row.kind][1]) {
      const value = row[key];
      if (value === undefined) continue;
      if (type === 'money' && !Number.isSafeInteger(value)) throw Error('L’archivio contiene importi non validi.');
      if (type === 'date' && value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw Error('L’archivio contiene date non valide.');
    }
  }
  if (book.trash.some(row => !row?.record?.id || typeof row.at !== 'number') ||
      book.audit.some(row => !row || typeof row.at !== 'number')) throw Error('Storico archivio non valido.');
  if (book.deadlineHistory !== undefined && !Array.isArray(book.deadlineHistory)) throw Error('Storico scadenze non valido.');
  return book;
}

export function mountWorkspace({ root, status, backend, uid, guardedKey, lock, exit, security, onClose }) {
  let book = newBook();
  let revision = 0;
  let closed = false;
  let ready = false;
  let pending = false;
  let privacy = true;
  let page = 'dashboard';
  let editing;
  let editingRevision = 0;
  let filter = { period: month(), text: '', account: '', category: '' };
  let dashboardPeriod = month();
  let dashboardCategory = null;
  let forecastMonths = 12;
  let scenarioId = '';
  let alertTimer;
  let stop = () => {};
  let backupBeforeRestore = false;
  let body;
  let toolbar;
  const alive = () => !closed && Boolean(guardedKey());
  const money = value => privacy ? '••••••' : format(value);
  const say = value => { if (!closed) status.textContent = value; };
  const lookup = id => book.records.find(row => row.id === id)?.name || '—';
  const sectionName = id => book.preferences.navigation?.sections?.[id]?.name || labels[id];

  onClose(() => {
    closed = true;
    stop();
    clearInterval(alertTimer);
    book = newBook();
    editing = null;
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.removeProperty('--transparency');
    document.documentElement.style.removeProperty('--app-color');
  });

  function applyPreferences() {
    const theme = book.preferences.theme;
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else document.documentElement.removeAttribute('data-theme');
    document.documentElement.style.setProperty('--transparency', Math.max(0, Math.min(1, Number(book.preferences.transparency ?? .5))));
    const accent = book.preferences.accent;
    document.documentElement.style.setProperty('--app-color', validAccent(accent) ? accent : defaultAccent);
  }

  async function accept(envelope) {
    if (!alive() || !envelope || envelope.revision <= revision) return;
    const value = checkBook(await decryptBook(guardedKey(), uid, envelope));
    if (!alive() || envelope.revision <= revision) return;
    book = value;
    revision = envelope.revision;
    backupBeforeRestore = false;
    applyPreferences();
    if (!editing) render();
    else say('Dati aggiornati da un altro dispositivo. Annulla la modifica e riaprila.');
  }

  async function save(change, message, action) {
    if (!alive() || pending || !ready) return;
    pending = true;
    say('Salvataggio in corso…');
    try {
      const expected = revision;
      const next = structuredClone(book);
      next.trash = next.trash.filter(row => row.at + trashDays > Date.now());
      change(next);
      if (action) next.audit = [{ at: Date.now(), action }, ...next.audit].slice(0, auditLimit);
      const envelope = await encryptBook(guardedKey(), uid, next);
      if (!alive()) return;
      await backend.saveBook(uid, envelope, expected);
      if (!alive()) return;
      if (revision <= expected + 1) {
        book = next;
        revision = expected + 1;
      }
      backupBeforeRestore = false;
      editing = null;
      applyPreferences();
      render();
      say(message);
    } catch (error) {
      if (alive()) say(error.message || 'Salvataggio non riuscito.');
    } finally {
      pending = false;
    }
  }

  function go(target) {
    page = target;
    editing = null;
    say('');
    render();
  }

  function downloadBackup(file, password) {
    return createBackup(book, password).then(envelope => {
      if (!alive()) return;
      download(file, JSON.stringify(envelope), 'application/json');
    });
  }

  function formIn(container, specs, record, submit, title) {
    const form = element('form', '', container, 'fields');
    for (const spec of specs) field(form, spec, record?.[spec[0]], book, record?.id);
    const actions = element('div', '', form, 'actions');
    const control = element('button', title, actions, 'primary');
    control.type = 'submit';
    form.addEventListener('submit', event => {
      event.preventDefault();
      try { submit(values(form, specs), form); } catch (error) { say(error.message); }
    });
    return actions;
  }

  function edit(kind, row) {
    page = kind === 'deadline' ? 'schedule' : kind;
    editing = { ...row, kind };
    editingRevision = revision;
    if (kind === 'asset') editing.share ??= 100;
    render();
    body.querySelector('input,select')?.focus();
  }

  function ledgerEditor(section, kind) {
    const source = editing;
    const actions = formIn(section, schemas[kind][1], source, data => {
      if (editingRevision !== revision) throw Error('I dati sono cambiati. Annulla la modifica e riaprila.');
      const row = { ...source, ...data, id: source.id || source.occurrenceId || crypto.randomUUID(), kind };
      if (kind === 'deadline' && row.deadlineType === 'single') {
        row.frequency = '';
        row.interval = 0;
        row.end = '';
      }
      validate(row, book);
      void save(next => {
        if (source.id) {
          const index = next.records.findIndex(ref => ref.id === source.id);
          if (index < 0) throw Error('Elemento rimosso da un altro dispositivo.');
          next.records[index] = row;
        } else {
          if (next.records.some(ref => ref.id === row.id)) throw Error('Ricorrenza già registrata.');
          next.records.push(row);
          if (source.occurrenceId) next.processed = [...new Set([...(next.processed || []), source.occurrenceId])];
        }
      }, 'Modifica salvata.', (source.id ? 'Aggiornamento' : 'Creazione') + ' · ' + labels[kind]);
    }, 'Salva');
    button(actions, 'Annulla', () => go(kind === 'deadline' ? 'schedule' : kind));
    if (kind === 'deadline') {
      const form = actions.closest('form');
      const type = form.elements.deadlineType;
      const frequency = form.elements.frequency;
      const refresh = () => {
        const recurring = type.value === 'recurring';
        for (const [control, visible] of [[frequency, recurring], [form.elements.end, recurring],
          [form.elements.interval, recurring && frequency.value === 'custom']]) {
          control.closest('label').hidden = !visible;
          control.disabled = !visible;
        }
      };
      type.addEventListener('change', refresh);
      frequency.addEventListener('change', refresh);
      refresh();
    }
  }

  function remove(row) {
    if (book.records.some(ref => schemas[ref.kind][1].some(([key, , type]) =>
      typeof type === 'string' && type.startsWith('@') && ref[key] === row.id))) {
      say('L’elemento è associato ad altri dati. Rimuovi prima i collegamenti.');
      return;
    }
    void save(next => {
      next.records = next.records.filter(ref => ref.id !== row.id);
      next.trash.unshift({ record: row, at: Date.now() });
      if (row.kind === 'entry' && row.id.includes('@')) {
        next.processed = [...new Set([...(next.processed || []), row.id])];
      }
    }, 'Elemento spostato nel cestino.', 'Eliminazione · ' + labels[row.kind]);
  }

  function rowActions(row) {
    return cell => {
      button(cell, 'Modifica', () => edit(row.kind, row));
      button(cell, 'Cestina', () => remove(row));
    };
  }

  function matching(entry, period = filter.period) {
    const fields = [entry.name, entry.note, lookup(entry.account), lookup(entry.category)];
    return (!period || entry.date.startsWith(period)) &&
      (!filter.account || entry.account === filter.account || entry.target === filter.account) &&
      (!filter.category || entry.category === filter.category ||
        book.records.find(row => row.id === entry.category)?.parent === filter.category) &&
      (!filter.text || fields.some(value => value?.toLowerCase().includes(filter.text.toLowerCase())));
  }

  function entryFilters(section) {
    const selection = [
      ['period', 'Mese', 'month', true], ['text', 'Cerca', 'text', true],
      ['account', 'Conto', '@account', true], ['category', 'Categoria', '@category', true]
    ];
    formIn(section, selection, filter, data => { filter = data; render(); }, 'Filtra');
  }

  function dashboards(section) {
    const list = [...balances(book)].filter(([id]) => !book.records.find(row => row.id === id)?.excluded);
    const balance = list.reduce((sum, [, value]) => sum + value, 0);
    const saved = records(book, 'goal').reduce((sum, row) => sum + goalTotal(book, row.id), 0);
    const date = dashboardPeriod;
    const flow = monthlyBalance(book, date);
    if (dashboardCategory !== null && !flow.spending.has(dashboardCategory)) dashboardCategory = null;
    const chooser = element('div', '', section, 'actions dashboard-tools');
    const monthPicker = element('div', '', chooser, 'month-picker');
    const setMonth = value => {
      dashboardPeriod = value;
      dashboardCategory = null;
      render();
    };
    const previous = button(monthPicker, '‹', () => {
      setMonth(addMonths(date + '-01', -1).slice(0, 7));
      root.querySelector('.month-previous')?.focus();
    }, 'month-previous');
    previous.setAttribute('aria-label', 'Mese precedente');
    const caption = element('strong', calendarMonth.format(new Date(date + '-01T00:00:00Z')), monthPicker, 'month-caption');
    caption.setAttribute('aria-live', 'polite');
    const next = button(monthPicker, '›', () => {
      setMonth(addMonths(date + '-01', 1).slice(0, 7));
      root.querySelector('.month-next')?.focus();
    }, 'month-next');
    next.setAttribute('aria-label', 'Mese successivo');
    const period = field(chooser, ['period', 'Vai al mese', 'month'], date, book);
    period.addEventListener('change', () => { if (period.validity.valid && period.value) setMonth(period.value); });
    button(chooser, '+ Nuovo movimento', () => edit('entry'), 'primary');
    const cards = element('div', '', section, 'metrics');
    const metricValues = [balance, balance - saved, flow.income, flow.expense, flow.net, saved, netWorth(book)];
    const metricSettings = book.preferences.metrics;
    const order = dashboardMetrics.map((title, index) => ({ title, index, value: metricValues[index] }))
      .sort((a, b) => position(metricSettings, a.index, a.index + 1) - position(metricSettings, b.index, b.index + 1));
    for (const { title, value, index } of order) {
      if ((book.preferences.hiddenMetrics || []).includes(title)) continue;
      const card = element('article', '', cards, 'glass-panel metric');
      element('span', metricSettings?.[index]?.name || title, card);
      element('strong', money(value), card);
    }
    deadlineAlerts(section);
    const grid = element('div', '', section, 'dashboard-grid');
    const trend = panel(grid, 'Entrate e uscite');
    charts(trend, date);
    const summary = panel(grid, 'Bilancio mensile');
    const movements = panel(section, '');
    movements.classList.add('dashboard-movements');
    monthlyChart(summary, flow, () => dashboardMovements(movements, flow.entries));
    dashboardMovements(movements, flow.entries);
    const backupAt = book.preferences.backupAt || 0;
    if (book.records.length && Date.now() - backupAt > 15 * 86400000) {
      button(element('div', '', section, 'actions dashboard-backup'), 'Crea un backup cifrato', () => go('backup'));
    }
  }

  function monthlyChart(section, flow, updateMovements) {
    if (privacy) {
      element('p', 'Mostra gli importi per visualizzare il bilancio mensile.', section, 'muted');
      return;
    }
    if (!flow.chartTotal) {
      element('p', flow.entries.length ? 'Nessuna entrata o uscita nel mese.' : 'Nessun movimento nel mese.', section, 'muted');
      return;
    }
    const categories = [...flow.spending].sort(([a], [b]) => a.localeCompare(b));
    const hues = [218, 29, 277, 335, 192, 48, 243, 4, 176, 304, 70];
    const slices = categories.map(([id, value], index) => ({
      id, value, label: id ? lookup(id) : 'Senza categoria',
      color: `hsl(${(hues[index % hues.length] + Math.floor(index / hues.length) * 13.7) % 360} 64% ${[45, 37, 55][Math.floor(index / hues.length) % 3]}%)`
    }));
    if (flow.net > 0) slices.push({ id: null, value: flow.net, label: 'Residuo', color: '#237753' });
    const layout = element('div', '', section, 'balance-layout');
    const ring = element('div', '', layout, 'balance-ring');
    const center = element('div', '', ring, 'balance-center' + (flow.net < 0 ? ' amount-expense' : ''));
    element('span', flow.net < 0 ? 'Disavanzo' : 'Residuo', center);
    element('strong', money(flow.net), center);
    element('span', flow.income ? percentage.format(flow.net / flow.income) : 'Percentuale non calcolabile', center);
    const svg = document.createElementNS(svgNamespace, 'svg');
    svg.setAttribute('viewBox', '0 0 220 220');
    svg.setAttribute('role', 'group');
    svg.setAttribute('aria-label', 'Distribuzione del bilancio mensile');
    ring.prepend(svg);
    const legend = element('ul', '', layout, 'balance-legend');
    const controls = [];
    function choose(id) {
      dashboardCategory = dashboardCategory === id ? null : id;
      for (const [control, key] of controls) control.setAttribute('aria-pressed', String(key === dashboardCategory));
      updateMovements();
    }
    let offset = 0;
    for (const { id, value, label, color } of slices) {
      const share = 100 * value / flow.chartTotal;
      const detail = `${label}: ${money(value)} (${percentage.format(share / 100)})`;
      const segment = document.createElementNS(svgNamespace, 'circle');
      for (const [key, val] of Object.entries({
        cx: '110', cy: '110', r: '88', pathLength: '100', fill: 'none', stroke: color,
        'stroke-width': '32', 'stroke-dasharray': `${share} ${100 - share}`,
        'stroke-dashoffset': String(-offset), transform: 'rotate(-90 110 110)'
      })) segment.setAttribute(key, val);
      offset += share;
      svg.append(segment);
      const li = element('li', '', legend);
      const line = id === null ? element('span', '', li, 'balance-legend-line')
        : button(li, '', () => choose(id), 'balance-legend-line');
      element('span', '', line, 'balance-swatch').style.backgroundColor = color;
      element('span', label, line);
      element('strong', money(value) + ' · ' + percentage.format(share / 100), line);
      if (id === null) {
        segment.setAttribute('aria-hidden', 'true');
        continue;
      }
      segment.setAttribute('role', 'button');
      segment.setAttribute('tabindex', '0');
      segment.setAttribute('aria-label', detail);
      segment.setAttribute('aria-pressed', String(id === dashboardCategory));
      line.setAttribute('aria-pressed', String(id === dashboardCategory));
      controls.push([segment, id], [line, id]);
      segment.addEventListener('click', () => choose(id));
      segment.addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        choose(id);
      });
    }
    element('p', flow.net < 0
      ? 'Le fette mostrano la ripartizione delle uscite. Il centro indica il disavanzo.'
      : 'Seleziona una categoria per consultarne le spese qui sotto.', section, 'muted');
    if (!flow.income) element('p', 'Nessuna entrata nel mese.', section, 'muted');
  }

  function dashboardMovements(section, entries) {
    section.replaceChildren();
    const heading = element('div', '', section, 'panel-heading');
    element('h2', 'Movimenti del mese', heading);
    button(heading, 'Vedi tutti', () => {
      filter = { period: dashboardPeriod, text: '', account: '', category: '' };
      go('entry');
    });
    if (dashboardCategory !== null) {
      const selected = element('div', '', section, 'actions');
      element('strong', dashboardCategory ? lookup(dashboardCategory) : 'Senza categoria', selected);
      button(selected, 'Mostra tutti i movimenti', () => { dashboardCategory = null; render(); });
    }
    const visible = entries.filter(row => dashboardCategory === null ||
      (row.type === 'expense' && (row.category || '') === dashboardCategory));
    table(section, ['Descrizione', 'Data', 'Categoria', 'Conto', 'Importo'], visible.map(row => [
      cell => {
        const label = element('span', '', cell, 'account-name');
        const icon = book.records.find(ref => ref.id === row.category)?.icon;
        if (icon) element('span', icon, label, 'account-icon-legacy').setAttribute('aria-hidden', 'true');
        else drawAccountIcon(label, 'M3 5h8l10 10-6 6L5 11 3 5Zm4 3h.01');
        element('span', row.name || names[row.type], label);
      },
      calendarDay.format(new Date(row.date + 'T00:00:00Z')),
      row.category ? lookup(row.category) : '—',
      lookup(row.account) + (row.target ? ' → ' + lookup(row.target) : ''),
      cell => element('strong', privacy ? money(row.amount) : (row.type === 'income' ? '+' : row.type === 'expense' ? '−' : '') + money(row.amount),
        cell, privacy ? '' : 'amount-' + row.type)
    ]));
  }

  function charts(section, date) {
    const months = Array.from({ length: 6 }, (_, index) => addMonths(date + '-01', index - 5).slice(0, 7));
    if (privacy) {
      element('p', 'Mostra gli importi per visualizzare il grafico.', section, 'muted');
      return;
    }
    const series = months.map(period => totals(book, period + '-01', period + '-31'));
    const max = Math.max(1, ...series.flatMap(row => [row.income, row.expense]));
    const grid = element('div', '', section, 'chart');
    for (const [index, row] of series.entries()) {
      const col = element('div', '', grid, 'chart-column');
      const bars = element('div', '', col, 'bars');
      for (const [kind, value] of [['income', row.income], ['expense', row.expense]]) {
        const bar = element('span', '', bars, kind);
        bar.style.setProperty('--bar', (value / max * 100) + '%');
        bar.title = names[kind] + ' ' + format(value);
      }
      element('span', months[index].slice(5), col);
    }
    element('p', 'Entrate in giada · Uscite in terracotta', section, 'muted');
  }

  function budgetTable(section) {
    const lines = records(book, 'budget').map(row => {
      const current = today();
      const step = { monthly: 1, quarterly: 3, yearly: 12 }[row.period];
      let index = 0;
      for (; index < 1200 && addMonths(row.date, (index + 1) * step) <= current; index++);
      const start = addMonths(row.date, index * step);
      const end = addMonths(row.date, (index + 1) * step);
      const match = entry => entry.category === row.category ||
        book.records.find(ref => ref.id === entry.category)?.parent === row.category;
      const used = totals(book, start, end, entry => entry.date < end && match(entry)).expense;
      const available = row.amount + (row.mode === 'cumulative'
        ? index * row.amount - totals(book, row.date, start, entry => entry.date < start && match(entry)).expense : 0);
      const percent = available > 0 ? Math.round(100 * used / available) : used ? 100 : 0;
      const indicator = percent >= 100 ? ' · Superato o esaurito' : percent >= 80 ? ' · Soglia 80%' : '';
      return [row.name, money(available), money(used), money(available - used), privacy ? '—' : percent + '%' + indicator, rowActions(row)];
    });
    table(section, ['Budget', 'Disponibile', 'Usato', 'Residuo', 'Utilizzo', 'Azioni'], lines);
  }

  function schedules(section) {
    const due = scheduleEntries(book, today()).sort((a, b) => a.date.localeCompare(b.date));
    if (!due.length) return;
    const box = panel(section, 'Da registrare');
    table(box, ['Voce', 'Data prevista', 'Importo', 'Azione'], due.map(row => [
      row.name, row.date, money(row.amount), cell => button(cell, 'Conferma', () => {
        const { id, ...entry } = row;
        edit('entry', { ...entry, occurrenceId: id });
      })
    ]));
  }

  function deadlineAlerts(section) {
    const box = panel(section, '');
    box.classList.add('deadline-alerts');
    function refresh() {
      if (!alive()) return;
      box.replaceChildren();
      const heading = element('div', '', box, 'panel-heading');
      element('h2', 'Avvisi scadenze', heading);
      button(heading, 'Apri scadenze', () => go('schedule'));
      const current = today();
      const clock = new Date();
      const now = current + 'T' + String(clock.getHours()).padStart(2, '0') + ':' + String(clock.getMinutes()).padStart(2, '0');
      const legacy = scheduleEntries(book, addMonths(current, 2)).map(row => ({ ...row, due: row.date }));
      const alerts = [...pendingDeadlines(book), ...legacy].filter(row =>
        row.due <= current || reminderAt(row, book.preferences.reminders) <= now).sort((a, b) => a.due.localeCompare(b.due));
      if (!alerts.length) {
        element('p', 'Nessuna scadenza da segnalare.', box, 'muted');
        return;
      }
      table(box, ['Scadenza', 'Data', 'Stato', 'Importo'], alerts.map(row =>
        [row.name, row.due, row.due < current ? 'Scaduta' : row.due === current ? 'Oggi' : 'Imminente', money(row.amount)]));
    }
    box.classList.add('glass-panel');
    refresh();
    alertTimer = setInterval(refresh, 60_000);
  }

  function deadlineEditor(section) {
    const { task, deadline } = editing;
    const selectedRevision = editingRevision;
    const pay = task === 'pay';
    const specs = pay ? [
      ['account', 'Conto di pagamento', '@account'],
      ['category', 'Categoria e sottocategoria', '@category'],
      ['date', 'Data effettiva del pagamento', 'date']
    ] : [['date', 'Nuova data di scadenza', 'date']];
    element('h3', pay ? 'Conferma pagamento' : 'Posticipa scadenza', section);
    element('p', deadline.name + ' · ' + money(deadline.amount) + ' · Scadenza ' + deadline.due, section);
    const actions = formIn(section, specs, { ...deadline, date: pay ? today() : deadline.due }, data => {
      if (selectedRevision !== revision) throw Error('I dati sono cambiati. Riapri la scadenza.');
      void save(next => {
        if (pay) payDeadline(next, deadline.paymentId, data);
        else postponeDeadline(next, deadline.paymentId, data.date);
      }, pay ? 'Pagamento registrato.' : 'Scadenza posticipata.', pay ? 'Pagamento scadenza' : 'Posticipo scadenza');
    }, pay ? 'Registra pagamento' : 'Salva nuova data');
    actions.closest('form').elements.date[pay ? 'max' : 'min'] = pay ? today() : deadline.due;
    button(actions, 'Annulla', () => go('schedule'));
  }

  function calendarActions(parent, row) {
    const time = reminderAt(row, book.preferences.reminders);
    const add = element('a', 'Aggiungi al calendario Google', parent, 'pill');
    add.href = googleCalendarLink(time);
    add.target = '_blank';
    add.rel = 'noopener noreferrer';
    button(parent, 'Scarica ICS', async () => {
      try {
        const content = await calendarFile(row.paymentId, time);
        if (alive()) download('Finance-Room-promemoria.ics', content, 'text/calendar;charset=utf-8');
      } catch {
        say('Esportazione del promemoria non riuscita.');
      }
    });
  }

  function deadlines(section) {
    if (editing?.task) return deadlineEditor(section);
    if (editing) return ledgerEditor(section, editing.kind);
    button(section, '+ Nuova scadenza', () => edit('deadline'), 'primary');
    const pending = panel(section, 'Pagamenti da effettuare');
    const active = pendingDeadlines(book);
    table(pending, ['Descrizione', 'Scadenza', 'Conto e categoria', 'Importo', 'Promemoria', 'Azioni'],
      active.map(row => [
        row.name, row.due, lookup(row.account) + ' · ' + lookup(row.category), money(row.amount),
        reminderAt(row, book.preferences.reminders).replace('T', ' '),
        cell => {
          const perform = task => { editing = { task, deadline: row }; editingRevision = revision; render(); };
          button(cell, 'Fatto', () => perform('pay'), 'primary');
          button(cell, 'Posticipa', () => perform('postpone'));
          button(cell, 'Modifica', () => edit('deadline', book.records.find(ref => ref.id === row.id)));
          button(cell, 'Elimina', () => remove(row));
          calendarActions(cell, row);
        }
      ]));
    if (active.length) element('p', 'Calendario esterno in modalità manuale. Dopo modifica, posticipo, pagamento o eliminazione, aggiorna o rimuovi l’evento già aggiunto nel tuo calendario.', pending, 'muted');
    const history = panel(section, 'Scadenze completate');
    table(history, ['Descrizione', 'Scadenza', 'Pagamento', 'Conto e categoria', 'Importo'],
      [...(book.deadlineHistory || [])].reverse().sort((a, b) => b.date.localeCompare(a.date)).map(row =>
        [row.name, row.due, row.date, lookup(row.account) + ' · ' + lookup(row.category), money(row.amount)]));
    if (records(book, 'schedule').length) {
      const legacy = panel(section, 'Ricorrenze già registrate');
      listView(legacy, 'schedule');
    }
  }

  function listView(section, kind) {
    if (kind === 'entry') entryFilters(section);
    if (kind === 'schedule') schedules(section);
    if (kind === 'budget') return budgetTable(section);
    if (kind === 'asset') {
      const history = panel(section, 'Storico patrimoniale mensile');
      element('p', 'Patrimonio netto attuale ' + money(netWorth(book)), history);
      table(history, ['Mese', 'Patrimonio netto'], Object.entries(book.snapshots || {}).sort().reverse()
        .map(([period, value]) => [period, money(value)]));
      button(history, 'Aggiorna fotografia del mese', () => save(next => {
        next.snapshots = { ...next.snapshots, [month()]: netWorth(next) };
      }, 'Fotografia salvata.', 'Fotografia patrimoniale'));
    }
    if (kind === 'account') {
      const current = balances(book);
      table(section, ['Conto', 'Tipologia', 'Saldo', 'Stato', 'Azioni'], records(book, kind).map(row => [
        cell => {
          const label = element('span', '', cell, 'account-name');
          const icon = accountIcons.get(row.icon);
          if (row.icon && icon) drawAccountIcon(label, icon[1]);
          else if (row.icon) element('span', row.icon, label, 'account-icon-legacy');
          element('span', row.name, label);
        }, schemas.account[1][1][2][row.type], money(current.get(row.id)), row.archived ? 'Archiviato' : 'Attivo',
        cell => {
          rowActions(row)(cell);
          button(cell, 'Storico', () => { filter = { period: '', text: '', account: row.id, category: '' }; go('entry'); });
        }
      ]));
      return;
    }
    if (kind === 'entry') {
      table(section, ['Data', 'Movimento', 'Conto', 'Categoria', 'Importo', 'Azioni'], records(book, kind)
        .filter(row => matching(row)).sort((a, b) => b.date.localeCompare(a.date)).map(row => [
          row.date, [names[row.type], row.name].filter(Boolean).join(' · '),
          lookup(row.account) + (row.target ? ' → ' + lookup(row.target) : ''), lookup(row.category), money(row.amount), rowActions(row)
        ]));
      return;
    }
    const list = records(book, kind);
    const summaries = {
      category: row => lookup(row.parent),
      schedule: row => row.date + ' · ' + (row.archived ? 'Sospesa' : row.mode === 'automatic' ? 'Automatica' : 'Manuale'),
      goal: row => money(goalTotal(book, row.id)) + ' / ' + money(row.targetAmount),
      saving: row => lookup(row.goal) + ' · ' + row.date + ' · ' + money(row.amount),
      debt: row => money(debtTotal(book, row)) + ' · Residuo',
      debtPayment: row => lookup(row.debt) + ' · ' + row.date + ' · ' + money(row.amount),
      asset: row => row.type + ' · ' + money(assetValue(book, row)),
      valuation: row => lookup(row.asset) + ' · ' + row.date + ' · ' + money(row.value),
      forecast: row => row.date + ' · ' + money(row.amount),
      scenario: row => row.date + ' → ' + row.end
    };
    table(section, ['Voce', 'Dettagli', 'Azioni'], list.map(row => [
      row.name || row.note || ({ saving: 'Accantonamento', debtPayment: 'Pagamento', valuation: 'Valutazione' }[kind]),
      summaries[kind](row), cell => {
        rowActions(row)(cell);
        if (kind === 'scenario') button(cell, 'Confronta', () => { scenarioId = row.id; go('planning'); });
        if (kind === 'debt' && row.mode === 'advanced') button(cell, 'Piano', () => {
          go('calculator');
          calculator(body.querySelector('.panel'), row);
        });
      }
    ]));
  }

  function calculator(section, initial = {}) {
    section.replaceChildren();
    element('h2', sectionName('calculator'), section);
    const result = element('div', '', section);
    const specs = [['principal', 'Capitale', 'money'], ['rate', 'TAN (%)', 'decimal'], ['months', 'Durata (mesi)', 'integer']];
    formIn(section, specs, initial, data => {
      result.replaceChildren();
      const plan = amortize(data.principal, data.rate, data.months);
      const interest = plan.reduce((sum, row) => sum + row.interest, 0);
      element('h3', 'Rata indicativa ' + money(plan[0].payment), result);
      element('p', 'Interessi ' + money(interest) + ' · Totale ' + money(data.principal + interest), result);
      table(result, ['Rata', 'Importo', 'Capitale', 'Interessi', 'Residuo'], plan.map(row => [
        String(row.number), money(row.payment), money(row.capital), money(row.interest), money(row.balance)
      ]));
      button(result, 'Usa nella pianificazione', () => {
        const date = addMonths(today(), 1);
        edit('scenario', { name: 'Finanziamento simulato', date, end: addMonths(date, data.months - 1), payment: plan[0].payment });
      });
    }, 'Calcola');
    element('p', 'Stima a tasso fisso e rate mensili, con arrotondamento ai centesimi. Eventuali spese contrattuali sono escluse.', section, 'muted');
    section.append(result);
  }

  function planning(section) {
    const specs = [['horizon', 'Orizzonte', { 3: '3 mesi', 6: '6 mesi', 12: '12 mesi', 24: '24 mesi', 60: '60 mesi' }],
      ['scenario', 'Scenario da confrontare', '@scenario', true]];
    formIn(section, specs, { horizon: forecastMonths, scenario: scenarioId }, data => {
      forecastMonths = Number(data.horizon);
      scenarioId = data.scenario;
      render();
    }, 'Aggiorna proiezione');
    const scenario = book.records.find(row => row.id === scenarioId);
    let base = [...balances(book)].reduce((sum, [id, value]) => sum +
      (book.records.find(row => row.id === id)?.excluded ? 0 : value), 0) -
      records(book, 'goal').reduce((sum, goal) => sum + goalTotal(book, goal.id), 0);
    let simulated = base;
    const last = addMonths(today().slice(0, 7) + '-01', forecastMonths - 1).slice(0, 7) + '-31';
    const events = scheduleEntries(book, last).concat(records(book, 'forecast'),
      pendingDeadlines(book).map(row => ({ ...row, type: 'expense', date: row.due })));
    table(section, ['Mese', 'Entrate previste', 'Uscite previste', 'Disponibilità', 'Scenario', 'Differenza'],
      Array.from({ length: forecastMonths }, (_, index) => {
        const date = addMonths(today().slice(0, 7) + '-01', index).slice(0, 7);
        const eventsThisMonth = events.filter(row => row.date > today() && row.date.startsWith(date));
        const income = eventsThisMonth.filter(row => row.type === 'income').reduce((sum, row) => sum + row.amount, 0);
        const expense = eventsThisMonth.filter(row => row.type === 'expense').reduce((sum, row) => sum + row.amount, 0);
        const active = scenario && date >= scenario.date.slice(0, 7) && date <= scenario.end.slice(0, 7);
        base += income - expense;
        simulated += income - expense + (active ? scenario.income - scenario.expense - scenario.payment -
          (date === scenario.date.slice(0, 7) ? scenario.purchase : 0) : 0);
        return [date, money(income), money(expense), money(base) + (!privacy && base < 0 ? ' · Disponibilità insufficiente' : ''),
          scenario ? money(simulated) : '—', scenario ? money(simulated - base) : '—'];
      }));
    element('p', 'La proiezione usa movimenti previsti e ricorrenze. Registra le rate come ricorrenze per includerle una sola volta.', section, 'muted');
  }

  function reports(section) {
    entryFilters(section);
    const rows = records(book, 'entry').filter(row => matching(row));
    const report = totals(book, '0000-00-00', '9999-12-31', row => matching(row));
    const summary = [['Periodo selezionato', money(report.income), money(report.expense), money(report.net)]];
    if (filter.period) {
      const previous = addMonths(filter.period + '-01', -1).slice(0, 7);
      const prev = totals(book, previous + '-01', previous + '-31', entry => matching(entry, previous));
      summary.push(['Mese precedente', money(prev.income), money(prev.expense), money(prev.net)]);
    }
    table(section, ['Periodo', 'Entrate', 'Uscite', 'Avanzo'], summary);
    const grouped = new Map();
    for (const row of rows) {
      if (row.type !== 'expense') continue;
      const key = row.category + '/' + (row.expenseClass || '');
      grouped.set(key, (grouped.get(key) || 0) + row.amount);
    }
    table(section, ['Categoria', 'Tipo spesa', 'Totale'], [...grouped].map(([key, value]) => {
      const [category, type] = key.split('/');
      return [lookup(category), ({ fixed: 'Fissa', variable: 'Variabile', extraordinary: 'Straordinaria' })[type] || '—', money(value)];
    }));
    charts(section, filter.period || month());
    const actions = element('div', '', section, 'actions');
    if (privacy) {
      element('p', 'Mostra gli importi per esportare dati leggibili.', actions, 'muted');
      return;
    }
    const data = [['Data', 'Tipo', 'Descrizione', 'Conto', 'Destinazione', 'Categoria', 'Importo EUR'],
      ...rows.map(row => [row.date, names[row.type], row.name, lookup(row.account), lookup(row.target),
        lookup(row.category), (row.amount / 100).toFixed(2).replace('.', ',')])];
    const csv = value => '"' + (/^[=+\-@\t\r\n]/.test(String(value ?? '')) ? "'" : '') + String(value ?? '').replaceAll('"', '""') + '"';
    button(actions, 'Esporta CSV', () => download('finance-room.csv', '\uFEFF' + data.map(row => row.map(csv).join(';')).join('\r\n'), 'text/csv'));
    const xml = value => String(value ?? '').replace(/[<>&]/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[char]);
    button(actions, 'Esporta per Excel', () => download('finance-room.xml',
      '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Movimenti"><Table>' +
      data.map(row => '<Row>' + row.map(value => '<Cell><Data ss:Type="String">' + xml(value) + '</Data></Cell>').join('') + '</Row>').join('') +
      '</Table></Worksheet></Workbook>', 'application/xml'));
    button(actions, 'Stampa o salva PDF', () => window.print());
  }

  function settings(section) {
    const prefs = book.preferences;
    const form = element('form', '', section, 'customization');
    const appearance = element('fieldset', '', form, 'fields');
    element('legend', 'Aspetto', appearance);
    field(appearance, ['appName', 'Nome visualizzato', 'text'], prefs.appName || 'Finance Room', book).maxLength = 48;
    field(appearance, ['accent', 'Colore principale', 'color'], prefs.accent || defaultAccent, book);
    field(appearance, ['theme', 'Tema', { system: 'Sistema', light: 'Chiaro', dark: 'Scuro' }], prefs.theme || 'system', book);
    const transparency = field(appearance, ['transparency', 'Trasparenza (0–1)', 'decimal'], prefs.transparency ?? .5, book);
    transparency.min = '0';
    transparency.max = '1';
    const reminders = element('fieldset', '', form, 'fields');
    element('legend', 'Promemoria e calendario', reminders);
    const days = field(reminders, ['reminderDays', 'Anticipo predefinito in giorni', 'integer'], prefs.reminders?.days ?? 3, book);
    days.min = '0';
    days.max = '365';
    field(reminders, ['reminderTime', 'Orario predefinito', 'time'], prefs.reminders?.time || '09:00', book);
    element('p', 'Calendario esterno: modalità manuale. Da ogni scadenza puoi scaricare il file ICS o aprire l’evento precompilato in Google Calendar.', reminders);

    function options(container, id, original, saved, defaultPosition, visible, canHide = true) {
      const row = element('div', '', container, 'customization-row');
      element('strong', original, row);
      field(row, [id + '-name', 'Etichetta', 'text'], saved?.name || original, book).maxLength = 48;
      const order = field(row, [id + '-order', 'Posizione', 'integer'], defaultPosition, book);
      order.min = '1';
      order.max = '99';
      if (canHide) field(row, [id + '-visible', 'Mostra', 'checkbox'], visible, book);
    }

    const navigation = element('details', '', form, 'customization-group');
    element('summary', 'Menu e nomi delle sezioni', navigation);
    element('p', 'I numeri più bassi vengono mostrati prima. Puoi nascondere singole voci o interi gruppi.', navigation, 'muted');
    for (const [index, [title, keys]] of viewGroups.entries()) {
      const group = keys[0];
      const prefsGroup = prefs.navigation?.groups?.[group];
      options(navigation, 'group-' + group, title, prefsGroup, position(prefs.navigation?.groups, group, index + 1),
        !prefsGroup?.hidden, group !== 'dashboard');
      for (const [index, id] of keys.entries()) {
        if (group === 'dashboard') continue;
        const prefsSection = prefs.navigation?.sections?.[id];
        options(navigation, 'section-' + id, labels[id], prefsSection,
          position(prefs.navigation?.sections, id, index + 1), !prefsSection?.hidden);
      }
    }

    const metrics = element('details', '', form, 'customization-group');
    element('summary', 'Riquadri della dashboard', metrics);
    for (const [index, title] of dashboardMetrics.entries()) {
      options(metrics, 'metric-' + index, title, prefs.metrics?.[index], position(prefs.metrics, index, index + 1),
        !(prefs.hiddenMetrics || []).includes(title));
    }

    for (const control of form.querySelectorAll('input,select')) control.addEventListener('invalid', () => {
      const group = control.closest('details');
      if (group) group.open = true;
    });
    const actions = element('div', '', form, 'actions');
    element('button', 'Salva personalizzazione', actions, 'primary').type = 'submit';
    button(actions, 'Ripristina impostazioni predefinite', () => {
      void save(next => {
        for (const key of ['appName', 'accent', 'theme', 'transparency', 'navigation', 'metrics', 'hiddenMetrics']) {
          delete next.preferences[key];
        }
      }, 'Impostazioni predefinite ripristinate.');
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const data = new FormData(form);
      const text = key => String(data.get(key) || '').trim().slice(0, 48);
      function read(id) {
        return { name: text(id + '-name'), position: Number(data.get(id + '-order')),
          hidden: data.get(id + '-visible') !== 'on' };
      }
      const groups = {};
      const sections = {};
      for (const [, keys] of viewGroups) {
        groups[keys[0]] = read('group-' + keys[0]);
        for (const id of keys) {
          if (id !== 'dashboard') sections[id] = read('section-' + id);
        }
      }
      groups.dashboard.hidden = false;
      const metricOptions = dashboardMetrics.map((_, index) => read('metric-' + index));
      const accent = text('accent');
      void save(next => Object.assign(next.preferences, {
        appName: text('appName') || 'Finance Room',
        accent: validAccent(accent) ? accent : defaultAccent,
        theme: text('theme'), transparency: Number(data.get('transparency')),
        reminders: { days: Number(data.get('reminderDays')), time: text('reminderTime') },
        navigation: { groups, sections }, metrics: metricOptions,
        hiddenMetrics: dashboardMetrics.filter((_, index) => metricOptions[index].hidden)
      }), 'Personalizzazione salvata.');
    });
    element('p', 'Finance Room · IDE-011 · 0.6.0', section, 'muted');
  }

  function backup(section) {
    element('p', 'Scegli una password per il file cifrato. Ti servirà per ripristinarlo, anche in un altro progetto.', section);
    const specs = [['password', 'Password del backup (almeno 14 caratteri)', 'password'],
      ['confirm', 'Ripeti la password del backup', 'password']];
    formIn(section, specs, null, async (data, form) => {
      if (data.password.length < 14 || data.password !== data.confirm) { say('Le password devono coincidere e contenere almeno 14 caratteri.'); return; }
      form.reset();
      try {
        await downloadBackup('FinanceRoom-' + today() + '.json', data.password);
        if (!alive()) return;
        await save(next => { next.preferences.backupAt = Date.now(); }, 'Backup cifrato scaricato.');
        backupBeforeRestore = true;
      } catch { say('Creazione del backup non riuscita.'); }
    }, 'Scarica backup cifrato');
    const restore = element('form', '', section, 'fields');
    const upload = field(restore, ['file', 'File da ripristinare', 'file'], '', book);
    upload.accept = 'application/json,.json';
    const password = field(restore, ['password', 'Password del file', 'password'], '', book);
    const confirm = field(restore, ['confirm', 'Confermo la sostituzione dei dati', 'checkbox'], false, book);
    const submit = element('button', 'Ripristina', restore, 'primary');
    submit.type = 'submit';
    restore.addEventListener('submit', async event => {
      event.preventDefault();
      if (!backupBeforeRestore) { say('Scarica prima un backup cifrato dei dati correnti.'); return; }
      if (!confirm.checked || !upload.files[0] || upload.files[0].size > 1_000_000) {
        say('Seleziona un file valido e conferma la sostituzione.'); return;
      }
      try {
        const replacement = checkBook(await readBackup(JSON.parse(await upload.files[0].text()), password.value));
        password.value = '';
        if (!alive()) return;
        await save(next => Object.assign(next, { processed: [], deadlineHistory: [], ...replacement }), 'Archivio ripristinato.', 'Ripristino backup');
      } catch { password.value = ''; say('Backup non valido o password errata.'); }
    });
  }

  function trash(section) {
    table(section, ['Elemento', 'Sezione', 'Eliminato', 'Azione'], book.trash.filter(row => row.at + trashDays > Date.now()).map(row => [
      row.record.name || 'Elemento', labels[row.record.kind], new Date(row.at).toLocaleDateString('it-IT'),
      cell => button(cell, 'Ripristina', () => {
        try {
          if (row.record.occurrenceId && book.records.some(record => record.occurrenceId === row.record.occurrenceId)) throw Error('Ricorrenza già registrata.');
          validate({ ...row.record }, book);
          void save(next => {
            next.records.push(row.record);
            next.trash = next.trash.filter(ref => ref.record.id !== row.record.id);
          }, 'Elemento ripristinato.', 'Ripristino · ' + labels[row.record.kind]);
        } catch (error) { say(error.message); }
      })
    ]));
  }

  function render() {
    if (!alive() || !ready) return;
    clearInterval(alertTimer);
    root.replaceChildren();
    toolbar = element('header', '', root, 'glass-panel topbar');
    const top = element('div', '', toolbar, 'topline');
    element('h1', book.preferences.appName || 'Finance Room', top);
    const controls = element('div', '', top, 'actions toolbar-actions');
    const link = element('a', 'ControlRoom', controls, 'pill');
    link.href = parentLink;
    const visibility = button(controls, privacy ? 'Mostra importi' : 'Nascondi importi', () => {
      privacy = !privacy;
      render();
      root.querySelector('.visibility-toggle')?.focus();
    }, 'visibility-toggle');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    const shape = document.createElementNS(svg.namespaceURI, 'path');
    shape.setAttribute('d', 'M2 12s3.7-6 10-6 10 6 10 6-3.7 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z' +
      (privacy ? '' : ' M3 3l18 18'));
    svg.append(shape);
    visibility.prepend(svg);
    button(controls, 'Personalizza', () => go('settings'));
    button(controls, 'Blocca', lock);
    button(controls, 'Esci', exit);
    const nav = element('nav', '', toolbar, 'nav');
    nav.setAttribute('aria-label', 'Sezioni');
    const groups = book.preferences.navigation?.groups;
    const sections = book.preferences.navigation?.sections;
    const menuGroups = viewGroups.map(([title, keys], index) => ({ title, keys, id: keys[0], index }))
      .sort((a, b) => position(groups, a.id, a.index + 1) - position(groups, b.id, b.index + 1));
    for (const { title, keys, id } of menuGroups) {
      if (groups?.[id]?.hidden && id !== 'dashboard') continue;
      const visible = keys.filter(key => !sections?.[key]?.hidden)
        .sort((a, b) => position(sections, a, keys.indexOf(a) + 1) - position(sections, b, keys.indexOf(b) + 1));
      if (!visible.length && id !== 'dashboard') continue;
      const label = groups?.[id]?.name || title;
      if (keys.length === 1) {
        const node = button(nav, label, () => go(id));
        if (page === id) node.classList.add('primary');
      } else {
        const group = element('details', '', nav);
        const heading = element('summary', label, group, keys.includes(page) ? 'primary' : undefined);
        if (keys.includes(page)) heading.setAttribute('aria-current', 'true');
        const menu = element('div', '', group, 'glass-panel menu');
        for (const key of visible) button(menu, sectionName(key), key === 'security' ? security : () => go(key));
      }
    }
    body = element('div', '', root, 'workspace-content');
    const section = panel(body, page === 'calculator' ? '' : page === 'dashboard'
      ? groups?.dashboard?.name || labels.dashboard : sectionName(page));
    if (page === 'schedule') return deadlines(section);
    if (Object.hasOwn(schemas, page)) {
      if (editing) ledgerEditor(section, page);
      else {
        button(section, '+ Aggiungi', () => edit(page), 'primary');
        listView(section, page);
      }
      return;
    }
    ({ dashboard: dashboards, calculator, planning, reports, settings, backup, trash,
      audit: box => table(box, ['Data', 'Operazione'], book.audit.map(row => [new Date(row.at).toLocaleString('it-IT'), row.action]))
    })[page](section);
  }

  root.replaceChildren();
  element('p', 'Apertura dell’archivio finanziario…', root);
  void (async () => {
    try {
      const value = await backend.book(uid);
      if (!alive()) return;
      ready = true;
      if (value) await accept(value);
      if (!alive()) return;
      render();
      stop = backend.watchBook(uid, snapshot => {
        void accept(snapshot).catch(() => say('Aggiornamento ricevuto non leggibile.'));
      }, () => say('Sincronizzazione in tempo reale interrotta.'));
      const due = scheduleEntries(book, today(), true);
      const needsSnapshot = book.records.length > 0 && !Object.hasOwn(book.snapshots || {}, month());
      if (due.length || needsSnapshot) {
        await save(next => {
          next.records.push(...due);
          next.processed = [...new Set([...(next.processed || []), ...due.map(row => row.id)])];
          if (needsSnapshot) next.snapshots = { ...next.snapshots, [month()]: netWorth(next) };
        }, due.length ? 'Ricorrenze automatiche registrate.' : 'Fotografia patrimoniale salvata.',
        due.length ? 'Registrazione ricorrenze' : 'Fotografia patrimoniale');
      }
    } catch {
      if (!alive()) return;
      root.replaceChildren();
      element('p', 'Apertura dei dati finanziari non riuscita.', root);
      button(root, 'Esci', exit);
    }
  })();
}
