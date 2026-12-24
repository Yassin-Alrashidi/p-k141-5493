'use strict';
/* ============================================================================
   Shadows Inbox — module core
   البيانات + التخزين + محرك الأوتوميشن. مفيش DOM هنا خالص.
   الحدود: الملف ده مبيسألش عن أي حاجة برّه غير window.localStorage (وبيرجع
   للذاكرة لو التخزين مقفول).
   ========================================================================== */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'shadows.inbox.module.v1';

  /* ---------------------------------------------------------------- القنوات
     منقولة من core/channels.py في نسخة الكمبيوتر. كلها «محتاج ربط». */
  const CHANNELS = [
    {
      key: 'whatsapp', name: 'WhatsApp', label: 'واتساب', kind: 'Cloud API',
      supports: ['dm'],
      docs: 'https://developers.facebook.com/docs/whatsapp/cloud-api',
      webhook: '/webhook/whatsapp',
      fields: [
        { key: 'phone_number_id', label: 'Phone number ID', hint: 'من WhatsApp > API Setup في لوحة Meta' },
        { key: 'waba_id', label: 'WABA ID', hint: 'WhatsApp Business Account ID (اختياري للعرض)' },
        { key: 'app_id', label: 'App ID', hint: 'من إعدادات تطبيق Meta' },
        { key: 'app_secret', label: 'App secret', hint: 'بيتحقق بيه من توقيع الـ webhook', secret: true },
        { key: 'verify_token', label: 'Verify token', hint: 'نص انت بتختاره وتكتبه في إعدادات الـ webhook' },
        { key: 'access_token', label: 'Access token', hint: 'System user token دائم بصلاحية whatsapp_business_messaging', secret: true }
      ],
      required: ['phone_number_id', 'app_secret', 'verify_token', 'access_token'],
      steps: [
        'رقم مخصص لواتساب بزنس (مش رقمك الشخصي) وحساب WhatsApp Business.',
        'تطبيق على developers.facebook.com وإضافة منتج WhatsApp Cloud API.',
        'System user token دائم بصلاحية whatsapp_business_messaging.',
        'Webhook على /webhook/whatsapp بنفس الـ verify token، والاشتراك في حقل messages.',
        'App Review وBusiness Verification قبل ما تشتغل مع أرقام بره أرقام فريقك التجريبية.'
      ],
      limits: [
        'الرد الحر مسموح خلال 24 ساعة من آخر رسالة من العميل. بعدها لازم template معتمد.',
        'الرسائل اللي بره النافذة بتتكلف، والتسعير حسب الدولة.'
      ]
    },
    {
      key: 'instagram', name: 'Instagram', label: 'انستجرام', kind: 'Instagram API',
      supports: ['dm', 'comment'],
      docs: 'https://developers.facebook.com/docs/instagram-platform',
      webhook: '/webhook/instagram',
      fields: [
        { key: 'ig_user_id', label: 'IG user ID', hint: 'رقم حساب انستجرام البزنس، مش اسم المستخدم' },
        { key: 'app_secret', label: 'App secret', hint: 'بيتحقق بيه من توقيع X-Hub-Signature-256', secret: true },
        { key: 'verify_token', label: 'Verify token', hint: 'نفس النص اللي هتحطه في إعدادات الـ webhook' },
        { key: 'access_token', label: 'Access token', hint: 'Long-lived token بصلاحيات الرسايل والكومنتات', secret: true }
      ],
      required: ['ig_user_id', 'app_secret', 'verify_token', 'access_token'],
      steps: [
        'حساب Instagram professional (Business أو Creator) مربوط بصفحة.',
        'تطبيق Meta بمنتج Instagram، وصلاحيات instagram_business_basic و instagram_business_manage_messages و instagram_business_manage_comments.',
        'Webhook على /webhook/instagram مع الاشتراك في messages و comments.',
        'App Review للصلاحيات دي قبل ما تشتغل على حسابات مش تابعة لك.',
        'التوكن Long-lived وبيتجدد، فمحتاج تجديد قبل ما يخلص.'
      ],
      limits: [
        'الرد على الرسايل مسموح خلال 24 ساعة من آخر رسالة من العميل.',
        'الرد على الكومنت بيظهر كرد عادي على نفس الكومنت.'
      ]
    },
    {
      key: 'tiktok', name: 'TikTok', label: 'تيك توك', kind: 'TikTok for Developers',
      supports: ['dm', 'comment'],
      docs: 'https://developers.tiktok.com/doc/overview',
      webhook: '/webhook/tiktok',
      fields: [
        { key: 'client_key', label: 'Client key', hint: 'من TikTok for Developers' },
        { key: 'client_secret', label: 'Client secret', hint: 'بيتحقق بيه من توقيع الـ webhook', secret: true },
        { key: 'business_id', label: 'Business ID', hint: 'لو حسابك Business، بيتلاقى في لوحة TikTok' },
        { key: 'access_token', label: 'Access token', hint: 'من OAuth بعد ما التطبيق يتوافق', secret: true }
      ],
      required: ['client_key', 'client_secret', 'access_token'],
      steps: [
        'تطبيق على TikTok for Developers وحساب TikTok Business.',
        'طلب الوصول لمنتج الرسايل المباشرة (Direct Messages) وإدارة الكومنتات. المنتجين دول محتاجين موافقة، ومش متاحين لأي حساب.',
        'Webhook على /webhook/tiktok مع التحقق من توقيع TikTok-Signature.',
        'الرد على الرسايل بيرجع صلاحية على مستوى التطبيق الموافق عليه.'
      ],
      limits: [
        'أضيق القنوات التلاتة. إدارة الكومنتات والرسايل المباشرة محتاجة منتج متوافق عليه.',
        'لو المنتج مش متاح لحسابك، الرسايل والكومنتات هتتسجل هنا وترد عليها من تطبيق تيك توك نفسه.'
      ]
    }
  ];

  const channelOf = (key) => CHANNELS.find((c) => c.key === key) || CHANNELS[0];

  /* ---------------------------------------------------------------- demo
     كل ده متألف للعرض. الأسماء واللينكات مش حقيقية، واللينكات على .example. */

  const DEMO_BRANDS = [
    { id: 'b_zaytoun', name: 'زيتون', subtitle: 'مطعم · الشيخ زايد', channels: ['whatsapp', 'instagram'], demo: true },
    { id: 'b_noir', name: 'NOIR', subtitle: 'عطور · أونلاين', channels: ['instagram', 'tiktok'], demo: true },
    { id: 'b_sallam', name: 'سلّم', subtitle: 'كافيه · المعادي', channels: ['instagram', 'tiktok'], demo: true }
  ];

  const DEMO_THREADS = [
    /* زيتون */
    { brand: 'b_zaytoun', channel: 'whatsapp', kind: 'dm', key: 'wa:+201000000001', name: 'أحمد سامي', handle: '+201000000001',
      context: 'WhatsApp Cloud API', msgs: [
        ['in', 'مساء الخير، شفت ريلز المطعم اللي عملتوه الأسبوع اللي فات. محتاج نفس الشغل لمطعم جديد في الشيخ زايد.', 130],
        ['in', 'عايز ٤ فيديوهات في الشهر + تغطية يوم الافتتاح.', 96]
      ] },
    { brand: 'b_zaytoun', channel: 'whatsapp', kind: 'dm', key: 'wa:+201000000002', name: 'Nour', handle: '+201000000002',
      context: 'WhatsApp Cloud API', msgs: [
        ['in', 'لو سمحت عايزة أعرف الباكدج الشهري بيشمل كام بوست وكام ستوري.', 260],
        ['out', 'أهلاً نور، الباكدج الشهري ١٢ بوست + ٢٠ ستوري + إدارة الكومنتات. هبعتلك التفاصيل والأسعار.', 240],
        ['in', 'تمام، وفي كاميرات كمان ولا التصوير من عندكم؟', 38]
      ] },
    { brand: 'b_zaytoun', channel: 'whatsapp', kind: 'dm', key: 'wa:+201000000003', name: 'محمد عبد الرحمن', handle: '+201000000003',
      context: 'WhatsApp Cloud API', msgs: [
        ['in', 'فاتورة شهر نوفمبر وصلت، بس الرقم مش مطابق للعرض. ممكن توضيح؟', 22]
      ] },
    { brand: 'b_zaytoun', channel: 'instagram', kind: 'comment', key: 'igc:17900000000001', name: 'menna.tarek', handle: 'menna.tarek',
      context: 'كومنت على بوست 17900000000099 — ريل «كامبين الصيف»', msgs: [
        ['in', 'السعر كام؟ وممكن نفس الستايل ده لبراند ملابس؟', 55]
      ] },
    { brand: 'b_zaytoun', channel: 'instagram', kind: 'comment', key: 'igc:17900000000002', name: 'hoda.mostafa', handle: 'hoda.mostafa',
      context: 'كومنت على بوست 17900000000099 — ريل «كامبين الصيف»', msgs: [
        ['in', 'ده في القاهرة ولا أونلاين بس؟', 47]
      ] },
    /* NOIR */
    { brand: 'b_noir', channel: 'instagram', kind: 'dm', key: 'ig:17841400000001', name: 'salma.adel', handle: 'salma.adel',
      context: 'Instagram DM', msgs: [
        ['in', 'بعتلكم رسالة على الإيميل بخصوص الكامبين، محتاجة رد قبل الخميس.', 300],
        ['out', 'وصلت، بنراجعها وبنرد النهاردة.', 280]
      ] },
    { brand: 'b_noir', channel: 'instagram', kind: 'dm', key: 'ig:17841400000002', name: 'karim.hassan', handle: 'karim.hassan',
      context: 'Instagram DM', msgs: [
        ['in', 'بكام الفيديو ٣٠ ثانية بمونتاج؟ وممكن تشتغلوا على منتج مستورد؟', 150]
      ] },
    { brand: 'b_noir', channel: 'instagram', kind: 'comment', key: 'igc:17900000000003', name: 'omar.fathy', handle: 'omar.fathy',
      context: 'كومنت على بوست 17900000000098 — كاروسيل «شغل الشهر»', msgs: [
        ['in', 'ماشاء الله، محتاجين نفس المستوى ده لبراند عطور.', 190]
      ] },
    { brand: 'b_noir', channel: 'tiktok', kind: 'comment', key: 'tt:7300000000000000001', name: 'user_7712', handle: 'user_7712',
      context: 'كومنت على فيديو TikTok', msgs: [
        ['in', 'اللينك فين', 70]
      ] },
    /* سلّم */
    { brand: 'b_sallam', channel: 'tiktok', kind: 'comment', key: 'tt:7300000000000000002', name: 'mai_said', handle: 'mai_said',
      context: 'كومنت على فيديو TikTok', msgs: [
        ['in', 'ممكن نفس الفيديو لمنتج تاني؟ وبتوصلوا لإسكندرية؟', 30]
      ] },
    { brand: 'b_sallam', channel: 'tiktok', kind: 'dm', key: 'tt:dm-88001', name: 'tiktok_user_8801', handle: 'tiktok_user_8801',
      context: 'TikTok', msgs: [
        ['in', 'عايز أعرف تكلفة إدارة حساب تيك توك شهرياً.', 12]
      ] }
  ];

  const DEMO_RULES = [
    { id: 'r_1', brand: 'b_zaytoun', keyword: 'سعر', reply: 'أهلاً بيك في زيتون — الأسعار والقائمة كاملة هنا، وقولنا لو عايز تحجز.',
      link: 'https://zaytoun.example/menu', channels: ['instagram'], enabled: true, leads: 2 },
    { id: 'r_2', brand: 'b_noir', keyword: 'لينك', reply: 'اللينك أهو، وأول طلب عليه خصم ١٠٪.',
      link: 'https://noir.example/shop', channels: ['tiktok', 'instagram'], enabled: true, leads: 1 },
    { id: 'r_3', brand: 'b_sallam', keyword: 'بكام', reply: 'الأسعار حسب الطلب — ابعتلنا عدد الأفراد والوقت ونرد عليك.',
      link: '', channels: ['tiktok'], enabled: false, leads: 0 }
  ];

  const DEMO_LOG = [
    { id: 'l_1', brand: 'b_noir', ruleId: 'r_2', at: -190, comment: 'اللينك فين', reply: 'اللينك أهو، وأول طلب عليه خصم ١٠٪.', link: 'https://noir.example/shop',
      contact: 'user_7712', channel: 'tiktok', status: 'pending_link' },
    { id: 'l_2', brand: 'b_zaytoun', ruleId: 'r_1', at: -95, comment: 'السعر كام؟ وممكن نفس الستايل ده لبراند ملابس؟', reply: 'أهلاً بيك في زيتون — الأسعار والقائمة كاملة هنا، وقولنا لو عايز تحجز.',
      link: 'https://zaytoun.example/menu', contact: 'menna.tarek', channel: 'instagram', status: 'pending_link' }
  ];

  /* ------------------------------------------------------------- utilities */

  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  function iso(ms) {
    const d = new Date(ms);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  const uid = (p) => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  /* تطبيع عربي للمطابقة: تشكيل، تطويل، همزات، ى/ي، ة/ه، مسافات زيادة */
  function normalize(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  /* ---------------------------------------------------------------- store */

  function freshState() {
    const now = Date.now();
    const threads = DEMO_THREADS.map((t) => {
      const messages = t.msgs.map(([direction, body, minutesAgo]) => ({
        id: uid('m'), direction: direction, body: body, at: iso(now - minutesAgo * 60000),
        demo: true, delivery: direction === 'out' ? 'sent' : 'received'
      }));
      const last = messages[messages.length - 1];
      return {
        id: t.key, brandId: t.brand, channel: t.channel, kind: t.kind,
        contact_name: t.name, contact_handle: t.handle, context: t.context,
        demo: true, messages: messages, preview: last.body, last_at: last.at,
        unread: last.direction === 'in', needs_reply: last.direction === 'in', archived: false
      };
    });
    const log = DEMO_LOG.map((l) => Object.assign({}, l, { at: iso(now + l.at * 60000), demo: true }));
    return {
      version: 1,
      brands: DEMO_BRANDS.map((b) => Object.assign({}, b)),
      threads: threads,
      rules: DEMO_RULES.map((r) => Object.assign({}, r, { channels: r.channels.slice() })),
      log: log,
      fields: {},
      profile: { name: 'ياسين', email: 'yassin@shadows.example', role: 'مالك الحساب' },
      prefs: { notifyComments: true, notifyDm: true, autoReplyEnabled: true },
      demoCleared: false
    };
  }

  const store = {
    state: null,
    _mem: null,

    load() {
      let raw = null;
      try { raw = root.localStorage.getItem(STORAGE_KEY); } catch (e) { raw = null; }
      if (!raw && this._mem) raw = this._mem;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && parsed.version === 1 && Array.isArray(parsed.brands)) { this.state = parsed; return this.state; }
        } catch (e) { /* بيانات تالفة — بنبدأ من جديد */ }
      }
      this.state = freshState();
      this.save();
      return this.state;
    },

    save() {
      const raw = JSON.stringify(this.state);
      this._mem = raw;
      try { root.localStorage.setItem(STORAGE_KEY, raw); } catch (e) { /* الذاكرة كافية */ }
    },

    reset() {
      this.state = freshState();
      this.save();
      return this.state;
    },

    clearDemo() {
      const s = this.state;
      s.demoCleared = true;
      s.threads = s.threads.filter((t) => !t.demo);
      s.log = s.log.filter((l) => !l.demo);
      s.rules.forEach((r) => { if (r.demo) r.enabled = false; });
      s.brands.forEach((b) => { b.demo = true; });
      this.save();
      return s;
    }
  };

  /* --------------------------------------------------------------- queries */

  const brands = () => store.state.brands;
  const brandById = (id) => store.state.brands.find((b) => b.id === id) || null;
  const threadsOf = (brandId) => store.state.threads.filter((t) => t.brandId === brandId && !t.archived);
  const threadById = (id) => store.state.threads.find((t) => t.id === id) || null;
  const rulesOf = (brandId) => store.state.rules.filter((r) => r.brand === brandId);
  const logOf = (brandId) => store.state.log.filter((l) => l.brand === brandId);

  function brandCounts(brandId) {
    const list = threadsOf(brandId);
    const c = { total: list.length, unread: 0, needs_reply: 0, dm: 0, comment: 0 };
    list.forEach((t) => {
      if (t.unread) c.unread++;
      if (t.needs_reply) c.needs_reply++;
      c[t.kind] = (c[t.kind] || 0) + 1;
    });
    return c;
  }

  function channelState(key) {
    const ch = channelOf(key);
    const saved = store.state.fields[key] || {};
    const filled = ch.required.every((f) => saved[f] && String(saved[f]).trim());
    return filled ? 'credentials_saved' : 'not_configured';
  }

  /* --------------------------------------------------------------- actions */

  function markRead(threadId, read) {
    const t = threadById(threadId);
    if (!t) return;
    t.unread = !read;
    store.save();
  }

  function archive(threadId) {
    const t = threadById(threadId);
    if (!t) return;
    t.archived = true;
    store.save();
  }

  function addBrand(name, subtitle) {
    const b = { id: uid('b'), name: name, subtitle: subtitle || '', channels: ['instagram'], demo: false };
    store.state.brands.push(b);
    store.save();
    return b;
  }

  function addRule(brandId, data) {
    const r = {
      id: uid('r'), brand: brandId,
      keyword: String(data.keyword || '').trim(),
      reply: String(data.reply || '').trim(),
      link: String(data.link || '').trim(),
      channels: data.channels && data.channels.length ? data.channels.slice() : ['instagram'],
      enabled: data.enabled !== false,
      leads: 0
    };
    if (!r.keyword || !r.reply) return null;
    store.state.rules.push(r);
    store.save();
    return r;
  }

  function toggleRule(ruleId, enabled) {
    const r = store.state.rules.find((x) => x.id === ruleId);
    if (!r) return null;
    r.enabled = !!enabled;
    store.save();
    return r;
  }

  function deleteRule(ruleId) {
    store.state.rules = store.state.rules.filter((r) => r.id !== ruleId);
    store.save();
  }

  function composeDm(rule) {
    const parts = [rule.reply];
    if (rule.link) parts.push(rule.link);
    return parts.filter(Boolean).join('\n\n');
  }

  function findRule(brandId, channel, text) {
    const body = normalize(text);
    return rulesOf(brandId).find((r) =>
      r.enabled &&
      (!r.channels || !r.channels.length || r.channels.indexOf(channel) >= 0) &&
      body.indexOf(normalize(r.keyword)) >= 0
    ) || null;
  }

  /* إضافة كومنت وارد لبراند (زي ما الـ webhook بيعمل) */
  function addInboundComment(brandId, channel, contact, body) {
    const now = iso(Date.now());
    const id = 'cm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const thread = {
      id: id, brandId: brandId, channel: channel, kind: 'comment',
      contact_name: contact, contact_handle: contact.replace(/\s+/g, '.').toLowerCase(),
      context: 'كومنت تجريبي — من محرك الاختبار', demo: true,
      messages: [{ id: uid('m'), direction: 'in', body: body, at: now, demo: true, delivery: 'received' }],
      preview: body, last_at: now, unread: true, needs_reply: true, archived: false
    };
    store.state.threads.unshift(thread);
    store.save();
    return thread;
  }

  /* محرك الأوتوميشن: كومنت فيه كلمة مفتاحية → رسالة خاصة جاهزة + سجل + lead */
  function runEngine(brandId, channel, contact, commentBody) {
    const rule = findRule(brandId, channel, commentBody);
    const comment = addInboundComment(brandId, channel, contact, commentBody);
    if (!rule) {
      return { matched: false, commentThread: comment, rule: null };
    }
    const dmBody = composeDm(rule);
    const now = iso(Date.now());
    const dmId = 'dm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const dmThread = {
      id: dmId, brandId: brandId, channel: channel, kind: 'dm',
      contact_name: contact, contact_handle: comment.contact_handle,
      context: 'رسالة خاصة اتبنت من قاعدة «' + rule.keyword + '» على ' + channelOf(channel).label,
      demo: true,
      messages: [{
        id: uid('m'), direction: 'out', body: dmBody, at: now, demo: true,
        delivery: 'draft', draft: true, ruleId: rule.id
      }],
      preview: dmBody.split('\n')[0], last_at: now, unread: false, needs_reply: false, archived: false
    };
    store.state.threads.unshift(dmThread);
    rule.leads = (rule.leads || 0) + 1;
    const entry = {
      id: uid('l'), brand: brandId, ruleId: rule.id, at: now,
      comment: commentBody, reply: rule.reply, link: rule.link,
      contact: contact, channel: channel, status: 'pending_link',
      commentThreadId: comment.id, dmThreadId: dmId, demo: true
    };
    store.state.log.unshift(entry);
    store.save();
    return { matched: true, rule: rule, commentThread: comment, dmThread: dmThread, log: entry, dmBody: dmBody };
  }

  /* «رد على الخاص» على كومنت موجود: بتبني رسالة خاصة جاهزة (مسودة) */
  function replyPrivately(threadId) {
    const t = threadById(threadId);
    if (!t || t.kind !== 'comment') return null;
    const last = t.messages[t.messages.length - 1];
    const rule = findRule(t.brandId, t.channel, last.body);
    const body = rule
      ? composeDm(rule)
      : 'أهلاً ' + t.contact_name + ' شكرًا لتعليقك — بعتنالك التفاصيل هنا.';
    const now = iso(Date.now());
    const dmId = 'dm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const dm = {
      id: dmId, brandId: t.brandId, channel: t.channel, kind: 'dm',
      contact_name: t.contact_name, contact_handle: t.contact_handle,
      context: 'رد على الكومنت: ' + (t.context || ''),
      demo: true,
      messages: [{ id: uid('m'), direction: 'out', body: body, at: now, demo: true, delivery: 'draft', draft: true, ruleId: rule ? rule.id : null }],
      preview: body.split('\n')[0], last_at: now, unread: false, needs_reply: false, archived: false
    };
    store.state.threads.unshift(dm);
    if (rule) {
      rule.leads = (rule.leads || 0) + 1;
      store.state.log.unshift({
        id: uid('l'), brand: t.brandId, ruleId: rule.id, at: now,
        comment: last.body, reply: rule.reply, link: rule.link,
        contact: t.contact_name, channel: t.channel, status: 'pending_link',
        commentThreadId: t.id, dmThreadId: dmId, demo: true
      });
    }
    store.save();
    return { dm: dm, rule: rule };
  }

  function saveChannelFields(key, values) {
    const saved = Object.assign({}, store.state.fields[key] || {});
    Object.keys(values).forEach((k) => { if (values[k] && String(values[k]).trim()) saved[k] = String(values[k]).trim(); });
    store.state.fields[key] = saved;
    store.save();
    return saved;
  }

  function updatePrefs(patch) {
    store.state.prefs = Object.assign({}, store.state.prefs, patch);
    store.save();
  }

  function updateProfile(patch) {
    store.state.profile = Object.assign({}, store.state.profile, patch);
    store.save();
  }

  root.ShadowsInboxCore = {
    CHANNELS: CHANNELS,
    channelOf: channelOf,
    store: store,
    normalize: normalize,
    iso: iso,
    uid: uid,
    brands: brands,
    brandById: brandById,
    threadsOf: threadsOf,
    threadById: threadById,
    rulesOf: rulesOf,
    logOf: logOf,
    brandCounts: brandCounts,
    channelState: channelState,
    markRead: markRead,
    archive: archive,
    addBrand: addBrand,
    addRule: addRule,
    toggleRule: toggleRule,
    deleteRule: deleteRule,
    composeDm: composeDm,
    findRule: findRule,
    addInboundComment: addInboundComment,
    runEngine: runEngine,
    replyPrivately: replyPrivately,
    saveChannelFields: saveChannelFields,
    updatePrefs: updatePrefs,
    updateProfile: updateProfile
  };
})(typeof window !== 'undefined' ? window : this);
