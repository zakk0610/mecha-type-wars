// Headless Firebase Spark Cloud Save & Invite Code Client (REST API, zero npm deps)
// Shared by Classic (index.html) and Guard Mode (pvz.html).

import {
  FIREBASE_CONFIG,
  isCloudConfigured,
  isSingleFileOfflineEnv,
} from '../config/firebaseConfig.js';

export const CLOUD_SESSION_KEY = 'mecha_type_wars_cloud_session_v1';
export const CLOUD_INVITE_UNLOCK_LEVEL = 3;
export const CLOUD_INVITE_QUOTA = 100;
export const CLOUD_MAX_ACTIVE_INVITES = 3;
export const CLOUD_MAX_PAYLOAD_BYTES = 32768;
export const CLOUD_SYNC_DEBOUNCE_MS = 3500;
export const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const AUTH_BASE = 'https://identitytoolkit.googleapis.com/v1';
const TOKEN_BASE = 'https://securetoken.googleapis.com/v1';
const TOKEN_REFRESH_MARGIN_MS = 60_000;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x, n) {
  return (x >>> n) | (x << (32 - n));
}

/**
 * Synchronous pure-JS SHA-256 returning lowercase 64-char hex string (UTF-8 safe).
 * @param {string} input
 * @returns {string}
 */
export function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input ?? ''));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export function utf8ByteLength(str) {
  return new TextEncoder().encode(String(str ?? '')).length;
}

export function validateHandle(raw) {
  const trimmed = String(raw ?? '').trim();
  const len = Array.from(trimmed).length;
  if (len < 2 || len > 12) {
    throw new Error('機師代號請輸入 2 到 12 個字');
  }
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new Error('機師代號含有無效字元');
    }
  }
  return trimmed;
}

export function validatePin(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!/^\d{4,12}$/.test(trimmed)) {
    throw new Error('暗號請輸入 4 到 12 個數字');
  }
  return trimmed;
}

export function normalizeInviteCode(raw) {
  const cleaned = String(raw ?? '').replace(/[\s-]+/g, '').toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(cleaned)) {
    throw new Error('邀請碼格式不正確，請再確認一次');
  }
  return cleaned;
}

