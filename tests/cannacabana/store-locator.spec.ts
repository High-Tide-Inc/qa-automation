import { test, expect } from '@playwright/test';
import { PROVINCE_NAMES, ProvinceCode, STORES, enterStore, openStoreLocator, shopNowFromLocator, storeLocatorItem } from '../../helpers/cannacabana';

/** Store locator (Web-21..25): find a store in the province on /pages/store-locator and select it with "Shop Now". */
const CASES: [string, ProvinceCode][] = [
  ['Web-21', 'AB'],
  ['Web-22', 'MB'],
  ['Web-23', 'SK'],
  ['Web-24', 'ON'],
  ['Web-25', 'BC'],
];

test.describe('Canna Cabana store locator', { tag: ['@cc', '@smoke', '@store-locator'] }, () => {
  for (const [id, prov] of CASES) {
    const { pickupOnly: start, switchTo: target } = STORES[prov];
    test(`${id} Store locator ${PROVINCE_NAMES[prov]}: find and select a store in the province`, async ({ page }) => {
      test.setTimeout(240_000);
      test.info().annotations.push({ type: 'store', description: `start ${start.name} (${start.id}), select ${target.name} (${target.id})` });
      await enterStore(page, prov, start.id);
      await openStoreLocator(page, prov);

      const item = storeLocatorItem(page, target.id);
      await expect(item, `${target.name} listed in the store locator`).toBeAttached();
      await expect(item.locator('.location-list-item__head')).toHaveAttribute('data-province', PROVINCE_NAMES[prov]);
      await expect(item.locator('h3')).toContainText(target.name.split(' - ')[0], { ignoreCase: true });

      await shopNowFromLocator(page, target.id);
      await expect(page.locator('header .js-header-location-data').first(), 'header shows the selected store').toBeAttached();
    });
  }
});
