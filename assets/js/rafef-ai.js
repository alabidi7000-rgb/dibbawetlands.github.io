/**
 * رَفيف AI | RAFEF DIBBA AI ASSISTANT — Frontend Controller
 * Connects securely to the Serverless Backend API (zero API keys in browser).
 * Includes automatic per-device multi-thread conversation memory (localStorage).
 */
(function () {
  'use strict';

  const API_BASE = 'https://dibba-birds-website.vercel.app';
  const STORAGE_THREADS_KEY = 'rafef_ai_threads_v1';
  const STORAGE_ACTIVE_KEY = 'rafef_ai_active_v1';
  const MAX_THREADS = 20;
  const MAX_MSGS_PER_THREAD = 40;
  const esc = (s) => (window.RafefUI ? window.RafefUI.escapeHtml(s) : String(s ?? ''));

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

  const historyWrap = document.getElementById('aiHistoryWrap');
  const historyToggle = document.getElementById('aiHistoryToggle');
  const historyCountEl = document.getElementById('aiHistoryCount');
  const historyMenu = document.getElementById('aiHistoryMenu');
  const historyList = document.getElementById('aiHistoryList');
  const clearAllBtn = document.getElementById('aiClearAllBtn');

  let activeMode = 'auto';
  let pendingImage = null; // { base64, mimeType, fileName, size }
  let pendingAudio = null; // { fileName, size, mimeType }
  let lastAnalytics = null;
  let chatHistory = []; // multi-turn conversational memory sent to Gemini
  let threads = [];
  let activeThreadId = null;

  /* ---------- Persistent Local Memory Helpers ---------- */
  function loadThreads() {
    try {
      const raw = localStorage.getItem(STORAGE_THREADS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((t) => t && t.id && Array.isArray(t.messages)) : [];
    } catch {
      return [];
    }
  }

  function saveThreads() {
    try {
      const trimmed = threads
        .slice()
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .slice(0, MAX_THREADS);
      threads = trimmed;
      localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(threads));
      if (activeThreadId) {
        localStorage.setItem(STORAGE_ACTIVE_KEY, activeThreadId);
      } else {
        localStorage.removeItem(STORAGE_ACTIVE_KEY);
      }
    } catch {
      // Ignore quota errors gracefully
    }
    renderHistoryMenu();
  }

  function getActiveThread() {
    return threads.find((t) => t.id === activeThreadId) || null;
  }

  function ensureActiveThread(firstTitleText) {
    let t = getActiveThread();
    if (!t) {
      const id = 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const cleanTitle = String(firstTitleText || 'محادثة جديدة').trim().slice(0, 48);
      t = { id, title: cleanTitle || 'محادثة جديدة', updatedAt: Date.now(), messages: [] };
      threads.unshift(t);
      activeThreadId = id;
    }
    return t;
  }

  function recordMessage(role, entry) {
    const t = ensureActiveThread(role === 'user' ? entry.text : 'محادثة');
    if (role === 'user' && (!t.title || t.title === 'محادثة جديدة') && entry.text) {
      t.title = String(entry.text).trim().slice(0, 48);
    }
    t.messages.push({ role, ...entry, ts: Date.now() });
    if (t.messages.length > MAX_MSGS_PER_THREAD) {
      t.messages = t.messages.slice(-MAX_MSGS_PER_THREAD);
    }
    t.updatedAt = Date.now();
    saveThreads();
  }

  function rebuildChatHistoryFromThread(t) {
    chatHistory = [];
    if (!t || !Array.isArray(t.messages)) return;
    t.messages.forEach((m) => {
      if (m.role === 'user' && m.text) {
        chatHistory.push({ role: 'user', text: m.text });
      } else if (m.role === 'assistant' && m.payload) {
        const txt = m.payload.aiNarrative || m.payload.summary || m.payload.message || m.payload.title || '';
        if (txt) chatHistory.push({ role: 'model', text: txt });
      }
    });
    if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
  }

  function formatShortDate(ts) {
    if (!ts) return '';
    try {
      return new Intl.DateTimeFormat('ar-OM', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch {
      return '';
    }
  }

  function closeHistoryMenu() {
    if (!historyMenu || !historyToggle) return;
    historyMenu.classList.remove('open');
    historyToggle.setAttribute('aria-expanded', 'false');
  }

  function renderHistoryMenu() {
    if (!historyWrap || !historyList || !historyCountEl) return;
    const saved = threads.filter((t) => t.messages && t.messages.length > 0);
    historyCountEl.textContent = String(saved.length);
    if (!saved.length) {
      historyWrap.style.display = 'none';
      closeHistoryMenu();
      return;
    }
    historyWrap.style.display = '';
    historyList.innerHTML = saved.map((t) => `
      <div class="ai-history-item${t.id === activeThreadId ? ' active' : ''}" data-thread-id="${esc(t.id)}">
        <button type="button" class="ai-history-open" data-open-thread="${esc(t.id)}">
          <span class="ai-history-title">${esc(t.title || 'محادثة')}</span>
          <span class="ai-history-meta">${esc(formatShortDate(t.updatedAt))} · ${Math.ceil(t.messages.length / 2)} سؤال</span>
        </button>
        <button type="button" class="ai-history-del" data-del-thread="${esc(t.id)}" title="حذف المحادثة" aria-label="حذف المحادثة">×</button>
      </div>
    `).join('');
  }

  function openThread(id) {
    const t = threads.find((item) => item.id === id);
    if (!t) return;
    activeThreadId = t.id;
    try { localStorage.setItem(STORAGE_ACTIVE_KEY, activeThreadId); } catch {}
    rebuildChatHistoryFromThread(t);
    messagesEl.innerHTML = '';
    if (!t.messages.length) {
      addWelcome();
    } else {
      t.messages.forEach((m) => {
        if (m.role === 'user') {
          addUserMessage(m.text, null, false);
        } else if (m.role === 'assistant' && m.payload) {
          addAssistantCard(m.payload, false);
        }
      });
    }
    renderHistoryMenu();
    closeHistoryMenu();
  }

  function startNewChat() {
    clearAttachment();
    activeThreadId = null;
    chatHistory = [];
    try { localStorage.removeItem(STORAGE_ACTIVE_KEY); } catch {}
    addWelcome();
    renderHistoryMenu();
    closeHistoryMenu();
    if (inputEl) inputEl.focus();
  }

  /* ---------- Rendering Helpers ---------- */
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

  function addUserMessage(text, imgSrc, persist = true) {
    const emptyState = messagesEl.querySelector('.ai-empty-state');
    if (emptyState) emptyState.remove();
    const div = document.createElement('div');
    div.className = 'ai-msg ai-msg-user';
    div.innerHTML = `
      ${imgSrc ? `<img src="${imgSrc}" alt="صورة مرفوعة" style="max-width:220px;border-radius:8px;margin-bottom:0.5rem;display:block;">` : ''}
      <div>${esc(text)}</div>
    `;
    messagesEl.appendChild(div);
    scrollToBottom();
    if (persist) {
      recordMessage('user', { text });
    }
  }

  function addAssistantCard(payload, persist = true) {
    const div = document.createElement('article');
    div.className = 'ai-msg ai-msg-assistant';

    const isGemini = Boolean(payload.aiNarrative);
    const title = isGemini ? 'رَفيف AI' : (payload.title || 'رَفيف AI');
    const localBadge = !isGemini && payload.localStatus ? `<span class="ai-local-badge">${esc(payload.localStatus)}</span>` : '';
    const mainText = payload.aiNarrative || payload.summary || payload.message || '';

    const detailsHtml = !isGemini && Array.isArray(payload.details) && payload.details.length
      ? `<ul class="ai-ans-list">${payload.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>`
      : '';

    const tableHtml = !isGemini && payload.table && payload.table.headers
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
        <button type="button" class="btn btn-outline btn-sm ai-copy-btn">نسخ</button>
        ${typeof window.speechSynthesis !== 'undefined' ? '<button type="button" class="btn btn-outline btn-sm ai-speak-btn">🔊 استمع</button>' : ''}
      </div>
    `;

    const plainForActions = [mainText, ...(isGemini ? [] : (payload.details || []))].filter(Boolean).join('\n');
    const copyBtn = div.querySelector('.ai-copy-btn');
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(plainForActions);
        copyBtn.textContent = 'تم النسخ ✓';
        setTimeout(() => { copyBtn.textContent = 'نسخ'; }, 1800);
      } catch {}
    });

    const speakBtn = div.querySelector('.ai-speak-btn');
    if (speakBtn && typeof window.speechSynthesis !== 'undefined') {
      speakBtn.addEventListener('click', () => {
        if (speakBtn.dataset.speaking === '1') {
          window.speechSynthesis.cancel();
          speakBtn.dataset.speaking = '0';
          speakBtn.textContent = '🔊 استمع';
          return;
        }
        window.speechSynthesis.cancel();
        document.querySelectorAll('.ai-speak-btn[data-speaking="1"]').forEach((b) => {
          b.dataset.speaking = '0';
          b.textContent = '🔊 استمع';
        });
        const cleanText = plainForActions.replace(/[*#_`]/g, '').replace(/\s+/g, ' ').trim();
        if (!cleanText) return;
        const utter = new SpeechSynthesisUtterance(cleanText);
        utter.lang = 'ar-SA';
        const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
        const arVoice = voices.find((v) => /^ar/i.test(v.lang));
        if (arVoice) utter.voice = arVoice;
        speakBtn.dataset.speaking = '1';
        speakBtn.textContent = '⏹ إيقاف';
        utter.onend = utter.onerror = () => {
          speakBtn.dataset.speaking = '0';
          speakBtn.textContent = '🔊 استمع';
        };
        window.speechSynthesis.speak(utter);
      });
    }

    const emptyState = messagesEl.querySelector('.ai-empty-state');
    if (emptyState) emptyState.remove();
    messagesEl.appendChild(div);
    scrollToBottom();

    if (persist) {
      // Save compact copy (strip any bulky non-essential fields)
      const compactPayload = {
        title: payload.title,
        aiNarrative: payload.aiNarrative,
        localStatus: payload.localStatus,
        summary: payload.summary,
        message: payload.message,
        details: payload.details,
        table: payload.table,
        matchedSpecies: payload.matchedSpecies,
        disclaimer: payload.disclaimer,
        references: payload.references
      };
      recordMessage('assistant', { payload: compactPayload });
    }
  }

  function addWelcome() {
    messagesEl.innerHTML = `
      <div class="ai-empty-state" style="text-align:center;padding:3rem 1rem;color:var(--ink-muted);font-family:var(--font-display);font-size:1.35rem;">
        كيف يمكنني مساعدتك اليوم؟
      </div>
    `;
  }

  async function loadHealthAndSidebar() {
    fetch(`${API_BASE}/api/health`).catch(() => {});
  }

  async function submitQuery(questionText) {
    const q = String(questionText || '').trim();
    if (!q && !pendingImage && !pendingAudio) return;

    sendBtn.disabled = true;
    sendBtn.textContent = 'جاري التحليل...';

    try {
      if (pendingImage) {
        const imgSnapshot = pendingImage;
        const label = q || `تحليل صورة طائر: ${imgSnapshot.fileName}`;
        addUserMessage(label, `data:${imgSnapshot.mimeType};base64,${imgSnapshot.base64}`);
        clearAttachment();
        const res = await fetch(`${API_BASE}/api/identify-image`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: imgSnapshot.base64, mimeType: imgSnapshot.mimeType, notes: q })
        });
        const data = await res.json();
        if (data.status === 'identified' && data.result) {
          const r = data.result;
          const cardPayload = {
            title: r.canIdentify ? `${r.nameAr || 'نتيجة التعرف البصري'} (${r.scientific || ''})` : 'تعذر الجزم بالنوع من الصورة',
            localStatus: data.localDatabaseStatus?.recordedInDibba
              ? `موثق في دبا (#${data.localDatabaseStatus.number})`
              : 'غير مدرج ضمن الـ 76 نوعاً الحالية',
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
          };
          chatHistory.push({ role: 'user', text: label });
          chatHistory.push({ role: 'model', text: `${cardPayload.title} — ${cardPayload.summary}` });
          if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
          addAssistantCard(cardPayload);
        } else {
          addAssistantCard({
            title: data.title || 'تحليل الصورة',
            localStatus: 'رؤية حاسوبية',
            summary: data.message || data.error || 'تعذر تحليل الصورة.',
            disclaimer: data.disclaimer,
            references: data.references
          });
        }
        return;
      }

      if (pendingAudio) {
        const aud = pendingAudio;
        const label = q || `تحليل تسجيل صوتي: ${aud.fileName}`;
        addUserMessage(label);
        clearAttachment();
        const res = await fetch(`${API_BASE}/api/identify-audio`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64: aud.base64, mimeType: aud.mimeType, notes: q })
        });
        const data = await res.json();
        if (data.status === 'identified' && data.result) {
          const r = data.result;
          const cardPayload = {
            title: r.canIdentify ? `${r.nameAr || 'نتيجة التعرف الصوتي'} (${r.scientific || ''})` : 'تعذر الجزم بالنوع من التسجيل الصوتي',
            localStatus: data.localDatabaseStatus?.recordedInDibba
              ? `موثق في دبا (#${data.localDatabaseStatus.number})`
              : 'غير مدرج ضمن الـ 76 نوعاً الحالية',
            summary: r.canIdentify
              ? `${r.quickSummary || ''} · درجة الثقة: ${r.confidencePercent ? r.confidencePercent + '% · ' : ''}${r.confidence || ''} · نوع النداء: ${r.callTypeAr || 'غير محدد'}`
              : (r.audioQualityNote || 'يرجى رفع تسجيل أوضح لصوت الطائر بعيداً عن الضوضاء.'),
            details: [
              ...(r.acousticBreakdown || []).map((a) => `${a.partAr}: ${a.observationAr}`),
              r.distinctionNotes ? `نصيحة التمييز: ${r.distinctionNotes}` : null
            ].filter(Boolean),
            disclaimer: data.disclaimer,
            references: data.references
          };
          chatHistory.push({ role: 'user', text: label });
          chatHistory.push({ role: 'model', text: `${cardPayload.title} — ${cardPayload.summary}` });
          if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
          addAssistantCard(cardPayload);
        } else {
          addAssistantCard({
            title: data.title || 'تحليل الصوت',
            localStatus: 'التحليل الصوتي',
            summary: data.error || data.message || 'تعذر تحليل التسجيل الصوتي حالياً.',
            references: data.references
          });
        }
        return;
      }

      addUserMessage(q);
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: q, mode: activeMode, history: chatHistory.slice(-10) })
      });
      const data = await res.json();
      if (!res.ok) {
        addAssistantCard({ title: 'تنبيه', summary: data.error || 'حدث خطأ أثناء معالجة السؤال.' }, false);
      } else {
        chatHistory.push({ role: 'user', text: q });
        chatHistory.push({ role: 'model', text: data.aiNarrative || data.summary || data.title || '' });
        if (chatHistory.length > 20) chatHistory = chatHistory.slice(-20);
        addAssistantCard(data);
      }
    } catch {
      addAssistantCard({ title: 'تعذر الاتصال', summary: 'تعذر الاتصال بخادم رَفيف AI حالياً. يرجى المحاولة لاحقاً.' }, false);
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

  if (historyToggle && historyMenu) {
    historyToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !historyMenu.classList.contains('open');
      historyMenu.classList.toggle('open', willOpen);
      historyToggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!historyWrap.contains(e.target)) closeHistoryMenu();
    });
  }

  if (historyList) {
    historyList.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-del-thread]');
      if (delBtn) {
        e.stopPropagation();
        const delId = delBtn.dataset.delThread;
        threads = threads.filter((t) => t.id !== delId);
        if (activeThreadId === delId) {
          activeThreadId = threads[0]?.id || null;
          if (activeThreadId) {
            saveThreads();
            openThread(activeThreadId);
          } else {
            saveThreads();
            startNewChat();
          }
        } else {
          saveThreads();
        }
        return;
      }
      const openBtn = e.target.closest('[data-open-thread]');
      if (openBtn) {
        openThread(openBtn.dataset.openThread);
      }
    });
  }

  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', () => {
      threads = [];
      activeThreadId = null;
      chatHistory = [];
      try {
        localStorage.removeItem(STORAGE_THREADS_KEY);
        localStorage.removeItem(STORAGE_ACTIVE_KEY);
      } catch {}
      addWelcome();
      renderHistoryMenu();
      closeHistoryMenu();
    });
  }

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
    if (file.size > 4.2 * 1024 * 1024) {
      alert('حجم الملف الصوتي يتجاوز 4 ميجابايت. يرجى اختيار مقطع أقصر.');
      audioInput.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.split(',')[1] || '';
      pendingAudio = { base64, fileName: file.name, size: file.size, mimeType: file.type || 'audio/mpeg' };
      pendingImage = null;
      previewImg.style.display = 'none';
      attachName.textContent = file.name;
      attachMeta.textContent = `ملف صوتي جاهز للتحليل (${Math.round(file.size / 1024)} KB)`;
      previewWrap.classList.add('visible');
    };
    reader.readAsDataURL(file);
  });

  clearAttachBtn.addEventListener('click', clearAttachment);
  newChatBtn.addEventListener('click', startNewChat);

  /* ---------- Voice Input (Microphone: Live Web Speech API + Gemini Fallback) ---------- */
  const micBtn = document.getElementById('aiMicBtn');
  const voiceStatusEl = document.getElementById('aiVoiceStatus');
  const SpeechRecCls = window.SpeechRecognition || window.webkitSpeechRecognition;

  let isVoiceListening = false;
  let speechRec = null;
  let fallbackRec = null;
  let fallbackStream = null;
  let fallbackChunks = [];

  function setVoiceUi(listening, statusText) {
    isVoiceListening = listening;
    if (micBtn) {
      micBtn.classList.toggle('is-listening', listening);
      micBtn.setAttribute('aria-pressed', listening ? 'true' : 'false');
      micBtn.title = listening ? 'إيقاف الاستماع' : 'تحدّث بالميكروفون';
    }
    if (voiceStatusEl) {
      if (statusText) {
        voiceStatusEl.textContent = statusText;
        voiceStatusEl.style.display = 'flex';
      } else {
        voiceStatusEl.style.display = 'none';
      }
    }
  }

  function stopVoiceCapture() {
    if (speechRec) {
      try { speechRec.stop(); } catch {}
      speechRec = null;
    }
    if (fallbackRec && fallbackRec.state !== 'inactive') {
      try { fallbackRec.stop(); } catch {}
    }
    if (fallbackStream) {
      fallbackStream.getTracks().forEach((t) => t.stop());
      fallbackStream = null;
    }
    setVoiceUi(false, '');
  }

  async function startFallbackVoiceRecord() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      alert('المتصفح الحالي لا يدعم التحدث بالميكروفون.');
      return;
    }
    try {
      fallbackStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = preferred.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      fallbackRec = chosenMime ? new MediaRecorder(fallbackStream, { mimeType: chosenMime }) : new MediaRecorder(fallbackStream);
      fallbackChunks = [];

      fallbackRec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) fallbackChunks.push(ev.data);
      };
      fallbackRec.onstop = async () => {
        const chunks = fallbackChunks.slice();
        fallbackChunks = [];
        if (fallbackStream) {
          fallbackStream.getTracks().forEach((t) => t.stop());
          fallbackStream = null;
        }
        if (!chunks.length) {
          setVoiceUi(false, '');
          return;
        }
        const mimeType = fallbackRec.mimeType || chosenMime || 'audio/webm';
        const blob = new Blob(chunks, { type: mimeType });
        setVoiceUi(false, '⏳ جارٍ تحويل صوتك إلى نص...');
        try {
          const base64 = await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onerror = () => reject(new Error('تعذر قراءة الصوت'));
            r.onload = () => resolve(String(r.result || '').split(',')[1] || '');
            r.readAsDataURL(blob);
          });
          const resp = await fetch(`${API_BASE}/api/transcribe-audio`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType })
          });
          const data = await resp.json();
          setVoiceUi(false, '');
          const text = String(data.transcript || '').trim();
          if (text) {
            inputEl.value = '';
            submitQuery(text);
          } else {
            alert('لم يتم التقاط كلام واضح. جرّب التحدث بصوت أوضح قرب الميكروفون.');
          }
        } catch {
          setVoiceUi(false, '');
          alert('تعذر تحويل الصوت إلى نص حالياً.');
        }
      };

      fallbackRec.start(250);
      setVoiceUi(true, '🎙️ أستمع إليك الآن… اضغط الميكروفون مرة أخرى للإرسال');
    } catch {
      stopVoiceCapture();
      alert('تعذر الوصول إلى الميكروفون. يرجى السماح بصلاحية الميكروفون في المتصفح.');
    }
  }

  function startSpeechRecognition() {
    let finalTranscript = '';
    const rec = new SpeechRecCls();
    speechRec = rec;
    rec.lang = 'ar-OM';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      setVoiceUi(true, '🎙️ أستمع إليك الآن… تحدّث بسؤالك');
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const t = event.results[i][0]?.transcript || '';
        if (event.results[i].isFinal) finalTranscript += t + ' ';
        else interim += t;
      }
      inputEl.value = (finalTranscript + interim).trim();
    };

    rec.onerror = (ev) => {
      speechRec = null;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        setVoiceUi(false, '');
        alert('يرجى السماح للمتصفح بالوصول إلى الميكروفون للتحدث مع رَفيف AI.');
        return;
      }
      if (ev.error === 'no-speech') {
        setVoiceUi(false, '');
        return;
      }
      // Graceful fallback to Gemini transcription if browser speech service fails
      setVoiceUi(false, '');
      startFallbackVoiceRecord();
    };

    rec.onend = () => {
      const captured = (finalTranscript || inputEl.value || '').trim();
      speechRec = null;
      setVoiceUi(false, '');
      if (captured) {
        inputEl.value = '';
        submitQuery(captured);
      }
    };

    try {
      rec.start();
    } catch {
      speechRec = null;
      startFallbackVoiceRecord();
    }
  }

  if (micBtn) {
    micBtn.addEventListener('click', () => {
      if (typeof window.speechSynthesis !== 'undefined') {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      if (isVoiceListening) {
        if (speechRec) {
          try { speechRec.stop(); } catch {}
        } else if (fallbackRec && fallbackRec.state !== 'inactive') {
          try { fallbackRec.stop(); } catch {}
        } else {
          stopVoiceCapture();
        }
        return;
      }
      if (SpeechRecCls) {
        startSpeechRecognition();
      } else {
        startFallbackVoiceRecord();
      }
    });
  }

  /* Init: Restore saved device memory or start fresh for ?q= deep links */
  threads = loadThreads();
  renderHistoryMenu();
  loadHealthAndSidebar();

  const urlQ = new URLSearchParams(window.location.search).get('q');
  if (urlQ) {
    // Deep link from a species page starts a fresh thread while preserving past threads
    activeThreadId = null;
    chatHistory = [];
    addWelcome();
    setTimeout(() => submitQuery(urlQ), 350);
  } else {
    let savedActive = null;
    try { savedActive = localStorage.getItem(STORAGE_ACTIVE_KEY); } catch {}
    const target = threads.find((t) => t.id === savedActive) || threads[0];
    if (target && target.messages && target.messages.length) {
      openThread(target.id);
    } else {
      addWelcome();
    }
  }
})();