export function formatInviteCode(code) {
  const cleaned = String(code ?? '').replace(/[\s-]+/g, '').toUpperCase();
  if (cleaned.length === 6) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3)}`;
  }
  return cleaned;
}

export function generateInviteCode(rng = Math.random) {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(rng() * INVITE_ALPHABET.length);
    out += INVITE_ALPHABET[Math.max(0, Math.min(INVITE_ALPHABET.length - 1, idx))];
  }
  return out;
}

export function handleToAuthEmail(handle) {
  const normalized = String(handle ?? '').trim().toLowerCase();
  return `${sha256Hex(normalized).slice(0, 32)}@mtw.local`;
}

export function pinToAuthPassword(pin) {
  return `MTW-PIN-${String(pin ?? '').trim()}-v1`;
}

export function isFreshLocalSave(save) {
  if (!save || typeof save !== 'object') return true;
  if ((Number(save.level) || 1) > 1) return false;
  if ((Number(save.exp) || 0) > 0) return false;
  if ((Number(save.gold) || 0) > 120) return false;
  const stars = Object.values(save.stageStars || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  const demonStars = Object.values(save.demonStageStars || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  if (stars + demonStars > 0) return false;
  if (Array.isArray(save.unlockedUnits) && save.unlockedUnits.length > 2) return false;
  if (Array.isArray(save.unlockedTurrets) && save.unlockedTurrets.length > 0) return false;
  if (Array.isArray(save.achievements) && save.achievements.length > 0) return false;
  const keyHits = Object.values(save.keyStats || {}).reduce((sum, st) => sum + (Number(st?.hits) || 0), 0);
  if (keyHits > 0) return false;
  return true;
}

export function summarizeSaveForCompare(save) {
  const s = save && typeof save === 'object' ? save : {};
  const totalStars = Object.values(s.stageStars || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  return {
    level: Math.max(1, Math.floor(Number(s.level) || 1)),
    totalStars,
    gold: Math.max(0, Math.floor(Number(s.gold) || 0)),
    pilotName: typeof s.pilotName === 'string' && s.pilotName.trim() ? s.pilotName.trim() : '小王牌',
  };
}

export function mapFirebaseError(code) {
  const raw = String(code || '').toUpperCase();
  if (raw.includes('EMAIL_EXISTS')) return '這個機師代號已經有人用了，換個代號或加上數字試試';
  if (raw.includes('EMAIL_NOT_FOUND') || raw.includes('INVALID_PASSWORD') || raw.includes('INVALID_LOGIN_CREDENTIALS')) {
    return '機師代號或數字暗號不正確';
  }
  if (raw.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) return '錯誤次數太多，請過幾分鐘再試';
  if (raw.includes('USER_DISABLED')) return '這個雲端帳號目前已停用';
  if (raw.includes('TOKEN_EXPIRED') || raw.includes('INVALID_REFRESH_TOKEN') || raw.includes('INVALID_ID_TOKEN')) {
    return '登入狀態已過期，請重新登入';
  }
  if (raw.includes('PERMISSION_DENIED')) return '沒有存取權限，請重新登入或確認邀請碼';
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('QUOTA_EXCEEDED')) return '今天雲端額度已滿，請明天再試';
  if (raw.includes('NETWORK') || raw.includes('FAILED TO FETCH') || raw.includes('OFFLINE')) {
    return '目前無法連上雲端，請確認網路後再試';
  }
  return '雲端操作失敗，請稍後再試';
}

// ============================================================
// Firestore REST Value Encoding / Decoding
// ============================================================

export function toFsField(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  return { stringValue: String(val) };
}

export function fromFsField(field) {
  if (!field || typeof field !== 'object') return null;
  if ('nullValue' in field) return null;
  if ('booleanValue' in field) return Boolean(field.booleanValue);
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  if ('stringValue' in field) return String(field.stringValue);
  if ('timestampValue' in field) return String(field.timestampValue);
  return null;
}

export function toFsFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    fields[k] = toFsField(v);
  }
  return fields;
}

export function parseSaveDoc(doc) {
  const f = doc?.fields || {};
  const parseJson = (key) => {
    const raw = fromFsField(f[key]);
    if (typeof raw !== 'string' || !raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  };
  return {
    handle: fromFsField(f.handle) || '',
    invitedBy: fromFsField(f.invitedBy) || '',
    inviteQuota: Number(fromFsField(f.inviteQuota) ?? CLOUD_INVITE_QUOTA),
    invitesCreated: Number(fromFsField(f.invitesCreated) ?? 0),
    isAdmin: Boolean(fromFsField(f.isAdmin)),
    maxLevel: Math.max(1, Number(fromFsField(f.maxLevel) ?? 1)),
    classicJson: fromFsField(f.classicJson),
    classicSave: parseJson('classicJson'),
    classicRev: Math.max(0, Number(fromFsField(f.classicRev) ?? 0)),
    classicUpdatedAt: fromFsField(f.classicUpdatedAt) || null,
    pvzJson: fromFsField(f.pvzJson),
    pvzSave: parseJson('pvzJson'),
    pvzRev: Math.max(0, Number(fromFsField(f.pvzRev) ?? 0)),
    pvzUpdatedAt: fromFsField(f.pvzUpdatedAt) || null,
    createdAt: fromFsField(f.createdAt) || null,
  };
}

export function parseInviteDoc(doc) {
  const name = String(doc?.name || '');
  const code = name.split('/').pop() || '';
  const f = doc?.fields || {};
  return {
    code,
    formattedCode: formatInviteCode(code),
    createdBy: fromFsField(f.createdBy) || '',
    createdAt: fromFsField(f.createdAt) || '',
    usedBy: fromFsField(f.usedBy) || null,
    usedAt: fromFsField(f.usedAt) || null,
  };
}

// ============================================================
// Environment / Deps / Session Storage
// ============================================================

function resolveDeps(deps = {}) {
  const config = deps.config || FIREBASE_CONFIG;
  const rawFetch = deps.fetchImpl || (typeof globalThis.fetch === 'function' ? globalThis.fetch : null);
  const fetchImpl = rawFetch
    ? (rawFetch === globalThis.fetch ? globalThis.fetch.bind(globalThis) : rawFetch)
    : null;
  const localStore = deps.localStore !== undefined
    ? deps.localStore
    : (typeof localStorage !== 'undefined' ? localStorage : null);
  const sessionStore = deps.sessionStore !== undefined
    ? deps.sessionStore
    : (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
  const now = deps.now || (() => Date.now());
  const rng = deps.rng || Math.random;
  return { config, fetchImpl, localStore, sessionStore, now, rng };
}

function getFirestoreBase(projectId) {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function getDocResourceName(projectId, relPath) {
  return `projects/${projectId}/databases/(default)/documents/${relPath}`;
}

function assertCloudReady(deps) {
  if (isSingleFileOfflineEnv() && !deps.fetchImpl) {
    throw new Error('離線單檔版不支援雲端存檔');
  }
  if (!isCloudConfigured(deps.config)) {
    throw new Error('雲端存檔尚未完成設定');
  }
  if (!deps.fetchImpl) {
    throw new Error('目前環境不支援網路連線');
  }
}

export function getCloudAvailability(deps = {}) {
  if (!deps.config && isSingleFileOfflineEnv()) {
    return { available: false, reason: 'offline_file', label: '離線模式（僅本機存檔）' };
  }
  const cfg = deps.config || FIREBASE_CONFIG;
  if (!isCloudConfigured(cfg)) {
    return { available: false, reason: 'unconfigured', label: '雲端存檔尚未設定' };
  }
  return { available: true, reason: 'ready', label: '' };
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object' || !raw.uid || !raw.refreshToken) return null;
  return {
    uid: String(raw.uid),
    handle: String(raw.handle || ''),
    idToken: String(raw.idToken || ''),
    refreshToken: String(raw.refreshToken),
    expiresAt: Number(raw.expiresAt || 0),
    sharedDevice: Boolean(raw.sharedDevice),
    rev: {
      classic: Math.max(0, Number(raw.rev?.classic || 0)),
      pvz: Math.max(0, Number(raw.rev?.pvz || 0)),
    },
    dirty: {
      classic: Boolean(raw.dirty?.classic),
      pvz: Boolean(raw.dirty?.pvz),
    },
    lastSyncedAt: {
      classic: raw.lastSyncedAt?.classic || null,
      pvz: raw.lastSyncedAt?.pvz || null,
    },
    profile: {
      inviteQuota: Number(raw.profile?.inviteQuota ?? CLOUD_INVITE_QUOTA),
      invitesCreated: Number(raw.profile?.invitesCreated ?? 0),
      isAdmin: Boolean(raw.profile?.isAdmin),
      maxLevel: Math.max(1, Number(raw.profile?.maxLevel ?? 1)),
    },
  };
}

export function loadCloudSession(deps = {}) {
  const { localStore, sessionStore } = resolveDeps(deps);
  for (const store of [sessionStore, localStore]) {
    if (!store) continue;
    try {
      const raw = store.getItem(CLOUD_SESSION_KEY);
      if (!raw) continue;
      const parsed = normalizeSession(JSON.parse(raw));
      if (parsed) return parsed;
    } catch {
      // Ignore storage access or malformed JSON
    }
  }
  return null;
}

export function saveCloudSession(session, deps = {}) {
  const { localStore, sessionStore } = resolveDeps(deps);
  const normalized = normalizeSession(session);
  if (!normalized) {
    clearCloudSession(deps);
    return null;
  }
  const serialized = JSON.stringify(normalized);
  try {
    if (normalized.sharedDevice) {
      sessionStore?.setItem(CLOUD_SESSION_KEY, serialized);
      localStore?.removeItem(CLOUD_SESSION_KEY);
    } else {
      localStore?.setItem(CLOUD_SESSION_KEY, serialized);
      sessionStore?.removeItem(CLOUD_SESSION_KEY);
    }
  } catch {
    // Ignore quota/sandbox errors
  }
  return normalized;
}

export function clearCloudSession(deps = {}) {
  const { localStore, sessionStore } = resolveDeps(deps);
  try {
    sessionStore?.removeItem(CLOUD_SESSION_KEY);
  } catch {
    // Ignore
  }
  try {
    localStore?.removeItem(CLOUD_SESSION_KEY);
  } catch {
    // Ignore
  }
}

function slotKeys(mode) {
  if (mode === 'pvz') {
    return { json: 'pvzJson', rev: 'pvzRev', updatedAt: 'pvzUpdatedAt', saveProp: 'pvzSave' };
  }
  return { json: 'classicJson', rev: 'classicRev', updatedAt: 'classicUpdatedAt', saveProp: 'classicSave' };
}

function assertPayloadWithinCap(jsonStr) {
  if (utf8ByteLength(jsonStr) > CLOUD_MAX_PAYLOAD_BYTES) {
    throw new Error('存檔資料太大，暫時無法上傳雲端');
  }
}

async function safeJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

async function refreshAuthToken(session, deps) {
  const res = await deps.fetchImpl(
    `${TOKEN_BASE}/token?key=${encodeURIComponent(deps.config.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(session.refreshToken)}`,
    }
  );
  const data = await safeJson(res);
  if (!res.ok) {
    const code = data?.error?.message || 'TOKEN_EXPIRED';
    const err = new Error(mapFirebaseError(code));
    err.code = code;
    err.status = res.status;
    throw err;
  }
  const expiresInSec = Math.max(60, Number(data.expires_in) || 3600);
  const updated = {
    ...session,
    idToken: data.id_token,
    refreshToken: data.refresh_token || session.refreshToken,
    expiresAt: deps.now() + expiresInSec * 1000,
  };
  return saveCloudSession(updated, deps);
}

export async function ensureFreshSession(rawDeps = {}) {
  const deps = resolveDeps(rawDeps);
  assertCloudReady(deps);
  const session = loadCloudSession(deps);
  if (!session) throw new Error('請先登入雲端存檔');
  if (!session.idToken || deps.now() >= session.expiresAt - TOKEN_REFRESH_MARGIN_MS) {
    return refreshAuthToken(session, deps);
  }
  return session;
}

async function deleteTempAuthUser(idToken, deps) {
  try {
    await deps.fetchImpl(
      `${AUTH_BASE}/accounts:delete?key=${encodeURIComponent(deps.config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
  } catch {
    // Best-effort rollback only
  }
}

async function fetchSaveDocRaw(uid, idToken, deps) {
  const url = `${getFirestoreBase(deps.config.projectId)}/saves/${encodeURIComponent(uid)}`;
  const res = await deps.fetchImpl(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await safeJson(res);
  if (res.status === 404) return null;
  if (!res.ok) {
    const code = data?.error?.status || data?.error?.message || 'PERMISSION_DENIED';
    const err = new Error(mapFirebaseError(code));
    err.code = code;
    err.status = res.status;
    throw err;
  }
  return parseSaveDoc(data);
}

function applyProfileFromDoc(session, doc) {
  if (!doc) return session;
  return {
    ...session,
    handle: doc.handle || session.handle,
    rev: {
      classic: doc.classicRev,
      pvz: doc.pvzRev,
    },
    lastSyncedAt: {
      classic: doc.classicUpdatedAt || session.lastSyncedAt.classic,
      pvz: doc.pvzUpdatedAt || session.lastSyncedAt.pvz,
    },
    profile: {
      inviteQuota: doc.inviteQuota,
      invitesCreated: doc.invitesCreated,
      isAdmin: doc.isAdmin,
      maxLevel: doc.maxLevel,
    },
  };
}

// ============================================================
// Core Cloud API
// ============================================================

export async function registerCloudAccount(
  { handle, pin, inviteCode, mode = 'classic', save, sharedDevice = false },
  rawDeps = {}
) {
  const deps = resolveDeps(rawDeps);
  assertCloudReady(deps);
  const cleanHandle = validateHandle(handle);
  const cleanPin = validatePin(pin);
  const cleanInvite = normalizeInviteCode(inviteCode);
  const serialized = JSON.stringify(save || {});
  assertPayloadWithinCap(serialized);

  const email = handleToAuthEmail(cleanHandle);
  const password = pinToAuthPassword(cleanPin);

  let signUpRes;
  try {
    signUpRes = await deps.fetchImpl(
      `${AUTH_BASE}/accounts:signUp?key=${encodeURIComponent(deps.config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
  } catch {
    throw new Error(mapFirebaseError('NETWORK'));
  }
  const signUpData = await safeJson(signUpRes);
  if (!signUpRes.ok) {
    throw new Error(mapFirebaseError(signUpData?.error?.message));
  }

  const uid = signUpData.localId;
  const idToken = signUpData.idToken;
  const refreshToken = signUpData.refreshToken;
  const expiresAt = deps.now() + (Number(signUpData.expiresIn) || 3600) * 1000;
  const nowIso = new Date(deps.now()).toISOString();
  const initialMaxLevel = Math.max(1, Math.min(999, Math.floor(Number(save?.level) || 1)));

  const saveFields = {
    handle: cleanHandle,
    invitedBy: cleanInvite,
    inviteQuota: CLOUD_INVITE_QUOTA,
    invitesCreated: 0,
    isAdmin: false,
    maxLevel: initialMaxLevel,
    classicJson: mode === 'classic' ? serialized : null,
    classicRev: mode === 'classic' ? 1 : 0,
    classicUpdatedAt: mode === 'classic' ? nowIso : null,
    pvzJson: mode === 'pvz' ? serialized : null,
    pvzRev: mode === 'pvz' ? 1 : 0,
    pvzUpdatedAt: mode === 'pvz' ? nowIso : null,
    createdAt: nowIso,
  };

  const commitUrl = `${getFirestoreBase(deps.config.projectId)}:commit`;
  const commitBody = {
    writes: [
      {
        update: {
          name: getDocResourceName(deps.config.projectId, `invites/${cleanInvite}`),
          fields: toFsFields({ usedBy: uid, usedAt: nowIso }),
        },
        updateMask: { fieldPaths: ['usedBy', 'usedAt'] },
        currentDocument: { exists: true },
      },
      {
        update: {
          name: getDocResourceName(deps.config.projectId, `saves/${uid}`),
          fields: toFsFields(saveFields),
        },
        currentDocument: { exists: false },
      },
    ],
  };

  let commitRes;
  try {
    commitRes = await deps.fetchImpl(commitUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(commitBody),
    });
  } catch {
    await deleteTempAuthUser(idToken, deps);
    throw new Error(mapFirebaseError('NETWORK'));
  }

  if (!commitRes.ok) {
    const commitErr = await safeJson(commitRes);
    await deleteTempAuthUser(idToken, deps);
    const status = String(commitErr?.error?.status || '');
    if (
      commitRes.status === 403
      || commitRes.status === 404
      || commitRes.status === 409
      || status.includes('PERMISSION_DENIED')
      || status.includes('NOT_FOUND')
      || status.includes('FAILED_PRECONDITION')
    ) {
      throw new Error('邀請碼無效或已被使用，請確認後再試');
    }
    throw new Error(mapFirebaseError(status || commitErr?.error?.message));
  }

  const session = saveCloudSession(
    {
      uid,
      handle: cleanHandle,
      idToken,
      refreshToken,
      expiresAt,
      sharedDevice: Boolean(sharedDevice),
      rev: {
        classic: mode === 'classic' ? 1 : 0,
        pvz: mode === 'pvz' ? 1 : 0,
      },
      dirty: { classic: false, pvz: false },
      lastSyncedAt: {
        classic: mode === 'classic' ? nowIso : null,
        pvz: mode === 'pvz' ? nowIso : null,
      },
      profile: {
        inviteQuota: CLOUD_INVITE_QUOTA,
        invitesCreated: 0,
        isAdmin: false,
        maxLevel: initialMaxLevel,
      },
    },
    deps
  );

  return { session, action: 'registered' };
}

export async function loginCloudAccount(
  { handle, pin, mode = 'classic', localSave, sharedDevice = false },
  rawDeps = {}
) {
  const deps = resolveDeps(rawDeps);
  assertCloudReady(deps);
  const cleanHandle = validateHandle(handle);
  const cleanPin = validatePin(pin);

  const email = handleToAuthEmail(cleanHandle);
  const password = pinToAuthPassword(cleanPin);

  let signInRes;
  try {
    signInRes = await deps.fetchImpl(
      `${AUTH_BASE}/accounts:signInWithPassword?key=${encodeURIComponent(deps.config.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      }
    );
  } catch {
    throw new Error(mapFirebaseError('NETWORK'));
  }
  const signInData = await safeJson(signInRes);
  if (!signInRes.ok) {
    throw new Error(mapFirebaseError(signInData?.error?.message));
  }

  const uid = signInData.localId;
  const idToken = signInData.idToken;
  const refreshToken = signInData.refreshToken;
  const expiresAt = deps.now() + (Number(signInData.expiresIn) || 3600) * 1000;

  const doc = await fetchSaveDocRaw(uid, idToken, deps);
  if (!doc) {
    throw new Error('找不到這個代號的雲端存檔，請改用邀請碼建立');
  }

  const keys = slotKeys(mode);
  const remoteSave = doc[keys.saveProp];
  const remoteJson = doc[keys.json];
  const remoteRev = doc[keys.rev];
  const remoteUpdatedAt = doc[keys.updatedAt];

  let session = saveCloudSession(
    applyProfileFromDoc(
      {
        uid,
        handle: doc.handle || cleanHandle,
        idToken,
        refreshToken,
        expiresAt,
        sharedDevice: Boolean(sharedDevice),
        rev: { classic: 0, pvz: 0 },
        dirty: { classic: false, pvz: false },
        lastSyncedAt: { classic: null, pvz: null },
        profile: {
          inviteQuota: CLOUD_INVITE_QUOTA,
          invitesCreated: 0,
          isAdmin: false,
          maxLevel: 1,
        },
      },
      doc
    ),
    deps
  );

  if (remoteSave && remoteRev > 0) {
    const localJson = JSON.stringify(localSave || {});
    if (localJson === remoteJson) {
      return { action: 'synced', remoteRev, remoteUpdatedAt, session };
    }
    if (isFreshLocalSave(localSave)) {
      return { action: 'auto_pull', remoteSave, remoteRev, remoteUpdatedAt, session };
    }
    return { action: 'conflict', remoteSave, remoteRev, remoteUpdatedAt, session };
  }

  const pushRes = await pushCloudSave(
    { mode, save: localSave, force: true, knownRemoteRev: 0 },
    deps
  );
  session = loadCloudSession(deps) || session;
  if (pushRes.status === 'saved') {
    return { action: 'pushed_initial', remoteRev: pushRes.rev, session };
  }
  return {
    action: 'conflict',
    remoteSave: pushRes.remoteSave,
    remoteRev: pushRes.remoteRev,
    remoteUpdatedAt: pushRes.remoteUpdatedAt,
    session,
  };
}

export async function pushCloudSave(
  { mode = 'classic', save, force = false, knownRemoteRev = null },
  rawDeps = {}
) {
  const deps = resolveDeps(rawDeps);
  const serialized = JSON.stringify(save || {});
  assertPayloadWithinCap(serialized);
  const session = await ensureFreshSession(deps);

  const keys = slotKeys(mode);
  const expectedRev =
    force && typeof knownRemoteRev === 'number'
      ? Math.max(0, Math.floor(knownRemoteRev))
      : Math.max(0, Number(session.rev?.[mode] || 0));
  const nextRev = expectedRev + 1;
  const nowIso = new Date(deps.now()).toISOString();
  const safeLevel = Math.max(1, Math.min(999, Math.floor(Number(save?.level) || 1)));
  const nextMaxLevel = Math.max(session.profile?.maxLevel || 1, safeLevel);

  const fields = {
    [keys.json]: serialized,
    [keys.rev]: nextRev,
    [keys.updatedAt]: nowIso,
    maxLevel: nextMaxLevel,
  };
  const maskParams = Object.keys(fields)
    .map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`)
    .join('&');
  const url = `${getFirestoreBase(deps.config.projectId)}/saves/${encodeURIComponent(session.uid)}?${maskParams}&currentDocument.exists=true`;

  let res;
  try {
    res = await deps.fetchImpl(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.idToken}`,
      },
      body: JSON.stringify({ fields: toFsFields(fields) }),
    });
  } catch {
    throw new Error(mapFirebaseError('NETWORK'));
  }

  if (res.ok) {
    const data = await safeJson(res);
    const updatedDoc = data?.fields ? parseSaveDoc(data) : null;
    const nextSession = saveCloudSession(
      {
        ...session,
        ...(updatedDoc ? applyProfileFromDoc(session, updatedDoc) : {}),
        rev: {
          ...session.rev,
          [mode]: nextRev,
        },
        dirty: {
          ...session.dirty,
          [mode]: false,
        },
        lastSyncedAt: {
          ...session.lastSyncedAt,
          [mode]: nowIso,
        },
        profile: {
          ...(updatedDoc ? applyProfileFromDoc(session, updatedDoc).profile : session.profile),
          maxLevel: Math.max(session.profile?.maxLevel || 1, nextMaxLevel),
        },
      },
      deps
    );
    return { status: 'saved', rev: nextRev, updatedAt: nowIso, session: nextSession };
  }

  if (res.status === 403) {
    const remoteDoc = await fetchSaveDocRaw(session.uid, session.idToken, deps);
    if (remoteDoc) {
      const remoteRev = remoteDoc[keys.rev];
      if (remoteRev !== expectedRev) {
        saveCloudSession(
          {
            ...session,
            profile: {
              inviteQuota: remoteDoc.inviteQuota,
              invitesCreated: remoteDoc.invitesCreated,
              isAdmin: remoteDoc.isAdmin,
              maxLevel: remoteDoc.maxLevel,
            },
          },
          deps
        );
        return {
          status: 'conflict',
          remoteSave: remoteDoc[keys.saveProp],
          remoteRev,
          remoteUpdatedAt: remoteDoc[keys.updatedAt],
          remoteDoc,
        };
      }
    }
  }

  const errData = await safeJson(res);
  throw new Error(mapFirebaseError(errData?.error?.status || errData?.error?.message));
}

