/* Data layer. One small API, two engines:
   - "live": Supabase (shared database + real login), used when js/config.js has the project URL and key.
   - "demo": everything stays in this device's localStorage (so the app can be tried before the backend is connected). */
(function () {
  'use strict';
  var CFG = window.CRM_CONFIG || {};
  var liveCfg = !!(CFG.supabaseUrl && CFG.supabaseKey), live = liveCfg, dm = false;
  var realLS = window.localStorage, LS = realLS;
  /* in-memory stand-in for localStorage: the tryout demo never touches saved data or the real session */
  function memLS() { var d = {}; return { getItem: function (k) { return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : null; }, setItem: function (k, v) { d[k] = String(v); }, removeItem: function (k) { delete d[k]; }, key: function (i) { return Object.keys(d)[i] || null; }, get length() { return Object.keys(d).length; } }; }
  var TABLES = ['client_identity', 'client_materials', 'attendance_required', 'chat_messages', 'tasks', 'task_comments', 'leaves', 'resignations', 'clients', 'attendance', 'notifications', 'decisions', 'task_ack', 'stars', 'broadcasts', 'expenses', 'assets', 'client_members', 'client_notes', 'invoices', 'retainers', 'time_entries', 'content_items', 'meeting_notes', 'payroll'];
  var me = null; // current profile {id,email,name,role}

  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now() + Math.random().toString(16).slice(2)); }
  function jget(k, d) { try { var v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function jset(k, v) { LS.setItem(k, JSON.stringify(v)); }
  var now = function () { return new Date().toISOString(); };

  /* ---------------- DEMO engine ---------------- */
  function SL(en, ar) { try { return localStorage.getItem('crm.lang') === 'ar' ? ar : en; } catch (e) { return en; } }
  /* sign-in lockout: 5 wrong passwords on one account locks it for 2 minutes */
  var MAX_TRIES = 5, LOCK_MIN = 2;
  function lockGet(em) { return (jget('crm.locks', {}))[em] || { n: 0, until: 0 }; }
  function lockPut(em, v) { var all = jget('crm.locks', {}); if (v) all[em] = v; else delete all[em]; jset('crm.locks', all); }
  function lockLeft(L) { return L.until > Date.now() ? Math.ceil((L.until - Date.now()) / 60000) : 0; }
  function lockClear(em) { lockPut(em, null); }
  function lockFail(em) {
    var L = lockGet(em); if (L.until && L.until <= Date.now()) L = { n: 0, until: 0 };
    L.n++; var locked = L.n >= MAX_TRIES; if (locked) L.until = Date.now() + LOCK_MIN * 60000;
    lockPut(em, L); return { n: L.n, locked: locked };
  }
  function lockAlert(em) {   // demo: in-app alert to every admin (live: see sql/round4.sql + edge function)
    var users = demo.users(), who = users.filter(function (x) { return x.email === em; })[0]; if (!who) return;
    var rows = demo.t('notifications');
    users.filter(function (x) { return x.role === 'admin'; }).forEach(function (ad) { rows.unshift({ id: uid(), user_id: ad.id, kind: 'login_locked', ref: 'home', subject: '', actor: who.id, read: false, created_at: new Date().toISOString() }); });
    demo.saveT('notifications', rows);
  }
  var demo = {
    users: function () { return jget('crm.users', []); },
    saveUsers: function (u) { PTS_CACHE = {}; jset('crm.users', u); },
    t: function (n) { return jget('crm.t.' + n, []); },
    saveT: function (n, rows) { PTS_CACHE = {}; jset('crm.t.' + n, rows); },
    signUp: function (o) {
      var users = demo.users();
      if (users.some(function (u) { return u.email === o.email.toLowerCase(); })) throw new Error('exists');
      var u = { id: uid(), email: o.email.toLowerCase(), pw: o.password, name: o.name || o.email.split('@')[0], role: ((window.CRM_CONFIG||{}).adminEmails||[]).map(function(x){return x.toLowerCase()}).indexOf(o.email.toLowerCase()) > -1 ? 'admin' : 'employee', created_at: now() };
      users.push(u); demo.saveUsers(users); jset('crm.session', u.id); me = pub(u); return me;
    },
    signIn: function (o) {
      var em = o.email.toLowerCase(), L = lockGet(em), left = lockLeft(L);
      if (left > 0) throw new Error('locked:' + left);
      var u = demo.users().filter(function (x) { return x.email === em && x.pw === o.password; })[0];
      if (!u) {
        var r = lockFail(em);
        if (r.locked) { lockAlert(em); throw new Error('locked:' + Math.ceil(LOCK_MIN)); }
        throw new Error('bad:' + (MAX_TRIES - r.n));
      }
      lockClear(em);
      jset('crm.session', u.id); me = pub(u); return me;
    },
    session: function () { var id = jget('crm.session', null); var u = demo.users().filter(function (x) { return x.id === id; })[0]; me = u ? pub(u) : null; return me; },
    profiles: function () { return demo.users().map(pub); },
    seed: function () {
      if (jget('crm.seedv', 0) < 3) { Object.keys(LS).filter(function (k) { return k.indexOf('crm.') === 0 && k !== 'crm.lang' && k !== 'crm.theme'; }).forEach(function (k) { LS.removeItem(k); }); jset('crm.seedv', 3); }
      var users = demo.users(), ex = users.filter(function (u) { return u.email === 'demo@shadows.local'; })[0];
      if (ex) { jset('crm.session', ex.id); me = pub(ex); return me; }
      var boss = { id: uid(), email: 'demo@shadows.local', pw: 'demo', name: SL('Demo Admin', 'مدير تجريبي'), role: 'admin', created_at: now() };
      var a = { id: uid(), email: 'sara@shadows.local', pw: 'demo', name: SL('Sara', 'سارة'), role: 'employee', created_at: now() };
      var b = { id: uid(), email: 'omar@shadows.local', pw: 'demo', name: SL('Omar', 'عمر'), role: 'employee', created_at: now() };
      users.push(boss, a, b); demo.saveUsers(users);
      var d = function (n) { return new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); };
      var ago = function (n) { return new Date(Date.now() - n * 864e5).toISOString(); };
      demo.saveT('tasks', [
        { id: uid(), created_by: boss.id, assigned_to: a.id, title: SL('Shoot the Nour Bakery reel', 'تصوير ريل مخبز نور'), description: SL('Friday morning. Bring the grips.', 'الجمعة الصبح. هاتوا معدات التثبيت.'), priority: 'high', status: 'in_progress', due_date: d(1), created_at: ago(1), updated_at: ago(1) },
        { id: uid(), created_by: boss.id, assigned_to: b.id, title: SL('Edit the Atlas Fitness teaser', 'عمل مونتاج تيزر أطلس فيتنس'), description: SL('Cut to 20 seconds, vertical.', 'قصّه لـ 20 ثانية بالطول.'), priority: 'urgent', status: 'todo', due_date: d(-1), created_at: ago(2), updated_at: ago(2) },
        { id: uid(), created_by: boss.id, assigned_to: a.id, title: SL('Send the weekly report', 'إرسال التقرير الأسبوعي'), description: '', priority: 'normal', status: 'done', due_date: d(-1), created_at: ago(6), updated_at: ago(4) }
      ]);
      demo.saveT('broadcasts', [
        { id: uid(), from_user: boss.id, body: SL('Client meeting moved to 4 PM today. Everyone in the studio by 3:30.', 'اجتماع العميل اتأجل لـ 4 العصر النهارده. الكل في الاستوديو 3:30.'), urgent: true, created_at: ago(0.1) }
      ]);
      demo.saveT('stars', [
        { id: uid(), user_id: a.id, week_start: (function () { var x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() - 6 + 7) % 7)); return x.toISOString().slice(0, 10); })(), picked_by: boss.id, created_at: ago(1) }
      ]);
      demo.saveT('task_ack', []); demo.saveT('voice_notes', []);
      demo.saveT('notifications', [
        { id: uid(), user_id: boss.id, kind: 'leave_req', ref: 'leaves', subject: 'annual', actor: a.id, read: false, created_at: ago(0.05) },
        { id: uid(), user_id: boss.id, kind: 'task_done', ref: 'tasks', subject: 'Send the weekly report', actor: a.id, read: false, created_at: ago(0.3) }
      ]);
      demo.saveT('decisions', [
        { id: uid(), kind: 'leave', ref_id: uid(), subject_user: b.id, decided_by: boss.id, decision: 'approved', note: '', created_at: ago(5) }
      ]);
      demo.saveT('leaves', [
        { id: uid(), user_id: a.id, type: 'annual', start_date: d(9), end_date: d(12), days: 4, reason: SL('Family trip', 'سفر عائلي'), status: 'pending', created_at: ago(1) },
        { id: uid(), user_id: b.id, type: 'sick', start_date: d(-5), end_date: d(-4), days: 2, reason: '', status: 'approved', created_at: ago(6) }
      ]);
      demo.saveT('clients', [
        { id: uid(), created_by: boss.id, name: SL('Nour Bakery', 'مخبز نور'), contact: SL('Mariam', 'مريم'), phone: '+201000000001', email: '', status: 'active', notes: SL('Monthly reels and product photos.', 'ريلز شهرية وصور منتجات.'), created_at: ago(20) },
        { id: uid(), created_by: boss.id, name: SL('Atlas Fitness', 'أطلس فيتنس'), contact: SL('Hesham', 'هشام'), phone: '+201000000002', email: '', status: 'lead', notes: SL('Asked for a campaign quote.', 'طلب عرض سعر لحملة.'), created_at: ago(3) }
      ]);
      demo.saveT('attendance', [
        { id: uid(), user_id: a.id, check_in: ago(0.3), check_out: null, created_at: ago(0.3) },
        { id: uid(), user_id: b.id, check_in: ago(1.4), check_out: ago(1.05), created_at: ago(1.4) },
        { id: uid(), user_id: a.id, check_in: ago(1.4), check_out: ago(1.08), created_at: ago(1.4) }
      ]);
      var tk = demo.t('tasks'); tk.push({ id: uid(), created_by: boss.id, assigned_to: null, team: true, title: SL('Everyone: prepare for tomorrow\'s presentation', 'الكل: جهّزوا لعرض بكرة'), description: SL('Read the deck and note two questions each.', 'اقرأوا العرض وسجّلوا سؤالين لكل واحد.'), priority: 'high', status: 'todo', due_date: d(1), created_at: ago(0.2), updated_at: ago(0.2) }); demo.saveT('tasks', tk);
      demo.saveT('expenses', [
        { id: uid(), user_id: a.id, kind: 'expense', amount: 350, note: SL('Props for the bakery shoot', 'إكسسوارات تصوير المخبز'), status: 'pending', created_at: ago(0.5) },
        { id: uid(), user_id: b.id, kind: 'advance', amount: 2000, note: SL('Advance on this month', 'سلفة على الشهر ده'), status: 'approved', created_at: ago(4) }
      ]);
      (function () { var mk = function (n) { var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); };
        var AD = [[1500, 0, 800, 0], [1200, 500, 0, 600], [0, 400, 1000, 0]], DE = [[0, 1000, 0, 500], [400, 0, 0, 250], [750, 0, 300, 0]], BASE = [18000, 9500, 8200], rows = [];
        [boss, a, b].forEach(function (u, k) { for (var n = 0; n < 4; n++) rows.push({ id: uid(), user_id: u.id, month: mk(n), base: BASE[k], additions: AD[k][n], deductions: DE[k][n], note: n === 0 && k === 1 ? SL('Includes the shoot bonus', 'فيها مكافأة التصوير') : '', created_at: ago(n * 30) }); });
        demo.saveT('payroll', rows); })();
      var cl = demo.t('clients');
      demo.saveT('assets', [
        { id: uid(), user_id: boss.id, scope: 'company', client_id: null, name: SL('Brand kit', 'هوية الشركة'), url: 'https://example.com/brand-kit', note: SL('Logos and colours', 'اللوجوهات والألوان'), created_at: ago(30) },
        { id: uid(), user_id: boss.id, scope: 'client', client_id: cl[0] && cl[0].id, name: SL('Nour Bakery photos', 'صور مخبز نور'), url: 'https://example.com/nour', note: '', created_at: ago(10) }
      ]);
      demo.saveT('resignations', []); demo.saveT('task_comments', []);
      /* richer demo data: more people in teams, clients with members, client-linked tasks, leaves for the calendar */
      (function () {
        var us = demo.users(), nm = function (en, ar, em, team) { var u = { id: uid(), email: em, pw: 'demo', name: SL(en, ar), role: 'employee', team: team, created_at: now() }; us.push(u); return u; };
        us.forEach(function (u) { if (u.email === 'sara@shadows.local') u.team = 'production'; if (u.email === 'omar@shadows.local') u.team = 'editing'; });
        var nada = nm('Nada', 'ندى', 'nada@shadows.local', 'design'), karim = nm('Karim', 'كريم', 'karim@shadows.local', 'editing'), hana = nm('Hana', 'هنا', 'hana@shadows.local', 'social');
        demo.saveUsers(us);
        var sara = us.filter(function (u) { return u.email === 'sara@shadows.local'; })[0], omar = us.filter(function (u) { return u.email === 'omar@shadows.local'; })[0];
        var cs = demo.t('clients');
        var zahra = { id: uid(), created_by: boss.id, name: SL('Zahra Dental', 'عيادات زهرة'), contact: SL('Dr. Zahra', 'د. زهرة'), phone: '+201000000003', email: '', status: 'active', notes: SL('Weekly social posts and a Ramadan campaign.', 'بوستات أسبوعية وحملة رمضان.'), created_at: ago(20) };
        var pixel = { id: uid(), created_by: boss.id, name: SL('Pixel Studio', 'بيكسل ستوديو'), contact: SL('Tamer', 'تامر'), phone: '+201000000004', email: '', status: 'paused', notes: SL('Paused until next quarter.', 'موقوف لحد الربع الجاي.'), created_at: ago(40) };
        cs.push(zahra, pixel); demo.saveT('clients', cs);
        (function () {
          var first = cs[0], ago2 = function (n) { return new Date(Date.now() - n * 864e5).toISOString(); };
          var mats = [
            { id: uid(), client_id: zahra.id, user_id: boss.id, kind: 'photo', title: SL('Clinic front, June shoot', 'واجهة العيادة، تصوير يونيو'), url: 'https://images.example.com/zahra/front.jpg', created_at: ago2(6) },
            { id: uid(), client_id: zahra.id, user_id: boss.id, kind: 'video', title: SL('Ramadan teaser, final cut', 'تيزر رمضان، النسخة النهائية'), url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', created_at: ago2(4) },
            { id: uid(), client_id: zahra.id, user_id: boss.id, kind: 'link', title: SL('Brand folder on Drive', 'فولدر الهوية على درايف'), url: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz', created_at: ago2(3) }
          ];
          if (first && first.id !== zahra.id) mats.push({ id: uid(), client_id: first.id, user_id: boss.id, kind: 'link', title: SL('Menu photos', 'صور المنيو'), url: 'https://drive.google.com/drive/folders/1MenuPhotos', created_at: ago2(2) });
          demo.saveT('client_materials', mats);
          demo.saveT('client_identity', [
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'palette', title: SL('Primary', 'الأساسي'), body: '#0F5C4A', sort: 0, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'palette', title: SL('Accent', 'الثانوي'), body: '#C9A227', sort: 1, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'palette', title: SL('Ink', 'النصوص'), body: '#12211D', sort: 2, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'font', title: 'Cairo', url: 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&display=swap', sort: 3, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'font', title: 'Lalezar', url: 'https://fonts.googleapis.com/css2?family=Lalezar&display=swap', sort: 4, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'copy', title: SL('Tagline', 'الشعار'), body: SL('A calmer kind of dentist.', 'عيادة أهدى.'), sort: 5, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'copy', title: SL('Tone', 'نبرة الكلام'), body: SL('Warm, short sentences, no exclamation marks, always Dr. Zahra.', 'دافي، جمل قصيرة، بدون علامات تعجب، دايماً د. زهرة.'), sort: 6, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'link', title: SL('Website', 'الموقع'), url: 'https://zahra-dental.example.com', sort: 7, created_at: ago2(9) },
            { id: uid(), client_id: zahra.id, created_by: boss.id, kind: 'note', body: SL('Never crop the logo. Site photos are daylight, never flash.', 'اللوجو ميتقصش أبداً. صور الموقع نهار، بدون فلاش.'), sort: 8, created_at: ago2(8) }
          ]);
        })();
        var nour = cs.filter(function (c) { return c.name === SL('Nour Bakery', 'مخبز نور'); })[0], atlas = cs.filter(function (c) { return c.name === SL('Atlas Fitness', 'أطلس فيتنس'); })[0];
        var cm = function (c, u) { return { id: uid(), client_id: c.id, user_id: u.id, created_at: ago(5) }; };
        demo.saveT('client_members', [cm(nour, sara), cm(nour, hana), cm(nour, nada), cm(atlas, omar), cm(atlas, karim), cm(zahra, hana), cm(zahra, nada), cm(zahra, sara)]);
        var tk = demo.t('tasks');
        tk.forEach(function (t) { if (/Nour|نور/.test(t.title)) t.client_id = nour.id; if (/Atlas|أطلس/.test(t.title)) t.client_id = atlas.id; });
        tk.push({ id: uid(), created_by: boss.id, assigned_to: nada.id, title: SL('Design the Ramadan post set', 'تصميم بوستات رمضان'), description: SL('6 posts, brand colours.', '6 بوستات بألوان الهوية.'), priority: 'high', status: 'in_progress', due_date: d(2), client_id: zahra.id, created_at: ago(3), updated_at: ago(1) });
        tk.push({ id: uid(), created_by: boss.id, assigned_to: hana.id, title: SL('Schedule next week captions', 'جدولة كابشنز الأسبوع الجاي'), description: '', priority: 'normal', status: 'todo', due_date: d(4), client_id: zahra.id, created_at: ago(2), updated_at: ago(2) });
        tk.push({ id: uid(), created_by: boss.id, assigned_to: karim.id, title: SL('Colour grade the gym promo', 'كولور جريدينج لإعلان الجيم'), description: SL('Warm, high contrast.', 'ألوان دافية وكونتراست عالي.'), priority: 'normal', status: 'todo', due_date: d(-1), client_id: atlas.id, created_at: ago(5), updated_at: ago(5) });
        demo.saveT('tasks', tk);
        var lv = demo.t('leaves');
        lv.push({ id: uid(), user_id: nada.id, type: 'annual', start_date: d(3), end_date: d(5), days: 3, reason: '', status: 'approved', created_at: ago(8) });
        lv.push({ id: uid(), user_id: karim.id, type: 'annual', start_date: d(8), end_date: d(10), days: 3, reason: SL('Short break', 'راحة قصيرة'), status: 'approved', created_at: ago(7) });
        lv.push({ id: uid(), user_id: hana.id, type: 'sick', start_date: d(1), end_date: d(1), days: 1, reason: '', status: 'approved', created_at: ago(1) });
        demo.saveT('leaves', lv);
      })();
      /* points: ten weeks of required days, check-ins against them, tasks finished on time and
         late, one accepted suggestion and one manual deduction — so the points page shows a real
         period instead of an empty table */
      (function () {
        var us = demo.users();
        us.forEach(function (u) { if (!u.created_at || new Date(u.created_at) > new Date(Date.now() - 90 * 864e5)) u.created_at = new Date(Date.now() - 90 * 864e5).toISOString(); });
        demo.saveUsers(us);
        var staff = us.filter(function (u) { return u.role === 'employee'; });
        var dayOf = function (n) { return new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); };
        var req = [], att = [], tk = demo.t('tasks'), days = [], i, k;
        for (i = 70; i >= 0; i--) { var wd = new Date(Date.now() - i * 864e5).getUTCDay(); if (wd === 5 || wd === 6) continue; days.push(dayOf(i)); }
        days.forEach(function (day) { req.push({ id: uid(), day: day, required_time: '09:00', set_by: boss.id, created_at: day + 'T06:00:00Z' }); });
        demo.saveT('attendance_required', req);
        staff.forEach(function (u, n) {
          days.forEach(function (day, j) {
            var x = (j + n * 3) % 13;
            if (x === 0) return;                                     /* absent */
            var hhmm = x === 1 ? '09:22' : x === 2 ? '09:09' : '08:5' + (n % 5);   /* past the grace / inside it / on time */
            att.push({ id: uid(), user_id: u.id, check_in: day + 'T' + hhmm + ':00+02:00', check_out: null, created_at: day + 'T' + hhmm + ':00+02:00' });
          });
        });
        demo.saveT('attendance', att);
        staff.forEach(function (u, n) {
          for (k = 1; k <= 4; k++) {
            var due = dayOf(6 * k + 2), kind = (n + k) % 3;
            var done = kind === 0 ? due + 'T18:00:00+02:00' : kind === 1 ? dayOf(6 * k + 1) + 'T08:00:00+02:00' : dayOf(6 * k) + 'T11:00:00+02:00';
            tk.push({ id: uid(), created_by: boss.id, assigned_to: u.id, title: SL('Delivered task ' + k + ' for ' + (u.name || u.email), 'Task ' + k + ' لـ ' + (u.name || u.email)), description: '', priority: 'normal', status: 'done', due_date: due, done_at: done, created_at: dayOf(6 * k + 8), updated_at: done, points_value: [5, 8, 6, 10][k - 1], estimate_value: 6 * k, estimate_unit: 'days' });
          }
        });
        demo.saveT('tasks', tk);
        /* every task in the demo carries a value and a duration, so the card shows what it is worth */
        var allT = demo.t('tasks');
        allT.forEach(function (t, n) { if (t.points_value == null) t.points_value = [5, 8, 6, 10, 7][n % 5]; if (t.estimate_value == null && t.due_date) { t.estimate_value = 3 + (n % 4); t.estimate_unit = 'days'; } });
        demo.saveT('tasks', allT);
        var thisMonth = new Date().toISOString().slice(0, 7);
        demo.saveT('point_entries', [
          { id: uid(), user_id: staff[0].id, points: 10, kind: 'suggestion', reason: SL('Suggested the Ramadan angle the client took', 'اقترحت فكرة حملة رمضان اللي العميل وافق عليها'), month: thisMonth, created_by: boss.id, created_at: ago(3) },
          { id: uid(), user_id: staff[2].id, points: 10, kind: 'suggestion', reason: SL('Caught the delivery mistake before the client did', 'لحقت غلطة التسليم قبل العميل'), month: thisMonth, created_by: boss.id, created_at: ago(6) },
          { id: uid(), user_id: staff[1].id, points: -5, kind: 'manual', reason: SL('Left the studio unlocked after a late shoot', 'ساب الاستوديو مفتوح بعد تصوير متأخر'), month: thisMonth, created_by: boss.id, created_at: ago(4) }
        ]);
        demoPoints.settings(); demoPoints.rules();
      })();
      jset('crm.session', boss.id); me = pub(boss); return me;
    }
  };
  function pub(u) { return { id: u.id, email: u.email, name: u.name, role: u.role, team: u.team || '', job_title: u.job_title || null, disabled_at: u.disabled_at || null }; }

  /* ---------------- POINTS: demo engine ---------------- */
  /* The same rules the server applies in sql/round20.sql, over the demo data on this device:
     attendance against the day's required time plus the grace minutes, tasks against the end of
     their due day plus the grace hours, absence on a required day that is not in the future and
     not covered by approved leave, and the manual entries in their own month. */
  var PTS_RULES = [
    { name: 'حضور في الميعاد', event: 'att_on_time', points: 5 },
    { name: 'تأخير في حدود السماح', event: 'att_late', points: 0 },
    { name: 'تأخير بعد السماح', event: 'att_late_grace', points: -5 },
    { name: 'غياب', event: 'att_absent', points: 0 },
    { name: 'Task اتسلّم في الميعاد', event: 'task_on_time', points: 5 },
    { name: 'Task اتأخر في حدود السماح', event: 'task_late', points: 0 },
    { name: 'Task اتأخر بعد السماح', event: 'task_late_grace', points: -5 },
    { name: 'اقتراح مفيد اتقبل', event: 'suggestion', points: 10 }
  ];
  var PTS_SETTINGS = { att_grace_minutes: 15, task_grace_hours: 24, threshold: 1000, review_months: 2 };
  function dCairoDay(iso) { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)); } catch (e) { return String(iso).slice(0, 10); } }
  function dCairoMins(iso) { try { var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).split(':'); return (+p[0]) * 60 + (+p[1]); } catch (e) { var d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); } }
  function dHmMins(t) { var p = String(t || '00:00').split(':'); return (+p[0]) * 60 + (+p[1]); }
  function dShiftMonth(m, n) { var p = m.split('-'); return new Date(Date.UTC(+p[0], +p[1] - 1 + n, 1)).toISOString().slice(0, 7); }
  /* when a task is due: the duration the admin typed counted from the moment it was created, or the
     date it already had. Same rule as the trigger in sql/round20.sql. */
  function dTaskDeadline(t) {
    if (!t) return null;
    if (t.estimate_value != null && Number(t.estimate_value) > 0) {
      var base = new Date(t.created_at || now()).getTime();
      return base + Number(t.estimate_value) * (t.estimate_unit === 'hours' ? 3600e3 : 864e5);
    }
    if (t.due_at) return new Date(t.due_at).getTime();
    if (t.due_date) return dCairoAt(String(t.due_date).slice(0, 10), 0).getTime() + 864e5;
    return null;
  }
  function dDueDateOf(t) { var dl = dTaskDeadline(t); return dl == null ? null : dCairoDay(new Date(dl).toISOString()); }
  /* the instant at which the Cairo clock reads `mins` past midnight on `day` */
  function dCairoAt(day, mins) {
    var base = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + mins * 60000, off, t;
    for (off = -180; off <= 240; off += 30) {
      t = new Date(base - off * 60000);
      if (dCairoDay(t.toISOString()) === day && dCairoMins(t.toISOString()) === mins) return t;
    }
    return new Date(base);
  }

  var PTS_CACHE = {};   /* one month of points, computed once per render instead of once per caller */
  var demoPoints = {
    settings: function () {
      var r = demo.t('point_settings');
      if (!r.length) { r = [Object.assign({ id: 1, created_at: now() }, PTS_SETTINGS)]; demo.saveT('point_settings', r); }
      return r[0];
    },
    saveSettings: function (patch) {
      demoPoints.settings();
      var r = demo.t('point_settings');
      Object.assign(r[0], patch, { updated_at: now() });
      demo.saveT('point_settings', r);
      return r[0];
    },
    rules: function () {
      var r = demo.t('point_rules');
      if (!r.length) { r = PTS_RULES.map(function (x) { return Object.assign({ id: uid(), active: true, created_at: now() }, x); }); demo.saveT('point_rules', r); }
      return r;
    },
    entries: function () { return demo.t('point_entries'); },
    value: function (ev, rules) {
      return (rules || demoPoints.rules()).filter(function (r) { return r.event === ev && r.active; })
        .reduce(function (s, r) { return s + Number(r.points || 0); }, 0);
    },
    calc: function (m) {
      if (PTS_CACHE[m]) return PTS_CACHE[m];
      var rules = demoPoints.rules(), cfg = demoPoints.settings(), rows = [],
        reqs = demo.t('attendance_required') || [], att = demo.t('attendance') || [],
        tasks = demo.t('tasks') || [], leaves = demo.t('leaves') || [], users = demo.users(), today = dCairoDay(now());
      var gAtt = Number(cfg.att_grace_minutes || 0) * 60000, gTask = Number(cfg.task_grace_hours || 0) * 3600e3;
      var first = {};
      att.forEach(function (a) {
        var d = dCairoDay(a.check_in); if (d.slice(0, 7) !== m) return;
        var k = a.user_id + '|' + d; if (!first[k] || a.check_in < first[k]) first[k] = a.check_in;
      });
      Object.keys(first).forEach(function (k) {
        var u = k.split('|')[0], day = k.split('|')[1];
        var req = reqs.filter(function (r) { return r.day === day; })[0]; if (!req) return;
        var deadline = dCairoAt(day, dHmMins(req.required_time)).getTime(), at = new Date(first[k]).getTime();
        var ev = at <= deadline ? 'att_on_time' : at <= deadline + gAtt ? 'att_late' : 'att_late_grace';
        rows.push({ user_id: u, ev: ev, pts: demoPoints.value(ev, rules), ts: first[k], ref: null, note: null, actor: null });
      });
      reqs.filter(function (r) { return r.day.slice(0, 7) === m && r.day <= today; }).forEach(function (r) {
        users.forEach(function (u) {
          if (u.role !== 'employee' || u.disabled_at) return;
          if (dCairoDay(u.created_at) >= r.day) return;
          if (att.some(function (a) { return a.user_id === u.id && dCairoDay(a.check_in) === r.day; })) return;
          if (leaves.some(function (l) { return l.user_id === u.id && l.status === 'approved' && l.start_date <= r.day && l.end_date >= r.day; })) return;
          rows.push({ user_id: u.id, ev: 'att_absent', pts: demoPoints.value('att_absent', rules), ts: dCairoAt(r.day, 0).toISOString(), ref: null, note: null, actor: null });
        });
      });
      tasks.forEach(function (t) {
        if (t.status !== 'done' || !t.assigned_to) return;
        var at = t.done_at || t.updated_at || t.created_at;
        if (dCairoDay(at).slice(0, 7) !== m) return;
        var dl = dTaskDeadline(t); if (dl == null) return;
        var val = Number(t.points_value == null ? 5 : t.points_value), done = new Date(at).getTime();
        var ev = done < dl ? 'task_on_time' : done < dl + gTask ? 'task_late' : 'task_late_grace';
        rows.push({ user_id: t.assigned_to, ev: ev, pts: ev === 'task_on_time' ? val : ev === 'task_late' ? 0 : -val, ts: at, ref: t.id, note: t.title, actor: null });
      });
      demoPoints.entries().filter(function (e) { return e.month === m; }).forEach(function (e) {
        rows.push({ user_id: e.user_id, ev: e.kind === 'suggestion' ? 'suggestion' : 'manual', pts: Number(e.points), ts: e.created_at, ref: e.id, note: e.reason, actor: e.created_by });
      });
      PTS_CACHE[m] = rows;
      return rows;
    },
    total: function (u, m) { return demoPoints.calc(m).filter(function (r) { return r.user_id === u; }).reduce(function (s, r) { return s + Number(r.pts || 0); }, 0); },
    ledger: function (u, m) { return demoPoints.calc(m).filter(function (r) { return r.user_id === u; }).sort(function (a, b) { return String(b.ts).localeCompare(String(a.ts)); }); },
    board: function (m) {
      var tot = {};
      demo.users().forEach(function (u) { if (u.role !== 'admin' && !u.disabled_at) tot[u.id] = 0; });
      demoPoints.calc(m).forEach(function (r) { if (tot[r.user_id] !== undefined) tot[r.user_id] += Number(r.pts || 0); });
      var arr = Object.keys(tot).map(function (id) { return { user_id: id, pts: tot[id] }; });
      arr.sort(function (a, b) { return b.pts - a.pts || (String(a.user_id) < String(b.user_id) ? -1 : 1); });
      var rk = 0, prev = null;
      arr.forEach(function (r, i) { if (prev === null || r.pts !== prev) { rk = i + 1; prev = r.pts; } r.rk = rk; });
      return arr;
    },
    summary: function (m) {
      var cfg = demoPoints.settings(), n = Math.max(1, Number(cfg.review_months || 2)), th = Number(cfg.threshold || 0);
      var months = [], k, rws = [];
      for (k = n - 1; k >= 0; k--) months.push(dShiftMonth(m, -k));
      months.forEach(function (mm) { demoPoints.calc(mm).forEach(function (r) { rws.push({ mon: mm, user_id: r.user_id, pts: Number(r.pts || 0) }); }); });
      var team = demo.users().filter(function (u) { return u.role !== 'admin' && !u.disabled_at; });
      var out = team.map(function (u) {
        var mine = rws.filter(function (r) { return r.user_id === u.id; });
        var sum = function (f) { return mine.filter(f).reduce(function (s, r) { return s + Math.abs(r.pts); }, 0); };
        var net = function (f) { return mine.filter(f).reduce(function (s, r) { return s + r.pts; }, 0); };
        var isM = function (r) { return r.mon === m; };
        return {
          user_id: u.id,
          m_earned: sum(function (r) { return isM(r) && r.pts > 0; }), m_deducted: sum(function (r) { return isM(r) && r.pts < 0; }), m_net: net(isM),
          p_earned: sum(function (r) { return r.pts > 0; }), p_deducted: sum(function (r) { return r.pts < 0; }), p_net: net(function () { return true; }),
          under_line: net(function () { return true; }) < th, threshold: th, months: n,
          first_month: months[0], last_month: m
        };
      });
      out.sort(function (a, b) { return b.p_net - a.p_net || (String(a.user_id) < String(b.user_id) ? -1 : 1); });
      return out;
    },
    me: function (m) {
      var row = demoPoints.board(m).filter(function (x) { return x.user_id === me.id; })[0] || null;
      var s = demoPoints.summary(m).filter(function (x) { return x.user_id === me.id; })[0];
      var cfg = demoPoints.settings(), n = Math.max(1, Number(cfg.review_months || 2)), th = Number(cfg.threshold || 0);
      if (!s) {
        var months = [], k; for (k = n - 1; k >= 0; k--) months.push(dShiftMonth(m, -k));
        var rws = []; months.forEach(function (mm) { demoPoints.calc(mm).forEach(function (r) { if (r.user_id === me.id) rws.push({ mon: mm, pts: Number(r.pts || 0) }); }); });
        var sum = function (f) { return rws.filter(f).reduce(function (a, r) { return a + Math.abs(r.pts); }, 0); };
        var net = function (f) { return rws.filter(f).reduce(function (a, r) { return a + r.pts; }, 0); };
        var isM = function (r) { return r.mon === m; };
        s = { m_earned: sum(function (r) { return isM(r) && r.pts > 0; }), m_deducted: sum(function (r) { return isM(r) && r.pts < 0; }), m_net: net(isM),
          p_earned: sum(function (r) { return r.pts > 0; }), p_deducted: sum(function (r) { return r.pts < 0; }), p_net: net(function () { return true; }),
          threshold: th, months: n, first_month: months[0], last_month: m };
        s.under_line = s.p_net < th;
      }
      return { pts: s.m_net, earned: s.m_earned, deducted: s.m_deducted, rk: row ? row.rk : null, total: demoPoints.board(m).length,
        p_earned: s.p_earned, p_deducted: s.p_deducted, p_net: s.p_net, under_line: s.under_line,
        threshold: s.threshold, months: s.months, first_month: s.first_month, last_month: s.last_month };
    }
  };


  /* ---------------- LIVE engine (Supabase REST) ---------------- */
  var base = (CFG.supabaseUrl || '').replace(/\/+$/, '');
  var tok = jget('crm.tok', null); // {access, refresh, exp}
  function hdr(extra) {
    var h = { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' };
    h.Authorization = 'Bearer ' + (tok ? tok.access : CFG.supabaseKey);
    for (var k in extra) h[k] = extra[k]; return h;
  }
  async function refresh() {
    if (!tok || !tok.refresh) return false;
    var r = await fetch(base + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: CFG.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: tok.refresh }) });
    if (!r.ok) { tok = null; LS.removeItem('crm.tok'); return false; }
    setTok(await r.json()); return true;
  }
  function setTok(j) { tok = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000 - 60000, uid: j.user && j.user.id || (tok && tok.uid) }; jset('crm.tok', tok); if (RT && RT.ok) rtSend('realtime:crm', 'access_token', { access_token: tok.access }); }
  async function api(path, opt) {
    if (tok && Date.now() > tok.exp) await refresh();
    var r = await fetch(base + path, { method: opt.method || 'GET', headers: hdr(opt.headers || {}), body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (r.status === 401 && await refresh()) r = await fetch(base + path, { method: opt.method || 'GET', headers: hdr(opt.headers || {}), body: opt.body ? JSON.stringify(opt.body) : undefined });
    var txt = await r.text(), j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) { var m = (j && (j.msg || j.message || j.error_description || j.error)) || ('HTTP ' + r.status); var e = new Error(m); e.status = r.status; throw e; }
    return j;
  }
  var BUCKET = 'client-materials';
  async function stFetch(path, opt) {
    if (tok && Date.now() > tok.exp) await refresh();
    var h = { apikey: CFG.supabaseKey, Authorization: 'Bearer ' + (tok ? tok.access : CFG.supabaseKey) };
    for (var k in (opt.headers || {})) h[k] = opt.headers[k];
    var r = await fetch(base + '/storage/v1' + path, { method: opt.method || 'GET', headers: h, body: opt.body });
    if (r.status === 401 && await refresh()) { h.Authorization = 'Bearer ' + tok.access; r = await fetch(base + '/storage/v1' + path, { method: opt.method || 'GET', headers: h, body: opt.body }); }
    var txt = await r.text(), j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) { var e = new Error((j && (j.message || j.error)) || ('HTTP ' + r.status)); e.status = r.status; throw e; }
    return j;
  }
  var demoFiles = {};   // demo mode: uploaded files live only in this tab's memory
  var remote = {
    signIn: async function (o) {
      var em = o.email.toLowerCase(), left = lockLeft(lockGet(em));
      if (left > 0) throw new Error('locked:' + left);
      var j;
      try { j = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: o.email, password: o.password } }); }
      catch (x) {
        if (/banned/i.test(x && x.message || '')) throw new Error('banned');
        if (x.status === 400 || x.status === 401 || /invalid/i.test(x.message)) {
          var r = lockFail(em), srv = null;
          try { srv = await api('/rest/v1/rpc/report_failed_login', { method: 'POST', body: { p_email: em } }); } catch (e2) {}
          if (r.locked || (srv && srv.locked)) throw new Error('locked:' + LOCK_MIN);
          throw new Error('bad:' + Math.max(0, MAX_TRIES - Math.max(r.n, (srv && srv.n) || 0)));
        }
        throw x;
      }
      lockClear(em); setTok(j); return remote.session();
    },
    session: async function () {
      if (!tok) { me = null; return null; }
      if (Date.now() > tok.exp && !(await refresh())) { me = null; return null; }
      var u = await api('/auth/v1/user', {}); var rows = await api('/rest/v1/profiles?id=eq.' + u.id + '&select=*', {});
      me = rows[0] ? { id: rows[0].id, email: rows[0].email, name: rows[0].name, role: rows[0].role, team: rows[0].team || '' } : { id: u.id, email: u.email, name: u.email, role: 'employee' };
      return me;
    },
    profiles: async function () { return api('/rest/v1/profiles?select=id,email,name,job_title,role,team,disabled_at&order=created_at.asc', {}); },
    list: async function (t) { return api('/rest/v1/' + t + '?select=*&order=created_at.desc&limit=1000', {}); },
    insert: async function (t, row) { var j = await api('/rest/v1/' + t, { method: 'POST', body: row, headers: { Prefer: 'return=representation' } }); return j[0]; },
    noteSave: async function (rows) { await api('/rest/v1/notifications', { method: 'POST', body: rows, headers: { Prefer: 'return=minimal' } }); },
    update: async function (t, id, patch) { var j = await api('/rest/v1/' + t + '?id=eq.' + id, { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } }); return j[0]; },
    remove: async function (t, id) { var j = await api('/rest/v1/' + t + '?id=eq.' + id, { method: 'DELETE', headers: { Prefer: 'return=representation' } }); if (Array.isArray(j) && !j.length) { var e = new Error('nodelete'); e.status = 403; throw e; } },
    markAllPresent: async function (ids, at) { return api('/rest/v1/rpc/mark_all_present', { method: 'POST', body: { p_ids: ids, p_at: at } }); },
    rpc: async function (fn, body) { return api('/rest/v1/rpc/' + fn, { method: 'POST', body: body || {} }); },
    probeCol: async function (t, col) { try { await api('/rest/v1/' + t + '?select=' + col + '&limit=1', {}); return true; } catch (e) { return false; } },
    clearPage: async function (kind) { return api('/rest/v1/rpc/clear_page', { method: 'POST', body: { p_page: kind } }); },
    clearAvailable: async function () { try { await api('/rest/v1/rpc/clear_page', { method: 'POST', body: { p_page: 'probe' } }); return true; } catch (e) { return e.status !== 404; } },
    saveRequired: async function (day, time, uid) {
      return api('/rest/v1/attendance_required?on_conflict=day', { method: 'POST', body: { day: day, required_time: time, set_by: uid }, headers: { Prefer: 'resolution=merge-duplicates,return=representation' } });
    },
    pushSave: async function (token) {
      if (!live || !me || !token) return;
      try {
        await api('/rest/v1/device_tokens?on_conflict=token', { method: 'POST', body: { user_id: me.id, token: token, platform: 'android', updated_at: new Date().toISOString() }, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
      } catch (e) {}
    },
    pushDrop: async function (token) {
      if (!live || !token) return;
      try { await api('/rest/v1/device_tokens?token=eq.' + encodeURIComponent(token), { method: 'DELETE' }); } catch (e) {}
    }
  };


  /* ---------------- realtime (Supabase Realtime over a websocket) ---------------- */
  var RT = { ws: null, ok: false, ref: 0, hb: null, retry: 0, cb: null, stopped: true, timer: null };
  function rtSend(topic, ev, pl) { try { RT.ws.send(JSON.stringify({ topic: topic, event: ev, payload: pl, ref: String(++RT.ref) })); } catch (e) {} }
  function rtOpen() {
    if (!live || RT.stopped || !tok) return;
    try { RT.ws = new WebSocket(base.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(CFG.supabaseKey) + '&vsn=1.0.0'); } catch (e) { return; }
    var ws = RT.ws;
    ws.onopen = function () {
      var tabs = TABLES.concat(['profiles']).filter(function (t, i, a) { return a.indexOf(t) === i; });
      rtSend('realtime:crm', 'phx_join', { config: { broadcast: { self: false }, presence: { key: '' }, postgres_changes: tabs.map(function (t) { return { event: '*', schema: 'public', table: t }; }) }, access_token: tok && tok.access });
      clearInterval(RT.hb); RT.hb = setInterval(function () { rtSend('phoenix', 'heartbeat', {}); }, 25000);
    };
    ws.onmessage = function (m) {
      var j; try { j = JSON.parse(m.data); } catch (e) { return; }
      if (j.event === 'phx_reply' && j.topic === 'realtime:crm') { var was = RT.ok; RT.ok = j.payload && j.payload.status === 'ok'; if (RT.ok) { RT.retry = 0; if (!was && RT.cb) RT.cb(); } }
      else if (j.event === 'postgres_changes' && RT.cb) RT.cb();
    };
    ws.onclose = function () { RT.ok = false; clearInterval(RT.hb); if (RT.ws === ws) { RT.ws = null; if (!RT.stopped) { RT.timer = setTimeout(rtOpen, Math.min(30000, 1500 * Math.pow(2, RT.retry++))); } } };
    ws.onerror = function () { try { ws.close(); } catch (e) {} };
  }

  /* ---------------- public API ---------------- */
  var Store = {
    mode: live ? 'live' : 'demo',
    signIn: async function (o) { return live ? remote.signIn(o) : demo.signIn(o); },
    changePassword: async function (cur, next) {
      if (!me) throw new Error('auth');
      await Store.signIn({ email: me.email, password: cur });   // re-checks the current password; wrong tries count toward the lock
      if (live) { await api('/auth/v1/user', { method: 'PUT', body: { password: next } }); return; }
      var u = demo.users(); u.forEach(function (x) { if (x.id === me.id) x.pw = next; }); demo.saveUsers(u);
    },
    usage: async function () {   // admins only: { files_bytes, files_count, db_bytes }
      if (live) return api('/rest/v1/rpc/usage_stats', { method: 'POST', body: {} });
      var mats = demo.t('client_materials').concat(demo.t('client_identity') || []), fb = 0, fc = 0; mats.forEach(function (m) { if (m.path) { fb += Number(m.bytes) || 0; fc++; } });
      return { files_bytes: fb, files_count: fc, db_bytes: 9 * 1048576 };
    },
    files: {
      upload: async function (path, file) {
        if (!live) { demoFiles[path] = URL.createObjectURL(file); return; }
        await stFetch('/object/' + BUCKET + '/' + path, { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false', 'cache-control': '3600' } });
      },
      remove: async function (path) {
        if (!live) { delete demoFiles[path]; return; }
        await stFetch('/object/' + BUCKET + '/' + path, { method: 'DELETE' });
      },
      signed: async function (paths) {   // -> { path: url }, links valid for 1 hour
        var out = {}; if (!paths.length) return out;
        if (!live) { paths.forEach(function (p) { if (demoFiles[p]) out[p] = demoFiles[p]; }); return out; }
        var j = await stFetch('/object/sign/' + BUCKET, { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: paths }), headers: { 'Content-Type': 'application/json' } });
        (j || []).forEach(function (x) { if (x.signedURL) out[x.path] = base + '/storage/v1' + x.signedURL; });
        return out;
      }
    },
    realtime: {
      start: function (cb) { if (!live) return; RT.cb = cb; RT.stopped = false; if (!RT.ws) rtOpen(); },
      stop: function () { RT.stopped = true; RT.ok = false; clearTimeout(RT.timer); clearInterval(RT.hb); if (RT.ws) { var w = RT.ws; RT.ws = null; try { w.close(); } catch (e) {} } },
      connected: function () { return RT.ok; },
      token: function () { if (RT.ok && tok) rtSend('realtime:crm', 'access_token', { access_token: tok.access }); },
      ensure: function () { if (!RT.stopped && !RT.ws) { RT.retry = 0; rtOpen(); } }
    },
    session: async function () { return live ? remote.session() : demo.session(); },
    forgetLocal: function () { me = null; tok = null; try { LS.removeItem('crm.tok'); LS.removeItem('crm.entered'); } catch (e) {} },
    signOut: async function () { me = null; if (dm) { dm = false; live = liveCfg; LS = realLS; Store.mode = live ? 'live' : 'demo'; return; } if (live) { try { await api('/auth/v1/logout', { method: 'POST' }); } catch (e) {} tok = null; LS.removeItem('crm.tok'); } else LS.removeItem('crm.session'); },
    demoSeed: async function () {
      if (liveCfg && !dm) { RT.stopped = true; try { Store.realtime.stop(); } catch (e) {} dm = true; live = false; LS = memLS(); Store.mode = 'demo'; }
      return demo.seed();
    },
    inDemo: function () { return dm; },
    profiles: async function () { return live ? remote.profiles() : demo.profiles(); },
    list: async function (t) {
      if (live) return remote.list(t);
      if (t === 'point_rules') return demoPoints.rules();
      if (t === 'point_entries') return demoPoints.entries();
      if (t === 'point_settings') return [demoPoints.settings()];
      var src = demo.t(t); if (t === 'payroll' && me && me.role !== 'admin') src = src.filter(function (r) { return r.user_id === me.id; });   // demo mirror of the RLS rule
      return src.slice().sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });
    },
    noteSave: async function (rows) {
      if (!rows || !rows.length) return;
      if (live) return remote.noteSave(rows);
      var all = demo.t('notifications');
      rows.forEach(function (r) { var x = Object.assign({}, r); x.id = uid(); x.created_at = now(); all.push(x); });
      demo.saveT('notifications', all);
    },
    insert: async function (t, row) {
      row = Object.assign({}, row);
      if (t === 'clients' || t === 'tasks' || t === 'client_identity') row.created_by = me.id; else if (['notifications', 'chat_messages', 'decisions', 'stars', 'broadcasts', 'client_members', 'retainers', 'payroll', 'attendance_required', 'teams', 'staff_notes', 'point_rules', 'point_entries'].indexOf(t) < 0) row.user_id = me.id;
      if (live) return remote.insert(t, row);
      row.id = uid(); row.created_at = now(); if (t === 'tasks') { row.updated_at = row.created_at; row.due_date = dDueDateOf(row); } if (t === 'attendance') { row.check_in = row.created_at; row.check_out = null; }
      var rows = demo.t(t); rows.push(row); demo.saveT(t, rows); return row;
    },
    update: async function (t, id, patch) {
      patch = Object.assign({}, patch); if (t === 'tasks') patch.updated_at = now();
      if (live) return remote.update(t, id, patch);
      if (t === 'profiles') { var us = demo.users(); us.forEach(function (x) { if (x.id === id) Object.assign(x, patch); }); demo.saveUsers(us); return patch; }
      var rows = demo.t(t), r = rows.filter(function (x) { return x.id === id; })[0]; if (r) { Object.assign(r, patch); if (t === 'tasks') r.due_date = dDueDateOf(r); } demo.saveT(t, rows); return r;
    },
    where: async function (t, col, val) {
      if (live) return api('/rest/v1/' + t + '?select=*&' + col + '=eq.' + encodeURIComponent(val) + '&order=created_at.asc', {});
      return demo.t(t).filter(function (r) { return r[col] === val; });
    },
    clearAvailable: async function () { return live ? remote.clearAvailable() : true; },
    probeCol: async function (t, col) { return live ? remote.probeCol(t, col) : true; },
    rpc: async function (fn, body) {
      if (live) return remote.rpc(fn, body);
      if (fn === 'admin_create_account') {
        var us = demo.users();
        if (us.some(function (u) { return String(u.email).toLowerCase() === String(body.p_email).toLowerCase(); })) throw new Error('account_exists');
        var nu = { id: uid(), email: body.p_email, name: body.p_name, role: body.p_role || 'employee', job_title: body.p_job_title || '', team: body.p_team || '', created_at: now() };
        us.push(nu); demo.saveUsers(us); return nu.id;
      }
      return null;
    },
    markAllPresent: async function (ids, at) {
      if (live) return remote.markAllPresent(ids, at);
      var n = 0, rows = demo.t('attendance');
      ids.forEach(function (u) { if (!rows.some(function (r) { return r.user_id === u && String(r.check_in).slice(0, 10) === String(at).slice(0, 10); })) { rows.push({ id: uid(), user_id: u, check_in: at, check_out: null, created_at: at }); n++; } });
      demo.saveT('attendance', rows); return n;
    },
    clearPage: async function (kind) {
      if (live) return remote.clearPage(kind);
      var tb = { tasks: 'tasks', broadcasts: 'broadcasts', stars: 'stars', notifications: 'notifications', attendance: 'attendance' }[kind], all = demo.t(tb), keep = kind === 'notifications' ? all.filter(function (x) { return me && x.user_id !== me.id; }) : []; demo.saveT(tb, keep); return all.length - keep.length;
    },
    remove: async function (t, id) { if (live) return remote.remove(t, id); demo.saveT(t, demo.t(t).filter(function (x) { return x.id !== id; })); },
    saveRequired: function (day, time) {
      if (live) return remote.saveRequired(day, time, me.id);
      var rows = demo.t('attendance_required'), r = rows.filter(function (x) { return x.day === day; })[0];
      if (r) { r.required_time = time; r.set_by = me.id; } else { rows.push({ id: uid(), day: day, required_time: time, set_by: me.id, created_at: now() }); }
      demo.saveT('attendance_required', rows); return Promise.resolve();
    },
    pushSave: function (token) { return live ? remote.pushSave(token) : Promise.resolve(); },
    pushDrop: function (token) { return live ? remote.pushDrop(token) : Promise.resolve(); },
    requestAccount: async function (email, password, role) {
      if (!live) return;   // demo mode: nothing to request
      return api('/rest/v1/rpc/request_account', { method: 'POST', body: { p_email: email, p_password: password, p_role: role } });
    },
    accountRequestStatus: async function (email) {
      if (!live) return 'none';
      return api('/rest/v1/rpc/account_request_status', { method: 'POST', body: { p_email: email } });
    },
    decideAccount: async function (id, approve) {
      if (!live) return;
      return api('/rest/v1/rpc/decide_account', { method: 'POST', body: { p_id: id, p_approve: approve } });
    },
    setDisabled: async function (id, disabled) {
      if (!live) { var us2 = demo.users(); us2.forEach(function (x) { if (x.id === id) x.disabled_at = disabled ? new Date().toISOString() : null; }); demo.saveUsers(us2); return; }
      return api('/rest/v1/rpc/set_user_disabled', { method: 'POST', body: { p_user: id, p_disable: disabled } });
    },
    setRole: async function (id, role) {
      if (live) return remote.update('profiles', id, { role: role });
      var u = demo.users(); u.forEach(function (x) { if (x.id === id) x.role = role; }); demo.saveUsers(u);
    },
    setTeam: async function (id, team) {
      if (live) return remote.update('profiles', id, { team: team });
      var u = demo.users(); u.forEach(function (x) { if (x.id === id) x.team = team; }); demo.saveUsers(u);
    },
    resetDemo: function () { Object.keys(LS).filter(function (k) { return k.indexOf('crm.') === 0; }).forEach(function (k) { LS.removeItem(k); }); },
    points: {
      settings: function () {
        if (live) return remote.list('point_settings').then(function (r) { return (r && r[0]) || null; });
        return Promise.resolve(demoPoints.settings());
      },
      saveSettings: function (patch) {
        var row = Object.assign({ updated_at: new Date().toISOString() }, patch);
        if (live) return remote.update('point_settings', 1, row);
        return Promise.resolve(demoPoints.saveSettings(row));
      },
      board: function (m) { return live ? remote.rpc('points_board', { p_month: m }).then(function (r) { return r || []; }) : Promise.resolve(demoPoints.board(m)); },
      me: function (m) { return live ? remote.rpc('points_me', { p_month: m }).then(function (r) { return (r && r[0]) || null; }) : Promise.resolve(demoPoints.me(m)); },
      ledger: function (u, m) { return live ? remote.rpc('points_ledger', { p_user: u, p_month: m }).then(function (r) { return r || []; }) : Promise.resolve(demoPoints.ledger(u, m)); },
      summary: function (m) { return live ? remote.rpc('points_summary', { p_month: m }).then(function (r) { return r || []; }) : Promise.resolve(demoPoints.summary(m)); }
    },
    me: function () { return me; },
    TABLES: TABLES
  };
  window.Store = Store;
})();
