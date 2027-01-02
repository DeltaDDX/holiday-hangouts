import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import { chromium } from 'playwright';
import { choice, events, loaded, page, quick, same, saved, site, submitName, token } from './support.mjs';

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
after(() => browser.close());

test("a remembered name asks again after the host clears that device's rows", async (t) => {
  const app = await site(t);
  const old = await app.seed({ 2: 'Sam' });
  await app.db.query('delete from public.rsvps where guest_id = $1', [old.guest_id]);
  const other = await app.seed({ 2: 'Sam', 3: 'maybe' });
  const p = await page(t, browser, app, { name: 'Sam', guest_id: old.guest_id });
  await p.goto(app.url);
  await loaded(p);
  await quick(p, 'skate').press('Enter');
  await same(p).waitFor();
  await p.keyboard.press('Escape');
  await same(p).waitFor({ state: 'hidden' });
  assert.equal((await app.rows()).length, 1);
  await quick(p, 'skate').press('Enter');
  await same(p).waitFor();
  if (process.env.RSVP_SCREENSHOT) await p.screenshot({ path: process.env.RSVP_SCREENSHOT });
  await saved(p, () => p.getByRole('button', { name: "Yes, that's me" }).tap());
  assert.deepEqual((await app.rows()).map(({ guest_id, status }) => [guest_id, status]), [[other.guest_id, 'in']]);
});

test('No resumes a remembered name and persists after reload with no rows', async (t) => {
  const app = await site(t);
  const p = await page(t, browser, app);
  await p.goto(app.url);
  await loaded(p);
  await p.getByRole('button', { name: 'Enter name' }).tap();
  await submitName(p);
  await p.getByRole('button', { name: /Playing as Sam/ }).waitFor();
  assert.equal((await app.rows()).length, 0);
  const first = await app.seed();
  await p.reload();
  await loaded(p);
  await quick(p, 'skate').tap();
  await same(p).waitFor();
  await saved(p, () => p.locator('#same-no').tap());
  const separate = (await app.rows()).find((row) => row.guest_id !== first.guest_id);
  await app.db.query('delete from public.rsvps where guest_id = $1', [separate.guest_id]);
  await p.reload();
  await loaded(p);
  await saved(p, () => quick(p, 'skate').tap());
  assert.equal((await app.rows()).length, 2);
});

test('remembered name waits to check the list before the first save', async (t) => {
  const app = await site(t);
  await app.seed();
  const p = await page(t, browser, app, { name: 'Sam' });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await p.route('**/rest/v1/rsvps?*', async (route) => {
    await gate;
    await route.continue();
  });
  await p.goto(app.url);
  await quick(p, 'skate').tap();
  assert.equal((await app.rows()).length, 1);
  release();
  await same(p).waitFor();
  assert.equal((await app.rows()).length, 1);
});

test('Escape cancels a first note save across visibility and page changes', async (t) => {
  const app = await site(t);
  await app.seed();
  const p = await page(t, browser, app, { name: 'Sam' });
  await p.goto(app.url + '/#skate');
  await loaded(p);
  await p.locator('#note').fill('Bringing tea');
  await p.locator('#note').press('Enter');
  await same(p).waitFor();
  await p.keyboard.press('Escape');
  await same(p).waitFor({ state: 'hidden' });
  await p.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.getByRole('link', { name: /All events/ }).tap();
  await p.getByRole('heading', { name: 'Holiday Hangouts' }).waitFor();
  assert.equal(await same(p).isVisible(), false);
  assert.equal((await app.rows()).length, 1);
});

test('a name that cannot be checked explains why, and works once the list loads', async (t) => {
  const app = await site(t);
  const p = await page(t, browser, app);
  let failing = true;
  await p.route('**/rest/v1/rsvps?*', (route) => failing ? route.fulfill({ status: 400, json: { message: 'Forced load failure' } }) : route.continue());
  await p.goto(app.url);
  await quick(p, 'skate').tap();
  await submitName(p);
  await p.getByRole('alert').filter({ hasText: "Can't reach the guest list" }).waitFor();
  assert.equal((await app.rows()).length, 0);
  failing = false;
  await saved(p, () => submitName(p));
  assert.equal((await app.rows())[0].status, 'in');
});

