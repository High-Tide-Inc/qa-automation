import { Locator, Page, expect, test } from '@playwright/test';

/**
 * Canna Cabana (https://cannacabana.com) helpers. Live production: read-only only.
 * Never submit orders, payment details, sign-ins, sign-ups or address forms.
 */

export type ProvinceCode = 'AB' | 'MB' | 'SK' | 'ON' | 'BC';

export const PROVINCE_NAMES: Record<ProvinceCode, string> = {
  AB: 'Alberta',
  MB: 'Manitoba',
  SK: 'Saskatchewan',
  ON: 'Ontario',
  BC: 'British Columbia',
};

export interface Store {
  id: string;
  name: string;
  /** Postal code of the store, used to find it in the header store selector's search. */
  postal?: string;
}

/**
 * Stores used per province (store ids from the age gate's #store-select).
 * pickupOnly: the gate shows no delivery option for this store.
 * switchTo:   a second pickup store in the same province, used by the store switching tests.
 * express:    a store whose gate shows the "Express Delivery" option (null if none found in the province).
 */
export const STORES: Record<ProvinceCode, { pickupOnly: Store; switchTo: Store; express: Store | null }> = {
  AB: {
    pickupOnly: { id: '3125', name: '124th Street' },
    switchTo: { id: '3157', name: '111th Avenue', postal: 'T5M 4C9' },
    express: { id: '3119', name: 'Beltline' },
  },
  MB: {
    pickupOnly: { id: '3137', name: 'Grant' },
    switchTo: { id: '3189', name: 'Portage', postal: 'R3J 0L4' },
    express: null,
  },
  SK: {
    pickupOnly: { id: '3966', name: 'Coronation Park' },
    switchTo: { id: '3683', name: 'Victoria Square', postal: 'S4N 6E4' },
    express: null,
  },
  ON: {
    pickupOnly: { id: '3136', name: 'Front Street' },
    switchTo: { id: '3121', name: 'Leaside', postal: 'M4G 3C1' },
    express: null,
  },
  BC: {
    pickupOnly: { id: '5339', name: 'Davie Street' },
    switchTo: { id: '4897', name: 'Cranbrook', postal: 'V1C 3S6' },
    express: { id: '4704', name: 'Vancouver - Yaletown' },
  },
};

/**
 * Keep the load on the live site low: skip images, video, fonts and third-party video/analytics,
 * none of which the flows under test need. (This only stops our own browser downloading them.)
 */
/**
 * Shopify "Crawler access" signature for cannacabana.com, created by the store admin in
 * Online Store > Preferences > Crawler access: Shopify's official way to let the store's own tools in.
 * Values come from qa-automation/.env or GitHub secrets. Expires after at most 90 days; then a new
 * signature is created and the 3 values replaced. Sent to cannacabana.com only, never to third parties.
 */
const SIGNATURE_HEADERS: Record<string, string> | undefined =
  process.env.CC_SIGNATURE_INPUT && process.env.CC_SIGNATURE && process.env.CC_SIGNATURE_AGENT
    ? {
        'signature-input': process.env.CC_SIGNATURE_INPUT.trim(),
        signature: process.env.CC_SIGNATURE.trim(),
        // Shopify wants the quotes ("https://shopify.com"); .env parsing strips them, so add them back.
        'signature-agent': process.env.CC_SIGNATURE_AGENT.trim().replace(/^"?(.*?)"?$/, '"$1"'),
      }
    : undefined;

export async function blockHeavyRequests(page: Page): Promise<void> {
  await page.context().route(/mux\.com|framerate\.tv|supabase\.co|clarity\.ms|surfside\.io/, (r) => r.abort());
  await page.context().route('**/*', (r) =>
    ['image', 'media', 'font'].includes(r.request().resourceType()) ? r.abort() : r.fallback(),
  );
  if (SIGNATURE_HEADERS) {
    // Registered last, so it runs first and hands the signed request on to the handler above.
    await page.context().route(/^https:\/\/cannacabana\.com\//, (r) =>
      r.fallback({ headers: { ...r.request().headers(), ...SIGNATURE_HEADERS } }),
    );
  }
}

/**
 * Pause between page loads. Shopify's bot protection answers fast unsigned page loads with
 * HTTP 429 "Verifying your connection". With the Crawler access signature 5 s is enough
 * (20 of 20 passed on 16 Dec 2026); without it, 20 s. Override with CC_PACE_MS.
 */
