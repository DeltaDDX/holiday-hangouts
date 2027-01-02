import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { claimSql, database, root, saveArgs, saveChoiceSql, saveSql, sql, token } from './support.mjs';

test('upgrading the old schema preserves rows and old saves preserve choice', async () => {
  const oldSql = execFileSync('git', ['show', 'HEAD:supabase.sql'], { cwd: root, encoding: 'utf8' });
  const { db, anon } = await database(oldSql);
  const args = saveArgs({ 4: 'Keep this', 5: ['2026-12-26'] });
  const [old] = await anon(saveSql, args);
  await db.exec(sql);
  assert.deepEqual(await anon('select * from public.rsvps'), [{ ...old, choice: '' }]);
  const [picked] = await anon(saveChoiceSql, [...args, 'comedy']);
  assert.equal(picked.choice, 'comedy');
  await db.exec(sql);
  assert.deepEqual(await anon('select * from public.rsvps'), [picked]);
  const [updated] = await anon(saveSql, args);
  assert.equal(updated.choice, 'comedy');
  const [kept] = await anon(saveChoiceSql, [...args, null]);
  assert.equal(kept.choice, 'comedy');
  const [cleared] = await anon(saveChoiceSql, [...args, '']);
  assert.equal(cleared.choice, '');
});

test('save_rsvp rejects invalid choice IDs', async () => {
  const { anon } = await database();
  for (const choice of ['space here', 'Upper', 'x'.repeat(61)]) {
    await assert.rejects(anon(saveChoiceSql, saveArgs({ 6: choice })), { code: '22023', message: 'Invalid choice' });
  }
});

test('anon reads public RSVPs and cannot write directly or read tokens', async () => {
  const { db, anon } = await database();
  const device = token();
  const [row] = await anon(saveSql, saveArgs({ 0: device }));
  assert.equal((await anon('select name from public.rsvps'))[0].name, 'Sam');
  for (const statement of [
    `insert into public.rsvps (guest_id, event_id, name) values ('${row.guest_id}', 'hike', 'Sam')`,
    "update public.rsvps set choice = 'comedy'",
    'delete from public.rsvps',
    'select * from private.guests',
  ]) {
    await assert.rejects(anon(statement), { code: '42501' });
  }
  assert.deepEqual((await anon('select * from public.rsvps'))[0], row);
  await db.exec(sql);
  assert.deepEqual((await anon('select * from public.rsvps'))[0], row);
  const [updated] = await anon(saveSql, [device, 'skate', 'Sam', 'maybe', '', []]);
  assert.equal(updated.guest_id, row.guest_id);
});

test('a second token cannot overwrite the first guest through save_rsvp', async () => {
  const { anon } = await database();
  const [first] = await anon(saveChoiceSql, saveArgs({ 6: 'comedy' }));
  const [second] = await anon(saveChoiceSql, saveArgs({ 3: 'cant', 6: 'drama' }));
  assert.notEqual(first.guest_id, second.guest_id);
  assert.deepEqual(await anon('select * from public.rsvps where guest_id = $1', [first.guest_id]), [first]);
});

test('save_rsvp rejects invalid tokens, names, notes, statuses and votes', async () => {
  const { anon } = await database();
  for (const [overrides, message] of [
    [{ 0: 'bad' }, /Invalid token/],
    [{ 2: '   ' }, /Name must be/],
    [{ 2: 'Sam2' }, /Name cannot contain/],
    [{ 4: 'x'.repeat(201) }, /Note must be/],
    [{ 3: 'later' }, /Invalid status/],
    [{ 5: ['2026-13-26'] }, /Date votes/],
    [{ 5: [null] }, /Date votes/],
    [{ 5: ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'] }, /At most 5/],
  ]) await assert.rejects(anon(saveSql, saveArgs(overrides)), message);
  assert.deepEqual(await anon('select * from public.rsvps'), []);
});

test('claim_guest rejects a wrong name, unknown guest, bad token and token with answers', async () => {
  const { anon } = await database();
  const [first] = await anon(saveSql, saveArgs());
  const secondToken = token();
  const [second] = await anon(saveSql, saveArgs({ 0: secondToken, 2: 'Jo' }));
  for (const [args, message] of [
    [[token(), first.guest_id, 'Jo'], /No guest with that name/],
    [[token(), '00000000-0000-4000-8000-000000000000', 'Sam'], /No guest with that name/],
    [['bad', first.guest_id, 'Sam'], /Invalid token/],
    [[secondToken, first.guest_id, 'Sam'], /already has answers/],
  ]) await assert.rejects(anon(claimSql, args), message);
  const [updated] = await anon(saveSql, saveArgs({ 0: secondToken, 2: 'Jo', 3: 'maybe' }));
  assert.equal(updated.guest_id, second.guest_id);
});

test('the real event list has unique IDs and valid dates', async () => {
  const window = {};
  runInNewContext(await readFile(resolve(root, 'events.js'), 'utf8'), { window });
  assert.ok(Array.isArray(window.EVENTS) && window.EVENTS.length);
  const ids = new Set();
  function date(value) {
    assert.match(value, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(value + 'T12:00:00Z').toISOString().slice(0, 10), value);
  }
  for (const ev of window.EVENTS) {
    assert.match(ev.id, /^[a-z0-9-]{1,60}$/);
    assert.ok(!ids.has(ev.id), 'Repeated ID ' + ev.id);
    ids.add(ev.id);
    assert.ok(ev.title.trim());
    assert.equal(Number(Boolean(ev.dateOptions)) + Number(Boolean(ev.date)) + Number(Boolean(ev.start || ev.end)), 1, ev.id);
    if (ev.dateOptions) {
      assert.ok(ev.dateOptions.length);
      assert.equal(new Set(ev.dateOptions).size, ev.dateOptions.length);
      ev.dateOptions.forEach(date);
    } else if (ev.date) {
      date(ev.date);
    } else {
      for (const time of [ev.start, ev.end]) {
        assert.match(time, /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/);
        date(time.slice(0, 10));
      }
      assert.ok(ev.end > ev.start);
    }
    for (const field of ['summary', 'note']) {
      if (ev[field] !== undefined) assert.equal(typeof ev[field], 'string');
    }
    if (ev.agenda !== undefined) assert.ok(Array.isArray(ev.agenda) && ev.agenda.every((item) => typeof item === 'string'));
    if (ev.menu !== undefined) assert.ok(Array.isArray(ev.menu) && ev.menu.every((item) => typeof item === 'string'));
    if (ev.bring !== undefined && typeof ev.bring !== 'string') {
      assert.ok(Array.isArray(ev.bring) && ev.bring.every((item) => typeof item === 'string'));
    }
    if (ev.voteCloses !== undefined && ev.voteCloses !== '') {
      assert.ok(ev.dateOptions);
      date(ev.voteCloses);
    }
    if (ev.chosenDate !== undefined) {
      assert.ok(ev.start && !ev.dateOptions);
      assert.equal(ev.chosenDate, ev.start.slice(0, 10));
    }
    if (ev.poll !== undefined) {
      assert.equal(typeof ev.poll.question, 'string');
      assert.ok(ev.poll.question.trim());
      assert.ok(Array.isArray(ev.poll.options) && ev.poll.options.length);
      assert.equal(new Set(ev.poll.options.map((option) => option.id)).size, ev.poll.options.length);
      for (const option of ev.poll.options) {
        assert.match(option.id, /^[a-z0-9-]{1,60}$/);
        assert.equal(typeof option.label, 'string');
        assert.ok(option.label.trim());
      }
    }
    if (ev.decideBy) date(ev.decideBy);
  }
});
