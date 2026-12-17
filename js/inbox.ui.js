/* ============================================================================
   Shadows Inbox — module UI (brands / inbox / thread / automation / settings)
   الحدود: الموديول مسؤول عن شاشته وبياناته بس. بياخد عنصر واحد (host) وبيرسم
   جواه. مبيعتمدش على أي حاجة برّه غير window.ShadowsInboxCore و CSS بتاعه.
   ========================================================================== */
(function (root) {
  'use strict';
  var C = root.ShadowsInboxCore;
  if (!C) return;

  var AR = function () { try { return (root.I18N && root.I18N.lang) || (localStorage.getItem('crm.lang') || 'ar') === 'ar'; } catch (e) { return true; } };
  var L = function (en, ar) { return AR() ? ar : en; };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function clock(iso) { var d = new Date(String(iso).replace(' ', 'T')); return isNaN(d) ? '' : pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function ago(iso) {
    var d = new Date(String(iso).replace(' ', 'T')); if (isNaN(d)) return '';
    var s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return L('now', 'دلوقتي');
    if (s < 3600) return L(Math.floor(s / 60) + 'm', 'من ' + Math.floor(s / 60) + ' د');
    if (s < 86400) return L(Math.floor(s / 3600) + 'h', 'من ' + Math.floor(s / 3600) + ' س');
    if (s < 172800) return L('yesterday', 'امبارح');
    return d.getDate() + '/' + (d.getMonth() + 1);
  }
  function initials(name) {
    var p = String(name || '?').replace(/^[+@]/, '').split(/[\s._-]+/).filter(Boolean);
    if (!p.length) return '?';
    return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[1][0]).toUpperCase();
  }
  var ICON = {
    whatsapp: '<svg viewBox="0 0 24 24"><path d="M20.5 11.6a8.4 8.4 0 0 1-12.3 7.4L4 20l1.1-4.1A8.4 8.4 0 1 1 20.5 11.6Z"/><path d="M8.9 8.6c.3-.1.6 0 .8.3l.7 1.2c.1.2.1.5-.1.7l-.5.5c-.1.1-.2.3-.1.5.4.8 1.1 1.5 1.9 1.9.2.1.4 0 .5-.1l.5-.5c.2-.2.5-.2.7-.1l1.2.7c.3.2.4.5.3.8-.2.7-.9 1.2-1.6 1.2-2.4 0-4.4-2-4.4-4.4 0-.7.5-1.4 1.2-1.6Z"/></svg>',
    instagram: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17" cy="7" r="1.1" fill="currentColor" stroke="none"/></svg>',
    tiktok: '<svg viewBox="0 0 24 24"><path d="M13.2 4h2.3c.3 2 1.7 3.4 3.8 3.6v2.2c-1.5 0-2.9-.5-4-1.3v5.4a4.3 4.3 0 1 1-4.3-4.3c.3 0 .6 0 .9.1v2.3a2 2 0 1 0 1.3 1.9z"/></svg>'
  };
  var stateShort = function (s) {
    return s === 'verified' ? L('Connected', 'متأكد') : s === 'credentials_saved' ? L('Unverified', 'مش متأكد') : L('Needs linking', 'محتاج ربط');
  };

  /* ---------------------------------------------------------------- state */
  var ui = {
    screen: 'brands', brandId: null, tab: 'inbox', threadId: null,
    filter: 'all', q: '', channel: 'all',
    newRule: false, tester: '', testerChannel: 'instagram', result: null,
    openChannel: null, brandForm: false
  };
  var host = null;

  /* ---------------------------------------------------------------- views */

  function brandsView() {
    var brands = C.brands();
    var h = '<h1>' + L('Inbox', 'الصندوق') + '</h1><p class="sub">' + L('One inbox per brand: messages, comments and the automation that turns a comment into a lead.', 'مساحة لكل براند: رسايل وكومنتات وأوتوميشن بيحوّل الكومنت لـ lead.') + '</p>';
    h += brands.length ? brands.map(function (b) {
      var c = C.brandCounts(b.id);
      return '<button class="item ibx-brand" data-act="open" data-id="' + b.id + '">' +
        '<div class="t">' + esc(b.name) + (b.demo ? ' <span class="pill ibx-demo">DEMO</span>' : '') + '</div>' +
        '<div class="m"><span>' + esc(b.subtitle || '') + '</span><span>' + c.total + ' ' + L('threads', 'موضوع') + '</span>' +
        (c.comment ? '<span>' + c.comment + ' ' + L('comments', 'كومنت') + '</span>' : '') + '</div>' +
        '<div class="ibx-brandfoot">' + b.channels.map(function (k) { return '<i class="ibx-ico">' + ICON[k] + '</i>'; }).join('') +
        (c.unread ? '<span class="ibx-badge">' + c.unread + '</span>' : '') + '</div></button>';
    }).join('') : '<div class="empty">' + L('No brands yet. Add the first one.', 'مفيش براندات لسه. ضيف أول براند.') + '</div>';

    h += ui.brandForm
      ? '<div class="card"><label class="fld"><span>' + L('Brand name', 'اسم البراند') + '</span><input id="ibx-bn" placeholder="' + L('e.g. Zaytoun', 'مثلاً زيتون') + '"></label>' +
        '<label class="fld"><span>' + L('Short line', 'وصف قصير') + '</span><input id="ibx-bs" placeholder="' + L('Restaurant · Sheikh Zayed', 'مطعم · الشيخ زايد') + '"></label>' +
        '<button class="btn big" data-act="addbrand">' + L('Add', 'ضيف') + '</button>' +
        '<button class="btn ghost" data-act="brandcancel">' + L('Cancel', 'إلغاء') + '</button></div>'
      : '<button class="btn big" data-act="brandnew">+ ' + L('New brand', 'براند جديد') + '</button>';
    return h;
  }

  function tabsView() {
    var t = [['inbox', L('Inbox', 'الصندوق')], ['comments', L('Comments', 'الكومنتات')], ['automation', L('Automation', 'الأوتوميشن')], ['settings', L('Settings', 'الإعدادات')]];
    return '<div class="chips ibx-tabs">' + t.map(function (x) {
      return '<button class="chip' + (ui.tab === x[0] ? ' on' : '') + '" data-act="tab" data-tab="' + x[0] + '">' + x[1] + '</button>';
    }).join('') + '</div>';
  }

  function threadRow(t) {
    var ch = C.channelOf(t.channel);
    return '<button class="item ibx-trow' + (t.unread ? ' ibx-unread' : '') + '" data-act="thread" data-id="' + esc(t.id) + '">' +
      '<div class="ibx-av">' + esc(initials(t.contact_name)) + '</div>' +
      '<div class="ibx-tbody"><div class="t">' + esc(t.contact_name) +
        (t.kind === 'comment' ? ' <span class="pill ibx-kind">' + L('comment', 'كومنت') + '</span>' : '') +
        (t.demo ? ' <span class="pill ibx-demo">DEMO</span>' : '') + '</div>' +
        '<div class="m"><span>' + esc(ch.label) + '</span><span>' + ago(t.last_at) + '</span></div>' +
        '<p class="ibx-snip">' + esc(t.preview) + '</p></div>' +
      (t.unread ? '<i class="ibx-dot"></i>' : '') + '</button>';
  }

  function inboxView(brand) {
    var list = C.threadsOf(brand.id);
    var f = ui.filter;
    if (f === 'dm' || f === 'comment') list = list.filter(function (t) { return t.kind === f; });
    if (f === 'needs_reply') list = list.filter(function (t) { return t.needs_reply; });
    if (f === 'unread') list = list.filter(function (t) { return t.unread; });
    if (ui.q) {
      var q = ui.q.toLowerCase();
      list = list.filter(function (t) { return [t.contact_name, t.contact_handle, t.context, t.preview].join(' ').toLowerCase().indexOf(q) >= 0; });
    }
    var c = C.brandCounts(brand.id);
    var chips = [['all', L('All', 'الكل'), c.total], ['dm', L('Messages', 'رسايل'), c.dm], ['comment', L('Comments', 'كومنتات'), c.comment], ['needs_reply', L('Needs reply', 'محتاج رد'), c.needs_reply]];
    return '<div class="chips">' + chips.map(function (x) {
      return '<button class="chip' + (ui.filter === x[0] ? ' on' : '') + '" data-act="filter" data-f="' + x[0] + '">' + x[1] + ' <b>' + x[2] + '</b></button>';
    }).join('') + '</div>' +
      '<input class="ibx-search" id="ibx-q" placeholder="' + L('Search names and messages', 'ابحث في الأسماء والرسايل') + '" value="' + esc(ui.q) + '">' +
      (list.length ? list.map(threadRow).join('') : '<div class="empty">' + L('Nothing here. Try another filter.', 'مفيش حاجة هنا. جرّب فلتر تاني.') + '</div>');
  }

  function commentsView(brand) {
    var list = C.threadsOf(brand.id).filter(function (t) { return t.kind === 'comment'; });
    if (!list.length) return '<div class="empty">' + L('No comments yet.', 'مفيش كومنتات لسه.') + '</div>';
    return '<p class="sub">' + L('Every comment can become a private message in one tap.', 'كل كومنت ممكن يتحول لرسالة خاصة بدوسة.') + '</p>' + list.map(function (t) {
      var last = t.messages[t.messages.length - 1];
      var rule = C.findRule(brand.id, t.channel, last.body);
      return '<div class="card ibx-crow"><div class="t">' + esc(t.contact_name) + ' <span class="pill">' + esc(C.channelOf(t.channel).label) + '</span>' +
        (rule ? ' <span class="pill ibx-hit">' + L('matches', 'مطابق') + ': ' + esc(rule.keyword) + '</span>' : '') + '</div>' +
        '<p class="ibx-snip">' + esc(last.body) + '</p>' +
        '<div class="m"><span>' + ago(last.at) + '</span></div>' +
        '<div class="ibx-row2"><button class="btn" data-act="thread" data-id="' + esc(t.id) + '">' + L('Open', 'افتح') + '</button>' +
        '<button class="btn ibx-red" data-act="dm" data-id="' + esc(t.id) + '">' + L('Reply privately', 'رد على الخاص') + '</button></div></div>';
    }).join('');
  }

  function rulesView(brand) {
    var rules = C.rulesOf(brand.id);
    return (rules.length ? rules.map(function (r) {
      return '<div class="card ibx-rule"><div class="ibx-rulehead"><div class="t">' + L('Keyword', 'الكلمة') + ': <b>' + esc(r.keyword) + '</b></div>' +
        '<button class="ibx-switch' + (r.enabled ? ' on' : '') + '" data-act="toggle" data-id="' + r.id + '" aria-label="' + L('On/off', 'تشغيل/إيقاف') + '"><i></i></button></div>' +
        '<p class="ibx-reply">' + esc(r.reply) + (r.link ? '<br><span class="ibx-link" dir="ltr">' + esc(r.link) + '</span>' : '') + '</p>' +
        '<div class="m"><span>' + L('Leads', 'leads') + ': <b>' + (r.leads || 0) + '</b></span><span>' + (r.enabled ? L('running', 'شغالة') : L('paused', 'موقوفة')) + '</span>' +
        '<span>' + r.channels.map(function (k) { return C.channelOf(k).label; }).join(' · ') + '</span></div>' +
        '<button class="ibx-del" data-act="delrule" data-id="' + r.id + '">' + L('Delete', 'امسح') + '</button></div>';
    }).join('') : '<div class="empty">' + L('No rules yet.', 'مفيش قواعد لسه.') + '</div>') +
      (ui.newRule
        ? '<div class="card"><label class="fld"><span>' + L('Keyword in the comment', 'الكلمة المفتاحية في الكومنت') + '</span><input id="ibx-rk" placeholder="' + L('e.g. price', 'مثلاً: سعر') + '"></label>' +
          '<label class="fld"><span>' + L('Private reply', 'الرسالة الخاصة') + '</span><textarea id="ibx-rr" rows="3" placeholder="' + L('What the customer gets', 'اللي العميل هيوصله') + '"></textarea></label>' +
          '<label class="fld"><span>' + L('Link (optional)', 'لينك (اختياري)') + '</span><input id="ibx-rl" dir="ltr" placeholder="https://"></label>' +
          '<div class="fld"><span>' + L('Channels', 'القنوات') + '</span><div class="chips">' + C.CHANNELS.map(function (c) {
            return '<button type="button" class="chip' + (c.key === 'instagram' ? ' on' : '') + '" data-act="rch" data-ch="' + c.key + '">' + esc(c.label) + '</button>';
          }).join('') + '</div></div>' +
          '<button class="btn big" data-act="addrule">' + L('Save rule', 'احفظ القاعدة') + '</button>' +
          '<button class="btn ghost" data-act="rulecancel">' + L('Cancel', 'إلغاء') + '</button></div>'
        : '<button class="btn big" data-act="rulenew">+ ' + L('New rule', 'قاعدة جديدة') + '</button>');
  }

  function engineView(brand) {
    var r = ui.result;
    var res = '';
    if (r) {
      res = r.matched
        ? '<div class="ibx-result ok"><b>' + L('Rule fired', 'القاعدة اشتغلت') + ':</b> ' + esc(r.rule.keyword) +
          '<div class="ibx-dmpreview"><span class="ibx-mini">' + L('Private message built', 'الرسالة الخاصة اتبنت') + '</span><p>' + esc(r.dmBody) + '</p></div>' +
          '<span class="ibx-mini">' + L('Logged — not sent: no channel is linked.', 'اتسجل — مش اتبعت: مفيش قناة مربوطة.') + '</span></div>'
        : '<div class="ibx-result no"><b>' + L('No rule matched', 'مفيش قاعدة مطابقة') + '</b><div class="ibx-mini">' + L('The comment was added to the inbox only.', 'الكومنت دخل الصندوق بس.') + '</div></div>';
    }
    return '<div class="card ibx-engine"><div class="t">' + L('Test the engine', 'جرّب المحرك') + '</div>' +
      '<p class="ibx-mini">' + L('Type a comment. If it has a rule keyword, the reply is built and logged right here.', 'اكتب كومنت. لو فيه كلمة قاعدة، الرد يتبني ويتسجل هنا فورًا.') + '</p>' +
      '<label class="fld"><span>' + L('Comment', 'الكومنت') + '</span><textarea id="ibx-tc" rows="2" placeholder="' + L('e.g. price? send me the link', 'مثلاً: السعر كام؟ ابعتهولي') + '">' + esc(ui.tester) + '</textarea></label>' +
      '<label class="fld"><span>' + L('Channel', 'القناة') + '</span><select id="ibx-tch">' + C.CHANNELS.map(function (c) {
        return '<option value="' + c.key + '"' + (ui.testerChannel === c.key ? ' selected' : '') + '>' + esc(c.label) + '</option>';
      }).join('') + '</select></label>' +
      '<button class="btn big ibx-red" data-act="run">' + L('Run engine', 'شغّل المحرك') + '</button>' + res + '</div>';
  }

  function logView(brand) {
    var log = C.logOf(brand.id).slice(0, 12);
    if (!log.length) return '<div class="empty">' + L('No replies logged yet.', 'مفيش ردود متسجلة لسه.') + '</div>';
    return log.map(function (l) {
      var rule = C.rulesOf(brand.id).filter(function (r) { return r.id === l.ruleId; })[0];
      return '<div class="card ibx-log"><div class="t">' + esc(l.contact) + ' <span class="pill">' + esc(C.channelOf(l.channel).label) + '</span>' +
        '<span class="pill ibx-wait">' + L('waiting for the channel', 'مستني ربط القناة') + '</span></div>' +
        '<div class="m"><span>' + (rule ? esc(rule.keyword) : '—') + '</span><span>' + ago(l.at) + '</span></div>' +
        '<p class="ibx-snip">' + esc(l.comment) + '</p>' +
        '<p class="ibx-mini">→ ' + esc(l.reply) + (l.link ? ' · <span dir="ltr">' + esc(l.link) + '</span>' : '') + '</p></div>';
    }).join('');
  }

  function automationView(brand) {
    var rules = C.rulesOf(brand.id), on = rules.filter(function (r) { return r.enabled; }).length;
    var leads = rules.reduce(function (a, r) { return a + (r.leads || 0); }, 0);
    return '<div class="grid ibx-kpis">' +
      '<div class="kpi red"><b>' + on + '</b><span>' + L('rules running', 'قواعد شغالة') + '</span></div>' +
      '<div class="kpi"><b>' + leads + '</b><span>' + L('leads', 'leads') + '</span></div>' +
      '<div class="kpi"><b>' + C.logOf(brand.id).length + '</b><span>' + L('logged replies', 'ردود في السجل') + '</span></div></div>' +
      '<div class="ibx-note">' + L('Comment → private message → link. The engine runs on this device now; sending waits for the channel to be linked.', 'كومنت ← رسالة خاصة ← لينك. المحرك شغال على الجهاز دلوقتي؛ الإرسال مستني القناة تتربط.') + '</div>' +
      '<h2>' + L('Rules', 'القواعد') + '</h2>' + rulesView(brand) +
      '<h2>' + L('Engine', 'المحرك') + '</h2>' + engineView(brand) +
      '<h2>' + L('Log', 'السجل') + '</h2>' + logView(brand);
  }

  function channelCard(c) {
    var st = C.channelState(c.key), open = ui.openChannel === c.key;
    var saved = (C.store.state.fields || {})[c.key] || {};
    return '<div class="card ibx-ch"><div class="ibx-chhead"><i class="ibx-ico">' + ICON[c.key] + '</i>' +
      '<div class="t">' + esc(c.name) + '<div class="ibx-mini">' + esc(c.kind) + '</div></div>' +
      '<span class="pill ' + (st === 'verified' ? 'done' : 'ibx-wait') + '">' + stateShort(st) + '</span></div>' +
      (open ? '<div class="ibx-chbody">' +
        '<h2>' + L('What you need', 'المطلوب منك') + '</h2><ol class="ibx-ol">' + c.steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
        '<h2>' + L('Fields', 'البيانات') + '</h2>' + c.fields.map(function (f) {
          return '<label class="fld"><span>' + esc(f.label) + '</span><input data-ch="' + c.key + '" data-k="' + f.key + '" dir="ltr" ' +
            (f.secret ? 'type="password" ' : '') + 'value="' + esc(saved[f.key] && !f.secret ? saved[f.key] : '') + '" placeholder="' + (saved[f.key] ? '••••' : '') + '">' +
            '<span class="ibx-mini">' + esc(f.hint) + '</span></label>';
        }).join('') +
        '<h2>' + L('Webhook', 'Webhook') + '</h2><div class="ibx-code" dir="ltr">' + esc(c.webhook) + '</div>' +
        '<h2>' + L('Limits', 'حدود لازم تعرفها') + '</h2><ul class="ibx-ul">' + c.limits.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' +
        '<div class="ibx-row2"><button class="btn" data-act="chsave" data-ch="' + c.key + '">' + L('Save', 'حفظ') + '</button>' +
        '<button class="btn ghost" data-act="chtest" data-ch="' + c.key + '">' + L('Test', 'اختبار اتصال') + '</button></div>' +
        '<p class="ibx-mini">' + L('Saving keeps the values on this device. A real connection test and sending need the inbox server.', 'الحفظ بيخلي القيم على الجهاز. اختبار الاتصال الحقيقي والإرسال محتاجين سيرفر الصندوق.') + '</p>' +
        '</div>' : '<button class="btn ghost" data-act="chexp" data-ch="' + c.key + '">' + L('Linking steps and fields', 'خطوات الربط والحقول') + '</button>') +
      '</div>';
  }

  function settingsView(brand) {
    var p = C.store.state.profile, pr = C.store.state.prefs;
    return '<h2>' + L('Profile', 'البروفايل') + '</h2><div class="card">' +
      '<label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="ibx-pn" value="' + esc(p.name) + '"></label>' +
      '<label class="fld"><span>' + L('Email', 'الإيميل') + '</span><input id="ibx-pe" dir="ltr" value="' + esc(p.email) + '"></label>' +
      '<button class="btn" data-act="psave">' + L('Save', 'حفظ') + '</button></div>' +
      '<h2>' + L('Notifications', 'الإشعارات') + '</h2><div class="card">' +
      '<div class="ibx-swrow"><span>' + L('New comments', 'كومنتات جديدة') + '</span><button class="ibx-switch' + (pr.notifyComments ? ' on' : '') + '" data-act="pref" data-k="notifyComments"><i></i></button></div>' +
      '<div class="ibx-swrow"><span>' + L('New messages', 'رسايل جديدة') + '</span><button class="ibx-switch' + (pr.notifyDm ? ' on' : '') + '" data-act="pref" data-k="notifyDm"><i></i></button></div>' +
      '<div class="ibx-swrow"><span>' + L('Automation runs', 'تشغيل الأوتوميشن') + '</span><button class="ibx-switch' + (pr.autoReplyEnabled ? ' on' : '') + '" data-act="pref" data-k="autoReplyEnabled"><i></i></button></div></div>' +
      '<h2>' + L('Channels', 'القنوات') + '</h2>' + C.CHANNELS.map(channelCard).join('') +
      '<h2>' + L('Demo data', 'بيانات العرض') + '</h2><div class="card"><p class="ibx-mini">' + L('Brands, messages and rules here are made up and marked DEMO.', 'البراندات والرسايل والقواعد هنا متألفة ومعلّمة DEMO.') + '</p>' +
      '<div class="ibx-row2"><button class="btn ghost" data-act="demoreset">' + L('Reset demo', 'إعادة تعيين') + '</button>' +
      '<button class="btn ghost ibx-danger" data-act="democlear">' + L('Clear demo', 'مسح بيانات العرض') + '</button></div></div>' +
      '<p class="ibx-mini" style="margin-top:16px">' + L('Inbox module v1 · local data', 'موديول الصندوق v1 · بيانات محلية') + '</p>';
  }

  function brandView(brand) {
    var body = ui.tab === 'comments' ? commentsView(brand)
      : ui.tab === 'automation' ? automationView(brand)
        : ui.tab === 'settings' ? settingsView(brand)
          : inboxView(brand);
    return '<button class="ibx-back" data-act="back">' + L('‹ Brands', '‹ البراندات') + '</button>' +
      '<h1>' + esc(brand.name) + (brand.demo ? ' <span class="pill ibx-demo">DEMO</span>' : '') + '</h1>' +
      '<p class="sub">' + esc(brand.subtitle || '') + ' · ' + brand.channels.map(function (k) { return C.channelOf(k).label; }).join(' · ') + '</p>' +
      tabsView() + body;
  }

  function threadView(brand) {
    var t = C.threadById(ui.threadId);
    if (!t) return '<div class="empty">' + L('Not found.', 'مش موجود.') + '</div>';
    var ch = C.channelOf(t.channel);
    var lastDay = '';
    var msgs = t.messages.map(function (m) {
      var d = new Date(String(m.at).replace(' ', 'T'));
      var dayKey = isNaN(d) ? '' : d.toDateString();
      var lbl = '';
      if (dayKey && dayKey !== lastDay) {
        lastDay = dayKey;
        lbl = '<div class="ibx-day">' + (dayKey === new Date().toDateString() ? L('Today', 'النهاردة')
          : dayKey === new Date(Date.now() - 864e5).toDateString() ? L('Yesterday', 'امبارح')
          : d.getDate() + '/' + (d.getMonth() + 1)) + '</div>';
      }
      return lbl +
        '<div class="ibx-b ' + (m.direction === 'in' ? 'in' : 'out') + '">' + esc(m.body) +
        '<div class="ibx-bmeta"><span dir="ltr">' + clock(m.at) + '</span>' +
        (m.draft ? '<span class="pill ibx-wait">' + L('draft — not sent', 'مسودة — مش مبعوتة') + '</span>' : m.direction === 'out' ? '<span class="pill done">' + L('sent', 'اتبعتت') + '</span>' : '') +
        (m.demo ? '<span class="pill ibx-demo">DEMO</span>' : '') + '</div></div>';
    }).join('');
    var locked = '<div class="ibx-locked"><i class="ibx-bdot"></i><span>' +
      (t.demo ? L('Demo thread — the reply stays locked.', 'موضوع demo — الرد مقفول.')
        : L('Reply locked: ' + ch.label + ' is not linked.', 'الرد متوقف: ' + ch.label + ' مش مربوطة.')) + '</span></div>' +
      '<div class="ibx-compose"><input disabled placeholder="' + L('Reply is locked', 'الرد مقفول') + '"><button class="btn" disabled>' + L('Send', 'ابعت') + '</button></div>';
    return '<button class="ibx-back" data-act="backbrand">' + L('‹ Back', '‹ رجوع') + '</button>' +
      '<div class="ibx-thead"><div class="ibx-av big">' + esc(initials(t.contact_name)) + '</div><div><div class="t">' + esc(t.contact_name) +
      (t.demo ? ' <span class="pill ibx-demo">DEMO</span>' : '') + '</div>' +
      '<div class="m"><span>' + esc(ch.label) + '</span><span>' + (t.kind === 'comment' ? L('comment', 'كومنت') : L('direct message', 'رسالة مباشرة')) + '</span>' +
      '<span dir="ltr">' + esc(t.contact_handle) + '</span></div></div></div>' +
      (t.context ? '<div class="ibx-ctx">' + esc(t.context) + '</div>' : '') +
      '<div class="ibx-msgs">' + msgs + '</div>' +
      (t.kind === 'comment' ? '<button class="btn big ibx-red" data-act="dm" data-id="' + esc(t.id) + '">' + L('Reply privately', 'رد على الخاص') + '</button>' : '') +
      locked;
  }

  function shell() {
    var brand = ui.brandId ? C.brandById(ui.brandId) : null;
    if (ui.screen === 'thread' && brand) return threadView(brand);
    if (ui.screen === 'brand' && brand) return brandView(brand);
    return brandsView();
  }

  function paint() {
    if (!host) return;
    var y = host.getBoundingClientRect().top;
    host.innerHTML = shell();
    var input = host.querySelector('#ibx-q');
    if (input) input.addEventListener('input', function (e) { ui.q = e.target.value; var p = host.querySelector('.ibx-tbody'); paintKeep(); });
    var tc = host.querySelector('#ibx-tc');
    if (tc) tc.addEventListener('input', function (e) { ui.tester = e.target.value; });
    var tch = host.querySelector('#ibx-tch');
    if (tch) tch.addEventListener('change', function (e) { ui.testerChannel = e.target.value; });
    void y;
  }
  function paintKeep() {
    /* إعادة رسم قايمة المواضيع بس من غير ما نلمس فوكس البحث */
    var brand = C.brandById(ui.brandId); if (!brand || ui.tab !== 'inbox') return paint();
    var q = host.querySelector('#ibx-q');
    var html = inboxView(brand);
    var wrap = document.createElement('div');
    wrap.innerHTML = html;
    var oldList = host.querySelectorAll('.ibx-trow, .empty');
    var newList = wrap.querySelectorAll('.ibx-trow, .empty');
    [].forEach.call(oldList, function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    var anchor = host.querySelector('#ibx-q');
    [].forEach.call(newList, function (n) { anchor.parentNode.insertBefore(n, anchor.nextSibling); });
    void q;
  }

  /* ---------------------------------------------------------------- events */

  function onAct(e) {
    var el = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!el || !host.contains(el)) return;
    var act = el.getAttribute('data-act'), id = el.getAttribute('data-id'), ch = el.getAttribute('data-ch');
    if (act === 'open') { ui.brandId = id; ui.screen = 'brand'; ui.tab = 'inbox'; ui.filter = 'all'; ui.q = ''; return paint(); }
    if (act === 'back') { ui.screen = 'brands'; ui.brandId = null; return paint(); }
    if (act === 'backbrand') { ui.screen = 'brand'; ui.threadId = null; return paint(); }
    if (act === 'tab') { ui.tab = el.getAttribute('data-tab'); return paint(); }
    if (act === 'filter') { ui.filter = el.getAttribute('data-f'); return paint(); }
    if (act === 'thread') { ui.threadId = id; ui.screen = 'thread'; C.markRead(id, true); return paint(); }
    if (act === 'brandnew') { ui.brandForm = true; return paint(); }
    if (act === 'brandcancel') { ui.brandForm = false; return paint(); }
    if (act === 'addbrand') {
      var n = host.querySelector('#ibx-bn'), s = host.querySelector('#ibx-bs');
      if (!n || !n.value.trim()) return;
      var b = C.addBrand(n.value.trim(), s ? s.value.trim() : '');
      ui.brandForm = false; ui.brandId = b.id; ui.screen = 'brand'; ui.tab = 'inbox';
      return paint();
    }
    if (act === 'toggle') {
      var r = C.toggleRule(id, el.getAttribute('class').indexOf('on') < 0);
      void r; return paint();
    }
    if (act === 'delrule') { C.deleteRule(id); return paint(); }
    if (act === 'rulenew') { ui.newRule = true; return paint(); }
    if (act === 'rulecancel') { ui.newRule = false; return paint(); }
    if (act === 'rch') { el.classList.toggle('on'); return; }
    if (act === 'addrule') {
      var k = host.querySelector('#ibx-rk'), rp = host.querySelector('#ibx-rr'), lk = host.querySelector('#ibx-rl');
      var chs = [].slice.call(host.querySelectorAll('[data-act="rch"].on')).map(function (x) { return x.getAttribute('data-ch'); });
      if (!k || !k.value.trim() || !rp || !rp.value.trim()) return;
      C.addRule(ui.brandId, { keyword: k.value.trim(), reply: rp.value.trim(), link: lk ? lk.value.trim() : '', channels: chs, enabled: true });
      ui.newRule = false; return paint();
    }
    if (act === 'run') {
      var box = host.querySelector('#ibx-tc');
      var text = (box ? box.value : ui.tester || '').trim();
      if (!text) return;
      ui.tester = text;
      var res = C.runEngine(ui.brandId, ui.testerChannel, L('Test customer', 'عميل تجريبي'), text);
      ui.result = res; ui.tester = '';
      return paint();
    }
    if (act === 'dm') {
      var out = C.replyPrivately(id);
      if (out && out.dm) { ui.threadId = out.dm.id; ui.screen = 'thread'; return paint(); }
      return;
    }
    if (act === 'chexp') { ui.openChannel = ui.openChannel === ch ? null : ch; return paint(); }
    if (act === 'chsave') {
      var vals = {};
      [].forEach.call(host.querySelectorAll('[data-ch="' + ch + '"][data-k]'), function (i) { vals[i.getAttribute('data-k')] = i.value; });
      C.saveChannelFields(ch, vals);
      var st = C.channelState(ch);
      if (root.CRM_SAY) root.CRM_SAY(L('Saved on this device.', 'اتحفظ على الجهاز.'));
      if (st === 'credentials_saved') { /* محفوظ بس مش متأكد */ }
      return paint();
    }
    if (act === 'chtest') {
      if (root.CRM_SAY) root.CRM_SAY(L('A real connection test needs the inbox server.', 'اختبار الاتصال الحقيقي محتاج سيرفر الصندوق.'));
      return;
    }
    if (act === 'psave') {
      var pn = host.querySelector('#ibx-pn'), pe = host.querySelector('#ibx-pe');
      C.updateProfile({ name: pn ? pn.value.trim() : '', email: pe ? pe.value.trim() : '' });
      if (root.CRM_SAY) root.CRM_SAY(L('Saved.', 'اتحفظ.'));
      return paint();
    }
    if (act === 'pref') {
      var key = el.getAttribute('data-k');
      var cur = C.store.state.prefs[key];
      var patch = {}; patch[key] = !cur; C.updatePrefs(patch); return paint();
    }
    if (act === 'demoreset') { C.store.reset(); ui.screen = 'brands'; ui.brandId = null; if (root.CRM_SAY) root.CRM_SAY(L('Demo restored.', 'بيانات العرض رجعت.')); return paint(); }
    if (act === 'democlear') { C.store.clearDemo(); ui.screen = 'brands'; ui.brandId = null; if (root.CRM_SAY) root.CRM_SAY(L('Demo cleared.', 'بيانات العرض اتمسحت.')); return paint(); }
  }

  /* ------------------------------------------------------------------ API */

  root.ShadowsInbox = {
    mount: function (el) {
      host = el;
      if (!C.store.state) C.store.load();
      host.classList.add('ibx-host');
      if (!host.__ibxBound) { host.__ibxBound = true; host.addEventListener('click', onAct); }
      paint();
      return root.ShadowsInbox;
    },
    unmount: function () { host = null; },
    /* للـhost: يقدر يودّي المستخدم على براند معيّن أو تاب معيّن */
    open: function (opts) {
      opts = opts || {};
      if (opts.brandId) { ui.brandId = opts.brandId; ui.screen = 'brand'; }
      if (opts.tab) ui.tab = opts.tab;
      if (opts.threadId) { ui.threadId = opts.threadId; ui.screen = 'thread'; }
      paint();
    },
    ui: ui
  };

  /* ربط تلقائي مع غلاف الـCRM: أول ما القسم يترسم، الموديول بيمسك العنصر بتاعه */
  root.ShadowsInboxAutoMount = function () {
    var el = document.getElementById('ibxhost');
    if (el && !el.__ibxBound) root.ShadowsInbox.mount(el);
  };
})(typeof window !== 'undefined' ? window : this);
