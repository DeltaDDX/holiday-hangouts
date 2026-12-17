// Event list for the holiday RSVP page (all times in America/Boise).
// Fields:
// - id: unique lowercase slug matching ^[a-z0-9-]{1,60}$
// - title: event name
// - icon: tree, gift, firework, ramen, mountain, cigar, game, spring, film or star (pixel art in sprites.js)
// - badge: optional short label shown next to the title, such as "21+"
// - start, end: local ISO strings ("YYYY-MM-DDTHH:MM") for fixed timed events
// - date: "YYYY-MM-DD" for fixed date-only events (time TBD)
// - dateOptions: array of "YYYY-MM-DD" strings for date-voting events
// - voteCloses: optional "YYYY-MM-DD" shown on date-voting events
// - timeText: optional time shown when there is no start and end, such as "TBD"
// - place, cost, summary, note: optional strings (empty or missing fields are hidden)
// - agenda: optional array of strings
// - bring: optional string or array of strings
// - poll: optional { question, options: [{ id, label }] }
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
    summary: "A 21st birthday cigar night at V Cut.",
    agenda: ["7:00 PM: Meet at V Cut", "9:00 PM: Wrap up"],
    bring: "Valid 21+ ID",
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
    summary: "An evening at the plaza in Caldwell.",
    agenda: ["6:00 PM: Meet up", "9:00 PM: Wrap up"],
    bring: "Warm layers",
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
    dateOptions: ["2026-12-28", "2026-12-29", "2026-12-30"],
    voteCloses: "2026-12-20",
    timeText: "Evening, time TBD, ends by 10:00 PM",
    place: "Location sent by text",
    summary: "A Christmas party on the day most people can make.",
    agenda: ["Evening start, time TBD", "Ends by 10:00 PM"],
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
    badge: "Tentative",
    date: "2027-01-02",
    timeText: "TBD",
    place: "Location sent by text",
    summary: "Make dinner together, then start a new anime.",
    agenda: ["Cook together", "Eat", "Start the winning anime"],
    poll: {
      question: "Which anime do we start?",
      options: [
        { id: "oshi-no-ko", label: "Oshi No Ko" },
        { id: "tokyo-ghoul", label: "Tokyo Ghoul" },
        { id: "fate-strange-fake", label: "Fate/strange Fake" }
      ]
    },
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "game-tourney",
    icon: "game",
    title: "Ultimate Chicken Horse + Smash Bros tourney",
    badge: "Tentative",
    start: "2027-01-04T18:00",
    end: "2027-01-04T22:00",
    place: "Location sent by text",
    summary: "A tournament night: Ultimate Chicken Horse and Smash Bros.",
    agenda: ["6:00 PM: Start", "10:00 PM: Wrap up"],
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "kirkham-hot-springs",
    icon: "spring",
    title: "Kirkham Hot Springs day trip",
    badge: "Tentative",
    date: "2027-01-06",
    timeText: "Leaving about 9:00 AM",
    place: "Near Lowman",
    summary: "A day trip to the hot springs near Lowman.",
    agenda: ["About 9:00 AM: Leave"],
    note: "Depends on weather, roads and winter access. Bring a swimsuit, towel, water and warm layers.",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  },
  {
    id: "movie-marathon",
    icon: "film",
    title: "Movie marathon",
    badge: "Tentative",
    start: "2027-01-09T10:00",
    end: "2027-01-09T22:00",
    place: "Location sent by text",
    summary: "An all-day marathon of the winning series.",
    agenda: ["10:00 AM: Start", "10:00 PM: Wrap up"],
    poll: {
      question: "Which series do we watch?",
      options: [
        { id: "lord-of-the-rings", label: "Lord of the Rings" },
        { id: "star-wars", label: "Star Wars" }
      ]
    },
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "",
    message: ""
  }
  // Dropped for now. Remove the "//" marks to bring it back.
  // {
  //   id: "new-years-eve",
  //   icon: "firework",
  //   title: "New Year's Eve hangout",
  //   start: "2026-12-31T20:00",
  //   end: "2027-01-01T00:30",
  //   place: "Location sent by text",
  //   host: "",
  //   minGuests: 0,
  //   decideBy: "",
  //   status: "",
  //   message: ""
  // },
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
