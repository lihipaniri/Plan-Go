import { memberFit } from './fit';
import { CityLocator } from './providers';
import { ScoringInput, rankCandidates } from './score';
import { Coordinates, DestinationTags, Member, RoundTrip, UncheckedDestination } from './types';
import { FLIGHT_ESTIMATE, LIMITS } from './weights';

const EARTH_DIAMETER_KM = 12_742;

export function distanceKm(a: Coordinates, b: Coordinates): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return EARTH_DIAMETER_KM * Math.asin(Math.sqrt(h));
}

function estimatedFlight(origin: Coordinates, destination: Coordinates): RoundTrip {
  const durationHours = distanceKm(origin, destination) / FLIGHT_ESTIMATE.kmPerHour + FLIGHT_ESTIMATE.fixedHours;
  return { outbound: { durationHours, stops: 0 }, inbound: { durationHours, stops: 0 } };
}

async function locate(city: string, locator: CityLocator): Promise<Coordinates> {
  const coordinates = await locator.locate(city);
  if (!coordinates) throw new Error(`Unknown city: ${city}`);
  return coordinates;
}

/**
 * Keeps the destinations worth a flight search. The estimated score is the ranking formula with a flight
 * time based on distance. It only decides what to search; the final ranking uses the flights that were found.
 */
export async function shortlist(
  destinations: string[],
  members: Member[],
  tagsOf: (destination: string) => Promise<DestinationTags>,
  locator: CityLocator,
): Promise<{ kept: string[]; notChecked: UncheckedDestination[] }> {
  if (destinations.length <= LIMITS.searchedDestinations) return { kept: destinations, notChecked: [] };

  const inputs: ScoringInput<string>[] = [];
  for (const destination of destinations) {
    const tags = await tagsOf(destination);
    const target = await locate(destination, locator);
    const rows: ScoringInput<string>['members'] = [];
    for (const member of members) {
      const isHome = member.origin === destination;
      rows.push({
        member,
        flight: isHome ? null : estimatedFlight(await locate(member.origin, locator), target),
        fit: memberFit(member, destination, tags),
      });
    }
    inputs.push({ candidate: destination, members: rows });
  }

  const ranked = rankCandidates(inputs);
  return {
    kept: ranked.slice(0, LIMITS.searchedDestinations).map(({ candidate }) => candidate),
    notChecked: ranked.slice(LIMITS.searchedDestinations).map(({ candidate, score }) => ({
      destination: candidate,
      estimatedScore: score,
      reason: `Not among the ${LIMITS.searchedDestinations} highest estimated scores`,
    })),
  };
}
