import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CLOUD_SESSION_KEY,
  CLOUD_INVITE_QUOTA,
  CLOUD_MAX_ACTIVE_INVITES,
  CLOUD_MAX_PAYLOAD_BYTES,
  sha256Hex,
  validateHandle,
  validatePin,
  normalizeInviteCode,
  formatInviteCode,
  generateInviteCode,
  handleToAuthEmail,
  isFreshLocalSave,
  summarizeSaveForCompare,
  toFsFields,
  loadCloudSession,
  saveCloudSession,
  registerCloudAccount,
  loginCloudAccount,
  pushCloudSave,
  pullCloudSave,
  createInviteCode,
  logoutCloudAccount,
  createCloudSyncController,
} from '../../src/engine/cloudSave.js';
import { createDefaultSave } from '../../src/engine/storage.js';

function createMemStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    has: (k) => map.has(k),
  };
}

function makeRes(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

const TEST_CFG = { apiKey: 'test-api-key', projectId: 'test-project' };

function makeDeps(fetchImpl, extra = {}) {
  return {
    config: TEST_CFG,
    fetchImpl,
    localStore: extra.localStore || createMemStorage(),
    sessionStore: extra.sessionStore || createMemStorage(),
    now: extra.now || (() => 1_700_000_000_000),
    rng: extra.rng || (() => 0.1),
  };
}

function makeRemoteSaveDoc(overrides = {}) {
  const base = {
    handle: '小宇77',
    invitedBy: 'START1',
    inviteQuota: CLOUD_INVITE_QUOTA,
    invitesCreated: 0,
    isAdmin: false,
    maxLevel: 5,
    classicJson: JSON.stringify({ ...createDefaultSave(), level: 5, gold: 500 }),
    classicRev: 3,
    classicUpdatedAt: '2027-01-01T10:00:00.000Z',
    pvzJson: null,
    pvzRev: 0,
    pvzUpdatedAt: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  };
  return { fields: toFsFields(base) };
}

test('sha256Hex matches standard NIST vector and builds deterministic emails for Chinese handles', () => {
  assert.equal(
    sha256Hex('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
  const e1 = handleToAuthEmail('小宇AB');
  const e2 = handleToAuthEmail('  小宇ab  ');
  assert.equal(e1, e2);
  assert.match(e1, /^[0-9a-f]{32}@mtw\.local$/);
  assert.ok(e1.length <= 42);
});

test('validators enforce handle, 4-digit PIN, and invite code formats', () => {
  assert.equal(validateHandle(' 小宇77 '), '小宇77');
  assert.throws(() => validateHandle('A'), /2 到 12 個字/);
  assert.throws(() => validateHandle('1234567890123'), /2 到 12 個字/);

  assert.equal(validatePin('0428'), '0428');
  assert.equal(validatePin('20180428'), '20180428');
  assert.equal(validatePin('123456789012'), '123456789012');
  assert.throws(() => validatePin('123'), /4 到 12 個數字/);
  assert.throws(() => validatePin('1234567890123'), /4 到 12 個數字/);
  assert.throws(() => validatePin('12ab'), /4 到 12 個數字/);

  assert.equal(normalizeInviteCode('k7m-9p2'), 'K7M9P2');
  assert.equal(normalizeInviteCode('start1'), 'START1');
  assert.throws(() => normalizeInviteCode('!!'), /邀請碼格式/);

  assert.equal(formatInviteCode('K7M9P2'), 'K7M-9P2');
  const gen = generateInviteCode(() => 0);
  assert.match(gen, /^[A-Z2-9]{6}$/);
});

test('isFreshLocalSave detects untouched starter save vs progressed save', () => {
  const fresh = createDefaultSave();
  assert.equal(isFreshLocalSave(fresh), true);
  assert.equal(isFreshLocalSave({ ...fresh, level: 2 }), false);
  assert.equal(isFreshLocalSave({ ...fresh, stageStars: { 1: 1 } }), false);
  assert.equal(isFreshLocalSave({ ...fresh, gold: 200 }), false);
  assert.equal(isFreshLocalSave({ ...fresh, keyStats: { KeyA: { hits: 1, misses: 0 } } }), false);
  assert.deepEqual(summarizeSaveForCompare({ level: 4, gold: 320, stageStars: { 1: 3, 2: 2 }, pilotName: '阿凱' }), {
    level: 4,
    totalStars: 5,
    gold: 320,
    pilotName: '阿凱',
  });
});

test('registerCloudAccount runs atomic commit with quota 100 and rolls back Auth user if invite fails', async () => {
  const calls = [];
  const deps = makeDeps(async (url, opts) => {
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ url, method: opts.method, body });
    if (url.includes('accounts:signUp')) {
      return makeRes(200, { localId: 'uid-1', idToken: 'tok-1', refreshToken: 'ref-1', expiresIn: '3600' });
    }
    if (url.includes(':commit')) {
      return makeRes(200, { writeResults: [{}, {}] });
    }
    return makeRes(404, {});
  });

  const save = createDefaultSave();
  const res = await registerCloudAccount(
    { handle: '小宇77', pin: '1234', inviteCode: 'k7m-9p2', mode: 'classic', save, sharedDevice: false },
    deps
  );
  assert.equal(res.action, 'registered');
  assert.equal(res.session.profile.inviteQuota, CLOUD_INVITE_QUOTA);
  assert.equal(res.session.rev.classic, 1);
  assert.equal(deps.localStore.has(CLOUD_SESSION_KEY), true);
  assert.equal(deps.sessionStore.has(CLOUD_SESSION_KEY), false);

  const commitCall = calls.find((c) => c.url.includes(':commit'));
  assert.equal(commitCall.body.writes.length, 2);
  assert.equal(commitCall.body.writes[0].update.fields.usedBy.stringValue, 'uid-1');
  assert.equal(commitCall.body.writes[1].update.fields.inviteQuota.integerValue, '100');
  assert.equal(commitCall.body.writes[1].update.fields.invitesCreated.integerValue, '0');
  assert.equal(commitCall.body.writes[1].update.fields.isAdmin.booleanValue, false);

  // Invalid invite triggers rollback accounts:delete
  let deleted = false;
  const failDeps = makeDeps(async (url, opts) => {
    if (url.includes('accounts:signUp')) {
      return makeRes(200, { localId: 'uid-bad', idToken: 'tok-bad', refreshToken: 'ref-bad', expiresIn: '3600' });
    }
    if (url.includes(':commit')) {
      return makeRes(403, { error: { status: 'PERMISSION_DENIED' } });
    }
    if (url.includes('accounts:delete')) {
      deleted = JSON.parse(opts.body).idToken === 'tok-bad';
      return makeRes(200, {});
    }
    return makeRes(404, {});
  });

  await assert.rejects(
    () => registerCloudAccount({ handle: '新玩家', pin: '9999', inviteCode: 'BAD999', mode: 'classic', save }, failDeps),
    /邀請碼無效或已被使用/
  );
  assert.equal(deleted, true, 'must delete stranded Firebase Auth user when invite commit fails');
});

test('loginCloudAccount handles sharedDevice sessionStorage, auto_pull, conflict, and initial push', async () => {
  // 1. Fresh local -> auto_pull + sharedDevice stores ONLY in sessionStorage
  const deps1 = makeDeps(async (url) => {
    if (url.includes('accounts:signInWithPassword')) {
      return makeRes(200, { localId: 'uid-1', idToken: 'tok-1', refreshToken: 'ref-1', expiresIn: '3600' });
    }
    if (url.includes('/saves/uid-1')) return makeRes(200, makeRemoteSaveDoc());
    return makeRes(404, {});
  });
  const r1 = await loginCloudAccount(
    { handle: '小宇77', pin: '1234', mode: 'classic', localSave: createDefaultSave(), sharedDevice: true },
    deps1
  );
  assert.equal(r1.action, 'auto_pull');
  assert.equal(r1.remoteSave.level, 5);
  assert.equal(deps1.sessionStore.has(CLOUD_SESSION_KEY), true);
  assert.equal(deps1.localStore.has(CLOUD_SESSION_KEY), false);

  // 2. Progressed local differing from remote -> conflict
  const r2 = await loginCloudAccount(
    { handle: '小宇77', pin: '1234', mode: 'classic', localSave: { ...createDefaultSave(), level: 8, gold: 900 }, sharedDevice: false },
    makeDeps(async (url) => {
      if (url.includes('accounts:signInWithPassword')) {
        return makeRes(200, { localId: 'uid-1', idToken: 'tok-1', refreshToken: 'ref-1', expiresIn: '3600' });
      }
      if (url.includes('/saves/uid-1')) return makeRes(200, makeRemoteSaveDoc());
      return makeRes(404, {});
    })
  );
  assert.equal(r2.action, 'conflict');
  assert.equal(r2.remoteRev, 3);

  // 3. Empty PvZ slot on existing account -> pushes initial pvz save (rev 0 -> 1)
  let patchSent = false;
  const r3 = await loginCloudAccount(
    { handle: '小宇77', pin: '1234', mode: 'pvz', localSave: { ...createDefaultSave(), level: 2 } },
    makeDeps(async (url, opts) => {
      if (url.includes('accounts:signInWithPassword')) {
        return makeRes(200, { localId: 'uid-1', idToken: 'tok-1', refreshToken: 'ref-1', expiresIn: '3600' });
      }
      if (opts.method === 'GET' && url.includes('/saves/uid-1')) return makeRes(200, makeRemoteSaveDoc());
      if (opts.method === 'PATCH' && url.includes('pvzRev')) {
        patchSent = true;
        return makeRes(200, makeRemoteSaveDoc({ pvzRev: 1 }));
      }
      return makeRes(404, {});
    })
  );
  assert.equal(r3.action, 'pushed_initial');
  assert.equal(r3.remoteRev, 1);
  assert.equal(patchSent, true);
});

test('pushCloudSave enforces 32KB cap, refreshes expired token, and reports optimistic-lock conflicts', async () => {
  const localStore = createMemStorage();
  const baseSession = {
    uid: 'uid-1',
    handle: '小宇77',
    idToken: 'old-tok',
    refreshToken: 'ref-1',
    expiresAt: 1_700_000_000_000 - 10_000, // expired
    sharedDevice: false,
    rev: { classic: 2, pvz: 0 },
    dirty: { classic: true, pvz: false },
    lastSyncedAt: { classic: null, pvz: null },
    profile: { inviteQuota: 100, invitesCreated: 0, isAdmin: false, maxLevel: 4 },
  };
  saveCloudSession(baseSession, makeDeps(null, { localStore }));

  // Oversize payload rejected before hitting network
  let netCalled = false;
  await assert.rejects(
    () => pushCloudSave(
      { mode: 'classic', save: { level: 1, bloat: 'x'.repeat(CLOUD_MAX_PAYLOAD_BYTES) } },
      makeDeps(async () => { netCalled = true; return makeRes(200, {}); }, { localStore })
    ),
    /資料太大/
  );
  assert.equal(netCalled, false);

  // Expired token refreshed, then 403 triggers GET and conflict detection
  let refreshed = false;
  const conflictRes = await pushCloudSave(
    { mode: 'classic', save: { ...createDefaultSave(), level: 4 } },
    makeDeps(async (url, opts) => {
      if (url.includes('securetoken.googleapis.com')) {
        refreshed = true;
        return makeRes(200, { id_token: 'new-tok', refresh_token: 'ref-2', expires_in: '3600' });
      }
      if (opts.method === 'PATCH') {
        assert.equal(opts.headers.Authorization, 'Bearer new-tok');
        return makeRes(403, { error: { status: 'PERMISSION_DENIED' } });
      }
      if (opts.method === 'GET') {
        return makeRes(200, makeRemoteSaveDoc({ classicRev: 5 }));
      }
      return makeRes(404, {});
    }, { localStore })
  );
  assert.equal(refreshed, true);
  assert.equal(conflictRes.status, 'conflict');
  assert.equal(conflictRes.remoteRev, 5);

  // Force overwrite uses knownRemoteRev + 1
  const forceRes = await pushCloudSave(
    { mode: 'classic', save: { ...createDefaultSave(), level: 4 }, force: true, knownRemoteRev: 5 },
    makeDeps(async (url, opts) => {
      const body = JSON.parse(opts.body);
      assert.equal(body.fields.classicRev.integerValue, '6');
      return makeRes(200, makeRemoteSaveDoc({ classicRev: 6 }));
    }, { localStore })
  );
  assert.equal(forceRes.status, 'saved');
  assert.equal(forceRes.rev, 6);
  assert.equal(loadCloudSession(makeDeps(null, { localStore })).rev.classic, 6);
});

test('pullCloudSave auto-pulls when clean and flags conflict when dirty', async () => {
  const localStore = createMemStorage();
  saveCloudSession({
    uid: 'uid-1',
    handle: '小宇77',
    idToken: 'tok-1',
    refreshToken: 'ref-1',
    expiresAt: 1_700_000_999_000,
    sharedDevice: false,
    rev: { classic: 1, pvz: 0 },
    dirty: { classic: false, pvz: false },
    lastSyncedAt: { classic: null, pvz: null },
    profile: { inviteQuota: 100, invitesCreated: 0, isAdmin: false, maxLevel: 1 },
  }, makeDeps(null, { localStore }));

  const cleanPull = await pullCloudSave(
    { mode: 'classic' },
    makeDeps(async () => makeRes(200, makeRemoteSaveDoc({ classicRev: 3 })), { localStore })
  );
  assert.equal(cleanPull.status, 'pulled');
  assert.equal(cleanPull.remoteRev, 3);

  // Mark dirty and remote ahead -> conflict
  const cur = loadCloudSession(makeDeps(null, { localStore }));
  saveCloudSession({ ...cur, dirty: { ...cur.dirty, classic: true } }, makeDeps(null, { localStore }));
  const dirtyPull = await pullCloudSave(
    { mode: 'classic' },
    makeDeps(async () => makeRes(200, makeRemoteSaveDoc({ classicRev: 6 })), { localStore })
  );
  assert.equal(dirtyPull.status, 'conflict');
  assert.equal(dirtyPull.remoteRev, 6);
});

test('createInviteCode enforces level 3 unlock, 3 unused cap, quota 100, and atomic increment', async () => {
  const localStore = createMemStorage();
  const baseDeps = { localStore };
  saveCloudSession({
    uid: 'uid-1',
    handle: '小宇77',
    idToken: 'tok-1',
    refreshToken: 'ref-1',
    expiresAt: 1_700_000_999_000,
    sharedDevice: false,
    rev: { classic: 1, pvz: 0 },
    dirty: { classic: false, pvz: false },
    lastSyncedAt: { classic: null, pvz: null },
    profile: { inviteQuota: 100, invitesCreated: 0, isAdmin: false, maxLevel: 2 },
  }, makeDeps(null, baseDeps));

  // Level 2 blocked
  await assert.rejects(
    () => createInviteCode({ mode: 'classic', currentSave: { ...createDefaultSave(), level: 2 } }, makeDeps(async () => makeRes(200, {}), baseDeps)),
    /3 級就能產生邀請碼/
  );

  // 3 unused codes blocked
  await assert.rejects(
    () => createInviteCode(
      { mode: 'classic', currentSave: { ...createDefaultSave(), level: 5 } },
      makeDeps(async (url, opts) => {
        if (opts.method === 'PATCH') return makeRes(200, makeRemoteSaveDoc({ classicRev: 2, maxLevel: 5 }));
        if (opts.method === 'GET') return makeRes(200, makeRemoteSaveDoc({ maxLevel: 5, invitesCreated: 3 }));
        if (url.includes(':runQuery')) {
          return makeRes(200, [
            { document: { name: 'projects/p/databases/(default)/documents/invites/AAA222', fields: toFsFields({ createdBy: 'uid-1', createdAt: '2027-01-01', usedBy: null }) } },
            { document: { name: 'projects/p/databases/(default)/documents/invites/BBB333', fields: toFsFields({ createdBy: 'uid-1', createdAt: '2027-01-02', usedBy: null }) } },
            { document: { name: 'projects/p/databases/(default)/documents/invites/CCC444', fields: toFsFields({ createdBy: 'uid-1', createdAt: '2027-01-03', usedBy: null }) } },
          ]);
        }
        return makeRes(404, {});
      }, baseDeps)
    ),
    new RegExp(`已有 ${CLOUD_MAX_ACTIVE_INVITES} 組未領用的邀請碼`)
  );

  // Quota exhausted blocked
  await assert.rejects(
    () => createInviteCode(
      { mode: 'classic', currentSave: { ...createDefaultSave(), level: 5 } },
      makeDeps(async (url, opts) => {
        if (opts.method === 'GET') return makeRes(200, makeRemoteSaveDoc({ maxLevel: 5, invitesCreated: 100 }));
        if (url.includes(':runQuery')) return makeRes(200, []);
        return makeRes(404, {});
      }, baseDeps)
    ),
    /額度已用完/
  );

  // Success path: atomic commit bumps invitesCreated
  let committed = null;
  const created = await createInviteCode(
    { mode: 'classic', currentSave: { ...createDefaultSave(), level: 5 } },
    makeDeps(async (url, opts) => {
      if (opts.method === 'GET') return makeRes(200, makeRemoteSaveDoc({ maxLevel: 5, invitesCreated: 1 }));
      if (url.includes(':runQuery')) return makeRes(200, []);
      if (url.includes(':commit')) {
        committed = JSON.parse(opts.body);
        return makeRes(200, { writeResults: [{}, {}] });
      }
      return makeRes(404, {});
    }, baseDeps)
  );
  assert.match(created.formattedCode, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  assert.equal(created.invitesCreated, 2);
  assert.equal(created.remaining, 98);
  assert.equal(committed.writes[0].update.fields.invitesCreated.integerValue, '2');
  assert.equal(committed.writes[1].currentDocument.exists, false);
});

test('logoutCloudAccount uploads before clearing and refuses to clear when upload fails', async () => {
  const localStore = createMemStorage();
  saveCloudSession({
    uid: 'uid-1',
    handle: '小宇77',
    idToken: 'tok-1',
    refreshToken: 'ref-1',
    expiresAt: 1_700_000_999_000,
    sharedDevice: false,
    rev: { classic: 2, pvz: 0 },
    dirty: { classic: true, pvz: false },
    lastSyncedAt: { classic: null, pvz: null },
    profile: { inviteQuota: 100, invitesCreated: 0, isAdmin: false, maxLevel: 3 },
  }, makeDeps(null, { localStore }));

  const failOut = await logoutCloudAccount(
    { mode: 'classic', save: createDefaultSave(), uploadFirst: true },
    makeDeps(async () => { throw new Error('offline'); }, { localStore })
  );
  assert.equal(failOut.ok, false);
  assert.equal(localStore.has(CLOUD_SESSION_KEY), true, 'must keep session when upload fails');

  const okOut = await logoutCloudAccount(
    { mode: 'classic', save: createDefaultSave(), uploadFirst: true },
    makeDeps(async () => makeRes(200, makeRemoteSaveDoc({ classicRev: 3 })), { localStore })
  );
  assert.equal(okOut.ok, true);
  assert.equal(localStore.has(CLOUD_SESSION_KEY), false);
});

test('createCloudSyncController debounces lobby writes and serializes rapid pushes without self-conflict', async () => {
  const localStore = createMemStorage();
  const depsBase = { localStore };
  saveCloudSession({
    uid: 'uid-1',
    handle: '小宇77',
    idToken: 'tok-1',
    refreshToken: 'ref-1',
    expiresAt: 1_700_000_999_000,
    sharedDevice: false,
    rev: { classic: 1, pvz: 0 },
    dirty: { classic: false, pvz: false },
    lastSyncedAt: { classic: null, pvz: null },
    profile: { inviteQuota: 100, invitesCreated: 0, isAdmin: false, maxLevel: 3 },
  }, makeDeps(null, depsBase));

  const revsSent = [];
  let currentSave = { ...createDefaultSave(), level: 3, gold: 100 };
  const ctrl = createCloudSyncController(
    {
      mode: 'classic',
      getSave: () => currentSave,
      debounceMs: 25,
    },
    makeDeps(async (url, opts) => {
      const body = JSON.parse(opts.body);
      const rev = Number(body.fields.classicRev.integerValue);
      revsSent.push(rev);
      await new Promise((r) => setTimeout(r, 10));
      return makeRes(200, makeRemoteSaveDoc({ classicRev: rev }));
    }, depsBase)
  );

  // Rapid debounced writes collapse into 1 PATCH
  ctrl.markDirtyAndSchedule(currentSave);
  currentSave = { ...currentSave, gold: 200 };
  ctrl.markDirtyAndSchedule(currentSave);
  currentSave = { ...currentSave, gold: 300 };
  ctrl.markDirtyAndSchedule(currentSave);
  await new Promise((r) => setTimeout(r, 70));
  assert.deepEqual(revsSent, [2]);

  // Rapid immediate writes serialize cleanly (rev 3 then rev 4, zero duplicate rev)
  ctrl.markDirtyAndSchedule(currentSave, { immediate: true });
  ctrl.markDirtyAndSchedule({ ...currentSave, gold: 400 }, { immediate: true });
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(revsSent, [2, 3, 4]);

  // Unconfigured controller is a calm no-op
  const offlineCtrl = createCloudSyncController(
    { mode: 'classic', getSave: () => currentSave },
    { config: { apiKey: '', projectId: '' }, localStore: createMemStorage(), sessionStore: createMemStorage() }
  );
  assert.equal(offlineCtrl.getStatus(), 'offline');
  assert.equal((await offlineCtrl.checkOnBoot()).status, 'offline');
});

test('globalThis.fetch is bound to globalThis so browsers do not throw Illegal invocation', async () => {
  const prevFetch = globalThis.fetch;
  globalThis.fetch = function strictBrowserFetch(url) {
    if (this !== globalThis) {
      throw new TypeError("Failed to execute 'fetch' on 'Window': Illegal invocation");
    }
    if (String(url).includes('accounts:signUp')) {
      return Promise.resolve(makeRes(200, { localId: 'uid-b', idToken: 'tok-b', refreshToken: 'ref-b', expiresIn: '3600' }));
    }
    if (String(url).includes(':commit')) {
      return Promise.resolve(makeRes(200, { writeResults: [{}, {}] }));
    }
    if (String(url).includes('accounts:signInWithPassword')) {
      return Promise.resolve(makeRes(200, { localId: 'uid-b', idToken: 'tok-b', refreshToken: 'ref-b', expiresIn: '3600' }));
    }
    if (String(url).includes('/saves/uid-b')) {
      return Promise.resolve(makeRes(200, makeRemoteSaveDoc()));
    }
    return Promise.resolve(makeRes(404, {}));
  };

  try {
    const baseDeps = {
      config: TEST_CFG,
      localStore: createMemStorage(),
      sessionStore: createMemStorage(),
      now: () => 1_700_000_000_000,
    };
    const reg = await registerCloudAccount(
      { handle: '瀏覽器測試', pin: '1234', inviteCode: 'START1', mode: 'classic', save: createDefaultSave() },
      baseDeps
    );
    assert.equal(reg.action, 'registered');

    const login = await loginCloudAccount(
      { handle: '瀏覽器測試', pin: '1234', mode: 'classic', localSave: createDefaultSave() },
      baseDeps
    );
    assert.equal(login.action, 'auto_pull');
  } finally {
    globalThis.fetch = prevFetch;
  }
});
