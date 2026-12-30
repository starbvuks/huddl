/** One person, whichever room they are in: a seat has another id in each room, the soul stays the same. */
export const soul = (t, seat) => seat.soul ?? `${t.id.slice(0, 8)}-${seat.id}`;
