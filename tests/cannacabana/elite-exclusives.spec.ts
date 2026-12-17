import { test, expect, Page } from '@playwright/test';
import {
  PROVINCE_NAMES, ProvinceCode, STORES, Persona, addProductToCart, cartLinePrice, clearCart, enterStore,
  expectCheckoutReachable, productCards, signIn, signOut, skipWithoutCredentials,
} from '../../helpers/cannacabana';

/**
 * Elite exclusives (Web-31..39), on the province's pickup store, edibles collection.
 * Adds to the cart and opens the checkout step only: nothing is filled in or submitted, and the cart is
 * emptied afterwards. Trace, video and screenshots stay off because the tests sign in.
 */
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

const JOIN_ONLY: [string, ProvinceCode][] = [['Web-31', 'AB']];
const BUYABLE: [string, ProvinceCode][] = [['Web-32', 'MB'], ['Web-33', 'SK'], ['Web-34', 'ON']];
const ELITE_BUYS: [string, ProvinceCode][] = [['Web-35', 'AB'], ['Web-36', 'MB'], ['Web-37', 'SK'], ['Web-38', 'ON']];
const HIDDEN: [string, ProvinceCode][] = [['Web-39', 'BC']];

async function firstEliteProduct(page: Page, storeId: string) {
  const elite = (await productCards(page, storeId)).filter((c) => c.elite);
  expect(elite.length, 'Elite-exclusive products listed').toBeGreaterThan(0);
  return elite[0];
}

/** Add an Elite-exclusive product, compare the cart price, open checkout, then empty the cart. */
async function buyEliteProduct(page: Page, storeId: string, who: 'Guest' | Persona) {
  await clearCart(page);
  const product = await firstEliteProduct(page, storeId);
  test.info().annotations.push({ type: 'product', description: `${who}: ${product.title} (market $${product.market}, elite $${product.elitePrice})` });
  await addProductToCart(page, product.path, storeId);
  const price = await cartLinePrice(page, storeId);
  test.info().annotations.push({ type: 'cart price', description: `${who}: $${price}` });
  if (who === 'Guest') expect(price, 'guest pays the Market price').toBe(product.market);
  // Elite-exclusive products have no Member price, so Club members pay Market (confirmed by Salman, 17 Dec 2026).
  if (who === 'club') expect(price, 'Club member pays Market (no Member price on Elite products)').toBe(product.member ?? product.market);
  if (who === 'elite') expect(price, 'Elite member pays the Elite price').toBe(product.elitePrice);
  await expectCheckoutReachable(page);
  await clearCart(page);
}

test.describe('Canna Cabana Elite exclusives', { tag: ['@cc', '@smoke', '@elite'] }, () => {
  for (const [id, prov] of JOIN_ONLY) {
    const store = STORES[prov].pickupOnly;
    test(`${id} Elite exclusives ${PROVINCE_NAMES[prov]}: Guests and Club members see "Join Now" and cannot buy Elite products`, async ({ page }) => {
      test.setTimeout(300_000);
      skipWithoutCredentials('club');
      await enterStore(page, prov, store.id);
      for (const who of ['Guest', 'Club'] as const) {
        await test.step(who, async () => {
          if (who === 'Club') await signIn(page, 'club', store.id);
          const elite = (await productCards(page, store.id)).filter((c) => c.elite);
          expect(elite.length, 'Elite-exclusive products listed').toBeGreaterThan(0);
          for (const card of elite) {
            expect(card.buttons, `${card.title}: "Join Now"`).toContain('Join Now');
            expect(card.buttons, `${card.title}: no "Add to Cart"`).not.toContain('Add to Cart');
          }
        });
      }
      await signOut(page, store.id);
    });
  }

  for (const [id, prov] of BUYABLE) {
    const store = STORES[prov].pickupOnly;
    test(`${id} Elite exclusives ${PROVINCE_NAMES[prov]}: Guests and Club members can check out Elite products`, async ({ page }) => {
      test.setTimeout(400_000);
      skipWithoutCredentials('club');
      await enterStore(page, prov, store.id);
      await test.step('Guest', () => buyEliteProduct(page, store.id, 'Guest'));
      await test.step('Club member', async () => {
        await signIn(page, 'club', store.id);
        await buyEliteProduct(page, store.id, 'club');
        await signOut(page, store.id);
      });
    });
  }

  for (const [id, prov] of ELITE_BUYS) {
    const store = STORES[prov].pickupOnly;
    test(`${id} Elite exclusives ${PROVINCE_NAMES[prov]}: Elite members check out Elite products at the Elite price`, async ({ page }) => {
      test.setTimeout(300_000);
      skipWithoutCredentials('elite');
      await enterStore(page, prov, store.id);
      await signIn(page, 'elite', store.id);
      await buyEliteProduct(page, store.id, 'elite');
      await signOut(page, store.id);
    });
  }

  for (const [id, prov] of HIDDEN) {
    const store = STORES[prov].pickupOnly;
    test(`${id} Elite exclusives ${PROVINCE_NAMES[prov]}: Elite products are hidden from Guests and Club members`, async ({ page }) => {
      test.setTimeout(300_000);
      skipWithoutCredentials('club');
      await enterStore(page, prov, store.id);
      for (const who of ['Guest', 'Club'] as const) {
        await test.step(who, async () => {
          if (who === 'Club') await signIn(page, 'club', store.id);
          const cards = await productCards(page, store.id);
          expect(cards.length, 'products listed').toBeGreaterThan(0);
          expect(cards.filter((c) => c.elite).map((c) => c.title), 'no Elite-exclusive products listed').toEqual([]);
        });
      }
      await signOut(page, store.id);
    });
  }
});
