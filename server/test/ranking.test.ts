import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commonStays, generateCandidates, pickSpread, pickStays } from '../src/ranking/candidates';
import { chooseFlight } from '../src/ranking/filter';
import { memberFit } from '../src/ranking/fit';
import { InMemoryTagStore, MockCityLocator, MockDestinationAdvisor, MockFlightProvider } from '../src/ranking/mock/mock-providers';
import { groupTrip, listTrip, member, soloTrip } from '../src/ranking/mock/scenarios';
import { RankingEngine } from '../src/ranking/ranking-engine';
import { ScoringInput, rankCandidates } from '../src/ranking/score';
import { distanceKm, shortlist } from '../src/ranking/shortlist';
import { parseTags } from '../src/ranking/tags';
import { DateRange, FlightOption, Member, TripRequest } from '../src/ranking/types';

const engine = () => new RankingEngine(new MockDestinationAdvisor(), new MockFlightProvider(), new InMemoryTagStore(), new MockCityLocator());
const near = (actual: number | null, expected: number, tolerance = 0.005) =>
  assert.ok(actual !== null && Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);
const flight = (durationHours: number, stops = 0): FlightOption => ({
  outbound: { durationHours, stops },
  inbound: { durationHours, stops },
  arrivesAt: '2027-09-09T12:00',
});
const lisbonTags = async () => parseTags(await new MockDestinationAdvisor().tag('Lisbon'));
const dates = { from: '2027-09-09', to: '2027-09-12' };

function input(destination: string, rows: [Member, FlightOption | null, number | null][]): ScoringInput {
  return { candidate: { destination, dates }, members: rows.map(([m, f, fit]) => ({ member: m, flight: f, fit })) };
}

test('algorithm 1 matches the worked example: Noa and Lisbon, 69% then 75% with the preferred city', async () => {
  const noa = groupTrip.members[0]!;
  near(memberFit({ ...noa, preferredCities: [] }, 'Lisbon', await lisbonTags()), 0.69);
  near(memberFit(noa, 'Lisbon', await lisbonTags()), 0.75);
});

test('algorithm 1 drops groups the member did not choose', async () => {
  const tags = await lisbonTags();
  assert.equal(memberFit(member('A', 'X', { interests: ['culinary'] }), 'Lisbon', tags), 1);
  assert.equal(memberFit(member('A', 'X'), 'Lisbon', tags), null);
});

test('algorithm 2 matches the worked example: Rome 0.82, Lisbon 0.76, Bangkok 0.69', () => {
  const noa = member('Noa', 'A');
  const dan = member('Dan', 'B');
  const yael = member('Yael', 'C', { prefersDirect: true });
  const omer = member('Omer', 'D', { prefersDirect: true });
  const ranked = rankCandidates([
    input('Bangkok', [[noa, flight(11), 0.95], [dan, flight(12, 1), 0.9], [yael, flight(14), 0.92], [omer, flight(11.5, 1), 0.91]]),
    input('Lisbon', [[noa, flight(5.5), 0.9], [dan, flight(5), 0.85], [yael, flight(4, 1), 0.8], [omer, flight(6), 0.85]]),
    input('Rome', [[noa, flight(3.5), 0.88], [dan, flight(3), 0.72], [yael, flight(5), 0.8], [omer, flight(3.5), 0.8]]),
  ]);

  assert.deepEqual(ranked.map((a) => a.candidate.destination), ['Rome', 'Lisbon', 'Bangkok']);
  [0.82, 0.76, 0.69].forEach((score, i) => near(ranked[i]!.score, score));
  // The document rounds each ratio before averaging, so its 0.71 is 0.705 here. Final scores are the same.
  [0.95, 0.71, 0.29].forEach((travel, i) => near(ranked[i]!.travel, travel, 0.006));
  [0.8, 0.58, 0.25].forEach((fairness, i) => near(ranked[i]!.fairness, fairness));
  [0, 0.025, 0.0375].forEach((penalty, i) => near(ranked[i]!.connectionPenalty, penalty, 1e-9));
});

test('a single planner is scored 0.8 fit + 0.2 travel, without fairness', () => {
  const amir = member('Amir', 'A');
  const ranked = rankCandidates([input('Near', [[amir, flight(3), 0.5]]), input('Far', [[amir, flight(6), 1]])]);
  assert.deepEqual(ranked.map((a) => a.candidate.destination), ['Far', 'Near']);
  near(ranked[0]!.score, 0.9, 1e-9);
  near(ranked[1]!.score, 0.6, 1e-9);
  assert.equal(ranked[0]!.fairness, null);
});