const PACE_MS = Number(process.env.CC_PACE_MS ?? (SIGNATURE_HEADERS ? 5_000 : 20_000));
let lastNavigation = 0;
export async function pace(page: Page): Promise<void> {
  const wait = lastNavigation + PACE_MS - Date.now();
  if (wait > 0) await page.waitForTimeout(wait);
  lastNavigation = Date.now();
}

/** Close the promo popup (gift guide etc.) whenever it appears over the page. */
export async function autoClosePromoPopups(page: Page): Promise<void> {
  // The gift guide popup appears a few seconds after load and, when closed, also closes the header store
  // selector. Start each page as if the visitor had already dismissed it (the site's own session flag).
  await page.addInitScript(() => {
    try {
      if (location.hostname.endsWith('cannacabana.com')) sessionStorage.setItem('cc_gift_guide_popup_dismissed', 'true');
    } catch {
      /* storage unavailable */
    }
  });
  const popup = page.locator('.altogether-popup-backdrop.is-visible');
  await page.addLocatorHandler(popup, async () => {
    await popup.locator('.altogether-popup-close, button[aria-label*="close" i]').first().click();
  });
}

/**
 * Stop the test (skip with a clear reason) when the site shows its bot check or rate limit page (Shopify).
 * We never try to get around it.
 */
export async function skipIfBlocked(page: Page, status?: number): Promise<void> {
  const title = await page.title().catch(() => '');
  const blocked = status === 429 || status === 403 || /verifying your connection|just a moment|attention required/i.test(title);
  test.skip(blocked, `Blocked by the site's bot check / rate limit (HTTP ${status}, "${title}"). Not bypassed by design; check the Shopify signature, then re-run later.`);
}

/** Choose "Allow Only Strictly Necessary Cookies" if the cookie banner is shown. */
export async function acceptStrictlyNecessaryCookies(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: /only strictly necessary/i }).first();
  if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
}

/** Open a path (paced), checking the response and the bot-check block. */
export async function open(page: Page, path: string): Promise<void> {
  await pace(page);
  const res = await page.goto(path, { waitUntil: 'domcontentloaded' });
  await skipIfBlocked(page, res?.status());
  expect(res?.status(), `HTTP status for ${path}`).toBeLessThan(400);
}

/**
 * Fill the region / age gate: province, store, Pickup or Delivery, age "Yes", then Enter.
 * Assumes the gate is currently shown (first visit in a fresh browser context).
 */
export async function fillGate(page: Page, province: ProvinceCode, storeId: string, mode: 'pickup' | 'delivery' = 'pickup'): Promise<void> {
  await acceptStrictlyNecessaryCookies(page);
  const provinceSelect = page.locator('#province-select');
  await expect(provinceSelect, 'province select on the gate').toBeVisible();
  await provinceSelect.selectOption(PROVINCE_NAMES[province]);
  const storeSelect = page.locator('#store-select');
  await expect(storeSelect.locator(`option[value="${storeId}"]`), `store ${storeId} listed for ${province}`).toBeAttached();
  await storeSelect.selectOption(storeId);
  // The radios are visually hidden; click their styled wrappers like a customer does.
  const option = page.locator(`.button--delivery-pickup.${mode}`);
  if (await option.isVisible().catch(() => false)) await option.click();
  else expect(mode, `store ${storeId} offers no delivery option on the gate`).toBe('pickup');
  await page.locator('.button--age-verification.yes').click();
  await expect(page.locator('input#yes')).toBeChecked();
  await acceptStrictlyNecessaryCookies(page);
  await pace(page);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().isNavigationRequest() && r.request().frame() === page.mainFrame()),
    page.locator('a.age-varified__button').click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await skipIfBlocked(page, response.status());
  await expect(page).toHaveURL(new RegExp(`sID=${storeId}`));
}

/** First visit: open the home page, pass the cookie banner and the gate with the given store. */
export async function enterStore(page: Page, province: ProvinceCode, storeId: string, mode: 'pickup' | 'delivery' = 'pickup'): Promise<void> {
  await blockHeavyRequests(page);
  await autoClosePromoPopups(page);
  await open(page, '/');
  await fillGate(page, province, storeId, mode);
  await expectSelectedStore(page, storeId);
}

/**
 * The store the page is showing. The site carries it in the URL (?sID=) and every header link;
 * the global_store_id cookie can lag behind after a store switch, so it is only a fallback.
 */
export async function selectedStoreId(page: Page): Promise<string | undefined> {
  const fromUrl = new URL(page.url()).searchParams.get('sID');
  if (fromUrl) return fromUrl;
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === 'global_store_id')?.value;
}

