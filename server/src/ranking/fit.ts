import { DestinationTags, Member } from './types';
import { WEIGHTS, weightedAverage } from './weights';

function shareMatched<K extends string>(chosen: K[], tags: Record<K, boolean>): number | null {
  if (chosen.length === 0) return null;
  return chosen.filter((key) => tags[key]).length / chosen.length;
}

/** Algorithm 1: how well a destination fits one member, 0..1. null = the member chose nothing. */
export function memberFit(member: Member, destination: string, tags: DestinationTags): number | null {
  const base = weightedAverage([
    { weight: WEIGHTS.fit.interests, value: shareMatched(member.interests, tags.interests) },
    { weight: WEIGHTS.fit.pace, value: member.pace === null ? null : Number(tags.paces[member.pace]) },
    { weight: WEIGHTS.fit.limitations, value: shareMatched(member.limitations, tags.limitations) },
  ]);
  const city = member.preferredCities.length === 0 ? null : Number(member.preferredCities.includes(destination));
  return weightedAverage([
    { weight: WEIGHTS.city.fit, value: base },
    { weight: WEIGHTS.city.city, value: city },
  ]);
}
