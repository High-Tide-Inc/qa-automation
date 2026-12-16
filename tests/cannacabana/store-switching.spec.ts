import { test, expect } from '@playwright/test';
import {
  PROVINCE_NAMES, ProvinceCode, STORES, addFirstProductToCart, cartItemCount, enterStore,
  openHeaderStoreSelector, openStoreLocator, shopNowFromLocator, switchStoreBy,
} from '../../helpers/cannacabana';

/**
 * Store switching (Web-58..67). Adds one product to the cart (allowed on production),
 * switches store and checks the cart is emptied. No checkout.
 */
const HEADER_CASES: [string, ProvinceCode][] = [
  ['Web-58', 'AB'], ['Web-59', 'MB'], ['Web-60', 'SK'], ['Web-61', 'ON'], ['Web-62', 'BC'],
];
const PAGE_CASES: [string, ProvinceCode][] = [
  ['Web-63', 'AB'], ['Web-64', 'MB'], ['Web-65', 'SK'], ['Web-66', 'ON'], ['Web-67', 'BC'],
];

test.describe('Canna Cabana store switching', { tag: ['@cc', '@smoke', '@store-switching'] }, () => {
  for (const [id, prov] of HEADER_CASES) {
    const { pickupOnly: start, switchTo: target } = STORES[prov];
    test(`${id} Store switching ${PROVINCE_NAMES[prov]}: switching store with the header store selector clears the cart`, async ({ page }) => {
      test.setTimeout(240_000);
      test.info().annotations.push({ type: 'store', description: `${start.name} (${start.id}) -> ${target.name} (${target.id})` });
      await enterStore(page, prov, start.id);
      expect(await addFirstProductToCart(page), 'items in cart before switching').toBeGreaterThan(0);

      const modal = await openHeaderStoreSelector(page);
      // The store card is the innermost element holding both the store name and a "Shop Here" button.
      const card = modal
        .locator('li, div')
        .filter({ hasText: target.name })
        .filter({ has: page.getByRole('button', { name: /shop here/i }) })
        .last();
      await expect(card, `${target.name} offered in the header store selector`).toBeVisible();
      await switchStoreBy(page, card.getByRole('button', { name: /shop here/i }).first(), target.id);

      await expect.poll(() => cartItemCount(page), { message: 'cart is empty after switching store' }).toBe(0);
    });
  }

  for (const [id, prov] of PAGE_CASES) {
    const { pickupOnly: start, switchTo: target } = STORES[prov];
    test(`${id} Store switching ${PROVINCE_NAMES[prov]}: switching store from the store selection page clears the cart`, async ({ page }) => {
      test.setTimeout(240_000);
      test.info().annotations.push({ type: 'store', description: `${start.name} (${start.id}) -> ${target.name} (${target.id})` });
      await enterStore(page, prov, start.id);
      expect(await addFirstProductToCart(page), 'items in cart before switching').toBeGreaterThan(0);

      await openStoreLocator(page, prov);
      await shopNowFromLocator(page, target.id);

      await expect.poll(() => cartItemCount(page), { message: 'cart is empty after switching store' }).toBe(0);
    });
  }
});
