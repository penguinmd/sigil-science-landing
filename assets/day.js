// The fictional operating day: data, rules and the re-planning search. No DOM.
(function () {
  'use strict';

  const OPEN = 420;
  const CLOSE = 1020;
  const STEP = 5;
  const MAX_EARLY = 45; // how far ahead of the booked time a patient can be called in
  const LATE_AFTER = 15;

  // [proc, short, noun used in labels, minutes, turnover]
  const CAST = [
    ['watanabe', 'Watanabe', 'Orthopedics', 'or', [
      ['Knee arthroscopy', 'Knee scope', 'knee scope', 60, 20],
      ['Meniscus repair', 'Meniscus', 'meniscus repair', 70, 20],
      ['ACL reconstruction', 'ACL', 'ACL', 120, 20]]],
    ['codman', 'Codman', 'Orthopedics', 'or', [
      ['Rotator cuff repair', 'Rotator cuff', 'rotator cuff', 105, 20],
      ['Shoulder arthroscopy', 'Shoulder scope', 'shoulder scope', 75, 20]]],
    ['phalen', 'Phalen', 'Orthopedics', 'or', [
      ['Carpal tunnel release', 'Carpal tunnel', 'carpal tunnel', 30, 15],
      ['Trigger finger release', 'Trigger finger', 'trigger finger', 25, 15]]],
    ['kelman', 'Kelman', 'Eye', 'or', [
      ['Cataract', 'Cataract', 'cataract', 25, 10]]],
    ['ridley', 'Ridley', 'Eye', 'or', [
      ['Cataract with lens implant', 'Cataract + IOL', 'lens implant', 30, 10]]],
    ['politzer', 'Politzer', 'ENT', 'or', [
      ['Ear tubes', 'Ear tubes', 'ear tube case', 20, 10],
      ['Tonsillectomy', 'Tonsils', 'tonsillectomy', 40, 15]]],
    ['cottle', 'Cottle', 'ENT', 'or', [
      ['Septoplasty', 'Septoplasty', 'septoplasty', 75, 15]]],
    ['bassini', 'Bassini', 'General surgery', 'or', [
      ['Inguinal hernia repair', 'Hernia', 'hernia', 70, 20],
      ['Umbilical hernia repair', 'Umbilical', 'umbilical hernia', 50, 20]]],
    ['muhe', 'Mühe', 'General surgery', 'or', [
      ['Gallbladder removal', 'Gallbladder', 'gallbladder', 80, 20]]],
    ['gillies', 'Gillies', 'Plastic surgery', 'or', [
      ['Eyelid surgery', 'Eyelids', 'eyelid case', 75, 20],
      ['Scar revision', 'Scar revision', 'scar revision', 45, 20]]],
    ['nitze', 'Nitze', 'Urology', 'or', [
      ['Cystoscopy', 'Cystoscopy', 'cystoscopy', 30, 15],
      ['Ureteroscopy', 'Ureteroscopy', 'ureteroscopy', 60, 15]]],
    ['pantaleoni', 'Pantaleoni', 'Gynecology', 'or', [
      ['Hysteroscopy', 'Hysteroscopy', 'hysteroscopy', 40, 15]]],
    ['shinya', 'Shinya', 'GI', 'endo', [
      ['Colonoscopy', 'Colonoscopy', 'colonoscopy', 30, 10]]],
    ['hirschowitz', 'Hirschowitz', 'GI', 'endo', [
      ['Upper endoscopy', 'Upper scope', 'upper endoscopy', 20, 10],
      ['Colonoscopy', 'Colonoscopy', 'colonoscopy', 30, 10]]],
  ].map(([id, last, service, kind, procs]) => ({
    id, name: 'Dr. ' + last, service, kind,
    procs: procs.map(([proc, short, noun, dur, turn]) => ({ proc, short, noun, dur, turn })),
  }));
  const BY_ID = Object.fromEntries(CAST.map((s) => [s.id, s]));

  // ---------- small helpers ----------

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (r, list) => list[Math.floor(r() * list.length)];
  function shuffle(r, list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  const snap = (m) => Math.round(m / STEP) * STEP;
  const floorStep = (m) => Math.floor(m / STEP) * STEP;
  const vary = (r, base) => Math.max(STEP, snap(base * (0.85 + r() * 0.3)));
  const pad = (n) => String(n).padStart(2, '0');
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const copyPlan = (plan) => plan.map((s) => ({ id: s.id, room: s.room, start: s.start }));
  const allows = (room, c) => !!room && room.kind === c.kind;
  const surgeonInfo = (id) => ({ id, name: BY_ID[id].name, service: BY_ID[id].service });
  const makeCase = (surgeon, p, dur) => ({
    proc: p.proc, short: p.short, surgeon: surgeon.id, service: surgeon.service,
    kind: surgeon.kind, dur, turn: p.turn, addon: false,
  });

  // Turns [{room, start, case}] into a Day with ids in board order.
  function assemble(key, rooms, placed) {
    placed.sort((a, b) => a.room - b.room || a.start - b.start);
    const cases = [];
    const plan = [];
    const booked = {};
    const working = new Set();
    placed.forEach((p, i) => {
      const id = 'c' + pad(i + 1);
      cases.push({ id, ...p.case });
      plan.push({ id, room: p.room, start: p.start });
      booked[id] = p.start;
      working.add(p.case.surgeon);
    });
    return {
      key, rooms, surgeons: CAST.filter((s) => working.has(s.id)).map((s) => surgeonInfo(s.id)),
      cases, plan, booked, notBefore: {},
    };
  }

  // ---------- the day for a date ----------

  function forDate(y, m, d) {
    const key = `${y}-${pad(m)}-${pad(d)}`;
    const r = rng(hash(key));
    // Draw whole days until one has a believable shape; still fully determined by the date.
    for (let attempt = 0; attempt < 5000; attempt++) {
      const day = draftDay(key, r);
      if (day) return day;
    }
    throw new Error('no schedule for ' + key);
  }

  function draftDay(key, r) {
    const rooms = ['OR 1', 'OR 2', 'OR 3', 'OR 4', 'Endo 1', 'Endo 2']
      .map((name, id) => ({ id, name, kind: id < 4 ? 'or' : 'endo' }));
    const placed = [];
    const ready = [450, 450, 450, 450, 450, 450];
    const put = (room, surgeon, proc, dur, start) => {
      placed.push({ room, start, case: makeCase(surgeon, proc, dur) });
      ready[room] = start + dur + proc.turn;
    };
    const endOf = (room) => placed.reduce(
      (t, p) => (p.room === room ? Math.max(t, p.start + p.case.dur) : t), 0);
    // Adds cases to a room until it reaches the target finish.
    const fill = (room, surgeon, target) => {
      while (endOf(room) < target) {
        const fits = surgeon.procs.filter((p) => ready[room] + p.dur <= target + 30);
        if (!fits.length) return;
        // Lean toward the longer operation, which keeps the case count in range.
        const p = [pick(r, fits), pick(r, fits)].reduce((a, b) => (a.dur > b.dur ? a : b));
        const dur = vary(r, p.dur);
        if (ready[room] + dur > 1005) return;
        put(room, surgeon, p, dur, ready[room]);
      }
    };

    // Flippers need a short opener so the second room can start by 8:00.
    const flipper = BY_ID[pick(r, ['kelman', 'ridley', 'phalen', 'politzer', 'nitze'])];
    // Long operations carry the single-room blocks, or 30 cases would not last past 4 PM.
    const isLong = (s) => ['watanabe', 'codman', 'cottle', 'bassini', 'muhe', 'gillies'].includes(s.id);
    const long = shuffle(r, CAST.filter(isLong));
    const brief = pick(r, CAST.filter((s) => s.kind === 'or' && s !== flipper && !isLong(s)));
    const others = [long[0], long[1], brief, long[2], long[3], long[4]];
    const [x, y, z, w] = shuffle(r, [0, 1, 2, 3]);
    const opener = flipper.procs.reduce((a, b) => (a.dur < b.dur ? a : b));
    ready[y] = 480;
    let free = 450;
    const flips = int(r, 4, 5);
    for (let i = 0; i < flips; i++) {
      const room = i % 2 ? y : x;
      const p = i === 0 ? opener : pick(r, flipper.procs);
      const dur = i === 0 ? Math.min(30, vary(r, p.dur)) : vary(r, p.dur);
      const start = Math.max(ready[room], free);
      put(room, flipper, p, dur, start);
      free = start + dur;
    }

    const late = pick(r, [x, y, z, w]);
    const target = (room) => (room === late ? int(r, 975, 995) : int(r, 795, 915));
    fill(x, others[0], target(x));
    fill(y, others[1], target(y));
    [[z, others[2], others[3]], [w, others[4], others[5]]].forEach(([room, am, pm]) => {
      const end = target(room);
      fill(room, am, int(r, am === brief ? 540 : 630, am === brief ? 630 : 750));
      fill(room, pm, end);
    });
    const gi = shuffle(r, CAST.filter((s) => s.kind === 'endo'));
    [4, 5].forEach((room, i) => {
      const n = int(r, 8, 11); // a GI room gets through far more patients than an OR
      for (let k = 0; k < n; k++) {
        const p = pick(r, gi[i].procs);
        put(room, gi[i], p, vary(r, p.dur), ready[room]);
      }
    });

    if (placed.length < 30 || placed.length > 42) return null;
    const ends = [0, 1, 2, 3].map(endOf);
    if (Math.max(...ends) < 960 || Math.min(...ends) < 775) return null;
    if ([0, 1, 2, 3, 4, 5].some((room) => endOf(room) > 1005)) return null;
    return assemble(key, rooms, placed);
  }

  // ---------- a day of the visitor's own size ----------

  function synth({ rooms, cases, first = 450 }) {
    const nRooms = Math.min(10, Math.max(1, Math.round(rooms)));
    const nCases = Math.min(60, Math.max(1, Math.round(cases)));
    const r = rng(hash(`synth ${nRooms} ${nCases} ${first}`));
    const roomList = Array.from({ length: nRooms }, (_, id) => ({ id, name: 'OR ' + (id + 1), kind: 'or' }));
    const window = CLOSE - first;
    const pool = shuffle(r, CAST.filter((s) => s.kind === 'or'));
    const weight = (s) => s.procs.reduce((t, p) => t + p.dur + p.turn, 0) / s.procs.length;
    const placed = [];

    for (let room = 0; room < nRooms; room++) {
      const count = Math.floor(nCases / nRooms) + (room < nCases % nRooms ? 1 : 0);
      if (!count) continue;
      // A crowded room gets a surgeon whose operations are short enough to fit.
      const budget = window / count;
      let at = pool.findIndex((s) => weight(s) <= budget * 1.1);
      if (at < 0) at = pool.indexOf(pool.reduce((a, b) => (weight(a) < weight(b) ? a : b)));
      const surgeon = pool.splice(at, 1)[0];
      const short = surgeon.procs.reduce((a, b) => (a.dur < b.dur ? a : b));
      const fitting = surgeon.procs.filter((p) => p.dur + p.turn <= budget * 1.3);
      const list = [];
      for (let i = 0; i < count; i++) {
        const p = fitting.length ? pick(r, fitting) : short;
        list.push(makeCase(surgeon, p, vary(r, p.dur)));
      }
      squeeze(list, window);
      let t = first;
      for (const c of list) {
        placed.push({ room, start: t, case: c });
        t += c.dur + c.turn;
      }
    }
    return assemble(`synth-${nRooms}x${nCases}`, roomList, placed);
  }

  // Shrinks durations and turnovers in place until the room finishes by CLOSE.
  function squeeze(list, window) {
    const total = () => list.reduce((t, c, i) => t + c.dur + (i < list.length - 1 ? c.turn : 0), 0);
    const before = total();
    if (before <= window) return;
    const f = window / before;
    for (const c of list) {
      c.dur = Math.max(STEP, floorStep(c.dur * f));
      c.turn = Math.max(STEP, floorStep(c.turn * f));
    }
    while (total() > window) {
      const longest = list.reduce((a, b) => (a.dur >= b.dur ? a : b));
      if (longest.dur > STEP) longest.dur -= STEP;
      else {
        const slow = list.slice(0, -1).find((c) => c.turn > 0);
        if (!slow) return;
        slow.turn -= STEP;
      }
    }
  }

  // ---------- rules ----------

  function earliest(day, c) {
    return Math.max(day.notBefore[c.surgeon] || 0, c.readyAt || 0);
  }

  function conflicts(day, plan) {
    const cases = byId(day.cases);
    const out = [];
    const slots = plan.slice().sort((a, b) => a.start - b.start);
    for (let i = 0; i < slots.length; i++) {
      const a = slots[i];
      const ca = cases.get(a.id);
      if (!allows(day.rooms[a.room], ca)) out.push({ type: 'kind', a: a.id, b: null, at: a.start });
      if (a.start < earliest(day, ca)) out.push({ type: 'early', a: a.id, b: null, at: a.start });
      for (let j = i + 1; j < slots.length; j++) {
        const b = slots[j];
        const cb = cases.get(b.id);
        const overlap = b.start < a.start + ca.dur;
        let type = null;
        if (a.room === b.room) {
          if (overlap) type = 'room';
          else if (b.start < a.start + ca.dur + ca.turn) type = 'turnover';
        } else if (overlap && ca.surgeon === cb.surgeon) type = 'surgeon';
        if (type) out.push({ type, a: a.id, b: b.id, at: b.start });
      }
    }
    return out;
  }

  function metrics(day, plan) {
    const cases = byId(day.cases);
    const first = new Map();
    const last = new Map();
    let caseMinutes = 0;
    let delayed = 0;
    let worstDelay = 0;
    for (const s of plan) {
      const c = cases.get(s.id);
      caseMinutes += c.dur;
      first.set(s.room, Math.min(s.start, first.has(s.room) ? first.get(s.room) : Infinity));
      last.set(s.room, Math.max(s.start + c.dur, last.get(s.room) || 0));
      const delay = s.start - day.booked[s.id];
      if (delay >= LATE_AFTER) delayed++;
      worstDelay = Math.max(worstDelay, delay);
    }
    let lastOut = 0;
    let overtime = 0;
    let span = 0;
    for (const [room, end] of last) {
      lastOut = Math.max(lastOut, end);
      overtime += Math.max(0, end - CLOSE);
      span += end - first.get(room);
    }
    return {
      cases: plan.length, lastOut, overtime, caseMinutes,
      utilization: span ? Math.min(1, caseMinutes / span) : 0, delayed, worstDelay,
    };
  }

  function ripple(day, plan) {
    const cases = byId(day.cases);
    const out = copyPlan(plan);
    const roomReady = {};
    const surgeonFree = {};
    // Booked order on the board is also the order each surgeon works through.
    for (const s of out.slice().sort((a, b) => a.start - b.start || a.room - b.room)) {
      const c = cases.get(s.id);
      s.start = Math.max(s.start, roomReady[s.room] || 0, surgeonFree[c.surgeon] || 0, earliest(day, c));
      roomReady[s.room] = s.start + c.dur + c.turn;
      surgeonFree[c.surgeon] = s.start + c.dur;
    }
    return out;
  }

  // ---------- upsets ----------

  function late(day, plan, surgeonId, minutes) {
    const cases = byId(day.cases);
    const starts = plan.filter((s) => cases.get(s.id).surgeon === surgeonId).map((s) => s.start);
    if (!starts.length) return { day, plan: ripple(day, plan) };
    const at = Math.max(day.notBefore[surgeonId] || 0, Math.min(...starts) + snap(minutes));
    const next = { ...day, notBefore: { ...day.notBefore, [surgeonId]: at } };
    return { day: next, plan: ripple(next, plan) };
  }

  function overrun(day, plan, caseId, minutes) {
    const next = {
      ...day,
      cases: day.cases.map((c) => (c.id === caseId ? { ...c, dur: Math.max(STEP, c.dur + snap(minutes)) } : c)),
    };
    return { day: next, plan: ripple(next, plan) };
  }

  function addOn(day, plan, spec) {
    let n = 1;
    while (day.cases.some((c) => c.id === 'a' + n)) n++;
    const id = 'a' + n;
    const c = {
      id, proc: spec.proc, short: spec.short, surgeon: spec.surgeon, service: spec.service,
      kind: spec.kind, dur: spec.dur, turn: spec.turn, addon: true, readyAt: spec.readyAt,
    };
    const cases = byId(day.cases);
    const open = day.rooms.filter((room) => allows(room, c));
    if (!open.length) throw new Error('no room can take ' + spec.proc);
    const ready = new Map(open.map((room) => [room.id, 0]));
    let own = null;
    for (const s of plan) {
      if (!ready.has(s.room)) continue;
      const other = cases.get(s.id);
      ready.set(s.room, Math.max(ready.get(s.room), s.start + other.dur + other.turn));
      if (other.surgeon === c.surgeon && (!own || s.start > own.start)) own = s;
    }
    const room = own ? own.room : open.reduce((a, b) => (ready.get(b.id) > ready.get(a.id) ? b : a)).id;
    const surgeons = day.surgeons.some((s) => s.id === c.surgeon) || !BY_ID[c.surgeon]
      ? day.surgeons : [...day.surgeons, surgeonInfo(c.surgeon)];
    const next = {
      ...day, surgeons, cases: [...day.cases, c], booked: { ...day.booked, [id]: spec.readyAt },
    };
    const start = Math.max(OPEN, spec.readyAt, ready.get(room));
    return { day: next, plan: ripple(next, [...copyPlan(plan), { id, room, start }]), id };
  }

  const ADD_ONS = [
    ['muhe', 'Gallbladder removal', 720, 'Add a gallbladder at noon'],
    ['bassini', 'Inguinal hernia repair', 720, 'Add a hernia at noon'],
    ['watanabe', 'Knee arthroscopy', 780, 'Add a knee scope at 1 PM'],
    ['nitze', 'Ureteroscopy', 720, 'Add a ureteroscopy at noon'],
  ];

  function suggest(day) {
    const r = rng(hash('upsets ' + day.key));
    const cases = byId(day.cases);
    const [surgeonId, procName, readyAt, addLabel] = pick(r, ADD_ONS);
    const s = BY_ID[surgeonId];
    const p = s.procs.find((q) => q.proc === procName);
    const spec = {
      proc: p.proc, short: p.short, surgeon: s.id, service: s.service, kind: s.kind,
      dur: p.dur, turn: p.turn, readyAt,
    };

    const inOr = day.plan.filter((slot) => cases.get(slot.id).kind === 'or');
    const surgeonIds = [...new Set(inOr.map((slot) => cases.get(slot.id).surgeon))];
    // Nobody believes a fifteen-minute cataract that runs an hour over.
    const long = inOr.filter((slot) => cases.get(slot.id).dur >= 60);
    const options = [];
    let worst = null;
    // Try every pairing and keep the ones that hurt without wrecking the day.
    for (const who of surgeonIds) {
      const a = late(day, day.plan, who, 45);
      for (const slot of long.length ? long : inOr) {
        if (cases.get(slot.id).surgeon === who) continue;
        const b = overrun(a.day, a.plan, slot.id, 60);
        const end = addOn(b.day, b.plan, spec);
        const ot = metrics(end.day, end.plan).overtime;
        const option = { who, slot, ot };
        if (ot >= 45 && ot <= 180) options.push(option);
        if (!worst || ot > worst.ot) worst = option;
      }
    }
    const chosen = options.length ? pick(r, options) : worst;

    const c = cases.get(chosen.slot.id);
    const noun = BY_ID[c.surgeon].procs.find((q) => q.proc === c.proc).noun;
    const twin = day.plan.some((slot) => slot.id !== c.id && cases.get(slot.id).proc === c.proc);
    const which = twin ? `${clock(chosen.slot.start)} ${noun}` : noun;
    return {
      late: { surgeon: chosen.who, minutes: 45, label: `${BY_ID[chosen.who].name} is running 45 minutes late` },
      overrun: {
        caseId: c.id, minutes: 60,
        label: `The ${which} runs an hour over`,
      },
      addOn: { ...spec, label: addLabel },
    };
  }

  // ---------- dragging ----------

  function move(day, plan, caseId, room, start) {
    const cases = byId(day.cases);
    const out = copyPlan(plan);
    const slot = out.find((s) => s.id === caseId);
    if (!slot || !allows(day.rooms[room], cases.get(caseId))) return out;
    let at = Math.max(OPEN, snap(start));
    const others = out.filter((s) => s !== slot && s.room === room).sort((a, b) => a.start - b.start);
    const hit = others.findIndex((s) => at >= s.start && at < s.start + cases.get(s.id).dur);
    let index;
    if (hit >= 0) {
      const o = others[hit];
      const before = at < o.start + cases.get(o.id).dur / 2;
      index = before ? hit : hit + 1;
      if (before) at = o.start;
    } else {
      index = others.findIndex((s) => s.start > at);
      if (index < 0) index = others.length;
    }
    const after = (s) => s.start + cases.get(s.id).dur + cases.get(s.id).turn;
    slot.room = room;
    slot.start = index ? Math.max(at, after(others[index - 1])) : at;
    let free = after(slot);
    for (const s of others.slice(index)) {
      s.start = Math.max(s.start, free);
      free = after(s);
    }
    return out;
  }

  // ---------- the search ----------

  // Weights, in points. Overtime dominates; a room change has to buy several minutes of it.
  // Without W_LATE the search empties the building sooner by making more patients wait.
  const W_OVERTIME = 10;
  const W_LAST_OUT = 3;
  const W_WAIT = 0.3;
  const W_WAIT_SQ = 1 / 150;
  const W_LATE = 300;
  const W_ROOM_CHANGE = 45;
  const W_EARLY = 0.05;
  const W_IDLE = 0.1;

  function replan(day, plan, { iterations = 24000, seed = 1 } = {}) {
    const n = plan.length;
    const m = day.rooms.length;
    if (!n) return { plan: [], tried: 0, moved: [], roomChanges: 0 };
    const cases = byId(day.cases);
    const surgeonIndex = new Map();
    const surg = new Int32Array(n);
    const dur = new Int32Array(n);
    const turn = new Int32Array(n);
    const floor = new Int32Array(n);
    const booked = new Int32Array(n);
    const home = new Int32Array(n);
    const fits = new Uint8Array(n * m);
    // Nobody is called in before the center's first booked start of the day.
    let doors = Infinity;
    for (const s of plan) doors = Math.min(doors, day.booked[s.id]);

    plan.forEach((s, i) => {
      const c = cases.get(s.id);
      if (!surgeonIndex.has(c.surgeon)) surgeonIndex.set(c.surgeon, surgeonIndex.size);
      surg[i] = surgeonIndex.get(c.surgeon);
      dur[i] = c.dur;
      turn[i] = c.turn;
      booked[i] = day.booked[s.id];
      floor[i] = Math.max(OPEN, doors, booked[i] - MAX_EARLY, earliest(day, c));
      home[i] = s.room;
      for (let r = 0; r < m; r++) fits[i * m + r] = allows(day.rooms[r], c) ? 1 : 0;
    });

    const seq = Array.from({ length: m }, () => new Int32Array(n));
    const len = new Int32Array(m);
    const where = new Int32Array(n);
    plan.map((_, i) => i).sort((a, b) => plan[a].start - plan[b].start).forEach((i) => {
      let r = home[i];
      if (!(r >= 0 && r < m && fits[i * m + r])) {
        r = day.rooms.findIndex((_, k) => fits[i * m + k]);
        if (r < 0) throw new Error('no room can take ' + plan[i].id);
      }
      where[i] = r;
      seq[r][len[r]++] = i;
    });

    const start = new Int32Array(n);
    const head = new Int32Array(m);
    const roomReady = new Int32Array(m);
    const roomEnd = new Int32Array(m);
    const surgFree = new Int32Array(surgeonIndex.size);

    function caseCost(i, at, room) {
      const wait = at - booked[i];
      let cost = wait > 0 ? wait * W_WAIT + wait * wait * W_WAIT_SQ : -wait * W_EARLY;
      if (wait >= LATE_AFTER) cost += W_LATE;
      if (room !== home[i]) cost += W_ROOM_CHANGE;
      return cost;
    }

    // Earliest-start decoding: whichever room can go soonest goes next.
    function decode() {
      head.fill(0);
      roomReady.fill(0);
      roomEnd.fill(0);
      surgFree.fill(0);
      let cost = 0;
      for (let k = 0; k < n; k++) {
        let best = -1;
        let bestAt = 1e9;
        let bestBooked = 1e9;
        for (let r = 0; r < m; r++) {
          if (head[r] >= len[r]) continue;
          const i = seq[r][head[r]];
          let at = floor[i];
          if (roomReady[r] > at) at = roomReady[r];
          if (surgFree[surg[i]] > at) at = surgFree[surg[i]];
          if (at < bestAt || (at === bestAt && booked[i] < bestBooked)) {
            best = r;
            bestAt = at;
            bestBooked = booked[i];
          }
        }
        const i = seq[best][head[best]];
        if (head[best]++) cost += (bestAt - roomReady[best]) * W_IDLE;
        start[i] = bestAt;
        roomEnd[best] = bestAt + dur[i];
        roomReady[best] = bestAt + dur[i] + turn[i];
        surgFree[surg[i]] = bestAt + dur[i];
        cost += caseCost(i, bestAt, best);
      }
      let lastOut = 0;
      for (let r = 0; r < m; r++) {
        if (roomEnd[r] > CLOSE) cost += (roomEnd[r] - CLOSE) * W_OVERTIME;
        if (roomEnd[r] > lastOut) lastOut = roomEnd[r];
      }
      return cost + lastOut * W_LAST_OUT;
    }

    // The same cost for a plan whose times are already fixed.
    function score(slots) {
      let cost = 0;
      let lastOut = 0;
      for (let r = 0; r < m; r++) {
        const inRoom = slots.map((s, i) => i).filter((i) => slots[i].room === r)
          .sort((a, b) => slots[a].start - slots[b].start);
        let ready = null;
        let end = 0;
        for (const i of inRoom) {
          const at = slots[i].start;
          if (ready !== null) cost += (at - ready) * W_IDLE;
          end = at + dur[i];
          ready = end + turn[i];
          cost += caseCost(i, at, r);
        }
        cost += Math.max(0, end - CLOSE) * W_OVERTIME;
        lastOut = Math.max(lastOut, end);
      }
      return cost + lastOut * W_LAST_OUT;
    }

    function removeAt(r, p) {
      const a = seq[r];
      for (let k = p; k < len[r] - 1; k++) a[k] = a[k + 1];
      len[r]--;
    }
    function insertAt(r, p, i) {
      const a = seq[r];
      for (let k = len[r]; k > p; k--) a[k] = a[k - 1];
      a[p] = i;
      len[r]++;
      where[i] = r;
    }

    const random = rng(seed);
    const below = (k) => (random() * k) | 0;
    const saveA = new Int32Array(n);
    const saveB = new Int32Array(n);
    let ra = 0;
    let rb = 0;
    let lenA = 0;
    let lenB = 0;
    function save(a, b) {
      ra = a;
      rb = b;
      lenA = len[a];
      lenB = len[b];
      saveA.set(seq[a]);
      saveB.set(seq[b]);
    }
    function undo() {
      seq[ra].set(saveA);
      seq[rb].set(saveB);
      len[ra] = lenA;
      len[rb] = lenB;
      for (let k = 0; k < lenA; k++) where[seq[ra][k]] = ra;
      for (let k = 0; k < lenB; k++) where[seq[rb][k]] = rb;
    }

    // Returns false when the random choice would not be a legal change.
    function mutate() {
      const i = below(n);
      const from = where[i];
      const p = seq[from].indexOf(i);
      const kind = random();
      if (kind < 0.4) { // relocate one case
        const to = random() < 0.35 ? from : below(m);
        if (!fits[i * m + to]) return false;
        save(from, to);
        removeAt(from, p);
        insertAt(to, below(len[to] + 1), i);
        return true;
      }
      if (kind < 0.75) { // swap two cases
        const j = below(n);
        const other = where[j];
        if (i === j || !fits[i * m + other] || !fits[j * m + from]) return false;
        save(from, other);
        const q = seq[other].indexOf(j);
        seq[from][p] = j;
        seq[other][q] = i;
        where[i] = other;
        where[j] = from;
        return true;
      }
      // Exchange the rest of the day between two rooms (moves a surgeon's block whole).
      const to = below(m);
      if (to === from) return false;
      const q = below(len[to] + 1);
      for (let k = p; k < len[from]; k++) if (!fits[seq[from][k] * m + to]) return false;
      for (let k = q; k < len[to]; k++) if (!fits[seq[to][k] * m + from]) return false;
      save(from, to);
      len[from] = p;
      len[to] = q;
      for (let k = p; k < lenA; k++) insertAt(to, len[to], saveA[k]);
      for (let k = q; k < lenB; k++) insertAt(from, len[from], saveB[k]);
      return true;
    }

    const bestSeq = seq.map((a) => a.slice());
    const bestLen = len.slice();
    let current = decode();
    let best = current;
    let tried = 1;
    function keep() {
      for (let r = 0; r < m; r++) bestSeq[r].set(seq[r]);
      bestLen.set(len);
    }

    const hot = 250;
    const cold = 2;
    const cooling = Math.pow(cold / hot, 1 / Math.max(1, iterations));
    let temperature = hot;
    for (let it = 0; it < iterations; it++, temperature *= cooling) {
      if (!mutate()) continue;
      const cost = decode();
      tried++;
      if (cost <= current || random() < Math.exp((current - cost) / temperature)) {
        current = cost;
        if (cost < best) {
          best = cost;
          keep();
        }
      } else undo();
    }

    // Tidy up: send patients back to their own room wherever that costs nothing.
    for (let r = 0; r < m; r++) {
      seq[r].set(bestSeq[r]);
      len[r] = bestLen[r];
      for (let k = 0; k < len[r]; k++) where[seq[r][k]] = r;
    }
    for (let i = 0; i < n && iterations > 0; i++) {
      const from = where[i];
      const to = home[i];
      if (from === to || !(to >= 0 && to < m) || !fits[i * m + to]) continue;
      for (let q = 0; q <= len[to]; q++) {
        save(from, to);
        removeAt(from, seq[from].indexOf(i));
        insertAt(to, q, i);
        const cost = decode();
        tried++;
        if (cost <= best) {
          best = cost;
          break;
        }
        undo();
      }
    }

    decode();
    let result = plan.map((s, i) => ({ id: s.id, room: where[i], start: start[i] }));

    // Keep what is on the board unless the search really beat it.
    const boardIsLegal = conflicts(day, plan).length === 0
      && plan.every((s, i) => s.start >= floor[i]);
    if (boardIsLegal && score(plan) <= best) result = copyPlan(plan);

    const moved = [];
    let roomChanges = 0;
    result.forEach((s, i) => {
      if (s.room !== plan[i].room) roomChanges++;
      if (s.room !== plan[i].room || s.start !== plan[i].start) moved.push(s.id);
    });
    return { plan: result, tried, moved, roomChanges };
  }

  // ---------- time text ----------

  function clock(min) {
    return `${Math.floor(min / 60) % 12 || 12}:${pad(min % 60)}`;
  }
  function clockLong(min) {
    return `${clock(min)} ${Math.floor(min / 60) % 24 < 12 ? 'AM' : 'PM'}`;
  }

  const api = {
    OPEN, CLOSE, STEP, forDate, synth, conflicts, metrics, ripple, late, overrun, addOn,
    suggest, move, replan, clock, clockLong,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SigilDay = api;
})();
