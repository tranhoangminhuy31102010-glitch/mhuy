(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;
  var S = QF.store;

  var AVATAR_SWATCHES = ['#4F46E5', '#7C3AED', '#059669', '#2563EB', '#D97706', '#DC2626', '#0891B2'];

  function getCurrentUser() {
    var session = S.getSession();
    if (!session || !session.userId) return null;
    var user = S.getUserById(session.userId);
    if (!user) {
      S.clearSession(false);
      return null;
    }
    return user;
  }

  function isDeveloper() {
    var user = getCurrentUser();
    return Boolean(user && user.role === 'developer');
  }

  function requireDeveloper(container) {
    if (isDeveloper()) return true;
    var user = getCurrentUser();
    container.innerHTML =
      '<div class="container">' +
      '  <div class="auth-wrapper">' +
      '    <div class="card" style="text-align:center; padding: 32px 24px;">' +
      '      <div class="empty-state-icon" style="background: var(--danger-soft); color: var(--danger);">' + U.icons.shield + '</div>' +
      '      <h2 style="margin-bottom:8px;">Khu vực dành riêng cho Developer</h2>' +
      '      <p class="text-secondary" style="margin-bottom:20px;">' +
             (user
               ? 'Tài khoản hiện tại (<strong>' + U.escapeHtml(user.displayName) + '</strong>) là Tài khoản Thường nên không có quyền truy cập Developer Studio.'
               : 'Vui lòng đăng nhập bằng tài khoản Developer để tạo, chỉnh sửa hoặc đăng bài ôn tập.') +
      '      </p>' +
      '      <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">' +
      '        <a href="#/home" class="btn btn-secondary">Về danh sách bài ôn tập</a>' +
               (!user ? '<a href="#/login" class="btn btn-dev">Đăng nhập ngay</a>' : '') +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';
    return false;
  }

  function renderAuthThemeToggle() {
    var isDark = S.getTheme() === 'dark';
    return (
      '<button type="button" id="auth-theme-toggle" class="icon-btn auth-theme-float" title="Đổi giao diện Sáng / Tối" aria-label="Đổi giao diện">' +
        (isDark ? U.icons.sun : U.icons.moon) +
      '</button>'
    );
  }

  function bindAuthThemeToggle(container) {
    var btn = container.querySelector('#auth-theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = S.getTheme() === 'dark' ? 'light' : 'dark';
      if (QF.app && typeof QF.app.setTheme === 'function') {
        QF.app.setTheme(next);
      } else {
        S.setTheme(next);
      }
      btn.innerHTML = next === 'dark' ? U.icons.sun : U.icons.moon;
    });
  }

  function renderPasswordMeterHtml(prefix) {
    return (
      '<div class="password-strength-wrap">' +
      '  <div style="display:flex; justify-content:space-between; font-size:0.78rem; margin-bottom:4px;">' +
      '    <span class="text-muted">Độ mạnh mật khẩu</span>' +
      '    <strong id="' + prefix + '-strength-label">—</strong>' +
      '  </div>' +
      '  <div class="password-strength-track"><div id="' + prefix + '-strength-fill" class="password-strength-fill"></div></div>' +
      '  <div class="password-rules-list">' +
      '    <span id="' + prefix + '-rule-len" class="password-rule-item">• Tối thiểu 8 ký tự</span>' +
      '    <span id="' + prefix + '-rule-let" class="password-rule-item">• Có chữ cái</span>' +
      '    <span id="' + prefix + '-rule-num" class="password-rule-item">• Có chữ số</span>' +
      '  </div>' +
      '</div>'
    );
  }

  function bindPasswordMeter(container, inputEl, prefix) {
    if (!inputEl) return;
    var labelEl = container.querySelector('#' + prefix + '-strength-label');
    var fillEl = container.querySelector('#' + prefix + '-strength-fill');
    var rLen = container.querySelector('#' + prefix + '-rule-len');
    var rLet = container.querySelector('#' + prefix + '-rule-let');
    var rNum = container.querySelector('#' + prefix + '-rule-num');

    inputEl.addEventListener('input', function () {
      var val = inputEl.value;
      if (!val) {
        if (labelEl) labelEl.textContent = '—';
        if (fillEl) fillEl.className = 'password-strength-fill';
        if (rLen) rLen.classList.remove('met');
        if (rLet) rLet.classList.remove('met');
        if (rNum) rNum.classList.remove('met');
        return;
      }
      var res = U.validatePasswordStrength(val);
      if (labelEl) labelEl.textContent = res.label;
      if (fillEl) fillEl.className = 'password-strength-fill level-' + Math.max(1, Math.min(4, res.score));
      if (rLen) rLen.classList.toggle('met', res.checks.length);
      if (rLet) rLet.classList.toggle('met', res.checks.hasLetter);
      if (rNum) rNum.classList.toggle('met', res.checks.hasNumber);
    });
  }

  /* ------------------------------------------------------------------------
     Mandatory Login View (No hardcoded credentials or demo shortcuts)
     ------------------------------------------------------------------------ */
  function renderLoginView(container) {
    container.innerHTML =
      renderAuthThemeToggle() +
      '<div class="container">' +
      '  <div class="auth-wrapper">' +
      '    <div class="card auth-portal-card">' +
      '      <div style="text-align:center; margin-bottom:18px;">' +
      '        <div class="brand-icon" style="width:48px; height:48px; margin:0 auto 12px;">' + U.icons.logo + '</div>' +
      '        <h1 class="page-title" style="font-size:1.55rem;">Đăng nhập QuizFlow</h1>' +
      '        <p class="text-secondary" style="font-size:0.9rem; margin-bottom:0;">Hệ thống yêu cầu đăng nhập để làm bài ôn tập và lưu kết quả cá nhân</p>' +
      '      </div>' +
      '      <div class="auth-security-note">' +
               U.icons.lock +
      '        <span>Phiên đăng nhập được mã hóa và tự động hết hạn để bảo vệ tài khoản của bạn.</span>' +
      '      </div>' +
      '      <div id="login-error" class="form-error hidden"></div>' +
      '      <form id="login-form">' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="login-id">Tên đăng nhập hoặc Email</label>' +
      '          <input id="login-id" class="form-control" type="text" placeholder="Nhập tên đăng nhập hoặc email" autocomplete="username" required>' +
      '        </div>' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="login-pass">Mật khẩu</label>' +
      '          <div style="display:flex; gap:8px;">' +
      '            <input id="login-pass" class="form-control" type="password" placeholder="Nhập mật khẩu" autocomplete="current-password" required>' +
      '            <button type="button" id="toggle-pass-btn" class="btn btn-secondary" title="Hiện/Ẩn mật khẩu" aria-label="Hiện/Ẩn mật khẩu">' + U.icons.eye + '</button>' +
      '          </div>' +
      '        </div>' +
      '        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; gap:10px; flex-wrap:wrap;">' +
      '          <label class="checkbox-row" style="font-size:0.86rem;">' +
      '            <input type="checkbox" id="login-remember">' +
      '            <span>Ghi nhớ đăng nhập (7 ngày)</span>' +
      '          </label>' +
      '          <span class="text-muted" style="font-size:0.78rem;">Mặc định: tự đăng xuất khi đóng tab</span>' +
      '        </div>' +
      '        <button type="submit" id="login-submit-btn" class="btn btn-primary" style="width:100%; padding:11px;">Đăng nhập</button>' +
      '      </form>' +
      '      <div style="text-align:center; margin-top:20px; padding-top:16px; border-top:1px solid var(--border-color); font-size:0.9rem;">' +
      '        Chưa có tài khoản? <a href="#/register" style="font-weight:700;">Tạo tài khoản Học viên mới</a>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    bindAuthThemeToggle(container);

    var form = container.querySelector('#login-form');
    var errBox = container.querySelector('#login-error');
    var passInput = container.querySelector('#login-pass');
    var toggleBtn = container.querySelector('#toggle-pass-btn');

    toggleBtn.addEventListener('click', function () {
      var show = passInput.type === 'password';
      passInput.type = show ? 'text' : 'password';
      toggleBtn.innerHTML = show ? U.icons.eyeOff : U.icons.eye;
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.classList.add('hidden');
      var idVal = container.querySelector('#login-id').value;
      var passVal = passInput.value;
      var remember = container.querySelector('#login-remember').checked;
      var btn = container.querySelector('#login-submit-btn');
      btn.disabled = true;
      try {
        var user = await S.login(idVal, passVal, remember);
        if (QF.app && typeof QF.app.setPreviewMode === 'function') {
          QF.app.setPreviewMode(false);
        }
        QF.ui.toast('Chào mừng, ' + user.displayName + '!', 'success');
        var nextHash = QF.app && typeof QF.app.consumePendingHash === 'function'
          ? QF.app.consumePendingHash(user)
          : '';
        global.location.hash = nextHash || (user.role === 'developer' ? '#/dev' : '#/home');
      } catch (err) {
        errBox.textContent = err.message || 'Thông tin đăng nhập không chính xác.';
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Mandatory Register View (Strong Password Policy, Always Regular User)
     ------------------------------------------------------------------------ */
  function renderRegisterView(container) {
    container.innerHTML =
      renderAuthThemeToggle() +
      '<div class="container">' +
      '  <div class="auth-wrapper">' +
      '    <div class="card auth-portal-card">' +
      '      <div style="text-align:center; margin-bottom:18px;">' +
      '        <div class="brand-icon" style="width:48px; height:48px; margin:0 auto 12px;">' + U.icons.logo + '</div>' +
      '        <h1 class="page-title" style="font-size:1.55rem;">Tạo tài khoản Học viên</h1>' +
      '        <p class="text-secondary" style="font-size:0.9rem; margin-bottom:0;">Đăng ký tài khoản để xem và làm các bài ôn tập trên hệ thống</p>' +
      '      </div>' +
      '      <div id="reg-error" class="form-error hidden"></div>' +
      '      <form id="register-form">' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="reg-name">Họ và tên *</label>' +
      '          <input id="reg-name" class="form-control" type="text" placeholder="Ví dụ: Nguyễn Văn An" minlength="2" maxlength="60" required>' +
      '        </div>' +
      '        <div class="form-row">' +
      '          <div class="form-group">' +
      '            <label class="form-label" for="reg-username">Tên đăng nhập *</label>' +
      '            <input id="reg-username" class="form-control" type="text" placeholder="4–24 ký tự (chữ, số, _)" minlength="4" maxlength="24" autocomplete="username" required>' +
      '          </div>' +
      '          <div class="form-group">' +
      '            <label class="form-label" for="reg-email">Email *</label>' +
      '            <input id="reg-email" class="form-control" type="email" placeholder="ten@example.com" autocomplete="email" required>' +
      '          </div>' +
      '        </div>' +
      '        <div class="form-group" style="margin-bottom:6px;">' +
      '          <label class="form-label" for="reg-pass">Mật khẩu *</label>' +
      '          <div style="display:flex; gap:8px;">' +
      '            <input id="reg-pass" class="form-control" type="password" placeholder="Ít nhất 8 ký tự, gồm chữ và số" minlength="8" autocomplete="new-password" required>' +
      '            <button type="button" id="reg-toggle-pass" class="btn btn-secondary" title="Hiện/Ẩn mật khẩu">' + U.icons.eye + '</button>' +
      '          </div>' +
      '        </div>' +
               renderPasswordMeterHtml('reg') +
      '        <div class="form-group">' +
      '          <label class="form-label" for="reg-pass2">Xác nhận mật khẩu *</label>' +
      '          <input id="reg-pass2" class="form-control" type="password" placeholder="Nhập lại mật khẩu" minlength="8" autocomplete="new-password" required>' +
      '        </div>' +
      '        <button type="submit" id="reg-submit-btn" class="btn btn-primary" style="width:100%; padding:11px;">Đăng ký & Bắt đầu ôn tập</button>' +
      '      </form>' +
      '      <div style="text-align:center; margin-top:20px; padding-top:16px; border-top:1px solid var(--border-color); font-size:0.9rem;">' +
      '        Đã có tài khoản? <a href="#/login" style="font-weight:700;">Đăng nhập</a>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    bindAuthThemeToggle(container);

    var form = container.querySelector('#register-form');
    var errBox = container.querySelector('#reg-error');
    var passInput = container.querySelector('#reg-pass');
    var toggleBtn = container.querySelector('#reg-toggle-pass');

    bindPasswordMeter(container, passInput, 'reg');

    toggleBtn.addEventListener('click', function () {
      var show = passInput.type === 'password';
      passInput.type = show ? 'text' : 'password';
      toggleBtn.innerHTML = show ? U.icons.eyeOff : U.icons.eye;
    });

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.classList.add('hidden');
      var displayName = container.querySelector('#reg-name').value;
      var username = container.querySelector('#reg-username').value;
      var email = container.querySelector('#reg-email').value;
      var pass = passInput.value;
      var pass2 = container.querySelector('#reg-pass2').value;

      var pwCheck = U.validatePasswordStrength(pass);
      if (!pwCheck.valid) {
        errBox.textContent = pwCheck.error;
        errBox.classList.remove('hidden');
        return;
      }

      if (pass !== pass2) {
        errBox.textContent = 'Mật khẩu xác nhận không khớp.';
        errBox.classList.remove('hidden');
        return;
      }

      var btn = container.querySelector('#reg-submit-btn');
      btn.disabled = true;
      try {
        var user = await S.register({ displayName: displayName, username: username, email: email, password: pass });
        QF.ui.toast('Tạo tài khoản thành công! Chào mừng ' + user.displayName, 'success');
        global.location.hash = '#/home';
      } catch (err) {
        errBox.textContent = err.message || 'Không thể đăng ký tài khoản.';
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
      }
    });
  }

  /* ------------------------------------------------------------------------
     Profile View
     ------------------------------------------------------------------------ */
  function renderProfileView(container) {
    var user = getCurrentUser();
    if (!user) {
      global.location.hash = '#/login';
      return;
    }

    var attempts = S.getAttempts({ userId: user.id });
    var bookmarks = S.getBookmarks(user.id);
    var avgScore = attempts.length
      ? Math.round(attempts.reduce(function (sum, a) { return sum + a.scorePercent; }, 0) / attempts.length)
      : 0;
    var selectedColor = user.avatarColor || '#4F46E5';
    var isDevUser = user.role === 'developer';

    container.innerHTML =
      '<div class="container">' +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Hồ sơ cá nhân</h1>' +
      '      <p class="page-subtitle">Quản lý thông tin tài khoản và bảo mật cá nhân</p>' +
      '    </div>' +
      '    <span class="badge ' + (isDevUser ? 'badge-dev' : 'badge-success') + '" style="font-size:0.85rem; padding:6px 12px;">' +
             (isDevUser ? 'Tài khoản Developer' : 'Tài khoản Thường (Học viên)') +
      '    </span>' +
      '  </div>' +
      '  <div class="stats-grid" style="grid-template-columns: repeat(3, minmax(0, 1fr));">' +
      '    <div class="stat-card"><span class="stat-label">Bài đã hoàn thành</span><span class="stat-value">' + attempts.length + '</span></div>' +
      '    <div class="stat-card"><span class="stat-label">Điểm trung bình</span><span class="stat-value">' + avgScore + '%</span></div>' +
      '    <div class="stat-card"><span class="stat-label">Bài đã lưu</span><span class="stat-value">' + bookmarks.length + '</span></div>' +
      '  </div>' +
      '  <div class="two-col-grid">' +
      '    <div class="card">' +
      '      <h3 style="margin-bottom:16px;">Thông tin hiển thị</h3>' +
      '      <div style="display:flex; align-items:center; gap:14px; margin-bottom:18px;">' +
      '        <div id="profile-avatar-preview" class="avatar-circle" style="width:54px; height:54px; font-size:1.1rem; background:' + U.escapeHtml(selectedColor) + ';">' + U.escapeHtml(U.getInitials(user.displayName)) + '</div>' +
      '        <div>' +
      '          <div style="font-weight:700;">@' + U.escapeHtml(user.username) + '</div>' +
      '          <div class="text-muted" style="font-size:0.85rem;">' + U.escapeHtml(user.email) + '</div>' +
      '        </div>' +
      '      </div>' +
      '      <form id="profile-form">' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="prof-name">Họ và tên</label>' +
      '          <input id="prof-name" class="form-control" type="text" value="' + U.escapeHtml(user.displayName) + '" minlength="2" maxlength="60" required>' +
      '        </div>' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="prof-bio">Giới thiệu ngắn</label>' +
      '          <textarea id="prof-bio" class="form-control" rows="3" placeholder="Mục tiêu ôn tập của bạn...">' + U.escapeHtml(user.bio || '') + '</textarea>' +
      '        </div>' +
      '        <div class="form-group">' +
      '          <label class="form-label">Màu ảnh đại diện</label>' +
      '          <div class="swatch-list">' +
                 AVATAR_SWATCHES.map(function (c) {
                   return '<button type="button" class="swatch-btn ' + (c === selectedColor ? 'active' : '') + '" data-color="' + c + '" style="background:' + c + ';" aria-label="' + c + '"></button>';
                 }).join('') +
      '          </div>' +
      '        </div>' +
      '        <button type="submit" class="btn btn-primary">Lưu thay đổi</button>' +
      '      </form>' +
      '    </div>' +
      '    <div style="display:flex; flex-direction:column; gap:20px;">' +
      '      <div class="card">' +
      '        <h3 style="margin-bottom:16px;">Đổi mật khẩu</h3>' +
      '        <div id="pw-error" class="form-error hidden"></div>' +
      '        <form id="password-form">' +
      '          <div class="form-group">' +
      '            <label class="form-label" for="pw-old">Mật khẩu hiện tại</label>' +
      '            <input id="pw-old" class="form-control" type="password" autocomplete="current-password" required>' +
      '          </div>' +
      '          <div class="form-group" style="margin-bottom:6px;">' +
      '            <label class="form-label" for="pw-new">Mật khẩu mới</label>' +
      '            <input id="pw-new" class="form-control" type="password" minlength="8" autocomplete="new-password" required>' +
      '          </div>' +
                 renderPasswordMeterHtml('pw') +
      '          <div class="form-group">' +
      '            <label class="form-label" for="pw-new2">Nhập lại mật khẩu mới</label>' +
      '            <input id="pw-new2" class="form-control" type="password" minlength="8" autocomplete="new-password" required>' +
      '          </div>' +
      '          <button type="submit" class="btn btn-secondary">Cập nhật mật khẩu</button>' +
      '        </form>' +
      '      </div>' +
             (isDevUser
               ? '<div class="card">' +
                 '  <h3 style="margin-bottom:8px;">Khôi phục dữ liệu hệ thống</h3>' +
                 '  <p class="text-secondary" style="font-size:0.88rem; margin-bottom:14px;">Chỉ tài khoản Developer mới có thể đặt lại toàn bộ dữ liệu về mặc định. Yêu cầu nhập mật khẩu để xác nhận.</p>' +
                 '  <button type="button" id="reset-demo-btn" class="btn btn-danger btn-sm">' + U.icons.refresh + ' Khôi phục dữ liệu mặc định</button>' +
                 '</div>'
               : '') +
      '    </div>' +
      '  </div>' +
      '</div>';

    var preview = container.querySelector('#profile-avatar-preview');
    container.querySelectorAll('[data-color]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedColor = btn.getAttribute('data-color');
        preview.style.background = selectedColor;
        container.querySelectorAll('[data-color]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
      });
    });

    container.querySelector('#profile-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      try {
        await S.updateProfile(user.id, {
          displayName: container.querySelector('#prof-name').value,
          bio: container.querySelector('#prof-bio').value,
          avatarColor: selectedColor
        });
        QF.ui.toast('Đã cập nhật hồ sơ thành công!', 'success');
      } catch (err) {
        QF.ui.toast(err.message || 'Không thể cập nhật hồ sơ.', 'error');
      }
    });

    bindPasswordMeter(container, container.querySelector('#pw-new'), 'pw');

    container.querySelector('#password-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var pwErr = container.querySelector('#pw-error');
      pwErr.classList.add('hidden');
      var oldP = container.querySelector('#pw-old').value;
      var newP = container.querySelector('#pw-new').value;
      var newP2 = container.querySelector('#pw-new2').value;
      var strength = U.validatePasswordStrength(newP);
      if (!strength.valid) {
        pwErr.textContent = strength.error;
        pwErr.classList.remove('hidden');
        return;
      }
      if (newP !== newP2) {
        pwErr.textContent = 'Mật khẩu mới nhập lại không khớp.';
        pwErr.classList.remove('hidden');
        return;
      }
      try {
        await S.changePassword(user.id, oldP, newP);
        e.target.reset();
        QF.ui.toast('Đã đổi mật khẩu thành công!', 'success');
      } catch (err) {
        pwErr.textContent = err.message || 'Đổi mật khẩu thất bại.';
        pwErr.classList.remove('hidden');
      }
    });

    var resetBtn = container.querySelector('#reset-demo-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        QF.ui.openModal({
          title: 'Xác nhận khôi phục dữ liệu',
          bodyHtml:
            '<p class="text-secondary" style="margin-bottom:12px;">Mọi bài ôn tập và lịch sử làm bài hiện tại sẽ được đặt lại về mặc định. Nhập mật khẩu Developer của bạn để xác nhận:</p>' +
            '<div id="reset-pwd-err" class="form-error hidden"></div>' +
            '<div class="form-group" style="margin-bottom:0;"><label class="form-label" for="reset-confirm-pwd">Mật khẩu xác nhận</label><input id="reset-confirm-pwd" type="password" class="form-control" required></div>',
          footerHtml:
            '<button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>' +
            '<button type="button" id="reset-confirm-go" class="btn btn-danger">Khôi phục ngay</button>',
          onMount: function (modalEl) {
            modalEl.querySelector('#reset-confirm-go').addEventListener('click', async function () {
              var pwd = modalEl.querySelector('#reset-confirm-pwd').value;
              var errEl = modalEl.querySelector('#reset-pwd-err');
              errEl.classList.add('hidden');
              try {
                await S.resetDemoData(pwd);
                QF.ui.closeModal();
                QF.ui.toast('Đã khôi phục dữ liệu mặc định.', 'success');
                global.location.hash = '#/dev';
              } catch (err) {
                errEl.textContent = err.message || 'Mật khẩu xác nhận không đúng.';
                errEl.classList.remove('hidden');
              }
            });
          }
        });
      });
    }
  }

  QF.auth = {
    getCurrentUser: getCurrentUser,
    isDeveloper: isDeveloper,
    requireDeveloper: requireDeveloper,
    renderLoginView: renderLoginView,
    renderRegisterView: renderRegisterView,
    renderProfileView: renderProfileView
  };
})(window);
