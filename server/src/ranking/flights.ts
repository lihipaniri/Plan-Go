import { RoundTrip } from './types';

export function totalHours({ outbound, inbound }: RoundTrip): number {
  return outbound.durationHours + inbound.durationHours;
}

/** A stop in either direction makes the round trip a connecting one. */
export function hasConnection({ outbound, inbound }: RoundTrip): boolean {
  return outbound.stops > 0 || inbound.stops > 0;
}
