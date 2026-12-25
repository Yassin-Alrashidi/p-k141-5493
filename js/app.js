(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var T = function (k) { return I18N.t(k); };
  var CFG = window.CRM_CONFIG || {};
  /* build number: bump together with the ?v= refs in index.html and the cache name in sw.js */
  var BUILD = '141';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var ORDER = ['home', 'tasks', 'attend', 'leaves', 'clients', 'materials', 'inbox', 'chat', 'expenses', 'salary', 'points', 'assets', 'resign', 'me'];
  /* wheel order: Home sits in the middle, next pages go right, previous pages go left */
  var DIALORD = ['inbox', 'salary', 'expenses', 'assets', 'resign', 'me', 'home', 'tasks', 'attend', 'leaves', 'clients', 'materials', 'points'];
  function dset(i) { if (dial && i >= 0) dial.set(i); }
  function DI(oi) { return DIALORD.indexOf(ORDER[oi]); }
  var me = null, profiles = [], D = { chat_messages: [], tasks: [], task_comments: [], attendance: [], notifications: [], decisions: [], task_ack: [], stars: [], broadcasts: [], leaves: [], resignations: [], clients: [], retainers: [], expenses: [], assets: [], client_members: [], attendance_required: [] };
  var cur = 0, dial = null, scope = 'mine', filters = { act: 'all', tasks: 'all', leaves: 'all', clients: 'all', q: '', view: 'board' };
  var isMgr = function () { return me && (me.role === 'admin' || me.role === 'manager'); };
  var nameOf = function (id) { var p = profiles.filter(function (x) { return x.id === id; })[0]; return p ? p.name || p.email : '?'; };

  /* ---------- helpers ---------- */
  function toast(m) { var t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2200); }
  /* للموديولات المستقلة (زي الصندوق) عشان تعرض رسالة بنفس شكل التطبيق */
  window.CRM_SAY = function (m) { toast(m); };
  function pill(cls, txt) { return '<span class="pill ' + esc(cls) + '">' + esc(txt) + '</span>'; }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5) + 1; }
  function applyText(root) { [].forEach.call((root || document).querySelectorAll('[data-t]'), function (n) { n.textContent = T(n.getAttribute('data-t')); }); }
  function options(list, prefix, sel) { return list.map(function (v) { return '<option value="' + v + '"' + (v === sel ? ' selected' : '') + '>' + esc(T(prefix + v)) + '</option>'; }).join(''); }
  function mineOrAll(rows, key) { return (isMgr() && scope === 'all') ? rows : rows.filter(function (r) { return r[key || 'user_id'] === me.id; }); }
  function scopeBar() { return isMgr() ? '<div class="chips"><button class="chip' + (scope === 'mine' ? ' on' : '') + '" data-scope="mine">' + T('mine') + '</button><button class="chip' + (scope === 'all' ? ' on' : '') + '" data-scope="all">' + T('team') + '</button></div>' : ''; }
  function chipBar(name, vals, prefix) { return '<div class="chips">' + ['all'].concat(vals).map(function (v) { return '<button class="chip' + (filters[name] === v ? ' on' : '') + '" data-f="' + name + ':' + v + '">' + (v === 'all' ? T('all') : T(prefix + v)) + '</button>'; }).join('') + '</div>'; }


  /* ---------- teams, client members, leave calendar ---------- */
  var TEAMS_LIVE = false, NOTES_LIVE = false, SQL16 = false, SQL17 = false;   /* true once the teams table exists; the team list is whatever the admin creates, nothing is pre-made */
  var teamIds = function (tid) { return profiles.filter(function (p) { return p.team === tid && !p.disabled_at; }).map(function (p) { return p.id; }); };
  var teamList = function () { return (D.teams || []).slice().sort(function (x, y) { return String(x.created_at || '').localeCompare(String(y.created_at || '')); }); };
  var teamKnown = function (t) { return !!t && teamList().some(function (x) { return x.id === t; }); };
  var PAL = ['#E11827', '#8A8A92', '#A9A9B0', '#55555C', '#6B6B73', '#7A7A82', '#C4C4CA', '#5C6B7A'];
  var colOf = function (id) { var n = 0; String(id).split('').forEach(function (c) { n = (n * 31 + c.charCodeAt(0)) % 997; }); return PAL[n % PAL.length]; };
  var teamLabel = function (t) { var x = t ? teamList().filter(function (y) { return y.id === t; })[0] : null; return x ? x.name : T('team.none'); };
  var clientName = function (id) { var c = D.clients.filter(function (x) { return x.id === id; })[0]; return c ? c.name : ''; };
  var membersOf = function (cid) { var ids = D.client_members.filter(function (m) { return m.client_id === cid; }).map(function (m) { return m.user_id; }); return profiles.filter(function (p) { return ids.indexOf(p.id) > -1; }); };
  var avatar = function (p) { var n = (p.name || p.email || '?').trim(); return '<span class="av" style="background:' + colOf(p.id) + '" title="' + esc(n) + '">' + esc(n.charAt(0).toUpperCase()) + '</span>'; };
  var calM = null, calDay = null;
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function leaveCal() {
    var loc = I18N.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', today = ymd(new Date());
    if (!calM) { calM = new Date(); calM.setDate(1); } if (!calDay) calDay = today;
    var vis = D.leaves.filter(function (l) { return l.status === 'approved' || (l.status === 'pending' && (isMgr() || l.user_id === me.id)); });
    var first = new Date(calM.getFullYear(), calM.getMonth(), 1), dim = new Date(calM.getFullYear(), calM.getMonth() + 1, 0).getDate();
    var wk = I18N.lang === 'ar' ? 6 : 1, off = (first.getDay() - wk + 7) % 7;
    var h = '<div class="cal"><div class="calh"><button class="calnav" data-cal="prev" aria-label="prev">' + (document.documentElement.dir === 'rtl' ? '&rsaquo;' : '&lsaquo;') + '</button><b>' + first.toLocaleDateString(loc, { month: 'long', year: 'numeric' }) + '</b><button class="calnav" data-cal="next" aria-label="next">' + (document.documentElement.dir === 'rtl' ? '&lsaquo;' : '&rsaquo;') + '</button></div><div class="calg">';
    for (var i = 0; i < 7; i++) { var dd = new Date(2024, 0, 7 + wk + i); h += '<i class="wd">' + dd.toLocaleDateString(loc, { weekday: 'narrow' }) + '</i>'; }
    for (i = 0; i < off; i++) h += '<span class="cd e"></span>';
    for (var day = 1; day <= dim; day++) {
      var key = calM.getFullYear() + '-' + ('0' + (calM.getMonth() + 1)).slice(-2) + '-' + ('0' + day).slice(-2);
      var who = vis.filter(function (l) { return l.start_date <= key && l.end_date >= key; });
      var dots = who.slice(0, 3).map(function (l) { return '<u style="background:' + colOf(l.user_id) + (l.status === 'pending' ? ';opacity:.4' : '') + '"></u>'; }).join('') + (who.length > 3 ? '<em>+</em>' : '');
      h += '<button class="cd' + (key === today ? ' today' : '') + (key === calDay ? ' sel' : '') + '" data-cal="day:' + key + '"><span>' + day + '</span><div class="dots">' + dots + '</div></button>';
    }
    h += '</div>';
    var offs = vis.filter(function (l) { return l.start_date <= calDay && l.end_date >= calDay; });
    h += '<div class="calday"><small>' + I18N.date(calDay) + '</small>' + (offs.length ? offs.map(function (l) { var p = profiles.filter(function (x) { return x.id === l.user_id; })[0] || { id: l.user_id, name: '?' }; return '<div class="calrow">' + avatar(p) + '<b>' + esc(p.name || p.email) + '</b><span>' + T('lt.' + l.type) + (l.status === 'pending' ? ' · ' + T('cal.pending') : '') + '</span></div>'; }).join('') : '<div class="calnone">' + T('cal.none') + '</div>') + '</div></div>';
    return h;
  }
  function clientTeamSheet(cid) {
    var c = D.clients.filter(function (x) { return x.id === cid; })[0]; if (!c) return;
    var on = membersOf(cid).map(function (p) { return p.id; });
    openSheet('<h2>' + T('cl.manage') + '</h2><p class="sub">' + esc(c.name) + '</p>' + teamList().map(function (x) { return x.id; }).concat(['']).map(function (tm) {
      var ps = profiles.filter(function (p) { return (teamKnown(p.team) ? p.team : '') === tm; }); if (!ps.length) return '';
      return '<h2>' + teamLabel(tm) + '</h2><div class="pick">' + ps.map(function (p) { return '<button class="pk' + (on.indexOf(p.id) > -1 ? ' on' : '') + '" data-cm="' + cid + ':' + p.id + '">' + avatar(p) + '<span>' + esc(p.name || p.email) + '</span></button>'; }).join('') + '</div>';
    }).join('') + '<button class="btn big" data-cmdone="' + cid + '">' + T('save') + '</button>');
  }
  function toggleMember(cid, uid) {
    var ex = D.client_members.filter(function (m) { return m.client_id === cid && m.user_id === uid; })[0];
    return act(function () { return ex ? Store.remove('client_members', ex.id) : Store.insert('client_members', { client_id: cid, user_id: uid }); }).then(function () { clientTeamSheet(cid); });
  }
  function toggleMemberFromProfile(cid, uid) {
    var ex = D.client_members.filter(function (m) { return m.client_id === cid && m.user_id === uid; })[0];
    return act(function () { return ex ? Store.remove('client_members', ex.id) : Store.insert('client_members', { client_id: cid, user_id: uid }); }).then(function () { profileSheet(uid); });
  }

  /* ---------- sheet ---------- */
  var sheetOpen = false;
  function openSheet(html) { $('#sheetin').innerHTML = html; $('#sheet').classList.add('on'); $('#sheetbg').classList.add('on'); sheetOpen = true; $('#sheet').scrollTop = 0; }
  function closeSheet() { matView = null; chatView = null; $('#sheet').classList.remove('on'); $('#sheetbg').classList.remove('on'); sheetOpen = false; }
  $('#sheetbg').addEventListener('click', closeSheet);
  (function () { var sh = $('#sheet'), y0 = 0, dy = 0, on = false;
    sh.addEventListener('touchstart', function (e) { if (sh.scrollTop <= 0) { y0 = e.touches[0].clientY; on = true; dy = 0; } }, { passive: true });
    sh.addEventListener('touchmove', function (e) { if (!on) return; dy = e.touches[0].clientY - y0; if (dy > 0) { sh.style.transition = 'none'; sh.style.transform = 'translateY(' + dy + 'px)'; } }, { passive: true });
    sh.addEventListener('touchend', function () { if (!on) return; on = false; sh.style.transition = ''; sh.style.transform = ''; if (dy > 110) closeSheet(); }); })();

  /* ---------- voice, star, broadcast ---------- */
  var MIC = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
  var Voice = (function () {
    var rec = null, chunks = [], t0 = 0, timer = null, stream = null;
    return {
      supported: function () { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); },
      start: function (tick) { return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) { stream = s; var mt = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].filter(function (m) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0]; rec = new MediaRecorder(s, mt ? { mimeType: mt, audioBitsPerSecond: 24000 } : { audioBitsPerSecond: 24000 }); chunks = []; rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); }; rec.start(); t0 = Date.now(); timer = setInterval(function () { tick(Math.round((Date.now() - t0) / 1000)); }, 250); }); },
      stop: function () { return new Promise(function (res) { clearInterval(timer); rec.onstop = function () { stream.getTracks().forEach(function (t) { t.stop(); }); var fr = new FileReader(), secs = Math.round((Date.now() - t0) / 1000); fr.onload = function () { res({ data: fr.result, secs: secs }); }; fr.readAsDataURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); }; rec.stop(); }); }
    };
  })();
  function fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function voiceBox(id) { return '<div class="vbox" id="' + id + '"><button type="button" class="btn" data-vb>' + MIC + T('voice.rec') + '</button><span class="vt"></span></div>'; }
  function bindVoice(id, onReady) {
    var box = $('#' + id), btn = box.querySelector('[data-vb]'), vt = box.querySelector('.vt'), on = false;
    if (!Voice.supported()) { btn.disabled = true; vt.textContent = T('voice.none'); return; }
    btn.onclick = async function () {
      if (!on) { try { await Voice.start(function (s) { vt.textContent = fmt(s); if (s >= 45) btn.click(); }); } catch (e) { toast(T('voice.deny')); return; } on = true; btn.className = 'btn rec'; btn.textContent = T('voice.stop'); }
      else { on = false; var r = await Voice.stop(); btn.className = 'btn'; btn.innerHTML = MIC + T('voice.rec'); vt.textContent = T('voice.ok') + ' ' + fmt(r.secs); onReady(r); }
    };
  }
  function weekStart() { var x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() - 6 + 7) % 7)); return x.toISOString().slice(0, 10); }
  function curStar() { return D.stars.filter(function (s) { return s.week_start === weekStart(); })[0]; }
  function allIds() { return profiles.map(function (p) { return p.id; }); }
  function banners() {
    var h = '', bc = D.broadcasts.filter(function (b) { return Date.now() - new Date(b.created_at) < 48 * 36e5; })[0], st = curStar();
    if (bc) h += '<div class="bc' + (bc.urgent ? ' urgent' : '') + '"><span class="stamp bcs">' + (bc.urgent ? T('bc.urgent') : T('bc.h')) + '</span><div class="l">' + T('bc.h') + (bc.urgent ? ' · ' + T('bc.urgent') : '') + '</div><div>' + esc(bc.body) + '</div><small style="color:var(--ash)">' + esc(nameOf(bc.from_user)) + ' · ' + I18N.ago(bc.created_at) + '</small></div>';
    if (bc && bc.alert && isMgr()) { var ak = ackStat(bc); h += '<button class="item" data-ackview="' + bc.id + '" style="margin:0 0 12px"><div class="t">' + L('Alert seen by ', 'التنبيه اتشاف من ') + '<span dir="ltr">' + ak.seen.length + ' / ' + ak.all.length + '</span></div></button>'; }
    if (st) h += '<div class="starcard"><img src="assets/owl-head.webp" alt=""><div><small>' + T('star.badge') + '</small><div class="t" style="font-weight:800;font-size:18px">' + esc(nameOf(st.user_id)) + ' ' + OWLM + '</div></div></div>';
    if (isMgr()) h += '<div class="acts" style="margin:0 0 12px"><button class="btn" data-act="bcast">' + T('bc.new') + '</button><button class="btn" data-act="star">' + T('star.pick') + '</button></div>';
    if (me.role === 'admin' && D.broadcasts.length) h += '<div class="acts" style="margin:0 0 12px"><button class="btn ghost danger" data-act="clr:broadcasts">' + L('Clear broadcasts', 'مسح النداءات') + '</button></div>';
    return h;
  }


  function ackStat(b) {
    var all = profiles.filter(function (p) { return p.id !== b.from_user && !p.disabled_at; });
    var ids = {}; (D.broadcast_acks || []).forEach(function (a) { if (a.broadcast_id === b.id) ids[a.user_id] = a.created_at; });
    return { all: all, seen: all.filter(function (p) { return ids[p.id]; }), unseen: all.filter(function (p) { return !ids[p.id]; }), at: ids };
  }
  function ackSheet(id) {
    var b = (D.broadcasts || []).filter(function (x) { return x.id === id; })[0]; if (!b) return;
    var k = ackStat(b), others = (D.broadcasts || []).filter(function (x) { return x.alert && x.id !== id; }).sort(function (a, c) { return c.created_at.localeCompare(a.created_at); }).slice(0, 8);
    openSheet('<h2>' + L('Alert seen by', 'مين شاف التنبيه') + '</h2><div class="card"><div class="t">' + esc(b.body) + '</div><small style="color:var(--ash)">' + esc(nameOf(b.from_user)) + ' · ' + I18N.ago(b.created_at) + '</small></div>' +
      '<div class="card"><div class="row"><b>' + L('Seen', 'شافوه') + '</b><span dir="ltr"><b>' + k.seen.length + ' / ' + k.all.length + '</b></span></div><div class="bar"><i style="width:' + (k.all.length ? Math.round(k.seen.length / k.all.length * 100) : 0) + '%"></i></div></div>' +
      '<h2>' + L('Seen', 'شافوه') + ' (' + k.seen.length + ')</h2>' + (k.seen.length ? k.seen.map(function (p) { return '<div class="card row"><b>' + esc(p.name || p.email) + '</b><span style="color:var(--ash)" dir="ltr">' + hm(k.at[p.id]) + '</span></div>'; }).join('') : EMPTY()) +
      '<h2>' + L('Not yet', 'لسه') + ' (' + k.unseen.length + ')</h2>' + (k.unseen.length ? k.unseen.map(function (p) { return '<div class="card row"><b>' + esc(p.name || p.email) + '</b><span style="color:var(--ash)">-</span></div>'; }).join('') : EMPTY()) +
      (others.length ? '<h2>' + L('Other alerts', 'تنبيهات تانية') + '</h2>' + others.map(function (x) { return '<button class="item" data-ackview="' + x.id + '"><div class="t">' + esc(x.body.slice(0, 60)) + '</div><div class="m"><span>' + I18N.ago(x.created_at) + '</span></div></button>'; }).join('') : ''));
  }
  function alertCheck() {
    if (!me || document.getElementById('alertcard')) return;
    var b = (D.broadcasts || []).filter(function (x) { return x.alert && x.from_user !== me.id && !(D.broadcast_acks || []).some(function (a) { return a.broadcast_id === x.id && a.user_id === me.id; }); }).sort(function (a, c) { return c.created_at.localeCompare(a.created_at); })[0];
    if (!b) return;
    var el = document.createElement('div'); el.id = 'alertcard'; el.setAttribute('role', 'alertdialog');
    el.innerHTML = '<div class="acin"><small>' + L('ALERT', 'تنبيه') + '</small><div class="acb">' + esc(b.body) + '</div><div class="acf">' + esc(nameOf(b.from_user)) + ' · ' + I18N.ago(b.created_at) + '</div><button class="btn big" id="acok">' + L('Got it', 'تمام، شفت') + '</button></div>';
    document.body.appendChild(el);
    document.getElementById('acok').onclick = function () { var bt = this; bt.disabled = true; Store.insert('broadcast_acks', { broadcast_id: b.id, user_id: me.id }).catch(function () {}).then(function () { el.remove(); return load(); }).then(function () { alertCheck(); }).catch(function () {}); };
  }
  function bcastSheet() {
    openSheet('<h2>' + T('bc.h') + '</h2><label class="fld"><textarea id="bcb" placeholder="' + T('bc.ph') + '"></textarea></label><label class="row" style="justify-content:flex-start;margin-bottom:12px"><input type="checkbox" id="bcu" style="width:auto"> ' + T('bc.urgent') + '</label><label class="row" style="justify-content:flex-start;margin-bottom:12px"><input type="checkbox" id="bca" style="width:auto"> ' + L('Alert: full-screen card for everyone', 'تنبيه: كارت بملء الشاشة للكل') + '</label><button class="btn big" id="ok">' + T('send') + '</button>');
    $('#ok').onclick = async function () { var body = f('#bcb').trim(); if (!body) return $('#bcb').focus(); var urg = $('#bcu').checked, alr = $('#bca').checked; var ok = await act(async function () { await Store.insert('broadcasts', { from_user: me.id, body: body, urgent: urg, alert: alr }); await notify(allIds(), 'broadcast', 'home', body.slice(0, 90)); }, 'bc.sent'); if (ok) closeSheet(); };
  }
  function starSheet() {
    var st = curStar();
    openSheet('<h2>' + T('star.pick') + '</h2>' + profiles.filter(function (p) { return p.role !== 'admin'; }).map(function (p) { return '<button class="item" data-pickstar="' + p.id + '"><div class="t">' + esc(p.name || p.email) + (st && st.user_id === p.id ? ' ★' : '') + '</div></button>'; }).join('') + (me.role === 'admin' && D.stars.length ? '<div class="acts" style="margin-top:14px"><button class="btn ghost danger" data-act="clr:stars">' + L('Clear stars history', 'مسح تاريخ النجوم') + '</button></div>' : ''));
  }
  async function pickStar(uid) { var old = curStar(); var ok = await act(async function () { if (old) await Store.remove('stars', old.id); await Store.insert('stars', { user_id: uid, week_start: weekStart(), picked_by: me.id }); await notify([uid], 'star', 'home', ''); }, 'star.set'); if (ok) closeSheet(); }

  /* ---------- notifications, decisions, profile, report ---------- */
  var pendReq = function () { return isAdm() ? (D.account_requests || []).filter(function (r) { return r.status === 'pending'; }).length : 0; };
  function accSheet() {
    var rows = (D.account_requests || []).filter(function (r) { return r.status === 'pending'; }).sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
    var own = (me.email || '').toLowerCase() === 'yvssin.shdw@gmail.com';
    openSheet('<h2>' + T('acc.h') + '</h2>' + (own ? '' : '<p class="sub">' + T('acc.owner') + '</p>') +
      (rows.length ? rows.map(function (r) {
        return '<div class="item" style="cursor:default"><div class="t" dir="ltr" style="text-align:start">' + esc(r.email) + '</div><div class="m"><span>' + T('role.' + r.requested_role) + '</span><span>' + I18N.ago(r.created_at) + '</span></div>' +
          (own ? '<div class="acts" style="margin-top:10px"><button class="btn" data-acc="' + r.id + ':1">' + T('approve') + '</button><button class="btn ghost danger" data-acc="' + r.id + ':0">' + T('reject') + '</button></div>' : '') + '</div>';
      }).join('') : '<div class="chempty">' + T('acc.none') + '</div>'));
    D.notifications.forEach(function (n) { if (n.kind === 'account_request' && !n.read && n.user_id === me.id) { n.read = true; Store.update('notifications', n.id, { read: true }).catch(function () {}); } });
  }
  var admins = function () { return profiles.filter(function (p) { return p.role === 'admin'; }).map(function (p) { return p.id; }); };
  function notify(ids, kind, ref, subject) {
    var seen = {}, rows = [];
    (ids || []).forEach(function (x) { if (!x || x === me.id || seen[x]) return; seen[x] = 1; rows.push({ user_id: x, kind: kind, ref: ref, subject: subject || '', actor: me.id, read: false }); });
    if (!rows.length) return Promise.resolve();
    return Store.noteSave(rows).catch(function () {});
  }
  var unread = function () { return D.notifications.filter(function (n) { return n.user_id === me.id && !n.read; }); };
  var overdueInv = function () { return isMgr() ? D.invoices.filter(function (v) { return v.status !== 'paid' && v.due_date && v.due_date < ymd(new Date()); }) : []; };
  var NSEEN = null;
  function osPing() {
    var un = unread(); if (!NSEEN) { NSEEN = {}; un.forEach(function (n) { NSEEN[n.id] = 1; }); return; }
    un.forEach(function (n) { if (NSEEN[n.id]) return; NSEEN[n.id] = 1; try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted' && navigator.serviceWorker) navigator.serviceWorker.ready.then(function (r) { r.showNotification('Shadows', { body: notifText(n), tag: 'n-' + n.id }); }); } catch (e) {} });
  }
  function bell() { osPing(); var n = unread().length + overdueInv().length, b = $('#belln'); b.hidden = !n; b.textContent = n > 9 ? '9+' : n; $('#burgerdot').hidden = !n; chatFab(); }
  function notifText(n) { if (n.kind === 'task_due') return T('n.task_due') + (n.subject ? ': ' + esc(n.subject) : ''); if (n.kind === 'account_request') return T('n.account_request') + (n.subject ? ': ' + esc(n.subject) : ''); var sub = n.subject; if (n.kind === 'leave_req') sub = T('lt.' + n.subject); else if (n.kind === 'leave_decided' || n.kind === 'resign_decided' || n.kind === 'expense_decided') sub = T('d.' + n.subject); return esc(nameOf(n.actor)) + ' ' + T('n.' + n.kind) + (sub ? ': ' + esc(sub) : ''); }
  function notifCenter() {
    var rows = D.notifications.filter(function (n) { return n.user_id === me.id; }).slice(0, 40);
    var ovh = overdueInv().map(function (v) { return '<button class="item unread" data-client="' + v.client_id + '"><div class="t">' + L('Invoice overdue', 'فاتورة متأخرة') + ': ' + esc(v.title) + ' · ' + money(v.amount) + '</div><div class="m"><span>' + esc(clientName(v.client_id)) + '</span><span>' + I18N.date(v.due_date) + '</span></div></button>'; }).join('');
    openSheet('<h2>' + T('bell') + '</h2>' + ovh + (rows.length ? rows.map(function (n) { return '<button class="item' + (n.read ? '' : ' unread') + '" data-nref="' + esc(n.ref || 'home') + '"><div class="t">' + notifText(n) + '</div><div class="m"><span>' + I18N.ago(n.created_at) + '</span></div></button>'; }).join('') + (unread().length ? '<button class="btn ghost" id="nread">' + T('n.markread') + '</button>' : '') : (ovh ? '' : EMPTY())));
    if (me.role === 'admin' && rows.length) $('#sheetin').insertAdjacentHTML('beforeend', '<div class="acts" style="margin-top:14px"><button class="btn ghost danger" data-act="clr:notifications">' + L('Clear my notifications', 'مسح إشعاراتي') + '</button></div>');
    if ($('#nread')) $('#nread').onclick = function () { act(function () { return Promise.all(unread().map(function (n) { return Store.update('notifications', n.id, { read: true }); })); }).then(closeSheet); };
  }
  $('#bell').onclick = function () { closeMenu(); notifCenter(); };
  function acked(t, uid) { return D.task_ack.some(function (x) { return x.task_id === t.id && x.user_id === uid; }); }
  var OWLM = '<svg class="owlm" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 5l5 3 4-2 4 2 5-3-1 8-4 7h-8l-4-7z" fill="#e11827"/><circle cx="9" cy="11" r="2.2" fill="#060608"/><circle cx="15" cy="11" r="2.2" fill="#060608"/></svg>';
  function wave(seed) { var w = document.createElement('div'), s = 0, i, h = ''; w.className = 'wv'; String(seed).split('').forEach(function (c) { s = (s * 31 + c.charCodeAt(0)) % 9973; });
    for (i = 0; i < 32; i++) { s = (s * 131 + 17) % 9973; h += '<i style="height:' + (18 + s % 70) + '%"></i>'; } w.innerHTML = h; return w; }
  function stamp(s) { return s === 'approved' || s === 'rejected' ? '<span class="stamp ' + (s === 'approved' ? 'ok' : 'no') + '">' + T('ls.' + s) + '</span>' : ''; }
  function eyeState() {
    if (!dial || !dial.setLid || !me) return;
    var on = !!myCheckin();
    var soon = D.tasks.some(function (t) { return t.status !== 'done' && (t.assigned_to === me.id || t.team) && t.due_date && t.due_date <= new Date(Date.now() + 864e5).toISOString().slice(0, 10); });
    dial.setLid(!on ? .72 : soon ? .3 : 0);
  }
  function isLate(t) { return t.due_date && t.status !== 'done' && t.due_date < new Date().toISOString().slice(0, 10); }
  function isSoon(t) { var d = new Date().toISOString().slice(0, 10), tm = new Date(Date.now() + 864e5).toISOString().slice(0, 10); return t.due_date && t.status !== 'done' && t.due_date >= d && t.due_date <= tm; }
  function logDecision(kind, row, st, note) {
    return Store.insert('decisions', { kind: kind === 'leaves' ? 'leave' : kind === 'expenses' ? 'expense' : 'resignation', ref_id: row.id, subject_user: row.user_id, decided_by: me.id, decision: st, note: note || '' })
      .then(function () { return notify([row.user_id], kind === 'leaves' ? 'leave_decided' : kind === 'expenses' ? 'expense_decided' : 'resign_decided', kind === 'leaves' ? 'leaves' : kind === 'expenses' ? 'expenses' : 'resign', st); });
  }
  function profileSheet(uid) {
    var p = profiles.filter(function (x) { return x.id === uid; })[0]; if (!p) return;
    var since = new Date(Date.now() - 30 * 864e5).toISOString();
    var att = D.attendance.filter(function (r) { return r.user_id === uid && r.check_in >= since; });
    var days = {}; att.forEach(function (r) { days[r.check_in.slice(0, 10)] = 1; });
    var mine = D.tasks.filter(function (t) { return t.assigned_to === uid; });
    var done = mine.filter(function (t) { return t.status === 'done'; }), open = mine.filter(function (t) { return t.status !== 'done'; }), late = open.filter(isLate);
    var used = D.leaves.filter(function (l) { return l.user_id === uid && l.type === 'annual' && (l.status === 'approved' || l.status === 'pending'); }).reduce(function (s, l) { return s + (l.days || 0); }, 0), tot = CFG.annualLeaveDays || 21;
    openSheet('<h2>' + esc(p.name || p.email) + '</h2>' + (curStar() && curStar().user_id === uid ? '<div class="starcard"><img src="assets/owl-head.webp" alt=""><div><small>' + T('star.badge') + '</small></div></div>' : '') + '<p class="sub" dir="ltr" style="text-align:start">' + esc(p.email) + ' · ' + T('role.' + p.role) + '</p>' +
      (me.role === 'admin' || uid === me.id ? '<label class="fld"><span>' + L('Name', 'الاسم') + '</span><input data-pname="' + uid + '" maxlength="60" value="' + esc(p.name || '') + '" autocomplete="off"></label>' + '<label class="fld"><span>' + L('Job title', 'المسمى الوظيفي') + '</span><input data-pjob="' + uid + '" maxlength="60" value="' + esc(p.job_title || '') + '" autocomplete="off"></label>' : (p.job_title ? '<p class="sub">' + esc(p.job_title) + '</p>' : '')) +
      (isMgr() ? '<label class="fld"><span>' + T('team.of') + '</span><select data-team="' + uid + '">' + [''].concat(teamList().map(function (x) { return x.id; })).map(function (tm) { return '<option value="' + tm + '"' + ((teamKnown(p.team) ? p.team : '') === tm ? ' selected' : '') + '>' + esc(teamLabel(tm)) + '</option>'; }).join('') + '</select></label>' : (teamKnown(p.team) ? '<p class="sub">' + esc(teamLabel(p.team)) + '</p>' : '')) +
      (me.role === 'admin' && uid !== me.id && p.role !== 'admin' ? '<h2>' + L('Access', 'الصلاحيات') + '</h2><div class="chips">' + ['employee', 'manager'].map(function (r) { return '<button class="' + (p.role === r ? 'on' : '') + '" data-setrole="' + uid + ':' + r + '">' + T('role.' + r) + '</button>'; }).join('') + '</div><p class="m" style="color:var(--mut);margin:8px 0 0">' + L('Employee: own tasks, leaves and expenses. Manager: also approves requests, runs the team and clients. The two admins are fixed and see everything, including salaries and roles.', 'موظف: مهامه وإجازاته ومصروفاته. مدير: كمان بيوافق على الطلبات وبيدير الفريق والعملاء. الأدمن اتنين ثابتين وبيشوفوا كل حاجة، ومعاها المرتبات والصلاحيات.') + '</p>' + (p.disabled_at ? '<p style="margin:10px 0 0">' + pill('urgent', T('dis.on')) + '</p>' : '') + '<div class="acts" style="margin:10px 0 0"><button class="btn' + (p.disabled_at ? '' : ' danger') + '" data-dis="' + uid + ':' + (p.disabled_at ? '0' : '1') + '">' + T(p.disabled_at ? 'en.btn' : 'dis.btn') + '</button></div>' : '') +
      '<h2>' + T('prof.clients') + '</h2>' + workLine(uid) + (isMgr() ? '<div class="pick">' + D.clients.filter(function (c) { return c.status !== 'closed'; }).map(function (c) { var on = D.client_members.some(function (m) { return m.client_id === c.id && m.user_id === uid; }); return '<button class="pk' + (on ? ' on' : '') + '" data-cmp="' + c.id + ':' + uid + '"><span>' + esc(c.name) + '</span></button>'; }).join('') + '</div>' : D.client_members.filter(function (m) { return m.user_id === uid; }).map(function (m) { return pill('active', clientName(m.client_id)); }).join('')) +
      '<div class="two3" style="margin-top:14px"><div class="kpi"><b>' + done.length + '</b><span>' + T('prof.done') + '</span></div><div class="kpi"><b>' + open.length + '</b><span>' + T('prof.open2') + '</span></div><div class="kpi red"><b>' + late.length + '</b><span>' + T('prof.late') + '</span></div></div>' +
      '<div class="card"><div class="row"><b>' + T('prof.leave') + '</b><span>' + Math.max(0, tot - used) + ' ' + T('balance.of') + ' ' + tot + '</span></div><div class="bar"><i style="width:' + Math.min(100, used / tot * 100) + '%"></i></div></div>' +
      '<div class="card"><b>' + T('prof.att') + '</b><div class="m" style="margin-top:6px;color:var(--ash)">' + Object.keys(days).length + ' ' + T('prof.days') + '</div></div>' +
      '<h2>' + T('prof.tasks') + '</h2>' + (done.length ? done.slice(0, 5).map(function (t) { return '<div class="item" style="cursor:default"><div class="t">' + esc(t.title) + '</div><div class="m"><span>' + I18N.ago(t.updated_at || t.created_at) + '</span></div></div>'; }).join('') : EMPTY()));
  }
  /* ---------- salary: each person sees only their own; admin enters payroll ---------- */
  var payMonth = ymd(new Date()).slice(0, 7);
  var isAdm = function () { return me && me.role === 'admin'; };
  function monthLabel(k) { var p = k.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString(I18N.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { month: 'long', year: 'numeric' }); }
  function monthShift(k, n) { var p = k.split('-'), d = new Date(+p[0], +p[1] - 1 + n, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
  function netOf(r) { return Number(r.base || 0) + Number(r.additions || 0) - Number(r.deductions || 0); }
  function payRow(uid, k) { return (D.payroll || []).filter(function (r) { return r.user_id === uid && r.month === k; })[0]; }
  function payLines(r) {
    return '<div class="card"><div class="row"><span>' + L('Base salary', 'الأساسي') + '</span><b>' + money(r.base) + '</b></div>' +
      '<div class="row" style="margin-top:8px"><span>' + L('Additions', 'إضافات') + '</span><b>+ ' + money(r.additions) + '</b></div>' +
      '<div class="row" style="margin-top:8px"><span>' + L('Deductions', 'خصم') + '</span><b>- ' + money(r.deductions) + '</b></div>' +
      (r.note ? '<p class="m" style="color:var(--ash);margin:10px 0 0">' + esc(r.note) + '</p>' : '') + '</div>';
  }
  function payrollSheet() {
    if (!isAdm()) return;
    var rows = profiles.map(function (p) { var r = payRow(p.id, payMonth); return '<button class="item row" data-act="payedit" data-u="' + p.id + '"><div><div class="t">' + esc(p.name || p.email) + '</div><small style="color:var(--ash)">' + (r ? L('Deductions', 'خصم') + ' ' + money(r.deductions) : L('Not entered', 'لسه ماتسجلش')) + '</small></div><b>' + (r ? money(netOf(r)) : '') + '</b></button>'; }).join('');
    var tot = profiles.reduce(function (s, p) { var r = payRow(p.id, payMonth); return s + (r ? netOf(r) : 0); }, 0);
    openSheet('<h2>' + L('Payroll', 'الرواتب') + '</h2><div class="acts" style="margin:0 0 10px"><button class="btn" data-act="paymonth" data-m="' + monthShift(payMonth, -1) + '">‹</button><button class="btn ghost" style="flex:3;cursor:default">' + monthLabel(payMonth) + '</button><button class="btn" data-act="paymonth" data-m="' + monthShift(payMonth, 1) + '">›</button></div>' +
      '<div class="kpi red" style="margin-bottom:12px"><b>' + money(tot) + '</b><span>' + L('Total net this month', 'إجمالي الصافي الشهر ده') + '</span></div>' + rows);
  }
  function payEdit(uid) {
    var p = profiles.filter(function (x) { return x.id === uid; })[0]; if (!p || !isAdm()) return;
    var r = payRow(uid, payMonth) || { base: (function () { var pr = (D.payroll || []).filter(function (x) { return x.user_id === uid; }).sort(function (a, b) { return b.month.localeCompare(a.month); })[0]; return pr ? pr.base : ''; })(), additions: 0, deductions: 0, note: '' };
    var num = function (id, lbl, v) { return '<label class="fld"><span>' + lbl + '</span><input id="' + id + '" type="number" inputmode="decimal" min="0" step="any" dir="ltr" value="' + (v === '' ? '' : Number(v || 0)) + '"></label>'; };
    openSheet('<h2>' + esc(p.name || p.email) + '</h2><p class="sub">' + monthLabel(payMonth) + '</p>' + num('pb', L('Base salary', 'الأساسي'), r.base) + num('pa', L('Additions', 'إضافات'), r.additions) + num('pd', L('Deductions', 'خصم'), r.deductions) +
      '<label class="fld"><span>' + L('Note', 'ملاحظة') + '</span><textarea id="pn">' + esc(r.note || '') + '</textarea></label><p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('save') + '</button>');
    $('#ok').onclick = async function () {
      var b = parseFloat(f('#pb')), ad = parseFloat(f('#pa') || '0'), de = parseFloat(f('#pd') || '0');
      if (!(b >= 0) || !(ad >= 0) || !(de >= 0) || b > 10000000 || ad > 10000000 || de > 10000000) { $('#ferr').textContent = L('Enter valid amounts.', 'اكتب مبالغ صحيحة.'); return; }
      var row = { base: b, additions: ad, deductions: de, note: f('#pn') }, ex = payRow(uid, payMonth);
      var ok = await act(function () { return ex ? Store.update('payroll', ex.id, row) : Store.insert('payroll', Object.assign({ user_id: uid, month: payMonth }, row)); }, 'saved');
      if (ok) payrollSheet();
    };
  }
  function reportData() {
    var since = new Date(Date.now() - 7 * 864e5).toISOString(), today = new Date().toISOString().slice(0, 10);
    return profiles.map(function (p) {
      var mine = D.tasks.filter(function (t) { return t.assigned_to === p.id; });
      return { name: p.name || p.email, done: mine.filter(function (t) { return t.status === 'done' && (t.updated_at || t.created_at) >= since; }).length, late: mine.filter(isLate).length, open: mine.filter(function (t) { return t.status !== 'done'; }).length,
        lv: D.leaves.filter(function (l) { return l.user_id === p.id && l.status === 'pending'; }).length };
    });
  }
  function reportSheet() {
    var rows = reportData(), tot = rows.reduce(function (s, r) { return { done: s.done + r.done, late: s.late + r.late, lv: s.lv + r.lv }; }, { done: 0, late: 0, lv: 0 });
    var line = function (r) { return r.name + ': ' + T('rep.done') + ' ' + r.done + ' · ' + T('prof.late') + ' ' + r.late + ' · ' + T('rep.lv') + ' ' + r.lv; };
    var text = T('report') + ' (' + T('rep.period') + ')\n' + rows.map(line).join('\n') + '\n' + T('rep.tot') + ': ' + T('rep.done') + ' ' + tot.done + ' · ' + T('prof.late') + ' ' + tot.late;
    openSheet('<div class="rp"><small>SHADOWS | WE MOVE IN SILENCE.</small><h2>' + T('report') + '</h2><p class="sub">' + T('rep.period') + '</p></div><div class="two3 rpk"><div class="kpi"><b>' + tot.done + '</b><span>' + T('rep.done') + '</span></div><div class="kpi red"><b>' + tot.late + '</b><span>' + T('prof.late') + '</span></div><div class="kpi"><b>' + tot.lv + '</b><span>' + T('rep.lv') + '</span></div></div>' +
      rows.map(function (r) { return '<div class="card"><div class="row"><b>' + esc(r.name) + '</b><span class="pill ' + (r.late ? 'urgent' : 'done') + '">' + r.late + ' ' + T('prof.late') + '</span></div><div class="m" style="color:var(--ash);margin-top:6px;font-size:13px">' + T('rep.done') + ' ' + r.done + ' · ' + T('rep.lv') + ' ' + r.lv + '</div></div>'; }).join('') + '<button class="btn big" id="repcopy">' + T('rep.copy') + '</button><button class="btn big" id="repprint" style="margin-top:10px">' + L('Save as PDF', 'احفظ PDF') + '</button>');
    $('#repprint').onclick = function () { window.print(); };
    $('#repcopy').onclick = function () { try { navigator.clipboard.writeText(text).then(function () { toast(T('rep.copied')); }); } catch (e) {} };
  }
  function logSheet() {
    var rows = D.decisions.slice(0, 60);
    openSheet('<h2>' + T('log') + '</h2>' + (rows.length ? rows.map(function (d) { return '<div class="item dos" style="cursor:default">' + stamp(d.decision) + '<div class="t">' + esc(nameOf(d.decided_by)) + ' ' + T('d.' + d.decision) + ' ' + T('d.' + d.kind) + ' · ' + esc(nameOf(d.subject_user)) + '</div><div class="m"><span>' + I18N.date(d.created_at) + ' ' + hm(d.created_at) + '</span>' + (d.note ? '<span>' + esc(d.note) + '</span>' : '') + '</div></div>'; }).join('') : EMPTY()));
  }
  function actLogSheet() {
    if (!isAdm()) return;
    var rows = (D.activity_log || []).slice(0, 60);
    openSheet('<h2>' + T('actlog.h') + '</h2>' + (rows.length ? rows.map(function (r) { return '<div class="item" style="cursor:default"><div class="t">' + (r.actor ? esc(nameOf(r.actor)) + ' ' : '') + T('log.' + r.action) + ' ' + T('log.k.' + r.kind) + (r.label ? ': ' + esc(r.label) : '') + '</div><div class="m"><span>' + I18N.ago(r.created_at) + '</span></div></div>'; }).join('') : '<p class="m" style="padding:14px 0">' + T('actlog.none') + '</p>'));
  }

  /* ---------- data ---------- */
  async function load() {
    profiles = await Store.profiles();
    var names = ['tasks', 'task_comments', 'attendance', 'notifications', 'decisions', 'task_ack', 'stars', 'broadcasts', 'broadcast_acks', 'leaves', 'resignations', 'clients', 'expenses', 'assets', 'client_members', 'client_notes', 'invoices', 'retainers', 'time_entries', 'content_items', 'meeting_notes', 'payroll', 'client_materials', 'chat_messages', 'account_requests', 'activity_log', 'attendance_required'];
    var res = await Promise.all(names.map(function (n) { return Store.list(n).catch(function (e) { if (n === 'broadcast_acks' || n === 'client_notes' || n === 'invoices' || n === 'retainers' || n === 'time_entries' || n === 'content_items' || n === 'meeting_notes' || n === 'payroll' || n === 'client_materials' || n === 'chat_messages' || n === 'account_requests' || n === 'activity_log') return []; throw e; }); }));
    names.forEach(function (n, i) { D[n] = res[i]; });
    try { D.client_identity = await Store.list('client_identity'); KIT_LIVE = true; } catch (e) { D.client_identity = []; KIT_LIVE = false; }
    await matSign((D.client_identity || []).filter(function (r) { return r.path && /^image\//.test(String(r.mime || '')); }));
    try { D.teams = await Store.list('teams'); TEAMS_LIVE = true; } catch (e) { D.teams = []; TEAMS_LIVE = false; }
    try { D.staff_notes = await Store.list('staff_notes'); NOTES_LIVE = true; } catch (e) { D.staff_notes = []; NOTES_LIVE = false; }
    SQL16 = await Store.probeCol('tasks', 'drive_link');
    SQL17 = await Store.probeCol('tasks', 'estimate_value');
    PTS_COLS = await Store.probeCol('tasks', 'points_value');
    autoStop();
  }
  function cairoSecs(ms) { try { var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(ms)), g = function (t) { return Number((p.filter(function (x) { return x.type === t; })[0] || {}).value) || 0; }; return g('hour') * 3600 + g('minute') * 60 + g('second'); } catch (e) { var d = new Date(ms); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); } }
  function autoStop() {
    (D.time_entries || []).forEach(function (e) {
      if (e.ended_at || e.user_id !== me.id) return;
      var st = new Date(e.started_at).getTime(), cap = Math.min(st + 12 * 3600e3, st + (86400 - cairoSecs(st)) * 1000);
      if (Date.now() < cap) return;
      e.ended_at = new Date(cap).toISOString(); e.seconds = Math.round((cap - st) / 1000); e.note = 'auto-stopped';
      Store.update('time_entries', e.id, { ended_at: e.ended_at, seconds: e.seconds, note: 'auto-stopped' }).catch(function () {});
    });
  }
  window.addEventListener('offline', function () { toast(T('offline')); });
  window.addEventListener('online', function () { toast(L('Back online', 'رجع الإنترنت')); });
  function failMsg(e) {
    if (navigator.onLine === false) return L('No internet. Nothing was saved.', 'مفيش إنترنت. محصلش حفظ.');
    var s = e && e.status;
    if (e && e.message === 'nodelete') return L('Nothing was deleted. You are not allowed to delete this.', 'محصلش مسح. مش مسموح لك تمسح ده.');
    if (s === 401) return L('Your session ended. Sign in again.', 'الجلسة انتهت. سجّل دخول تاني.');
    if (s === 403) return L('You are not allowed to do that.', 'مش مسموح لك بالإجراء ده.');
    if (s === 409) return L('That already exists.', 'موجود بالفعل.');
    if (s === 400 || s === 422) return L('Check the fields and try again.', 'راجع البيانات وجرّب تاني.');
    if (s >= 500) return L('The server is not responding. Try again.', 'السيرفر مش راضي يستجيب. جرّب تاني.');
    return T('fail');
  }
  /* ---------- employees hub (admin only): one place to run each person ---------- */
  function staffView() {
    if (!isAdm()) return '';
    var h = '<h1>' + T('staff') + '</h1><button class="item" data-act="teams"><div class="t">' + L('Teams', 'الفرق') + '</div><div class="m"><span>' + teamList().length + ' ' + L('teams', 'فرق') + '</span></div></button><button class="item" data-act="newemp"><div class="t">' + L('Add an employee', 'ضيف موظف') + '</div><div class="m"><span>' + L('Creates the login and the profile', 'بيعمل الحساب والبروفايل') + '</span></div></button><h2>' + L('People', 'الناس') + '</h2>';
    h += profiles.map(function (p) {
      var open = D.tasks.filter(function (t) { return t.assigned_to === p.id && t.status !== 'done'; }).length, late = D.tasks.filter(function (t) { return t.assigned_to === p.id && isLate(t); }).length;
      var sub = [p.job_title, teamKnown(p.team) ? teamLabel(p.team) : ''].filter(Boolean).map(esc).join(' · ');
      return '<button class="item row" data-staff="' + p.id + '"><div><div class="t">' + esc(p.name || p.email) + '</div>' + (sub ? '<small style="color:var(--ash);display:block">' + sub + '</small>' : '') + '</div><div>' + (p.disabled_at ? pill('urgent', T('dis.on')) : late ? pill('urgent', late + ' ' + L('late', 'متأخرة')) : open ? pill('active', open + ' ' + L('open', 'مفتوحة')) : pill(p.role, T('role.' + p.role))) + '</div></button>';
    }).join('');
    return h;
  }
  function staffSheet(uid) {
    var p = profiles.filter(function (x) { return x.id === uid; })[0]; if (!p || !isAdm()) return;
    var since = new Date(Date.now() - 30 * 864e5).toISOString(), mine = D.tasks.filter(function (t) { return t.assigned_to === uid; });
    var open = mine.filter(function (t) { return t.status !== 'done'; }), late = open.filter(isLate), done = mine.filter(function (t) { return t.status === 'done'; });
    var att = D.attendance.filter(function (r) { return r.user_id === uid; }).sort(function (x, y) { return y.check_in.localeCompare(x.check_in); }), days = {}; att.filter(function (r) { return r.check_in >= since; }).forEach(function (r) { days[r.check_in.slice(0, 10)] = 1; });
    var lv = D.leaves.filter(function (l) { return l.user_id === uid; }), used = lv.filter(function (l) { return l.type === 'annual' && (l.status === 'approved' || l.status === 'pending'); }).reduce(function (s, l) { return s + (l.days || 0); }, 0), tot = CFG.annualLeaveDays || 21;
    var rs = D.resignations.filter(function (r) { return r.user_id === uid; }), ex = D.expenses.filter(function (r) { return r.user_id === uid; });
    var pr = payRow(uid, payMonth), clk = function (iso) { try { return new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
    var sec = function (id, title, count, body) { return '<button class="item row" data-sec="' + id + '"><div class="t">' + title + '</div><b>' + count + '</b></button><div id="sec-' + id + '" hidden style="margin:0 0 10px">' + body + '</div>'; };
    var empty = '<p class="m" style="color:var(--mut);margin:4px 0 10px">' + L('Nothing here.', 'مفيش حاجة هنا.') + '</p>';
    var tasksB = (open.concat(done.slice(0, 3))).slice(0, 10).map(function (t) { return '<button class="item" data-task="' + t.id + '"><div class="t">' + esc(t.title) + '</div><div class="m">' + pill(t.status, T('st.' + t.status)) + (isLate(t) ? pill('urgent', T('overdue')) : '') + (t.due_date ? '<span>' + I18N.date(t.due_date) + '</span>' : '') + '</div></button>'; }).join('') || empty;
    var moneyB = '<div class="card"><div class="row"><b>' + monthLabel(payMonth) + '</b><span>' + (pr ? money(netOf(pr)) : L('Not entered', 'لسه ماتسجلش')) + '</span></div>' + (pr ? '<div class="m" style="color:var(--ash);margin-top:6px">' + L('Base', 'الأساسي') + ' ' + money(pr.base) + ' · ' + L('Additions', 'إضافات') + ' ' + money(pr.additions) + ' · ' + L('Deductions', 'خصم') + ' ' + money(pr.deductions) + '</div>' : '') + '<div class="acts" style="margin-top:10px"><button class="btn" data-act="payedit" data-u="' + uid + '">' + L('Edit this month', 'تعديل مرتب الشهر') + '</button></div></div>' + (ex.length ? ex.slice(0, 8).map(function (r) { return '<button class="item" data-expense="' + r.id + '"><div class="t">' + money(r.amount) + ' · ' + T('e.' + r.kind) + '</div><div class="m">' + pill(r.status, T('ls.' + r.status)) + '<span>' + I18N.ago(r.created_at) + '</span></div></button>'; }).join('') : empty);
    var attB = att.length ? att.slice(0, 10).map(function (r) { var d = cairoDay(r.check_in), l = lateMin(r.check_in, d); return '<div class="item" style="cursor:default"><div class="t">' + d + ' · ' + clk(r.check_in) + '</div><div class="m">' + (l ? pill('urgent', L('Late ', 'متأخر ') + l + L(' min', ' د')) : pill('done', L('On time', 'في الميعاد'))) + '</div></div>'; }).join('') : empty;
    var lvB = (lv.slice(0, 6).map(function (l) { return '<button class="item" data-leave="' + l.id + '"><div class="t">' + T('lt.' + l.type) + ' · ' + (l.days || 0) + ' ' + L('d', 'يوم') + '</div><div class="m">' + pill(l.status, T('ls.' + l.status)) + '<span>' + I18N.date(l.start_date) + '</span></div></button>'; }).join('') + rs.slice(0, 3).map(function (r) { return '<div class="item" style="cursor:default"><div class="t">' + L('Resignation · last day ', 'استقالة · آخر يوم ') + I18N.date(r.last_day) + '</div><div class="m">' + pill(r.status, T('ls.' + r.status)) + '</div></div>'; }).join('')) || empty;
    openSheet('<h2>' + esc(p.name || p.email) + '</h2><p class="sub">' + [p.job_title, teamKnown(p.team) ? teamLabel(p.team) : '', T('role.' + p.role)].filter(Boolean).map(esc).join(' · ') + (p.disabled_at ? ' · ' + esc(T('dis.on')) : '') + '</p>' +
      '<div class="two3" style="margin:0 0 12px"><div class="kpi"><b>' + open.length + '</b><span>' + T('prof.open2') + '</span></div><div class="kpi red"><b>' + late.length + '</b><span>' + T('prof.late') + '</span></div><div class="kpi"><b>' + Object.keys(days).length + '</b><span>' + T('prof.days') + '</span></div></div>' +
      '<div class="acts" style="margin:0 0 14px"><button class="btn" data-snt="' + uid + '">' + L('Send a task', 'ابعت Task') + '</button><button class="btn ghost" data-prof="' + uid + '">' + L('Profile and access', 'البروفايل والصلاحيات') + '</button></div>' +
      sec('tasks', L('Tasks', 'المهام'), mine.length, tasksB) + sec('money', L('Money', 'الفلوس'), pr ? money(netOf(pr)) : ex.length, moneyB) + sec('att', T('prof.att'), att.length, attB) + sec('lv', L('Leaves and requests', 'الإجازات والطلبات'), Math.max(0, tot - used) + '/' + tot, lvB) +
      (NOTES_LIVE ? '<h2>' + L('Private note', 'ملاحظة خاصة') + '</h2><p class="sub">' + L('Only the admins see this.', 'الأدمن بس اللي بيشوفها.') + '</p><label class="fld"><textarea id="anote" rows="3" maxlength="2000" placeholder="' + L('Anything worth remembering about ', 'أي حاجة تستاهل تتفتكر عن ') + esc(p.name || '') + '">' + esc(((D.staff_notes || []).filter(function (x) { return x.user_id === uid; })[0] || {}).note || '') + '</textarea></label><button class="btn" id="anotesave" style="margin-top:8px">' + T('save') + '</button>' : '<p class="m" style="color:var(--mut);margin-top:14px">' + L('Private notes need the activation step first.', 'الملاحظات الخاصة محتاجة خطوة التفعيل الأول.') + '</p>'));
    if (NOTES_LIVE) { var nb = $('#anotesave'); if (nb) nb.onclick = function () { noteSave(uid, $('#anote').value); }; }
  }
    function addEmpSheet() {
    if (!isAdm()) return;
    var tl = teamList();
    openSheet('<h2>' + L('Add an employee', 'ضيف موظف') + '</h2><p class="sub">' + L('The login works immediately with the password you type here. Give it to them once, and they can change it later.', 'الحساب بيشتغل على طول بالباسورد اللي هتكتبه هنا. سلّمهوله مرة، ويقدر يغيّره بعدين.') + '</p>' +
      '<label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="en" maxlength="60" autocomplete="off"></label>' +
      '<label class="fld"><span>' + L('Email', 'الإيميل') + '</span><input id="ee" dir="ltr" inputmode="email" autocomplete="off" placeholder="name@example.com"></label>' +
      '<label class="fld"><span>' + L('Job title', 'المسمى الوظيفي') + '</span><input id="ej" maxlength="60" autocomplete="off"></label>' +
      '<div class="two"><label class="fld"><span>' + L('Role', 'الصلاحية') + '</span><select id="er">' + ['employee', 'manager'].map(function (r) { return '<option value="' + r + '">' + T('role.' + r) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>' + T('team.of') + '</span><select id="et"><option value="">' + T('team.none') + '</option>' + tl.map(function (x) { return '<option value="' + x.id + '">' + esc(x.name) + '</option>'; }).join('') + '</select></label></div>' +
      '<label class="fld"><span>' + L('Temporary password', 'باسورد مؤقت') + '</span><input id="ep" dir="ltr" autocomplete="off" minlength="8" placeholder="' + L('At least 8 characters', '٨ حروف على الأقل') + '"></label>' +
      '<button class="btn big" id="eok">' + L('Create the account', 'اعمل الحساب') + '</button>');
    $('#eok').onclick = async function () {
      if (!SQL16) { toast(L('Adding an employee needs the activation step first.', 'إضافة موظف محتاجة خطوة التفعيل الأول.')); return; }
      var nm = $('#en').value.trim(), em = $('#ee').value.trim(), jt = $('#ej').value.trim(), pw = $('#ep').value;
      if (!nm) return $('#en').focus();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return $('#ee').focus();
      if (pw.length < 8) return $('#ep').focus();
      var ok = await act(async function () {
        await Store.rpc('admin_create_account', { p_email: em, p_password: pw, p_name: nm, p_job_title: jt || null, p_role: $('#er').value, p_team: $('#et').value || null });
      }, 'saved');
      if (ok) { closeSheet(); toast(L('Account created. The password: ', 'الحساب اتعمل. الباسورد: ') + pw); }
    };
  }
  function attAll() {
    if (!isAdm()) return;
    var t = attToday();
    if (!t.absent.length) { toast(L('Everyone is already recorded today.', 'كل الناس متسجلة النهاردة.')); return; }
    var req = reqFor(t.day) || '09:00', at = cairoAt(t.day, req);
    delOk(L('Record ', 'سجّل حضور ') + t.absent.length + L(' people at ', ' أشخاص الساعة ') + to12(req) + '?', L('Record', 'سجّل'), L('Only people with nothing recorded today are filled. Anyone already recorded stays exactly as they are.', 'اللي متسجل بالفعل هيفضل زي ما هو. اللي بيتسجل هما اللي معندهمش حاجة النهاردة.')).then(function () {
      var n = 0;
      return act(function () { return Store.markAllPresent(t.absent.map(function (p) { return p.id; }), at).then(function (r) { n = r; }); }).then(function () { return n; });
    }).then(function (n) { toast(L('Recorded ', 'اتسجل ') + n + L(' people', ' أشخاص')); load().then(function () { render('open'); }); }, function () {});
  }
  function noteSave(uid, v) {
    var row = (D.staff_notes || []).filter(function (x) { return x.user_id === uid; })[0], note = String(v || '').trim().slice(0, 2000);
    act(function () { return row ? Store.update('staff_notes', row.user_id, { note: note, updated_by: me.id }) : Store.insert('staff_notes', { user_id: uid, note: note, updated_by: me.id }); }, 'saved').then(function () { staffSheet(uid); });
  }
function teamsSheet() {
    if (me.role !== 'admin') return;
    if (!TEAMS_LIVE) { toast(L('Team management is not available yet. The last setup step is still pending.', 'إدارة الفرق مش متاحة لسه. فاضل خطوة تفعيل أخيرة.')); return; }
    var ts = teamList(), none = profiles.filter(function (p) { return !teamKnown(p.team); });
    openSheet('<h2>' + L('Teams', 'الفرق') + '</h2><p class="sub">' + L('Name them anything. Renaming keeps everyone in place. A team with people in it cannot be removed until you move them.', 'سمّيهم زي ما تحب. تغيير الاسم بيسيب كل واحد في مكانه. الفريق اللي فيه ناس مينفعش يتمسح قبل ما تنقلهم.') + '</p>' +
      (ts.length ? ts.map(function (t) {
        var ms = profiles.filter(function (p) { return p.team === t.id; });
        return '<div class="card"><label class="fld" style="margin:0 0 8px"><span>' + ms.length + ' ' + L('people', 'شخص') + '</span><input data-tname="' + t.id + '" maxlength="40" value="' + esc(t.name) + '" autocomplete="off"></label>' +
          (ms.length ? '<div class="pick" style="margin-bottom:8px">' + ms.map(function (p) { return '<button class="pk on" data-prof="' + p.id + '">' + avatar(p) + '<span>' + esc(p.name || p.email) + '</span></button>'; }).join('') + '</div>' : '<p class="m" style="color:var(--mut);margin:0 0 8px">' + L('Nobody yet. Pick a team on a person\'s profile.', 'لسه محدش. اختار الفريق من بروفايل أي شخص.') + '</p>') +
          '<button class="btn ghost danger" data-tdel2="' + t.id + '">' + L('Remove team', 'مسح الفريق') + '</button></div>';
      }).join('') : '<div class="chempty">' + L('No teams yet.', 'مفيش فرق لسه.') + '</div>') +
      '<h2>' + L('New team', 'فريق جديد') + '</h2><div class="row"><input id="tnew" maxlength="40" placeholder="' + L('Team name', 'اسم الفريق') + '" autocomplete="off"><button class="btn" id="tadd">' + L('Add', 'ضيف') + '</button></div>' +
      (none.length ? '<p class="m" style="color:var(--mut);margin-top:12px">' + none.length + ' ' + L('people have no team.', 'ناس من غير فريق.') + '</p>' : ''));
    $('#tadd').onclick = function () { teamAdd($('#tnew').value); };
    $('#tnew').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); teamAdd($('#tnew').value); } };
  }
  function teamClean(v) { return String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40); }
  function teamDup(name, except) { return teamList().some(function (t) { return t.id !== except && t.name.trim().toLowerCase() === name.toLowerCase(); }); }
  function teamAdd(v) {
    var name = teamClean(v); if (!name) { toast(L('Type a team name first.', 'اكتب اسم الفريق الأول.')); return; }
    if (teamDup(name)) { toast(L('There is already a team with that name.', 'في فريق بنفس الاسم.')); return; }
    act(function () { return Store.insert('teams', { name: name }); }, 'saved').then(function (ok) { teamsSheet(); });
  }
  function teamRename(id, v) {
    var t = teamList().filter(function (x) { return x.id === id; })[0], name = teamClean(v); if (!t || name === t.name) return;
    if (!name) { toast(L('The team name cannot be empty.', 'اسم الفريق مينفعش يبقى فاضي.')); teamsSheet(); return; }
    if (teamDup(name, id)) { toast(L('There is already a team with that name.', 'في فريق بنفس الاسم.')); teamsSheet(); return; }
    act(function () { return Store.update('teams', id, { name: name }); }, 'saved').then(function () { teamsSheet(); });
  }
  function teamRemove(id) {
    var t = teamList().filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var n = profiles.filter(function (p) { return p.team === id; }).length;
    if (n) { toast(n === 1 ? L('This team still has one person. Move them to another team first.', 'الفريق ده لسه فيه شخص واحد. انقله لفريق تاني الأول.') : L('This team still has ', 'الفريق ده لسه فيه ') + n + L(' people. Move them to another team first.', ' أشخاص. انقلهم لفريق تاني الأول.')); return; }
    delOk(L('Remove the team ', 'تمسح فريق ') + esc(t.name) + '?').then(function () { return act(function () { return Store.remove('teams', id); }, 'saved'); }).then(function () { teamsSheet(); }, function () {});
  }
  function delOk(msg, okLabel, subTxt) {
    return new Promise(function (res, rej) {
      var o = document.createElement('div'); o.id = 'askbg';
      o.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:24px';
      o.innerHTML = '<div class="card" style="max-width:340px;width:100%;margin:0"><h2 style="margin:0 0 8px">' + (msg || L('Delete this for good?', 'تمسحه نهائيًا؟')) + '</h2><p class="sub">' + (subTxt || L('This cannot be undone.', 'مفيش رجوع بعد كده.')) + '</p><div class="acts"><button class="btn danger" id="askyes">' + (okLabel || T('delete')) + '</button><button class="btn ghost" id="askno">' + T('cancel') + '</button></div></div>';
      document.body.appendChild(o);
      function done(y) { o.remove(); if (y) res(); else rej({ cancel: true }); }
      o.querySelector('#askyes').onclick = function () { done(true); }; o.querySelector('#askno').onclick = function () { done(false); }; o.onclick = function (e) { if (e.target === o) done(false); };
    });
  }
  var CLEARS = {
    tasks: { ar: 'كل الـ Tasks', en: 'all tasks', also: ['وكل تعليقاتها وتأكيدات الاستلام وتسجيلات الوقت اللي عليها.', 'together with their comments, acknowledgements and time entries.'], read: function () { return Store.list('tasks'); } },
    notifications: { ar: 'إشعاراتك', en: 'your notifications', also: ['إشعاراتك إنت بس. إشعارات باقي الفريق مش بتتأثر.', 'Yours only. Nobody else\'s notifications are touched.'], read: function () { return Store.list('notifications').then(function (r) { return r.filter(function (n) { return n.user_id === me.id; }); }); } },
    broadcasts: { ar: 'كل النداءات', en: 'all broadcasts', also: ['ومعاها بيان مين شافها.', 'together with who has seen them.'], read: function () { return Store.list('broadcasts'); } },
    attendance: { ar: 'كل سجل الحضور', en: 'the whole attendance record', also: ['سجل الحضور والتأخير يبدأ فاضي. المرتبات مش بتتأثر، ومن اتسجّل حضوره النهارده يقدر يسجّل تاني.', 'The roll call and lateness record start empty. Payroll is not affected, and anyone checked in today can check in again.'], read: function () { return Store.list('attendance'); } },
    stars: { ar: 'كل نجوم الأسبوع', en: 'all stars of the week', also: ['', ''], read: function () { return Store.list('stars'); } }
  };
  function snapshotFile(kind, rows) {
    var d = new Date(), pad = function (x) { return (x < 10 ? '0' : '') + x; }, stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes());
    var json = JSON.stringify({ app: 'shadows-crm', page: kind, taken_at: d.toISOString(), taken_by: me.email, count: rows.length, rows: rows }, null, 1);
    var blob = new Blob([json], { type: 'application/json' }); if (!blob.size) throw new Error('empty');
    var u = URL.createObjectURL(blob), l = document.createElement('a'); l.href = u; l.download = 'shadows-' + kind + '-' + stamp + '.json'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 20000);
  }
  async function clearSheet(kind) {
    var c = CLEARS[kind]; if (!c || me.role !== 'admin') return;
    if (!(await Store.clearAvailable())) { toast(L('Clearing is not available yet. The last setup step is still pending.', 'المسح مش متاح لسه. فاضل خطوة تفعيل أخيرة.')); return; }
    var rows; try { rows = await c.read(); } catch (e) { toast(failMsg(e)); return; }
    var n = rows.length; if (!n) { toast(L('Nothing to clear here.', 'مفيش حاجة تتمسح هنا.')); return; }
    var word = L('clear', 'مسح');
    openSheet('<h2>' + L('Clear ', 'مسح ') + L(c.en, c.ar) + '</h2><p class="sub">' + L('This permanently deletes ', 'ده هيمسح نهائيًا ') + '<b>' + n + '</b> ' + L('rows ', 'عنصر ') + L(c.also[1], c.also[0]) + ' ' + L('There is no way back.', 'ومفيش رجوع.') + '</p><label class="fld"><span>' + L('Type the word to confirm: ', 'اكتب الكلمة للتأكيد: ') + '<b>' + word + '</b></span><input id="clw" autocomplete="off" autocapitalize="off"></label><div class="acts"><button class="btn danger" id="clgo" disabled>' + L('Clear for good', 'امسح نهائي') + '</button><button class="btn ghost" id="clno">' + T('cancel') + '</button></div>');
    $('#clw').oninput = function () { $('#clgo').disabled = $('#clw').value.trim().toLowerCase() !== word; };
    $('#clno').onclick = closeSheet;
    $('#clgo').onclick = async function () {
      if ($('#clw').value.trim().toLowerCase() !== word) return; $('#clgo').disabled = true; var cnt = 0;
      try { snapshotFile(kind, rows); } catch (e) { toast(L('Could not save a backup copy first, so nothing was deleted.', 'مقدرتش أحفظ نسخة احتياطية الأول، فمفيش حاجة اتمسحت.')); $('#clgo').disabled = false; return; }
      var ok = await act(async function () { cnt = await Store.clearPage(kind); });
      if (ok) { closeSheet(); toast(L('Cleared ', 'اتمسح ') + cnt); } else $('#clgo').disabled = false;
    };
  }
  async function act(fn, okMsg) { try { await fn(); await load(); render(0); if (okMsg) toast(T(okMsg)); return true; } catch (e) { if (e && e.cancel) return false; toast(failMsg(e)); return false; } }

  /* ---------- panels ---------- */
  var EMPTY = function () { return '<div class="empty e-' + (ORDER[cur] || 'home') + '"><svg class="emptyeye" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="2.6"/><circle cx="24" cy="24" r="6" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".55"/></svg><div>' + EMPTYTXT() + '</div></div>'; };
  function openLbl(n) { return I18N.lang === 'ar' ? (n ? 'Tasks مفتوحة: ' + n : 'مفيش Tasks مفتوحة') : (n === 0 ? 'No open tasks' : n + (n === 1 ? ' open task' : ' open tasks')); }
  function EMPTYTXT() { var m = { home: ['All quiet. Nothing needs you.', 'هادي. مفيش حاجة محتاجاك.'], tasks: [(isMgr() ? 'No tasks here. Tap + to add one.' : 'No tasks here.'), 'مفيش مهام هنا.'], attend: ['No check-ins yet.', 'مفيش حضور متسجل لسه.'], leaves: ['No leave requests.', 'مفيش طلبات إجازة.'], clients: [(isMgr() ? 'No clients yet. Tap + to add one.' : 'No clients yet.'), 'مفيش عملاء لسه.'], expenses: ['No expenses yet.', 'مفيش مصروفات لسه.'], assets: ['No files yet. Tap New asset to add a link.', 'مفيش ملفات لسه. دوس ملف جديد وضيف لينك.'], resign: ['No resignations.', 'مفيش استقالات.'], materials: ['No clients yet. Admins add clients and their files here.', 'مفيش عملاء لسه. الأدمن بيضيف العملاء وملفاتهم هنا.'], me: ['Nothing here.', 'مفيش حاجة هنا.'] }[ORDER[cur] || 'home']; return m ? L(m[0], m[1]) : T('none'); }
  var ENNAME = { inbox: 'INBOX', staff: 'EMPLOYEES', expenses: 'EXPENSES', salary: 'SALARY', points: 'POINTS', assets: 'ASSETS', home: 'DASHBOARD', tasks: 'TASKS', attend: 'ATTENDANCE', leaves: 'LEAVES', clients: 'CLIENTS', materials: 'MATERIALS', chat: 'CHAT', resign: 'RESIGNATIONS', me: 'PROFILE' };
  var V = {};
  V.staff = staffView;
  /* قسم «الصندوق»: موديول مستقل بيرسم جوه العنصر ده (js/inbox.core.js + js/inbox.ui.js) */
  V.inbox = function () { return '<div id="ibxhost" class="ibx-host"></div>'; };
  V.home = function () {
    var myOpen = D.tasks.filter(function (t) { return (t.assigned_to === me.id || (t.team && t.created_by !== me.id && !acked(t, me.id))) && t.status !== 'done'; }).length;
    var pend = D.leaves.filter(function (l) { return l.status === 'pending' && (isMgr() || l.user_id === me.id); }).length;
    var act = D.clients.filter(function (c) { return c.status === 'active'; }).length;
    var allOpen = D.tasks.filter(function (t) { return t.status !== 'done'; }).length;
    var need = isMgr() ? pend + D.expenses.filter(function (r) { return r.status === 'pending'; }).length + D.resignations.filter(function (r) { return r.status === 'pending'; }).length : 0;
    var used = D.leaves.filter(function (l) { return l.user_id === me.id && l.type === 'annual' && l.status !== 'rejected' && l.status !== 'cancelled'; }).reduce(function (a, l) { return a + (l.days || 0); }, 0);
    var tot = CFG.annualLeaveDays || 21, left = Math.max(0, tot - used);
    var h = '<h1>' + T('hi') + ' ' + esc((me.name || '').split(' ')[0]) + '</h1><button class="item" data-act="gsearch" style="margin:4px 0 14px;color:var(--mut)">' + L('Search tasks, clients, people, files', 'ابحث في المهام والعملاء والفريق والملفات') + '</button>' + '' + banners() + (isAdm() && pendReq() ? '<button class="item" data-act="accreq" style="margin:0 0 14px"><div class="t">' + T('acc.h') + ' <span class="cdot">' + pendReq() + '</span></div><div class="m"><span>' + T('acc.line') + '</span></div></button>' : '') + '<div class="grid">' +
      '<div class="kpi red"><b>' + (isMgr() ? need : myOpen) + '</b><span>' + (isMgr() ? T('k.pending') : T('k.tasks')) + '</span></div>' +
      '<div class="kpi"><b>' + (isMgr() ? allOpen : pend) + '</b><span>' + (isMgr() ? T('k.tasks') : T('k.leaves')) + '</span></div>' +
      '<div class="kpi"><b>' + act + '</b><span>' + T('k.clients') + '</span></div>' +
      '<div class="kpi"><b>' + left + '</b><span>' + T('k.balance') + ' (' + T('days') + ')</span></div></div>' + (isMgr() ? (function () { var t2 = attToday(); return '<button class="item row" data-act="attday" style="margin:0 0 14px"><div class="t">' + L('Today at work', 'النهاردة في الشغل') + '</div><div class="m"><span>' + L('Present ', 'حاضر ') + t2.present.length + '</span><span>' + L('Late ', 'متأخر ') + t2.late.length + '</span><span>' + L('Absent ', 'غايب ') + t2.absent.length + '</span></div></button>'; })() : '');
    var ev = [];
    D.tasks.forEach(function (t) { if (isMgr() || t.assigned_to === me.id || t.created_by === me.id) ev.push({ at: t.created_at, p: 'tasks', txt: t.title, who: t.assigned_to || t.created_by, st: t.status, k: 'st.' }); });
    D.leaves.forEach(function (l) { if (isMgr() || l.user_id === me.id) ev.push({ at: l.created_at, p: 'leaves', txt: T('lt.' + l.type) + ' · ' + l.days + ' ' + (I18N.lang === 'ar' ? T('dayn') : (Number(l.days) === 1 ? 'day' : 'days')), who: l.user_id, st: l.status, k: 'ls.' }); });
    D.resignations.forEach(function (r) { ev.push({ at: r.created_at, p: 'resign', txt: T('resign'), who: r.user_id, st: r.status, k: 'rs.' }); });
    ev.sort(function (a, b) { return (b.at || '').localeCompare(a.at || ''); });
    var att = D.tasks.filter(function (t) { return (isLate(t) || isSoon(t)) && (isMgr() || t.assigned_to === me.id || (t.team && !acked(t, me.id))); }).sort(function (x, y) { return x.due_date.localeCompare(y.due_date); }).slice(0, 5);
    if (att.length) h += '<h2>' + T('attn') + '</h2>' + att.map(function (t) { var l = isLate(t); return '<button class="item ' + (l ? 'late' : 'soon') + '" data-task="' + t.id + '"><div class="t">' + esc(t.title) + '</div><div class="m">' + pill(l ? 'urgent' : 'high', T(l ? 'overdue' : 'soon')) + '<span>' + (t.team ? T('whole') : esc(nameOf(t.assigned_to))) + '</span><span>' + I18N.date(t.due_date) + '</span></div></button>'; }).join('');
    if (isMgr()) { var ov = D.invoices.filter(function (v) { return v.status !== 'paid' && v.due_date && v.due_date < ymd(new Date()); }); if (ov.length) h += '<button class="item late" data-client="' + ov[0].client_id + '" style="margin-top:12px"><div class="t">' + L('Unpaid and overdue', 'فواتير متأخرة') + ': ' + money(ov.reduce(function (s, v) { return s + Number(v.amount || 0); }, 0)) + '</div><div class="m"><span>' + ov.length + ' ' + L('invoices', 'فواتير') + ' · ' + esc(clientName(ov[0].client_id)) + '</span></div></button>'; }
    if (isMgr()) h += '<button class="item" data-act="report" style="margin-top:12px"><div class="t">' + T('report') + '</div><div class="m"><span>' + T('rep.line') + '</span></div></button>';
    if (isAdm()) h += '<button class="item" data-act="actlog" style="margin-top:12px"><div class="t">' + T('actlog.h') + '</div><div class="m"><span>' + T('actlog.line') + '</span></div></button>';
    h += '<h2>' + T('recent') + '</h2>';
    var kinds = [['all', L('All', 'الكل')], ['tasks', L('Tasks', 'Tasks')], ['leaves', L('Leaves', 'الإجازات')], ['resign', L('Resignations', 'الاستقالات')]].filter(function (k) { return k[0] === 'all' || ev.some(function (e) { return e.p === k[0]; }); });
    if (kinds.length > 2) h += '<div class="chips">' + kinds.map(function (k) { return '<button class="chip' + (filters.act === k[0] ? ' on' : '') + '" data-f="act:' + k[0] + '">' + k[1] + '</button>'; }).join('') + '</div>';
    if (filters.act !== 'all') ev = ev.filter(function (e) { return e.p === filters.act; });
    h += ev.length ? ev.slice(0, 8).map(function (e) { return '<button class="item" data-go="' + e.p + '"><div class="t">' + esc(e.txt) + '</div><div class="m">' + pill(e.st, T(e.k + e.st)) + '<span>' + esc(nameOf(e.who)) + '</span><span>' + I18N.ago(e.at) + '</span></div></button>'; }).join('') : EMPTY();
    return h;
  };
  /* ---------- deadlines view for tasks ---------- */
  function viewBar() { return '<div class="chips"><button class="chip' + (filters.view === 'board' ? ' on' : '') + '" data-f="view:board">' + L('Board', 'اللوحة') + '</button><button class="chip' + (filters.view === 'deadlines' ? ' on' : '') + '" data-f="view:deadlines">' + L('Deadlines', 'المواعيد') + '</button></div>'; }
  function deadlines(rows) {
    var open = rows.filter(function (t) { return t.status !== 'done' && t.due_date; }).sort(function (a, b) { return a.due_date.localeCompare(b.due_date); });
    if (!open.length) return EMPTY();
    var today = ymd(new Date()), tom = ymd(new Date(Date.now() + 864e5)), groups = [], idx = {};
    open.forEach(function (t) {
      var k = t.due_date < today ? 'late' : t.due_date; if (!(k in idx)) { idx[k] = groups.length; groups.push({ k: k, rows: [] }); } groups[idx[k]].rows.push(t);
    });
    var wd = function (d) { return new Date(d + 'T12:00:00').toLocaleDateString(I18N.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'short' }); };
    return groups.map(function (g) {
      var lbl = g.k === 'late' ? L('Overdue', 'متأخرة') : g.k === today ? L('Today', 'النهارده') : g.k === tom ? L('Tomorrow', 'بكرة') : wd(g.k);
      return '<div class="dl' + (g.k === 'late' ? ' late' : g.k === today ? ' today' : '') + '"><h2>' + lbl + '<em>' + g.rows.length + '</em></h2>' + g.rows.map(function (t) {
        return '<button class="item dlrow" data-task="' + t.id + '"><span class="dlbar"></span><div><div class="t">' + esc(t.title) + '</div><div class="m">' + (t.client_id ? '<span>' + esc(clientName(t.client_id)) + '</span>' : '') + '<span>' + (t.team ? T('whole') : esc(nameOf(t.assigned_to))) + '</span>' + (g.k === 'late' ? '<span>' + I18N.date(t.due_date) + '</span>' : '') + ckChip(t) + '</div></div></button>';
      }).join('') + '</div>';
    }).join('');
  }
  V.tasks = function () {
    var rows = D.tasks.filter(function (t) { return (isMgr() && scope === 'all') || t.assigned_to === me.id || t.created_by === me.id || t.team; }).filter(function (t) { return filters.tasks === 'all' || t.status === filters.tasks; });
    var po = { urgent: 0, high: 1, normal: 2, low: 3 };
    rows.sort(function (a, b) { return (a.status === 'done') - (b.status === 'done') || po[a.priority] - po[b.priority] || (a.due_date || '9').localeCompare(b.due_date || '9'); });
    var h = '<h1>' + T('tasks') + '</h1>' + scopeBar() + chipBar('tasks', ['todo', 'in_progress', 'done'], 'st.');
    h += viewBar();
    if (filters.view === 'deadlines') return h + deadlines(rows);
    h += rows.length ? '<div class="board">' + rows.map(function (t, k) { var late = isLate(t), soon = isSoon(t); return '<button class="item note ' + (late ? 'nr' : t.status === 'done' ? 'ng' : t.status === 'in_progress' ? 'nb2' : 'ny') + '" data-task="' + t.id + '"><div class="t">' + esc(t.title) + '</div>' + (t.description ? '<p class="nd">' + esc(String(t.description).slice(0, 70)) + '</p>' : '') + '<div class="m">' + pill(t.status, T('st.' + t.status)) + (t.points_value != null ? '<span class="pill pnum" dir="ltr">+' + Number(t.points_value) + '</span>' : '') + (late ? pill('urgent', T('overdue')) : soon ? pill('high', T('soon')) : '') + (t.due_date ? '<span>' + I18N.date(t.due_date) + '</span>' : '') + ckChip(t) + '</div>' + (t.client_id || (isMgr() && scope === 'all' && t.assigned_to) ? '<div class="nf">' + (t.client_id ? clientChip(t.client_id) : '') + (isMgr() && scope === 'all' && t.assigned_to ? '<span>' + esc((nameOf(t.assigned_to) || '').split(' ')[0]) + '</span>' : '') + '</div>' : '') + '</button>'; }).join('') + '</div>' : EMPTY();
    if (me.role === 'admin' && D.tasks.length) h += '<div class="acts" style="margin-top:18px"><button class="btn ghost danger" data-act="clr:tasks">' + L('Clear all tasks', 'مسح كل الـ Tasks') + '</button></div>';
    return h;
  };
  function hm(s) { return new Date(s).toLocaleTimeString(I18N.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function cairoDay(ms) { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); } catch (e) { return new Date(ms).toISOString().slice(0, 10); } }
  function myCheckin() { var d = cairoDay(Date.now()); return D.attendance.filter(function (r) { return r.user_id === me.id && cairoDay(r.check_in) === d; })[0]; }
  var attDay = null, reqDay = null;
  function cairoOffMin() { try { var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', timeZoneName: 'shortOffset' }).formatToParts(new Date()), z = (p.filter(function (x) { return x.type === 'timeZoneName'; })[0] || {}).value || 'GMT+2', m = /([+-])(\d{1,2})/.exec(z); return m ? (m[1] === '-' ? -1 : 1) * (+m[2]) * 60 : 120; } catch (e) { return 120; } }
  function cairoAt(day, hm) { var o = cairoOffMin(), s = o < 0 ? '-' : '+', v = Math.abs(o); return day + 'T' + (hm || '09:00') + ':00' + s + ('0' + Math.floor(v / 60)).slice(-2) + ':' + ('0' + (v % 60)).slice(-2); }
  function reqFor(day) { var r = (D.attendance_required || []).filter(function (x) { return x.day === day; })[0]; return r ? String(r.required_time) : null; }
  function hmMins(t) { if (!t) return null; var p = String(t).split(':'); return (+p[0]) * 60 + (+p[1]); }
  function cairoMins(ms) { try { var p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)).split(':'); return (+p[0]) * 60 + (+p[1]); } catch (e) { var d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); } }
  function hm24(s) { try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(s)); } catch (e) { return hm(s); } }
  function to12(t) {
    if (!t) return '';
    var p = String(t).split(':'); var h = +p[0] || 0, m = p[1] || '00';
    var ap = h >= 12 ? 'م' : 'ص'; var hh = h % 12; if (hh === 0) hh = 12;
    return ('0' + hh).slice(-2) + ':' + String(m).slice(0, 2) + ' ' + ap;
  }
  function from12(v) {
    var s0 = String(v || '').toLowerCase().replace(/\s+/g, ' ');
    var ap = null;
    if (s0.indexOf('م') > -1 || /(^|[^a-z])pm/.test(s0) || s0.indexOf('p.m') > -1) ap = 'pm';
    else if (s0.indexOf('ص') > -1 || /(^|[^a-z])am/.test(s0) || s0.indexOf('a.m') > -1) ap = 'am';
    var d = s0.replace(/[^0-9:]/g, '');
    var m = d.match(/^([0-9]{1,2}):([0-9]{2})$/);
    if (!m) return null;
    var h = +m[1], mi = +m[2];
    if (mi > 59 || h > 23) return null;
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return ('0' + h).slice(-2) + ':' + ('0' + mi).slice(-2);
  }
  function hm12(ms) { return to12(hm24(ms)); }
  function lateMin(checkIn, day) { var req = hmMins(reqFor(day)); if (req === null) return null; var m = cairoMins(checkIn) - req; return m > 0 ? m : 0; }
  function staffOnly() { return profiles.filter(function (p) { return p.role === 'employee' && !p.disabled_at; }); }
    function attToday() {
    var d = cairoDay(Date.now()), stf = staffOnly(), first = {};
    D.attendance.filter(function (r) { return cairoDay(r.check_in) === d; }).forEach(function (r) { if (!first[r.user_id] || r.check_in < first[r.user_id].check_in) first[r.user_id] = r; });
    var here = stf.filter(function (p) { return first[p.id]; });
    var late = here.filter(function (p) { var l = lateMin(first[p.id].check_in, d); return l !== null && l > 0; });
    return { day: d, first: first, present: here, late: late, absent: stf.filter(function (p) { return !first[p.id]; }), staff: stf };
  }
  function attDaySheet() {
    var t = attToday(), nm = function (p) { return '<button class="item" data-staff="' + p.id + '"><div class="t">' + esc(p.name || p.email) + '</div><div class="m">' + (t.first[p.id] ? '<span>' + hm12(t.first[p.id].check_in) + '</span>' : '') + '</div></button>'; };
    var sec = function (title, arr, empty) { return '<h2>' + title + ' · ' + arr.length + '</h2>' + (arr.length ? arr.map(nm).join('') : '<p class="m" style="color:var(--mut);margin:4px 0 12px">' + empty + '</p>'); };
    openSheet('<h2>' + L('Today at work', 'النهاردة في الشغل') + '</h2><p class="sub">' + I18N.date(t.day + 'T12:00:00') + '</p>' +
      sec(L('Late', 'متأخر'), t.late, L('Nobody late.', 'مفيش حد متأخر.')) + sec(L('Present', 'حاضر'), t.present.filter(function (p) { return t.late.indexOf(p) < 0; }), L('Nobody yet.', 'لسه محدش.')) + sec(L('Absent', 'غايب'), t.absent, L('Everyone is in.', 'كله حاضر.')));
  }
