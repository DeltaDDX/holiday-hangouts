(function () {
  "use strict";

  const KEYS = { token: "holiday_rsvp_token", name: "holiday_rsvp_name", guestId: "holiday_rsvp_guest_id" };
  const STATUS_LABEL = { in: "In", maybe: "Maybe", cant: "Can't" };
  const events = Array.isArray(window.EVENTS) ? window.EVENTS : [];
  const byId = (id) => document.getElementById(id);
  const view = byId("view");
  const dialog = byId("name-dialog");
  const nameInput = byId("name-input");
  const nameError = byId("name-error");

  // ---------- Small helpers ----------

  const memory = {};
  function read(key) {
    try {
      return window.localStorage.getItem(key) || memory[key] || "";
    } catch (_) {
      return memory[key] || "";
    }
  }
  function store(key, value) {
    memory[key] = value;
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      // Storage is blocked. The answer still works until the page closes.
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(className, text, onClick) {
    const node = el("button", className, text);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  function getToken() {
    const saved = read(KEYS.token);
    if (/^[0-9a-f]{64}$/.test(saved)) return saved;
    const bytes = window.crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    store(KEYS.token, token);
    return token;
  }

  function titled(node, ev) {
    node.textContent = ev.title;
    if (ev.badge) node.append(" ", el("span", "badge", ev.badge));
    return node;
  }

  // ---------- Dates ----------

  function dayText(date) {
    const options = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" };
    return new Date(date + "T12:00:00Z").toLocaleDateString("en-US", options).replace(",", "");
  }
  function timeText(dateTime) {
    const [hour, minute] = dateTime.split("T")[1].split(":").map(Number);
    return (hour % 12 || 12) + (minute ? ":" + String(minute).padStart(2, "0") : "") + (hour < 12 ? " AM" : " PM");
  }
  function isVote(ev) {
    return Array.isArray(ev.dateOptions) && ev.dateOptions.length > 0;
  }
  function whenText(ev) {
    if (isVote(ev)) return dateList(ev.dateOptions.map(dayText));
    if (ev.start && ev.end) return dayText(ev.start.split("T")[0]) + ", " + timeText(ev.start) + " to " + timeText(ev.end);
    return ev.date ? dayText(ev.date) : "";
  }

  function dateList(labels) {
    return new Intl.ListFormat("en-US", { type: "disjunction" }).format(labels);
  }

  function shortWhen(ev) {
    if (isVote(ev)) return dateList(ev.dateOptions.map((d) => dayText(d).slice(4)));
    return ev.start ? dayText(ev.start.split("T")[0]) + ", " + timeText(ev.start) : whenText(ev);
  }

  // ---------- State ----------

  const token = getToken();
  let name = read(KEYS.name);
  let guestId = read(KEYS.guestId);
  let client = null;
  let rows = [];
  let loaded = false;
  let loadSeq = 0;
  let epoch = 0;
  let afterName = null;
  let cancelName = null;
  let checkingName = false;
  let updateView = function () {};
  const local = {}; // Answers that the server has not confirmed yet. They win over server rows.
  const busy = {};
  const failed = {};
  const drafts = {}; // Typed notes that are not saved yet.

  function myAnswer(id) {
    return local[id] || rows.find((r) => r.event_id === id && guestId && r.guest_id === guestId) ||
      { status: null, note: "", date_votes: [], choice: "" };
  }
  function dateVotes(ev, answer) {
    return isVote(ev) ? answer.date_votes.filter((date) => ev.dateOptions.includes(date)) : [];
  }
  // A current date vote without a status counts as "in".
  // After a date vote is settled, an "in" from someone who did not pick that day does not count.
  function statusOf(ev, answer) {
    if (ev.chosenDate && answer.status === "in" && answer.date_votes.length && !answer.date_votes.includes(ev.chosenDate)) return null;
    return answer.status || (dateVotes(ev, answer).length ? "in" : null);
  }
  function otherAnswers(ev) {
    return rows.filter((r) => r.event_id === ev.id && !(guestId && r.guest_id === guestId));
  }
  function peopleFor(ev) {
    const people = otherAnswers(ev);
    if (name) people.unshift({ ...myAnswer(ev.id), name, you: true });
    return people.map((answer) => ({
      name: answer.name, status: statusOf(ev, answer), note: answer.note,
      votes: dateVotes(ev, answer), you: answer.you
    })).filter((p) => p.status || p.note);
  }
  function pickedOption(ev, answer) {
    return ev.poll && ev.poll.options.find((option) => option.id === answer.choice);
  }
  function cancelled(ev) {
    return ev.status === "cancelled";
  }
  // A cancelled or done event stays listed, but people can no longer answer it.
  function closed(ev) {
    return cancelled(ev) || ev.status === "done";
  }
  // For a date vote, only the most picked day counts, because a split vote is not enough for either day.
  function goNoGo(ev) {
    const manual = { on: "It's on!", changed: "Plans changed", cancelled: "Cancelled", done: "Complete!" }[ev.status];
    if (manual) return { kind: ev.status, text: manual, message: ev.message || "" };
    if (!ev.minGuests || !loaded) return null;

    const host = (ev.host || "").trim().toLowerCase();
    const going = peopleFor(ev).filter((p) => p.status === "in");
    const hostIndex = host ? going.findIndex((p) => p.name.trim().toLowerCase() === host) : -1;
    if (hostIndex !== -1) going.splice(hostIndex, 1);

    let count = going.length;
    let day = "";
    if (isVote(ev)) {
      const votes = ev.dateOptions.map((d) => going.filter((p) => p.votes.includes(d)).length);
      count = Math.max(...votes);
      if (count) day = " for " + dayText(ev.dateOptions[votes.indexOf(count)]).slice(4);
    }
    if (count >= ev.minGuests) return { kind: "on", text: "It's on!", message: "" };

    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Boise" });
    if (ev.decideBy && today > ev.decideBy) return { kind: "deciding", text: "Host is deciding", message: "" };
    const deadline = ev.decideBy ? ", decides " + dayText(ev.decideBy).slice(4) : "";
    return { kind: "short", text: count + " of " + ev.minGuests + " in" + day + deadline, message: "" };
  }
  function renderGo(box, ev) {
    const go = goNoGo(ev);
    box.className = "go" + (go ? " " + go.kind : "");
    box.hidden = !go;
    box.replaceChildren();
    if (!go) return;
    box.append(el("span", "go-text", go.text));
    if (go.message) box.append(el("span", "go-message", go.message));
  }
  function nextEvent(afterId) {
    const start = events.findIndex((ev) => ev.id === afterId) + 1;
    return events.slice(start).concat(events.slice(0, start)).find((ev) => ev.id !== afterId && !closed(ev) && !statusOf(ev, myAnswer(ev.id)));
  }
  // A returning guest must see the saved answer first, or a tap could overwrite it.
  function locked() {
    return !client || Boolean(guestId && !loaded);
  }

  // ---------- Server ----------

  async function load() {
    if (!client) return;
    const seq = ++loadSeq;
    const startEpoch = epoch;
    if (!loaded) banner("Loading...");
    let result;
    try {
      result = await client.from("rsvps").select("guest_id, event_id, name, status, note, date_votes, choice");
    } catch (error) {
      result = { error };
    }
    if (seq !== loadSeq) return;
    if (result.error) {
      banner("Could not load the guest list.", true);
      return;
    }
    banner("");
    if (startEpoch !== epoch) return; // A save ran meanwhile, and it reloads when it ends.
    const changed = !loaded || JSON.stringify(result.data) !== JSON.stringify(rows);
    rows = result.data;
    loaded = true;
    if (changed) updateView();
  }

  function change(id, changes) {
    const draft = drafts[id];
    const note = draft === undefined ? {} : { note: draft.trim() };
    const answer = myAnswer(id);
    local[id] = Object.assign({}, answer, note, changes, {
      choicePending: Boolean(answer.choicePending || Object.hasOwn(changes, "choice"))
    });
    save(id);
  }

  async function save(id) {
    failed[id] = false;
    if (busy[id]) {
      updateView();
      return;
    }
    busy[id] = true;
    updateView();
    while (local[id]) {
      const sent = local[id];
      epoch++;
      let result;
      try {
        result = await client.rpc("save_rsvp", {
          p_token: token, p_event_id: id, p_name: name, p_status: sent.status, p_note: sent.note, p_date_votes: sent.date_votes, p_choice: sent.choicePending ? sent.choice : null
        });
      } catch (error) {
        result = { error };
      }
      epoch++;
      if (result.error) {
        failed[id] = true;
        break;
      }
      const row = result.data;
      guestId = row.guest_id;
      store(KEYS.guestId, guestId);
      rows = rows
        .filter((r) => !(r.guest_id === guestId && r.event_id === id))
        .map((r) => (r.guest_id === guestId ? Object.assign({}, r, { name: row.name }) : r))
        .concat(row);
      if (drafts[id] !== undefined && drafts[id].trim() === sent.note) delete drafts[id];
      if (local[id] === sent) delete local[id];
    }
    busy[id] = false;
    byId("live").textContent = failed[id] ? "Not saved" : "Saved";
    updateView();
    load();
  }

  // ---------- Actions ----------

  function needsNameCheck(value) {
    return !rows.some((r) => r.guest_id === guestId) &&
      !Object.keys(local).length && !read(otherGuestKey(value));
  }
  function otherGuestKey(value) {
    return "holiday_rsvp_other_guest:" + value.toLowerCase();
  }
  async function withName(action, onCancel) {
    if (dialog.open || checkingName) return;
    if (!name) {
      openName(action, onCancel);
      return;
    }
    if (needsNameCheck(name)) {
      if (!loaded) {
        checkingName = true;
        await load();
        checkingName = false;
        if (!loaded) return;
      }
      const matches = needsNameCheck(name) ? guestsNamed(name) : [];
      if (matches.length) {
        afterName = action;
        cancelName = onCancel;
        askSamePerson(name, matches);
        return;
      }
    }
    action();
  }
  function openName(action, onCancel) {
    if (dialog.open || checkingName) return;
    afterName = action || null;
    cancelName = onCancel;
    dialog.setAttribute("aria-labelledby", "name-heading");
    nameInput.value = name;
    nameError.hidden = true;
    byId("name-form").hidden = false;
    byId("same-person").hidden = true;
    dialog.showModal();
  }
  function setStatus(ev, status) {
    if (statusOf(ev, myAnswer(ev.id)) === status) removeAnswer(ev);
    else withName(() => change(ev.id, status === "cant" || ev.chosenDate ? { status, date_votes: [] } : { status }));
  }
  function removeAnswer(ev) {
    change(ev.id, { status: null, date_votes: [] }); // The note stays.
  }
  function toggleDate(ev, date) {
    // Decide before the name step, because continuing as a returning guest can change the answer.
    const adding = !dateVotes(ev, myAnswer(ev.id)).includes(date);
    withName(() => {
      const mine = myAnswer(ev.id);
      const others = dateVotes(ev, mine).filter((d) => d !== date);
      const votes = adding ? others.concat(date) : others;
      const status = mine.status === "maybe" ? "maybe" : votes.length ? "in" : null;
      change(ev.id, { status, date_votes: votes });
    });
  }
  function toggleOption(ev, option) {
    const removing = myAnswer(ev.id).choice === option.id;
    withName(() => change(ev.id, { choice: removing ? "" : option.id }));
  }
  function saveNote(id) {
    if (drafts[id] === undefined || locked()) return;
    if (drafts[id].trim() === myAnswer(id).note) {
      delete drafts[id];
      return;
    }
    withName(() => change(id, {}), () => {
      delete drafts[id];
      updateView();
    });
  }

  byId("name-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const value = nameInput.value.trim();
    if (!value || value.length > 30 || /[0-9@]/.test(value)) {
      nameError.textContent = value ? "Letters only, 30 at most." : "Type your first name.";
      nameError.hidden = false;
      nameInput.focus();
      return;
    }
    if (needsNameCheck(value)) {
      if (!loaded) await load();
      if (!dialog.open) return;
      if (!loaded) {
        nameError.textContent = "Can't reach the guest list. Try again.";
        nameError.hidden = false;
        return;
      }
      const matches = needsNameCheck(value) ? guestsNamed(value) : [];
      if (matches.length) {
        askSamePerson(value, matches);
        return;
      }
    }
    finishName(value);
  });

  function finishName(value) {
    const renamed = name && name !== value;
    name = value;
    store(KEYS.name, name);
    const action = afterName;
    afterName = null;
    cancelName = null;
    dialog.close();
    if (action) {
      action();
    } else if (renamed) {
      const row = rows.find((r) => r.guest_id === guestId);
      if (row) change(row.event_id, {}); // The server renames the other rows too.
    }
    updateView();
  }

  function guestsNamed(value) {
    const guests = new Map();
    rows.forEach((r) => {
      const ev = events.find((item) => item.id === r.event_id);
      if (r.name.toLowerCase() !== value.toLowerCase()) return;
      if (!r.status && !r.note && !(ev && (statusOf(ev, r) || pickedOption(ev, r)))) return;
      guests.set(r.guest_id, (guests.get(r.guest_id) || []).concat(r));
    });
    return Array.from(guests.values());
  }

  function askSamePerson(value, matches) {
    byId("name-form").hidden = true;
    byId("same-person").hidden = false;
    byId("same-error").hidden = true;
    dialog.setAttribute("aria-labelledby", "same-heading");
    byId("same-heading").textContent = "Are you the same " + value + "?";
    byId("same-list").replaceChildren(...matches.map((answers) => {
      const box = el("div", "same-guest");
      const list = el("ul");
      events.forEach((ev) => {
        const row = answers.find((r) => r.event_id === ev.id);
        if (!row) return;
        const option = pickedOption(ev, row);
        const labels = [STATUS_LABEL[statusOf(ev, row)], option && option.label].filter(Boolean);
        list.appendChild(el("li", "", ev.title + ": " + (labels.join(", ") || "note only")));
      });
      const yes = button("next", "Yes, that's me", () => continueAs(answers[0], yes));
      box.append(list, yes);
      return box;
    }));
    byId("same-no").onclick = () => {
      store(otherGuestKey(value), "yes");
      finishName(value);
    };
    if (!dialog.open) dialog.showModal();
    byId("same-heading").focus();
  }

  async function continueAs(row, yes) {
    yes.disabled = true;
    let result;
    try {
      result = await client.rpc("claim_guest", { p_token: token, p_guest_id: row.guest_id, p_name: row.name });
    } catch (error) {
      result = { error };
    }
    yes.disabled = false;
    if (!dialog.open || !yes.isConnected) return;
    if (result.error) {
      byId("same-error").textContent = "That didn't work. Check your connection and try again.";
      byId("same-error").hidden = false;
      return;
    }
    guestId = row.guest_id;
    store(KEYS.guestId, guestId);
    finishName(row.name);
  }

  byId("name-cancel").addEventListener("click", () => dialog.close());
  function clearPendingName() {
    afterName = null;
    if (cancelName) cancelName();
    cancelName = null;
  }
  dialog.addEventListener("cancel", clearPendingName);
  dialog.addEventListener("close", () => {
    if (!dialog.open) clearPendingName();
  });

  function banner(text, retry) {
    byId("banner").hidden = !text;
    byId("banner-text").textContent = text;
    byId("banner-retry").hidden = !retry;
  }
  byId("banner-retry").addEventListener("click", load);

  // ---------- Landing page ----------

  function showHome() {
    document.title = "Holiday Hangouts";
    const scene = el("div", "scene");
    scene.appendChild(window.SPRITES.scene());
    const crowd = el("div", "crowd");
    scene.appendChild(crowd);
    const heading = el("h1", "title", "Holiday Hangouts");
    const quest = el("div", "quest");
    const list = el("ol", "levels");
    view.replaceChildren(scene, heading, quest, list);

    updateView = function () {
      const focusKey = document.activeElement && document.activeElement.dataset.key;
      const going = new Map();
      events.filter((ev) => !closed(ev)).forEach((ev) => peopleFor(ev).forEach((p) => {
        if (p.status === "in") going.set(p.name + (p.you ? "*" : ""), p.name);
      }));
      crowd.replaceChildren(...Array.from(going.values()).slice(0, 8).map((n) => window.SPRITES.person(n)));
      renderQuest(quest);
      list.replaceChildren(...events.map(levelRow));
      const target = focusKey && view.querySelector('[data-key="' + focusKey + '"]');
      if (target) target.focus({ preventScroll: true });
    };
  }

  function renderQuest(box) {
    const active = events.filter((ev) => !closed(ev));
    const done = active.filter((ev) => statusOf(ev, myAnswer(ev.id))).length;
    const complete = active.length > 0 && done === active.length;
    const bar = el("div", "quest-bar" + (complete ? " complete" : ""));
    active.forEach((_, i) => bar.appendChild(el("span", i < done ? "on" : "")));
    const label = el("p", "quest-label", complete ? "Quest complete!" : done + "/" + active.length + " answered");
    box.replaceChildren(label, bar);
    if (name) {
      const player = button("player", "", () => openName());
      player.dataset.key = "player";
      player.disabled = locked();
      player.setAttribute("aria-label", "Playing as " + name + ". Change name");
      player.append(window.SPRITES.person(name), el("span", "", name));
      box.appendChild(player);
    } else {
      const enter = button("player", "Enter name", () => openName());
      enter.dataset.key = "player";
      enter.disabled = !client;
      box.appendChild(enter);
    }
  }

  function levelRow(ev) {
    const mine = statusOf(ev, myAnswer(ev.id));
    const going = peopleFor(ev).filter((p) => p.status === "in");

    const li = el("li", "level" + (mine ? " answered" : ""));
    const link = el("a", "level-link");
    link.href = "#" + ev.id;
    link.dataset.key = "link-" + ev.id;
    const tile = el("span", "tile");
    tile.appendChild(window.SPRITES.icon(ev.icon));
    const info = el("span", "level-info");
    info.append(titled(el("span", "level-title"), ev), el("span", "level-when", shortWhen(ev)));
    const go = el("span");
    renderGo(go, ev);
    info.appendChild(go);
    const names = going.slice(0, 3).map((p) => (p.you ? "You" : p.name)).join(", ") + (going.length > 3 ? " +" + (going.length - 3) : "");
    const who = el("span", "level-who");
    going.slice(0, 3).forEach((p) => who.appendChild(window.SPRITES.person(p.name)));
    who.appendChild(el("span", "", going.length ? names : loaded ? "No one yet" : "..."));
    info.append(who, el("span", "level-more", "More details >"));
    link.append(tile, info);
    li.appendChild(link);
    if (closed(ev)) return li;

    let action;
    if (failed[ev.id]) {
      action = button("quick retry", "Not saved. Retry", () => save(ev.id));
    } else if (mine) {
      action = button("quick mine " + mine, STATUS_LABEL[mine], () => removeAnswer(ev));
      action.setAttribute("aria-label", "Your answer for " + ev.title + ": " + STATUS_LABEL[mine] + ". Remove");
    } else if (isVote(ev)) {
      action = el("a", "quick", "Pick day");
      action.href = "#" + ev.id;
      action.setAttribute("aria-label", "Pick a day for " + ev.title);
    } else {
      action = button("quick", "I'm in", () => setStatus(ev, "in"));
      action.setAttribute("aria-label", "I'm in for " + ev.title);
      action.disabled = locked();
    }
    action.dataset.key = "quick-" + ev.id;
    li.appendChild(action);
    return li;
  }

  // ---------- Event page ----------

  function eventDetail(field, heading, value) {
    const items = (Array.isArray(value) ? value : [value]).filter((item) => item && item.trim());
    if (!items.length) return null;
    const section = el("section", "event-detail event-" + field);
    section.appendChild(el("h2", "", heading));
    if (Array.isArray(value)) {
      const list = el("ul");
      list.append(...items.map((item) => el("li", "", item)));
      section.appendChild(list);
    } else {
      section.appendChild(el("p", "", value));
    }
    return section;
  }

  function showEvent(ev) {
    document.title = ev.title + " | Holiday Hangouts";
    const nav = el("nav", "topbar");
    const back = el("a", "back", "< All events");
    back.href = "#";
    nav.append(back, el("span", "", "Level " + (events.indexOf(ev) + 1) + "/" + events.length));

    const head = el("header", "event-head");
    const tile = el("span", "tile big");
    tile.appendChild(window.SPRITES.icon(ev.icon));
    head.append(tile, titled(el("h1"), ev));

    const facts = el("dl", "facts");
    [["When", whenText(ev)], ["Time", ev.timeText], ["Where", ev.place], ["Cost", ev.cost]].forEach(([label, value]) => {
      if (value) facts.append(el("dt", "", label), el("dd", "", value));
    });

    const details = [
      eventDetail("summary", "Summary", ev.summary),
      eventDetail("agenda", "Agenda", ev.agenda),
      eventDetail("menu", "Menu", ev.menu),
      eventDetail("bring", "Bring", ev.bring),
      eventDetail("note", "Host note", ev.note)
    ].filter(Boolean);
    const go = el("p");
    const answers = el("div", "answers");
    const controls = [];
    function choice(className, text, isOn, onClick, group = answers) {
      const node = button("choice " + className, text, onClick);
      controls.push({ node, isOn });
      group.appendChild(node);
    }
    if (isVote(ev)) {
      answers.appendChild(el("p", "hint", "Tap every day you can make it."));
      if (ev.voteCloses && ev.voteCloses.trim()) {
        answers.appendChild(el("p", "hint vote-closes", "Voting closes " + dayText(ev.voteCloses) + (ev.voteClosesTime ? " " + ev.voteClosesTime : "")));
      }
      const days = el("div", "date-choices wide");
      days.style.gridTemplateColumns = "repeat(" + ev.dateOptions.length + ", minmax(0, 1fr))";
      ev.dateOptions.forEach((date) => {
        choice("in", dayText(date).replace(/ (\d+)$/, "\u00a0$1"), () => dateVotes(ev, myAnswer(ev.id)).includes(date), () => toggleDate(ev, date), days);
      });
      answers.appendChild(days);
    } else {
      choice("in wide", "I'm in", () => statusOf(ev, myAnswer(ev.id)) === "in", () => setStatus(ev, "in"));
    }
    choice("maybe", "Maybe", () => statusOf(ev, myAnswer(ev.id)) === "maybe", () => setStatus(ev, "maybe"));
    choice("cant", "Can't", () => statusOf(ev, myAnswer(ev.id)) === "cant", () => setStatus(ev, "cant"));

    const poll = el("section", "poll");
    const pollOptions = [];
    if (!closed(ev) && ev.poll && ev.poll.question.trim() && ev.poll.options.length) {
      poll.appendChild(el("h2", "", ev.poll.question));
      ev.poll.options.forEach((option) => {
        const node = button("choice poll-option", "", () => toggleOption(ev, option));
        const count = el("span", "poll-count");
        const voters = el("ul", "poll-voters");
        node.append(el("span", "poll-label", option.label), count);
        poll.append(node, voters);
        controls.push({ node, isOn: () => myAnswer(ev.id).choice === option.id });
        pollOptions.push({ option, count, voters });
      });
    }

    const result = el("div", "result");
    const party = el("section", "party");

    const noteLabel = el("label", "note-label", "Note (optional)");
    const note = el("input", "note");
    note.id = "note";
    note.type = "text";
    note.maxLength = 200;
    note.placeholder = "Allergies, rides, plus-ones";
    note.enterKeyHint = "done";
    note.autocomplete = "off";
    noteLabel.htmlFor = note.id;
    note.addEventListener("input", () => {
      drafts[ev.id] = note.value;
    });
    note.addEventListener("change", () => saveNote(ev.id));
    note.addEventListener("keydown", (e) => {
      if (e.key === "Enter") note.blur();
    });

    [answers, result, noteLabel, note].forEach((node) => {
      node.hidden = closed(ev);
    });
    view.replaceChildren(nav, head, facts, go, answers, result);
    if (pollOptions.length) view.appendChild(poll);
    view.append(...details, party, noteLabel, note);
    if (!closed(ev) && !isVote(ev) && ((ev.start && ev.end) || ev.date)) {
      view.appendChild(button("calendar", "Add to calendar", () => downloadIcs(ev)));
    }

    updateView = function () {
      controls.forEach(({ node, isOn }) => {
        node.setAttribute("aria-pressed", String(isOn()));
        node.disabled = locked();
      });
      if (pollOptions.length) {
        const picks = otherAnswers(ev);
        if (name) picks.unshift({ ...myAnswer(ev.id), name: "You" });
        pollOptions.forEach(({ option, count, voters }) => {
          const names = picks.filter((answer) => answer.choice === option.id).map((answer) => answer.name);
          count.textContent = names.length + (ev.poll.signup ? " signed up" : names.length === 1 ? " vote" : " votes");
          voters.replaceChildren(...names.map((voter) => el("li", "", voter)));
          voters.hidden = !names.length;
        });
      }
      note.disabled = locked();
      if (document.activeElement !== note) {
        note.value = drafts[ev.id] !== undefined ? drafts[ev.id] : myAnswer(ev.id).note;
      }
      renderGo(go, ev);
      renderResult(result, ev);
      renderParty(party, ev);
    };
  }

  function renderResult(box, ev) {
    box.replaceChildren();
    if (failed[ev.id]) {
      box.append(el("p", "error", "Not saved. Check your connection."), button("next", "Try again", () => save(ev.id)));
    } else if (busy[ev.id]) {
      box.append(el("p", "saving", "Saving..."));
    } else if (statusOf(ev, myAnswer(ev.id))) {
      const next = nextEvent(ev.id);
      const link = el("a", "next", next ? "Next: " + next.title : "Quest complete! See all");
      link.href = next ? "#" + next.id : "#";
      box.append(el("p", "saved", "Saved!"), link);
    }
  }

  function renderParty(box, ev) {
    const people = peopleFor(ev);
    const groups = [["in", "Going"], ["maybe", "Maybe"], ["cant", "Can't make it"], [null, "Just a note"]];
    box.replaceChildren(el("h2", "", "Who's going"));
    if (!people.length) {
      box.appendChild(el("p", "empty", loaded ? "No one yet. Be player one!" : "..."));
      return;
    }
    groups.forEach(([status, label]) => {
      const members = people.filter((p) => p.status === status);
      if (!members.length) return;
      box.appendChild(el("h3", status || "note-only", label + " (" + members.length + ")"));
      const list = el("ul", "members");
      members.forEach((p) => {
        const li = el("li");
        const text = el("div");
        text.appendChild(el("span", "member-name", p.name + (p.you ? " (you)" : "")));
        if (isVote(ev)) {
          ev.dateOptions.filter((d) => p.votes.includes(d)).forEach((d) => text.appendChild(el("span", "day", dayText(d))));
        }
        if (p.note) text.appendChild(el("p", "member-note", p.note));
        li.append(window.SPRITES.person(p.name), text);
        list.appendChild(li);
      });
      box.appendChild(list);
    });
  }

  // ---------- Pages ----------

  let currentId = null;
  function route(first) {
    if (currentId) saveNote(currentId);
    const ev = events.find((item) => item.id === window.location.hash.slice(1));
    currentId = ev ? ev.id : null;
    if (ev) showEvent(ev);
    else showHome();
    updateView();
    if (first !== true) {
      window.scrollTo(0, 0);
      const heading = view.querySelector("h1");
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  // ICS generation
  function escapeIcsText(text) {
    return String(text || "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }

  function foldIcsLine(line) {
    var encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    if (!encoder) {
      return line;
    }
    var out = [];
    var current = "";
    var currentBytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var chBytes = encoder.encode(ch).length;
      if (currentBytes + chBytes > 75) {
        out.push(current);
        current = " " + ch;
        currentBytes = 1 + chBytes;
      } else {
        current += ch;
        currentBytes += chBytes;
      }
    }
    if (current) {
      out.push(current);
    }
    return out.join("\r\n");
  }

  function formatIcsDateTimeLocal(str) {
    return str.replace(/[-:]/g, "") + "00";
  }

  function formatIcsDateOnly(str) {
    return str.replace(/-/g, "");
  }

  function addDaysToDateStr(dateStr, days) {
    var parts = dateStr.split("-");
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + days));
    var y = d.getUTCFullYear();
    var m = String(d.getUTCMonth() + 1).padStart(2, "0");
    var day = String(d.getUTCDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatUtcTimestamp(date) {
    var y = date.getUTCFullYear();
    var m = String(date.getUTCMonth() + 1).padStart(2, "0");
    var d = String(date.getUTCDate()).padStart(2, "0");
    var hh = String(date.getUTCHours()).padStart(2, "0");
    var mm = String(date.getUTCMinutes()).padStart(2, "0");
    var ss = String(date.getUTCSeconds()).padStart(2, "0");
    return y + m + d + "T" + hh + mm + ss + "Z";
  }

  function buildIcsContent(ev) {
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Winter Break Hangouts//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH"
    ];

    var isTimed = Boolean(ev.start && ev.end);
    if (isTimed) {
      lines.push(
        "BEGIN:VTIMEZONE",
        "TZID:America/Boise",
        "BEGIN:DAYLIGHT",
        "TZOFFSETFROM:-0700",
        "TZOFFSETTO:-0600",
        "TZNAME:MDT",
        "DTSTART:19700308T020000",
        "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU",
        "END:DAYLIGHT",
        "BEGIN:STANDARD",
        "TZOFFSETFROM:-0600",
        "TZOFFSETTO:-0700",
        "TZNAME:MST",
        "DTSTART:19701101T020000",
        "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU",
        "END:STANDARD",
        "END:VTIMEZONE"
      );
    }

    lines.push("BEGIN:VEVENT");
    lines.push("UID:" + ev.id + "@winter-break-hangouts");
    lines.push("DTSTAMP:" + formatUtcTimestamp(new Date()));

    if (isTimed) {
      lines.push("DTSTART;TZID=America/Boise:" + formatIcsDateTimeLocal(ev.start));
      lines.push("DTEND;TZID=America/Boise:" + formatIcsDateTimeLocal(ev.end));
    } else if (ev.date) {
      lines.push("DTSTART;VALUE=DATE:" + formatIcsDateOnly(ev.date));
      lines.push("DTEND;VALUE=DATE:" + formatIcsDateOnly(addDaysToDateStr(ev.date, 1)));
    }

    lines.push("SUMMARY:" + escapeIcsText(ev.title));
    if (ev.place) {
      lines.push("LOCATION:" + escapeIcsText(ev.place));
    }
    lines.push("END:VEVENT");
    lines.push("END:VCALENDAR");

    var folded = [];
    for (var i = 0; i < lines.length; i++) {
      folded.push(foldIcsLine(lines[i]));
    }
    return folded.join("\r\n") + "\r\n";
  }

  function downloadIcs(ev) {
    var content = buildIcsContent(ev);
    var blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = ev.id + ".ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  const config = window.SUPABASE_CONFIG || {};
  if (config.url && config.key && window.supabase) {
    client = window.supabase.createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }
  window.addEventListener("hashchange", route);
  route(true);
  if (client) {
    load();
    window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 20000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") load();
      else if (currentId && name) saveNote(currentId);
    });
  } else {
    banner("RSVPs are not set up yet.");
  }
})();
