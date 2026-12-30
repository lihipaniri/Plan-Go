import { Coordinates, DateRange, DestinationTags, FlightOption, Member } from './types';

/** The LLM side: it describes destinations and never computes a score. */
export interface DestinationAdvisor {
  suggest(members: Member[]): Promise<string[]>;
  /** Raw model output. It is validated in code before use. */
  tag(destination: string): Promise<unknown>;
}

/** Round-trip search. Returns direct flights and flights with one stop, and nothing if a direction has no flight. */
export interface FlightProvider {
  search(origin: string, destination: string, dates: DateRange): Promise<FlightOption[]>;
}

/** Where a city is. Used to estimate flight times without a flight search. */
export interface CityLocator {
  locate(city: string): Promise<Coordinates | undefined>;
}

/** Destinations that were already tagged are not sent to the model again. */
export interface TagStore {
  get(destination: string): Promise<DestinationTags | undefined>;
  save(destination: string, tags: DestinationTags): Promise<void>;
}
