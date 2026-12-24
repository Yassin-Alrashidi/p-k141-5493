/* Shadows CRM - desktop layer (v133).
   Builds the left rail from the same page list the lens wheel uses, and widens the lists that
   read better as cards. Loaded everywhere, but it does nothing unless the window is at least
   1000px wide, so the phone app the team uses today is untouched. */
(function () {
  'use strict';
  var MQ = window.matchMedia('(min-width:1000px)');
  var timer = null;

  var ICON = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
    attend: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    leaves: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    clients: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.2c3 .2 5 2.3 5 5.3"/>',
    salary: '<rect x="3" y="6" width="18" height="12" rx="2.5"/><circle cx="12" cy="12" r="2.6"/><path d="M6.5 12h.01M17.5 12h.01"/>',
    points: '<circle cx="12" cy="9" r="5"/><path d="M8.6 13.2L7 21l5-2.6L17 21l-1.6-7.8"/>',
    inbox: '<path d="M3 13h4.5l1.5 3h6l1.5-3H21"/><path d="M5.2 5h13.6l2.2 8v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5z"/>',
    expenses: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h3"/>',
    assets: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    resign: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5"/><path d="M14 8l4 4-4 4M18 12H9"/>',
    materials: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10.5" r="1.6"/><path d="M4 17l5-4.5 3.5 3L16 12l4.5 4.5"/>',
    staff: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16c.4-1.7 1.7-2.6 3.2-2.6s2.8.9 3.2 2.6M14.5 10h4M14.5 13.5h3"/>',
    chat: '<path d="M12 4c-4.7 0-8.5 3-8.5 6.8 0 2.1 1.2 4 3 5.2L6 20l4.3-2.2c.5.1 1.1.2 1.7.2 4.7 0 8.5-3 8.5-6.9S16.7 4 12 4z"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    bell: '<path d="M18 15v-4a6 6 0 1 0-12 0v4l-2 3h16z"/><path d="M10 21h4"/>',
    theme: '<circle cx="12" cy="12" r="4.2"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>',
    lang: '<circle cx="12" cy="12" r="8.6"/><path d="M3.5 12h17M12 3.4c2.4 2.4 3.6 5.4 3.6 8.6s-1.2 6.2-3.6 8.6c-2.4-2.4-3.6-5.4-3.6-8.6s1.2-6.2 3.6-8.6z"/>',
    out: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4M6 12h9"/>'
  };
  /* only used if the translation file has no entry for a page id */
  var FALLBACK = { home: 'Dashboard', tasks: 'Tasks', attend: 'Attendance', leaves: 'Leaves', clients: 'Clients', materials: 'Materials', chat: 'Chat', expenses: 'Expenses', salary: 'Salary', points: 'Points', inbox: 'Inbox', assets: 'Assets', resign: 'Resignations', me: 'Me', staff: 'Employees' };

  function svg(id, size) {
    return '<svg viewBox="0 0 24 24" width="' + (size || 19) + '" height="' + (size || 19) + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICON[id] || ICON.home) + '</svg>';
  }
  function api() { return window.CRM_DESKTOP_API || null; }

  function rail() {
    var el = document.getElementById('side');
    if (el) return el;
    el = document.createElement('aside');
    el.id = 'side';
    el.setAttribute('aria-label', 'Navigation');
    el.innerHTML =
      '<div class="sbrand"><img src="assets/wordmark.webp" alt="Shadows" width="150" height="19"><small>MEDIA &amp; ADVERTISING</small></div>' +
      '<nav class="snav" id="snav"></nav>' +
      '<div class="sfoot">' +
      '<button class="sbtn" id="sbell" type="button" aria-label="Notifications">' + svg('bell', 17) + '<em id="sbelln" hidden></em></button>' +
      '<button class="sbtn" id="stheme" type="button" aria-label="Theme">' + svg('theme', 17) + '</button>' +
      '<button class="sbtn" id="slang" type="button" aria-label="Language">' + svg('lang', 17) + '</button>' +
      '<button class="sbtn" id="sout" type="button" aria-label="Log out">' + svg('out', 17) + '</button>' +
      '<span class="sver" id="sver"></span></div>';
    document.body.appendChild(el);
    /* the rail borrows the app's own buttons instead of duplicating their logic */
    var pass = { sbell: 'bell', stheme: 'apptheme', slang: 'applang', sout: 'mout2' };
    Object.keys(pass).forEach(function (k) {
      var b = document.getElementById(k);
      if (b) b.onclick = function () { var t = document.getElementById(pass[k]); if (t) t.click(); };
    });
    document.getElementById('snav').onclick = function (e) {
      var b = e.target.closest('.sn'); if (!b) return;
      var a = api(); if (!a) return;
      a.go(+b.getAttribute('data-i'));
    };
    return el;
  }

  /* card lists read better as a grid on a wide screen */
  var GRID = { clients: 1, leaves: 1, expenses: 1, assets: 1, resign: 1, staff: 1, chat: 1, materials: 1 };
  function wrapLists() {
    /* during a page turn two panels are in the stage; the new one is always the last */
    var all = document.querySelectorAll('#stage .panel');
    var p = all.length ? all[all.length - 1] : null;
    if (!p || !GRID[p.getAttribute('data-id')]) return;
    var items = [].slice.call(p.children).filter(function (n) {
      return n.classList && n.classList.contains('item') && !n.classList.contains('note');
    });
    if (items.length < 2) return;
    var g = document.createElement('div');
    g.className = 'dgrid' + (p.getAttribute('data-id') === 'clients' ? ' dclients' : '');
    p.insertBefore(g, items[0]);
    items.forEach(function (n) { g.appendChild(n); });
  }

  function unwrapLists() {
    [].forEach.call(document.querySelectorAll('#stage .panel > .dgrid'), function (g) {
      var p = g.parentNode;
      while (g.firstChild) p.insertBefore(g.firstChild, g);
      g.remove();
    });
  }

  function paint() {
    if (!MQ.matches) { document.body.classList.remove('desk'); unwrapLists(); return; }
    document.body.classList.add('desk');
    var a = api(); if (!a) return;
    rail();
    var order = a.order() || [], cur = a.cur(), h = '';
    for (var i = 0; i < order.length; i++) {
      var id = order[i];
      h += '<button class="sn' + (i === cur ? ' on' : '') + '" type="button" data-i="' + i + '">' +
        svg(id) + '<span>' + (a.label(id) || FALLBACK[id] || id) + '</span></button>';
    }
    var nav = document.getElementById('snav');
    if (nav && nav.innerHTML !== h) nav.innerHTML = h;
    var on = nav && nav.querySelector('.sn.on');
    if (on && on.scrollIntoView) { try { on.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
    var v = document.getElementById('sver'), av = document.getElementById('appver');
    if (v && av) v.textContent = av.textContent;
    var bn = document.getElementById('belln'), sn = document.getElementById('sbelln');
    if (bn && sn) { sn.hidden = bn.hidden; sn.textContent = bn.textContent; }
    wrapLists();
    closeButton();
  }

  /* the drawer needs a visible way out on a desktop */
  function closeButton() {
    var g = document.querySelector('#sheet .grab');
    if (!g || g.dataset.dx) return;
    g.dataset.dx = '1';
    g.textContent = '\u00d7';
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', 'Close');
    g.onclick = function () { var bg = document.getElementById('sheetbg'); if (bg) bg.click(); };
  }

  document.addEventListener('crm:render', function () { try { paint(); } catch (e) {} });
  if (MQ.addEventListener) MQ.addEventListener('change', paint);
  else if (MQ.addListener) MQ.addListener(paint);
  window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(paint, 160); });
  setTimeout(paint, 300);
})();
