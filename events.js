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
// - voteClosesTime: optional words after that date, such as "evening"
// - chosenDate: after a date vote, the winning "YYYY-MM-DD" (with start and end on that day).
//   An "in" from someone who voted only for other days then stops counting until they answer again.
// - timeText: optional time shown when there is no start and end, such as "TBD"
// - place, cost, summary, note: optional strings (empty or missing fields are hidden)
// - agenda, menu: optional arrays of strings
// - bring: optional string or array of strings
// - poll: optional { question, options: [{ id, label }], signup }. With signup: true, counts say "signed up", not "votes".
//
// Go / no-go (leave blank to hide):
// - minGuests: how many guests you need, not counting the host
// - decideBy: "YYYY-MM-DD", the last day to reach minGuests
// - host: the host's first name as typed on the page, so their own "in" is not counted
// - status: "on", "changed", "cancelled" or "done" (the event is over). This overrides the count.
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
    summary: "Birthday cigars at V Cut in Nampa, then maybe out for drinks. Not a late night.",
    agenda: ["7:00 PM: Start at V Cut", "Around 8:30 or 9:00 PM: Possibly head out for drinks"],
    bring: "Valid 21+ ID",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "done",
    message: ""
  },
  {
    id: "indian-creek-plaza",
    icon: "tree",
    title: "Indian Creek Plaza hangout",
    start: "2026-12-23T18:00",
    end: "2026-12-23T21:00",
    place: "Caldwell",
    summary: "Ice skating, hot chocolate, pizza and holiday lights in downtown Caldwell.",
    agenda: ["Ice skating", "Hot chocolate bar", "Pizza", "Walk through the lights", "Flying M Coffee", "Visit the stores"],
    bring: "Warm layers",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "done",
    message: ""
  },
  {
    id: "clubhouse-christmas",
    icon: "gift",
    title: "Clubhouse Christmas party",
    start: "2026-12-28T18:00",
    end: "2026-12-28T22:00",
    chosenDate: "2026-12-28",
    place: "Asher Apartments clubhouse, 17051 N Blackmore Ln, Nampa",
    summary: "Games, a white elephant exchange, an ugly sweater vote and the hot tub. Park anywhere up front without a roof or number.",
    agenda: [
      "6:00 PM: Snacks, cocoa and icebreaker bingo",
      "7:00 PM: Team games",
      "7:40 PM: Group photo and ugly sweater vote",
      "7:50 PM: White elephant",
      "8:30 PM: Hang out, hot tub, Jackbox, pool table",
      "10:00 PM: Wrap up"
    ],
    poll: {
      question: "Sign up to bring drinks or snacks",
      signup: true,
      options: [
        { id: "drinks", label: "Drinks" },
        { id: "snacks", label: "Snacks" }
      ]
    },
    bring: [
      "A wrapped white elephant gift with no name on it. Something funny, weird or good from home is perfect, $15 max if you buy one",
      "The snack or drink you signed up for",
      "An ugly sweater (optional). There's a prize!",
      "A swimsuit if you want to use the hot tub (optional)"
    ],
    note: "No gift? Come anyway, there will be extras. Feel free to invite others, just send a text first. We have to be out by 10:00 PM, so please come on time.",
    host: "",
    minGuests: 0,
    decideBy: "",
    status: "done",
    message: ""
  },
  {
    id: "dinner-anime-night",
    icon: "ramen",
    title: "Hands-on dinner + anime night",
    date: "2027-01-02",
    timeText: "7:00 PM",
    place: "Location sent by text",
    summary: "Make dinner together, then start Oshi No Ko, the winner of the anime vote.",
    agenda: ["7:00 PM: Cook together", "Eat", "Start Oshi No Ko"],
    menu: [
      "Japanese chicken curry over rice, with green onions, shredded cheese and corn",
      "Star onigiri: tuna mayo, salmon or furikake",
      "Star sugar cookies to frost",
      "Sparkling Ice"
    ],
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
  //   id: "game-tourney",
  //   icon: "game",
  //   title: "Ultimate Chicken Horse + Smash Bros tourney",
  //   badge: "Tentative",
  //   start: "2027-01-04T18:00",
  //   end: "2027-01-04T22:00",
  //   place: "Location sent by text",
  //   summary: "A tournament night: Ultimate Chicken Horse and Smash Bros.",
  //   agenda: ["6:00 PM: Start", "10:00 PM: Wrap up"],
  //   host: "",
  //   minGuests: 0,
  //   decideBy: "",
  //   status: "",
  //   message: ""
  // },
  // {
  //   id: "kirkham-hot-springs",
  //   icon: "spring",
  //   title: "Kirkham Hot Springs day trip",
  //   badge: "Tentative",
  //   date: "2027-01-06",
  //   timeText: "Leaving about 9:00 AM",
  //   place: "Near Lowman",
  //   summary: "A day trip to the hot springs near Lowman.",
  //   agenda: ["About 9:00 AM: Leave"],
  //   note: "Depends on weather, roads and winter access. Bring a swimsuit, towel, water and warm layers.",
  //   host: "",
  //   minGuests: 0,
  //   decideBy: "",
  //   status: "",
  //   message: ""
  // },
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
