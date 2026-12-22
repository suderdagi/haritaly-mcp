#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { HaritalyClient } from './haritaly.ts';
import { createServer } from './server.ts';

const { HARITALY_EMAIL, HARITALY_PASSWORD, HARITALY_API_URL = 'https://haritaly.vercel.app/api' } = process.env;

if (!HARITALY_EMAIL || !HARITALY_PASSWORD) {
  console.error('haritaly-mcp needs HARITALY_EMAIL and HARITALY_PASSWORD. See the README for how to set them.');
  process.exit(1);
}

const haritaly = new HaritalyClient({ apiUrl: HARITALY_API_URL, email: HARITALY_EMAIL, password: HARITALY_PASSWORD });

// The AI app starts this program and talks to it over stdin and stdout.
// stdout belongs to that conversation, so logs go to stderr.
serveStdio(() => createServer(haritaly));
console.error('haritaly-mcp is running');
