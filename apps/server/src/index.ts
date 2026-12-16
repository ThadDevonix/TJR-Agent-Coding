import { createApp } from './app.js';
const { app } = await createApp();
await app.listen({ host: '127.0.0.1', port: Number(process.env.PORT) || 4317 });
console.log('TJR Agent Studio API: http://127.0.0.1:' + (process.env.PORT || 4317));
let closing = false;
const close = async () => {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);
