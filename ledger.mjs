export const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const month = () => today().slice(0, 7);
export const newBook = () => ({ version: 1, records: [], trash: [], audit: [], preferences: {} });

export function cents(value) {
  const input = String(value).trim();
  const grouped = /^-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(input);
  const normalized = grouped ? input.replaceAll('.', '') : input;
  const match = normalized.match(/^(-?)(\d{1,9})(?:[,.](\d{1,2}))?$/);
  if (!match) throw Error('Inserisci un importo come 9.500, 15.50 o 200.');
  return (match[1] ? -1 : 1) * (Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0')));
}

export function records(book, kind) {
  return book.records.filter(record => record.kind === kind);
}

export function balances(book) {
  const result = new Map(records(book, 'account').map(account => [account.id, account.initial]));
  const apply = (id, value) => {
    if (result.has(id)) result.set(id, result.get(id) + value);
  };
  for (const entry of records(book, 'entry')) {
    if (entry.date > today()) continue;
    const account = book.records.find(row => row.id === entry.account);
    if (!account || entry.date < account.date) continue;
    apply(entry.account, entry.type === 'income' ? entry.amount : -entry.amount);
    if (entry.type === 'transfer') apply(entry.target, entry.amount);
  }
  return result;
}

export function totals(book, start, end, predicate = () => true) {
  let income = 0;
  let expense = 0;
  for (const row of records(book, 'entry')) {
    if (row.date < start || row.date > end || !predicate(row)) continue;
    if (row.type === 'income') income += row.amount;
    if (row.type === 'expense') expense += row.amount;
  }
  return { income, expense, net: income - expense };
}

export function monthlyBalance(book, period, through = today()) {
  const entries = records(book, 'entry').filter(row => row.date.startsWith(period + '-') && row.date <= through)
    .reverse().sort((a, b) => b.date.localeCompare(a.date));
  const spending = new Map();
  let income = 0;
  let expense = 0;
  for (const row of entries) {
    if (row.type === 'income') income += row.amount;
    if (row.type !== 'expense') continue;
    const category = row.category || '';
    expense += row.amount;
    spending.set(category, (spending.get(category) ?? 0) + row.amount);
  }
  const net = income - expense;
  return { entries, income, expense, net, spending, chartTotal: Math.max(income, expense) };
}

export function addMonths(date, offset) {
  const [year, monthNumber, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, monthNumber - 1 + offset, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
}

export function occurrences(schedule, through) {
  const due = [];
  const months = { monthly: 1, bimonthly: 2, quarterly: 3, halfyearly: 6, yearly: 12 };
  for (let index = 0; index < 1200; index++) {
    const next = new Date(schedule.date + 'T00:00:00Z');
    const period = months[schedule.frequency];
    if (!period) next.setUTCDate(next.getUTCDate() + index * (schedule.frequency === 'weekly' ? 7 : schedule.interval));
    const date = period ? addMonths(schedule.date, index * period) : next.toISOString().slice(0, 10);
    if (date > through || (schedule.end && date > schedule.end)) break;
    due.push(date);
  }
  return due;
}

export function scheduleEntries(book, through, automaticOnly = false) {
  const known = new Set([...book.records, ...book.trash.map(row => row.record)].map(row => row.id));
  for (const id of book.processed || []) known.add(id);
  return records(book, 'schedule').filter(row => !row.archived && (!automaticOnly || row.mode === 'automatic'))
    .flatMap(row => occurrences(row, through).map(date => ({
      id: row.id + '@' + date, kind: 'entry', type: row.type, amount: row.amount,
      date, account: row.account, category: row.category, name: row.name
    }))).filter(row => !known.has(row.id));
}

export function amortize(principal, annual, months) {
  if (!Number.isSafeInteger(principal) || principal <= 0 || !Number.isInteger(months) ||
      months < 1 || months > 600 || !Number.isFinite(annual) || annual < 0 || annual > 100) {
    throw Error('Controlla capitale, TAN e durata da 1 a 600 mesi.');
  }
  const rate = annual / 1200;
  const payment = Math.round(rate ? principal * rate / -Math.expm1(-months * Math.log1p(rate)) : principal / months);
  let balance = principal;
  return Array.from({ length: months }, (_, index) => {
    const interest = Math.round(balance * rate);
    const capital = index === months - 1 ? balance : Math.min(balance, Math.max(0, payment - interest));
    balance -= capital;
    return { number: index + 1, payment: capital + interest, capital, interest, balance };
  });
}
