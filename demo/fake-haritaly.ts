/**
 * A stand-in for the Haritaly API with a few sample places in memory. The demo and the tests run
 * against it, so neither needs an account or an internet connection.
 */
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { NewPlace, Place } from '../src/haritaly.ts';

export const DEMO_ACCOUNT = { email: 'demo@example.com', password: 'haritaly-demo' };

const me = { id: 1, username: 'demo', firstName: 'Demo' };
const ayse = { id: 2, username: 'ayse', firstName: 'Ayşe' };
const mert = { id: 3, username: 'mert', firstName: 'Mert' };

const empty = { category: null, address: null, city: null, notes: null, favoriteFood: null, favoriteDrink: null };
const base = { ...empty, city: 'İstanbul', isPrivate: false, revisits: { count: 0, lastAt: null } };

const SAMPLE_PLACES: Place[] = [
  { ...base, id: 1, user: me, name: 'Karaköy Güllüoğlu', category: 'Restaurant', latitude: 41.0225, longitude: 28.9779, favoriteFood: 'Fıstıklı baklava', notes: 'Go early, it gets crowded.', revisits: { count: 3, lastAt: '2026-12-05T10:00:00.000Z' } },
  { ...base, id: 2, user: me, name: 'Maçka Parkı', category: 'Park', latitude: 41.0446, longitude: 28.9936, notes: 'Quiet and green, good for a Sunday walk.', isPrivate: true },
  { ...base, id: 3, user: me, name: 'Kuğulu Park', category: 'Park', city: 'Ankara', latitude: 39.9017, longitude: 32.8612 },
  { ...base, id: 4, user: ayse, name: 'Kronotrop', category: 'Cafe', latitude: 41.0315, longitude: 28.9822, favoriteFood: 'Cheesecake', favoriteDrink: 'Filtre kahve', notes: 'Sessiz, çalışmak için ideal.' },
  { ...base, id: 5, user: ayse, name: 'Moda Sahili', category: 'Park', latitude: 40.9809, longitude: 29.0254, notes: 'Gün batımında yürüyüş için en güzel yer.' },
  { ...base, id: 6, user: mert, name: 'Galata Kulesi', category: 'Attraction', latitude: 41.0256, longitude: 28.9741, notes: 'Gün batımından önce git, sıra kısalıyor.' },
];

export async function startFakeHaritaly(port = 0) {
  const places = structuredClone(SAMPLE_PLACES);
  const stats = { signIns: 0, requests: 0 };
  let validToken = '';

  const server = createServer(async (req, res) => {
    const send = (status: number, answer: object) => {
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    };
    const ok = (data: unknown, status = 200) => send(status, { success: true, data });
    const fail = (status: number, error: string) => send(status, { success: false, error });

    const url = new URL(req.url ?? '/', 'http://localhost');
    const params = url.searchParams;
    const inCategory = (place: Place) => !params.has('category') || place.category === params.get('category');

    if (url.pathname === '/auth/login') {
      stats.signIns++;
      const { email, password } = await readJson<typeof DEMO_ACCOUNT>(req);
      if (email !== DEMO_ACCOUNT.email || password !== DEMO_ACCOUNT.password) {
        return fail(401, 'Invalid email or password');
      }
      validToken = `token-${stats.signIns}`;
      return ok({ token: validToken, user: me });
    }

    stats.requests++;
    if (req.headers.authorization !== `Bearer ${validToken}`) return fail(401, 'Invalid or expired token');

    if (req.method === 'GET' && url.pathname === '/places') {
      return ok(places.filter((place) => place.user.id === me.id && inCategory(place)));
    }

    if (req.method === 'POST' && url.pathname === '/places') {
      const input = await readJson<NewPlace>(req);
      const place: Place = { ...base, city: null, ...input, id: places.length + 1, user: me };
      places.push(place);
      return ok(place, 201);
    }

    if (url.pathname === '/places/search') {
      const text = (params.get('q') ?? '').toLocaleLowerCase('tr');
      const matches = (place: Place) =>
        [place.name, place.address, place.city, place.favoriteFood, place.favoriteDrink].some((field) =>
          field?.toLocaleLowerCase('tr').includes(text),
        );
      return ok(places.filter(matches));
    }

    if (url.pathname === '/places/nearby') {
      const [lat, lng, radius] = ['lat', 'lng', 'radius'].map((name) => Number(params.get(name))) as [number, number, number];
      const nearby = places
        .filter((place) => place.user.id !== me.id && inCategory(place))
        .map((place) => ({ ...place, distance: metersBetween(lat, lng, place.latitude, place.longitude) }))
        .filter((place) => place.distance <= radius)
        .sort((a, b) => a.distance - b.distance);
      return ok(nearby);
    }

    const visit = url.pathname.match(/^\/places\/(\d+)\/visits$/);
    if (req.method === 'POST' && visit) {
      const place = places.find(({ id }) => id === Number(visit[1]));
      if (!place) return fail(404, 'Place not found');
      if (place.user.id !== me.id) return fail(403, 'You can only change your own places');
      const today = new Date().toISOString();
      if (place.revisits.lastAt?.slice(0, 10) === today.slice(0, 10)) return fail(409, 'This visit is already counted');
      place.revisits = { count: place.revisits.count + 1, lastAt: today };
      return ok(place, 201);
    }

    return fail(404, 'Not found');
  });

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stats,
    /** Makes every token given so far invalid, as if 7 days had passed. */
    expireTokens: () => (validToken = 'expired'),
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  let text = '';
  for await (const chunk of req) text += chunk;
  return JSON.parse(text);
}

/** Close enough for a city: treats the earth as flat between the two points. */
function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const metersPerDegree = 111_320;
  const squeeze = Math.cos((lat1 * Math.PI) / 180);
  return Math.round(Math.hypot((lat2 - lat1) * metersPerDegree, (lng2 - lng1) * metersPerDegree * squeeze));
}
