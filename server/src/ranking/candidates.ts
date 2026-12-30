import { DestinationAdvisor } from './providers';
import { Candidate, DateRange, IsoDate, Member, MustAttendEvent, TripRequest } from './types';
import { LIMITS } from './weights';

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(day: IsoDate, count: number): IsoDate {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

export function includesEvent(stay: DateRange, event: MustAttendEvent): boolean {
  const day = event.startsAt.slice(0, 10);
  return day >= stay.from && day <= stay.to;
}

function daysOf(range: DateRange): IsoDate[] {
  const days: IsoDate[] = [];
  for (let time = Date.parse(range.from); time <= Date.parse(range.to); time += DAY_MS) {
    days.push(new Date(time).toISOString().slice(0, 10));
  }
  return days;
}

/** Every stay of the requested length on which all members are free on all days. */
export function commonStays(members: Member[], nights: number): DateRange[] {
  const freeDays = members.map((member) => {
    const days = new Set(member.availability.flatMap(daysOf));
    member.blockedDates.forEach((day) => days.delete(day));
    return days;
  });
  const isShared = (day: IsoDate) => freeDays.every((days) => days.has(day));

  return [...(freeDays[0] ?? [])]
    .sort()
    .map((from) => ({ from, to: addDays(from, nights) }))
    .filter((stay) => daysOf(stay).every(isShared));
}

/** Up to `count` items spread evenly from first to last. */
export function pickSpread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]!);
}

/** The one city where all must-attend events take place, or undefined when there are none. */
function eventCityOf(events: MustAttendEvent[]): string | undefined {
  const cities = [...new Set(events.map((event) => event.city))];
  if (cities.length > 1) {
    throw new Error(`Must-attend events are in different cities: ${cities.join(', ')}. A trip has one destination.`);
  }
  return cities[0];
}

async function destinationsFor(trip: TripRequest, eventCity: string | undefined, advisor: DestinationAdvisor): Promise<string[]> {
  const choice = trip.destination;
  if (choice.mode === 'open') {
    if (eventCity) return [eventCity];
    const preferred = trip.members.flatMap((member) => member.preferredCities);
    return [...new Set([...preferred, ...(await advisor.suggest(trip.members))])].slice(0, LIMITS.destinations);
  }

  const cities = choice.mode === 'fixed' ? [choice.city] : [...new Set(choice.cities)];
  if (choice.mode === 'list' && (cities.length < 2 || cities.length > LIMITS.destinations)) {
    throw new Error(`A destination list needs 2 to ${LIMITS.destinations} different cities.`);
  }
  if (!eventCity) return cities;
  if (!cities.includes(eventCity)) {
    throw new Error(`A must-attend event is in ${eventCity}, which is not one of the trip's destinations.`);
  }
  return [eventCity];
}

/** Stays that include every event. Stays that start on an event's day are used only if there is nothing earlier. */
function staysForEvents(stays: DateRange[], events: MustAttendEvent[]): DateRange[] {
  const matching = stays.filter((stay) => events.every((event) => includesEvent(stay, event)));
  const early = matching.filter((stay) => events.every((event) => stay.from < event.startsAt.slice(0, 10)));
  return early.length > 0 ? early : matching;
}

/** Step 1: destinations paired with date ranges that suit all members. */
export async function generateCandidates(trip: TripRequest, advisor: DestinationAdvisor): Promise<Candidate[]> {
  const events = trip.members.flatMap((member) => member.events);
  const destinations = await destinationsFor(trip, eventCityOf(events), advisor);
  // Events narrow the stays before picking, so unusable stays do not use up the limit.
  const perDestination = Math.floor(LIMITS.candidates / destinations.length);
  const stays = pickSpread(staysForEvents(commonStays(trip.members, trip.nights), events), perDestination);
  return destinations.flatMap((destination) => stays.map((dates) => ({ destination, dates })));
}
