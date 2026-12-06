let vault = null;
let sample = null;
let book = null;

export const backend = {
  login: async () => 'finance-room-demo',
  logout: async () => {},
  reset: async () => {},
  vault: async () => vault,
  async saveVault(uid, value, revision) {
    if ((vault?.revision ?? 0) !== revision) throw new Error('Archivio aggiornato.');
    vault = value;
  },
  sample: async () => sample,
  book: async () => book,
  watchBook: () => () => {},
  async saveBook(uid, value, revision) {
    if ((book?.revision ?? 0) !== revision) throw Error('Archivio aggiornato.');
    book = { ...value, revision: revision + 1 };
  },
  async saveSample(uid, value) { sample = value; },
  async deleteSample() { sample = null; }
};
