/**
 * RAFEF AI ASSISTANT (رَفيف AI) — Cloud Run Backend API
 * Zero-dependency Node.js 22 service:
 * - Grounded Arabic RAG over RAFEF verified knowledge-index.json (55 species, 5 comparisons, 5 habitats, 9 references)
 * - Optional Gemini 2.5 Flash LLM & Multimodal Vision when GEMINI_API_KEY is set on server (never exposed to browser)
 * - Real statistical analytics & CSV data endpoints
 * - Rate limiting, CORS allowlist, strict MIME/size validation
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8080);
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';

const KB = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/knowledge-index.json'), 'utf8'));

/* ---------------- Security: CORS & Rate Limiting ---------------- */
const ALLOWED_ORIGINS = [
  'https://dibbawetlands.github.io',
  'https://alabidi7000-rgb.github.io'
];

function isOriginAllowed(origin) {
  if (!origin) return true;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.(run\.app|cloud\.run)$/i.test(origin)) return true;
  return false;
}

const rateBuckets = new Map();
const RATE_LIMIT = 35; // requests per minute per IP
const RATE_WINDOW_MS = 60_000;

function checkRateLimit(ip) {
  const now = Date.now();
  const rec = rateBuckets.get(ip) || { count: 0, resetAt: now + RATE_WINDOW_MS };
  if (now > rec.resetAt) {
    rec.count = 0;
    rec.resetAt = now + RATE_WINDOW_MS;
  }
  rec.count += 1;
  rateBuckets.set(ip, rec);
  if (rateBuckets.size > 2000) rateBuckets.clear();
  return rec.count <= RATE_LIMIT;
}

