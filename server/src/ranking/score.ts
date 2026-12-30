import { hasConnection, totalHours } from './flights';
import { Candidate, Member, MemberResult, RankedAlternative, RoundTrip } from './types';
import { WEIGHTS, mean, weightedAverage } from './weights';

export interface ScoringInput<C = Candidate> {
  candidate: C;
  members: { member: Member; flight: RoundTrip | null; fit: number | null }[];
}

function connectionPoints(member: Member, flight: RoundTrip | null): number {
  if (!flight || !hasConnection(flight)) return 0;
  return member.prefersDirect ? WEIGHTS.connection.prefersDirect : WEIGHTS.connection.acceptsStops;
}

function scoreOne<C>(input: ScoringInput<C>, shortest: Map<string, number>): RankedAlternative<C> {
  const members: MemberResult[] = input.members.map(({ member, flight, fit }) => ({
    memberId: member.id,
    name: member.name,
    fit,
    flight,
    flightRatio: flight ? shortest.get(member.id)! / totalHours(flight) : 1,
  }));

  const fits = members.map((member) => member.fit).filter((fit) => fit !== null);
  const ratios = members.map((member) => member.flightRatio);
  const isSolo = members.length === 1;

  const fit = fits.length === 0 ? null : mean(fits);
  const travel = mean(ratios);
  const fairness = isSolo ? null : Math.min(...ratios);
  const connectionPenalty =
    WEIGHTS.connection.penalty * mean(input.members.map(({ member, flight }) => connectionPoints(member, flight)));

  const weighted = isSolo
    ? weightedAverage([
        { weight: WEIGHTS.solo.fit, value: fit },
        { weight: WEIGHTS.solo.travel, value: travel },
      ])
    : weightedAverage([
        { weight: WEIGHTS.group.fit, value: fit },
        { weight: WEIGHTS.group.travel, value: travel },
        { weight: WEIGHTS.group.fairness, value: fairness },
      ]);

  return { candidate: input.candidate, score: weighted! - connectionPenalty, fit, travel, fairness, connectionPenalty, members };
}

const lowestFit = (alternative: RankedAlternative<unknown>) => Math.min(...alternative.members.map((member) => member.fit ?? 1));
const meanFlight = (alternative: RankedAlternative<unknown>) =>
  mean(alternative.members.map((member) => (member.flight ? totalHours(member.flight) : 0)));
/** Scores that look the same to the user, in whole percents, count as a tie. */
const percent = (value: number) => Math.round(value * 100);

export function compareAlternatives(a: RankedAlternative<unknown>, b: RankedAlternative<unknown>): number {
  return (
    percent(b.score) - percent(a.score) ||
    percent(lowestFit(b)) - percent(lowestFit(a)) ||
    meanFlight(a) - meanFlight(b)
  );
}

/** Algorithm 2: one score per candidate, sorted from best to worst. */
export function rankCandidates<C>(inputs: ScoringInput<C>[]): RankedAlternative<C>[] {
  const shortest = new Map<string, number>();
  for (const { members } of inputs) {
    for (const { member, flight } of members) {
      if (!flight) continue;
      shortest.set(member.id, Math.min(shortest.get(member.id) ?? Infinity, totalHours(flight)));
    }
  }
  return inputs.map((input) => scoreOne(input, shortest)).sort(compareAlternatives);
}
