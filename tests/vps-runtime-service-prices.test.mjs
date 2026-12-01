// The services price list file replaces the price rows of tab DichVu, keeps the add-ons, and reaches the catalog.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installedShop } from './installed-shop-fixture.mjs';
import { replaceServicePrices } from '../vps-runtime/service-price-list.mjs';

const priceFile = JSON.parse(readFileSync(new URL('../data/bang-gia-dich-vu.json', import.meta.url), 'utf8'));

test('the price list file loads into the catalog, add-ons stay, loading twice does not duplicate', () => {
  const { w, buildKey } = installedShop();
  assert.equal(replaceServicePrices(w, priceFile.dich_vu), 13);
  assert.equal(replaceServicePrices(w, priceFile.dich_vu), 13);
  const catalog = w.get({ view: 'catalog', k: buildKey }).catalog;
  assert.deepEqual([...catalog.services.map((s) => s.label)], ['Thay pin', 'Thay màn', 'Dán cường lực', 'Giao sạc tận nhà']);
  assert.equal(catalog.services[0].rows[0].name, 'iPhone 11');
  assert.equal(catalog.services[0].rows[0].price, 650000);
  assert.equal(catalog.addons[0].id, 'pin-tron-doi', 'the lifetime battery add-on is untouched');
});

test('a bad price list is refused before anything changes', () => {
  const { w } = installedShop();
  const before = JSON.stringify(w.rows('DichVu'));
  assert.throws(() => replaceServicePrices(w, [{ nhom: 'Thay pin', dong_may: 'iPhone 11', gia: 0 }]), /giá phải là số/);
  assert.equal(JSON.stringify(w.rows('DichVu')), before);
});
