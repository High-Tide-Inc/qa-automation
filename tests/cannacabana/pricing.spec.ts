import { test, expect } from '@playwright/test';
import {
  PERSONAS_BY_PROVINCE, PROVINCE_NAMES, ProvinceCode, STORES, addProductToCart, cartLinePrice, clearCart,
  enterStore, productCards, signIn, signOut, skipWithoutCredentials,
} from '../../helpers/cannacabana';

/**
 * Pricing (Web-26..30): the same product in one cart, priced as Guest, then Club member, then Elite member.
 * Rules (confirmed by Salman, 17 Dec 2026): Guest = Market price, Club = Member price; Elite = Elite price,
 * or the Member price when the product has no Elite price. Not every product has an Elite price.
 * A product with all three prices is used when one is listed, otherwise one with Market and Member prices.
 * Adds to the cart only; the cart is emptied afterwards. Trace, video and screenshots stay off (sign-in).
 */
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

const CASES: [string, ProvinceCode][] = [['Web-26', 'AB'], ['Web-27', 'MB'], ['Web-28', 'SK'], ['Web-29', 'ON'], ['Web-30', 'BC']];

test.describe('Canna Cabana pricing', { tag: ['@cc', '@smoke', '@pricing'] }, () => {
  for (const [id, prov] of CASES) {
    const store = STORES[prov].pickupOnly;
    const personas = PERSONAS_BY_PROVINCE[prov];
    const title = personas.includes('elite') ? 'Guest pays Market, Club pays Member, Elite pays Elite (or Member)' : 'Guest pays Market, Club pays Member';
    test(`${id} Pricing ${PROVINCE_NAMES[prov]}: ${title}`, async ({ page }) => {
      test.setTimeout(420_000);
      personas.forEach(skipWithoutCredentials);
      await enterStore(page, prov, store.id);
      await clearCart(page);

      // Not an Elite-exclusive product (those cannot be bought by everyone everywhere), with a Member price.
      const cards = (await productCards(page, store.id)).filter((c) => !c.elite && c.member !== undefined);
      expect(cards.length, 'a product with Market and Member prices').toBeGreaterThan(0);
      const product = cards.find((c) => c.elitePrice !== undefined) ?? cards[0];
      const expectedElite = product.elitePrice ?? product.member!;
      test.info().annotations.push({
        type: 'product',
        description: `${product.title}: Market $${product.market}, Member $${product.member}, Elite ${product.elitePrice ? '$' + product.elitePrice : 'none (Member price applies)'}`,
      });

      await addProductToCart(page, product.path, store.id);
      const prices: Record<string, number> = {};
      await test.step('Guest', async () => {
        prices.guest = await cartLinePrice(page, store.id);
        expect(prices.guest, 'Guest pays the Market price').toBe(product.market);
      });
      await test.step('Club member', async () => {
        await signIn(page, 'club', store.id);
        prices.club = await cartLinePrice(page, store.id);
        expect(prices.club, 'Club member pays the Member price').toBe(product.member);
        expect(prices.club, 'Member price is below Market').toBeLessThan(prices.guest);
        if (!personas.includes('elite')) await clearCart(page); // last persona: empty the cart while still signed in
        await signOut(page, store.id);
      });
      if (personas.includes('elite')) {
        await test.step('Elite member', async () => {
          await signIn(page, 'elite', store.id);
          prices.elite = await cartLinePrice(page, store.id);
          expect(prices.elite, 'Elite member pays the Elite price, or Member when there is none').toBe(expectedElite);
          expect(prices.elite, 'Elite price is not above Member').toBeLessThanOrEqual(prices.club);
          await clearCart(page); // empty the cart while still signed in
          await signOut(page, store.id);
        });
      }
      test.info().annotations.push({ type: 'cart prices', description: Object.entries(prices).map(([k, v]) => `${k} $${v}`).join(', ') });
    });
  }
});
