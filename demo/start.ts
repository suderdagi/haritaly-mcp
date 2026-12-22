/**
 * Opens the server in the MCP Inspector, a web page for trying MCP servers by hand, with sample places
 * instead of a real account. Run it with: npm run demo
 */
import { spawn } from 'node:child_process';
import { DEMO_ACCOUNT, startFakeHaritaly } from './fake-haritaly.ts';

const api = await startFakeHaritaly();
const settings = {
  HARITALY_API_URL: api.url,
  HARITALY_EMAIL: DEMO_ACCOUNT.email,
  HARITALY_PASSWORD: DEMO_ACCOUNT.password,
};
const env = Object.entries(settings).map(([name, value]) => `-e ${name}=${value}`);

const inspector = spawn(`npx -y @modelcontextprotocol/inspector ${env.join(' ')} node src/index.ts`, {
  shell: true,
  stdio: 'inherit',
});
inspector.on('exit', (code) => process.exit(code ?? 0));
