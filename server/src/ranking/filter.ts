import { includesEvent } from './candidates';
import { hasConnection, totalHours } from './flights';
import { FlightProvider } from './providers';
import { Candidate, FeasibleCandidate, FlightOption, Member, MemberFlight, RejectedCandidate } from './types';

/** A member who prefers direct gets a direct flight if there is one; otherwise the shortest round trip wins. */
export function chooseFlight(member: Member, options: FlightOption[]): FlightOption | undefined {
  const direct = options.filter((option) => !hasConnection(option));
  const pool = member.prefersDirect && direct.length > 0 ? direct : options;
  return [...pool].sort((a, b) => totalHours(a) - totalHours(b))[0];
}

function missedEvent({ destination, dates }: Candidate, member: Member): string | null {
  for (const event of member.events) {
    if (event.city !== destination || !includesEvent(dates, event)) {
      return `${member.name} would miss "${event.name}" in ${event.city}`;
    }
  }
  return null;
}

/** Step 2: hard constraints only. A connection is not a reason to reject. */
export async function filterCandidate(
  candidate: Candidate,
  members: Member[],
  flightProvider: FlightProvider,
): Promise<FeasibleCandidate | RejectedCandidate> {
  for (const member of members) {
    const reason = missedEvent(candidate, member);
    if (reason) return { candidate, reason };
  }

  const flights: MemberFlight[] = [];
  for (const member of members) {
    if (member.origin === candidate.destination) {
      flights.push({ member, flight: null });
      continue;
    }
    const options = await flightProvider.search(member.origin, candidate.destination, candidate.dates);
    if (options.length === 0) return { candidate, reason: `${member.name} has no round trip from ${member.origin}` };

    const onTime = options.filter((option) => member.events.every((event) => option.arrivesAt < event.startsAt));
    const flight = chooseFlight(member, onTime);
    if (!flight) return { candidate, reason: `${member.name} has no flight that lands before the event` };
    flights.push({ member, flight });
  }
  return { candidate, flights };
}
