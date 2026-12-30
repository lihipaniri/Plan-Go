/** All tunable numbers in one place. They are a proposal, to be checked on test scenarios. */
export const WEIGHTS = {
  /** Algorithm 1: how a member's fit is built. */
  fit: { interests: 0.7, pace: 0.15, limitations: 0.15 },
  /** Algorithm 1: how preferred cities change the fit. */
  city: { fit: 0.8, city: 0.2 },
  /** Algorithm 2: group trip. */
  group: { fit: 0.7, travel: 0.15, fairness: 0.15 },
  /** Algorithm 2: single planner, no fairness. */
  solo: { fit: 0.8, travel: 0.2 },
  connection: { penalty: 0.1, acceptsStops: 0.5, prefersDirect: 1 },
} as const;

export const LIMITS = {
  /** Cities the organizer can enter in a list. */
  listedDestinations: 10,
  /** Suggestions used from one LLM answer. */
  suggestions: 20,
  /** Destinations that get a flight search. */
  searchedDestinations: 5,
  /** Destination and date pairs in one search. */
  candidates: 30,
} as const;

/** A rough one-way flight time, used only to choose which destinations to search. */
export const FLIGHT_ESTIMATE = { kmPerHour: 800, fixedHours: 0.7 } as const;

export interface WeightedPart {
  weight: number;
  /** null = nothing was chosen, so the part is left out. */
  value: number | null;
}

/** Weighted average that skips missing parts and divides by the weights that remain. */
export function weightedAverage(parts: WeightedPart[]): number | null {
  let sum = 0;
  let total = 0;
  for (const { weight, value } of parts) {
    if (value === null) continue;
    sum += weight * value;
    total += weight;
  }
  return total === 0 ? null : sum / total;
}

export function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
