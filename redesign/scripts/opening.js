/* On every page, a book picked from a shelf floats up, comes forward and opens into its page.
   Without this script the same tap follows the link to the project page. */
(function () {
  'use strict';
  var N = window.NV, $ = N.$, make = N.make, S = N.scales, TIME = 2600;

  function link(text, href, cls) { var a = make('a', cls || '', text); a.href = href; return a; }
  function reading(label, scale, level) {
    if (level === undefined) return null;
    var v = scale[level], dt = make('dt', '', [make('b', '', label), make('span', '', (v.meaning || 'No source could tell us') + '.')]), dd = make('dd', '', make('div', 'nv-value', v.value || 'No data'));
    if (v.level) dd.append(N.dots(v.level, v.of));
    return make('div', '', [dt, dd]);
  }
  function build(b) {
    var mine = !!$('[data-my-shelf]');
    var name = N.nameOf(b), n = Math.max.apply(null, name.split('-').map(function (s) { return s.length; }));
    var about = [N.fact('Section', null, N.SECTIONS[b.sec]), N.fact('Language', null, N.LANG[b.l])];
    if (b.lic !== undefined) about.push(N.fact('License', null, b.lic));
    about.push(N.fact('Rhythm read on', null, b.d + ' Dec 2026'));
    var front = N.book(b, 'cover'); front.tabIndex = -1; front.removeAttribute('data-book');
    var close = make('button', 'nv-btn nv-btn--secondary nv-btn--compact', /\/shelves/.test(location.pathname) ? 'Back to the shelves' : 'Close'); close.type = 'button';
    var left = make('div', '', [make('div', 'nv-card__owner', b.s), make('h2', 'nv-lift__name nv-lift__name--' + (n <= 5 ? 'short' : n <= 8 ? 'medium' : n <= 10 ? 'long' : 'longest'), name), make('dl', 'nv nv-facts', about),
      make('div', 'nv-card__actions', mine ? [link('Read the full page', N.pageOf(b))] : [link('Save', ($('.nv-count') ? 'signed-in.html?book=' : 'sign-in-to-save.html?book=') + b.s, 'nv-btn nv-btn--primary'), link('Read the full page', N.pageOf(b))])]);
    var right = make('section', 'nv-open__page', [make('h2', 'nv-lift__head', 'How it’s looked after'), make('p', 'nv-lift__note', 'Dots show where a reading sits on its own scale. They aren’t a grade.'),
      make('dl', 'nv nv-readings', [reading('Maintenance rhythm', S.rhythm, b.r), reading('Contribution breadth', S.contrib, b.c), reading('Dependents', S.dep, b.dep), reading('Response substance', S.resp, b.resp), reading('Security posture', S.secu, b.secu)])]);
    var leaf = make('div', 'nv-lift__leaf', [
      make('div', 'nv-lift__body', [make('div', 'nv-lift__spine', make('span', '', name)), make('div', 'nv-lift__top')]),
      make('div', 'nv-lift__sheet nv-lift__sheet--b'), make('div', 'nv-lift__sheet nv-lift__sheet--a'),
      make('div', 'nv-lift__lid', [make('div', 'nv-lift__front', front), make('div', 'nv-lift__back')])]);
    leaf.setAttribute('aria-hidden', 'true');
    var open = make('article', 'nv-open', make('div', 'nv-open__pages', [make('section', 'nv-open__page', left), right]));
    var room = make('div', 'nv-lift__room'), bar = make('div', 'nv-lift__bar', close), stage = make('div', 'nv-lift__stage', [open, leaf]);
    var box = make('div', 'nv nv-lift nv-' + b.l, [room, make('div', 'nv-lift__in', [bar, stage])]);
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', name + ', package page'); box.tabIndex = -1;
    return { box: box, room: room, bar: bar, stage: stage, open: open, leaf: leaf, left: left, close: close };
  }

  function lift(el, b) {
    var p = build(b), page = document.documentElement, was = page.style.overflow, shut = false, run = null;
    page.style.overflow = 'hidden'; document.body.append(p.box); p.box.focus({ preventScroll: true });

    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && p.leaf.animate) {
      var base = p.stage.getBoundingClientRect(), W = base.width, H = base.height, pages = p.open.querySelectorAll('.nv-open__page'), L = p.leaf;
      var two = pages[1].offsetTop < pages[0].offsetTop + 10, lw = two ? W / 2 : W, lx = W - lw, shift = two ? W / 4 : 0, bh = two ? H : Math.min(H, lw * 162 / 106);
      L.style.left = lx + 'px'; L.style.width = lw + 'px'; L.style.height = bh + 'px'; L.style.setProperty('--k', bh / 162);
      var flight = function (o) {
        // One even scale keeps the lettering true. The width alone grows to match the page.
        var s = o.height / bh, w = o.width / s, x = o.left + o.width / 2 - (base.left + lx - shift + w / 2), y = o.top + o.height / 2 - (base.top + bh / 2), mid = s + (1 - s) * .3;
        var at = function (offset, dx, dy, tip, turn, size, wide, easing, seen) {
          return { offset: offset, width: wide + 'px', transform: 'translate(' + dx + 'px,' + dy + 'px) perspective(1800px) rotateX(' + tip + 'deg) rotateY(' + turn + 'deg) scale3d(' + size + ',' + size + ',' + size + ')', visibility: seen || 'visible', easing: easing || 'linear' };
        };
        return [at(0, x, y, 0, 0, s, w, 'cubic-bezier(.2,.8,.2,1)'), at(.14, x, y - 34, 0, 0, s * 1.08, w, 'ease-in-out'), at(.34, x * .55, y * .55 - 16, -10, 40, mid, w, 'ease-in-out'),
          at(.42, x * .5, y * .5 - 24, -8, 34, mid * 1.03, w, 'cubic-bezier(.5,0,.2,1)'), at(.6, 0, 0, 0, 0, 1, lw), at(.95, 0, 0, 0, 0, 1, lw, 'linear', 'hidden'), at(1, 0, 0, 0, 0, 1, lw, 'linear', 'hidden')];
      };
      // The cover and two loose pages each swing on the spine, one after another.
      var swing = function (from, to, z) {
        var a = 'rotateY(0deg) translateZ(' + z + 'px)', c = 'rotateY(-180deg) translateZ(' + z + 'px)';
        return [{ transform: a, offset: 0 }, { transform: a, offset: from, easing: 'cubic-bezier(.45,0,.25,1)' }, { transform: c, offset: to }, { transform: c, offset: 1 }];
      };
      var play = function (node, frames) { return node.animate(frames, { duration: TIME, fill: 'both' }); };
      var part = function (c) { return $('.nv-lift__' + c, L); };
      var half = two ? 'inset(-20px -20px -20px 50%)' : 'inset(-20px -20px ' + (H - bh) + 'px -20px)', aside = 'translateX(' + -shift + 'px)', fly = play(L, flight(el.getBoundingClientRect()));
      var all = [fly, play(part('lid'), swing(.58, .84, 0)), play(part('sheet--a'), swing(.65, .89, -1)), play(part('sheet--b'), swing(.71, .94, -2)),
        play(part('body'), [{ visibility: 'visible', offset: 0 }, { visibility: 'visible', offset: .59 }, { visibility: 'hidden', offset: .6 }, { visibility: 'hidden', offset: 1 }]),
        play(p.room, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: .08 }, { opacity: 1, offset: .36 }, { opacity: 1, offset: 1 }]),
        play(p.stage, [{ transform: aside, offset: 0 }, { transform: aside, offset: .6, easing: 'cubic-bezier(.45,0,.25,1)' }, { transform: 'translateX(0px)', offset: .9 }, { transform: 'translateX(0px)', offset: 1 }]),
        play(p.open, [{ opacity: 0, clipPath: half, offset: 0 }, { opacity: 0, clipPath: half, offset: .59 }, { opacity: 1, clipPath: half, offset: .595 }, { opacity: 1, clipPath: half, offset: two ? .935 : .7 }, { opacity: 1, clipPath: 'inset(-20px)', offset: .94 }, { opacity: 1, clipPath: 'inset(-20px)', offset: 1 }]),
        play(p.bar, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: .36 }, { opacity: 1, offset: .55 }, { opacity: 1, offset: 1 }])];
      if (two) all.push(play(p.left, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: .94 }, { opacity: 1, offset: 1 }]));
      run = { all: all, fly: fly, flight: flight }; el.style.visibility = 'hidden';
    }

    function gone() { p.box.remove(); page.style.overflow = was; el.style.visibility = ''; el.focus({ preventScroll: true }); }
    function close() {
      if (shut) return; shut = true;
      if (!run) { gone(); return; }
      p.box.scrollTop = 0;
      run.fly.effect.setKeyframes(run.flight(el.getBoundingClientRect())); // the shelf may have moved since
      run.fly.onfinish = gone;
      run.all.forEach(function (a) { a.playbackRate = 1.7; a.reverse(); });
    }
    p.close.addEventListener('click', close);
    p.box.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = p.box.querySelectorAll('a[href]:not([tabindex="-1"]),button'), first = f[0], last = f[f.length - 1], now = document.activeElement;
      if (e.shiftKey && (now === first || now === p.box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
    });
  }

  N.$$('main:not([data-pick])').forEach(function (main) {
    main.addEventListener('click', function (e) {
      var a = e.target.closest('a.nv-cover'), b = a && N.find(a.dataset.book);
      if (!b || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); lift(a, b);
    });
  });
  // Coming back with the browser's Back button starts from a clean shelf.
  addEventListener('pageshow', function (e) { if (e.persisted && $('.nv-lift')) location.reload(); });
})();
