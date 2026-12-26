// Photographs the real page for link previews. Run after changing how the cabinet looks.
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const { server, url } = await serve('site');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(url);
await page.click('#plug');
await page.waitForFunction(() => !document.querySelector('#question').disabled, null, { timeout: 90_000 });
await page.fill('#question', 'will i ever find love?');
await page.keyboard.press('Enter');
await page.waitForSelector('#log .ghostly', { timeout: 30_000 });
await page.waitForTimeout(3500);
await page.evaluate(() => {
  document.activeElement.blur();
  // From the visitor's question down, so both sides of the chat are in the picture.
  const asked = document.querySelector('#log .yours');
  document.querySelector('#talk').scrollTop += asked.getBoundingClientRect().top - document.querySelector('#talk').getBoundingClientRect().top - 14;
  document.querySelector('#whisper').textContent = '';
  document.querySelector('#whisper').classList.remove('drifting');
});
await page.screenshot({ path: fileURLToPath(new URL('../site/social.png', import.meta.url)) });
await browser.close();
server.close();
