import { test, expect } from '@playwright/test';
import { PROVINCE_NAMES, ProvinceCode, STORES, enterStore, open } from '../../helpers/cannacabana';

/**
 * Catalog (Web-16..20). Read-only: browse categories at one store per province.
 * Categories are the top-level "All Categories" menu entries in the header.
 */
const CATEGORIES = [
  { name: 'Flower', handle: 'weed-online' },
  { name: 'Vapes', handle: 'vape-cartridges' },
  { name: 'Pre-Rolls', handle: 'pre-rolls' },
  { name: 'Concentrates', handle: 'concentrates' },
  { name: 'Edibles', handle: 'edibles' },
  { name: 'Oils & Capsules', handle: 'oils-capsules' },
  { name: 'Accessories', handle: 'cannabis-accessories' },
];

const CASES: [string, ProvinceCode][] = [
  ['Web-16', 'AB'],
  ['Web-17', 'MB'],
  ['Web-18', 'SK'],
  ['Web-19', 'ON'],
  ['Web-20', 'BC'],
];

test.describe('Canna Cabana catalog', { tag: ['@cc', '@smoke', '@catalog'] }, () => {
  for (const [id, prov] of CASES) {
    const store = STORES[prov].pickupOnly;
    test(`${id} Catalog ${PROVINCE_NAMES[prov]}: every category shows product listings`, async ({ page }) => {
      test.setTimeout(CATEGORIES.length * 60_000 + 120_000);
      test.info().annotations.push({ type: 'store', description: `${store.name} (sID ${store.id})` });
      await enterStore(page, prov, store.id);

      for (const cat of CATEGORIES) {
        await test.step(`${cat.name} (/collections/${cat.handle})`, async () => {
          await expect.soft(page.locator(`header a[href*="/collections/${cat.handle}?"]`).first(), `${cat.name} in the header menu`).toBeAttached();
          await open(page, `/collections/${cat.handle}?sID=${store.id}`);
          const products = page.locator('#product-grid a[href*="/products/"]');
          await expect.soft(products.first(), `${cat.name}: at least one product listed`).toBeVisible({ timeout: 30_000 });
        });
      }
    });
  }
});
