import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { createApp } from './app.js';
const lan = process.env.STUDIO_LAN === '1';
const port = Number(process.env.PORT) || 4317;
const privateIPv4 = (address: string) =>
  /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(address);
const hosts = Object.values(networkInterfaces())
  .flatMap((entries) => entries ?? [])
  .filter((entry) => entry.family === 'IPv4' && !entry.internal && privateIPv4(entry.address))
  .map((entry) => entry.address);
if (lan && !hosts.length) throw new Error('No private LAN IPv4 address found');
const password = lan ? randomBytes(12).toString('hex') : undefined;
const { app } = await createApp({ lanAccess: password ? { hosts, password } : undefined });
await app.listen({ host: lan ? '0.0.0.0' : '127.0.0.1', port });
console.log(`TJR Agent Studio: http://127.0.0.1:${port}`);
if (lan) {
  for (const host of hosts) console.log(`LAN: http://${host}:${port}`);
  console.log(`Temporary LAN login — username: studio / password: ${password}`);
  console.log(
    'Use a trusted private Wi-Fi network. HTTP does not encrypt traffic. Do not port-forward this service.',
  );
}
let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);
