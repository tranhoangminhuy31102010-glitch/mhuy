(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;
  var S = QF.store;

  var dashFilter = {
    search: '',
    status: 'all',
    category: 'all'
  };

  var pendingImportPayload = null;

  function renderDevSubnav() {
    return '';
  }

  function bindDevSubnavEvents() {}

  function openSupabaseModal(onDone) {
    var cfg = S.getSupabaseConfig();
    var isConnected = S.getMode() === 'supabase';

    var bodyHtml =
      '<div id="sb-sync-err" class="form-error hidden"></div>' +
      '<div style="padding:10px 12px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px solid var(--border-color); margin-bottom:14px; font-size:0.84rem;">' +
      '  <div style="font-weight:700; margin-bottom:4px;">Cách theo dõi mọi tài khoản & bài làm học viên qua Supabase (Miễn phí):</div>' +
      '  <ol style="margin:0; padding-left:18px; color:var(--text-secondary); line-height:1.6;">' +
      '    <li>Tạo project miễn phí tại <strong>supabase.com</strong> → mở <strong>SQL Editor</strong> → dán và chạy toàn bộ nội dung file <code class="inline-code">supabase-schema.sql</code>.</li>' +
      '    <li>Vào <strong>Project Settings → API</strong>, copy <strong>Project URL</strong> và <strong>anon public key</strong> dán vào 2 ô bên dưới rồi bấm <strong>Kiểm tra & Kết nối</strong>.</li>' +
      '    <li>Bấm <strong>Tải file supabase-config.json</strong> và tải lên thư mục <code class="inline-code">data/</code> trên GitHub để học viên ở mọi máy tự động kết nối cùng dữ liệu.</li>' +
      '  </ol>' +
      '</div>' +
      '<div class="form-group">' +
      '  <label class="form-label" for="sb-url">Supabase Project URL *</label>' +
      '  <input id="sb-url" class="form-control" type="url" value="' + U.escapeHtml(cfg.url || '') + '" placeholder="https://xxxxxxxxxxxx.supabase.co">' +
      '</div>' +
      '<div class="form-group">' +
      '  <label class="form-label" for="sb-anon-key">Supabase Anon Public Key *</label>' +
      '  <textarea id="sb-anon-key" class="form-control" rows="3" placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...">' + U.escapeHtml(cfg.anonKey || '') + '</textarea>' +
      '  <span class="text-muted" style="font-size:0.78rem;">Chỉ dùng Anon Public Key (tuyệt đối không dán service_role key).</span>' +
      '</div>' +
      (isConnected
        ? '<div class="text-success" style="font-size:0.84rem; font-weight:600;">Trạng thái: Đang kết nối Supabase Cloud (' + (cfg.source === 'repo' ? 'từ file data/supabase-config.json' : 'lưu trên trình duyệt này') + ')</div>'
        : '');

    var footerHtml =
      '<div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px; flex-wrap:wrap;">' +
      '  <div style="display:flex; gap:8px; flex-wrap:wrap;">' +
           (cfg.source === 'local' ? '<button type="button" id="sb-disconnect-btn" class="btn btn-danger btn-sm">Ngắt kết nối cục bộ</button>' : '') +
      '    <button type="button" id="sb-download-btn" class="btn btn-secondary btn-sm">' + U.icons.download + ' Tải file supabase-config.json</button>' +
      '  </div>' +
      '  <div style="display:flex; gap:8px;">' +
      '    <button type="button" class="btn btn-secondary" data-close-modal>Đóng</button>' +
      '    <button type="button" id="sb-test-save-btn" class="btn btn-dev">' + U.icons.check + ' Kiểm tra & Kết nối</button>' +
      '  </div>' +
      '</div>';

    QF.ui.openModal({
      title: 'Kết nối Supabase Cloud (Theo dõi Học viên)',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      size: 'lg',
      onMount: function (modalEl) {
        var errBox = modalEl.querySelector('#sb-sync-err');

        function readForm() {
          return {
            url: modalEl.querySelector('#sb-url').value.trim(),
            anonKey: modalEl.querySelector('#sb-anon-key').value.trim()
          };
        }

        var discBtn = modalEl.querySelector('#sb-disconnect-btn');
        if (discBtn) {
          discBtn.addEventListener('click', function () {
            S.clearSupabaseConfig();
            QF.ui.closeModal();
            QF.ui.toast('Đã ngắt cấu hình Supabase cục bộ.', 'info');
            if (typeof onDone === 'function') onDone();
          });
        }

        modalEl.querySelector('#sb-download-btn').addEventListener('click', function () {
          errBox.classList.add('hidden');
          var form = readForm();
          if (!form.url || !form.anonKey) {
            errBox.textContent = 'Vui lòng nhập Project URL và Anon Key trước khi tải file.';
            errBox.classList.remove('hidden');
            return;
          }
          S.downloadSupabaseConfigJson(form.url, form.anonKey);
          QF.ui.toast('Đã tải supabase-config.json! Hãy tải file này vào thư mục data/ trên GitHub.', 'success');
        });

        modalEl.querySelector('#sb-test-save-btn').addEventListener('click', async function () {
          errBox.classList.add('hidden');
          var form = readForm();
          var btn = modalEl.querySelector('#sb-test-save-btn');
          btn.disabled = true;
          try {
            await S.testSupabaseConnection(form.url, form.anonKey);
            S.saveSupabaseConfig(form.url, form.anonKey);
            QF.ui.closeModal();
            QF.ui.toast('Kết nối Supabase thành công! Hãy đăng nhập lại bằng tài khoản Developer trên Supabase.', 'success');
            if (typeof onDone === 'function') onDone();
          } catch (err) {
            errBox.textContent = err.message || 'Không thể kết nối Supabase.';
            errBox.classList.remove('hidden');
          } finally {
            btn.disabled = false;
          }
        });
      }
    });
  }

  function openGitHubSyncModal(onSynced) {
    var cfg = S.getGitHubConfig();
    var hasToken = Boolean(S.getGitHubToken());
    var meta = S.getGitHubMeta();

    var bodyHtml =
      '<div id="gh-sync-err" class="form-error hidden"></div>' +
      '<div style="padding:10px 12px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); border:1px solid var(--border-color); margin-bottom:14px; font-size:0.84rem;">' +
      '  <div style="font-weight:700; margin-bottom:4px;">Cách đồng bộ giữa Máy A (Developer) và Máy B (Học viên) qua GitHub:</div>' +
      '  <ol style="margin:0; padding-left:18px; color:var(--text-secondary); line-height:1.6;">' +
      '    <li>Trên GitHub, vào <strong>Settings → Developer settings → Personal access tokens → Fine-grained tokens</strong>.</li>' +
      '    <li>Tạo token cho đúng repository chứa web này với quyền <strong>Repository permissions → Contents: Read and write</strong>.</li>' +
      '    <li>Dán token vào ô bên dưới trên <strong>Máy A</strong>. Máy B (Học viên) chỉ cần mở link GitHub Pages là tự động thấy bài mới, không cần nhập token.</li>' +
      '  </ol>' +
      '</div>' +
      '<div class="form-row">' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="gh-owner">GitHub Username / Owner *</label>' +
      '    <input id="gh-owner" class="form-control" type="text" value="' + U.escapeHtml(cfg.owner) + '" placeholder="Ví dụ: nguyenvana">' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="gh-repo">Tên Repository *</label>' +
      '    <input id="gh-repo" class="form-control" type="text" value="' + U.escapeHtml(cfg.repo) + '" placeholder="Ví dụ: quizflow">' +
      '  </div>' +
      '</div>' +
      '<div class="form-row">' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="gh-branch">Nhánh (Branch)</label>' +
      '    <input id="gh-branch" class="form-control" type="text" value="' + U.escapeHtml(cfg.branch) + '" placeholder="main">' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="gh-path">Đường dẫn file dữ liệu</label>' +
      '    <input id="gh-path" class="form-control" type="text" value="' + U.escapeHtml(cfg.path) + '">' +
      '  </div>' +
      '</div>' +
      '<div class="form-group">' +
      '  <label class="form-label" for="gh-token">GitHub Personal Access Token (PAT)</label>' +
      '  <input id="gh-token" class="form-control" type="password" placeholder="' + (hasToken ? 'Đã lưu token (nhập mới nếu muốn đổi)' : 'github_pat_... hoặc ghp_...') + '">' +
      '  <span class="text-muted" style="font-size:0.78rem;">Token chỉ lưu cục bộ trên trình duyệt của bạn, không bao giờ gửi lên repo.</span>' +
      '</div>' +
      '<label class="checkbox-row" style="margin-bottom:8px;">' +
      '  <input type="checkbox" id="gh-autosync" ' + (cfg.autoSync ? 'checked' : '') + '>' +
      '  <span>Tự động đẩy bài lên GitHub mỗi khi đăng / sửa / xóa bài</span>' +
      '</label>' +
      (meta.lastPushAt ? '<div class="text-muted" style="font-size:0.78rem;">Lần đẩy gần nhất: ' + U.formatDate(meta.lastPushAt) + '</div>' : '') +
      (meta.lastSyncError ? '<div class="text-danger" style="font-size:0.78rem; margin-top:4px;">Lỗi gần nhất: ' + U.escapeHtml(meta.lastSyncError) + '</div>' : '');

    var footerHtml =
      '<div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:8px; flex-wrap:wrap;">' +
      '  <div style="display:flex; gap:8px;">' +
           (hasToken ? '<button type="button" id="gh-disconnect-btn" class="btn btn-danger btn-sm">Ngắt kết nối</button>' : '') +
      '    <button type="button" id="gh-pull-btn" class="btn btn-secondary btn-sm">' + U.icons.download + ' Kéo bài từ GitHub</button>' +
      '  </div>' +
      '  <div style="display:flex; gap:8px;">' +
      '    <button type="button" class="btn btn-secondary" data-close-modal>Đóng</button>' +
      '    <button type="button" id="gh-save-push-btn" class="btn btn-dev">' + U.icons.upload + ' Lưu & Đẩy bài lên GitHub</button>' +
      '  </div>' +
      '</div>';

    QF.ui.openModal({
      title: 'Đồng bộ GitHub Pages (Máy A ↔ Máy B)',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      size: 'lg',
      onMount: function (modalEl) {
        var errBox = modalEl.querySelector('#gh-sync-err');

        function readForm() {
          return {
            cfg: {
              owner: modalEl.querySelector('#gh-owner').value,
              repo: modalEl.querySelector('#gh-repo').value,
              branch: modalEl.querySelector('#gh-branch').value,
              path: modalEl.querySelector('#gh-path').value,
              autoSync: modalEl.querySelector('#gh-autosync').checked
            },
            token: modalEl.querySelector('#gh-token').value
          };
        }

        var discBtn = modalEl.querySelector('#gh-disconnect-btn');
        if (discBtn) {
          discBtn.addEventListener('click', function () {
            S.clearGitHubToken();
            QF.ui.closeModal();
            QF.ui.toast('Đã xóa GitHub Token khỏi trình duyệt này.', 'info');
            if (typeof onSynced === 'function') onSynced();
          });
        }

        modalEl.querySelector('#gh-pull-btn').addEventListener('click', async function () {
          errBox.classList.add('hidden');
          var form = readForm();
          S.saveGitHubConfig(form.cfg, form.token);
          try {
            var res = await S.pullFromGitHub({ silent: false, force: true });
            QF.ui.closeModal();
            QF.ui.toast('Đã tải ' + (res.count || 0) + ' bài ôn tập công khai từ GitHub.', 'success');
            if (typeof onSynced === 'function') onSynced();
          } catch (err) {
            errBox.textContent = err.message || 'Không thể tải dữ liệu từ GitHub.';
            errBox.classList.remove('hidden');
          }
        });

        modalEl.querySelector('#gh-save-push-btn').addEventListener('click', async function () {
          errBox.classList.add('hidden');
          var form = readForm();
          S.saveGitHubConfig(form.cfg, form.token);
          var btn = modalEl.querySelector('#gh-save-push-btn');
          btn.disabled = true;
          try {
            var res = await S.pushToGitHub();
            QF.ui.closeModal();
            QF.ui.toast('Đã đẩy ' + res.count + ' bài ôn tập lên GitHub! Các máy khác sẽ thấy bài mới.', 'success');
            if (typeof onSynced === 'function') onSynced();
          } catch (err) {
            errBox.textContent = err.message || 'Đồng bộ lên GitHub thất bại.';
            errBox.classList.remove('hidden');
          } finally {
            btn.disabled = false;
          }
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Plain Text, JSON & Word/PDF Import Helpers
     ------------------------------------------------------------------------ */
  function parsePlainTextQuestions(rawText) {
    if (QF.fileImport && typeof QF.fileImport.parseRawText === 'function') {
      return QF.fileImport.parseRawText(rawText, '');
    }
    return { questions: [], warnings: ['Chưa nạp bộ phân tích văn bản.'] };
  }

  function answerSourceLabel(source) {
    if (source === 'marker') return 'Đánh dấu * / [Đúng]';
    if (source === 'explicit') return 'Dòng Đáp án';
    if (source === 'key_table') return 'Bảng đáp án cuối bài';
    if (source === 'format_red') return 'Tự nhận diện: Tô đỏ';
    if (source === 'format_underline') return 'Tự nhận diện: Gạch chân';
    if (source === 'format_bold') return 'Tự nhận diện: In đậm';
    if (source === 'format_highlighted') return 'Tự nhận diện: Tô nền (Highlight)';
    if (source === 'format_colored') return 'Tự nhận diện: Tô màu';
    if (source === 'format') return 'Tự nhận diện: Định dạng nổi bật';
    return 'Chưa có đáp án — chọn bên dưới';
  }

  function bindFileDropzone(dropEl, inputEl, statusEl, onParsed) {
    if (!dropEl || !inputEl) return;

    async function handleFile(file) {
      if (!file) return;
      dropEl.classList.add('loading');
      if (statusEl) {
        statusEl.classList.remove('hidden');
        statusEl.innerHTML = '<span class="text-secondary">Đang đọc và kiểm tra nội dung tệp <strong>' + U.escapeHtml(file.name) + '</strong>...</span>';
      }
      try {
        var result = await QF.fileImport.processFile(file);
        if (statusEl) statusEl.classList.add('hidden');
        dropEl.classList.remove('loading');
        inputEl.value = '';
        onParsed(result);
      } catch (err) {
        dropEl.classList.remove('loading');
        inputEl.value = '';
        var msg = err && err.message ? err.message : 'Không thể đọc tệp đã chọn.';
        if (statusEl) {
          statusEl.classList.remove('hidden');
          statusEl.innerHTML = '<div class="form-error" style="margin-bottom:0;">' + U.escapeHtml(msg) + '</div>';
        } else {
          QF.ui.toast(msg, 'error');
        }
      }
    }

    dropEl.addEventListener('click', function () {
      inputEl.click();
    });

    dropEl.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropEl.classList.add('dragover');
    });

    dropEl.addEventListener('dragleave', function () {
      dropEl.classList.remove('dragover');
    });

    dropEl.addEventListener('drop', function (e) {
      e.preventDefault();
      dropEl.classList.remove('dragover');
      var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      handleFile(file);
    });

    inputEl.addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      handleFile(file);
    });
  }

  function openDocumentCheckModal(result, options, onConfirmImport) {
    var opts = options || {};
    var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
    var working = {
      fileName: result.fileName || '',
      fileType: result.fileType || 'FILE',
      suggestedTitle: result.suggestedTitle || '',
      rawText: result.rawText || '',
      warnings: (result.warnings || []).slice(),
      questions: (result.questions || []).map(function (q) {
        return Object.assign({}, q, {
          selected: true,
          options: (q.options || []).slice(),
          correctIndices: (q.correctIndices || []).slice()
        });
      })
    };

    var filterMode = 'all'; // 'all' | 'review'
    var showRaw = working.questions.length === 0;

    var bodyHtml = '<div id="doc-check-root"></div>';
    var footerHtml =
      '<div style="display:flex; align-items:center; justify-content:space-between; width:100%; gap:12px; flex-wrap:wrap;">' +
      '  <div>' +
           (opts.allowReplaceToggle
             ? '<label class="checkbox-row" style="font-size:0.86rem;"><input type="checkbox" id="doc-replace-all"><span>Thay thế câu hỏi hiện tại</span></label>'
             : '') +
      '  </div>' +
      '  <div style="display:flex; gap:8px;">' +
      '    <button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>' +
      '    <button type="button" id="doc-confirm-create-btn" class="btn btn-dev">' + U.icons.checkCircle + ' Tạo bài trắc nghiệm</button>' +
      '  </div>' +
      '</div>';

    QF.ui.openModal({
      title: 'Kiểm tra nội dung trích xuất từ ' + (working.fileType || 'tài liệu'),
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      size: 'lg',
      onMount: function (modalEl) {
        var rootEl = modalEl.querySelector('#doc-check-root');
        var confirmBtn = modalEl.querySelector('#doc-confirm-create-btn');

        function renderCheckBody() {
          var selectedQuestions = working.questions.filter(function (q) { return q.selected; });
          var missingCount = selectedQuestions.filter(function (q) { return !q.correctIndices || q.correctIndices.length === 0; }).length;
          var matchedCount = selectedQuestions.length - missingCount;

          confirmBtn.disabled = selectedQuestions.length === 0;
          confirmBtn.innerHTML = U.icons.checkCircle + ' Tạo bài trắc nghiệm (' + selectedQuestions.length + ' câu)';

          var visibleList = working.questions.map(function (q, idx) {
            return { q: q, idx: idx };
          }).filter(function (entry) {
            if (filterMode === 'review') {
              return !entry.q.correctIndices || entry.q.correctIndices.length === 0;
            }
            return true;
          });

          rootEl.innerHTML =
            '<div class="import-summary-bar">' +
            '  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
            '    <span class="badge badge-dev">' + U.escapeHtml(working.fileType) + '</span>' +
                 (working.fileName ? '<strong style="font-size:0.86rem;">' + U.escapeHtml(working.fileName) + '</strong>' : '') +
            '    <span class="badge badge-success">Đã khớp đáp án: ' + matchedCount + '</span>' +
                 (missingCount > 0 ? '<span class="badge badge-warning">Chưa có đáp án: ' + missingCount + '</span>' : '') +
            '  </div>' +
            '  <div style="display:flex; gap:6px; flex-wrap:wrap;">' +
            '    <button type="button" class="q-nav-filter-btn ' + (filterMode === 'all' ? 'active' : '') + '" data-doc-filter="all">Tất cả (' + working.questions.length + ')</button>' +
            '    <button type="button" class="q-nav-filter-btn ' + (filterMode === 'review' ? 'active' : '') + '" data-doc-filter="review">Cần chọn đáp án (' + missingCount + ')</button>' +
            '    <button type="button" id="doc-toggle-raw-btn" class="btn btn-secondary btn-sm">' + (showRaw ? 'Ẩn văn bản gốc' : 'Sửa văn bản trích xuất') + '</button>' +
            '  </div>' +
            '</div>' +
            (showRaw
              ? '<div class="import-raw-panel">' +
                '  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">' +
                '    <span class="text-secondary" style="font-size:0.82rem;">Nếu file có định dạng lạ, bạn có thể chỉnh nhẹ văn bản rồi nhấn <strong>Phân tích lại</strong>:</span>' +
                '    <button type="button" id="doc-reparse-btn" class="btn btn-primary btn-sm">' + U.icons.refresh + ' Phân tích lại</button>' +
                '  </div>' +
                '  <textarea id="doc-raw-textarea" class="form-control" rows="6">' + U.escapeHtml(working.rawText) + '</textarea>' +
                '</div>'
              : '') +
            '<div id="doc-import-err" class="form-error hidden"></div>' +
            (working.warnings.length > 0
              ? '<div style="margin-bottom:10px; padding:8px 12px; border-radius:var(--radius-md); background:var(--warning-soft); color:var(--warning-text); font-size:0.82rem;">' +
                  U.escapeHtml(working.warnings[0]) +
                '</div>'
              : '') +
            '<div class="import-review-list">' +
            (visibleList.length === 0
              ? '<div class="card" style="text-align:center; padding:24px;"><span class="text-muted">Không có câu hỏi nào trong mục lọc này.</span></div>'
              : visibleList.map(function (entry) {
                  var q = entry.q;
                  var qIdx = entry.idx;
                  var isMissing = !q.correctIndices || q.correctIndices.length === 0;
                  return (
                    '<article class="import-review-card ' + (q.selected && isMissing ? 'needs-review' : '') + '" style="' + (!q.selected ? 'opacity:0.55;' : '') + '">' +
                    '  <div class="import-review-head">' +
                    '    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
                    '      <label class="checkbox-row" style="font-weight:700; font-size:0.86rem;">' +
                    '        <input type="checkbox" class="doc-inc-check" data-q="' + qIdx + '" ' + (q.selected ? 'checked' : '') + '>' +
                    '        <span>Câu #' + (qIdx + 1) + '</span>' +
                    '      </label>' +
                    '      <span class="badge ' + (isMissing ? 'badge-warning' : 'badge-success') + '">' + U.escapeHtml(isMissing ? 'Chưa có đáp án — bấm chọn bên dưới' : answerSourceLabel(q.answerSource)) + '</span>' +
                    '    </div>' +
                    '    <select class="form-control doc-type-sel" data-q="' + qIdx + '" style="width:auto; padding:3px 8px; font-size:0.8rem;">' +
                    '      <option value="single" ' + (q.type === 'single' ? 'selected' : '') + '>1 đáp án</option>' +
                    '      <option value="multiple" ' + (q.type === 'multiple' ? 'selected' : '') + '>Nhiều đáp án</option>' +
                    '    </select>' +
                    '  </div>' +
                    '  <div style="font-weight:600; font-size:0.93rem;">' + U.formatRichText(q.text) + '</div>' +
                    '  <div class="import-opt-grid">' +
                         q.options.map(function (optText, oIdx) {
                           var isCorr = q.correctIndices.indexOf(oIdx) !== -1;
                           return (
                             '<button type="button" class="import-opt-pill ' + (isCorr ? 'is-correct' : '') + '" data-q="' + qIdx + '" data-o="' + oIdx + '">' +
                             '  <strong>' + (LETTERS[oIdx] || oIdx + 1) + '.</strong>' +
                             '  <span style="flex:1;">' + U.formatRichText(optText) + '</span>' +
                             '</button>'
                           );
                         }).join('') +
                    '  </div>' +
                       (q.explanation
                         ? '<div class="text-secondary" style="margin-top:8px; font-size:0.8rem;"><strong>Giải thích:</strong> ' + U.formatRichText(q.explanation) + '</div>'
                         : '') +
                    '</article>'
                  );
                }).join('')) +
            '</div>';

          rootEl.querySelectorAll('[data-doc-filter]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              filterMode = btn.getAttribute('data-doc-filter');
              renderCheckBody();
            });
          });

          rootEl.querySelector('#doc-toggle-raw-btn').addEventListener('click', function () {
            showRaw = !showRaw;
            renderCheckBody();
          });

          var reparseBtn = rootEl.querySelector('#doc-reparse-btn');
          if (reparseBtn) {
            reparseBtn.addEventListener('click', function () {
              var newRaw = rootEl.querySelector('#doc-raw-textarea').value;
              var reParsed = QF.fileImport.parseRawText(newRaw, working.fileName);
              working.rawText = newRaw;
              working.warnings = reParsed.warnings;
              working.questions = reParsed.questions.map(function (q) {
                return Object.assign({}, q, { selected: true });
              });
              filterMode = 'all';
              renderCheckBody();
            });
          }

          rootEl.querySelectorAll('.doc-inc-check').forEach(function (chk) {
            chk.addEventListener('change', function () {
              working.questions[Number(chk.getAttribute('data-q'))].selected = chk.checked;
              renderCheckBody();
            });
          });

          rootEl.querySelectorAll('.doc-type-sel').forEach(function (sel) {
            sel.addEventListener('change', function () {
              var q = working.questions[Number(sel.getAttribute('data-q'))];
              q.type = sel.value;
              if (q.type === 'single' && q.correctIndices.length > 1) {
                q.correctIndices = [q.correctIndices[0]];
              }
              renderCheckBody();
            });
          });

          rootEl.querySelectorAll('.import-opt-pill').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var q = working.questions[Number(btn.getAttribute('data-q'))];
              var oi = Number(btn.getAttribute('data-o'));
              if (q.type === 'multiple') {
                var pos = q.correctIndices.indexOf(oi);
                if (pos === -1) q.correctIndices.push(oi);
                else q.correctIndices.splice(pos, 1);
              } else {
                q.correctIndices = [oi];
              }
              q.answerSource = q.correctIndices.length ? 'explicit' : 'missing';
              q.needsReview = q.correctIndices.length === 0;
              renderCheckBody();
            });
          });
        }

        confirmBtn.addEventListener('click', function () {
          var chosen = working.questions.filter(function (q) { return q.selected; });
          var unresolved = chosen.filter(function (q) { return !q.correctIndices || q.correctIndices.length === 0; });
          if (unresolved.length > 0) {
            var errBox = rootEl.querySelector('#doc-import-err');
            if (errBox) {
              errBox.innerHTML = 'Còn <strong>' + unresolved.length + ' câu</strong> chưa chọn đáp án đúng. Vui lòng bấm vào đáp án đúng (A/B/C/D) trên các câu màu vàng hoặc bỏ chọn câu đó.';
              errBox.classList.remove('hidden');
            }
            filterMode = 'review';
            renderCheckBody();
            var refreshedErr = rootEl.querySelector('#doc-import-err');
            if (refreshedErr) {
              refreshedErr.innerHTML = 'Còn <strong>' + unresolved.length + ' câu</strong> chưa chọn đáp án đúng. Vui lòng bấm vào đáp án đúng (A/B/C/D) rồi nhấn tạo bài.';
              refreshedErr.classList.remove('hidden');
            }
            return;
          }

          var replaceChk = modalEl.querySelector('#doc-replace-all');
          var replaceAll = Boolean(replaceChk && replaceChk.checked);
          var cleanQuestions = chosen.map(function (q) {
            return {
              id: U.uid('q'),
              type: q.type === 'multiple' || q.type === 'true_false' ? q.type : (q.correctIndices.length > 1 ? 'multiple' : 'single'),
              text: q.text,
              imageUrl: q.imageUrl || '',
              options: q.options.slice(),
              correctIndices: q.correctIndices.slice(),
              explanation: q.explanation || ''
            };
          });

          QF.ui.closeModal();
          onConfirmImport(cleanQuestions, {
            title: working.suggestedTitle || '',
            replaceAll: replaceAll
          });
        });

        renderCheckBody();
      }
    });
  }

  function parseJsonQuizInput(rawJson) {
    var parsed = JSON.parse(rawJson);
    var meta = {};
    var rawList = [];

    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && Array.isArray(parsed.questions)) {
      rawList = parsed.questions;
      meta = {
        title: parsed.title || '',
        description: parsed.description || '',
        category: parsed.category || 'Tổng hợp',
        difficulty: parsed.difficulty || 'medium',
        timeLimitMinutes: Number(parsed.timeLimitMinutes) || 0,
        passScorePercent: Number(parsed.passScorePercent) || 60
      };
    } else {
      throw new Error('JSON phải là mảng câu hỏi hoặc đối tượng chứa trường "questions".');
    }

    var questions = rawList.map(function (item, idx) {
      var opts = Array.isArray(item.options) ? item.options.map(String) : [];
      if (!item.text || opts.length < 2) {
        throw new Error('Câu hỏi JSON thứ ' + (idx + 1) + ' thiếu "text" hoặc có ít hơn 2 "options".');
      }
      var corr = Array.isArray(item.correctIndices) ? item.correctIndices.map(Number) : [0];
      corr = corr.filter(function (i) { return i >= 0 && i < opts.length; });
      if (!corr.length) corr = [0];
      var qType = item.type === 'multiple' || item.type === 'true_false' ? item.type : (corr.length > 1 ? 'multiple' : 'single');
      return {
        id: U.uid('q'),
        type: qType,
        text: String(item.text),
        imageUrl: U.sanitizeImageUrl(item.imageUrl || ''),
        options: opts.slice(0, 6),
        correctIndices: corr,
        explanation: String(item.explanation || '')
      };
    });

    return { meta: meta, questions: questions };
  }

  function openBulkImportModal(onApply, options) {
    var modalOpts = options || {};
    var activeTab = modalOpts.initialTab || 'file';
    var parsedQuestions = [];
    var parsedMeta = null;

    var sampleText =
      'Câu 1: Thủ đô của Việt Nam là thành phố nào?\n' +
      'A. TP. Hồ Chí Minh\n' +
      '*B. Hà Nội\n' +
      'C. Đà Nẵng\n' +
      'D. Huế\n' +
      'Giải thích: Hà Nội là thủ đô của nước Cộng hòa Xã hội Chủ nghĩa Việt Nam.\n\n' +
      'Câu 2: Ngôn ngữ nào chạy trực tiếp trên trình duyệt web?\n' +
      '*A. JavaScript\n' +
      'B. Python\n' +
      'C. C++\n' +
      'Đáp án: A';

    var bodyHtml =
      '<div class="tabs-bar">' +
      '  <button type="button" class="tab-btn ' + (activeTab === 'file' ? 'active' : '') + '" data-imp-tab="file">Tải file Word / PDF</button>' +
      '  <button type="button" class="tab-btn ' + (activeTab === 'text' ? 'active' : '') + '" data-imp-tab="text">Nhập văn bản</button>' +
      '  <button type="button" class="tab-btn ' + (activeTab === 'json' ? 'active' : '') + '" data-imp-tab="json">Nhập JSON</button>' +
      '</div>' +
      '<div id="imp-panel-file" class="' + (activeTab !== 'file' ? 'hidden' : '') + '">' +
      '  <div id="imp-file-dropzone" class="file-dropzone">' +
      '    <input id="imp-doc-file" type="file" accept=".docx,.pdf,.txt,.doc" class="hidden">' +
      '    <div class="file-dropzone-icon">' + U.icons.fileText + '</div>' +
      '    <div style="font-weight:700; font-size:0.98rem; margin-bottom:4px;">Kéo thả hoặc bấm để chọn file Word / PDF</div>' +
      '    <div class="text-secondary" style="font-size:0.85rem;">Hỗ trợ nhận diện đáp án tô đỏ, gạch chân, in đậm, highlight trong cả file Word (.docx) và PDF (.pdf), cũng như dấu *, dòng Đáp án: và Bảng đáp án.</div>' +
      '    <div class="file-type-pills">' +
      '      <span class="badge badge-primary">.DOCX</span>' +
      '      <span class="badge badge-danger">.PDF</span>' +
      '      <span class="badge badge-neutral">.TXT</span>' +
      '    </div>' +
      '  </div>' +
      '  <div id="imp-file-status" class="hidden" style="margin-top:12px;"></div>' +
      '</div>' +
      '<div id="imp-panel-text" class="' + (activeTab !== 'text' ? 'hidden' : '') + '">' +
      '  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">' +
      '    <span class="text-secondary" style="font-size:0.84rem;">Đánh dấu <code class="inline-code">*</code> trước đáp án đúng hoặc ghi <code class="inline-code">Đáp án: B</code></span>' +
      '    <button type="button" id="imp-fill-sample" class="btn btn-secondary btn-sm">Dán mẫu thử</button>' +
      '  </div>' +
      '  <textarea id="imp-text-area" class="form-control" rows="9" placeholder="Câu 1: Nội dung câu hỏi?&#10;A. Lựa chọn 1&#10;*B. Lựa chọn đúng&#10;Giải thích: ..."></textarea>' +
      '</div>' +
      '<div id="imp-panel-json" class="' + (activeTab !== 'json' ? 'hidden' : '') + '">' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="imp-json-file">Chọn tệp .json từ máy (tùy chọn)</label>' +
      '    <input id="imp-json-file" class="form-control" type="file" accept=".json,application/json">' +
      '  </div>' +
      '  <div class="form-group">' +
      '    <label class="form-label" for="imp-json-area">Hoặc dán nội dung JSON vào đây</label>' +
      '    <textarea id="imp-json-area" class="form-control" rows="7" placeholder=\'[{"text":"Câu hỏi?","options":["A","B"],"correctIndices":[0],"explanation":"..."}]\'></textarea>' +
      '  </div>' +
      '</div>' +
      '<div id="imp-preview-box" class="' + (activeTab === 'file' ? 'hidden' : '') + '" style="margin-top:12px; padding:10px 12px; border-radius:var(--radius-md); background:var(--bg-surface-subtle); font-size:0.86rem;">Chưa có câu hỏi được nhận diện.</div>';

    var footerHtml =
      '<button type="button" class="btn btn-secondary" data-close-modal>Đóng</button>' +
      '<button type="button" id="imp-confirm-btn" class="btn btn-dev ' + (activeTab === 'file' ? 'hidden' : '') + '" disabled>' + U.icons.upload + ' Nhập câu hỏi</button>';

    QF.ui.openModal({
      title: 'Nhập đề từ Word / PDF / Văn bản',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      size: 'lg',
      onMount: function (modalEl) {
        var textArea = modalEl.querySelector('#imp-text-area');
        var jsonArea = modalEl.querySelector('#imp-json-area');
        var jsonFile = modalEl.querySelector('#imp-json-file');
        var previewBox = modalEl.querySelector('#imp-preview-box');
        var confirmBtn = modalEl.querySelector('#imp-confirm-btn');

        bindFileDropzone(
          modalEl.querySelector('#imp-file-dropzone'),
          modalEl.querySelector('#imp-doc-file'),
          modalEl.querySelector('#imp-file-status'),
          function (result) {
            QF.ui.closeModal();
            openDocumentCheckModal(result, { allowReplaceToggle: Boolean(modalOpts.allowReplaceToggle) }, function (cleanQs, meta) {
              onApply(cleanQs, meta);
            });
          }
        );

        function updatePreview() {
          previewBox.classList.toggle('hidden', activeTab === 'file');
          confirmBtn.classList.toggle('hidden', activeTab === 'file');
          if (activeTab === 'file') return;

          if (activeTab === 'text') {
            var res = parsePlainTextQuestions(textArea.value);
            parsedQuestions = res.questions;
            parsedMeta = null;
            if (parsedQuestions.length > 0) {
              previewBox.innerHTML =
                '<strong class="text-success">Nhận diện được ' + parsedQuestions.length + ' câu hỏi hợp lệ.</strong>' +
                (res.warnings.length ? '<div class="text-muted" style="margin-top:4px;">Lưu ý: ' + U.escapeHtml(res.warnings[0]) + '</div>' : '');
              confirmBtn.disabled = false;
            } else {
              previewBox.innerHTML = '<span class="text-muted">' + U.escapeHtml(res.warnings[0] || 'Nhập văn bản để xem trước.') + '</span>';
              confirmBtn.disabled = true;
            }
          } else {
            var raw = jsonArea.value.trim();
            if (!raw) {
              parsedQuestions = [];
              parsedMeta = null;
              previewBox.innerHTML = '<span class="text-muted">Chọn tệp JSON hoặc dán nội dung JSON để kiểm tra.</span>';
              confirmBtn.disabled = true;
              return;
            }
            try {
              var jRes = parseJsonQuizInput(raw);
              parsedQuestions = jRes.questions;
              parsedMeta = jRes.meta;
              previewBox.innerHTML = '<strong class="text-success">JSON hợp lệ: ' + parsedQuestions.length + ' câu hỏi sẵn sàng nhập.</strong>';
              confirmBtn.disabled = parsedQuestions.length === 0;
            } catch (err) {
              parsedQuestions = [];
              parsedMeta = null;
              previewBox.innerHTML = '<span class="text-danger">' + U.escapeHtml(err.message) + '</span>';
              confirmBtn.disabled = true;
            }
          }
        }

        modalEl.querySelectorAll('[data-imp-tab]').forEach(function (tabBtn) {
          tabBtn.addEventListener('click', function () {
            activeTab = tabBtn.getAttribute('data-imp-tab');
            modalEl.querySelectorAll('[data-imp-tab]').forEach(function (b) { b.classList.remove('active'); });
            tabBtn.classList.add('active');
            modalEl.querySelector('#imp-panel-file').classList.toggle('hidden', activeTab !== 'file');
            modalEl.querySelector('#imp-panel-text').classList.toggle('hidden', activeTab !== 'text');
            modalEl.querySelector('#imp-panel-json').classList.toggle('hidden', activeTab !== 'json');
            updatePreview();
          });
        });

        modalEl.querySelector('#imp-fill-sample').addEventListener('click', function () {
          textArea.value = sampleText;
          updatePreview();
        });

        textArea.addEventListener('input', updatePreview);
        jsonArea.addEventListener('input', updatePreview);

        jsonFile.addEventListener('change', function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            jsonArea.value = ev.target.result || '';
            updatePreview();
          };
          reader.readAsText(file);
        });

        confirmBtn.addEventListener('click', function () {
          if (!parsedQuestions.length) return;
          if (activeTab === 'text') {
            var fullRes = QF.fileImport.parseRawText(textArea.value, '');
            QF.ui.closeModal();
            openDocumentCheckModal(fullRes, { allowReplaceToggle: Boolean(modalOpts.allowReplaceToggle) }, function (cleanQs, meta) {
              onApply(cleanQs, meta);
            });
            return;
          }
          QF.ui.closeModal();
          onApply(parsedQuestions, parsedMeta);
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Developer Dashboard View
     ------------------------------------------------------------------------ */
  function renderDevDashboard(container) {
    if (!QF.auth.requireDeveloper(container)) return;

    var user = QF.auth.getCurrentUser();
    var allQuizzes = S.getQuizzes({ includeDrafts: true });
    var allAttempts = S.getAttempts({});
    var categories = S.getCategories(true);

    var publishedCount = allQuizzes.filter(function (q) { return q.status === 'published'; }).length;
    var draftCount = allQuizzes.length - publishedCount;
    var totalQuestions = allQuizzes.reduce(function (sum, q) { return sum + (q.questions ? q.questions.length : 0); }, 0);
    var avgSystemScore = allAttempts.length
      ? Math.round(allAttempts.reduce(function (sum, a) { return sum + a.scorePercent; }, 0) / allAttempts.length)
      : 0;

    var attemptStatsByQuiz = {};
    allAttempts.forEach(function (a) {
      if (!attemptStatsByQuiz[a.quizId]) {
        attemptStatsByQuiz[a.quizId] = { count: 0, sumScore: 0 };
      }
      attemptStatsByQuiz[a.quizId].count += 1;
      attemptStatsByQuiz[a.quizId].sumScore += a.scorePercent;
    });

    var ghConnected = S.isGitHubPushEnabled();
    var sbConnected = S.getMode() === 'supabase';
    var showGhPrompt = S.getMode() === 'local' && !ghConnected;

    container.innerHTML =
      '<div class="container">' +
      renderDevSubnav('dashboard') +
      (showGhPrompt
        ? '<div class="card" style="margin-bottom:18px; border-color:var(--warning); background:var(--warning-soft); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">' +
          '  <div style="font-size:0.9rem; color:var(--warning-text);">' +
          '    <strong>Chưa bật Đồng bộ GitHub trên máy này:</strong> Các bài bạn tạo hiện chỉ lưu trên máy này. Hãy kết nối GitHub Token để máy khác mở link là thấy bài ngay.' +
          '  </div>' +
          '  <button type="button" id="dev-gh-banner-btn" class="btn btn-dev btn-sm">' + U.icons.refresh + ' Kết nối Đồng bộ GitHub</button>' +
          '</div>'
        : '') +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Developer Studio — Quản lý bài ôn tập</h1>' +
      '      <p class="page-subtitle">Tạo, chỉnh sửa và đăng bài công khai để Tài khoản Thường thấy và làm ngay</p>' +
      '    </div>' +
      '    <div style="display:flex; gap:10px; flex-wrap:wrap;">' +
      '      <button type="button" id="dev-supabase-btn" class="btn btn-secondary">' +
               U.icons.shield + ' Supabase ' +
               (sbConnected ? '<span class="badge badge-success">Đã kết nối</span>' : '<span class="badge badge-neutral">Chưa bật</span>') +
      '      </button>' +
      '      <button type="button" id="dev-github-sync-btn" class="btn btn-secondary">' +
               U.icons.refresh + ' Đồng bộ GitHub ' +
               (ghConnected ? '<span class="badge badge-success">Bật</span>' : '<span class="badge badge-neutral">Chưa bật</span>') +
      '      </button>' +
      '      <button type="button" id="dev-bulk-new-btn" class="btn btn-secondary">' + U.icons.fileText + ' Tải file Word / PDF</button>' +
      '      <a href="#/dev/editor" class="btn btn-dev">' + U.icons.plus + ' Tạo bài ôn tập mới</a>' +
      '    </div>' +
      '  </div>' +
      '  <div class="stats-grid">' +
      '    <div class="stat-card"><span class="stat-label">Tổng số bài ôn tập</span><span class="stat-value">' + allQuizzes.length + '</span><span class="stat-hint">' + publishedCount + ' đã đăng • ' + draftCount + ' bản nháp</span></div>' +
      '    <div class="stat-card"><span class="stat-label">Tổng số câu hỏi</span><span class="stat-value">' + totalQuestions + '</span><span class="stat-hint">Trên tất cả các bộ đề</span></div>' +
      '    <div class="stat-card"><span class="stat-label">Tổng lượt làm bài</span><span class="stat-value">' + allAttempts.length + '</span><span class="stat-hint">Từ tất cả học viên</span></div>' +
      '    <div class="stat-card"><span class="stat-label">Điểm TB hệ thống</span><span class="stat-value">' + avgSystemScore + '%</span><span class="stat-hint">Tỉ lệ trả lời đúng chung</span></div>' +
      '  </div>' +
      '  <div class="filter-bar">' +
      '    <div class="filter-controls-row">' +
      '      <div class="filter-search-wrap">' +
               U.icons.search +
      '        <input id="dev-search-input" class="form-control" type="search" placeholder="Tìm bài ôn tập..." value="' + U.escapeHtml(dashFilter.search) + '">' +
      '      </div>' +
      '      <select id="dev-status-select" class="form-control" style="width:auto; min-width:155px;">' +
      '        <option value="all" ' + (dashFilter.status === 'all' ? 'selected' : '') + '>Mọi trạng thái</option>' +
      '        <option value="published" ' + (dashFilter.status === 'published' ? 'selected' : '') + '>Đã đăng công khai</option>' +
      '        <option value="draft" ' + (dashFilter.status === 'draft' ? 'selected' : '') + '>Bản nháp</option>' +
      '      </select>' +
      '      <select id="dev-cat-select" class="form-control" style="width:auto; min-width:155px;">' +
      '        <option value="all">Mọi môn học</option>' +
               categories.map(function (c) {
                 return '<option value="' + U.escapeHtml(c) + '" ' + (dashFilter.category === c ? 'selected' : '') + '>' + U.escapeHtml(c) + '</option>';
               }).join('') +
      '      </select>' +
      '    </div>' +
      '  </div>' +
      '  <div id="dev-quiz-table-wrap"></div>' +
      '</div>';

    bindDevSubnavEvents(container);

    var tableWrap = container.querySelector('#dev-quiz-table-wrap');

    function renderTable() {
      var qText = dashFilter.search.trim().toLowerCase();
      var filtered = allQuizzes.filter(function (q) {
        if (dashFilter.status !== 'all' && q.status !== dashFilter.status) return false;
        if (dashFilter.category !== 'all' && q.category !== dashFilter.category) return false;
        if (qText && (q.title + ' ' + q.category + ' ' + q.description).toLowerCase().indexOf(qText) === -1) return false;
        return true;
      });

      if (!filtered.length) {
        tableWrap.innerHTML =
          '<div class="empty-state">' +
          '  <div class="empty-state-icon">' + U.icons.book + '</div>' +
          '  <h3>Chưa có bài ôn tập nào khớp bộ lọc</h3>' +
          '  <p class="text-secondary">Hãy tạo bài mới hoặc điều chỉnh bộ lọc phía trên.</p>' +
          '  <a href="#/dev/editor" class="btn btn-dev">Tạo bài ôn tập mới</a>' +
          '</div>';
        return;
      }

      tableWrap.innerHTML =
        '<div class="table-wrap">' +
        '  <table class="data-table">' +
        '    <thead><tr>' +
        '      <th>Bài ôn tập</th><th>Chủ đề / Độ khó</th><th>Số câu</th><th>Lượt làm</th><th>Công khai cho Học viên</th><th>Cập nhật</th><th>Thao tác</th>' +
        '    </tr></thead>' +
        '    <tbody>' +
             filtered.map(function (q) {
               var stat = attemptStatsByQuiz[q.id] || { count: 0, sumScore: 0 };
               var avg = stat.count ? Math.round(stat.sumScore / stat.count) + '%' : '—';
               var isPub = q.status === 'published';
               return (
                 '<tr>' +
                 '  <td style="min-width:240px;">' +
                 '    <div style="font-weight:700;">' + U.escapeHtml(q.title) + '</div>' +
                 '    <div class="text-muted" style="font-size:0.8rem;">' + U.escapeHtml((q.description || '').slice(0, 72)) + '</div>' +
                 '  </td>' +
                 '  <td>' +
                 '    <div style="display:flex; gap:5px; flex-wrap:wrap;">' +
                 '      <span class="badge badge-primary">' + U.escapeHtml(q.category) + '</span>' +
                 '      <span class="badge ' + U.difficultyBadgeClass(q.difficulty) + '">' + U.difficultyLabel(q.difficulty) + '</span>' +
                 '    </div>' +
                 '  </td>' +
                 '  <td><strong>' + q.questions.length + '</strong> câu<div class="text-muted" style="font-size:0.78rem;">' + (q.timeLimitMinutes > 0 ? q.timeLimitMinutes + ' phút' : 'Không giới hạn') + '</div></td>' +
                 '  <td>' + stat.count + ' lượt<div class="text-muted" style="font-size:0.78rem;">TB: ' + avg + '</div></td>' +
                 '  <td>' +
                 '    <label class="switch" title="Bật để đăng công khai cho Học viên">' +
                 '      <input type="checkbox" class="toggle-pub-input" data-quiz-id="' + U.escapeHtml(q.id) + '" ' + (isPub ? 'checked' : '') + '>' +
                 '      <span class="switch-track"></span>' +
                 '      <span class="badge ' + (isPub ? 'badge-success' : 'badge-neutral') + '">' + (isPub ? 'Đã đăng' : 'Bản nháp') + '</span>' +
                 '    </label>' +
                 '  </td>' +
                 '  <td class="text-muted" style="white-space:nowrap;">' + U.formatRelativeTime(q.updatedAt) + '</td>' +
                 '  <td>' +
                 '    <div style="display:flex; gap:6px; flex-wrap:nowrap;">' +
                 '      <a href="#/dev/editor/' + encodeURIComponent(q.id) + '" class="btn btn-secondary btn-sm" title="Chỉnh sửa">' + U.icons.edit + ' Sửa</a>' +
                 '      <a href="#/quiz/' + encodeURIComponent(q.id) + '?mode=practice" class="btn btn-ghost btn-sm" title="Làm thử">' + U.icons.play + '</a>' +
                 '      <button type="button" class="btn btn-ghost btn-sm dup-quiz-btn" data-quiz-id="' + U.escapeHtml(q.id) + '" title="Nhân bản">' + U.icons.copy + '</button>' +
                 '      <button type="button" class="btn btn-ghost btn-sm exp-quiz-btn" data-quiz-id="' + U.escapeHtml(q.id) + '" title="Xuất JSON">' + U.icons.download + '</button>' +
                 '      <button type="button" class="btn btn-ghost btn-sm text-danger del-quiz-btn" data-quiz-id="' + U.escapeHtml(q.id) + '" title="Xóa">' + U.icons.trash + '</button>' +
                 '    </div>' +
                 '  </td>' +
                 '</tr>'
               );
             }).join('') +
        '    </tbody>' +
        '  </table>' +
        '</div>';

      tableWrap.querySelectorAll('.toggle-pub-input').forEach(function (chk) {
        chk.addEventListener('change', async function () {
          var qid = chk.getAttribute('data-quiz-id');
          try {
            var updated = await S.toggleQuizStatus(qid, user);
            allQuizzes = S.getQuizzes({ includeDrafts: true });
            renderDevDashboard(container);
            if (updated.status === 'published') {
              var ghErr = S.isGitHubPushEnabled() ? S.getGitHubMeta().lastSyncError : '';
              var syncSuffix = S.isGitHubPushEnabled() && !ghErr ? ' (Đã đồng bộ lên GitHub!)' : '';
              QF.ui.toast('Đã đăng "' + updated.title + '"!' + syncSuffix, 'success', {
                label: 'Xem như Học viên',
                onClick: function () {
                  if (QF.app) QF.app.setPreviewMode(true);
                  global.location.hash = '#/home';
                }
              });
              if (ghErr) QF.ui.toast('Lưu cục bộ thành công nhưng đồng bộ GitHub lỗi: ' + ghErr, 'warning');
            } else {
              QF.ui.toast('Đã chuyển "' + updated.title + '" về Bản nháp.', 'info');
            }
          } catch (err) {
            QF.ui.toast(err.message || 'Không thể đổi trạng thái bài.', 'error');
            chk.checked = !chk.checked;
          }
        });
      });

      tableWrap.querySelectorAll('.dup-quiz-btn').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          var copy = await S.duplicateQuiz(btn.getAttribute('data-quiz-id'), user);
          QF.ui.toast('Đã nhân bản thành "' + copy.title + '" (Bản nháp).', 'success');
          renderDevDashboard(container);
        });
      });

      tableWrap.querySelectorAll('.exp-quiz-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          S.exportQuizJson(btn.getAttribute('data-quiz-id'));
          QF.ui.toast('Đã xuất tệp JSON bài ôn tập.', 'info');
        });
      });

      tableWrap.querySelectorAll('.del-quiz-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var qid = btn.getAttribute('data-quiz-id');
          var qObj = S.getQuizById(qid);
          QF.ui.confirm({
            title: 'Xóa bài ôn tập?',
            message: 'Bạn chắc chắn muốn xóa bài "' + (qObj ? qObj.title : '') + '"? Hành động này không thể hoàn tác.',
            confirmText: 'Xóa vĩnh viễn',
            danger: true
          }).then(async function (ok) {
            if (!ok) return;
            await S.deleteQuiz(qid);
            QF.ui.toast('Đã xóa bài ôn tập.', 'info');
            renderDevDashboard(container);
          });
        });
      });
    }

    renderTable();

    container.querySelector('#dev-search-input').addEventListener('input', function (e) {
      dashFilter.search = e.target.value;
      renderTable();
    });
    container.querySelector('#dev-status-select').addEventListener('change', function (e) {
      dashFilter.status = e.target.value;
      renderTable();
    });
    container.querySelector('#dev-cat-select').addEventListener('change', function (e) {
      dashFilter.category = e.target.value;
      renderTable();
    });

    var ghBannerBtn = container.querySelector('#dev-gh-banner-btn');
    if (ghBannerBtn) {
      ghBannerBtn.addEventListener('click', function () {
        openGitHubSyncModal(function () {
          renderDevDashboard(container);
        });
      });
    }

    container.querySelector('#dev-supabase-btn').addEventListener('click', function () {
      openSupabaseModal(function () {
        renderDevDashboard(container);
      });
    });

    container.querySelector('#dev-github-sync-btn').addEventListener('click', function () {
      openGitHubSyncModal(function () {
        renderDevDashboard(container);
      });
    });

    container.querySelector('#dev-bulk-new-btn').addEventListener('click', function () {
      openBulkImportModal(function (questions, meta) {
        pendingImportPayload = {
          meta: meta || {},
          questions: questions
        };
        global.location.hash = '#/dev/editor';
      }, { initialTab: 'file', allowReplaceToggle: false });
    });
  }

  /* ------------------------------------------------------------------------
     Quiz Editor View (Create & Edit)
     ------------------------------------------------------------------------ */
  function createEmptyQuestion() {
    return {
      id: U.uid('q'),
      type: 'single',
      text: '',
      imageUrl: '',
      options: ['', '', '', ''],
      correctIndices: [0],
      explanation: ''
    };
  }

  function renderQuizEditor(container, quizId) {
    if (!QF.auth.requireDeveloper(container)) return;

    var user = QF.auth.getCurrentUser();
    var existing = quizId ? S.getQuizById(quizId) : null;
    if (quizId && !existing) {
      container.innerHTML = '<div class="container"><div class="empty-state"><h3>Không tìm thấy bài ôn tập</h3><a href="#/dev" class="btn btn-dev">Về Developer Studio</a></div></div>';
      return;
    }

    var draft = existing
      ? JSON.parse(JSON.stringify(existing))
      : {
          id: null,
          title: '',
          description: '',
          category: 'Tin học',
          difficulty: 'medium',
          timeLimitMinutes: 10,
          passScorePercent: 60,
          shuffleQuestions: false,
          showExplanation: true,
          status: 'draft',
          questions: [createEmptyQuestion()]
        };

    if (!existing && pendingImportPayload) {
      var impMeta = pendingImportPayload.meta || {};
      if (impMeta.title) draft.title = impMeta.title;
      if (impMeta.description) draft.description = impMeta.description;
      if (impMeta.category) draft.category = impMeta.category;
      if (impMeta.difficulty) draft.difficulty = impMeta.difficulty;
      if (impMeta.timeLimitMinutes !== undefined) draft.timeLimitMinutes = impMeta.timeLimitMinutes;
      if (impMeta.passScorePercent !== undefined) draft.passScorePercent = impMeta.passScorePercent;
      if (pendingImportPayload.questions && pendingImportPayload.questions.length) {
        draft.questions = pendingImportPayload.questions;
      }
      pendingImportPayload = null;
    }

    var categories = S.getCategories(true);
    var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

    function syncMetaFromDom() {
      var t = container.querySelector('#ed-title');
      if (!t) return;
      draft.title = t.value;
      draft.description = container.querySelector('#ed-desc').value;
      draft.category = container.querySelector('#ed-cat').value;
      draft.difficulty = container.querySelector('#ed-diff').value;
      draft.timeLimitMinutes = Math.max(0, Number(container.querySelector('#ed-time').value) || 0);
      draft.passScorePercent = Math.min(100, Math.max(1, Number(container.querySelector('#ed-pass').value) || 60));
      draft.shuffleQuestions = container.querySelector('#ed-shuffle').checked;
      draft.showExplanation = container.querySelector('#ed-explain').checked;
    }

    function validateDraft() {
      syncMetaFromDom();
      var errors = [];
      if (!draft.title.trim()) errors.push('Vui lòng nhập tiêu đề bài ôn tập.');
      if (!draft.category.trim()) errors.push('Vui lòng nhập môn học / chủ đề.');
      if (!draft.questions.length) errors.push('Bài ôn tập cần có ít nhất 1 câu hỏi.');

      draft.questions.forEach(function (q, idx) {
        if (!q.text.trim()) errors.push('Câu ' + (idx + 1) + ': chưa nhập nội dung câu hỏi.');
        if (q.options.length < 2) errors.push('Câu ' + (idx + 1) + ': phải có ít nhất 2 lựa chọn.');
        q.options.forEach(function (opt, oIdx) {
          if (!opt.trim()) errors.push('Câu ' + (idx + 1) + ': đáp án ' + (LETTERS[oIdx] || oIdx + 1) + ' đang để trống.');
        });
        if (!q.correctIndices || q.correctIndices.length === 0) {
          errors.push('Câu ' + (idx + 1) + ': chưa chọn đáp án đúng.');
        }
      });
      return errors;
    }

    async function handleSave(targetStatus) {
      var errBox = container.querySelector('#ed-error-box');
      var errors = validateDraft();
      if (errors.length) {
        errBox.innerHTML = '<strong>Vui lòng kiểm tra lại:</strong><ul style="margin:6px 0 0; padding-left:18px;">' +
          errors.slice(0, 6).map(function (e) { return '<li>' + U.escapeHtml(e) + '</li>'; }).join('') + '</ul>';
        errBox.classList.remove('hidden');
        errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      errBox.classList.add('hidden');

      var payload = Object.assign({}, draft, {
        title: draft.title.trim(),
        description: draft.description.trim(),
        category: draft.category.trim(),
        status: targetStatus
      });

      try {
        var saved = await S.saveQuiz(payload, user);
        if (targetStatus === 'published') {
          var ghEdErr = S.isGitHubPushEnabled() ? S.getGitHubMeta().lastSyncError : '';
          var edSyncSuffix = S.isGitHubPushEnabled() && !ghEdErr ? ' (Đã đồng bộ lên GitHub!)' : '';
          QF.ui.toast('Đã đăng "' + saved.title + '" công khai!' + edSyncSuffix, 'success', {
            label: 'Xem như Học viên',
            onClick: function () {
              if (QF.app) QF.app.setPreviewMode(true);
              global.location.hash = '#/home';
            }
          });
          if (ghEdErr) QF.ui.toast('Lưu cục bộ thành công nhưng đồng bộ GitHub lỗi: ' + ghEdErr, 'warning');
        } else {
          QF.ui.toast('Đã lưu bản nháp "' + saved.title + '".', 'info');
        }
        global.location.hash = '#/dev';
      } catch (err) {
        errBox.textContent = err.message || 'Không thể lưu bài ôn tập.';
        errBox.classList.remove('hidden');
      }
    }

    function renderQuestionsList() {
      var listEl = container.querySelector('#ed-questions-list');
      var countLabel = container.querySelector('#ed-q-count');
      if (countLabel) countLabel.textContent = String(draft.questions.length);

      listEl.innerHTML = draft.questions.map(function (q, qIdx) {
        var imgSrc = U.sanitizeImageUrl(q.imageUrl);
        var optionsRows = q.options.map(function (optText, oIdx) {
          var isCorr = q.correctIndices.indexOf(oIdx) !== -1;
          return (
            '<div class="option-editor-row">' +
            '  <button type="button" class="correct-toggle-btn ' + (isCorr ? 'active' : '') + '" data-q="' + qIdx + '" data-o="' + oIdx + '" title="Đánh dấu đáp án đúng">' + U.icons.check + '</button>' +
            '  <span style="width:22px; font-weight:700; text-align:center;">' + (LETTERS[oIdx] || oIdx + 1) + '.</span>' +
            '  <input type="text" class="form-control opt-text-input" data-q="' + qIdx + '" data-o="' + oIdx + '" value="' + U.escapeHtml(optText) + '" placeholder="Nhập nội dung đáp án ' + (LETTERS[oIdx] || oIdx + 1) + '" ' + (q.type === 'true_false' ? 'readonly' : '') + '>' +
               (q.type !== 'true_false' && q.options.length > 2
                 ? '<button type="button" class="btn btn-ghost btn-sm text-danger del-opt-btn" data-q="' + qIdx + '" data-o="' + oIdx + '" title="Xóa đáp án">' + U.icons.x + '</button>'
                 : '') +
            '</div>'
          );
        }).join('');

        return (
          '<article class="q-builder-card">' +
          '  <div class="q-builder-header">' +
          '    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">' +
          '      <span class="badge badge-dev" style="font-size:0.84rem;">Câu #' + (qIdx + 1) + '</span>' +
          '      <select class="form-control q-type-select" data-q="' + qIdx + '" style="width:auto; padding:5px 10px; font-size:0.85rem;">' +
          '        <option value="single" ' + (q.type === 'single' ? 'selected' : '') + '>1 đáp án đúng</option>' +
          '        <option value="multiple" ' + (q.type === 'multiple' ? 'selected' : '') + '>Nhiều đáp án đúng</option>' +
          '        <option value="true_false" ' + (q.type === 'true_false' ? 'selected' : '') + '>Đúng / Sai</option>' +
          '      </select>' +
          '    </div>' +
          '    <div style="display:flex; gap:6px;">' +
          '      <button type="button" class="btn btn-secondary btn-sm move-up-btn" data-q="' + qIdx + '" ' + (qIdx === 0 ? 'disabled' : '') + '>↑</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm move-down-btn" data-q="' + qIdx + '" ' + (qIdx === draft.questions.length - 1 ? 'disabled' : '') + '>↓</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm dup-q-btn" data-q="' + qIdx + '" title="Nhân bản câu">' + U.icons.copy + '</button>' +
          '      <button type="button" class="btn btn-ghost btn-sm text-danger del-q-btn" data-q="' + qIdx + '" ' + (draft.questions.length <= 1 ? 'disabled' : '') + ' title="Xóa câu">' + U.icons.trash + '</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="form-group">' +
          '    <label class="form-label">Nội dung câu hỏi (hỗ trợ <code class="inline-code">`code`</code>)</label>' +
          '    <textarea class="form-control q-text-input" data-q="' + qIdx + '" rows="2" placeholder="Nhập câu hỏi...">' + U.escapeHtml(q.text) + '</textarea>' +
          '  </div>' +
          '  <div class="form-group">' +
          '    <label class="form-label">Đáp án (nhấn dấu ✓ bên trái để chọn đáp án đúng)</label>' +
               optionsRows +
               (q.type !== 'true_false' && q.options.length < 6
                 ? '<button type="button" class="btn btn-secondary btn-sm add-opt-btn" data-q="' + qIdx + '" style="margin-top:4px;">' + U.icons.plus + ' Thêm lựa chọn</button>'
                 : '') +
          '  </div>' +
          '  <div class="form-row">' +
          '    <div class="form-group" style="margin-bottom:0;">' +
          '      <label class="form-label">Giải thích đáp án (tùy chọn)</label>' +
          '      <textarea class="form-control q-exp-input" data-q="' + qIdx + '" rows="2" placeholder="Giải thích giúp học viên hiểu vì sao đáp án đúng...">' + U.escapeHtml(q.explanation || '') + '</textarea>' +
          '    </div>' +
          '    <div class="form-group" style="margin-bottom:0;">' +
          '      <label class="form-label">URL ảnh minh họa (https://... tùy chọn)</label>' +
          '      <input type="url" class="form-control q-img-input" data-q="' + qIdx + '" value="' + U.escapeHtml(q.imageUrl || '') + '" placeholder="https://example.com/image.png">' +
                 (imgSrc ? '<img src="' + U.escapeHtml(imgSrc) + '" alt="Preview" style="margin-top:8px; max-height:90px; border-radius:8px; border:1px solid var(--border-color);">' : '') +
          '    </div>' +
          '  </div>' +
          '</article>'
        );
      }).join('');

      // Bind question inputs without full re-render on typing
      listEl.querySelectorAll('.q-text-input').forEach(function (el) {
        el.addEventListener('input', function () {
          draft.questions[Number(el.getAttribute('data-q'))].text = el.value;
        });
      });

      listEl.querySelectorAll('.opt-text-input').forEach(function (el) {
        el.addEventListener('input', function () {
          var qi = Number(el.getAttribute('data-q'));
          var oi = Number(el.getAttribute('data-o'));
          draft.questions[qi].options[oi] = el.value;
        });
      });

      listEl.querySelectorAll('.q-exp-input').forEach(function (el) {
        el.addEventListener('input', function () {
          draft.questions[Number(el.getAttribute('data-q'))].explanation = el.value;
        });
      });

      listEl.querySelectorAll('.q-img-input').forEach(function (el) {
        el.addEventListener('change', function () {
          draft.questions[Number(el.getAttribute('data-q'))].imageUrl = el.value.trim();
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.q-type-select').forEach(function (sel) {
        sel.addEventListener('change', function () {
          var q = draft.questions[Number(sel.getAttribute('data-q'))];
          q.type = sel.value;
          if (q.type === 'true_false') {
            q.options = ['Đúng', 'Sai'];
            q.correctIndices = [q.correctIndices[0] === 1 ? 1 : 0];
          } else {
            if (q.options.length === 2 && q.options[0] === 'Đúng' && q.options[1] === 'Sai') {
              q.options = ['', '', '', ''];
              q.correctIndices = [0];
            }
            if (q.type === 'single' && q.correctIndices.length > 1) {
              q.correctIndices = [q.correctIndices[0]];
            }
          }
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.correct-toggle-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var q = draft.questions[Number(btn.getAttribute('data-q'))];
          var oi = Number(btn.getAttribute('data-o'));
          if (q.type === 'multiple') {
            var pos = q.correctIndices.indexOf(oi);
            if (pos === -1) q.correctIndices.push(oi);
            else if (q.correctIndices.length > 1) q.correctIndices.splice(pos, 1);
          } else {
            q.correctIndices = [oi];
          }
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.add-opt-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var q = draft.questions[Number(btn.getAttribute('data-q'))];
          if (q.options.length < 6) {
            q.options.push('');
            renderQuestionsList();
          }
        });
      });

      listEl.querySelectorAll('.del-opt-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var q = draft.questions[Number(btn.getAttribute('data-q'))];
          var oi = Number(btn.getAttribute('data-o'));
          if (q.options.length <= 2) return;
          q.options.splice(oi, 1);
          q.correctIndices = q.correctIndices
            .filter(function (idx) { return idx !== oi; })
            .map(function (idx) { return idx > oi ? idx - 1 : idx; });
          if (!q.correctIndices.length) q.correctIndices = [0];
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.move-up-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-q'));
          if (idx <= 0) return;
          var tmp = draft.questions[idx - 1];
          draft.questions[idx - 1] = draft.questions[idx];
          draft.questions[idx] = tmp;
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.move-down-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-q'));
          if (idx >= draft.questions.length - 1) return;
          var tmp = draft.questions[idx + 1];
          draft.questions[idx + 1] = draft.questions[idx];
          draft.questions[idx] = tmp;
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.dup-q-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var idx = Number(btn.getAttribute('data-q'));
          var copy = JSON.parse(JSON.stringify(draft.questions[idx]));
          copy.id = U.uid('q');
          draft.questions.splice(idx + 1, 0, copy);
          renderQuestionsList();
        });
      });

      listEl.querySelectorAll('.del-q-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (draft.questions.length <= 1) return;
          var idx = Number(btn.getAttribute('data-q'));
          draft.questions.splice(idx, 1);
          renderQuestionsList();
        });
      });
    }

    container.innerHTML =
      '<div class="container">' +
      renderDevSubnav('editor') +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">' + (existing ? 'Chỉnh sửa bài ôn tập' : 'Tạo bài ôn tập mới') + '</h1>' +
      '      <p class="page-subtitle">Điền thông tin bài thi và danh sách câu hỏi, sau đó nhấn "Đăng bài công khai" để Học viên làm bài ngay</p>' +
      '    </div>' +
      '    <a href="#/dev" class="btn btn-secondary">' + U.icons.arrowLeft + ' Quay lại danh sách</a>' +
      '  </div>' +
      '  <div id="ed-error-box" class="form-error hidden"></div>' +
      '  <div class="editor-section-stack">' +
      '    <section class="card">' +
      '      <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; flex-wrap:wrap;">' +
      '        <div>' +
      '          <h3 style="margin-bottom:2px;">Tạo nhanh từ file Word / PDF</h3>' +
      '          <p class="text-secondary" style="font-size:0.86rem; margin-bottom:0;">Gửi file đề thi lên để hệ thống tự kiểm tra câu hỏi & đáp án trước khi tạo thành bài trắc nghiệm.</p>' +
      '        </div>' +
      '        <button type="button" id="ed-bulk-text-btn" class="btn btn-secondary btn-sm">' + U.icons.upload + ' Nhập văn bản / JSON</button>' +
      '      </div>' +
      '      <div id="ed-file-dropzone" class="file-dropzone">' +
      '        <input id="ed-doc-file" type="file" accept=".docx,.pdf,.txt,.doc" class="hidden">' +
      '        <div class="file-dropzone-icon">' + U.icons.fileText + '</div>' +
      '        <div style="font-weight:700; font-size:0.95rem; margin-bottom:4px;">Kéo thả hoặc bấm để chọn file Word (.docx) hoặc PDF (.pdf)</div>' +
      '        <div class="text-muted" style="font-size:0.82rem;">Hỗ trợ nhận diện đáp án tô đỏ, gạch chân, in đậm, highlight trong cả file Word (.docx) và PDF (.pdf)</div>' +
      '        <div class="file-type-pills">' +
      '          <span class="badge badge-primary">.DOCX</span>' +
      '          <span class="badge badge-danger">.PDF</span>' +
      '          <span class="badge badge-neutral">.TXT</span>' +
      '        </div>' +
      '      </div>' +
      '      <div id="ed-file-status" class="hidden" style="margin-top:10px;"></div>' +
      '    </section>' +
      '    <section class="card">' +
      '      <h3 style="margin-bottom:16px;">1. Thông tin chung</h3>' +
      '      <div class="form-group">' +
      '        <label class="form-label" for="ed-title">Tiêu đề bài ôn tập *</label>' +
      '        <input id="ed-title" class="form-control" type="text" value="' + U.escapeHtml(draft.title) + '" placeholder="Ví dụ: Ôn tập Chương 1 — Mạng máy tính">' +
      '      </div>' +
      '      <div class="form-group">' +
      '        <label class="form-label" for="ed-desc">Mô tả ngắn</label>' +
      '        <textarea id="ed-desc" class="form-control" rows="2" placeholder="Giới thiệu nội dung trọng tâm của bài ôn tập...">' + U.escapeHtml(draft.description) + '</textarea>' +
      '      </div>' +
      '      <div class="form-row-3">' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="ed-cat">Môn học / Chủ đề *</label>' +
      '          <input id="ed-cat" class="form-control" list="dev-category-list" value="' + U.escapeHtml(draft.category) + '" placeholder="Chọn hoặc gõ môn mới">' +
      '          <datalist id="dev-category-list">' +
                   categories.map(function (c) { return '<option value="' + U.escapeHtml(c) + '">'; }).join('') +
      '          </datalist>' +
      '        </div>' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="ed-diff">Độ khó</label>' +
      '          <select id="ed-diff" class="form-control">' +
      '            <option value="easy" ' + (draft.difficulty === 'easy' ? 'selected' : '') + '>Cơ bản</option>' +
      '            <option value="medium" ' + (draft.difficulty === 'medium' ? 'selected' : '') + '>Trung bình</option>' +
      '            <option value="hard" ' + (draft.difficulty === 'hard' ? 'selected' : '') + '>Nâng cao</option>' +
      '          </select>' +
      '        </div>' +
      '        <div class="form-group">' +
      '          <label class="form-label" for="ed-time">Thời gian thi thử (phút, 0 = không giới hạn)</label>' +
      '          <input id="ed-time" class="form-control" type="number" min="0" max="180" value="' + Number(draft.timeLimitMinutes || 0) + '">' +
      '        </div>' +
      '      </div>' +
      '      <div class="form-row">' +
      '        <div class="form-group" style="margin-bottom:0;">' +
      '          <label class="form-label" for="ed-pass">Điểm đạt yêu cầu (%)</label>' +
      '          <input id="ed-pass" class="form-control" type="number" min="1" max="100" value="' + Number(draft.passScorePercent || 60) + '">' +
      '        </div>' +
      '        <div style="display:flex; flex-direction:column; justify-content:center; gap:10px;">' +
      '          <label class="checkbox-row"><input type="checkbox" id="ed-shuffle" ' + (draft.shuffleQuestions ? 'checked' : '') + '><span>Mặc định đảo thứ tự câu hỏi</span></label>' +
      '          <label class="checkbox-row"><input type="checkbox" id="ed-explain" ' + (draft.showExplanation !== false ? 'checked' : '') + '><span>Hiển thị giải thích sau khi kiểm tra / nộp bài</span></label>' +
      '        </div>' +
      '      </div>' +
      '    </section>' +
      '    <section>' +
      '      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px; flex-wrap:wrap;">' +
      '        <h3 style="margin:0;">2. Danh sách câu hỏi (<span id="ed-q-count">' + draft.questions.length + '</span>)</h3>' +
      '        <div style="display:flex; gap:8px; flex-wrap:wrap;">' +
      '          <button type="button" id="ed-bulk-btn" class="btn btn-secondary btn-sm">' + U.icons.upload + ' Nhập Word / PDF / Text</button>' +
      '          <button type="button" id="ed-add-q-btn" class="btn btn-dev btn-sm">' + U.icons.plus + ' Thêm câu hỏi</button>' +
      '        </div>' +
      '      </div>' +
      '      <div id="ed-questions-list" style="display:flex; flex-direction:column; gap:16px;"></div>' +
      '    </section>' +
      '    <div class="editor-sticky-footer">' +
      '      <a href="#/dev" class="btn btn-secondary">Hủy bỏ</a>' +
      '      <div style="display:flex; gap:10px; flex-wrap:wrap;">' +
      '        <button type="button" id="ed-save-draft-btn" class="btn btn-secondary">Lưu bản nháp</button>' +
      '        <button type="button" id="ed-publish-btn" class="btn btn-dev">' + U.icons.sparkles + ' Đăng bài công khai</button>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    bindDevSubnavEvents(container);
    renderQuestionsList();

    function applyImportedQuestions(questions, meta) {
      if (meta && meta.title && !container.querySelector('#ed-title').value.trim()) {
        container.querySelector('#ed-title').value = meta.title;
      }
      var isStarterOnly =
        draft.questions.length === 1 &&
        !draft.questions[0].text.trim() &&
        draft.questions[0].options.every(function (o) { return !o.trim(); });

      if ((meta && meta.replaceAll) || isStarterOnly) {
        draft.questions = questions;
      } else {
        draft.questions = draft.questions.concat(questions);
      }
      renderQuestionsList();
      QF.ui.toast('Đã tạo ' + questions.length + ' câu hỏi trắc nghiệm từ tài liệu.', 'success');
    }

    function hasExistingQuestions() {
      return !(
        draft.questions.length === 1 &&
        !draft.questions[0].text.trim() &&
        draft.questions[0].options.every(function (o) { return !o.trim(); })
      );
    }

    bindFileDropzone(
      container.querySelector('#ed-file-dropzone'),
      container.querySelector('#ed-doc-file'),
      container.querySelector('#ed-file-status'),
      function (result) {
        openDocumentCheckModal(result, { allowReplaceToggle: hasExistingQuestions() }, applyImportedQuestions);
      }
    );

    container.querySelector('#ed-add-q-btn').addEventListener('click', function () {
      draft.questions.push(createEmptyQuestion());
      renderQuestionsList();
    });

    container.querySelector('#ed-bulk-text-btn').addEventListener('click', function () {
      openBulkImportModal(applyImportedQuestions, { initialTab: 'text', allowReplaceToggle: hasExistingQuestions() });
    });

    container.querySelector('#ed-bulk-btn').addEventListener('click', function () {
      openBulkImportModal(applyImportedQuestions, { initialTab: 'file', allowReplaceToggle: hasExistingQuestions() });
    });

    container.querySelector('#ed-save-draft-btn').addEventListener('click', function () {
      handleSave('draft');
    });

    container.querySelector('#ed-publish-btn').addEventListener('click', function () {
      handleSave('published');
    });
  }

  /* ------------------------------------------------------------------------
     Analytics & User Management View
     ------------------------------------------------------------------------ */
  function renderDevAnalytics(container) {
    if (!QF.auth.requireDeveloper(container)) return;

    var currentUser = QF.auth.getCurrentUser();
    var allQuizzes = S.getQuizzes({ includeDrafts: true });
    var allAttempts = S.getAttempts({});
    var allUsers = S.getUsers();

    var quizMetrics = allQuizzes.map(function (q) {
      var list = allAttempts.filter(function (a) { return a.quizId === q.id; });
      var avg = list.length ? Math.round(list.reduce(function (s, a) { return s + a.scorePercent; }, 0) / list.length) : 0;
      return {
        quiz: q,
        attempts: list.length,
        avgScore: avg
      };
    });

    var maxAttempts = Math.max(1, Math.max.apply(null, quizMetrics.map(function (m) { return m.attempts; }).concat([1])));

    function openCreateUserModal() {
      var bodyHtml =
        '<div id="cu-err" class="form-error hidden"></div>' +
        '<form id="cu-form">' +
        '  <div class="form-group"><label class="form-label" for="cu-name">Họ và tên</label><input id="cu-name" class="form-control" type="text" required></div>' +
        '  <div class="form-row">' +
        '    <div class="form-group"><label class="form-label" for="cu-user">Tên đăng nhập</label><input id="cu-user" class="form-control" type="text" required></div>' +
        '    <div class="form-group"><label class="form-label" for="cu-email">Email</label><input id="cu-email" class="form-control" type="email" required></div>' +
        '  </div>' +
        '  <div class="form-row">' +
        '    <div class="form-group"><label class="form-label" for="cu-pass">Mật khẩu (tối thiểu 8 ký tự, gồm chữ và số)</label><input id="cu-pass" class="form-control" type="password" minlength="8" required></div>' +
        '    <div class="form-group"><label class="form-label" for="cu-role">Vai trò</label><select id="cu-role" class="form-control"><option value="user">Tài khoản Thường (Học viên)</option><option value="developer">Developer</option></select></div>' +
        '  </div>' +
        '</form>';
      var footerHtml =
        '<button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>' +
        '<button type="button" id="cu-submit" class="btn btn-dev">Tạo tài khoản</button>';

      QF.ui.openModal({
        title: 'Tạo tài khoản mới',
        bodyHtml: bodyHtml,
        footerHtml: footerHtml,
        onMount: function (modalEl) {
          modalEl.querySelector('#cu-submit').addEventListener('click', async function () {
            var errEl = modalEl.querySelector('#cu-err');
            errEl.classList.add('hidden');
            try {
              var created = await S.createUserByDev({
                displayName: modalEl.querySelector('#cu-name').value,
                username: modalEl.querySelector('#cu-user').value,
                email: modalEl.querySelector('#cu-email').value,
                password: modalEl.querySelector('#cu-pass').value,
                role: modalEl.querySelector('#cu-role').value
              });
              QF.ui.closeModal();
              QF.ui.toast('Đã tạo tài khoản ' + created.displayName + '.', 'success');
              renderDevAnalytics(container);
            } catch (err) {
              errEl.textContent = err.message || 'Không thể tạo tài khoản.';
              errEl.classList.remove('hidden');
            }
          });
        }
      });
    }

    var modeNow = S.getMode();
    var isCloudSync = modeNow === 'supabase' || modeNow === 'server';

    container.innerHTML =
      '<div class="container">' +
      renderDevSubnav('analytics') +
      (!isCloudSync
        ? '<div class="card" style="margin-bottom:18px; border-color:var(--warning); background:var(--warning-soft); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">' +
          '  <div style="font-size:0.9rem; color:var(--warning-text);">' +
          '    <strong>Đang ở chế độ Local Storage (chỉ máy này):</strong> Bạn chưa kết nối Supabase nên chưa thấy tài khoản và bài nộp của học viên từ máy khác.' +
          '  </div>' +
          '  <button type="button" id="dev-analytics-sb-btn" class="btn btn-dev btn-sm">' + U.icons.shield + ' Kết nối Supabase</button>' +
          '</div>'
        : '') +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Thống kê học tập & Quản lý tài khoản</h1>' +
      '      <p class="page-subtitle">Theo dõi hiệu quả các bài ôn tập và phân quyền tài khoản Developer / Học viên' +
               (modeNow === 'supabase' ? ' • <span class="badge badge-success">Supabase Cloud (Đồng bộ mỗi 8s)</span>' : '') +
      '      </p>' +
      '    </div>' +
      '    <div style="display:flex; gap:10px; flex-wrap:wrap;">' +
             (modeNow === 'supabase'
               ? '<button type="button" id="dev-analytics-refresh-btn" class="btn btn-secondary">' + U.icons.refresh + ' Làm mới dữ liệu</button>'
               : '') +
      '      <button type="button" id="dev-add-user-btn" class="btn btn-dev">' + U.icons.plus + ' Tạo tài khoản mới</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="two-col-grid" style="margin-bottom:24px;">' +
      '    <section class="card">' +
      '      <h3 style="margin-bottom:14px;">Lượt làm bài & Điểm TB theo đề</h3>' +
             (quizMetrics.length === 0
               ? '<p class="text-muted">Chưa có dữ liệu bài ôn tập.</p>'
               : quizMetrics.map(function (m) {
                   var widthPct = Math.round((m.attempts / maxAttempts) * 100);
                   return (
                     '<div class="bar-chart-row">' +
                     '  <div class="bar-chart-label">' +
                     '    <span>' + U.escapeHtml(m.quiz.title) + '</span>' +
                     '    <span class="text-muted">' + m.attempts + ' lượt • TB ' + m.avgScore + '%</span>' +
                     '  </div>' +
                     '  <div class="bar-track"><div class="bar-fill" style="width:' + (m.attempts ? Math.max(8, widthPct) : 0) + '%;"></div></div>' +
                     '</div>'
                   );
                 }).join('')) +
      '    </section>' +
      '    <section class="card">' +
      '      <h3 style="margin-bottom:14px;">Bài nộp gần đây của Học viên (' + allAttempts.length + ')</h3>' +
             (allAttempts.length === 0
               ? '<p class="text-muted">Chưa có học viên nào nộp bài.</p>'
               : '<div style="display:flex; flex-direction:column; gap:10px; max-height:380px; overflow-y:auto; padding-right:4px;">' +
                 allAttempts.slice(0, 20).map(function (a) {
                   return (
                     '<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 12px; border:1px solid var(--border-color); border-radius:var(--radius-md);">' +
                     '  <div style="min-width:0;">' +
                     '    <div style="font-weight:700; font-size:0.9rem;">' + U.escapeHtml(a.userName) + '</div>' +
                     '    <div class="text-muted" style="font-size:0.8rem;">' + U.escapeHtml(a.quizTitle) + ' • ' + U.formatRelativeTime(a.completedAt) + '</div>' +
                     '  </div>' +
                     '  <div style="display:flex; align-items:center; gap:8px; flex-shrink:0;">' +
                     '    <span class="badge ' + (a.passed ? 'badge-success' : 'badge-danger') + '">' + a.scorePercent + '%</span>' +
                     '    <a href="#/result/' + encodeURIComponent(a.id) + '" class="btn btn-secondary btn-sm">Xem</a>' +
                     '  </div>' +
                     '</div>'
                   );
                 }).join('') +
                 '</div>') +
      '    </section>' +
      '  </div>' +
      '  <section>' +
      '    <h3 style="margin-bottom:12px;">Danh sách tài khoản hệ thống (' + allUsers.length + ')</h3>' +
      '    <div class="table-wrap">' +
      '      <table class="data-table">' +
      '        <thead><tr><th>Người dùng</th><th>Tên đăng nhập / Email</th><th>Vai trò</th><th>Số bài đã làm</th><th>Ngày tạo</th><th>Phân quyền</th></tr></thead>' +
      '        <tbody>' +
               allUsers.map(function (u) {
                 var uAttempts = allAttempts.filter(function (a) { return a.userId === u.id; }).length;
                 var isSelf = currentUser && u.id === currentUser.id;
                 var isDev = u.role === 'developer';
                 return (
                   '<tr>' +
                   '  <td><div style="display:flex; align-items:center; gap:10px;"><span class="avatar-circle" style="background:' + U.escapeHtml(u.avatarColor || '#4F46E5') + ';">' + U.escapeHtml(U.getInitials(u.displayName)) + '</span><strong>' + U.escapeHtml(u.displayName) + (isSelf ? ' (Bạn)' : '') + '</strong></div></td>' +
                   '  <td><div>@' + U.escapeHtml(u.username) + '</div><div class="text-muted" style="font-size:0.8rem;">' + U.escapeHtml(u.email) + '</div></td>' +
                   '  <td><span class="badge ' + (isDev ? 'badge-dev' : 'badge-success') + '">' + (isDev ? 'Developer' : 'Tài khoản thường') + '</span></td>' +
                   '  <td>' + uAttempts + '</td>' +
                   '  <td class="text-muted">' + U.formatDate(u.createdAt) + '</td>' +
                   '  <td>' +
                        (isSelf
                          ? '<span class="text-muted" style="font-size:0.8rem;">Đang đăng nhập</span>'
                          : '<button type="button" class="btn btn-secondary btn-sm toggle-role-btn" data-user-id="' + U.escapeHtml(u.id) + '" data-next-role="' + (isDev ? 'user' : 'developer') + '">' +
                              (isDev ? 'Chuyển về Học viên' : 'Cấp quyền Developer') +
                            '</button>') +
                   '  </td>' +
                   '</tr>'
                 );
               }).join('') +
      '        </tbody>' +
      '      </table>' +
      '    </div>' +
      '  </section>' +
      '</div>';

    bindDevSubnavEvents(container);

    var sbAnalyticsBtn = container.querySelector('#dev-analytics-sb-btn');
    if (sbAnalyticsBtn) {
      sbAnalyticsBtn.addEventListener('click', function () {
        openSupabaseModal(function () {
          renderDevAnalytics(container);
        });
      });
    }

    var refreshAnalyticsBtn = container.querySelector('#dev-analytics-refresh-btn');
    if (refreshAnalyticsBtn) {
      refreshAnalyticsBtn.addEventListener('click', async function () {
        refreshAnalyticsBtn.disabled = true;
        try {
          await S.syncFromSupabase(false);
          QF.ui.toast('Đã cập nhật dữ liệu mới nhất từ Supabase.', 'success');
          renderDevAnalytics(container);
        } catch (err) {
          QF.ui.toast(err.message || 'Không thể tải dữ liệu từ Supabase.', 'error');
        } finally {
          refreshAnalyticsBtn.disabled = false;
        }
      });
    }

    container.querySelector('#dev-add-user-btn').addEventListener('click', openCreateUserModal);

    container.querySelectorAll('.toggle-role-btn').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var uid = btn.getAttribute('data-user-id');
        var nextRole = btn.getAttribute('data-next-role');
        await S.updateUserRole(uid, nextRole);
        QF.ui.toast('Đã cập nhật vai trò tài khoản.', 'success');
        renderDevAnalytics(container);
      });
    });
  }

  QF.devViews = {
    renderDevDashboard: renderDevDashboard,
    renderQuizEditor: renderQuizEditor,
    renderDevAnalytics: renderDevAnalytics
  };
})(window);
