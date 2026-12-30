import { generateCandidates } from './candidates';
import { filterCandidate } from './filter';
import { memberFit } from './fit';
import { DestinationAdvisor, FlightProvider, TagStore } from './providers';
import { ScoringInput, rankCandidates } from './score';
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
  ) {}

  async rank(trip: TripRequest): Promise<RankingResult> {
    // Step 1: candidates (the organizer's destination choice × common dates)
    const candidates = await generateCandidates(trip, this.advisor);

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
      const tags = await getTags(candidate.destination, this.advisor, this.tagStore);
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
    return { ranked: trip.destination.mode === 'fixed' ? ranked : bestDatesPerDestination(ranked), rejected };
  }
}
