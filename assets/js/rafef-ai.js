/**
 * رَفيف AI | RAFEF DIBBA AI ASSISTANT — Frontend Controller
 * Connects securely to the Cloud Run Backend API (zero API keys in browser).
 */
(function () {
  'use strict';

  const API_BASE = 'https://rafef-ai-api-143719802530.europe-west1.run.app';
  const esc = (s) => (window.RafefUI ? window.RafefUI.escapeHtml(s) : String(s ?? ''));

  const statusEl = document.getElementById('aiEngineStatus');
  const messagesEl = document.getElementById('aiMessages');
  const formEl = document.getElementById('aiForm');
  const inputEl = document.getElementById('aiQuestionInput');
  const sendBtn = document.getElementById('aiSendBtn');
  const imageInput = document.getElementById('aiImageInput');
  const audioInput = document.getElementById('aiAudioInput');
  const previewWrap = document.getElementById('aiAttachPreview');
  const previewImg = document.getElementById('aiPreviewImg');
  const attachName = document.getElementById('aiAttachName');
  const attachMeta = document.getElementById('aiAttachMeta');
  const clearAttachBtn = document.getElementById('aiClearAttach');
  const newChatBtn = document.getElementById('aiNewChatBtn');

  let activeMode = 'auto';
  let pendingImage = null; // { base64, mimeType, fileName, size }
  let pendingAudio = null; // { fileName, size, mimeType }
  let lastAnalytics = null;
  let chatHistory = []; // multi-turn conversational memory

  function formatProse(text) {
    return esc(text)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/^###\s+(.+)$/gm, '<div style="font-family:var(--font-display);font-size:1.12rem;font-weight:700;color:var(--brand-forest);margin-top:0.75rem;">$1</div>')
      .replace(/^##\s+(.+)$/gm, '<div style="font-family:var(--font-display);font-size:1.22rem;font-weight:700;color:var(--brand-forest);margin-top:0.85rem;">$1</div>')
      .replace(/^\*\s+(.+)$/gm, '• $1')
      .replace(/^-\s+(.+)$/gm, '• $1');
  }

  function scrollToBottom() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function clearAttachment() {
    pendingImage = null;
    pendingAudio = null;
    imageInput.value = '';
    audioInput.value = '';
    previewImg.style.display = 'none';
    previewImg.src = '';
    previewWrap.classList.remove('visible');
  }

  function addUserMessage(text, imgSrc) {
    const div = document.createElement('div');
    div.className = 'ai-msg ai-msg-user';
    div.innerHTML = `
      ${imgSrc ? `<img src="${imgSrc}" alt="صورة مرفوعة" style="max-width:220px;border-radius:8px;margin-bottom:0.5rem;display:block;">` : ''}
      <div>${esc(text)}</div>
    `;
    messagesEl.appendChild(div);
    scrollToBottom();
  }

  function addAssistantCard(payload) {
    const div = document.createElement('article');
    div.className = 'ai-msg ai-msg-assistant';

    const isGemini = Boolean(payload.aiNarrative);
    const title = isGemini ? 'رَفيف AI' : (payload.title || 'إجابة رَفيف AI');
    const localBadge = payload.localStatus ? `<span class="ai-local-badge">${esc(payload.localStatus)}</span>` : '';
    const mainText = payload.aiNarrative || payload.summary || payload.message || '';

    const detailsHtml = !isGemini && Array.isArray(payload.details) && payload.details.length
      ? `<ul class="ai-ans-list">${payload.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`
      : '';

    const tableHtml = payload.table && payload.table.headers
      ? `<div style="overflow-x:auto;"><table class="ai-ans-table"><thead><tr>${payload.table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${payload.table.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : '';

    const speciesHtml = Array.isArray(payload.matchedSpecies) && payload.matchedSpecies.length
      ? `<div class="ai-species-chips">${payload.matchedSpecies.map((s) => `
          <a href="species.html?id=${encodeURIComponent(s.id)}" class="ai-species-chip">
            ${s.photo ? `<img src="${esc(s.photo)}" alt="${esc(s.nameAr)}">` : ''}
            <span>#${s.number} · ${esc(s.nameAr)}</span>
          </a>`).join('')}</div>`
      : '';

    const disclaimerHtml = payload.disclaimer
      ? `<div class="science-notice" style="margin-top:0.8rem;margin-bottom:0;padding:0.65rem 0.9rem;font-size:0.82rem;">${esc(payload.disclaimer)}</div>`
      : '';

    const refsHtml = Array.isArray(payload.references) && payload.references.length
      ? `<div class="ai-refs-box">
           <strong>المراجع والمصادر المعتمدة:</strong>
           <div class="ai-refs-list">${payload.references.map((r) => `
             <a href="${esc(r.url)}" target="_blank" rel="noopener" class="ai-ref-link">${esc(r.nameAr || r.nameEn)} ↗</a>
           `).join('')}</div>
         </div>`
      : '';

    div.innerHTML = `
      <div class="ai-ans-head">
        <div class="ai-ans-title">${esc(title)}</div>
        ${localBadge}
      </div>
      <div style="white-space:pre-line;color:var(--ink-primary);line-height:1.9;">${formatProse(mainText)}</div>
      ${detailsHtml}
      ${tableHtml}
      ${speciesHtml}
      ${disclaimerHtml}
      ${refsHtml}
      <div class="ai-msg-actions">
        <button type="button" class="btn btn-outline btn-sm ai-copy-btn">نسخ الإجابة</button>
      </div>
    `;

    const copyBtn = div.querySelector('.ai-copy-btn');
    copyBtn.addEventListener('click', async () => {
      const plain = [title, mainText, ...(payload.details || [])].filter(Boolean).join('\n');
      try {
        await navigator.clipboard.writeText(plain);
        copyBtn.textContent = 'تم النسخ ✓';
        setTimeout(() => { copyBtn.textContent = 'نسخ الإجابة'; }, 1800);
      } catch {}
    });

    messagesEl.appendChild(div);
    scrollToBottom();
  }

  function addWelcome() {
    messagesEl.innerHTML = '';
    addAssistantCard({
      title: 'مرحباً بك في رَفيف AI — المساعد العلمي الذكي',
      localStatus: 'متصل بقاعدة بيانات رَفيف دِبّا (55 نوعاً)',
      summary: 'يمكنك طرح أي سؤال بالعربية أو الإنجليزية أو بالاسم العلمي حول طيور ولاية دبا، أو مقارنة نوعين متشابهين، أو استعراض تحليلات المواسم وحالة الحفظ، أو رفع صورة طائر للتحليل البصري.',
      details: [
        'أمثلة سريعة: «أخبرني عن بلشون الصخر» · «ما الفرق بين البلشون الرمادي والأرجواني؟» · «ما الموائل التي تعتمد عليها الطيور الساحلية في دبا؟»',
        'يميز المساعد دائماً بين ما هو مرصود وموثّق في دبا وما هو غير متوفر في قاعدة البيانات الحالية دون اختلاق أي معلومة.'
      ]
    });
  }

  async function loadHealthAndSidebar() {
    try {
      const [hRes, aRes, rRes] = await Promise.all([
        fetch(`${API_BASE}/api/health`),
        fetch(`${API_BASE}/api/analytics`),
        fetch(`${API_BASE}/api/references`)
      ]);
      const health = await hRes.json();
      const analytics = await aRes.json();
      const refsData = await rRes.json();
      lastAnalytics = analytics;

      const modeLabel = health.geminiConfigured
        ? 'متصل · Gemini AI + قاعدة رَفيف دِبّا'
        : `متصل · محرك RAG الموثّق (${health.speciesCount} نوعاً)`;
      statusEl.innerHTML = `<span class="ai-status-dot"></span><span>${esc(modeLabel)}</span>`;

      document.getElementById('aiAnalyticsSummary').innerHTML = `
        <div><strong>إجمالي الأنواع الموثّقة:</strong> ${analytics.totalSpecies} نوعاً</div>
        <div><strong>اللوحات العلمية:</strong> ${analytics.withPlates} · <strong>الأصوات:</strong> ${analytics.withAudio}</div>
        <div><strong>الأنواع المهددة/القريبة (NT/VU):</strong> ${analytics.threatened.length} أنواع</div>
        <div style="font-size:0.76rem;color:var(--ink-muted);margin-top:0.35rem;">${esc(analytics.annualArchive.noteAr)}</div>
      `;

      const maxVal = Math.max(1, ...analytics.monthly.map((m) => m.fieldRecordsSpecies));
      document.getElementById('aiMonthlyBars').innerHTML = `
        <div style="font-size:0.78rem;font-weight:700;color:var(--brand-forest);margin-bottom:0.45rem;">التنوع الشهري (عدد الأنواع بسجل ميداني)</div>
        ${analytics.monthly.map((m) => `
          <div class="ai-bar-row">
            <span>${esc(m.month)}</span>
            <div class="ai-bar-track"><div class="ai-bar-fill" style="width:${Math.round((m.fieldRecordsSpecies / maxVal) * 100)}%"></div></div>
            <strong style="color:var(--brand-forest);text-align:left;">${m.fieldRecordsSpecies}</strong>
          </div>
        `).join('')}
      `;

      document.getElementById('aiRefsDirectory').innerHTML = (refsData.references || []).map((r) => `
        <a href="${esc(r.url)}" target="_blank" rel="noopener" style="color:var(--brand-teal);text-decoration:none;display:flex;justify-content:space-between;gap:0.5rem;padding:0.3rem 0;border-bottom:1px solid var(--border-hairline);">
          <span>${esc(r.nameAr)}</span>
          <span style="color:var(--brand-sand);">↗</span>
        </a>
      `).join('');
    } catch {
      statusEl.innerHTML = `<span class="ai-status-dot" style="background:#DA7A28;"></span><span>تعذر الوصول لخادم Cloud Run حالياً</span>`;
    }
  }

  async function submitQuery(questionText) {
    const q = String(questionText || '').trim();
    if (!q && !pendingImage && !pendingAudio) return;

    sendBtn.disabled = true;
    sendBtn.textContent = 'جاري التحليل...';

    try {
      if (pendingImage) {
        const imgSnapshot = pendingImage;
        addUserMessage(q || `تحليل صورة طائر: ${imgSnapshot.fileName}`, `data:${imgSnapshot.mimeType};base64,${imgSnapshot.base64}`);
        clearAttachment();
        const res = await fetch(`${API_BASE}/api/identify-image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: imgSnapshot.base64, mimeType: imgSnapshot.mimeType, notes: q })
        });
        const data = await res.json();
        if (data.status === 'identified' && data.result) {
          const r = data.result;
          addAssistantCard({
            title: r.canIdentify ? `${r.nameAr || 'نتيجة التعرف البصري'} (${r.scientific || ''})` : 'تعذر الجزم بالنوع من الصورة',
            localStatus: data.localDatabaseStatus?.recordedInDibba
              ? `موثق في دبا (#${data.localDatabaseStatus.number})`
              : 'غير مدرج ضمن الـ 55 نوعاً الحالية',
            summary: r.canIdentify
              ? `درجة الثقة: ${r.confidence || 'غير محددة'} · الفصيلة: ${r.family || 'غير محددة'} · الاسم الإنجليزي: ${r.nameEn || ''}`
              : (r.photoQualityNote || 'يرجى رفع صورة أوضح أو بزاوية إضافية لإظهار المنقار والريش بوضوح.'),
            details: [
              ...(r.diagnosticMarks || []).map((m) => `علامة تشخيصية: ${m}`),
              r.similarSpecies?.length ? `أنواع مشابهة: ${r.similarSpecies.join('، ')}` : null,
              r.distinctionNotes ? `فروق التمييز: ${r.distinctionNotes}` : null
            ].filter(Boolean),
            disclaimer: data.disclaimer,
            references: data.references
          });
        } else {
          addAssistantCard({
            title: data.title || 'تحليل الصورة',
            localStatus: 'رؤية حاسوبية — بانتظار مفتاح Gemini',
            summary: data.message || data.error || 'تعذر تحليل الصورة.',
            disclaimer: data.disclaimer,
            references: data.references
          });
        }
        return;
      }

      if (pendingAudio) {
        const aud = pendingAudio;
        addUserMessage(q || `تحليل تسجيل صوتي: ${aud.fileName}`);
        clearAttachment();
        const res = await fetch(`${API_BASE}/api/analyze-audio`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(aud)
        });
        const data = await res.json();
        addAssistantCard({
          title: data.title,
          localStatus: 'بنية صوتية جاهزة',
          summary: data.message,
          details: [`يمكنك الاستماع ومقارنة الـ ${data.availableReferenceCalls || 55} تسجيلاً مرجعياً موثّقاً في صفحة مكتبة الأصوات.`],
          references: data.references
        });
        return;
      }

      addUserMessage(q);
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, mode: activeMode, history: chatHistory.slice(-8) })
      });
      const data = await res.json();
      if (!res.ok) {
        addAssistantCard({ title: 'تنبيه', summary: data.error || 'حدث خطأ أثناء معالجة السؤال.' });
      } else {
        chatHistory.push({ role: 'user', text: q });
        chatHistory.push({ role: 'model', text: data.aiNarrative || data.summary || data.title || '' });
        if (chatHistory.length > 16) chatHistory = chatHistory.slice(-16);
        addAssistantCard(data);
      }
    } catch {
      addAssistantCard({ title: 'تعذر الاتصال', summary: 'تعذر الاتصال بخادم رَفيف AI على Cloud Run. يرجى المحاولة لاحقاً.' });
    } finally {
      sendBtn.disabled = false;
      sendBtn.textContent = 'إرسال';
      activeMode = 'auto';
      document.querySelectorAll('.ai-shortcut-btn').forEach((b) => b.classList.remove('active'));
    }
  }

  /* Events */
  formEl.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = inputEl.value.trim();
    inputEl.value = '';
    submitQuery(q);
  });

  document.getElementById('aiShortcuts').addEventListener('click', (e) => {
    const btn = e.target.closest('.ai-shortcut-btn');
    if (!btn) return;
    document.querySelectorAll('.ai-shortcut-btn').forEach((b) => b.classList.toggle('active', b === btn));
    activeMode = btn.dataset.mode || 'auto';
    if (activeMode === 'vision') {
      imageInput.click();
      return;
    }
    if (btn.dataset.prompt) {
      submitQuery(btn.dataset.prompt);
    }
  });

  imageInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      alert('حجم الصورة يتجاوز الحد الأقصى (5 ميجابايت).');
      imageInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      pendingImage = { base64, mimeType: file.type, fileName: file.name, size: file.size };
      pendingAudio = null;
      previewImg.src = dataUrl;
      previewImg.style.display = 'block';
      attachName.textContent = file.name;
      attachMeta.textContent = `صورة جاهزة للتحليل (${Math.round(file.size / 1024)} KB)`;
      previewWrap.classList.add('visible');
    };
    reader.readAsDataURL(file);
  });

  audioInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    pendingAudio = { fileName: file.name, size: file.size, mimeType: file.type || 'audio/mpeg' };
    pendingImage = null;
    previewImg.style.display = 'none';
    attachName.textContent = file.name;
    attachMeta.textContent = `ملف صوتي (${Math.round(file.size / 1024)} KB)`;
    previewWrap.classList.add('visible');
  });

  clearAttachBtn.addEventListener('click', clearAttachment);
  newChatBtn.addEventListener('click', () => {
    clearAttachment();
    chatHistory = [];
    addWelcome();
  });

  document.getElementById('aiExportAnalyticsCsv').addEventListener('click', () => {
    if (!lastAnalytics) return;
    const rows = [
      ['Month', 'Field_Records_Species_Count', 'Expected_Species_Count'],
      ...lastAnalytics.monthly.map((m) => [m.month, m.fieldRecordsSpecies, m.expectedSpecies])
    ];
    const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = 'rafef-dibba-monthly-analytics.csv';
    a.click();
  });

  /* Init */
  addWelcome();
  loadHealthAndSidebar();

  const urlQ = new URLSearchParams(window.location.search).get('q');
  if (urlQ) {
    setTimeout(() => submitQuery(urlQ), 350);
  }
})();