test('flight time and connections count both directions', () => {
  const dan = member('Dan', 'A', { prefersDirect: true });
  const leg = (durationHours: number, stops = 0) => ({ durationHours, stops });
  const longReturn: FlightOption = { outbound: leg(3), inbound: leg(9, 1), arrivesAt: '2027-09-09T12:00' };
  const ranked = rankCandidates([input('LongReturn', [[dan, longReturn, 0.8]]), input('Even', [[dan, flight(4), 0.8]])]);
  assert.deepEqual(ranked.map((a) => a.candidate.destination), ['Even', 'LongReturn']);
  near(ranked[1]!.travel, 8 / 12, 1e-9);
  near(ranked[1]!.connectionPenalty, 0.1, 1e-9);
});

test('a tie goes to the destination whose least satisfied member is happier, then to shorter flights', () => {
  const a = member('A', 'X');
  const b = member('B', 'Y');
  const byFit = rankCandidates([
    input('Uneven', [[a, flight(3), 1], [b, flight(3), 0.4]]),
    input('Even', [[a, flight(3), 0.7], [b, flight(3), 0.7]]),
  ]);
  assert.equal(byFit[0]!.candidate.destination, 'Even');

  // 100 and 100.1 hours give the same whole percent, so only the flight time separates them.
  const byFlight = rankCandidates([
    input('Longer', [[a, flight(100.1), 0.7], [b, flight(100.1), 0.7]]),
    input('Shorter', [[a, flight(100), 0.7], [b, flight(100), 0.7]]),
  ]);
  assert.equal(byFlight[0]!.candidate.destination, 'Shorter');
});

test('dates: stays of the requested length on which everyone is free, spread out when there are too many', () => {
  const members = [
    member('A', 'X', {
      availability: [
        { from: '2027-09-01', to: '2027-09-04' },
        { from: '2027-09-06', to: '2027-09-10' },
      ],
    }),
    member('B', 'Y', { availability: [{ from: '2027-09-03', to: '2027-09-20' }] }),
  ];
  assert.deepEqual(commonStays(members, 3), [
    { from: '2027-09-06', to: '2027-09-09' },
    { from: '2027-09-07', to: '2027-09-10' },
  ]);
  assert.deepEqual(commonStays(members, 5), []);
  assert.deepEqual(pickSpread([1, 2, 3, 4, 5], 3), [1, 3, 5]);
  assert.deepEqual(pickSpread([1, 2, 3, 4, 5], 1), [3]);
});

test('dates: a range of trip lengths shares the quota, shortest first', () => {
  const free = [member('A', 'X', { availability: [{ from: '2027-09-01', to: '2027-09-10' }] })];
  const byLength = (lengths: number[]) => lengths.map((nights) => commonStays(free, nights));
  const nightsOf = (stay: { from: string; to: string }) => (Date.parse(stay.to) - Date.parse(stay.from)) / 86_400_000;
  const lengthsPicked = (quota: number) => pickStays(byLength([3, 4, 5]), quota).map(nightsOf);

  assert.deepEqual(pickStays(byLength([3, 4, 5]), 3), [
    { from: '2027-09-01', to: '2027-09-04' },
    { from: '2027-09-04', to: '2027-09-08' },
    { from: '2027-09-05', to: '2027-09-10' },
  ]);
  assert.deepEqual(lengthsPicked(10), [3, 3, 3, 3, 4, 4, 4, 5, 5, 5]);
  assert.equal(lengthsPicked(30).length, 18);
  // More lengths than slots: the shortest and the longest are always included.
  assert.deepEqual(pickStays(byLength([2, 3, 4, 5, 6]), 3).map(nightsOf), [2, 4, 6]);
  // A length that does not fit the free period passes its turn on.
  assert.deepEqual(pickStays(byLength([8, 9, 10]), 3).map(nightsOf), [8, 8, 9]);
});

test('dates: an invalid range of trip lengths is refused', async () => {
  await assert.rejects(engine().rank({ ...soloTrip, minNights: 4, maxNights: 3 }), /longest length/);
});

test('dates: 30 candidates are shared between the destinations', () => {
  const free = member('A', 'X', { availability: [{ from: '2027-01-01', to: '2027-03-31' }] });
  const trip: TripRequest = { members: [free], destination: { mode: 'open' }, minNights: 3, maxNights: 3 };
  const perDestination = (count: number) => {
    const cities = Array.from({ length: count }, (_, i) => `City ${i}`);
    return generateCandidates(trip, cities).length / count;
  };
  assert.equal(perDestination(5), 6);
  assert.equal(perDestination(3), 10);
  assert.equal(perDestination(1), 30);
});