function sendJson(res, status, data, origin) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  };
  if (origin && isOriginAllowed(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

function readJsonBody(req, maxBytes = 7 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

/* ---------------- Arabic Normalization & Retrieval ---------------- */
function normalizeAr(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'ما', 'هي', 'هو', 'هل', 'في', 'من', 'عن', 'على', 'الى', 'مع', 'بين', 'هذا', 'هذه',
  'التي', 'الذي', 'التي', 'ان', 'او', 'و', 'الفرق', 'مقارنه', 'قارن', 'طيور', 'طائر',
  'دبا', 'ولايه', 'عمان', 'سلطنه', 'اعطني', 'اخبرني', 'اريد', 'كيف', 'متى', 'اين', 'كم',
  'the', 'is', 'are', 'of', 'in', 'to', 'and', 'vs', 'compare', 'bird', 'birds', 'dibba'
]);

function searchSpecies(query, limit = 6) {
  const qNorm = normalizeAr(query);
  const tokens = qNorm.split(' ').filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  if (!tokens.length) return [];

  const scored = KB.species.map((sp) => {
    let score = 0;
    const nameArN = normalizeAr(sp.nameAr);
    const altN = normalizeAr(sp.altNames || '');
    const sciN = normalizeAr(sp.scientific);
    const enN = normalizeAr(sp.nameEn);
    const famN = normalizeAr(sp.family);

    if (qNorm.includes(nameArN) && nameArN.length >= 4) score += 25;
    if (qNorm.includes(sciN)) score += 30;
    if (qNorm.includes(enN)) score += 25;

    for (const tok of tokens) {
      if (nameArN.includes(tok)) score += 10;
      else if (altN.includes(tok)) score += 8;
      else if (sciN.includes(tok) || enN.includes(tok)) score += 9;
      else if (famN.includes(tok)) score += 5;
      else if (sp._search.includes(tok)) score += 2;
    }
    return { sp, score };
  }).filter((x) => x.score > 0);

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.sp);
}

function computeAnalytics() {
  const totalSpecies = KB.species.length;
  const withPlates = KB.species.filter((b) => Boolean(b.plate)).length;
  const withAudio = KB.species.filter((b) => Boolean(b.audio)).length;

  const byGroup = KB.groups.map((g) => ({
    id: g.id,
    label: g.label,
    count: KB.species.filter((b) => b.group === g.id).length
  }));

  const iucnMap = {};
  const familyMap = {};
  const residencyMap = {};
  const monthlyField = Array(12).fill(0);
  const monthlyExpected = Array(12).fill(0);

  for (const b of KB.species) {
    const code = b.iucnCode || 'LC';
    iucnMap[code] = (iucnMap[code] || 0) + 1;
    const fam = b.family || 'غير محدد';
    familyMap[fam] = (familyMap[fam] || 0) + 1;
    const st = b.statusKey || 'other';
    residencyMap[st] = (residencyMap[st] || 0) + 1;
    (b.months || []).forEach((v, idx) => {
      if (v === 2) monthlyField[idx] += 1;
      else if (v === 1) monthlyExpected[idx] += 1;
    });
  }

  const topFamilies = Object.entries(familyMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([family, count]) => ({ family, count }));

  const threatened = KB.species
    .filter((b) => ['nt', 'vu', 'en', 'cr'].includes(b.iucnLevel))
    .map((b) => ({ id: b.id, number: b.number, nameAr: b.nameAr, scientific: b.scientific, iucnCode: b.iucnCode, iucnLabel: b.iucnLabel }));

  return {
    updatedAt: KB.generatedAt,
    source: 'قاعدة بيانات منصة رفيف (data.js)',
    totalSpecies,
    withPlates,
    withAudio,
    byGroup,
    iucn: iucnMap,
    threatened,
    residency: residencyMap,
    topFamilies,
    monthly: KB.monthsAr.map((m, i) => ({
      month: m,
      fieldRecordsSpecies: monthlyField[i],
      expectedSpecies: monthlyExpected[i]
    })),
    annualArchive: KB.observationsArchive
  };
}

function pickRefs(ids) {
  return ids.map((id) => KB.references.find((r) => r.id === id)).filter(Boolean);
}

function classifyDomain(qNorm) {
  if (/(2023|2024|2025|2026|احصا|عدد الانواع|عدد الافراد|سجلات الرصد|تحليل بيانات|الاكثر تسجيلا|موسميه التواجد)/.test(qNorm)) return 'analytics';
  if (/(فرق|قارن|مقارن|مقابل|يشبه|تمييز|شبه)/.test(qNorm)) return 'comparison';
  if (/(موئل|موائل|قرم|خور|اخوار|شاطئ|سبخ|طين|رطب|بحر|تهديد|حمايه البيئ|لافقار|قشري)/.test(qNorm)) return 'habitats';
  if (/(صوت|نداء|تغريد|تسجيل|اصوات)/.test(qNorm)) return 'audio';
  if (/(اختبار|سؤال|غريب|حقيقه|منقار|ارجل|اجنح|تعليم|طلاب|بسط)/.test(qNorm)) return 'educational';
  if (/(دليل|كتاب|اصدار|صفحه|مرجع|مراجع)/.test(qNorm)) return 'guide_search';
  return 'species';
}

/* ---------------- Grounded RAG Responder (Deterministic + Optional Gemini) ---------------- */
function buildGroundedResponse(question, modeHint) {
  const qNorm = normalizeAr(question);
  const domain = modeHint && modeHint !== 'auto' ? modeHint : classifyDomain(qNorm);
  const matched = searchSpecies(question, 6);
  const analytics = computeAnalytics();

  // 1. Comparison intent
  if (domain === 'comparison') {
    const matchedComp = KB.comparisons.find((c) => {
      const spA = KB.species.find((s) => s.id === c.speciesA);
      const spB = KB.species.find((s) => s.id === c.speciesB);
      const hitA = spA && (qNorm.includes(normalizeAr(spA.nameAr)) || matched.some((m) => m.id === spA.id));
      const hitB = spB && (qNorm.includes(normalizeAr(spB.nameAr)) || matched.some((m) => m.id === spB.id));
      return hitA && hitB;
    });

    if (matchedComp) {
      const a = KB.species.find((s) => s.id === matchedComp.speciesA);
      const b = KB.species.find((s) => s.id === matchedComp.speciesB);
      return {
        domain: 'comparison',
        title: matchedComp.title,
        localStatus: 'مرصود وموثق في دليل منصة رفيف',
        summary: matchedComp.guideText,
        details: [
          `الفروق السريعة من بطاقة «يشبه ماذا؟»: ${matchedComp.summary}`,
          `يمكنك معاينة الصور المتجاورة ولوحات التعرف مباشرةً في صفحة المقارنات العلمية.`
        ],
        table: {
          headers: ['المعيار', `${a.nameAr} (${a.scientific})`, `${b.nameAr} (${b.scientific})`],
          rows: [
            ['الطول', a.length, b.length],
            ['الفصيلة', a.family, b.family],
            ['حالة التواجد في دبا', a.residency, b.residency],
            ['حالة الحفظ (IUCN)', `${a.iucnLabel} (${a.iucnCode})`, `${b.iucnLabel} (${b.iucnCode})`],
            ['الغذاء', a.diet, b.diet]
          ]
        },
        matchedSpecies: [a, b].map((s) => ({ id: s.id, number: s.number, nameAr: s.nameAr, nameEn: s.nameEn, scientific: s.scientific, photo: s.photo })),
        references: pickRefs(['rafef-dibba-guide', 'avilist', 'cornell']),
        updatedAt: KB.generatedAt
      };
    }

    if (matched.length >= 2) {
      const [a, b] = matched;
      return {
        domain: 'comparison',
        title: `مقارنة علمية: ${a.nameAr} مقابل ${b.nameAr}`,
        localStatus: 'مقارنة مستخلصة من قاعدة بيانات منصة رفيف',
        summary: `فيما يلي أبرز الفروق الموثّقة بين ${a.nameAr} (${a.scientific}) و${b.nameAr} (${b.scientific}) وفق بيانات منصة رفيف.`,
        details: [
          `${a.nameAr}: ${a.description}`,
          `${b.nameAr}: ${b.description}`
        ],
        table: {
          headers: ['المعيار', `${a.nameAr} (#${a.number})`, `${b.nameAr} (#${b.number})`],
          rows: [
            ['الاسم العلمي', a.scientific, b.scientific],
            ['الطول', a.length, b.length],
            ['الفصيلة', a.family, b.family],
            ['حالة التواجد في دبا', a.residency, b.residency],
            ['حالة الحفظ (IUCN)', `${a.iucnLabel} (${a.iucnCode})`, `${b.iucnLabel} (${b.iucnCode})`],
            ['الغذاء', a.diet, b.diet]
          ]
        },
        matchedSpecies: [a, b].map((s) => ({ id: s.id, number: s.number, nameAr: s.nameAr, nameEn: s.nameEn, scientific: s.scientific, photo: s.photo })),
        references: pickRefs(['rafef-dibba-guide', 'avilist', 'birdlife']),
        updatedAt: KB.generatedAt
      };
    }
  }

  // 2. Analytics & monitoring data intent
  if (domain === 'analytics') {
    const asksYears = /(2023|2024|2025|2026|سنو|سنه|افراد|مشاهد)/.test(qNorm);
    const details = [
      `إجمالي الأنواع الموثّقة حالياً في قاعدة بيانات منصة رفيف: ${analytics.totalSpecies} نوعاً موزّعة على 3 مجموعات (البلشونات: 10، الخواضة الساحلية: 32، الطيور البحرية والنوارس والخراشن: 13).`,
      `الأنواع القريبة أو المعرضة للخطر عالمياً (NT / VU) ضمن القائمة الحالية: ${analytics.threatened.length} أنواع (${analytics.threatened.map((t) => `${t.nameAr} [${t.iucnCode}]`).join('، ')}).`,
      `ملاحظة منهجية: يفرّق النظام بدقة بين «عدد الأنواع» (التنوع النوعي) و«عدد الأفراد» (الوفرة العددية) و«عدد المشاهدات» (تكرار الرصد).`
    ];
    if (asksYears) {
      details.push(`قيود البيانات السنوية: ${analytics.annualArchive.noteAr}`);
    }
    return {
      domain: 'analytics',
      title: 'تحليل بيانات قاعدة منصة رفيف',
      localStatus: 'بيانات فعلية من قاعدة منصة رفيف (بدون تقديرات افتراضية)',
      summary: `تضم قاعدة بيانات منصة رفيف حالياً ${analytics.totalSpecies} نوعاً موثقاً، منها ${analytics.withPlates} لوحة تعرف و${analytics.withAudio} تسجيلاً صوتياً موثقاً.`,
      details,
      table: {
        headers: ['المجموعة', 'عدد الأنواع الموثّقة'],
        rows: analytics.byGroup.map((g) => [g.label, String(g.count)])
      },
      matchedSpecies: [],
      references: pickRefs(['rafef-dibba-guide', 'iucn', 'oman-birds', 'ebird']),
      updatedAt: KB.generatedAt
    };
  }

  // 3. Habitats & biodiversity intent
  if (domain === 'habitats') {
    return {
      domain: 'habitats',
      title: 'الموائل الساحلية والأراضي الرطبة في ولاية دبا',
      localStatus: 'موثّق ضمن بيئات ولاية دبا + مرجع رامسار',
      summary: 'تتنوّع بيئات دبا الساحلية بين الأخوار الهادئة وأشجار القرم والمسطحات المدّية والطينية وتجمعات المياه المعالجة والسدود والحواف الصخرية المطلة على بحر عُمان.',
      details: KB.habitats.map((h) => `${h.title}: ${h.desc}`),
      matchedSpecies: matched.slice(0, 4).map((s) => ({ id: s.id, number: s.number, nameAr: s.nameAr, nameEn: s.nameEn, scientific: s.scientific, photo: s.photo })),
      references: pickRefs(['rafef-dibba-guide', 'ramsar', 'birdlife']),
      updatedAt: KB.generatedAt
    };
  }

  // 4. Audio intent
  if (domain === 'audio') {
    const sp = matched[0];
    if (sp) {
      return {
        domain: 'audio',
        title: `التسجيل الصوتي الموثّق: ${sp.nameAr} (${sp.scientific})`,
        localStatus: 'تسجيل مرجعي موثّق في مكتبة منصة رفيف',
        summary: `يتوفر تسجيل صوتي موثّق لـ ${sp.nameAr} في مكتبة الأصوات بمرجع ${sp.audioCredit || 'Xeno-canto'}.`,
        details: [
          `المسجِّل: ${sp.audioRecordist || 'غير محدد'} · الرخصة: ${sp.audioLicense || 'CC'}`,
          `للاستماع المباشر أو مقارنة التسجيلات، افتح صفحة النوع أو مكتبة الأصوات.`
        ],
        matchedSpecies: [{ id: sp.id, number: sp.number, nameAr: sp.nameAr, nameEn: sp.nameEn, scientific: sp.scientific, photo: sp.photo, audio: sp.audio }],
        references: pickRefs(['rafef-dibba-guide', 'xeno-canto', 'cornell']),
        updatedAt: KB.generatedAt
      };
    }
    return {
      domain: 'audio',
      title: 'مكتبة الأصوات والنداءات الموثّقة في منصة رفيف',
      localStatus: '55 تسجيلاً موثّقاً من Xeno-canto',
      summary: 'تضم المنصة 55 تسجيلاً صوتياً موثّقاً ومطابقاً للاسم العلمي لكل نوع، مع كامل بيانات المسجِّلين وتراخيص المشاع الإبداعي.',
      details: [
        'يمكنك رفع ملف صوتي عبر زر الصوت للتحقق من الجاهزية، أو البحث باسم أي طائر لعرض تسجيله المرجعي الموثّق.'
      ],
      matchedSpecies: [],
      references: pickRefs(['rafef-dibba-guide', 'xeno-canto', 'cornell']),
      updatedAt: KB.generatedAt
    };
  }

  // 5. Educational / Fun Facts intent
  if (domain === 'educational') {
    const sample = matched.length ? matched.slice(0, 3) : KB.species.filter((b) => b.funFact).slice(0, 3);
    return {
      domain: 'educational',
      title: 'المساعد التعليمي والتوعوي — حقائق علمية من طيور دبا',
      localStatus: 'مادة علمية مبسّطة من دليل منصة رفيف',
      summary: 'إليك مختارات علمية مبسّطة من سلوك وتكيّفات الطيور الموثّقة في سواحل وأراضي دبا الرطبة:',
      details: sample.map((s) => `${s.nameAr} (${s.scientific}): ${s.funFact || s.description}`),
      matchedSpecies: sample.map((s) => ({ id: s.id, number: s.number, nameAr: s.nameAr, nameEn: s.nameEn, scientific: s.scientific, photo: s.photo })),
      references: pickRefs(['rafef-dibba-guide', 'cornell', 'ramsar']),
      updatedAt: KB.generatedAt
    };
  }

  // 6. Specific species match
  if (matched.length > 0) {
    const sp = matched[0];
    const fieldMonths = (sp.months || []).map((v, i) => (v === 2 ? KB.monthsAr[i] : null)).filter(Boolean);
    const expectedMonths = (sp.months || []).map((v, i) => (v === 1 ? KB.monthsAr[i] : null)).filter(Boolean);
    const grp = KB.groups.find((g) => g.id === sp.group);

    return {
      domain: 'species',
      title: `${sp.nameAr} — ${sp.nameEn} (${sp.scientific})`,
      localStatus: 'مرصود وموثّق في قاعدة بيانات منصة رفيف',
      summary: sp.description,
      details: [
        `التصنيف المحلي: ${grp ? grp.label : 'الطيور'} · الفصيلة: ${sp.family} · الطول: ${sp.length}`,
        `حالة الحفظ العالمية (IUCN): ${sp.iucnLabel} (${sp.iucnCode}) · الاتجاه العالمي: ${sp.trend}`,
        `حالة التواجد في دبا: ${sp.residency}`,
        `أشهر السجل الميداني (${fieldMonths.length}): ${fieldMonths.length ? fieldMonths.join('، ') : 'لا يوجد شهر مسجّل ميدانياً بعد'}`,
        expectedMonths.length ? `أشهر الوجود المتوقع (${expectedMonths.length}): ${expectedMonths.join('، ')}` : null,
        `الغذاء: ${sp.diet}`,
        sp.funFact ? `لقطة لافتة: ${sp.funFact}` : null
      ].filter(Boolean),
      matchedSpecies: matched.slice(0, 3).map((s) => ({ id: s.id, number: s.number, nameAr: s.nameAr, nameEn: s.nameEn, scientific: s.scientific, photo: s.photo })),
      references: pickRefs(['rafef-dibba-guide', 'avilist', 'iucn', 'birdlife', 'oman-birds']),
      updatedAt: KB.generatedAt
    };
  }

  // 7. Not found in current 55-species database — honest anti-hallucination response!
  return {
    domain: 'general',
    title: 'نتيجة البحث في قاعدة معرفة منصة رفيف',
    localStatus: 'غير متوفر في قاعدة البيانات الحالية (55 نوعاً)',
    summary: 'لم يُعثر على تطابق مباشر لهذا الاستعلام ضمن الأنواع الـ 55 الموثّقة حالياً في قاعدة بيانات منصة رفيف (البلشونات 1–10، الخواضة الساحلية 32–63، الطيور البحرية والنوارس والخراشن 64–76).',
    details: [
      'التزاماً بقواعد الدقة العلمية، لا يُنشئ رَفيف AI سجلات رصد أو معلومات غير موثّقة.',
      'يمكنك تجربة البحث بالاسم العربي أو الإنجليزي أو العلمي (مثل: بلشون الصخر، أبو المغازل، خرشنة متوجة، Ardea cinerea)، أو استعراض المراجع العلمية المعتمدة أدناه للتحقق على مستوى سلطنة عُمان والعالم.'
    ],
    matchedSpecies: [],
    references: pickRefs(['rafef-dibba-guide', 'oman-birds', 'avilist', 'iucn', 'ebird']),
    updatedAt: KB.generatedAt
  };
}

async function enhanceWithGemini(question, grounded, history = []) {
  if (!GEMINI_API_KEY) return null;
  const sys = `أنت "رَفيف AI | RAFEF AI ASSISTANT"، خبير علمي متقدم في علم الطيور والحياة الفطرية والبيئات الساحلية والأراضي الرطبة، تعمل داخل منصة «منصة رفيف» بسلطنة عُمان.

أسلوبك ومعرفتك:
- أجب بأسلوب محادثة طبيعي، غني، ومفيد جداً (مثل ChatGPT وGemini) بلغة عربية فصحى سلسة وواضحة.
- أنت تملك معرفة علمية واسعة بكل الطيور في العالم وسلطنة عُمان (الجوارح، البوم، الرفراف، الطيور المغردة، الخواضة، البحرية، البلشونات، الهجرة، السلوك، التصوير، البيئة...) — فلا تقتصر إجابتك أبداً على الـ 55 نوعاً الموجودة في الموقع فقط!
- افهم سياق المحادثة السابقة بالكامل عند أسئلة المتابعة (مثل «معلومات أكثر عنها»، «أين أجدها؟»، «قارن بينهما»).
- اذكر الاسم العلمي باللاتينية والاسم الإنجليزي بجانب الاسم العربي.
- عند الحديث عن ولاية دبا: إذا كان النوع ضمن الـ 55 نوعاً الموثّقة في قاعدة بيانات «منصة رفيف» المرفقة، اذكر حالته المحلية الموثّقة؛ وإذا لم يكن مدرجاً بعد في الـ 55 نوعاً، قدّم إجابة علمية شاملة وممتعة عنه بشكل كامل، ثم أضف سطراً واحداً واضحاً أنه لم يُضف بعد إلى قاعدة الـ 55 نوعاً الموثّقة في دبا.
- ممنوع اختلاق أرقام إحصائية لسنوات رصد 2023–2026 (غير محمّلة بعد).`;

  // Build compact species summary for context (all 55 species names + residency so Gemini knows the full Dibba list!)
  const dibbaListSummary = KB.species
    .map((s) => `#${s.number} ${s.nameAr} (${s.scientific}): ${s.residency}`)
    .join(' | ');

  const contextMsg = `قاعدة بيانات منصة رفيف المحلية (55 نوعاً موثّقاً حتى الآن): ${dibbaListSummary}`;

  const contents = [];
  if (Array.isArray(history)) {
    for (const turn of history.slice(-8)) {
      if (!turn || !turn.text) continue;
      contents.push({
        role: turn.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(turn.text).slice(0, 1500) }]
      });
    }
  }
  contents.push({
    role: 'user',
    parts: [{ text: `${question}\n\n[مرجع داخلي للأنواع الموثّقة محلياً في دبا فقط — أجب بحرية علمية كاملة عن سؤال المستخدم ولا تتقيّد بهذه القائمة إذا كان السؤال أوسع]\n${contextMsg}` }]
  });

  const modelsToTry = [
    'gemini-flash-latest',
    'gemini-flash-lite-latest'
  ];

  const errs = [];
  for (const m of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sys }] },
              contents,
              generationConfig: { temperature: 0.35, maxOutputTokens: 1400 }
            })
          }
        );
        if (resp.ok) {
          const data = await resp.json();
          const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) return { text, modelUsed: m };
        } else {
          const errBody = await resp.text().catch(() => '');
          errs.push(`${m}#${attempt + 1}:HTTP_${resp.status}:${errBody.slice(0, 90)}`);
          if (resp.status === 503 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 700));
            continue;
          }
          break;
        }
      } catch (e) {
        errs.push(`${m}:NET:${e.message}`);
        break;
      }
    }
  }
  return { text: null, error: errs.join(' | ') };
}

