/*
 * The home page's choreography.
 *
 * The page is one zoom through time. Each scene is a dial at a different scale:
 *   z = 0  a turnover   (minutes)
 *   z = 1  the day      (hours; the seal, and the board it unrolls into)
 *   z = 2  the year     (compliance)
 *   z = 3  the decade   (ten rings of weekdays)
 * Scroll position sets z and, for the day, how far the seal is unrolled. Nothing
 * here hijacks scrolling: the page is ordinary sections, and the canvas behind
 * them is a function of where you are.
 *
 * Add ?at=2027-03-17T10:42 to see the page at another moment in San Diego.
 */
(function () {
  'use strict';

  var D = window.SigilDay;
  var S = window.SigilSeal;
  var root = document.documentElement;
  var TAU = Math.PI * 2;
  var SWEEP = TAU * 300 / 360;   // 7:00 to 5:00 is 300 degrees of a clock face
  var ROOMS = 6;

  function $(id) { return document.getElementById(id); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function span(x, a, b) { return clamp((x - a) / (b - a), 0, 1); }
  function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; }); }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function css(c, a) {
    return 'rgba(' + c.map(function (v) { return Math.round(v * 255); }).join(',') + ',' + (a == null ? 1 : a) + ')';
  }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  var upright = window.matchMedia('(orientation: portrait), (max-width: 559px), (max-width: 820px) and (min-height: 521px)');   // both as in site.css
  var sideways = window.matchMedia('(min-width: 560px) and (max-height: 520px) and (orientation: landscape)');

  /* ---------- colour. Pairs are [lamp-lit, lights on] ---------- */

  var DARK = hex('#114a45'), PALE = hex('#dce8e3'), SIGNAL = hex('#f0452e');
  var INKS = [hex('#eaf4ef'), hex('#0d3833')];
  var GROOVE = [hex('#0c3a36'), hex('#cfddd7')];
  var AFTER = [hex('#0c3a36'), hex('#c3d3cc')];
  var TICK = [hex('#a9cfc4'), hex('#27524c')];
  var ENAMEL = {
    general: [hex('#1f8074'), hex('#126c61')],
    block: [hex('#7fb0c6'), hex('#86aec1')],
    sedation: [hex('#dfece6'), hex('#f6faf7')]
  };

  /* The enamel colour is the anesthetic, which is how an anesthesiologist reads a board. */
  var ANESTHETIC = {
    'Rotator cuff repair': 'block', 'Shoulder arthroscopy': 'block', 'ACL reconstruction': 'block',
    'Carpal tunnel release': 'sedation', 'Trigger finger release': 'sedation', 'Cataract': 'sedation',
    'Cataract with lens implant': 'sedation', 'Eyelid surgery': 'sedation', 'Cystoscopy': 'sedation',
    'Colonoscopy': 'sedation', 'Upper endoscopy': 'sedation'
  };
  var ANESTHETIC_NAME = { general: 'General anesthesia', block: 'Nerve block', sedation: 'Sedation' };
  function anesthetic(c) { return ANESTHETIC[c.proc] || 'general'; }

  /* What the schedulers call them, for blocks too small for the full name. */
  var TAG = {
    'Colonoscopy': 'Colon', 'Upper endoscopy': 'EGD', 'Carpal tunnel release': 'Carpal',
    'Trigger finger release': 'Trigger', 'Cystoscopy': 'Cysto', 'Ureteroscopy': 'Uretero', 'Ear tubes': 'Tubes',
    'Tonsillectomy': 'Tonsils', 'Cataract with lens implant': 'Eye', 'Cataract': 'Eye', 'Hysteroscopy': 'Hyst',
    'Scar revision': 'Scar', 'Umbilical hernia repair': 'Hernia', 'Knee arthroscopy': 'Knee',
    'Shoulder arthroscopy': 'Shoulder', 'Rotator cuff repair': 'Cuff', 'Meniscus repair': 'Meniscus',
    'Gallbladder removal': 'Gallblad.', 'Eyelid surgery': 'Eyelids', 'Septoplasty': 'Septum'
  };
  /* On an upright phone a lane is six letters wide. */
  var SHORTEST = {
    'Trigger finger release': 'Finger', 'Ureteroscopy': 'Stone', 'Tonsillectomy': 'Tonsil', 'Shoulder arthroscopy': 'Scope',
    'Meniscus repair': 'Knee', 'Gallbladder removal': 'Chole', 'Eyelid surgery': 'Lids', 'Septoplasty': 'Nose'
  };

  /* ---------- time ---------- */

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var pretend = (function () {
    var m = /[?&]at=(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(location.search);
    return m && { ms: Date.UTC(+m[1], m[2] - 1, +m[3], +(m[4] || 9), +(m[5] || 0)), from: Date.now() };
  })();
  var zone = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric'
  });

  /* San Diego's wall clock, held in a UTC Date so the arithmetic is simple. */
  function wall() {
    if (pretend) return new Date(pretend.ms + Date.now() - pretend.from);
    var p = {};
    zone.formatToParts(new Date()).forEach(function (x) { p[x.type] = +x.value; });
    return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, new Date().getMilliseconds()));
  }
  function minutesOf(date) { return date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60; }
  function addDays(date, n) { return new Date(date.getTime() + n * 864e5); }
  function midnight(date) { return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())); }

  function holiday(date) {
    var m = date.getUTCMonth() + 1, d = date.getUTCDate(), w = date.getUTCDay();
    if ((m === 1 && d === 1) || (m === 7 && d === 4) || (m === 12 && d === 25)) return true;
    return (m === 5 && w === 1 && d > 24) || (m === 9 && w === 1 && d < 8) || (m === 11 && w === 4 && d > 21 && d < 29);
  }
  function closed(date) {
    var w = date.getUTCDay();
    return w === 0 || w === 6 || holiday(date) ||
      (w === 1 && holiday(addDays(date, -1))) || (w === 5 && holiday(addDays(date, 1)));
  }

  /* Today until five o'clock, then the next day the center is open. */
  function openDay(t) {
    var day = midnight(t);
    if (minutesOf(t) >= D.CLOSE) day = addDays(day, 1);
    while (closed(day)) day = addDays(day, 1);
    return day;
  }
  function firstCase(day) { return Math.min.apply(null, day.plan.map(function (s) { return s.start; })); }

  var startedAt = wall();
  var operating = openDay(startedAt);
  var isToday = operating.getTime() === midnight(startedAt).getTime();
  var weekday = DAYS[operating.getUTCDay()];
  var today = D.forDate(operating.getUTCFullYear(), operating.getUTCMonth() + 1, operating.getUTCDate());

  /* ---------- strips ---------- */

  function along(minute) { return (minute - D.OPEN) / (D.CLOSE - D.OPEN) - 0.5; }

  function ring(c, radius, bend, lane, rot) {
    rot = rot || 0;
    return {
      anchor: { x: c.x + radius * Math.sin(rot), y: c.y - radius * Math.cos(rot) },
      len: radius * bend, bend: bend, rot: rot, lane: lane, k: 1
    };
  }
  /* Scale a strip by k so that the point `about` lands on `to`. */
  function zoomed(strip, about, to, k) {
    return {
      anchor: { x: to.x + (strip.anchor.x - about.x) * k, y: to.y + (strip.anchor.y - about.y) * k },
      len: strip.len * k, bend: strip.bend, rot: strip.rot, lane: strip.lane * k, k: k
    };
  }
  function centreOf(strip) {
    var r = strip.bend > 0.004 ? strip.len / strip.bend : 1e5;
    var rot = strip.rot || 0;
    return { x: strip.anchor.x - r * Math.sin(rot), y: strip.anchor.y + r * Math.cos(rot), r: r };
  }

  /* ---------- the painter, and a plain one for browsers without WebGL2 ---------- */

  var stage = $('stage'), print = $('print');
  var ink = print.getContext('2d');
  var painter = S.create(stage) || flatPainter(stage);

  function flatPainter(canvas) {
    var g = canvas.getContext('2d'), ratio = 1, w = 1, h = 1;
    if (!g) {
      // WebGL was granted and then failed; a canvas cannot change its mind, so swap it.
      stage = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(stage, canvas);
      canvas = stage;
      g = canvas.getContext('2d');
    }
    root.classList.add('flat');
    return {
      marks: function () {
        return { list: [], count: 0, set: function (list) { this.list = list; this.count = list.length; } };
      },
      resize: function (cw, ch, r) { w = cw; h = ch; ratio = r; canvas.width = cw * r; canvas.height = ch * r; },
      draw: function (scene) {
        g.setTransform(ratio, 0, 0, ratio, 0, 0);
        g.fillStyle = css(mix(hex('#1d4f49'), PALE, scene.day));
        g.fillRect(0, 0, w, h);
        scene.layers.forEach(function (layer) {
          if (layer.alpha < 0.01) return;
          layer.marks.list.forEach(function (m) {
            var steps = Math.max(1, Math.ceil(Math.abs(m.s1 - m.s0) * layer.bend * 12)), i, p;
            g.beginPath();
            for (i = 0; i <= steps; i++) {
              p = S.place(layer, lerp(m.s0, m.s1, i / steps), (m.lane + m.half) * layer.lane);
              if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y);
            }
            for (i = steps; i >= 0; i--) {
              p = S.place(layer, lerp(m.s0, m.s1, i / steps), (m.lane - m.half) * layer.lane);
              g.lineTo(p.x, p.y);
            }
            g.closePath();
            g.fillStyle = css(m.alarm ? mix(m.color, SIGNAL, m.alarm * 0.75) : m.color, layer.alpha * (m.alpha == null ? 1 : m.alpha));
            g.fill();
          });
        });
      }
    };
  }

  /* ---------- a day on a strip ---------- */

  function DayDial(capacity) {
    this.pieces = painter.marks(capacity, 44);
    this.held = painter.marks(capacity, 44);      // a re-plan can lift half the day at once
    this.grooves = painter.marks(12, 260);
    this.after = painter.marks(12, 1);
    this.ticks = painter.marks(130, 1);
    this.show = {};             // caseId -> what is on screen now
    this.rooms = ROOMS;
    this.flip = false;          // OR 1 outermost, or innermost when the board stands upright
  }
  DayDial.prototype.laneOf = function (room) {
    var mid = (this.rooms - 1) / 2;
    return this.flip ? room - mid : mid - room;
  };
  DayDial.prototype.load = function (day, plan) {
    var self = this;
    this.day = day;
    this.plan = plan;
    this.rooms = day.rooms.length;
    this.cases = {};
    day.cases.forEach(function (c) { self.cases[c.id] = c; });
    var next = {};
    plan.forEach(function (s) {
      next[s.id] = self.show[s.id] || { room: s.room, start: s.start, dur: self.cases[s.id].dur, lift: 0, alarm: 0, alpha: 1 };
    });
    this.show = next;
  };
  /* Send every piece to its place in `plan`. Pieces that change room are picked up and carried. */
  DayDial.prototype.send = function (day, plan, opts) {
    var self = this, now = performance.now(), quick = still.matches;
    opts = opts || {};
    this.load(day, plan);
    plan.forEach(function (s, i) {
      var c = self.cases[s.id], p = self.show[s.id];
      var late = s.start - day.booked[s.id] >= 15 || s.start + c.dur > D.CLOSE || (opts.clash && opts.clash[s.id]);
      var to = { room: s.room, start: s.start, dur: c.dur, alarm: late ? 1 : 0 };
      if (p.room === to.room && p.start === to.start && p.dur === to.dur && p.alarm === to.alarm) { p.move = null; p.lift = 0; return; }
      var far = p.room !== to.room;
      p.move = {
        from: { room: p.room, start: p.start, dur: p.dur, alarm: p.alarm }, to: to,
        t0: now + (opts.stagger ? i * 14 : 0), ms: quick ? 1 : far ? 780 : 460, lift: far ? 26 : 5
      };
    });
  };
  DayDial.prototype.step = function (now) {
    var busy = false;
    for (var id in this.show) {
      var p = this.show[id], m = p.move;
      if (!m) continue;
      var t = clamp((now - m.t0) / m.ms, 0, 1);
      var e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      p.room = lerp(m.from.room, m.to.room, e);
      p.start = lerp(m.from.start, m.to.start, e);
      p.dur = lerp(m.from.dur, m.to.dur, e);
      p.alarm = lerp(m.from.alarm, m.to.alarm, t);
      p.lift = Math.sin(Math.PI * t) * m.lift;
      if (t >= 1) { p.move = null; p.room = m.to.room; p.start = m.to.start; p.dur = m.to.dur; p.lift = 0; }
      busy = true;
    }
    return busy;
  };
  DayDial.prototype.layers = function (strip, look, holding) {
    // look: { day 0..1 lights, flat 0..1, alpha, rise }
    var self = this, list = [], up = [], i, m;
    var L = look.day, flat = look.flat, k = clamp(strip.k, 0.2, 3);
    for (var id in this.show) {
      var p = this.show[id], c = this.cases[id], e = ENAMEL[anesthetic(c)];
      (id === holding || p.lift > 6 ? up : list).push({
        s0: along(p.start) + 0.0011, s1: along(p.start + p.dur) - 0.0011, lane: this.laneOf(p.room), half: 0.36 + flat * 0.03,
        color: mix(e[0], e[1], L), height: lerp(4.5, 6, flat) * k, corner: lerp(3.5, 6, flat) * k, gloss: 0.6,
        rim: lerp(1.5, 2.3, flat) * k, lift: p.lift, alarm: p.alarm, alpha: p.alpha,
        order: (along(p.start) + 0.5) * 0.9
      });
    }
    this.pieces.set(list);
    this.held.set(up);
    var grooves = [], after = [];
    for (i = 0; i < this.rooms; i++) {
      grooves.push({ s0: -0.5, s1: 0.5, lane: this.laneOf(i), half: 0.44, color: mix(GROOVE[0], GROOVE[1], L), kind: 1, corner: lerp(5, 9, flat) * k });
      after.push({ s0: 0.502, s1: 0.5 + (this.flip ? 0.14 : 0.2), lane: this.laneOf(i), half: 0.44, color: mix(AFTER[0], AFTER[1], L), kind: 1, corner: 9 });
    }
    this.grooves.set(grooves);
    this.after.set(after);
    // Ticks are measured in lanes, but on a wide board they should not grow with them.
    var trim = Math.min(1, 54 * strip.k / strip.lane);
    var ticks = [], edge = this.rooms / 2 + 0.26 * trim, side = this.flip ? lerp(1, -1, flat) : 1;
    for (m = D.OPEN; m <= D.CLOSE; m += 5) {
      var hour = m % 60 === 0, half = m % 30 === 0, w = (hour ? 1.1 : 0.6) * k / Math.max(strip.len, 1);
      ticks.push({
        s0: along(m) - w, s1: along(m) + w, lane: side * (edge + (hour ? 0.11 : half ? 0.07 : 0.02) * trim),
        half: (hour ? 0.15 : half ? 0.11 : 0.06) * trim, color: mix(TICK[0], TICK[1], L), kind: 2, corner: 0.4
      });
    }
    this.ticks.set(ticks);
    function layer(marks, more) {
      var o = { marks: marks, anchor: strip.anchor, len: strip.len, bend: strip.bend, rot: strip.rot, lane: strip.lane, alpha: look.alpha, rise: 1 };
      for (var key in more) o[key] = more[key];
      return o;
    }
    var shade = lerp(0.62, 0.34, L);
    return [
      layer(self.grooves), layer(self.after, { alpha: look.alpha * smooth((flat - 0.8) / 0.2) }), layer(self.ticks, { alpha: look.alpha * 0.92 * smooth(Math.abs(side) * 1.6 - 0.6) }),
      layer(self.pieces, { shadow: shade, rise: look.rise }), layer(self.held, { shadow: shade, rise: look.rise })
    ];
  };

  var board = new DayDial(64);
  board.load(today, today.plan);
  board.born = still.matches || window.scrollY > 40 || location.hash.length > 1 ? -1e9 : 0;   // 0: not yet

  var mine = new DayDial(64);
  var wish = { rooms: 4, cases: 20 };

  /* The red hand: a straight bar of its own, so it can be a clock hand on the
   * ring and an upright line on the board. */
  var hands = { day: painter.marks(1, 1), turn: painter.marks(1, 1), year: painter.marks(1, 1) }, hub = painter.marks(1, 1);   // two can be on screen at once
  hub.set([{ s0: -0.5, s1: 0.5, lane: 0, half: 0.5, color: SIGNAL, kind: 3, height: 9, corner: 40, rim: 1.4, gloss: 0.9 }]);
  function handLayers(hand, strip, s, reachIn, reachOut, alpha) {
    var at = S.place(strip, s, 0), wide = 3.2 * clamp(strip.k, 0.4, 2);
    hand.set([{ s0: -0.5, s1: 0.5, lane: (reachIn + reachOut) / 2, half: (reachOut - reachIn) / 2, color: SIGNAL, kind: 3, height: 8, corner: 1.6, rim: 0.9, gloss: 0.9 }]);
    return [{ marks: hand, anchor: at, len: wide, bend: 0, rot: at.angle, lane: 1, alpha: alpha, shadow: 0.42 }];
  }

  /* ---------- eighteen minutes ---------- */

  var CREW = ['Room crew', 'Scrub tech', 'Nurse', 'Anesthesia', 'Surgeon', 'Next patient'];
  var DIAL_MINUTES = 36;       // so that a clean eighteen is exactly half a turn
  /* id, who, minutes, needs */
  var JOBS = [
    ['strip', [0], 7, []], ['table', [0], 2, ['strip']],
    ['clear', [1], 4, []], ['open', [1], 6, ['strip', 'clear']],
    ['nurse-pacu', [2], 4, []], ['chart', [2], 5, ['nurse-pacu']],
    ['doc-pacu', [3], 5, []], ['meet', [3], 5, ['doc-pacu']], ['setup', [3], 4, ['meet', 'strip']],
    ['family', [4], 4, []], ['dictate', [4], 3, ['family']], ['site', [4], 2, ['dictate', 'chart']],
    ['iv', [5], 6, []],
    ['count', [1, 2], 2, ['open', 'chart']],
    ['bring', [2, 3, 5], 3, ['count', 'setup', 'site', 'iv', 'table']]
  ];
  var SNAGS = [
    { id: 'consent', label: 'The consent isn’t signed', why: 'The nurse finds out when it is time to bring the patient back. The surgeon has to be found, and the consent has to be talked through.',
      jobs: [['find', [2], 4, ['count'], 1], ['consent', [4, 5], 5, ['find'], 1]], before: { bring: ['consent'] } },
    { id: 'bed', label: 'There’s no bed in recovery', why: 'The first patient has nowhere to go, so nobody can even start.',
      jobs: [['hold', [0, 1, 2, 3], 8, [], 1]], before: { strip: ['hold'], clear: ['hold'], 'nurse-pacu': ['hold'], 'doc-pacu': ['hold'] } },
    { id: 'tray', label: 'The implant tray is still in the sterilizer', why: 'The room is clean and everyone is ready. The scrub tech stands and waits for the tray.',
      jobs: [['tray', [1], 11, ['open'], 1]], before: { count: ['tray'] } }
  ];
  function turnover(snag) {
    var jobs = JOBS.concat(snag ? snag.jobs : []), end = {}, start = {}, total = 0;
    function finish(id) {
      if (end[id] != null) return end[id];
      var job = jobs.filter(function (j) { return j[0] === id; })[0];
      var needs = job[3].concat((snag && snag.before[id]) || []);
      start[id] = needs.reduce(function (t, n) { return Math.max(t, finish(n)); }, 0);
      return (end[id] = start[id] + job[2]);
    }
    var bars = [];
    jobs.forEach(function (j) {
      total = Math.max(total, finish(j[0]));
      j[1].forEach(function (who) { bars.push({ key: j[0] + who, who: who, from: start[j[0]], to: end[j[0]], snag: !!j[4] }); });
    });
    return { bars: bars, total: total, start: start };
  }
  var turn = {
    marks: painter.marks(48, 60), tracks: painter.marks(8, 260), ticks: painter.marks(40, 1),
    snag: null, plan: turnover(null), shown: {}, clock: 0, from: 0, running: false, seen: false
  };
  turn.tracks.set(CREW.map(function (_, i) {
    return { s0: -0.5, s1: 0.5, lane: 2.5 - i, half: 0.42, color: GROOVE[1], kind: 1, corner: 2 };
  }));
  turn.ticks.set(Array.from({ length: DIAL_MINUTES }, function (_, i) {
    var five = i % 5 === 0;
    return { s0: i / DIAL_MINUTES - 0.5 - (five ? 0.0011 : 0.0006), s1: i / DIAL_MINUTES - 0.5 + (five ? 0.0011 : 0.0006), lane: five ? 3.42 : 3.35, half: five ? 0.17 : 0.1, color: TICK[1], kind: 2, corner: 0.4 };
  }));
  function turnMarks() {
    var list = [], busy = false;
    turn.plan.bars.forEach(function (b) {
      var p = turn.shown[b.key] || (turn.shown[b.key] = { from: b.from, to: b.to, on: 0 });
      var pull = still.matches ? 1 : 0.16;
      p.from += (b.from - p.from) * pull;
      p.to += (b.to - p.to) * pull;
      if (Math.abs(b.from - p.from) + Math.abs(b.to - p.to) > 0.01) busy = true;
      var lit = smooth((turn.clock - b.from + 0.4) / 0.8);
      var e = b.who === 5 ? ENAMEL.sedation : b.who >= 3 ? ENAMEL.block : ENAMEL.general;
      list.push({
        s0: p.from / DIAL_MINUTES - 0.5 + 0.0016, s1: p.to / DIAL_MINUTES - 0.5 - 0.0016, lane: 2.5 - b.who, half: 0.35,
        color: b.snag ? SIGNAL : mix(PALE, e[1], 0.28 + 0.72 * lit), height: 1.5 + 4 * lit, corner: 5, rim: 1.2 + lit, gloss: 0.6
      });
    });
    turn.marks.set(list);
    return busy;
  }

  /* ---------- the year ---------- */

  /* [name, cadence, a fixed point the cadence counts from]. Cadences were checked against
   * CMS, NFPA and accreditor sources; several are facility policy, and the page says so. */
  var CHECKS = [
    ['Crash cart and defibrillator', 'day'], ['Anesthesia machine checkout', 'day'], ['Medication refrigerator', 'always'], ['Controlled-substance count', 'day'],
    ['Sterilizer spore test', 'week', 1], ['Eyewash station', 'week', 3], ['Generator inspection', 'week', 5],
    ['Generator under load', 'month', 6], ['Fire extinguishers', 'month', 12],
    ['Fire drill', 'quarter', 20], ['Quality committee', 'quarter', 47],
    ['Malignant hyperthermia drill', 'year', 280], ['Emergency exercise', 'year', 62], ['Infection-control risk review', 'year', 19], ['Medical gas inspection', 'year', 232]
  ];
  var theYear = operating.getUTCFullYear();
  var yearStart = new Date(Date.UTC(theYear, 0, 1));
  var yearDays = Math.round((Date.UTC(theYear + 1, 0, 1) - yearStart) / 864e5);
  function dayOfYear(date) { return Math.floor((date - yearStart) / 864e5); }
  function nextOpen(date) { while (closed(date)) date = addDays(date, 1); return date; }

  function lastDone(check, date) {
    var cadence = check[1], d = date, at;
    if (cadence === 'always') return d;
    if (cadence === 'day') { while (closed(d)) d = addDays(d, -1); return d; }
    if (cadence === 'week') { while (d.getUTCDay() !== check[2]) d = addDays(d, -1); while (closed(d)) d = addDays(d, -1); return d; }
    var y = date.getUTCFullYear(), m = date.getUTCMonth();
    if (cadence === 'month') {
      at = nextOpen(new Date(Date.UTC(y, m, check[2])));
      return at <= date ? at : nextOpen(new Date(Date.UTC(y, m - 1, check[2])));
    }
    if (cadence === 'quarter') {
      var q = Math.floor(m / 3) * 3;
      at = nextOpen(new Date(Date.UTC(y, q, check[2])));
      return at <= date ? at : nextOpen(new Date(Date.UTC(y, q - 3, check[2])));
    }
    at = nextOpen(new Date(Date.UTC(y, 0, check[2])));
    return at <= date ? at : nextOpen(new Date(Date.UTC(y - 1, 0, check[2])));
  }

  var YEAR_LANES = 8;
  var year = { marks: painter.marks(460, 8), long: painter.marks(32, 260), tracks: painter.marks(YEAR_LANES, 260), ticks: painter.marks(370, 1), at: 0, spin: null, day: -1 };
  (function buildYear() {
    var list = [], long = [], i, d, w;
    function arc(a, b, lane, half, color, rim) {
      var pad = 0.16;
      (b - a > 20 ? long : list).push({ s0: (a + pad) / yearDays - 0.5, s1: (b - pad) / yearDays - 0.5, lane: 3.5 - lane, half: half, color: color, height: 3.5, corner: 3, rim: rim || 1.4, gloss: 0.55 });
    }
    for (i = 0; i < yearDays; i++) if (!closed(addDays(yearStart, i))) arc(i, i + 1, 0, 0.4, ENAMEL.sedation[0], 1);
    w = (8 - yearStart.getUTCDay()) % 7;
    if (w) arc(0, w, 1, 0.38, ENAMEL.block[0]);
    for (i = w; i < yearDays; i += 7) arc(i, Math.min(i + 7, yearDays), 1, 0.38, ENAMEL.block[0]);
    for (i = 0; i < 12; i++) arc(dayOfYear(new Date(Date.UTC(theYear, i, 1))), dayOfYear(new Date(Date.UTC(theYear, i + 1, 1))), 2, 0.38, ENAMEL.general[0]);
    for (i = 0; i < 4; i++) arc(dayOfYear(new Date(Date.UTC(theYear, i * 3, 1))), dayOfYear(new Date(Date.UTC(theYear, i * 3 + 3, 1))), 3, 0.38, ENAMEL.sedation[0]);
    CHECKS.filter(function (c) { return c[1] === 'year'; }).forEach(function (c, k) {
      arc(0, c[2], 4 + k, 0.36, k % 2 ? ENAMEL.block[0] : ENAMEL.general[0]);
      arc(c[2], yearDays, 4 + k, 0.36, k % 2 ? ENAMEL.block[0] : ENAMEL.general[0]);
    });
    year.marks.set(list);
    year.long.set(long);
    year.tracks.set(Array.from({ length: YEAR_LANES }, function (_, k) {
      return { s0: -0.5, s1: 0.5, lane: 3.5 - k, half: 0.45, color: GROOVE[0], kind: 1, corner: 2 };
    }));
    var ticks = [];
    for (i = 0; i < yearDays; i++) {
      d = addDays(yearStart, i);
      var first = d.getUTCDate() === 1, monday = d.getUTCDay() === 1;
      ticks.push({ s0: i / yearDays - 0.5 - (first ? 0.0003 : 0.00012), s1: i / yearDays - 0.5 + (first ? 0.0003 : 0.00012), lane: first ? 4.42 : 4.28, half: first ? 0.26 : monday ? 0.13 : 0.07, color: TICK[0], kind: 2, corner: 0.3 });
    }
    year.ticks.set(ticks);
    year.at = dayOfYear(operating);
  })();

  /* ---------- the decade ---------- */

  var decade = { marks: painter.marks(2700, 2), total: 0 };
  (function buildDecade() {
    var list = [], end = midnight(startedAt), k, d, from, to, days, i, tone;
    for (k = 0; k < 10; k++) {
      from = new Date(Date.UTC(end.getUTCFullYear() - k - 1, end.getUTCMonth(), end.getUTCDate() + 1));
      to = new Date(Date.UTC(end.getUTCFullYear() - k, end.getUTCMonth(), end.getUTCDate()));
      days = [];
      for (d = from; d <= to; d = addDays(d, 1)) if (d.getUTCDay() % 6) days.push(d);
      for (i = 0; i < days.length; i++) {
        // Weeks alternate very slightly so the eye can count them.
        tone = Math.floor((days[i] - Date.UTC(2000, 0, 3)) / 6048e5) % 2 ? 0.0 : 0.34;
        list.push({ s0: (i + 0.17) / days.length - 0.5, s1: (i + 0.83) / days.length - 0.5, lane: 4.5 - k, half: 0.37, color: mix(ENAMEL.sedation[0], ENAMEL.block[0], tone), height: 2, corner: 1, rim: 0.7, gloss: 0.7, order: (9 - k) / 10 * 0.75 + i / days.length * 0.25 });
      }
      decade.total += days.length;
    }
    decade.marks.set(list);
  })();
  $('weekdays').textContent = decade.total.toLocaleString('en-US');

  /* ---------- layout ---------- */

  var el = {
    hero: $('top'), day: $('scheduling'), turn: $('workflow'), year: $('compliance'), decade: $('record'), founder: $('founder'), yours: $('contact')
  };
  var part = {
    heroText: document.querySelector('.hero-text'), now: $('now'), head: document.querySelector('.day-head'), board: $('board'), desk: $('desk'),
    turn: el.turn.querySelector('.side'), yearText: document.querySelector('.year-text'), yearHead: document.querySelector('.year-head'), grip: $('grip'),
    decade: el.decade.querySelector('.side'), yours: el.yours.querySelector('.side')
  };
  var view = {}, at = {}, geo = {}, pin = el.day.querySelector('.pin');
  var quality = 1;

  function layout() {
    var W = root.clientWidth, H = pin.clientHeight || window.innerHeight, full = stage.clientHeight || H;
    var tall = upright.matches, low = sideways.matches;
    view = { w: W, h: H, full: full, tall: tall, low: low, rem: parseFloat(getComputedStyle(root).fontSize) || 16 };
    var em = view.em = Math.max(1, view.rem / 16);     // lettering on the canvas grows with the type around it
    view.glow = Math.min(1, Math.sqrt(W * H) / 900);   // on a small screen a full-size lamp would light the words as brightly as the dial
    // Ordinary screens get a little more than they asked for: the polished rims are finer than a pixel.
    var ratio = clamp(window.devicePixelRatio || 1, 1.5, 2) * quality;
    painter.resize(W, full, ratio);
    var sharp = Math.min(window.devicePixelRatio || 1, 3);
    if (print.width !== Math.round(W * sharp) || print.height !== Math.round(full * sharp)) {
      print.width = Math.round(W * sharp);
      print.height = Math.round(full * sharp);
    }
    view.sharp = sharp;

    for (var key in el) at[key] = { top: el[key].offsetTop, end: el[key].offsetTop + el[key].offsetHeight - H };

    var gutter = parseFloat(getComputedStyle(part.now).left) || 20;
    var ro, lane, c;

    // the seal in the opening
    if (tall) {
      var space = part.heroText.offsetTop - 64;
      ro = Math.min(W * 0.4, space / 2.16);
      c = { x: W / 2, y: 58 + ro * 1.14 + (space - ro * 2.16) / 2 };
    } else {
      ro = Math.min(H * (low ? 0.36 : 0.4), W * 0.25);
      c = { x: W - gutter - ro * 1.12, y: H * (low ? 0.57 : 0.525) };
    }
    lane = ro * 0.088;
    geo.seal = ring(c, ro - 3 * lane, SWEEP, lane);
    geo.sealOuter = ro;

    // the board
    board.flip = tall;
    var headEnd = part.head.offsetTop + part.head.offsetHeight, deskTop = part.desk.offsetTop, len, x0;
    if (tall) {
      var top = headEnd + 28, bottom = deskTop - 10, left = 46;
      len = (bottom - top) / 1.14;                    // leaves an hour and a half past closing
      lane = (W - left - Math.min(gutter, 14)) / ROOMS;
      geo.board = { anchor: { x: left + lane * 3, y: top + len / 2 }, len: len, bend: 0, rot: Math.PI / 2, lane: lane, k: 1 };
    } else {
      x0 = gutter + 62 * em;
      len = (W - gutter - x0) / 1.2;                  // leaves two hours past closing
      var first = Math.max(headEnd, 20) + 66 * em, room = deskTop - (low ? 14 : 26 * em) - first;   // the hours go above the first room
      lane = clamp(room / ROOMS, low ? 17 : 22, 72 * em);
      geo.board = { anchor: { x: x0 + len / 2, y: first + (room - lane * ROOMS) / 2 + lane * 3 }, len: len, bend: 0, rot: 0, lane: lane, k: 1 };
    }

    // eighteen minutes
    if (tall) { ro = Math.min(W * 0.4, (part.turn.offsetTop - 60) * 0.43); c = { x: W / 2, y: 58 + ro * 1.12 }; }
    else { ro = Math.min(H * 0.385, W * (low ? 0.195 : 0.24)); c = { x: gutter + ro * 1.13, y: H * (low ? 0.55 : 0.52) }; }
    lane = ro * 0.1;
    geo.turn = ring(c, ro - 3 * lane, TAU, lane, Math.PI);
    geo.turnC = c;

    // the seal again, on the way out
    ro = Math.min(W, H) * 0.36; lane = ro * 0.088; c = { x: W / 2, y: H / 2 };
    geo.pass = ring(c, ro - 3 * lane, SWEEP, lane);
    geo.passC = c;

    // the year: a wheel far too big for the window, widened until the words fit inside it
    var crown = tall ? clamp(H * 0.2 - 50, 58, W < 600 ? 98 : 140) : low ? clamp(H * 0.17, 52, 66) : clamp(H * 0.13, 84, 150 * em), words = part.yearText, date = $('year-date'), foot = tall ? part.yearHead : words;
    var corners = [[date.offsetWidth / 2, words.offsetTop + date.offsetTop - 14], [Math.min(foot.offsetWidth, W) / 2, words.offsetTop + part.yearHead.offsetTop - 6]];
    lane = tall ? clamp(Math.min(H * 0.016, W * 0.028), 8.5, 20) : low ? clamp(H * 0.022, 6.5, 8) : clamp(H * 0.0235, 13, 25 * em);
    ro = Math.max(W * (tall ? 1.1 : 0.8), (H - crown) / 2 + 9 * lane);   // never small enough to see the far side
    while (ro < W * 4 && !corners.every(function (p) {
      var inner = ro - 8 * lane;
      return inner > p[0] && crown + ro - Math.sqrt(inner * inner - p[0] * p[0]) < p[1];
    })) ro *= 1.05;
    geo.yearR = ro - 4 * lane;
    geo.yearLane = lane;
    geo.yearC = { x: W / 2, y: crown + ro };
    geo.yearTop = { x: W / 2, y: crown };
    part.grip.style.height = Math.round(H - crown + 34) + 'px';

    // the decade
    if (tall) { ro = Math.min(W * 0.44, (part.decade.offsetTop - 70) * 0.48); c = { x: W / 2, y: 66 + ro }; }
    else { ro = Math.min(H * 0.42, W * 0.275); c = { x: W - gutter - ro * 1.03, y: H * 0.525 }; }
    lane = ro * 0.069;
    geo.decade = ring(c, ro - 5 * lane, TAU, lane, Math.PI);
    geo.decadeC = c;
    geo.decadeOuter = ro;

    // yours
    if (tall) { ro = Math.min(W * 0.4, (part.yours.offsetTop - 60) * 0.44); c = { x: W / 2, y: 62 + ro * 1.05 }; }
    else { ro = Math.min(H * 0.385, W * (low ? 0.195 : 0.235)); c = { x: gutter + ro * 1.14, y: H * (low ? 0.55 : 0.53) }; }
    geo.yoursC = c;
    geo.yoursOuter = ro;

    for (var id in nodes) nodes[id].dataset.size = '';      // the labels have to be fitted again
    dirty = true;
  }

  function yearStrip() {
    var s = (year.at + 0.5) / yearDays - 0.5;
    return ring(geo.yearC, geo.yearR, TAU, geo.yearLane, -s * TAU);
  }

  /* ---------- the board, by hand ---------- */

  var playing = { day: today, plan: today.plan };
  var nodes = {}, holding = null, tip, upsets;

  function describe(c, s, day) {
    var surgeon = day.surgeons.filter(function (x) { return x.id === c.surgeon; })[0];
    return { surgeon: surgeon ? surgeon.name : '', room: day.rooms[s.room].name, time: D.clock(s.start) + ' to ' + D.clock(s.start + c.dur) };
  }

  function buildBoard() {
    playing.day.rooms.forEach(function (r) {
      var label = document.createElement('span');
      label.className = 'room';
      label.dataset.room = r.id;
      part.board.appendChild(label);
    });
    tip = document.createElement('div');
    tip.className = 'tip';
    tip.setAttribute('aria-hidden', 'true');
    part.board.appendChild(tip);
    syncNodes();
  }

  function syncNodes() {
    var day = playing.day, plan = playing.plan.slice().sort(function (a, b) { return a.room - b.room || a.start - b.start; });
    var focused = document.activeElement;
    plan.forEach(function (s) {
      var c = board.cases[s.id], node = nodes[s.id];
      if (!node) {
        node = nodes[s.id] = document.createElement('button');
        node.type = 'button';
        node.className = 'piece' + (anesthetic(c) === 'general' ? ' on-dark' : '');
        node.dataset.id = s.id;
        node.innerHTML = '<span></span><small></small>';
        node.tabIndex = -1;
        grab(node);
      }
      part.board.insertBefore(node, tip);
      var d = describe(c, s, day), late = s.start - day.booked[s.id];
      node.setAttribute('aria-label', [c.proc, d.surgeon, d.room, d.time, ANESTHETIC_NAME[anesthetic(c)].toLowerCase()]
        .concat(late >= 15 ? late + ' minutes late' : []).join(', '));
      node.dataset.surgeon = d.surgeon.replace('Dr. ', '');
    });
    Object.keys(nodes).forEach(function (id) {
      if (!board.cases[id]) { nodes[id].remove(); delete nodes[id]; }
    });
    // One patient is in the Tab order and the arrow keys reach the rest.
    if (!Object.keys(nodes).some(function (id) { return nodes[id].tabIndex === 0; })) nodes[plan[0].id].tabIndex = 0;
    // The buttons are kept in reading order, and moving one in the document takes its focus away.
    if (focused !== document.activeElement && part.board.contains(focused)) focused.focus({ preventScroll: true });
  }

  function wordWidth(text, rems) {
    ink.font = '500 ' + rems * view.rem + 'px Commissioner, sans-serif';
    return ink.measureText(text).width;
  }

  /* Put each button over its enamel. */
  function placeNodes() {
    var strip = geo.board, tall = view.tall;
    for (var id in nodes) {
      var p = board.show[id], c = board.cases[id], node = nodes[id];
      if (!p) continue;
      var long = strip.len * p.dur / (D.CLOSE - D.OPEN), wide = strip.lane * 0.78;
      var mid = S.place(strip, along(p.start + p.dur / 2), board.laneOf(p.room) * strip.lane);
      var w = tall ? wide : long, h = tall ? long : wide;
      node.style.transform = 'translate(' + (mid.x - w / 2).toFixed(1) + 'px,' + (mid.y - h / 2 - p.lift * 0.35).toFixed(1) + 'px)';
      var key = Math.round(w) + 'x' + Math.round(h);
      if (node.dataset.size !== key) {
        node.dataset.size = key;
        node.style.width = w.toFixed(1) + 'px';
        node.style.height = h.toFixed(1) + 'px';
        // The full name if it fits, then the short one, then nothing: the tip has it either way.
        var narrow = !tall && wordWidth(c.short, 0.84) + 0.95 * view.rem > w;
        var text = (tall && w < 70 && SHORTEST[c.proc]) || (tall ? w < 110 : narrow) && TAG[c.proc] || c.short;
        node.classList.toggle('narrow', narrow);
        node.classList.toggle('thin', !tall && h < 33 * view.em);
        node.classList.toggle('tiny', tall ? h < (w < 70 ? 15 : 17) : narrow && wordWidth(text, 0.72) + 0.4 * view.rem > w);
        node.firstChild.textContent = text;
        node.lastChild.textContent = node.dataset.surgeon;
      }
    }
    part.board.querySelectorAll('.room').forEach(function (label) {
      var lane = board.laneOf(+label.dataset.room) * strip.lane, q = S.place(strip, -0.5, lane);
      var name = playing.day.rooms[label.dataset.room].name;
      if (tall && view.w < 600) name = name.replace('Endo ', 'GI ');
      if (label.textContent !== name) label.textContent = name;
      label.style.transform = tall
        ? 'translate(' + q.x.toFixed(1) + 'px,' + (q.y - 19).toFixed(1) + 'px) translateX(-50%)'
        : 'translate(' + (q.x - 60 * view.em).toFixed(1) + 'px,' + (q.y - 7 * view.em).toFixed(1) + 'px)';
    });
  }

  function showTip(id) {
    var c = board.cases[id], s = playing.plan.filter(function (x) { return x.id === id; })[0];
    if (!c || !s) return;
    var d = describe(c, s, playing.day), late = s.start - playing.day.booked[id];
    tip.innerHTML = '';
    var b = document.createElement('b');
    b.textContent = c.proc;
    tip.appendChild(b);
    tip.appendChild(document.createTextNode(d.surgeon + ', ' + d.time + '. ' + ANESTHETIC_NAME[anesthetic(c)] + '. '));
    if (late >= 15) {
      var em = document.createElement('em');
      em.textContent = late + ' minutes late.';
      tip.appendChild(em);
    }
    var box = nodes[id].getBoundingClientRect(), host = part.board.getBoundingClientRect();
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = clamp(box.left - host.left + box.width / 2 - tw / 2, 8, view.w - tw - 8);
    var y = box.top - host.top - th - 10;
    if (y < 8) y = box.bottom - host.top + 10;
    tip.style.transform = 'translate(' + x.toFixed(0) + 'px,' + y.toFixed(0) + 'px)';
    tip.classList.add('show');
  }
  function hideTip() { tip.classList.remove('show'); }
  document.addEventListener('pointerdown', function (e) { if (tip && !(e.target.closest && e.target.closest('.piece'))) hideTip(); });

  function spot(x, y) {
    var strip = geo.board, dx = x - strip.anchor.x, dy = strip.anchor.y - y;
    var c = Math.cos(strip.rot), k = Math.sin(strip.rot);
    var u = c * dx - k * dy, v = k * dx + c * dy;
    var lane = v / strip.lane, mid = (ROOMS - 1) / 2;
    return { minute: (u / strip.len + 0.5) * (D.CLOSE - D.OPEN) + D.OPEN, room: board.flip ? lane + mid : mid - lane };
  }

  function tryMove(id, room, start) {
    var base = holding.base, plan = D.move(playing.day, base, id, room, start);
    var clash = clashes(playing.day, plan);
    board.send(playing.day, plan, { clash: clash.ids });
    holding.plan = plan;
    holding.clash = clash;
  }
  function clashes(day, plan) {
    var ids = {}, first = null;
    D.conflicts(day, plan).forEach(function (x) {
      if (x.type !== 'surgeon' && x.type !== 'early') return;
      ids[x.a] = true;
      if (x.b) ids[x.b] = true;
      first = first || x;
    });
    return { ids: ids, first: first };
  }

  function lift(id) {
    var slot = playing.plan.filter(function (s) { return s.id === id; })[0];
    holding = { id: id, base: playing.plan, plan: playing.plan, room: slot.room, start: slot.start, clash: { ids: {} } };
    board.show[id].move = null;
    board.show[id].lift = 14;
    nodes[id].classList.add('held');
    hideTip();
    dirty = true;
  }
  function drop(keep) {
    var id = holding.id, held = holding;
    holding = null;
    dirty = true;
    nodes[id].classList.remove('held');
    playing.plan = keep ? held.plan : held.base;
    var clash = clashes(playing.day, playing.plan);
    board.send(playing.day, playing.plan, { clash: clash.ids });
    syncNodes();
    report(clash.first ? whoClashes(clash.first) : keep && held.plan !== held.base ? null : '');
  }
  function whoClashes(x) {
    var c = board.cases[x.a], who = playing.day.surgeons.filter(function (s) { return s.id === c.surgeon; })[0].name;
    if (x.type === 'surgeon') return who + ' would be in two rooms at ' + D.clock(x.at) + '.';
    return c.readyAt > x.at ? 'That patient is not ready before ' + D.clock(c.readyAt) + '.' : who + ' is not here before ' + D.clock(playing.day.notBefore[c.surgeon]) + '.';
  }
  function wrongRoom(c) { return playing.day.rooms[0].kind === c.kind ? 'That one needs an operating room.' : 'That one belongs in an endoscopy room.'; }

  function grab(node) {
    var id = node.dataset.id, down = null, timer = 0;
    node.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && !holding) showTip(id); });
    node.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse' && !holding) hideTip(); });   // a lifted finger leaves too
    node.addEventListener('focus', function () { if (node.matches(':focus-visible')) showTip(id); });
    node.addEventListener('blur', function () { hideTip(); if (holding && holding.keys && holding.id === id) drop(true); });

    node.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      var p = board.show[id], s = spot(e.clientX, e.clientY);
      down = { x: e.clientX, y: e.clientY, grip: s.minute - p.start, id: e.pointerId, touch: e.pointerType !== 'mouse' };
      // A finger has to rest first; otherwise it is scrolling the page.
      if (down.touch) timer = setTimeout(function () { if (down) { pick(); if (navigator.vibrate) navigator.vibrate(8); } }, 230);
    });
    function pick() {
      try { node.setPointerCapture(down.id); } catch (_) { /* the pointer has already gone */ }
      lift(id);
    }
    node.addEventListener('pointermove', function (e) {
      if (!down) return;
      var far = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (!holding) {
        if (down.touch) { if (far > 9) { clearTimeout(timer); down = null; } return; }
        if (far < 4) return;
        pick();
      }
      var s = spot(e.clientX, e.clientY), room = clamp(Math.round(s.room), 0, ROOMS - 1), start = s.minute - down.grip;
      var p = board.show[id];
      var snap = Math.round(start / 5) * 5;
      if (snap !== holding.start || room !== holding.room) {
        holding.start = snap;
        holding.room = room;
        tryMove(id, room, snap);
      }
      p.move = null;
      p.room = clamp(s.room, -0.6, ROOMS - 0.4);
      p.start = start;
      p.lift = 14;
      p.alarm = holding.clash.ids[id] ? 1 : 0;
      dirty = true;
    });
    function up(keep) {
      return function () {
        clearTimeout(timer);
        if (holding && down && holding.id === id) {
          var refused = holding.room !== holding.base.filter(function (s) { return s.id === id; })[0].room && holding.plan.filter(function (s) { return s.id === id; })[0].room !== holding.room;
          drop(keep);
          if (refused) report(wrongRoom(board.cases[id]));
        } else if (keep && down && down.touch) showTip(id);
        down = null;
      };
    }
    node.addEventListener('pointerup', up(true));
    node.addEventListener('pointercancel', up(false));
    node.addEventListener('touchmove', function (e) { if (holding) e.preventDefault(); }, { passive: false });
    node.addEventListener('contextmenu', function (e) { if (holding) e.preventDefault(); });

    // Enter, Space and assistive technology all arrive as a click with no pointer behind it.
    // A screen reader in Firefox still counts it as one click, so an empty pointer type decides too.
    node.addEventListener('click', function (e) {
      if (e.detail && e.pointerType !== '') return;
      if (holding) drop(true); else { lift(id); holding.keys = true; report('Picked up. Arrow keys move it, Enter puts it down, Escape puts it back.'); }
    });
    node.addEventListener('keydown', function (e) {
      var step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (step && view.tall) step = [step[1], step[0]];
      if (e.key === 'Escape' && holding) {
        drop(false);
        report('Put back.');
      } else if (step) {
        e.preventDefault();
        if (holding) {
          holding.start = clamp(holding.start + step[0] * 5, D.OPEN, D.CLOSE + 60);
          holding.room = clamp(holding.room + step[1], 0, ROOMS - 1);
          tryMove(id, holding.room, holding.start);
          var here = holding.plan.filter(function (s) { return s.id === id; })[0], d = describe(board.cases[id], here, playing.day);
          report(here.room !== holding.room ? wrongRoom(board.cases[id]) : holding.clash.first ? whoClashes(holding.clash.first) : d.room + ', ' + d.time + '.');
        } else {
          wander(id, step);
        }
      }
    });
  }

  /* Arrow keys walk from patient to patient until one is picked up. */
  function wander(id, step) {
    var here = playing.plan.filter(function (s) { return s.id === id; })[0], best = null, cost = Infinity;
    playing.plan.forEach(function (s) {
      var dr = s.room - here.room, dt = s.start - here.start, c;
      if (step[0] ? dr !== 0 || dt * step[0] <= 0 : dr * step[1] <= 0) return;
      c = step[0] ? Math.abs(dt) : Math.abs(dr) * 1000 + Math.abs(dt);
      if (c < cost) { cost = c; best = s.id; }
    });
    if (!best) return;
    nodes[id].tabIndex = -1;
    nodes[best].tabIndex = 0;
    nodes[best].focus();
  }

  /* ---------- upsets and the search ---------- */

  var suggestions = D.suggest(today);

  function report(text) {
    var m = D.metrics(playing.day, playing.plan);
    $('r-last').textContent = D.clockLong(m.lastOut);
    $('r-over').textContent = m.overtime + ' min';
    $('r-late').textContent = m.delayed;
    $('r-last').classList.toggle('bad', m.lastOut > D.CLOSE);
    $('r-over').classList.toggle('bad', m.overtime > 0);
    $('r-late').classList.toggle('bad', m.delayed > 0);
    if (text === '') return;
    if (text == null) {
      text = m.delayed
        ? plural(m.delayed, 'patient is', 'patients are') + ' running late, and the last case ends at ' + D.clockLong(m.lastOut) + '.'
        : 'Everyone is on time. The last case ends at ' + D.clockLong(m.lastOut) + '.';
    }
    $('said').textContent = text;
  }

  function buildUpsets() {
    upsets = [
      { label: suggestions.late.label, run: function () { return D.late(playing.day, playing.plan, suggestions.late.surgeon, suggestions.late.minutes); } },
      { label: suggestions.overrun.label, run: function () { return D.overrun(playing.day, playing.plan, suggestions.overrun.caseId, suggestions.overrun.minutes); } },
      { label: suggestions.addOn.label, run: function () { return D.addOn(playing.day, playing.plan, suggestions.addOn); } }
    ];
    upsets.forEach(function (u) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = u.label;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        if (b.getAttribute('aria-pressed') === 'true') return;
        b.setAttribute('aria-pressed', 'true');
        var next = u.run();
        playing.day = next.day;
        playing.plan = next.plan;
        board.send(playing.day, playing.plan, { stagger: true });
        syncNodes();
        report();
        dirty = true;
      });
      u.button = b;
      $('upsets').appendChild(b);
    });

    $('replan').addEventListener('click', function () {
      var t0 = performance.now();
      var out = D.replan(playing.day, playing.plan, { seed: 7 });
      var ms = Math.max(1, Math.round(performance.now() - t0));
      var before = D.metrics(playing.day, playing.plan), after = D.metrics(playing.day, out.plan);
      playing.plan = out.plan;
      board.send(playing.day, playing.plan, { stagger: true });
      syncNodes();
      var tried = out.tried.toLocaleString('en-US') + ' arrangements in ' + ms + (ms === 1 ? ' millisecond' : ' milliseconds');
      if (!out.moved.length) report('Tried ' + tried + ' and found nothing better. This plan holds.');
      else {
        var won = before.overtime - after.overtime, sooner = before.lastOut - after.lastOut, later = after.delayed - before.delayed;
        report('Tried ' + tried + '. Moved ' + plural(out.moved.length, 'patient', 'patients') +
          (out.roomChanges ? ', ' + out.roomChanges + ' to another room' : '') +
          (won > 0 ? ', and took ' + won + ' minutes off the overtime' : sooner > 0 ? ', and the last case ends ' + sooner + ' minutes sooner' : '') +
          (later > 0 ? ', but ' + plural(later, 'more patient runs', 'more patients run') + ' late.' : '.'));
      }
      dirty = true;
    });

    $('reset').addEventListener('click', function () {
      playing.day = today;
      playing.plan = today.plan;
      upsets.forEach(function (u) { u.button.setAttribute('aria-pressed', 'false'); });
      board.send(today, today.plan, { stagger: true });
      syncNodes();
      report('Back to the plan as booked.');
      dirty = true;
    });
  }

  /* ---------- the other controls ---------- */

  function buildSnags() {
    SNAGS.forEach(function (snag) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = snag.label;
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', function () {
        var on = turn.snag !== snag;
        turn.snag = on ? snag : null;
        Array.prototype.forEach.call($('snags').children, function (x) { x.setAttribute('aria-pressed', String(on && x === b)); });
        turn.plan = turnover(turn.snag);
        turn.shown = Object.keys(turn.shown).reduce(function (keep, key) {
          if (turn.plan.bars.some(function (bar) { return bar.key === key; })) keep[key] = turn.shown[key];
          return keep;
        }, {});
        var extra = turn.plan.total - 18, gaps = today.cases.length - ROOMS;
        $('turn-said').textContent = on
          ? snag.why + ' ' + turn.plan.total + ' minutes. Lose ' + extra + ' at each of ' + (isToday ? 'today' : weekday) + '’s ' + gaps + ' turnovers and ' + hours(extra * gaps) + ' of operating time is gone.'
          : 'Back to eighteen. This is a good one.';
        runTurn();
      });
      $('snags').appendChild(b);
    });
  }
  function hours(minutes) {
    var h = Math.round(minutes / 30) / 2;
    return (h % 1 ? (h < 1 ? 'half an hour' : Math.floor(h) + '½ hours') : plural(h, 'hour', 'hours'));
  }
  function runTurn() {
    turn.seen = true;
    if (still.matches) { turn.clock = turn.plan.total; turn.running = false; } else { turn.from = performance.now(); turn.clock = 0; turn.running = true; }
    dirty = true;
  }

  function shortDate(d) { return MONTHS[d.getUTCMonth()].slice(0, 3) + ' ' + d.getUTCDate(); }
  function longDate(d) { return DAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); }

  function buildChecks() {
    CHECKS.forEach(function (c) {
      var li = document.createElement('li');
      li.innerHTML = '<span></span><span></span>';
      li.firstChild.textContent = c[0];
      $('checks').appendChild(li);
    });
  }
  function readYear() {
    var i = ((Math.round(year.at) % yearDays) + yearDays) % yearDays;
    if (i === year.day) return;
    year.day = i;
    var date = addDays(yearStart, i), off = closed(date);
    $('year-date').textContent = longDate(date);
    part.grip.setAttribute('aria-valuenow', i + 1);
    part.grip.setAttribute('aria-valuemax', yearDays);
    part.grip.setAttribute('aria-valuetext', longDate(date) + (off ? ', closed' : ', every check current'));
    var rows = $('checks').children;
    CHECKS.forEach(function (c, k) {
      var done = lastDone(c, date), same = done.getTime() === date.getTime();
      rows[k].lastChild.textContent = same && (c[1] === 'day' || c[1] === 'always') ? 'This morning' : same ? 'Today' : shortDate(done);
    });
  }
  function tellYear() {
    var date = addDays(yearStart, year.day);
    $('year-said').textContent = longDate(date) + '. ' + (closed(date) ? 'The center is closed.' : 'Every check is current.');
  }
  function spinTo(index, laps, ms) {
    if (still.matches) { year.at = index; readYear(); tellYear(); dirty = true; return; }
    var from = year.at, to = index;
    while (to < from + laps * yearDays) to += yearDays;
    year.spin = { from: from, to: to, t0: performance.now(), ms: ms };
    dirty = true;
  }
  function buildYearControls() {
    $('spin').addEventListener('click', function () {
      var i;
      do { i = Math.floor(Math.random() * yearDays); } while (closed(addDays(yearStart, i)));
      spinTo(i, 1.6, 4200);
    });
    var grip = part.grip, drag = null;
    grip.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      drag = { x: e.clientX, at: year.at, v: 0, t: performance.now(), lastX: e.clientX };
      year.spin = null;
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var per = yearDays / (TAU * (geo.yearR + 3 * geo.yearLane)), now = performance.now();
      year.at = drag.at - (e.clientX - drag.x) * per;
      var dt = Math.max(now - drag.t, 1);
      drag.v = lerp(drag.v, -(e.clientX - drag.lastX) * per / dt, 0.4);
      drag.t = now;
      drag.lastX = e.clientX;
      dirty = true;
    });
    function let_go() {
      if (!drag) return;
      var push = Math.abs(drag.v) < 0.004 || performance.now() - drag.t > 90 ? 0 : drag.v * 900;
      var to = Math.round(year.at + clamp(push, -500, 500));
      drag = null;
      if (still.matches) { year.at = to; dirty = true; return; }
      year.spin = { from: year.at, to: to, t0: performance.now(), ms: 500 + Math.min(Math.abs(push) * 14, 2400) };
      dirty = true;
    }
    grip.addEventListener('pointerup', let_go);
    grip.addEventListener('pointercancel', let_go);
    grip.addEventListener('keydown', function (e) {
      var by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 30, PageDown: -30 }[e.key];
      if (!by) return;
      e.preventDefault();
      year.spin = null;
      year.at = Math.round(year.at) + by;
      dirty = true;
    });
  }

  function buildYours() {
    function apply() {
      $('v-rooms').textContent = wish.rooms;
      $('v-cases').textContent = wish.cases;
      var day = D.synth(wish);
      mine.show = {};
      mine.load(day, day.plan);
      mine.born = performance.now();
      var rooms = plural(wish.rooms, 'operating room', 'operating rooms'), cases = plural(wish.cases, 'patient', 'patients');
      $('send').href = 'mailto:Anesthesiologist@me.com?subject=' + encodeURIComponent('Our day: ' + rooms + ', ' + cases) +
        '&body=' + encodeURIComponent('Hello,\n\nWe run ' + rooms + ' and about ' + cases + ' on a normal day.\n\nWhat we would like to fix:\n\n');
      dirty = true;
    }
    Array.prototype.forEach.call(document.querySelectorAll('.stepper'), function (row) {
      var field = row.dataset.field, min = +row.dataset.min, max = +row.dataset.max;
      row.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        wish[field] = clamp(wish[field] + +b.dataset.step, min, max);
        apply();
      });
    });
    apply();
  }

  /* ---------- the seal pressed into the founder's page, with today's date ---------- */

  function press() {
    var R = 170, lane = R * 0.088, cuts = [], lines = [], ticks = [], i, r;
    function at(r, a) { return (200 + r * Math.sin(a)).toFixed(1) + ' ' + (200 - r * Math.cos(a)).toFixed(1); }
    today.plan.forEach(function (s) {
      var a = along(s.start) * SWEEP + 0.012, b = along(s.start + board.cases[s.id].dur) * SWEEP - 0.012, r = R - (s.room + 0.5) * lane;
      cuts.push('M' + at(r, a) + 'A' + r.toFixed(1) + ' ' + r.toFixed(1) + ' 0 ' + (b - a > Math.PI ? 1 : 0) + ' 1 ' + at(r, b));
    });
    for (i = 0; i <= 60; i++) ticks.push('M' + at(R + 5, (i / 60 - 0.5) * SWEEP) + 'L' + at(R + (i % 6 ? 8 : 13), (i / 60 - 0.5) * SWEEP));
    for (r = 14; r < R * 0.43; r += 6.4) {
      for (i = 0; i <= 288; i++) {
        var x = (i / 24 + r / 86 + 0.36) % 1;
        lines.push((i ? 'L' : 'M') + at(r + 7 * (r / 73) * smooth((x - 0.3) / 0.12) * (1 - smooth((x - 0.86) / 0.09)), i / 288 * TAU));
      }
    }
    $('stamp').innerHTML = '<svg viewBox="0 0 400 400"><defs><filter id="die" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceAlpha" stdDeviation="1"/><feDiffuseLighting surfaceScale="0.62" diffuseConstant="1" lighting-color="#ffffff"><feDistantLight azimuth="236" elevation="45"/></feDiffuseLighting>' +
      '<feComponentTransfer><feFuncR type="linear" slope="0.7099"/><feFuncG type="linear" slope="0.7099"/><feFuncB type="linear" slope="0.7099"/></feComponentTransfer></filter></defs>' +
      '<g filter="url(#die)" fill="none" stroke="#000000"><rect width="400" height="400" stroke="none" fill="#000000" fill-opacity="0"/>' +
      '<circle cx="200" cy="200" r="193" stroke-width="3"/><path d="' + cuts.join('') + '" stroke-width="' + (lane * 0.7).toFixed(1) + '"/><path d="' + ticks.join('') + '" stroke-width="1.5"/>' +
      '<path d="' + lines.join('') + '" stroke-width="1.7" stroke-linejoin="round"/><g fill="#000000" stroke="none" text-anchor="middle"><text x="200" y="332" font-size="19"></text><text x="200" y="352" font-size="13.5"></text></g></g></svg>';
    var words = $('stamp').querySelectorAll('text');
    words[0].textContent = weekday;
    words[1].textContent = MONTHS[operating.getUTCMonth()] + ' ' + operating.getUTCDate();
  }

  /* ---------- lettering ---------- */

  function letter(text, x, y, size, color, alpha, opts) {
    if (alpha <= 0.01) return;
    opts = opts || {};
    ink.globalAlpha = alpha;
    ink.fillStyle = css(color);
    ink.font = (opts.weight || 400) + ' ' + size.toFixed(1) + 'px ' + (opts.plain ? 'Commissioner, sans-serif' : '"Faculty Glyphic", Optima, sans-serif');
    ink.textAlign = opts.align || 'center';
    ink.textBaseline = opts.base || 'middle';
    if (opts.turn) {
      ink.save();
      ink.translate(x, y);
      ink.rotate(opts.turn);
      ink.fillText(text, 0, 0);
      ink.restore();
    } else ink.fillText(text, x, y);
  }

  function letterDay(dial, strip, look, outer, dated) {
    var tone = mix(INKS[0], INKS[1], look.day), size = clamp(outer * 0.05, 12, 21 * view.em);
    var k = strip.k, seen = look.alpha * smooth((k - 0.45) / 0.4) * (1 - smooth((k - 1.5) / 1.2));
    if (seen <= 0.01) return;
    var side = dial.flip ? lerp(1, -1, look.flat) : 1, trim = Math.min(1, 54 * view.em * k / strip.lane);
    seen *= smooth(Math.abs(side) * 1.6 - 0.6);      // the hours change sides as an upright board turns; not through the patients
    var hours = lerp(size, (view.tall ? 12 : 17) * view.em, look.flat) * k, off = (dial.rooms / 2 + 0.52 * trim) * strip.lane + hours * 0.82;
    for (var h = 7; h <= 17; h++) {
      var p = S.place(strip, along(h * 60), side * off);
      letter(String(h > 12 ? h - 12 : h), p.x, p.y, hours, tone, seen);
    }
    if (look.flat > 0.9 && !dial.flip) {
      [18, 19].forEach(function (late) {
        var q = S.place(strip, along(late * 60), off);
        letter(String(late - 12), q.x - (late === 19 ? 5 : 0), q.y, hours, tone, seen * 0.5 * smooth((look.flat - 0.9) / 0.1));
      });
    }
    if (dated && look.flat < 0.3) {
      var c = centreOf(strip), a = seen * (1 - smooth(look.flat / 0.12));
      var big = clamp(outer * 0.082, 14, 32 * view.em), little = clamp(outer * 0.05, 11, 18 * view.em), apart = Math.max(outer * 0.11, big * 0.62 + little * 0.55);
      letter(dated[0], c.x, c.y + outer * 0.815 - apart / 2, big, tone, a);
      letter(dated[1], c.x, c.y + outer * 0.815 + apart / 2, little, tone, a * 0.85);
    }
  }

  /* ---------- one frame ---------- */

  var lamp = { x: 0, y: 0, z: 330, reach: 620 }, pointer = null, dirty = true, scrollAt = window.scrollY, last = 0, slow = 0, frames = 0;
  var gapAt = null, veiled = false, drawn = 0;
  var stale = false;           // resizing a canvas wipes it, so layout only ever runs in a frame that goes on to draw

  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'mouse') { pointer = { x: e.clientX, y: e.clientY }; dirty = true; }
  }, { passive: true });

  function findGap() {
    // A real turnover, mid-morning, to fly into.
    var best = null;
    for (var r = 0; r < 4; r++) {
      var list = playing.plan.filter(function (s) { return s.room === r; }).sort(function (a, b) { return a.start - b.start; });
      for (var i = 1; i < list.length; i++) {
        var from = list[i - 1].start + board.cases[list[i - 1].id].dur, m = (from + list[i].start) / 2, off = Math.abs(m - 660) + Math.abs(r - 1.5) * 20;
        if (!best || off < best.off) best = { minute: m, room: r, off: off };
      }
    }
    return best || { minute: 660, room: 1 };
  }

  function show(node, a) {
    a = Math.round(clamp(a, 0, 1) * 100) / 100;
    if (node.shown === a) return;
    node.shown = a;
    node.style.opacity = a;
    node.style.pointerEvents = a < 0.6 ? 'none' : '';
    // Children that switch pointer events back on need telling separately.
    node.classList.toggle('away', a < 0.6);
  }
  function sceneShow(s) { return smooth((scrollAt - (at[s].top - view.h * 0.24)) / (view.h * 0.22)) * (1 - smooth((scrollAt - at[s].end) / (view.h * 0.16))); }

  function pull(z, k) { return (1 - Math.pow(k, -z)) / (1 - 1 / k); }
  function between(a, b, t) { return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }; }

  function tick(now) {
    requestAnimationFrame(tick);
    if (document.hidden) { last = now; return; }
    if (stale) { stale = false; layout(); }
    var dt = Math.min((now - last) / 1000, 0.1);
    last = now;

    var target = window.scrollY, h = view.h;
    if (still.matches) scrollAt = target;
    else {
      var before = scrollAt;
      scrollAt += (target - scrollAt) * (1 - Math.exp(-dt * 13));
      if (Math.abs(target - scrollAt) < 0.4) scrollAt = target;
      if (scrollAt !== before) dirty = true;
    }
    var y = scrollAt;

    // Where are we?
    var u = span(y, h * 0.05, at.day.top + h * 0.4);
    var z = 1, out = false;
    if (y > at.day.end) z = 1 - smooth(span(y, at.day.end, at.turn.top - h * 0.06));
    if (y > at.turn.end) { out = true; z = 2 * smooth(span(y, at.turn.end, at.year.top - h * 0.04)); }
    if (y > at.year.end) z = 2 + smooth(span(y, at.year.end, at.decade.top - h * 0.04));
    var home = y > at.founder.top - h * 0.02;
    if (still.matches) { u = u < 0.5 ? 0 : 1; z = Math.round(z); }
    var unroll = smooth(u);
    var lights = home || y > at.year.top ? 0 : out ? 1 - smooth(z / 0.8) : smooth((u - 0.3) / 0.55);

    // Text comes and goes with its scene.
    show(part.heroText, 1 - smooth((y - h * 0.12) / (h * 0.3)));
    show(part.now, 1 - smooth((y - h * 0.02) / (h * 0.14)));
    var dayOut = 1 - smooth((y - (at.day.end - h * 0.1)) / (h * 0.1));
    show(part.head, smooth((u - 0.74) / 0.2) * dayOut);
    var ready = smooth((y - (at.day.top + h * 0.38)) / (h * 0.12)) * dayOut;
    show(part.board, ready);
    show(part.desk, ready);
    show(part.turn, sceneShow('turn'));
    show(part.yearText, sceneShow('year'));
    show(part.grip, sceneShow('year'));
    show(part.decade, smooth((y - (at.decade.top - h * 0.24)) / (h * 0.22)));

    var over = y + 40;
    var paper = over > at.founder.top && over < at.yours.top;
    var tone = paper ? 'paper' : lights > 0.28 && !home ? 'light' : 'dark';
    if (root.dataset.tone !== tone) {
      root.dataset.tone = tone;
      document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).backgroundColor;
    }
    var passing = paper || (home ? y > at.yours.top + h * 0.02 : Math.abs(z - Math.round(z)) > 0.03);
    if (passing !== veiled) { veiled = passing; root.toggleAttribute('data-veil', passing); }

    // Is anything moving by itself?
    var alive = false;
    if (board.step(now)) alive = true;
    if (holding) alive = true;
    var turnVisible = !home && z < 0.6;
    if (turnVisible && !turn.seen && y > at.turn.top - h * 0.1) runTurn();
    if (turn.running) {
      turn.clock = Math.min((now - turn.from) / 1000 * 3.6, turn.plan.total);
      if (turn.clock >= turn.plan.total) turn.running = false;
      alive = true;
    }
    if (year.spin) {
      var t = clamp((now - year.spin.t0) / year.spin.ms, 0, 1);
      year.at = lerp(year.spin.from, year.spin.to, 1 - Math.pow(1 - t, 3.4));
      if (t >= 1) { year.at = ((year.spin.to % yearDays) + yearDays) % yearDays; year.spin = null; readYear(); tellYear(); }
      alive = true;
    }
    if (!board.born) board.born = now;
    if (home && now - mine.born < 1500 || now - board.born < 1800) alive = true;

    var hidden = y > at.founder.top && y < at.yours.top - h;   // the founder page covers the canvas
    var breathing = !still.matches && !hidden && (home || u < 0.3 || (z > 0.6 && z < 1.4 && out));

    // The lamp leans toward the pointer but stays with its dial. Over the words it would wash them out.
    var focus;
    var c = wall(), minute = minutesOf(c);

    var layers = [], centre, rose = { x: 0, y: 0, r: 1, a: 0 }, look, strip;
    ink.setTransform(view.sharp, 0, 0, view.sharp, 0, 0);

    var gone = Math.max(0, y - at.yours.top);      // your own day leaves with its section, and takes the light along
    if (home) focus = { x: geo.yoursC.x, y: geo.yoursC.y - gone };
    else if (z > 2.4) focus = geo.decadeC;
    else if (z > 1.4) focus = { x: geo.yearTop.x, y: geo.yearTop.y + 60 };
    else if (z < 0.5) focus = geo.turnC;
    else focus = u < 0.5 ? centreOf(geo.seal) : { x: view.w * 0.5, y: geo.board.anchor.y };
    var want = { x: focus.x - Math.min(view.w * 0.2, 260), y: focus.y - h * 0.31 }, reach = Math.min(view.w, h) * 0.17;
    if (pointer) {
      want.x += clamp((pointer.x - want.x) * 0.4, -reach, reach);
      want.y += clamp((pointer.y - want.y) * 0.4, -reach, reach);
    } else if (breathing) want.x += Math.sin(now / 5200) * 40;
    want.x = Math.max(want.x, view.tall ? 0 : focus.x - view.w * 0.3);
    var follow = still.matches ? 1 : 1 - Math.exp(-dt * 5);
    if (!lamp.set) { lamp.x = want.x; lamp.y = want.y; lamp.set = true; }
    if (Math.abs(want.x - lamp.x) + Math.abs(want.y - lamp.y) > 2) alive = true;      // the slow drift alone does not count
    lamp.x += (want.x - lamp.x) * follow;
    lamp.y += (want.y - lamp.y) * follow;
    lamp.z = lerp(330 * view.glow, 560, lights);
    lamp.reach = lerp(620 * view.glow, 1500, lights) * Math.max(1, view.w / 1500);

    if (hidden || !(dirty || alive || breathing && now - drawn > 30)) return;
    dirty = false;
    drawn = now;
    ink.clearRect(0, 0, view.w, view.full);

    var dated = [weekday, MONTHS[operating.getUTCMonth()] + ' ' + operating.getUTCDate()];

    if (home) {
      // ---- your own day ----
      var n = wish.rooms, thick = geo.yoursOuter * 0.528, laneU = Math.min(thick / n, geo.yoursOuter * 0.15);
      strip = ring(focus, geo.yoursOuter - laneU * n / 2, SWEEP, laneU);
      look = { day: 0, flat: 0, alpha: 1, rise: still.matches ? 1 : clamp((now - mine.born) / 1100, 0, 1) };
      layers = mine.layers(strip, look);
      centre = centreOf(strip);
      rose = { x: centre.x, y: centre.y, r: (geo.yoursOuter - laneU * n) * 0.9, a: 1 };
      letterDay(mine, strip, look, geo.yoursOuter, null);
    } else {
      // ---- the day: seal, board, or passing by ----
      if (z > 0.02 && z < 1.98) {
        var base, g;
        if (!out) {
          var a0 = geo.seal, a1 = geo.board;
          base = {
            anchor: between(a0.anchor, a1.anchor, unroll), len: lerp(a0.len, a1.len, unroll), bend: SWEEP * (1 - unroll),
            rot: a1.rot * unroll, lane: lerp(a0.lane, a1.lane, unroll), k: 1
          };
        } else base = geo.pass;
        look = { day: lights, flat: out ? 0 : unroll, alpha: 1, rise: clamp((now - board.born - 150) / 1500, 0, 1) };
        if (z === 1) { gapAt = findGap(); strip = base; }
        else {
          gapAt = gapAt || findGap();
          if (z < 1) {
            g = S.place(base, along(gapAt.minute), board.laneOf(gapAt.room) * base.lane);
            strip = zoomed(base, g, between(geo.turnC, g, pull(z, 13)), Math.pow(13, 1 - z));
            look.alpha = smooth((z - 0.12) / 0.4);
          } else {
            strip = zoomed(base, geo.passC, between(geo.passC, geo.yearTop, pull(z - 1, 20)), Math.pow(20, 1 - z));
            look.alpha = 1 - smooth((z - 1.62) / 0.34);
          }
        }
        layers = layers.concat(board.layers(strip, look, holding && holding.id));
        centre = centreOf(strip);
        var inner = (out ? Math.min(view.w, h) * 0.36 : geo.sealOuter) * 0.472 * 0.93 * strip.k;
        rose = { x: centre.x, y: centre.y, r: inner, a: look.alpha * (1 - smooth(look.flat / 0.16)) * smooth((strip.k - 0.2) / 0.5) };
        letterDay(board, strip, look, (out ? Math.min(view.w, h) * 0.36 : geo.sealOuter), dated);

        // The hand tells the real time while the center is open and hangs at six when it is not.
        if (look.flat < 0.9) {
          var working = isToday && minute >= D.OPEN && minute <= D.CLOSE;
          var sh = working ? along(minute) : Math.PI / SWEEP, R = strip.len / Math.max(strip.bend, 0.01), fade = look.alpha * (1 - smooth((look.flat - 0.25) / 0.5));
          var inTo = lerp(-R - 16 * strip.k, -3.4 * strip.lane, smooth(look.flat * 1.6)), outTo = 3 * strip.lane + 10 * strip.k;
          if (!working) outTo = -3.2 * strip.lane;
          layers = layers.concat(handLayers(hands.day, strip, sh, inTo, outTo, fade));
          layers.push({ marks: hub, anchor: centre, len: 13 * strip.k, bend: 0, rot: 0, lane: 13 * strip.k, alpha: fade * (look.flat < 0.02 ? 1 : 0), shadow: 0.4 });
        }
      }

      // ---- eighteen minutes ----
      if (z < 0.86) {
        if (turnMarks()) dirty = true;
        g = null;
        var q = out ? geo.passC : (gapAt ? S.place(geo.board, along(gapAt.minute), board.laneOf(gapAt.room) * geo.board.lane) : geo.turnC);
        if (out) q = S.place(geo.pass, along(gapAt ? gapAt.minute : 660), board.laneOf(gapAt ? gapAt.room : 1) * geo.pass.lane);
        strip = zoomed(geo.turn, geo.turnC, between(geo.turnC, q, pull(z, 13)), Math.pow(13, -z));
        var ta = 1 - smooth((z - 0.3) / 0.5), rise = 1;
        [[turn.tracks, 0], [turn.ticks, 0], [turn.marks, 0.34]].forEach(function (x) {
          layers.push({ marks: x[0], anchor: strip.anchor, len: strip.len, bend: strip.bend, rot: strip.rot, lane: strip.lane, alpha: ta, shadow: x[1], z: clamp(strip.k, 0.1, 1), rise: rise });
        });
        var tc = centreOf(strip), tk = strip.k, tl = strip.lane, tr = strip.len / strip.bend, tInk = mix(INKS[0], INKS[1], Math.max(lights, 0.5) * 2 - 1);
        layers.push.apply(layers, handLayers(hands.turn, strip, turn.clock / DIAL_MINUTES - 0.5, -tr + tr * 0.62, 3.2 * tl, ta));
        var words = ta * smooth((tk - 0.6) / 0.3);
        for (var i5 = 0; i5 < DIAL_MINUTES; i5 += 5) {
          var pm = S.place(strip, i5 / DIAL_MINUTES - 0.5, 3.95 * tl);
          letter(String(i5), pm.x, pm.y, clamp(tl * 0.5, 11, 17 * view.em), tInk, words * 0.9);
        }
        CREW.forEach(function (name, i) {
          letter(name, tc.x - 9 * tk, tc.y - (tr + (2.5 - i) * tl), clamp(tl * 0.42, 9.5, 14.5 * view.em), tInk, words, { plain: true, weight: 500, align: 'right' });
        });
        var big = Math.round(turn.clock);
        letter(String(big), tc.x, tc.y - tr * 0.06, tr * 0.52 * tk, tInk, words);
        letter(big === 1 ? 'minute' : 'minutes', tc.x, tc.y + tr * 0.27, clamp(tr * 0.12, 11, 20 * view.em), tInk, words * 0.85);
        if (z < 0.5) centre = tc;
      }

      // ---- the year ----
      if (z > 1.12 && z < 2.98) {
        var ys = yearStrip(), ya, yk;
        if (z <= 2) {
          yk = Math.pow(20, 2 - z);
          strip = zoomed(ys, geo.yearTop, between(geo.passC, geo.yearTop, pull(z - 1, 20)), yk);
          ya = smooth((z - 1.3) / 0.5);
        } else {
          var k3 = (geo.yearR + 4 * geo.yearLane) / geo.decadeOuter;
          strip = zoomed(ys, geo.yearC, between(geo.yearC, geo.decadeC, pull(z - 2, k3)), Math.pow(k3, 2 - z));
          ya = 1 - smooth((z - 2.55) / 0.4);
        }
        [[year.tracks, 0], [year.ticks, 0], [year.long, 0.55], [year.marks, 0.55]].forEach(function (x) {
          layers.push({ marks: x[0], anchor: strip.anchor, len: strip.len, bend: strip.bend, rot: strip.rot, lane: strip.lane, alpha: ya, shadow: x[1] });
        });
        centre = z > 1.5 ? centreOf(strip) : centre;
        var near = ya * smooth((z - 1.85) / 0.15) * (1 - smooth((z - 2.06) / 0.2));
        for (var mo = 0; mo < 12; mo++) {
          var mid = (dayOfYear(new Date(Date.UTC(theYear, mo, 1))) + 15) / yearDays - 0.5;
          var pq = S.place(strip, mid, 5.35 * strip.lane), ang = Math.atan2(Math.sin(pq.angle), Math.cos(pq.angle));
          if (Math.abs(ang) > 1.3) continue;
          letter(MONTHS[mo], pq.x, pq.y, (view.tall ? 14 : 19) * view.em, INKS[0], near, { turn: ang });
        }
        readYear();
        // The pointer stands still and the year goes round.
        hands.year.set([{ s0: -0.5, s1: 0.5, lane: 0, half: 0.5, color: SIGNAL, kind: 3, height: 9, corner: 1.6, rim: 0.9, gloss: 0.9 }]);
        layers.push({ marks: hands.year, anchor: { x: geo.yearTop.x, y: geo.yearTop.y + 4 * geo.yearLane - 4 }, len: 3.4, bend: 0, rot: 0, lane: 8.9 * geo.yearLane, alpha: near, shadow: 0.42 });
      }

      // ---- the decade ----
      if (z > 2.04) {
        var kd = (geo.yearR + 4 * geo.yearLane) / geo.decadeOuter;
        strip = zoomed(geo.decade, geo.decadeC, between(geo.yearC, geo.decadeC, pull(z - 2, kd)), Math.pow(kd, 3 - z));
        layers.push({ marks: decade.marks, anchor: strip.anchor, len: strip.len, bend: strip.bend, rot: strip.rot, lane: strip.lane, alpha: smooth((z - 2.1) / 0.35), shadow: 0.5, rise: still.matches ? 1 : smooth((z - 2.05) / 0.95), z: 1 });
        centre = centreOf(strip);
        var dr = geo.decadeOuter * 0.31 * 0.9 * strip.k;
        rose = { x: centre.x, y: centre.y, r: dr, a: smooth((z - 2.7) / 0.3) };
        if (z > 2.75) breathing = !still.matches;
      }
    }

    centre = centre || { x: view.w / 2, y: 1e5, r: 1e5 };
    var second = (c.getUTCSeconds() + c.getUTCMilliseconds() / 1000) / 60;
    var phase = (second * 12) % 1;                        // twelve breaths a minute
    painter.draw({
      lamp: lamp, day: lights, centre: centre, radius: centre.r, rose: rose,
      breath: still.matches ? 0.6 : smooth(Math.sin(phase * Math.PI)), second: still.matches ? 0.1 : second,
      dark: DARK, pale: PALE, alarm: SIGNAL, layers: layers
    });
    ink.globalAlpha = 1;
    if (ready > 0.01 && !out) placeNodes();

    // Give up resolution before giving up smoothness.
    if (alive && dt > 0) {
      slow += dt > 0.045 ? 1 : 0;      // some phones cap a page at 30 frames, and that is not slowness
      if (++frames === 50) {
        if (slow > 32 && quality > 0.5) { quality = Math.max(0.5, quality - 0.2); stale = true; }
        frames = slow = 0;
      }
    }
  }

  /* ---------- the line under the opening ---------- */

  function tellTime() {
    var t = wall(), m = minutesOf(t), clock = D.clockLong(Math.floor(m)), text;
    var running = today.plan.filter(function (s) { return s.start <= m && m < s.start + board.cases[s.id].dur; }).length;
    var done = today.plan.filter(function (s) { return s.start + board.cases[s.id].dur <= m; }).length;
    var news = [running && running + ' in surgery', done && done + ' already out'].filter(Boolean).join(', ');
    if (!isToday) news = 'the next one goes in ' + weekday + ' at ' + D.clock(firstCase(today));
    else if (!running && !done) news = 'the first one goes in at ' + D.clock(firstCase(today));
    text = 'It is ' + clock + ' in San Diego. The time is real and the patients are invented: ' + news + '.';
    if (view.low || view.tall && view.w < 600) text = clock + ', San Diego. The patients are invented.';
    part.now.textContent = text;
    // A page left open overnight shows yesterday. Start again, but not under somebody who is using it.
    if (!pretend && openDay(t).getTime() !== operating.getTime() && (document.hidden || Date.now() - touched > 6e5)) location.reload();
  }
  var touched = Date.now();      // performance.now() can stop while a phone sleeps
  ['pointerdown', 'pointermove', 'keydown', 'scroll'].forEach(function (type) {
    window.addEventListener(type, function () { touched = Date.now(); }, { passive: true });
  });

  /* ---------- go ---------- */

  $('weekday').textContent = weekday;
  $('day-text').textContent = 'Six rooms and ' + today.cases.length + ' patients, the first one in at ' + D.clock(firstCase(today)) +
    '. Every ring of the seal was a room and every arc was a patient. The gap at the bottom was the night.';

  layout();
  buildBoard();
  buildUpsets();
  buildSnags();
  buildChecks();
  buildYearControls();
  buildYours();
  press();
  report('Nothing has slipped yet.');
  if (view.tall) $('turn-said').textContent = 'Six people work through a list, and most of them are waiting on somebody else. This is a good one. Now pick what goes wrong.';
  readYear();
  tellTime();
  relayout();      // the words are all in place now
  setInterval(tellTime, 5000);

  /* Tabbing into a scene brings the scene with it, or the focus would sit on something invisible. */
  var settled = { hero: 0, day: 0.9, turn: 0.3, year: 0.3, decade: 0.3 };
  document.addEventListener('focusin', function (e) {
    for (var key in settled) {
      if (!el[key].contains(e.target) || !e.target.closest('.away')) continue;
      window.scrollTo({ top: at[key].top + view.h * settled[key], behavior: 'instant' });
    }
  });

  function relayout() { stale = true; }
  function redraw() { dirty = true; }
  function wake() { redraw(); tellTime(); }
  window.addEventListener('resize', relayout);
  window.addEventListener('pageshow', wake);
  document.addEventListener('visibilitychange', wake);
  /* Canvas text does not ask for a web font by itself, and the stylesheet that names them may arrive after this runs. */
  function askForFaces() {
    if (!document.fonts || !document.fonts.load) return;
    void document.body.offsetWidth;      // a stylesheet counts only after a layout
    Promise.all([document.fonts.load('20px "Faculty Glyphic"', '0123456789'), document.fonts.load('500 14px Commissioner', 'abc')])
      .catch(function () { /* the fallback faces are fine */ })
      .then(relayout);
    document.fonts.ready.then(relayout);
  }
  askForFaces();
  $('faces').addEventListener('load', askForFaces);
  stage.addEventListener('webglcontextrestored', redraw);
  scrollAt = window.scrollY;
  requestAnimationFrame(tick);
})();
