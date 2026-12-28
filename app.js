(function () {
  'use strict';

  const STORAGE_KEY = 'dibba_birds_local_logs_v2';
  const PAGE_SIZE = 12;

  const state = {
    groupFilter: 'all',
    statusFilter: 'all',
    familyFilter: 'all',
    iucnFilter: 'all',
    audioOnly: false,
    searchQuery: '',
    visibleLimit: PAGE_SIZE,
    matrixFilter: 'all',
    activeBird: null,
    activeView: 'photo',
    playingAudioBtn: null,
    attachedPhotoData: ''
  };

  /* Shared lightweight inline audio player for card quick-play */
  const cardAudio = new Audio();
  cardAudio.preload = 'none';

  /* DOM References */
  const siteHeader = document.getElementById('siteHeader');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');
  const mobileNav = document.getElementById('mobileNav');
  const habitatTabs = document.getElementById('habitatTabs');
  const habitatImg = document.getElementById('habitatImg');
  const habitatTitle = document.getElementById('habitatTitle');
  const habitatDesc = document.getElementById('habitatDesc');
  const habitatRoles = document.getElementById('habitatRoles');

  const groupTabs = document.getElementById('groupTabs');
  const birdSearch = document.getElementById('birdSearch');
  const statusFilters = document.getElementById('statusFilters');
  const familyFilter = document.getElementById('familyFilter');
  const iucnFilter = document.getElementById('iucnFilter');
  const audioOnlyBtn = document.getElementById('audioOnlyBtn');
  const birdsGrid = document.getElementById('birdsGrid');
  const guideCount = document.getElementById('guideCount');
  const loadMoreWrap = document.getElementById('loadMoreWrap');
  const loadMoreBtn = document.getElementById('loadMoreBtn');

  const matrixFilters = document.getElementById('matrixFilters');
  const matrixBody = document.getElementById('matrixBody');

  const speciesModal = document.getElementById('speciesModal');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalImg = document.getElementById('modalImg');
  const viewPhotoBtn = document.getElementById('viewPhotoBtn');
  const viewPlateBtn = document.getElementById('viewPlateBtn');
  const modalAudioBox = document.getElementById('modalAudioBox');
  const copyCitationBtn = document.getElementById('copyCitationBtn');
  const printSheetBtn = document.getElementById('printSheetBtn');
  const modalPrevBtn = document.getElementById('modalPrevBtn');
  const modalNextBtn = document.getElementById('modalNextBtn');

  const downloadSchemaBtn = document.getElementById('downloadSchemaBtn');
  const speciesOptionsList = document.getElementById('speciesOptionsList');

  const observationForm = document.getElementById('observationForm');
  const obsDate = document.getElementById('obsDate');
  const obsPhoto = document.getElementById('obsPhoto');
  const filePickerName = document.getElementById('filePickerName');
  const photoPreviewWrap = document.getElementById('photoPreviewWrap');
  const photoPreviewImg = document.getElementById('photoPreviewImg');
  const formFeedback = document.getElementById('formFeedback');
  const logList = document.getElementById('logList');
  const exportLogsBtn = document.getElementById('exportLogsBtn');

  /* Utilities */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function statusBadgeClass(statusKey) {
    if (statusKey === 'resident') return 'badge-resident';
    if (statusKey === 'winter') return 'badge-winter';
    return 'badge-passage';
  }

  function shortStatusLabel(bird) {
    if (bird.statusKey === 'resident') return bird.residency.includes('متكاثر') ? 'مقيم متكاثر' : 'مقيم';
    if (bird.statusKey === 'winter') return 'زائر شتوي وعابر';
    return 'مهاجر عابر';
  }

  function iucnBadgeClass(level) {
    if (level === 'vu' || level === 'en') return 'iucn-vu';
    if (level === 'nt') return 'iucn-nt';
    return 'iucn-lc';
  }

  function renderIucnChip(bird) {
    if (!bird.iucnCode) return '';
    return `<span class="iucn-chip ${iucnBadgeClass(bird.iucnLevel)}" title="حالة الحفظ العالمية: ${escapeHtml(bird.iucnLabel)} (${escapeHtml(bird.iucnCode)})"><span class="iucn-circle">${escapeHtml(bird.iucnCode)}</span><span>${escapeHtml(bird.iucnLabel)}</span></span>`;
  }

  function csvCell(val) {
    return `"${String(val ?? '').replace(/\r?\n/g, ' ').replace(/"/g, '""')}"`;
  }

  function downloadFile(filename, content, mime) {
    const bom = mime.includes('csv') ? '\uFEFF' : '';
    const blob = new Blob([bom + content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function getActiveGroups() {
    const registry = (typeof SPECIES_GROUPS !== 'undefined' && Array.isArray(SPECIES_GROUPS))
      ? SPECIES_GROUPS
      : [];
    const counts = {};
    GUIDE_BIRDS.forEach((b) => {
      const gid = b.group || 'default';
      counts[gid] = (counts[gid] || 0) + 1;
    });
    const list = [];
    const seen = new Set();
    registry.forEach((g) => {
      if (counts[g.id]) {
        seen.add(g.id);
        list.push({ ...g, count: counts[g.id] });
      }
    });
    Object.keys(counts).forEach((gid) => {
      if (!seen.has(gid)) {
        list.push({ id: gid, label: gid, shortLabel: gid, count: counts[gid] });
      }
    });
    return list;
  }

  function renderGroupTabs() {
    if (!groupTabs) return;
    const groups = getActiveGroups();
    if (groups.length <= 1) {
      groupTabs.hidden = true;
      groupTabs.innerHTML = '';
      return;
    }
    groupTabs.hidden = false;
    groupTabs.innerHTML = [
      `<button type="button" class="group-tab-btn ${state.groupFilter === 'all' ? 'active' : ''}" data-group="all" role="tab" aria-selected="${state.groupFilter === 'all'}"><span>جميع المجموعات</span><span class="group-tab-count">${GUIDE_BIRDS.length}</span></button>`,
      ...groups.map((g) => `<button type="button" class="group-tab-btn ${state.groupFilter === g.id ? 'active' : ''}" data-group="${escapeHtml(g.id)}" role="tab" aria-selected="${state.groupFilter === g.id}"><span>${escapeHtml(g.shortLabel || g.label)}</span><span class="group-tab-count">${g.count}</span></button>`)
    ].join('');
  }

  function getGroupPool() {
    if (state.groupFilter === 'all') return GUIDE_BIRDS;
    return GUIDE_BIRDS.filter((b) => (b.group || 'default') === state.groupFilter);
  }

  function refreshFamilyOptions() {
    const pool = getGroupPool();
    const families = Array.from(new Set(pool.map((b) => b.family))).sort((x, y) => x.localeCompare(y, 'ar'));
    if (state.familyFilter !== 'all' && !families.includes(state.familyFilter)) {
      state.familyFilter = 'all';
    }
    familyFilter.innerHTML = `<option value="all">جميع الفصائل (${families.length})</option>` +
      families.map((fam) => `<option value="${escapeHtml(fam)}" ${state.familyFilter === fam ? 'selected' : ''}>${escapeHtml(fam)}</option>`).join('');
  }

  /* Populate Dynamic Stats & Dropdowns */
  function initMeta() {
    const platesCount = GUIDE_BIRDS.filter((b) => Boolean(b.plate)).length;
    const audioCount = GUIDE_BIRDS.filter((b) => Boolean(b.audio)).length;
    const threatCount = GUIDE_BIRDS.filter((b) => b.iucnLevel === 'nt' || b.iucnLevel === 'vu' || b.iucnLevel === 'en').length;

    const elSp = document.getElementById('statSpeciesCount');
    const elPl = document.getElementById('statPlatesCount');
    const elAu = document.getElementById('statAudioCount');
    const elTh = document.getElementById('statThreatCount');
    if (elSp) {
      const nums = GUIDE_BIRDS.map((b) => Number(b.number)).filter((n) => !Number.isNaN(n)).sort((x, y) => x - y);
      const isContiguous = nums.length > 1 && (nums[nums.length - 1] - nums[0] === nums.length - 1);
      elSp.textContent = isContiguous ? `${GUIDE_BIRDS.length} نوعاً (${nums[0]}–${nums[nums.length - 1]})` : `${GUIDE_BIRDS.length} نوعاً موثقاً`;
    }
    if (elPl) elPl.textContent = platesCount > 0 ? `${platesCount} لوحة متعددة الوضعيات` : 'قيد التحديث العلمي';
    if (elAu) elAu.textContent = audioCount >= 11 ? `${audioCount} تسجيلاً (MP3)` : `${audioCount} تسجيلات MP3`;
    if (elTh) elTh.textContent = `${threatCount} أنواع (NT / VU)`;

    const audioLabel = audioOnlyBtn.querySelector('span');
    if (audioLabel) audioLabel.textContent = `يضم صوتاً (${audioCount})`;

    const matrixAllBtn = document.getElementById('matrixAll');
    if (matrixAllBtn) matrixAllBtn.textContent = `الكل (${GUIDE_BIRDS.length})`;

    // Build dynamic group tabs (auto-hidden when only 1 active group exists)
    renderGroupTabs();
    refreshFamilyOptions();

    // Populate datalist in observation form
    if (speciesOptionsList) {
      if (speciesOptionsList) speciesOptionsList.innerHTML = GUIDE_BIRDS
        .map((b) => `<option value="${escapeHtml(b.nameAr)} (${escapeHtml(b.nameEn)})"></option>`)
        .join('');
    }
  }

  /* Header Scroll & Mobile Menu */
  window.addEventListener('scroll', () => {
    siteHeader.classList.toggle('scrolled', window.scrollY > 18);
  }, { passive: true });

  if (mobileMenuBtn && mobileNav) {
    mobileMenuBtn.addEventListener('click', () => {
      const isOpen = mobileNav.classList.toggle('open');
      mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
      mobileMenuBtn.setAttribute('aria-label', isOpen ? 'إغلاق القائمة' : 'فتح القائمة');
    });

    mobileNav.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileNav.classList.remove('open');
        mobileMenuBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* Scroll Reveal Observer */
  const revealEls = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    revealEls.forEach((el) => observer.observe(el));
  } else {
    revealEls.forEach((el) => el.classList.add('visible'));
  }

  /* Habitats Interactive Switcher */
  if (habitatTabs) {
    habitatTabs?.addEventListener('click', (e) => {
      const tab = e.target.closest('.habitat-tab');
      if (!tab) return;
      const data = HABITATS_DATA[tab.dataset.habitat];
      if (!data) return;

      habitatTabs.querySelectorAll('.habitat-tab').forEach((btn) => {
        const active = btn === tab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });

      habitatImg.src = data.image;
      habitatImg.alt = data.alt;
      habitatTitle.textContent = data.title;
      habitatDesc.textContent = data.desc;
      habitatRoles.innerHTML = data.roles
        .map((role) => `<span class="role-chip">${escapeHtml(role)}</span>`)
        .join('');
    });
  }

  /* Quick Card Audio Playback */
  function stopCardAudio() {
    cardAudio.pause();
    if (state.playingAudioBtn) {
      state.playingAudioBtn.classList.remove('playing');
      state.playingAudioBtn.setAttribute('aria-label', 'تشغيل صوت الطائر');
      state.playingAudioBtn = null;
    }
  }

  cardAudio.addEventListener('ended', stopCardAudio);

  /* Filtering & Rendering Birds Grid */
  function getFilteredBirds() {
    const q = state.searchQuery.trim().toLowerCase();
    return GUIDE_BIRDS.filter((bird) => {
      const matchGroup = state.groupFilter === 'all' || (bird.group || 'default') === state.groupFilter;
      const matchStatus = state.statusFilter === 'all' || bird.statusKey === state.statusFilter;
      const matchFamily = state.familyFilter === 'all' || bird.family === state.familyFilter;
      const matchIucn = state.iucnFilter === 'all' || bird.iucnLevel === state.iucnFilter;
      const matchAudio = !state.audioOnly || Boolean(bird.audio);
      const matchQuery = !q ||
        bird.nameAr.toLowerCase().includes(q) ||
        (bird.altNames || '').toLowerCase().includes(q) ||
        bird.nameEn.toLowerCase().includes(q) ||
        bird.scientific.toLowerCase().includes(q) ||
        bird.family.toLowerCase().includes(q) ||
        String(bird.number) === q;
      return matchGroup && matchStatus && matchFamily && matchIucn && matchAudio && matchQuery;
    });
  }

  function hasActiveFilter() {
    return state.groupFilter !== 'all' ||
      state.searchQuery.trim() !== '' ||
      state.statusFilter !== 'all' ||
      state.familyFilter !== 'all' ||
      state.iucnFilter !== 'all' ||
      state.audioOnly;
  }

  function renderBirds() {
    const filtered = getFilteredBirds();
    const showingAll = hasActiveFilter() || state.visibleLimit >= filtered.length;
    const list = showingAll ? filtered : filtered.slice(0, state.visibleLimit);

    guideCount.textContent = `المعروض: ${list.length} من ${filtered.length} نوعاً`;

    if (!filtered.length) {
      birdsGrid.innerHTML = `
        <div class="empty-state">
          <p>لا توجد أنواع مطابقة لمعايير البحث والتصفية الحالية.</p>
          <button type="button" class="btn btn-outline btn-sm" id="clearFiltersBtn" style="margin-top: 0.85rem;">إعادة ضبط المرشحات</button>
        </div>
      `;
      loadMoreWrap.style.display = 'none';
      const clearBtn = document.getElementById('clearFiltersBtn');
      if (clearBtn) {
        clearBtn.addEventListener('click', resetAllFilters);
      }
      return;
    }

    birdsGrid.innerHTML = list.map((bird, idx) => `
      <article class="bird-card bird-card-compact" data-bird-id="${escapeHtml(bird.id)}" id="birdCard-${escapeHtml(bird.id)}">
        <div class="bird-plate">
          <span class="plate-index">#${bird.number}</span>
          ${bird.audio ? `
            <button type="button" class="card-audio-btn" data-audio-src="${escapeHtml(bird.audio)}" title="استمع لصوت ${escapeHtml(bird.nameAr)}" aria-label="تشغيل صوت ${escapeHtml(bird.nameAr)}">
              <svg class="icon-play" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              <svg class="icon-pause" viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
              <span>صوت</span>
            </button>
          ` : ''}
          <button type="button" class="card-fullscreen-btn" data-fullscreen-id="${escapeHtml(bird.id)}" title="عرض صورة ${escapeHtml(bird.nameAr)} بملء الشاشة" aria-label="عرض صورة ${escapeHtml(bird.nameAr)} بملء الشاشة">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
            </svg>
          </button>
          <button type="button" class="bird-plate-trigger" data-open-id="${escapeHtml(bird.id)}" aria-label="عرض بطاقة ${escapeHtml(bird.nameAr)}">
            <img src="${escapeHtml(bird.photo)}" alt="${escapeHtml(bird.nameAr)} (${escapeHtml(bird.scientific)})" ${idx >= 6 ? 'loading="lazy"' : ''}>
          </button>
        </div>
        <div class="bird-card-body">
          <div class="bird-badges">
            <span class="badge ${statusBadgeClass(bird.statusKey)}">${escapeHtml(shortStatusLabel(bird))}</span>
            ${renderIucnChip(bird)}
          </div>
          <h3 class="bird-card-title">
            <button type="button" class="card-title-btn" data-open-id="${escapeHtml(bird.id)}">${escapeHtml(bird.nameAr)}</button>
          </h3>
          <div class="bird-card-names">
            <span>${escapeHtml(bird.nameEn)}</span>
            <span aria-hidden="true">·</span>
            <span class="latin-name">${escapeHtml(bird.scientific)}</span>
          </div>
          <div class="bird-card-foot">
            <span>${escapeHtml(bird.family)}${bird.length ? ` · ${escapeHtml(bird.length)}` : ''}</span>
            <button type="button" class="bird-card-action" data-open-id="${escapeHtml(bird.id)}">
              <span>التفاصيل</span>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>
              </svg>
            </button>
          </div>
        </div>
      </article>
    `).join('');

    if (showingAll) {
      loadMoreWrap.style.display = 'none';
    } else {
      const remaining = filtered.length - list.length;
      loadMoreWrap.style.display = 'flex';
      loadMoreBtn.textContent = `عرض باقي الأنواع (${remaining} نوعاً)`;
    }
  }

  function resetAllFilters() {
    state.groupFilter = 'all';
    state.searchQuery = '';
    state.statusFilter = 'all';
    renderGroupTabs();
    refreshFamilyOptions();
    state.familyFilter = 'all';
    state.iucnFilter = 'all';
    state.audioOnly = false;
    state.visibleLimit = PAGE_SIZE;
    birdSearch.value = '';
    familyFilter.value = 'all';
    iucnFilter.value = 'all';
    audioOnlyBtn.classList.remove('active');
    audioOnlyBtn.setAttribute('aria-pressed', 'false');
    statusFilters.querySelectorAll('.filter-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.status === 'all');
    });
    renderBirds();
  }

  if (groupTabs) {
    groupTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.group-tab-btn');
      if (!btn) return;
      state.groupFilter = btn.dataset.group;
      state.visibleLimit = PAGE_SIZE;
      renderGroupTabs();
      refreshFamilyOptions();
      renderBirds();
      renderMatrix();
    });
  }

  birdSearch.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderBirds();
  });

  statusFilters.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    state.statusFilter = pill.dataset.status;
    statusFilters.querySelectorAll('.filter-pill').forEach((b) => {
      b.classList.toggle('active', b === pill);
    });
    renderBirds();
  });

  familyFilter.addEventListener('change', (e) => {
    state.familyFilter = e.target.value;
    renderBirds();
  });

  iucnFilter.addEventListener('change', (e) => {
    state.iucnFilter = e.target.value;
    renderBirds();
  });

  audioOnlyBtn.addEventListener('click', () => {
    state.audioOnly = !state.audioOnly;
    audioOnlyBtn.classList.toggle('active', state.audioOnly);
    audioOnlyBtn.setAttribute('aria-pressed', String(state.audioOnly));
    renderBirds();
  });

  loadMoreBtn.addEventListener('click', () => {
    state.visibleLimit = GUIDE_BIRDS.length;
    renderBirds();
  });

  birdsGrid.addEventListener('click', (e) => {
    const audioBtn = e.target.closest('.card-audio-btn');
    if (audioBtn) {
      e.stopPropagation();
      const src = audioBtn.dataset.audioSrc;
      if (state.playingAudioBtn === audioBtn && !cardAudio.paused) {
        stopCardAudio();
        return;
      }
      stopCardAudio();
      cardAudio.src = src;
      state.playingAudioBtn = audioBtn;
      audioBtn.classList.add('playing');
      audioBtn.setAttribute('aria-label', 'إيقاف صوت الطائر');
      cardAudio.play().catch(() => stopCardAudio());
      return;
    }

    const fsBtn = e.target.closest('.card-fullscreen-btn');
    if (fsBtn) {
      e.stopPropagation();
      const bird = GUIDE_BIRDS.find((b) => b.id === fsBtn.dataset.fullscreenId);
      if (bird) openLightbox(bird, 'photo');
      return;
    }

    const trigger = e.target.closest('[data-open-id]');
    if (!trigger) return;
    const bird = GUIDE_BIRDS.find((b) => b.id === trigger.dataset.openId);
    if (bird) openSpeciesModal(bird);
  });

  /* Species Sheet Modal */
  function setModalMediaView(view) {
    if (!state.activeBird) return;
    if (view === 'plate' && !state.activeBird.plate) view = 'photo';
    state.activeView = view;
    if (view === 'plate') {
      modalImg.src = state.activeBird.plate;
      modalImg.alt = `لوحة التعرف العلمية لطائر ${state.activeBird.nameAr}`;
      modalImg.classList.add('is-plate');
    } else {
      modalImg.src = state.activeBird.photo;
      modalImg.alt = `صورة واقعية لطائر ${state.activeBird.nameAr}`;
      modalImg.classList.remove('is-plate');
    }
    viewPhotoBtn.classList.toggle('active', view === 'photo');
    viewPlateBtn.classList.toggle('active', view === 'plate');
  }

  viewPhotoBtn.addEventListener('click', () => setModalMediaView('photo'));
  viewPlateBtn.addEventListener('click', () => setModalMediaView('plate'));

  function openSpeciesModal(bird) {
    stopCardAudio();
    state.activeBird = bird;

    const spLink = document.getElementById('openSpeciesPageLink');
    if (spLink) spLink.href = `species.html?id=${encodeURIComponent(bird.id)}`;

    // Toggle plate button visibility cleanly
    if (bird.plate) {
      viewPlateBtn.style.display = '';
      viewPlateBtn.disabled = false;
      viewPlateBtn.title = '';
      viewPlateBtn.textContent = 'لوحة التعرف العلمية';
    } else {
      viewPlateBtn.style.display = 'none';
      viewPlateBtn.disabled = true;
    }

    setModalMediaView('photo');

    // Audio player inside modal (supports multiple behavioral calls per species)
    const modalClips = (window.BIRD_AUDIO_CLIPS && window.BIRD_AUDIO_CLIPS[bird.id]) || (bird.audio ? [{
      type: 'call',
      labelAr: 'نداء عادي',
      contextAr: '',
      src: bird.audio,
      xcid: bird.audioXcid || 'Xeno-canto',
      recordist: bird.audioRecordist || 'مساهم Xeno-canto',
      license: bird.audioLicense || '',
      licenseUrl: bird.audioLicenseUrl || '',
      sourceUrl: bird.audioSourceUrl || '#',
      credit: bird.audioCredit || ''
    }] : []);

    if (modalClips.length) {
      const renderModalCredit = (c) => {
        if (!c.credit && !c.xcid) return '';
        return `
          <span>المصدر:</span>
          <a href="${escapeHtml(c.sourceUrl || '#')}" target="_blank" rel="noopener" class="credit-ltr">${escapeHtml(c.xcid || 'Xeno-canto')}</a>
          <span aria-hidden="true">·</span>
          <span>المسجّل:</span>
          <span class="credit-ltr">${escapeHtml(c.recordist || 'مساهم Xeno-canto')}</span>
          <span aria-hidden="true">·</span>
          <span class="credit-ltr">Xeno-canto</span>
          ${c.license ? `<span aria-hidden="true">·</span> ${c.licenseUrl ? `<a href="${escapeHtml(c.licenseUrl)}" target="_blank" rel="noopener" class="credit-ltr">${escapeHtml(c.license)}</a>` : `<span class="credit-ltr">${escapeHtml(c.license)}</span>`}` : ''}
        `;
      };

      const firstClip = modalClips[0];
      modalAudioBox.innerHTML = `
        <div class="audio-box-label">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
          </svg>
          <strong>${modalClips.length > 1 ? `أصوات الطائر ومواضعها (${modalClips.length} تسجيلات)` : 'استمع لصوت الطائر'}</strong>
        </div>
        ${modalClips.length > 1 ? `
          <div class="audio-clip-pills" id="modalAudioPills">
            ${modalClips.map((c, ci) => `<button type="button" class="audio-clip-pill${ci === 0 ? ' active' : ''}" data-clip-idx="${ci}">${escapeHtml(c.labelAr)}</button>`).join('')}
          </div>
        ` : ''}
        ${firstClip.contextAr ? `<div class="audio-clip-context" id="modalAudioContext">${escapeHtml(firstClip.contextAr)}</div>` : '<div class="audio-clip-context" id="modalAudioContext" style="display:none;"></div>'}
        <audio controls preload="none" src="${escapeHtml(firstClip.src)}" class="modal-audio-el" id="modalAudioPlayer">
          متصفحك لا يدعم تشغيل الصوت.
        </audio>
        <div class="audio-credit-line" id="modalAudioCredit" aria-label="حقوق ومصدر التسجيل الصوتي">
          ${renderModalCredit(firstClip)}
        </div>
      `;

      const pillsWrap = document.getElementById('modalAudioPills');
      const playerEl = document.getElementById('modalAudioPlayer');
      const ctxEl = document.getElementById('modalAudioContext');
      const credEl = document.getElementById('modalAudioCredit');
      if (pillsWrap && playerEl) {
        pillsWrap.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-clip-idx]');
          if (!btn) return;
          const c = modalClips[Number(btn.dataset.clipIdx)];
          if (!c) return;
          pillsWrap.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
          playerEl.pause();
          playerEl.src = c.src;
          playerEl.load();
          playerEl.play().catch(() => {});
          if (ctxEl) {
            ctxEl.textContent = c.contextAr || '';
            ctxEl.style.display = c.contextAr ? '' : 'none';
          }
          if (credEl) credEl.innerHTML = renderModalCredit(c);
        });
      }
    } else {
      const folderLink = bird.qrDriveUrl
        ? `<a href="${escapeHtml(bird.qrDriveUrl)}" target="_blank" rel="noopener" class="audio-folder-link">مجلد الصوت على Drive</a>`
        : '';
      modalAudioBox.innerHTML = `
        <div class="audio-box-empty">
          <span>التسجيل الصوتي غير مرفق داخل المجلد بعد.</span>
          ${folderLink}
        </div>
      `;
    }

    document.getElementById('modalNumChip').textContent = `النوع #${bird.number}`;
    document.getElementById('modalBadges').innerHTML = `
      <span class="badge ${statusBadgeClass(bird.statusKey)}">${escapeHtml(shortStatusLabel(bird))}</span>
      ${renderIucnChip(bird)}
    `;

    document.getElementById('modalTitle').textContent = bird.nameAr;
    const altEl = document.getElementById('modalAltNames');
    if (bird.altNames) {
      altEl.textContent = `أسماء محلية/بديلة: ${bird.altNames}`;
      altEl.style.display = 'block';
    } else {
      altEl.style.display = 'none';
    }
    document.getElementById('modalEnglish').textContent = bird.nameEn;
    document.getElementById('modalLatin').textContent = bird.scientific;
    document.getElementById('modalFamily').textContent = bird.family;
    document.getElementById('modalLength').textContent = bird.length || '—';
    document.getElementById('modalTrend').textContent = bird.trend || '—';
    const trendIcon = document.getElementById('modalTrendIcon');
    if (trendIcon) {
      const isDown = (bird.trend || '').includes('متناقص');
      const isStable = (bird.trend || '').includes('مستقر');
      trendIcon.classList.toggle('trend-down', isDown);
      trendIcon.classList.toggle('trend-stable', isStable);
    }
    document.getElementById('modalStatusText').textContent = bird.residency;
    document.getElementById('modalIucn').innerHTML = bird.iucnCode ? renderIucnChip(bird) : escapeHtml(bird.iucnLabel);
    document.getElementById('modalDescription').textContent = bird.description || '—';

    const dietRegistry = (typeof DIET_ICONS !== 'undefined' && Array.isArray(DIET_ICONS)) ? DIET_ICONS : [];
    const dietCatalog = window.DIET_DETAILS_CATALOG || {};
    const enrich = (window.SPECIES_ENRICHMENT && window.SPECIES_ENRICHMENT[bird.id]) || null;

    const dietSec = document.getElementById('modalDietSection');
    const dietContainer = document.getElementById('modalDiet');
    const dietDetailEl = document.getElementById('modalDietDetail');
    if (bird.diet) {
      let remDiet = bird.diet;
      const matched = [];
      const seenKeys = new Set();
      dietRegistry.forEach((item) => {
        if (remDiet.includes(item.key) && !seenKeys.has(item.key)) {
          const cat = dietCatalog[item.key] || {};
          matched.push({
            key: item.key,
            label: cat.label || item.label,
            icon: item.icon,
            emoji: cat.emoji || '',
            examples: cat.examples || ''
          });
          seenKeys.add(item.key);
          remDiet = remDiet.replaceAll(item.key, '');
        }
      });
      Object.keys(dietCatalog).forEach((key) => {
        if (remDiet.includes(key) && !seenKeys.has(key)) {
          const cat = dietCatalog[key];
          matched.push({
            key,
            label: cat.label || key,
            icon: cat.icon,
            emoji: cat.emoji || '',
            examples: cat.examples || ''
          });
          seenKeys.add(key);
          remDiet = remDiet.replaceAll(key, '');
        }
      });

      if (dietDetailEl) {
        dietDetailEl.style.display = 'none';
        dietDetailEl.innerHTML = '';
      }

      if (matched.length) {
        dietContainer.innerHTML = matched.map((item, di) => `
          <button type="button" class="diet-icon-card diet-interactive" data-diet-idx="${di}" aria-expanded="false">
            <img src="${item.icon}" alt="${escapeHtml(item.label)}">
            <span>${escapeHtml(item.label)}</span>
          </button>
        `).join('');

        dietContainer.onclick = (e) => {
          const btn = e.target.closest('button[data-diet-idx]');
          if (!btn || !dietDetailEl) return;
          const isAlreadyActive = btn.classList.contains('active');
          dietContainer.querySelectorAll('button[data-diet-idx]').forEach((b) => {
            b.classList.remove('active');
            b.setAttribute('aria-expanded', 'false');
          });
          if (isAlreadyActive) {
            dietDetailEl.style.display = 'none';
            return;
          }
          const item = matched[Number(btn.dataset.dietIdx)];
          if (!item) return;
          btn.classList.add('active');
          btn.setAttribute('aria-expanded', 'true');
          dietDetailEl.innerHTML = `
            <div class="diet-detail-title">
              <span>${item.emoji}</span>
              <span>${escapeHtml(item.label)}</span>
            </div>
            ${item.examples ? `<div><strong>أمثلة الفرائس:</strong> ${escapeHtml(item.examples)}</div>` : ''}
            ${enrich && enrich.foraging ? `<div style="margin-top:0.3rem;"><strong>أسلوب التغذية:</strong> ${escapeHtml(enrich.foraging)}</div>` : ''}
          `;
          dietDetailEl.style.display = 'block';
        };
      } else {
        dietContainer.textContent = bird.diet;
      }
      dietSec.style.display = 'block';
    } else {
      dietSec.style.display = 'none';
    }

    const scienceMount = document.getElementById('modalScienceMount');
    if (scienceMount) {
      if (enrich) {
        const habs = (enrich.habitats || []).map((h) => `<span class="habitat-pill">${escapeHtml(h)}</span>`).join('');
        scienceMount.innerHTML = `
          <details class="science-accordion">
            <summary>البطاقة العلمية الموسّعة · الرتبة، باع الجناحين، الموائل والسلوك</summary>
            <div class="science-accordion-body">
              <div class="science-mini-grid">
                <div class="science-mini-cell">
                  <span>الرتبة العلمية (Order)</span>
                  <strong>${escapeHtml(enrich.orderAr)} · <em style="font-family:var(--font-latin);font-style:italic;font-weight:500;">${escapeHtml(enrich.orderLat)}</em></strong>
                </div>
                <div class="science-mini-cell">
                  <span>الفصيلة اللاتينية (Family)</span>
                  <strong style="font-family:var(--font-latin);font-style:italic;">${escapeHtml(enrich.familyLat)}</strong>
                </div>
                <div class="science-mini-cell">
                  <span>باع الجناحين (Wingspan)</span>
                  <strong>${escapeHtml(enrich.wingspan)}</strong>
                </div>
                <div class="science-mini-cell">
                  <span>فترة النشاط</span>
                  <strong>${escapeHtml(enrich.activity)}</strong>
                </div>
              </div>
              ${habs ? `
                <div>
                  <strong style="color:var(--brand-forest);font-size:0.8rem;">الموائل المفضّلة:</strong>
                  <div class="habitat-pills">${habs}</div>
                </div>
              ` : ''}
              ${enrich.foraging ? `<div><strong style="color:var(--brand-forest);">أسلوب التغذية والسلوك:</strong> ${escapeHtml(enrich.foraging)}</div>` : ''}
              ${enrich.fieldTip ? `<div class="field-tip-callout"><strong>علامة التمييز السريعة في الميدان:</strong> ${escapeHtml(enrich.fieldTip)}</div>` : ''}
            </div>
          </details>
        `;
      } else {
        scienceMount.innerHTML = '';
      }
    }

    const factSec = document.getElementById('modalFactSection');
    if (bird.funFact) {
      document.getElementById('modalFact').textContent = bird.funFact;
      factSec.style.display = 'block';
    } else {
      factSec.style.display = 'none';
    }

    const seasonGrid = document.getElementById('modalSeasonGrid');
    seasonGrid.innerHTML = bird.months.map((val, idx) => {
      const cls = val === 2 ? 'verified' : val === 1 ? 'expected' : '';
      const label = val === 2 ? 'سجل ميداني' : val === 1 ? 'وجود متوقع' : 'غير محدد';
      return `
        <div class="mini-month" title="${MONTHS_AR[idx]}: ${label}">
          <div class="mini-bar ${cls}"></div>
          <span>${MONTHS_AR[idx]}</span>
        </div>
      `;
    }).join('');

    const idx = GUIDE_BIRDS.findIndex((b) => b.id === bird.id);
    modalPrevBtn.disabled = idx <= 0;
    modalNextBtn.disabled = idx >= GUIDE_BIRDS.length - 1;

    copyCitationBtn.textContent = 'نسخ المرجع';
    const copyLinkBtn = document.getElementById('copyLinkBtn');
    if (copyLinkBtn) copyLinkBtn.textContent = 'نسخ رابط الطائر';
    if (window.location.hash !== `#${bird.id}`) {
      history.replaceState(null, '', `#${bird.id}`);
    }
    speciesModal.classList.add('open');
    speciesModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    modalCloseBtn.focus();
  }

  function stepModal(delta) {
    if (!state.activeBird) return;
    const idx = GUIDE_BIRDS.findIndex((b) => b.id === state.activeBird.id);
    const next = GUIDE_BIRDS[idx + delta];
    if (next) openSpeciesModal(next);
  }

  function closeSpeciesModal() {
    const audioEl = modalAudioBox.querySelector('audio');
    if (audioEl) audioEl.pause();
    speciesModal.classList.remove('open');
    speciesModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeBird = null;
    if (/^#bird-\d+$/.test(window.location.hash)) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  modalPrevBtn.addEventListener('click', () => stepModal(-1));
  modalNextBtn.addEventListener('click', () => stepModal(1));
  modalCloseBtn.addEventListener('click', closeSpeciesModal);
  speciesModal.addEventListener('click', (e) => {
    if (e.target === speciesModal) closeSpeciesModal();
  });
  /* Fullscreen Media Lightbox */
  const mediaLightbox = document.getElementById('mediaLightbox');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxSub = document.getElementById('lightboxSub');
  const lightboxPhotoBtn = document.getElementById('lightboxPhotoBtn');
  const lightboxPlateBtn = document.getElementById('lightboxPlateBtn');
  const lightboxZoomBtn = document.getElementById('lightboxZoomBtn');
  const lightboxCloseBtn = document.getElementById('lightboxCloseBtn');
  const lightboxStage = document.getElementById('lightboxStage');
  const lightboxImg = document.getElementById('lightboxImg');
  const modalFullscreenBtn = document.getElementById('modalFullscreenBtn');

  let lightboxBird = null;
  let lightboxView = 'photo';
  let lightboxZoomed = false;

  function setLightboxZoom(zoomed) {
    lightboxZoomed = Boolean(zoomed);
    if (!lightboxStage || !lightboxZoomBtn) return;
    lightboxStage.classList.toggle('zoomed', lightboxZoomed);
    lightboxZoomBtn.classList.toggle('active', lightboxZoomed);
    lightboxZoomBtn.setAttribute('aria-pressed', String(lightboxZoomed));
    const lbl = lightboxZoomBtn.querySelector('span');
    if (lbl) lbl.textContent = lightboxZoomed ? 'حجم طبيعي' : 'تكبير';
  }

  function renderLightboxView(view) {
    if (!lightboxBird || !lightboxImg) return;
    if (view === 'plate' && !lightboxBird.plate) view = 'photo';
    lightboxView = view;
    setLightboxZoom(false);
    if (view === 'plate') {
      lightboxImg.src = lightboxBird.plate;
      lightboxImg.alt = `لوحة التعرف العلمية لطائر ${lightboxBird.nameAr}`;
      lightboxImg.classList.add('is-plate');
    } else {
      lightboxImg.src = lightboxBird.photo;
      lightboxImg.alt = `صورة واقعية لطائر ${lightboxBird.nameAr}`;
      lightboxImg.classList.remove('is-plate');
    }
    if (lightboxPhotoBtn) lightboxPhotoBtn.classList.toggle('active', view === 'photo');
    if (lightboxPlateBtn) lightboxPlateBtn.classList.toggle('active', view === 'plate');
  }

  function openLightbox(bird, view) {
    if (!mediaLightbox || !bird) return;
    lightboxBird = bird;
    if (lightboxTitle) lightboxTitle.textContent = `${bird.nameAr} (#${bird.number})`;
    if (lightboxSub) lightboxSub.textContent = bird.scientific;
    if (lightboxPlateBtn) {
      lightboxPlateBtn.style.display = bird.plate ? '' : 'none';
      lightboxPlateBtn.disabled = !bird.plate;
      lightboxPlateBtn.textContent = 'لوحة التعرف';
    }
    renderLightboxView(view || 'photo');
    mediaLightbox.classList.add('open');
    mediaLightbox.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (lightboxCloseBtn) lightboxCloseBtn.focus();
  }

  function closeLightbox() {
    if (!mediaLightbox) return;
    mediaLightbox.classList.remove('open');
    mediaLightbox.setAttribute('aria-hidden', 'true');
    setLightboxZoom(false);
    lightboxBird = null;
    if (!speciesModal.classList.contains('open')) {
      document.body.style.overflow = '';
    }
  }

  if (modalFullscreenBtn) {
    modalFullscreenBtn.addEventListener('click', () => {
      if (state.activeBird) openLightbox(state.activeBird, state.activeView);
    });
  }
  if (modalImg) {
    modalImg.addEventListener('click', () => {
      if (state.activeBird) openLightbox(state.activeBird, state.activeView);
    });
  }
  if (lightboxPhotoBtn) lightboxPhotoBtn.addEventListener('click', () => renderLightboxView('photo'));
  if (lightboxPlateBtn) lightboxPlateBtn.addEventListener('click', () => renderLightboxView('plate'));
  if (lightboxZoomBtn) lightboxZoomBtn.addEventListener('click', () => setLightboxZoom(!lightboxZoomed));
  if (lightboxCloseBtn) lightboxCloseBtn.addEventListener('click', closeLightbox);
  if (lightboxStage) {
    lightboxStage.addEventListener('click', (e) => {
      if (e.target === lightboxImg) {
        setLightboxZoom(!lightboxZoomed);
      } else if (e.target === lightboxStage) {
        closeLightbox();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (mediaLightbox && mediaLightbox.classList.contains('open')) {
      if (e.key === 'Escape') closeLightbox();
      return;
    }
    if (!speciesModal.classList.contains('open')) return;
    if (e.key === 'Escape') closeSpeciesModal();
    if (e.key === 'ArrowLeft') stepModal(1);
    if (e.key === 'ArrowRight') stepModal(-1);
  });

  copyCitationBtn.addEventListener('click', async () => {
    if (!state.activeBird) return;
    const b = state.activeBird;
    const citation = `${b.nameAr} (${b.nameEn}, ${b.scientific}) — دليل طيور السواحل والأراضي الرطبة بولاية دبا (النوع #${b.number})، إدارة البيئة بمحافظة مسندم — مركز البيئة بولاية دبا، 2026.`;
    try {
      await navigator.clipboard.writeText(citation);
      copyCitationBtn.textContent = 'تم النسخ';
    } catch {
      copyCitationBtn.textContent = 'تعذر النسخ';
    }
    setTimeout(() => {
      copyCitationBtn.textContent = 'نسخ المرجع';
    }, 2200);
  });

  printSheetBtn.addEventListener('click', () => window.print());

  /* Seasonal Presence Matrix */
  function getMatrixRows() {
    const pool = getGroupPool();
    if (state.matrixFilter === 'resident') return pool.filter((b) => b.statusKey === 'resident');
    if (state.matrixFilter === 'threatened') return pool.filter((b) => b.iucnLevel === 'nt' || b.iucnLevel === 'vu' || b.iucnLevel === 'en');
    if (state.matrixFilter === 'audio') return pool.filter((b) => Boolean(b.audio));
    return pool;
  }

  function renderMatrix() {
    if (!matrixBody) return;
    const rows = getMatrixRows();
    matrixBody.innerHTML = rows.map((row) => `
      <tr class="matrix-clickable-row" data-open-id="${escapeHtml(row.id)}" tabindex="0" role="button" aria-label="فتح بطاقة ${escapeHtml(row.nameAr)}">
        <th scope="row">
          <span class="matrix-name-line">
            <strong class="matrix-num">#${row.number}</strong> ${escapeHtml(row.nameAr)}
            ${row.audio ? '<span class="matrix-audio-dot" title="يضم تسجيلاً صوتياً">♪</span>' : ''}
          </span>
          <span class="latin-name">${escapeHtml(row.scientific)}</span>
        </th>
        ${row.months.map((val, idx) => {
          const cls = val === 2 ? 'verified' : val === 1 ? 'expected' : '';
          const tip = val === 2
            ? `${row.nameAr} – ${MONTHS_AR[idx]}: سجل ميداني`
            : val === 1
              ? `${row.nameAr} – ${MONTHS_AR[idx]}: وجود متوقع`
              : `${row.nameAr} – ${MONTHS_AR[idx]}: غير محدد`;
          return `<td><div class="month-cell ${cls}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}"></div></td>`;
        }).join('')}
      </tr>
    `).join('');
  }

  matrixFilters?.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    state.matrixFilter = pill.dataset.matrix;
    matrixFilters.querySelectorAll('.filter-pill').forEach((b) => {
      b.classList.toggle('active', b === pill);
    });
    renderMatrix();
  });

  matrixBody?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-open-id]');
    if (!row) return;
    const bird = GUIDE_BIRDS.find((b) => b.id === row.dataset.openId);
    if (bird) openSpeciesModal(bird);
  });

  matrixBody?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const row = e.target.closest('[data-open-id]');
    if (!row) return;
    e.preventDefault();
    const bird = GUIDE_BIRDS.find((b) => b.id === row.dataset.openId);
    if (bird) openSpeciesModal(bird);
  });

  /* Export Real 32-Species CSV Dataset */
  downloadSchemaBtn?.addEventListener('click', () => {
    const headers = [
      'Number', 'Category', 'Group', 'Name_Arabic', 'Local_Names', 'Name_English', 'Scientific_Name',
      'Family', 'Length', 'IUCN_Status', 'IUCN_Code', 'Global_Trend',
      'Residency_Status', 'Has_ID_Plate', 'Has_Audio', ...MONTHS_AR, 'QR_Drive_URL'
    ];
    const rows = GUIDE_BIRDS.map((b) => [
      b.number, b.category || 'birds', b.group || 'waders', b.nameAr, b.altNames, b.nameEn, b.scientific,
      b.family, b.length, b.iucnLabel, b.iucnCode, b.trend,
      b.residency, b.plate ? 'Yes' : 'No', b.audio ? 'Yes' : 'No',
      ...b.months.map((v) => (v === 2 ? 'سجل ميداني' : v === 1 ? 'وجود متوقع' : 'غير محدد')),
      b.qrDriveUrl
    ].map(csvCell).join(','));
    downloadFile('dibba-wading-birds-32-63.csv', `${headers.map(csvCell).join(',')}\n${rows.join('\n')}\n`, 'text/csv;charset=utf-8;');
  });

  /* Local Field Observation Log */
  function loadLogs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveLogs(logs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
    } catch {
      /* ignore storage errors */
    }
  }

  function renderLogs() {
    if (!logList) return;
    const logs = loadLogs();
    if (!logs.length) {
      logList.innerHTML = '<div class="log-empty">لا توجد سجلات محلية بعد. يمكنك إضافة مشاهدة جديدة من النموذج المجاور.</div>';
      return;
    }
    logList.innerHTML = logs.map((entry, idx) => `
      <article class="log-entry">
        <div class="log-entry-top">
          <span class="log-entry-title">${escapeHtml(entry.species)} × ${escapeHtml(entry.count)}</span>
          <button type="button" class="log-remove" data-log-index="${idx}" aria-label="حذف السجل">حذف</button>
        </div>
        <div class="log-entry-meta">${escapeHtml(entry.date)} · ${escapeHtml(entry.habitat)} · ${escapeHtml(entry.basis)}</div>
        ${entry.observer ? `<div class="log-entry-meta">الراصد: ${escapeHtml(entry.observer)}</div>` : ''}
        ${entry.notes ? `<p class="log-entry-notes">${escapeHtml(entry.notes)}</p>` : ''}
      </article>
    `).join('');
  }

  if (obsDate) obsDate.value = new Date().toISOString().split('T')[0];

  obsPhoto?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      photoPreviewWrap.style.display = 'none';
      state.attachedPhotoData = '';
      if (filePickerName) filePickerName.textContent = 'لم يتم اختيار ملف';
      return;
    }
    if (filePickerName) filePickerName.textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      state.attachedPhotoData = String(reader.result || '');
      photoPreviewImg.src = state.attachedPhotoData;
      photoPreviewWrap.style.display = 'block';
    };
    reader.readAsDataURL(file);
  });

  observationForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const species = document.getElementById('obsSpecies').value.trim();
    const count = document.getElementById('obsCount').value;
    const date = obsDate.value;
    const habitat = document.getElementById('obsHabitat').value;
    const observer = document.getElementById('obsObserver').value.trim();
    const basis = document.getElementById('obsBasis').value;
    const notes = document.getElementById('obsNotes').value.trim();
    if (!species || !date) {
      formFeedback.textContent = 'يرجى إدخال اسم النوع وتاريخ المشاهدة.';
      return;
    }
    const logs = loadLogs();
    logs.unshift({
      id: `LOCAL-${Date.now()}`,
      species, count, date, habitat, observer, basis, notes,
      hasPhoto: Boolean(obsPhoto.files?.[0])
    });
    saveLogs(logs);
    renderLogs();
    observationForm.reset();
    obsDate.value = new Date().toISOString().split('T')[0];
    photoPreviewWrap.style.display = 'none';
    state.attachedPhotoData = '';
    if (filePickerName) filePickerName.textContent = 'لم يتم اختيار ملف';
    formFeedback.textContent = 'تم حفظ السجل محلياً في المتصفح بنجاح.';
    setTimeout(() => { formFeedback.textContent = ''; }, 4500);
  });

  observationForm?.addEventListener('reset', () => {
    photoPreviewWrap.style.display = 'none';
    state.attachedPhotoData = '';
    if (filePickerName) filePickerName.textContent = 'لم يتم اختيار ملف';
    formFeedback.textContent = '';
  });

  logList?.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('.log-remove');
    if (!removeBtn) return;
    const logs = loadLogs();
    logs.splice(Number(removeBtn.dataset.logIndex), 1);
    saveLogs(logs);
    renderLogs();
  });

  exportLogsBtn?.addEventListener('click', () => {
    const logs = loadLogs();
    if (!logs.length) {
      formFeedback.textContent = 'لا توجد سجلات محلية لتصديرها حالياً.';
      setTimeout(() => { formFeedback.textContent = ''; }, 3000);
      return;
    }
    const headers = ['ID', 'Species', 'Count', 'Date', 'Habitat', 'Observer', 'Basis', 'Has_Photo', 'Notes'];
    const rows = logs.map((l) => [l.id, l.species, l.count, l.date, l.habitat, l.observer || '', l.basis, l.hasPhoto ? 'Yes' : 'No', l.notes || ''].map(csvCell).join(','));
    downloadFile('dibba-local-observations.csv', `${headers.join(',')}\n${rows.join('\n')}\n`, 'text/csv;charset=utf-8;');
  });

  /* Direct Bird Link Copy & Hash Deep-Link Routing */
  const copyLinkBtnEl = document.getElementById('copyLinkBtn');
  if (copyLinkBtnEl) {
    copyLinkBtnEl.addEventListener('click', async () => {
      if (!state.activeBird) return;
      const directUrl = `${window.location.origin}${window.location.pathname}#${state.activeBird.id}`;
      try {
        await navigator.clipboard.writeText(directUrl);
        copyLinkBtnEl.textContent = 'تم نسخ الرابط';
      } catch {
        copyLinkBtnEl.textContent = 'تعذر النسخ';
      }
      setTimeout(() => { copyLinkBtnEl.textContent = 'نسخ رابط الطائر'; }, 2200);
    });
  }

  function openBirdFromHash() {
    const hash = window.location.hash.replace(/^#/, '').trim();
    if (!hash) return;
    if (hash.startsWith('group=')) {
      const gid = decodeURIComponent(hash.slice(6));
      if (getActiveGroups().some((g) => g.id === gid)) {
        state.groupFilter = gid;
        renderGroupTabs();
        refreshFamilyOptions();
        renderBirds();
        renderMatrix();
        document.getElementById('guide')?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    const match = GUIDE_BIRDS.find((b) => b.id === hash || String(b.number) === hash);
    if (match) openSpeciesModal(match);
  }

  window.addEventListener('hashchange', openBirdFromHash);

  function initMonthlySpotlight() {
    const monthsWrap = document.getElementById('spotlightMonths');
    const gridWrap = document.getElementById('spotlightGrid');
    const summaryEl = document.getElementById('spotlightSummary');
    if (!monthsWrap || !gridWrap) return;

    let activeMonth = new Date().getMonth(); // 0..11

    function renderMonth(mIdx) {
      activeMonth = mIdx;
      monthsWrap.querySelectorAll('button').forEach((b, i) => {
        const isAct = i === mIdx;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-selected', String(isAct));
      });

      const recorded = GUIDE_BIRDS.filter((b) => Array.isArray(b.months) && b.months[mIdx] === 2);
      const expected = GUIDE_BIRDS.filter((b) => Array.isArray(b.months) && b.months[mIdx] === 1);
      if (summaryEl) {
        summaryEl.textContent = `في شهر ${MONTHS_AR[mIdx]}: ${recorded.length} نوعاً بسجلات ميدانية موثّقة في دبا، و${expected.length} نوعاً متوقعاً.`;
      }

      // Highlight up to 8 diverse birds across groups (prefer field-recorded first)
      const list = recorded.length >= 8 ? recorded : recorded.concat(expected);
      const picked = [];
      const seenGroups = new Set();
      // First pass: pick up to 2 per group for variety
      for (const grp of SPECIES_GROUPS) {
        const inGrp = list.filter((b) => b.group === grp.id);
        for (const b of inGrp.slice(0, 2)) {
          if (picked.length < 8) {
            picked.push(b);
            seenGroups.add(b.id);
          }
        }
      }
      for (const b of list) {
        if (picked.length >= 8) break;
        if (!seenGroups.has(b.id)) picked.push(b);
      }

      gridWrap.innerHTML = picked.map((b) => `
        <button type="button" class="spotlight-card" data-spotlight-id="${escapeHtml(b.id)}">
          <img src="${escapeHtml(b.photo)}" alt="${escapeHtml(b.nameAr)}" loading="lazy">
          <div class="spotlight-card-body">
            <div class="spotlight-card-name">#${b.number} · ${escapeHtml(b.nameAr)}</div>
            <div class="spotlight-card-sci" dir="ltr">${escapeHtml(b.scientific)}</div>
          </div>
        </button>
      `).join('');
    }

    monthsWrap.innerHTML = MONTHS_AR.map((m, i) => `
      <button type="button" class="spotlight-month-btn${i === activeMonth ? ' active' : ''}" role="tab" aria-selected="${i === activeMonth}" data-m-idx="${i}">${m}</button>
    `).join('');

    monthsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-m-idx]');
      if (!btn) return;
      renderMonth(Number(btn.dataset.mIdx));
    });

    gridWrap.addEventListener('click', (e) => {
      const card = e.target.closest('button[data-spotlight-id]');
      if (!card) return;
      const bird = GUIDE_BIRDS.find((b) => b.id === card.dataset.spotlightId);
      if (bird) openSpeciesModal(bird);
    });

    renderMonth(activeMonth);
  }

  function initHomeArticlesPreview() {
    const grid = document.getElementById('homeArticlesGrid');
    if (!grid || typeof RAFEF_ARTICLES === 'undefined' || !RAFEF_ARTICLES.length) return;
    grid.innerHTML = RAFEF_ARTICLES.slice(0, 3).map((a) => `
      <a href="articles.html?article=${encodeURIComponent(a.id)}" class="editorial-card" style="padding:0;overflow:hidden;text-decoration:none;color:inherit;display:flex;flex-direction:column;">
        ${a.cover ? `<img src="${escapeHtml(a.cover)}" alt="${escapeHtml(a.title)}" loading="lazy" style="width:100%;aspect-ratio:16/10;object-fit:cover;display:block;border-bottom:1px solid var(--border-hairline);">` : ''}
        <div style="padding:1.15rem;display:flex;flex-direction:column;gap:0.45rem;flex:1;">
          <span class="editorial-card-tag">${escapeHtml(a.category)}</span>
          <h3 style="margin:0;font-size:1.05rem;line-height:1.45;color:var(--brand-forest);">${escapeHtml(a.title)}</h3>
          <p style="margin:0;font-size:0.85rem;line-height:1.65;color:var(--ink-secondary);">${escapeHtml(a.summary)}</p>
          <span class="gateway-link" style="margin-top:auto;padding-top:0.5rem;">اقرأ المقال ←</span>
        </div>
      </a>
    `).join('');
  }

  /* Initial Render */
  initMeta();
  initMonthlySpotlight();
  initHomeArticlesPreview();
  renderBirds();
  renderMatrix();
  renderLogs();
  openBirdFromHash();
})();

/* Register Service Worker for PWA Home-Screen Installation */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
