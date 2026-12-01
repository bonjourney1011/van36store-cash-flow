// The tests run the real .gs files on the same Google-service stand-ins the VPS uses (vps-runtime/),
// kept in memory here. See vps-runtime/apps-script-world.mjs.
// On the VPS the owner's address comes from V36_NOTIFY_EMAIL; tests use a fake one.
process.env.V36_NOTIFY_EMAIL = process.env.V36_NOTIFY_EMAIL || 'owner@example.test';
export { createAppsScriptWorld } from '../vps-runtime/apps-script-world.mjs';