V.attend = function () {
    var mine = myCheckin();
    var today = cairoDay(Date.now()), reqToday = reqFor(today), lm = mine ? lateMin(mine.check_in, today) : null;
    var h = '<h1>' + T('attend') + '</h1><div class="card" style="text-align:center">' +
      (reqToday ? '<div style="color:var(--ash)">' + L('Check-in time today · Cairo', 'ميعاد حضور النهاردة · القاهرة') + '</div><div style="font:800 44px Archivo;margin:8px 0 16px">' + to12(reqToday) + '</div>'
        : '<h2 style="margin-top:0">' + L('No check-in time set for today', 'ميعاد اليوم لسه متحددش') + '</h2><p class="sub">' + L('You can check in now. Lateness is counted only when a time is set.', 'تقدر تسجّل حضورك. مش هنحسب تأخير من غير ميعاد محدد.') + '</p>') +
      '<button class="btn ' + (isMgr() ? 'ghost' : 'big') + '" id="attbtn"' + (mine ? ' disabled' : '') + '>' + (mine ? L('Checked in', 'تم تسجيل الحضور') : T('att.checkin')) + '</button>' +
      (mine ? '<div style="margin-top:12px;color:var(--ash)">' + L('You checked in at ', 'سجّلت حضورك الساعة ') + '<span>' + hm12(mine.check_in) + '</span>' + (lm === null ? '' : ' · <b style="color:' + (lm > 0 ? 'var(--red)' : 'var(--ash)') + '">' + (lm > 0 ? L(lm + ' min late', 'متأخر ' + lm + ' دقيقة') : L('On time', 'في الميعاد')) + '</b>') + '</div>' : '') + '</div>';
    if (isMgr()) {
      var days = []; for (var i = 0; i < 14; i++) days.push(cairoDay(Date.now() - i * 864e5));
      if (!attDay || days.indexOf(attDay) < 0) attDay = days[0];
      if (!reqDay) reqDay = attDay;
      var staff = staffOnly(), rows = D.attendance.filter(function (r) { return cairoDay(r.check_in) === attDay; });
      var first = {}; rows.forEach(function (r) { if (!first[r.user_id] || r.check_in < first[r.user_id].check_in) first[r.user_id] = r; });
      var here = staff.filter(function (p) { return first[p.id]; }), away = staff.filter(function (p) { return !first[p.id]; });
      var pc = staff.length ? Math.round(here.length / staff.length * 100) : 0;
      if (isAdm() && away.length && attDay === cairoDay(Date.now())) h += '<button class="btn" data-act="attall" style="margin:0 0 12px">' + L('Mark everyone present', 'حضّر الكل') + (away.length ? ' · ' + away.length : '') + '</button>';
      h += '<h2>' + L('Roll call', 'كشف الحضور') + '</h2><select id="attd" style="margin-bottom:10px">' + days.map(function (d) { return '<option value="' + d + '"' + (d === attDay ? ' selected' : '') + '>' + I18N.date(d + 'T12:00:00') + '</option>'; }).join('') + '</select>' +
        '<p class="sub" style="margin:0 0 10px">' + (reqFor(attDay) ? L('Required ', 'المطلوب ') + to12(reqFor(attDay)) : L('No time set for this day', 'مفيش ميعاد محدد لليوم ده')) + '</p>' +
        (isAdm() ? '<div class="card"><h2 style="margin-top:0">' + L('Check-in time', 'ميعاد الحضور') + '</h2>' +
          '<label class="fld"><span>' + L('Day', 'اليوم') + '</span><input type="date" id="reqday" dir="ltr" value="' + reqDay + '"></label>' +
          '<p class="sub" style="margin:-6px 0 12px">' + I18N.date(reqDay + 'T12:00:00') + ' · ' + L('Cairo time', 'توقيت القاهرة') + '</p>' +
          '<label class="fld"><span>' + L('Time', 'الميعاد') + '</span><input type="text" id="reqtime" inputmode="text" autocomplete="off" placeholder="' + L('e.g. 6:00 pm', 'مثال 6:00 م') + '" dir="ltr" style="font:800 30px Archivo" value="' + (reqFor(reqDay) ? to12(reqFor(reqDay)) : '') + '"></label>' +
          '<button class="btn big" id="reqsave">' + L('Save time', 'حفظ الميعاد') + '</button>' +
          '<p class="sub" style="margin:12px 0 0">' + L('Applies to the day above. Changes are written to the activity log.', 'الميعاد بيتطبق على اليوم اللي فوق. التغيير بيتسجل في سجل النشاط.') + '</p></div>' : '') +
        '<div class="card"><div class="row"><b>' + L('Attendance', 'نسبة الحضور') + '</b><span dir="ltr"><b>' + pc + '%</b> · ' + here.length + ' / ' + staff.length + '</span></div><div class="bar"><i style="width:' + pc + '%"></i></div></div>' +
        '<h2>' + L('Attended', 'حضروا') + ' (' + here.length + ')</h2>' + (here.length ? here.map(function (p) { var l = lateMin(first[p.id].check_in, attDay); return '<div class="card row"><b>' + esc(p.name || p.email) + '</b>' + (l === null ? '' : pill(l > 0 ? 'urgent' : 'done', l > 0 ? L(l + ' min late', 'متأخر ' + l + ' دقيقة') : L('On time', 'في الميعاد'))) + '<span>' + hm12(first[p.id].check_in) + '</span></div>'; }).join('') : EMPTY()) +
        '<h2>' + L('Did not attend', 'ما حضروش') + ' (' + away.length + ')</h2>' + (away.length ? away.map(function (p) { return '<div class="card row"><b>' + esc(p.name || p.email) + '</b><span style="color:var(--ash)">-</span></div>'; }).join('') : EMPTY());
    } else {
      var my = D.attendance.filter(function (r) { return r.user_id === me.id; }).sort(function (a, b) { return b.check_in.localeCompare(a.check_in); }).slice(0, 40);
      h += '<h2>' + T('att.hist') + '</h2>' + (my.length ? my.map(function (r) { return '<div class="item" style="cursor:default"><div class="t">' + I18N.date(r.check_in) + '</div><div class="m"><span>' + hm12(r.check_in) + '</span>' + pill('done', T('att.in')) + '</div></div>'; }).join('') : EMPTY());
    }
    h += '<div style="height:190px"></div>';
    if (me.role === 'admin' && D.attendance.length) h += '<div class="acts" style="margin-top:18px"><button class="btn ghost danger" data-act="clr:attendance">' + L('Clear attendance record', 'مسح سجل الحضور') + '</button></div>';
    return h;
  };
  V.leaves = function () {
    var used = {}; D.leaves.filter(function (l) { return l.user_id === me.id && l.status !== 'rejected' && l.status !== 'cancelled'; }).forEach(function (l) { used[l.type] = (used[l.type] || 0) + (l.days || 0); });
    var tot = CFG.annualLeaveDays || 21, u = used.annual || 0;
    var h = '<h1>' + T('leaves') + '</h1><div class="card"><div class="row"><b>' + T('lt.annual') + '</b><span>' + Math.max(0, tot - u) + ' ' + T('balance.of') + ' ' + tot + ' ' + T('days') + '</span></div><div class="bar"><i style="width:' + Math.min(100, u / tot * 100) + '%"></i></div><small style="color:var(--ash)">' + u + ' ' + T('days') + ' ' + T('used') + (used.sick ? ' · ' + T('lt.sick') + ' ' + used.sick : '') + (used.unpaid ? ' · ' + T('lt.unpaid') + ' ' + used.unpaid : '') + (used.emergency ? ' · ' + T('lt.emergency') + ' ' + used.emergency : '') + '</small></div>';
    var rows = mineOrAll(D.leaves).filter(function (l) { return filters.leaves === 'all' || l.status === filters.leaves; });
    h += '<h2>' + T('cal.h') + '</h2>' + leaveCal() + '<h2>' + T('leaves') + '</h2>';
    h += scopeBar() + chipBar('leaves', ['pending', 'approved', 'rejected', 'cancelled'], 'ls.');
    h += rows.length ? rows.map(function (l) { return '<button class="item" data-leave="' + l.id + '"><div class="t">' + T('lt.' + l.type) + ' · ' + l.days + ' ' + (I18N.lang === 'ar' ? T('dayn') : (Number(l.days) === 1 ? 'day' : 'days')) + '</div><div class="m">' + pill(l.status, T('ls.' + l.status)) + '<span dir="ltr">' + I18N.date(l.start_date) + ' → ' + I18N.date(l.end_date) + '</span>' + (scope === 'all' && isMgr() ? '<span>' + esc(nameOf(l.user_id)) + '</span>' : '') + '</div></button>'; }).join('') : EMPTY();
    return h;
  };
  V.clients = function () {
    var q = filters.q.toLowerCase();
    var rows = D.clients.filter(function (c) { return (filters.clients === 'all' || c.status === filters.clients) && (!q || [c.name, c.contact, c.phone, c.email].join(' ').toLowerCase().indexOf(q) > -1); });
    var h = '<h1>' + T('clients') + '</h1><input id="q" type="search" placeholder="' + T('search') + '" value="' + esc(filters.q) + '" style="margin-bottom:10px">' + chipBar('clients', ['lead', 'active', 'paused', 'closed'], 'cs.');
    h += rows.length ? rows.map(function (c) { return '<button class="item" data-client="' + c.id + '"><div class="t">' + esc(c.name) + '</div><div class="m">' + pill(c.status, T('cs.' + c.status)) + (c.contact ? '<span>' + esc(c.contact) + '</span>' : '') + (c.phone ? '<span dir="ltr">' + esc(c.phone) + '</span>' : '') + '</div><div class="cmeta"><div class="avs">' + membersOf(c.id).slice(0, 5).map(avatar).join('') + '</div><span>' + openLbl(D.tasks.filter(function (t) { return t.client_id === c.id && t.status !== 'done'; }).length) + '</span></div></button>'; }).join('') : EMPTY();
    return h;
  };

  /* ---------- client materials: photo / video / link cards. Admins add and remove, everyone else only views ---------- */
  function matHost(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  function matGuess(u) {
    if (/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(u)) return 'photo';
    if (/(youtube\.com|youtu\.be|vimeo\.com|tiktok\.com|instagram\.com\/(reel|tv)|\.(mp4|mov|webm)(\?|#|$))/i.test(u)) return 'video';
    return 'link';
  }
  function matThumb(m) {
    var u = m.url || '', id;
    if ((id = (u.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/)([\w-]{11})/) || [])[1])) return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    if ((id = (u.match(/drive\.google\.com\/file\/d\/([\w-]+)/) || u.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([\w-]+)/) || [])[1])) return 'https://drive.google.com/thumbnail?id=' + id + '&sz=w480';
    if (m.kind === 'photo' && /\.(jpe?g|png|webp|gif|avif)(\?|#|$)/i.test(u)) return u;
    return '';
  }
  var MATICON = { photo: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.6"/><path d="M4 17l5-4.5 3.5 3L16 12l4.5 4.5"/>', video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9.5v5l4.5-2.5z"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>' };
  function matIcon(k) { return '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + MATICON[k] + '</svg>'; }
  function matKindLbl(k) { return k === 'photo' ? L('Photo', 'صورة') : k === 'video' ? L('Video', 'فيديو') : L('Link', 'رابط'); }
  var PLAT = {
    tiktok: { l: 'TikTok', p: 'M14 3v9.2a3.6 3.6 0 1 1-3-3.55V6.1a6.1 6.1 0 1 0 5.6 6.08V8.4a6.4 6.4 0 0 0 3.4 1V7a3.7 3.7 0 0 1-3-1.5A4.2 4.2 0 0 1 16 3z' },
    facebook: { l: 'Facebook', p: 'M14.5 9H17V6h-2.5C12.6 6 11 7.6 11 9.5V11H9v3h2v7h3v-7h2.3l.7-3H14V9.6c0-.4.2-.6.5-.6z' },
    instagram: { l: 'Instagram', p: 'M7.5 3.5h9A4 4 0 0 1 20.5 7.5v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4zm4.5 4.6a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8zm5-1.1a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8z' }
  };
  function socialsOf(cid) { return matsOf(cid).filter(function (m) { return m.kind === 'social'; }); }
  function platIcon(key) {
    var d = PLAT[key];
    if (d) return '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="' + d.p + '"/></svg>';
    return '<b style="font:800 13px Archivo">' + esc(String(key || '?').slice(0, 2).toUpperCase()) + '</b>';
  }
  function platformBlock(c) {
    var rows = socialsOf(c.id), by = {};
    rows.forEach(function (r) { by[String(r.title || '').toLowerCase()] = r; });
    var order = ['tiktok', 'facebook', 'instagram'];
    rows.forEach(function (r) { var k = String(r.title || '').toLowerCase(); if (order.indexOf(k) < 0) order.push(k); });
    var known = order.filter(function (k) { return by[k] || PLAT[k]; });
    var h = '<h2>' + L('Platforms', 'المنصات') + '</h2><div class="pick">' + known.map(function (k) {
      var r = by[k], lbl = (PLAT[k] ? PLAT[k].l : r.title);
      var ic = PLAT[k] ? platIcon(k) : '';
      if (r) return '<a class="pk on" href="' + esc(r.url) + '" target="_blank" rel="noopener" title="' + esc(lbl) + '">' + ic + '<span>' + esc(lbl) + '</span></a>';
      return '<button class="pk' + (isAdm() ? '' : ' off') + '"' + (isAdm() ? ' data-plat="' + k + '"' : ' disabled') + '>' + ic + '<span>' + esc(lbl) + '</span></button>';
    }).join('') + (isAdm() ? '<button class="pk" data-plat="__new"><b style="font:800 18px Archivo">+</b><span>' + L('Add platform', 'ضيف منصة') + '</span></button>' : '') + '</div>';
    if (isAdm()) h += '<div id="platadd" hidden style="margin-top:10px"><label class="fld"><span>' + L('Platform', 'المنصة') + '</span><input id="plname" placeholder="' + L('e.g. LinkedIn', 'مثال: LinkedIn') + '" maxlength="40"></label><label class="fld"><span>' + L('Link', 'اللينك') + '</span><input id="plurl" dir="ltr" inputmode="url" placeholder="https://..." maxlength="600"></label><button class="btn" id="plsave">' + T('save') + '</button></div>';
    return h;
  }
  function bindPlatforms(c, cid) {
    [].slice.call(document.querySelectorAll('#sheetin [data-plat]')).forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.plat;
        if (k === '__new') { $('#platadd').hidden = false; $('#plname').focus(); return; }
        $('#platadd').hidden = false; $('#plname').value = (PLAT[k] ? PLAT[k].l : k); $('#plurl').focus();
      };
    });
    var sv = $('#plsave'); if (!sv) return;
    sv.onclick = function () {
      if (!SQL16) { toast(L('Platform links need the activation step first.', 'لينكات المنصات محتاجة خطوة التفعيل الأول.')); return; }
      var nm = $('#plname').value.trim(), u = $('#plurl').value.trim();
      if (!nm) return $('#plname').focus();
      if (!goodUrl(u)) return $('#plurl').focus();
      var row = socialsOf(cid).filter(function (r) { return String(r.title || '').toLowerCase() === nm.toLowerCase(); })[0];
      act(function () { return row ? Store.update('client_materials', row.id, { url: u, title: nm }) : Store.insert('client_materials', { client_id: cid, kind: 'social', title: nm.slice(0, 40), url: u }); }).then(function () { var y = $('#sheet').scrollTop; clientDetail(cid); $('#sheet').scrollTop = y; });
    };
  }
  function matsOf(cid) { return (D.client_materials || []).filter(function (m) { return m.client_id === cid; }); }
  var SIGN = {}, matView = null;
  function matSrc(m) { return m.path ? (SIGN[m.path] && SIGN[m.path].exp > Date.now() ? SIGN[m.path].url : '') : m.url; }
  function matCard(m, adm) {
    var th = m.path ? '' : matThumb(m), isF = !!m.path, vid = isF && /^video\//.test(m.mime || ''), src = matSrc(m);
    var media = isF && src ? (vid ? '<video src="' + esc(src) + '#t=0.1" preload="metadata" muted playsinline></video>' : '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer">') : (th ? '<img src="' + esc(th) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '');
    var kind = m.kind;
    return '<div class="mcard"><a class="mtile" ' + (isF ? 'data-mpath="' + esc(m.path) + '" data-mvid="' + (vid ? 1 : 0) + '" href="' + (src ? esc(src) : '#') + '"' : 'href="' + esc(m.url) + '"') + ' target="_blank" rel="noopener noreferrer"><span class="mth">' + matIcon(kind) + media + '</span><b>' + esc(m.title) + '</b><small>' + matKindLbl(kind) + ' · ' + (isF ? (m.bytes ? '<i dir="ltr">' + (m.bytes > 1048576 ? (m.bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(m.bytes / 1024)) + ' KB') + '</i>' : L('File', 'ملف')) : '<i dir="ltr">' + esc(matHost(m.url)) + '</i>') + '</small></a>' + (adm ? '<button type="button" class="mdel" data-mdel2="' + m.id + '" aria-label="' + T('delete') + '">×</button>' : '') + '</div>';
  }
  async function matSign(ms) {
    var need = ms.filter(function (m) { return m.path && !(SIGN[m.path] && SIGN[m.path].exp > Date.now() + 60000); }).map(function (m) { return m.path; });
    if (!need.length) return;
    try { var r = await Store.files.signed(need); Object.keys(r).forEach(function (k) { SIGN[k] = { url: r[k], exp: Date.now() + 50 * 60000 }; }); } catch (e) {}
  }
  var USAGE = null;
  function fmtB(b) { b = Number(b) || 0; return b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(b >= 10485760 ? 0 : 1) + ' MB' : Math.max(0, Math.round(b / 1024)) + ' KB'; }
  function meterRow(label, used, limMB) {
    var lim = limMB * 1048576, pc = Math.min(100, used / lim * 100), warn = pc >= 80;
    return '<div class="umt' + (warn ? ' warn' : '') + '"><div class="umh"><span>' + label + '</span><b dir="ltr">' + fmtB(used) + ' / ' + (limMB >= 1024 ? (limMB / 1024) + ' GB' : limMB + ' MB') + '</b></div><i class="umb"><u style="width:' + Math.max(pc > 0 ? 1.5 : 0, pc).toFixed(1) + '%"></u></i>' + (warn ? '<small>' + (pc >= 100 ? L('Full. Uploads will fail until space is freed or the plan is upgraded.', 'خلص. الرفع هيفشل لحد ما تفضي مساحة أو تغيّر الباقة.') : L('Almost full. Delete old files or upgrade the plan.', 'قربت تخلص. امسح ملفات قديمة أو غيّر الباقة.')) + '</small>' : '') + '</div>';
  }
  function meterHtml() {
    var C = window.CRM_CONFIG || {};
    if (!USAGE) return '<div id="umeter" class="umeter"></div>';
    return '<div id="umeter" class="umeter">' + meterRow(L('Client identity', 'هوية العملاء'), USAGE.files_bytes, C.storageLimitMB || 1024) + meterRow(L('Database', 'قاعدة البيانات'), USAGE.db_bytes, C.dbLimitMB || 500) + '<p class="sub umnote">' + L('The 1 GB is for client identity only: logos, colours, fonts and copy. Photos, videos and everything else stay as links. Used space is counted from what is really stored.', 'الجيجا لهوية العملاء بس: لوجوهات وألوان وفونتات ونصوص. الصور والفيديوهات وأي حاجة تانية بتفضل روابط. المساحة المستخدمة محسوبة من الملفات الفعلية.') + '</p></div>';
  }
  function meterLoad(force) {
    if (!force && USAGE && Date.now() - USAGE.t < 30000) return;
    Store.usage().then(function (u) { USAGE = u; USAGE.t = Date.now(); var el = $('#umeter'); if (el) el.outerHTML = meterHtml(); }).catch(function () {});
  }
  var KIT_LIVE = true;
  /* ---------- client identity kit: logo, colours, fonts, copy, page links and an open note (v141) ---------- */
  var KIT = { cid: null, opts: {}, open: {}, add: null, msg: '', uAsk: 0 };
  var KITMAX = 8 * 1048576;   /* one identity file, 8 MB: a logo or a font, never a photo or a video */
  var KITMIME = /^(image\/(png|jpeg|webp|svg\+xml|gif)|font\/(woff2|woff|ttf|otf|sfnt)|application\/(font-woff|x-font-ttf|x-font-otf|vnd\.ms-fontobject))$/;
  var KITFONTS = {};
  function kitRows(cid, kind) {
    return (D.client_identity || []).filter(function (r) { return r.client_id === cid && (!kind || r.kind === kind); })
      .sort(function (a, b) { return (Number(a.sort) || 0) - (Number(b.sort) || 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')); });
  }
  function kitLogoUrl(cid) {
    var r = kitRows(cid, 'logo')[0]; if (!r) return '';
    if (r.path) { var s = SIGN[r.path]; return s && s.exp > Date.now() ? s.url : ''; }
    return r.url || '';
  }
  function kitInitial(cid) { var c = D.clients.filter(function (x) { return x.id === cid; })[0]; return String((c && c.name) || '?').trim().charAt(0).toUpperCase(); }
  function kitHost(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return String(u || '').replace(/^https?:\/\//, '').slice(0, 30); } }
  function kitInk(hex) {
    var h = String(hex || '').replace('#', ''); if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (!/^[0-9a-f]{6}$/i.test(h)) return '#ffffff';
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#141414' : '#ffffff';
  }
  function kitSpace() {
    var C = window.CRM_CONFIG || {}, lim = (Number(C.storageLimitMB) || 1024) * 1048576;
    if (!USAGE) return null;
    var used = Number(USAGE.files_bytes) || 0;
    return { used: used, limit: lim, left: Math.max(0, lim - used) };
  }
  function kitSummary(cid) {
    var p = kitRows(cid, 'palette').length, ft = kitRows(cid, 'font').length, cp = kitRows(cid, 'copy').length,
      lk = kitRows(cid, 'link').length + socialsOf(cid).length, nt = kitRows(cid, 'note').length, lg = kitRows(cid, 'logo').length;
    var bits = [];
    if (p) bits.push(p + ' ' + L(p === 1 ? 'colour' : 'colours', 'لون'));
    if (ft) bits.push(ft + ' ' + L(ft === 1 ? 'font' : 'fonts', 'فونت'));
    if (cp) bits.push(cp + ' ' + L('text', 'نص'));
    if (lk) bits.push(lk + ' ' + L('link', 'رابط'));
    if (nt) bits.push(nt + ' ' + L('note', 'ملاحظة'));
    if (!lg && !bits.length) return L('Nothing added yet', 'لسه مفيش حاجة');
    return (lg ? L('Logo', 'لوجو') + (bits.length ? ' · ' : '') : '') + bits.join(' · ');
  }
  function kitFonts(cid) {
    kitRows(cid, 'font').forEach(function (r) {
      var u = r.url || '';
      if (!/^https:\/\/fonts\.googleapis\.com\//i.test(u) || KITFONTS[u]) return;
      KITFONTS[u] = 1; var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = u; document.head.appendChild(l);
    });
  }
  function clientChip(cid) {
    var lg = kitLogoUrl(cid);
    return '<span class="ncl" data-client="' + cid + '">' + (lg ? '<img src="' + esc(lg) + '" alt="" referrerpolicy="no-referrer">' : '<i>' + esc(kitInitial(cid)) + '</i>') + esc(clientName(cid)) + '</span>';
  }
  function kitAddForm(kind) {
    var h = '<div class="kform"><div class="ksh"><h4>' + (kind === 'logo' ? L('Add the logo', 'ضيف اللوجو') : kind === 'palette' ? L('Add a colour', 'ضيف لون') : kind === 'font' ? L('Add a font', 'ضيف فونت') : kind === 'copy' ? L('Add text', 'ضيف نص') : L('Add a link', 'ضيف رابط')) + '</h4></div>';
    if (kind === 'logo') h += '<label class="fld"><span>' + L('File (PNG, JPG, WebP or SVG, up to 8 MB)', 'ملف (PNG أو JPG أو WebP أو SVG، لحد 8 ميجا)') + '</span><input id="kfile" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"></label><label class="fld"><span>' + L('or a link to the logo', 'أو لينك اللوجو') + '</span><input id="kurl" dir="ltr" inputmode="url" placeholder="https://"></label>';
    if (kind === 'palette') h += '<div class="two"><label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="kname" maxlength="24" placeholder="' + L('Primary', 'الأساسي') + '"></label><label class="fld"><span>' + L('Colour', 'اللون') + '</span><input id="kcolor" type="color" value="#E11827"></label></div><label class="fld"><span>' + L('Hex code', 'كود اللون') + '</span><input id="khex" dir="ltr" maxlength="7" placeholder="#E11827" value="#E11827"></label>';
    if (kind === 'font') h += '<label class="fld"><span>' + L('Font name', 'اسم الفونت') + '</span><input id="kname" maxlength="60" placeholder="Cairo"></label><label class="fld"><span>' + L('Google Fonts link (so it shows up for everyone)', 'لينك جوجل فونتس (عشان يبان لكل الفريق)') + '</span><input id="kurl" dir="ltr" inputmode="url" placeholder="https://fonts.googleapis.com/css2?family=Cairo"></label><label class="fld"><span>' + L('or the font file (WOFF2, WOFF, TTF, OTF)', 'أو ملف الفونت (WOFF2، WOFF، TTF، OTF)') + '</span><input id="kfile" type="file" accept=".woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf"></label>';
    if (kind === 'copy') h += '<label class="fld"><span>' + L('What it is', 'ده إيه') + '</span><input id="kname" maxlength="40" placeholder="' + L('Tagline', 'الشعار') + '"></label><label class="fld"><span>' + L('The words', 'الكلام') + '</span><textarea id="kbody" maxlength="2000"></textarea></label>';
    if (kind === 'link') h += '<label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="kname" maxlength="40" placeholder="' + L('Website', 'الموقع') + '"></label><label class="fld"><span>' + L('Link', 'اللينك') + '</span><input id="kurl" dir="ltr" inputmode="url" placeholder="https://"></label>';
    h += '<p class="kmsg" id="kmsg">' + esc(KIT.msg || '') + '</p><div class="acts"><button type="button" class="btn" data-ksave="' + kind + '">' + T('save') + '</button><button type="button" class="btn ghost" data-kcancel="1">' + T('cancel') + '</button></div></div>';
    return h;
  }
  function kitHtml(cid, opts) {
    opts = opts || {};
    var ed = !!opts.editable && isMgr();
    var c = D.clients.filter(function (x) { return x.id === cid; })[0]; if (!c) return '';
    var lg = kitLogoUrl(cid), logo = kitRows(cid, 'logo')[0];
    var pal = kitRows(cid, 'palette'), fonts = kitRows(cid, 'font'), copy = kitRows(cid, 'copy'), links = kitRows(cid, 'link'), notes = kitRows(cid, 'note'), pages = socialsOf(cid);
    var open = KIT.open[cid] !== false;
    var sec = function (title, addKind, body) {
      return '<div class="ksec"><div class="ksh"><h4>' + title + '</h4>' + (addKind && ed ? '<button type="button" class="kadd" data-kadd="' + addKind + '" aria-label="' + L('Add', 'ضيف') + '">+</button>' : '') + '</div>' + body + '</div>';
    };
    var h = '<section class="kit" data-kit="' + cid + '">' +
      '<button type="button" class="kh" data-kittog="' + cid + '"><span class="klogo">' + (lg ? '<img src="' + esc(lg) + '" alt="" referrerpolicy="no-referrer">' : '<i>' + esc(kitInitial(cid)) + '</i>') + '</span><span class="kt"><b>' + L('Client identity', 'هوية العميل') + '</b><small>' + esc(kitSummary(cid)) + '</small></span><span class="kx" aria-hidden="true">' + (open ? '−' : '+') + '</span></button>' +
      '<div class="kb"' + (open ? '' : ' hidden') + '>';
    h += sec(L('Logo', 'اللوجو'), 'logo', lg
      ? '<div class="kplate"><img src="' + esc(lg) + '" alt="' + esc(c.name) + '" referrerpolicy="no-referrer">' + (ed && logo ? '<span class="kdel" data-kdel="' + logo.id + '">×</span>' : '') + '</div>'
      : '<p class="knone">' + L('No logo yet.', 'مفيش لوجو لسه.') + '</p>');
    h += sec(L('Colours', 'الألوان'), 'palette', pal.length ? '<div class="ksw">' + pal.map(function (r) {
      var hex = String(r.body || '').trim();
      return '<button type="button" class="kswi" data-kcopy="' + esc(hex) + '" style="background:' + esc(hex) + ';color:' + kitInk(hex) + '"><b>' + esc(r.title || '') + '</b><i dir="ltr">' + esc(hex) + '</i>' + (ed ? '<span class="kdel" data-kdel="' + r.id + '">×</span>' : '') + '</button>';
    }).join('') + '</div>' : '<p class="knone">' + L('No colours yet.', 'مفيش ألوان لسه.') + '</p>');
    h += sec(L('Fonts', 'الفونتات'), 'font', fonts.length ? '<div class="kfl">' + fonts.map(function (r) {
      var fam = String(r.title || '').trim() || 'Font';
      var st = "font-family:'" + fam.replace(/['"\\]/g, '') + "',Cairo,sans-serif";
      var lk = r.url ? '<a class="kflk" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + esc(kitHost(r.url)) + ' ↗</a>' : (r.path ? '<span class="kflk">' + L('file', 'ملف') + '</span>' : '');
      return '<div class="kfrow"><div class="kfname"><b style="' + st + '">Aa</b><span>' + esc(fam) + '</span></div><div class="kfsample" style="' + st + '">' + esc(L('The quick brown fox', 'أبجد هوز حطي كلمن')) + '</div>' + lk + (ed ? '<span class="kdel" data-kdel="' + r.id + '">×</span>' : '') + '</div>';
    }).join('') + '</div>' : '<p class="knone">' + L('No fonts yet.', 'مفيش فونتات لسه.') + '</p>');
    h += sec(L('Text we use for them', 'النصوص بتاعتهم'), 'copy', copy.length ? copy.map(function (r) {
      return '<div class="kcp"><b>' + esc(r.title || L('Text', 'نص')) + '</b><p>' + esc(r.body || '') + '</p><button type="button" class="kmini" data-kcopy="' + esc(String(r.body || '')) + '">' + L('Copy', 'انسخ') + '</button>' + (ed ? '<span class="kdel" data-kdel="' + r.id + '">×</span>' : '') + '</div>';
    }).join('') : '<p class="knone">' + L('No text yet.', 'مفيش نصوص لسه.') + '</p>');
    var lks = pages.map(function (m) { return { id: m.id, url: m.url, title: m.title, social: 1 }; }).concat(links.map(function (r) { return { id: r.id, url: r.url, title: r.title, social: 0 }; }));
    h += sec(L('Their pages', 'صفحاتهم'), 'link', lks.length ? '<div class="klinks">' + lks.map(function (r) {
      var k = String(r.title || '').toLowerCase();
      return '<a class="klk" href="' + esc(r.url) + '" target="_blank" rel="noopener noreferrer">' + (PLAT[k] ? platIcon(k) : '') + '<span>' + esc(r.title || kitHost(r.url)) + '</span><i dir="ltr">' + esc(kitHost(r.url)) + '</i>' + (!r.social && ed ? '<span class="kdel in" data-kdel="' + r.id + '">×</span>' : '') + '</a>';
    }).join('') + '</div>' : '<p class="knone">' + L('No links yet.', 'مفيش روابط لسه.') + '</p>');
    h += sec(L('Notes from the team', 'ملاحظات الفريق'), '', (notes.length ? '<div class="knotes">' + notes.map(function (r) {
      return '<div class="knote"><p>' + esc(r.body || '') + '</p><small>' + esc(nameOf(r.created_by)) + ' · ' + I18N.ago(r.created_at) + (ed || r.created_by === me.id ? ' <span class="kdel in" data-kdel="' + r.id + '">×</span>' : '') + '</small></div>';
    }).join('') + '</div>' : '') +
      '<div class="kaddrow"><input id="knote" maxlength="600" placeholder="' + L('Anything else the team should know', 'أي حاجة تانية الفريق يعرفها') + '"><button type="button" class="btn" data-knote="1">' + T('save') + '</button></div>');
    if (ed && KIT.add && KIT.add.cid === cid) h += kitAddForm(KIT.add.kind);
    var sp = kitSpace();
    h += '<p class="kfoot">' + L('The 1 GB is for client identity only: logos, colours, fonts and copy. Photos, videos and everything else stay as links.', 'الجيجا دي لهوية العملاء بس: لوجوهات وألوان وفونتات ونصوص. الصور والفيديوهات وأي حاجة تانية بتفضل روابط.') + (sp ? ' <b dir="ltr">' + fmtB(sp.left) + '</b> ' + L('free', 'فاضي') : '') + '</p>';
    h += '</div></section>';
    return h;
  }
  function kitMount(cid, opts) {
    var host = $('#kitwrap'); if (!host) return;
    KIT.cid = cid; KIT.opts = opts || {};
    if (!cid) { host.hidden = true; host.innerHTML = ''; return; }
    host.hidden = false;
    host.innerHTML = kitHtml(cid, KIT.opts);
    bindKit(cid, KIT.opts);
    kitFonts(cid);
    if (!USAGE && !KIT.uAsk) { KIT.uAsk = 1; Store.usage().then(function (u) { USAGE = u; USAGE.t = Date.now(); if (KIT.cid) kitMount(KIT.cid, KIT.opts); }).catch(function () {}); }
  }
  function bindKit(cid, opts) {
    var host = $('#kitwrap'); if (!host) return;
    host.onclick = function (e) {
      var del = e.target.closest('[data-kdel]'), add = e.target.closest('[data-kadd]'), tog = e.target.closest('[data-kittog]'),
        cp = e.target.closest('[data-kcopy]'), sv = e.target.closest('[data-ksave]'), cn = e.target.closest('[data-kcancel]'), nt = e.target.closest('[data-knote]');
      if (del) { e.preventDefault(); e.stopPropagation(); return kitDel(cid, del.dataset.kdel, opts); }
      if (add) { e.preventDefault(); KIT.add = { cid: cid, kind: add.dataset.kadd }; KIT.msg = ''; return kitMount(cid, opts); }
      if (tog) { e.preventDefault(); KIT.open[cid] = KIT.open[cid] === false; return kitMount(cid, opts); }
      if (cp) { e.preventDefault(); return kitCopy(cp.dataset.kcopy); }
      if (sv) { e.preventDefault(); return kitSave(cid, sv.dataset.ksave); }
      if (cn) { e.preventDefault(); KIT.add = null; KIT.msg = ''; return kitMount(cid, opts); }
      if (nt) { e.preventDefault(); return kitNote(cid); }
    };
    var hex = $('#khex'), col = $('#kcolor');
    if (hex && col) {
      col.oninput = function () { hex.value = String(col.value).toUpperCase(); };
      hex.oninput = function () { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) col.value = hex.value.trim(); };
    }
    var kn = $('#knote');
    if (kn) kn.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); kitNote(cid); } };
  }
  function kitCopy(txt) {
    var t = String(txt || ''); if (!t) return;
    var done = function () { toast(L('Copied', 'اتنسخ')); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { fallback(); });
    else fallback();
    function fallback() { var a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); done(); } catch (e) {} a.remove(); }
  }
  function kitNote(cid) {
    var el = $('#knote'), v = el ? String(el.value || '').trim() : '';
    if (!v) { if (el) el.focus(); return; }
    act(function () { return Store.insert('client_identity', { client_id: cid, kind: 'note', body: v.slice(0, 600), title: '' }); }, 'saved').then(function (ok) { if (ok) { KIT.msg = ''; kitMount(cid, KIT.opts); } });
  }
  function kitDel(cid, id, opts) {
    var r = (D.client_identity || []).filter(function (x) { return x.id === id; })[0]; if (!r) return;
    act(async function () {
      await delOk();
      if (r.path) { try { await Store.files.remove(r.path); } catch (e) {} }
      await Store.remove('client_identity', id);
    }, 'saved').then(function (ok) { if (ok) { if (USAGE) USAGE.t = 0; } kitMount(cid, opts || KIT.opts); });
  }
  async function kitSave(cid, kind) {
    if (!KIT_LIVE) { KIT.msg = L('This needs the round21 SQL step first.', 'ده محتاج خطوة الـSQL رقم 21 الأول.'); return kitMount(cid, KIT.opts); }
    var g = function (id) { var el = $('#' + id); return el ? String(el.value || '').trim() : ''; };
    var row = { client_id: cid, kind: kind, sort: kitRows(cid).length, title: '' }, file = null, path = null;
    var u = g('kurl');
    if (kind === 'logo' || kind === 'font') {
      var fi = $('#kfile'); file = fi && fi.files ? fi.files[0] : null;
      if (u && !goodUrl(u)) { KIT.msg = T('a.badurl'); return kitMount(cid, KIT.opts); }
      if (!file && !u) { KIT.msg = L('Pick a file or paste a link.', 'اختار ملف أو حط رابط.'); return kitMount(cid, KIT.opts); }
      if (u) row.url = u;
      row.title = g('kname') || (kind === 'logo' ? L('Logo', 'اللوجو') : '');
      if (kind === 'font' && !row.title) row.title = u ? kitHost(u) : '';
      if (file) {
        if (!KITMIME.test(file.type || '')) { KIT.msg = L('Only images (PNG, JPG, WebP, SVG) and font files (WOFF2, WOFF, TTF, OTF).', 'صور (PNG، JPG، WebP، SVG) وملفات فونت (WOFF2، WOFF، TTF، OTF) بس.'); return kitMount(cid, KIT.opts); }
        if (file.size > KITMAX) { KIT.msg = L('This file is over 8 MB.', 'الملف أكبر من 8 ميجا.'); return kitMount(cid, KIT.opts); }
        var sp = kitSpace();
        if (sp && sp.left < file.size) { KIT.msg = L('Not enough space: ' + fmtB(sp.left) + ' left of ' + fmtB(sp.limit) + '. Delete an old identity file first.', 'المساحة مش كفاية: فاضل ' + fmtB(sp.left) + ' من ' + fmtB(sp.limit) + '. امسح ملف هوية قديم الأول.'); return kitMount(cid, KIT.opts); }
        var ext = (file.name.match(/\.([A-Za-z0-9]{1,5})$/) || [, (String(file.type).split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '')])[1].toLowerCase();
        path = cid + '/' + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '' + Math.random().toString(16).slice(2)) + '.' + ext;
        row.path = path; row.mime = file.type; row.bytes = file.size;
      }
    } else if (kind === 'palette') {
      var hx = g('khex').toLowerCase(); if (hx.charAt(0) !== '#') hx = '#' + hx;
      if (!/^#[0-9a-f]{6}$/.test(hx)) { KIT.msg = L('Pick a colour first.', 'اختار لون الأول.'); return kitMount(cid, KIT.opts); }
      row.title = g('kname') || L('Colour', 'لون'); row.body = hx;
    } else if (kind === 'copy') {
      var bd = g('kbody'); if (!bd) { KIT.msg = L('Write the words first.', 'اكتب الكلام الأول.'); return kitMount(cid, KIT.opts); }
      row.title = g('kname') || L('Text', 'نص'); row.body = bd;
    } else if (kind === 'link') {
      if (!u || !goodUrl(u)) { KIT.msg = T('a.badurl'); return kitMount(cid, KIT.opts); }
      row.url = u; row.title = g('kname') || kitHost(u);
    }
    var oldLogo = kind === 'logo' ? kitRows(cid, 'logo')[0] : null;
    var ok = await act(async function () {
      if (file) await Store.files.upload(path, file);
      try { await Store.insert('client_identity', row); } catch (e) { if (file) { try { await Store.files.remove(path); } catch (e2) {} } throw e; }
      if (oldLogo) { if (oldLogo.path) { try { await Store.files.remove(oldLogo.path); } catch (e3) {} } await Store.remove('client_identity', oldLogo.id); }
    }, 'saved');
    if (ok) { KIT.add = null; KIT.msg = ''; if (USAGE) USAGE.t = 0; }
    else KIT.msg = L('Could not save. Check the connection and try again.', 'محصلش حفظ. اتأكد من الإنترنت وجرّب تاني.');
    kitMount(cid, KIT.opts);
  }

  /* ---------- chat: one private thread per employee, shared with the admins ---------- */
  var chatView = null;
  function chatBadge() { return isAdm() ? profiles.filter(function (p) { return p.role !== 'admin'; }).reduce(function (a, p) { return a + chatUnread(p.id); }, 0) : chatUnread(me.id); }
  /* v114: fixed chat bubble on the main screen */
  function searchFab() { var b = $('#searchfab'); if (b) b.hidden = !(inPanel && ORDER[cur] !== 'chat'); }
  function chatFab() { var b = $('#chatfab'); if (!b) return; var on = inPanel && ORDER[cur] !== 'chat'; b.hidden = !on; var n = on ? chatBadge() : 0, e = $('#chatfabn'); e.hidden = !n; e.textContent = n > 9 ? '9+' : n; }
  function seenMap() { try { return JSON.parse(localStorage.getItem('crm.chatseen.' + me.id) || '{}'); } catch (e) { return {}; } }
  function threadMsgs(uid) { return (D.chat_messages || []).filter(function (m) { return m.thread_user === uid; }).sort(function (a, b) { return a.created_at.localeCompare(b.created_at); }); }
  function chatUnread(uid) { var seen = seenMap()[uid] || ''; return threadMsgs(uid).filter(function (x) { return x.sender !== me.id && x.created_at > seen; }).length; }
  function chatOwner() { return isAdm() ? chatView : me.id; }
  function bubbles(uid) {
    var ms = threadMsgs(uid);
    if (!ms.length) return '<div class="chempty">' + (isAdm() ? L('No messages yet. Write first if you like.', 'مفيش رسائل لسه. ابدأ إنت لو حابب.') : L('Write to the admins here. Only you and the admins can see this chat.', 'اكتب للأدمنز هنا. إنت والأدمنز بس اللي بيشوفوا الشات ده.')) + '</div>';
    return ms.map(function (m) { var mine = m.sender === me.id; return '<div class="cb ' + (mine ? 'me' : 'th') + '"><small>' + (mine ? '' : esc(nameOf(m.sender)) + ' · ') + I18N.ago(m.created_at) + '</small><p>' + esc(m.body) + '</p></div>'; }).join('');
  }
  function threadHtml(uid) { return '<div id="chmsgs" class="chmsgs">' + bubbles(uid) + '</div><div class="row chrow"><input id="chin" maxlength="2000" autocomplete="off" placeholder="' + L('Write a message', 'اكتب رسالة') + '"><button class="btn" data-act="chsend">' + T('send') + '</button></div>'; }
  function chatPaint(first) {
    var el = $('#chmsgs'), uid = chatOwner(); if (!el || !uid) return;
    var near = first || el.scrollHeight - el.scrollTop - el.clientHeight < 90, was = el.scrollTop;
    el.innerHTML = bubbles(uid); el.scrollTop = near ? el.scrollHeight : was;
    var ms = threadMsgs(uid), last = ms.length ? ms[ms.length - 1].created_at : '';
    if (last) { var sm = seenMap(); if (sm[uid] !== last) { sm[uid] = last; try { localStorage.setItem('crm.chatseen.' + me.id, JSON.stringify(sm)); } catch (e) {} } }
    D.notifications.forEach(function (n) { if (n.kind === 'chat' && !n.read && n.user_id === me.id && (!isAdm() || n.actor === uid)) { n.read = true; Store.update('notifications', n.id, { read: true }).catch(function () {}); } });
    bell();
  }
  function chatSend() {
    var inp = $('#chin'), uid = chatOwner(); if (!inp || !uid) return; var b = inp.value.trim(); if (!b) return; inp.value = '';
    var go = isAdm() ? [uid] : admins();
    Store.insert('chat_messages', { thread_user: uid, sender: me.id, body: b.slice(0, 2000) }).then(function () { return notify(go, 'chat', 'chat', b.slice(0, 90)); }).then(function () { return load(); }).then(function () { chatPaint(true); })
      .catch(function () { inp.value = b; toast(navigator.onLine === false ? L('No internet. Nothing was sent.', 'مفيش إنترنت. الرسالة ما اتبعتتش.') : T('fail')); });
  }
  function chatOpen(uid) { chatView = uid; openSheet('<div class="acts" style="margin:0 0 8px"><button class="btn ghost" data-act="chlist">‹ ' + T('back') + '</button></div><h2>' + esc(nameOf(uid)) + '</h2>' + threadHtml(uid)); setTimeout(function () { chatPaint(true); }, 0); }
  V.chat = function () {
    var h = '<div class="acts" style="margin:0 0 10px"><button class="btn ghost" data-act="chback">‹ ' + T('back') + '</button></div><h1>' + L('Chat', 'المحادثة') + '</h1>';
    if (!isAdm()) { setTimeout(function () { chatPaint(true); }, 0); return h + '<p class="sub">' + L('A private chat between you and the admins.', 'شات خاص بينك وبين الأدمنز.') + '</p>' + threadHtml(me.id); }
    var us = profiles.filter(function (p) { return p.role !== 'admin'; });
    if (!us.length) return h + EMPTY();
    us.sort(function (a, b) { var x = threadMsgs(a.id), y = threadMsgs(b.id), lx = x.length ? x[x.length - 1].created_at : '', ly = y.length ? y[y.length - 1].created_at : ''; return ly.localeCompare(lx) || (a.name || '').localeCompare(b.name || ''); });
    return h + '<p class="sub">' + L('One private chat per employee. Only you and the other admins see them.', 'شات خاص لكل موظف. إنت والأدمنز التانيين بس اللي بيشوفوه.') + '</p>' + us.map(function (p) {
      var ms = threadMsgs(p.id), l = ms[ms.length - 1], u = chatUnread(p.id);
      return '<button class="item" data-chat="' + p.id + '"><div class="t">' + esc(p.name || p.email) + (u ? ' <span class="cdot">' + u + '</span>' : '') + '</div><div class="m"><span>' + (l ? esc(l.body.slice(0, 70)) : L('No messages yet', 'مفيش رسائل لسه')) + '</span>' + (l ? '<span>' + I18N.ago(l.created_at) + '</span>' : '') + '</div></button>';
    }).join('');
  };
  V.materials = function () {
    var cs = D.clients.slice().sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); });
    var h = '<h1>' + L('Client materials', 'ملفات العملاء') + '</h1>' + meterHtml();
    setTimeout(function () { meterLoad(false); }, 0);
    if (!cs.length) return h + EMPTY();
    return h + '<p class="sub">' + (isAdm() ? L('Photos, videos and links for each client. Tap a client to open.', 'صور وفيديوهات وروابط لكل عميل. دوس على العميل.') : L('Photos, videos and links for each client. View only.', 'صور وفيديوهات وروابط لكل عميل. للعرض فقط.')) + '</p>' + cs.map(function (c) {
      var ms = matsOf(c.id), n = ms.length;
      return '<button class="item" data-mat="' + c.id + '"><div class="t">' + esc(c.name) + '</div><div class="m"><span>' + (n ? n + ' ' + L(n === 1 ? 'item' : 'items', 'ملف') : L('Nothing added yet', 'لسه مفيش ملفات')) + '</span></div></button>';
    }).join('');
  };
  async function matSheet(cid) {
    var c = D.clients.filter(function (x) { return x.id === cid; })[0]; if (!c) return;
    var ms = matsOf(cid).sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); }), adm = isAdm();
    await matSign(ms);
    var y = sheetOpen && matView === cid ? $('#sheet').scrollTop : 0;
    openSheet('<h2>' + esc(c.name) + '</h2>' + (ms.length ? '<div class="mgrid">' + ms.map(function (m) { return matCard(m, adm); }).join('') + '</div>' : '<div class="calnone">' + L('No files yet.', 'مفيش ملفات لسه.') + '</div>') + (adm ? '<button class="btn big" id="madd" style="margin-top:16px">' + L('Add material', 'ضيف ملف') + '</button>' : ''));
    matView = cid; if (y) $('#sheet').scrollTop = y;
    if ($('#madd')) $('#madd').onclick = function () { matForm(cid); };
    [].slice.call(document.querySelectorAll('#sheetin [data-mdel2]')).forEach(function (b) {
      b.onclick = function () {
        if (!b.dataset.arm) { b.dataset.arm = '1'; b.textContent = L('Delete?', 'تمسح؟'); b.classList.add('arm'); setTimeout(function () { if (b.isConnected) { b.dataset.arm = ''; b.textContent = '×'; b.classList.remove('arm'); } }, 3500); return; }
        var m = D.client_materials.filter(function (x) { return x.id === b.dataset.mdel2; })[0];
        act(async function () { await delOk(); if (m && m.path) { try { await Store.files.remove(m.path); } catch (e) {} } await Store.remove('client_materials', b.dataset.mdel2); }, 'saved').then(function () { if (USAGE) USAGE.t = 0; matSheet(cid); });
      };
    });
  }
  function matForm(cid) {
    if (!isAdm()) return;
    var cs = D.clients.slice().sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); });
    if (!cs.length) { toast(L('Add a client first.', 'ضيف عميل الأول.')); return; }
    openSheet('<h2>' + L('Add material', 'ضيف ملف') + '</h2><p class="sub">' + L('Files are for the client identity now (logo, fonts) - the 1 GB is kept for that. Photos, videos and everything else go in here as links: Drive, YouTube, any page.', 'الملفات بقت لهوية العميل (لوجو، فونتات) - الجيجا محفوظة لكده. الصور والفيديوهات وأي حاجة تانية بتتحط هنا روابط: درايف، يوتيوب، أي صفحة.') + '</p><label class="fld"><span>' + L('Client', 'العميل') + '</span><select id="mc">' + cs.map(function (c) { return '<option value="' + c.id + '"' + (c.id === cid ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>' + L('Paste a link', 'حط رابط') + '</span><input id="mu" dir="ltr" inputmode="url" placeholder="https://"></label>' +
      '<div class="two"><label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="mt" maxlength="120"></label><label class="fld" id="mkw"><span>' + L('Type', 'النوع') + '</span><select id="mk"><option value="photo">' + matKindLbl('photo') + '</option><option value="video">' + matKindLbl('video') + '</option><option value="link" selected>' + matKindLbl('link') + '</option></select></label></div>' +
      '<p class="sub" id="mmsg" style="min-height:1.2em"></p><button class="btn big" id="ok">' + T('save') + '</button>');
    matView = null;
    var touched = false; $('#mk').onchange = function () { touched = true; };
    $('#mu').oninput = function () { if (!touched) { var u = $('#mu').value.trim(); if (/^https?:\/\//i.test(u)) $('#mk').value = matGuess(u); } };
    $('#ok').onclick = async function () {
      var u = f('#mu').trim(), t = f('#mt').trim(), k = f('#mk'), c = f('#mc'), btn = $('#ok');
      if (!u) { $('#mmsg').textContent = L('Paste a link first.', 'حط رابط الأول.'); return; }
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      if (!goodUrl(u) || /\s/.test(u)) { toast(T('a.badurl')); return $('#mu').focus(); }
      var row = { client_id: c, kind: k, title: (t || matHost(u) || L('Link', 'رابط')).slice(0, 120), url: u };
      btn.disabled = true; btn.textContent = T('save');
      var ok = await act(function () { return Store.insert('client_materials', row); }, 'saved');
      if (ok) { if (ORDER[cur] !== 'materials') goto(ORDER.indexOf('materials')); matSheet(c); } else { btn.disabled = false; btn.textContent = T('save'); $('#mmsg').textContent = L('Could not save. Check the connection and try again.', 'محصلش حفظ. اتأكد من الإنترنت وجرّب تاني.'); }
    };
  }
  V.resign = function () {
    var rows = mineOrAll(D.resignations);
    var h = '<h1>' + T('resign') + '</h1><p class="sub">' + T('resign.intro') + '</p>' + scopeBar();
    h += '<button class="btn" data-new="resign" style="margin-bottom:14px">' + T('new.resign') + '</button>';
    h += rows.length ? rows.map(function (r) { return '<button class="item" data-resign="' + r.id + '"><div class="t">' + T('resign.last') + ': ' + I18N.date(r.last_day) + '</div><div class="m">' + pill(r.status, T('rs.' + r.status)) + '<span>' + esc(nameOf(r.user_id)) + '</span><span>' + I18N.ago(r.created_at) + '</span></div></button>'; }).join('') : EMPTY();
    return h;
  };
  /* ---------- global search and CSV export ---------- */
  var L = function (en, ar) { return I18N.lang === 'ar' ? ar : en; };
    function searchSheet(cat) {
    var cats = isMgr() ? ['tasks', 'clients', 'people'] : ['tasks', 'clients'];
    cat = cats.indexOf(cat) > -1 ? cat : cats[0];
    var title = { tasks: L('Tasks', 'المهام'), clients: L('Clients', 'العملاء'), people: L('Employees', 'الموظفين') };
    openSheet('<h2>' + L('Search', 'بحث') + '</h2><div class="chips" style="margin:0 0 12px">' + cats.map(function (c) { return '<button class="' + (c === cat ? 'on' : '') + '" data-scat="' + c + '">' + title[c] + '</button>'; }).join('') + '</div>' +
      '<input id="gq" type="search" placeholder="' + title[cat] + '" autocomplete="off"><div id="gres"></div>');
    var inp = $('#gq'); inp.focus();
    [].slice.call(document.querySelectorAll('#sheetin [data-scat]')).forEach(function (b) { b.onclick = function () { searchSheet(b.dataset.scat); }; });
    var none = '<p class="m" style="color:var(--mut);margin-top:14px">' + L('Nothing found.', 'مفيش نتايج.') + '</p>';
    var draw = function () {
      var q = inp.value.trim().toLowerCase();
      if (!q) { $('#gres').innerHTML = '<p class="m" style="color:var(--mut);margin-top:14px">' + L('Type to search ', 'اكتب عشان تدور في ') + title[cat] + '</p>'; return; }
      var h = '';
      if (cat === 'tasks') {
        var tk = D.tasks.filter(function (t) { return (t.title + ' ' + (t.description || '')).toLowerCase().indexOf(q) > -1; }).slice(0, 20);
        h = tk.length ? tk.map(function (t) { return '<button class="item" data-task="' + t.id + '"><div class="t">' + esc(t.title) + '</div><div class="m">' + pill(t.status, T('st.' + t.status)) + (t.due_date ? '<span>' + I18N.date(t.due_date) + '</span>' : '') + '</div></button>'; }).join('') : none;
      } else if (cat === 'clients') {
        var cl = D.clients.filter(function (c) { return (c.name + ' ' + (c.contact || '')).toLowerCase().indexOf(q) > -1; }).slice(0, 20);
        h = cl.length ? cl.map(function (c) { return '<button class="item" data-client="' + c.id + '"><div class="t">' + esc(c.name) + '</div><div class="m">' + pill(c.status, T('cs.' + c.status)) + '</div></button>'; }).join('') : none;
      } else {
        var pp = profiles.filter(function (p) { return ((p.name || '') + ' ' + (p.email || '') + ' ' + (p.job_title || '')).toLowerCase().indexOf(q) > -1; }).slice(0, 20);
        h = pp.length ? pp.map(function (p) { return '<button class="item" data-staff="' + p.id + '"><div class="t">' + esc(p.name || p.email) + '</div><div class="m">' + (p.job_title ? '<span>' + esc(p.job_title) + '</span>' : '') + pill(p.role, T('role.' + p.role)) + '</div></button>'; }).join('') : none;
      }
      $('#gres').innerHTML = h;
    };
    inp.oninput = draw; draw();
  }

  function exportCSV() {
    var q = function (v) { v = v == null ? '' : String(v); return '"' + v.replace(/"/g, '""') + '"'; };
    var sets = { tasks: ['title', 'status', 'priority', 'due_date', 'assigned_to', 'client_id'], leaves: ['user_id', 'type', 'start_date', 'end_date', 'status'], expenses: ['user_id', 'kind', 'amount', 'note', 'status'], attendance: ['user_id', 'check_in', 'check_out'] };
    var out = '';
    Object.keys(sets).forEach(function (k) { out += k + '\n' + sets[k].map(q).join(',') + '\n' + (D[k] || []).map(function (r) { return sets[k].map(function (c) { return q(r[c]); }).join(','); }).join('\n') + '\n\n'; });
    var b = new Blob(['\ufeff' + out], { type: 'text/csv;charset=utf-8' }), u = URL.createObjectURL(b), a = document.createElement('a');
    a.href = u; a.download = 'shadows-export.csv'; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(u); }, 500);
  }
  V.salary = function () {
    var mine = (D.payroll || []).filter(function (r) { return r.user_id === me.id; }).sort(function (a, b) { return b.month.localeCompare(a.month); });
    var cur = mine[0], prev = mine.slice(1);
    return '<h1>' + L('My salary', 'راتبي') + '</h1>' + (cur ? '<p class="sub">' + monthLabel(cur.month) + '</p><div class="kpi red" style="margin-bottom:12px"><b>' + money(netOf(cur)) + '</b><span>' + L('Net', 'الصافي') + '</span></div>' + payLines(cur) : '<p class="sub">' + L('No salary has been entered for you yet.', 'لسه ماتسجلش راتب ليك.') + '</p>') +
      (isAdm() ? '<button class="btn" data-act="payroll" style="margin:4px 0 14px">' + L('Payroll', 'الرواتب') + '</button>' : '') +
      (prev.length ? '<h2>' + L('Previous months', 'الشهور اللي فاتت') + '</h2>' + prev.map(function (r) { return '<div class="item" style="cursor:default"><div class="t">' + monthLabel(r.month) + ' · ' + money(netOf(r)) + '</div><div class="m"><span>' + L('Base', 'الأساسي') + ' ' + money(r.base) + '</span><span>+ ' + money(r.additions) + '</span><span>' + L('Deductions', 'خصم') + ' - ' + money(r.deductions) + '</span></div></div>'; }).join('') : '') +
      '<p class="m" style="color:var(--mut);margin-top:14px">' + L('Only you and the admins can see this.', 'انت والأدمن بس اللي بيشوفوا ده.') + '</p>';
  };
  function pwSheet() {
    var fl = function (id, lbl, ac) { return '<label class="fld"><span>' + lbl + '</span><input id="' + id + '" type="password" autocomplete="' + ac + '" dir="ltr"></label>'; };
    openSheet('<h2>' + L('Change password', 'تغيير كلمة السر') + '</h2>' + fl('pw0', L('Current password', 'كلمة السر الحالية'), 'current-password') + fl('pw1', L('New password', 'كلمة السر الجديدة'), 'new-password') + fl('pw2', L('Confirm new password', 'تأكيد كلمة السر الجديدة'), 'new-password') + '<p class="err" id="ferr"></p><button class="btn big" id="ok">' + L('Save password', 'احفظ كلمة السر') + '</button>');
    $('#ok').onclick = async function () {
      var c = f('#pw0'), n = f('#pw1'), n2 = f('#pw2'), er = $('#ferr'); er.textContent = '';
      if (!c || !n || !n2) { er.textContent = T('auth.fill'); return; }
      if (n.length < 8) { er.textContent = L('New password needs at least 8 characters.', 'كلمة السر الجديدة لازم 8 حروف على الأقل.'); return; }
      if (n !== n2) { er.textContent = L('The two new passwords do not match.', 'كلمتين السر الجديدتين مش زي بعض.'); return; }
      if (n === c) { er.textContent = L('Pick a password different from the current one.', 'اختار كلمة سر غير الحالية.'); return; }
      $('#ok').disabled = true;
      try { await Store.changePassword(c, n); closeSheet(); toast(L('Password changed.', 'كلمة السر اتغيّرت.')); }
      catch (x) { var m = String(x && x.message || x), lk = /^locked:(\d+)/.exec(m); $('#ok').disabled = false;
        er.textContent = lk ? lockMsg(lk[1]) : /^bad/.test(m) ? L('The current password is wrong.', 'كلمة السر الحالية غلط.') : /same|different/i.test(m) ? L('Pick a password different from the current one.', 'اختار كلمة سر غير الحالية.') : /weak|short|least/i.test(m) ? L('That password is too weak. Try a longer one.', 'كلمة السر ضعيفة. جرّب أطول.') : T('auth.err'); }
    };
  }
  V.me = function () {
    var h = '<h1>' + esc(me.name || me.email) + '</h1>' + (Store.inDemo() ? '<div style="margin:-2px 0 12px;font-size:12px;font-weight:800;letter-spacing:.14em;color:#e0212e">' + L('DEMO · NOTHING HERE IS SAVED', 'تجريبي · مفيش حاجة بتتحفظ') + '</div>' : '') + '<p class="sub" dir="ltr" style="text-align:start">' + esc(me.email) + ' · ' + T('role.' + me.role) + (me.team ? ' · ' + teamLabel(me.team) : '') + '</p>' +
      '<div class="acts" style="margin:0 0 14px"><button class="btn" id="mlang">' + T('lang') + '</button>' + (Store.inDemo() ? '' : '<button class="btn" id="mpw">' + L('Change password', 'تغيير كلمة السر') + '</button>') + '<button class="btn danger" id="mout">' + T('logout') + '</button></div><p class="sub">' + T('install') + '</p>';
    h += '<button class="item" data-prof="' + me.id + '">' + T('prof.open') + '</button><button class="item" data-go="salary">' + L('My salary', 'راتبي') + '</button><button class="item" data-act="gsearch">' + L('Search', 'بحث') + '</button>' + (isAdm() ? '<button class="item" data-act="payroll">' + L('Payroll', 'الرواتب') + '</button>' : '');
    if (isMgr()) {
      h += '<div class="acts" style="margin:0 0 6px"><button class="btn" data-act="report">' + T('report') + '</button><button class="btn" data-act="log">' + T('log') + '</button><button class="btn" data-act="csv">' + L('Export CSV', 'تصدير CSV') + '</button></div>';
      if (me.role === 'admin') h += '<button class="item" data-act="teams">' + L('Teams', 'الفرق') + '</button>';
      h += '<h2>' + T('team.h') + '</h2>' + profiles.map(function (p) {
        var sel = pill(p.role, T('role.' + p.role));
        return '<button class="item row" data-prof="' + p.id + '"><div><div class="t">' + esc(p.name || p.email) + '</div><small dir="ltr" style="color:var(--ash)">' + esc(p.email) + '</small>' + (teamKnown(p.team) ? '<small style="color:var(--ash);display:block">' + esc(teamLabel(p.team)) + '</small>' : '') + '</div>' + sel + '</button>'; }).join('');
    }
    return h;
  };

  /* ---------- points: the rules, the floor, and where each person stands ---------- */
  var ptsMonth = ymd(new Date()).slice(0, 7);
  var PTS = { month: null, at: 0, me: null, board: [], ledger: [], summary: [], rules: [], entries: [], settings: null, busy: false, err: '' };
  var PTS_COLS = false;   /* the round20 task columns (value + duration) are in the database */
  var PTS_EV = ['att_on_time', 'att_late', 'att_late_grace', 'att_absent', 'suggestion'];
  function ptsEvName(ev) {
    return {
      att_on_time: L('On-time attendance', 'حضور في الميعاد'),
      att_late: L('Late, inside the grace', 'تأخير في حدود السماح'),
      att_late_grace: L('Late, past the grace', 'تأخير بعد السماح'),
      att_absent: L('Absence', 'غياب'),
      task_on_time: L('Task delivered on time', 'Task اتسلّم في الميعاد'),
      task_late: L('Task late, inside the grace', 'Task اتأخر في حدود السماح'),
      task_late_grace: L('Task late, past the grace', 'Task اتأخر بعد السماح'),
      suggestion: L('Suggestion accepted', 'اقتراح مفيد اتقبل'),
      manual: L('Manual adjustment', 'تعديل يدوي')
    }[ev] || ev;
  }
  function ptsTeam() { return profiles.filter(function (p) { return p.role !== 'admin' && !p.disabled_at; }); }
  function ptsName(id) { var p = profiles.filter(function (x) { return x.id === id; })[0]; return p ? (p.name || p.email) : '?'; }
  function ptsSigned(n) { n = Number(n || 0); return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n); }
  function ptsDay(ts) {
    if (!ts) return '';
    try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit' }).format(new Date(ts)); }
    catch (e) { return String(ts).slice(5, 10).split('-').reverse().join('/'); }
  }
  function ptsRuleValue(ev, dflt) {
    var rows = (PTS.rules || []).filter(function (r) { return r.event === ev && r.active; });
    if (!rows.length) return dflt;
    return rows.reduce(function (s, r) { return s + Number(r.points || 0); }, 0);
  }
  function ptsMonthNav() {
    var next = monthShift(ptsMonth, 1) > ymd(new Date()).slice(0, 7);
    return '<div class="acts" style="margin:0 0 14px"><button class="btn" data-act="ptsmonth" data-m="' + monthShift(ptsMonth, -1) + '">‹</button><button class="btn ghost" style="flex:3;cursor:default">' + monthLabel(ptsMonth) + '</button><button class="btn" data-act="ptsmonth" data-m="' + monthShift(ptsMonth, 1) + '"' + (next ? ' disabled' : '') + '>›</button></div>';
  }
  function ptsReload() {
    var m = ptsMonth;
    var jobs = [Store.points.me(m), Store.points.board(m), Store.points.ledger(me.id, m)];
    if (isAdm()) jobs = jobs.concat([Store.points.summary(m), Store.list('point_rules'), Store.list('point_entries'), Store.points.settings()]);
    return Promise.all(jobs).then(function (r) {
      PTS.me = r[0]; PTS.board = r[1] || []; PTS.ledger = r[2] || [];
      if (isAdm()) { PTS.summary = r[3] || []; PTS.rules = r[4] || []; PTS.entries = r[5] || []; PTS.settings = r[6] || null; }
      PTS.month = m; PTS.at = Date.now(); PTS.err = '';
      if (inPanel && ORDER[cur] === 'points') render(0);
      return true;
    });
  }
  function ptsFetch(force) {
    if (!me) return;
    if (!force && (PTS.month === ptsMonth || PTS.err)) return;
    if (PTS.busy) return;
    PTS.busy = true;
    ptsReload().catch(function (e) {
      PTS.err = String((e && e.message) || e);
      if (inPanel && ORDER[cur] === 'points') render(0);
    }).then(function () { PTS.busy = false; });
  }
  async function ptsAct(fn, okMsg) {
    try { await fn(); PTS.month = null; PTS.at = 0; await load(); await ptsReload(); if (okMsg) toast(T(okMsg)); return true; }
    catch (e) { toast(failMsg(e)); return false; }
  }
  function ptsLedgerHtml(rows, ownerId) {
    rows = rows || [];
    if (!rows.length) return '<p class="sub">' + L('Nothing recorded this month.', 'مفيش حاجة متسجلة الشهر ده.') + '</p>';
    return '<div class="plist">' + rows.map(function (r) {
      var who = (r.actor && r.actor !== ownerId) ? esc(ptsName(r.actor)) : '';
      var note = r.note ? esc(r.note) : '';
      var sub = [note, who].filter(function (x) { return x; }).join(' · ');
      return '<div class="prow"><span class="pdt">' + ptsDay(r.ts) + '</span><span class="pnm">' + esc(ptsEvName(r.ev)) + (sub ? '<small>' + sub + '</small>' : '') + '</span><b class="ppts' + (Number(r.pts) < 0 ? ' neg' : '') + '">' + ptsSigned(r.pts) + '</b></div>';
    }).join('') + '</div>';
  }
  function ptsBoardHtml(bd) {
    if (!bd || !bd.length) return '<p class="sub">' + L('Nobody on the board yet.', 'لسه مفيش حد على اللوحة.') + '</p>';
    return '<div class="plist">' + bd.map(function (r) {
      var on = r.user_id === me.id;
      return '<div class="prow' + (on ? ' me' : '') + '"><span class="prk' + (r.rk <= 3 ? ' top' : '') + '">' + r.rk + '</span><span class="pnm">' + esc(ptsName(r.user_id)) + (on ? ' <i>' + L('you', 'انت') + '</i>' : '') + '</span><b class="ppts' + (Number(r.pts) < 0 ? ' neg' : '') + '">' + ptsSigned(r.pts) + '</b></div>';
    }).join('') + '</div>';
  }
  V.points = function () {
    ptsFetch(false);
    var h = '<h1>' + L('Points', 'النقاط') + '</h1><p class="sub">' + L('Every point comes from a rule the admins set. Attendance and tasks are judged against the grace period.', 'كل نقطة جاية من قاعدة الإدارة حاططها. الحضور والتاسكات بتتحاسب على السماح.') + '</p>' + ptsMonthNav();
    if (PTS.err) {
      var need = /could not find|does not exist|schema cache|404/i.test(PTS.err);
      return h + '<div class="card"><b>' + (need ? L('The database needs one step first', 'قاعدة البيانات محتاجة خطوة الأول') : L('Could not load the points', 'معرفتش أجيب النقاط')) + '</b><p class="m" style="color:var(--ash);margin:8px 0 0">' + (need ? L('This page needs the round20 SQL run once in Supabase. Until then it stays empty.', 'الصفحة دي محتاجة round20.sql يتشغل مرة واحدة في سوبابيز. لحد ساعتها هتفضل فاضية.') : esc(PTS.err)) + '</p><button class="btn" data-act="ptsretry" style="margin-top:12px">' + L('Try again', 'جرّب تاني') + '</button></div>';
    }
    var my = PTS.me;
    if (!my) return h + '<p class="sub">' + L('Loading…', 'بيحمّل…') + '</p>';
    var bd = PTS.board || [];

    if (isAdm()) {
      var top = bd.length ? bd[0] : null;
      h += '<div class="kpi red" style="margin:0 0 12px"><b class="pnum">' + (top ? ptsSigned(top.pts) : '-') + '</b><span>' + (top ? esc(ptsName(top.user_id)) + ' · ' + L('top of the month', 'أعلى نقاط الشهر') : L('nothing yet this month', 'لسه مفيش حاجة الشهر ده')) + '</span></div>';

      var sum = PTS.summary || [];
      var first = sum[0] || null;
      h += '<h2>' + L('Everyone, earned and deducted', 'كل واحد: كسب وخصم') + '</h2>';
      h += '<p class="m" style="color:var(--mut);margin:-6px 0 10px">' + (first ? L('Last ' + first.months + ' months (' + first.first_month + ' → ' + first.last_month + ') · the floor is ' + first.threshold + ' points', 'آخر ' + first.months + ' شهور (' + first.first_month + ' → ' + first.last_month + ') · الحد الأدنى ' + first.threshold + ' نقطة') : '') + '</p>';
      h += sum.length ? '<div class="plist">' + sum.map(function (r) {
        var on = r.user_id === me.id;
        return '<button class="prow p3' + (on ? ' me' : '') + '" data-ptuser="' + r.user_id + '"><span class="pnm">' + esc(ptsName(r.user_id)) + '<small>' + L('earned ', 'كسب ') + '+' + r.p_earned + ' · ' + L('deducted ', 'خصم ') + '-' + r.p_deducted + '</small></span><b class="ppts' + (r.p_net < 0 ? ' neg' : '') + '">' + ptsSigned(r.p_net) + '</b>' + (r.under_line ? pill('urgent', L('under the floor', 'تحت الحد')) : pill('done', L('above it', 'فوق الحد'))) + '</button>';
      }).join('') + '</div>' : '<p class="sub">' + L('Nobody on the team yet.', 'لسه مفيش حد في الفريق.') + '</p>';
      h += '<p class="m" style="color:var(--mut);margin:10px 0 0">' + L('Tap a person for the month, point by point.', 'دوس على أي حد تشوف شهره نقطة نقطة.') + '</p>';

      h += '<h2>' + L('Team ranking · ' + monthLabel(ptsMonth), 'ترتيب الفريق · ' + monthLabel(ptsMonth)) + '</h2>';
      h += '<p class="m" style="color:var(--mut);margin:-6px 0 10px">' + L('The table above is the whole review period; this is this month on its own.', 'الجدول اللي فوق على مدة المراجعة كلها، وده الشهر ده لوحده.') + '</p>' + ptsBoardHtml(bd);
      h += '<p class="m" style="color:var(--mut);margin:10px 0 0">' + L('The ranking is for everyone. Nobody sees anyone else\'s detail.', 'الترتيب بيشوفه الكل. تفاصيل نقاط حد تاني محدش بيشوفها.') + '</p>';

      h += '<h2>' + L('Admin', 'الإدارة') + '</h2><div class="acts" style="margin:0 0 12px"><button class="btn" data-act="ptsrules">' + L('Rules and floor', 'القواعد والحد') + '</button><button class="btn" data-act="ptsmanual">' + L('Add or take points', 'زوّد أو اخصم') + '</button></div>';
      return h;
    }

    h += '<div class="kpi red" style="margin:0 0 10px"><b class="pnum">' + ptsSigned(my.pts) + '</b><span>' + L('my points · ', 'نقاطي · ') + monthLabel(ptsMonth) + '</span></div>';
    h += '<div class="two3"><div class="kpi"><b>' + (my.rk ? my.rk : '-') + '</b><span>' + (my.rk ? L('of ' + my.total + ' in the team', 'من ' + my.total + ' في الفريق') : L('no place', 'من غير ترتيب')) + '</span></div>' +
      '<div class="kpi"><b class="pnum">+' + my.earned + '</b><span>' + L('earned this month', 'كسبت الشهر ده') + '</span></div>' +
      '<div class="kpi"><b class="pnum">-' + my.deducted + '</b><span>' + L('deducted this month', 'اتخصم الشهر ده') + '</span></div></div>';
    h += '<div class="kpi' + (my.under_line ? ' red' : '') + '" style="margin:0 0 6px"><b class="pnum">' + ptsSigned(my.p_net) + '</b><span>' + L('last ' + my.months + ' months (' + my.first_month + ' → ' + my.last_month + ')', 'آخر ' + my.months + ' شهور (' + my.first_month + ' → ' + my.last_month + ')') + '</span></div>';
    h += '<p class="m" style="color:var(--mut);margin:0 0 16px">' + (my.under_line
      ? L('You are under the floor of ' + my.threshold + ' points. The admins see it too.', 'انت تحت الحد الأدنى (' + my.threshold + ' نقطة). الإدارة شايفاها.')
      : L('You are above the floor of ' + my.threshold + ' points.', 'انت فوق الحد الأدنى (' + my.threshold + ' نقطة).')) + '</p>';

    h += '<h2>' + L('Team ranking · ' + monthLabel(ptsMonth), 'ترتيب الفريق · ' + monthLabel(ptsMonth)) + '</h2>';
    h += '<p class="m" style="color:var(--mut);margin:-6px 0 10px">' + L('This month on its own; the card above is the whole review period.', 'ده الشهر ده لوحده، والكارت اللي فوق على مدة المراجعة كلها.') + '</p>' + ptsBoardHtml(bd);
    h += '<h2>' + L('Where my points came from', 'نقاطي جت من إيه') + '</h2>' + ptsLedgerHtml(PTS.ledger || [], me.id);
    return h;
  };
  function ptsPersonSheet(id) {
    if (!isAdm()) return;
    var r = (PTS.summary || []).filter(function (x) { return x.user_id === id; })[0];
    if (!r) return;
    var head = '<h2>' + esc(ptsName(id)) + '</h2>' +
      '<div class="two3" style="margin:6px 0 4px"><div class="kpi"><b class="pnum">+' + r.p_earned + '</b><span>' + L('earned', 'كسب') + '</span></div>' +
      '<div class="kpi"><b class="pnum">-' + r.p_deducted + '</b><span>' + L('deducted', 'خصم') + '</span></div>' +
      '<div class="kpi' + (r.p_net < 0 ? ' red' : '') + '"><b class="pnum">' + ptsSigned(r.p_net) + '</b><span>' + L('net', 'الصافي') + '</span></div></div>' +
      '<p class="sub">' + L('Over ' + r.months + ' months (' + r.first_month + ' → ' + r.last_month + '). The floor is ' + r.threshold + ' points.', 'على ' + r.months + ' شهور (' + r.first_month + ' → ' + r.last_month + '). الحد الأدنى ' + r.threshold + ' نقطة.') + '</p>';
    openSheet(head + '<p class="sub">' + L('Loading…', 'بيحمّل…') + '</p>');
    Store.points.ledger(id, ptsMonth).then(function (rows) {
      openSheet(head + '<h2>' + monthLabel(ptsMonth) + '</h2>' + ptsLedgerHtml(rows, id));
    }).catch(function (e) { openSheet(head + '<p class="sub">' + esc(String((e && e.message) || e)) + '</p>'); });
  }
  function ptsRulesSheet() {
    if (!isAdm()) return;
    var st = PTS.settings || { att_grace_minutes: 15, task_grace_hours: 24, threshold: 1000, review_months: 2 };
    var rules = (PTS.rules || []).slice().sort(function (a, b) { return PTS_EV.indexOf(a.event) - PTS_EV.indexOf(b.event); });
    openSheet('<h2>' + L('Rules and floor', 'القواعد والحد') + '</h2>' +
      '<p class="sub">' + L('The grace periods decide when "late" becomes a deduction. The floor is the number you review people against.', 'السماح هو اللي بيحدد امتى التأخير يبقى خصم. والحد هو الرقم اللي بتراجع بيه على الناس.') + '</p>' +
      '<div class="two"><label class="fld"><span>' + L('Attendance grace (minutes)', 'سماح الحضور (دقايق)') + '</span><input id="psga" type="number" inputmode="numeric" dir="ltr" min="0" max="240" value="' + Number(st.att_grace_minutes) + '"></label>' +
      '<label class="fld"><span>' + L('Task grace (hours)', 'سماح الـ Task (ساعات)') + '</span><input id="psgt" type="number" inputmode="numeric" dir="ltr" min="0" max="720" value="' + Number(st.task_grace_hours) + '"></label></div>' +
      '<div class="two"><label class="fld"><span>' + L('Floor (points)', 'الحد الأدنى (نقطة)') + '</span><input id="psth" type="number" inputmode="numeric" dir="ltr" min="0" max="100000" value="' + Number(st.threshold) + '"></label>' +
      '<label class="fld"><span>' + L('Review period (months)', 'مدة المراجعة (شهور)') + '</span><input id="psrm" type="number" inputmode="numeric" dir="ltr" min="1" max="12" value="' + Number(st.review_months) + '"></label></div>' +
      '<p class="err" id="ferr"></p><button class="btn" id="pssave" style="display:block;width:100%;margin-bottom:20px">' + L('Save the settings', 'احفظ الإعدادات') + '</button>' +
      '<h2>' + L('The rules', 'القواعد') + '</h2><p class="sub">' + L('Every active rule counts once each time its event happens. Two rules on the same event add up.', 'كل قاعدة مفعّلة بتتحسب مرة كل ما الحدث يحصل. قاعدتين على نفس الحدث بيتجمعوا.') + '</p>' +
      '<p class="sub" style="margin:-6px 0 12px">' + L('A task is worth the value written on the task itself: the full value on time, nothing inside the grace, the value taken back past it.', 'الـ Task بياخد القيمة المكتوبة عليه: القيمة كاملة في الميعاد، صفر في حدود السماح، والقيمة بتتخصم بعد السماح.') + '</p>' +
      (rules.length ? rules.map(function (r) {
        var p = Number(r.points || 0);
        return '<div class="card"><div class="row"><b>' + esc(r.name) + '</b><span class="pill pnum ' + (p < 0 ? 'urgent' : p > 0 ? 'done' : '') + '">' + ptsSigned(p) + '</span></div>' +
          ((r.name === ptsEvName(r.event) && r.active) ? '' : '<small style="color:var(--ash)">' + esc(ptsEvName(r.event)) + (r.active ? '' : ' · ' + L('off', 'متوقفة')) + '</small>') +
          '<div class="acts" style="margin-top:10px"><button class="btn" data-ptrule="' + r.id + '">' + T('edit') + '</button><button class="btn ghost" data-ptruledel="' + r.id + '">' + T('delete') + '</button></div></div>';
      }).join('') : '<p class="sub">' + L('No rules yet.', 'مفيش قواعد لسه.') + '</p>') +
      '<button class="btn big" data-ptrule="new">' + L('New rule', 'قاعدة جديدة') + '</button>');
    $('#pssave').onclick = async function () {
      var ga = parseInt(f('#psga'), 10), gt = parseInt(f('#psgt'), 10), th = parseInt(f('#psth'), 10), rm = parseInt(f('#psrm'), 10);
      if (isNaN(ga) || ga < 0 || ga > 240) { $('#ferr').textContent = L('Attendance grace goes from 0 to 240 minutes.', 'سماح الحضور من 0 لـ 240 دقيقة.'); return; }
      if (isNaN(gt) || gt < 0 || gt > 720) { $('#ferr').textContent = L('Task grace goes from 0 to 720 hours.', 'سماح الـ Task من 0 لـ 720 ساعة.'); return; }
      if (isNaN(th) || th < 0) { $('#ferr').textContent = L('Write the floor in points.', 'اكتب الحد الأدنى بالنقاط.'); return; }
      if (isNaN(rm) || rm < 1 || rm > 12) { $('#ferr').textContent = L('The review period is 1 to 12 months.', 'مدة المراجعة من شهر لـ 12 شهر.'); return; }
      var ok = await ptsAct(function () { return Store.points.saveSettings({ att_grace_minutes: ga, task_grace_hours: gt, threshold: th, review_months: rm }); }, 'saved');
      if (ok) ptsRulesSheet();
    };
  }
  function ptsRuleForm(id) {
    if (!isAdm()) return;
    var r = id === 'new' ? { name: '', event: 'att_on_time', points: 5, active: true } : (PTS.rules || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    openSheet('<h2>' + (id === 'new' ? L('New rule', 'قاعدة جديدة') : L('Edit rule', 'تعديل القاعدة')) + '</h2>' +
      '<label class="fld"><span>' + L('Name', 'الاسم') + '</span><input id="prn" maxlength="60" autocomplete="off" value="' + esc(r.name || '') + '"></label>' +
      '<label class="fld"><span>' + L('Event', 'الحدث') + '</span><select id="pre">' + PTS_EV.map(function (e) { return '<option value="' + e + '"' + (e === r.event ? ' selected' : '') + '>' + esc(ptsEvName(e)) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>' + L('Points (negative takes away)', 'النقاط (بالسالب بخصم)') + '</span><input id="prp" type="number" inputmode="numeric" dir="ltr" value="' + Number(r.points || 0) + '"></label>' +
      '<label class="row" style="justify-content:flex-start;margin:0 0 14px"><input type="checkbox" id="pra" style="width:auto"' + (r.active ? ' checked' : '') + '> ' + L('Active', 'مفعّلة') + '</label>' +
      '<p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('save') + '</button>');
    $('#ok').onclick = async function () {
      var nm = f('#prn').replace(/\s+/g, ' ').trim(), ev = f('#pre'), pv = parseInt(f('#prp'), 10), act = $('#pra').checked;
      if (!nm) { $('#ferr').textContent = L('Give the rule a name.', 'اكتب اسم للقاعدة.'); return; }
      if (isNaN(pv) || pv < -100 || pv > 100) { $('#ferr').textContent = L('Points go from -100 to 100.', 'النقاط من -100 لـ 100.'); return; }
      var row = { name: nm.slice(0, 60), event: ev, points: pv, active: act };
      var ok = await ptsAct(function () { return id === 'new' ? Store.insert('point_rules', row) : Store.update('point_rules', id, row); }, 'saved');
      if (ok) ptsRulesSheet();
    };
  }
  function ptsRuleDelete(id) {
    if (!isAdm()) return;
    var r = (PTS.rules || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    openSheet('<h2>' + T('delete') + '</h2><p class="sub">' + esc(r.name) + '</p><p class="m" style="color:var(--ash)">' + L('The points it already added stay where they are. From now on it stops counting.', 'النقاط اللي اتضافت خلاص بتفضل زي ما هي. من دلوقتي بتبطّل تتحسب.') + '</p><div class="acts"><button class="btn danger" id="ok">' + T('delete') + '</button><button class="btn ghost" id="no">' + T('cancel') + '</button></div>');
    $('#no').onclick = closeSheet;
    $('#ok').onclick = async function () { var ok = await ptsAct(function () { return Store.remove('point_rules', id); }, 'saved'); if (ok) ptsRulesSheet(); };
  }
  function ptsManualSheet() {
    if (!isAdm()) return;
    var team = ptsTeam();
    if (!team.length) { toast(L('No one on the team yet.', 'مفيش حد في الفريق لسه.')); return; }
    openSheet('<h2>' + L('Add or take points', 'زوّد أو اخصم') + '</h2><p class="sub">' + L('You are the one who sees what happens day to day. The reason is required and stays in that person\'s history.', 'انت اللي شايف اللي بيحصل يوم بيوم. السبب إلزامي وبيفضل في سجل الشخص.') + '</p>' +
      '<label class="fld"><span>' + L('Who', 'مين') + '</span><select id="pmu">' + team.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name || p.email) + '</option>'; }).join('') + '</select></label>' +
      '<label class="fld"><span>' + L('Type', 'النوع') + '</span><select id="pmk"><option value="manual">' + L('Manual adjustment', 'تعديل يدوي') + '</option><option value="suggestion">' + L('Accepted suggestion', 'اقتراح مفيد اتقبل') + '</option></select></label>' +
      '<label class="fld"><span>' + L('Points', 'النقاط') + '</span><input id="pmp" type="number" inputmode="numeric" dir="ltr" placeholder="10 / -5"></label>' +
      '<label class="fld"><span id="pmrl">' + L('Reason (required)', 'السبب (إلزامي)') + '</span><textarea id="pmr" maxlength="300" placeholder="' + L('What it was for', 'اتحسبت على إيه') + '"></textarea></label>' +
      '<p class="sub" style="margin:-6px 0 12px">' + L('It counts in ', 'بتتحسب في ') + monthLabel(ptsMonth) + '</p>' +
      '<p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('save') + '</button>');
    var sugVal = ptsRuleValue('suggestion', 10);
    $('#pmk').onchange = function () {
      var sug = f('#pmk') === 'suggestion', inp = $('#pmp');
      if (sug) { inp.value = sugVal; inp.disabled = true; $('#pmrl').textContent = L('What the suggestion was', 'الاقتراح كان إيه'); }
      else { inp.disabled = false; if (String(inp.value) === String(sugVal)) inp.value = ''; $('#pmrl').textContent = L('Reason (required)', 'السبب (إلزامي)'); }
    };
    $('#ok').onclick = async function () {
      var u = f('#pmu'), kd = f('#pmk'), pv = parseInt(f('#pmp'), 10), rs = f('#pmr').replace(/\s+/g, ' ').trim();
      if (isNaN(pv) || pv === 0) { $('#ferr').textContent = L('Write a number of points, up or down.', 'اكتب عدد النقاط، زيادة أو خصم.'); return; }
      if (pv < -1000 || pv > 1000) { $('#ferr').textContent = L('That is too many points at once.', 'النقاط كتير أوي مرة واحدة.'); return; }
      if (rs.length < 2) { $('#ferr').textContent = L('The reason is required.', 'السبب إلزامي.'); return; }
      var ok = await ptsAct(function () { return Store.insert('point_entries', { user_id: u, points: pv, kind: kd, reason: rs.slice(0, 300), month: ptsMonth }); }, 'saved');
      if (ok) closeSheet();
    };
  }

  /* ---------- render + transitions ---------- */
  var inPanel = false, QUICK = { expenses: 1, assets: 1, tasks: 1, leaves: 1, clients: 1, resign: 1, materials: 1 };
  function render(dir) {
    if (!inPanel) return;
    if (ORDER[cur] === 'staff' && !isAdm()) cur = 0;
    var stage = $('#stage'), id = ORDER[cur], old = [].slice.call(stage.querySelectorAll('.panel')).pop();
    var p = document.createElement('div'); p.className = 'panel'; p.setAttribute('data-n', ('0' + (cur + 1)).replace(/[0-9]/g, function (c) { return document.documentElement.lang === 'ar' ? AD[c] : c; })); p.innerHTML = '<div class="eyebrow"><span>0' + (cur + 1) + ' / ' + (document.documentElement.lang === 'ar' ? T(id) : ENNAME[id]) + '</span></div>' + V[id]();
    var keep = old && old.dataset.id === id ? old.scrollTop : 0; p.dataset.id = id; p.dataset.n = ('0') + (I18N.lang === 'ar' ? AD[cur + 1] : (cur + 1));
    [].slice.call(stage.querySelectorAll('.panel')).forEach(function (x) { if (x !== old) x.remove(); });
    stage.appendChild(p); p.scrollTop = keep;
    $('#addb').hidden = !QUICK[id] || (id === 'tasks' || id === 'clients' ? !isMgr() : (id === 'materials' && !isAdm())); bell(); searchFab();
    if (old) {
      if (dir && dir !== 'open' && old.animate) {
        /* page turn: short and snappy, small travel. New page comes from its own side (right = forward, left = back), old one steps back. Transforms and opacity only. */
        var EASE = 'cubic-bezier(.2,.8,.2,1)', DUR = 120, st0 = old.style.transform || 'none', op0 = old.style.opacity || 1;
        old.style.pointerEvents = 'none'; old.style.transform = ''; old.style.opacity = '';
        p.style.zIndex = 2; old.style.zIndex = 1;
        old.animate([{ transform: st0, opacity: op0 }, { transform: 'translate3d(' + (-dir * 18) + 'px,0,0)', opacity: 0 }], { duration: 80, easing: 'ease-out', fill: 'forwards' }).onfinish = function () { old.remove(); };
        var a2 = p.animate([{ transform: 'translate3d(' + (dir * 36) + 'px,0,0)', opacity: 0 }, { transform: 'translate3d(0,0,0)', opacity: 1 }], { duration: DUR, easing: EASE });
        a2.onfinish = function () { p.style.zIndex = ''; old.remove(); };
      } else old.remove();
    } else if (dir === 'open' && p.animate) p.animate([{ transform: 'scale(.94)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1)' });
    try { document.dispatchEvent(new CustomEvent('crm:render')); } catch (e) {}
    try { if (window.ShadowsInboxAutoMount) window.ShadowsInboxAutoMount(); } catch (e) {}
  }
  /* live drag: the page under the lens leans with the finger while the wheel turns */
  function dragFollow(f) {
    var pn = [].slice.call(document.querySelectorAll('#stage .panel')).pop(); if (!pn) return; pn.style.pointerEvents = 'none';
    var k = Math.max(-1, Math.min(1, f)); pn.style.transition = 'none'; pn.style.transform = 'translate3d(' + (-k * 26).toFixed(1) + 'px,0,0)';
  }
  function dragRelease() {
    [].slice.call(document.querySelectorAll('#stage .panel')).forEach(function (pn) {
      if (!pn.style.transform || pn.style.pointerEvents === '' ) return;
      var st = pn.style.transform, op = pn.style.opacity || 1; pn.style.transform = ''; pn.style.opacity = ''; pn.style.pointerEvents = '';
      if (pn.animate) pn.animate([{ transform: st, opacity: op }, { transform: 'none', opacity: 1 }], { duration: 140, easing: 'cubic-bezier(.2,.9,.3,1)' });
    });
  }
  /* decode the pin and owl art once, up front, so the first page turn never waits on an image */
  ['assets/pin.webp', 'assets/owl-head.webp', 'assets/grain.png'].forEach(function (u) { var im = new Image(); im.decoding = 'async'; im.src = u; if (im.decode) im.decode().catch(function () {}); });
  function openPanel(anim) { inPanel = true; document.body.classList.add('inpanel'); render(anim || 'open'); }
  function showHub() { cur = 0; inPanel = true; document.body.classList.add('inpanel'); render('open'); dset(DI(0)); }
  
  function goto(i, dir) {
    if (!inPanel) { cur = i; openPanel('open'); dset(DI(i)); return; }
    if (i === cur) return; var d = dir || (DI(i) > DI(cur) ? 1 : -1); cur = i; render(d); dset(DI(i));
  }
  /* v133: the desktop rail in js/desktop.js drives the same pages as the lens wheel */
  window.CRM_DESKTOP_API = {
    order: function () { return ORDER.slice(); },
    cur: function () { return cur; },
    label: function (id) { try { return T(id); } catch (e) { return id; } },
    go: function (i) { goto(i); }
  };

  /* ---------- intro: poster owl, tap to move in until the eye becomes the lens ---------- */
  var AD = '0123456789', intro = { step: 4, N: 4 }, OW = 2064, FACE = [1032, 400], EYE = [959, 519], EYERING = 193;
  function arDig(root) {
    return; var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [];
    while ((n = w.nextNode())) { var v = n.nodeValue; if (/[0-9]/.test(v) && v.indexOf('@') < 0 && !/^[\s+\d()-]{7,}$/.test(v) && !(n.parentNode.closest && n.parentNode.closest('script,style,textarea,input'))) list.push(n); }
    list.forEach(function (t) { t.nodeValue = t.nodeValue.replace(/[0-9]/g, function (d) { return AD[d]; }); });
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'characterData') arDig(m.target.parentNode); else m.addedNodes.forEach(function (x) { if (x.nodeType === 1) arDig(x); else if (x.nodeType === 3) arDig(x.parentNode); }); }); }).observe(document.body, { childList: true, subtree: true, characterData: true });
  function owlXf(step, anim) {
    var img = $('#owl'), d = $('#dial').getBoundingClientRect(); if (!d.width) return;
    var cx = d.left + d.width / 2, cy = d.top + d.height / 2, S0 = Math.min(innerWidth * 1.0 / OW, innerHeight * .8 / 1460), Sf = $('#dial').offsetWidth * .5 / EYERING;
    var t = step / intro.N, S = S0 * Math.pow(Sf / S0, t), e = Math.pow(t, 1.6), px = FACE[0] + (EYE[0] - FACE[0]) * e, py = FACE[1] + (EYE[1] - FACE[1]) * e;
    img.style.transition = anim ? 'transform 1.2s cubic-bezier(.45,.05,.25,1)' : 'none';
    img.style.transform = 'translate3d(' + (cx - px * S).toFixed(1) + 'px,' + (cy - py * S).toFixed(1) + 'px,0) scale(' + S.toFixed(4) + ')';
  }
  function introHint() {
    var s = intro.step, dots = ''; for (var i = 0; i < intro.N; i++) dots += '<i' + (i < s ? ' class="on"' : '') + '></i>';
    $('#introhint').innerHTML = '<span>' + T('intro.tap') + '</span><div class="dots">' + dots + '</div>';
    $('#introbrand').style.opacity = s === 0 ? 1 : 0;
  }
  function startIntro() {
    document.body.classList.remove('intro'); cur = 0; inPanel = true; document.body.classList.add('inpanel'); render('open'); dset(DI(0));
  }
  $('#intro').onclick = function () {
    if (intro.step >= intro.N) return; intro.step++; owlXf(intro.step, true); introHint();
    if (intro.step >= intro.N) setTimeout(function () { document.body.classList.remove('intro'); }, 900);
  };
  window.addEventListener('resize', function () { if (!inPanel && me) owlXf(intro.step, false); });

  /* menu */
  function buildMenu() {
    $('#menulist').innerHTML = ORDER.map(function (id, i) { return '<button class="menuitem' + (inPanel && cur === i ? ' on' : '') + '" data-mi="' + i + '"><span class="mn">0' + (i + 1) + '</span><span class="mi">' + T(id) + '</span></button>'; }).join('');
    $('#bellt').textContent = T('bell'); $('#mout2').textContent = T('logout');
  }
  function openMenu() { buildMenu(); $('#menu').classList.add('on'); $('#menubg').classList.add('on'); }
  function closeMenu() { $('#menu').classList.remove('on'); $('#menubg').classList.remove('on'); }
  /* ---------- internal weekly report per client ---------- */
  function clientWeekly(c) {
    var since = new Date(Date.now() - 7 * 864e5).toISOString(), sd = since.slice(0, 10), mm = ymNow();
    var done = D.tasks.filter(function (t) { return t.client_id === c.id && t.status === 'done' && (t.updated_at || t.created_at) >= since; });
    var open = D.tasks.filter(function (t) { return t.client_id === c.id && t.status !== 'done'; }), late = open.filter(isLate).length;
    var secs = (D.time_entries || []).filter(function (e) { return e.client_id === c.id && (e.started_at || '') >= since; }).reduce(function (a, e) { return a + entSec(e); }, 0);
    var posted = (D.content_items || []).filter(function (x) { return x.client_id === c.id && x.status === 'posted'; });
    var next = (D.content_items || []).filter(function (x) { return x.client_id === c.id && x.status !== 'posted'; }).length;
    var sc = (D.retainers || []).filter(function (r) { return r.client_id === c.id && r.month === mm; });
    var meets = (D.meeting_notes || []).filter(function (x) { return x.client_id === c.id && String(x.meeting_date || x.created_at || '') >= sd; });
    var scTxt = sc.map(function (r) { return r.label + ' ' + (Number(r.delivered) || 0) + '/' + (Number(r.promised) || 0); });
    var text = c.name + ' · ' + L('Weekly report (internal)', 'تقرير الأسبوع (داخلي)') + '\n' + L('Tasks done', 'مهام خلصت') + ': ' + done.length + (done.length ? ' (' + done.map(function (t) { return t.title; }).join(', ') + ')' : '') + '\n' + L('Open', 'مفتوحة') + ': ' + open.length + ' · ' + L('overdue', 'متأخرة') + ': ' + late + '\n' + L('Time', 'الوقت') + ': ' + hms(secs) + '\n' + L('Posted', 'اتنشر') + ': ' + posted.length + ' · ' + L('in pipeline', 'في الطريق') + ': ' + next + (scTxt.length ? '\n' + L('Scope', 'السكوب') + ': ' + scTxt.join(', ') : '') + (meets.length ? '\n' + L('Meetings', 'اجتماعات') + ': ' + meets.length : '');
    var row = function (t, v) { return '<div class="payrow"><div><div class="t">' + t + '</div></div><span class="paytag">' + v + '</span></div>'; };
    openSheet('<div class="rp"><small>' + L('INTERNAL ONLY', 'داخلي فقط') + '</small><h2>' + esc(c.name) + '</h2><p class="sub">' + L('Weekly report, last 7 days', 'تقرير الأسبوع، آخر 7 أيام') + '</p></div><div class="two3 rpk"><div class="kpi"><b>' + done.length + '</b><span>' + L('Done', 'خلصت') + '</span></div><div class="kpi' + (late ? ' red' : '') + '"><b>' + late + '</b><span>' + L('Overdue', 'متأخرة') + '</span></div><div class="kpi"><b>' + hms(secs) + '</b><span>' + L('Time', 'الوقت') + '</span></div></div>' +
      (done.length ? done.slice(0, 8).map(function (t) { return '<div class="item" style="cursor:default"><div class="t">' + esc(t.title) + '</div></div>'; }).join('') : '<div class="calnone">' + L('No tasks finished this week.', 'مفيش مهام خلصت الأسبوع ده.') + '</div>') +
      row(L('Content posted', 'محتوى اتنشر'), posted.length) + row(L('Content in pipeline', 'محتوى في الطريق'), next) + row(L('Meetings', 'اجتماعات'), meets.length) + sc.map(function (r) { return row(esc(r.label), (Number(r.delivered) || 0) + ' / ' + (Number(r.promised) || 0)); }).join('') +
      '<button class="btn big" id="cwcopy" style="margin-top:14px">' + T('rep.copy') + '</button>');
    $('#cwcopy').onclick = function () { try { navigator.clipboard.writeText(text).then(function () { toast(T('rep.copied')); }); } catch (e) {} };
  }
  /* ---------- meeting notes ---------- */
  function meetBlock(c) {
    var rows = (D.meeting_notes || []).filter(function (x) { return x.client_id === c.id; }).sort(function (a, b) { return String(b.meeting_date || b.created_at || '').localeCompare(String(a.meeting_date || a.created_at || '')); });
    return '<h2>' + L('Meeting notes', 'ملاحظات الاجتماعات') + (rows.length ? ' · ' + rows.length : '') + '</h2>' +
      (rows.length ? rows.slice(0, 10).map(function (x) { var acts = x.actions || []; return '<div class="payrow mtg"><div style="flex:1;min-width:0"><div class="t">' + esc(x.title) + '</div><div class="m">' + (x.meeting_date ? '<span>' + I18N.date(x.meeting_date) + '</span>' : '') + '</div>' + (x.body ? '<p class="nd">' + esc(x.body) + '</p>' : '') + acts.map(function (a, i) { return '<div class="mact"><span>' + esc(a.t) + '</span>' + (a.task_id ? '<em>' + L('Task made', 'اتعمل تاسك') + '</em>' : '<button type="button" class="chip on" data-mk="' + x.id + ':' + i + '">' + L('Make task', 'اعمله تاسك') + '</button>') + '</div>'; }).join('') + '</div><button type="button" class="lkdel" data-mdel="' + x.id + '" aria-label="' + T('delete') + '">×</button></div>'; }).join('') : '<div class="calnone">' + L('No meetings logged yet.', 'مفيش اجتماعات متسجلة لسه.') + '</div>') +
      '<div class="two" style="margin-top:8px"><input id="fmt" placeholder="' + L('Meeting title', 'عنوان الاجتماع') + '"><input id="fmd" type="date"></div><textarea id="fmb" style="margin-top:8px" placeholder="' + L('What was said', 'اللي اتقال') + '"></textarea><textarea id="fma" style="margin-top:8px" placeholder="' + L('Action items, one per line', 'المطلوب، كل بند في سطر') + '"></textarea><button class="btn" id="madd" style="margin-top:8px">' + L('Save meeting', 'احفظ الاجتماع') + '</button>';
  }
  function bindMeet(c, reopen) {
    var add = $('#madd'); if (add) add.onclick = function () { var t = f('#fmt').trim(); if (!t) return $('#fmt').focus(); var acts = f('#fma').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 20).map(function (x) { return { t: x.slice(0, 120) }; }); act(function () { return Store.insert('meeting_notes', { client_id: c.id, title: t.slice(0, 100), meeting_date: f('#fmd') || null, body: f('#fmb').slice(0, 1000), actions: acts }); }).then(function () { reopen(true); }); };
    [].slice.call(document.querySelectorAll('#sheetin [data-mk]')).forEach(function (b) { b.onclick = function () { var q = b.dataset.mk.split(':'), x = D.meeting_notes.filter(function (r) { return r.id === q[0]; })[0]; if (!x) return; var acts = (x.actions || []).slice(); var a = acts[+q[1]]; if (!a || a.task_id) return; act(async function () { var r = await Store.insert('tasks', { title: a.t, assigned_to: me.id, team: false, priority: 'normal', due_date: null, description: L('From meeting: ', 'من اجتماع: ') + x.title, status: 'todo', client_id: c.id }); acts[+q[1]] = { t: a.t, task_id: r.id }; return Store.update('meeting_notes', x.id, { actions: acts }); }, 'sent').then(function () { reopen(true); }); }; });
    [].slice.call(document.querySelectorAll('#sheetin [data-mdel]')).forEach(function (b) { b.onclick = function () { act(function () { return delOk().then(function () { return Store.remove('meeting_notes', b.dataset.mdel); }); }).then(function () { reopen(true); }); }; });
  }
  $('#burger').onclick = openMenu; $('#menuclose').onclick = closeMenu; $('#menubg').onclick = closeMenu;
  $('#menulist').onclick = function (e) { var b = e.target.closest('[data-mi]'); if (!b) return; closeMenu(); goto(+b.dataset.mi); };
  $('#mout2').onclick = function () { closeMenu(); logout(); };
  $('#addb').onclick = function () { quickAdd(); };
  $('#chatfab').onclick = function () { goto(ORDER.indexOf('chat')); };
  $('#searchfab').onclick = function () { searchSheet(); };

  /* ---------- forms ---------- */
  function f(sel) { return ($(sel, $('#sheetin')) || {}).value || ''; }
  function newTask(cid0, t, uid0) {
    if (!isMgr()) return;
    t = t || null;
    var mgr = isMgr(), pv = null;
    var kitBox = '<div id="kitwrap" hidden></div>';
    var clSel = '<label class="fld"><span>' + T('f.client') + '</span><select id="fcl"><option value="">' + T('none.client') + '</option>' + D.clients.filter(function (c) { return c.status !== 'closed'; }).map(function (c) { return '<option value="' + c.id + '"' + (c.id === (t ? t.client_id : cid0) ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</select></label>';
    var tl = teamList();
    var who = mgr ? '<label class="fld"><span>' + T('f.assignee') + '</span><select id="fw">' +
      '<option value="*"' + (t && t.team && !t.team_id ? ' selected' : '') + '>' + T('whole') + '</option>' +
      (tl.length ? '<optgroup label="' + L('A team', 'فريق معيّن') + '">' + tl.map(function (x) { return '<option value="t:' + x.id + '"' + (t && t.team_id === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</optgroup>' : '') +
      '<optgroup label="' + L('One person', 'شخص واحد') + '">' + profiles.map(function (p) { return '<option value="' + p.id + '"' + ((t ? t.assigned_to : (uid0 || me.id)) === p.id ? ' selected' : '') + '>' + esc(p.name || p.email) + '</option>'; }).join('') + '</optgroup>' +
      '</select></label>' : '';
    openSheet('<h2>' + T(t ? 'edit' : 'new.task') + '</h2><label class="fld"><span>' + T('f.title') + '</span><input id="ft" value="' + esc(t ? t.title : '') + '"></label>' + who + clSel + kitBox + '<div class="two"><label class="fld"><span>' + T('f.prio') + '</span><select id="fp">' + options(['low', 'normal', 'high', 'urgent'], 'pr.', t ? t.priority : 'normal') + '</select></label>' +
      (PTS_COLS ? '<label class="fld"><span>' + L('Worth (points)', 'قيمة الـ Task (نقاط)') + '</span><input id="fpts" type="number" min="1" max="100" dir="ltr" inputmode="numeric" value="' + (t && t.points_value != null ? Number(t.points_value) : 5) + '"></label>' : '<label class="fld"><span>' + T('f.due') + '</span><input id="fdu" type="date" dir="ltr" value="' + esc(t && t.due_date ? t.due_date : '') + '"></label>') + '</div>' +
      ((PTS_COLS || SQL17) ? '<label class="fld"><span>' + L('How long it gets (the deadline counts from now)', 'المدة (الديدلاين بيتحسب من دلوقتي)') + '</span><div class="row" style="gap:8px"><input id="fduv" type="number" min="0" step="0.5" dir="ltr" inputmode="decimal" style="flex:1" placeholder="' + L('any number', 'أي رقم') + '" value="' + (t && t.estimate_value != null ? Number(t.estimate_value) : '') + '"><select id="fduu" style="flex:0 0 110px"><option value="days"' + (t && t.estimate_unit === 'hours' ? '' : ' selected') + '>' + L('Days', 'أيام') + '</option><option value="hours"' + (t && t.estimate_unit === 'hours' ? ' selected' : '') + '>' + L('Hours', 'ساعات') + '</option></select></div><div class="chips" id="fdays" style="margin-top:8px">' + [['1', L('Tomorrow', 'بكرة')], ['3', L('3 days', '٣ أيام')], ['7', L('A week', 'أسبوع')], ['14', L('Two weeks', 'أسبوعين')]].map(function (d) { return '<button type="button" data-day="' + d[0] + '">' + d[1] + '</button>'; }).join('') + '</div></label>' : '') + '<label class="fld"><span>' + T('f.desc') + '</span><textarea id="fd">' + esc(t ? (t.description || '') : '') + '</textarea></label>' + '<label class="fld"><span>' + L('Drive link', 'لينك الدرايف') + '</span><input id="fdr" dir="ltr" inputmode="url" autocomplete="off" placeholder="https://drive.google.com/..." value="' + esc(t && t.drive_link ? t.drive_link : '') + '"></label>' + (t ? '' : voiceBox('vb1')) + '<button class="btn big" id="ok">' + T(t ? 'save' : 'send') + '</button>');
    (function () {
      var fcl = $('#fcl'); if (!fcl) return;
      fcl.onchange = function () { KIT.add = null; KIT.msg = ''; kitMount(fcl.value, { editable: true }); };
      if (fcl.value) kitMount(fcl.value, { editable: true });
    })();
    if (!t) bindVoice('vb1', function (r) { pv = r; });
    [].slice.call(document.querySelectorAll('#fdays [data-day]')).forEach(function (b) {
      b.onclick = function () {
        if ($('#fduv')) { $('#fduv').value = b.dataset.day; $('#fduu').value = 'days'; }
        [].slice.call(document.querySelectorAll('#fdays [data-day]')).forEach(function (x) { x.classList.toggle('on', x === b); });
      };
    });
    $('#ok').onclick = async function () {
      if (!f('#ft').trim()) return $('#ft').focus();
      var fwv = mgr ? f('#fw') : me.id;
      var allTeam = fwv === '*', oneTeam = fwv.indexOf('t:') === 0;
      var team = allTeam || oneTeam;
      var drv = f('#fdr').trim();
      var row = { title: f('#ft').trim(), assigned_to: team ? null : fwv, team: team, team_id: oneTeam ? fwv.slice(2) : null, priority: f('#fp'), due_date: f('#fdu') || null, drive_link: drv && goodUrl(drv) ? drv : null, description: f('#fd'), client_id: f('#fcl') || null };
      if (PTS_COLS) {
        var pvN = parseInt(f('#fpts'), 10);
        row.points_value = isNaN(pvN) || pvN < 1 ? 5 : Math.min(100, pvN);
      }
      if (PTS_COLS || SQL17) {
        var durRaw = f('#fduv').trim(), durN = durRaw && Number(durRaw) > 0 ? Number(durRaw) : null;
        row.estimate_value = durN;
        row.estimate_unit = f('#fduu') === 'hours' ? 'hours' : 'days';
        if (PTS_COLS) row.due_date = durN ? null : (t && t.due_date ? t.due_date : null);
      }
      if (!SQL16) { delete row.drive_link; delete row.team_id; if (oneTeam) { row.team = false; row.assigned_to = me.id; toast(L('Sending to a team needs the activation step. This one went to you.', 'الإرسال لفريق محتاج خطوة التفعيل. التاسك دي راحتلك إنت.')); } }
      if (t) {
        var moved = row.assigned_to !== t.assigned_to || !!row.team !== !!t.team;
        var okE = await act(async function () { var r = await Store.update('tasks', t.id, row); if (moved) await notify(row.team ? (row.team_id ? teamIds(row.team_id) : allIds()) : [row.assigned_to], 'task_moved', 'tasks', row.title); return r; }, 'saved');
        if (okE) { closeSheet(); taskDetail(t.id); }
        return;
      }
      row.status = 'todo';
      var ok = await act(async function () { var r = await Store.insert('tasks', row); if (pv) await Store.insert('voice_notes', { task_id: r.id, audio: pv.data, secs: pv.secs }); await notify(team ? (row.team_id ? teamIds(row.team_id) : allIds()) : [row.assigned_to], team ? 'task_team' : 'task_assigned', 'tasks', row.title); return r; }, 'sent');
      if (ok) { closeSheet(); if (uid0) staffSheet(uid0); else goto(ORDER.indexOf('tasks')); }
    };
  }
  /* ---------- checklist and links on a task ---------- */
  function ckChip(t) { var c = t.checklist || []; if (!c.length) return ''; var d = c.filter(function (x) { return x.d; }).length; return '<span class="ckchip">' + d + '/' + c.length + '</span>'; }
  function goodUrl(u) { return /^https?:\/\/[^\s]+\.[^\s]+/i.test(u); }
  function checklistBlock(t, can) {
    var ck = t.checklist || [], d = ck.filter(function (x) { return x.d; }).length;
    return '<h2>' + L('Checklist', 'الخطوات') + (ck.length ? ' · ' + d + '/' + ck.length : '') + '</h2>' + (ck.length ? '<div class="bar"><i style="width:' + Math.round(d / ck.length * 100) + '%"></i></div>' : '') +
      '<div id="cklist">' + ck.map(function (x, i) { return '<button type="button" class="ckrow' + (x.d ? ' on' : '') + '" data-ck="' + i + '"' + (can ? '' : ' disabled') + '><i></i><span>' + esc(x.t) + '</span></button>'; }).join('') + '</div>' +
      (can && isMgr() ? '<div class="row" style="margin-top:8px"><input id="fck" placeholder="' + L('Add a step', 'ضيف خطوة') + '"><button class="btn" id="ckadd">+</button></div>' : '') + (ck.length ? '' : '<div class="calnone">' + L('No steps yet.', 'مفيش خطوات لسه.') + '</div>');
  }
  function linksBlock(t, can, any) {
    if (!any && !isMgr()) can = false;
    var lk = t.links || [];
    return '<h2>' + L('Links', 'الروابط') + '</h2>' + (lk.length ? lk.map(function (x, i) { return '<div class="lkrow"><a href="' + esc(x.u) + '" target="_blank" rel="noopener"><b dir="ltr">' + esc(x.u.replace(/^https?:\/\//, '').replace(/^www\./, '').slice(0, 46)) + '</b></a>' + (can ? '<button type="button" class="lkdel" data-lkdel="' + i + '" aria-label="' + T('delete') + '">×</button>' : '') + '</div>'; }).join('') : '<div class="calnone">' + L('No links yet.', 'مفيش روابط لسه.') + '</div>') +
      (can ? '<div style="margin-top:8px"><input id="flu" dir="ltr" placeholder="' + L('Paste a link', 'الصق الرابط') + '"></div><button class="btn" id="lkadd" style="margin-top:8px">' + L('Add link', 'ضيف رابط') + '</button>' : '');
  }
  /* ---------- payments tracker on a client (managers only) ---------- */
  function invState(v) { return v.status === 'paid' ? 'paid' : (v.due_date && v.due_date < ymd(new Date()) ? 'late' : 'due'); }
  function teamBlock(c) {
    var ms = membersOf(c.id);
    var rows = ms.map(function (p) { var n = D.tasks.filter(function (t) { return t.client_id === c.id && t.assigned_to === p.id && t.status !== 'done'; }).length; return '<div class="payrow"><div><div class="t">' + esc(p.name || p.email) + '</div></div><span class="paytag">' + n + ' ' + L('open', 'مفتوحة') + '</span></div>'; }).join('');
    return '<h2>' + L('Workload on this client', 'الشغل على العميل') + '</h2>' + (rows || '<div class="calnone">' + L('No one is assigned yet.', 'لسه مفيش حد متعين.') + '</div>');
  }
  function workLine(uid) {
    var cl = D.client_members.filter(function (m) { return m.user_id === uid; }).length;
    var op = D.tasks.filter(function (t) { return t.assigned_to === uid && t.status !== 'done'; });
    var late = op.filter(isLate).length;
    return '<p class="sub">' + cl + ' ' + L(cl === 1 ? 'client' : 'clients', 'عملاء') + ' · ' + op.length + ' ' + L('open tasks', 'مهام مفتوحة') + (late ? ' · ' + late + ' ' + L('overdue', 'متأخرة') : '') + '</p>';
  }
  /* ---------- content calendar ---------- */
  var CSTAT = ['idea', 'design', 'approved', 'posted'], CPLAT = ['Instagram', 'TikTok', 'Facebook', 'LinkedIn', 'YouTube', 'Other'];
  var cstLabel = function (v) { return { idea: L('Idea', 'فكرة'), design: L('In design', 'في التصميم'), approved: L('Approved', 'معتمد'), posted: L('Posted', 'اتنشر') }[v] || v; };
  function contentBlock(c) {
    var rows = (D.content_items || []).filter(function (x) { return x.client_id === c.id; }).sort(function (a, b) { return ((a.status === 'posted') - (b.status === 'posted')) || (a.due_date || '9').localeCompare(b.due_date || '9'); });
    var n = rows.filter(function (x) { return x.status !== 'posted'; }).length;
    return '<h2>' + L('Content calendar', 'كالندر المحتوى') + (rows.length ? ' · ' + n : '') + '</h2>' +
      (rows.length ? rows.slice(0, 40).map(function (x) { var late = x.status !== 'posted' && x.due_date && x.due_date < ymd(new Date()); return '<div class="payrow cnt ' + (x.status === 'posted' ? 'paid' : '') + (late ? ' late' : '') + '"><div><div class="t">' + esc(x.title) + '</div><div class="m"><span>' + esc(x.platform || '') + '</span>' + (x.due_date ? '<span>' + I18N.date(x.due_date) + '</span>' : '') + '</div></div><button type="button" class="chip' + (x.status === 'posted' ? '' : ' on') + '" data-cst="' + x.id + '">' + cstLabel(x.status) + '</button><button type="button" class="lkdel" data-cdel="' + x.id + '" aria-label="' + T('delete') + '">×</button></div>'; }).join('') : '<div class="calnone">' + L('Nothing planned yet.', 'مفيش محتوى مخطط لسه.') + '</div>') +
      '<div class="two" style="margin-top:8px"><input id="fct" placeholder="' + L('Post or reel idea', 'فكرة البوست أو الريل') + '"><select id="fcp">' + CPLAT.map(function (p) { return '<option>' + p + '</option>'; }).join('') + '</select></div><div class="row" style="margin-top:8px"><input id="fcd" type="date"><button class="btn" id="cadd">' + L('Add', 'ضيف') + '</button></div>';
  }
  function bindContent(c, reopen) {
    var add = $('#cadd'); if (add) add.onclick = function () { var t = f('#fct').trim(); if (!t) return $('#fct').focus(); act(function () { return Store.insert('content_items', { client_id: c.id, title: t.slice(0, 100), platform: f('#fcp'), due_date: f('#fcd') || null, status: 'idea' }); }).then(function () { reopen(true); }); };
    [].slice.call(document.querySelectorAll('#sheetin [data-cst]')).forEach(function (b) { b.onclick = function () { var x = D.content_items.filter(function (r) { return r.id === b.dataset.cst; })[0]; if (!x) return; var nx = CSTAT[(CSTAT.indexOf(x.status) + 1) % CSTAT.length]; act(function () { return Store.update('content_items', x.id, { status: nx }); }).then(function () { reopen(true); }); }; });
    [].slice.call(document.querySelectorAll('#sheetin [data-cdel]')).forEach(function (b) { b.onclick = function () { act(function () { return delOk().then(function () { return Store.remove('content_items', b.dataset.cdel); }); }).then(function () { reopen(true); }); }; });
  }
  /* ---------- time tracking ---------- */
  function hms(sec) { sec = Math.max(0, Math.round(sec)); if (sec < 60) return sec + 's'; var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60); return h + 'h ' + ('0' + m).slice(-2) + 'm'; }
  function entSec(e) { return e.ended_at ? Number(e.seconds) || 0 : Math.max(0, (Date.now() - new Date(e.started_at).getTime()) / 1000); }
  function myTimer() { return (D.time_entries || []).filter(function (e) { return e.user_id === me.id && !e.ended_at; })[0]; }
  function timeBlock(t) {
    var es = (D.time_entries || []).filter(function (e) { return e.task_id === t.id; });
    var tot = es.reduce(function (s, e) { return s + entSec(e); }, 0), run = myTimer();
    var mine = run && run.task_id === t.id;
    return '<div class="tmrow"><div><small>' + L('Time on this task', 'الوقت على المهمة') + '</small><b class="tmv" ' + (mine ? 'data-tbase="' + (tot - entSec(run)) + '" data-tstart="' + new Date(run.started_at).getTime() + '"' : '') + '>' + hms(tot) + '</b></div><button type="button" class="btn ' + (mine ? '' : 'ghost') + '" data-tmr="' + t.id + '">' + (mine ? L('Stop', 'وقّف') : L('Start timer', 'ابدأ التايمر')) + '</button></div>';
  }
  function toggleTimer(t) {
    var run = myTimer();
    return act(async function () {
      if (run) await Store.update('time_entries', run.id, { ended_at: new Date().toISOString(), seconds: Math.round(entSec(run)) });
      if (!run || run.task_id !== t.id) await Store.insert('time_entries', { task_id: t.id, client_id: t.client_id || null, started_at: new Date().toISOString(), ended_at: null, seconds: 0 });
    });
  }
  function clientTimeBlock(c) {
    var mm = ymNow(), es = (D.time_entries || []).filter(function (e) { return e.client_id === c.id && (e.started_at || '').slice(0, 7) === mm; });
    if (!es.length) return '';
    var by = {}; es.forEach(function (e) { by[e.user_id] = (by[e.user_id] || 0) + entSec(e); });
    var tot = es.reduce(function (s, e) { return s + entSec(e); }, 0);
    return '<h2>' + L('Time this month', 'وقت الشهر') + ' · ' + hms(tot) + '</h2>' + Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (u) { return '<div class="payrow"><div><div class="t">' + esc(nameOf(u)) + '</div></div><span class="paytag">' + hms(by[u]) + '</span></div>'; }).join('');
  }
  setInterval(function () { [].forEach.call(document.querySelectorAll('[data-tstart]'), function (el) { el.textContent = hms(Number(el.dataset.tbase) + (Date.now() - Number(el.dataset.tstart)) / 1000); }); }, 1000);
  /* ---------- monthly scope: promised vs delivered ---------- */
  function ymNow() { return ymd(new Date()).slice(0, 7); }
  function scopeBlock(c) {
    var mm = ymNow(), all = (D.retainers || []).filter(function (r) { return r.client_id === c.id; });
    var cur = all.filter(function (r) { return r.month === mm; }), prev = all.filter(function (r) { return r.month !== mm; });
    var mgr = isMgr();
    var h = '<h2>' + L('Monthly scope', 'سكوب الشهر') + '</h2>';
    if (!cur.length && !prev.length && !mgr) return h + '<div class="calnone">' + L('No scope set yet.', 'لسه مفيش سكوب.') + '</div>';
    h += cur.map(function (r) { var pr = Number(r.promised) || 0, dl = Number(r.delivered) || 0, pc = pr ? Math.min(100, Math.round(dl * 100 / pr)) : 0; return '<div class="scrow' + (dl >= pr && pr ? ' full' : '') + '"><div class="sct"><b>' + esc(r.label) + '</b><span class="scn">' + dl + ' / ' + pr + '</span>' + (mgr || membersOf(c.id).some(function (p) { return p.id === me.id; }) ? '<div class="scbt"><button type="button" class="chip" data-scd="' + r.id + ':-1">−1</button><button type="button" class="chip" data-scd="' + r.id + ':1">+1</button>' + (mgr ? '<button type="button" class="chip" data-scx="' + r.id + '">×</button>' : '') + '</div>' : '') + '</div><i class="scbar"><u style="width:' + pc + '%"></u></i></div>'; }).join('');
    if (!cur.length && prev.length && mgr) h += '<button class="btn ghost" id="scnew">' + L('Start this month from last month', 'ابدأ الشهر من الشهر اللي فات') + '</button>';
    if (!cur.length && !prev.length) h += '<div class="calnone">' + L('No scope set yet.', 'لسه مفيش سكوب.') + '</div>';
    if (mgr) h += '<div class="two" style="margin-top:8px"><input id="fsl" placeholder="' + L('e.g. Instagram posts', 'مثلا: بوستات انستجرام') + '"><input id="fsp" type="number" inputmode="numeric" min="1" placeholder="' + L('Per month', 'في الشهر') + '"></div><button class="btn" id="scadd" style="margin-top:8px">' + L('Add to scope', 'ضيف للسكوب') + '</button>';
    return h;
  }
  function bindScope(c, reopen) {
    var mm = ymNow();
    var add = $('#scadd'); if (add) add.onclick = function () { var l = f('#fsl').trim(), n = parseInt(f('#fsp'), 10); if (!l) return $('#fsl').focus(); if (!(n > 0)) return $('#fsp').focus(); act(function () { return Store.insert('retainers', { client_id: c.id, month: mm, label: l.slice(0, 60), promised: n, delivered: 0 }); }).then(function () { reopen(true); }); };
    var nw = $('#scnew'); if (nw) nw.onclick = function () { var last = (D.retainers || []).filter(function (r) { return r.client_id === c.id; }).sort(function (a, b) { return b.month.localeCompare(a.month); }); var lm = last[0] && last[0].month; var rows = last.filter(function (r) { return r.month === lm; }); act(function () { return Promise.all(rows.map(function (r) { return Store.insert('retainers', { client_id: c.id, month: mm, label: r.label, promised: r.promised, delivered: 0 }); })); }).then(function () { reopen(true); }); };
    [].slice.call(document.querySelectorAll('#sheetin [data-scd]')).forEach(function (b) { b.onclick = function () { var p = b.dataset.scd.split(':'), r = D.retainers.filter(function (x) { return x.id === p[0]; })[0]; if (!r) return; var v = Math.max(0, (Number(r.delivered) || 0) + Number(p[1])); act(function () { return Store.update('retainers', r.id, { delivered: v }); }).then(function () { reopen(true); }); }; });
    [].slice.call(document.querySelectorAll('#sheetin [data-scx]')).forEach(function (b) { b.onclick = function () { act(function () { return delOk().then(function () { return Store.remove('retainers', b.dataset.scx); }); }).then(function () { reopen(true); }); }; });
  }
  function payBlock(c) {
    if (!isMgr()) return '';
    var vs = D.invoices.filter(function (v) { return v.client_id === c.id; }).sort(function (a, b) { return (a.status === 'paid') - (b.status === 'paid') || (a.due_date || '9').localeCompare(b.due_date || '9'); });
    var owed = vs.filter(function (v) { return v.status !== 'paid'; }).reduce(function (s, v) { return s + Number(v.amount || 0); }, 0);
    var paid = vs.filter(function (v) { return v.status === 'paid'; }).reduce(function (s, v) { return s + Number(v.amount || 0); }, 0);
    return '<h2>' + L('Payments', 'المدفوعات') + '</h2>' + (vs.length ? '<div class="two3 payk"><div class="kpi red"><b>' + money(owed) + '</b><span>' + L('Waiting', 'مستني') + '</span></div><div class="kpi"><b>' + money(paid) + '</b><span>' + L('Paid', 'اتدفع') + '</span></div></div>' : '') +
      vs.map(function (v) { var st = invState(v); return '<div class="payrow ' + st + '"><div><div class="t">' + esc(v.title) + '</div><div class="m"><span>' + money(v.amount) + '</span>' + (v.due_date ? '<span>' + I18N.date(v.due_date) + '</span>' : '') + '<span class="paytag">' + (st === 'paid' ? L('Paid', 'اتدفع') : st === 'late' ? L('Overdue', 'متأخرة') : L('Waiting', 'مستني')) + '</span></div></div><button type="button" class="btn ghost paybtn" data-paytog="' + v.id + '">' + (st === 'paid' ? L('Undo', 'تراجع') : L('Mark paid', 'اتدفع')) + '</button><button type="button" class="lkdel" data-paydel="' + v.id + '" aria-label="' + T('delete') + '">×</button></div>'; }).join('') +
      (vs.length ? '' : '<div class="calnone">' + L('No invoices yet.', 'مفيش فواتير لسه.') + '</div>') +
      '<div class="two" style="margin-top:8px"><input id="fpt" placeholder="' + L('Invoice title', 'اسم الفاتورة') + '"><input id="fpa" type="number" inputmode="decimal" min="0" placeholder="' + L('Amount', 'المبلغ') + '"></div><div class="row" style="margin-top:8px"><input id="fpd" type="date"><button class="btn" id="payadd">' + L('Add invoice', 'ضيف فاتورة') + '</button></div>';
  }
  function bindPay(c, reopen) {
    var add = $('#payadd'); if (add) add.onclick = function () {
      var t = f('#fpt').trim(), a = parseFloat(f('#fpa')); if (!t) return $('#fpt').focus(); if (!(a > 0)) return $('#fpa').focus();
      act(function () { return Store.insert('invoices', { client_id: c.id, title: t.slice(0, 80), amount: a, due_date: f('#fpd') || null, status: 'sent' }); }).then(function () { reopen(true); });
    };
    [].slice.call(document.querySelectorAll('#sheetin [data-paytog]')).forEach(function (b) { b.onclick = function () { var v = D.invoices.filter(function (x) { return x.id === b.dataset.paytog; })[0]; if (!v) return; var paid = v.status === 'paid'; act(function () { return Store.update('invoices', v.id, { status: paid ? 'sent' : 'paid', paid_at: paid ? null : new Date().toISOString() }); }).then(function () { reopen(true); }); }; });
    [].slice.call(document.querySelectorAll('#sheetin [data-paydel]')).forEach(function (b) { b.onclick = function () { act(function () { return delOk().then(function () { return Store.remove('invoices', b.dataset.paydel); }); }).then(function () { reopen(true); }); }; });
  }
  /* ---------- notes log on a client ---------- */
  function notesBlock(c) {
    var ns = D.client_notes.filter(function (n) { return n.client_id === c.id; }).sort(function (a, b) { return (b.created_at || '').localeCompare(a.created_at || ''); });
    return '<h2>' + L('Notes', 'الملاحظات') + (ns.length ? ' · ' + ns.length : '') + '</h2><div class="row"><input id="fcn" placeholder="' + L('Call, meeting, decision…', 'مكالمة، اجتماع، قرار…') + '"><button class="btn" id="cnadd">+</button></div>' +
      (ns.length ? ns.slice(0, 30).map(function (n) { return '<div class="cnrow"><div class="cnh"><b>' + esc(nameOf(n.user_id)) + '</b><small>' + I18N.ago(n.created_at) + '</small>' + (isMgr() || n.user_id === me.id ? '<button type="button" class="lkdel" data-cndel="' + n.id + '" aria-label="' + T('delete') + '">×</button>' : '') + '</div><div>' + esc(n.body) + '</div></div>'; }).join('') : '<div class="calnone">' + L('No notes yet.', 'مفيش ملاحظات لسه.') + '</div>');
  }
  function bindTaskExtras(t, id, can, reopen, table) {
    if (!can) return;
    var save = function (patch) { return act(function () { return Store.update(table || 'tasks', id, patch); }); };
    [].slice.call(document.querySelectorAll('#sheetin [data-ck]')).forEach(function (b) {
      b.onclick = function () { var i = +b.dataset.ck, ck = (t.checklist || []).map(function (x) { return { t: x.t, d: x.d }; }); ck[i].d = !ck[i].d; t.checklist = ck; b.classList.toggle('on', ck[i].d); save({ checklist: ck }).then(function () { reopen(true); }); };
    });
    var add = $('#ckadd'); if (add) { var go = function () { var v = f('#fck').trim(); if (!v) return; var ck = (t.checklist || []).concat([{ t: v.slice(0, 120), d: false }]); save({ checklist: ck }).then(function () { reopen(true); }); }; add.onclick = go; $('#fck').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } }; }
    [].slice.call(document.querySelectorAll('#sheetin [data-lkdel]')).forEach(function (b) { b.onclick = function () { var lk = (t.links || []).slice(); lk.splice(+b.dataset.lkdel, 1); save({ links: lk }).then(function () { reopen(true); }); }; });
    var la = $('#lkadd'); if (la) la.onclick = function () { var u = f('#flu').trim(); if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u; if (!goodUrl(u)) { toast(T('a.badurl')); return $('#flu').focus(); } var lk = (t.links || []).concat([{ n: '', u: u }]); save({ links: lk }).then(function () { reopen(true); }); };
  }
  function taskDetail(id) {
    var t = D.tasks.filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var cm = D.task_comments.filter(function (c) { return c.task_id === id; }).sort(function (a, b) { return a.created_at.localeCompare(b.created_at); });
    var canSt = isMgr() || t.assigned_to === me.id || t.created_by === me.id;
    var members = profiles.filter(function (p) { return p.id !== t.created_by; });
    var team = t.team ? '<div class="ack">' + members.map(function (p) { return '<span class="' + (acked(t, p.id) ? 'y' : '') + '">' + (acked(t, p.id) ? '✓ ' : '') + esc(p.name || p.email) + '</span>'; }).join('') + '</div>' + (t.created_by !== me.id && !acked(t, me.id) ? '<button class="btn ok" id="ack" style="width:100%;margin-bottom:10px">' + T('ack.mine') + '</button>' : '') : '';
    openSheet('<h2>' + esc(t.title) + '</h2><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">' + (t.client_id ? '<button class="pk on" data-client="' + t.client_id + '">' + (kitLogoUrl(t.client_id) ? '<img class="kav" src="' + esc(kitLogoUrl(t.client_id)) + '" alt="" referrerpolicy="no-referrer">' : '<b>' + esc(kitInitial(t.client_id)) + '</b>') + '<span>' + esc(clientName(t.client_id)) + '<small>' + esc(kitSummary(t.client_id)) + '</small></span></button>' : '') + (t.team ? '<span class="pill">' + (t.team_id ? esc(teamLabel(t.team_id)) : T('whole')) + '</span>' : '') + (t.drive_link ? '<a class="pill" href="' + esc(t.drive_link) + '" target="_blank" rel="noopener">Drive ↗</a>' : '') + (t.estimate_value != null ? '<span class="pill">' + esc(String(t.estimate_value)) + ' ' + (t.estimate_unit === 'hours' ? L('h', 'ساعة') : L('d', 'يوم')) + '</span>' : '') + (t.due_time ? '<span class="pill" dir="ltr">' + esc(String(t.due_time).slice(0, 5)) + '</span>' : '') + pill(t.status, T('st.' + t.status)) + pill(t.priority, T('pr.' + t.priority)) + (isLate(t) ? pill('urgent', T('overdue')) : '') + '</div><p style="color:var(--ash)">' + T('from.admin') + ': ' + esc(nameOf(t.created_by)) + ' · ' + (t.team ? T('whole') : t.assigned_to ? T('to') + ': ' + esc(nameOf(t.assigned_to)) : '') + (t.due_date ? ' · ' + I18N.date(t.due_date) : '') + '</p><p>' + esc(t.description) + '</p>' + team + checklistBlock(t, canSt) + linksBlock(t, canSt) +
      '<div id="vlist"></div>' + voiceBox('vb2') +
      (canSt ? '<label class="fld"><span>' + T('f.status') + '</span><select id="fs">' + options(['todo', 'in_progress', 'done'], 'st.', t.status) + '</select></label>' : '') +
      (canSt ? timeBlock(t) : '') +
      '<h2>' + T('comments') + '</h2>' + (cm.length ? cm.map(function (c) { return '<div class="cm"><small>' + esc(nameOf(c.user_id)) + ' · ' + I18N.ago(c.created_at) + '</small><div>' + esc(c.body) + '</div></div>'; }).join('') : '<div class="empty" style="padding:8px">' + T('none') + '</div>') +
      '<div class="row" style="margin-top:10px"><input id="fcm" placeholder="' + T('comment.ph') + '"><button class="btn" id="cmok">' + T('send') + '</button></div>' + (isMgr() ? '<div class="acts"><button class="btn" id="ted">' + T('edit') + '</button><button class="btn ghost danger" id="tdel">' + T('delete') + '</button></div>' : ''));
    var tb = document.querySelector('#sheetin [data-tmr]'); if (tb) tb.onclick = function () { toggleTimer(t).then(function () { taskDetail(id); }); };
    var others = function () { return [t.created_by, t.assigned_to].concat(t.team ? allIds() : []); };
    bindTaskExtras(t, id, canSt, function (keep) { var y = $('#sheet').scrollTop; taskDetail(id); if (keep) $('#sheet').scrollTop = y; });
    Store.where('voice_notes', 'task_id', id).then(function (rows) {
      var box = $('#vlist'); if (!box || !rows.length) return;
      box.innerHTML = '<h2>' + T('voice.h') + '</h2>';
      rows.forEach(function (v) { var d = document.createElement('div'); d.className = 'cm'; var sm = document.createElement('small'); sm.textContent = nameOf(v.user_id) + ' · ' + I18N.ago(v.created_at) + ' · ' + fmt(v.secs || 0); var au = document.createElement('audio'); au.controls = true; au.preload = 'none'; au.src = v.audio; d.appendChild(sm); d.appendChild(wave(v.id || v.created_at)); d.appendChild(au); box.appendChild(d); });
    }).catch(function () {});
    bindVoice('vb2', function (r) { act(async function () { await Store.insert('voice_notes', { task_id: id, audio: r.data, secs: r.secs }); await notify(others(), 'task_comment', 'tasks', t.title); }).then(function () { taskDetail(id); }); });
    var s = $('#fs'); if (s) s.onchange = function () { act(async function () { await Store.update('tasks', id, { status: s.value }); if (s.value === 'done') { window.__fx = 1; await notify([t.created_by], 'task_done', 'tasks', t.title); } }, 'saved').then(function () { taskDetail(id); }); };
    if ($('#ack')) $('#ack').onclick = function () { act(async function () { await Store.insert('task_ack', { task_id: id }); await notify([t.created_by], 'task_ack', 'tasks', t.title); }, 'ack.ok').then(function () { taskDetail(id); }); };
    $('#cmok').onclick = function () { var b = f('#fcm').trim(); if (!b) return; act(async function () { await Store.insert('task_comments', { task_id: id, body: b }); await notify(others(), 'task_comment', 'tasks', t.title); }).then(function () { taskDetail(id); }); };
    if ($('#ted')) $('#ted').onclick = function () { newTask(null, t); };
    if ($('#tdel')) $('#tdel').onclick = function () { act(function () { return delOk().then(function () { return Store.remove('tasks', id); }); }, 'saved').then(function (ok) { if (ok) closeSheet(); }); };
  }
  function newLeave() {
    var today = new Date().toISOString().slice(0, 10);
    openSheet('<h2>' + T('new.leave') + '</h2><label class="fld"><span>' + T('f.type') + '</span><select id="fl">' + options(['annual', 'sick', 'unpaid', 'emergency'], 'lt.', 'annual') + '</select></label><div class="two"><label class="fld"><span>' + T('f.from') + '</span><input id="fa" type="date" value="' + today + '" dir="ltr"></label><label class="fld"><span>' + T('f.to') + '</span><input id="fb" type="date" value="' + today + '" dir="ltr"></label></div><label class="fld"><span>' + T('f.reason') + '</span><textarea id="fr"></textarea></label><p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('send') + '</button>');
    $('#ok').onclick = async function () {
      var a = f('#fa'), b = f('#fb'), err = $('#ferr'); if (!a || !b || b < a) { err.textContent = T('baddates'); return; }
      var clash = D.leaves.some(function (l) { return l.user_id === me.id && (l.status === 'pending' || l.status === 'approved') && !(b < l.start_date || a > l.end_date); });
      if (clash) { err.textContent = T('overlap'); return; }
      var lt = f('#fl'); var ok = await act(async function () { await Store.insert('leaves', { type: lt, start_date: a, end_date: b, days: daysBetween(a, b), reason: f('#fr'), status: 'pending' }); await notify(admins(), 'leave_req', 'leaves', lt); }, 'sent'); if (ok) { closeSheet(); goto(ORDER.indexOf('leaves')); }
    };
  }
  function decideButtons(kind, id, row, yes, no, yesCls) {
    return (isMgr() && row.status === 'pending' ? '<label class="fld"><span>' + T('note') + '</span><input id="fn"></label><div class="acts"><button class="btn ok" id="dy">' + T(yes) + '</button><button class="btn danger" id="dn">' + T(no) + '</button></div>' : '') +
      (row.user_id === me.id && row.status === 'pending' ? '<div class="acts"><button class="btn" id="dc">' + T(kind === 'leaves' ? 'cancelreq' : 'withdraw') + '</button></div>' : '');
  }
  function wireDecide(kind, id, yesSt, noSt, selfSt, reopen) {
    var go = function (st) { return function () { var row = D[kind].filter(function (x) { return x.id === id; })[0], note = f('#fn'); act(async function () { await Store.update(kind, id, { status: st, decided_by: me.id, decision_note: note }); await logDecision(kind, row, st, note); }, 'saved').then(closeSheet); }; };
    if ($('#dy')) { $('#dy').onclick = go(yesSt); $('#dn').onclick = go(noSt); }
    if ($('#dc')) $('#dc').onclick = function () { act(function () { return Store.update(kind, id, { status: selfSt }); }, 'saved').then(closeSheet); };
  }
  function leaveDetail(id) {
    var l = D.leaves.filter(function (x) { return x.id === id; })[0]; if (!l) return;
    openSheet('<h2>' + T('lt.' + l.type) + ' · ' + l.days + ' ' + (I18N.lang === 'ar' ? T('dayn') : (Number(l.days) === 1 ? 'day' : 'days')) + '</h2><div style="margin-bottom:8px">' + pill(l.status, T('ls.' + l.status)) + '</div><p style="color:var(--ash)">' + esc(nameOf(l.user_id)) + '</p><p dir="ltr" style="text-align:start">' + I18N.date(l.start_date) + ' → ' + I18N.date(l.end_date) + '</p><p>' + esc(l.reason) + '</p>' + (l.decision_note ? '<p class="cm">' + esc(l.decision_note) + '</p>' : '') + decideButtons('leaves', id, l, 'approve', 'reject'));
    wireDecide('leaves', id, 'approved', 'rejected', 'cancelled');
  }
  function newResign() {
    var d = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    openSheet('<h2>' + T('new.resign') + '</h2><p class="sub">' + T('resign.warn') + '</p><label class="fld"><span>' + T('f.lastday') + '</span><input id="fa" type="date" value="' + d + '" dir="ltr"></label><label class="fld"><span>' + T('f.reason') + '</span><textarea id="fr"></textarea></label><button class="btn big" id="ok">' + T('send') + '</button>');
    $('#ok').onclick = function () {
      openSheet('<h2>' + T('resign.confirm') + '</h2><div class="acts"><button class="btn danger" id="yes">' + T('resign.yes') + '</button><button class="btn" id="no">' + T('cancel') + '</button></div>');
      var last = d, reason = ''; last = null;
    };
    $('#ok').onclick = function () {
      var last = f('#fa'), reason = f('#fr'); if (!last) return;
      openSheet('<h2>' + T('resign.confirm') + '</h2><p class="sub">' + T('resign.last') + ': ' + I18N.date(last) + '</p><div class="acts"><button class="btn danger" id="yes">' + T('resign.yes') + '</button><button class="btn" id="no">' + T('cancel') + '</button></div>');
      $('#no').onclick = closeSheet;
      $('#yes').onclick = async function () { var ok = await act(async function () { await Store.insert('resignations', { last_day: last, reason: reason, status: 'pending' }); await notify(admins(), 'resign_req', 'resign', ''); }, 'sent'); if (ok) { closeSheet(); goto(ORDER.indexOf('resign')); } };
    };
  }
  function resignDetail(id) {
    var r = D.resignations.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    openSheet('<h2>' + T('resign') + '</h2><div style="margin-bottom:8px">' + pill(r.status, T('rs.' + r.status)) + '</div><p style="color:var(--ash)">' + esc(nameOf(r.user_id)) + '</p><p>' + T('resign.last') + ': ' + I18N.date(r.last_day) + '</p><p>' + esc(r.reason) + '</p>' + (r.decision_note ? '<p class="cm">' + esc(r.decision_note) + '</p>' : '') + decideButtons('resignations', id, r, 'accept', 'reject'));
    wireDecide('resignations', id, 'accepted', 'rejected', 'withdrawn');
  }
  function clientForm(c) {
    if (!isMgr()) return;
    c = c || {};
    openSheet('<h2>' + T(c.id ? 'edit' : 'new.client') + '</h2><label class="fld"><span>' + T('f.name') + '</span><input id="fn1" value="' + esc(c.name) + '"></label><div class="two"><label class="fld"><span>' + T('f.contact') + '</span><input id="fc1" value="' + esc(c.contact) + '"></label><label class="fld"><span>' + T('f.phone') + '</span><input id="fp1" type="tel" dir="ltr" value="' + esc(c.phone) + '"></label></div><div class="two"><label class="fld"><span>' + T('f.email') + '</span><input id="fe1" dir="ltr" value="' + esc(c.email) + '"></label><label class="fld"><span>' + T('f.status') + '</span><select id="fs1">' + options(['lead', 'active', 'paused', 'closed'], 'cs.', c.status || 'lead') + '</select></label></div><label class="fld"><span>' + T('f.notes') + '</span><textarea id="fno">' + esc(c.notes) + '</textarea></label><button class="btn big" id="ok">' + T('save') + '</button>' + (c.id && isAdm() ? '<button class="btn ghost danger" id="del">' + T('delete') + '</button>' : ''));
    $('#ok').onclick = async function () {
      if (!f('#fn1').trim()) return $('#fn1').focus();
      var row = { name: f('#fn1').trim(), contact: f('#fc1'), phone: f('#fp1'), email: f('#fe1'), status: f('#fs1'), notes: f('#fno') };
      var ok = await act(function () { return c.id ? Store.update('clients', c.id, row) : Store.insert('clients', row); }, 'saved'); if (ok) { closeSheet(); if (ORDER[cur] !== 'clients') goto(ORDER.indexOf('clients')); }
    };
    if ($('#del')) $('#del').onclick = function () { act(function () { return delOk().then(function () { return Store.remove('clients', c.id); }); }, 'saved').then(function (ok) { if (ok) closeSheet(); }); };
  }
  function clientDetail(id) {
    var c = D.clients.filter(function (x) { return x.id === id; })[0]; if (!c) return;
    var ph = (c.phone || '').replace(/[^\d+]/g, ''), wa = ph.replace(/^\+/, '');
    openSheet('<h2>' + esc(c.name) + '</h2><div style="margin-bottom:8px">' + pill(c.status, T('cs.' + c.status)) + '</div>' + (c.contact ? '<p>' + esc(c.contact) + '</p>' : '') + (c.email ? '<p dir="ltr" style="text-align:start">' + esc(c.email) + '</p>' : '') + (c.notes ? '<p style="color:var(--ash)">' + esc(c.notes) + '</p>' : '') +
      '<div class="acts">' + (ph ? '<a class="btn" href="tel:' + esc(ph) + '">' + T('f.phone') + '</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/' + esc(wa) + '">WhatsApp</a>' : '') + (isMgr() ? '<button class="btn" id="ed">' + T('edit') + '</button>' : '') + '</div>' + platformBlock(c) + '<div id="kitwrap"></div>' +
      teamBlock(c) + scopeBlock(c) + contentBlock(c) + meetBlock(c) + clientTimeBlock(c) + payBlock(c) + linksBlock(c, isMgr() || c.created_by === me.id, true) + notesBlock(c) + '<button class="btn big" id="cwrep" style="margin-top:16px">' + L('Weekly report', 'تقرير الأسبوع') + '</button>' +
      '<h2>' + T('cl.members') + '</h2>' + (function () { var ms = membersOf(id); return (ms.length ? '<div class="avl">' + ms.map(function (p) { return '<button class="pk on" data-prof="' + p.id + '">' + avatar(p) + '<span>' + esc(p.name || p.email) + '<small>' + teamLabel(p.team) + '</small></span></button>'; }).join('') + '</div>' : '<div class="calnone">' + T('cl.nomem') + '</div>') + (isMgr() ? '<button class="btn" data-cmopen="' + id + '" style="margin-top:10px">' + T('cl.manage') + '</button>' : ''); })() +
      '<h2>' + T('cl.tasks') + '</h2>' + (function () { var ts = D.tasks.filter(function (t) { return t.client_id === id; }); return (ts.length ? ts.map(function (t) { return '<button class="item" data-task="' + t.id + '"><div class="t">' + esc(t.title) + '</div><div class="m">' + pill(t.status, T('st.' + t.status)) + '<span>' + esc(t.team ? T('whole') : nameOf(t.assigned_to)) + '</span>' + (t.due_date ? '<span>' + I18N.date(t.due_date) + '</span>' : '') + '</div></button>'; }).join('') : '<div class="calnone">' + T('cl.notask') + '</div>') + (isMgr() ? '<button class="btn" data-newtask="' + id + '" style="margin-top:10px">' + T('cl.addtask') + '</button>' : ''); })());
    if ($('#ed')) $('#ed').onclick = function () { clientForm(c); };
    bindPlatforms(c, id);
    kitMount(id, { editable: true });
    bindTaskExtras(c, id, isMgr() || c.created_by === me.id, function (keep) { var y = $('#sheet').scrollTop; clientDetail(id); if (keep) $('#sheet').scrollTop = y; }, 'clients');
    if ($('#cwrep')) $('#cwrep').onclick = function () { clientWeekly(c); };
    bindMeet(c, function (keep) { var y = $('#sheet').scrollTop; clientDetail(id); if (keep) $('#sheet').scrollTop = y; });
    bindContent(c, function (keep) { var y = $('#sheet').scrollTop; clientDetail(id); if (keep) $('#sheet').scrollTop = y; });
    bindScope(c, function (keep) { var y = $('#sheet').scrollTop; clientDetail(id); if (keep) $('#sheet').scrollTop = y; });
    bindPay(c, function (keep) { var y = $('#sheet').scrollTop; clientDetail(id); if (keep) $('#sheet').scrollTop = y; });
    var na = $('#cnadd'); if (na) { var gon = function () { var v = f('#fcn').trim(); if (!v) return; act(function () { return Store.insert('client_notes', { client_id: id, body: v.slice(0, 600) }); }).then(function () { var y = $('#sheet').scrollTop; clientDetail(id); $('#sheet').scrollTop = y; }); }; na.onclick = gon; $('#fcn').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); gon(); } }; }
    [].slice.call(document.querySelectorAll('#sheetin [data-cndel]')).forEach(function (b) { b.onclick = function () { act(function () { return delOk().then(function () { return Store.remove('client_notes', b.dataset.cndel); }); }).then(function () { clientDetail(id); }); }; });
  }


  /* ---------- expenses and advances ---------- */
  function money(n) { var v = Number(n || 0); var s = v.toLocaleString(I18N.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US'); return s + ' ' + T('e.cur'); }
  V.expenses = function () {
    var rows = mineOrAll(D.expenses), pend = rows.filter(function (r) { return r.status === 'pending'; }).length;
    var tot = rows.filter(function (r) { return r.status === 'approved' || r.status === 'settled'; }).reduce(function (s, r) { return s + Number(r.amount || 0); }, 0);
    var h = '<h1>' + T('expenses') + '</h1><p class="sub">' + T('e.intro') + '</p>' + scopeBar();
    h += '<div class="two3"><div class="kpi red"><b>' + pend + '</b><span>' + T('ls.pending') + '</span></div><div class="kpi"><b>' + money(tot) + '</b><span>' + T('ls.approved') + '</span></div></div>';
    h += '<button class="btn" data-new="expense" style="margin:4px 0 14px">' + T('new.expense') + '</button>';
    h += rows.length ? rows.map(function (r) { return '<button class="item" data-expense="' + r.id + '"><div class="t">' + money(r.amount) + ' · ' + T('e.' + r.kind) + '</div><div class="m">' + pill(r.status, T('ls.' + r.status)) + '<span>' + esc(nameOf(r.user_id)) + '</span><span>' + I18N.ago(r.created_at) + '</span></div></button>'; }).join('') : EMPTY();
    return h;
  };
  function newExpense() {
    openSheet('<h2>' + T('new.expense') + '</h2><label class="fld"><span>' + T('e.kind') + '</span><select id="fk">' + options(['expense', 'advance'], 'e.', 'expense') + '</select></label><label class="fld"><span>' + T('e.amount') + '</span><input id="fm" type="number" inputmode="decimal" min="1" step="any" dir="ltr"></label><label class="fld"><span>' + T('e.note') + '</span><textarea id="fr"></textarea></label><p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('send') + '</button>');
    $('#ok').onclick = async function () {
      var amt = parseFloat(f('#fm')); if (!(amt > 0) || amt > 1000000) { $('#ferr').textContent = T('e.badamt'); return; }
      var k = f('#fk'), note = f('#fr');
      var ok = await act(async function () { await Store.insert('expenses', { kind: k, amount: amt, note: note, status: 'pending' }); await notify(admins(), 'expense_req', 'expenses', ''); }, 'sent'); if (ok) { closeSheet(); goto(ORDER.indexOf('expenses')); }
    };
  }
  function expenseDetail(id) {
    var r = D.expenses.filter(function (x) { return x.id === id; })[0]; if (!r) return;
    openSheet('<h2>' + money(r.amount) + ' · ' + T('e.' + r.kind) + '</h2><div style="margin-bottom:8px">' + pill(r.status, T('ls.' + r.status)) + '</div><p style="color:var(--ash)">' + esc(nameOf(r.user_id)) + '</p><p>' + esc(r.note) + '</p>' + (r.decision_note ? '<p class="cm">' + esc(r.decision_note) + '</p>' : '') + decideButtons('expenses', id, r, 'approve', 'reject') + (isMgr() && r.status === 'approved' ? '<div class="acts"><button class="btn" id="dset">' + T('e.settle') + '</button></div>' : ''));
    wireDecide('expenses', id, 'approved', 'rejected', 'cancelled');
    if ($('#dset')) $('#dset').onclick = function () { act(async function () { await Store.update('expenses', id, { status: 'settled' }); await logDecision('expenses', r, 'settled', ''); }, 'saved').then(closeSheet); };
  }

  /* ---------- asset library (links; company assets are admin only) ---------- */
  function isAdm() { return me && me.role === 'admin'; }
  V.assets = function () {
    var rows = D.assets.filter(function (x) { return x.scope === 'client' || isAdm(); });
    var h = '<h1>' + T('assets') + '</h1><p class="sub">' + T('a.intro') + '</p><button class="btn" data-new="asset" style="margin-bottom:14px">' + T('new.asset') + '</button>';
    ['company', 'client'].forEach(function (sc) {
      var list = rows.filter(function (x) { return x.scope === sc; }); if (!list.length) return;
      h += '<h2 style="margin:18px 0 8px;font-size:15px;color:var(--mut)">' + T('a.' + sc) + '</h2>';
      h += list.map(function (x) { var c = D.clients.filter(function (k) { return k.id === x.client_id; })[0]; return '<button class="item" data-asset="' + x.id + '"><div class="t">' + esc(x.name) + '</div><div class="m">' + (c ? '<span>' + esc(c.name) + '</span>' : '') + '<span>' + I18N.ago(x.created_at) + '</span></div></button>'; }).join('');
    });
    return rows.length ? h : h + EMPTY();
  };
  function newAsset() {
    var scopes = isAdm() ? ['client', 'company'] : ['client'];
    openSheet('<h2>' + T('new.asset') + '</h2><label class="fld"><span>' + T('a.scope') + '</span><select id="fs">' + options(scopes, 'a.', 'client') + '</select></label><label class="fld"><span>' + T('a.client.pick') + '</span><select id="fc">' + D.clients.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '</option>'; }).join('') + '</select></label><label class="fld"><span>' + T('a.name') + '</span><input id="fnm"></label><label class="fld"><span>' + T('a.url') + '</span><input id="fu" type="url" dir="ltr" placeholder="https://"></label><label class="fld"><span>' + T('e.note') + '</span><textarea id="fr"></textarea></label><p class="err" id="ferr"></p><button class="btn big" id="ok">' + T('save') + '</button>');
    $('#ok').onclick = async function () {
      var nm = f('#fnm'), u = f('#fu'), sc = f('#fs'); if (!nm || !/^https:\/\/\S+$/i.test(u)) { $('#ferr').textContent = T('a.badurl'); return; }
      if (sc === 'company' && !isAdm()) return;
      var ok = await act(function () { return Store.insert('assets', { scope: sc, client_id: sc === 'client' ? (f('#fc') || null) : null, name: nm, url: u, note: f('#fr') }); }, 'saved'); if (ok) { closeSheet(); goto(ORDER.indexOf('assets')); }
    };
  }
  function assetDetail(id) {
    var x = D.assets.filter(function (r) { return r.id === id; })[0]; if (!x || (x.scope === 'company' && !isAdm())) return;
    var safe = /^https:\/\//i.test(x.url) ? x.url : '#';
    openSheet('<h2>' + esc(x.name) + '</h2><p style="color:var(--ash)">' + T('a.' + x.scope) + ' · ' + esc(nameOf(x.user_id)) + '</p><p>' + esc(x.note) + '</p><a class="btn big" href="' + esc(safe) + '" target="_blank" rel="noopener noreferrer" style="display:block;text-align:center;text-decoration:none">' + T('a.open') + '</a>' + (isAdm() || x.user_id === me.id ? '<div class="acts"><button class="btn danger" id="adel">' + T('delete') + '</button></div>' : ''));
    if ($('#adel')) $('#adel').onclick = function () { act(function () { return delOk().then(function () { return Store.remove('assets', id); }); }, 'saved').then(function (ok) { if (ok) closeSheet(); }); };
  }

  /* ---------- events ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-scope],[data-f],[data-go],[data-task],[data-leave],[data-client],[data-mat],[data-chat],[data-acc],[data-resign],[data-expense],[data-asset],[data-new],[data-role],[data-prof],[data-act],[data-nref],[data-pickstar],[data-cal],[data-cm],[data-cmp],[data-cmopen],[data-cmdone],[data-newtask],[data-setrole],[data-dis],[data-disgo],[data-tdel2],[data-staff],[data-sec],[data-snt],[data-ackview],[data-ptuser],[data-ptrule],[data-ptruledel]'); if (!t) return;
    var d = t.dataset;
    if (d.scope) { scope = d.scope; render(0); }
    else if (d.f) { var p = d.f.split(':'); filters[p[0]] = p[1]; render(0); }
    else if (d.chat) chatOpen(d.chat);
    else if (d.acc) { var qa = d.acc.split(':'); t.disabled = true; act(function () { return Store.decideAccount(qa[0], qa[1] === '1'); }, 'saved').then(function (ok) { if (ok) { var left = pendReq(); if (left) accSheet(); else closeSheet(); } else accSheet(); }); }
    else if (d.go) goto(ORDER.indexOf(d.go));
    else if (d.task) taskDetail(d.task);
    else if (d.leave) leaveDetail(d.leave);
    else if (d.mat) matSheet(d.mat);
    else if (d.client) clientDetail(d.client);
    else if (d.resign) resignDetail(d.resign);
    else if (d.expense) expenseDetail(d.expense);
    else if (d.asset) assetDetail(d.asset);
    else if (d.new === 'resign') newResign();
    else if (d.new === 'expense') newExpense();
    else if (d.new === 'asset') newAsset();
    else if (d.prof) profileSheet(d.prof);
    else if (d.pickstar) pickStar(d.pickstar);
    else if (d.cal) { if (d.cal === 'prev') calM = new Date(calM.getFullYear(), calM.getMonth() - 1, 1); else if (d.cal === 'next') calM = new Date(calM.getFullYear(), calM.getMonth() + 1, 1); else calDay = d.cal.slice(4); render(0); }
    else if (d.cm) { var q = d.cm.split(':'); toggleMember(q[0], q[1]); }
    else if (d.setrole) { var sr = d.setrole.split(':'); act(function () { return Store.update('profiles', sr[0], { role: sr[1] }); }, 'saved').then(function () { profileSheet(sr[0]); }); }
    else if (d.dis && d.dis.split(':')[1] === '1') { var xp = profiles.filter(function (x) { return x.id === d.dis.split(':')[0]; })[0]; if (xp) openSheet('<h2>' + L('Remove ', 'طرد ') + esc(xp.name || xp.email) + '</h2><p class="sub">' + L('The account closes now and this person cannot sign in. Their tasks, attendance, payroll and requests all stay exactly as they are. You can bring them back any time.', 'الحساب بيتقفل دلوقتي والشخص ده مش هيقدر يدخل. المهام والحضور والمرتبات والطلبات بتاعته كلها بتفضل زي ما هي. تقدر ترجّعه في أي وقت.') + '</p><div class="acts"><button class="btn danger" data-disgo="' + xp.id + '">' + L('Remove', 'طرد') + '</button><button class="btn ghost" data-prof="' + xp.id + '">' + T('cancel') + '</button></div>'); }
    else if (d.staff) staffSheet(d.staff);
    else if (d.sec) { var sb = $('#sec-' + d.sec); if (sb) { var was = sb.hidden; [].slice.call(document.querySelectorAll('#sheetin [id^="sec-"]')).forEach(function (x) { x.hidden = true; }); sb.hidden = !was; if (was) sb.scrollIntoView({ block: 'nearest' }); } }
    else if (d.snt) newTask(null, null, d.snt);
    else if (d.tdel2) teamRemove(d.tdel2);
    else if (d.disgo) { t.disabled = true; act(function () { return Store.setDisabled(d.disgo, true); }, 'saved').then(function (ok) { if (ok) profileSheet(d.disgo); else t.disabled = false; }); }
    else if (d.dis) { var qd = d.dis.split(':'), dis = qd[1] === '1'; t.disabled = true; act(function () { return Store.setDisabled(qd[0], dis); }, 'saved').then(function (ok) { if (ok) profileSheet(qd[0]); }); }
    else if (d.cmp) { var q2 = d.cmp.split(':'); toggleMemberFromProfile(q2[0], q2[1]); }
    else if (d.cmopen) clientTeamSheet(d.cmopen);
    else if (d.cmdone) clientDetail(d.cmdone);
    else if (d.newtask) newTask(d.newtask);
    else if (d.act === 'teams') teamsSheet();
    else if (/^clr:/.test(d.act || '')) clearSheet(d.act.slice(4));
    else if (d.act === 'bcast') bcastSheet();
    else if (d.ackview) ackSheet(d.ackview);
    else if (d.act === 'star') starSheet();
    else if (d.act === 'gsearch') searchSheet();
    else if (d.act === 'attday') attDaySheet();
    else if (d.act === 'attall') attAll();
    else if (d.act === 'newemp') addEmpSheet();
    else if (d.act === 'accreq') accSheet();
    else if (d.act === 'chsend') chatSend();
    else if (d.act === 'chback') goto(ORDER.indexOf('home'));
    else if (d.act === 'chlist') closeSheet();
    else if (d.act === 'csv') exportCSV();
    else if (d.act === 'report') reportSheet();
    else if (d.act === 'log') logSheet();
    else if (d.act === 'actlog') actLogSheet();
    else if (d.act === 'payroll') { payrollSheet(); }
    else if (d.act === 'paymonth') { payMonth = d.m; payrollSheet(); }
    else if (d.act === 'payedit') payEdit(d.u);
    else if (d.act === 'ptsmonth') { ptsMonth = d.m; PTS.err = ''; PTS.month = null; PTS.at = 0; if (inPanel && ORDER[cur] === 'points') { render(0); ptsFetch(true); } }
    else if (d.act === 'ptsretry') { PTS.err = ''; PTS.month = null; ptsFetch(true); render(0); }
    else if (d.act === 'ptsrules') ptsRulesSheet();
    else if (d.act === 'ptsmanual') ptsManualSheet();
    else if (d.ptuser) ptsPersonSheet(d.ptuser);
    else if (d.ptrule) ptsRuleForm(d.ptrule);
    else if (d.ptruledel) ptsRuleDelete(d.ptruledel);
    else if (d.nref) { closeSheet(); goto(ORDER.indexOf(d.nref)); }
  });
  document.addEventListener('input', function (e) { if (e.target.id === 'q') { filters.q = e.target.value; var pos = e.target.selectionStart; render(0); var q = $('#q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) {} } } });
  document.addEventListener('change', function (e) { if (e.target.dataset && e.target.dataset.pjob !== undefined) { var ju = e.target.dataset.pjob, jv = e.target.value.replace(/\s+/g, ' ').trim().slice(0, 60), jo = profiles.filter(function (x) { return x.id === ju; })[0]; if (!jo || jv === (jo.job_title || '')) return; act(function () { return Store.update('profiles', ju, { job_title: jv || null }); }, 'saved').then(function () { profileSheet(ju); }); return; } if (e.target.dataset && e.target.dataset.tname !== undefined) { teamRename(e.target.dataset.tname, e.target.value); return; } if (e.target.dataset && e.target.dataset.pname !== undefined) { var pu = e.target.dataset.pname, pv = e.target.value.replace(/\s+/g, ' ').trim().slice(0, 60), po = profiles.filter(function (x) { return x.id === pu; })[0]; if (!po || pv === (po.name || '')) return; if (!pv) { toast(L('The name cannot be empty.', 'الاسم مينفعش يبقى فاضي.')); profileSheet(pu); return; } act(function () { return Store.update('profiles', pu, { name: pv }); }, 'saved').then(function () { profileSheet(pu); }); return; } if (e.target.id === 'attd') { attDay = e.target.value; if (!reqDay) reqDay = attDay; render(0); return; } if (e.target.id === 'reqday') { reqDay = e.target.value || reqDay; render(0); return; } if (e.target.id === 'attf') { attFilter = e.target.value; render(0); return; } if (e.target.dataset && e.target.dataset.team !== undefined) { var tu = e.target.dataset.team, tv = e.target.value; act(function () { return Store.setTeam(tu, tv); }, 'saved').then(function () { profileSheet(tu); }); return; } var r = e.target.dataset && e.target.dataset.role; if (r) act(function () { return Store.setRole(r, e.target.value); }, 'saved'); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheetOpen) closeSheet(); });
  $('#stage').addEventListener('click', function (e) { var ab = e.target.closest('#attbtn'); if (ab) return toggleAttend(); if (e.target.closest('#reqsave')) return saveReqTime(); var pwb = e.target.closest('#mpw'); if (pwb) return pwSheet(); var b = e.target.closest('#mlang'), o = e.target.closest('#mout'); if (b) toggleLang(); if (o) logout(); });

  function saveReqTime() {
    var el = $('#reqtime'); if (!el) return;
    var v = from12(el.value || '');
    if (!v) { toast(L('Write the time like 6:00 pm.', 'اكتب الميعاد زي 6:00 م.')); return; }
    var day = reqDay || attDay;
    var b = $('#reqsave'); if (b) { b.disabled = true; }
    Store.saveRequired(day, v).then(function () { return load(); }).then(function () {
      render(0); toast(T('saved'));
    }).catch(function (e) {
      if (b) { b.disabled = false; }
      var msg = (e && e.message) ? String(e.message).slice(0, 140) : '';
      toast(L('Could not save: ', 'معرفتش أحفظ: ') + msg);
      try { console.warn('attendance_required save failed', e); } catch (x) {}
    });
  }
  function pushTokenNow() { try { return window.__shadowsPushToken || localStorage.getItem('shadows.pushToken') || ''; } catch (e) { return window.__shadowsPushToken || ''; } }
  function syncPushToken(drop) {
    try {
      var t = pushTokenNow();
      if (!t || !me || Store.mode !== 'live' || Store.inDemo()) return;
      if (drop) Store.pushDrop(t); else Store.pushSave(t);
    } catch (e) {}
  }
  function toggleAttend() { if (myCheckin()) return; act(function () { return Store.insert('attendance', {}); }, 'att.hi'); }
  function quickAdd() { var id = ORDER[cur]; if (id === 'tasks') newTask(); else if (id === 'leaves') newLeave(); else if (id === 'clients') clientForm(); else if (id === 'materials') matForm(); else if (id === 'resign') newResign(); else if (id === 'expenses') newExpense(); else if (id === 'assets') newAsset(); }
  function toggleLang() { I18N.set(I18N.lang === 'ar' ? 'en' : 'ar'); chrome(); if (me) { render(0); buildMenu(); dset(DI(cur)); } }
  function chrome() { applyText(); if (window.__theme) window.__theme(document.documentElement.getAttribute('data-theme') || 'light'); $('#applang').textContent = T('lang'); $('#authlang').textContent = T('lang'); $('#authgo').textContent = T('auth.go.in'); var rg = $('#reqgo'); if (rg) rg.textContent = T('auth.req.send'); var rr = $('#reqrole'); if (rr) { rr.children[0].textContent = T('role.employee'); rr.children[1].textContent = T('role.admin'); } var d = $('#demobar'); $('#bellt').textContent = T('bell'); $('#mout2').textContent = T('logout'); if (Store.mode === 'demo' && me) { d.hidden = false; d.innerHTML = '<span>' + T('demo.bar') + '</span><button id="dreset">' + T('demo.reset') + '</button>'; $('#dreset').onclick = function () { Store.resetDemo(); location.reload(); }; } else d.hidden = true; }
  function theme(t) { document.documentElement.setAttribute('data-theme', t); try { localStorage.setItem('crm.theme', t); } catch (e) {} [].forEach.call(document.querySelectorAll('meta[name=theme-color]'), function (m) { m.removeAttribute('media'); m.setAttribute('content', t === 'dark' ? '#0E0E10' : '#FFFFFF'); }); var b = $('#apptheme'); if (b) b.textContent = t === 'dark' ? (I18N.lang === 'ar' ? 'الوضع الفاتح' : 'Light mode') : (I18N.lang === 'ar' ? 'الوضع الليلي' : 'Dark mode'); }
  $('#apptheme').onclick = function () { theme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); };
  window.__theme = theme; theme(document.documentElement.getAttribute('data-theme') || 'light');
  $('#applang').onclick = toggleLang; $('#authlang').onclick = toggleLang;

  window.addEventListener('shadows-push-token', function () { syncPushToken(false); });

  /* the wait in the lockout message: "2 minutes" reads wrong in Arabic, so the number carries its own word */
  function lockMsg(m) { m = Math.max(1, Math.round(+m) || 1); var w = I18N.lang === 'ar' ? (m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m + ' دقايق') : (m === 1 ? '1 minute' : m + ' minutes'); return T('auth.locked').replace('{m}', w); }
  /* ---------- auth ---------- */
  $('#authgo').textContent = T('auth.go.in');
  $('#authform').onsubmit = async function (e) {
    e.preventDefault(); var fm = e.target, em = fm.email.value.trim(), pw = fm.password.value, err = $('#autherr'); err.textContent = '';
    if (!em || !pw) { err.textContent = T('auth.fill'); return; }
    try { me = await Store.signIn({ email: em, password: pw }); if (!me) { err.textContent = T('auth.confirm'); return; } try { localStorage.setItem('crm.entered', '1'); } catch (e0) {} enter(); }
    catch (x) { var m = String(x && x.message || x), lk = /^locked:(\d+)/.exec(m);
      if (lk) err.textContent = lockMsg(lk[1]);
      else if (/^bad:(\d+)/.test(m)) { err.textContent = T('auth.bad') + ' ' + T('auth.left').replace('{n}', /^bad:(\d+)/.exec(m)[1]); try { var rst = await Store.accountRequestStatus(em); if (rst === 'pending') err.textContent = T('auth.pending'); else if (rst === 'rejected') err.textContent = T('auth.rejected'); } catch (e2) {} }
      else err.textContent = /banned/i.test(m) ? T('auth.banned') : /bad|invalid/i.test(m) ? T('auth.bad') : /confirm/i.test(m) ? T('auth.confirm') : /invit|database error/i.test(m) ? T('auth.notinvited') : T('auth.err'); }
  };
  $('#demobtn').hidden = false;
  $('#demobtn').onclick = async function () { me = await Store.demoSeed(); enter(); };
  /* ---------- new account request (goes to the admins; active only after approval) ---------- */
  var reqRole = 'employee';
  $('#newaccbtn').onclick = function () { $('#authform').hidden = true; $('#reqform').hidden = false; $('#reqerr').textContent = ''; $('#reqok').textContent = ''; chrome(); };
  $('#reqback').onclick = function () { $('#reqform').hidden = true; $('#authform').hidden = false; };
  $('#reqrole').onclick = function (e) { var b = e.target.closest('[data-r]'); if (!b) return; reqRole = b.dataset.r; [].forEach.call($('#reqrole').children, function (x) { x.classList.toggle('on', x === b); }); };
  $('#reqform').onsubmit = async function (e) {
    e.preventDefault(); var fm = e.target, em = fm.remail.value.trim(), p1 = fm.rpw.value, p2 = fm.rpw2.value, err = $('#reqerr'), ok = $('#reqok');
    err.textContent = ''; ok.textContent = '';
    if (!em || !p1 || !p2) { err.textContent = T('auth.fill'); return; }
    if (p1 !== p2) { err.textContent = T('auth.mismatch'); return; }
    if (p1.length < 8) { err.textContent = T('auth.short8'); return; }
    var btn = $('#reqgo'); btn.disabled = true;
    try { await Store.requestAccount(em, p1, reqRole); fm.reset(); ok.textContent = T('auth.req.sent'); }
    catch (x) { var m = String(x && x.message || x);
      err.textContent = m === 'account_exists' ? T('auth.exists') : m === 'already_pending' ? T('auth.pending') : m === 'short_password' ? T('auth.short8') : T('auth.err'); }
    btn.disabled = false;
  };
  async function logout() { syncPushToken(true); document.body.classList.remove('intro'); Store.realtime.stop(); try { localStorage.removeItem('crm.entered'); } catch (e) {} await Store.signOut(); me = null; inPanel = false; document.body.classList.remove('inpanel'); $('#stage').innerHTML = ''; $('#app').hidden = true; $('#auth').hidden = false; chrome(); }

  /* ---------- first-open gate: notifications + microphone (it can never block the way in) ---------- */
  var gateDenied = {}, GATE_WAIT = 1200;
  function gRace(p, ms, fb) {
    return new Promise(function (res) {
      var done = false, fin = function (v) { if (!done) { done = true; res(v); } };
      setTimeout(function () { fin(fb); }, ms);
      try { Promise.resolve(p).then(fin, function () { fin(fb); }); } catch (e) { fin(fb); }
    });
  }
  function gNotif() {
    try {
      if (window.Android && window.Android.theme) return 'unsupported';
      if (!('Notification' in window) || /; wv\)/.test(navigator.userAgent)) return 'unsupported';
      var p = Notification.permission;
      return p === 'granted' ? 'granted' : p === 'denied' ? 'denied' : 'default';
    } catch (e) { return 'unsupported'; }
  }
  function gMicLocal() { try { return localStorage.getItem('crm.mic') === '1' ? 'granted' : (gateDenied.m ? 'denied' : 'default'); } catch (e) { return 'default'; } }
  function gMic() {
    try { if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return Promise.resolve('unsupported'); } catch (e) { return Promise.resolve('unsupported'); }
    var fb = gMicLocal();
    try {
      if (navigator.permissions && navigator.permissions.query) {
        var q = navigator.permissions.query({ name: 'microphone' }).then(function (p) { return !p || !p.state ? fb : p.state === 'prompt' ? fb : p.state; });
        return gRace(q, GATE_WAIT, fb);
      }
    } catch (e) {}
    return Promise.resolve(fb);
  }
  var gOk = function (s) { return s === 'granted' || s === 'unsupported'; };
  function gateRun() {
    return new Promise(function (resolve) {
      var box = document.createElement('div'); box.id = 'gate'; document.body.appendChild(box);
      var done = false;
      function finish() { if (done) return; done = true; try { box.remove(); } catch (e) {} document.removeEventListener('visibilitychange', paint); window.removeEventListener('focus', paint); try { localStorage.setItem('crm.gate', '1'); } catch (e) {} resolve(true); }
      function how(kind) { return I18N.lang === 'ar' ? 'متقفّل من المتصفح. دوس على القفل جنب العنوان، افتح الأذونات، خلّي ' + (kind === 'n' ? 'الإشعارات' : 'المايك') + ' "سماح"، وبعدين دوس "اتأكد تاني". لو بتستخدم التطبيق: إعدادات الموبايل > التطبيقات > Shadows > الأذونات.' : 'Blocked in your browser. Tap the lock icon next to the address bar, open Permissions, set ' + (kind === 'n' ? 'Notifications' : 'Microphone') + ' to Allow, then tap Check again. In the app: phone Settings > Apps > Shadows > Permissions.'; }
      function row(kind, st) {
        var t = kind === 'n' ? L('Notifications', 'الإشعارات') : L('Microphone', 'المايك'), why = kind === 'n' ? L('So you hear about tasks, decisions and team messages.', 'عشان توصلك المهام والقرارات ورسايل الفريق.') : L('Only when you press record, for voice notes.', 'بس لما تدوس تسجيل، للملاحظات الصوتية.');
        var right = gOk(st) ? '<span class="gok">✓</span>' : st === 'denied' ? '' : '<button class="btn" data-gbtn="' + kind + '">' + L('Allow', 'سماح') + '</button>';
        var inApp = false; try { inApp = !!(window.Android && window.Android.theme); } catch (e) {}
        var note = st === 'denied' ? '<p class="gerr">' + how(kind) + '</p>' : st === 'unsupported' ? '<p class="gerr">' + (kind === 'n' ? (inApp ? L('Notifications are not in the app yet. Everything still shows up inside the app.', 'الإشعارات لسه مش جوّه التطبيق. وكل حاجة بتظهر جوّه التطبيق.') : L('This browser cannot show notifications here. Install the app to the home screen to get them.', 'المتصفح ده مش بيعرض إشعارات هنا. ثبّت التطبيق على الشاشة الرئيسية عشان توصلك.')) : L('This browser cannot record here.', 'المتصفح ده مش بيسجّل هنا.')) + '</p>' : '';
        return '<div class="grow' + (gOk(st) ? ' done' : '') + '"><div class="gt"><b>' + t + '</b><span>' + why + '</span></div>' + right + '</div>' + note;
      }
      async function paint() {
        if (done) return;
        try {
          var n = gNotif(), m = await gMic();
          if (done) return;
          if (gOk(n) && gOk(m)) { finish(); return; }
          var blocked = n === 'denied' || m === 'denied';
          box.innerHTML = '<div class="gbox"><h1>' + L('Two quick things', 'حاجتين سريعين') + '</h1><p class="sub">' + L('Allow both to get the most out of Shadows. You can carry on without them.', 'اسمح بالاتنين عشان تاخد أكتر من Shadows. وتقدر تكمّل من غيرهم.') + '</p>' + row('n', n) + row('m', m) +
            '<p class="gdnd">' + L('Tip: on Android you can also let Shadows through Do Not Disturb in Settings > Notifications > Do Not Disturb > Apps.', 'نصيحة: على أندرويد تقدر كمان تسمح لـ Shadows تعدّي وضع عدم الإزعاج من الإعدادات > الإشعارات > عدم الإزعاج > التطبيقات.') + '</p>' +
            '<button class="btn big" data-gbtn="go" style="width:100%">' + L('Continue', 'كمّل') + '</button>' +
            (blocked ? '<button class="btn ghost" data-gbtn="re" style="width:100%;margin-top:10px">' + L('Check again', 'اتأكد تاني') + '</button>' : '') + '</div>';
        } catch (e) { finish(); }
      }
      box.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-gbtn]'); if (!b || done) return; var k = b.dataset.gbtn;
        if (k === 'go') { finish(); return; }
        if (k === 're') { paint(); return; }
        b.disabled = true;
        if (k === 'n') { try { var r = Notification.requestPermission(); if (r && r.then) await gRace(r, 5000, 'default'); } catch (x) {} }
        else if (k === 'm') {
          try {
            var st = await gRace(navigator.mediaDevices.getUserMedia({ audio: true }), 8000, null);
            if (st && st.getTracks) { st.getTracks().forEach(function (t) { t.stop(); }); gateDenied.m = false; try { localStorage.setItem('crm.mic', '1'); } catch (x) {} }
          } catch (x) { if (x && (x.name === 'NotAllowedError' || x.name === 'SecurityError')) gateDenied.m = true; else if (x && x.name === 'NotFoundError') { gateDenied.m = false; try { localStorage.setItem('crm.mic', '1'); } catch (y) {} } }
        }
        paint();
      });
      document.addEventListener('visibilitychange', paint); window.addEventListener('focus', paint);
      paint();
      setTimeout(paint, 2500);
    });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target && e.target.id === 'chin') { e.preventDefault(); chatSend(); } });
  async function enter() {
    var gateDone = false; try { gateDone = localStorage.getItem('crm.gate') === '1'; } catch (e) {}
    if (Store.mode === 'live' && !gateDone) await gateRun();
    try { localStorage.setItem('crm.entered', '1'); } catch (e) {}
    $('#auth').hidden = true; $('#app').hidden = false; cur = 0; inPanel = false; document.body.classList.remove('inpanel'); $('#stage').innerHTML = '';
    me = Store.me() || me; await load(); me = (profiles.filter(function (p) { return p.id === me.id; })[0]) || me; chrome(); syncPushToken(false);
    if (me && me.role === 'admin') { if (ORDER.indexOf('staff') < 0) ORDER.push('staff'); if (DIALORD.indexOf('staff') < 0) DIALORD.push('staff'); }
    var items = DIALORD.map(function (id) { return { id: id, label: function () { return T(id); }, sub: function () { return id === 'home' ? '' : id === 'me' ? T('profile') : T('dial.tap'); } }; });
    if (!dial) dial = Dial({ el: $('#dial'), items: items, index: DI(0), onCommit: function (i, d) { var was = cur; cur = ORDER.indexOf(DIALORD[i]); openPanel(was === cur ? 'open' : d); }, onTap: function () { openPanel('open'); }, onDrag: dragFollow, onDragEnd: dragRelease });
    else dset(DI(0));
    eyeState(); alertCheck();
    if (Store.mode === 'live') {
      var dirty = false, busy = false, deb = null;
      var pull = function () {
        if (!me || busy) return;
        if ((sheetOpen && chatView) || (!sheetOpen && inPanel && ORDER[cur] === 'chat' && !isAdm())) { busy = true; load().then(function () { chatPaint(); }).catch(function () {}).then(function () { busy = false; }); return; }
        if (sheetOpen && matView) { busy = true; load().then(function () { if (matView) matSheet(matView); }).catch(function () {}).then(function () { busy = false; }); return; }
        if (sheetOpen) { dirty = true; return; }
        busy = true; dirty = false;
        load().then(function () { bell(); alertCheck(); if (!sheetOpen) render(0); else dirty = true; }).catch(function () {}).then(function () { busy = false; });
      };
      var soon = function () { clearTimeout(deb); deb = setTimeout(pull, 350); };
      Store.realtime.start(soon);
      if (!enter.rt) { enter.rt = 1;
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && me) { Store.realtime.ensure(); soon(); } });
        window.addEventListener('online', function () { Store.realtime.ensure(); soon(); });
        setInterval(function () { if (me && document.visibilityState === 'visible') { if (dirty && !sheetOpen) soon(); else if (!Store.realtime.connected()) soon(); } }, 60000);
      }
    }
    if (Store.mode === 'live' && !enter.poll) enter.poll = setInterval(function () {
      if (!me || document.visibilityState !== 'visible') return;
      Store.list('notifications').then(function (rows) {
        var now = rows.filter(function (n) { return n.user_id === me.id && !n.read; }), had = unread().length;
        if (now.length > had) { load().then(function () { bell(); var n = unread()[0]; if (n) toast(notifText(n)); if (!sheetOpen && !(inPanel && ORDER[cur] === 'chat' && !isAdm())) render(0); else chatPaint(); }); }
        else { D.notifications = rows; bell(); }
      }).catch(function () {});
    }, 20000);
    $('#dialhint').textContent = T('dial.hint'); dset(DI(0)); buildMenu(); startIntro(); setTimeout(function () { $('#dialhint').textContent = ''; }, 6000);
  }

  /* ---------- boot ---------- */
  (async function () {
    chrome();
    var chosen = false, hasTok = false;
    try { chosen = localStorage.getItem('crm.entered') === '1'; } catch (e) {}
    try { hasTok = !!localStorage.getItem('crm.tok'); } catch (e) {}
    /* a saved session always wins: the login screen only shows when there is no session left */
    if (chosen || hasTok) { try { me = await Store.session(); } catch (e) { me = null; } }
    if (me) { try { localStorage.setItem('crm.entered', '1'); } catch (e) {} }
    $('#boot').style.transition = 'opacity .4s'; 
    setTimeout(function () { var b = $('#boot'); if (b) { b.style.opacity = 0; setTimeout(function () { try { b.remove(); } catch (e) {} }, 450); } }, 8000);
    if (me) { try { await enter(); } catch (e) { $('#auth').hidden = false; } } else { $('#auth').hidden = false; }
    $('#boot').style.opacity = 0; setTimeout(function () { $('#boot').remove(); }, 450);
    var av = $('#appver'); if (av) av.textContent = 'v' + BUILD;
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
      /* a new worker posts its build. Reload once, only for a real version change, never under an open sheet. */
      navigator.serviceWorker.addEventListener('message', function (ev) {
        var v = ev.data && ev.data.v;
        if (!v || v === 'shadows-crm-v' + BUILD) return;
        try { if (sessionStorage.getItem('crm.swv') === v) return; sessionStorage.setItem('crm.swv', v); } catch (e) { return; }
        if (sheetOpen) return;
        location.reload();
      });
    }
  })();
})();
