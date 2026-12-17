import { test, expect } from '@playwright/test';
import {
  PERSONAS_BY_PROVINCE, PROVINCE_NAMES, ProvinceCode, STORES, enterStore, expectGuest,
  membershipHeading, signIn, signOut, skipWithoutCredentials,
} from '../../helpers/cannacabana';

/**
 * Account (Web-06..15): sign in with each member type available in the province, then sign out.
 * Uses the QA Club and Elite accounts. Elite membership is not offered in British Columbia.
 * Trace, video and screenshots stay off so the typed credentials are never recorded.
 */
test.use({ trace: 'off', video: 'off', screenshot: 'off' });

const SIGN_IN: [string, ProvinceCode][] = [['Web-06', 'AB'], ['Web-07', 'MB'], ['Web-08', 'SK'], ['Web-09', 'ON'], ['Web-10', 'BC']];
const SIGN_OUT: [string, ProvinceCode][] = [['Web-11', 'AB'], ['Web-12', 'MB'], ['Web-13', 'SK'], ['Web-14', 'ON'], ['Web-15', 'BC']];

const label = (p: string) => (p === 'elite' ? 'Elite' : 'Club');

test.describe('Canna Cabana account', { tag: ['@cc', '@smoke', '@account'] }, () => {
  for (const [id, prov] of SIGN_IN) {
    const personas = PERSONAS_BY_PROVINCE[prov];
    const store = STORES[prov].pickupOnly;
    test(`${id} Account ${PROVINCE_NAMES[prov]}: sign in and open the account page (${personas.map(label).join(' and ')} member)`, async ({ page }) => {
      test.setTimeout(300_000);
      personas.forEach(skipWithoutCredentials);
      await enterStore(page, prov, store.id);
      for (const [i, persona] of personas.entries()) {
        await test.step(`${label(persona)} member`, async () => {
          await signIn(page, persona, store.id);
          await expect(membershipHeading(page, persona), `account page names the ${label(persona)} membership`).toBeVisible();
          if (i < personas.length - 1) await signOut(page, store.id); // switch to the next member type
        });
      }
      await signOut(page, store.id);
    });
  }

  for (const [id, prov] of SIGN_OUT) {
    const personas = PERSONAS_BY_PROVINCE[prov];
    const store = STORES[prov].pickupOnly;
    test(`${id} Account ${PROVINCE_NAMES[prov]}: sign out returns to the guest experience (${personas.map(label).join(' and ')} member)`, async ({ page }) => {
      test.setTimeout(300_000);
      personas.forEach(skipWithoutCredentials);
      await enterStore(page, prov, store.id);
      for (const persona of personas) {
        await test.step(`${label(persona)} member`, async () => {
          await signIn(page, persona, store.id);
          await expect(membershipHeading(page, persona)).toBeVisible();
          await signOut(page, store.id);
          await expectGuest(page, store.id);
        });
      }
    });
  }
});
