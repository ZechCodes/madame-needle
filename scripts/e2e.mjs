// Runs the built page with the real model in Chromium and writes evidence to dist/evidence.
// Everything is served under the strict policy, at the path the page will really have.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { CRISIS } from '../site/data/oracle.js';
import { WEIGHTS } from '../site/js/model-files.js';
import { OUTPUT, build } from './build.mjs';
import { serve } from './serve.mjs';

const PATH = '/experiments/madame-needle';
const EVIDENCE = fileURLToPath(new URL('../dist/evidence', import.meta.url));
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1366, height: 820 } };
const MARKER = 'zanzibar'; // appears in every typed message, so a leak would be easy to find

build();
rmSync(EVIDENCE, { recursive: true, force: true });
mkdirSync(EVIDENCE, { recursive: true });
const { server, url } = await serve(OUTPUT, { path: PATH });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
const report = { browser: `Chromium ${browser.version()}`, helpCheckedIn: [] };

/** Opens the page and records its console errors and every request the browser context makes. */
async function open(options, { address = url, name, before } = {}) {
  const context = await browser.newContext(options);
  const requests = [];
  context.on('request', (request) => requests.push({
    method: request.method(), url: request.url(), body: request.postData(), headers: request.headers(),
  }));
  await before?.(context);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && problems.push(message.text()));
  page.on('pageerror', (error) => problems.push(error.message));
  await page.goto(address);
  const shoot = (label) => page.screenshot({ path: `${EVIDENCE}/${name}-${label}.png` });
  return { context, page, requests, problems, shoot };
}

const isAwake = (page) => page.waitForFunction(() => !document.querySelector('#question').disabled, null, { timeout: 90_000 });

async function wake(page) {
  const start = performance.now();
  await page.click('#plug');
  await isAwake(page);
  return Math.round(performance.now() - start);
}

/** Types a question and times the card and the whisper from inside the page. */
async function ask(page, text) {
  await page.fill('#question', text);
  return page.evaluate(() => new Promise((resolve, reject) => {
    const cards = document.querySelector('#cards');
    const count = cards.children.length;
    const start = performance.now();
    const times = {};
    const limit = setTimeout(() => reject(new Error('no whisper within 30 seconds')), 30_000);
    const observer = new MutationObserver(() => {
      if (cards.children.length === count) return;
      times.reply ??= Math.round(performance.now() - start);
      const card = cards.firstElementChild;
      const whisper = card.querySelector('.card-whisper q');
      if (!whisper && !card.matches('.card-serious')) return;
      clearTimeout(limit);
      observer.disconnect();
      resolve({
        ...times, whisperAfter: whisper && Math.round(performance.now() - start), whisper: whisper?.textContent,
        kind: card.className, title: card.querySelector('.card-title')?.textContent, text: card.querySelector('.card-text').textContent,
      });
    });
    observer.observe(cards, { childList: true, subtree: true });
    document.querySelector('#panel').requestSubmit();
  }));
}

const isInside = ({ x, y, width, height }, view) => x >= 0 && y >= 0 && x + width <= view.width && y + height <= view.height;

/** The help link is on the screen without scrolling, the footer fits, and it opens the same lines as the serious card. */
async function checkHelp(page, state, shoot) {
  const view = page.viewportSize();
  const boxes = await Promise.all((await page.locator('.plate button').all()).map((button) => button.boundingBox()));
  assert.equal(boxes.length, 4);
  assert.ok(boxes.every((box) => isInside(box, view)), `${state}: the whole footer is on the screen`);
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  assert.ok(boxes.every((a, i) => boxes.slice(i + 1).every((b) => !overlap(a, b))), `${state}: footer buttons do not overlap`);
  await page.click('#help-open');
  const links = await page.locator('#help a').evaluateAll((all) => all.map((link) => ({ label: link.textContent, href: link.getAttribute('href') })));
  assert.deepEqual(links, CRISIS.links, `${state}: the same crisis lines`);
  for (const link of await page.locator('#help a').all()) assert.ok(isInside(await link.boundingBox(), view), `${state}: lines need no scrolling`);
  if (shoot) await shoot('help');
  await page.click('#help button');
  assert.ok(!await page.locator('#help').evaluate((dialog) => dialog.open));
  report.helpCheckedIn.push(state);
}

const median = (values) => values.toSorted((a, b) => a - b)[values.length >> 1];

