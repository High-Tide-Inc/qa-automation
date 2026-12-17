import { Locator, Page, expect, test } from '@playwright/test';

/**
 * Canna Cabana (https://cannacabana.com) helpers. Live production.
 * Never submit orders, payment details, sign-ups or address forms. Sign-ins only with the QA test
 * accounts from .env / GitHub secrets (CC_CLUB_*, CC_ELITE_*), never recorded in traces or videos.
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
  test.skip(res.status() === 429, 'Blocked by the site\'s rate limit on /cart.json (HTTP 429). Not bypassed by design; re-run later.');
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

// ---------------------------------------------------------------------------------------------
// Member accounts (Club / Elite). Credentials come from .env or GitHub secrets and are never logged.
// Specs that sign in must turn off trace, video and screenshots (see tests/cannacabana/account.spec.ts).

export type Persona = 'club' | 'elite';

/** Elite membership is not offered in British Columbia. */
export const PERSONAS_BY_PROVINCE: Record<ProvinceCode, Persona[]> = {
  AB: ['club', 'elite'],
  MB: ['club', 'elite'],
  SK: ['club', 'elite'],
  ON: ['club', 'elite'],
  BC: ['club'],
};

function credentials(persona: Persona): { email: string; password: string } {
  const prefix = persona === 'club' ? 'CC_CLUB' : 'CC_ELITE';
  const email = process.env[`${prefix}_EMAIL`]?.trim();
  const password = process.env[`${prefix}_PASSWORD`];
  if (!email || !password) throw new Error(`${prefix}_EMAIL / ${prefix}_PASSWORD are not set (.env or GitHub secrets)`);
  return { email, password };
}

/** Skip the test when the persona's credentials are not configured (e.g. a CI run without the secrets). */
export function skipWithoutCredentials(persona: Persona): void {
  const prefix = persona === 'club' ? 'CC_CLUB' : 'CC_ELITE';
  test.skip(!process.env[`${prefix}_EMAIL`] || !process.env[`${prefix}_PASSWORD`], `${prefix}_EMAIL / ${prefix}_PASSWORD not set`);
}

/**
 * Sign in on /account/login: email -> Continue -> password -> Continue (no OTP for existing accounts).
 * If anything fails, the typed values are cleared before the error is reported.
 */
export async function signIn(page: Page, persona: Persona, storeId: string): Promise<void> {
  const { email, password } = credentials(persona);
  await open(page, `/account/login?sID=${storeId}`);
  const emailField = page.locator('#CustomerEmail:visible').first();
  const passwordField = page.locator('#CustomerPassword:visible').first();
  const continueButton = () => page.locator('a.button:visible, button:visible').filter({ hasText: /^\s*continue\s*$/i }).first();
  try {
    await emailField.click();
    await emailField.pressSequentially(email, { delay: 30 });
    await continueButton().click();
    await passwordField.waitFor({ timeout: 20_000 });
    await passwordField.click();
    await passwordField.pressSequentially(password, { delay: 30 });
    await pace(page);
    await continueButton().click();
    await page.waitForURL(/\/account(?!\/login)/, { timeout: 30_000 });
  } catch (error) {
    await page.locator('#CustomerEmail, #CustomerPassword').evaluateAll((els) => els.forEach((e) => ((e as HTMLInputElement).value = ''))).catch(() => {});
    throw new Error(`Sign-in as ${persona} member failed: ${(error as Error).message.split('\n')[0]}`);
  }
}

/** The account page heading that names the membership. */
export function membershipHeading(page: Page, persona: Persona): Locator {
  const text = persona === 'elite' ? /you'?re an elite member/i : /you'?re a cabana club member/i;
  return page.locator('main h2').filter({ hasText: text }).first();
}

/** Sign out with the account's "Sign out" link target. */
export async function signOut(page: Page, storeId: string): Promise<void> {
  await open(page, `/account/logout?sID=${storeId}`);
}

/**
 * Guest experience: header offers "Log in", and opening /account sends the visitor away from the
 * account page to sign in (the site redirects to /?return_url=/account and opens the login form).
 */
export async function expectGuest(page: Page, storeId: string): Promise<void> {
  await expect(page.getByRole('link', { name: /^log in$/i }).first(), 'header shows "Log in"').toBeVisible({ timeout: 20_000 });
  await open(page, `/account?sID=${storeId}`);
  await expect(page, '/account sends a guest to sign in').toHaveURL(/\/account\/login|[?&]return_url=%2Faccount/);
  await expect(page.locator('#CustomerEmail:visible').first(), 'sign-in form offered to the guest').toBeVisible({ timeout: 20_000 });
}


// ---------------------------------------------------------------------------------------------
// Prices, cart and checkout (cart changes only; the checkout step is opened, never filled or submitted).

/** '$18.99' -> 18.99 */
export function parsePrice(text: string | null | undefined): number {
  const m = (text || '').replace(/,/g, '').match(/\$\s?(\d+(?:\.\d+)?)/);
  if (!m) throw new Error(`No price in "${text}"`);
  return Number(m[1]);
}

