const amount = (name = 'amount', title = 'Importo', optional = false) => [name, title, 'money', optional];
const date = (name = 'date', title = 'Data', optional = false) => [name, title, 'date', optional];
const name = ['name', 'Nome', 'text'];
const note = ['note', 'Note', 'text', true];
const account = ['account', 'Conto', '@account'];
const category = ['category', 'Categoria o sottocategoria', '@category', true];
const frequency = {
  weekly: 'Settimanale', monthly: 'Mensile', bimonthly: 'Bimestrale', quarterly: 'Trimestrale',
  halfyearly: 'Semestrale', yearly: 'Annuale', custom: 'Personalizzata'
};

export const schemas = {
  account: ['Conti e portafogli', [name,
    ['type', 'Tipologia', { bank: 'Conto corrente', cash: 'Contanti', card: 'Prepagata', deposit: 'Deposito',
      savings: 'Risparmio', investment: 'Investimenti', other: 'Altro' }],
    amount('initial', 'Saldo iniziale'), date('date', 'Data del saldo iniziale'),
    ['color', 'Colore', 'color'], ['icon', 'Icona', 'accountIcon', true], note,
    ['excluded', 'Escludi dalle disponibilità', 'checkbox'], ['archived', 'Archiviato', 'checkbox']]],
  category: ['Categorie', [name, ['parent', 'Categoria principale', '@category', true],
    ['color', 'Colore', 'color'], ['icon', 'Icona', 'text', true], ['archived', 'Archiviata', 'checkbox']]],
  entry: ['Movimenti', [
    ['type', 'Tipo', { expense: 'Uscita', income: 'Entrata', transfer: 'Trasferimento' }],
    amount(), date(), account, ['target', 'Conto di destinazione', '@account', true], category,
    ['expenseClass', 'Tipologia spesa', { fixed: 'Fissa', variable: 'Variabile', extraordinary: 'Straordinaria' }, true],
    ['name', 'Descrizione', 'text', true], note]],
  schedule: ['Scadenze e ricorrenze', [name, ['type', 'Tipo', { expense: 'Uscita', income: 'Entrata' }],
    amount(), account, category, date('date', 'Data iniziale'), date('end', 'Data finale', true),
    ['frequency', 'Frequenza', frequency], ['interval', 'Intervallo in giorni (personalizzata)', 'integer', true],
    ['mode', 'Registrazione', { manual: 'Conferma manuale', automatic: 'Automatica' }],
    ['reminder', 'Preavviso (giorni)', 'integer', true], ['archived', 'Sospesa', 'checkbox']]],
  deadline: ['Scadenza', [['name', 'Descrizione', 'text'],
    ['deadlineType', 'Tipo di scadenza', { single: 'Singola', recurring: 'Ricorrente' }],
    amount(), ['category', 'Categoria e sottocategoria', '@category'], ['account', 'Conto di pagamento', '@account'],
    date('date', 'Data di scadenza'), ['frequency', 'Ricorrenza', frequency, true],
    ['interval', 'Intervallo in giorni (personalizzata)', 'integer', true], date('end', 'Fine ricorrenza', true),
    ['reminderAt', 'Data e ora del primo promemoria', 'datetime-local', true], note]],
  budget: ['Budget', [name, ['category', 'Categoria', '@category'], amount(),
    date('date', 'Inizio primo periodo'), ['period', 'Periodo', { monthly: 'Mensile', quarterly: 'Trimestrale', yearly: 'Annuale' }],
    ['mode', 'Modalità', { standard: 'Standard', cumulative: 'Cumulativo' }]]],
  goal: ['Risparmio e obiettivi', [name, note, ['color', 'Colore', 'color'], ['icon', 'Icona', 'text', true],
    ['mode', 'Risparmio', { virtual: 'Virtuale', real: 'Reale' }], account, amount('targetAmount', 'Obiettivo'),
    amount('periodic', 'Accantonamento mensile previsto', true), date('end', 'Data obiettivo', true),
    ['state', 'Stato', { active: 'Attivo', paused: 'Sospeso', done: 'Completato', archived: 'Archiviato' }]]],
  saving: ['Versamenti e prelievi', [['goal', 'Obiettivo', '@goal'], date(), amount(),
    ['type', 'Operazione', { deposit: 'Versamento', withdrawal: 'Prelievo' }], note]],
  debt: ['Debiti e finanziamenti', [name, ['mode', 'Modalità', { simple: 'Semplice', advanced: 'Avanzata' }],
    amount('principal', 'Capitale iniziale'), amount('balance', 'Debito residuo', true), amount('payment', 'Rata', true),
    ['rate', 'TAN (%)', 'decimal', true], ['months', 'Durata (mesi)', 'integer', true],
    date('date', 'Inizio'), date('end', 'Scadenza', true), ['asset', 'Bene associato', '@asset', true], note]],
  debtPayment: ['Pagamenti finanziamenti', [['debt', 'Finanziamento', '@debt'], date(), amount(), amount('capital', 'Quota capitale', true), note]],
  asset: ['Patrimonio', [name, ['type', 'Tipologia', 'text'], amount('value', 'Valore del bene'),
    date('date', 'Data di valutazione'), ['share', 'Percentuale di proprietà', 'decimal'],
    ['description', 'Descrizione', 'text', true], note]],
  valuation: ['Storico valutazioni', [['asset', 'Bene', '@asset'], date(), amount('value', 'Valore del bene')]],
  scenario: ['Scenari', [name, note, date('date', 'Inizio'), date('end', 'Fine'),
    amount('income', 'Entrata mensile aggiuntiva', true), amount('expense', 'Uscita mensile aggiuntiva', true),
    amount('purchase', 'Acquisto una tantum', true), amount('payment', 'Rata mensile aggiuntiva', true)]],
  forecast: ['Operazioni previste', [name, date(), amount(), ['type', 'Tipo', { expense: 'Uscita', income: 'Entrata' }], note]]
};

export const viewGroups = [
  ['Dashboard', ['dashboard']],
  ['Gestione', ['account', 'entry', 'category']],
  ['Organizzazione', ['schedule', 'budget', 'goal', 'saving']],
  ['Analisi', ['planning', 'forecast', 'scenario', 'debt', 'debtPayment', 'calculator', 'asset', 'valuation', 'reports']],
  ['Amministrazione', ['settings', 'backup', 'trash', 'audit', 'security']]
];

export const labels = {
  dashboard: 'Dashboard', calculator: 'Simulatore', planning: 'Pianificazione', reports: 'Report',
  settings: 'Impostazioni', backup: 'Backup e ripristino', trash: 'Cestino', audit: 'Registro', security: 'Collaudo sicurezza',
  ...Object.fromEntries(Object.entries(schemas).map(([key, value]) => [key, value[0]]))
};