const SCI_SYNONYMS_TO_DB = {
  'charadrius alexandrinus': 'anarhynchus alexandrinus',
  'charadrius leschenaultii': 'anarhynchus leschenaultii',
  'charadrius atrifrons': 'anarhynchus atrifrons',
  'charadrius mongolus': 'anarhynchus atrifrons',
  'larus ichthyaetus': 'ichthyaetus ichthyaetus',
  'larus hemprichii': 'ichthyaetus hemprichii',
  'larus genei': 'chroicocephalus genei',
  'larus ridibundus': 'chroicocephalus ridibundus',
  'sterna bengalensis': 'thalasseus bengalensis',
  'sterna bergii': 'thalasseus bergii',
  'sterna sandvicensis': 'thalasseus sandvicensis',
  'sterna anaethetus': 'onychoprion anaethetus',
  'sterna saundersi': 'sternula saundersi',
  'philomachus pugnax': 'calidris pugnax',
  'spatula clypeata': 'anas clypeata',
  'anas querquedula': 'spatula querquedula',
  'anthropoides virgo': 'grus virgo',
  'leucocarbo nigrogularis': 'phalacrocorax nigrogularis',
  'ardea ibis': 'bubulcus ibis',
  'casmerodius albus': 'ardea alba'
};

function findDibbaSpecies(scientific, nameAr) {
  if (scientific) {
    const clean = String(scientific).trim().toLowerCase();
    const mapped = SCI_SYNONYMS_TO_DB[clean] || clean;
    const exact = KB.species.find((s) => s.scientific.toLowerCase() === mapped || s.scientific.toLowerCase() === clean);
    if (exact) return exact;
  }
  if (nameAr) {
    const n = normalizeAr(nameAr);
    const hit = KB.species.find((s) => normalizeAr(s.nameAr) === n);
    if (hit) return hit;
  }
  return null;
}

