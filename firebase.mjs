import { initializeApp } from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js';
import {
  initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut,
  sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {
  initializeFirestore, memoryLocalCache, doc, getDocFromServer, runTransaction,
  setDoc, deleteDoc, onSnapshot
} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';

const config = {
    apiKey: "AIzaSyBUirqwQezgg6q8AcL-JLptLM4UYcuoUHE",
    authDomain: "financeroom-57997.firebaseapp.com",
    projectId: "financeroom-57997",
    storageBucket: "financeroom-57997.firebasestorage.app",
    messagingSenderId: "691414468650",
    appId: "1:691414468650:web:b1825cb47daad43bee1b53"
  };
const app = initializeApp(config);
const auth = initializeAuth(app, { persistence: inMemoryPersistence });
const db = initializeFirestore(app, { localCache: memoryLocalCache() });
const reference = (uid, name) => doc(db, 'financeRoomPhase2', uid, 'security', name);
const read = async ref => (await getDocFromServer(ref)).data() ?? null;

export const backend = {
  async login(email, password) {
    const { user } = await signInWithEmailAndPassword(auth, email, password);
    return user.uid;
  },
  logout: () => signOut(auth),
  reset: email => sendPasswordResetEmail(auth, email),
  vault: uid => read(reference(uid, 'vault')),
  saveVault(uid, vault, expectedRevision) {
    const ref = reference(uid, 'vault');
    return runTransaction(db, async tx => {
      const current = (await tx.get(ref)).data();
      if ((current?.revision ?? 0) !== expectedRevision) {
        throw Object.assign(new Error('Archivio aggiornato altrove.'), { code: 'vault-conflict' });
      }
      tx.set(ref, vault);
    });
  },
  sample: uid => read(reference(uid, 'sample')),
  book: uid => read(reference(uid, 'book-v1')),
  watchBook(uid, update, error) {
    return onSnapshot(reference(uid, 'book-v1'), { includeMetadataChanges: true }, snapshot => {
      if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) update(snapshot.data() ?? null);
    }, error);
  },
  saveBook(uid, envelope, expectedRevision) {
    const ref = reference(uid, 'book-v1');
    return runTransaction(db, async tx => {
      const current = (await tx.get(ref)).data();
      if ((current?.revision ?? 0) !== expectedRevision) {
        throw Error('Dati aggiornati da un altro dispositivo. Ricarica e ripeti la modifica.');
      }
      tx.set(ref, { ...envelope, revision: expectedRevision + 1 });
    });
  },
  saveSample: (uid, value) => setDoc(reference(uid, 'sample'), value),
  deleteSample: uid => deleteDoc(reference(uid, 'sample'))
};