export async function pullCloudSave({ mode = 'classic', force = false } = {}, rawDeps = {}) {
  const deps = resolveDeps(rawDeps);
  const session = await ensureFreshSession(deps);
  const doc = await fetchSaveDocRaw(session.uid, session.idToken, deps);
  if (!doc) {
    throw new Error('找不到雲端存檔資料');
  }

  const keys = slotKeys(mode);
  const remoteSave = doc[keys.saveProp];
  const remoteRev = doc[keys.rev];
  const remoteUpdatedAt = doc[keys.updatedAt];
  const localRev = Number(session.rev?.[mode] || 0);
  const isDirty = Boolean(session.dirty?.[mode]);

  const refreshedBase = {
    ...session,
    handle: doc.handle || session.handle,
    profile: {
      inviteQuota: doc.inviteQuota,
      invitesCreated: doc.invitesCreated,
      isAdmin: doc.isAdmin,
      maxLevel: doc.maxLevel,
    },
  };

  if (!remoteSave || remoteRev === 0) {
    saveCloudSession(refreshedBase, deps);
    return { status: 'empty', remoteRev: 0 };
  }

  if (force || (!isDirty && remoteRev > localRev)) {
    const updatedSession = saveCloudSession(
      {
        ...refreshedBase,
        rev: { ...refreshedBase.rev, [mode]: remoteRev },
        dirty: { ...refreshedBase.dirty, [mode]: false },
        lastSyncedAt: { ...refreshedBase.lastSyncedAt, [mode]: remoteUpdatedAt },
      },
      deps
    );
    return { status: 'pulled', remoteSave, remoteRev, remoteUpdatedAt, session: updatedSession };
  }

  if (isDirty && remoteRev > localRev) {
    saveCloudSession(refreshedBase, deps);
    return { status: 'conflict', remoteSave, remoteRev, remoteUpdatedAt };
  }

  saveCloudSession(refreshedBase, deps);
  return { status: 'up_to_date', remoteRev };
}