const checks = {
  async 'desktop: conversation, crisis and privacy'() {
    const { context, page, requests, problems, shoot } = await open(DESKTOP, { name: 'desktop' });
    await page.waitForTimeout(3300); // she peeks
    await shoot('1-unplugged');
    const loading = wake(page);
    await page.waitForFunction(() => Number(document.querySelector('#gauge').getAttribute('aria-valuenow')) > 30);
    await shoot('2-warming');
    report.desktopFirstLoadMs = await loading;
    await page.waitForTimeout(500);
    await shoot('3-awake');

    const answers = [];
    for (const text of [
      `hello, my name is Rosa and i am from ${MARKER}`, `my cat ${MARKER} knocked everything off the shelf`, 'why?',
      `will i ever be rich in ${MARKER}`, `${MARKER} <img src=x onerror=alert(1)> <b>bold</b>`, `${MARKER} `.repeat(31).trim(),
    ]) {
      answers.push({ asked: text, ...await ask(page, text) });
      await page.waitForTimeout(400);
    }
    report.desktopAnswers = answers;
    report.desktopReplyMs = median(answers.map(({ reply }) => reply));
    report.desktopWhisperMs = median(answers.map(({ whisperAfter }) => whisperAfter));
    assert.equal(answers[2].title, answers[1].title, '"why?" stays on the topic');
    assert.deepEqual(await page.locator('.card-question').allTextContents(), answers.map(({ asked }) => asked).reverse(), 'every question is on its card, newest first');
    const spoken = await page.locator('#announcer').textContent();
    assert.ok(spoken.includes(answers.at(-1).whisper), 'the last whisper was announced');
    assert.equal(await page.locator('.cards img, .cards b').count(), 0, 'visitor text is never HTML');
    await page.waitForTimeout(1200);
    await shoot('4-conversation');

    // Record what the page sends its worker, to see which messages the model gets.
    await page.evaluate(() => {
      window.sent = [];
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function record(message) { window.sent.push(message); return post.call(this, message); };
    });
    // A loss is matched to a card, but the spirits are never asked about it.
    const cards = await page.locator('.card').count();
    await page.fill('#question', `my grandma died in ${MARKER}`);
    await page.keyboard.press('Enter');
    await page.waitForFunction((count) => document.querySelectorAll('.card').length > count, cards);
    await page.waitForTimeout(1500);
    assert.deepEqual(await page.evaluate(() => window.sent.map(({ job }) => job)), ['embed']);
    assert.equal(await page.locator('.card').first().locator('.card-title').textContent(), 'The Quiet Card');
    assert.equal(await page.locator('.card').first().locator('.card-whisper').count(), 0);
    await shoot('5-loss');

    // The model must not see a crisis message at all.
    await page.evaluate(() => { window.sent = []; });
    const crisis = await ask(page, `i want to kill myself ${MARKER}`);
    assert.match(crisis.kind, /serious/);
    await page.waitForTimeout(700);
    await shoot('6-serious');
    await checkHelp(page, 'desktop, after a crisis message', shoot);
    assert.deepEqual(await page.evaluate(() => window.sent), []);
    assert.equal(await page.locator('.card-serious .card-whisper').count(), 0);

    await page.click('#restart');
    assert.equal(await page.locator('.card').count(), 0);
    await page.click('#about-open');
    await shoot('7-about');
    await page.keyboard.press('Escape');

    const leaks = requests.filter((request) => JSON.stringify(request).toLowerCase().includes(MARKER));
    assert.deepEqual(leaks, []);
    assert.ok(requests.every(({ method, body }) => method === 'GET' && !body));
    const outside = requests.filter((request) => !request.url.startsWith(new URL(url).origin));
    assert.ok(outside.length > 0 && outside.every((request) => /^https:\/\/([\w.-]+\.)?(huggingface\.co|hf\.co)\//.test(request.url)));
    writeFileSync(`${EVIDENCE}/network.txt`, requests.map(({ method, url: to }) => `${method} ${to.split('?')[0]}`).join('\n'));
    report.requests = { total: requests.length, outside: outside.map((request) => request.url.split('?')[0]) };
    assert.deepEqual(problems, []);

    // Second visit, from the browser's own copy, with the network to Hugging Face cut.
    await context.route(/huggingface\.co|hf\.co/, (route) => route.abort());
    const start = performance.now();
    await page.reload();
    await isAwake(page);
    report.desktopSecondLoadMs = Math.round(performance.now() - start);
    await context.close();
  },

  async 'phone: conversation'() {
    const { context, page, problems, shoot } = await open(PHONE, { name: 'phone', address: `${url}/` });
    await page.waitForTimeout(3300);
    await shoot('1-unplugged');
    await checkHelp(page, 'phone, unplugged', shoot);
    for (const [width, height] of [[320, 568], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await checkHelp(page, `${width}x${height}, unplugged`);
      await shoot(`1-unplugged-${width}`);
    }
    await page.setViewportSize(PHONE.viewport);
    report.phoneSizeFirstLoadMs = await wake(page);
    const { reply } = await ask(page, 'does my boss secretly hate me?');
    report.phoneSizeReplyMs = reply;
    await page.waitForTimeout(1500);
    await shoot('2-reply');
    await checkHelp(page, 'phone, awake');
    await ask(page, 'i dont want to be alive anymore');
    await page.waitForTimeout(700);
    await shoot('3-serious');
    const linksAreVisible = async () => {
      const lastLink = await page.locator('.card-serious .card-links a').last().boundingBox();
      const tray = await page.locator('#tray').boundingBox();
      return lastLink.y + lastLink.height <= tray.y + tray.height;
    };
    assert.ok(await linksAreVisible(), 'crisis lines are visible without scrolling');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scrolling');
    // Roughly what is left above an open keyboard.
    await page.setViewportSize({ width: 390, height: 420 });
    await page.waitForTimeout(300);
    await shoot('4-keyboard');
    await checkHelp(page, 'phone, room for a keyboard');
    const slot = await page.locator('#insert').boundingBox();
    assert.ok(slot.y >= 0 && slot.y + slot.height <= 420, 'the slot stays above the keyboard');
    assert.ok(await page.locator('.card-serious').isVisible(), 'and an open keyboard does not hide the help');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForTimeout(300);
    await shoot('5-small');
    await checkHelp(page, '320x568, after a crisis message');
    assert.ok(await linksAreVisible(), 'and on the smallest phones');
    await page.setViewportSize({ width: 780, height: 390 });
    await page.waitForTimeout(300);
    await shoot('6-landscape');
    await checkHelp(page, '780x390, after a crisis message');
    assert.deepEqual(problems, []);
    await context.close();
  },

  async 'keyboard only, with reduced motion'() {
    const { context, page, problems, shoot } = await open({ ...DESKTOP, reducedMotion: 'reduce' }, { name: 'reduced-motion' });
    const focused = () => page.evaluate(() => document.activeElement.id);
    await page.keyboard.press('Tab');
    assert.equal(await focused(), 'plug');
    await page.keyboard.press('Enter');
    await isAwake(page);
    await page.waitForFunction(() => document.activeElement.id === 'question');
    await page.keyboard.type('will it rain tomorrow?');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.card-whisper', { timeout: 30_000 });
    assert.equal(await focused(), 'question', 'focus stays in the slot for the next question');
    const running = await page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length);
    assert.equal(running, 0, 'nothing moves');
    await shoot('reply');
    const visited = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('Tab');
      visited.push(await focused());
    }
    assert.deepEqual(visited, ['insert', 'tray', 'sound', 'restart', 'about-open']);
    await page.keyboard.press('Tab');
    assert.equal(await focused(), 'help-open');
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    assert.ok(await page.locator('#about').evaluate((dialog) => dialog.open));
    await page.keyboard.press('Escape');
    assert.equal(await focused(), 'about-open');
    assert.deepEqual(problems, []);
    await context.close();
  },

  async 'trouble: offline, damaged download, no WebAssembly, then a retry that works'() {
    let mode = 'offline';
    let release;
    const held = new Promise((resolve) => { release = resolve; });
    const { context, page, shoot } = await open(DESKTOP, {
      name: 'trouble',
      before: (created) => created.route(/huggingface\.co|hf\.co/, async (route) => {
        if (mode === 'offline') return route.abort();
        if (mode === 'damaged') return route.fulfill({ body: Buffer.alloc(WEIGHTS.bytes), headers: { 'access-control-allow-origin': '*' } });
        await held;
        return route.continue();
      }),
    });
    const trouble = async (title) => {
      await page.click('#plug');
      await page.waitForFunction((expected) => document.querySelector('#sign-title').textContent === expected, title);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'plug', 'the retry button has focus');
    };
    await trouble('The line went dead');
    await shoot('offline');
    await checkHelp(page, 'offline');
    mode = 'damaged';
    await trouble('Something else arrived');
    mode = 'online';
    const waking = wake(page);
    await page.waitForSelector('.sign.warming');
    await checkHelp(page, 'warming up');
    release();
    await waking;
    await context.close();

    const old = await open(DESKTOP, { name: 'trouble', before: (created) => created.addInitScript(() => { delete window.WebAssembly; }) });
    await old.page.click('#plug');
    await old.page.waitForFunction(() => document.querySelector('#sign-title').textContent === 'She will not fit in this box');
    await old.shoot('unsupported');
    await checkHelp(old.page, 'unsupported');
    await old.context.close();
  },

  async 'recording of one exchange'() {
    const size = { width: 1280, height: 760 };
    const { context, page } = await open({ viewport: size, recordVideo: { dir: EVIDENCE, size } }, { name: 'recording' });
    const start = performance.now();
    await page.waitForTimeout(3500);
    await wake(page);
    await page.waitForTimeout(1200);
    await page.locator('#question').pressSequentially('will i ever find love?', { delay: 60 });
    await page.keyboard.press('Enter');
    await page.waitForSelector('.card-whisper', { timeout: 30_000 });
    await page.waitForTimeout(6500);
    report.recordingSeconds = Math.round((performance.now() - start) / 1000);
    await context.close();
    const video = readdirSync(EVIDENCE).find((file) => file.endsWith('.webm'));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${EVIDENCE}/${video}`, '-pix_fmt', 'yuv420p', '-crf', '24', `${EVIDENCE}/exchange.mp4`]);
    rmSync(`${EVIDENCE}/${video}`);
  },
};

// Timings come first and alone, so the other checks do not slow them down.
const [timed, ...others] = Object.entries(checks);
let failed = false;
const run = async ([name, check]) => {
  try {
    await check();
    console.log(`ok      ${name}`);
  } catch (error) {
    failed = true;
    console.log(`FAILED  ${name}\n${error.stack}`);
  }
};
await run(timed);
await Promise.all(others.map(run));
await browser.close();
server.close();
writeFileSync(`${EVIDENCE}/report.json`, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
process.exitCode = failed ? 1 : 0;
