/**
 * رَفيف دِبّا | RAFEF DIBBA — المكونات المشتركة للمنصة
 * يوفر الرأس الموحد والتذييل الموحد وعارض ملء الشاشة لجميع صفحات المنصة
 * لضمان هوية وتجربة استخدام متكاملة.
 */

(function () {
  'use strict';

  const NAV_ITEMS = [
    { id: 'home', label: 'الرئيسية', href: 'index.html' },
    { id: 'encyclopedia', label: 'موسوعة الطيور', href: 'index.html#guide' },
    { id: 'identify', label: 'كاشف رَفيف', href: 'identify.html' },
    { id: 'rafef-ai', label: 'رَفيف AI', href: 'rafef-ai.html' },
    { id: 'quiz', label: 'اختبر معرفتك', href: 'quiz.html' },
    { id: 'comparisons', label: 'المقارنات العلمية', href: 'comparisons.html' },
    { id: 'articles', label: 'المقالات', href: 'articles.html' },
    { id: 'publications', label: 'الإصدارات', href: 'publications.html' },
    { id: 'sounds', label: 'الأصوات', href: 'sounds.html' },
    { id: 'habitats', label: 'الموائل', href: 'habitats.html' }
  ];

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderSharedHeader() {
    const mount = document.getElementById('rafefHeaderMount');
    if (!mount) return;
    const activePage = document.body.dataset.page || '';

    const navLinksHtml = NAV_ITEMS.map((item) => {
      const cls = item.id === activePage ? 'nav-link active' : 'nav-link';
      return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
    }).join('');

    const mobileLinksHtml = NAV_ITEMS.map((item) => {
      const cls = item.id === activePage ? 'active' : '';
      return `<a href="${item.href}" class="${cls}">${item.label}</a>`;
    }).join('');

    mount.innerHTML = `
      <header class="site-header" id="siteHeader">
        <div class="container header-inner">
          <a href="index.html" class="brand" aria-label="رَفيف دِبّا — RAFEF DIBBA">
            <span class="brand-mark brand-mark-emblem" aria-hidden="true">
              <img src="assets/brand/rafef-dibba-emblem.png" alt="شعار رَفيف دِبّا">
            </span>
            <span class="brand-text">
              <span class="brand-title">رَفيف دِبّا</span>
              <span class="brand-sub-latin" dir="ltr"><span class="brand-sub-dot"></span>RAFEF DIBBA<span class="brand-sub-dot"></span></span>
            </span>
          </a>

          <nav class="main-nav main-nav-platform" aria-label="التنقل الرئيسي">
            ${navLinksHtml}
            <a href="observations.html" class="nav-cta${activePage === 'observations' ? ' active' : ''}">الرصد والبيانات</a>
          </nav>

          <button type="button" class="mobile-menu-btn" id="mobileMenuBtn" aria-label="فتح القائمة" aria-expanded="false" aria-controls="mobileNav">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <line x1="4" y1="7" x2="20" y2="7"/>
              <line x1="4" y1="12" x2="20" y2="12"/>
              <line x1="4" y1="17" x2="20" y2="17"/>
            </svg>
          </button>
        </div>
      </header>
      <nav class="mobile-nav" id="mobileNav" aria-label="قائمة الجوال">
        ${mobileLinksHtml}
        <a href="observations.html" class="btn btn-primary">الرصد والبيانات</a>
      </nav>
    `;

    const siteHeader = document.getElementById('siteHeader');
    const mobileMenuBtn = document.getElementById('mobileMenuBtn');
    const mobileNav = document.getElementById('mobileNav');

    window.addEventListener('scroll', () => {
      if (siteHeader) siteHeader.classList.toggle('scrolled', window.scrollY > 18);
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
    const totalBirds = typeof GUIDE_BIRDS !== 'undefined' ? GUIDE_BIRDS.length : 76;

    mount.innerHTML = `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div>
              <div class="footer-brand-lockup">
                <img src="assets/brand/rafef-dibba-white.png" alt="الشعار الرسمي لمنصة رَفيف دِبّا" class="footer-brand-logo">
                <div class="footer-brand-titles">
                  <div class="footer-brand">رَفيف دِبّا</div>
                  <div class="footer-brand-latin" dir="ltr">• RAFEF DIBBA •</div>
                </div>
              </div>
              <p class="footer-desc">
                منصة علمية رقمية متخصصة في توثيق واستكشاف الطيور والحياة الفطرية والبيئات الساحلية والأراضي الرطبة في ولاية دبا بسلطنة عُمان — وتضم إصدار <strong>دليل طيور السواحل والأراضي الرطبة بولاية دبا</strong>، إعداد <strong>علي العبيدي</strong>.
              </p>
            </div>

            <div>
              <div class="footer-heading">أقسام المنصة</div>
              <ul class="footer-links">
                <li><a href="index.html">الصفحة الرئيسية</a></li>
                <li><a href="index.html#guide">موسوعة الطيور (${totalBirds} نوعاً)</a></li>
                <li><a href="comparisons.html">المقارنات العلمية</a></li>
                <li><a href="articles.html">المقالات والموضوعات</a></li>
                <li><a href="publications.html">الكتب والإصدارات</a></li>
                <li><a href="gallery.html">مكتبة الصور والرسومات</a></li>
                <li><a href="sounds.html">مكتبة الأصوات الموثّقة</a></li>
              </ul>
            </div>

            <div>
              <div class="footer-heading">الموائل والرصد والإشراف</div>
              <ul class="footer-links">
                <li><a href="habitats.html">الحياة الفطرية والموائل في دبا</a></li>
                <li><a href="observations.html">الرصد والبيانات الميدانية</a></li>
                <li><a href="map.html">الخرائط ومواقع الرصد</a></li>
                <li style="margin-top:0.5rem;">
                  <div class="ea-logo-plate ea-logo-plate--footer">
                    <img src="assets/brand/environment-authority-oman.png" alt="شعار هيئة البيئة — سلطنة عُمان">
                  </div>
                  <div><strong>إدارة البيئة بمحافظة مسندم — مركز البيئة بولاية دبا</strong></div>
                </li>
                <li>إعداد المادة العلمية: علي العبيدي · سلطنة عُمان</li>
              </ul>
            </div>
          </div>

          <div class="footer-bottom">
            <span>© 2026 رَفيف دِبّا | RAFEF DIBBA — منصة توثيق الطيور والأراضي الرطبة بولاية دبا.</span>
            <span>حقوق التسجيلات الصوتية محفوظة لمساهمي <a href="https://xeno-canto.org" target="_blank" rel="noopener" style="color:#E8C587;text-decoration:underline;">Xeno-canto</a> وفق تراخيص المشاع الإبداعي المبيّنة أسفل كل تسجيل.</span>
          </div>
        </div>
      </footer>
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