test('estimated flight time: distance / 800 + 0.7 hours each way', async () => {
  const locator = new MockCityLocator();
  const km = distanceKm((await locator.locate('Tel Aviv'))!, (await locator.locate('Rome'))!);
  assert.ok(km > 2200 && km < 2320, `${km}`);
});

test('shortlist: 5 destinations or fewer are all kept, without tags or coordinates', async () => {
  const unused = async () => assert.fail('should not be asked');
  const cities = ['A', 'B', 'C', 'D', 'E'];
  assert.deepEqual(await shortlist(cities, soloTrip.members, unused, { locate: unused }), { kept: cities, notChecked: [] });
});

test('shortlist: the 5 best estimates are searched and the rest are reported, also for a list', async () => {
  const searched = new Set<string>();
  class RecordingFlights extends MockFlightProvider {
    override async search(origin: string, destination: string, range: DateRange) {
      searched.add(destination);
      return super.search(origin, destination, range);
    }
  }
  const recording = new RankingEngine(
    new MockDestinationAdvisor(),
    new RecordingFlights(),
    new InMemoryTagStore(),
    new MockCityLocator(),
  );
  const { notChecked } = await recording.rank(listTrip);
  assert.deepEqual([...searched].sort(), ['Bangkok', 'Lisbon', 'Prague', 'Rome', 'Tokyo']);
  assert.deepEqual(notChecked.map((d) => d.destination), ['Amsterdam', 'Athens']);
  assert.match(notChecked[0]!.reason, /5 highest estimated scores/);
});

test('shortlist: a member who lives at a destination needs no estimated flight', async () => {
  const cities = ['Rome', 'Lisbon', 'Prague', 'Athens', 'Amsterdam', 'Tokyo'];
  const advisor = new MockDestinationAdvisor();
  const tagsOf = async (city: string) => parseTags(await advisor.tag(city));
  // No preferences, so only the flight decides: home first, the farthest city dropped.
  const { kept, notChecked } = await shortlist(cities, [member('Gaia', 'Rome')], tagsOf, new MockCityLocator());
  assert.equal(kept[0], 'Rome');
  assert.deepEqual(notChecked.map((d) => d.destination), ['Tokyo']);
});

test('shortlist: an unknown city stops the search with its name', async () => {
  const trip: TripRequest = { ...listTrip, members: [{ ...listTrip.members[0]!, origin: 'Atlantis' }] };
  await assert.rejects(engine().rank(trip), /Unknown city: Atlantis/);
});

test('a member who prefers direct gets a direct flight even when a connection is shorter', () => {
  const options = [flight(14), flight(13, 1)];
  assert.equal(chooseFlight(member('A', 'X', { prefersDirect: true }), options)!.outbound.stops, 0);
  assert.equal(chooseFlight(member('A', 'X'), options)!.outbound.stops, 1);
});

test('engine: a destination is rejected when one member has no flight, not because of a connection', async () => {
  const { ranked, rejected } = await engine().rank(groupTrip);
  assert.deepEqual(rejected.map((r) => r.candidate.destination), ['Prague']);
  assert.match(rejected[0]!.reason, /Omer has no round trip/);
  assert.ok(ranked.some((a) => a.candidate.destination === 'Lisbon' && a.connectionPenalty > 0));
});

test('engine: a must-attend event keeps only its city, and only flights that land before it', async () => {
  const withEvent = (startsAt: string): TripRequest => ({
    ...soloTrip,
    members: [{ ...soloTrip.members[0]!, events: [{ name: 'Concert', city: 'Rome', startsAt }] }],
  });
  const inTime = await engine().rank(withEvent('2027-10-14T20:00'));
  assert.deepEqual(inTime.ranked.map((a) => a.candidate.destination), ['Rome']);

  const tooEarly = await engine().rank(withEvent('2027-10-14T10:00'));
  assert.equal(tooEarly.ranked.length, 0);
});

test('engine: must-attend events in two cities stop the search', async () => {
  const events = ['Rome', 'Lisbon'].map((city) => ({ name: 'Concert', city, startsAt: '2027-10-15T20:00' }));
  const trip = { ...soloTrip, members: [{ ...soloTrip.members[0]!, events }] };
  await assert.rejects(engine().rank(trip), /different cities/);
});