export async function listMyInvites(rawDeps = {}) {
  const deps = resolveDeps(rawDeps);
  const session = await ensureFreshSession(deps);

  const doc = await fetchSaveDocRaw(session.uid, session.idToken, deps);
  const profile = doc
    ? {
        inviteQuota: doc.inviteQuota,
        invitesCreated: doc.invitesCreated,
        isAdmin: doc.isAdmin,
        maxLevel: doc.maxLevel,
      }
    : session.profile;

  saveCloudSession({ ...session, profile }, deps);

  const queryUrl = `${getFirestoreBase(deps.config.projectId)}:runQuery`;
  let res;
  try {
    res = await deps.fetchImpl(queryUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.idToken}`,
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'invites' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'createdBy' },
              op: 'EQUAL',
              value: { stringValue: session.uid },
            },
          },
        },
      }),
    });
  } catch {
    throw new Error(mapFirebaseError('NETWORK'));
  }
  const rows = await safeJson(res);
  if (!res.ok) {
    throw new Error(mapFirebaseError(rows?.error?.status || rows?.error?.message));
  }

  const invites = (Array.isArray(rows) ? rows : [])
    .filter((r) => r && r.document)
    .map((r) => parseInviteDoc(r.document))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const unused = invites.filter((i) => !i.usedBy);
  const used = invites.filter((i) => Boolean(i.usedBy));
  const invitesCreated = profile.invitesCreated;
  const inviteQuota = profile.inviteQuota;
  return {
    unused,
    used,
    invitesCreated,
    inviteQuota,
    remaining: Math.max(0, inviteQuota - invitesCreated),
    maxLevel: profile.maxLevel,
    isAdmin: profile.isAdmin,
  };
}

export async function createInviteCode({ mode = 'classic', currentSave } = {}, rawDeps = {}) {
  const deps = resolveDeps(rawDeps);
  let session = await ensureFreshSession(deps);
  const localLevel = Math.max(1, Number(currentSave?.level) || 1);
  const unlocked =
    localLevel >= CLOUD_INVITE_UNLOCK_LEVEL
    || (session.profile?.maxLevel || 1) >= CLOUD_INVITE_UNLOCK_LEVEL
    || Boolean(session.profile?.isAdmin);

  if (!unlocked) {
    throw new Error(`機師達 ${CLOUD_INVITE_UNLOCK_LEVEL} 級就能產生邀請碼`);
  }

  // Ensure Firestore maxLevel reflects >= 3 before creating an invite code
  if (localLevel >= CLOUD_INVITE_UNLOCK_LEVEL && (session.profile?.maxLevel || 1) < CLOUD_INVITE_UNLOCK_LEVEL) {
    const pushRes = await pushCloudSave({ mode, save: currentSave }, deps);
    if (pushRes.status === 'conflict') {
      throw new Error('雲端進度有新版，請先處理進度衝突再產生邀請碼');
    }
    session = loadCloudSession(deps) || session;
  }

  const state = await listMyInvites(deps);
  if (state.unused.length >= CLOUD_MAX_ACTIVE_INVITES) {
    throw new Error(`已有 ${CLOUD_MAX_ACTIVE_INVITES} 組未領用的邀請碼，等朋友用掉就能再產生`);
  }
  if (state.invitesCreated >= state.inviteQuota) {
    throw new Error('邀請碼額度已用完');
  }

  session = loadCloudSession(deps) || session;
  const nextCount = state.invitesCreated + 1;
  const nowIso = new Date(deps.now()).toISOString();
  const commitUrl = `${getFirestoreBase(deps.config.projectId)}:commit`;

  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const code = generateInviteCode(deps.rng);
    const body = {
      writes: [
        {
          update: {
            name: getDocResourceName(deps.config.projectId, `saves/${session.uid}`),
            fields: toFsFields({ invitesCreated: nextCount }),
          },
          updateMask: { fieldPaths: ['invitesCreated'] },
          currentDocument: { exists: true },
        },
        {
          update: {
            name: getDocResourceName(deps.config.projectId, `invites/${code}`),
            fields: toFsFields({
              createdBy: session.uid,
              createdAt: nowIso,
              usedBy: null,
              usedAt: null,
            }),
          },
          currentDocument: { exists: false },
        },
      ],
    };

    let res;
    try {
      res = await deps.fetchImpl(commitUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.idToken}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error(mapFirebaseError('NETWORK'));
    }

    if (res.ok) {
      saveCloudSession(
        {
          ...session,
          profile: {
            ...session.profile,
            invitesCreated: nextCount,
            inviteQuota: state.inviteQuota,
          },
        },
        deps
      );
      return {
        code,
        formattedCode: formatInviteCode(code),
        remaining: Math.max(0, state.inviteQuota - nextCount),
        invitesCreated: nextCount,
        inviteQuota: state.inviteQuota,
      };
    }

    const errData = await safeJson(res);
    const status = String(errData?.error?.status || '');
    if (res.status === 409 || status.includes('ALREADY_EXISTS')) {
      lastErr = new Error('邀請碼重複，請再試一次');
      continue;
    }
    throw new Error(mapFirebaseError(status || errData?.error?.message));
  }

  throw lastErr || new Error('產生邀請碼失敗，請再試一次');
}

export async function logoutCloudAccount(
  { mode = 'classic', save, uploadFirst = true } = {},
  rawDeps = {}
) {
  const deps = resolveDeps(rawDeps);
  const session = loadCloudSession(deps);
  if (session && uploadFirst) {
    try {
      const pushRes = await pushCloudSave({ mode, save }, deps);
      if (pushRes.status === 'conflict') {
        return {
          ok: false,
          conflict: pushRes,
          error: '雲端有較新的進度，請先選擇要保留哪一份',
        };
      }
    } catch (err) {
      return { ok: false, error: err?.message || '上傳失敗，請稍後再試' };
    }
  }
  clearCloudSession(deps);
  return { ok: true };
}

// ============================================================
// Background Non-Blocking Sync Controller
// ============================================================

export function createCloudSyncController(
  {
    mode = 'classic',
    getSave,
    onConflict = null,
    onAutoPull = null,
    onStatusChange = null,
    debounceMs = CLOUD_SYNC_DEBOUNCE_MS,
  },
  rawDeps = {}
) {
  const deps = resolveDeps(rawDeps);
  let status = getCloudAvailability(deps).available
    ? (loadCloudSession(deps) ? 'synced' : 'idle')
    : 'offline';
  let timer = null;
  let inFlight = null;
  let queuedForce = false;
  let queuedRetry = false;

  const setStatus = (next) => {
    if (status === next) return;
    status = next;
    if (typeof onStatusChange === 'function') onStatusChange(status);
  };

  const cancelPending = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    queuedRetry = false;
    queuedForce = false;
  };

  const runPush = async (targetSave, { force = false, knownRemoteRev = null } = {}) => {
    if (!getCloudAvailability(deps).available) {
      setStatus('offline');
      return { status: 'offline' };
    }
    if (!loadCloudSession(deps)) {
      setStatus('idle');
      return { status: 'signed_out' };
    }

    if (inFlight) {
      queuedRetry = true;
      queuedForce = queuedForce || force;
      return inFlight;
    }

    setStatus('syncing');
    const exec = async () => {
      try {
        const res = await pushCloudSave(
          { mode, save: targetSave, force, knownRemoteRev },
          deps
        );
        if (res.status === 'conflict') {
          setStatus('conflict');
          if (typeof onConflict === 'function') {
            onConflict(res);
          }
          return res;
        }
        setStatus('synced');
        return res;
      } catch (err) {
        setStatus('offline');
        return { status: 'error', error: err?.message || '上傳失敗' };
      } finally {
        inFlight = null;
        if (queuedRetry && loadCloudSession(deps)) {
          const nextForce = queuedForce;
          queuedRetry = false;
          queuedForce = false;
          if (nextForce || status !== 'conflict') {
            const latest = typeof getSave === 'function' ? getSave() : targetSave;
            void runPush(latest, { force: nextForce });
          }
        }
      }
    };

    inFlight = exec();
    return inFlight;
  };

  const markDirtyAndSchedule = (saveObj = null, { immediate = false } = {}) => {
    const avail = getCloudAvailability(deps);
    if (!avail.available) {
      setStatus('offline');
      return;
    }
    const session = loadCloudSession(deps);
    if (!session) {
      setStatus('idle');
      return;
    }
    saveCloudSession(
      {
        ...session,
        dirty: { ...session.dirty, [mode]: true },
      },
      deps
    );

    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (immediate) {
      const target = saveObj || (typeof getSave === 'function' ? getSave() : null);
      void runPush(target);
      return;
    }
    setStatus('pending');
    timer = setTimeout(() => {
      timer = null;
      const latest = typeof getSave === 'function' ? getSave() : saveObj;
      void runPush(latest);
    }, debounceMs);
  };

  const syncNow = async (saveObj = null, opts = {}) => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    const target = saveObj || (typeof getSave === 'function' ? getSave() : null);
    return runPush(target, opts);
  };

  const checkOnBoot = async () => {
    const avail = getCloudAvailability(deps);
    if (!avail.available) {
      setStatus('offline');
      return { status: 'offline' };
    }
    const session = loadCloudSession(deps);
    if (!session) {
      setStatus('idle');
      return { status: 'signed_out' };
    }
    try {
      const res = await pullCloudSave({ mode, force: false }, deps);
      if (res.status === 'pulled') {
        setStatus('synced');
        if (typeof onAutoPull === 'function') onAutoPull(res);
      } else if (res.status === 'conflict') {
        setStatus('conflict');
        if (typeof onConflict === 'function') onConflict(res);
      } else {
        setStatus('synced');
      }
      return res;
    } catch (err) {
      setStatus('offline');
      return { status: 'error', error: err?.message || '無法連線雲端' };
    }
  };

  return {
    getStatus: () => status,
    getSession: () => loadCloudSession(deps),
    setStatus,
    markDirtyAndSchedule,
    syncNow,
    checkOnBoot,
    cancelPending,
  };
}
