(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;

  var STORAGE_KEYS = {
    DATA: 'quizflow_v1_data',
    SESSION: 'quizflow_v1_session',
    THEME: 'quizflow_v1_theme',
    LOCKOUT: 'quizflow_v1_lockout',
    GH_CONFIG: 'quizflow_v1_gh_config',
    GH_TOKEN: 'quizflow_v1_gh_token',
    GH_META: 'quizflow_v1_gh_meta',
    SB_CONFIG: 'quizflow_v1_sb_config'
  };

  var RESERVED_USERNAMES = ['admin', 'root', 'system', 'administrator', 'support', 'moderator', 'null', 'undefined'];
  var DEFAULT_CATEGORIES = ['Tin học', 'Tiếng Anh', 'Toán học', 'Lịch sử', 'Khoa học', 'Tổng hợp'];

  var state = null;
  var memorySession = null;
  var mode = 'local'; // 'local' | 'server' | 'supabase'
  var listeners = [];
  var channel = null;
  var pollTimer = null;
  var ghPollTimer = null;
  var sbPollTimer = null;
  var repoGhConfig = null;
  var repoSbConfig = null;
  var initialized = false;

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function sanitizeUser(u) {
    if (!u) return null;
    var copy = clone(u);
    delete copy.passwordHash;
    delete copy.passwordSalt;
    return copy;
  }

  function emptyState() {
    return {
      version: 0,
      users: [],
      quizzes: [],
      attempts: [],
      bookmarks: {},
      notifications: []
    };
  }

  function loadLocalData() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEYS.DATA);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.quizzes)) {
          parsed.attempts = Array.isArray(parsed.attempts) ? parsed.attempts : [];
          parsed.bookmarks = parsed.bookmarks && typeof parsed.bookmarks === 'object' ? parsed.bookmarks : {};
          parsed.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
          parsed.version = Number(parsed.version) || 1;
          return parsed;
        }
      }
    } catch (err) {
      // Ignore storage parse error and fall back to seed
    }
    var seeded = QF.seed.getInitialData();
    saveLocalData(seeded, false);
    return seeded;
  }

  function saveLocalData(nextData, shouldBroadcast) {
    state = nextData;
    try {
      global.localStorage.setItem(STORAGE_KEYS.DATA, JSON.stringify(state));
    } catch (err) {
      // Quota or private mode fallback: keep in memory
    }
    if (shouldBroadcast && channel) {
      try {
        channel.postMessage({ type: 'sync', version: state.version, timestamp: Date.now() });
      } catch (err) {
        // Ignore broadcast errors
      }
    }
  }

  function notifyListeners(event) {
    listeners.forEach(function (fn) {
      try {
        fn(event);
      } catch (err) {
        // Keep other listeners running
      }
    });
  }

  function detectNewPublishedQuizzes(prevData, nextData) {
    if (!prevData || !nextData) return [];
    var prevPublishedMap = {};
    (prevData.quizzes || []).forEach(function (q) {
      if (q.status === 'published') {
        prevPublishedMap[q.id] = q.publishedAt || q.updatedAt;
      }
    });
    return (nextData.quizzes || []).filter(function (q) {
      return q.status === 'published' && !prevPublishedMap[q.id];
    });
  }

  function getSession() {
    var raw = null;
    var sourceStorage = null;
    try {
      raw = global.sessionStorage.getItem(STORAGE_KEYS.SESSION);
      if (raw) sourceStorage = global.sessionStorage;
      if (!raw) {
        raw = global.localStorage.getItem(STORAGE_KEYS.SESSION);
        if (raw) sourceStorage = global.localStorage;
      }
      var parsed = raw ? JSON.parse(raw) : memorySession;
      if (!parsed || !parsed.userId) return null;
      if (parsed.expiresAt && Date.now() > Number(parsed.expiresAt)) {
        if (sourceStorage) sourceStorage.removeItem(STORAGE_KEYS.SESSION);
        memorySession = null;
        return null;
      }
      return parsed;
    } catch (err) {
      return memorySession;
    }
  }

  function setSession(sessionObj, remember, silent) {
    remember = true; // luôn giữ đăng nhập cho đến khi bấm Đăng xuất
    var ttlMs = 365 * 24 * 3600 * 1000;
    var payload = Object.assign({}, sessionObj, {
      remember: Boolean(remember),
      expiresAt: sessionObj.expiresAt || (Date.now() + ttlMs)
    });
    memorySession = payload;
    try {
      global.localStorage.removeItem(STORAGE_KEYS.SESSION);
      global.sessionStorage.removeItem(STORAGE_KEYS.SESSION);
      if (remember) {
        global.localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(payload));
      } else {
        global.sessionStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(payload));
      }
    } catch (err) {
      // Ignore storage failures
    }
    if (!silent) {
      notifyListeners({ type: 'session' });
    }
  }

  function clearSession(isExpired) {
    memorySession = null;
    try {
      global.localStorage.removeItem(STORAGE_KEYS.SESSION);
      global.sessionStorage.removeItem(STORAGE_KEYS.SESSION);
    } catch (err) {
      // Ignore
    }
    notifyListeners({ type: 'session', expired: Boolean(isExpired) });
  }

  async function logout() {
    var session = getSession();
    if (mode === 'server') {
      try {
        await apiFetch('/api/auth/logout', { method: 'POST', body: {} });
      } catch (err) {
        // Ignore network errors during logout
      }
      state = emptyState();
    } else if (mode === 'supabase') {
      try {
        if (session && session.token) {
          await sbRpc('qf_logout', { p_token: session.token });
        }
      } catch (err) {
        // Ignore network errors during logout
      }
      state = emptyState();
    }
    clearSession(false);
  }

  function getLockoutMap() {
    try {
      var raw = global.sessionStorage.getItem(STORAGE_KEYS.LOCKOUT);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      return {};
    }
  }

  function saveLockoutMap(map) {
    try {
      global.sessionStorage.setItem(STORAGE_KEYS.LOCKOUT, JSON.stringify(map));
    } catch (err) {
      // Ignore
    }
  }

  function assertNotLockedOut(identifier) {
    var map = getLockoutMap();
    var rec = map[identifier];
    if (!rec) return;
    if (rec.lockedUntil && Date.now() < rec.lockedUntil) {
      var secs = Math.ceil((rec.lockedUntil - Date.now()) / 1000);
      throw new Error('Bạn đã nhập sai quá nhiều lần. Vui lòng thử lại sau ' + secs + ' giây.');
    }
  }

  function recordLoginFailure(identifier) {
    var map = getLockoutMap();
    var now = Date.now();
    var rec = map[identifier];
    if (!rec || (now - rec.firstFailedAt) > 5 * 60 * 1000) {
      rec = { count: 1, firstFailedAt: now, lockedUntil: 0 };
    } else {
      rec.count += 1;
      if (rec.count >= 5) {
        rec.lockedUntil = now + 30 * 1000;
        rec.count = 0;
      }
    }
    map[identifier] = rec;
    saveLockoutMap(map);
  }

  function clearLoginFailures(identifier) {
    var map = getLockoutMap();
    if (map[identifier]) {
      delete map[identifier];
      saveLockoutMap(map);
    }
  }

  function getTheme() {
    try {
      var t = global.localStorage.getItem(STORAGE_KEYS.THEME);
      return t === 'dark' ? 'dark' : 'light';
    } catch (err) {
      return 'light';
    }
  }

  function setTheme(theme) {
    try {
      global.localStorage.setItem(STORAGE_KEYS.THEME, theme);
    } catch (err) {
      // Ignore
    }
  }

  async function apiFetch(path, options) {
    var opts = options || {};
    var headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
    var session = getSession();
    if (session && session.token) {
      headers['Authorization'] = 'Bearer ' + session.token;
    }

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timeoutId = controller
      ? global.setTimeout(function () { controller.abort(); }, opts.timeoutMs || 5000)
      : null;

    try {
      var res = await fetch(path, {
        method: opts.method || 'GET',
        headers: headers,
        credentials: 'same-origin',
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: controller ? controller.signal : undefined
      });
      if (timeoutId) global.clearTimeout(timeoutId);

      var data = await res.json().catch(function () { return {}; });
      if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/register' && path !== '/api/auth/logout') {
        state = emptyState();
        clearSession(true);
      }
      if (!res.ok) {
        var error = new Error(data.error || ('HTTP ' + res.status));
        error.status = res.status;
        throw error;
      }
      return data;
    } catch (err) {
      if (timeoutId) global.clearTimeout(timeoutId);
      throw err;
    }
  }

  async function syncFromServer(isPoll) {
    var currentVersion = state ? state.version : 0;
    var url = isPoll ? '/api/state?version=' + encodeURIComponent(currentVersion) : '/api/state';
    var res = await apiFetch(url, { timeoutMs: 3000 });
    if (res && res.unchanged) return false;
    if (res && res.data) {
      var prev = state;
      state = res.data;
      var newQuizzes = isPoll ? detectNewPublishedQuizzes(prev, state) : [];
      if (isPoll) {
        notifyListeners({ type: 'sync', newQuizzes: newQuizzes });
      }
      return true;
    }
    return false;
  }

  function handleExternalLocalSync() {
    var prev = state;
    var next = loadLocalData();
    if (!prev || next.version !== prev.version || JSON.stringify(next.quizzes) !== JSON.stringify(prev.quizzes)) {
      state = next;
      var newQuizzes = detectNewPublishedQuizzes(prev, state);
      notifyListeners({ type: 'sync', newQuizzes: newQuizzes });
    }
  }

  /* ------------------------------------------------------------------------
     GitHub Pages Live Sync (Computer A -> GitHub Repo -> Computer B)
     ------------------------------------------------------------------------ */
  function utf8ToBase64(str) {
    if (typeof TextEncoder !== 'undefined') {
      var bytes = new TextEncoder().encode(String(str));
      var bin = '';
      for (var i = 0; i < bytes.length; i++) {
        bin += String.fromCharCode(bytes[i]);
      }
      return btoa(bin);
    }
    return btoa(unescape(encodeURIComponent(String(str))));
  }

  function base64ToUtf8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    var bin = atob(clean);
    if (typeof TextDecoder !== 'undefined') {
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    }
    return decodeURIComponent(escape(bin));
  }

  function inferGitHubFromLocation() {
    if (!global.location || !global.location.hostname) return {};
    var host = global.location.hostname.toLowerCase();
    if (host.slice(-10) !== '.github.io') return {};
    var owner = host.slice(0, -10);
    var parts = (global.location.pathname || '/').split('/').filter(Boolean);
    var repo = parts[0] || (owner + '.github.io');
    return { owner: owner, repo: repo };
  }

  async function loadRepoGhConfig() {
    if (!global.location || (global.location.protocol !== 'http:' && global.location.protocol !== 'https:')) {
      return;
    }
    try {
      var res = await fetch('data/github-config.json?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        var json = await res.json();
        if (json && typeof json === 'object') {
          repoGhConfig = json;
        }
      }
    } catch (err) {
      // Optional file
    }
  }

  function getGitHubConfig() {
    var inferred = inferGitHubFromLocation();
    var saved = {};
    try {
      var raw = global.localStorage.getItem(STORAGE_KEYS.GH_CONFIG);
      if (raw) saved = JSON.parse(raw) || {};
    } catch (err) {
      saved = {};
    }
    var repoCfg = repoGhConfig || {};
    return {
      owner: (saved.owner || repoCfg.owner || inferred.owner || '').trim(),
      repo: (saved.repo || repoCfg.repo || inferred.repo || '').trim(),
      branch: (saved.branch || repoCfg.branch || 'main').trim(),
      path: (saved.path || repoCfg.path || 'data/public-quizzes.json').trim().replace(/^\/+/, ''),
      autoSync: saved.autoSync !== undefined ? Boolean(saved.autoSync) : (repoCfg.autoSync !== false)
    };
  }

  function getGitHubToken() {
    try {
      return global.localStorage.getItem(STORAGE_KEYS.GH_TOKEN) || '';
    } catch (err) {
      return '';
    }
  }

  function saveGitHubConfig(cfg, token) {
    try {
      global.localStorage.setItem(STORAGE_KEYS.GH_CONFIG, JSON.stringify({
        owner: String(cfg.owner || '').trim(),
        repo: String(cfg.repo || '').trim(),
        branch: String(cfg.branch || 'main').trim() || 'main',
        path: String(cfg.path || 'data/public-quizzes.json').trim().replace(/^\/+/, '') || 'data/public-quizzes.json',
        autoSync: cfg.autoSync !== false
      }));
      if (typeof token === 'string' && token.trim()) {
        global.localStorage.setItem(STORAGE_KEYS.GH_TOKEN, token.trim());
      }
    } catch (err) {
      // Ignore
    }
  }

  function clearGitHubToken() {
    try {
      global.localStorage.removeItem(STORAGE_KEYS.GH_TOKEN);
    } catch (err) {
      // Ignore
    }
  }

  function getGitHubMeta() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEYS.GH_META);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      return {};
    }
  }

  function setGitHubMeta(patch) {
    try {
      var next = Object.assign({}, getGitHubMeta(), patch);
      global.localStorage.setItem(STORAGE_KEYS.GH_META, JSON.stringify(next));
    } catch (err) {
      // Ignore
    }
  }

  function isGitHubConfigured() {
    var cfg = getGitHubConfig();
    return Boolean(cfg.owner && cfg.repo);
  }

  function isGitHubPushEnabled() {
    return Boolean(isGitHubConfigured() && getGitHubToken());
  }

  async function pullFromGitHub(options) {
    var opts = options || {};
    if (mode === 'server') return { ok: false, skipped: true };

    var cfg = getGitHubConfig();
    var token = getGitHubToken();
    var remoteData = null;

    if (cfg.owner && cfg.repo) {
      var apiUrl = 'https://api.github.com/repos/' +
        encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) +
        '/contents/' + cfg.path.split('/').map(encodeURIComponent).join('/') +
        '?ref=' + encodeURIComponent(cfg.branch) + '&t=' + Date.now();
      var headers = {};
      if (token) headers['Authorization'] = 'Bearer ' + token;

      try {
        var apiRes = await fetch(apiUrl, { headers: headers, cache: 'no-store' });
        if (apiRes.ok) {
          var apiJson = await apiRes.json();
          if (apiJson && apiJson.content) {
            remoteData = JSON.parse(base64ToUtf8(apiJson.content));
          }
        }
      } catch (err) {
        // Fall through to raw.githubusercontent.com fallback
      }

      if (!remoteData) {
        var rawUrl = 'https://raw.githubusercontent.com/' +
          encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/' +
          encodeURIComponent(cfg.branch) + '/' + cfg.path.split('/').map(encodeURIComponent).join('/') +
          '?t=' + Date.now();
        try {
          var rawRes = await fetch(rawUrl, { cache: 'no-store' });
          if (rawRes.ok) {
            remoteData = await rawRes.json();
          }
        } catch (err2) {
          // Fall through to static file fallback
        }
      }
    }

    if (!remoteData && global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:')) {
      try {
        var staticRes = await fetch(cfg.path + '?t=' + Date.now(), { cache: 'no-store' });
        if (staticRes.ok) {
          remoteData = await staticRes.json();
        }
      } catch (err) {
        // Ignore
      }
    }

    if (!remoteData || !Array.isArray(remoteData.quizzes)) {
      if (!opts.silent) {
        throw new Error('Không tìm thấy dữ liệu bài ôn tập trên GitHub (hãy kiểm tra Owner/Repo/Branch hoặc đẩy bài từ máy Developer trước).');
      }
      return { ok: false, skipped: true };
    }

    var remoteVer = Number(remoteData.version) || 1;
    if (remoteVer <= 1 && remoteData.quizzes.length === 0) {
      return { ok: true, skipped: true, count: 0, newCount: 0 };
    }

    var prev = clone(state);
    var meta = getGitHubMeta();
    var remotePublished = remoteData.quizzes.map(function (q) {
      return Object.assign({}, q, { status: 'published' });
    });

    if (meta.lastPullVersion === remoteVer && !opts.force) {
      return { ok: true, unchanged: true, count: remotePublished.length, newCount: 0 };
    }

    var localDrafts = (state.quizzes || []).filter(function (q) { return q.status !== 'published'; });
    var next = clone(state);
    next.quizzes = remotePublished.concat(localDrafts);

    var newQuizzes = detectNewPublishedQuizzes(prev, next);
    if (newQuizzes.length > 0) {
      var nowIso = new Date().toISOString();
      newQuizzes.forEach(function (nq) {
        var existsNotif = next.notifications.some(function (n) { return n.quizId === nq.id; });
        if (!existsNotif) {
          next.notifications.unshift({
            id: U.uid('notif'),
            type: 'new_quiz',
            quizId: nq.id,
            title: 'Bài ôn tập mới: ' + nq.title,
            authorName: nq.authorName || 'Developer',
            createdAt: nq.publishedAt || nowIso,
            readBy: []
          });
        }
      });
      next.notifications = next.notifications.slice(0, 30);
    }

    next.version += 1;
    saveLocalData(next, false);
    setGitHubMeta({
      lastPullVersion: remoteVer,
      lastPullAt: new Date().toISOString(),
      lastSyncError: ''
    });

    notifyListeners({ type: 'sync', newQuizzes: opts.silent === false ? newQuizzes : (prev ? newQuizzes : []) });
    return { ok: true, count: remotePublished.length, newCount: newQuizzes.length };
  }

  async function pushToGitHub() {
    var cfg = getGitHubConfig();
    var token = getGitHubToken();
    if (!cfg.owner || !cfg.repo) {
      throw new Error('Chưa cấu hình GitHub Owner và Tên Repository.');
    }
    if (!token) {
      throw new Error('Chưa nhập GitHub Token (PAT).');
    }

    var apiUrl = 'https://api.github.com/repos/' +
      encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) +
      '/contents/' + cfg.path.split('/').map(encodeURIComponent).join('/');

    var publishedQuizzes = (state ? state.quizzes : []).filter(function (q) {
      return q.status === 'published';
    });

    var versionNum = Date.now();
    var payloadObj = {
      version: versionNum,
      updatedAt: new Date().toISOString(),
      quizzes: publishedQuizzes
    };
    var encodedContent = utf8ToBase64(JSON.stringify(payloadObj, null, 2));

    async function getCurrentSha() {
      var res = await fetch(apiUrl + '?ref=' + encodeURIComponent(cfg.branch) + '&t=' + Date.now(), {
        headers: { 'Authorization': 'Bearer ' + token },
        cache: 'no-store'
      });
      if (res.status === 404) return null;
      if (res.status === 401 || res.status === 403) {
        throw new Error('GitHub Token không hợp lệ hoặc chưa cấp quyền Contents: Read and Write cho repository này.');
      }
      if (!res.ok) {
        throw new Error('Không thể kiểm tra file trên GitHub (HTTP ' + res.status + ').');
      }
      var data = await res.json();
      return data.sha || null;
    }

    async function putFile(sha) {
      var body = {
        message: 'QuizFlow: đồng bộ ' + publishedQuizzes.length + ' bài ôn tập công khai',
        content: encodedContent,
        branch: cfg.branch
      };
      if (sha) body.sha = sha;

      return fetch(apiUrl, {
        method: 'PUT',
        headers: {
          'Authorization': 'Bearer ' + token,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
    }

    var sha = await getCurrentSha();
    var putRes = await putFile(sha);
    if (putRes.status === 409) {
      sha = await getCurrentSha();
      putRes = await putFile(sha);
    }

    if (!putRes.ok) {
      var errData = await putRes.json().catch(function () { return {}; });
      var errMsg = errData.message || ('Lỗi đồng bộ GitHub (HTTP ' + putRes.status + ')');
      if (putRes.status === 401 || putRes.status === 403) {
        errMsg = 'GitHub Token không hợp lệ hoặc thiếu quyền ghi (Contents: Read and Write).';
      }
      setGitHubMeta({ lastSyncError: errMsg });
      throw new Error(errMsg);
    }

    setGitHubMeta({
      lastPullVersion: versionNum,
      lastPushAt: new Date().toISOString(),
      lastSyncError: ''
    });
    return { ok: true, count: publishedQuizzes.length };
  }

  /* ------------------------------------------------------------------------
     Supabase Cloud Sync
     ------------------------------------------------------------------------ */
  function normalizeSbUrl(url) {
    return String(url || '').trim().replace(/\/+$/, '');
  }

  async function loadRepoSbConfig() {
    if (!global.location || (global.location.protocol !== 'http:' && global.location.protocol !== 'https:')) {
      return null;
    }
    try {
      var res = await fetch('./data/supabase-config.json?t=' + Date.now(), { cache: 'no-store' });
      if (!res.ok) return null;
      var data = await res.json();
      if (data && data.url && data.anonKey) {
        repoSbConfig = {
          url: normalizeSbUrl(data.url),
          anonKey: String(data.anonKey).trim()
        };
        return repoSbConfig;
      }
    } catch (err) {
      // Ignore if not present
    }
    return null;
  }

  function getSupabaseConfig() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEYS.SB_CONFIG);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.url && parsed.anonKey) {
          return {
            url: normalizeSbUrl(parsed.url),
            anonKey: String(parsed.anonKey).trim(),
            source: 'local'
          };
        }
      }
    } catch (err) {
      // Ignore storage errors
    }
    if (repoSbConfig && repoSbConfig.url && repoSbConfig.anonKey) {
      return {
        url: repoSbConfig.url,
        anonKey: repoSbConfig.anonKey,
        source: 'repo'
      };
    }
    return { url: '', anonKey: '', source: '' };
  }

  function isSupabaseConfigured() {
    var cfg = getSupabaseConfig();
    return Boolean(cfg.url && cfg.anonKey);
  }

  function startSupabasePolling() {
    if (sbPollTimer) return;
    sbPollTimer = global.setInterval(function () {
      if (mode !== 'supabase' || !getSession()) return;
      syncFromSupabase(true).catch(function () {
        // Ignore transient poll errors
      });
    }, 8000);
  }

  function saveSupabaseConfig(url, anonKey) {
    var cleanUrl = normalizeSbUrl(url);
    var cleanKey = String(anonKey || '').trim();
    if (!cleanUrl || !cleanKey) {
      throw new Error('Vui lòng nhập đầy đủ Supabase Project URL và Anon Key.');
    }
    try {
      global.localStorage.setItem(STORAGE_KEYS.SB_CONFIG, JSON.stringify({
        url: cleanUrl,
        anonKey: cleanKey
      }));
    } catch (err) {
      throw new Error('Không thể lưu cấu hình Supabase vào trình duyệt.');
    }
    if (mode !== 'server') {
      mode = 'supabase';
      state = emptyState();
      startSupabasePolling();
      notifyListeners({ type: 'sync', newQuizzes: [] });
    }
    return { url: cleanUrl, anonKey: cleanKey };
  }

  function clearSupabaseConfig() {
    try {
      global.localStorage.removeItem(STORAGE_KEYS.SB_CONFIG);
    } catch (err) {
      // Ignore
    }
    if (!isSupabaseConfigured() && mode === 'supabase') {
      if (sbPollTimer) {
        global.clearInterval(sbPollTimer);
        sbPollTimer = null;
      }
      mode = 'local';
      state = loadLocalData();
      notifyListeners({ type: 'sync', newQuizzes: [] });
    }
  }

  async function sbRpc(fnName, params, overrideCfg) {
    var cfg = overrideCfg || getSupabaseConfig();
    if (!cfg || !cfg.url || !cfg.anonKey) {
      throw new Error('Chưa cấu hình Supabase.');
    }
    var endpoint = normalizeSbUrl(cfg.url) + '/rest/v1/rpc/' + encodeURIComponent(fnName);
    var headers = {
      'Content-Type': 'application/json',
      'apikey': cfg.anonKey
    };
    if (cfg.anonKey.indexOf('eyJ') === 0) {
      headers['Authorization'] = 'Bearer ' + cfg.anonKey;
    }
    var res = await fetch(endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(params || {})
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) {
      var errMsg = (data && (data.message || data.error || data.hint)) || ('Lỗi Supabase (HTTP ' + res.status + ')');
      if (res.status === 401 || res.status === 403) {
        errMsg = 'Supabase Anon Key không hợp lệ hoặc bị từ chối quyền truy cập.';
      }
      if (!overrideCfg && fnName !== 'qf_login' && fnName !== 'qf_register' && (errMsg.indexOf('Phiên đăng nhập') !== -1 || errMsg.indexOf('hết hạn') !== -1)) {
        state = emptyState();
        clearSession(true);
      }
      var err = new Error(errMsg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async function testSupabaseConnection(url, anonKey) {
    var cleanUrl = normalizeSbUrl(url);
    var cleanKey = String(anonKey || '').trim();
    if (!cleanUrl || !cleanKey) {
      throw new Error('Vui lòng nhập đầy đủ Project URL và Anon Key.');
    }
    var endpoint = cleanUrl + '/rest/v1/rpc/qf_get_state';
    var headers = {
      'Content-Type': 'application/json',
      'apikey': cleanKey
    };
    if (cleanKey.indexOf('eyJ') === 0) {
      headers['Authorization'] = 'Bearer ' + cleanKey;
    }
    var res = await fetch(endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({ p_token: '' })
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error('Anon Key không hợp lệ (HTTP ' + res.status + ').');
    }
    if (res.status === 404) {
      throw new Error('Không tìm thấy hàm trên Supabase. Bạn hãy chạy file supabase-schema.sql trong SQL Editor trước.');
    }
    return { ok: true };
  }

  function downloadSupabaseConfigJson(url, anonKey) {
    var cfg = {
      url: normalizeSbUrl(url || getSupabaseConfig().url),
      anonKey: String(anonKey || getSupabaseConfig().anonKey || '').trim()
    };
    var blob = new Blob([JSON.stringify(cfg, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    var objUrl = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = objUrl;
    a.download = 'supabase-config.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(objUrl);
  }

  async function syncFromSupabase(isPoll) {
    var session = getSession();
    if (!session || !session.token) {
      state = emptyState();
      return;
    }
    var prevQuizzes = (state && state.quizzes ? state.quizzes : []).filter(function (q) {
      return q.status === 'published';
    }).map(function (q) { return q.id; });
    var prevIds = {};
    prevQuizzes.forEach(function (id) { prevIds[id] = true; });

    var prevAttemptIds = {};
    (state && state.attempts ? state.attempts : []).forEach(function (a) { prevAttemptIds[a.id] = true; });

    var prevUserIds = {};
    (state && state.users ? state.users : []).forEach(function (u) { prevUserIds[u.id] = true; });

    var remoteState = await sbRpc('qf_get_state', { p_token: session.token });
    var nextState = {
      version: Number(remoteState.version) || 1,
      users: Array.isArray(remoteState.users) ? remoteState.users : [],
      quizzes: Array.isArray(remoteState.quizzes) ? remoteState.quizzes : [],
      attempts: Array.isArray(remoteState.attempts) ? remoteState.attempts : [],
      bookmarks: remoteState.bookmarks && typeof remoteState.bookmarks === 'object' ? remoteState.bookmarks : {},
      notifications: Array.isArray(remoteState.notifications) ? remoteState.notifications : []
    };

    function dataSignature(s) {
      if (!s) return '';
      return JSON.stringify({
        users: s.users || [],
        quizzes: s.quizzes || [],
        attempts: s.attempts || [],
        bookmarks: s.bookmarks || {},
        notifications: s.notifications || []
      });
    }

    var changed = !state || dataSignature(state) !== dataSignature(nextState);
    state = nextState;

    if (changed) {
      var newQuizzes = nextState.quizzes.filter(function (q) {
        return q.status === 'published' && !prevIds[q.id];
      });
      var newAttempts = nextState.attempts.filter(function (a) {
        return !prevAttemptIds[a.id];
      });
      var newUsers = nextState.users.filter(function (u) {
        return !prevUserIds[u.id];
      });
      notifyListeners({
        type: 'sync',
        newQuizzes: isPoll ? newQuizzes : [],
        newAttempts: isPoll ? newAttempts : [],
        newUsers: isPoll ? newUsers : []
      });
    }
  }

  /* ------------------------------------------------------------------------
     Initialization
     ------------------------------------------------------------------------ */
  async function init() {
    if (initialized) return mode;
    initialized = true;

    state = loadLocalData();

    // Setup cross-tab sync listeners for Local mode
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('quizflow_sync');
        channel.onmessage = function (ev) {
          if (ev && ev.data && ev.data.type === 'sync') {
            handleExternalLocalSync();
          }
        };
      } catch (err) {
        channel = null;
      }
    }

    global.addEventListener('storage', function (ev) {
      if (ev.key === STORAGE_KEYS.DATA) {
        handleExternalLocalSync();
      } else if (ev.key === STORAGE_KEYS.SESSION) {
        notifyListeners({ type: 'session' });
      }
    });

    // Probe Node.js backend if running over HTTP/HTTPS
    if (global.location && (global.location.protocol === 'http:' || global.location.protocol === 'https:')) {
      try {
        var health = await apiFetch('/api/health', { timeoutMs: 1200 });
        if (health && health.ok) {
          mode = 'server';
          if (getSession()) {
            try {
              await syncFromServer(false);
            } catch (syncErr) {
              state = emptyState();
            }
          } else {
            state = emptyState();
          }
          pollTimer = global.setInterval(function () {
            if (!getSession()) return;
            syncFromServer(true).catch(function () {
              // Ignore transient poll errors
            });
          }, 5000);
        }
      } catch (err) {
        mode = 'local';
      }
    }

    if (mode === 'local') {
      await loadRepoSbConfig();
      if (isSupabaseConfigured()) {
        mode = 'supabase';
        if (getSession() && getSession().token) {
          try {
            await syncFromSupabase(false);
          } catch (sbErr) {
            state = emptyState();
          }
        } else {
          state = emptyState();
        }
        startSupabasePolling();
      } else {
        await loadRepoGhConfig();
        if (isGitHubConfigured()) {
          pullFromGitHub({ silent: true }).catch(function () {});
          ghPollTimer = global.setInterval(function () {
            var cfg = getGitHubConfig();
            if (getSession() && cfg.autoSync !== false) {
              pullFromGitHub({ silent: true }).catch(function () {});
            }
          }, 20000);
        }
      }
    }

    return mode;
  }

  function subscribe(fn) {
    if (typeof fn === 'function') {
      listeners.push(fn);
    }
    return function () {
      listeners = listeners.filter(function (item) { return item !== fn; });
    };
  }

  function getMode() {
    return mode;
  }

  /* ------------------------------------------------------------------------
     Auth & Users
     ------------------------------------------------------------------------ */
  async function login(identifier, password, remember) {
    var cleanId = String(identifier || '').trim().toLowerCase();
    var pass = String(password || '');
    if (!cleanId || !pass) {
      throw new Error('Vui lòng nhập đầy đủ tên đăng nhập/email và mật khẩu.');
    }

    assertNotLockedOut(cleanId);

    if (mode === 'server') {
      try {
        var res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: { identifier: cleanId, password: pass, remember: Boolean(remember) }
        });
        clearLoginFailures(cleanId);
        var cleanServerUser = sanitizeUser(res.user);
        state = state || emptyState();
        if (!state.users.some(function (u) { return u.id === cleanServerUser.id; })) {
          state.users.push(cleanServerUser);
        }
        setSession({
          userId: cleanServerUser.id,
          token: res.token,
          expiresAt: res.expiresAt,
          loggedInAt: new Date().toISOString()
        }, Boolean(remember), true);
        await syncFromServer(false);
        notifyListeners({ type: 'session' });
        return cleanServerUser;
      } catch (err) {
        if (err && err.status === 401) {
          recordLoginFailure(cleanId);
        }
        throw err;
      }
    }

    if (mode === 'supabase') {
      try {
        var sbRes = await sbRpc('qf_login', {
          p_identifier: cleanId,
          p_password: pass,
          p_remember: Boolean(remember)
        });
        if (!sbRes || !sbRes.user || !sbRes.token) {
          throw new Error('Phản hồi đăng nhập từ Supabase không hợp lệ.');
        }
        clearLoginFailures(cleanId);
        var cleanSbUser = sanitizeUser(sbRes.user);
        state = state || emptyState();
        if (!state.users.some(function (u) { return u.id === cleanSbUser.id; })) {
          state.users.push(cleanSbUser);
        }
        setSession({
          userId: cleanSbUser.id,
          token: sbRes.token,
          expiresAt: sbRes.expiresAt,
          loggedInAt: new Date().toISOString()
        }, Boolean(remember), true);
        await syncFromSupabase(false);
        notifyListeners({ type: 'session' });
        return cleanSbUser;
      } catch (sbErr) {
        if (sbErr && (sbErr.status === 400 || sbErr.status === 401)) {
          recordLoginFailure(cleanId);
        }
        throw sbErr;
      }
    }

    var userIdx = state.users.findIndex(function (u) {
      return u.username.toLowerCase() === cleanId || u.email.toLowerCase() === cleanId;
    });
    var user = userIdx !== -1 ? state.users[userIdx] : null;
    var check = U.verifyPassword(pass, user);
    if (!user || !check.valid) {
      recordLoginFailure(cleanId);
      throw new Error('Thông tin đăng nhập không chính xác.');
    }

    clearLoginFailures(cleanId);

    if (check.needsUpgrade) {
      var nextUp = clone(state);
      var newSalt = U.generateSalt();
      nextUp.users[userIdx].passwordSalt = newSalt;
      nextUp.users[userIdx].passwordHash = U.hashPassword(pass, newSalt);
      nextUp.version += 1;
      saveLocalData(nextUp, true);
    }

    setSession({ userId: user.id, loggedInAt: new Date().toISOString() }, Boolean(remember));
    return sanitizeUser(user);
  }

  async function register(payload) {
    var username = String(payload.username || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    var displayName = String(payload.displayName || '').trim();
    var password = String(payload.password || '');

    if (!displayName || !username || !email || !password) {
      throw new Error('Vui lòng điền đầy đủ thông tin bắt buộc.');
    }
    if (displayName.length < 2 || displayName.length > 60) {
      throw new Error('Họ và tên phải có từ 2 đến 60 ký tự.');
    }
    if (!/^[a-zA-Z0-9_.-]{4,24}$/.test(username) || RESERVED_USERNAMES.indexOf(username.toLowerCase()) !== -1) {
      throw new Error('Tên đăng nhập gồm 4–24 ký tự (chữ, số, _, ., -) và không dùng tên hệ thống.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }
    var pwCheck = U.validatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new Error(pwCheck.error);
    }

    if (mode === 'server') {
      var res = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: {
          username: username,
          email: email,
          displayName: displayName,
          password: password
        }
      });
      var cleanServerReg = sanitizeUser(res.user);
      state = state || emptyState();
      if (!state.users.some(function (u) { return u.id === cleanServerReg.id; })) {
        state.users.push(cleanServerReg);
      }
      setSession({
        userId: cleanServerReg.id,
        token: res.token,
        expiresAt: res.expiresAt,
        loggedInAt: new Date().toISOString()
      }, false, true);
      await syncFromServer(false);
      notifyListeners({ type: 'session' });
      return cleanServerReg;
    }

    if (mode === 'supabase') {
      var sbRes = await sbRpc('qf_register', {
        p_username: username,
        p_email: email,
        p_display_name: displayName,
        p_password: password
      });
      if (!sbRes || !sbRes.user || !sbRes.token) {
        throw new Error('Phản hồi đăng ký từ Supabase không hợp lệ.');
      }
      var cleanSbReg = sanitizeUser(sbRes.user);
      state = state || emptyState();
      if (!state.users.some(function (u) { return u.id === cleanSbReg.id; })) {
        state.users.push(cleanSbReg);
      }
      setSession({
        userId: cleanSbReg.id,
        token: sbRes.token,
        expiresAt: sbRes.expiresAt,
        loggedInAt: new Date().toISOString()
      }, false, true);
      await syncFromSupabase(false);
      notifyListeners({ type: 'session' });
      return cleanSbReg;
    }

    var dup = state.users.find(function (u) {
      return u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === email;
    });
    if (dup) {
      throw new Error('Không thể tạo tài khoản với thông tin này. Vui lòng thử tên đăng nhập/email khác hoặc đăng nhập.');
    }

    var salt = U.generateSalt();
    var newUser = {
      id: U.uid('u'),
      username: username,
      email: email,
      displayName: displayName,
      bio: '',
      passwordSalt: salt,
      passwordHash: U.hashPassword(password, salt),
      role: 'user',
      avatarColor: '#2563EB',
      createdAt: new Date().toISOString()
    };

    var next = clone(state);
    next.users.push(newUser);
    next.version += 1;
    saveLocalData(next, true);
    setSession({ userId: newUser.id, loggedInAt: new Date().toISOString() }, false);
    return sanitizeUser(newUser);
  }

  function getUsers() {
    return (state && Array.isArray(state.users) ? state.users : []).map(sanitizeUser);
  }

  function getUserById(userId) {
    if (!state || !userId) return null;
    var u = state.users.find(function (item) { return item.id === userId; });
    return u ? sanitizeUser(u) : null;
  }

  async function updateProfile(userId, patch) {
    var displayName = String(patch.displayName || '').trim();
    var bio = String(patch.bio || '').trim();
    var avatarColor = String(patch.avatarColor || '').trim();
    if (!displayName || displayName.length < 2 || displayName.length > 60) {
      throw new Error('Họ và tên phải có từ 2 đến 60 ký tự.');
    }

    if (mode === 'server') {
      var res = await apiFetch('/api/users/' + encodeURIComponent(userId), {
        method: 'PUT',
        body: { displayName: displayName, bio: bio, avatarColor: avatarColor }
      });
      await syncFromServer(false);
      notifyListeners({ type: 'session' });
      return sanitizeUser(res.user);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbUser = await sbRpc('qf_update_profile', {
        p_token: session ? session.token : '',
        p_display_name: displayName,
        p_bio: bio,
        p_avatar_color: avatarColor
      });
      await syncFromSupabase(false);
      notifyListeners({ type: 'session' });
      return sanitizeUser(sbUser);
    }

    var next = clone(state);
    var idx = next.users.findIndex(function (u) { return u.id === userId; });
    if (idx === -1) throw new Error('Không tìm thấy tài khoản.');
    next.users[idx].displayName = displayName;
    next.users[idx].bio = bio;
    if (avatarColor) next.users[idx].avatarColor = avatarColor;
    next.version += 1;
    saveLocalData(next, true);
    notifyListeners({ type: 'session' });
    return sanitizeUser(next.users[idx]);
  }

  async function changePassword(userId, oldPass, newPass) {
    if (!oldPass || !newPass) throw new Error('Vui lòng nhập đầy đủ mật khẩu.');
    var pwCheck = U.validatePasswordStrength(newPass);
    if (!pwCheck.valid) throw new Error(pwCheck.error);

    if (mode === 'server') {
      await apiFetch('/api/users/' + encodeURIComponent(userId), {
        method: 'PUT',
        body: { oldPassword: oldPass, newPassword: newPass }
      });
      await syncFromServer(false);
      return true;
    }

    if (mode === 'supabase') {
      var session = getSession();
      await sbRpc('qf_change_password', {
        p_token: session ? session.token : '',
        p_old_password: oldPass,
        p_new_password: newPass
      });
      await syncFromSupabase(false);
      return true;
    }

    var next = clone(state);
    var idx = next.users.findIndex(function (u) { return u.id === userId; });
    if (idx === -1) throw new Error('Không tìm thấy tài khoản.');
    var verify = U.verifyPassword(oldPass, next.users[idx]);
    if (!verify.valid) {
      throw new Error('Mật khẩu hiện tại không chính xác.');
    }
    var newSalt = U.generateSalt();
    next.users[idx].passwordSalt = newSalt;
    next.users[idx].passwordHash = U.hashPassword(newPass, newSalt);
    next.version += 1;
    saveLocalData(next, true);
    return true;
  }

  async function createUserByDev(payload) {
    var username = String(payload.username || '').trim();
    var email = String(payload.email || '').trim().toLowerCase();
    var displayName = String(payload.displayName || '').trim();
    var password = String(payload.password || '');
    var role = payload.role === 'developer' ? 'developer' : 'user';

    if (!username || !email || !displayName || !password) {
      throw new Error('Vui lòng điền đầy đủ thông tin tài khoản.');
    }
    if (!/^[a-zA-Z0-9_.-]{4,24}$/.test(username) || RESERVED_USERNAMES.indexOf(username.toLowerCase()) !== -1) {
      throw new Error('Tên đăng nhập gồm 4–24 ký tự hợp lệ và không trùng tên hệ thống.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new Error('Địa chỉ email không hợp lệ.');
    }
    var pwCheck = U.validatePasswordStrength(password);
    if (!pwCheck.valid) {
      throw new Error(pwCheck.error);
    }

    if (mode === 'server') {
      var res = await apiFetch('/api/users', {
        method: 'POST',
        body: {
          username: username,
          email: email,
          displayName: displayName,
          password: password,
          role: role
        }
      });
      await syncFromServer(false);
      return sanitizeUser(res.user);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbUser = await sbRpc('qf_create_user_by_dev', {
        p_token: session ? session.token : '',
        p_username: username,
        p_email: email,
        p_display_name: displayName,
        p_password: password,
        p_role: role
      });
      await syncFromSupabase(false);
      return sanitizeUser(sbUser);
    }

    var dup = state.users.find(function (u) {
      return u.username.toLowerCase() === username.toLowerCase() || u.email.toLowerCase() === email;
    });
    if (dup) throw new Error('Tên đăng nhập hoặc email đã tồn tại.');

    var salt = U.generateSalt();
    var created = {
      id: U.uid('u'),
      username: username,
      email: email,
      displayName: displayName,
      bio: '',
      passwordSalt: salt,
      passwordHash: U.hashPassword(password, salt),
      role: role,
      avatarColor: role === 'developer' ? '#7C3AED' : '#059669',
      createdAt: new Date().toISOString()
    };
    var next = clone(state);
    next.users.push(created);
    next.version += 1;
    saveLocalData(next, true);
    return sanitizeUser(created);
  }

  async function updateUserRole(userId, role) {
    var targetRole = role === 'developer' ? 'developer' : 'user';
    if (mode === 'server') {
      var res = await apiFetch('/api/users/' + encodeURIComponent(userId), {
        method: 'PUT',
        body: { role: targetRole }
      });
      await syncFromServer(false);
      return sanitizeUser(res.user);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbUser = await sbRpc('qf_update_user_role', {
        p_token: session ? session.token : '',
        p_target_user_id: userId,
        p_role: targetRole
      });
      await syncFromSupabase(false);
      return sanitizeUser(sbUser);
    }

    var next = clone(state);
    var idx = next.users.findIndex(function (u) { return u.id === userId; });
    if (idx === -1) throw new Error('Không tìm thấy tài khoản.');
    next.users[idx].role = targetRole;
    next.version += 1;
    saveLocalData(next, true);
    return sanitizeUser(next.users[idx]);
  }

  /* ------------------------------------------------------------------------
     Quizzes
     ------------------------------------------------------------------------ */
  function getQuizzes(options) {
    var opts = options || {};
    var includeDrafts = Boolean(opts.includeDrafts);
    var list = (state ? state.quizzes : []).filter(function (q) {
      return includeDrafts || q.status === 'published';
    });
    list = clone(list);
    list.sort(function (a, b) {
      var ta = new Date(a.publishedAt || a.updatedAt || a.createdAt).getTime();
      var tb = new Date(b.publishedAt || b.updatedAt || b.createdAt).getTime();
      return tb - ta;
    });
    return list;
  }

  function getQuizById(id) {
    if (!state || !id) return null;
    var q = state.quizzes.find(function (item) { return item.id === id; });
    return q ? clone(q) : null;
  }

  function getCategories(includeDrafts) {
    var set = {};
    DEFAULT_CATEGORIES.forEach(function (c) { set[c] = true; });
    getQuizzes({ includeDrafts: Boolean(includeDrafts) }).forEach(function (q) {
      if (q.category) set[q.category] = true;
    });
    return Object.keys(set);
  }

  async function saveQuiz(quizPayload, authorUser) {
    var now = new Date().toISOString();
    var isEdit = Boolean(quizPayload.id);

    if (mode === 'server') {
      var url = isEdit ? '/api/quizzes/' + encodeURIComponent(quizPayload.id) : '/api/quizzes';
      var res = await apiFetch(url, {
        method: isEdit ? 'PUT' : 'POST',
        body: quizPayload
      });
      await syncFromServer(false);
      notifyListeners({ type: 'quizzes' });
      return clone(res.quiz);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbSaved = await sbRpc('qf_save_quiz', {
        p_token: session ? session.token : '',
        p_quiz: quizPayload
      });
      await syncFromSupabase(false);
      notifyListeners({ type: 'quizzes' });
      return getQuizById(sbSaved.id) || clone(sbSaved);
    }

    var next = clone(state);
    var savedQuiz;
    var becamePublished = false;

    if (isEdit) {
      var idx = next.quizzes.findIndex(function (q) { return q.id === quizPayload.id; });
      if (idx === -1) throw new Error('Không tìm thấy bài ôn tập để cập nhật.');
      var prevQuiz = next.quizzes[idx];
      var nextStatus = quizPayload.status === 'published' ? 'published' : 'draft';
      becamePublished = prevQuiz.status !== 'published' && nextStatus === 'published';

      savedQuiz = Object.assign({}, prevQuiz, quizPayload, {
        status: nextStatus,
        updatedAt: now,
        publishedAt: nextStatus === 'published' ? (prevQuiz.publishedAt || now) : null
      });
      next.quizzes[idx] = savedQuiz;
    } else {
      var status = quizPayload.status === 'published' ? 'published' : 'draft';
      becamePublished = status === 'published';
      savedQuiz = {
        id: U.uid('quiz'),
        title: quizPayload.title,
        description: quizPayload.description || '',
        category: quizPayload.category || 'Tổng hợp',
        difficulty: quizPayload.difficulty || 'medium',
        timeLimitMinutes: Number(quizPayload.timeLimitMinutes) || 0,
        passScorePercent: Number(quizPayload.passScorePercent) || 60,
        shuffleQuestions: Boolean(quizPayload.shuffleQuestions),
        showExplanation: quizPayload.showExplanation !== false,
        status: status,
        authorId: authorUser ? authorUser.id : 'u_dev_1',
        authorName: authorUser ? authorUser.displayName : 'Developer',
        createdAt: now,
        updatedAt: now,
        publishedAt: status === 'published' ? now : null,
        questions: clone(quizPayload.questions || [])
      };
      next.quizzes.unshift(savedQuiz);
    }

    if (becamePublished) {
      next.notifications.unshift({
        id: U.uid('notif'),
        type: 'new_quiz',
        quizId: savedQuiz.id,
        title: 'Bài ôn tập mới: ' + savedQuiz.title,
        authorName: savedQuiz.authorName,
        createdAt: now,
        readBy: []
      });
      next.notifications = next.notifications.slice(0, 30);
    }

    next.version += 1;
    saveLocalData(next, true);
    notifyListeners({ type: 'quizzes' });
    if (isGitHubPushEnabled() && getGitHubConfig().autoSync !== false && (savedQuiz.status === 'published' || becamePublished || isEdit)) {
      try {
        await pushToGitHub();
      } catch (ghErr) {
        setGitHubMeta({ lastSyncError: ghErr.message || 'Lỗi đồng bộ GitHub' });
      }
    }
    return clone(savedQuiz);
  }

  async function toggleQuizStatus(quizId, authorUser) {
    var existing = getQuizById(quizId);
    if (!existing) throw new Error('Không tìm thấy bài ôn tập.');
    var nextStatus = existing.status === 'published' ? 'draft' : 'published';
    return saveQuiz({ id: existing.id, status: nextStatus }, authorUser);
  }

  async function duplicateQuiz(quizId, authorUser) {
    var source = getQuizById(quizId);
    if (!source) throw new Error('Không tìm thấy bài ôn tập nguồn.');
    var copyQuestions = (source.questions || []).map(function (q) {
      return Object.assign({}, clone(q), { id: U.uid('q') });
    });
    return saveQuiz({
      title: source.title + ' (Bản sao)',
      description: source.description,
      category: source.category,
      difficulty: source.difficulty,
      timeLimitMinutes: source.timeLimitMinutes,
      passScorePercent: source.passScorePercent,
      shuffleQuestions: source.shuffleQuestions,
      showExplanation: source.showExplanation,
      status: 'draft',
      questions: copyQuestions
    }, authorUser);
  }

  async function deleteQuiz(quizId) {
    if (mode === 'server') {
      await apiFetch('/api/quizzes/' + encodeURIComponent(quizId), { method: 'DELETE' });
      await syncFromServer(false);
      notifyListeners({ type: 'quizzes' });
      return true;
    }

    if (mode === 'supabase') {
      var session = getSession();
      await sbRpc('qf_delete_quiz', {
        p_token: session ? session.token : '',
        p_quiz_id: quizId
      });
      await syncFromSupabase(false);
      notifyListeners({ type: 'quizzes' });
      return true;
    }

    var next = clone(state);
    next.quizzes = next.quizzes.filter(function (q) { return q.id !== quizId; });
    next.notifications = next.notifications.filter(function (n) { return n.quizId !== quizId; });
    Object.keys(next.bookmarks).forEach(function (uidKey) {
      next.bookmarks[uidKey] = (next.bookmarks[uidKey] || []).filter(function (id) { return id !== quizId; });
    });
    next.version += 1;
    saveLocalData(next, true);
    notifyListeners({ type: 'quizzes' });
    if (isGitHubPushEnabled() && getGitHubConfig().autoSync !== false) {
      try {
        await pushToGitHub();
      } catch (ghErr) {
        setGitHubMeta({ lastSyncError: ghErr.message || 'Lỗi đồng bộ GitHub' });
      }
    }
    return true;
  }

  /* ------------------------------------------------------------------------
     Attempts
     ------------------------------------------------------------------------ */
  function getAttempts(filters) {
    var f = filters || {};
    var list = (state ? state.attempts : []).filter(function (a) {
      if (f.userId && a.userId !== f.userId) return false;
      if (f.quizId && a.quizId !== f.quizId) return false;
      return true;
    });
    list = clone(list);
    list.sort(function (a, b) {
      return new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime();
    });
    return list;
  }

  function getAttemptById(id) {
    if (!state || !id) return null;
    var found = state.attempts.find(function (a) { return a.id === id; });
    return found ? clone(found) : null;
  }

  async function saveAttempt(attemptPayload) {
    var saved = Object.assign({}, clone(attemptPayload), {
      id: attemptPayload.id || U.uid('att'),
      completedAt: attemptPayload.completedAt || new Date().toISOString()
    });

    if (mode === 'server') {
      var res = await apiFetch('/api/attempts', {
        method: 'POST',
        body: saved
      });
      await syncFromServer(false);
      return clone(res.attempt);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbAttempt = await sbRpc('qf_save_attempt', {
        p_token: session ? session.token : '',
        p_attempt: saved
      });
      await syncFromSupabase(false);
      return clone(sbAttempt);
    }

    var next = clone(state);
    next.attempts.unshift(saved);
    next.version += 1;
    saveLocalData(next, true);
    return clone(saved);
  }

  /* ------------------------------------------------------------------------
     Bookmarks & Notifications
     ------------------------------------------------------------------------ */
  function getBookmarks(userId) {
    if (!state || !userId) return [];
    return clone(state.bookmarks[userId] || []);
  }

  async function toggleBookmark(userId, quizId) {
    if (!userId) throw new Error('Vui lòng đăng nhập để lưu bài ôn tập.');
    if (mode === 'server') {
      var res = await apiFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: { quizId: quizId }
      });
      await syncFromServer(false);
      return Boolean(res.bookmarked);
    }

    if (mode === 'supabase') {
      var session = getSession();
      var sbRes = await sbRpc('qf_toggle_bookmark', {
        p_token: session ? session.token : '',
        p_quiz_id: quizId
      });
      await syncFromSupabase(false);
      return Boolean(sbRes && sbRes.bookmarked);
    }

    var next = clone(state);
    var list = next.bookmarks[userId] || [];
    var exists = list.indexOf(quizId) !== -1;
    if (exists) {
      next.bookmarks[userId] = list.filter(function (id) { return id !== quizId; });
    } else {
      list.push(quizId);
      next.bookmarks[userId] = list;
    }
    next.version += 1;
    saveLocalData(next, true);
    return !exists;
  }

  function getNotifications(userId) {
    if (!state) return [];
    return clone(state.notifications || []).map(function (n) {
      var readBy = Array.isArray(n.readBy) ? n.readBy : [];
      n.isRead = typeof n.isRead === 'boolean'
        ? n.isRead
        : (userId ? readBy.indexOf(userId) !== -1 : false);
      return n;
    });
  }

  function getUnreadCount(userId) {
    return getNotifications(userId).filter(function (n) { return !n.isRead; }).length;
  }

  async function markAllNotificationsRead(userId) {
    if (!userId) return;
    if (mode === 'server') {
      await apiFetch('/api/notifications/read', { method: 'POST', body: {} });
      await syncFromServer(false);
      notifyListeners({ type: 'notifications' });
      return;
    }

    if (mode === 'supabase') {
      var session = getSession();
      await sbRpc('qf_mark_notifications_read', {
        p_token: session ? session.token : ''
      });
      await syncFromSupabase(false);
      notifyListeners({ type: 'notifications' });
      return;
    }

    var next = clone(state);
    next.notifications.forEach(function (n) {
      n.readBy = Array.isArray(n.readBy) ? n.readBy : [];
      if (n.readBy.indexOf(userId) === -1) {
        n.readBy.push(userId);
      }
    });
    next.version += 1;
    saveLocalData(next, true);
    notifyListeners({ type: 'notifications' });
  }

  /* ------------------------------------------------------------------------
     Export & Demo Reset
     ------------------------------------------------------------------------ */
  function exportQuizJson(quizId) {
    var quiz = getQuizById(quizId);
    if (!quiz) return;
    var exportObj = {
      title: quiz.title,
      description: quiz.description,
      category: quiz.category,
      difficulty: quiz.difficulty,
      timeLimitMinutes: quiz.timeLimitMinutes,
      passScorePercent: quiz.passScorePercent,
      shuffleQuestions: quiz.shuffleQuestions,
      showExplanation: quiz.showExplanation,
      questions: quiz.questions
    };
    var blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (quiz.title || 'quiz').toLowerCase().replace(/[^a-z0-9]+/gi, '-') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function resetDemoData(confirmPassword) {
    if (mode === 'supabase') {
      throw new Error('Không hỗ trợ đặt lại toàn bộ dữ liệu Supabase trực tiếp trên trình duyệt. Hãy quản lý dữ liệu trong Supabase Dashboard.');
    }

    if (mode === 'server') {
      await apiFetch('/api/reset', {
        method: 'POST',
        body: { password: String(confirmPassword || '') }
      });
      await syncFromServer(false);
      notifyListeners({ type: 'sync', newQuizzes: [] });
      return;
    }

    var session = getSession();
    var currentUser = session ? state.users.find(function (u) { return u.id === session.userId; }) : null;
    if (!currentUser || currentUser.role !== 'developer') {
      throw new Error('Chỉ tài khoản Developer mới có quyền khôi phục dữ liệu.');
    }
    var check = U.verifyPassword(confirmPassword, currentUser);
    if (!check.valid) {
      throw new Error('Mật khẩu xác nhận không chính xác.');
    }

    var seeded = QF.seed.getInitialData();
    seeded.version = (state ? state.version : 1) + 1;
    saveLocalData(seeded, true);
    notifyListeners({ type: 'sync', newQuizzes: [] });
  }

  QF.store = {
    STORAGE_KEYS: STORAGE_KEYS,
    init: init,
    subscribe: subscribe,
    getMode: getMode,
    getTheme: getTheme,
    setTheme: setTheme,
    getSession: getSession,
    setSession: setSession,
    clearSession: clearSession,
    logout: logout,
    login: login,
    register: register,
    getUsers: getUsers,
    getUserById: getUserById,
    updateProfile: updateProfile,
    changePassword: changePassword,
    createUserByDev: createUserByDev,
    updateUserRole: updateUserRole,
    getQuizzes: getQuizzes,
    getQuizById: getQuizById,
    getCategories: getCategories,
    saveQuiz: saveQuiz,
    toggleQuizStatus: toggleQuizStatus,
    duplicateQuiz: duplicateQuiz,
    deleteQuiz: deleteQuiz,
    getAttempts: getAttempts,
    getAttemptById: getAttemptById,
    saveAttempt: saveAttempt,
    getBookmarks: getBookmarks,
    toggleBookmark: toggleBookmark,
    getNotifications: getNotifications,
    getUnreadCount: getUnreadCount,
    markAllNotificationsRead: markAllNotificationsRead,
    exportQuizJson: exportQuizJson,
    resetDemoData: resetDemoData,
    getGitHubConfig: getGitHubConfig,
    getGitHubToken: getGitHubToken,
    saveGitHubConfig: saveGitHubConfig,
    clearGitHubToken: clearGitHubToken,
    getGitHubMeta: getGitHubMeta,
    isGitHubConfigured: isGitHubConfigured,
    isGitHubPushEnabled: isGitHubPushEnabled,
    pullFromGitHub: pullFromGitHub,
    pushToGitHub: pushToGitHub,
    getSupabaseConfig: getSupabaseConfig,
    isSupabaseConfigured: isSupabaseConfigured,
    saveSupabaseConfig: saveSupabaseConfig,
    clearSupabaseConfig: clearSupabaseConfig,
    testSupabaseConnection: testSupabaseConnection,
    downloadSupabaseConfigJson: downloadSupabaseConfigJson,
    syncFromSupabase: syncFromSupabase
  };
})(window);