test('one-tap In asks once, and a changed answer and note survive reload', async (t) => {
  const app = await site(t);
  const p = await page(t, browser, app);
  await p.goto(app.url);
  await quick(p, 'skate').tap();
  await p.locator('#name-input').waitFor();
  await saved(p, () => submitName(p, 'Jo'));
  await p.getByRole('button', { name: 'Your answer for Skate: In. Remove' }).waitFor();
  await p.getByRole('link', { name: /Skate/ }).tap();
  await saved(p, () => choice(p, 'maybe').tap());
  await p.locator('#note').fill('Bringing tea');
  await saved(p, () => p.locator('#note').press('Enter'));
  await p.reload();
  await p.getByText('Bringing tea', { exact: true }).waitFor();
  assert.equal(await choice(p, 'maybe').getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('dialog').isVisible(), false);
  await p.getByRole('link', { name: /All events/ }).tap();
  await quick(p, 'hike').tap();
  const days = choice(p, 'in');
  await saved(p, () => days.first().tap());
  await p.getByText('Jo (you)', { exact: true }).waitFor();
  assert.deepEqual(await p.locator('.member-name + .day').allTextContents(), ['Sat Dec 26']);
  await saved(p, () => days.last().tap());
  await p.reload();
  await p.getByText('Jo (you)', { exact: true }).waitFor();
  assert.deepEqual(await p.locator('.members .day').allTextContents(), ['Sat Dec 26', 'Mon Dec 28']);
});

for (const surface of ['landing page', 'event page']) {
  test('tapping a selected answer removes it from the ' + surface, async (t) => {
    const app = await site(t);
    const device = token();
    const note = 'My note stays';
    const first = await app.seed({ 0: device, 3: null, 4: note });
    await app.seed({ 0: device, 1: 'hike', 3: null, 4: note });
    // This guest has the same name and must stay listed after each removal.
    const other = await app.seed({ 4: 'Other note' });
    await app.seed({ 1: 'hike', 4: 'Other note', 5: ['2026-12-28'] });
    const p = await page(t, browser, app, { token: device, name: 'Sam', guest_id: first.guest_id });
    for (const [id, answers] of [['skate', ['in', 'maybe', 'cant']], ['hike', ['in', 'maybe', 'cant']]]) {
      for (const status of answers) {
        // The In choice on Hike is a vote for the first day.
        const control = choice(p, status).first();
        await p.goto(app.url + '/#' + id);
        await loaded(p);
        await saved(p, () => control.tap());
        assert.equal(await control.getAttribute('aria-pressed'), 'true');
        if (surface === 'landing page') {
          await p.getByRole('link', { name: /All events/ }).tap();
          await saved(p, () => quick(p, id).tap());
          await p.goto(app.url + '/#' + id);
        } else {
          await saved(p, () => control.tap());
          await p.reload();
        }
        await p.getByText('Other note', { exact: true }).waitFor();
        await p.getByRole('heading', { name: 'Just a note (1)' }).waitFor();
        assert.equal(await control.getAttribute('aria-pressed'), 'false');
        assert.equal(await p.locator('#note').inputValue(), note);
        assert.deepEqual(await p.locator('.member-name').allTextContents(), ['Sam', 'Sam (you)']);
        const rows = await app.rows();
        const ownRow = rows.find((row) => row.event_id === id && row.guest_id === first.guest_id);
        assert.deepEqual([ownRow.status, ownRow.date_votes, ownRow.note], [null, [], note]);
        assert.equal(rows.find((row) => row.guest_id === other.guest_id).status, 'in');
      }
    }
  });
}

test('same-name Yes resumes the pending answer and both browsers can save', async (t) => {
  const app = await site(t);
  const first = await page(t, browser, app);
  await first.goto(app.url);
  await quick(first, 'skate').tap();
  await saved(first, () => submitName(first));
  const second = await page(t, browser, app);
  await second.goto(app.url + '/#skate');
  await choice(second, 'maybe').tap();
  await submitName(second, 'sam');
  await second.getByRole('heading', { name: 'Are you the same sam?' }).waitFor();
  await saved(second, () => second.getByRole('button', { name: "Yes, that's me" }).tap());
  assert.deepEqual((await app.rows()).map((row) => row.status), ['maybe']);
  await first.goto(app.url + '/#skate');
  await loaded(first);
  await saved(first, () => choice(first, 'cant').tap());
  await second.reload();
  await second.getByRole('heading', { name: "Can't make it (1)" }).waitFor();
  assert.equal(await choice(second, 'cant').getAttribute('aria-pressed'), 'true');
});

