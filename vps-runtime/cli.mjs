// Owner tasks that used to be Sheet menu items. Run inside the container:
//   docker exec van36store-van36store-api-1 node --disable-warning=ExperimentalWarning vps-runtime/cli.mjs <lệnh>
// cai-dat | kiem-tra | tao-link | nhap-xlsx <file> [--ghi-de] | xuat-xlsx <file> | xuat-db <file> | nap-bang-gia [file.json] | gui-thu-email | sao-luu | chay-8h
// Secrets are never printed: the owner link goes by email (or to a chmod-600 file when SMTP is not set).
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { createShopHost } from './shop-host.mjs';
import { xlsxToSheets, sheetsToXlsx } from './xlsx-sheets.mjs';
import { importSheets } from './xlsx-import-check.mjs';
import { writeViewingCopy } from './db-copy-for-viewing.mjs';
import { replaceServicePrices } from './service-price-list.mjs';

process.umask(0o077);

const env = process.env;
const dataDir = env.V36_DATA_DIR || '/data';
const adminUrl = env.V36_ADMIN_URL || 'https://van36store.com/quan-ly/';
const host = createShopHost({ dataDir, env });
const { world } = host;
const [command, ...args] = process.argv.slice(2);

function setConfig(key, value) {
  const sheet = world.data.sheets.get('Config');
  const row = sheet.cells.findIndex((cells, i) => i > 0 && cells && cells[0] === key);
  if (row > 0) sheet.cells[row][1] = value;
}

const commands = {
  'cai-dat': () => world.transaction(() => {
    world.gs.setupSheets();
    world.gs.setupStorefront();
    setConfig('site_url', adminUrl);
    if (env.V36_SHOP_PHONE) setConfig('sdt_shop', env.V36_SHOP_PHONE);
    return world.gs.verifyInstall();
  }).join('\n'),
  'kiem-tra': () => world.transaction(() => world.gs.verifyInstall()).join('\n'),
  'tao-link': async () => {
    const token = world.transaction(() => world.gs.rotateAccessToken_());
    const link = `${adminUrl}#t=${token}`;
    const sent = await host.mailer.send({
      to: env.V36_NOTIFY_EMAIL, subject: '🔑 Link riêng trang quản lý Van36Store',
      text: `Mở link này trên điện thoại 1 lần, trang sẽ tự nhớ. Link cũ đã hết hiệu lực.\n\n${link}\n\nKhông chuyển tiếp email này cho ai.`
    });
    if (sent) return `Đã gửi link mới tới ${env.V36_NOTIFY_EMAIL}. Link cũ hết hiệu lực.`;
    const file = path.join(dataDir, 'private', 'owner-link.txt');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, link + '\n', { mode: 0o600 });
    chmodSync(file, 0o600);
    return `Chưa gửi được email. Link nằm trong ${file} (chỉ chủ VPS đọc được).`;
  },
  'nhap-xlsx': async () => {
    const [file, flag] = args;
    if (!file) throw new Error('Thiếu đường dẫn file .xlsx');
    const tabs = await xlsxToSheets(readFileSync(file));
    return world.transaction(() => importSheets(world, tabs, { overwrite: flag === '--ghi-de', adminUrl })).join('\n');
  },
  'xuat-xlsx': async () => {
    const [file] = args;
    world.transaction(() => {});
    writeFileSync(file, await sheetsToXlsx(world.data.sheets), { mode: 0o600 });
    return `Đã xuất ${file}`;
  },
  // A database copy to open in DBeaver: no tokens or keys, one plain table per tab (May, SoTien...).
  'xuat-db': () => {
    const [file] = args;
    if (!file) throw new Error('Thiếu đường dẫn file .sqlite');
    mkdirSync(path.dirname(file), { recursive: true });
    const views = writeViewingCopy(host.storage, file);
    return `Đã xuất ${file} với các bảng: ${views.join(', ')}`;
  },
  // Services price list from data/bang-gia-dich-vu.json (add-ons sold with a machine are kept).
  'nap-bang-gia': () => {
    const file = args[0] || new URL('../data/bang-gia-dich-vu.json', import.meta.url);
    const list = JSON.parse(readFileSync(file, 'utf8')).dich_vu;
    const count = world.transaction(() => replaceServicePrices(world, list));
    return `Đã nạp ${count} dòng bảng giá. Web cập nhật trong khoảng 2 phút.`;
  },
  'gui-thu-email': async () => ((await host.mailer.send({ to: env.V36_NOTIFY_EMAIL, subject: '✅ Thử email Van36Store', text: 'Email từ VPS đã chạy.' }))
    ? `Đã gửi thử tới ${env.V36_NOTIFY_EMAIL}.` : 'Chưa gửi được: kiểm tra V36_SMTP_USER / V36_SMTP_PASS.'),
  'sao-luu': async () => JSON.stringify(await host.runBackup()),
  'chay-8h': async () => ((await host.runMorningRoutine()) ? 'Đã ghi snapshot và gửi email nhắc.' : 'Đã ghi snapshot, không có việc cần nhắc.')
};

try {
  if (!commands[command]) throw new Error(`Lệnh không có. Dùng: ${Object.keys(commands).join(' | ')}`);
  console.log(await commands[command]());
  host.storage.close();
} catch (err) {
  console.error(`Lỗi: ${err.message}`);
  process.exitCode = 1;
}