async function handleImageIdentify(body) {
  const { imageBase64, mimeType, notes, habitat } = body || {};
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!imageBase64 || !allowedMimes.includes(mimeType)) {
    return { status: 400, payload: { error: 'يرجى رفع صورة صالحة بصيغة JPG أو PNG أو WEBP.' } };
  }
  const approxBytes = Math.ceil((imageBase64.length * 3) / 4);
  if (approxBytes > 5 * 1024 * 1024) {
    return { status: 413, payload: { error: 'حجم الصورة يتجاوز الحد المسموح به (5 ميجابايت).' } };
  }

  if (!GEMINI_API_KEY) {
    return {
      status: 200,
      payload: {
        status: 'vision_api_key_required',
        title: 'خدمة التعرف البصري على الصور جاهزة وبانتظار ربط مفتاح نموذج الرؤية',
        message: 'تم استلام الصورة والتحقق من صيغتها وحجمها بنجاح، لكن نموذج الرؤية الحاسوبية متعدد الوسائط (Gemini Vision) غير مفعّل بعد على الخادم.',
        disclaimer: 'تنبيه علمي: حتى بعد تفعيل الرؤية الحاسوبية، يُعد التعرف البصري مساعدة مبدئية ولا يُعتبر سجل رصد ميداني مؤكداً في دبا إلا بعد مراجعة المختص.',
        references: pickRefs(['rafef-dibba-guide', 'cornell', 'avilist'])
      }
    };
  }

  const visionPrompt = `أنت خبير عالمي في علم الطيور والتعرّف البصري (على غرار تطبيق Picture Bird وMerlin Bird ID) ومتخصص في طيور سلطنة عُمان وشبه الجزيرة العربية والعالم.
حلّل الصورة المرفقة بدقة علمية عالية.
الموئل المذكور من الراصد: ${habitat || 'غير محدد'}.
ملاحظات إضافية: ${notes || 'لا توجد'}.

أجب بصيغة JSON صالحة فقط بدون أي markdown أو نص خارج JSON وفق البنية التالية بدقة:
{
  "canIdentify": true,
  "isBird": true,
  "nameAr": "الاسم العربي المعتمد للنوع الأرجح",
  "nameEn": "English Common Name",
  "scientific": "Genus species",
  "family": "اسم الفصيلة بالعربية والإنجليزية",
  "order": "اسم الرتبة بالعربية",
  "confidence": "مرتفعة أو متوسطة أو منخفضة",
  "confidencePercent": 92,
  "plumageStage": "بالغ متكاثر / بالغ غير متكاثر / يافع / غير محدد",
  "quickSummary": "وصف موجز وشيّق للطائر وأبرز ما يميّزه في الصورة (جملتان)",
  "diagnosticBreakdown": [
    { "partAr": "المنقار", "observationAr": "وصف دقيق لشكل ولون المنقار الظاهر في الصورة" },
    { "partAr": "الرأس والعين", "observationAr": "وصف نمط الرأس والعين والرقبة" },
    { "partAr": "الريش والجناحان", "observationAr": "وصف ألوان الظهر والصدر والأجنحة" },
    { "partAr": "الأرجل والذيل", "observationAr": "وصف الأرجل أو الذيل إذا ظهرا في الصورة" }
  ],
  "diagnosticMarks": ["علامة تشخيصية مختصرة 1", "علامة 2", "علامة 3"],
  "alternatives": [
    {
      "nameAr": "اسم نوع بديل مشابه",
      "nameEn": "Alternative Name",
      "scientific": "Genus species",
      "confidencePercent": 15,
      "whyDiffers": "سبب استبعاده أو الفرق الدقيق بينه وبين النوع الأرجح"
    }
  ],
  "similarSpecies": ["نوع مشابه 1", "نوع مشابه 2"],
  "distinctionNotes": "نصيحة ميدانية عملية للتمييز بينه وبين أقرب الأنواع المشابهة",
  "photoQualityNote": "ملاحظة موجزة عن وضوح الصورة وزاويتها"
}
قواعد صارمة:
- إذا لم تكن الصورة لطائر أو كانت شديدة الضبابية بحيث يستحيل التعرّف، اجعل canIdentify=false وconfidencePercent=0 واشرح السبب في photoQualityNote ولا تخمّن نوعاً عشوائياً.
- أعطِ confidencePercent واقعياً (بين 0 و99).
- اذكر حتى 2 إلى 3 احتمالات بديلة واقعية (alternatives) إذا كانت هناك أنواع قريبة الشكل.`;

  const modelsToTry = ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.0-flash', 'gemini-flash-latest'];
  let raw = null;
  let modelUsed = null;
  const errs = [];

  for (const m of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      try {
        const genCfg = {
          temperature: 0.15,
          maxOutputTokens: 1100,
          responseMimeType: 'application/json'
        };
        if (m === 'gemini-2.5-flash') {
          genCfg.thinkingConfig = { thinkingBudget: 0 };
        }
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{
                role: 'user',
                parts: [
                  { text: visionPrompt },
                  { inlineData: { mimeType, data: imageBase64 } }
                ]
              }],
              generationConfig: genCfg
            })
          }
        );
        if (!resp.ok) {
          clearTimeout(timer);
          const errTxt = await resp.text().catch(() => '');
          errs.push(`${m}:HTTP_${resp.status}:${errTxt.slice(0, 90)}`);
          if (resp.status === 503 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          break;
        }
        raw = await resp.json();
        clearTimeout(timer);
        modelUsed = m;
        break;
      } catch (e) {
        clearTimeout(timer);
        errs.push(`${m}:${e.message}`);
        break;
      }
    }
    if (raw) break;
  }

  if (!raw) {
    return { status: 502, payload: { error: 'تعذر الاتصال بخدمة الرؤية الحاسوبية حالياً. يرجى المحاولة بعد لحظات.', diagnostics: errs } };
  }

  const txt = raw?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  let parsed = {};
  try {
    const cleaned = txt.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    parsed = { canIdentify: false, photoQualityNote: 'تعذر قراءة استجابة النموذج بشكل منظم. يرجى تجربة صورة أوضح.' };
  }

  const { localHit, enrichedParsed } = await enrichIdentifyCandidates(parsed);
  const totalSp = KB.species.length;
  return {
    status: 200,
    payload: {
      status: 'identified',
      mode: 'image',
      modelUsed,
      result: enrichedParsed,
      localDatabaseStatus: buildLocalStatus(localHit, totalSp),
      disclaimer: 'تنبيه علمي إلزامي: التعرف البصري بالذكاء الاصطناعي هو مساعدة تشخيصية مبدئية فقط، ولا يُعد سجل رصد ميداني مؤكداً في دبا إلا بعد التحقق العلمي.',
      references: pickRefs(['rafef-dibba-guide', 'avilist', 'cornell', 'oman-birds'])
    }
  };
}