test('same-name No creates a separate guest, and a new browser can see both matches', async (t) => {
  const app = await site(t);
  await app.seed();
  const p = await page(t, browser, app);
  await p.goto(app.url + '/#hike');
  await choice(p, 'in').first().tap();
  await submitName(p);
  await same(p).waitFor();
  await saved(p, () => p.locator('#same-no').tap());
  assert.equal(new Set((await app.rows()).map((row) => row.guest_id)).size, 2);
  const newcomer = await page(t, browser, app);
  await newcomer.goto(app.url);
  await quick(newcomer, 'skate').tap();
  await submitName(newcomer);
  await same(newcomer).waitFor();
  assert.deepEqual((await newcomer.locator('#same-list li').allTextContents()).sort(), ['Hike: In', 'Skate: In']);
  await newcomer.keyboard.press('Escape');
  await same(newcomer).waitFor({ state: 'hidden' });
  assert.equal((await app.rows()).length, 2);
});

test('a device with its own rows can use a name shared by other guests', async (t) => {
  const app = await site(t);
  const device = token();
  const own = await app.seed({ 0: device, 3: null });
  await app.seed({ 1: 'hike', 5: ['2026-12-28'] });
  const p = await page(t, browser, app, { token: device, name: 'Sam', guest_id: own.guest_id });
  await p.goto(app.url + '/#hike');
  await loaded(p);
  await saved(p, () => choice(p, 'in').first().tap());
  assert.equal(await same(p).isVisible(), false);
  assert.equal((await app.rows()).filter((row) => row.guest_id === own.guest_id).length, 2);
});

test('a first note saved on navigation can continue as the same guest', async (t) => {
  const app = await site(t);
  const existing = await app.seed();
  const p = await page(t, browser, app, { name: 'Sam' });
  await p.goto(app.url + '/#hike');
  await loaded(p);
  await p.locator('#note').fill('Meet by the gate');
  // Hash navigation saves the draft even when the input has not blurred.
  await p.evaluate(() => { location.hash = ''; });
  await same(p).waitFor();
  await saved(p, () => p.getByRole('button', { name: "Yes, that's me" }).tap());
  const [note] = await app.rows();
  assert.deepEqual([note.guest_id, note.event_id, note.note], [existing.guest_id, 'hike', 'Meet by the gate']);
});

test('go or no-go counts guests and vote days and changes at midnight in Boise', async (t) => {
  const common = { date: '2026-12-31', minGuests: 3, decideBy: '2026-12-23' };
  const app = await site(t, [
    { ...common, id: 'host', title: 'Host excluded', host: 'sam' },
    { ...common, id: 'met', title: 'Met' },
    { ...events[1], minGuests: 3, decideBy: common.decideBy },
    { ...common, id: 'on', title: 'Manual on', status: 'on' },
    { ...common, id: 'changed', title: 'Manual changed', status: 'changed', message: 'Starts at seven' },
    { ...common, id: 'cancelled', title: 'Manual cancelled', status: 'cancelled', message: 'Roads closed' },
  ]);
  for (const [name, status, votes] of [
    ['Sam', 'in', ['2026-12-26']], ['Jo', 'in', ['2026-12-26']],
    ['Pat', 'in', ['2026-12-28']], ['Lee', 'maybe', []],
  ]) {
    for (const id of ['host', 'met', 'hike']) {
      await app.seed({ 1: id, 2: name, 3: status, 5: id === 'hike' ? votes : [] });
    }
  }
  const p = await page(t, browser, app);
  const go = (id, text) => p.locator('.level-link[href="#' + id + '"]').getByText(text, { exact: true });
  await p.clock.setFixedTime(new Date('2026-12-24T06:59:59Z'));
  await p.goto(app.url);
  await go('host', '2 of 3 in, decides Dec 23').waitFor();
  await go('met', "It's on!").waitFor();
  await go('hike', '2 of 3 in for Dec 26, decides Dec 23').waitFor();
  await go('on', "It's on!").waitFor();
  await go('changed', 'Plans changed').waitFor();
  await go('changed', 'Starts at seven').waitFor();
  await go('cancelled', 'Cancelled').waitFor();
  assert.equal(await quick(p, 'cancelled').count(), 0);
  await p.clock.setFixedTime(new Date('2026-12-24T07:00:00Z'));
  await p.reload();
  await go('host', 'Host is deciding').waitFor();
  await go('hike', 'Host is deciding').waitFor();
  await go('met', "It's on!").waitFor();
  await p.locator('.level-link[href="#cancelled"]').tap();
  await p.getByRole('heading', { name: 'Manual cancelled' }).waitFor();
  await p.getByText('Roads closed', { exact: true }).waitFor();
  assert.equal(await p.locator('.answers').isVisible(), false);
  assert.equal(await p.getByRole('button', { name: 'Add to calendar' }).count(), 0);
});

