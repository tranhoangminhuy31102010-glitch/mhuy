(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;
  var S = QF.store;

  var SIDEBAR_STORAGE_KEY = 'quizflow_v1_sidebar_collapsed';

  var devPreviewAsUser = false;
  var sidebarCollapsed = loadSidebarCollapsed();
  var mobileSidebarOpen = false;
  var quizFocusMode = false;
  var authGateMode = false;
  var pendingRedirectHash = '';
  var routeCleanup = null;
  var activeRoutePath = '/home';
  var notifPopoverOpen = false;
  var userMenuOpen = false;

  function loadSidebarCollapsed() {
    try {
      return global.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
    } catch (err) {
      return false;
    }
  }

  function saveSidebarCollapsed(val) {
    try {
      global.localStorage.setItem(SIDEBAR_STORAGE_KEY, val ? '1' : '0');
    } catch (err) {
      // Ignore
    }
  }

  /* ------------------------------------------------------------------------
     Reusable UI Helpers (Toast, Modal, Confirm)
     ------------------------------------------------------------------------ */
  function toast(message, type, action) {
    var root = document.getElementById('toast-root');
    if (!root) return;

    var el = document.createElement('div');
    el.className = 'toast-item ' + (type || 'info');
    el.innerHTML =
      '<span style="flex:1;">' + U.escapeHtml(message) + '</span>' +
      (action && action.label
        ? '<button type="button" class="btn btn-primary btn-sm toast-act-btn">' + U.escapeHtml(action.label) + '</button>'
        : '') +
      '<button type="button" class="btn btn-ghost btn-sm toast-close-btn" style="padding:3px 6px;">' + U.icons.x + '</button>';

    root.appendChild(el);

    function dismiss() {
      if (el.parentNode) el.parentNode.removeChild(el);
    }

    var timer = global.setTimeout(dismiss, 5000);
    el.querySelector('.toast-close-btn').addEventListener('click', function () {
      global.clearTimeout(timer);
      dismiss();
    });

    var actBtn = el.querySelector('.toast-act-btn');
    if (actBtn && action && typeof action.onClick === 'function') {
      actBtn.addEventListener('click', function () {
        global.clearTimeout(timer);
        dismiss();
        action.onClick();
      });
    }
  }

  function closeModal() {
    var root = document.getElementById('modal-root');
    if (!root) return;
    root.classList.add('hidden');
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '';
  }

  function openModal(opts) {
    var root = document.getElementById('modal-root');
    if (!root) return;

    var sizeCls = opts.size === 'lg' ? 'modal-dialog modal-lg' : 'modal-dialog';
    root.innerHTML =
      '<div class="' + sizeCls + '" role="dialog" aria-modal="true">' +
      '  <div class="modal-header">' +
      '    <h3 class="modal-title">' + U.escapeHtml(opts.title || '') + '</h3>' +
      '    <button type="button" class="icon-btn icon-btn-ghost" data-close-modal aria-label="Đóng">' + U.icons.x + '</button>' +
      '  </div>' +
      '  <div class="modal-body">' + (opts.bodyHtml || '') + '</div>' +
         (opts.footerHtml ? '<div class="modal-footer">' + opts.footerHtml + '</div>' : '') +
      '</div>';

    root.classList.remove('hidden');
    root.setAttribute('aria-hidden', 'false');

    root.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', closeModal);
    });

    root.onclick = function (e) {
      if (e.target === root) closeModal();
    };

    if (typeof opts.onMount === 'function') {
      opts.onMount(root);
    }
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var resolved = false;
      function finish(val) {
        if (resolved) return;
        resolved = true;
        closeModal();
        resolve(val);
      }

      openModal({
        title: opts.title || 'Xác nhận',
        bodyHtml: '<p style="margin:0; color:var(--text-secondary);">' + U.escapeHtml(opts.message || 'Bạn có chắc muốn tiếp tục?') + '</p>',
        footerHtml:
          '<button type="button" class="btn btn-secondary" id="cfm-cancel-btn">Hủy</button>' +
          '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" id="cfm-ok-btn">' + U.escapeHtml(opts.confirmText || 'Đồng ý') + '</button>',
        onMount: function (modalEl) {
          modalEl.querySelector('#cfm-cancel-btn').addEventListener('click', function () { finish(false); });
          modalEl.querySelector('#cfm-ok-btn').addEventListener('click', function () { finish(true); });
          modalEl.querySelectorAll('[data-close-modal]').forEach(function (btn) {
            btn.addEventListener('click', function () { finish(false); });
          });
        }
      });
    });
  }

  QF.ui = {
    toast: toast,
    openModal: openModal,
    closeModal: closeModal,
    confirm: confirmDialog
  };

  /* ------------------------------------------------------------------------
     Theme & Shell State Helpers
     ------------------------------------------------------------------------ */
  function applyTheme(theme) {
    if (theme === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    S.setTheme(theme);
  }

  function syncShellClasses() {
    var shell = document.getElementById('app-shell');
    var backdrop = document.getElementById('sidebar-backdrop');
    if (shell) {
      shell.classList.toggle('sidebar-collapsed', Boolean(sidebarCollapsed && !quizFocusMode));
      shell.classList.toggle('sidebar-mobile-open', Boolean(mobileSidebarOpen));
      shell.classList.toggle('quiz-focus-mode', Boolean(quizFocusMode));
      shell.classList.toggle('auth-gate-mode', Boolean(authGateMode));
    }
    if (backdrop) {
      backdrop.classList.toggle('hidden', !mobileSidebarOpen);
    }
  }

  function consumePendingHash(user) {
    var target = pendingRedirectHash;
    pendingRedirectHash = '';
    if (!target || target === '#/login' || target === '#/register') return '';
    if (target.indexOf('#/dev') === 0 && (!user || user.role !== 'developer')) return '';
    return target;
  }

  function setPreviewMode(enabled) {
    devPreviewAsUser = Boolean(enabled);
    renderShell();
  }

  function setQuizFocusMode(enabled) {
    quizFocusMode = Boolean(enabled);
    if (!quizFocusMode) mobileSidebarOpen = false;
    syncShellClasses();
  }

  function toggleMobileSidebar(force) {
    mobileSidebarOpen = typeof force === 'boolean' ? force : !mobileSidebarOpen;
    syncShellClasses();
  }

  function setRouteCleanup(fn) {
    routeCleanup = typeof fn === 'function' ? fn : null;
  }

  function getTopbarTitle() {
    if (activeRoutePath === '/home') return 'Danh sách bài ôn tập';
    if (activeRoutePath === '/mos' || activeRoutePath === '/dev/mos') return 'Tin học MOS';
    if (activeRoutePath === '/history') return 'Lịch sử làm bài';
    if (activeRoutePath === '/bookmarks') return 'Bài ôn tập đã lưu';
    if (activeRoutePath === '/guide') return 'Hướng dẫn sử dụng';
    if (activeRoutePath === '/login') return 'Đăng nhập tài khoản';
    if (activeRoutePath === '/register') return 'Đăng ký tài khoản Học viên';
    if (activeRoutePath === '/profile') return 'Hồ sơ cá nhân';
    if (activeRoutePath.indexOf('/result/') === 0) return 'Kết quả bài ôn tập';
    if (activeRoutePath === '/dev') return 'Developer Studio — Quản lý đề';
    if (activeRoutePath.indexOf('/dev/editor') === 0) return 'Trình soạn bài ôn tập';
    if (activeRoutePath === '/dev/analytics') return 'Thống kê & Quản lý tài khoản';
    return 'QuizFlow';
  }

  /* ------------------------------------------------------------------------
     Left Sidebar, Topbar, Preview Banner & Footer
     ------------------------------------------------------------------------ */
  function renderPreviewBanner() {
    var banner = document.getElementById('preview-banner');
    if (!banner) return;
    var user = QF.auth.getCurrentUser();
    if (user && user.role === 'developer' && devPreviewAsUser && !quizFocusMode) {
      banner.classList.remove('hidden');
      banner.innerHTML =
        '<div class="container preview-banner-inner">' +
        '  <span>Bạn đang xem giao diện với tư cách <strong>Học viên (Tài khoản thường)</strong>.</span>' +
        '  <button type="button" id="exit-preview-btn" class="btn btn-white-outline btn-sm">Quay lại Developer Studio</button>' +
        '</div>';
      banner.querySelector('#exit-preview-btn').addEventListener('click', function () {
        setPreviewMode(false);
        global.location.hash = '#/dev';
      });
    } else {
      banner.classList.add('hidden');
      banner.innerHTML = '';
    }
  }

  function renderSidebar() {
    var sidebar = document.getElementById('app-sidebar');
    if (!sidebar) return;

    var user = QF.auth.getCurrentUser();
    var isDevRole = Boolean(user && user.role === 'developer');
    var isDevMode = Boolean(isDevRole && !devPreviewAsUser);
    var publishedCount = S.getQuizzes({ includeDrafts: false }).length;
    var allQuizCount = isDevMode ? S.getQuizzes({ includeDrafts: true }).length : publishedCount;
    var bookmarkCount = user ? S.getBookmarks(user.id).length : 0;

    function isLinkActive(path) {
      if (path === '/dev') return activeRoutePath === '/dev';
      if (path === '/home') return activeRoutePath === '/home';
      return activeRoutePath === path || activeRoutePath.indexOf(path + '/') === 0;
    }

    var navHtml = '';
    if (isDevMode) {
      navHtml =
        '<a href="#/dev/editor" class="sidebar-cta" title="Tạo bài ôn tập mới">' +
        '  <span class="sidebar-link-icon">' + U.icons.plus + '</span>' +
        '  <span class="sidebar-label">Tạo bài mới</span>' +
        '</a>' +
        '<div class="sidebar-section-title">Developer Studio</div>' +
        '<a href="#/dev" class="sidebar-link dev-link ' + (isLinkActive('/dev') ? 'active' : '') + '" title="Quản lý bài ôn tập">' +
        '  <span class="sidebar-link-icon">' + U.icons.book + '</span>' +
        '  <span class="sidebar-label">Quản lý bài ôn tập</span>' +
        '  <span class="sidebar-badge">' + allQuizCount + '</span>' +
        '</a>' +
        '<a href="#/dev/analytics" class="sidebar-link dev-link ' + (isLinkActive('/dev/analytics') ? 'active' : '') + '" title="Thống kê & Học viên">' +
        '  <span class="sidebar-link-icon">' + U.icons.chart + '</span>' +
        '  <span class="sidebar-label">Thống kê & Học viên</span>' +
        '</a>' +
        '<a href="#/dev/mos" class="sidebar-link dev-link ' + (isLinkActive('/dev/mos') ? 'active' : '') + '" title="Đăng file Tin học MOS">' +
        '  <span class="sidebar-link-icon">' + U.icons.book + '</span>' +
        '  <span class="sidebar-label">Đăng file Tin học MOS</span>' +
        '</a>' +
        '<button type="button" id="sidebar-preview-user-btn" class="sidebar-link" title="Xem giao diện Học viên">' +
        '  <span class="sidebar-link-icon">' + U.icons.eye + '</span>' +
        '  <span class="sidebar-label">Xem như Học viên</span>' +
        '</button>' +
        '<div class="sidebar-section-title">Hệ thống</div>' +
        '<a href="#/guide" class="sidebar-link ' + (isLinkActive('/guide') ? 'active' : '') + '" title="Hướng dẫn sử dụng">' +
        '  <span class="sidebar-link-icon">' + U.icons.help + '</span>' +
        '  <span class="sidebar-label">Hướng dẫn</span>' +
        '</a>';
    } else {
      navHtml =
        '<div class="sidebar-section-title">Học tập & Ôn luyện</div>' +
        '<a href="#/home" class="sidebar-link ' + (isLinkActive('/home') ? 'active' : '') + '" title="Danh sách bài ôn tập">' +
        '  <span class="sidebar-link-icon">' + U.icons.home + '</span>' +
        '  <span class="sidebar-label">Bài ôn tập</span>' +
        '  <span class="sidebar-badge">' + publishedCount + '</span>' +
        '</a>' +
        '<a href="#/mos" class="sidebar-link ' + (isLinkActive('/mos') ? 'active' : '') + '" title="Tin học MOS">' +
        '  <span class="sidebar-link-icon">' + U.icons.book + '</span>' +
        '  <span class="sidebar-label">Tin học MOS</span>' +
        '</a>' +
        '<a href="#/history" class="sidebar-link ' + (isLinkActive('/history') ? 'active' : '') + '" title="Lịch sử làm bài">' +
        '  <span class="sidebar-link-icon">' + U.icons.history + '</span>' +
        '  <span class="sidebar-label">Lịch sử làm bài</span>' +
        '</a>' +
        '<a href="#/bookmarks" class="sidebar-link ' + (isLinkActive('/bookmarks') ? 'active' : '') + '" title="Bài đã lưu">' +
        '  <span class="sidebar-link-icon">' + U.icons.bookmark + '</span>' +
        '  <span class="sidebar-label">Bài đã lưu</span>' +
           (bookmarkCount > 0 ? '<span class="sidebar-badge">' + bookmarkCount + '</span>' : '') +
        '</a>' +
        '<a href="#/guide" class="sidebar-link ' + (isLinkActive('/guide') ? 'active' : '') + '" title="Hướng dẫn sử dụng">' +
        '  <span class="sidebar-link-icon">' + U.icons.help + '</span>' +
        '  <span class="sidebar-label">Hướng dẫn</span>' +
        '</a>' +
        (isDevRole
          ? '<div class="sidebar-section-title">Chế độ xem thử</div>' +
            '<button type="button" id="sidebar-back-dev-btn" class="sidebar-link dev-link" title="Quay lại Developer Studio">' +
            '  <span class="sidebar-link-icon">' + U.icons.shield + '</span>' +
            '  <span class="sidebar-label">Về Developer Studio</span>' +
            '</button>'
          : '');
    }

    var footerHtml = '';
    if (user) {
      footerHtml =
        (userMenuOpen
          ? '<div class="sidebar-user-popover">' +
            '  <div style="padding:8px 10px;">' +
            '    <div style="font-weight:700; font-size:0.9rem;">' + U.escapeHtml(user.displayName) + '</div>' +
            '    <div class="text-muted" style="font-size:0.78rem;">@' + U.escapeHtml(user.username) + '</div>' +
            '    <span class="badge ' + (isDevRole ? 'badge-dev' : 'badge-success') + '" style="margin-top:6px;">' + (isDevRole ? 'Developer' : 'Tài khoản thường') + '</span>' +
            '  </div>' +
            '  <div class="dropdown-divider"></div>' +
               (isDevRole
                 ? (devPreviewAsUser
                     ? '<button type="button" id="menu-back-dev" class="dropdown-item">' + U.icons.shield + ' Về Developer Studio</button>'
                     : '<button type="button" id="menu-preview-user" class="dropdown-item">' + U.icons.eye + ' Xem như Học viên</button>')
                 : '') +
            '  <a href="#/profile" class="dropdown-item">' + U.icons.users + ' Hồ sơ cá nhân</a>' +
            '  <div class="dropdown-divider"></div>' +
            '  <button type="button" id="menu-logout-btn" class="dropdown-item text-danger">' + U.icons.logout + ' Đăng xuất</button>' +
            '</div>'
          : '') +
        '<button type="button" id="user-menu-btn" class="sidebar-user-card" title="' + U.escapeHtml(user.displayName) + '">' +
        '  <span class="avatar-circle" style="background:' + U.escapeHtml(user.avatarColor || '#4F46E5') + ';">' + U.escapeHtml(U.getInitials(user.displayName)) + '</span>' +
        '  <div class="sidebar-user-meta">' +
        '    <div class="sidebar-user-name">' + U.escapeHtml(user.displayName) + '</div>' +
        '    <div class="sidebar-user-role">' + (isDevRole ? 'Developer' : 'Học viên') + '</div>' +
        '  </div>' +
        '</button>';
    } else {
      footerHtml =
        '<div class="sidebar-auth-actions">' +
        '  <a href="#/login" class="btn btn-primary btn-sm" style="width:100%;">Đăng nhập</a>' +
        '  <a href="#/register" class="btn btn-secondary btn-sm" style="width:100%;">Đăng ký Học viên</a>' +
        '</div>' +
        (sidebarCollapsed && !quizFocusMode
          ? '<a href="#/login" class="sidebar-link" title="Đăng nhập" style="margin-top:0;"><span class="sidebar-link-icon">' + U.icons.users + '</span></a>'
          : '');
    }

    sidebar.innerHTML =
      '<div class="sidebar-header">' +
      '  <a href="' + (isDevMode ? '#/dev' : '#/home') + '" class="brand-logo">' +
      '    <span class="brand-icon">' + U.icons.logo + '</span>' +
      '    <span class="brand-text">QuizFlow</span>' +
           (isDevMode ? '<span class="brand-role-tag">Dev</span>' : '') +
      '  </a>' +
      '  <button type="button" id="sidebar-collapse-btn" class="icon-btn icon-btn-ghost sidebar-collapse-btn" title="Thu gọn / Mở rộng thanh bên" aria-label="Thu gọn thanh bên">' +
           U.icons.panelLeft +
      '  </button>' +
      '</div>' +
      '<nav class="sidebar-nav">' + navHtml + '</nav>' +
      '<div class="sidebar-footer">' + footerHtml + '</div>';

    var collapseBtn = sidebar.querySelector('#sidebar-collapse-btn');
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        sidebarCollapsed = !sidebarCollapsed;
        saveSidebarCollapsed(sidebarCollapsed);
        renderSidebar();
        syncShellClasses();
      });
    }

    var sbPreviewBtn = sidebar.querySelector('#sidebar-preview-user-btn');
    if (sbPreviewBtn) {
      sbPreviewBtn.addEventListener('click', function () {
        mobileSidebarOpen = false;
        setPreviewMode(true);
        global.location.hash = '#/home';
      });
    }

    var sbBackDevBtn = sidebar.querySelector('#sidebar-back-dev-btn');
    if (sbBackDevBtn) {
      sbBackDevBtn.addEventListener('click', function () {
        mobileSidebarOpen = false;
        setPreviewMode(false);
        global.location.hash = '#/dev';
      });
    }

    var userMenuBtn = sidebar.querySelector('#user-menu-btn');
    if (userMenuBtn) {
      userMenuBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        userMenuOpen = !userMenuOpen;
        notifPopoverOpen = false;
        renderSidebar();
        renderTopbar();
      });
    }

    var popPreview = sidebar.querySelector('#menu-preview-user');
    if (popPreview) {
      popPreview.addEventListener('click', function () {
        userMenuOpen = false;
        mobileSidebarOpen = false;
        setPreviewMode(true);
        global.location.hash = '#/home';
      });
    }

    var popBackDev = sidebar.querySelector('#menu-back-dev');
    if (popBackDev) {
      popBackDev.addEventListener('click', function () {
        userMenuOpen = false;
        mobileSidebarOpen = false;
        setPreviewMode(false);
        global.location.hash = '#/dev';
      });
    }

    var logoutBtn = sidebar.querySelector('#menu-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', async function () {
        userMenuOpen = false;
        mobileSidebarOpen = false;
        setPreviewMode(false);
        await S.logout();
        toast('Đã đăng xuất an toàn.', 'info');
        global.location.hash = '#/login';
      });
    }

    sidebar.querySelectorAll('a.sidebar-link, a.sidebar-cta').forEach(function (link) {
      link.addEventListener('click', function () {
        mobileSidebarOpen = false;
        syncShellClasses();
      });
    });
  }

  function renderTopbar() {
    var topbar = document.getElementById('app-topbar');
    if (!topbar) return;

    var user = QF.auth.getCurrentUser();
    var theme = S.getTheme();
    var unreadCount = S.getUnreadCount(user ? user.id : null);
    var notifications = S.getNotifications(user ? user.id : null);

    var notifHtml =
      '<div class="dropdown-wrap">' +
      '  <button type="button" id="notif-bell-btn" class="icon-btn" title="Thông báo bài ôn tập mới" aria-label="Thông báo">' +
           U.icons.bell +
           (unreadCount > 0 ? '<span class="notif-dot">' + (unreadCount > 9 ? '9+' : unreadCount) + '</span>' : '') +
      '  </button>' +
         (notifPopoverOpen
           ? '<div class="dropdown-menu notif-popover">' +
             '  <div class="notif-header">' +
             '    <strong style="font-size:0.9rem;">Thông báo bài mới</strong>' +
                  (user && unreadCount > 0
                    ? '<button type="button" id="notif-read-all-btn" class="btn btn-ghost btn-sm" style="padding:3px 8px; font-size:0.78rem;">Đánh dấu đã đọc</button>'
                    : '') +
             '  </div>' +
             '  <div class="notif-list">' +
                  (notifications.length === 0
                    ? '<div style="padding:20px; text-align:center;" class="text-muted">Chưa có thông báo mới.</div>'
                    : notifications.slice(0, 8).map(function (n) {
                        return (
                          '<button type="button" class="notif-item ' + (!n.isRead && user ? 'unread' : '') + '" data-notif-quiz="' + U.escapeHtml(n.quizId) + '">' +
                          '  <div style="font-weight:600; font-size:0.86rem; color:var(--text-primary);">' + U.escapeHtml(n.title) + '</div>' +
                          '  <div class="text-muted" style="font-size:0.76rem; margin-top:2px;">' + U.escapeHtml(n.authorName || 'Developer') + ' • ' + U.formatRelativeTime(n.createdAt) + '</div>' +
                          '</button>'
                        );
                      }).join('')) +
             '  </div>' +
             '</div>'
           : '') +
      '</div>';

    topbar.innerHTML =
      '<div class="topbar-inner">' +
      '  <div class="topbar-left">' +
      '    <button type="button" id="sidebar-mobile-toggle" class="icon-btn sidebar-mobile-btn" aria-label="Mở menu">' + U.icons.menu + '</button>' +
      '    <span class="topbar-title">' + U.escapeHtml(getTopbarTitle()) + '</span>' +
      '  </div>' +
      '  <div class="topbar-right">' +
      '    <form id="header-search-form" class="header-search">' +
      '      <span class="header-search-icon">' + U.icons.search + '</span>' +
      '      <input id="header-search-input" type="search" placeholder="Tìm nhanh bài ôn tập..." aria-label="Tìm nhanh bài ôn tập">' +
      '    </form>' +
           notifHtml +
      '    <button type="button" id="theme-toggle-btn" class="icon-btn" title="Đổi giao diện Sáng / Tối" aria-label="Đổi giao diện">' +
             (theme === 'dark' ? U.icons.sun : U.icons.moon) +
      '    </button>' +
      '  </div>' +
      '</div>';

    topbar.querySelector('#sidebar-mobile-toggle').addEventListener('click', function () {
      toggleMobileSidebar();
    });

    topbar.querySelector('#theme-toggle-btn').addEventListener('click', function () {
      var nextTheme = S.getTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      renderTopbar();
    });

    topbar.querySelector('#header-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var val = topbar.querySelector('#header-search-input').value;
      QF.userViews.setHomeSearch(val);
      if (user && user.role === 'developer' && !devPreviewAsUser) {
        setPreviewMode(true);
      }
      if (activeRoutePath === '/home') {
        var mainEl = document.getElementById('app-main');
        if (mainEl) QF.userViews.renderHomeView(mainEl);
      } else {
        global.location.hash = '#/home';
      }
    });

    topbar.querySelector('#notif-bell-btn').addEventListener('click', function (e) {
      e.stopPropagation();
      notifPopoverOpen = !notifPopoverOpen;
      userMenuOpen = false;
      renderTopbar();
      renderSidebar();
    });

    var readAllBtn = topbar.querySelector('#notif-read-all-btn');
    if (readAllBtn && user) {
      readAllBtn.addEventListener('click', async function (e) {
        e.stopPropagation();
        await S.markAllNotificationsRead(user.id);
        renderTopbar();
      });
    }

    topbar.querySelectorAll('[data-notif-quiz]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        notifPopoverOpen = false;
        if (user) await S.markAllNotificationsRead(user.id);
        var qObj = S.getQuizById(btn.getAttribute('data-notif-quiz'));
        renderTopbar();
        if (qObj && qObj.status === 'published') {
          QF.userViews.openStartQuizModal(qObj);
        } else {
          global.location.hash = '#/home';
        }
      });
    });
  }

  function renderFooter() {
    var footer = document.getElementById('app-footer');
    if (!footer) return;
    var currentMode = S.getMode();
    var modeLabel = currentMode === 'server'
      ? 'Server Node.js (data/db.json)'
      : currentMode === 'supabase'
        ? 'Supabase Cloud (Đồng bộ thời gian thực)'
        : (S.isGitHubConfigured() ? 'GitHub Pages Sync (Máy A ↔ Máy B)' : 'Local Storage (Trình duyệt)');

    footer.innerHTML =
      '<div class="container">' +
      '  <div class="footer-grid">' +
      '    <div>' +
      '      <div class="brand-logo" style="margin-bottom:10px;">' +
      '        <span class="brand-icon">' + U.icons.logo + '</span>' +
      '        <span>QuizFlow</span>' +
      '      </div>' +
      '      <p class="text-secondary" style="font-size:0.875rem; max-width:400px; margin-bottom:0;">Nền tảng ôn tập trắc nghiệm trực tuyến với quy trình tách biệt rõ ràng: Developer biên soạn & phát hành bài nhanh chóng, Học viên truy cập đơn giản và làm bài ngay.</p>' +
      '    </div>' +
      '    <div>' +
      '      <div class="footer-title">Dành cho Học viên</div>' +
      '      <ul class="footer-links">' +
      '        <li><a href="#/home">Danh sách bài ôn tập</a></li>' +
      '        <li><a href="#/history">Lịch sử làm bài</a></li>' +
      '        <li><a href="#/bookmarks">Bài đã lưu</a></li>' +
      '        <li><a href="#/guide">Hướng dẫn sử dụng</a></li>' +
      '      </ul>' +
      '    </div>' +
      '    <div>' +
      '      <div class="footer-title">Tài khoản & Quản trị</div>' +
      '      <ul class="footer-links">' +
      '        <li><a href="#/login">Đăng nhập / Đổi vai trò</a></li>' +
      '        <li><a href="#/register">Đăng ký Học viên</a></li>' +
      '        <li><a href="#/dev">Developer Studio</a></li>' +
      '        <li><a href="#/profile">Hồ sơ cá nhân</a></li>' +
      '      </ul>' +
      '    </div>' +
      '  </div>' +
      '  <div class="footer-bottom">' +
      '    <span>© 2026 QuizFlow — Nền tảng ôn tập trắc nghiệm</span>' +
      '    <span class="badge badge-neutral">Lưu trữ: ' + U.escapeHtml(modeLabel) + '</span>' +
      '  </div>' +
      '</div>';
  }

  function renderShell() {
    syncShellClasses();
    renderPreviewBanner();
    renderSidebar();
    renderTopbar();
    renderFooter();
  }

  /* ------------------------------------------------------------------------
     Hash Router
     ------------------------------------------------------------------------ */
  function parseHash() {
    var raw = global.location.hash || '#/home';
    var cleaned = raw.replace(/^#/, '');
    var parts = cleaned.split('?');
    var path = parts[0] || '/home';
    if (path.charAt(0) !== '/') path = '/' + path;
    var query = {};
    if (parts[1]) {
      parts[1].split('&').forEach(function (pair) {
        var kv = pair.split('=');
        if (kv[0]) {
          query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
        }
      });
    }
    var segments = path.split('/').filter(Boolean);
    return { path: path, segments: segments, query: query };
  }

  function route() {
    if (routeCleanup) {
      try { routeCleanup(); } catch (err) { /* ignore */ }
      routeCleanup = null;
    }

    quizFocusMode = false;
    mobileSidebarOpen = false;
    notifPopoverOpen = false;
    userMenuOpen = false;

    var parsed = parseHash();
    activeRoutePath = parsed.path;
    var seg = parsed.segments;
    var mainEl = document.getElementById('app-main');
    if (!mainEl) return;

    var currentUser = QF.auth.getCurrentUser();
    var isAuthRoute = parsed.path === '/login' || parsed.path === '/register';

    if (!currentUser && !isAuthRoute) {
      if (global.location.hash && global.location.hash !== '#/login' && global.location.hash !== '#/register') {
        pendingRedirectHash = global.location.hash;
      }
      global.location.hash = '#/login';
      return;
    }

    if (currentUser && isAuthRoute) {
      global.location.hash = currentUser.role === 'developer' ? '#/dev' : '#/home';
      return;
    }

    authGateMode = !currentUser;
    renderShell();
    global.scrollTo(0, 0);

    if (seg.length === 0 || seg[0] === 'home') {
      QF.userViews.renderHomeView(mainEl);
    } else if (seg[0] === 'login') {
      QF.auth.renderLoginView(mainEl);
    } else if (seg[0] === 'register') {
      QF.auth.renderRegisterView(mainEl);
    } else if (seg[0] === 'profile') {
      QF.auth.renderProfileView(mainEl);
    } else if (seg[0] === 'quiz' && seg[1]) {
      QF.userViews.renderQuizPlayerView(mainEl, seg[1], parsed.query);
    } else if (seg[0] === 'result' && seg[1]) {
      QF.userViews.renderResultView(mainEl, seg[1]);
    } else if (seg[0] === 'history') {
      QF.userViews.renderHistoryView(mainEl);
    } else if (seg[0] === 'bookmarks') {
      QF.userViews.renderBookmarksView(mainEl);
    } else if (seg[0] === 'guide') {
      QF.userViews.renderGuideView(mainEl);
    } else if (seg[0] === 'mos') {
      QF.mos.render(mainEl, false);
    } else if (seg[0] === 'dev' && seg[1] === 'mos' && currentUser && currentUser.role === 'developer') {
      QF.mos.render(mainEl, true);
    } else if (seg[0] === 'dev') {
      if (seg[1] === 'editor') {
        QF.devViews.renderQuizEditor(mainEl, seg[2] || null);
      } else if (seg[1] === 'analytics') {
        QF.devViews.renderDevAnalytics(mainEl);
      } else {
        QF.devViews.renderDevDashboard(mainEl);
      }
    } else {
      global.location.hash = '#/home';
    }
  }

  /* ------------------------------------------------------------------------
     App Boot
     ------------------------------------------------------------------------ */
  async function init() {
    applyTheme(S.getTheme());
    await S.init();

    var backdrop = document.getElementById('sidebar-backdrop');
    if (backdrop) {
      backdrop.addEventListener('click', function () {
        toggleMobileSidebar(false);
      });
    }

    // Global click-outside handler for popovers
    document.addEventListener('click', function () {
      if (notifPopoverOpen || userMenuOpen) {
        notifPopoverOpen = false;
        userMenuOpen = false;
        renderTopbar();
        renderSidebar();
      }
    });

    // Escape closes modals, popovers, or mobile sidebar
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var modalRoot = document.getElementById('modal-root');
        if (modalRoot && !modalRoot.classList.contains('hidden')) {
          closeModal();
        } else if (mobileSidebarOpen) {
          toggleMobileSidebar(false);
        } else if (notifPopoverOpen || userMenuOpen) {
          notifPopoverOpen = false;
          userMenuOpen = false;
          renderTopbar();
          renderSidebar();
        }
      }
    });

    // React to Store Sync / Session Changes
    S.subscribe(function (ev) {
      if (!ev) return;
      if (ev.type === 'session') {
        if (ev.expired) {
          toast('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.', 'warning');
        }
        if (!QF.auth.getCurrentUser() && activeRoutePath !== '/login' && activeRoutePath !== '/register') {
          global.location.hash = '#/login';
          return;
        }
        renderShell();
        if (activeRoutePath === '/home' || activeRoutePath === '/history' || activeRoutePath === '/bookmarks') {
          route();
        }
      } else if (ev.type === 'notifications' || ev.type === 'quizzes') {
        renderShell();
      }
      if (ev.type === 'sync') {
        renderShell();
        var currentUser = QF.auth.getCurrentUser();
        var isDev = Boolean(currentUser && currentUser.role === 'developer');

        if (!isDev && ev.newQuizzes && ev.newQuizzes.length > 0) {
          var latest = ev.newQuizzes[0];
          toast('Developer vừa đăng bài mới: "' + latest.title + '"!', 'success', {
            label: 'Làm ngay',
            onClick: function () {
              QF.userViews.openStartQuizModal(latest);
            }
          });
        }

        if (isDev) {
          if (ev.newUsers && ev.newUsers.length > 0) {
            var latestUser = ev.newUsers[0];
            if (!currentUser || latestUser.id !== currentUser.id) {
              toast('Học viên mới đăng ký: ' + latestUser.displayName + ' (@' + latestUser.username + ')', 'info');
            }
          }
          if (ev.newAttempts && ev.newAttempts.length > 0) {
            var latestAtt = ev.newAttempts[0];
            if (!currentUser || latestAtt.userId !== currentUser.id) {
              toast(latestAtt.userName + ' vừa nộp bài "' + latestAtt.quizTitle + '" (' + latestAtt.scorePercent + '%)', 'success');
            }
          }
        }

        var modalRootEl = document.getElementById('modal-root');
        var modalOpen = Boolean(modalRootEl && !modalRootEl.classList.contains('hidden'));
        var mainEl = document.getElementById('app-main');
        var activeEl = document.activeElement;
        var isTypingInMain = Boolean(
          mainEl && activeEl && mainEl.contains(activeEl) &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
        );

        if (mainEl && !modalOpen && !isTypingInMain) {
          if (activeRoutePath === '/home') {
            QF.userViews.renderHomeView(mainEl);
          } else if (activeRoutePath === '/history') {
            QF.userViews.renderHistoryView(mainEl);
          } else if (activeRoutePath === '/dev/analytics') {
            QF.devViews.renderDevAnalytics(mainEl);
          } else if (activeRoutePath === '/dev') {
            QF.devViews.renderDevDashboard(mainEl);
          }
        }
      }
    });

    global.addEventListener('hashchange', route);

    if (!global.location.hash) {
      var user = QF.auth.getCurrentUser();
      global.location.hash = !user ? '#/login' : (user.role === 'developer' ? '#/dev' : '#/home');
    } else {
      route();
    }
  }

  QF.app = {
    init: init,
    setTheme: applyTheme,
    consumePendingHash: consumePendingHash,
    setPreviewMode: setPreviewMode,
    setRouteCleanup: setRouteCleanup,
    setQuizFocusMode: setQuizFocusMode,
    toggleMobileSidebar: toggleMobileSidebar
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
