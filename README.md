# Holiday RSVP page

A small RSVP page for the winter break hangouts. Plain HTML, CSS and JS. No build step. GitHub Pages serves it and a free Supabase project stores the answers.

## Set up

1. Create a free project at <https://supabase.com/dashboard>.
2. Open **SQL Editor**, paste all of `supabase.sql`, and run it once. Running it again is safe and keeps data.
3. Open **Project Settings > API Keys** (or click **Connect** at the top of the dashboard). Copy the **Project URL** and the **publishable** key (starts with `sb_publishable_`). Older projects show a **legacy anon** key instead. That works too.
4. Paste both into `config.js`.
5. On GitHub open **Settings > Pages**. Under **Build and deployment** pick **Deploy from a branch**, branch `main`, folder `/ (root)`, then save. The page URL appears after a minute or two.

**Never paste the secret key or the `service_role` key.** Both give full access to the database and `config.js` is public. Only the publishable or anon key belongs there.

## How the page works

The landing page sums up every event and who is going. Each event also has its own page, with a link you can share, such as `.../holiday-hangouts/#indian-creek-plaza` (the part after `#` is the event `id`). A date vote counts as "in". Tapping a selected answer again removes it, but keeps the note. Each person's pixel character comes from their first name. The pixel art is in `sprites.js`, and the fonts in `fonts/` use the SIL Open Font License.

## Edit events

Events live in `events.js`. Each event needs an `id` and a `title`. Add one date field set:

- `start` and `end`: local Boise time, like `"2026-12-23T18:00"`.
- `date`: a day with the time still open, like `"2027-01-02"`.
- `dateOptions`: a list of days to vote on, like `["2026-12-26", "2026-12-28"]`.

Optional fields: `icon`, `badge`, `timeText`, `place`, `cost`, `summary`, `agenda` (array), `menu` (array), `bring` (string or array), `note`, `voteCloses` (`"YYYY-MM-DD"` on date-voting events) with optional `voteClosesTime` (such as `"evening"`), `poll` (`{ question, options: [{ id, label }] }`, plus `signup: true` to show "signed up" instead of "votes"). For `icon`, use `tree`, `gift`, `firework`, `ramen`, `mountain`, `cigar`, `game`, `spring`, `film` or `star`. `badge` is a short label next to the title, such as `21+`. An empty or missing field is hidden.

The `id` may use only lowercase letters, digits and `-` (60 characters at most). Do not change an `id` after people answered, because RSVPs are matched by `id`. The database does not know the event list, so you never edit SQL for events.

**Go / no-go:** every event has these optional fields. Leave them blank to show nothing.

- `minGuests`: how many guests you need, not counting the host. The page shows progress, such as "3 of 8 in, decides Dec 23", and then "It's on!". Only "In" answers count. In a date vote, only the most picked day counts.
- `decideBy`: the last day to reach the minimum, in Boise time. From the next day, a short event shows "Host is deciding". The page never cancels an event by itself.
- `host`: the host's first name as they typed it on the page, so that their own "In" is not counted.
- `status`: `"on"`, `"changed"`, `"cancelled"` or `"done"`. This overrides the count. A cancelled or done event stays listed with its guest list, but people can no longer answer it.
- `message`: an optional one-line note shown with `status`.

**Settle a date vote:** in the event, remove `dateOptions` and add `start` and `end` (or `date`), plus `chosenDate` with the winning day. Keep the same `id`. Existing RSVPs stay, but people who voted only for other days no longer show as going until they answer again.

## What is public

Anyone with the page can read every RSVP: name, answer (in, maybe, can't), note, date votes, a random guest id and the time of the last change. Do not put private details in notes. The keys in `config.js` are public by design. They can read and call the save function only. They cannot edit, delete or read the private token table.

There is no login. Each browser keeps a random token, and the database stores only a hash of it. When someone types a name that is already on the list, from a browser with no answers yet, the page asks if they are the same person. "Yes" lets that browser change the existing answers, and the first browser keeps working too. "No" adds a new guest with the same name. **This trusts the person's word:** anyone with the link can say yes to a friend's name and change that friend's answers. The database stops at 500 browsers and 60 events per guest.

## Fix or delete a wrong RSVP

1. Open your project in Supabase and go to **Table Editor > rsvps**.
2. Edit a cell, or select the row and delete it. The dashboard bypasses the page rules.
3. To remove all of one person's answers, filter by `guest_id` and delete those rows.

## Free projects can pause

Supabase pauses a Free plan project that gets too few database requests over 7 days. A few requests a day is usually enough. It sends a warning email about a week before, and another when the pause happens. The page shows errors while the project is paused.

To resume, open the project in the Supabase Dashboard and click **Resume project**, then confirm. You can resume a paused project for up to 1 year after the pause. Opening the project in the dashboard after the warning email counts as activity and can stop the pause. Rules change, so check <https://supabase.com/docs/guides/platform/free-project-pausing> if it matters.

## Take it all down

Do these in order. Deleting is permanent.

1. GitHub: **Settings > Pages**, set the source to **None** (or unpublish the site). The page goes offline.
2. Supabase: **Project Settings > General > Delete project**. All RSVPs are lost. Export the `rsvps` table first from **Table Editor** if you want a copy.
3. GitHub: **Settings > General > Danger Zone**. Choose **Archive this repository** to keep the code read-only, or **Delete this repository** to remove it for good.

## Tests

Use Node.js 20 or later and an installed Chrome or Edge browser.

```sh
cd tests
npm install
npm test
```

The tests run the page at mobile width against a local PostgreSQL database in PGlite. They download the page's pinned Supabase JavaScript client from jsDelivr and use local test data.
