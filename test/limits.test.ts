import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace, RateLimit } from '../server/limits.ts';

test('a limit lets a burst through, then only what has refilled', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  const limit = new RateLimit(3, 3000);
  assert.deepEqual([1, 2, 3, 4].map(() => limit.allow('phone')), [true, true, true, false]);
  assert.equal(limit.allow('another phone'), true);
  t.mock.timers.tick(1000);
  assert.deepEqual([limit.hasRoom('phone'), limit.allow('phone'), limit.hasRoom('phone')], [true, true, false]);
});

test('a clock that is set back does not lock anyone out', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 7_200_000 });
  const limit = new RateLimit(3, 60_000);
  assert.ok(limit.allow('phone'));
  t.mock.timers.setTime(3_600_000);
  assert.deepEqual([limit.allow('phone'), limit.allow('phone'), limit.allow('phone')], [true, true, false]);
});

test('our own calls never go faster than the other service allows', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
  const pace = new Pace(3, 100);
  const went: number[] = [];
  const calls = Array.from({ length: 5 }, () => pace.turn(1000).then(() => went.push(Date.now() - 1_000_000)));
  for (let i = 0; i < 4; i++) {
    await new Promise((done) => setImmediate(done));
    t.mock.timers.tick(100);
  }
  await Promise.all(calls);
  assert.deepEqual(went, [0, 0, 0, 100, 200]);
});

test('a call that would wait too long gives up at once, and does not hold a place in line', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
  const pace = new Pace(1, 10_000);
  await pace.turn(0);
  await assert.rejects(pace.turn(500));
  await assert.rejects(pace.turn(9000));
  // Had the two refused calls kept their places, this one would have to wait 30 seconds.
  const waiting = pace.turn(10_500);
  t.mock.timers.tick(10_000);
  await waiting;
});
