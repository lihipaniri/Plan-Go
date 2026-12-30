import { Member, TripRequest } from '../types';

export function member(name: string, origin: string, overrides: Partial<Member> = {}): Member {
  return {
    id: name.toLowerCase(),
    name,
    origin,
    availability: [{ from: '2027-09-09', to: '2027-09-12' }],
    blockedDates: [],
    prefersDirect: false,
    interests: [],
    pace: null,
    limitations: [],
    preferredCities: [],
    events: [],
    ...overrides,
  };
}

/** Four friends from four cities, open destination. Noa is the worked example from the algorithm document. */
export const groupTrip: TripRequest = {
  members: [
    member('Noa', 'Tel Aviv', {
      interests: ['culinary', 'culture', 'nature'],
      pace: 'balanced',
      limitations: ['vegetarian', 'avoidLongWalks'],
      preferredCities: ['Lisbon', 'Prague'],
    }),
    member('Dan', 'London', { interests: ['nightlife', 'culinary'], pace: 'intensive' }),
    member('Yael', 'Berlin', { interests: ['culture', 'shopping'], pace: 'balanced', prefersDirect: true }),
    member('Omer', 'Paris', {
      availability: [{ from: '2027-09-08', to: '2027-09-14' }],
      blockedDates: ['2027-09-13'],
      interests: ['culinary', 'nightlife'],
      pace: 'relaxed',
      prefersDirect: true,
    }),
  ],
  fixedDestination: null,
  wantsMoreIdeas: true,
  nights: 3,
};

/** One planner with no destination in mind. */
export const soloTrip: TripRequest = {
  members: [
    member('Amir', 'Tel Aviv', {
      availability: [{ from: '2027-10-14', to: '2027-10-18' }],
      interests: ['culinary', 'nightlife'],
    }),
  ],
  fixedDestination: null,
  wantsMoreIdeas: false,
  nights: 3,
};
