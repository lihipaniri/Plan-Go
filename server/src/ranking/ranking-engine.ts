import { generateCandidates, possibleDestinations } from './candidates';
import { filterCandidate } from './filter';
import { memberFit } from './fit';
import { CityLocator, DestinationAdvisor, FlightProvider, TagStore } from './providers';
import { ScoringInput, rankCandidates } from './score';
import { shortlist } from './shortlist';
import { getTags } from './tags';
import { FeasibleCandidate, RankedAlternative, RankingResult, RejectedCandidate, TripRequest } from './types';

/** When destinations are compared, only the best date range of each destination is shown. */
function bestDatesPerDestination(ranked: RankedAlternative[]): RankedAlternative[] {
  const seen = new Set<string>();
  return ranked.filter(({ candidate }) => !seen.has(candidate.destination) && seen.add(candidate.destination));
}

export class RankingEngine {
  constructor(
    private readonly advisor: DestinationAdvisor,
    private readonly flights: FlightProvider,
    private readonly tagStore: TagStore,
    private readonly locator: CityLocator,
  ) {}

  async rank(trip: TripRequest): Promise<RankingResult> {
    const tagsOf = (destination: string) => getTags(destination, this.advisor, this.tagStore);

    // Step 1: candidates (the organizer's destination choice, up to 5 of them, × common dates)
    const possible = await possibleDestinations(trip, this.advisor);
    const { kept, notChecked } = await shortlist(possible, trip.members, tagsOf, this.locator);
    const candidates = generateCandidates(trip, kept);

    // Step 2: hard constraints
    const feasible: FeasibleCandidate[] = [];
    const rejected: RejectedCandidate[] = [];
    for (const candidate of candidates) {
      const outcome = await filterCandidate(candidate, trip.members, this.flights);
      if ('reason' in outcome) rejected.push(outcome);
      else feasible.push(outcome);
    }

    // Step 3: algorithm 1, fit per member
    const inputs: ScoringInput[] = [];
    for (const { candidate, flights } of feasible) {
      const tags = await tagsOf(candidate.destination);
      inputs.push({
        candidate,
        members: flights.map(({ member, flight }) => ({
          member,
          flight,
          fit: memberFit(member, candidate.destination, tags),
        })),
      });
    }

    // Step 4: algorithm 2, group score and order
    const ranked = rankCandidates(inputs);
    return { ranked: trip.destination.mode === 'fixed' ? ranked : bestDatesPerDestination(ranked), rejected, notChecked };
  }
}