async function fetchExternalBirdPhoto(scientific, nameEn) {
  const queries = [scientific, nameEn].filter(Boolean);
  for (const q of queries) {
    try {
      const slug = String(q).trim().replace(/\s+/g, '_');
      const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3200);
      const r = await fetch(url, {
        headers: { 'User-Agent': 'RafefDibba/1.0 (https://dibbawetlands.github.io)' },
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (!r.ok) continue;
      const d = await r.json();
      if (d && d.thumbnail && d.thumbnail.source) {
        return {
          photoUrl: d.thumbnail.source,
          fullPhotoUrl: d.originalimage?.source || d.thumbnail.source,
          sourceUrl: d.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
          sourceLabel: 'Wikipedia / Wikimedia Commons'
        };
      }
    } catch {
      // ignore timeout or network failure
    }
  }
  return null;
}

async function enrichIdentifyCandidates(parsed) {
  const localHit = findDibbaSpecies(parsed.scientific, parsed.nameAr);

  const primaryExtPromise = (!localHit && parsed.canIdentify)
    ? fetchExternalBirdPhoto(parsed.scientific, parsed.nameEn)
    : Promise.resolve(null);

  const altPromises = Array.isArray(parsed.alternatives)
    ? parsed.alternatives.slice(0, 3).map(async (alt) => {
        const hit = findDibbaSpecies(alt.scientific, alt.nameAr);
        if (hit) {
          return {
            ...alt,
            dibbaMatch: { id: hit.id, number: hit.number, nameAr: hit.nameAr, photo: hit.photo, residency: hit.residency },
            externalPhoto: null
          };
        }
        const ext = await fetchExternalBirdPhoto(alt.scientific, alt.nameEn);
        return {
          ...alt,
          dibbaMatch: null,
          externalPhoto: ext
        };
      })
    : [];

  const [primaryExt, resolvedAlts] = await Promise.all([primaryExtPromise, Promise.all(altPromises)]);
  const enriched = { ...parsed };
  if (primaryExt) enriched.externalPhoto = primaryExt;
  if (resolvedAlts.length) enriched.alternatives = resolvedAlts;
  return { localHit, enrichedParsed: enriched };
}

function buildLocalStatus(localHit, totalSp) {
  return localHit
    ? {
        recordedInDibba: true,
        id: localHit.id,
        number: localHit.number,
        nameAr: localHit.nameAr,
        scientific: localHit.scientific,
        photo: localHit.photo,
        audio: localHit.audio,
        residency: localHit.residency,
        iucnLabel: localHit.iucnLabel,
        iucnCode: localHit.iucnCode
      }
    : {
        recordedInDibba: false,
        note: `النوع المقترح غير مدرج ضمن الأنواع الـ ${totalSp} الموثّقة حالياً في قاعدة بيانات منصة رفيف.`
      };
}

async function handleAudioIdentify(body) {
  const { audioBase64, mimeType: rawMime, notes, habitat } = body || {};
  const cleanMime = String(rawMime || '').split(';')[0].trim().toLowerCase();
  const mimeMap = {
    'audio/webm': 'audio/webm',
    'audio/mp4': 'audio/mp4',
    'audio/m4a': 'audio/mp4',
    'audio/x-m4a': 'audio/mp4',
    'audio/mpeg': 'audio/mp3',
    'audio/mp3': 'audio/mp3',
    'audio/wav': 'audio/wav',
    'audio/x-wav': 'audio/wav',
    'audio/ogg': 'audio/ogg',
    'audio/aac': 'audio/aac',
    'audio/flac': 'audio/flac'
  };
  const geminiMime = mimeMap[cleanMime];
  if (!audioBase64 || !geminiMime) {
    return { status: 400, payload: { error: 'يرجى تسجيل صوت أو رفع ملف صوتي صالح (MP3 / WAV / M4A / OGG / WEBM).' } };
  }
  const approxBytes = Math.ceil((audioBase64.length * 3) / 4);
  if (approxBytes > 5 * 1024 * 1024) {
    return { status: 413, payload: { error: 'حجم الملف الصوتي يتجاوز الحد المسموح به (5 ميجابايت). جرّب تسجيلاً أقصر (10–25 ثانية).' } };
  }
  if (approxBytes < 1200) {
    return { status: 400, payload: { error: 'التسجيل الصوتي قصير جداً أو فارغ. يرجى التسجيل لمدة 3 ثوانٍ على الأقل.' } };
  }

  if (!GEMINI_API_KEY) {
    return { status: 503, payload: { error: 'خدمة تحليل الأصوات غير مفعّلة على الخادم حالياً.' } };
  }

  const audioPrompt = `أنت خبير عالمي في علم أصوات الطيور (Bioacoustics) والتعرّف الصوتي على الطيور (على غرار Merlin Sound ID وBirdNET) ومتخصص في طيور سلطنة عُمان وشبه الجزيرة العربية والعالم.
استمع بتركيز للتسجيل الصوتي المرفق وحلّل النداءات والأصوات الطيرية فيه بدقة علمية.
الموئل المذكور من الراصد: ${habitat || 'غير محدد'}.
ملاحظات إضافية: ${notes || 'لا توجد'}.

أجب بصيغة JSON صالحة فقط بدون أي markdown أو نص خارج JSON وفق البنية التالية بدقة:
{
  "canIdentify": true,
  "hasBirdSound": true,
  "nameAr": "الاسم العربي المعتمد للنوع الأرجح",
  "nameEn": "English Common Name",
  "scientific": "Genus species",
  "family": "اسم الفصيلة بالعربية والإنجليزية",
  "order": "اسم الرتبة بالعربية",
  "confidence": "مرتفعة أو متوسطة أو منخفضة",
  "confidencePercent": 84,
  "callTypeAr": "نداء طيران / نداء تواصل / تغريد / نداء خطر / صرخة ساحلية",
  "quickSummary": "وصف موجز وواضح للصوت المسموع وسبب ترجيح هذا النوع (جملتان)",
  "acousticBreakdown": [
    { "partAr": "نوع النداء", "observationAr": "هل هو نداء طيران أم تغريد أم نداء خطر أم نداء تواصل؟" },
    { "partAr": "طبقة الصوت والنبرة", "observationAr": "وصف التردد والنبرة (حاد، صفيري، مبحوح، خشِن، رقيق)" },
    { "partAr": "الإيقاع والوتيرة", "observationAr": "وصف تكرار المقاطع والفاصل الزمني وطول النداء" },
    { "partAr": "وضوح التسجيل والبيئة", "observationAr": "مدى وضوح صوت الطائر مقارنة بضوضاء الرياح أو الأمواج أو الأصوات المتداخلة" }
  ],
  "alternatives": [
    {
      "nameAr": "اسم نوع بديل مشابه الصوت",
      "nameEn": "Alternative Bird Name",
      "scientific": "Genus species",
      "confidencePercent": 18,
      "whyDiffers": "الفرق الصوتي الدقيق بين نداء هذا النوع والنوع الأرجح"
    }
  ],
  "distinctionNotes": "نصيحة ميدانية عملية للتمييز الصوتي بين هذا الطائر وأقرب الأنواع المشابهة",
  "audioQualityNote": "ملاحظة موجزة عن جودة التسجيل أو سبب عدم إمكانية التحديد إن تعذّر ذلك"
}
قواعد علمية صارمة:
- إذا كان التسجيل صامتاً أو يحتوي فقط على ضوضاء رياح أو كلام بشري أو سيارات أو كان صوت الطائر ضعيفاً جداً أو متداخلاً بحيث لا يمكن الترجيح بمسؤولية، اجعل canIdentify=false وconfidencePercent=0 واشرح السبب بوضوح في audioQualityNote ولا تخمّن نوعاً عشوائياً.
- أعطِ confidencePercent واقعياً (غالباً أقل من التعرف بالصورة إذا كان هناك ضوضاء خلفية).
- اذكر حتى 2 إلى 3 احتمالات بديلة مشابهة الصوت في alternatives.`;

  const modelsToTry = ['gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.0-flash', 'gemini-flash-latest'];
  let raw = null;
  let modelUsed = null;
  const errs = [];

  for (const m of modelsToTry) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      try {
        const genCfg = {
          temperature: 0.15,
          maxOutputTokens: 1100,
          responseMimeType: 'application/json'
        };
        if (m === 'gemini-2.5-flash') {
          genCfg.thinkingConfig = { thinkingBudget: 0 };
        }
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              contents: [{
                role: 'user',
                parts: [
                  { text: audioPrompt },
                  { inlineData: { mimeType: geminiMime, data: audioBase64 } }
                ]
              }],
              generationConfig: genCfg
            })
          }
        );
        if (!resp.ok) {
          clearTimeout(timer);
          const errTxt = await resp.text().catch(() => '');
          errs.push(`${m}:HTTP_${resp.status}:${errTxt.slice(0, 90)}`);
          if (resp.status === 503 && attempt === 0) {
            await new Promise((r) => setTimeout(r, 500));
            continue;
          }
          break;
        }
        raw = await resp.json();
        clearTimeout(timer);
        modelUsed = m;
        break;
      } catch (e) {
        clearTimeout(timer);
        errs.push(`${m}:${e.message}`);
        break;
      }
    }
    if (raw) break;
  }

  if (!raw) {
    return { status: 502, payload: { error: 'تعذر الاتصال بخدمة التحليل الصوتي حالياً. يرجى المحاولة بعد لحظات.', diagnostics: errs } };
  }

  const txt = raw?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  let parsed = {};
  try {
    const cleaned = txt.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    parsed = { canIdentify: false, audioQualityNote: 'تعذر قراءة نتيجة التحليل الصوتي بشكل منظم. يرجى تجربة تسجيل أوضح.' };
  }

  const { localHit, enrichedParsed } = await enrichIdentifyCandidates(parsed);
  const totalSp = KB.species.length;
  return {
    status: 200,
    payload: {
      status: 'identified',
      mode: 'audio',
      modelUsed,
      result: enrichedParsed,
      localDatabaseStatus: buildLocalStatus(localHit, totalSp),
      disclaimer: 'تنبيه علمي إلزامي: التعرف الصوتي بالذكاء الاصطناعي هو مؤشر تشخيصي مساعد فقط، ويُنصح بمقارنته مع التسجيلات المرجعية الموثّقة (Xeno-canto) ولا يُعد سجل رصد ميداني مؤكداً في دبا إلا بعد التحقق العلمي.',
      references: pickRefs(['rafef-dibba-guide', 'xeno-canto', 'cornell', 'avilist'])
    }
  };
}

