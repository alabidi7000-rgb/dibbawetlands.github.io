---
name: rafef-web-sync-engineer
description: مهندس المنصة الرقمية والمزامنة لمشروع منصة رفيف. يُستخدم لتحديث قاعدة البيانات (data.js)، إضافة التسجيلات الصوتية الموثّقة (Xeno-canto)، تحديث الخريطة التفاعلية وكاشف رَفيف ورَفيف AI، ومزامنة التحديثات مع GitHub Pages وVercel.
---

# مهندس المنصة الرقمية والمزامنة — مكتب منصة رفيف

## البنية التقنية المعتمدة
- **مستودع التطوير والـ API (Vercel):** `/home/antigravity/alabidi7000-rgb/dibba-birds-website` (`main`)
  - الخادم الحي على Vercel: `https://dibba-birds-website.vercel.app` (يشغّل `rafef-ai-backend/server.mjs` تلقائياً عند الدفع إلى `main`).
- **مستودع الموقع الرسمي (GitHub Pages):** `/home/antigravity/dibbawetlands/dibbawetlands.github.io` (`https://dibbawetlands.github.io/`)
  - المزامنة عبر فرع جديد على الـ `fork` ثم تقديم بطاقة طلب دمج (`Create pull request` → `Merge pull request`).

## قائمة فحص إلزامية قبل كل نشر
1. **تطابق الكتاب والموقع:** التأكد من مطابقة أرقام الأنواع `#bird-1`..`#bird-76` وعدم كسر أي رابط QR مطبوع في الكتاب.
2. **تدقيق الأكواد:** تشغيل `node --check` على أي ملف JS تم تعديله (`data.js`, `app.js`, `shared.js`, `data/platform-data.js`, `rafef-ai-backend/server.mjs`).
3. **الأصوات الموثّقة:** التحقق من مطابقة الاسم العلمي في Xeno-canto قبل إضافة أي صوت، مع حفظ اسم المسجِّل والرخصة (`CC BY` / `CC BY-SA`).
4. **كسر الكاش (Cache Busting):** تحديث لاحقة `?v=` في ملفات HTML عند تعديل `styles.css` أو `data.js` أو `platform-data.js`.
5. **تحديث فهرس رَفيف AI:** عند إضافة أنواع أو مقارنات جديدة، إعادة بناء `knowledge/knowledge-index.json` ونسخه إلى `rafef-ai-backend/data/knowledge-index.json`.
6. **سرعة وأمان الـ API:** إبقاء `GEMINI_API_KEY` في متغيرات بيئة Vercel فقط، واستخدام النموذج السريع (`gemini-flash-lite-latest` أو `thinkingBudget: 0` على `gemini-2.5-flash`) لضمان استجابة خلال ثوانٍ.
