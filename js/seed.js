(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});

  /* ------------------------------------------------------------------------
     Pure-JS Synchronous SHA-256 (works over file:// and HTTP without crypto.subtle)
     ------------------------------------------------------------------------ */
  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(String(str));
    }
    var utf8 = unescape(encodeURIComponent(String(str)));
    var bytes = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) {
      bytes[i] = utf8.charCodeAt(i);
    }
    return bytes;
  }

  function rotr(n, x) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256(str) {
    var K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];

    var bytes = toUtf8Bytes(str);
    var bitLen = bytes.length * 8;
    var paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
    var msg = new Uint8Array(paddedLen);
    msg.set(bytes);
    msg[bytes.length] = 0x80;

    var view = new DataView(msg.buffer);
    view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    view.setUint32(paddedLen - 4, bitLen >>> 0, false);

    var w = new Uint32Array(64);
    for (var offset = 0; offset < paddedLen; offset += 64) {
      for (var i = 0; i < 16; i++) {
        w[i] = view.getUint32(offset + i * 4, false);
      }
      for (var j = 16; j < 64; j++) {
        var s0 = rotr(7, w[j - 15]) ^ rotr(18, w[j - 15]) ^ (w[j - 15] >>> 3);
        var s1 = rotr(17, w[j - 2]) ^ rotr(19, w[j - 2]) ^ (w[j - 2] >>> 10);
        w[j] = (w[j - 16] + s0 + w[j - 7] + s1) >>> 0;
      }

      var a = H[0], b = H[1], c = H[2], d = H[3];
      var e = H[4], f = H[5], g = H[6], h = H[7];

      for (var t = 0; t < 64; t++) {
        var S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        var ch = (e & f) ^ ((~e) & g);
        var temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        var S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    var hex = '';
    for (var k = 0; k < 8; k++) {
      hex += ('00000000' + H[k].toString(16)).slice(-8);
    }
    return hex;
  }

  function generateSalt() {
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      var arr = new Uint8Array(16);
      global.crypto.getRandomValues(arr);
      var out = '';
      for (var i = 0; i < arr.length; i++) {
        out += ('00' + arr[i].toString(16)).slice(-2);
      }
      return out;
    }
    var fallback = '';
    for (var j = 0; j < 4; j++) {
      fallback += Math.random().toString(16).slice(2, 10);
    }
    return (fallback + '00000000000000000000000000000000').slice(0, 32);
  }

  function hashPassword(password, salt) {
    var s = String(salt || '');
    var p = String(password || '');
    var current = sha256(s + ':' + p);
    for (var i = 0; i < 600; i++) {
      current = sha256(s + ':' + current + ':' + p);
    }
    return 'v2$' + current;
  }

  function safeEqual(a, b) {
    var sa = String(a || '');
    var sb = String(b || '');
    var maxLen = Math.max(sa.length, sb.length);
    var diff = sa.length ^ sb.length;
    for (var i = 0; i < maxLen; i++) {
      var ca = i < sa.length ? sa.charCodeAt(i) : 0;
      var cb = i < sb.length ? sb.charCodeAt(i) : 0;
      diff |= ca ^ cb;
    }
    return diff === 0;
  }

  function verifyPassword(password, user) {
    if (!user || !user.passwordHash) return { valid: false, needsUpgrade: false };
    var stored = String(user.passwordHash);
    if (stored.indexOf('v2$') === 0 && user.passwordSalt) {
      var computedV2 = hashPassword(password, user.passwordSalt);
      return { valid: safeEqual(computedV2, stored), needsUpgrade: false };
    }
    var computedV1 = sha256(String(password || ''));
    var okV1 = safeEqual(computedV1, stored);
    return { valid: okV1, needsUpgrade: okV1 };
  }

  function validatePasswordStrength(password) {
    var p = String(password || '');
    var checks = {
      length: p.length >= 8,
      hasLetter: /[a-zA-Z]/.test(p),
      hasNumber: /\d/.test(p),
      hasUpperOrSymbol: /[A-Z]/.test(p) || /[^a-zA-Z0-9]/.test(p)
    };
    var score = 0;
    if (checks.length) score += 1;
    if (checks.hasLetter) score += 1;
    if (checks.hasNumber) score += 1;
    if (checks.hasUpperOrSymbol && p.length >= 10) score += 1;

    var label = 'Yếu';
    if (score === 2) label = 'Trung bình';
    else if (score === 3) label = 'Mạnh';
    else if (score >= 4) label = 'Rất mạnh';

    var valid = checks.length && checks.hasLetter && checks.hasNumber;
    var error = '';
    if (!checks.length) error = 'Mật khẩu phải có ít nhất 8 ký tự.';
    else if (!checks.hasLetter || !checks.hasNumber) error = 'Mật khẩu phải bao gồm cả chữ cái và chữ số.';

    return { valid: valid, score: score, label: label, checks: checks, error: error };
  }

  /* ------------------------------------------------------------------------
     String / Formatting / Security Helpers
     ------------------------------------------------------------------------ */
  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRichText(str) {
    var escaped = escapeHtml(str || '');
    return escaped
      .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
      .replace(/\n/g, '<br>');
  }

  function sanitizeImageUrl(url) {
    var trimmed = String(url || '').trim();
    if (!trimmed) return '';
    if (/^(https?:\/\/|data:image\/)/i.test(trimmed)) {
      return trimmed;
    }
    return '';
  }

  function uid(prefix) {
    var rand = Math.random().toString(36).slice(2, 8);
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + rand;
  }

  function formatDate(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return 'Vừa xong';
    var diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return diffMin + ' phút trước';
    var diffHour = Math.floor(diffMin / 60);
    if (diffHour < 24) return diffHour + ' giờ trước';
    var diffDay = Math.floor(diffHour / 24);
    if (diffDay < 30) return diffDay + ' ngày trước';
    return formatDate(iso);
  }

  function formatDuration(seconds) {
    var total = Math.max(0, Math.floor(Number(seconds) || 0));
    var mins = Math.floor(total / 60);
    var secs = total % 60;
    return (mins < 10 ? '0' : '') + mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  function isRecent(iso, hours) {
    if (!iso) return false;
    var ms = (hours || 24) * 3600 * 1000;
    return Date.now() - new Date(iso).getTime() <= ms;
  }

  function difficultyLabel(level) {
    if (level === 'easy') return 'Cơ bản';
    if (level === 'hard') return 'Nâng cao';
    return 'Trung bình';
  }

  function difficultyBadgeClass(level) {
    if (level === 'easy') return 'badge-success';
    if (level === 'hard') return 'badge-danger';
    return 'badge-warning';
  }

  function getInitials(name) {
    var parts = String(name || 'U').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  /* ------------------------------------------------------------------------
     Inline SVG Icons (No external icon CDN needed)
     ------------------------------------------------------------------------ */
  function svg(paths, size) {
    var s = size || 18;
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      paths +
      '</svg>'
    );
  }

  var icons = {
    logo: svg('<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>', 20),
    search: svg('<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>', 17),
    sun: svg('<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>', 18),
    moon: svg('<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>', 18),
    bell: svg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>', 18),
    plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', 17),
    edit: svg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>', 16),
    trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>', 16),
    check: svg('<polyline points="20 6 9 17 4 12"/>', 16),
    x: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', 17),
    clock: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', 15),
    bookmark: svg('<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>', 17),
    bookmarkFilled: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
    flag: svg('<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>', 16),
    book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>', 17),
    chart: svg('<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>', 17),
    users: svg('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>', 17),
    upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>', 16),
    download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>', 16),
    shield: svg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>', 16),
    play: svg('<polygon points="5 3 19 12 5 21 5 3"/>', 15),
    arrowLeft: svg('<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>', 16),
    arrowRight: svg('<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>', 16),
    eye: svg('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>', 16),
    copy: svg('<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 16),
    logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>', 16),
    menu: svg('<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>', 20),
    sparkles: svg('<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>', 17),
    code: svg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>', 16),
    refresh: svg('<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>', 16),
    alert: svg('<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>', 17),
    panelLeft: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/>', 18),
    home: svg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>', 17),
    history: svg('<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>', 17),
    help: svg('<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>', 17),
    pause: svg('<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>', 16),
    keyboard: svg('<rect x="2" y="4" width="20" height="16" rx="2"/><line x1="6" y1="8" x2="6.01" y2="8"/><line x1="10" y1="8" x2="10.01" y2="8"/><line x1="14" y1="8" x2="14.01" y2="8"/><line x1="18" y1="8" x2="18.01" y2="8"/><line x1="8" y1="12" x2="8.01" y2="12"/><line x1="12" y1="12" x2="12.01" y2="12"/><line x1="16" y1="12" x2="16.01" y2="12"/><line x1="7" y1="16" x2="17" y2="16"/>', 16),
    flame: svg('<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>', 15),
    slash: svg('<circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/>', 15),
    chevronLeft: svg('<polyline points="15 18 9 12 15 6"/>', 16),
    chevronRight: svg('<polyline points="9 18 15 12 9 6"/>', 16),
    maximize: svg('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>', 16),
    fileText: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/>', 18),
    checkCircle: svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>', 17),
    lock: svg('<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>', 18),
    eyeOff: svg('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>', 16),
    grid: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>', 17),
    sliders: svg('<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>', 17)
  };

  /* ------------------------------------------------------------------------
     Initial Seed Data (Users, Quizzes, Sample Attempts, Bookmarks, Alerts)
     ------------------------------------------------------------------------ */
  function getInitialData() {
    var now = Date.now();
    var hoursAgo = function (h) {
      return new Date(now - h * 3600 * 1000).toISOString();
    };

    var devSalt = generateSalt();
    var u1Salt = generateSalt();
    var u2Salt = generateSalt();

    var users = [
      {
        id: 'u_dev_1',
        username: 'dev',
        email: 'dev@quizflow.vn',
        displayName: 'Nguyễn Minh Dev',
        bio: 'Quản trị viên & người biên soạn đề ôn tập QuizFlow.',
        passwordSalt: devSalt,
        passwordHash: hashPassword('QuizFlow@2026', devSalt),
        role: 'developer',
        avatarColor: '#7C3AED',
        createdAt: hoursAgo(240)
      },
      {
        id: 'u_user_1',
        username: 'hocvien',
        email: 'hocvien@quizflow.vn',
        displayName: 'Trần Thu Hà',
        bio: 'Học viên ôn tập kiến thức mỗi ngày.',
        passwordSalt: u1Salt,
        passwordHash: hashPassword('123456', u1Salt),
        role: 'user',
        avatarColor: '#059669',
        createdAt: hoursAgo(180)
      },
      {
        id: 'u_user_2',
        username: 'namle',
        email: 'nam@quizflow.vn',
        displayName: 'Lê Hoàng Nam',
        bio: 'Đang ôn thi môn Tin học và Tiếng Anh.',
        passwordSalt: u2Salt,
        passwordHash: hashPassword('123456', u2Salt),
        role: 'user',
        avatarColor: '#2563EB',
        createdAt: hoursAgo(120)
      }
    ];

    var quizzes = [
      {
        id: 'q_web_basic',
        title: 'HTML, CSS & JavaScript Cơ Bản',
        description: 'Ôn tập các thẻ HTML ngữ nghĩa, Flexbox/Grid trong CSS và cú pháp JavaScript nền tảng cho người mới.',
        category: 'Tin học',
        difficulty: 'easy',
        timeLimitMinutes: 10,
        passScorePercent: 60,
        shuffleQuestions: false,
        showExplanation: true,
        status: 'published',
        authorId: 'u_dev_1',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(18),
        updatedAt: hoursAgo(6),
        publishedAt: hoursAgo(6),
        questions: [
          {
            id: 'q1_1',
            type: 'single',
            text: 'Thẻ HTML nào dùng để tạo một liên kết siêu văn bản (hyperlink)?',
            imageUrl: '',
            options: ['<link>', '<a>', '<href>', '<nav>'],
            correctIndices: [1],
            explanation: 'Thẻ `<a>` (Anchor) cùng thuộc tính `href` dùng để tạo liên kết tới trang khác hoặc vị trí trong trang.'
          },
          {
            id: 'q1_2',
            type: 'single',
            text: 'Trong CSS Flexbox, thuộc tính nào dùng để căn giữa các phần tử theo trục chính (main axis)?',
            imageUrl: '',
            options: ['align-items: center', 'justify-content: center', 'text-align: center', 'place-self: center'],
            correctIndices: [1],
            explanation: '`justify-content` điều khiển căn chỉnh dọc theo trục chính (main axis), còn `align-items` điều khiển trục phụ.'
          },
          {
            id: 'q1_3',
            type: 'multiple',
            text: 'Chọn TẤT CẢ các từ khóa dùng để khai báo biến trong JavaScript hiện đại (ES6+):',
            imageUrl: '',
            options: ['let', 'const', 'var', 'int'],
            correctIndices: [0, 1, 2],
            explanation: 'JavaScript hỗ trợ `let`, `const` (ES6+) và `var` (cũ hơn). Không có từ khóa `int` trong JavaScript.'
          },
          {
            id: 'q1_4',
            type: 'true_false',
            text: 'Trong JavaScript, phép so sánh `===` kiểm tra cả giá trị lẫn kiểu dữ liệu.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            correctIndices: [0],
            explanation: 'Toán tử so sánh nghiêm ngặt `===` không ép kiểu tự động, vì vậy `5 === "5"` trả về `false`.'
          },
          {
            id: 'q1_5',
            type: 'single',
            text: 'Thuộc tính CSS nào thay đổi khoảng cách BÊN TRONG giữa nội dung và đường viền (border) của phần tử?',
            imageUrl: '',
            options: ['margin', 'padding', 'gap', 'outline-offset'],
            correctIndices: [1],
            explanation: '`padding` là vùng đệm bên trong đường viền, còn `margin` là khoảng cách bên ngoài đường viền.'
          },
          {
            id: 'q1_6',
            type: 'single',
            text: 'Phương thức nào của `Array` trong JavaScript tạo ra một mảng mới bằng cách biến đổi từng phần tử?',
            imageUrl: '',
            options: ['forEach()', 'map()', 'push()', 'splice()'],
            correctIndices: [1],
            explanation: '`Array.prototype.map()` duyệt qua từng phần tử và trả về một mảng mới chứa các kết quả đã biến đổi.'
          }
        ]
      },
      {
        id: 'q_eng_tenses',
        title: 'Ngữ Pháp Tiếng Anh: Các Thì Quan Trọng',
        description: 'Kiểm tra nhanh cách dùng Hiện tại đơn, Hiện tại hoàn thành, Quá khứ đơn và Câu điều kiện thông dụng.',
        category: 'Tiếng Anh',
        difficulty: 'medium',
        timeLimitMinutes: 10,
        passScorePercent: 60,
        shuffleQuestions: false,
        showExplanation: true,
        status: 'published',
        authorId: 'u_dev_1',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(40),
        updatedAt: hoursAgo(14),
        publishedAt: hoursAgo(14),
        questions: [
          {
            id: 'q2_1',
            type: 'single',
            text: 'She ____ to the library every Saturday morning.',
            imageUrl: '',
            options: ['go', 'goes', 'is going', 'went'],
            correctIndices: [1],
            explanation: 'Trạng từ `every Saturday morning` chỉ thói quen lặp lại ở hiện tại; chủ ngữ ngôi thứ ba số ít `She` dùng `goes`.'
          },
          {
            id: 'q2_2',
            type: 'single',
            text: 'We ____ this project since January.',
            imageUrl: '',
            options: ['worked on', 'work on', 'have worked on', 'are working on'],
            correctIndices: [2],
            explanation: 'Cụm `since January` (kể từ tháng 1 đến nay) là dấu hiệu đặc trưng của thì Hiện tại hoàn thành (`have/has + V3`).'
          },
          {
            id: 'q2_3',
            type: 'single',
            text: 'While I ____ dinner, the phone rang.',
            imageUrl: '',
            options: ['cooked', 'was cooking', 'have cooked', 'am cooking'],
            correctIndices: [1],
            explanation: 'Hành động đang diễn ra trong quá khứ (`was cooking`) thì hành động khác xen vào (`rang` - quá khứ đơn).'
          },
          {
            id: 'q2_4',
            type: 'true_false',
            text: 'Trong câu điều kiện loại 1 (diễn tả điều có thể xảy ra ở hiện tại/tương lai), mệnh đề `If` dùng thì hiện tại đơn.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            correctIndices: [0],
            explanation: 'Cấu trúc câu điều kiện loại 1: `If + S + V(hiện tại đơn), S + will + V(nguyên mẫu)`.'
          },
          {
            id: 'q2_5',
            type: 'multiple',
            text: 'Chọn TẤT CẢ các dấu hiệu thường đi kèm với thì Hiện tại hoàn thành:',
            imageUrl: '',
            options: ['already', 'yesterday', 'yet', 'for 3 years'],
            correctIndices: [0, 2, 3],
            explanation: '`already`, `yet`, `for + khoảng thời gian` dùng với Hiện tại hoàn thành; `yesterday` dùng cho Quá khứ đơn.'
          }
        ]
      },
      {
        id: 'q_math_prob',
        title: 'Ôn Tập Đại Số & Xác Suất Cơ Bản',
        description: 'Luyện tập phương trình bậc hai, cấp số cộng, tổ hợp và các bài toán xác suất cơ bản.',
        category: 'Toán học',
        difficulty: 'medium',
        timeLimitMinutes: 12,
        passScorePercent: 60,
        shuffleQuestions: false,
        showExplanation: true,
        status: 'published',
        authorId: 'u_dev_1',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(72),
        updatedAt: hoursAgo(30),
        publishedAt: hoursAgo(30),
        questions: [
          {
            id: 'q3_1',
            type: 'single',
            text: 'Phương trình bậc hai `x^2 - 5x + 6 = 0` có tập nghiệm là:',
            imageUrl: '',
            options: ['{1; 6}', '{2; 3}', '{-2; -3}', '{-1; 6}'],
            correctIndices: [1],
            explanation: 'Phân tích thành `(x - 2)(x - 3) = 0`, suy ra `x = 2` hoặc `x = 3`.'
          },
          {
            id: 'q3_2',
            type: 'single',
            text: 'Gieo một con xúc xắc cân đối đồng chất 6 mặt một lần. Xác suất để xuất hiện mặt có số chấm chẵn là:',
            imageUrl: '',
            options: ['1/6', '1/3', '1/2', '2/3'],
            correctIndices: [2],
            explanation: 'Có 3 mặt chẵn {2, 4, 6} trên tổng số 6 mặt, nên xác suất là `3/6 = 1/2`.'
          },
          {
            id: 'q3_3',
            type: 'single',
            text: 'Giá trị của tổ hợp `C(5, 2)` (chọn 2 phần tử từ 5 phần tử) bằng bao nhiêu?',
            imageUrl: '',
            options: ['5', '10', '20', '25'],
            correctIndices: [1],
            explanation: '`C(5, 2) = (5 × 4) / (2 × 1) = 10`.'
          },
          {
            id: 'q3_4',
            type: 'true_false',
            text: 'Một cấp số cộng có số hạng đầu `u1 = 3` và công sai `d = 4` thì số hạng thứ 3 là `u3 = 11`.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            correctIndices: [0],
            explanation: '`u3 = u1 + 2d = 3 + 2×4 = 11`. Khẳng định này Đúng.'
          },
          {
            id: 'q3_5',
            type: 'single',
            text: 'Nếu `log2(x) = 4` thì giá trị của `x` là:',
            imageUrl: '',
            options: ['8', '12', '16', '32'],
            correctIndices: [2],
            explanation: 'Theo định nghĩa lôgarit: `log2(x) = 4` tương đương `x = 2^4 = 16`.'
          }
        ]
      },
      {
        id: 'q_vn_hist',
        title: 'Lịch Sử & Địa Lý Việt Nam',
        description: 'Tổng hợp các cột mốc lịch sử trọng đại và kiến thức địa lý cơ bản của Việt Nam.',
        category: 'Lịch sử',
        difficulty: 'easy',
        timeLimitMinutes: 8,
        passScorePercent: 60,
        shuffleQuestions: false,
        showExplanation: true,
        status: 'published',
        authorId: 'u_dev_1',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(96),
        updatedAt: hoursAgo(48),
        publishedAt: hoursAgo(48),
        questions: [
          {
            id: 'q4_1',
            type: 'single',
            text: 'Chiến thắng Điện Biên Phủ lừng lẫy năm châu, chấn động địa cầu diễn ra vào năm nào?',
            imageUrl: '',
            options: ['1945', '1954', '1968', '1975'],
            correctIndices: [1],
            explanation: 'Chiến dịch Điện Biên Phủ kết thúc thắng lợi vào ngày 07/05/1954.'
          },
          {
            id: 'q4_2',
            type: 'single',
            text: 'Vua Lý Thái Tổ ban Chiếu dời đô từ Hoa Lư về Đại La (Thăng Long) vào năm nào?',
            imageUrl: '',
            options: ['938', '1009', '1010', '1076'],
            correctIndices: [2],
            explanation: 'Năm 1010, Lý Công Uẩn (Lý Thái Tổ) dời đô về Thăng Long, mở đầu kỷ nguyên phát triển rực rỡ của Đại Việt.'
          },
          {
            id: 'q4_3',
            type: 'single',
            text: 'Đỉnh núi nào được mệnh danh là "Nóc nhà Đông Dương" tại Việt Nam?',
            imageUrl: '',
            options: ['Ngọc Linh', 'Fansipan', 'Bạch Mã', 'Pu Si Lung'],
            correctIndices: [1],
            explanation: 'Đỉnh Fansipan thuộc dãy Hoàng Liên Sơn (Lào Cai) cao 3.147,3 m là đỉnh núi cao nhất Đông Dương.'
          },
          {
            id: 'q4_4',
            type: 'true_false',
            text: 'Sông Mê Kông khi chảy vào lãnh thổ Việt Nam có tên gọi là sông Cửu Long.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            correctIndices: [0],
            explanation: 'Sông Mê Kông chia thành hai nhánh chính (sông Tiền và sông Hậu) chảy qua đồng bằng Nam Bộ và đổ ra biển qua nhiều cửa, gọi chung là sông Cửu Long.'
          },
          {
            id: 'q4_5',
            type: 'multiple',
            text: 'Chọn TẤT CẢ các di sản thế giới tại Việt Nam được UNESCO công nhận sau đây:',
            imageUrl: '',
            options: ['Vịnh Hạ Long', 'Phố cổ Hội An', 'Cố đô Huế', 'Vườn quốc gia Phong Nha - Kẻ Bàng'],
            correctIndices: [0, 1, 2, 3],
            explanation: 'Cả 4 địa danh trên đều là Di sản Thế giới nổi tiếng của Việt Nam được UNESCO ghi danh.'
          }
        ]
      },
      {
        id: 'q_dsa_draft',
        title: 'Cấu Trúc Dữ Liệu & Giải Thuật (Bản nháp)',
        description: 'Bài ôn tập nâng cao về độ phức tạp thuật toán Big-O, Stack, Queue và cây nhị phân tìm kiếm. Đang ở chế độ Nháp để Developer thử nghiệm đăng bài.',
        category: 'Tin học',
        difficulty: 'hard',
        timeLimitMinutes: 15,
        passScorePercent: 70,
        shuffleQuestions: false,
        showExplanation: true,
        status: 'draft',
        authorId: 'u_dev_1',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(4),
        updatedAt: hoursAgo(2),
        publishedAt: null,
        questions: [
          {
            id: 'q5_1',
            type: 'single',
            text: 'Độ phức tạp thời gian trung bình của thuật toán tìm kiếm nhị phân (Binary Search) trên mảng đã sắp xếp có `n` phần tử là:',
            imageUrl: '',
            options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
            correctIndices: [1],
            explanation: 'Mỗi bước tìm kiếm nhị phân loại bỏ một nửa không gian tìm kiếm, do đó độ phức tạp là `O(log n)`.'
          },
          {
            id: 'q5_2',
            type: 'single',
            text: 'Cấu trúc dữ liệu Ngăn xếp (Stack) hoạt động theo nguyên tắc nào?',
            imageUrl: '',
            options: ['FIFO (Vào trước ra trước)', 'LIFO (Vào sau ra trước)', 'Truy cập ngẫu nhiên', 'Ưu tiên theo khóa nhỏ nhất'],
            correctIndices: [1],
            explanation: 'Stack tuân theo nguyên tắc LIFO (Last-In, First-Out): phần tử đưa vào sau cùng sẽ được lấy ra đầu tiên.'
          },
          {
            id: 'q5_3',
            type: 'true_false',
            text: 'Phép duyệt trung thứ tự (In-order traversal) trên Cây nhị phân tìm kiếm (BST) cho kết quả các giá trị tăng dần.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            correctIndices: [0],
            explanation: 'Vì mọi nút bên trái nhỏ hơn nút gốc và nút bên phải lớn hơn nút gốc, duyệt Trái → Gốc → Phải cho dãy tăng dần.'
          },
          {
            id: 'q5_4',
            type: 'multiple',
            text: 'Chọn các thuật toán sắp xếp có độ phức tạp trung bình `O(n log n)`:',
            imageUrl: '',
            options: ['Merge Sort', 'Quick Sort', 'Bubble Sort', 'Heap Sort'],
            correctIndices: [0, 1, 3],
            explanation: 'Merge Sort, Quick Sort và Heap Sort đều đạt `O(n log n)` ở trường hợp trung bình; Bubble Sort là `O(n^2)`.'
          }
        ]
      }
    ];

    var attempts = [
      {
        id: 'att_demo_1',
        quizId: 'q_web_basic',
        quizTitle: 'HTML, CSS & JavaScript Cơ Bản',
        quizCategory: 'Tin học',
        userId: 'u_user_1',
        userName: 'Trần Thu Hà',
        mode: 'exam',
        totalQuestions: 6,
        correctCount: 5,
        wrongCount: 1,
        unansweredCount: 0,
        scorePercent: 83,
        passed: true,
        timeSpentSeconds: 185,
        completedAt: hoursAgo(5),
        details: [
          {
            questionId: 'q1_1',
            type: 'single',
            text: 'Thẻ HTML nào dùng để tạo một liên kết siêu văn bản (hyperlink)?',
            imageUrl: '',
            options: ['<link>', '<a>', '<href>', '<nav>'],
            selectedIndices: [1],
            correctIndices: [1],
            isCorrect: true,
            explanation: 'Thẻ `<a>` (Anchor) cùng thuộc tính `href` dùng để tạo liên kết tới trang khác hoặc vị trí trong trang.'
          },
          {
            questionId: 'q1_2',
            type: 'single',
            text: 'Trong CSS Flexbox, thuộc tính nào dùng để căn giữa các phần tử theo trục chính (main axis)?',
            imageUrl: '',
            options: ['align-items: center', 'justify-content: center', 'text-align: center', 'place-self: center'],
            selectedIndices: [1],
            correctIndices: [1],
            isCorrect: true,
            explanation: '`justify-content` điều khiển căn chỉnh dọc theo trục chính (main axis), còn `align-items` điều khiển trục phụ.'
          },
          {
            questionId: 'q1_3',
            type: 'multiple',
            text: 'Chọn TẤT CẢ các từ khóa dùng để khai báo biến trong JavaScript hiện đại (ES6+):',
            imageUrl: '',
            options: ['let', 'const', 'var', 'int'],
            selectedIndices: [0, 1],
            correctIndices: [0, 1, 2],
            isCorrect: false,
            explanation: 'JavaScript hỗ trợ `let`, `const` (ES6+) và `var` (cũ hơn). Không có từ khóa `int` trong JavaScript.'
          },
          {
            questionId: 'q1_4',
            type: 'true_false',
            text: 'Trong JavaScript, phép so sánh `===` kiểm tra cả giá trị lẫn kiểu dữ liệu.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            selectedIndices: [0],
            correctIndices: [0],
            isCorrect: true,
            explanation: 'Toán tử so sánh nghiêm ngặt `===` không ép kiểu tự động, vì vậy `5 === "5"` trả về `false`.'
          },
          {
            questionId: 'q1_5',
            type: 'single',
            text: 'Thuộc tính CSS nào thay đổi khoảng cách BÊN TRONG giữa nội dung và đường viền (border) của phần tử?',
            imageUrl: '',
            options: ['margin', 'padding', 'gap', 'outline-offset'],
            selectedIndices: [1],
            correctIndices: [1],
            isCorrect: true,
            explanation: '`padding` là vùng đệm bên trong đường viền, còn `margin` là khoảng cách bên ngoài đường viền.'
          },
          {
            questionId: 'q1_6',
            type: 'single',
            text: 'Phương thức nào của `Array` trong JavaScript tạo ra một mảng mới bằng cách biến đổi từng phần tử?',
            imageUrl: '',
            options: ['forEach()', 'map()', 'push()', 'splice()'],
            selectedIndices: [1],
            correctIndices: [1],
            isCorrect: true,
            explanation: '`Array.prototype.map()` duyệt qua từng phần tử và trả về một mảng mới chứa các kết quả đã biến đổi.'
          }
        ]
      },
      {
        id: 'att_demo_2',
        quizId: 'q_eng_tenses',
        quizTitle: 'Ngữ Pháp Tiếng Anh: Các Thì Quan Trọng',
        quizCategory: 'Tiếng Anh',
        userId: 'u_user_2',
        userName: 'Lê Hoàng Nam',
        mode: 'practice',
        totalQuestions: 5,
        correctCount: 4,
        wrongCount: 1,
        unansweredCount: 0,
        scorePercent: 80,
        passed: true,
        timeSpentSeconds: 142,
        completedAt: hoursAgo(10),
        details: [
          {
            questionId: 'q2_1',
            type: 'single',
            text: 'She ____ to the library every Saturday morning.',
            imageUrl: '',
            options: ['go', 'goes', 'is going', 'went'],
            selectedIndices: [1],
            correctIndices: [1],
            isCorrect: true,
            explanation: 'Trạng từ `every Saturday morning` chỉ thói quen lặp lại ở hiện tại; chủ ngữ ngôi thứ ba số ít `She` dùng `goes`.'
          },
          {
            questionId: 'q2_2',
            type: 'single',
            text: 'We ____ this project since January.',
            imageUrl: '',
            options: ['worked on', 'work on', 'have worked on', 'are working on'],
            selectedIndices: [2],
            correctIndices: [2],
            isCorrect: true,
            explanation: 'Cụm `since January` (kể từ tháng 1 đến nay) là dấu hiệu đặc trưng của thì Hiện tại hoàn thành (`have/has + V3`).'
          },
          {
            questionId: 'q2_3',
            type: 'single',
            text: 'While I ____ dinner, the phone rang.',
            imageUrl: '',
            options: ['cooked', 'was cooking', 'have cooked', 'am cooking'],
            selectedIndices: [0],
            correctIndices: [1],
            isCorrect: false,
            explanation: 'Hành động đang diễn ra trong quá khứ (`was cooking`) thì hành động khác xen vào (`rang` - quá khứ đơn).'
          },
          {
            questionId: 'q2_4',
            type: 'true_false',
            text: 'Trong câu điều kiện loại 1 (diễn tả điều có thể xảy ra ở hiện tại/tương lai), mệnh đề `If` dùng thì hiện tại đơn.',
            imageUrl: '',
            options: ['Đúng', 'Sai'],
            selectedIndices: [0],
            correctIndices: [0],
            isCorrect: true,
            explanation: 'Cấu trúc câu điều kiện loại 1: `If + S + V(hiện tại đơn), S + will + V(nguyên mẫu)`.'
          },
          {
            questionId: 'q2_5',
            type: 'multiple',
            text: 'Chọn TẤT CẢ các dấu hiệu thường đi kèm với thì Hiện tại hoàn thành:',
            imageUrl: '',
            options: ['already', 'yesterday', 'yet', 'for 3 years'],
            selectedIndices: [0, 2, 3],
            correctIndices: [0, 2, 3],
            isCorrect: true,
            explanation: '`already`, `yet`, `for + khoảng thời gian` dùng với Hiện tại hoàn thành; `yesterday` dùng cho Quá khứ đơn.'
          }
        ]
      }
    ];

    var bookmarks = {
      u_user_1: ['q_eng_tenses']
    };

    var notifications = [
      {
        id: 'notif_1',
        type: 'new_quiz',
        quizId: 'q_web_basic',
        title: 'Bài ôn tập mới: HTML, CSS & JavaScript Cơ Bản',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(6),
        readBy: []
      },
      {
        id: 'notif_2',
        type: 'new_quiz',
        quizId: 'q_eng_tenses',
        title: 'Bài ôn tập mới: Ngữ Pháp Tiếng Anh: Các Thì Quan Trọng',
        authorName: 'Nguyễn Minh Dev',
        createdAt: hoursAgo(14),
        readBy: ['u_user_1']
      }
    ];

    return {
      version: 1,
      users: users,
      quizzes: quizzes,
      attempts: attempts,
      bookmarks: bookmarks,
      notifications: notifications
    };
  }

  QF.utils = {
    sha256: sha256,
    generateSalt: generateSalt,
    hashPassword: hashPassword,
    safeEqual: safeEqual,
    verifyPassword: verifyPassword,
    validatePasswordStrength: validatePasswordStrength,
    escapeHtml: escapeHtml,
    formatRichText: formatRichText,
    sanitizeImageUrl: sanitizeImageUrl,
    uid: uid,
    formatDate: formatDate,
    formatRelativeTime: formatRelativeTime,
    formatDuration: formatDuration,
    isRecent: isRecent,
    difficultyLabel: difficultyLabel,
    difficultyBadgeClass: difficultyBadgeClass,
    getInitials: getInitials,
    icons: icons
  };

  QF.seed = {
    getInitialData: getInitialData
  };
})(window);
