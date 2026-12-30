import { hasConnection, totalHours } from './flights';
import { InMemoryTagStore, MockCityLocator, MockDestinationAdvisor, MockFlightProvider } from './mock/mock-providers';
import { groupTrip, listTrip, soloTrip } from './mock/scenarios';
import { RankingEngine } from './ranking-engine';
import { TripRequest } from './types';

const pct = (value: number | null) => (value === null ? '-' : `${Math.round(value * 100)}%`);
const num = (value: number | null) => (value === null ? 'off' : value.toFixed(3));

async function show(title: string, trip: TripRequest): Promise<void> {
  const engine = new RankingEngine(
    new MockDestinationAdvisor(),
    new MockFlightProvider(),
    new InMemoryTagStore(),
    new MockCityLocator(),
  );
  const { ranked, rejected, notChecked } = await engine.rank(trip);

  console.log(`\n=== ${title} ===`);
  console.log('\nSteps 1-2: candidates and filter (best dates per destination)');
  for (const { destination, estimatedScore, reason } of notChecked) {
    console.log(`  not checked  ${destination}: ${reason} (${pct(estimatedScore)})`);
  }
  for (const { candidate } of ranked) {
    console.log(`  kept         ${candidate.destination} (${candidate.dates.from} to ${candidate.dates.to})`);
  }
  for (const { candidate, reason } of rejected) {
    console.log(`  rejected     ${candidate.destination} (${candidate.dates.from} to ${candidate.dates.to}): ${reason}`);
  }

  console.log('\nStep 3: algorithm 1, fit per member');
  console.table(
    Object.fromEntries(
      ranked.map((alternative) => [
        alternative.candidate.destination,
        Object.fromEntries(alternative.members.map((result) => [result.name, pct(result.fit)])),
      ]),
    ),
  );

  console.log('Round trip per member: total hours, (stop), ratio to their shortest round trip');
  console.table(
    Object.fromEntries(
      ranked.map((alternative) => [
        alternative.candidate.destination,
        Object.fromEntries(
          alternative.members.map(({ name, flight, flightRatio }) => [
            name,
            flight
              ? `${totalHours(flight)}h${hasConnection(flight) ? ' (stop)' : ''} ${flightRatio.toFixed(2)}`
              : 'home 1.00',
          ]),
        ),
      ]),
    ),
  );

  console.log('Step 4: algorithm 2, final ranking');
  console.table(
    ranked.map((alternative, index) => ({
      rank: index + 1,
      destination: alternative.candidate.destination,
      fit: num(alternative.fit),
      travel: num(alternative.travel),
      fairness: num(alternative.fairness),
      penalty: num(alternative.connectionPenalty),
      score: pct(alternative.score),
    })),
  );
}

async function main(): Promise<void> {
  console.log('Mock data: flight times and destination tags are illustrative.');
  await show('Group trip: 4 friends, 4 origins, open destination', groupTrip);
  await show('Same group, choosing from a list of 7 cities', listTrip);
  await show('Single planner: open destination, fairness off', soloTrip);
}

void main();
