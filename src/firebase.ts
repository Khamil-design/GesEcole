/**
 * Local offline data layer.
 * Replaces Firebase/Firestore + Google Auth with a localStorage-backed store
 * so the app works fully offline. Data persists in the browser (localStorage).
 * Designed so it can later be swapped for a local-network backend.
 */

// ---------- Auth (local session) ----------

export interface LocalUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  isAnonymous: boolean;
  tenantId: string | null;
  providerData: Array<{ providerId?: string | null; email?: string | null }>;
}
export type User = LocalUser;

export const BOOTSTRAPPED_ADMIN_EMAIL = 'admin@ecole.local';

const SESSION_KEY = 'gesecole_session_v1';
const USERS_KEY = 'gesecole_local_users_v1';

type AuthListener = (user: User | null) => void;
const authListeners = new Set<AuthListener>();

function loadSession(): User | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function saveSession(user: User | null) {
  if (user) localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  else localStorage.removeItem(SESSION_KEY);
}

function emitAuth(user: User | null) {
  for (const cb of Array.from(authListeners)) cb(user);
}

function loadLocalUsers(): Record<string, { password: string; displayName: string; email: string }> {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || '{}');
  } catch {
    return {};
  }
}
function saveLocalUsers(u: Record<string, { password: string; displayName: string; email: string }>) {
  localStorage.setItem(USERS_KEY, JSON.stringify(u));
}

export const auth = {
  get currentUser(): User | null {
    return loadSession();
  },
};

export function onAuthStateChanged(_auth: typeof auth, cb: AuthListener): () => void {
  authListeners.add(cb);
  // Fire asynchronously to mimic Firebase behavior
  setTimeout(() => cb(loadSession()), 0);
  return () => authListeners.delete(cb);
}

export async function signInLocal(email: string, password: string, displayName?: string): Promise<User> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !password.trim()) throw new Error('Email et mot de passe requis.');
  const users = loadLocalUsers();
  const existing = users[normalized];
  if (existing) {
    if (existing.password !== password) throw new Error('Mot de passe incorrect.');
    const user: User = {
      uid: `local_${btoa(normalized).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`,
      email: normalized,
      displayName: existing.displayName || displayName || normalized.split('@')[0],
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [{ providerId: 'local', email: normalized }],
    };
    // update displayName if provided
    if (displayName && displayName.trim()) {
      existing.displayName = displayName.trim();
      users[normalized] = existing;
      saveLocalUsers(users);
      user.displayName = existing.displayName;
    }
    saveSession(user);
    emitAuth(user);
    return user;
  } else {
    // First time: create local account
    const name = (displayName && displayName.trim()) || normalized.split('@')[0];
    users[normalized] = { password, displayName: name, email: normalized };
    saveLocalUsers(users);
    const user: User = {
      uid: `local_${btoa(normalized).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20)}`,
      email: normalized,
      displayName: name,
      emailVerified: true,
      isAnonymous: false,
      tenantId: null,
      providerData: [{ providerId: 'local', email: normalized }],
    };
    saveSession(user);
    emitAuth(user);
    return user;
  }
}

// Kept for compatibility if anything still imports it
export async function signInWithGoogle() {
  throw new Error("La connexion Google est désactivée en mode hors-ligne. Utilisez le formulaire local.");
}

export async function signOutUser() {
  saveSession(null);
  emitAuth(null);
}

// ---------- Firestore-like local store ----------

const DB_KEY = 'gesecole_db_v1';

type DocData = Record<string, unknown>;
type CollectionStore = Record<string, DocData>;
type DbStore = Record<string, CollectionStore>;

function loadDb(): DbStore {
  try {
    return JSON.parse(localStorage.getItem(DB_KEY) || '{}');
  } catch {
    return {};
  }
}
function saveDb(db: DbStore) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      throw new Error(
        'Espace de stockage local saturé : réduisez le nombre ou la taille des photos d’élèves, ou exportez/sauvegardez vos données.'
      );
    }
    throw err;
  }
}

function ensureCollection(db: DbStore, name: string): CollectionStore {
  if (!db[name]) db[name] = {};
  return db[name];
}

// Sentinel token for serverTimestamp
export const SERVER_TIMESTAMP = { __serverTimestamp: true } as const;
export type Timestamp = { seconds: number; nanoseconds: number } | typeof SERVER_TIMESTAMP | string;

export function serverTimestamp(): any {
  return new Date().toISOString();
}

function resolveValue(v: any): any {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (v.__serverTimestamp) return new Date().toISOString();
    // Handle arrayUnion marker
    if (v.__arrayUnion && Array.isArray(v.__arrayUnion)) return v; // handled at update level
    const out: any = {};
    for (const k of Object.keys(v)) out[k] = resolveValue(v[k]);
    return out;
  }
  if (Array.isArray(v)) return v.map(resolveValue);
  return v;
}

export function arrayUnion(...items: any[]): any {
  return { __arrayUnion: items };
}

// Document/collection references
export interface DocRef {
  __type: 'doc';
  col: string;
  id: string;
  path: string;
}
export interface ColRef {
  __type: 'col';
  name: string;
}

export function doc(_db: any, colName: string, id: string): DocRef {
  return { __type: 'doc', col: colName, id, path: `${colName}/${id}` };
}
export function collection(_db: any, name: string): ColRef {
  return { __type: 'col', name };
}

