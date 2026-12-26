/* Small helpers on top of pages that already work without them.
   Every link and form goes somewhere real with this file removed. */
(function () {
  'use strict';
  var LANG = { js: 'JS/TS', python: 'Python', rust: 'Rust', go: 'Go' };
  var SECTIONS = { validation: 'Validation', db: 'Databases', test: 'Testing', ai: 'AI', web: 'Web frameworks' };
  var LOCAL = { 'colinhacks/zod': 'project.html', 'left-pad/left-pad': 'project-deprecated.html', 'json-schema-org/json-schema-spec': 'project-missing-readings.html' };
  var books = window.NV_BOOKS || [], scales = window.NV_SCALES || {};
  var $ = function (q, el) { return (el || document).querySelector(q); };
  var $$ = function (q, el) { return Array.prototype.slice.call((el || document).querySelectorAll(q)); };
  var find = function (slug) { return books.filter(function (b) { return b.s === slug; })[0]; };
  var nameOf = function (b) { return b.s.split('/')[1]; };
  var pageOf = function (b) { return LOCAL[b.s] || 'package.html?name=' + b.s; };
  var plural = function (n, one, many) { return n + ' ' + (n === 1 ? one : many); };

  function make(tag, cls, kids) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    [].concat(kids === undefined ? [] : kids).forEach(function (k) { if (k !== null) el.append(k); });
    return el;
  }
  function dots(level, of, hidden) {
    var el = make('span', 'nv nv-dots');
    if (hidden) el.setAttribute('aria-hidden', 'true');
    else { el.setAttribute('role', 'img'); el.setAttribute('aria-label', level + ' of ' + of); }
    for (var i = 0; i < of; i++) el.append(make('i', i < level ? 'on' : ''));
    return el;
  }
  function titleSize(name) {
    var n = Math.max.apply(null, name.split('-').map(function (s, i, all) { return s.length + (i < all.length - 1 ? .6 : 0) + (s.match(/[mwA-Z]/g) || []).length * .6; }));
    return n <= 5 ? 'short' : n <= 8 ? 'medium' : n <= 10 ? 'long' : 'longest';
  }
  function book(b, shape) {
    var a = make('a', 'nv nv-' + shape + ' nv-' + b.l);
    a.href = pageOf(b); a.dataset.book = b.s;
    a.setAttribute('aria-label', nameOf(b) + ', ' + LANG[b.l] + ', contributors: ' + scales.contrib[b.c].value);
    if (shape === 'spine') a.append(make('span', '', nameOf(b)));
    else a.append(make('span', 'nv-cover__lang', LANG[b.l]), make('span', 'nv-cover__name nv-cover__name--' + titleSize(nameOf(b)), nameOf(b)), dots(b.c, 4, true));
    return a;
  }
  function shelf(title, note, list, captions) {
    var row = make('div', 'nv-shelf__books', list.map(function (b) { var a = book(b, 'cover'); if (captions) a.classList.add('nv-cover--wide'); return a; }));
    var run = make('div', 'nv-shelf__run', [row, make('div', 'nv-shelf__plank')]);
    if (captions) run.append(make('div', 'nv-shelf__captions', list.map(function (b) { return make('span', '', captions(b)); })));
    var head = make('div', 'nv-shelf__head', [make('h2', '', title)]);
    if (note) head.append(make('span', '', note));
    return make('section', 'nv', [head, make('div', 'nv-shelf__scroll', run)]);
  }
  function fact(label, scale, level) {
    var v = scale ? scale[level] : { value: level }, dd = make('dd', '', v.value || 'No data');
    if (v.level) dd.append(dots(v.level, v.of));
    return make('div', '', [make('dt', '', label), dd]);
  }

  /* Plays a one-off movement again */
  function replay(el, cls) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  function side(name) { var el = make('span', 'nv-cover__side', make('span', '', name)); el.setAttribute('aria-hidden', 'true'); return el; }
  /* What a package page says. The page and an opened book are both built here, so they always match. */
  function nameSize(name) {
    var n = Math.max(name.length / 1.7, Math.max.apply(null, name.split('-').map(function (s) { return s.length; })));
    return 'min(104px, ' + Math.floor(780 / n) + 'px, ' + Math.floor(112 / n) + 'vw)';
  }
  function sheet(b, h1, h2, mine) {
    var own = (window.NV_OWN || {})[b.s], ask = 'Not looked up for this mockup', title = make(h1, 'nv-pkg__name', nameOf(b));
    title.style.fontSize = nameSize(nameOf(b));
    var button = function (text, href, kind) { var a = make('a', 'nv-btn nv-btn--' + kind, text); a.href = href; return make('span', 'nv nv-inline', a); };
    var row = make('div', 'nv-pkg__do', [mine ? null : button('Save', ($('.nv-count') ? 'signed-in.html?book=' : 'sign-in-to-save.html?book=') + b.s, 'primary'), button('Compare with…', 'compare-pick.html?a=' + b.s, 'secondary')]);
    var kind = { validation: 'A validation package', db: 'A database package', test: 'A testing package', ai: 'An AI package', web: 'A web framework', other: 'A utility package' }[b.sec];
    var about = own ? own.about : [['Repository', b.s], ['Section', SECTIONS[b.sec] || 'Utilities'], ['License', b.lic || (b.lic === undefined ? ask : 'No data')], ['Last release', b.last ? scales.last[b.last].value : b.r > 1 ? 'Within 90 days' : ask]];
    var from = { js: ['npm', 'ecosyste.ms'], python: ['PyPI', 'PyPI'], rust: ['crates.io', 'crates.io'], go: ['GitHub', 'pkg.go.dev'] }[b.l], how = make('a', '', 'How we read these'); how.href = 'methodology.html';
    if (own && own.about[0][1] === 'No data') from = ['GitHub', ''];
    var list = [['Maintenance rhythm', 'rhythm', b.r, from[0]], ['Contribution breadth', 'contrib', b.c, 'GitHub'], ['Dependents', 'dep', b.dep, from[1]], ['Response substance', 'resp', b.resp, 'GitHub'], ['Security posture', 'secu', b.secu, 'Scorecard']].map(function (x) {
      var v = x[2] ? scales[x[1]][x[2]] : {}, dt = make('dt', '', [make('b', '', x[0]), make('span', '', v.value ? [v.meaning + '. ', make('em', '', x[3])] : (x[2] === 0 ? 'No source could tell us' : ask) + '.')]), dd = make('dd', '', v.value ? make('div', 'nv-value', v.value) : make('span', 'nv-nodata', 'No data'));
      if (v.level) dd.append(dots(v.level, v.of));
      return make('div', '', [dt, dd]);
    });
    return {
      intro: [make('div', 'nv-pkg__slug', b.s), title, make('p', 'nv-pkg__lead', own ? own.lead : kind + ' for ' + LANG[b.l] + '.'), row, make('dl', 'nv nv-facts', about.map(function (x) { return fact(x[0], null, x[1]); }))],
      readings: [make(h2, 'nv-pkg__head', 'How it’s looked after'), make('p', 'nv-pkg__note', 'Release rhythm was read on ' + b.d + ' December 2026. Dots show where a reading sits on its own scale. They aren’t a grade, and there is no overall score.'), make('dl', 'nv nv-readings', list), make('p', 'nv-pkg__more', how)]
    };
  }
  /* Coming from an opened book: it is already open, so the page doesn’t open it again. */
  try { if (Date.now() - sessionStorage.getItem('nv-still') < 6000 && $('main > .nv-open')) $('main > .nv-open').classList.add('nv-open--still'); sessionStorage.removeItem('nv-still'); } catch (e) { /* storage is off */ }
  window.NV = { sheet: sheet, $: $, $$: $$, make: make, dots: dots, book: book, fact: fact, find: find, nameOf: nameOf, pageOf: pageOf, scales: scales, LANG: LANG, SECTIONS: SECTIONS };

  /* Buttons that only report back */
  $$('[data-say]').forEach(function (b) {
    b.addEventListener('click', function () {
      var host = b.closest('.row, .nv-message__go, .nv-callout__body') || b.parentNode, p = $('[data-said]', host);
      if (!p) { p = make('p', 'small'); p.dataset.said = ''; p.setAttribute('role', 'status'); host.append(p); }
      p.textContent = b.dataset.say;
    });
  });

  /* Account menu: Escape and a click elsewhere close it */
  $$('details.nv-menu').forEach(function (m) {
    document.addEventListener('click', function (e) { if (!m.contains(e.target)) m.open = false; });
    m.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.open) { m.open = false; $('summary', m).focus(); } });
  });

  /* Tabs. Without this script every panel shows, one under the other. */
  $$('[data-tabs]').forEach(function (list) {
    var tabs = $$('[role=tab]', list);
    function show(t, focus) {
      tabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')).hidden = !on; });
      if (focus) t.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(t); });
      t.addEventListener('keydown', function (e) {
        var n = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (n !== undefined) { e.preventDefault(); show(tabs[(n + tabs.length) % tabs.length], true); }
      });
    });
    show(tabs[0]);
  });
  $$('[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var code = $('.nv-code', b.closest('[role=tabpanel]')), wait = function (t) { b.textContent = t; setTimeout(function () { b.textContent = 'Copy'; }, 2000); };
      var pick = function () { getSelection().selectAllChildren(code); wait('Selected, now copy it'); };
      if (navigator.clipboard) navigator.clipboard.writeText(code.textContent).then(function () { wait('Copied'); }, pick); else pick();
    });
  });

  /* Notify me */
  $$('[data-notify]').forEach(function (form) {
    var input = $('input', form), field = input.closest('.nv-field'), note;
    function clear() { field.classList.remove('nv-field--error'); input.removeAttribute('aria-invalid'); if (note) { note.remove(); note = null; } }
    input.addEventListener('input', clear);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); clear();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) {
        note = make('small', '', 'Enter an email address, such as name@example.com.'); note.id = input.id + '-note';
        field.append(note); field.classList.add('nv-field--error'); input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', note.id); input.focus(); return;
      }
      var p = make('p', '', 'You’re on the list. We’ll send one note on opening day, then delete your email.'); p.setAttribute('role', 'status'); p.tabIndex = -1;
      var body = form.parentNode; body.replaceChildren(p); p.focus();
    });
  });

  /* Language filter and the search box on a shelf page */
  $$('[data-language-filter]').forEach(function (group) {
    var main = group.closest('main'), chips = $$('[data-language]', group), box = $('[data-filter-search] input'), lang = 'all';
    var shelves = $$('.nv-shelf__books', main), count = $$('[role=status]', main).filter(function (p) { return /^Showing/.test(p.textContent.trim()); })[0];
    var none = shelves.map(function (s) { var p = make('p', 'nv-shelf__empty', 'No packages here match. Try another language, or search every shelf.'); p.hidden = true; s.closest('.nv-shelf__scroll').before(p); return p; });
    function run() {
      var q = box ? box.value.trim().toLowerCase() : '', total = 0, seen = 0;
      shelves.forEach(function (s, i) {
        var hits = 0;
        $$('[data-book]', s).forEach(function (a) { var ok = (lang === 'all' || a.classList.contains('nv-' + lang)) && a.dataset.book.toLowerCase().indexOf(q) > -1; a.hidden = !ok; total++; if (ok) { hits++; seen++; } });
        none[i].hidden = hits > 0;
      });
      if (count) count.textContent = 'Showing ' + seen + ' of ' + total + ' packages';
    }
    chips.forEach(function (c) { c.addEventListener('click', function () { lang = c.dataset.language; chips.forEach(function (x) { x.setAttribute('aria-pressed', x === c); }); run(); }); });
    if (box) box.addEventListener('input', run);
  });

  /* Library card beside a shelf */
  function fillCard(b) {
    var card = $('[data-card]'), bar = $('[data-bar]'); if (!card) return;
    $$('.nv-card, .nv-picked').forEach(function (x) { if (x === card || x === bar) Object.keys(LANG).forEach(function (l) { x.classList.toggle('nv-' + l, l === b.l); }); });
    $('.nv-card__bar .nv-mono', card).textContent = LANG[b.l]; $('.nv-card__owner', card).textContent = b.s; $('.nv-card__name', card).textContent = nameOf(b);
    var rows = [fact('Rhythm', scales.rhythm, b.r), fact('Contributors', scales.contrib, b.c)];
    if ($('[data-my-shelf]')) { if (b.last) rows.push(fact('Last release', scales.last, b.last)); } else if (b.lic !== undefined) rows.push(fact('License', null, b.lic));
    rows.push(fact('Rhythm read on', null, b.d + ' Dec 2026'));
    $('.nv-facts', card).replaceChildren.apply($('.nv-facts', card), rows);
    $$('a', card).filter(function (a) { return /^Open the package page/.test(a.textContent); })[0].href = pageOf(b);
    [$('.nv-card__body', card), bar && $('.nv-picked__text', bar)].forEach(function (x) { replay(x, 'nv-dealt'); });
    $$('a', document).filter(function (a) { return /^Save$/.test(a.textContent); }).forEach(function (a) { a.href = 'sign-in-to-save.html?book=' + b.s; });
    if (bar) { $('b', bar).textContent = nameOf(b); $('.nv-picked__text span', bar).textContent = scales.rhythm[b.r].value + ', ' + scales.contrib[b.c].value; $('a', bar).href = pageOf(b); }
    $$('.nv-mono, .code').forEach(function (p) { if (/^Is .+ still maintained\?$/.test(p.textContent)) p.textContent = 'Is ' + nameOf(b) + ' still maintained?'; });
  }
  function plain(e) { return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey; }

  /* A spine turns to face out first. A cover then opens, in opening.js. */
  $$('[data-turn]').forEach(function (main) {
    main.addEventListener('click', function (e) {
      var a = e.target.closest('.nv-spine'); if (!a || !plain(e)) return;
      var b = find(a.dataset.book); if (!b) return;
      e.preventDefault();
      $$('.nv-cover--on', main).forEach(function (old) {
        old.classList.remove('nv-cover--on'); old.removeAttribute('aria-current');
        if (old.dataset.spine !== undefined || $$('.nv-spine', old.parentNode).length && old.previousElementSibling && old.previousElementSibling.classList.contains('nv-spine')) { var back = book(find(old.dataset.book), 'spine'); back.classList.add('nv-tuck'); old.replaceWith(back); }
      });
      var c = book(b, 'cover'); c.dataset.spine = ''; c.classList.add('nv-cover--on', 'nv-turn'); c.prepend(side(nameOf(b))); c.setAttribute('aria-current', 'true');
      a.replaceWith(c); c.focus({ preventScroll: true }); fillCard(b);
    });
  });

  /* My shelf: open a package and see its card, remove it, and undo */
  $$('[data-my-shelf]').forEach(function (main) {
    var now = $('.nv-cover--on', main), lead = $('.lead', main), count = $('.nv-count b'), back = $('[data-put-back]', main), said = make('p', 'row'), gone;
    said.setAttribute('role', 'status'); $('.nv-shelf__head', main).closest('section').parentNode.before(said); said.hidden = true;
    var here = function () { return $$('.nv-shelf__books [data-book]', main).filter(function (a) { return !a.hidden; }); };
    function tidy() {
      var n = here().length; if (count.textContent !== String(n)) { count.textContent = n; replay(count.parentNode, 'nv-count--bump'); } lead.textContent = plural(n, 'package', 'packages') + ' saved. The same shelf on every device you sign in to.';
      $$('.nv-shelf__books', main).forEach(function (s) { s.closest('section').hidden = !$$('[data-book]:not([hidden])', s).length; });
      var notice = $('.nv-callout--note', main), dead = here().some(function (a) { return a.dataset.book === 'left-pad/left-pad'; }); if (notice) notice.hidden = !dead;
    }
    function pick(a) { here().concat(now ? [now] : []).forEach(function (x) { x.classList.toggle('nv-cover--on', x === a); if (x === a) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); }); now = a; fillCard(find(a.dataset.book)); }
    main.addEventListener('click', function (e) { var a = e.target.closest('.nv-shelf__books .nv-cover'); if (a && a !== now && plain(e)) pick(a); });
    back.addEventListener('click', function () {
      gone = now; gone.hidden = true; var left = here(); if (!left.length) { location.href = 'my-shelf-empty.html'; return; }
      pick(left[0]); tidy();
      var undo = make('button', 'nv-textbtn', 'Undo'); undo.type = 'button';
      undo.addEventListener('click', function () { gone.hidden = false; pick(gone); tidy(); said.hidden = true; gone.focus(); });
      said.replaceChildren(nameOf(find(gone.dataset.book)) + ' is back in the library.', make('span', 'nv', undo)); said.hidden = false;
    });
  });

  /* The package someone saved travels along: ?book=owner/name */
  var carried = find(new URLSearchParams(location.search).get('book'));
  if (carried && /^(Save |.+ is on your shelf$)/.test($('h1').textContent)) {
    var saving = /^Save /.test($('h1').textContent), title = nameOf(carried), card = $('main .nv-card'), row = $('main .nv-shelf__books'), old = $('.nv-cover', row), twin = $$('.nv-cover', row).filter(function (a) { return a !== old && a.dataset.book === carried.s; })[0];
    $('h1').textContent = saving ? 'Save ' + title : title + ' is on your shelf'; document.title = $('h1').textContent + ' | notavibe';
    if (twin) twin.replaceWith(book(find(old.dataset.book), 'cover'));
    var put = book(carried, 'cover'); put.classList.add('nv-shelve'); old.replaceWith(put);
    Object.keys(LANG).forEach(function (l) { card.classList.toggle('nv-' + l, l === carried.l); });
    if (saving) $$('a', card).filter(function (a) { return /^Continue/.test(a.textContent); })[0].href = 'signed-in.html?book=' + carried.s;
    else {
      $('.nv-mono', card).textContent = LANG[carried.l]; $('.nv-card__owner', card).textContent = carried.s; $('.nv-card__name', card).textContent = title;
      $('.nv-facts', card).replaceChildren(fact('Language', null, LANG[carried.l]), fact('Outside contributors', scales.contrib, carried.c));
      var on = $('.nv-card__actions a', card); on.textContent = 'Back to ' + title; on.href = carried.s === 'colinhacks/zod' ? 'project-saved.html' : pageOf(carried);
    }
  }

  /* Search every shelf */
  var results = $('[data-results]');
  if (results) {
    var box = $('main input[type=search]'), tally = $('[data-tally]'), none = $('[data-no-match]'), asked = new URLSearchParams(location.search).get('q');
    var search = function () {
      var q = box.value.trim(), hits = q ? books.filter(function (b) { return SECTIONS[b.sec] && b.s.toLowerCase().indexOf(q.toLowerCase()) > -1; }) : [], groups = Object.keys(SECTIONS).map(function (k) { return [k, hits.filter(function (b) { return b.sec === k; })]; }).filter(function (g) { return g[1].length; });
      results.replaceChildren.apply(results, groups.map(function (g) { return shelf(SECTIONS[g[0]], plural(g[1].length, 'package', 'packages'), g[1], function (b) { return scales.rhythm[b.r].value; }); }));
      results.hidden = !hits.length; none.hidden = !q || hits.length > 0;
      tally.textContent = !q ? '' : hits.length ? plural(hits.length, 'package', 'packages') + ' in ' + plural(groups.length, 'section', 'sections') : 'No matches';
      if (!none.hidden) { $('h2', none).textContent = 'No package called “' + q + '”'; $('[data-say]', none).textContent = 'Suggest ' + q; }
    };
    if (asked !== null) { box.value = asked; search(); }
    box.addEventListener('input', search);
  }

  /* Pick two to compare */
  $$('[data-pick]').forEach(function (main) {
    var want = find(new URLSearchParams(location.search).get('a')), a = want ? want.s : 'fastify/fastify', b = '', slots = $('[data-slots]'), go = $('[data-compare-go]'), say = $('[data-say-pick]'), box = $('[data-find]'), panel = $('.nv-shelf__books', main).closest('.panel'), note = $$('p', panel)[0];
    var full = books.filter(function (x) { return x.dep !== undefined; }), hint = note && note.textContent;
    $$('section.nv', panel).forEach(function (s) { (s.parentNode === panel ? s : s.parentNode).remove(); });
    var area = make('div'); panel.append(area);
    function draw() {
      var q = box.value.trim().toLowerCase(), free = full.filter(function (x) { return x.s !== a && x.s !== b && (!q || x.s.toLowerCase().indexOf(q) > -1); });
      var groups = q ? [['Matches', free]] : ['web', 'db', 'test', 'validation'].map(function (k) { return [SECTIONS[k], free.filter(function (x) { return x.sec === k; })]; });
      area.replaceChildren.apply(area, groups.map(function (g) { var s = shelf(g[0], '', g[1]); $$('.nv-cover', s).forEach(function (c, i) { if (i > 2) c.replaceWith(book(find(c.dataset.book), 'spine')); }); return s; }));
      if (note) note.textContent = q ? plural(free.length, 'match', 'matches') : hint;
      var row = make('div', 'nv-shelf__books'), caps = make('div', 'nv-shelf__captions');
      [a, b].forEach(function (s, i) { var x = find(s); if (x) { var c = book(x, 'cover'); c.classList.add('nv-cover--wide'); c.setAttribute('aria-label', 'Remove ' + nameOf(x)); row.append(c); } else row.append(make('div', 'nv-gap', i ? 'Second package' : 'First package')); caps.append(make('span', '', x ? 'Tap to remove' : '\u00a0')); });
      slots.replaceChildren(row, make('div', 'nv-shelf__plank'), caps);
      go.disabled = !(a && b); say.textContent = a && b ? nameOf(find(a)) + ' and ' + nameOf(find(b)) + ' are ready.' : a || b ? 'Pick one more package.' : 'Pick two packages.';
    }
    panel.addEventListener('click', function (e) { var x = e.target.closest('[data-book]'); if (!x || !plain(e)) return; e.preventDefault(); if (a) b = x.dataset.book; else a = x.dataset.book; draw(); });
    slots.addEventListener('click', function (e) { var x = e.target.closest('[data-book]'); if (!x) return; e.preventDefault(); if (x.dataset.book === a) a = ''; else b = ''; draw(); });
    $('[data-again]').addEventListener('click', function () { a = b = ''; draw(); });
    go.addEventListener('click', function () { location.href = 'compare.html?a=' + a + '&b=' + b; });
    box.addEventListener('input', draw); draw();
  });

  /* Side by side, for any two packages: compare.html?a=owner/name&b=owner/name */
  $$('[data-compare]').forEach(function (main) {
    var ask = new URLSearchParams(location.search), a = find(ask.get('a')), b = find(ask.get('b')), only = $('[data-only-differences]');
    only.addEventListener('click', function () { var on = only.getAttribute('aria-pressed') !== 'true'; only.setAttribute('aria-pressed', on); $$('[data-same]', main).forEach(function (r) { r.hidden = on; }); });
    if (!a || !b || a === b || a.dep === undefined || b.dep === undefined) return;
    var title = nameOf(a) + ' and ' + nameOf(b); document.title = title + ' | notavibe'; $('h1', main).textContent = title + ', side by side';
    $('[data-swap]').href = 'compare.html?a=' + b.s + '&b=' + a.s; $('table', main).setAttribute('aria-label', title + ' side by side');
    [a, b].forEach(function (x, i) { $$('.nv-compare .nv-cover', main)[i].replaceWith(book(x, 'cover')); });
    var rows = [['Maintenance rhythm', 'rhythm', 'r'], ['Contribution breadth', 'contrib', 'c'], ['Dependents', 'dep', 'dep'], ['Response substance', 'resp', 'resp'], ['Security posture', 'secu', 'secu']].map(function (l) { return [l[0], scales[l[1]][a[l[2]]], scales[l[1]][b[l[2]]]]; });
    if (a.lic !== undefined && b.lic !== undefined) rows.push(['License', a.lic ? { value: a.lic } : {}, b.lic ? { value: b.lic } : {}]);
    rows.push(['Last release', scales.last[a.last] || {}, scales.last[b.last] || {}]);
    var cell = function (v) { var td = make('td', '', make('div', 'nv-value', v.value || 'No data')); if (v.level) td.append(dots(v.level, v.of)); if (v.meaning) td.append(make('small', '', v.meaning)); return td; };
    var known = rows.filter(function (r) { return r[1].value && r[2].value; }), n = known.filter(function (r) { return r[1].value !== r[2].value; }).length, gone = rows.length - known.length;
    var body = $('tbody', main); body.replaceChildren.apply(body, rows.map(function (r) {
      var differs = r[1].value && r[2].value && r[1].value !== r[2].value, th = make('th', '', make('b', '', r[0])); th.scope = 'row'; if (differs) th.append(make('span', 'nv-differs', 'Different'));
      var tr = make('tr', '', [th, cell(r[1]), cell(r[2])]); if (!differs) tr.dataset.same = ''; return tr;
    }));
    $('[data-summary]').replaceChildren(make('b', '', n + ' of ' + rows.length + ' lines are different' + (gone ? ', and ' + gone + (gone === 1 ? ' has' : ' have') + ' no data' : '')));
    $('[data-read]').textContent = 'Rhythm was read on ' + a.d + ' December 2026 for ' + nameOf(a) + ' and ' + b.d + ' December 2026 for ' + nameOf(b) + '. Dots show where a reading sits on its own scale. They aren’t a grade.';
    $$('.nv-callout--night .code', main).forEach(function (p) { p.textContent = 'Compare ' + title; });
  });

  /* Writing the introduction */
  $$('[data-introduction]').forEach(function (form) {
    var box = $('textarea', form), field = box.closest('.nv-field'), note = $('small', field), view = $('[data-preview-text]'), max = 280;
    function run() {
      var left = max - box.value.length; view.textContent = box.value; field.classList.toggle('nv-field--error', left < 0);
      note.textContent = left < 0 ? plural(-left, 'character', 'characters') + ' too long' : plural(left, 'character', 'characters') + ' left';
    }
    box.addEventListener('input', run);
    $$('[data-section]', form).forEach(function (c, i, all) { c.addEventListener('click', function () { all.forEach(function (x) { x.setAttribute('aria-pressed', x === c); }); $('[data-preview-section]').textContent = c.textContent.trim(); }); });
    form.addEventListener('submit', function (e) { if (box.value.length > max || !box.value.trim()) { e.preventDefault(); box.focus(); } });
  });

  /* One page for any package: package.html?name=owner/name. Without this script it shows express. */
  $$('[data-package]').forEach(function (main) {
    var b = find(new URLSearchParams(location.search).get('name')), pages = $$('.nv-open__page', main);
    main.dataset.ready = '';
    if (!b) return;
    var name = nameOf(b), open = $('.nv-open', main), crumb = $('nav', main), parts = sheet(b, 'h1', 'h2', false);
    document.title = name + ' | notavibe'; Object.keys(LANG).forEach(function (l) { open.classList.toggle('nv-' + l, l === b.l); });
    $('a', crumb).textContent = (SECTIONS[b.sec] || 'Utilities') + ' shelves'; $('a', crumb).href = { db: 'shelves-databases.html', test: 'shelves-testing.html', ai: 'shelves-ai.html', web: 'shelves-web-frameworks.html' }[b.sec] || 'shelves.html'; crumb.lastElementChild.textContent = name;
    pages[0].replaceChildren.apply(pages[0], parts.intro); pages[1].replaceChildren.apply(pages[1], parts.readings);
    var more = $('.nv-shelf__head, .nv-shelf__books', main) && $('.nv-shelf__books', main).closest('section').parentNode.closest('section') || null;
    var list = books.filter(function (x) { return x.sec === b.sec && x.l === b.l && x.s !== b.s; }).sort(function (x, y) { return y.r - x.r; }).slice(0, 6);
    if (more) {
      more.hidden = !list.length; $('h2', more).textContent = 'More ' + LANG[b.l] + ' ' + { validation: 'validation packages', db: 'database packages', test: 'testing packages', ai: 'AI packages', web: 'web frameworks', other: 'utility packages' }[b.sec];
      var row = $('.nv-shelf__books', more); row.replaceChildren.apply(row, list.map(function (x) { var a = book(x, 'cover'); a.classList.add('nv-cover--wide'); return a; }));
      var caps = $('.nv-shelf__captions', more); if (caps) caps.replaceChildren.apply(caps, list.map(function (x) { return make('span', '', scales.rhythm[x.r].value); }));
    }
  });

  /* Packages found after signing in */
  $$('[data-found]').forEach(function (li) {
    var name = li.dataset.found, spot = $('[role=status]', li), before = Array.prototype.slice.call(spot.childNodes);
    $('[data-claim]', li).addEventListener('click', function () {
      spot.replaceChildren(make('span', '', 'Checking with GitHub…'));
      setTimeout(function () { var a = make('a', 'nv-textbtn', 'Write its introduction'); a.href = 'claim-introduction.html'; spot.replaceChildren(make('span', 'nv nv-stamp', 'Claimed'), make('span', 'nv nv-inline', a)); }, 1100);
    });
    $('[data-not-mine]', li).addEventListener('click', function () {
      var undo = make('button', 'nv-textbtn', 'Undo'); undo.type = 'button'; undo.setAttribute('aria-label', 'Undo, ' + name + ' may be mine');
      undo.addEventListener('click', function () { spot.replaceChildren.apply(spot, before); $('[data-claim]', li).focus(); });
      spot.replaceChildren(make('span', '', 'Left unclaimed.'), make('span', 'nv nv-inline', undo)); undo.focus();
    });
  });

  /* Cookie choice. Nothing is stored in this mockup. */
  $$('[data-cookie-card]').forEach(function (card) {
    var bar = $('.nv-cookies');
    $$('[data-cookie]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = b.dataset.cookie; bar.hidden = !!c;
        $('h2', card).textContent = c === 'yes' ? 'You accepted' : c === 'no' ? 'You declined' : 'You haven’t chosen yet';
        $('.in p', card).textContent = c ? 'You can change your mind here any time.' : 'Nothing is stored until you choose.';
        if (c && bar.contains(b)) $('[data-cookie]', card).focus();
      });
    });
  });

  /* Asking for a fix or a removal */
  $$('[data-request]').forEach(function (form) {
    var tests = { repository: [/^[^\/\s]+\/[^\/\s]+$/, 'Enter the owner and name with a slash, such as sam-rivera/tidy-forms.'], email: [/^\S+@\S+\.\S+$/, 'Enter one email address, like name@example.com.'] };
    form.addEventListener('submit', function (e) {
      e.preventDefault(); var bad = null;
      Object.keys(tests).forEach(function (n) {
        var i = form.elements[n], field = i.closest('.nv-field'), small = $('small', field), ok = tests[n][0].test(i.value.trim());
        if (small.dataset.hint === undefined) small.dataset.hint = small.textContent;
        small.textContent = ok ? small.dataset.hint : tests[n][1]; field.classList.toggle('nv-field--error', !ok);
        if (ok) i.removeAttribute('aria-invalid'); else { i.setAttribute('aria-invalid', 'true'); bad = bad || i; }
      });
      if (bad) { bad.focus(); return; }
      var verb = { fix: 'correct ', remove: 'remove ', restore: 'bring back ' }[form.elements.kind.value];
      var p = make('p', '', 'You asked us to ' + verb + form.elements.repository.value.trim() + '. We’ll reply to ' + form.elements.email.value.trim() + '. This is a mockup, so nothing was sent.'), h = make('h2', 'heading-md', 'We’ll take it from here'), box = make('div', 'panel', [h, p]);
      box.setAttribute('role', 'status'); box.tabIndex = -1; form.replaceWith(box); box.focus();
    });
  });

  /* Giving up a page, one step at a time */
  $$('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { $$('[data-step]').forEach(function (s) { var on = s.dataset.step === b.dataset.go; s.hidden = !on; if (on) { s.tabIndex = -1; s.focus(); } }); });
  });

  /* Typing the address unlocks the delete button */
  $$('[data-unlocks]').forEach(function (i) {
    var b = $('button', i.closest('.nv-message__go'));
    i.addEventListener('input', function () { b.disabled = i.value.trim().toLowerCase() !== i.dataset.unlocks; });
  });
})();
