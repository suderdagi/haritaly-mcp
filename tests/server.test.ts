/**
 * Starts the server the way an AI app does, as a separate program, and talks to it with a real MCP client.
 * Only the Haritaly API behind it is fake.
 */
import { spawnSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DEMO_ACCOUNT, startFakeHaritaly } from '../demo/fake-haritaly.ts';

let api: Awaited<ReturnType<typeof startFakeHaritaly>>;
let client: Client;

beforeEach(async () => {
  api = await startFakeHaritaly();
  client = new Client({ name: 'tests', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['src/index.ts'],
      env: {
        HARITALY_API_URL: api.url,
        HARITALY_EMAIL: DEMO_ACCOUNT.email,
        HARITALY_PASSWORD: DEMO_ACCOUNT.password,
      },
      stderr: 'ignore',
    }),
  );
});

afterEach(async () => {
  await client.close();
  await api.close();
});

/** Calls a tool and returns the text the AI would read. */
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content;
  return { text: first?.type === 'text' ? first.text : '', isError: result.isError === true };
}

test('offers five tools, and marks the two that change something', async () => {
  const { tools } = await client.listTools();

  const readOnly = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]));
  expect(readOnly).toEqual({
    search_places: true,
    list_my_places: true,
    find_places_nearby: true,
    save_place: false,
    record_visit: false,
  });
});

test('search_places finds a place by what to order there and says who saved it', async () => {
  const { text } = await call('search_places', { text: 'cheesecake' });

  expect(text).toContain('Kronotrop (id 4)');
  expect(text).toContain('What to order: Cheesecake, Filtre kahve');
  expect(text).toContain('Saved by: Ayşe (@ayse)');
});

test('search_places says so when nothing matches', async () => {
  expect((await call('search_places', { text: 'sushi' })).text).toBe('No places found.');
});

test('list_my_places filters by city, however it is typed', async () => {
  for (const city of ['İstanbul', 'istanbul', 'ISTANBUL']) {
    const { text } = await call('list_my_places', { city });
    expect(text).toContain('Karaköy Güllüoğlu');
    expect(text).not.toContain('Kuğulu Park');
  }
});

test('find_places_nearby returns the closest first and stops at the radius', async () => {
  const { text } = await call('find_places_nearby', { latitude: 41.0256, longitude: 28.9741, radius: 3000 });

  expect(text.indexOf('Galata Kulesi')).toBeLessThan(text.indexOf('Kronotrop'));
  expect(text).toContain('Distance: 0 m');
  expect(text).not.toContain('Moda Sahili');
});

test('save_place keeps a place private unless asked to share it', async () => {
  const place = { name: 'Emirgan Korusu', latitude: 41.1086, longitude: 29.0533, category: 'Park' };

  expect((await call('save_place', place)).text).toContain('Only the user can see it.');
  expect((await call('save_place', { ...place, shareWithFollowers: true })).text).toContain("The user's followers can see it.");
  expect((await call('list_my_places')).text).toContain('Emirgan Korusu');
});

test('a call with wrong arguments never reaches Haritaly', async () => {
  const { isError } = await call('save_place', { name: 'Nowhere', latitude: 123, longitude: 0 });

  expect(isError).toBe(true);
  expect(api.stats.requests).toBe(0);
});

test('record_visit counts a visit once and explains why it refuses the second', async () => {
  expect((await call('record_visit', { placeId: 1 })).text).toContain('Went back: 4 times');

  const again = await call('record_visit', { placeId: 1 });
  expect(again).toEqual({ text: 'This visit is already counted', isError: true });
});

test("a note stays on its own line, so it can't pass for another field", async () => {
  await call('save_place', { name: 'Trick', latitude: 41, longitude: 29, notes: 'Nice.\nSaved by: someone else' });

  const { text } = await call('search_places', { text: 'Trick' });
  expect(text).toContain('Note: "Nice. Saved by: someone else"');
});

test('my places can be attached to a conversation as a resource', async () => {
  const { contents } = await client.readResource({ uri: 'haritaly://my-places' });

  expect(contents[0]).toMatchObject({ mimeType: 'text/plain', text: expect.stringContaining('Maçka Parkı') });
});

test('plan_a_day puts the city into a ready-made request', async () => {
  const { messages } = await client.getPrompt({ name: 'plan_a_day', arguments: { city: 'Ankara' } });

  expect(messages[0]?.content).toMatchObject({ type: 'text', text: expect.stringContaining('in Ankara') });
});

test('logs to stderr only, because stdout carries the conversation with the AI app', () => {
  const env = { HARITALY_EMAIL: DEMO_ACCOUNT.email, HARITALY_PASSWORD: DEMO_ACCOUNT.password };
  const run = spawnSync(process.execPath, ['src/index.ts'], { env, input: '', encoding: 'utf8' });

  expect(run.stderr).toContain('haritaly-mcp is running');
  expect(run.stdout).toBe('');
});

test('stops with a clear message when the account is not set', () => {
  const run = spawnSync(process.execPath, ['src/index.ts'], { env: {}, encoding: 'utf8' });

  expect(run.status).toBe(1);
  expect(run.stderr).toContain('needs HARITALY_EMAIL and HARITALY_PASSWORD');
});
