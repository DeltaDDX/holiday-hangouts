// Event list for the holiday RSVP page (all times in America/Boise).
// Fields:
// - id: unique lowercase slug matching ^[a-z0-9-]{1,60}$
// - title: event name
// - icon: tree, gift, firework, ramen, mountain, cigar or star (pixel art in sprites.js)
// - badge: optional short label shown next to the title, such as "21+"
// - start, end: local ISO strings ("YYYY-MM-DDTHH:MM") for fixed timed events
// - date: "YYYY-MM-DD" for fixed date-only events (time TBD)
// - dateOptions: array of "YYYY-MM-DD" strings for date-voting events
// - timeText: optional time shown when there is no start and end, such as "TBD"
// - place, cost, bring: optional strings (empty or missing fields are hidden)
//
// Go / no-go (leave blank to hide):
// - minGuests: how many guests you need, not counting the host
// - decideBy: "YYYY-MM-DD", the last day to reach minGuests
// - host: the host's first name as typed on the page, so their own "in" is not counted
// - status: "on", "changed" or "cancelled". This overrides the count.
// - message: optional one-line note shown with status
window.EVENTS = [
  {
    id: "birthday-cigars",
    icon: "cigar",
    title: "21st birthday cigars at V Cut",
    badge: "21+",
    start: "2026-12-21T19:00",
    end: "2026-12-21T21:00",
    place: "V Cut, Nampa",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "indian-creek-plaza",
    icon: "tree",
    title: "Indian Creek Plaza hangout",
    start: "2026-12-23T18:00",
    end: "2026-12-23T21:00",
    place: "Caldwell",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "clubhouse-christmas",
    icon: "gift",
    title: "Clubhouse Christmas party",
    dateOptions: ["2026-12-26", "2026-12-28"],
    timeText: "TBD",
    place: "Location sent by text",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "new-years-eve",
    icon: "firework",
    title: "New Year's Eve hangout",
    start: "2026-12-31T20:00",
    end: "2027-01-01T00:30",
    place: "Location sent by text",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "dinner-anime-night",
    icon: "ramen",
    title: "Hands-on dinner + anime night",
    date: "2027-01-02",
    timeText: "TBD",
    place: "Location sent by text",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  // Dropped for now. Remove the "//" marks to bring it back.
  // {
  //   id: "bogus-basin",
  //   icon: "mountain",
  //   title: "Bogus Basin snowboarding",
  //   dateOptions: ["2027-01-04", "2027-01-06"],
  //   timeText: "TBD",
  //   place: "Bogus Basin",
  //   host: "",
  //   minGuests: 0,
  //   decideBy: "",
  //   status: "",
  //   message: ""
  // }
];
