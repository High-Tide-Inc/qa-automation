// One-time manual step before a local Canna Cabana run.
// Opens a real browser window on cannacabana.com. If Cloudflare shows its check, YOU complete it
// by hand. Then press Enter here: only the Cloudflare clearance cookies are saved to
// .auth/cc-cloudflare.json (git-ignored), so the tests reuse your verified session.
// Nothing is bypassed: the check is passed by a person, and the tests stay slow and read-only.
// The cookie is tied to this computer's IP and browser, and expires (usually within hours).
import { chromium, devices } from '@playwright/test';
import fs from 'node:fs';
import readline from 'node:readline/promises';

const UA = 'HighTide-QA-Automation/0.1 (+internal QA smoke tests)'; // must match the cc-web project
const browser = await chromium.launch({ headless: false });
const context = await browser.newContext({ ...devices['Desktop Chrome'], userAgent: UA, viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
await page.goto('https://cannacabana.com/', { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(() => {});

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
await rl.question('\nIn the browser: complete the Cloudflare check if one is shown, until you see the Canna Cabana\n"select your region" screen. Do NOT fill the region form. Then press Enter here... ');
rl.close();

const all = await context.cookies();
const cf = all.filter((c) => /^(cf_clearance|__cf_bm|_cfuvid)$/.test(c.name));
fs.mkdirSync('.auth', { recursive: true });
fs.writeFileSync('.auth/cc-cloudflare.json', JSON.stringify({ cookies: cf, origins: [] }, null, 1));
console.log(`Saved ${cf.length} Cloudflare cookie(s): ${cf.map((c) => c.name).join(', ') || 'none (no check was shown)'}`);
await browser.close();
