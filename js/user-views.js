(function (global) {
  'use strict';

  var QF = (global.QuizFlow = global.QuizFlow || {});
  var U = QF.utils;
  var S = QF.store;

  var homeFilter = {
    search: '',
    category: 'all',
    difficulty: 'all',
    sort: 'newest'
  };

  function setHomeSearch(query) {
    homeFilter.search = String(query || '');
  }

  function shuffleArray(arr) {
    var copy = arr.slice();
    for (var i = copy.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function arraysEqual(a, b) {
    if (a.length !== b.length) return false;
    var sa = a.slice().sort(function (x, y) { return x - y; });
    var sb = b.slice().sort(function (x, y) { return x - y; });
    for (var i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return false;
    }
    return true;
  }

  function getBestScoreMap(userId) {
    var map = {};
    if (!userId) return map;
    S.getAttempts({ userId: userId }).forEach(function (att) {
      if (map[att.quizId] === undefined || att.scorePercent > map[att.quizId]) {
        map[att.quizId] = att.scorePercent;
      }
    });
    return map;
  }

  /* ------------------------------------------------------------------------
     Start Quiz Setup Modal
     ------------------------------------------------------------------------ */
  function openStartQuizModal(quiz) {
    if (!quiz) return;
    var selectedMode = 'practice';
    var timeLabel = quiz.timeLimitMinutes > 0 ? quiz.timeLimitMinutes + ' phút' : 'Không giới hạn';

    var bodyHtml =
      '<div style="margin-bottom:14px;">' +
      '  <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">' +
      '    <span class="badge badge-primary">' + U.escapeHtml(quiz.category) + '</span>' +
      '    <span class="badge ' + U.difficultyBadgeClass(quiz.difficulty) + '">' + U.difficultyLabel(quiz.difficulty) + '</span>' +
      '    <span class="badge badge-neutral">' + quiz.questions.length + ' câu</span>' +
      '  </div>' +
      '  <h4 style="font-size:1.05rem; margin-bottom:6px;">' + U.escapeHtml(quiz.title) + '</h4>' +
      '  <p class="text-secondary" style="font-size:0.88rem; margin-bottom:0;">' + U.escapeHtml(quiz.description || 'Chọn chế độ phù hợp để bắt đầu ôn tập.') + '</p>' +
      '</div>' +
      '<div class="mode-choice-grid">' +
      '  <button type="button" class="mode-choice-card selected" data-mode="practice">' +
      '    <div style="font-weight:700; margin-bottom:4px;">Chế độ Ôn tập</div>' +
      '    <div class="text-secondary" style="font-size:0.82rem;">Xem đáp án và giải thích ngay sau từng câu. Không áp lực thời gian.</div>' +
      '  </button>' +
      '  <button type="button" class="mode-choice-card" data-mode="exam">' +
      '    <div style="font-weight:700; margin-bottom:4px;">Chế độ Thi thử</div>' +
      '    <div class="text-secondary" style="font-size:0.82rem;">Làm bài tính giờ (' + timeLabel + '), nộp bài để chấm điểm tổng kết.</div>' +
      '  </button>' +
      '</div>' +
      '<div style="display:flex; flex-direction:column; gap:8px;">' +
      '  <label class="checkbox-row">' +
      '    <input type="checkbox" id="modal-shuffle-check" ' + (quiz.shuffleQuestions ? 'checked' : '') + '>' +
      '    <span>Đảo ngẫu nhiên thứ tự câu hỏi</span>' +
      '  </label>' +
      '  <label class="checkbox-row">' +
      '    <input type="checkbox" id="modal-shuffle-opts-check">' +
      '    <span>Đảo ngẫu nhiên thứ tự đáp án (A, B, C, D)</span>' +
      '  </label>' +
      '</div>';

    var footerHtml =
      '<button type="button" class="btn btn-secondary" data-close-modal>Hủy</button>' +
      '<button type="button" class="btn btn-primary" id="modal-start-quiz-btn">' + U.icons.play + ' Bắt đầu làm bài</button>';

    QF.ui.openModal({
      title: 'Chuẩn bị làm bài ôn tập',
      bodyHtml: bodyHtml,
      footerHtml: footerHtml,
      onMount: function (modalEl) {
        modalEl.querySelectorAll('[data-mode]').forEach(function (card) {
          card.addEventListener('click', function () {
            selectedMode = card.getAttribute('data-mode');
            modalEl.querySelectorAll('[data-mode]').forEach(function (c) { c.classList.remove('selected'); });
            card.classList.add('selected');
          });
        });

        modalEl.querySelector('#modal-start-quiz-btn').addEventListener('click', function () {
          var shuffle = modalEl.querySelector('#modal-shuffle-check').checked ? '1' : '0';
          var shuffleOpts = modalEl.querySelector('#modal-shuffle-opts-check').checked ? '1' : '0';
          QF.ui.closeModal();
          global.location.hash = '#/quiz/' + encodeURIComponent(quiz.id) + '?mode=' + selectedMode + '&shuffle=' + shuffle + '&shuffleOpts=' + shuffleOpts;
        });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Quiz Card Renderer
     ------------------------------------------------------------------------ */
  function renderQuizCardHtml(quiz, opts) {
    var isBookmarked = opts.bookmarks.indexOf(quiz.id) !== -1;
    var bestScore = opts.bestScores[quiz.id];
    var isNew = U.isRecent(quiz.publishedAt || quiz.createdAt, 24);
    var timeText = quiz.timeLimitMinutes > 0 ? quiz.timeLimitMinutes + ' phút' : 'Không giới hạn';

    return (
      '<article class="card quiz-card" data-quiz-id="' + U.escapeHtml(quiz.id) + '">' +
      '  <div>' +
      '    <div class="quiz-card-top" style="margin-bottom:10px;">' +
      '      <div class="quiz-card-badges">' +
      '        <span class="badge badge-primary">' + U.escapeHtml(quiz.category) + '</span>' +
      '        <span class="badge ' + U.difficultyBadgeClass(quiz.difficulty) + '">' + U.difficultyLabel(quiz.difficulty) + '</span>' +
               (isNew ? '<span class="badge badge-new">MỚI</span>' : '') +
      '      </div>' +
      '      <button type="button" class="icon-btn icon-btn-ghost bookmark-toggle-btn" data-quiz-id="' + U.escapeHtml(quiz.id) + '" title="' + (isBookmarked ? 'Bỏ lưu' : 'Lưu bài ôn tập') + '" style="color:' + (isBookmarked ? 'var(--warning)' : 'var(--text-muted)') + ';">' +
               (isBookmarked ? U.icons.bookmarkFilled : U.icons.bookmark) +
      '      </button>' +
      '    </div>' +
      '    <h3 class="quiz-card-title">' + U.escapeHtml(quiz.title) + '</h3>' +
      '    <p class="quiz-card-desc">' + U.escapeHtml(quiz.description || 'Bài ôn tập trắc nghiệm tổng hợp.') + '</p>' +
      '  </div>' +
      '  <div>' +
      '    <div class="quiz-card-meta" style="margin-bottom:12px;">' +
      '      <span class="quiz-card-meta-item">' + U.icons.book + ' ' + quiz.questions.length + ' câu</span>' +
      '      <span class="quiz-card-meta-item">' + U.icons.clock + ' ' + timeText + '</span>' +
      '      <span class="quiz-card-meta-item">Đăng bởi ' + U.escapeHtml(quiz.authorName || 'Developer') + '</span>' +
             (bestScore !== undefined
               ? '<span class="badge ' + (bestScore >= (quiz.passScorePercent || 60) ? 'badge-success' : 'badge-warning') + '">Cao nhất: ' + bestScore + '%</span>'
               : '') +
      '    </div>' +
      '    <div class="quiz-card-actions">' +
      '      <span class="text-muted" style="font-size:0.78rem;">' + U.formatRelativeTime(quiz.publishedAt || quiz.updatedAt) + '</span>' +
      '      <button type="button" class="btn btn-primary btn-sm start-quiz-btn" data-quiz-id="' + U.escapeHtml(quiz.id) + '">' + U.icons.play + ' Làm bài ngay</button>' +
      '    </div>' +
      '  </div>' +
      '</article>'
    );
  }

  /* ------------------------------------------------------------------------
     Home View (Simple, Fast Quiz Discovery for Regular Users)
     ------------------------------------------------------------------------ */
  function renderHomeView(container) {
    var user = QF.auth.getCurrentUser();
    var allPublished = S.getQuizzes({ includeDrafts: false });
    var bookmarks = user ? S.getBookmarks(user.id) : [];
    var bestScores = user ? getBestScoreMap(user.id) : {};
    var userAttempts = user ? S.getAttempts({ userId: user.id }) : [];
    var avgScore = userAttempts.length
      ? Math.round(userAttempts.reduce(function (sum, a) { return sum + a.scorePercent; }, 0) / userAttempts.length)
      : 0;

    // Collect categories present in published quizzes
    var categorySet = {};
    allPublished.forEach(function (q) {
      if (q.category) categorySet[q.category] = true;
    });
    var categories = Object.keys(categorySet);

    // Hero block (authentication is mandatory, user is always signed in here)
    var heroHtml =
      '<section class="hero-card user-welcome">' +
      '  <div>' +
      '    <h1 class="hero-title" style="font-size:1.45rem;">Xin chào, ' + U.escapeHtml(user ? user.displayName : 'bạn') + '!</h1>' +
      '    <p class="hero-desc text-secondary" style="opacity:1;">Các bài ôn tập mới nhất do Developer đăng tải đều hiển thị ngay bên dưới. Chọn một bài để luyện tập ngay.</p>' +
      '  </div>' +
      '  <div class="hero-mini-stats">' +
      '    <div class="mini-stat-pill"><span class="num">' + allPublished.length + '</span><span class="lbl">Bài sẵn có</span></div>' +
      '    <div class="mini-stat-pill"><span class="num">' + userAttempts.length + '</span><span class="lbl">Lượt đã làm</span></div>' +
      '    <div class="mini-stat-pill"><span class="num">' + avgScore + '%</span><span class="lbl">Điểm TB</span></div>' +
      '  </div>' +
      '</section>';

    container.innerHTML =
      '<div class="container">' +
      heroHtml +
      '  <section class="filter-bar">' +
      '    <div class="filter-controls-row">' +
      '      <div class="filter-search-wrap">' +
               U.icons.search +
      '        <input id="home-search-input" class="form-control" type="search" placeholder="Tìm bài ôn tập theo tên, môn học..." value="' + U.escapeHtml(homeFilter.search) + '">' +
      '      </div>' +
      '      <select id="home-diff-select" class="form-control" style="width:auto; min-width:155px;" aria-label="Độ khó">' +
      '        <option value="all">Mọi độ khó</option>' +
      '        <option value="easy" ' + (homeFilter.difficulty === 'easy' ? 'selected' : '') + '>Cơ bản</option>' +
      '        <option value="medium" ' + (homeFilter.difficulty === 'medium' ? 'selected' : '') + '>Trung bình</option>' +
      '        <option value="hard" ' + (homeFilter.difficulty === 'hard' ? 'selected' : '') + '>Nâng cao</option>' +
      '      </select>' +
      '      <select id="home-sort-select" class="form-control" style="width:auto; min-width:165px;" aria-label="Sắp xếp">' +
      '        <option value="newest" ' + (homeFilter.sort === 'newest' ? 'selected' : '') + '>Mới đăng gần đây</option>' +
      '        <option value="questions_desc" ' + (homeFilter.sort === 'questions_desc' ? 'selected' : '') + '>Nhiều câu hỏi nhất</option>' +
      '        <option value="title_asc" ' + (homeFilter.sort === 'title_asc' ? 'selected' : '') + '>Tên A → Z</option>' +
      '      </select>' +
             (S.getMode() === 'supabase' || S.isGitHubConfigured()
               ? '<button type="button" id="home-sync-gh-btn" class="btn btn-secondary btn-sm" title="Kiểm tra bài ôn tập mới nhất">' + U.icons.refresh + ' Cập nhật đề</button>'
               : '') +
      '    </div>' +
      '    <div class="category-pills" id="home-cat-pills">' +
      '      <button type="button" class="chip-btn ' + (homeFilter.category === 'all' ? 'active' : '') + '" data-cat="all">Tất cả (' + allPublished.length + ')</button>' +
             categories.map(function (c) {
               return '<button type="button" class="chip-btn ' + (homeFilter.category === c ? 'active' : '') + '" data-cat="' + U.escapeHtml(c) + '">' + U.escapeHtml(c) + '</button>';
             }).join('') +
      '    </div>' +
      '  </section>' +
      '  <div id="home-quiz-list"></div>' +
      '</div>';

    var listEl = container.querySelector('#home-quiz-list');

    function renderGrid() {
      var qText = homeFilter.search.trim().toLowerCase();
      var filtered = allPublished.filter(function (q) {
        if (homeFilter.category !== 'all' && q.category !== homeFilter.category) return false;
        if (homeFilter.difficulty !== 'all' && q.difficulty !== homeFilter.difficulty) return false;
        if (qText) {
          var hay = (q.title + ' ' + q.description + ' ' + q.category + ' ' + q.authorName).toLowerCase();
          if (hay.indexOf(qText) === -1) return false;
        }
        return true;
      });

      if (homeFilter.sort === 'questions_desc') {
        filtered.sort(function (a, b) { return b.questions.length - a.questions.length; });
      } else if (homeFilter.sort === 'title_asc') {
        filtered.sort(function (a, b) { return a.title.localeCompare(b.title, 'vi'); });
      }

      if (!filtered.length) {
        listEl.innerHTML =
          '<div class="empty-state">' +
          '  <div class="empty-state-icon">' + U.icons.book + '</div>' +
          '  <h3>Chưa tìm thấy bài ôn tập phù hợp</h3>' +
          '  <p class="text-secondary">Thử xóa bộ lọc hoặc chờ Developer đăng thêm bài ôn tập mới.</p>' +
          '  <button type="button" id="clear-home-filters" class="btn btn-secondary">Xem tất cả bài ôn tập</button>' +
          '</div>';
        var clearBtn = listEl.querySelector('#clear-home-filters');
        if (clearBtn) {
          clearBtn.addEventListener('click', function () {
            homeFilter = { search: '', category: 'all', difficulty: 'all', sort: 'newest' };
            renderHomeView(container);
          });
        }
        return;
      }

      listEl.innerHTML =
        '<div class="quiz-grid">' +
        filtered.map(function (quiz) {
          return renderQuizCardHtml(quiz, { bookmarks: bookmarks, bestScores: bestScores });
        }).join('') +
        '</div>';

      listEl.querySelectorAll('.start-quiz-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var qObj = S.getQuizById(btn.getAttribute('data-quiz-id'));
          openStartQuizModal(qObj);
        });
      });

      listEl.querySelectorAll('.bookmark-toggle-btn').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          if (!user) {
            QF.ui.toast('Vui lòng đăng nhập để lưu bài ôn tập yêu thích.', 'warning');
            return;
          }
          try {
            var qid = btn.getAttribute('data-quiz-id');
            var added = await S.toggleBookmark(user.id, qid);
            bookmarks = S.getBookmarks(user.id);
            renderGrid();
            QF.ui.toast(added ? 'Đã lưu bài vào mục Đã lưu.' : 'Đã bỏ lưu bài ôn tập.', 'info');
          } catch (err) {
            QF.ui.toast(err.message || 'Không thể cập nhật trạng thái lưu.', 'error');
          }
        });
      });
    }

    renderGrid();

    var heroScroll = container.querySelector('#hero-scroll-btn');
    if (heroScroll) {
      heroScroll.addEventListener('click', function () {
        listEl.scrollIntoView({ behavior: 'smooth' });
      });
    }

    container.querySelector('#home-search-input').addEventListener('input', function (e) {
      homeFilter.search = e.target.value;
      renderGrid();
    });

    container.querySelector('#home-diff-select').addEventListener('change', function (e) {
      homeFilter.difficulty = e.target.value;
      renderGrid();
    });

    container.querySelector('#home-sort-select').addEventListener('change', function (e) {
      homeFilter.sort = e.target.value;
      renderGrid();
    });

    var syncGhBtn = container.querySelector('#home-sync-gh-btn');
    if (syncGhBtn) {
      syncGhBtn.addEventListener('click', async function () {
        syncGhBtn.disabled = true;
        try {
          if (S.getMode() === 'supabase') {
            await S.syncFromSupabase(false);
            QF.ui.toast('Đã đồng bộ bài ôn tập mới nhất từ Supabase!', 'success');
            renderHomeView(container);
          } else {
            var res = await S.pullFromGitHub({ silent: false, force: true });
            if (res.skipped) {
              QF.ui.toast('Chưa có bài mới trên GitHub.', 'info');
            } else {
              QF.ui.toast('Đã cập nhật ' + (res.count || 0) + ' bài ôn tập mới nhất từ GitHub!', 'success');
              renderHomeView(container);
            }
          }
        } catch (err) {
          QF.ui.toast(err.message || 'Không thể đồng bộ dữ liệu mới.', 'error');
        } finally {
          syncGhBtn.disabled = false;
        }
      });
    }

    container.querySelectorAll('#home-cat-pills [data-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        homeFilter.category = btn.getAttribute('data-cat');
        container.querySelectorAll('#home-cat-pills [data-cat]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        renderGrid();
      });
    });
  }

  /* ------------------------------------------------------------------------
     Quiz Player View (Focus Mode + Optimized UX)
     ------------------------------------------------------------------------ */
  var FONT_PREF_KEY = 'quizflow_v1_quiz_font';
  var INSTANT_CHECK_KEY = 'quizflow_v1_instant_check';
  var AUTO_ADVANCE_KEY = 'quizflow_v1_auto_advance';
  var OPT_COLS_PREF_KEY = 'quizflow_v1_opt_cols';
  var ZEN_PANEL_PREF_KEY = 'quizflow_v1_zen_panel';
  var MOB_ELIM_PREF_KEY = 'quizflow_v1_mob_elim';

  function openImageZoomModal(imgSrc) {
    if (!imgSrc) return;
    QF.ui.openModal({
      title: 'Xem hình minh họa',
      size: 'lg',
      bodyHtml: '<div class="zoom-image-wrap"><img src="' + U.escapeHtml(imgSrc) + '" alt="Hình minh họa phóng to"></div>',
      footerHtml: '<button type="button" class="btn btn-primary" data-close-modal>Đóng</button>'
    });
  }

  function getPref(key, fallback) {
    try {
      var val = global.localStorage.getItem(key);
      return val === null ? fallback : val;
    } catch (err) {
      return fallback;
    }
  }

  function setPref(key, val) {
    try {
      global.localStorage.setItem(key, String(val));
    } catch (err) {
      // Ignore
    }
  }

  function shuffleQuestionOptions(q) {
    if (!q || q.type === 'true_false' || !Array.isArray(q.options) || q.options.length < 2) {
      return q;
    }
    var pairs = q.options.map(function (text, idx) {
      return {
        text: text,
        isCorrect: (q.correctIndices || []).indexOf(idx) !== -1
      };
    });
    var mixed = shuffleArray(pairs);
    var newOptions = [];
    var newCorrect = [];
    mixed.forEach(function (item, idx) {
      newOptions.push(item.text);
      if (item.isCorrect) newCorrect.push(idx);
    });
    return Object.assign({}, q, {
      options: newOptions,
      correctIndices: newCorrect
    });
  }

  function openShortcutsModal() {
    var rows = [
      ['1 – 6', 'Chọn nhanh đáp án A – F'],
      ['Enter', 'Kiểm tra đáp án hoặc sang câu tiếp'],
      ['← / →', 'Chuyển câu trước / câu tiếp'],
      ['F', 'Gắn cờ / bỏ gắn cờ câu hiện tại'],
      ['U', 'Nhảy tới câu chưa làm tiếp theo'],
      ['P', 'Tạm dừng / tiếp tục làm bài']
    ];
    QF.ui.openModal({
      title: 'Phím tắt khi làm bài',
      bodyHtml:
        '<div class="shortcut-list">' +
        rows.map(function (r) {
          return '<div class="shortcut-row"><span>' + U.escapeHtml(r[1]) + '</span><span class="kbd-key">' + U.escapeHtml(r[0]) + '</span></div>';
        }).join('') +
        '</div>',
      footerHtml: '<button type="button" class="btn btn-primary" data-close-modal>Đã hiểu</button>'
    });
  }

  function renderQuizPlayerView(container, quizId, queryParams) {
    var quiz = S.getQuizById(quizId);
    var user = QF.auth.getCurrentUser();
    var isDev = user && user.role === 'developer';

    if (!quiz || (quiz.status !== 'published' && !isDev)) {
      container.innerHTML =
        '<div class="container">' +
        '  <div class="empty-state">' +
        '    <div class="empty-state-icon">' + U.icons.alert + '</div>' +
        '    <h3>Bài ôn tập không tồn tại hoặc chưa được công khai</h3>' +
        '    <p class="text-secondary">Bài viết có thể đã bị ẩn hoặc chưa được Developer đăng công khai.</p>' +
        '    <a href="#/home" class="btn btn-primary">Quay lại trang chủ</a>' +
        '  </div>' +
        '</div>';
      return;
    }

    var mode = queryParams.mode === 'exam' ? 'exam' : 'practice';
    var shouldShuffle = queryParams.shuffle === '1';
    var shouldShuffleOpts = queryParams.shuffleOpts === '1';
    var retryAttemptId = queryParams.retry || '';
    var progressStorageKey = 'quizflow_progress_' + quiz.id + '_' + mode + '_' + (retryAttemptId || 'full');

    var questions = (quiz.questions || []).map(function (q) {
      return Object.assign({}, q, {
        options: (q.options || []).slice(),
        correctIndices: (q.correctIndices || []).slice()
      });
    });

    if (retryAttemptId) {
      var prevAttempt = S.getAttemptById(retryAttemptId);
      if (prevAttempt && Array.isArray(prevAttempt.details)) {
        var wrongIds = {};
        prevAttempt.details.forEach(function (d) {
          if (!d.isCorrect) wrongIds[d.questionId] = true;
        });
        var wrongOnly = questions.filter(function (q) { return wrongIds[q.id]; });
        if (wrongOnly.length) questions = wrongOnly;
      }
    }
    if (shouldShuffle) {
      questions = shuffleArray(questions);
    }
    if (shouldShuffleOpts) {
      questions = questions.map(shuffleQuestionOptions);
    }

    if (!questions.length) {
      container.innerHTML =
        '<div class="container"><div class="empty-state"><h3>Bài này chưa có câu hỏi nào.</h3><a href="#/home" class="btn btn-primary">Quay lại</a></div></div>';
      return;
    }

    var currentIndex = 0;
    var answers = {}; // questionId -> [selectedIndex, ...]
    var checkedMap = {}; // questionId -> boolean
    var flaggedMap = {}; // questionId -> boolean
    var eliminatedMap = {}; // questionId -> [optIdx, ...]
    var navFilter = 'all'; // 'all' | 'unanswered' | 'flagged'
    var isPaused = false;
    var streak = 0;
    var submitted = false;
    var autoAdvanceTimer = null;

    var fontSize = getPref(FONT_PREF_KEY, 'md');
    if (['md', 'lg', 'xl'].indexOf(fontSize) === -1) fontSize = 'md';
    var instantCheck = getPref(INSTANT_CHECK_KEY, '1') !== '0';
    var autoAdvance = getPref(AUTO_ADVANCE_KEY, '0') === '1';
    var optCols = getPref(OPT_COLS_PREF_KEY, '1') === '2' ? '2' : '1';
    var zenPanelCollapsed = getPref(ZEN_PANEL_PREF_KEY, '0') === '1';
    var showMobileElim = getPref(MOB_ELIM_PREF_KEY, '0') === '1';
    var mobilePaletteOpen = false;
    var lastRenderedIndex = currentIndex;

    var hasCountdown = mode === 'exam' && quiz.timeLimitMinutes > 0;
    var remainingSeconds = hasCountdown ? quiz.timeLimitMinutes * 60 : 0;
    var elapsedSeconds = 0;

    // Restore progress from sessionStorage if available and matching question set
    try {
      var savedRaw = global.sessionStorage.getItem(progressStorageKey);
      if (savedRaw) {
        var saved = JSON.parse(savedRaw);
        var currentIdSig = questions.map(function (q) { return q.id; }).slice().sort().join(',');
        var savedIdSig = Array.isArray(saved.questions)
          ? saved.questions.map(function (q) { return q.id; }).slice().sort().join(',')
          : '';
        if (saved && savedIdSig === currentIdSig) {
          questions = saved.questions;
          answers = saved.answers || {};
          checkedMap = saved.checkedMap || {};
          flaggedMap = saved.flaggedMap || {};
          eliminatedMap = saved.eliminatedMap || {};
          currentIndex = Math.min(questions.length - 1, Math.max(0, Number(saved.currentIndex) || 0));
          elapsedSeconds = Number(saved.elapsedSeconds) || 0;
          if (hasCountdown && typeof saved.remainingSeconds === 'number') {
            remainingSeconds = Math.max(1, saved.remainingSeconds);
          }
          streak = Number(saved.streak) || 0;
          QF.ui.toast('Đã khôi phục tiến trình làm bài trước đó.', 'info');
        }
      }
    } catch (err) {
      // Ignore sessionStorage errors
    }

    function saveProgress() {
      if (submitted) return;
      try {
        global.sessionStorage.setItem(progressStorageKey, JSON.stringify({
          questions: questions,
          answers: answers,
          checkedMap: checkedMap,
          flaggedMap: flaggedMap,
          eliminatedMap: eliminatedMap,
          currentIndex: currentIndex,
          elapsedSeconds: elapsedSeconds,
          remainingSeconds: remainingSeconds,
          streak: streak
        }));
      } catch (err) {
        // Ignore sessionStorage quota/privacy errors
      }
    }

    function clearProgress() {
      try {
        global.sessionStorage.removeItem(progressStorageKey);
      } catch (err) {
        // Ignore
      }
    }

    function clearAutoAdvance() {
      if (autoAdvanceTimer) {
        global.clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = null;
      }
    }

    var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

    function typeInstruction(type) {
      if (type === 'multiple') return 'Chọn TẤT CẢ đáp án đúng';
      if (type === 'true_false') return 'Chọn Đúng hoặc Sai';
      return 'Chọn 1 đáp án đúng';
    }

    function isAnswered(q) {
      return Array.isArray(answers[q.id]) && answers[q.id].length > 0;
    }

    function answeredCount() {
      return questions.filter(isAnswered).length;
    }

    function flaggedCount() {
      return questions.filter(function (q) { return Boolean(flaggedMap[q.id]); }).length;
    }

    function findNextIndexByPredicate(predicate) {
      for (var offset = 1; offset <= questions.length; offset++) {
        var idx = (currentIndex + offset) % questions.length;
        if (predicate(questions[idx])) return idx;
      }
      return -1;
    }

    function checkQuestionNow(q) {
      if (!q || checkedMap[q.id]) return;
      var sel = answers[q.id] || [];
      if (!sel.length) return;
      checkedMap[q.id] = true;
      var correct = arraysEqual(sel, q.correctIndices || []);
      streak = correct ? streak + 1 : 0;
      saveProgress();
    }

    function toggleEliminateOption(qId, optIdx) {
      if (checkedMap[qId] || isPaused) return;
      var list = (eliminatedMap[qId] || []).slice();
      var pos = list.indexOf(optIdx);
      if (pos === -1) list.push(optIdx);
      else list.splice(pos, 1);
      eliminatedMap[qId] = list;
      saveProgress();
      renderPlayer();
    }

    function selectOption(q, idx) {
      if (checkedMap[q.id] || isPaused) return;
      clearAutoAdvance();

      // Selecting an option automatically un-eliminates it
      if (eliminatedMap[q.id] && eliminatedMap[q.id].indexOf(idx) !== -1) {
        eliminatedMap[q.id] = eliminatedMap[q.id].filter(function (i) { return i !== idx; });
      }

      if (q.type === 'multiple') {
        var cur = (answers[q.id] || []).slice();
        var pos = cur.indexOf(idx);
        if (pos === -1) cur.push(idx);
        else cur.splice(pos, 1);
        answers[q.id] = cur;
        saveProgress();
        renderPlayer();
        return;
      }

      answers[q.id] = [idx];
      if (mode === 'practice' && instantCheck) {
        checkQuestionNow(q);
        renderPlayer();
        return;
      }

      saveProgress();
      renderPlayer();

      if (mode === 'exam' && autoAdvance && currentIndex < questions.length - 1) {
        autoAdvanceTimer = global.setTimeout(function () {
          autoAdvanceTimer = null;
          if (!submitted && !isPaused && currentIndex < questions.length - 1) {
            currentIndex += 1;
            saveProgress();
            renderPlayer();
          }
        }, 320);
      }
    }

    async function submitQuiz(autoSubmitted) {
      if (submitted) return;
      submitted = true;
      clearProgress();
      cleanupTimersAndListeners();

      var correctCount = 0;
      var wrongCount = 0;
      var unansweredCount = 0;

      var details = questions.map(function (q) {
        var selected = (answers[q.id] || []).slice().sort(function (a, b) { return a - b; });
        var correct = (q.correctIndices || []).slice().sort(function (a, b) { return a - b; });
        var isCorrect = selected.length > 0 && arraysEqual(selected, correct);

        if (selected.length === 0) {
          unansweredCount += 1;
        } else if (isCorrect) {
          correctCount += 1;
        } else {
          wrongCount += 1;
        }

        return {
          questionId: q.id,
          type: q.type,
          text: q.text,
          imageUrl: q.imageUrl || '',
          options: (q.options || []).slice(),
          selectedIndices: selected,
          correctIndices: correct,
          isCorrect: isCorrect,
          explanation: q.explanation || ''
        };
      });

      var scorePercent = Math.round((correctCount / questions.length) * 100);
      var passThreshold = Number(quiz.passScorePercent) || 60;
      var saved = await S.saveAttempt({
        quizId: quiz.id,
        quizTitle: quiz.title,
        quizCategory: quiz.category,
        userId: user ? user.id : null,
        userName: user ? user.displayName : 'Khách (Chưa đăng nhập)',
        mode: mode,
        totalQuestions: questions.length,
        correctCount: correctCount,
        wrongCount: wrongCount,
        unansweredCount: unansweredCount,
        scorePercent: scorePercent,
        passed: scorePercent >= passThreshold,
        timeSpentSeconds: elapsedSeconds,
        details: details
      });

      if (autoSubmitted) {
        QF.ui.toast('Hết thời gian! Hệ thống đã tự động nộp bài của bạn.', 'warning');
      } else {
        QF.ui.toast('Đã nộp bài thành công!', 'success');
      }
      global.location.hash = '#/result/' + encodeURIComponent(saved.id);
    }

    function requestSubmit() {
      clearAutoAdvance();
      var totalAns = answeredCount();
      var remaining = questions.length - totalAns;
      var flagged = flaggedCount();

      var bodyHtml =
        '<div class="submit-summary-grid">' +
        '  <div class="submit-summary-tile"><span class="val text-success">' + totalAns + '</span><span class="lbl">Đã trả lời</span></div>' +
        '  <div class="submit-summary-tile"><span class="val ' + (remaining > 0 ? 'text-danger' : '') + '">' + remaining + '</span><span class="lbl">Chưa làm</span></div>' +
        '  <div class="submit-summary-tile"><span class="val" style="color:var(--warning);">' + flagged + '</span><span class="lbl">Đang gắn cờ</span></div>' +
        '</div>' +
        (remaining > 0
          ? '<p style="margin:0 0 12px; color:var(--text-secondary);">Bạn vẫn còn <strong>' + remaining + ' câu</strong> chưa chọn đáp án. Bạn có muốn kiểm tra lại trước khi nộp?</p>'
          : '<p style="margin:0 0 12px; color:var(--text-secondary);">Bạn đã trả lời tất cả ' + questions.length + ' câu hỏi. Sẵn sàng nộp bài để xem kết quả!</p>') +
        ((remaining > 0 || flagged > 0)
          ? '<div style="display:flex; gap:8px; flex-wrap:wrap;">' +
              (remaining > 0 ? '<button type="button" id="sum-jump-unans" class="btn btn-secondary btn-sm">Đến câu chưa làm</button>' : '') +
              (flagged > 0 ? '<button type="button" id="sum-jump-flag" class="btn btn-secondary btn-sm">Xem câu gắn cờ</button>' : '') +
            '</div>'
          : '');

      QF.ui.openModal({
        title: 'Xác nhận nộp bài',
        bodyHtml: bodyHtml,
        footerHtml:
          '<button type="button" class="btn btn-secondary" data-close-modal>Làm tiếp</button>' +
          '<button type="button" class="btn btn-primary" id="sum-confirm-submit">' + U.icons.check + ' Nộp bài ngay</button>',
        onMount: function (modalEl) {
          modalEl.querySelector('#sum-confirm-submit').addEventListener('click', function () {
            QF.ui.closeModal();
            submitQuiz(false);
          });
          var jumpUnans = modalEl.querySelector('#sum-jump-unans');
          if (jumpUnans) {
            jumpUnans.addEventListener('click', function () {
              var idx = findNextIndexByPredicate(function (q) { return !isAnswered(q); });
              QF.ui.closeModal();
              if (idx !== -1) {
                currentIndex = idx;
                isPaused = false;
                saveProgress();
                renderPlayer();
              }
            });
          }
          var jumpFlag = modalEl.querySelector('#sum-jump-flag');
          if (jumpFlag) {
            jumpFlag.addEventListener('click', function () {
              var idx = findNextIndexByPredicate(function (q) { return Boolean(flaggedMap[q.id]); });
              QF.ui.closeModal();
              if (idx !== -1) {
                currentIndex = idx;
                isPaused = false;
                saveProgress();
                renderPlayer();
              }
            });
          }
        }
      });
    }

    function openPlayerSettingsModal() {
      var curTheme = S.getTheme();
      var bodyHtml =
        '<div class="player-settings-stack">' +
        '  <div class="player-setting-row">' +
        '    <div class="player-setting-label">Cỡ chữ câu hỏi</div>' +
        '    <div class="font-size-group">' +
        '      <button type="button" class="' + (fontSize === 'md' ? 'active' : '') + '" data-set-font="md">A</button>' +
        '      <button type="button" class="' + (fontSize === 'lg' ? 'active' : '') + '" data-set-font="lg">A+</button>' +
        '      <button type="button" class="' + (fontSize === 'xl' ? 'active' : '') + '" data-set-font="xl">A++</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="player-setting-row">' +
        '    <div class="player-setting-label">Giao diện màu</div>' +
        '    <div class="tabs-bar" style="margin:0;">' +
        '      <button type="button" class="tab-btn ' + (curTheme !== 'dark' ? 'active' : '') + '" data-set-theme="light">Sáng</button>' +
        '      <button type="button" class="tab-btn ' + (curTheme === 'dark' ? 'active' : '') + '" data-set-theme="dark">Tối</button>' +
        '    </div>' +
        '  </div>' +
        '  <label class="checkbox-row player-setting-check">' +
        '    <input type="checkbox" id="set-mob-elim" ' + (showMobileElim ? 'checked' : '') + '>' +
        '    <span>Hiện nút gạch loại trừ đáp án (⊘) trên điện thoại</span>' +
        '  </label>' +
           (mode === 'practice'
             ? '<label class="checkbox-row player-setting-check">' +
               '  <input type="checkbox" id="set-instant-check" ' + (instantCheck ? 'checked' : '') + '>' +
               '  <span>Kiểm tra đáp án ngay khi chọn (câu 1 đáp án)</span>' +
               '</label>'
             : '<label class="checkbox-row player-setting-check">' +
               '  <input type="checkbox" id="set-auto-advance" ' + (autoAdvance ? 'checked' : '') + '>' +
               '  <span>Tự động chuyển sang câu tiếp khi chọn</span>' +
               '</label>') +
        '</div>';

      QF.ui.openModal({
        title: 'Tùy chỉnh giao diện làm bài',
        bodyHtml: bodyHtml,
        footerHtml: '<button type="button" class="btn btn-primary" data-close-modal>Xong</button>',
        onMount: function (modalEl) {
          modalEl.querySelectorAll('[data-set-font]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              fontSize = btn.getAttribute('data-set-font');
              setPref(FONT_PREF_KEY, fontSize);
              modalEl.querySelectorAll('[data-set-font]').forEach(function (b) {
                b.classList.toggle('active', b === btn);
              });
              renderPlayer();
            });
          });

          modalEl.querySelectorAll('[data-set-theme]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var nextTheme = btn.getAttribute('data-set-theme') === 'dark' ? 'dark' : 'light';
              if (QF.app && typeof QF.app.setTheme === 'function') {
                QF.app.setTheme(nextTheme);
              }
              modalEl.querySelectorAll('[data-set-theme]').forEach(function (b) {
                b.classList.toggle('active', b === btn);
              });
              renderPlayer();
            });
          });

          var elimCheck = modalEl.querySelector('#set-mob-elim');
          if (elimCheck) {
            elimCheck.addEventListener('change', function (e) {
              showMobileElim = Boolean(e.target.checked);
              setPref(MOB_ELIM_PREF_KEY, showMobileElim ? '1' : '0');
              renderPlayer();
            });
          }

          var instCheck = modalEl.querySelector('#set-instant-check');
          if (instCheck) {
            instCheck.addEventListener('change', function (e) {
              instantCheck = Boolean(e.target.checked);
              setPref(INSTANT_CHECK_KEY, instantCheck ? '1' : '0');
              renderPlayer();
            });
          }

          var advCheck = modalEl.querySelector('#set-auto-advance');
          if (advCheck) {
            advCheck.addEventListener('change', function (e) {
              autoAdvance = Boolean(e.target.checked);
              setPref(AUTO_ADVANCE_KEY, autoAdvance ? '1' : '0');
              renderPlayer();
            });
          }
        }
      });
    }

    function renderPlayer() {
      var q = questions[currentIndex];
      var selected = answers[q.id] || [];
      var isChecked = Boolean(checkedMap[q.id]);
      var isFlagged = Boolean(flaggedMap[q.id]);
      var eliminated = eliminatedMap[q.id] || [];
      var totalAns = answeredCount();
      var totalFlag = flaggedCount();
      var totalUnans = questions.length - totalAns;
      var pct = Math.round((totalAns / questions.length) * 100);
      var imgSrc = U.sanitizeImageUrl(q.imageUrl);
      var isCorrectChecked = isChecked && arraysEqual(selected, q.correctIndices || []);
      var canUseTwoCols = optCols === '2' && (q.options || []).length >= 2 && (q.options || []).every(function (t) {
        var str = String(t || '');
        return str.length <= 120 && str.indexOf('\n') === -1;
      });
      var optionsCls = 'options-stack' +
        (canUseTwoCols ? ' cols-2' : '') +
        ((showMobileElim || eliminated.length > 0) ? ' show-mob-elim' : '');

      var checkedTotal = 0;
      var checkedCorrect = 0;
      questions.forEach(function (item) {
        if (checkedMap[item.id]) {
          checkedTotal += 1;
          if (arraysEqual(answers[item.id] || [], item.correctIndices || [])) {
            checkedCorrect += 1;
          }
        }
      });

      var optionsHtml = (q.options || []).map(function (optText, idx) {
        var isSel = selected.indexOf(idx) !== -1;
        var isCorrOpt = (q.correctIndices || []).indexOf(idx) !== -1;
        var isElim = !isChecked && eliminated.indexOf(idx) !== -1;
        var cls = 'option-btn';
        if (isChecked) {
          if (isCorrOpt) cls += ' correct';
          else if (isSel && !isCorrOpt) cls += ' wrong';
        } else if (isSel) {
          cls += ' selected';
        }

        return (
          '<div class="option-row-wrap ' + (isElim ? 'eliminated' : '') + '">' +
          '  <button type="button" class="' + cls + '" data-opt-idx="' + idx + '" ' + (isChecked ? 'disabled' : '') + '>' +
          '    <span class="option-letter" data-key-hint="' + (idx + 1) + '">' + (LETTERS[idx] || (idx + 1)) + '</span>' +
          '    <span class="option-text" style="flex:1; padding-top:2px;">' + U.formatRichText(optText) + '</span>' +
          '  </button>' +
             (!isChecked
               ? '<button type="button" class="option-eliminate-btn" data-elim-idx="' + idx + '" title="' + (isElim ? 'Bỏ gạch loại trừ' : 'Gạch loại trừ đáp án này (hoặc chuột phải)') + '" aria-label="Loại trừ đáp án">' + U.icons.slash + '</button>'
               : '') +
          '</div>'
        );
      }).join('');

      var explanationHtml = '';
      if (isChecked) {
        var corrLetters = (q.correctIndices || []).map(function (i) { return LETTERS[i] || (i + 1); }).join(', ');
        explanationHtml =
          '<div class="explanation-box ' + (isCorrectChecked ? 'correct' : 'wrong') + '">' +
          '  <div style="font-weight:700; margin-bottom:4px;">' +
               (isCorrectChecked ? 'Chính xác!' : 'Chưa đúng — Đáp án đúng là: ' + corrLetters) +
          '  </div>' +
             (quiz.showExplanation !== false && q.explanation
               ? '<div>' + U.formatRichText(q.explanation) + '</div>'
               : '') +
          '</div>';
      }

      var filteredNavItems = questions.map(function (item, idx) {
        return { item: item, idx: idx };
      }).filter(function (entry) {
        if (navFilter === 'unanswered') return !isAnswered(entry.item);
        if (navFilter === 'flagged') return Boolean(flaggedMap[entry.item.id]);
        return true;
      });

      var navGridHtml = filteredNavItems.length
        ? filteredNavItems.map(function (entry) {
            var item = entry.item;
            var idx = entry.idx;
            var ans = answers[item.id] || [];
            var chk = Boolean(checkedMap[item.id]);
            var flg = Boolean(flaggedMap[item.id]);
            var cls = 'q-nav-item';
            if (idx === currentIndex) cls += ' current';
            if (flg) cls += ' flagged';
            if (chk) {
              cls += arraysEqual(ans, item.correctIndices || []) ? ' checked-correct' : ' checked-wrong';
            } else if (ans.length > 0) {
              cls += ' answered';
            }
            return '<button type="button" class="' + cls + '" data-jump-idx="' + idx + '">' + (idx + 1) + '</button>';
          }).join('')
        : '<div class="text-muted" style="grid-column:1/-1; text-align:center; padding:12px 0; font-size:0.82rem;">Không có câu nào trong mục lọc này.</div>';

      var modeControlsBarHtml = mode === 'practice'
        ? '<div class="practice-streak-bar">' +
          '  <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">' +
          '    <span>Đã kiểm tra: <strong>' + checkedCorrect + '/' + checkedTotal + '</strong></span>' +
               (streak >= 2 ? '<span class="streak-badge">' + U.icons.flame + ' Chuỗi ' + streak + ' câu đúng</span>' : '') +
          '  </div>' +
          '  <label class="checkbox-row" style="font-size:0.83rem;">' +
          '    <input type="checkbox" id="pref-instant-check" ' + (instantCheck ? 'checked' : '') + '>' +
          '    <span>Kiểm tra ngay khi chọn (1 đáp án)</span>' +
          '  </label>' +
          '</div>'
        : '<div class="exam-controls-bar">' +
          '  <span class="text-secondary">Mẹo: Nhấn chuột phải hoặc biểu tượng ⊘ để gạch loại trừ đáp án sai.</span>' +
          '  <label class="checkbox-row" style="font-size:0.83rem;">' +
          '    <input type="checkbox" id="pref-auto-advance" ' + (autoAdvance ? 'checked' : '') + '>' +
          '    <span>Tự sang câu tiếp khi chọn</span>' +
          '  </label>' +
          '</div>';

      var showPracticeCheckBtn = !isPaused && mode === 'practice' && !isChecked && (!instantCheck || q.type === 'multiple');
      var mobPrimaryActionHtml = showPracticeCheckBtn && selected.length > 0
        ? '<button type="button" id="mob-check-btn" class="btn btn-success mob-primary-btn">' + U.icons.check + ' Kiểm tra</button>'
        : (currentIndex < questions.length - 1
            ? '<button type="button" id="mob-next-btn" class="btn btn-primary mob-primary-btn">Tiếp ' + U.icons.chevronRight + '</button>'
            : '<button type="button" id="mob-finish-btn" class="btn btn-success mob-primary-btn">' + U.icons.check + ' Nộp bài</button>');

      var stageCardHtml = isPaused
        ? '<section class="card quiz-pause-overlay">' +
          '  <div class="empty-state-icon">' + U.icons.pause + '</div>' +
          '  <h2 style="margin-bottom:8px;">Bài làm đang tạm dừng</h2>' +
          '  <p class="text-secondary" style="margin-bottom:20px;">Đồng hồ đã tạm ngừng và nội dung câu hỏi được che để tránh mất tập trung.</p>' +
          '  <button type="button" id="player-resume-btn" class="btn btn-primary btn-lg">' + U.icons.play + ' Tiếp tục làm bài</button>' +
          '</section>'
        : '<section class="card quiz-stage-card quiz-font-' + fontSize + '">' +
          '  <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:14px; flex-wrap:wrap;">' +
          '    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
          '      <span class="badge badge-primary">Câu ' + (currentIndex + 1) + ' / ' + questions.length + '</span>' +
          '      <span class="badge badge-neutral">' + typeInstruction(q.type) + '</span>' +
          '    </div>' +
          '    <button type="button" id="player-flag-btn" class="btn btn-sm ' + (isFlagged ? 'btn-primary' : 'btn-secondary') + ' pc-only-inline">' +
                 U.icons.flag + ' ' + (isFlagged ? 'Đã gắn cờ' : 'Gắn cờ') +
          '    </button>' +
          '  </div>' +
          '  <div class="question-prompt-text">' + U.formatRichText(q.text) + '</div>' +
             (imgSrc ? '<div class="question-image-box zoomable" role="button" tabindex="0" title="Bấm để phóng to hình ảnh"><img src="' + U.escapeHtml(imgSrc) + '" alt="Hình minh họa câu hỏi"><span class="zoom-hint">' + U.icons.maximize + ' Phóng to</span></div>' : '') +
          '  <div class="' + optionsCls + '">' + optionsHtml + '</div>' +
             (showPracticeCheckBtn
               ? '<div class="pc-check-wrap" style="margin-top:14px;"><button type="button" id="player-check-btn" class="btn btn-success" ' + (selected.length === 0 ? 'disabled' : '') + '>' + U.icons.check + ' Kiểm tra đáp án</button></div>'
               : '') +
             explanationHtml +
          '  <div class="player-nav-footer">' +
          '    <button type="button" id="player-prev-btn" class="btn btn-secondary" ' + (currentIndex === 0 ? 'disabled' : '') + '>' + U.icons.arrowLeft + ' Câu trước</button>' +
          '    <span class="player-kbd-hint">1–4 chọn • ← → chuyển câu • Enter tiếp • F gắn cờ</span>' +
               (currentIndex < questions.length - 1
                 ? '<button type="button" id="player-next-btn" class="btn btn-primary">Câu tiếp ' + U.icons.arrowRight + '</button>'
                 : '<button type="button" id="player-finish-btn" class="btn btn-success">' + U.icons.check + ' Hoàn thành & Nộp bài</button>') +
          '  </div>' +
          '</section>';

      var curTheme = S.getTheme();
      container.innerHTML =
        '<div class="container">' +
        '  <div class="player-shell-header">' +
        '    <div class="player-topbar-row">' +
        '      <div class="player-header-left">' +
        '        <button type="button" id="player-sidebar-btn" class="icon-btn pc-only-inline" title="Mở thanh điều hướng trái">' + U.icons.menu + '</button>' +
        '        <button type="button" id="player-exit-btn" class="btn btn-ghost btn-sm" title="Thoát bài làm">' + U.icons.arrowLeft + ' <span class="exit-label">Thoát</span></button>' +
        '        <strong class="player-quiz-title" title="' + U.escapeHtml(quiz.title) + '">' + U.escapeHtml(quiz.title) + '</strong>' +
        '        <span class="badge player-mode-badge ' + (mode === 'exam' ? 'badge-warning' : 'badge-primary') + '">' + (mode === 'exam' ? 'Thi thử' : 'Ôn tập') + '</span>' +
                 (retryAttemptId ? '<span class="badge badge-dev player-mode-badge">Ôn câu sai</span>' : '') +
        '      </div>' +
        '      <div class="player-toolbar-actions">' +
        '        <div class="pc-only-flex" style="align-items:center; gap:8px;">' +
        '          <div class="font-size-group" title="Cỡ chữ đọc câu hỏi">' +
        '            <button type="button" class="' + (fontSize === 'md' ? 'active' : '') + '" data-font="md">A</button>' +
        '            <button type="button" class="' + (fontSize === 'lg' ? 'active' : '') + '" data-font="lg">A+</button>' +
        '            <button type="button" class="' + (fontSize === 'xl' ? 'active' : '') + '" data-font="xl">A++</button>' +
        '          </div>' +
        '          <button type="button" id="player-cols-btn" class="icon-btn ' + (optCols === '2' ? 'is-active' : '') + '" title="Bố cục đáp án 1 cột / 2 cột">' + U.icons.grid + '</button>' +
        '          <button type="button" id="player-zen-btn" class="icon-btn ' + (zenPanelCollapsed ? 'is-active' : '') + '" title="Ẩn / Hiện bảng danh sách câu hỏi">' + U.icons.panelLeft + '</button>' +
        '          <button type="button" id="player-theme-btn" class="icon-btn" title="Đổi giao diện Sáng / Tối">' + (curTheme === 'dark' ? U.icons.sun : U.icons.moon) + '</button>' +
        '          <button type="button" id="player-shortcuts-btn" class="icon-btn" title="Phím tắt">' + U.icons.keyboard + '</button>' +
        '        </div>' +
        '        <button type="button" id="player-pause-btn" class="icon-btn" title="' + (isPaused ? 'Tiếp tục (P)' : 'Tạm dừng (P)') + '">' + (isPaused ? U.icons.play : U.icons.pause) + '</button>' +
        '        <button type="button" id="player-settings-btn" class="icon-btn mob-only-inline" title="Tùy chỉnh hiển thị" aria-label="Tùy chỉnh hiển thị">' + U.icons.sliders + '</button>' +
        '        <div id="player-timer-pill" class="timer-pill ' + (hasCountdown && remainingSeconds <= 60 ? 'danger' : '') + '">' +
                   U.icons.clock + ' <span id="player-timer-text">' + U.formatDuration(hasCountdown ? remainingSeconds : elapsedSeconds) + '</span>' +
        '        </div>' +
        '        <button type="button" id="player-submit-top" class="btn btn-primary btn-sm"><span class="submit-top-full">Nộp bài (' + totalAns + '/' + questions.length + ')</span><span class="submit-top-short">Nộp</span></button>' +
        '      </div>' +
        '    </div>' +
        '    <div class="progress-track"><div class="progress-fill" style="width:' + pct + '%;"></div></div>' +
        '  </div>' +
           modeControlsBarHtml +
        '  <div class="quiz-player-layout ' + (zenPanelCollapsed ? 'zen-collapsed' : '') + '">' +
             stageCardHtml +
        '    <div id="quiz-palette-backdrop" class="quiz-palette-backdrop ' + (mobilePaletteOpen ? 'open' : '') + '"></div>' +
        '    <aside id="quiz-nav-aside" class="card quiz-sidebar-sticky ' + (mobilePaletteOpen ? 'mobile-sheet-open' : '') + '">' +
        '      <div class="palette-sheet-handle mob-only-block"></div>' +
        '      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">' +
        '        <h4 style="margin-bottom:0;">Danh sách câu hỏi</h4>' +
        '        <div style="display:flex; align-items:center; gap:6px;">' +
        '          <span class="text-muted" style="font-size:0.8rem;">' + totalAns + '/' + questions.length + '</span>' +
        '          <button type="button" id="quiz-palette-close" class="icon-btn icon-btn-ghost mob-only-inline" aria-label="Đóng danh sách câu">' + U.icons.x + '</button>' +
        '        </div>' +
        '      </div>' +
        '      <div class="q-nav-filter-row">' +
        '        <button type="button" class="q-nav-filter-btn ' + (navFilter === 'all' ? 'active' : '') + '" data-nav-filter="all">Tất cả (' + questions.length + ')</button>' +
        '        <button type="button" class="q-nav-filter-btn ' + (navFilter === 'unanswered' ? 'active' : '') + '" data-nav-filter="unanswered">Chưa làm (' + totalUnans + ')</button>' +
        '        <button type="button" class="q-nav-filter-btn ' + (navFilter === 'flagged' ? 'active' : '') + '" data-nav-filter="flagged">Gắn cờ (' + totalFlag + ')</button>' +
        '      </div>' +
        '      <div class="q-nav-grid">' + navGridHtml + '</div>' +
               (totalUnans > 0
                 ? '<button type="button" id="nav-next-unans-btn" class="btn btn-secondary btn-sm" style="width:100%; margin-bottom:10px;">Câu chưa làm tiếp theo (U)</button>'
                 : '') +
        '      <div class="legend-list" style="margin-bottom:14px;">' +
        '        <span><span class="legend-dot" style="background:var(--primary-soft); border:1px solid var(--primary);"></span>Đã làm</span>' +
        '        <span><span class="legend-dot" style="background:var(--warning);"></span>Gắn cờ</span>' +
        '        <span><span class="legend-dot" style="background:var(--bg-surface); border:1px solid var(--border-strong);"></span>Chưa làm</span>' +
        '      </div>' +
        '      <button type="button" id="player-submit-side" class="btn btn-primary" style="width:100%;">Nộp bài ngay</button>' +
        '    </aside>' +
        '  </div>' +
        '  <div class="quiz-mobile-bar">' +
        '    <button type="button" id="mob-prev-btn" class="btn btn-secondary btn-sm" ' + (currentIndex === 0 ? 'disabled' : '') + '>' + U.icons.chevronLeft + ' Trước</button>' +
        '    <button type="button" id="mob-flag-btn" class="icon-btn ' + (isFlagged ? 'is-flagged' : '') + '" title="' + (isFlagged ? 'Bỏ gắn cờ' : 'Gắn cờ câu này') + '" aria-label="Gắn cờ câu hỏi">' + U.icons.flag + '</button>' +
        '    <button type="button" id="mob-nav-btn" class="btn btn-secondary btn-sm" style="font-weight:700;">' + U.icons.grid + ' <span>' + (currentIndex + 1) + '/' + questions.length + '</span></button>' +
             mobPrimaryActionHtml +
        '  </div>' +
        '</div>';

      // Bind option selection & elimination
      container.querySelectorAll('[data-opt-idx]').forEach(function (btn) {
        var idx = Number(btn.getAttribute('data-opt-idx'));
        btn.addEventListener('click', function () {
          selectOption(q, idx);
        });
        btn.addEventListener('contextmenu', function (e) {
          e.preventDefault();
          toggleEliminateOption(q.id, idx);
        });
      });

      container.querySelectorAll('[data-elim-idx]').forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          toggleEliminateOption(q.id, Number(btn.getAttribute('data-elim-idx')));
        });
      });

      var checkBtn = container.querySelector('#player-check-btn');
      if (checkBtn) {
        checkBtn.addEventListener('click', function () {
          checkQuestionNow(q);
          renderPlayer();
        });
      }

      var flagBtn = container.querySelector('#player-flag-btn');
      if (flagBtn) {
        flagBtn.addEventListener('click', function () {
          flaggedMap[q.id] = !flaggedMap[q.id];
          saveProgress();
          renderPlayer();
        });
      }

      var prevBtn = container.querySelector('#player-prev-btn');
      if (prevBtn) {
        prevBtn.addEventListener('click', function () {
          if (currentIndex > 0) {
            clearAutoAdvance();
            currentIndex -= 1;
            saveProgress();
            renderPlayer();
          }
        });
      }

      var nextBtn = container.querySelector('#player-next-btn');
      if (nextBtn) {
        nextBtn.addEventListener('click', function () {
          if (currentIndex < questions.length - 1) {
            clearAutoAdvance();
            currentIndex += 1;
            saveProgress();
            renderPlayer();
          }
        });
      }

      var finishBtn = container.querySelector('#player-finish-btn');
      if (finishBtn) finishBtn.addEventListener('click', requestSubmit);

      container.querySelector('#player-submit-top').addEventListener('click', requestSubmit);
      container.querySelector('#player-submit-side').addEventListener('click', requestSubmit);

      var sidebarBtn = container.querySelector('#player-sidebar-btn');
      if (sidebarBtn && QF.app && typeof QF.app.toggleMobileSidebar === 'function') {
        sidebarBtn.addEventListener('click', function () {
          QF.app.toggleMobileSidebar();
        });
      }

      container.querySelectorAll('[data-font]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          fontSize = btn.getAttribute('data-font');
          setPref(FONT_PREF_KEY, fontSize);
          renderPlayer();
        });
      });

      var pauseBtn = container.querySelector('#player-pause-btn');
      if (pauseBtn) {
        pauseBtn.addEventListener('click', function () {
          clearAutoAdvance();
          isPaused = !isPaused;
          renderPlayer();
        });
      }

      var resumeBtn = container.querySelector('#player-resume-btn');
      if (resumeBtn) {
        resumeBtn.addEventListener('click', function () {
          isPaused = false;
          renderPlayer();
        });
      }

      var shortcutsBtn = container.querySelector('#player-shortcuts-btn');
      if (shortcutsBtn) {
        shortcutsBtn.addEventListener('click', openShortcutsModal);
      }

      var colsBtn = container.querySelector('#player-cols-btn');
      if (colsBtn) {
        colsBtn.addEventListener('click', function () {
          optCols = optCols === '2' ? '1' : '2';
          setPref(OPT_COLS_PREF_KEY, optCols);
          renderPlayer();
        });
      }

      var zenBtn = container.querySelector('#player-zen-btn');
      if (zenBtn) {
        zenBtn.addEventListener('click', function () {
          zenPanelCollapsed = !zenPanelCollapsed;
          setPref(ZEN_PANEL_PREF_KEY, zenPanelCollapsed ? '1' : '0');
          renderPlayer();
        });
      }

      var themeBtn = container.querySelector('#player-theme-btn');
      if (themeBtn) {
        themeBtn.addEventListener('click', function () {
          var nextTheme = S.getTheme() === 'dark' ? 'light' : 'dark';
          if (QF.app && typeof QF.app.setTheme === 'function') {
            QF.app.setTheme(nextTheme);
          }
          renderPlayer();
        });
      }

      var settingsBtn = container.querySelector('#player-settings-btn');
      if (settingsBtn) {
        settingsBtn.addEventListener('click', openPlayerSettingsModal);
      }

      var zoomBox = container.querySelector('.question-image-box.zoomable');
      if (zoomBox && imgSrc) {
        zoomBox.addEventListener('click', function () {
          openImageZoomModal(imgSrc);
        });
        zoomBox.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openImageZoomModal(imgSrc);
          }
        });
      }

      var paletteBackdrop = container.querySelector('#quiz-palette-backdrop');
      if (paletteBackdrop) {
        paletteBackdrop.addEventListener('click', function () {
          mobilePaletteOpen = false;
          renderPlayer();
        });
      }

      var paletteClose = container.querySelector('#quiz-palette-close');
      if (paletteClose) {
        paletteClose.addEventListener('click', function () {
          mobilePaletteOpen = false;
          renderPlayer();
        });
      }

      var prefInstant = container.querySelector('#pref-instant-check');
      if (prefInstant) {
        prefInstant.addEventListener('change', function (e) {
          instantCheck = e.target.checked;
          setPref(INSTANT_CHECK_KEY, instantCheck ? '1' : '0');
          renderPlayer();
        });
      }

      var prefAutoAdv = container.querySelector('#pref-auto-advance');
      if (prefAutoAdv) {
        prefAutoAdv.addEventListener('change', function (e) {
          autoAdvance = e.target.checked;
          setPref(AUTO_ADVANCE_KEY, autoAdvance ? '1' : '0');
        });
      }

      container.querySelectorAll('[data-nav-filter]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          navFilter = btn.getAttribute('data-nav-filter');
          renderPlayer();
        });
      });

      container.querySelectorAll('[data-jump-idx]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          clearAutoAdvance();
          isPaused = false;
          mobilePaletteOpen = false;
          currentIndex = Number(btn.getAttribute('data-jump-idx'));
          saveProgress();
          renderPlayer();
        });
      });

      var jumpUnansBtn = container.querySelector('#nav-next-unans-btn');
      if (jumpUnansBtn) {
        jumpUnansBtn.addEventListener('click', function () {
          var nextU = findNextIndexByPredicate(function (item) { return !isAnswered(item); });
          if (nextU !== -1) {
            clearAutoAdvance();
            isPaused = false;
            mobilePaletteOpen = false;
            currentIndex = nextU;
            saveProgress();
            renderPlayer();
          }
        });
      }

      // Mobile sticky thumb-zone bar
      var mobPrev = container.querySelector('#mob-prev-btn');
      if (mobPrev) {
        mobPrev.addEventListener('click', function () {
          if (currentIndex > 0) {
            clearAutoAdvance();
            currentIndex -= 1;
            saveProgress();
            renderPlayer();
          }
        });
      }
      var mobFlag = container.querySelector('#mob-flag-btn');
      if (mobFlag) {
        mobFlag.addEventListener('click', function () {
          if (isPaused) return;
          flaggedMap[q.id] = !flaggedMap[q.id];
          saveProgress();
          renderPlayer();
        });
      }
      var mobCheck = container.querySelector('#mob-check-btn');
      if (mobCheck) {
        mobCheck.addEventListener('click', function () {
          checkQuestionNow(q);
          renderPlayer();
        });
      }
      var mobNext = container.querySelector('#mob-next-btn');
      if (mobNext) {
        mobNext.addEventListener('click', function () {
          if (currentIndex < questions.length - 1) {
            clearAutoAdvance();
            currentIndex += 1;
            saveProgress();
            renderPlayer();
          }
        });
      }
      var mobFinish = container.querySelector('#mob-finish-btn');
      if (mobFinish) mobFinish.addEventListener('click', requestSubmit);

      var mobNav = container.querySelector('#mob-nav-btn');
      if (mobNav) {
        mobNav.addEventListener('click', function () {
          mobilePaletteOpen = !mobilePaletteOpen;
          renderPlayer();
        });
      }

      // Touch swipe navigation on mobile/tablet question card
      var stageEl = container.querySelector('.quiz-stage-card');
      if (stageEl && !isPaused) {
        var touchStartX = 0;
        var touchStartY = 0;
        var touchStartTime = 0;
        var touchIgnored = false;
        stageEl.addEventListener('touchstart', function (e) {
          if (!e.touches || e.touches.length !== 1) {
            touchIgnored = true;
            return;
          }
          var targetEl = e.target;
          if (targetEl && targetEl.closest && targetEl.closest('pre, code, table')) {
            touchIgnored = true;
            return;
          }
          touchIgnored = false;
          touchStartX = e.touches[0].clientX;
          touchStartY = e.touches[0].clientY;
          touchStartTime = Date.now();
        }, { passive: true });
        stageEl.addEventListener('touchend', function (e) {
          if (touchIgnored || !e.changedTouches || e.changedTouches.length !== 1) return;
          var dt = Date.now() - touchStartTime;
          if (dt > 600) return;
          var dx = e.changedTouches[0].clientX - touchStartX;
          var dy = e.changedTouches[0].clientY - touchStartY;
          if (Math.abs(dx) >= 68 && Math.abs(dx) > Math.abs(dy) * 1.8) {
            if (dx < 0 && currentIndex < questions.length - 1) {
              clearAutoAdvance();
              currentIndex += 1;
              saveProgress();
              renderPlayer();
            } else if (dx > 0 && currentIndex > 0) {
              clearAutoAdvance();
              currentIndex -= 1;
              saveProgress();
              renderPlayer();
            }
          }
        }, { passive: true });
      }

      // Keep active question pill visible inside the question navigator scroll area
      var navGridEl = container.querySelector('#quiz-nav-aside .q-nav-grid');
      var activeNavBtn = navGridEl ? navGridEl.querySelector('.q-nav-item.current') : null;
      if (activeNavBtn && navGridEl) {
        var itemTop = activeNavBtn.offsetTop - navGridEl.offsetTop;
        var itemBottom = itemTop + activeNavBtn.offsetHeight;
        if (itemTop < navGridEl.scrollTop) {
          navGridEl.scrollTop = Math.max(0, itemTop - 6);
        } else if (itemBottom > navGridEl.scrollTop + navGridEl.clientHeight) {
          navGridEl.scrollTop = itemBottom - navGridEl.clientHeight + 6;
        }
      }

      if (lastRenderedIndex !== currentIndex) {
        lastRenderedIndex = currentIndex;
        if (global.scrollY > 36) {
          global.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }

      container.querySelector('#player-exit-btn').addEventListener('click', function () {
        if (answeredCount() === 0 && elapsedSeconds < 10) {
          clearProgress();
          global.location.hash = '#/home';
          return;
        }
        QF.ui.confirm({
          title: 'Thoát khỏi bài làm?',
          message: 'Tiến trình hiện tại sẽ bị hủy nếu bạn xác nhận thoát.',
          confirmText: 'Thoát bài làm',
          danger: true
        }).then(function (ok) {
          if (ok) {
            clearProgress();
            global.location.hash = '#/home';
          }
        });
      });
    }

    var timerId = global.setInterval(function () {
      if (isPaused || submitted) return;
      elapsedSeconds += 1;
      if (hasCountdown) {
        remainingSeconds = Math.max(0, remainingSeconds - 1);
      }
      if (elapsedSeconds % 5 === 0) {
        saveProgress();
      }
      var timerTextEl = container.querySelector('#player-timer-text');
      var timerPillEl = container.querySelector('#player-timer-pill');
      if (timerTextEl) {
        timerTextEl.textContent = U.formatDuration(hasCountdown ? remainingSeconds : elapsedSeconds);
      }
      if (timerPillEl && hasCountdown && remainingSeconds <= 60) {
        timerPillEl.classList.add('danger');
      }
      if (hasCountdown && remainingSeconds <= 0) {
        submitQuiz(true);
      }
    }, 1000);

    function onKeyDown(e) {
      if (submitted) return;
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      var modalRoot = document.getElementById('modal-root');
      if (modalRoot && !modalRoot.classList.contains('hidden')) return;

      if (e.key === 'p' || e.key === 'P') {
        clearAutoAdvance();
        isPaused = !isPaused;
        renderPlayer();
        return;
      }

      if (isPaused) return;
      var q = questions[currentIndex];
      if (!q) return;

      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        clearAutoAdvance();
        currentIndex -= 1;
        saveProgress();
        renderPlayer();
      } else if (e.key === 'ArrowRight' && currentIndex < questions.length - 1) {
        clearAutoAdvance();
        currentIndex += 1;
        saveProgress();
        renderPlayer();
      } else if (e.key === 'f' || e.key === 'F') {
        flaggedMap[q.id] = !flaggedMap[q.id];
        saveProgress();
        renderPlayer();
      } else if (e.key === 'u' || e.key === 'U') {
        var nextU = findNextIndexByPredicate(function (item) { return !isAnswered(item); });
        if (nextU !== -1) {
          clearAutoAdvance();
          currentIndex = nextU;
          saveProgress();
          renderPlayer();
        }
      } else if (e.key === 'Enter') {
        if (mode === 'practice' && !checkedMap[q.id] && isAnswered(q)) {
          e.preventDefault();
          checkQuestionNow(q);
          renderPlayer();
        } else if (currentIndex < questions.length - 1) {
          e.preventDefault();
          clearAutoAdvance();
          currentIndex += 1;
          saveProgress();
          renderPlayer();
        }
      } else if (/^[1-6]$/.test(e.key) && !checkedMap[q.id]) {
        var optIdx = Number(e.key) - 1;
        if (optIdx < (q.options || []).length) {
          selectOption(q, optIdx);
        }
      }
    }

    global.addEventListener('keydown', onKeyDown);

    function cleanupTimersAndListeners() {
      clearAutoAdvance();
      global.clearInterval(timerId);
      global.removeEventListener('keydown', onKeyDown);
      if (QF.app && typeof QF.app.setQuizFocusMode === 'function') {
        QF.app.setQuizFocusMode(false);
      }
    }

    if (QF.app && typeof QF.app.setRouteCleanup === 'function') {
      QF.app.setRouteCleanup(cleanupTimersAndListeners);
    }
    if (QF.app && typeof QF.app.setQuizFocusMode === 'function') {
      QF.app.setQuizFocusMode(true);
    }

    renderPlayer();
  }

  /* ------------------------------------------------------------------------
     Result & Review View
     ------------------------------------------------------------------------ */
  function renderResultView(container, attemptId) {
    var user = QF.auth.getCurrentUser();
    var attempt = S.getAttemptById(attemptId);
    if (!attempt) {
      container.innerHTML =
        '<div class="container"><div class="empty-state"><h3>Không tìm thấy kết quả bài làm</h3><a href="#/home" class="btn btn-primary">Về trang chủ</a></div></div>';
      return;
    }

    if (!user || (attempt.userId !== user.id && user.role !== 'developer')) {
      container.innerHTML =
        '<div class="container"><div class="empty-state"><h3>Bạn không có quyền xem kết quả bài làm này</h3><p class="text-secondary">Kết quả bài làm thuộc quyền riêng tư của từng tài khoản.</p><a href="#/home" class="btn btn-primary">Về danh sách bài ôn tập</a></div></div>';
      return;
    }

    var filterTab = 'all';
    var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
    var radius = 56;
    var circumference = 2 * Math.PI * radius;
    var offset = circumference - (attempt.scorePercent / 100) * circumference;
    var ringColor = attempt.passed ? 'var(--success)' : 'var(--danger)';
    var point10 = ((attempt.scorePercent / 100) * 10).toFixed(1);
    var retryWrongCount = attempt.wrongCount + attempt.unansweredCount;
    var sourceQuiz = S.getQuizById(attempt.quizId);

    function renderReviewList() {
      var listEl = container.querySelector('#result-review-list');
      var items = (attempt.details || []).map(function (d, idx) {
        return Object.assign({ index: idx }, d);
      }).filter(function (d) {
        if (filterTab === 'wrong') return !d.isCorrect;
        if (filterTab === 'correct') return d.isCorrect;
        return true;
      });

      if (!items.length) {
        listEl.innerHTML = '<div class="card text-center text-secondary">Không có câu hỏi nào trong mục này.</div>';
        return;
      }

      listEl.innerHTML = items.map(function (d) {
        var optsHtml = (d.options || []).map(function (optText, oIdx) {
          var isChosen = (d.selectedIndices || []).indexOf(oIdx) !== -1;
          var isCorr = (d.correctIndices || []).indexOf(oIdx) !== -1;
          var cls = 'option-btn';
          if (isCorr) cls += ' correct';
          else if (isChosen && !isCorr) cls += ' wrong';

          return (
            '<div class="' + cls + '" style="cursor:default;">' +
            '  <span class="option-letter">' + (LETTERS[oIdx] || (oIdx + 1)) + '</span>' +
            '  <div class="review-opt-content">' +
            '    <div style="flex:1; min-width:180px;">' + U.formatRichText(optText) + '</div>' +
            '    <div style="display:flex; gap:6px; flex-wrap:wrap;">' +
                   (isCorr ? '<span class="badge badge-success">Đáp án đúng</span>' : '') +
                   (isChosen && !isCorr ? '<span class="badge badge-danger">Bạn đã chọn</span>' : '') +
                   (isChosen && isCorr ? '<span class="badge badge-primary">Bạn chọn đúng</span>' : '') +
            '    </div>' +
            '  </div>' +
            '</div>'
          );
        }).join('');

        var imgSrc = U.sanitizeImageUrl(d.imageUrl);
        return (
          '<article class="card" style="margin-bottom:14px;">' +
          '  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:10px; flex-wrap:wrap;">' +
          '    <span class="badge badge-neutral">Câu ' + (d.index + 1) + '</span>' +
          '    <span class="badge ' + (d.isCorrect ? 'badge-success' : (d.selectedIndices.length === 0 ? 'badge-warning' : 'badge-danger')) + '">' +
                 (d.isCorrect ? 'Trả lời đúng' : (d.selectedIndices.length === 0 ? 'Bỏ trống' : 'Trả lời sai')) +
          '    </span>' +
          '  </div>' +
          '  <div class="question-prompt-text" style="font-size:1.02rem;">' + U.formatRichText(d.text) + '</div>' +
             (imgSrc ? '<div class="question-image-box zoomable" data-zoom-src="' + U.escapeHtml(imgSrc) + '" role="button" tabindex="0" title="Bấm để phóng to hình ảnh"><img src="' + U.escapeHtml(imgSrc) + '" alt="Minh họa"><span class="zoom-hint">' + U.icons.maximize + ' Phóng to</span></div>' : '') +
          '  <div class="options-stack">' + optsHtml + '</div>' +
             (d.explanation
               ? '<div class="explanation-box"><strong>Giải thích:</strong> ' + U.formatRichText(d.explanation) + '</div>'
               : '') +
          '</article>'
        );
      }).join('');

      listEl.querySelectorAll('.question-image-box.zoomable').forEach(function (box) {
        var src = box.getAttribute('data-zoom-src');
        box.addEventListener('click', function () {
          openImageZoomModal(src);
        });
        box.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openImageZoomModal(src);
          }
        });
      });
    }

    container.innerHTML =
      '<div class="container">' +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Kết quả bài ôn tập</h1>' +
      '      <p class="page-subtitle">' + U.escapeHtml(attempt.quizTitle) + ' • ' + U.formatDate(attempt.completedAt) + '</p>' +
      '    </div>' +
      '    <a href="#/home" class="btn btn-secondary">' + U.icons.arrowLeft + ' Về danh sách bài</a>' +
      '  </div>' +
      '  <section class="card" style="margin-bottom:24px;">' +
      '    <div class="result-hero">' +
      '      <div class="score-ring-wrap">' +
      '        <svg width="144" height="144" viewBox="0 0 144 144">' +
      '          <circle cx="72" cy="72" r="' + radius + '" fill="none" stroke="var(--bg-surface-subtle)" stroke-width="12"></circle>' +
      '          <circle cx="72" cy="72" r="' + radius + '" fill="none" stroke="' + ringColor + '" stroke-width="12" stroke-linecap="round" ' +
                   'stroke-dasharray="' + circumference.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '" transform="rotate(-90 72 72)"></circle>' +
      '        </svg>' +
      '        <div class="score-ring-label">' +
      '          <span class="score-ring-pct" style="color:' + ringColor + ';">' + attempt.scorePercent + '%</span>' +
      '          <span class="text-muted" style="font-size:0.8rem;">' + point10 + ' / 10 đ</span>' +
      '        </div>' +
      '      </div>' +
      '      <div style="flex:1; min-width:250px;">' +
      '        <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px; flex-wrap:wrap;">' +
      '          <span class="badge ' + (attempt.passed ? 'badge-success' : 'badge-danger') + '" style="font-size:0.85rem; padding:5px 12px;">' +
                   (attempt.passed ? 'ĐẠT YÊU CẦU' : 'CHƯA ĐẠT — CẦN ÔN THÊM') +
      '          </span>' +
      '          <span class="badge badge-neutral">' + (attempt.mode === 'exam' ? 'Thi thử' : 'Ôn tập') + '</span>' +
      '        </div>' +
      '        <div class="result-kpi-grid">' +
      '          <div class="stat-card" style="padding:12px;"><span class="stat-label">Đúng</span><span class="stat-value text-success" style="font-size:1.35rem;">' + attempt.correctCount + '</span></div>' +
      '          <div class="stat-card" style="padding:12px;"><span class="stat-label">Sai</span><span class="stat-value text-danger" style="font-size:1.35rem;">' + attempt.wrongCount + '</span></div>' +
      '          <div class="stat-card" style="padding:12px;"><span class="stat-label">Bỏ trống</span><span class="stat-value" style="font-size:1.35rem;">' + attempt.unansweredCount + '</span></div>' +
      '          <div class="stat-card" style="padding:12px;"><span class="stat-label">Thời gian</span><span class="stat-value" style="font-size:1.35rem;">' + U.formatDuration(attempt.timeSpentSeconds) + '</span></div>' +
      '        </div>' +
      '        <div class="result-actions-row">' +
                 (sourceQuiz
                   ? '<button type="button" id="res-retake-btn" class="btn btn-primary">' + U.icons.refresh + ' Làm lại bài này</button>'
                   : '') +
                 (sourceQuiz && retryWrongCount > 0
                   ? '<a href="#/quiz/' + encodeURIComponent(attempt.quizId) + '?mode=practice&retry=' + encodeURIComponent(attempt.id) + '" class="btn btn-dev">Ôn lại ' + retryWrongCount + ' câu chưa đúng</a>'
                   : '') +
      '          <a href="#/history" class="btn btn-secondary">Xem lịch sử làm bài</a>' +
      '        </div>' +
      '      </div>' +
      '    </div>' +
      '  </section>' +
      '  <section>' +
      '    <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:14px;">' +
      '      <h3 style="margin:0;">Chi tiết đáp án & giải thích</h3>' +
      '      <div class="tabs-bar" style="margin:0;">' +
      '        <button type="button" class="tab-btn active" data-rev-tab="all">Tất cả (' + attempt.totalQuestions + ')</button>' +
      '        <button type="button" class="tab-btn" data-rev-tab="wrong">Chưa đúng (' + retryWrongCount + ')</button>' +
      '        <button type="button" class="tab-btn" data-rev-tab="correct">Câu đúng (' + attempt.correctCount + ')</button>' +
      '      </div>' +
      '    </div>' +
      '    <div id="result-review-list"></div>' +
      '  </section>' +
      '</div>';

    var retakeBtn = container.querySelector('#res-retake-btn');
    if (retakeBtn && sourceQuiz) {
      retakeBtn.addEventListener('click', function () {
        openStartQuizModal(sourceQuiz);
      });
    }

    container.querySelectorAll('[data-rev-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        filterTab = btn.getAttribute('data-rev-tab');
        container.querySelectorAll('[data-rev-tab]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        renderReviewList();
      });
    });

    renderReviewList();
  }

  /* ------------------------------------------------------------------------
     History View
     ------------------------------------------------------------------------ */
  function renderHistoryView(container) {
    var user = QF.auth.getCurrentUser();
    if (!user) {
      container.innerHTML =
        '<div class="container"><div class="empty-state"><h3>Đăng nhập để xem lịch sử làm bài</h3><p class="text-secondary">Mỗi lần bạn nộp bài, kết quả sẽ được lưu lại để theo dõi tiến bộ.</p><a href="#/login" class="btn btn-primary">Đăng nhập ngay</a></div></div>';
      return;
    }

    var attempts = S.getAttempts({ userId: user.id });

    container.innerHTML =
      '<div class="container">' +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Lịch sử làm bài</h1>' +
      '      <p class="page-subtitle">Theo dõi điểm số và xem lại chi tiết đáp án các bài bạn đã làm</p>' +
      '    </div>' +
      '    <a href="#/home" class="btn btn-primary">Làm thêm bài ôn tập</a>' +
      '  </div>' +
         (attempts.length === 0
           ? '<div class="empty-state"><div class="empty-state-icon">' + U.icons.clock + '</div><h3>Bạn chưa hoàn thành bài ôn tập nào</h3><p class="text-secondary">Hãy chọn một bài ở trang chủ để bắt đầu nhé.</p><a href="#/home" class="btn btn-primary">Xem danh sách bài</a></div>'
           : '<div class="table-wrap"><table class="data-table"><thead><tr>' +
             '<th>Bài ôn tập</th><th>Chế độ</th><th>Điểm số</th><th>Số câu đúng</th><th>Thời gian</th><th>Hoàn thành</th><th>Thao tác</th>' +
             '</tr></thead><tbody>' +
             attempts.map(function (a) {
               return (
                 '<tr>' +
                 '  <td><strong>' + U.escapeHtml(a.quizTitle) + '</strong><div class="text-muted" style="font-size:0.78rem;">' + U.escapeHtml(a.quizCategory || '') + '</div></td>' +
                 '  <td><span class="badge ' + (a.mode === 'exam' ? 'badge-warning' : 'badge-primary') + '">' + (a.mode === 'exam' ? 'Thi thử' : 'Ôn tập') + '</span></td>' +
                 '  <td><span class="badge ' + (a.passed ? 'badge-success' : 'badge-danger') + '">' + a.scorePercent + '%</span></td>' +
                 '  <td>' + a.correctCount + '/' + a.totalQuestions + '</td>' +
                 '  <td>' + U.formatDuration(a.timeSpentSeconds) + '</td>' +
                 '  <td class="text-muted">' + U.formatDate(a.completedAt) + '</td>' +
                 '  <td><div style="display:flex; gap:6px;"><a href="#/result/' + encodeURIComponent(a.id) + '" class="btn btn-secondary btn-sm">Xem chi tiết</a></div></td>' +
                 '</tr>'
               );
             }).join('') +
             '</tbody></table></div>') +
      '</div>';
  }

  /* ------------------------------------------------------------------------
     Bookmarks View
     ------------------------------------------------------------------------ */
  function renderBookmarksView(container) {
    var user = QF.auth.getCurrentUser();
    if (!user) {
      container.innerHTML =
        '<div class="container"><div class="empty-state"><h3>Đăng nhập để xem bài đã lưu</h3><a href="#/login" class="btn btn-primary">Đăng nhập ngay</a></div></div>';
      return;
    }

    var bookmarks = S.getBookmarks(user.id);
    var bestScores = getBestScoreMap(user.id);
    var savedQuizzes = S.getQuizzes({ includeDrafts: false }).filter(function (q) {
      return bookmarks.indexOf(q.id) !== -1;
    });

    container.innerHTML =
      '<div class="container">' +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Bài ôn tập đã lưu</h1>' +
      '      <p class="page-subtitle">Truy cập nhanh các đề bạn đánh dấu để ôn lại</p>' +
      '    </div>' +
      '    <a href="#/home" class="btn btn-secondary">Khám phá thêm</a>' +
      '  </div>' +
         (savedQuizzes.length === 0
           ? '<div class="empty-state"><div class="empty-state-icon">' + U.icons.bookmark + '</div><h3>Chưa có bài ôn tập nào được lưu</h3><p class="text-secondary">Nhấn biểu tượng dấu trang trên thẻ bài ôn tập để lưu vào đây.</p><a href="#/home" class="btn btn-primary">Về trang chủ</a></div>'
           : '<div class="quiz-grid">' + savedQuizzes.map(function (q) {
               return renderQuizCardHtml(q, { bookmarks: bookmarks, bestScores: bestScores });
             }).join('') + '</div>') +
      '</div>';

    container.querySelectorAll('.start-quiz-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openStartQuizModal(S.getQuizById(btn.getAttribute('data-quiz-id')));
      });
    });

    container.querySelectorAll('.bookmark-toggle-btn').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        await S.toggleBookmark(user.id, btn.getAttribute('data-quiz-id'));
        renderBookmarksView(container);
      });
    });
  }

  /* ------------------------------------------------------------------------
     Guide / About View
     ------------------------------------------------------------------------ */
  function renderGuideView(container) {
    var modeText = S.getMode() === 'server'
      ? 'Đang kết nối Server Node.js (đồng bộ qua data/db.json trên mọi trình duyệt).'
      : 'Đang chạy chế độ Local (lưu trên trình duyệt & đồng bộ tức thì giữa các tab cùng máy).';

    container.innerHTML =
      '<div class="container">' +
      '  <div class="page-header">' +
      '    <div>' +
      '      <h1 class="page-title">Hướng dẫn sử dụng QuizFlow</h1>' +
      '      <p class="page-subtitle">Quy trình làm việc giữa tài khoản Developer và Tài khoản Thường</p>' +
      '    </div>' +
      '    <a href="#/home" class="btn btn-primary">Về trang ôn tập</a>' +
      '  </div>' +
      '  <div class="two-col-grid">' +
      '    <div class="card">' +
      '      <span class="badge badge-success" style="margin-bottom:10px;">Dành cho Tài khoản Thường (Học viên)</span>' +
      '      <h3>Đơn giản — Đăng nhập là thấy và làm ngay</h3>' +
      '      <ul style="padding-left:18px; color:var(--text-secondary); line-height:1.8;">' +
      '        <li>Tạo tài khoản Học viên miễn phí ở trang Đăng ký (mật khẩu tối thiểu 8 ký tự gồm chữ và số).</li>' +
      '        <li>Mỗi khi Developer nhấn <strong>Đăng bài công khai</strong>, bài mới xuất hiện ngay đầu danh sách với nhãn <strong>MỚI</strong> và thông báo ở biểu tượng chuông.</li>' +
      '        <li>Chọn <strong>Chế độ Ôn tập</strong> để kiểm tra đáp án & đọc giải thích ngay từng câu, hoặc <strong>Chế độ Thi thử</strong> để đếm ngược thời gian.</li>' +
      '        <li>Sau khi nộp bài, có thể bấm <strong>Ôn lại câu chưa đúng</strong> để tập trung sửa các câu sai.</li>' +
      '      </ul>' +
      '    </div>' +
      '    <div class="card">' +
      '      <span class="badge badge-dev" style="margin-bottom:10px;">Dành cho Tài khoản Developer</span>' +
      '      <h3>Soạn đề, nhập nhanh & theo dõi thống kê</h3>' +
      '      <ul style="padding-left:18px; color:var(--text-secondary); line-height:1.8;">' +
      '        <li>Tài khoản Developer được phân quyền quản trị bài ôn tập và thống kê học viên.</li>' +
      '        <li>Tạo đề với 3 dạng câu hỏi: 1 đáp án đúng, Nhiều đáp án đúng, Đúng/Sai; hỗ trợ ảnh minh họa và giải thích chi tiết.</li>' +
      '        <li>Dùng <strong>Tải file Word (.docx) / PDF (.pdf)</strong> hoặc nhập văn bản/JSON để chuyển đề có sẵn thành bài trắc nghiệm nhanh chóng.</li>' +
      '        <li>Bật công tắc <strong>Đã đăng / Bản nháp</strong> ngay trên bảng quản lý để phát hành bài cho Học viên tức thì, hoặc bấm <strong>Xem như Học viên</strong> để kiểm tra giao diện thực tế.</li>' +
      '      </ul>' +
      '    </div>' +
      '  </div>' +
      '  <div class="card" style="margin-top:20px;">' +
      '    <h3 style="margin-bottom:8px;">Trạng thái đồng bộ dữ liệu hiện tại</h3>' +
      '    <p class="text-secondary" style="margin-bottom:0;">' + U.escapeHtml(modeText) + ' Để đồng bộ giữa nhiều trình duyệt hoặc thiết bị khác nhau qua mạng LAN, hãy chạy <code class="inline-code">start-server.bat</code> (hoặc <code class="inline-code">node server.js</code>).</p>' +
      '  </div>' +
      '</div>';
  }

  QF.userViews = {
    setHomeSearch: setHomeSearch,
    openStartQuizModal: openStartQuizModal,
    renderHomeView: renderHomeView,
    renderQuizPlayerView: renderQuizPlayerView,
    renderResultView: renderResultView,
    renderHistoryView: renderHistoryView,
    renderBookmarksView: renderBookmarksView,
    renderGuideView: renderGuideView
  };
})(window);
