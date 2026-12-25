'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../assets/day.js');

function freeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
}
const dateParts = (t) => [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()];
const allDates = [];
for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 864e5) allDates.push(dateParts(new Date(t)));
const sample = Array.from({ length: 60 }, (_, i) => allDates[i * 12 + 3]);

const caseMap = (day) => new Map(day.cases.map((c) => [c.id, c]));
const roomOrder = (plan, room) => plan.filter((s) => s.room === room).sort((a, b) => a.start - b.start).map((s) => s.id);
const endOf = (day, plan, room) => {
  const cases = caseMap(day);
  return Math.max(0, ...plan.filter((s) => s.room === room).map((s) => s.start + cases.get(s.id).dur));
};

function upset(day) {
  const s = freeze(D.suggest(day));
  const a = freeze(D.late(day, day.plan, s.late.surgeon, s.late.minutes));
  const b = freeze(D.overrun(a.day, a.plan, s.overrun.caseId, s.overrun.minutes));
  const c = freeze(D.addOn(b.day, b.plan, s.addOn));
  return { s, a, b, c };
}

test('same date gives the same day and upsets; different dates differ', () => {
  assert.deepStrictEqual(D.forDate(2026, 3, 9), D.forDate(2026, 3, 9));
  assert.deepStrictEqual(D.suggest(D.forDate(2026, 3, 9)), D.suggest(D.forDate(2026, 3, 9)));
  assert.notDeepStrictEqual(D.forDate(2026, 3, 9).cases, D.forDate(2026, 3, 10).cases);
});

test('every date in 2026 and 2027 has a sound base day', () => {
  for (const date of allDates) {
    const day = D.forDate(...date);
    const at = day.key;
    assert.deepStrictEqual(D.conflicts(day, day.plan), [], at);
    assert.ok(day.cases.length >= 30 && day.cases.length <= 42, `${at} has ${day.cases.length}`);
    const cases = caseMap(day);
    for (const s of day.plan) {
      const c = cases.get(s.id);
      assert.ok(s.start >= D.OPEN && s.start + c.dur <= D.CLOSE, at);
      assert.ok(s.start % 5 === 0 && c.dur % 5 === 0, at);
      assert.ok(c.short.length <= 14, c.short);
      assert.strictEqual(day.booked[s.id], s.start);
    }
    assert.ok(Math.max(...[0, 1, 2, 3].map((r) => endOf(day, day.plan, r))) >= 960, at);
    const rooms = new Map();
    for (const s of day.plan) {
      const id = cases.get(s.id).surgeon;
      rooms.set(id, (rooms.get(id) || new Set()).add(s.room));
    }
    const flippers = [...rooms.values()].filter((set) => set.size > 1);
    assert.strictEqual(flippers.length, 1, at);
    assert.strictEqual(flippers[0].size, 2, at);
  }
});

test('ripple keeps room order, never moves a case earlier, and each upset ends conflict-free', () => {
  for (const date of sample) {
    const day = freeze(D.forDate(...date));
    const { a, b, c } = upset(day);
    let before = day.plan;
    for (const step of [a, b, c]) {
      assert.deepStrictEqual(D.conflicts(step.day, step.plan), [], day.key);
      const now = new Map(step.plan.map((s) => [s.id, s]));
      for (const s of before) assert.ok(now.get(s.id).start >= s.start, day.key);
      for (const room of day.rooms) {
        assert.deepStrictEqual(
          roomOrder(step.plan, room.id).filter((id) => id !== c.id), roomOrder(day.plan, room.id), day.key);
      }
      before = step.plan;
    }
    assert.strictEqual(c.day.booked[c.id], c.day.cases.at(-1).readyAt);
  }
});