export interface ProductCard {
  path: string;
  title: string;
  elite: boolean;
  market: number;
  member?: number;
  elitePrice?: number;
  buttons: string[];
}

/** Product cards on a collection page (default: edibles) with their listed prices and buttons. */
export async function productCards(page: Page, storeId: string, collection = 'edibles'): Promise<ProductCard[]> {
  await open(page, `/collections/${collection}?sID=${storeId}`);
  const cards = page.locator('main .product-card-wrapper');
  await expect(cards.first(), `products listed on /collections/${collection}`).toBeAttached({ timeout: 20_000 });
  // Prices and the elite_product / no_elite class are filled in by script after the page loads.
  // The price table has a header row ("Market | Member/Elite") whose cells reuse the price classes,
  // so always read the cell that actually holds a $ amount.
  await expect
    .poll(() => cards.evaluateAll((cs) => cs.filter((c) => /elite/.test(c.className) && [...c.querySelectorAll('.js-market-price')].some((e) => /\$\s?\d/.test(e.textContent || ''))).length), {
      message: 'product card prices loaded',
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  await page.waitForTimeout(1_500); // let the rest of the grid settle
  const raw = await cards.evaluateAll((cs) =>
    cs.map((c) => {
      const t = (sel: string) => c.querySelector(sel)?.textContent?.trim() || null;
      const price = (sel: string) =>
        [...c.querySelectorAll(sel)].map((e) => e.textContent?.trim() || '').find((s) => /\$\s?\d/.test(s)) || null;
      return {
        path: (c.getAttribute('data-ref') || '').split('?')[0],
        title: t('.card__heading') || '',
        elite: c.classList.contains('elite_product'),
        market: price('.js-market-price'),
        member: price('.member-price:not(.hidden)'),
        elitePrice: price('.elite-price'),
        buttons: [...c.querySelectorAll('button, a.button, a[class*="join" i]')].map((b) => (b.textContent || '').trim()).filter(Boolean),
      };
    }),
  );
  return raw
    .filter((r) => r.path && r.market)
    .map((r) => ({
      path: r.path,
      title: r.title,
      elite: r.elite,
      market: parsePrice(r.market),
      member: r.member ? parsePrice(r.member) : undefined,
      elitePrice: r.elitePrice ? parsePrice(r.elitePrice) : undefined,
      buttons: r.buttons,
    }));
}

/** Empty the cart (this browser session / signed-in member's cart). */
export async function clearCart(page: Page): Promise<void> {
  // Sent from the page, as the site's own cart script does (a direct API call is answered with 429).
  await page.waitForLoadState('load');
  const status = await page.evaluate(async () => (await fetch('/cart/clear.js', { method: 'POST', headers: { Accept: 'application/json' } })).status);
  test.skip(status === 429, 'Blocked by the site\'s rate limit on /cart/clear.js (HTTP 429). Not bypassed by design; re-run later.');
  expect(status, 'cart/clear.js status').toBeLessThan(400);
  await expect.poll(() => cartItemCount(page), { message: 'cart is empty' }).toBe(0);
}

/** Open a product page and add it to the cart with its "Add to Cart" button. */
export async function addProductToCart(page: Page, path: string, storeId: string): Promise<void> {
  await open(page, `${path}?sID=${storeId}`);
  // Product pages also carry "Add to Cart" buttons for related / featured products: use the main product's own button.
  const before = await cartItemCount(page);
  const add = page.locator('button[id^="ProductSubmitButton-"][id$="__main"]').first();
  await expect(add, `the "Add to Cart" button of ${path}`).toBeVisible({ timeout: 30_000 });
  await add.click();
  await expect.poll(() => cartItemCount(page), { message: 'cart item count after Add to Cart', timeout: 20_000 }).toBeGreaterThan(before);
  const handle = path.split('/').pop();
  const handles = await page.evaluate(async () => {
    const r = await fetch('/cart.js', { headers: { Accept: 'application/json' } });
    return r.ok ? ((await r.json()).items as { handle: string }[]).map((i) => i.handle) : null;
  });
  if (handles) expect(handles, 'the chosen product is in the cart').toContain(handle);
}

/** The price the cart page shows for its first line (after member / Elite pricing is applied). */
export async function cartLinePrice(page: Page, storeId: string): Promise<number> {
  await open(page, `/cart?sID=${storeId}`);
  const price = page.locator('main .new_item_price_inr:visible').first();
  await expect(price, 'cart line price').toBeVisible({ timeout: 20_000 });
  await expect(price).toHaveText(/\$\s?\d/);
  return parsePrice(await price.textContent());
}

/** On the cart page, click "Proceed to checkout" and check the checkout step opens. Nothing is filled in. */
export async function expectCheckoutReachable(page: Page): Promise<void> {
  await page.locator('#checkout-btn-1, main button:has-text("Proceed to checkout")').first().click();
  await expect(page.getByRole('heading', { name: /personal information/i }).first(), 'checkout step shown').toBeVisible({ timeout: 30_000 });
}
