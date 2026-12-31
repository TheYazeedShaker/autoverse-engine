import { num } from "../../analytics/words";

// The report's and its email's words, in English. Everything the client reads is here, so another language is another
// file of the same shape.

const n = (count: number, one: string, many = `${one}s`) =>
  `${num(count)} ${count === 1 ? one : many}`;
/** "126" seconds as "2 min 6 s". */
const time = (seconds: number) => {
  const whole = Math.round(seconds);
  const [minutes, rest] = [Math.floor(whole / 60), whole % 60];
  return minutes === 0 ? `${rest} s` : rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
};

export const english = {
  time,
  against: {
    same: (than: string) => `the same as in ${than}`,
    about: (than: string, perDay = false) =>
      `about the same${perDay ? " per day" : ""} as in ${than}`,
    // perDay: the two months aren't equally long, so a day of one is compared with a day of the other.
    more: (by: string, than: string, perDay = false) =>
      `${by} more${perDay ? " per day" : ""} than in ${than}`,
    fewer: (by: string, than: string, perDay = false) =>
      `${by} fewer${perDay ? " per day" : ""} than in ${than}`,
    longer: (seconds: number, than: string) => `${time(seconds)} longer than in ${than}`,
    shorter: (seconds: number, than: string) => `${time(seconds)} shorter than in ${than}`,
  },
  title: {
    used: (visits: number, month: string) => `${n(visits, "visit")} used your cars in ${month}`,
    quiet: (visits: number, month: string) =>
      `A quiet ${month}: ${visits === 0 ? "no visit" : n(visits, "visit")} used your cars`,
    pictures: (pictures: number, month: string) =>
      pictures === 0
        ? `Your team made no pictures in ${month}`
        : `Your team made ${n(pictures, "picture")} in ${month}`,
    nothing: (month: string) => `Nothing was recorded in ${month}`,
  },
  lead: {
    top: (car: string) => `${car} was used most.`,
    topIn: (car: string, visits: number) => `${car} was used most, in ${n(visits, "visit")}.`,
    drives: (requests: number) =>
      requests === 0
        ? "Nobody asked for a test drive with the form in the configurator"
        : `You got ${n(requests, "test-drive request")}`,
    was: (before: number, than: string) => `In ${than}, ${n(before, "visit")} used your cars.`,
    small: "Numbers this small go up and down by chance, so we don't compare them in percent.",
    nobody: "No visit used your cars.",
    pictures: (pictures: number) =>
      pictures === 0
        ? "Your team made no pictures in N-Gen"
        : `Your team made ${n(pictures, "picture")} in N-Gen`,
    pictured: (car: string) => `${car} is in the most pictures.`,
    left: (tokens: number) =>
      `${n(tokens, "token")} ${tokens === 1 ? "was" : "were"} left when this report was made.`,
    open: "The report has the details.",
  },
  kpi: {
    used: "Visits that used a car",
    seen: "Visits with a car on screen",
    oneIn: (of: number) => `about 1 in ${num(of)} used one`,
    time: "Average time",
    drives: "Test-drive requests",
    ngen: "Pictures made in N-Gen",
    pictures: "Pictures made",
    tokens: "Tokens used",
    people: "People who made one",
  },
  note: "From your Nmesis team",
  chart: {
    used: "Visits that used a car, day by day",
    pictures: "Pictures made, day by day",
    label: (month: string, before: string | null) =>
      `One number for each day of ${month}${before ? ` and of ${before}` : ""}. The table below has every number.`,
    pick: "Point at a day to see its number",
    day: "Day",
    table: "Show as a table",
    numbers: "Numbers for each day",
  },
  cars: {
    title: "Your cars",
    note: "Visits that used each car",
    notePerDay: (than: string) =>
      `Visits that used each car. The change is per day, because ${than} has another number of days.`,
    was: (before: number) => `was ${num(before)}`,
    up: (percent: number) => `up ${num(percent)}%`,
    down: (percent: number) => `down ${num(percent)}%`,
    same: "no change",
    average: (seconds: number) => `${time(seconds)} on average`,
    colour: (colour: string) => `most picked colour: ${colour}`,
    more: (cars: number, visits: number) =>
      `${n(cars, "more car")}, used in ${n(visits, "visit")} together.`,
    none: (cars: number) =>
      cars === 1 ? "1 car wasn't used this month." : `${num(cars)} cars weren't used this month.`,
  },
  colours: "Colours people picked",
  coloursNote: "Times each was picked. The one already showing isn't counted.",
  trims: "Trims people picked",
  trimsNote: "Times each was picked",
  places: "Where visitors were",
  placesNote: "Visits that used a car",
  cities: (list: string) => `The most visits by city: ${list}. Cities are approximate.`,
  sites: "Where they found your cars",
  sitesNote: "Visits that used a car, by website",
  devices: { phone: "Phone", desktop: "Desktop", tablet: "Tablet" },
  few: {
    title: "Colours, trims and places",
    text: (month: string) =>
      `There weren't enough visits in ${month} to say which colours, trims or cities people prefer. This part comes back when 50 or more visits use a car.`,
  },
  drives: {
    title: "Test-drive requests",
    note: "Sent with the form in the configurator. Names and phone numbers are never in this report.",
    none: (month: string) =>
      `Nobody sent a request with the form in the configurator in ${month}. Requests from a form on your own website aren't counted here.`,
  },
  ngen: {
    title: "N-Gen",
    alone: "Your tokens",
    made: (people: number, pictures: number, tokens: number) =>
      `${n(people, "person", "people")} made ${n(pictures, "picture")} with ${n(tokens, "token")}.`,
    left: (left: number, of: number) => `${num(left)} of ${num(of)} tokens left`,
    when: "Counted when this report was made.",
    until: (day: string) => `This allowance runs until ${day}.`,
    cars: "Pictures of each car",
  },
  names: {
    other: "Others",
    elsewhere: "Elsewhere",
    unknown: "Not known",
    noCar: "No car named",
    nobody: "Nobody picked one this month.",
  },
  counted: {
    title: "How this is counted",
    used: "Used means the visitor changed a colour, trim or view, switched day and night, or opened a feature of the car. Turning the car by hand isn't recorded.",
    visit:
      "A visit isn't a person: someone who comes back tomorrow is counted again. Someone who uses two cars is a visit to each.",
    ours: "Visits by Nmesis are left out. Days are Cairo time.",
    tests: "Tests by Nmesis are left out. Days are Cairo time.",
  },
  prepared: (day: string) => `Prepared by Nmesis on ${day}`,
};
export type ReportWords = typeof english;