test('suggested upsets hurt and their labels match the data', (t) => {
  let hurt = 0;
  for (const date of sample) {
    const day = freeze(D.forDate(...date));
    const { s, c } = upset(day);
    if (D.metrics(c.day, c.plan).overtime >= 30) hurt++;
    const slot = day.plan.find((p) => p.id === s.overrun.caseId);
    assert.ok(s.late.label.includes(day.surgeons.find((x) => x.id === s.late.surgeon).name));
    assert.ok(s.late.label.includes(`${s.late.minutes} minutes`));
    assert.match(s.overrun.label, /^The .+ runs an hour over$/);
    // Long enough for the claim to be believable, and named so there is only one it could be.
    const cases = caseMap(day);
    const hit = cases.get(slot.id);
    assert.ok(hit.dur >= 60, `${day.key} ${hit.proc} is ${hit.dur} minutes`);
    const twins = day.plan.filter((p) => p.id !== slot.id && cases.get(p.id).proc === hit.proc);
    if (twins.length) assert.ok(s.overrun.label.includes(D.clock(slot.start)), s.overrun.label);
    assert.ok(twins.every((p) => p.start !== slot.start), s.overrun.label);
    assert.strictEqual(s.overrun.minutes, 60);
    assert.strictEqual(s.addOn.readyAt, s.addOn.label.endsWith('noon') ? 720 : 780);
  }
  t.diagnostic(`${hurt}/60 dates reach 30+ minutes of overtime`);
  assert.ok(hurt >= 54, `only ${hurt}/60 hurt`);
});

test('replan is legal, never worse, deterministic and usually cuts overtime', (t) => {
  const totals = { before: 0, after: 0, lastBefore: 0, lastAfter: 0, changes: 0, tried: 0, ms: 0, worstBefore: 0, worstAfter: 0, waitingBefore: 0, waitingAfter: 0 };
  let improved = 0;
  for (const date of sample) {
    const { c } = upset(freeze(D.forDate(...date)));
    const t0 = performance.now();
    const out = D.replan(c.day, c.plan);
    totals.ms += performance.now() - t0;
    assert.deepStrictEqual(D.conflicts(c.day, out.plan), [], c.day.key);
    const cases = caseMap(c.day);
    const was = new Map(c.plan.map((s) => [s.id, s]));
    for (const s of out.plan) {
      const k = cases.get(s.id);
      assert.ok(s.start >= c.day.booked[s.id] - 45, c.day.key);
      assert.ok(s.start >= (c.day.notBefore[k.surgeon] || 0) && s.start >= (k.readyAt || 0), c.day.key);
    }
    assert.strictEqual(out.roomChanges, out.plan.filter((s) => was.get(s.id).room !== s.room).length);
    for (const s of out.plan) {
      const o = was.get(s.id);
      assert.strictEqual(out.moved.includes(s.id), o.room !== s.room || o.start !== s.start);
    }
    const before = D.metrics(c.day, c.plan);
    const after = D.metrics(c.day, out.plan);
    assert.ok(after.overtime <= before.overtime, c.day.key);
    if (after.overtime < before.overtime) improved++;
    totals.before += before.overtime;
    totals.after += after.overtime;
    totals.lastBefore += before.lastOut;
    totals.lastAfter += after.lastOut;
    totals.changes += out.roomChanges;
    totals.worstBefore += before.worstDelay;
    totals.worstAfter += after.worstDelay;
    totals.waitingBefore += before.delayed;
    totals.waitingAfter += after.delayed;
    totals.tried += out.tried;
    // A second pass starts from a plan that is already good and must not undo it.
    const again = D.replan(c.day, freeze(out.plan), { iterations: 0 });
    assert.deepStrictEqual(again.plan, out.plan, c.day.key);
  }
  const { c } = upset(D.forDate(2026, 5, 5));
  assert.deepStrictEqual(D.replan(c.day, c.plan, { seed: 7 }), D.replan(c.day, c.plan, { seed: 7 }));
  for (const k of Object.keys(totals)) totals[k] = Math.round(totals[k] / 60 * 10) / 10;
  t.diagnostic(`averages ${JSON.stringify(totals)} improved ${improved}/60`);
  assert.ok(improved >= 54, `only ${improved}/60 improved`);
  // Going home on time must not be bought with more patients kept waiting.
  assert.ok(totals.waitingAfter < totals.waitingBefore, `${totals.waitingBefore} -> ${totals.waitingAfter} waiting`);
});

