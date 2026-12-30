import { FlightOption } from './types';

export function totalHours({ outbound, inbound }: FlightOption): number {
  return outbound.durationHours + inbound.durationHours;
}

/** A stop in either direction makes the round trip a connecting one. */
export function hasConnection({ outbound, inbound }: FlightOption): boolean {
  return outbound.stops > 0 || inbound.stops > 0;
}
