import { CityLocator, DestinationAdvisor, FlightProvider, TagStore } from '../providers';
import { Coordinates, DateRange, DestinationTags, FlightOption, INTERESTS, Interest, LIMITATIONS, Limitation, PACES, Pace } from '../types';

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
  Barcelona: tags(['culinary', 'culture', 'nightlife', 'shopping'], ['balanced', 'intensive'], ['vegetarian']),
  Athens: tags(['culinary', 'culture'], ['relaxed', 'balanced'], ['vegetarian']),
  Amsterdam: tags(['culture', 'nightlife'], ['relaxed', 'balanced'], ['vegetarian', 'wheelchair']),
  Tokyo: tags(['culinary', 'culture', 'nightlife', 'shopping'], ['intensive'], ['wheelchair']),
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
  'Tel Aviv': { Rome: [[3.5, 0]], Lisbon: [[5.5, 0], [8, 1]], Bangkok: [[11, 0]], Prague: [[4, 0]], Barcelona: [[4.5, 0]], Athens: [[2, 0]], Amsterdam: [[5, 0]], Tokyo: [[12, 0]] },
  London: { Rome: [[3, 0]], Lisbon: [[5, 0]], Bangkok: [[12, 1]], Prague: [[2, 0]], Barcelona: [[2.5, 0]], Athens: [[4, 0]], Amsterdam: [[1.5, 0]], Tokyo: [[14, 0]] },
  Berlin: { Rome: [[5, 0]], Lisbon: [[4, 1]], Bangkok: [[14, 0], [13, 1]], Prague: [[1.5, 0]], Barcelona: [[3, 0]], Athens: [[3, 0]], Amsterdam: [[1.5, 0]], Tokyo: [[15, 1]] },
  Paris: { Rome: [[3.5, 0]], Lisbon: [[6, 0]], Bangkok: [[11.5, 1]], Barcelona: [[2, 0]], Athens: [[3.5, 0]], Amsterdam: [[1.5, 0]], Tokyo: [[14, 0]] },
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

/** Real, rounded coordinates. */
const COORDINATES: Record<string, Coordinates> = {
  Rome: { lat: 41.9, lon: 12.5 },
  Lisbon: { lat: 38.7, lon: -9.1 },
  Bangkok: { lat: 13.8, lon: 100.5 },
  Prague: { lat: 50.1, lon: 14.4 },
  Barcelona: { lat: 41.4, lon: 2.2 },
  Athens: { lat: 38, lon: 23.7 },
  Amsterdam: { lat: 52.4, lon: 4.9 },
  Tokyo: { lat: 35.7, lon: 139.7 },
  'Tel Aviv': { lat: 32.1, lon: 34.8 },
  London: { lat: 51.5, lon: -0.1 },
  Berlin: { lat: 52.5, lon: 13.4 },
  Paris: { lat: 48.9, lon: 2.4 },
};

export class MockCityLocator implements CityLocator {
  async locate(city: string): Promise<Coordinates | undefined> {
    return COORDINATES[city];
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
