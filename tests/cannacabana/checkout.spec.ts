import { test } from '@playwright/test';
import { PROVINCE_NAMES, ProvinceCode, STORES } from '../../helpers/cannacabana';

/**
 * Checkout fulfilment options (Web-68..82). Read-only: these tests may only open checkout pages;
 * they must never submit an address, payment details or an order.
 *
 * Not automated yet (test.fixme): the cart and checkout pages could not be explored, because
 * Cloudflare answered our automated page loads with HTTP 429 "Verifying your connection" after a
 * few pages. It is also still open whether checkout needs a signed-in customer.
 */
const NOT_EXPLORED =
  'Checkout page not explored yet: Cloudflare returned HTTP 429 "Verifying your connection" to the QA browser. ' +
  'Needs a Cloudflare allowlist rule for the QA user agent/IP, and confirmation whether checkout requires sign-in.';

const noExpressStore = (prov: ProvinceCode) =>
  `No Express Delivery store found in ${PROVINCE_NAMES[prov]}: the web age gate offers no delivery option for any store in this province (checked 2026-12-16). QA to confirm or name a store.`;

type Case = [string, ProvinceCode];
const PICKUP_ONLY: Case[] = [['Web-68', 'AB'], ['Web-69', 'MB'], ['Web-70', 'SK'], ['Web-71', 'ON'], ['Web-72', 'BC']];
const EXPRESS_BOTH: Case[] = [['Web-73', 'AB'], ['Web-74', 'MB'], ['Web-75', 'SK'], ['Web-76', 'ON'], ['Web-77', 'BC']];
const EXPRESS_ADDRESS: Case[] = [['Web-78', 'AB'], ['Web-79', 'MB'], ['Web-80', 'SK'], ['Web-81', 'ON'], ['Web-82', 'BC']];

test.describe('Canna Cabana checkout', { tag: ['@cc', '@smoke', '@checkout'] }, () => {
  for (const [id, prov] of PICKUP_ONLY) {
    const store = STORES[prov].pickupOnly;
    test.fixme(`${id} Checkout ${PROVINCE_NAMES[prov]}: Pickup-only store (${store.name}) offers Pickup as the only fulfilment option`, async () => {}, );
    test.info; // keep linters quiet about unused imports in some setups
  }
  for (const [id, prov] of EXPRESS_BOTH) {
    const store = STORES[prov].express;
    test.fixme(`${id} Checkout ${PROVINCE_NAMES[prov]}: Express Delivery store${store ? ` (${store.name})` : ''} offers Pickup and Express Delivery`, async () => {});
  }
  for (const [id, prov] of EXPRESS_ADDRESS) {
    const store = STORES[prov].express;
    test.fixme(`${id} Checkout ${PROVINCE_NAMES[prov]}: selecting Express Delivery${store ? ` at ${store.name}` : ''} shows street, postal code, city and province fields`, async () => {});
  }
});

export const CHECKOUT_FIXME_REASONS = { NOT_EXPLORED, noExpressStore };
