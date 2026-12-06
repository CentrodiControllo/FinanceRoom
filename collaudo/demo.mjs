let vault = null;
let sample = null;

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
  async saveSample(uid, value) { sample = value; },
  async deleteSample() { sample = null; }
};