test('engine: a list is compared as entered, without LLM suggestions or preferred cities', async () => {
  class SilentAdvisor extends MockDestinationAdvisor {
    override async suggest(): Promise<string[]> {
      throw new Error('should not be asked');
    }
  }
  const listEngine = new RankingEngine(new SilentAdvisor(), new MockFlightProvider(), new InMemoryTagStore(), new MockCityLocator());
  const { ranked, rejected } = await listEngine.rank({ ...listTrip, destination: { mode: 'list', cities: ['Rome', 'Lisbon'] } });
  // Noa also prefers Prague, which is not on the list.
  assert.deepEqual([...ranked, ...rejected].map((a) => a.candidate.destination).sort(), ['Lisbon', 'Rome']);

  const single: TripRequest = { ...listTrip, destination: { mode: 'list', cities: ['Rome', 'Rome'] } };
  await assert.rejects(engine().rank(single), /2 to 10/);
});

test('engine: an event outside the list or the fixed city stops the search', async () => {
  const events = [{ name: 'Match', city: 'Bangkok', startsAt: '2027-10-15T20:00' }];
  const members = [{ ...soloTrip.members[0]!, events }];
  const list: TripRequest = { ...soloTrip, members, destination: { mode: 'list', cities: ['Rome', 'Lisbon'] } };
  await assert.rejects(engine().rank(list), /not one of the trip's destinations/);
  await assert.rejects(engine().rank({ ...list, destination: { mode: 'fixed', city: 'Rome' } }), /not one of/);
});

test('dates: a stay that starts on the event day is used only when nothing starts earlier', async () => {
  const starts = async (from: string, maxNights = 3) => {
    const events = [{ name: 'Match', city: 'Lisbon', startsAt: '2027-09-18T20:00' }];
    const dan = member('Dan', 'London', { availability: [{ from, to: '2027-09-21' }], events });
    const candidates = generateCandidates({ ...soloTrip, members: [dan], minNights: 3, maxNights }, ['Lisbon']);
    return candidates.map((candidate) => candidate.dates.from);
  };
  assert.deepEqual(await starts('2027-09-15'), ['2027-09-15', '2027-09-16', '2027-09-17']);
  assert.deepEqual(await starts('2027-09-18'), ['2027-09-18']);
  // With 3 or 4 nights, the 3-night stay that starts on the event day is dropped.
  assert.deepEqual(await starts('2027-09-17', 4), ['2027-09-17', '2027-09-17']);
});

test('engine: a member who lives at the destination needs no flight and loses no points', async () => {
  const { ranked, rejected } = await engine().rank({
    ...soloTrip,
    destination: { mode: 'list', cities: ['Rome', 'Lisbon'] },
    members: [soloTrip.members[0]!, member('Gaia', 'Rome', { availability: soloTrip.members[0]!.availability })],
  });
  const rome = ranked.find((a) => a.candidate.destination === 'Rome')!;
  assert.equal(rome.members[1]!.flight, null);
  assert.equal(rome.members[1]!.flightRatio, 1);
  assert.equal(rome.connectionPenalty, 0);
  // Gaia has no mock flight to Lisbon, so that one is still rejected.
  assert.deepEqual([...new Set(rejected.map((r) => r.candidate.destination))], ['Lisbon']);
});

test('engine: an open destination appears once, with its best dates', async () => {
  const { ranked } = await engine().rank(soloTrip);
  const cities = ranked.map((a) => a.candidate.destination);
  assert.equal(new Set(cities).size, cities.length);
});

test('engine: a fixed destination compares dates only', async () => {
  const { ranked } = await engine().rank({
    ...soloTrip,
    destination: { mode: 'fixed', city: 'Lisbon' },
  });
  assert.deepEqual(ranked.map((a) => a.candidate.destination), ['Lisbon', 'Lisbon', 'Lisbon']);
});

test('invalid LLM tags are rejected, and a tagged destination is not sent to the LLM again', async () => {
  assert.throws(() => parseTags({ interests: { culinary: 'yes' } }), /Invalid destination tags/);

  let calls = 0;
  class CountingAdvisor extends MockDestinationAdvisor {
    override async tag(destination: string) {
      calls++;
      return super.tag(destination);
    }
  }
  const shared = new RankingEngine(new CountingAdvisor(), new MockFlightProvider(), new InMemoryTagStore(), new MockCityLocator());
  await shared.rank(soloTrip);
  const afterFirst = calls;
  await shared.rank(soloTrip);
  assert.equal(calls, afterFirst);
});
