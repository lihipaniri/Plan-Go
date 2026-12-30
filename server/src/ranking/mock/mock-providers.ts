import { DestinationAdvisor, FlightProvider, TagStore } from '../providers';
import { DateRange, DestinationTags, FlightOption, INTERESTS, Interest, LIMITATIONS, Limitation, PACES, Pace } from '../types';

// Illustrative data only. These are not real flight times or real LLM answers.

function flags<K extends string>(keys: readonly K[], on: K[]): Record<K, boolean> {
  return Object.fromEntries(keys.map((key) => [key, on.includes(key)])) as Record<K, boolean>;
}

function tags(interests: Interest[], paces: Pace[], limitations: Limitation[]): DestinationTags {
  return {
    interests: flags(INTERESTS, interests),
    paces: flags(PACES, paces),
    limitations: flags(LIMITATIONS, limitations),
  };
}

const TAGS: Record<string, DestinationTags> = {
  Rome: tags(['culinary', 'culture', 'shopping'], ['balanced', 'intensive'], ['vegetarian', 'withChildren']),
  Lisbon: tags(['culinary', 'culture', 'nightlife'], ['relaxed', 'balanced'], ['vegetarian', 'withChildren']),
  Bangkok: tags(['culinary', 'culture', 'nightlife', 'nature', 'shopping'], ['balanced', 'intensive'], ['vegetarian']),
  Prague: tags(['culture', 'nightlife', 'casino'], ['relaxed', 'balanced'], ['withChildren']),
};

export class MockDestinationAdvisor implements DestinationAdvisor {
  async suggest(): Promise<string[]> {
    return Object.keys(TAGS);
  }

  async tag(destination: string): Promise<unknown> {
    return TAGS[destination];
  }
}

type MockFlight = [durationHoursEachWay: number, stops: number];

// Origin -> destination -> flights. Paris has no flight to Prague, to show a rejected candidate.
const FLIGHTS: Record<string, Record<string, MockFlight[]>> = {
  'Tel Aviv': { Rome: [[3.5, 0]], Lisbon: [[5.5, 0], [8, 1]], Bangkok: [[11, 0]], Prague: [[4, 0]] },
  London: { Rome: [[3, 0]], Lisbon: [[5, 0]], Bangkok: [[12, 1]], Prague: [[2, 0]] },
  Berlin: { Rome: [[5, 0]], Lisbon: [[4, 1]], Bangkok: [[14, 0], [13, 1]], Prague: [[1.5, 0]] },
  Paris: { Rome: [[3.5, 0]], Lisbon: [[6, 0]], Bangkok: [[11.5, 1]] },
};

export class MockFlightProvider implements FlightProvider {
  /** Every mock flight lands at noon on the first day, and the way back takes as long as the way there. */
  async search(origin: string, destination: string, dates: DateRange): Promise<FlightOption[]> {
    const flights = FLIGHTS[origin]?.[destination] ?? [];
    return flights.map(([durationHours, stops]) => ({
      outbound: { durationHours, stops },
      inbound: { durationHours, stops },
      arrivesAt: `${dates.from}T12:00`,
    }));
  }
}

/** Stands in for the database table. */
export class InMemoryTagStore implements TagStore {
  private readonly tags = new Map<string, DestinationTags>();

  async get(destination: string): Promise<DestinationTags | undefined> {
    return this.tags.get(destination);
  }

  async save(destination: string, tags: DestinationTags): Promise<void> {
    this.tags.set(destination, tags);
  }
}
