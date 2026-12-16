// Event list for the holiday RSVP page (all times in America/Boise).
// Fields:
// - id: unique lowercase slug matching ^[a-z0-9-]{1,60}$
// - title: event name
// - start, end: local ISO strings ("YYYY-MM-DDTHH:MM") for fixed timed events
// - date: "YYYY-MM-DD" for fixed date-only events (time TBD)
// - dateOptions: array of "YYYY-MM-DD" strings for date-voting events
// - timeText: optional display text when time is TBD
// - place, cost, bring: optional strings (empty or missing fields are hidden)
window.EVENTS = [
  {
    id: "indian-creek-plaza",
    title: "Indian Creek Plaza hangout",
    start: "2026-12-23T18:00",
    end: "2026-12-23T21:00",
    place: "Caldwell"
  },
  {
    id: "clubhouse-christmas",
    title: "Clubhouse Christmas party",
    dateOptions: ["2026-12-26", "2026-12-28"],
    timeText: "Time TBD",
    place: "Location sent by text"
  },
  {
    id: "new-years-eve",
    title: "New Year's Eve hangout",
    start: "2026-12-31T20:00",
    end: "2027-01-01T00:30",
    place: "Location sent by text"
  },
  {
    id: "dinner-anime-night",
    title: "Hands-on dinner + anime night",
    date: "2027-01-02",
    timeText: "Time TBD",
    place: "Location sent by text"
  },
  {
    id: "bogus-basin",
    title: "Bogus Basin snowboarding",
    dateOptions: ["2027-01-04", "2027-01-06"],
    timeText: "Time TBD",
    place: "Bogus Basin"
  }
];