test('a done event shows Complete, keeps its guest list and leaves the quest', async (t) => {
  const common = { date: '2026-12-31' };
  const app = await site(t, [
    { ...common, id: 'done', title: 'Manual done', status: 'done' },
    { ...common, id: 'open', title: 'Still open' },
  ]);
  await app.seed({ 1: 'done', 2: 'Sam', 3: 'in' });
  const p = await page(t, browser, app);
  await p.goto(app.url);
  await p.locator('.level-link[href="#done"]').getByText('Complete!', { exact: true }).waitFor();
  assert.equal(await quick(p, 'done').count(), 0);
  await p.getByText('0/1 answered', { exact: true }).waitFor();
  await p.locator('.level-link[href="#done"]').tap();
  await p.getByRole('heading', { name: 'Manual done' }).waitFor();
  await p.getByRole('heading', { name: 'Going (1)' }).waitFor();
  assert.equal(await p.locator('.answers').isVisible(), false);
  assert.equal(await p.getByRole('button', { name: 'Add to calendar' }).count(), 0);
});

test('a failed save can be retried without losing the answer', async (t) => {
  const app = await site(t);
  const p = await page(t, browser, app, { name: 'Jo' });
  await p.goto(app.url + '/#skate');
  await loaded(p);
  app.failSaves = true;
  await choice(p, 'in').tap();
  await p.getByText('Not saved. Check your connection.', { exact: true }).waitFor();
  assert.equal(await choice(p, 'in').getAttribute('aria-pressed'), 'true');
  assert.equal((await app.rows()).length, 0);
  app.failSaves = false;
  await saved(p, () => p.getByRole('button', { name: 'Try again' }).tap());
  await p.reload();
  await p.getByText('Jo (you)', { exact: true }).waitFor();
  assert.equal(await choice(p, 'in').getAttribute('aria-pressed'), 'true');
});

test('rapid date taps persist the final selection while a save is in flight', async (t) => {
  const app = await site(t);
  const p = await page(t, browser, app, { name: 'Jo' });
  await p.goto(app.url + '/#hike');
  await loaded(p);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await p.route('**/rpc/save_rsvp', async (route) => {
    await gate;
    await route.continue();
  }, { times: 1 });
  const days = choice(p, 'in');
  await days.first().tap();
  await p.getByText('Saving...', { exact: true }).waitFor();
  await days.last().tap();
  await days.first().tap();
  release();
  await p.getByText('Saved!', { exact: true }).waitFor();
  await p.reload();
  await p.getByText('Jo (you)', { exact: true }).waitFor();
  assert.deepEqual(await p.locator('.members .day').allTextContents(), ['Mon Dec 28']);
});

test('calendar content, plain text for HTML and mobile width', async (t) => {
  const app = await site(t);
  await app.seed({ 2: '<b>Sam</b>', 4: '<em>Tea</em>' });
  const p = await page(t, browser, app);
  await p.goto(app.url);
  await p.getByText('<b>Sam</b>', { exact: true }).waitFor();
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= 375);
  assert.ok(await fits());
  await p.locator('.level-link[href="#skate"]').tap();
  await p.getByText('<em>Tea</em>', { exact: true }).waitFor();
  assert.equal(await p.locator('.members b, .members em').count(), 0);
  assert.ok(await fits());
  const pending = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Add to calendar' }).tap();
  const download = await pending;
  assert.equal(download.suggestedFilename(), 'skate.ics');
  const content = await readFile(await download.path(), 'utf8');
  for (const line of [
    'BEGIN:VCALENDAR', 'TZID:America/Boise', 'DTSTART;TZID=America/Boise:20261231T200000',
    'DTEND;TZID=America/Boise:20270101T003000', 'SUMMARY:Skate', 'LOCATION:Park\\, east gate',
    'END:VCALENDAR',
  ]) assert.ok(content.split('\r\n').includes(line), line);
  await p.goto(app.url + '/#hike');
  await p.getByRole('heading', { name: 'Hike' }).waitFor();
  assert.ok(await fits());
});

const poll = {
  question: 'Which <strong>show</strong>?',
  options: [{ id: 'comedy', label: 'Comedy' }, { id: 'drama', label: 'Drama <b>night</b>' }],
};
const pollEvents = [
  { ...events[0], poll, minGuests: 1 },
  { ...events[1], poll, dateOptions: ['2026-12-26', '2026-12-28', '2026-12-30'], minGuests: 1, voteCloses: '2026-12-20' },
];