test('move shows a surgeon clash, keeps turnover, and refuses the wrong room', () => {
  const day = freeze(D.forDate(2026, 6, 1));
  const cases = caseMap(day);
  let seen = false;
  for (const s of day.plan) {
    const other = day.plan.find((o) => o.id !== s.id && o.room !== s.room && s.room < 4
      && cases.get(o.id).surgeon === cases.get(s.id).surgeon);
    if (!other) continue;
    const empty = [0, 1, 2, 3].find((r) => r !== s.room && r !== other.room);
    const moved = D.move(day, day.plan, s.id, empty, other.start);
    const found = D.conflicts(day, moved);
    assert.ok(!found.some((x) => x.type === 'room' || x.type === 'turnover'), JSON.stringify(found));
    seen = seen || found.some((x) => x.type === 'surgeon');
  }
  assert.ok(seen);
  const or = day.plan.find((s) => s.room === 0);
  assert.deepStrictEqual(D.move(day, day.plan, or.id, 4, 600), day.plan);
  const clamped = D.move(day, day.plan, or.id, 0, 3);
  assert.strictEqual(clamped.find((s) => s.id === or.id).start, D.OPEN);
});

test('move goes before a case on its first half and after it on its second', () => {
  const day = freeze(D.forDate(2026, 6, 2));
  const cases = caseMap(day);
  const target = day.plan.find((s) => s.room === 0);
  const dragged = day.plan.find((s) => s.room === 1);
  const dur = cases.get(target.id).dur;
  const first = roomOrder(D.move(day, day.plan, dragged.id, 0, target.start + 5), 0);
  assert.strictEqual(first.indexOf(dragged.id), first.indexOf(target.id) - 1);
  const second = roomOrder(D.move(day, day.plan, dragged.id, 0, target.start + dur - 5), 0);
  assert.strictEqual(second.indexOf(dragged.id), second.indexOf(target.id) + 1);
});

test('synth is exact and in the window for every size', () => {
  for (let rooms = 1; rooms <= 10; rooms++) {
    for (let n = 1; n <= 60; n++) {
      const day = D.synth({ rooms, cases: n });
      const at = `${rooms}x${n}`;
      assert.strictEqual(day.rooms.length, rooms);
      assert.strictEqual(day.cases.length, n, at);
      assert.strictEqual(day.plan.length, n, at);
      assert.deepStrictEqual(D.conflicts(day, day.plan), [], at);
      const cases = caseMap(day);
      const counts = day.rooms.map((r) => day.plan.filter((s) => s.room === r.id).length);
      assert.ok(Math.max(...counts) - Math.min(...counts) <= 1, at);
      for (const s of day.plan) {
        const c = cases.get(s.id);
        assert.ok(c.dur >= 5 && c.dur % 5 === 0 && c.turn % 5 === 0 && c.kind === 'or', at);
        assert.ok(s.start >= 450 && s.start + c.dur <= D.CLOSE, at);
      }
    }
  }
  assert.deepStrictEqual(D.synth({ rooms: 3, cases: 11 }), D.synth({ rooms: 3, cases: 11 }));
  assert.ok(D.metrics(D.synth({ rooms: 6, cases: 6 }), D.synth({ rooms: 6, cases: 6 }).plan).lastOut < 720);
  const big = freeze(D.synth({ rooms: 10, cases: 60 }));
  assert.deepStrictEqual(D.conflicts(big, D.replan(big, big.plan).plan), []);
});

test('clock text', () => {
  assert.strictEqual(D.clock(450), '7:30');
  assert.strictEqual(D.clock(720), '12:00');
  assert.strictEqual(D.clockLong(995), '4:35 PM');
  assert.strictEqual(D.clockLong(450), '7:30 AM');
});

test('nothing leaks into the global scope', () => {
  assert.deepStrictEqual(Object.keys(globalThis).filter((k) => k === 'st' || k === 'SigilDay'), []);
});
