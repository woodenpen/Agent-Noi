/** Synthetic notices with reserved URLs. Arrival order, earlier votes and relevance grades are fixed. */
import type { ReadingLetter } from "../packages/core/src/brief-ranking.ts";

const records = [
  ["desk", "hours", "Desk opening hours", "The information desk opens at nine."],
  ["roundup", "release-calendar", "Release calendar", "The next software release is on Tuesday."],
  ["service", "bus-map", "Bus route map", "The weekend route uses the east stop."],
  ["community", "membership", "Membership renewal", "Members can renew at the counter."],
  [
    "service",
    "shuttle",
    "Weekend shuttle route",
    "The weekend shuttle route starts at the station.",
  ],
  ["desk", "library-sunday", "Library Sunday hours", "The library opens at ten on Sunday."],
  [
    "service",
    "csv-export",
    "CSV export available",
    "The software release adds CSV export for the order list.",
  ],
  ["community", "quiet-room", "Quiet room", "The ground-floor room can be booked for an hour."],
  [
    "roundup",
    "csv-export?utm_source=roundup",
    "CSV export available",
    "This release adds CSV export for orders.",
  ],
  ["desk", "printer", "Printer maintenance", "Printing resumes on Monday."],
  [
    "desk",
    "north-door",
    "North hall entrance",
    "The accessible entrance for North Hall is on King Street.",
  ],
  ["service", "ferry", "Weekend ferry route", "The ferry will use the short route this weekend."],
  [
    "roundup",
    "north-door?utm_source=roundup",
    "North hall entrance",
    "The accessible entrance is on King Street.",
  ],
  ["community", "book-drop", "Library book drop", "Books can be returned after opening hours."],
  ["desk", "help-page", "Help page update", "The software guide shows where to find preferences."],
  [
    "service",
    "export-format",
    "Export formatting fix",
    "The release keeps dates consistent in CSV export.",
  ],
  [
    "community",
    "south-door",
    "South hall entrance",
    "The accessible entrance for South Hall is beside the courtyard.",
  ],
  [
    "roundup",
    "south-door?utm_medium=mail",
    "South hall entrance",
    "Use the courtyard entrance for accessible seating.",
  ],
  [
    "desk",
    "library-evening",
    "Library evening hours",
    "The library stays open until eight on Thursday.",
  ],
  ["service", "rail", "Weekend rail route", "The weekend train route changes at Market Square."],
  [
    "roundup",
    "shuttle?utm_medium=mail",
    "Weekend shuttle route",
    "The weekend shuttle starts at the station.",
  ],
  ["community", "ramp", "Courtyard ramp", "The ramp leads to an accessible entrance."],
  ["desk", "workshop", "Workshop reservations", "Reservations close on Friday."],
  [
    "service",
    "export-filter",
    "Filtered CSV export",
    "CSV export in the release uses the active filter.",
  ],
  [
    "community",
    "library-sunday?utm_source=notice",
    "Library Sunday hours",
    "Sunday library hours start at ten.",
  ],
  [
    "roundup",
    "rail?utm_source=roundup",
    "Weekend rail route",
    "Passengers change trains at Market Square on this route.",
  ],
] as const;

export const arrivals: ReadingLetter[] = records.map(([source, resource, title, body], i) => ({
  id: i + 1,
  sourceId: source,
  sourceName: source,
  title,
  body,
  link: `https://notices.example/updates/${resource}`,
  vote: 0,
}));

export interface Reader {
  name: string;
  query: string;
  votes: Record<number, number>;
  grades: Record<string, number>;
}
export const readers: Reader[] = [
  {
    name: "Venue access",
    query: "accessible entrance",
    votes: { 1: 1, 2: -1 },
    grades: { "north-door": 3, "south-door": 3, ramp: 2 },
  },
  {
    name: "Weekend travel",
    query: "weekend route",
    votes: { 3: 1, 4: -1 },
    grades: { shuttle: 3, ferry: 3, rail: 3 },
  },
  {
    name: "Release updates",
    query: "release csv export",
    votes: { 3: 1, 2: -1 },
    grades: { "csv-export": 3, "export-format": 3, "export-filter": 3, "help-page": 1 },
  },
  {
    name: "Library visits",
    query: "library opening hours",
    votes: { 1: 1, 4: -1 },
    grades: { "library-sunday": 3, "library-evening": 3, "book-drop": 1 },
  },
];
export const cutoffs = [15, 26];
export const calibrationSize = 4;