test('a signup poll counts people as signed up', async (t) => {
  const app = await site(t, [{ ...events[0], poll: { ...poll, signup: true } }]);
  await app.seed({ 2: 'Jo', 3: null, 6: 'comedy' });
  const p = await page(t, browser, app);
  await p.goto(app.url + '/#skate');
  await loaded(p);
  assert.match(await p.getByRole('button', { name: /Comedy/ }).textContent(), /1 signed up/);
  assert.match(await p.getByRole('button', { name: /Drama/ }).textContent(), /0 signed up/);
});

test('a first pick asks for a name, moves, clears and survives reload', async (t) => {
  const app = await site(t, pollEvents);
  await app.seed({ 2: 'Jo', 3: null, 6: 'comedy' });
  const p = await page(t, browser, app);
  await p.goto(app.url + '/#skate');
  await loaded(p);
  const comedy = p.getByRole('button', { name: /Comedy/ });
  const drama = p.getByRole('button', { name: /Drama <b>night<\/b>/ });
  await comedy.click();
  await saved(p, () => submitName(p));
  assert.equal(await comedy.getAttribute('aria-pressed'), 'true');
  assert.match(await comedy.textContent(), /2 votes/);
  assert.deepEqual(await p.locator('.poll-voters li').allTextContents(), ['You', 'Jo']);
  assert.equal(await p.getByText('0 of 1 in').isVisible(), true);
  assert.equal(await p.getByText('Just a note').count(), 0);
  await saved(p, () => drama.click());
  await p.reload();
  await loaded(p);
  assert.equal(await drama.getAttribute('aria-pressed'), 'true');
  assert.match(await drama.textContent(), /1 vote/);
  await saved(p, () => drama.click());
  await p.reload();
  await loaded(p);
  assert.equal(await drama.getAttribute('aria-pressed'), 'false');
  assert.match(await drama.textContent(), /0 votes/);
  await p.getByRole('link', { name: /All events/ }).click();
  await p.getByText('0/2 answered', { exact: true }).waitFor();
});

test('a poll-only guest appears in the same-name question and can retry a changed vote', async (t) => {
  const app = await site(t, pollEvents);
  const first = await app.seed({ 3: null, 6: 'comedy' });
  const p = await page(t, browser, app);
  await p.goto(app.url + '/#skate');
  await loaded(p);
  const drama = p.getByRole('button', { name: /Drama/ });
  await drama.click();
  await submitName(p);
  await same(p).waitFor();
  assert.equal(await p.getByText('Skate: Comedy').isVisible(), true);
  app.failSaves = true;
  await p.getByRole('button', { name: "Yes, that's me" }).click();
  await p.getByText('Not saved. Check your connection.').waitFor();
  assert.equal(await drama.getAttribute('aria-pressed'), 'true');
  assert.equal((await app.rows())[0].choice, 'comedy');
  app.failSaves = false;
  await saved(p, () => p.getByRole('button', { name: 'Try again' }).click());
  const [row] = await app.rows();
  assert.equal(row.guest_id, first.guest_id);
  assert.equal(row.choice, 'drama');
});

test('RSVP changes and removal keep the poll pick, and changing the pick keeps the RSVP', async (t) => {
  const app = await site(t, pollEvents);
  const device = token();
  const first = await app.seed({ 0: device, 1: 'hike', 3: 'maybe', 4: 'My note', 5: ['2026-12-26'], 6: 'comedy' });
  const p = await page(t, browser, app, { token: device, name: 'Sam', guest_id: first.guest_id });
  await p.goto(app.url + '/#hike');
  await loaded(p);
  await saved(p, () => p.getByRole('button', { name: /Drama/ }).click());
  let [row] = await app.rows();
  assert.deepEqual([row.status, row.note, row.date_votes, row.choice], ['maybe', 'My note', ['2026-12-26'], 'drama']);
  await saved(p, () => choice(p, 'cant').click());
  [row] = await app.rows();
  assert.deepEqual([row.status, row.choice], ['cant', 'drama']);
  await saved(p, () => choice(p, 'cant').click());
  [row] = await app.rows();
  assert.deepEqual([row.status, row.choice], [null, 'drama']);
});

