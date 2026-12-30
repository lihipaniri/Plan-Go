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

async function destinationsFor(trip: TripRequest, eventCity: string | undefined, advisor: DestinationAdvisor): Promise<string[]> {
  if (trip.fixedDestination) return [trip.fixedDestination];
  if (eventCity) return [eventCity];
  const chosen = trip.members.flatMap((member) => member.preferredCities);
  const suggested = chosen.length === 0 || trip.wantsMoreIdeas ? await advisor.suggest(trip.members) : [];
  return [...new Set([...chosen, ...suggested])].slice(0, LIMITS.destinations);
}

/** Step 1: destinations paired with date ranges that suit all members. */
export async function generateCandidates(trip: TripRequest, advisor: DestinationAdvisor): Promise<Candidate[]> {
  const events = trip.members.flatMap((member) => member.events);
  const eventCities = [...new Set(events.map((event) => event.city))];
  if (eventCities.length > 1) {
    throw new Error(`Must-attend events are in different cities: ${eventCities.join(', ')}. A trip has one destination.`);
  }

  // Stays that miss an event are dropped before picking, so they do not use up the limit.
  const stays = commonStays(trip.members, trip.nights).filter((stay) => events.every((event) => includesEvent(stay, event)));
  const destinations = await destinationsFor(trip, eventCities[0], advisor);
  return destinations.flatMap((destination) =>
    pickSpread(stays, LIMITS.dateRanges).map((dates) => ({ destination, dates })),
  );
}