// Query support
interface WhereClause { field: string; op: string; value: any; }
interface QueryObj { __type: 'query'; col: string; wheres: WhereClause[]; _limit?: number; }

export function where(field: string, op: string, value: any): WhereClause {
  return { field, op, value };
}
export function limit(n: number): { __limit: number } {
  return { __limit: n };
}
export function query(colRef: ColRef, ...constraints: any[]): QueryObj {
  const wheres: WhereClause[] = [];
  let lim: number | undefined;
  for (const c of constraints) {
    if (!c) continue;
    if (typeof c === 'object' && '__limit' in c) lim = c.__limit;
    else if (typeof c === 'object' && 'field' in c && 'op' in c) wheres.push(c as WhereClause);
  }
  return { __type: 'query', col: colRef.name, wheres, _limit: lim };
}

export interface DocSnap<T = DocData> {
  id: string;
  exists: () => boolean;
  data: () => T | undefined;
}

export function getDoc(ref: DocRef): Promise<DocSnap> {
  const store = loadDb();
  const col = store[ref.col] || {};
  const data = col[ref.id];
  return Promise.resolve({
    id: ref.id,
    exists: () => data !== undefined,
    data: () => (data ? ({ ...data } as DocData) : undefined),
  });
}

// getDocFromServer alias (used by old firebase.ts; harmless to keep)
export function getDocFromServer(ref: DocRef): Promise<DocSnap> {
  return getDoc(ref);
}

function matchWhere(docData: DocData, w: WhereClause): boolean {
  const v = docData[w.field];
  switch (w.op) {
    case '==': return v === w.value;
    case '!=': return v !== w.value;
    case '>': return (v as any) > w.value;
    case '>=': return (v as any) >= w.value;
    case '<': return (v as any) < w.value;
    case '<=': return (v as any) <= w.value;
    case 'in': return Array.isArray(w.value) && w.value.includes(v);
    case 'array-contains': return Array.isArray(v) && v.includes(w.value);
    default: return true;
  }
}

export function getDocs(q: QueryObj): Promise<{ docs: DocSnap[] }> {
  const store = loadDb();
  const col = store[q.col] || {};
  let entries = Object.entries(col).map(([id, data]) => ({ id, data: data as DocData }));
  for (const w of q.wheres) {
    entries = entries.filter((e) => matchWhere(e.data, w));
  }
  if (q._limit && q._limit > 0) entries = entries.slice(0, q._limit);
  const docs: DocSnap[] = entries.map((e) => ({
    id: e.id,
    exists: () => true,
    data: () => ({ ...e.data }),
  }));
  return Promise.resolve({ docs });
}

export async function setDoc(ref: DocRef, data: DocData, options?: { merge?: boolean }): Promise<void> {
  const store = loadDb();
  const col = ensureCollection(store, ref.col);
  const resolved = resolveValue(data);
  if (options && options.merge && col[ref.id]) {
    col[ref.id] = { ...col[ref.id], ...resolved };
  } else {
    col[ref.id] = { ...(col[ref.id] || {}), ...resolved };
  }
  saveDb(store);
}

export async function updateDoc(ref: DocRef, data: DocData): Promise<void> {
  const store = loadDb();
  const col = ensureCollection(store, ref.col);
  const existing = col[ref.id] || {};
  const next: DocData = { ...existing };
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && (v as any).__arrayUnion) {
      const arr = Array.isArray(existing[k]) ? [...(existing[k] as any[])] : [];
      for (const item of (v as any).__arrayUnion) {
        if (!arr.includes(item)) arr.push(item);
      }
      next[k] = arr;
    } else {
      next[k] = resolveValue(v);
    }
  }
  col[ref.id] = next;
  saveDb(store);
}

export async function deleteDoc(ref: DocRef): Promise<void> {
  const store = loadDb();
  const col = ensureCollection(store, ref.col);
  delete col[ref.id];
  saveDb(store);
}

// writeBatch
export interface WriteBatch {
  set: (ref: DocRef, data: DocData) => void;
  update: (ref: DocRef, data: DocData) => void;
  delete: (ref: DocRef) => void;
  commit: () => Promise<void>;
}

export function writeBatch(_db: any): WriteBatch {
  const ops: Array<{ type: 'set' | 'update' | 'delete'; ref: DocRef; data?: DocData }> = [];
  return {
    set(ref, data) { ops.push({ type: 'set', ref, data }); },
    update(ref, data) { ops.push({ type: 'update', ref, data }); },
    delete(ref) { ops.push({ type: 'delete', ref }); },
    async commit() {
      for (const op of ops) {
        if (op.type === 'set') await setDoc(op.ref, op.data!);
        else if (op.type === 'update') await updateDoc(op.ref, op.data!);
        else if (op.type === 'delete') await deleteDoc(op.ref);
      }
    },
  };
}

// A fake db object (not actually used by our shim, but kept for signature compat)
export const db = { __local: true };

// ---------- Error handling compat ----------

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: Record<string, unknown>;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: { userId: auth.currentUser?.uid, email: auth.currentUser?.email },
    operationType,
    path,
  };
  console.error('LocalDB Error: ', JSON.stringify(errInfo));
  throw new Error(error instanceof Error ? error.message : String(error));
}