test('removed choices and dates do not count, and toggling drops stale days', async (t) => {
  const app = await site(t, pollEvents);
  const device = token();
  const first = await app.seed({ 0: device, 1: 'hike', 3: null, 5: ['2026-12-27'], 6: 'removed' });
  const p = await page(t, browser, app, { token: device, name: 'Sam', guest_id: first.guest_id });
  await p.goto(app.url + '/');
  await loaded(p);
  await p.getByText('0/2 answered', { exact: true }).waitFor();
  await p.goto(app.url + '/#hike');
  assert.equal(await p.getByText('0 of 1 in').isVisible(), true);
  assert.equal(await p.locator('.party .members').count(), 0);
  assert.equal(await p.locator('.poll button[aria-pressed="true"]').count(), 0);
  assert.equal(await p.locator('.poll-voters li').count(), 0);
  assert.equal(await p.getByText('Voting closes Sun Dec 20').isVisible(), true);
  const boxes = await Promise.all((await choice(p, 'in').all()).map((day) => day.boundingBox()));
  assert.equal(boxes.length, 3);
  assert.ok(boxes.every((box) => box && box.y === boxes[0].y && box.width >= 44 && box.x + box.width <= 375));
  await saved(p, () => choice(p, 'in').first().click());
  assert.deepEqual((await app.rows())[0].date_votes, ['2026-12-26']);
  await saved(p, () => choice(p, 'in').first().click());
  assert.equal(await p.getByText('0 of 1 in').isVisible(), true);
});

test('event details render as text and empty details and cancelled polls stay hidden', async (t) => {
  const app = await site(t, [
    { ...pollEvents[0], summary: 'Meet <img> outside', agenda: ['Warm up', 'Watch <em>together</em>'], bring: ['Snacks', '<b>Water</b>'], menu: ['Curry', '<i>Tea</i>'], note: '  Keep <b>this</b>!  ' },
    { ...pollEvents[1], status: 'cancelled', summary: ' ', agenda: [' '], bring: '', menu: [' '], note: '' },
    { ...events[0], id: 'extra', bring: 'Bring <b>boots</b>' },
  ]);
  const p = await page(t, browser, app);
  await p.goto(app.url + '/#skate');
  assert.equal(await p.getByText('Meet <img> outside', { exact: true }).isVisible(), true);
  assert.deepEqual(await p.locator('.event-agenda li').allTextContents(), ['Warm up', 'Watch <em>together</em>']);
  assert.deepEqual(await p.locator('.event-bring li').allTextContents(), ['Snacks', '<b>Water</b>']);
  assert.deepEqual(await p.locator('.event-menu li').allTextContents(), ['Curry', '<i>Tea</i>']);
  assert.equal(await p.locator('.event-note p').textContent(), '  Keep <b>this</b>!  ');
  assert.equal(await p.getByRole('heading', { name: poll.question }).isVisible(), true);
  await p.goto(app.url + '/#hike');
  assert.equal(await p.locator('.event-summary, .event-agenda, .event-bring, .event-menu, .event-note').count(), 0);
  assert.equal(await p.getByRole('heading', { name: poll.question }).isVisible(), false);
  await p.goto(app.url + '/#extra');
  assert.equal(await p.locator('.event-bring p').textContent(), 'Bring <b>boots</b>');
});

test('a settled date vote lists only people who picked that day until they answer again', async (t) => {
  const app = await site(t, [{ id: 'party', title: 'Party', start: '2026-12-28T19:00', end: '2026-12-28T22:00', chosenDate: '2026-12-28' }]);
  await app.seed({ 1: 'party', 2: 'Ana', 5: ['2026-12-28', '2026-12-29'] });
  await app.seed({ 1: 'party', 2: 'Bo', 3: 'maybe', 5: ['2026-12-30'] });
  const device = token();
  const lee = await app.seed({ 0: device, 1: 'party', 2: 'Lee', 5: ['2026-12-29'] });
  const p = await page(t, browser, app, { token: device, name: 'Lee', guest_id: lee.guest_id });
  await p.goto(app.url + '/#party');
  await loaded(p);
  await p.getByText('Going (1)', { exact: true }).waitFor();
  assert.equal(await p.getByText('Maybe (1)', { exact: true }).isVisible(), true);
  assert.equal(await p.getByText('Lee (you)').count(), 0);
  assert.equal(await choice(p, 'in').getAttribute('aria-pressed'), 'false');
  await saved(p, () => choice(p, 'in').tap());
  await p.getByText('Going (2)', { exact: true }).waitFor();
  const row = (await app.rows()).find((r) => r.name === 'Lee');
  assert.equal(row.status, 'in');
  assert.deepEqual(row.date_votes, []);
});
