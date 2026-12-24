# Shadows CRM

Internal team app (tasks, clients, attendance, materials, payroll) for Shadows Media & Advertising.

- Live: https://yassin-alrashidi.github.io/shadows-crm/
- `index.html` + `js/app.js` is the whole app; `js/store.js` is the data layer (Supabase when `js/config.js` has a project URL, otherwise on-device demo).
- `desktop/` is the Windows wrapper, `sql/` holds the database rounds in order.

---

## موديول «الصندوق» (Shadows Inbox)

قسم الصندوق مبني كوحدة مستقلة جوه التطبيق: براندات، صندوق لكل براند، محادثة،
أوتوميشن (كومنت ← رسالة خاصة ← لينك) بمحرك شغال على البيانات المحلية، وربط القنوات،
وإعدادات. الملفات:

| ملف | المسؤولية |
| --- | --- |
| `js/inbox.core.js` | البيانات + التخزين (localStorage) + محرك الأوتوميشن. مفيش DOM هنا. |
| `js/inbox.ui.js` | الشاشات + الأحداث + واجهة `window.ShadowsInbox`. |
| `css/inbox.css` | كل الأنماط، متسبّبة بـ `.ibx-` عشان متتصادمش مع أي حاجة. |

حدود الموديول:

- بياخد عنصر واحد (`host`) ويرسم جواه. مبيعرفش حاجة عن الراوتر أو الصفحات التانية.
- بياناته كلها في مفتاح localStorage واحد: `shadows.inbox.module.v1`. مفيش أي جدول في Supabase.
- بيستخدم من برّه حاجتين اختياريتين بس: `window.I18N.lang` (للغة) و`window.CRM_SAY(msg)` (لعرض رسالة). لو مش موجودين بيكمل عادي.
- الألوان من متغيرات الثيم (`--red`, `--card`, `--line`, `--ash`) وبيرجع لقيم افتراضية لو مش موجودة.

### إزاي يتحط جوّه تطبيق تاني

1. انسخ الملفات التلاتة لمشروع التطبيق التاني.
2. ضيف في الصفحة:
   ```html
   <link rel="stylesheet" href="css/inbox.css">
   <script src="js/inbox.core.js"></script>
   <script src="js/inbox.ui.js"></script>
   ```
3. اعمل حاوية في أي صفحة عندك:
   ```html
   <div id="ibxhost"></div>
   ```
4. بعد ما الحاوية تترسم:
   ```js
   ShadowsInbox.mount(document.getElementById('ibxhost'));
   ```
   ولو عايز تفتح على براند أو تاب معيّن:
   ```js
   ShadowsInbox.open({ brandId: 'b_zaytoun', tab: 'automation' });
   ```
5. للخروج (لو الحاوية هتتشال): `ShadowsInbox.unmount()`.

في الـCRM الربط بيحصل تلقائي: `V.inbox` بيرجّع `<div id="ibxhost">`، و`render()` بينده
`window.ShadowsInboxAutoMount()` بعد كل رسم، فالموديول بيمسك الحاوية الجديدة لوحده.

### حدود النسخة الحالية (مقصودة)

- كل البراندات والرسايل والقواعد **demo** ومعلّمة `DEMO`. مفيش حساب حقيقي وراها.
- القنوات التلاتة (واتساب/انستجرام/تيك توك) كلها «محتاج ربط»، والرد على أي موضوع **مقفول**.
- محرك الأوتوميشن بيشتغل فعليًا على البيانات المحلية: بيطابق الكلمة، يبني الرسالة الخاصة،
  يزوّد عدّاد الـ leads، ويكتب في السجل. الإرسال الفعلي مستني ربط القناة، والسجل بيقول ده صريح.
- اختبار اتصال القناة محتاج سيرفر الصندوق (نسخة الكمبيوتر)، فزراير «حفظ» بتحفظ على الجهاز بس.
