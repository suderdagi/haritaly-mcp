import type { Place } from './haritaly.ts';

/** A place as the AI reads it: a few short lines with what helps to answer a question, and nothing else. */
export function describePlace(place: Place, myId: number): string {
  const mine = place.user.id === myId;
  const order = [place.favoriteFood, place.favoriteDrink].filter(Boolean).join(', ');
  const { count, lastAt } = place.revisits;

  const lines = [
    `${place.name} (id ${place.id})`,
    place.category && `Category: ${place.category}`,
    place.distance !== undefined && `Distance: ${place.distance} m`,
    (place.address || place.city) && `Where: ${[place.address, place.city].filter(Boolean).join(', ')}`,
    order && `What to order: ${order}`,
    place.notes && `Note: "${place.notes}"`,
    `Saved by: ${mine ? 'the user' : personName(place.user)}${place.isPrivate ? ' (private)' : ''}`,
    count > 0 && `Went back: ${counted(count, 'time')}${lastAt ? `, last on ${lastAt.slice(0, 10)}` : ''}`,
    `Map: https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`,
  ];

  return lines
    .filter(Boolean)
    .map((line) => oneLine(String(line)))
    .join('\n');
}

/** A list of places. A long one is cut, so a single answer doesn't fill up the conversation. */
export function describePlaces(places: Place[], myId: number, { limit = 40 } = {}): string {
  if (places.length === 0) return 'No places found.';

  const shown = places.slice(0, limit).map((place) => describePlace(place, myId));
  const heading =
    places.length > limit
      ? `Showing ${limit} of ${places.length} places. Narrow the search to see the others.`
      : counted(places.length, 'place');
  return [heading, ...shown].join('\n\n');
}

function personName(user: Place['user']): string {
  return [user.firstName, user.username && `(@${user.username})`].filter(Boolean).join(' ') || 'someone the user follows';
}

/** "1 place", "3 places" */
function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Keeps what people typed on its own line, so a note can't pass for another field, such as "Saved by". */
function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
