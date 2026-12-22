import { afterEach, beforeEach, expect, test } from 'vitest';
import { DEMO_ACCOUNT, startFakeHaritaly } from '../demo/fake-haritaly.ts';
import { HaritalyClient } from '../src/haritaly.ts';

let api: Awaited<ReturnType<typeof startFakeHaritaly>>;

beforeEach(async () => {
  api = await startFakeHaritaly();
});

afterEach(() => api.close());

const signedIn = (overrides = {}) => new HaritalyClient({ apiUrl: api.url, ...DEMO_ACCOUNT, ...overrides });

test('signs in once, even when several requests start together', async () => {
  const haritaly = signedIn();

  await Promise.all([haritaly.myPlaces(), haritaly.searchPlaces('Moda'), haritaly.userId()]);

  expect(api.stats.signIns).toBe(1);
});

test('signs in again when the token runs out, and the request still succeeds', async () => {
  const haritaly = signedIn();
  await haritaly.myPlaces();
  api.expireTokens();

  const places = await haritaly.myPlaces();

  expect(places).toHaveLength(3);
  expect(api.stats.signIns).toBe(2);
});

test('does not try a wrong password again, so the account is not locked', async () => {
  const haritaly = signedIn({ password: 'wrong' });

  for (let i = 0; i < 3; i++) {
    await expect(haritaly.myPlaces()).rejects.toThrow('did not accept the email or password');
  }

  expect(api.stats.signIns).toBe(1);
});

test('recovers after Haritaly was unreachable', async () => {
  const port = Number(new URL(api.url).port);
  const haritaly = signedIn();
  await api.close();
  await expect(haritaly.myPlaces()).rejects.toThrow('Could not reach Haritaly');

  api = await startFakeHaritaly(port);

  expect(await haritaly.myPlaces()).toHaveLength(3);
});

test('passes on the reason Haritaly gives for refusing something', async () => {
  const galataKulesi = 6; // Mert's place, not the user's

  await expect(signedIn().recordVisit(galataKulesi)).rejects.toThrow('You can only change your own places');
});
