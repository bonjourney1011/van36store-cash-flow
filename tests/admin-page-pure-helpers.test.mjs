// Pure helpers of the owner's page (browser ES modules, no DOM needed): form prefill and the Facebook post.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listingPrefill } from '../assets/js/storefront-form-specs.js';
import { buildFacebookCaption, listingUrl } from '../assets/js/facebook-caption-builder.js';

const listing = {
  trang_thai_dang: 'Đang bán', slug: 'iphone-13-128gb-m0001', tieu_de: 'iPhone 13 128GB Xanh', gia_niem_yet: 14500000,
  gia_may_moi: 18990000, ngoai_hinh: 'Đẹp', pin_pct: 89, nguon_goc: 'VN/A', phu_kien: 'Cáp sạc', bao_hanh_thang: 6,
  mo_ta: '', anh_ids: ['A'.repeat(33), 'B'.repeat(33)]
};
const payload = (entry) => ({ storefront: { stock: [entry], webUrl: 'https://van36store.com/', shopPhone: '0329828288' } });

test('first post: prefill the machine, its cash-book name to rewrite, and its expected price in millions', () => {
  const p = payload({ ma_may: 'M0001', model: 'iPhone 13 128GB', gia_ky_vong: 14000000, listing: null });
  assert.deepEqual(listingPrefill(p, 'M0001'), { ma_may: 'M0001', tieu_de: 'iPhone 13 128GB', gia_niem_yet: '14' });
});

test('editing: every saved field comes back, photos in order, empty fields left out', () => {
  const p = payload({ ma_may: 'M0001', model: 'iPhone 13', gia_ky_vong: 14000000, listing });
  const prefill = listingPrefill(p, 'M0001');
  assert.equal(prefill.gia_niem_yet, '14,5');
  assert.equal(prefill.gia_may_moi, '18,99');
  assert.equal(prefill.pin_pct, '89');
  assert.deepEqual(prefill.anh_ids, listing.anh_ids);
  assert.notEqual(prefill.anh_ids, listing.anh_ids, 'a copy, so removing a photo in the form leaves the payload alone');
  assert.equal('mo_ta' in prefill, false);
});

test('Facebook post: price, saving, facts, link and phone; nothing internal', () => {
  const entry = { ma_may: 'M0001', model: 'iPhone 13', gia_ky_vong: 14000000, gia_san: 13500000, listing };
  const text = buildFacebookCaption(entry, { webUrl: 'https://van36store.com/', shopPhone: '0329828288' });
  assert.match(text, /^📱 iPhone 13 128GB Xanh · 14\.500\.000đ/);
  assert.match(text, /rẻ hơn 4\.490\.000đ/);
  assert.match(text, /Ngoại hình: Đẹp · Pin 89%/);
  assert.match(text, /Bảo hành 6 tháng/);
  assert.match(text, /https:\/\/van36store\.com\/may\/iphone-13-128gb-m0001\//);
  assert.match(text, /0329 828 288 · báo mã M0001/);
  assert.equal(text.includes('13.500.000'), false, 'floor price never in the post');
  assert.equal(text.includes('14.000.000'), false, 'expected price never in the post');
});

test('Facebook post without a shop phone or web link still ends with the machine code', () => {
  const text = buildFacebookCaption({ ma_may: 'M0002', model: 'MacBook Air M1', listing: { ...listing, gia_may_moi: 0, slug: '' } }, { webUrl: '', shopPhone: '' });
  assert.equal(text.includes('http'), false);
  assert.match(text, /Nhắn shop, báo mã M0002$/);
  assert.equal(buildFacebookCaption({ ma_may: 'M0003', model: 'x', listing: null }, {}), '');
});

test('listing link: one slash, slug encoded', () => {
  assert.equal(listingUrl('https://van36store.com', 'a-m0001'), 'https://van36store.com/may/a-m0001/');
  assert.equal(listingUrl('https://van36store.com//', 'a-m0001'), 'https://van36store.com/may/a-m0001/');
  assert.equal(listingUrl('', 'a'), '');
});
