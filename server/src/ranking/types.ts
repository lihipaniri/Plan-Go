export const INTERESTS = ['culinary', 'culture', 'nightlife', 'nature', 'shopping', 'casino'] as const;
export const PACES = ['relaxed', 'balanced', 'intensive'] as const;
export const LIMITATIONS = ['avoidLongWalks', 'wheelchair', 'vegetarian', 'withChildren'] as const;

export type Interest = (typeof INTERESTS)[number];
export type Pace = (typeof PACES)[number];
export type Limitation = (typeof LIMITATIONS)[number];

/** Calendar date, YYYY-MM-DD. */
export type IsoDate = string;
/** Local time at the destination, YYYY-MM-DDTHH:mm. */
export type LocalDateTime = string;

export interface DateRange {
  from: IsoDate;
  to: IsoDate;
}

export interface MustAttendEvent {
  name: string;
  city: string;
  startsAt: LocalDateTime;
}

export interface Member {
  id: string;
  name: string;
  origin: string;
  /** The dates the member is free. Every other date is unavailable. */
  availability: DateRange[];
  /** A preference, not a hard constraint: a connection costs points but does not disqualify. */
  prefersDirect: boolean;
  interests: Interest[];
  pace: Pace | null;
  limitations: Limitation[];
  /** Raises the fit. Adds destinations only when the trip's destination is open. */
  preferredCities: string[];
  events: MustAttendEvent[];
}

/** Chosen when the trip is created: the system suggests, a list of cities to compare, or one city. */
export type DestinationChoice =
  | { mode: 'open' }
  | { mode: 'list'; cities: string[] }
  | { mode: 'fixed'; city: string };

/** A trip ends up with exactly one destination. */
export interface TripRequest {
  members: Member[];
  destination: DestinationChoice;
  /** The range of trip lengths the organizer accepts. Length does not affect the score. */
  minNights: number;
  maxNights: number;
}

/** Yes/no tags the LLM gives a destination. */
export interface DestinationTags {
  interests: Record<Interest, boolean>;
  paces: Record<Pace, boolean>;
  limitations: Record<Limitation, boolean>;
}

export interface Candidate {
  destination: string;
  dates: DateRange;
}

export interface FlightLeg {
  stops: number;
  /** Includes the wait at a connection. */
  durationHours: number;
}

/** The ranking counts both directions. */
export interface RoundTrip {
  outbound: FlightLeg;
  inbound: FlightLeg;
}

export interface FlightOption extends RoundTrip {
  /** When the outbound flight lands. */
  arrivesAt: LocalDateTime;
}

export interface MemberFlight {
  member: Member;
  /** null when the destination is the member's own city, so no flight is needed. */
  flight: FlightOption | null;
}

/** A candidate that passed the filter, with the flight chosen for each member. */
export interface FeasibleCandidate {
  candidate: Candidate;
  flights: MemberFlight[];
}

export interface RejectedCandidate {
  candidate: Candidate;
  reason: string;
}

export interface Coordinates {
  lat: number;
  lon: number;
}

/** A possible destination that was left out before the flight search. */
export interface UncheckedDestination {
  destination: string;
  estimatedScore: number;
  reason: string;
}

export interface MemberResult {
  memberId: string;
  name: string;
  /** 0..1, or null when the member chose no preferences at all. */
  fit: number | null;
  flight: RoundTrip | null;
  /** 1 when no flight is needed. Otherwise: the member's shortest round trip among the candidates / the round trip to this one. */
  flightRatio: number;
}

/** Every number behind a score, so the screen and the explainer can show why. */
export interface RankedAlternative<C = Candidate> {
  candidate: C;
  score: number;
  fit: number | null;
  travel: number;
  /** null in a single-planner trip. */
  fairness: number | null;
  connectionPenalty: number;
  members: MemberResult[];
}

export interface RankingResult {
  ranked: RankedAlternative[];
  rejected: RejectedCandidate[];
  notChecked: UncheckedDestination[];
}