export async function expectSelectedStore(page: Page, storeId: string): Promise<void> {
  await expect.poll(() => selectedStoreId(page), { message: 'selected store (URL sID, else global_store_id cookie)' }).toBe(storeId);
}

/** Current cart from Shopify's cart.json (read-only GET, same browser session). */
export async function cartItemCount(page: Page): Promise<number> {
  const res = await page.request.get('/cart.json', { headers: SIGNATURE_HEADERS ?? {} });
  expect(res.status(), 'cart.json status').toBe(200);
  const cart = await res.json();
  return cart.item_count as number;
}

/** Run an action that makes the page navigate (paced), and skip if the bot check blocks the new page. */
export async function navigateBy(page: Page, action: () => Promise<unknown>): Promise<void> {
  await pace(page);
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().isNavigationRequest() && r.request().frame() === page.mainFrame(), { timeout: 45_000 }),
    action(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await skipIfBlocked(page, response.status());
}

/** Add the first product offered on the current page (e.g. the home page carousels) to the cart. Returns the new item count. */
export async function addFirstProductToCart(page: Page): Promise<number> {
  const before = await cartItemCount(page);
  const add = page.getByRole('button', { name: /^add to cart$/i }).first();
  await expect(add, 'an "Add to Cart" button on the page').toBeVisible({ timeout: 30_000 });
  await add.click();
  await expect.poll(() => cartItemCount(page), { message: 'cart item count after Add to Cart', timeout: 20_000 }).toBeGreaterThan(before);
  return cartItemCount(page);
}

/** Store locator page: the list item for a store (li#<storeId>). */
export function storeLocatorItem(page: Page, storeId: string) {
  return page.locator(`li.js-location-list-item[id="${storeId}"]`);
}

/** Open the store locator for a province (paced). */
export async function openStoreLocator(page: Page, province: ProvinceCode): Promise<void> {
  await open(page, `/pages/store-locator?province=${encodeURIComponent(PROVINCE_NAMES[province].toLowerCase())}`);
  await expect(page.getByRole('heading', { name: /store locator/i }).first()).toBeVisible();
}

/**
 * Click a store-switch button and wait for the page to reload on the new store. If the site asks
 * to confirm the switch (e.g. "your cart will be cleared"), confirm it.
 */
export async function switchStoreBy(page: Page, button: Locator, storeId: string): Promise<void> {
  await pace(page);
  const navigation = page
    .waitForResponse((r) => r.request().isNavigationRequest() && r.request().frame() === page.mainFrame(), { timeout: 45_000 })
    .catch(() => null);
  await button.click();
  const confirm = page
    .locator('[role="dialog"]:visible, .theme-modal-popup.active, .modal:visible')
    .getByRole('button', { name: /^(continue|confirm|yes|switch|change store|ok)\b/i })
    .first();
  if (await confirm.isVisible({ timeout: 5_000 }).catch(() => false)) await confirm.click();
  const response = await navigation;
  await page.waitForLoadState('domcontentloaded');
  await skipIfBlocked(page, response?.status());
  await expectSelectedStore(page, storeId);
}

/** On the store locator, click "Shop Now" for a store and wait for the site to switch to it. */
export async function shopNowFromLocator(page: Page, storeId: string): Promise<void> {
  const item = storeLocatorItem(page, storeId);
  await switchStoreBy(page, item.getByRole('button', { name: /shop now/i }), storeId);
}

/** Open the header store selector ("Pickup | City ... Change Your Store"). */
export async function openHeaderStoreSelector(page: Page) {
  await page.locator('button.header__location-data--desktop').click();
  const modal = page.locator('.theme-modal-popup__store-update');
  await expect(modal, 'header store selector').toBeVisible();
  return modal;
}

/**
 * In the open header store selector, search by postal code (as a customer would) so the list shows
 * stores near the target, and return the target's "Shop Here" button. The list is otherwise sorted by
 * distance from the visitor's IP, so the target store would not be in it.
 */
export async function findStoreInHeaderSelector(page: Page, modal: Locator, store: Store): Promise<Locator> {
  if (!store.postal) throw new Error(`No postal code set for store ${store.name} (${store.id})`);
  const search = modal.locator('#store_update_search');
  await search.click();
  await search.fill(store.postal);
  const button = modal.locator(`button.shop-here-button[data-v="${store.id}"]:visible`).first();
  await expect(button, `${store.name} offered in the header store selector`).toBeVisible({ timeout: 20_000 });
  // The search suggestions can sit on top of the list: click the modal's heading to close them.
  await modal.locator('.change__store-address .h3').click();
  return button;
}
