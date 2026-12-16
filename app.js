(function () {
  "use strict";

  var STORAGE_KEYS = {
    token: "holiday_rsvp_token",
    name: "holiday_rsvp_name",
    guestId: "holiday_rsvp_guest_id"
  };

  var memoryStorage = Object.create(null);

  function safeGetStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (_) {
      return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : null;
    }
  }

  function safeSetStorage(key, value) {
    memoryStorage[key] = value;
    try {
      window.localStorage.setItem(key, value);
    } catch (_) {
      // Ignore blocked localStorage
    }
  }

  function generateToken() {
    var bytes = new Uint8Array(32);
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    var hex = "";
    for (var j = 0; j < bytes.length; j++) {
      hex += bytes[j].toString(16).padStart(2, "0");
    }
    return hex;
  }

  function getOrCreateToken() {
    var existing = safeGetStorage(STORAGE_KEYS.token);
    if (existing && /^[a-f0-9]{64}$/.test(existing)) {
      return existing;
    }
    var fresh = generateToken();
    safeSetStorage(STORAGE_KEYS.token, fresh);
    return fresh;
  }

  var state = {
    token: getOrCreateToken(),
    name: safeGetStorage(STORAGE_KEYS.name) || "",
    guestId: safeGetStorage(STORAGE_KEYS.guestId) || "",
    events: Array.isArray(window.EVENTS) ? window.EVENTS : [],
    rsvps: [],
    configured: false,
    client: null,
    loading: false,
    loadError: false,
    initialLoadSucceeded: false,
    loadSeq: 0,
    mutationEpoch: 0,
    pendingRename: false,
    pendingTaps: [],
    localAnswers: Object.create(null),
    dirtyNotes: Object.create(null),
    saveQueues: Object.create(null),
    inFlightCount: Object.create(null),
    cardStatus: Object.create(null),
    cardRefs: Object.create(null),
    refreshTimer: null
  };

  var els = {
    editNameBtn: document.getElementById("edit-name-btn"),
    nameDisplay: document.getElementById("name-display"),
    currentNameText: document.getElementById("current-name-text"),
    nameForm: document.getElementById("name-form"),
    nameInput: document.getElementById("name-input"),
    nameError: document.getElementById("name-error"),
    globalBanner: document.getElementById("global-banner"),
    globalBannerText: document.getElementById("global-banner-text"),
    globalRetryBtn: document.getElementById("global-retry-btn"),
    liveStatus: document.getElementById("live-status"),
    eventsList: document.getElementById("events-list")
  };

  function announce(message) {
    if (els.liveStatus) {
      els.liveStatus.textContent = message;
    }
  }

  function validateName(raw) {
    var trimmed = (raw || "").trim();
    if (!trimmed) {
      return { ok: false, error: "Enter your first name." };
    }
    if (trimmed.length > 30) {
      return { ok: false, error: "Use 30 characters or fewer." };
    }
    if (/\d/.test(trimmed) || trimmed.indexOf("@") !== -1) {
      return { ok: false, error: "Use a first name only (no numbers or @)." };
    }
    return { ok: true, value: trimmed };
  }

  function renderNameSection(editing) {
    var hasName = Boolean(state.name);
    var showForm = !hasName || Boolean(editing);

    els.nameDisplay.hidden = !hasName || showForm;
    els.editNameBtn.hidden = !hasName || showForm;
    els.nameForm.hidden = !showForm;

    if (hasName) {
      els.currentNameText.textContent = state.name;
    }
    if (showForm) {
      els.nameInput.value = state.name;
    }
  }

  function setGlobalBanner(text, options) {
    var opts = options || {};
    if (!text) {
      els.globalBanner.hidden = true;
      els.globalBanner.classList.remove("is-error");
      els.globalRetryBtn.hidden = true;
      return;
    }
    els.globalBannerText.textContent = text;
    els.globalBanner.classList.toggle("is-error", Boolean(opts.isError));
    els.globalRetryBtn.hidden = !opts.showRetry;
    els.globalBanner.hidden = false;
  }

  function formatDateLabel(dateStr) {
    var parts = dateStr.split("-");
    var year = Number(parts[0]);
    var month = Number(parts[1]) - 1;
    var day = Number(parts[2]);
    var d = new Date(Date.UTC(year, month, day, 12, 0, 0));
    return d.toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC"
    });
  }

  function formatTimeLabel(dateTimeStr) {
    var timePart = dateTimeStr.split("T")[1] || "00:00";
    var hm = timePart.split(":");
    var hour = Number(hm[0]);
    var minute = Number(hm[1]);
    var period = hour >= 12 ? "PM" : "AM";
    var h12 = hour % 12 || 12;
    return h12 + ":" + String(minute).padStart(2, "0") + " " + period;
  }

  function formatWhen(ev) {
    if (ev.start && ev.end) {
      var startDate = ev.start.split("T")[0];
      var endDate = ev.end.split("T")[0];
      var startLabel = formatDateLabel(startDate) + ", " + formatTimeLabel(ev.start);
      if (startDate === endDate) {
        return startLabel + " to " + formatTimeLabel(ev.end);
      }
      return startLabel + " to " + formatDateLabel(endDate) + ", " + formatTimeLabel(ev.end);
    }
    if (ev.date) {
      return formatDateLabel(ev.date) + (ev.timeText ? " (" + ev.timeText + ")" : "");
    }
    if (Array.isArray(ev.dateOptions) && ev.dateOptions.length > 0) {
      return "Pick dates below" + (ev.timeText ? " (" + ev.timeText + ")" : "");
    }
    return ev.timeText || "";
  }

  function ensureLocalAnswer(eventId) {
    if (!state.localAnswers[eventId]) {
      state.localAnswers[eventId] = {
        status: null,
        note: "",
        date_votes: []
      };
    }
    return state.localAnswers[eventId];
  }

  function syncLocalAnswersFromServer() {
    if (!state.guestId) {
      return;
    }
    for (var i = 0; i < state.events.length; i++) {
      var ev = state.events[i];
      var pending = (state.inFlightCount[ev.id] || 0) > 0;
      var hasError = Boolean(state.cardStatus[ev.id] && state.cardStatus[ev.id].type === "error");
      if (pending || hasError) {
        continue;
      }
      var mine = null;
      for (var j = 0; j < state.rsvps.length; j++) {
        var row = state.rsvps[j];
        if (row.event_id === ev.id && row.guest_id === state.guestId) {
          mine = row;
          break;
        }
      }
      var current = ensureLocalAnswer(ev.id);
      if (mine) {
        current.status = mine.status || null;
        current.date_votes = Array.isArray(mine.date_votes) ? mine.date_votes.slice() : [];
        if (!state.dirtyNotes[ev.id]) {
          current.note = mine.note || "";
        }
      }
    }
  }

  function buildCard(ev) {
    var card = document.createElement("article");
    card.className = "event-card";
    card.dataset.eventId = ev.id;

    var header = document.createElement("div");
    header.className = "event-header";

    var title = document.createElement("h2");
    title.className = "event-title";
    title.textContent = ev.title;
    header.appendChild(title);

    var hasFixedDate = Boolean((ev.start && ev.end) || ev.date);
    if (hasFixedDate) {
      var icsBtn = document.createElement("button");
      icsBtn.type = "button";
      icsBtn.className = "ics-btn";
      icsBtn.textContent = "Add to calendar";
      icsBtn.addEventListener("click", function () {
        downloadIcs(ev);
      });
      header.appendChild(icsBtn);
    }

    card.appendChild(header);

    var metaList = document.createElement("ul");
    metaList.className = "event-meta";

    var whenText = formatWhen(ev);
    if (whenText) {
      metaList.appendChild(createMetaItem("When", whenText));
    }
    if (ev.place) {
      metaList.appendChild(createMetaItem("Where", ev.place));
    }
    if (ev.cost) {
      metaList.appendChild(createMetaItem("Cost", ev.cost));
    }
    if (ev.bring) {
      metaList.appendChild(createMetaItem("Bring", ev.bring));
    }
    card.appendChild(metaList);

    var voteButtons = Object.create(null);
    if (Array.isArray(ev.dateOptions) && ev.dateOptions.length > 0) {
      var voteSection = document.createElement("div");
      voteSection.className = "vote-section";

      var voteLabel = document.createElement("p");
      voteLabel.className = "section-label";
      voteLabel.textContent = "Vote on dates (tap all that work)";
      voteSection.appendChild(voteLabel);

      var voteRow = document.createElement("div");
      voteRow.className = "vote-buttons";

      for (var i = 0; i < ev.dateOptions.length; i++) {
        (function (dateStr) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "vote-btn";
          btn.setAttribute("aria-pressed", "false");

          var labelSpan = document.createElement("span");
          labelSpan.textContent = formatDateLabel(dateStr);

          var countSpan = document.createElement("span");
          countSpan.className = "vote-count";
          countSpan.textContent = "0";

          btn.appendChild(labelSpan);
          btn.appendChild(countSpan);

          btn.addEventListener("click", function () {
            handleVoteTap(ev.id, dateStr);
          });

          voteRow.appendChild(btn);
          voteButtons[dateStr] = { button: btn, count: countSpan };
        })(ev.dateOptions[i]);
      }

      voteSection.appendChild(voteRow);
      card.appendChild(voteSection);
    }

    var statusRow = document.createElement("div");
    statusRow.className = "status-buttons";

    var statusButtons = Object.create(null);
    var statuses = [
      { key: "in", label: "In" },
      { key: "maybe", label: "Maybe" },
      { key: "cant", label: "Can't" }
    ];

    for (var s = 0; s < statuses.length; s++) {
      (function (item) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "status-btn";
        btn.dataset.status = item.key;
        btn.setAttribute("aria-pressed", "false");
        btn.textContent = item.label;
        btn.addEventListener("click", function () {
          handleStatusTap(ev.id, item.key);
        });
        statusRow.appendChild(btn);
        statusButtons[item.key] = btn;
      })(statuses[s]);
    }
    card.appendChild(statusRow);

    var noteRow = document.createElement("div");
    noteRow.className = "note-row";

    var noteLabel = document.createElement("label");
    noteLabel.className = "sr-only";
    noteLabel.setAttribute("for", "note-" + ev.id);
    noteLabel.textContent = "Note for " + ev.title;

    var noteInput = document.createElement("input");
    noteInput.type = "text";
    noteInput.id = "note-" + ev.id;
    noteInput.className = "note-input";
    noteInput.maxLength = 200;
    noteInput.placeholder = "Note: allergies, rides, plus-ones";
    noteInput.addEventListener("input", function () {
      state.dirtyNotes[ev.id] = true;
      ensureLocalAnswer(ev.id).note = noteInput.value;
    });

    var saveNoteBtn = document.createElement("button");
    saveNoteBtn.type = "button";
    saveNoteBtn.className = "secondary-btn save-note-btn";
    saveNoteBtn.textContent = "Save note";
    saveNoteBtn.addEventListener("click", function () {
      handleNoteSave(ev.id);
    });

    noteRow.appendChild(noteLabel);
    noteRow.appendChild(noteInput);
    noteRow.appendChild(saveNoteBtn);
    card.appendChild(noteRow);

    var feedback = document.createElement("div");
    feedback.className = "card-feedback";
    feedback.hidden = true;
    card.appendChild(feedback);

    var guestList = document.createElement("div");
    guestList.className = "guest-list";
    card.appendChild(guestList);

    state.cardRefs[ev.id] = {
      card: card,
      voteButtons: voteButtons,
      statusButtons: statusButtons,
      noteInput: noteInput,
      saveNoteBtn: saveNoteBtn,
      feedback: feedback,
      guestList: guestList
    };

    return card;
  }

  function createMetaItem(label, value) {
    var li = document.createElement("li");
    var strong = document.createElement("strong");
    strong.textContent = label + ": ";
    li.appendChild(strong);
    li.appendChild(document.createTextNode(value));
    return li;
  }

  function renderAllCards() {
    if (els.eventsList.children.length === 0) {
      for (var i = 0; i < state.events.length; i++) {
        els.eventsList.appendChild(buildCard(state.events[i]));
      }
    }
    for (var j = 0; j < state.events.length; j++) {
      updateCardUI(state.events[j]);
    }
  }

  function updateCardUI(ev) {
    var refs = state.cardRefs[ev.id];
    if (!refs) {
      return;
    }

    var mine = ensureLocalAnswer(ev.id);
    var lockControls = Boolean(state.configured && state.guestId && !state.initialLoadSucceeded);

    // Status buttons
    var statusKeys = ["in", "maybe", "cant"];
    for (var s = 0; s < statusKeys.length; s++) {
      var key = statusKeys[s];
      refs.statusButtons[key].disabled = lockControls;
      refs.statusButtons[key].setAttribute("aria-pressed", mine.status === key ? "true" : "false");
    }

    // Date vote buttons + counts
    var eventRows = [];
    for (var r = 0; r < state.rsvps.length; r++) {
      if (state.rsvps[r].event_id === ev.id) {
        eventRows.push(state.rsvps[r]);
      }
    }

    if (Array.isArray(ev.dateOptions)) {
      for (var d = 0; d < ev.dateOptions.length; d++) {
        var dateStr = ev.dateOptions[d];
        var vRef = refs.voteButtons[dateStr];
        if (!vRef) {
          continue;
        }
        vRef.button.disabled = lockControls;
        var pressed = mine.date_votes.indexOf(dateStr) !== -1;
        vRef.button.setAttribute("aria-pressed", pressed ? "true" : "false");

        var count = 0;
        for (var k = 0; k < eventRows.length; k++) {
          var row = eventRows[k];
          if (state.guestId && row.guest_id === state.guestId) {
            continue;
          }
          if (Array.isArray(row.date_votes) && row.date_votes.indexOf(dateStr) !== -1) {
            count++;
          }
        }
        if (pressed) {
          count++;
        }
        vRef.count.textContent = String(count);
      }
    }

    // Note input (never overwrite if focused or dirty)
    refs.noteInput.disabled = lockControls;
    refs.saveNoteBtn.disabled = lockControls;
    if (document.activeElement !== refs.noteInput && !state.dirtyNotes[ev.id]) {
      if (refs.noteInput.value !== mine.note) {
        refs.noteInput.value = mine.note;
      }
    }

    // Card feedback
    var statusObj = state.cardStatus[ev.id];
    refs.feedback.textContent = "";
    refs.feedback.className = "card-feedback";
    if (!statusObj || !statusObj.text) {
      refs.feedback.hidden = true;
    } else {
      refs.feedback.hidden = false;
      if (statusObj.type === "error") {
        refs.feedback.classList.add("is-error");
      } else if (statusObj.type === "saved") {
        refs.feedback.classList.add("is-saved");
      }
      var msgSpan = document.createElement("span");
      msgSpan.textContent = statusObj.text;
      refs.feedback.appendChild(msgSpan);

      if (statusObj.type === "error") {
        var retryBtn = document.createElement("button");
        retryBtn.type = "button";
        retryBtn.className = "secondary-btn";
        retryBtn.textContent = "Try again";
        retryBtn.addEventListener("click", function () {
          queueSave(ev.id);
        });
        refs.feedback.appendChild(retryBtn);
      }
    }

    // Guest list grouped by In, Maybe, Can't
    renderGuestList(refs.guestList, eventRows);
  }

  function renderGuestList(container, eventRows) {
    container.textContent = "";

    var groups = {
      in: [],
      maybe: [],
      cant: [],
      justNote: []
    };

    for (var i = 0; i < eventRows.length; i++) {
      var row = eventRows[i];
      if (row.status === "in" || row.status === "maybe" || row.status === "cant") {
        groups[row.status].push(row);
      } else if (row.note && row.note.trim()) {
        groups.justNote.push(row);
      }
    }

    var total = groups.in.length + groups.maybe.length + groups.cant.length + groups.justNote.length;
    if (total === 0) {
      var empty = document.createElement("p");
      empty.className = "guest-empty";
      empty.textContent = "No answers yet.";
      container.appendChild(empty);
      return;
    }

    var order = [
      { key: "in", label: "In" },
      { key: "maybe", label: "Maybe" },
      { key: "cant", label: "Can't" },
      { key: "justNote", label: "Just a note" }
    ];

    for (var g = 0; g < order.length; g++) {
      var items = groups[order[g].key];
      if (items.length === 0) {
        continue;
      }

      var groupDiv = document.createElement("div");
      groupDiv.className = "guest-group";

      var heading = document.createElement("h3");
      heading.className = "guest-group-title";
      heading.textContent = order[g].label + " (" + items.length + ")";
      groupDiv.appendChild(heading);

      var ul = document.createElement("ul");
      ul.className = "guest-items";

      for (var j = 0; j < items.length; j++) {
        var entry = items[j];
        var li = document.createElement("li");
        li.className = "guest-item";

        var nameSpan = document.createElement("span");
        nameSpan.className = "guest-name";
        nameSpan.textContent = entry.name;
        li.appendChild(nameSpan);

        if (state.guestId && entry.guest_id === state.guestId) {
          var youTag = document.createElement("span");
          youTag.className = "you-tag";
          youTag.textContent = "you";
          li.appendChild(youTag);
        }

        if (entry.note) {
          var noteSpan = document.createElement("span");
          noteSpan.className = "guest-note";
          noteSpan.textContent = entry.note;
          li.appendChild(noteSpan);
        }

        ul.appendChild(li);
      }

      groupDiv.appendChild(ul);
      container.appendChild(groupDiv);
    }
  }

  function requireNameOrQueue(eventId) {
    if (state.name) {
      return true;
    }
    if (state.pendingTaps.indexOf(eventId) === -1) {
      state.pendingTaps.push(eventId);
    }
    renderNameSection(true);
    els.nameError.textContent = "Enter your first name first, then we will save your answer.";
    els.nameError.hidden = false;
    els.nameInput.focus();
    return false;
  }

  function handleStatusTap(eventId, statusKey) {
    var mine = ensureLocalAnswer(eventId);
    mine.status = mine.status === statusKey ? null : statusKey;
    var ev = findEvent(eventId);
    if (ev) {
      updateCardUI(ev);
    }
    if (!requireNameOrQueue(eventId)) {
      return;
    }
    queueSave(eventId);
  }

  function handleVoteTap(eventId, dateStr) {
    var mine = ensureLocalAnswer(eventId);
    var idx = mine.date_votes.indexOf(dateStr);
    if (idx === -1) {
      if (mine.date_votes.length < 5) {
        mine.date_votes.push(dateStr);
      }
    } else {
      mine.date_votes.splice(idx, 1);
    }
    var ev = findEvent(eventId);
    if (ev) {
      updateCardUI(ev);
    }
    if (!requireNameOrQueue(eventId)) {
      return;
    }
    queueSave(eventId);
  }

  function handleNoteSave(eventId) {
    var refs = state.cardRefs[eventId];
    if (refs) {
      ensureLocalAnswer(eventId).note = refs.noteInput.value.slice(0, 200);
    }
    if (!requireNameOrQueue(eventId)) {
      return;
    }
    queueSave(eventId);
  }

  function findEvent(eventId) {
    for (var i = 0; i < state.events.length; i++) {
      if (state.events[i].id === eventId) {
        return state.events[i];
      }
    }
    return null;
  }

  function queueSave(eventId) {
    if (!state.configured || !state.client) {
      state.cardStatus[eventId] = {
        type: "error",
        text: "RSVPs are not set up yet."
      };
      var evUnconfigured = findEvent(eventId);
      if (evUnconfigured) {
        updateCardUI(evUnconfigured);
      }
      return;
    }

    state.inFlightCount[eventId] = (state.inFlightCount[eventId] || 0) + 1;
    state.cardStatus[eventId] = { type: "saving", text: "Saving..." };
    announce("Saving...");
    var ev = findEvent(eventId);
    if (ev) {
      updateCardUI(ev);
    }

    var prev = state.saveQueues[eventId] || Promise.resolve();
    var next = prev
      .catch(function () {
        // Keep queue alive after previous failure
      })
      .then(function () {
        return performSave(eventId);
      });

    state.saveQueues[eventId] = next;
  }

  function performSave(eventId) {
    state.mutationEpoch++;
    var mine = ensureLocalAnswer(eventId);
    var payload = {
      p_token: state.token,
      p_event_id: eventId,
      p_name: state.name,
      p_status: mine.status,
      p_note: (mine.note || "").slice(0, 200),
      p_date_votes: mine.date_votes.slice(0, 5)
    };

    return state.client
      .rpc("save_rsvp", payload)
      .then(function (res) {
        if (res.error) {
          throw res.error;
        }
        var savedRow = Array.isArray(res.data) ? res.data[0] : res.data;
        if (savedRow && savedRow.guest_id) {
          state.guestId = savedRow.guest_id;
          safeSetStorage(STORAGE_KEYS.guestId, state.guestId);
        }
        if ((ensureLocalAnswer(eventId).note || "").slice(0, 200) === payload.p_note) {
          state.dirtyNotes[eventId] = false;
        }
        state.inFlightCount[eventId] = Math.max(0, (state.inFlightCount[eventId] || 1) - 1);
        state.mutationEpoch++;
        state.pendingRename = false;
        state.cardStatus[eventId] = { type: "saved", text: "Saved" };
        announce("Saved");
        var ev = findEvent(eventId);
        if (ev) {
          updateCardUI(ev);
        }
        return loadRsvps({ silent: true });
      })
      .catch(function () {
        state.inFlightCount[eventId] = Math.max(0, (state.inFlightCount[eventId] || 1) - 1);
        state.cardStatus[eventId] = {
          type: "error",
          text: "Could not save. Check your connection and try again."
        };
        announce("Could not save.");
        var ev = findEvent(eventId);
        if (ev) {
          updateCardUI(ev);
        }
      });
  }

  function loadRsvps(options) {
    var opts = options || {};
    if (!state.configured || !state.client) {
      return Promise.resolve();
    }

    var seq = ++state.loadSeq;
    var startEpoch = state.mutationEpoch;

    if (!opts.silent) {
      state.loading = true;
      setGlobalBanner("Loading RSVPs...");
    }

    return state.client
      .from("rsvps")
      .select("guest_id, event_id, name, status, note, date_votes, updated_at")
      .then(function (res) {
        if (res.error) {
          throw res.error;
        }
        if (seq !== state.loadSeq || startEpoch !== state.mutationEpoch) {
          state.loading = false;
          if (!opts.silent) {
            setGlobalBanner("");
          }
          return;
        }
        state.loading = false;
        state.loadError = false;
        state.initialLoadSucceeded = true;
        state.rsvps = Array.isArray(res.data) ? res.data : [];
        setGlobalBanner("");
        syncLocalAnswersFromServer();
        renderAllCards();
        if (state.pendingRename) {
          var renameEventId = findExistingGuestEventId();
          if (renameEventId && (state.inFlightCount[renameEventId] || 0) === 0) {
            queueSave(renameEventId);
          }
        }
      })
      .catch(function () {
        if (seq !== state.loadSeq) {
          return;
        }
        state.loading = false;
        state.loadError = true;
        setGlobalBanner("Could not load RSVPs.", { isError: true, showRetry: true });
      });
  }

  function findExistingGuestEventId() {
    if (!state.guestId) {
      return null;
    }
    for (var i = 0; i < state.rsvps.length; i++) {
      if (state.rsvps[i].guest_id === state.guestId) {
        return state.rsvps[i].event_id;
      }
    }
    return null;
  }

  function setupNameHandlers() {
    els.editNameBtn.addEventListener("click", function () {
      els.nameError.hidden = true;
      renderNameSection(true);
      els.nameInput.focus();
    });

    els.nameForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var check = validateName(els.nameInput.value);
      if (!check.ok) {
        els.nameError.textContent = check.error;
        els.nameError.hidden = false;
        els.nameInput.focus();
        return;
      }

      var previousName = state.name;
      state.name = check.value;
      safeSetStorage(STORAGE_KEYS.name, state.name);
      els.nameError.hidden = true;
      renderNameSection(false);

      if (state.pendingTaps.length > 0) {
        var targets = state.pendingTaps.slice();
        state.pendingTaps = [];
        for (var i = 0; i < targets.length; i++) {
          queueSave(targets[i]);
        }
        return;
      }

      if (previousName && previousName !== state.name) {
        var existingEventId = findExistingGuestEventId();
        if (existingEventId) {
          queueSave(existingEventId);
        } else if (state.guestId) {
          state.pendingRename = true;
        }
      }
    });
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

  function init() {
    renderNameSection(false);
    setupNameHandlers();
    renderAllCards();

    els.globalRetryBtn.addEventListener("click", function () {
      loadRsvps();
    });

    var cfg = window.SUPABASE_CONFIG;
    var hasConfig = Boolean(cfg && typeof cfg.url === "string" && cfg.url.trim() && typeof cfg.key === "string" && cfg.key.trim());

    if (!hasConfig || !window.supabase || typeof window.supabase.createClient !== "function") {
      state.configured = false;
      setGlobalBanner("RSVPs are not set up yet.");
      return;
    }

    state.configured = true;
    renderAllCards();
    state.client = window.supabase.createClient(cfg.url.trim(), cfg.key.trim(), {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });

    loadRsvps();

    state.refreshTimer = window.setInterval(function () {
      if (document.visibilityState === "visible") {
        loadRsvps({ silent: true });
      }
    }, 20000);

    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") {
        loadRsvps({ silent: true });
      }
    });
  }

  init();
})();
