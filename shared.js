/**
 * منصة رفيف | RAFEF — المكونات المشتركة للمنصة
 * يوفر الرأس الموحد والتذييل الموحد وعارض ملء الشاشة لجميع صفحات المنصة
 * لضمان هوية وتجربة استخدام متكاملة.
 */

(function () {
  'use strict';

  const NAV_ITEMS = [
    { id: 'home', label: 'الرئيسية', href: 'index.html' },
    { id: 'encyclopedia', label: 'موسوعة الطيور', href: 'encyclopedia.html' },
    { id: 'identify', label: 'كاشف رَفيف', href: 'identify.html' },
    { id: 'rafef-ai', label: 'رَفيف AI', href: 'rafef-ai.html' },
    { id: 'quiz', label: 'اختبر معرفتك', href: 'quiz.html' },
    { id: 'comparisons', label: 'المقارنات العلمية', href: 'comparisons.html' },
    { id: 'articles', label: 'المقالات', href: 'articles.html' },
    { id: 'publications', label: 'الإصدارات', href: 'publications.html' },
    { id: 'sounds', label: 'الأصوات', href: 'sounds.html' },
    { id: 'habitats', label: 'الموائل', href: 'habitats.html' },
    { id: 'map', label: 'الخرائط', href: 'map.html' }
  ];

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const CORE_NAV_IDS = ['encyclopedia', 'identify', 'map', 'sounds', 'articles', 'publications'];

  function renderSharedHeader() {
    const mount = document.getElementById('rafefHeaderMount');
    if (!mount) return;
    const activePage = document.body.dataset.page || '';

    const coreLinksHtml = NAV_ITEMS.filter((item) => CORE_NAV_IDS.includes(item.id)).map((item) => {
      const cls = item.id === activePage ? 'nav-link active' : 'nav-link';
      return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
    }).join('');

    const allDrawerLinksHtml = NAV_ITEMS.map((item) => {
      const cls = item.id === activePage ? 'active' : '';
      return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
    }).join('') + `<a href="gallery.html" class="${activePage === 'gallery' ? 'active' : ''}">مكتبة الصور والرسومات</a>`
      + `<a href="observations.html" class="${activePage === 'observations' ? 'active' : ''}">الرصد والبيانات</a>`;

    mount.innerHTML = `
      <header class="site-header site-header--clean" id="siteHeader">
        <div class="container header-inner">
          <div class="header-right-group">
            <a href="index.html" class="back-home-pill" aria-label="العودة إلى الصفحة الرئيسية">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>
              <span>الرئيسية</span>
            </a>
            <a href="index.html" class="ea-header-lockup" aria-label="هيئة البيئة — منصة رَفيف">
              <span class="ea-header-plate">
                <img src="assets/brand/environment-authority-oman.png" alt="شعار هيئة البيئة — سلطنة عُمان">
              </span>
              <span class="ea-header-titles">
                <strong>إدارة البيئة بمحافظة مسندم</strong>
                <span>مركز البيئة بولاية دبا</span>
              </span>
            </a>
          </div>

          <nav class="main-nav main-nav--clean" aria-label="التنقل الرئيسي">
            ${coreLinksHtml}
          </nav>

          <div class="header-left-actions">
            <button type="button" class="sections-drawer-btn" id="mobileMenuBtn" aria-label="كل الأقسام" aria-expanded="false" aria-controls="mobileNav">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <line x1="4" y1="7" x2="20" y2="7"/>
                <line x1="4" y1="12" x2="20" y2="12"/>
                <line x1="4" y1="17" x2="20" y2="17"/>
              </svg>
              <span>الأقسام</span>
            </button>
            <a href="rafef-ai.html" class="header-ai-cta${activePage === 'rafef-ai' ? ' active' : ''}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
              <span>رَفيف AI</span>
            </a>
          </div>
        </div>
      </header>
      <nav class="mobile-nav mobile-nav--clean" id="mobileNav" aria-label="جميع أقسام المنصة">
        <div class="mobile-nav-grid">
          ${allDrawerLinksHtml}
        </div>
      </nav>
    `;

    const siteHeader = document.getElementById('siteHeader');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileNav = document.getElementById('mobileNav');

    window.addEventListener('scroll', () => {
      if (siteHeader) siteHeader.classList.toggle('scrolled', window.scrollY > 14);
    }, { passive: true });

    if (mobileMenuBtn && mobileNav) {
      mobileMenuBtn.addEventListener('click', () => {
        const isOpen = mobileNav.classList.toggle('open');
        mobileMenuBtn.setAttribute('aria-expanded', String(isOpen));
      });
      mobileNav.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => {
          mobileNav.classList.remove('open');
          mobileMenuBtn.setAttribute('aria-expanded', 'false');
        });
      });
    }
  }

  function renderSharedFooter() {
    const mount = document.getElementById('rafefFooterMount');
    if (!mount) return;
    const activePage = document.body.dataset.page || '';

    mount.innerHTML = `
      <footer class="site-footer site-footer--clean">
        <div class="container">
          <div class="footer-pills-row">
            <a href="index.html" class="footer-pill-link">الرئيسية</a>
            <a href="encyclopedia.html" class="footer-pill-link">موسوعة الطيور</a>
            <a href="identify.html" class="footer-pill-link">كاشف رَفيف</a>
            <a href="map.html" class="footer-pill-link">الخرائط</a>
            <a href="sounds.html" class="footer-pill-link">الأصوات</a>
            <a href="comparisons.html" class="footer-pill-link">المقارنات</a>
            <a href="articles.html" class="footer-pill-link">المقالات</a>
            <a href="publications.html" class="footer-pill-link">الإصدارات</a>
            <a href="gallery.html" class="footer-pill-link">الصور</a>
            <a href="habitats.html" class="footer-pill-link">الموائل</a>
            <a href="observations.html" class="footer-pill-link">الرصد</a>
            <a href="quiz.html" class="footer-pill-link">اختبر معرفتك</a>
          </div>
          <div class="footer-clean-bottom">
            <span>© 2026 <strong>منصة رَفيف | RAFEF</strong> — هيئة البيئة · إدارة البيئة بمحافظة مسندم · مركز البيئة بولاية دبا · سلطنة عُمان.</span>
            <span>حقوق التسجيلات الصوتية محفوظة لمساهمي <a href="https://xeno-canto.org" target="_blank" rel="noopener">Xeno-canto</a>.</span>
          </div>
        </div>
      </footer>
      ${activePage !== 'rafef-ai' ? `
      <a href="rafef-ai.html" class="rafef-ai-fab" title="اسأل رَفيف AI" aria-label="اسأل رَفيف AI">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
      </a>` : ''}
    `;
  }

  /* Shared Lightbox (for subpages that don't load app.js) */
  function initSharedLightbox() {
    if (document.getElementById('imageLightbox')) return;
    const el = document.createElement('div');
    el.className = 'media-lightbox';
    el.id = 'imageLightbox';
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.innerHTML = `
      <div class="lightbox-topbar">
        <div class="lightbox-meta">
          <strong id="lightboxCaption"></strong>
        </div>
        <div class="lightbox-controls">
          <div class="lightbox-zoom-group">
            <button type="button" class="lightbox-zoom-btn" id="lightboxZoomOut" aria-label="تصغير">−</button>
            <button type="button" class="lightbox-zoom-btn" id="lightboxZoomReset" aria-label="إعادة الضبط">100%</button>
            <button type="button" class="lightbox-zoom-btn" id="lightboxZoomIn" aria-label="تكبير">+</button>
          </div>
          <button type="button" class="lightbox-close-btn" id="lightboxClose" aria-label="إغلاق">×</button>
        </div>
      </div>
      <div class="lightbox-stage" id="lightboxStage">
        <img id="lightboxImg" src="" alt="">
      </div>
    `;
    document.body.appendChild(el);

    const img = document.getElementById('lightboxImg');
    const caption = document.getElementById('lightboxCaption');
    const zoomReset = document.getElementById('lightboxZoomReset');
    let zoom = 1;

    function applyZoom(z) {
      zoom = Math.max(1, Math.min(3.5, Math.round(z * 100) / 100));
      img.style.transform = `scale(${zoom})`;
      img.classList.toggle('is-zoomed', zoom > 1);
      if (zoomReset) zoomReset.textContent = `${Math.round(zoom * 100)}%`;
    }

    function open(src, cap) {
      img.src = src;
      img.alt = cap || '';
      caption.textContent = cap || '';
      applyZoom(1);
      el.classList.add('open');
      el.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
    }

    function close() {
      el.classList.remove('open');
      el.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    }

    document.getElementById('lightboxZoomIn').addEventListener('click', () => applyZoom(zoom + 0.5));
    document.getElementById('lightboxZoomOut').addEventListener('click', () => applyZoom(zoom - 0.5));
    zoomReset.addEventListener('click', () => applyZoom(1));
    document.getElementById('lightboxClose').addEventListener('click', close);
    el.addEventListener('click', (e) => { if (e.target === el || e.target.id === 'lightboxStage') close(); });
    img.addEventListener('click', () => applyZoom(zoom > 1 ? 1 : 2));
    document.addEventListener('keydown', (e) => {
      if (!el.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === '+' || e.key === '=') applyZoom(zoom + 0.5);
      if (e.key === '-') applyZoom(zoom - 0.5);
    });

    window.RafefLightbox = { open, close };
  }

  window.RafefUI = { escapeHtml };

  document.addEventListener('DOMContentLoaded', () => {
    renderSharedHeader();
    renderSharedFooter();
    initSharedLightbox();
  });
})();

/* Register Service Worker for PWA Home-Screen Installation */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
