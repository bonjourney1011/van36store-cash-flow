// Entry point of the shop service on the VPS (container van36store-api).
// Environment (~/van36store/api.env, chmod 600, never committed):
//   V36_DATA_DIR (/data)   V36_ADMIN_DIR (/app/admin)   V36_PORT (8080)
//   V36_BUILD_KEY          key shared with the website service
//   V36_NOTIFY_EMAIL       owner's address (reminders, new customer requests, owner link)
//   V36_BACKUP_EMAIL       where the nightly Excel goes (default: V36_NOTIFY_EMAIL)
//   V36_SMTP_USER / V36_SMTP_PASS   Gmail address + app password used to send
//   V36_SMTP_FROM          sender shown (e.g. support@van36store.com, once verified in that Gmail)
import { createShopHost } from './shop-host.mjs';
import { createShopServer } from './http-server.mjs';

// The database and backups hold the owner token and the VPS key: readable by the service user only.
process.umask(0o077);
process.on('unhandledRejection', (err) => console.error(`unhandled: ${err && err.message}`));

const env = process.env;
const host = createShopHost({ dataDir: env.V36_DATA_DIR || '/data', env });
const started = new Date().toISOString();
const server = createShopServer(host, {
  adminDir: env.V36_ADMIN_DIR || '/app/admin',
  execKey: env.V36_BUILD_KEY || '',
  health: () => ({ started, ...host.health() })
});
server.requestTimeout = 60_000;
server.headersTimeout = 20_000;
const stopScheduler = host.startScheduler();
server.listen(Number(env.V36_PORT || 8080), () => console.log(`shop service on :${server.address().port}, smtp=${host.mailer.configured}`));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    stopScheduler();
    server.close(() => { host.storage.close(); process.exit(0); });
  });
}