/* ---------------- HTTP Server ---------------- */
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').toString().split(',')[0].trim();

  if (req.method === 'OPTIONS') {
    const h = {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400'
    };
    if (origin && isOriginAllowed(origin)) h['Access-Control-Allow-Origin'] = origin;
    res.writeHead(204, h);
    res.end();
    return;
  }

  if (!checkRateLimit(ip)) {
    sendJson(res, 429, { error: 'تم تجاوز حد الطلبات المسموح به مؤقتاً. يرجى المحاولة بعد دقيقة.' }, origin);
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/api/health')) {
      sendJson(res, 200, {
        service: 'RAFEF AI ASSISTANT (رَفيف AI)',
        status: 'ok',
        buildTag: '20261225-fast-audio',
        speciesCount: KB.species.length,
        comparisonsCount: KB.comparisons.length,
        referencesCount: KB.references.length,
        geminiConfigured: Boolean(GEMINI_API_KEY),
        visionReady: Boolean(GEMINI_API_KEY),
        audioClassifierReady: Boolean(GEMINI_API_KEY),
        annualArchiveLoaded: KB.observationsArchive.records.length > 0,
        updatedAt: KB.generatedAt
      }, origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/analytics') {
      sendJson(res, 200, computeAnalytics(), origin);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/references') {
      sendJson(res, 200, { updatedAt: KB.generatedAt, references: KB.references }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const body = await readJsonBody(req, 128 * 1024);
      const question = String(body.question || '').trim().slice(0, 1200);
      const history = Array.isArray(body.history) ? body.history : [];
      if (!question) {
        sendJson(res, 400, { error: 'يرجى كتابة سؤال علمي واضح.' }, origin);
        return;
      }
      // If user asks a short follow-up like "معلومات عنها", also search previous user turn so RAG keeps context
      const retrievalQuery = question.length < 28 && history.length
        ? `${history.slice(-2).map((h) => h.text || '').join(' ')} ${question}`
        : question;
      const grounded = buildGroundedResponse(retrievalQuery, body.mode || 'auto');
      let llmText = null;
      let modelUsed = null;
      let geminiDiagnostic = null;
      try {
        const gRes = await enhanceWithGemini(question, grounded, history);
        if (gRes && gRes.text) {
          llmText = gRes.text;
          modelUsed = gRes.modelUsed;
        } else if (gRes && gRes.error) {
          geminiDiagnostic = gRes.error;
        }
      } catch (e) {
        geminiDiagnostic = e.message;
      }
      sendJson(res, 200, {
        ...grounded,
        aiNarrative: llmText,
        modelUsed,
        geminiDiagnostic,
        engineMode: llmText ? 'gemini_rag' : 'grounded_local_rag'
      }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/identify-image') {
      const body = await readJsonBody(req, 7 * 1024 * 1024);
      const out = await handleImageIdentify(body);
      sendJson(res, out.status, out.payload, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/identify-audio') {
      const body = await readJsonBody(req, 7 * 1024 * 1024);
      const out = await handleAudioIdentify(body);
      sendJson(res, out.status, out.payload, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/transcribe-audio') {
      const body = await readJsonBody(req, 5 * 1024 * 1024);
      const cleanMime = String(body.mimeType || '').split(';')[0].trim().toLowerCase();
      const mimeMap = {
        'audio/webm': 'audio/webm', 'audio/mp4': 'audio/mp4', 'audio/m4a': 'audio/mp4',
        'audio/x-m4a': 'audio/mp4', 'audio/mpeg': 'audio/mp3', 'audio/mp3': 'audio/mp3',
        'audio/wav': 'audio/wav', 'audio/x-wav': 'audio/wav', 'audio/ogg': 'audio/ogg', 'audio/aac': 'audio/aac'
      };
      const geminiMime = mimeMap[cleanMime];
      if (!body.audioBase64 || !geminiMime || !GEMINI_API_KEY) {
        sendJson(res, 400, { error: 'صيغة الصوت غير مدعومة.' }, origin);
        return;
      }
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{
              role: 'user',
              parts: [
                { text: 'حوّل الكلام المسموع إلى نص عربي واضح ودقيق. أجب بصيغة JSON فقط: {"transcript":"..."}' },
                { inlineData: { mimeType: geminiMime, data: body.audioBase64 } }
              ]
            }],
            generationConfig: { temperature: 0.1, maxOutputTokens: 300, responseMimeType: 'application/json', thinkingConfig: { thinkingBudget: 0 } }
          })
        }
      );
      const raw = resp.ok ? await resp.json() : {};
      let transcript = '';
      try {
        const cleaned = (raw?.candidates?.[0]?.content?.parts?.[0]?.text || '{}').replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
        transcript = String(JSON.parse(cleaned).transcript || '').trim();
      } catch {}
      sendJson(res, 200, { transcript }, origin);
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/analyze-audio') {
      const body = await readJsonBody(req, 1024 * 1024);
      sendJson(res, 200, {
        status: 'audio_model_pending',
        title: 'تحليل الأصوات والنداءات — البنية جاهزة',
        message: 'تم استقبال بيانات التسجيل بنجاح. التزاماً بقواعد الدقة العلمية، لا يُصدر النظام تحديداً صوتياً مؤكداً قبل ربط نموذج تصنيف صوتي متخصص (مثل BirdNET أو نموذج صوتي معتمد) وفحص جودة التسجيل وخلوّه من الأصوات المتداخلة.',
        fileName: String(body.fileName || '').slice(0, 120),
        availableReferenceCalls: KB.species.filter((s) => Boolean(s.audio)).length,
        references: pickRefs(['rafef-dibba-guide', 'xeno-canto', 'cornell'])
      }, origin);
      return;
    }

    sendJson(res, 404, { error: 'Endpoint not found' }, origin);
  } catch (err) {
    sendJson(res, err.statusCode || 500, { error: err.message || 'Internal server error' }, origin);
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`RAFEF AI Backend listening on :${PORT} (species=${KB.species.length}, gemini=${Boolean(GEMINI_API_KEY)})`);
});
