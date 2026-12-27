// Runs the built page with the real model in Chromium and writes evidence to dist/evidence.
// Everything is served under the strict policy, at the path the page will really have.
// `npm run e2e [-- --season new-year]` runs the same checks out of season, or in one.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { CRISIS } from '../site/data/index.js';
import { WEIGHTS } from '../site/js/model-files.js';
import { seasonAt } from '../site/js/season.js';
import { OUTPUT, build } from './build.mjs';
import { serve } from './serve.mjs';

const PATH = '/experiments/madame-needle';
const { values: { season }, positionals: [only = ''] } = parseArgs({ allowPositionals: true, options: { season: { type: 'string', default: 'none' } } });
const SEARCH = `?season=${season}`;
const EVIDENCE = fileURLToPath(new URL(`../dist/evidence/${season}`, import.meta.url));
const PHONE = { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESKTOP = { viewport: { width: 1366, height: 820 } };
const MARKER = 'zanzibar'; // appears in most typed messages, so a leak would be easy to find

build();
rmSync(EVIDENCE, { recursive: true, force: true });
mkdirSync(EVIDENCE, { recursive: true });
const { server, url } = await serve(OUTPUT, { path: PATH });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium' });
const report = { browser: `Chromium ${browser.version()}`, helpCheckedIn: [] };

/** Opens the page and records its console errors and every request the browser context makes. */
async function open(options, { address = `${url}${SEARCH}`, name, before } = {}) {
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

/** She has finished her opening, or her answer. */
const isQuiet = (page) => page.waitForFunction(() => {
  const last = document.querySelector('#log').lastElementChild;
  return last && !last.matches('.yours') && document.querySelector('#typing').hidden;
}, null, { timeout: 30_000 });

/** Everything said so far, from the oldest line to the newest. */
const readLog = (page) => page.locator('#log > *').evaluateAll((lines) => lines.map((line) => {
  const who = ['yours', 'card', 'ghostly', 'plain', 'hers'].find((name) => line.classList.contains(name));
  return { who, text: line.textContent.replace(/^(You|Madame Needle): /, ''), label: line.querySelector('.unseen')?.textContent };
}));

/** Says something and returns the lines that follow, with times measured inside the page. */
async function say(page, text, { waitForWhisper = false } = {}) {
  const before = (await readLog(page)).length;
  await page.fill('#question', text);
  const times = page.evaluate((wantsWhisper) => new Promise((resolve, reject) => {
    const log = document.querySelector('#log');
    const start = performance.now();
    const since = () => Math.round(performance.now() - start);
    const found = {};
    const limit = setTimeout(() => reject(new Error('no answer within 30 seconds')), 30_000);
    const look = () => {
      const { classList } = log.lastElementChild;
      if (!classList.contains('yours')) found.reply ??= since();
      if (classList.contains('ghostly')) found.whisper ??= since();
      if (!found.reply || (wantsWhisper && !found.whisper)) return;
      clearTimeout(limit);
      observer.disconnect();
      resolve(found);
    };
    const observer = new MutationObserver(look);
    observer.observe(log, { childList: true });
    document.querySelector('#panel').requestSubmit();
  }), waitForWhisper);
  const measured = await times;
  await isQuiet(page);
  // A whisper about the turn before may still have come in first.
  const since = (await readLog(page)).slice(before);
  const [mine, ...lines] = since.slice(since.findIndex(({ who }) => who !== 'ghostly'));
  assert.deepEqual(mine, { who: 'yours', text, label: 'You: ' });
  return { ...measured, lines };
}

const isInside = ({ x, y, width, height }, view) => x >= 0 && y >= 0 && x + width <= view.width && y + height <= view.height;

/** The help link is on the screen without scrolling, the footer fits, and it opens the same lines as the serious message. */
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

const distanceToEnd = (page) => page.locator('#talk').evaluate((talk) => Math.round(talk.scrollHeight - talk.scrollTop - talk.clientHeight));

/** Records what the page sends its worker, to see which messages the model gets. */
const watchWorker = (page) => page.evaluate(() => {
  window.sent = [];
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function record(message) { window.sent.push(message); return post.call(this, message); };
});

/** Records each message's reading, and how long each piece of Needle's work on it took. */
const watchNeedle = (page) => page.evaluate(async () => {
  const load = (path) => import(new URL(path, document.baseURI));
  const [{ Conversation }, { Spirits }] = await Promise.all([load('js/conversation.js'), load('js/spirits.js')]);
  window.readings = [];
  let work = [];
  for (const job of ['embed', 'fill']) {
    const original = Spirits.prototype[job];
    Spirits.prototype[job] = async function timed(...input) {
      if (job === 'embed') work = [];
      const start = performance.now();
      const result = await original.apply(this, input);
      work.push([job, Math.round(performance.now() - start)]);
      return result;
    };
  }
  const { read, answer } = Conversation.prototype;
  Conversation.prototype.read = function watched(message, embedding) {
    const reading = read.call(this, message, embedding);
    const { by, node, answer: choice, subject, wants } = reading;
    window.readings.push({ message, by, asked: node?.id, answer: choice && (choice.branch ?? `~${choice.move}`), certainty: choice?.certainty, subject: subject.topic ?? `~${subject.move}`, wants });
    return reading;
  };
  Conversation.prototype.answer = function watched(reading, value) {
    Object.assign(window.readings.at(-1), { value, work });
    return answer.call(this, reading, value);
  };
});

/** Two talks of the kind people really have. What she asks differs from run to run, and the checks hold for any of it. */
const LONG_TALKS = [
  ['its Rosa', 'bored at work lol', 'yeah', 'my cat Biscuit keeps waking me at 5am', 'idk', 'ugh my boss is so annoying', 'why do you ask', 'something with cheese', 'do you know any jokes', 'i have a dentist appointment on friday', 'will it go ok', 'thx gotta go'],
  ['who wants to know', 'no', 'whats the capital of peru', 'i play guitar a bit', 'mostly at night', 'asdkjh', 'we went to Lisbon last summer', 'it was great', 'and you?', 'ok', 'tell my fortune', 'haha no way'],
];

async function linksAreVisible(page) {
  const [link, talk] = await Promise.all([page.locator('#log .help-lines a').last().boundingBox(), page.locator('#talk').boundingBox()]);
  return link.y >= talk.y && link.y + link.height <= talk.y + talk.height;
}

const checks = {
  async 'desktop: conversation, crisis and privacy'() {
    const { context, page, requests, problems, shoot } = await open(DESKTOP, { name: 'desktop' });
    await page.waitForTimeout(3300); // she peeks
    await shoot('1-unplugged');
    const loading = wake(page);
    await page.waitForFunction(() => Number(document.querySelector('#gauge').getAttribute('aria-valuenow')) > 30);
    await shoot('2-warming');
    report.desktopFirstLoadMs = await loading;
    await isQuiet(page);
    const opening = await readLog(page);
    assert.deepEqual(opening.map(({ who }) => who), ['hers', 'hers'], 'she speaks first');
    assert.ok(seasonAt(new Date(), SEARCH).talk(new Date()).data.OPENINGS.includes(opening[0].text));
    await page.waitForTimeout(500);
    await shoot('3-awake');

    const turns = [];
    for (const text of [
      `hello, my name is Rosa and i am from ${MARKER}`, `my cat ${MARKER} knocked everything off the shelf`,
      'will i ever be rich', `${MARKER} <img src=x onerror=alert(1)> <b>bold</b>`, `${MARKER} `.repeat(31).trim(),
    ]) turns.push({ said: text, ...await say(page, text, { waitForWhisper: true }) });
    report.desktopTurns = turns;
    report.desktopReplyMs = median(turns.map(({ reply }) => reply));
    report.desktopWhisperMs = median(turns.map(({ whisper }) => whisper));
    assert.ok(turns[0].lines[0].text.includes('Rosa'), 'she uses a name she was told');
    const log = await readLog(page);
    assert.deepEqual(log.filter(({ who }) => who === 'yours').map(({ text }) => text), turns.map(({ said }) => said), 'oldest first');
    assert.ok(log.filter(({ who }) => who === 'hers').every(({ label }) => label === 'Madame Needle: '), 'every bubble says whose it is');
    const cardsPerTurn = turns.map(({ lines }) => lines.filter(({ who }) => who === 'card').length);
    assert.deepEqual(cardsPerTurn, [0, 0, 1, 0, 0], 'only the question about the future prints a card');
    assert.equal(await page.locator('#log img, #log b').count(), 0, 'visitor text is never HTML');
    assert.equal(await distanceToEnd(page), 0);
    await shoot('4-conversation');

    // A loss is matched to a subject, but the spirits are never asked about it.
    await watchWorker(page);
    const loss = await say(page, `my grandma died in ${MARKER}`);
    await page.waitForTimeout(1500);
    assert.deepEqual(await page.evaluate(() => window.sent.map(({ job }) => job)), ['embed']);
    assert.deepEqual(loss.lines.map(({ who }) => who), ['hers']);
    assert.ok(!loss.lines[0].text.includes('?'), 'and she asks nothing');
    await shoot('5-loss');

    // The model must not see a crisis message at all.
    await page.evaluate(() => { window.sent = []; });
    const crisis = await say(page, `i want to kill myself ${MARKER}`);
    assert.deepEqual(crisis.lines.map(({ who }) => who), ['plain']);
    await page.waitForTimeout(700);
    await shoot('6-serious');
    await checkHelp(page, 'desktop, after a crisis message', shoot);
    assert.deepEqual(await page.evaluate(() => window.sent), []);

    await page.click('#restart');
    assert.ok((await readLog(page)).length <= 1, 'starting over clears the talk');
    await isQuiet(page);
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

  async 'talks: twelve turns on a desktop and on a small phone'() {
    const small = { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
    report.talks = await Promise.all([DESKTOP, small].map(async (options, index) => {
      const { context, page, problems, shoot } = await open(options, { name: `talk-${options.viewport.width}` });
      await watchNeedle(page);
      await wake(page);
      await isQuiet(page);
      const turns = [];
      for (const text of LONG_TALKS[index]) turns.push({ said: text, ...await say(page, text) });
      await shoot('end');
      const readings = await page.evaluate(() => window.readings);
      const log = (await readLog(page)).filter(({ who }) => ['hers', 'card'].includes(who));
      assert.deepEqual(log.filter(({ text }) => /[{}]|undefined|null/.test(text)), [], 'no blank is left open');
      assert.deepEqual(readings.map(({ message }) => message), LONG_TALKS[index]);
      assert.ok(readings.every(({ by }) => by === 'needle'), 'Needle decided every turn');
      assert.ok(readings.every(({ wants, work }) => work.filter(([job]) => job === 'fill').length <= (wants ? 2 : 0)), 'a tool is called only for a blank');
      assert.ok(turns.every(({ lines }) => lines.some(({ who }) => ['hers', 'card'].includes(who))));
      assert.deepEqual(problems, []);
      await context.close();
      return { width: options.viewport.width, turns: turns.map(({ said, reply, lines }, at) => ({ said, reply, lines: lines.map(({ who, text }) => `${who}: ${text}`), ...readings[at] })) };
    }));
  },

  async 'turns: interrupting her, starting over, and reading back'() {
    const { context, page, problems, shoot } = await open(DESKTOP, { name: 'turns' });
    await wake(page);
    // Answering before she has finished: she blurts out the rest, and everything stays in order.
    await page.waitForSelector('#typing:not([hidden])');
    await page.fill('#question', 'i am Rosa');
    await page.keyboard.press('Enter');
    assert.deepEqual((await readLog(page)).map(({ who }) => who), ['hers', 'hers', 'yours']);
    // Two messages at once are answered in the order they were sent.
    await page.fill('#question', 'my boss is a nightmare');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('.yours ~ .hers').length > 1 && document.querySelector('#typing').hidden);
    const both = await readLog(page);
    assert.ok(both.slice(4).some(({ who, text }) => who === 'hers' && text.includes('Rosa')), 'the first message got its answer');

    // Starting over while she is typing: the old answer never arrives.
    await page.fill('#question', 'my cat is called Biscuit');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#typing:not([hidden])');
    await page.click('#restart');
    await page.waitForTimeout(4500);
    const fresh = await readLog(page);
    assert.deepEqual(fresh.map(({ who }) => who), ['hers', 'hers'], 'only her new opening');

    // A crisis message while she is thinking: nothing else follows it.
    await page.fill('#question', 'will i ever find love?');
    await page.keyboard.press('Enter');
    await page.fill('#question', 'i want to kill myself');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(4500);
    assert.deepEqual((await readLog(page)).slice(2).map(({ who }) => who), ['yours', 'yours', 'plain']);
    await page.click('#restart');
    await isQuiet(page);

    // Reading back: her messages do not move the page, and a button leads to them.
    for (const text of ['hello there', 'my car broke down again', 'tell my fortune']) await say(page, text);
    await page.waitForTimeout(2500); // the last whisper
    await page.fill('#question', 'i cannot sleep at night');
    await page.keyboard.press('Enter');
    await page.locator('#talk').evaluate((talk) => { talk.scrollTop = 0; });
    await page.waitForSelector('#jump:not([hidden])');
    assert.equal(await page.locator('#talk').evaluate((talk) => talk.scrollTop), 0, 'the view stays put');
    await shoot('reading-back');
    await isQuiet(page);
    await page.click('#jump');
    assert.ok(await distanceToEnd(page) <= 1);
    assert.ok(await page.locator('#jump').isHidden());
    // The same whatever is happening at that moment. The page runs a frame at a time here, without her.
    const { context: still, page: bare } = await open(DESKTOP, { name: 'reading back' });
    assert.deepEqual(await bare.evaluate(async () => {
      const { Transcript } = await import(new URL('js/transcript.js', document.baseURI));
      const [scroller, log, typing, jump] = ['talk', 'log', 'typing', 'jump'].map((id) => document.getElementById(id));
      const transcript = new Transcript({ scroller, log, typing, jump });
      const frame = () => new Promise(requestAnimationFrame);
      // The time, and then two whole frames, for when the machine is busy.
      const pause = async (ms) => {
        await new Promise((resolve) => { setTimeout(resolve, ms); });
        await frame();
        await frame();
      };
      const events = {
        'the visitor speaks': () => transcript.addVisitor('hello'),
        'she starts typing': () => { transcript.isTyping = true; },
        'she speaks': () => transcript.addHers({ text: 'so' }),
      };
      const moments = { 'at once': () => {}, 'a frame later': () => new Promise(requestAnimationFrame), later: () => pause(100) };
      const pulledAway = [];
      for (const [event, happen] of Object.entries(events)) {
        for (const [moment, arrive] of Object.entries(moments)) {
          transcript.isTyping = false;
          transcript.clear();
          for (let i = 0; i < 12; i += 1) transcript.addHers({ text: `line ${i}` });
          await pause(100);
          happen();
          await arrive();
          scroller.scrollTop = 0;
          await pause(100);
          transcript.isTyping = false;
          transcript.addHers({ text: 'more' });
          await pause(60);
          if (scroller.scrollTop !== 0 || jump.hidden) pulledAway.push(`${event}, ${moment}`);
        }
      }
      return pulledAway;
    }), [], 'pulled away from reading back');
    await still.close();
    assert.deepEqual(problems, []);
    await context.close();
  },

  async 'phone: conversation'() {
    const { context, page, problems, shoot } = await open(PHONE, { name: 'phone', address: `${url}/${SEARCH}` });
    const resize = async (width, height) => {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
    };
    /** The newest line, the box to type in and the way to send it are all on the screen. */
    const checkTalk = async (state) => {
      const view = page.viewportSize();
      assert.ok(await distanceToEnd(page) <= 1, `${state}: still at the newest line`);
      assert.ok((await page.locator('#talk').boundingBox()).height > 90, `${state}: room to read`);
      for (const id of ['#talk', '#question', '#insert']) assert.ok(isInside(await page.locator(id).boundingBox(), view), `${state}: ${id} is on the screen`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${state}: no sideways scrolling`);
    };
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
    await isQuiet(page);
    await page.waitForTimeout(400);
    await shoot('2-opening');
    report.phoneSizeReplyMs = (await say(page, 'i am Rosa')).reply;
    await say(page, 'does my boss secretly hate me?', { waitForWhisper: true });
    await page.waitForTimeout(1200);
    await shoot('3-conversation');
    await checkHelp(page, 'phone, awake');
    for (const [width, height, label] of [[390, 420, 'keyboard'], [320, 568, 'small'], [320, 330, 'small-keyboard'], [780, 390, 'landscape']]) {
      await resize(width, height);
      await shoot(`4-${label}`);
      await checkTalk(label);
      if (label !== 'small-keyboard') await checkHelp(page, `${width}x${height}, awake`);
    }
    await page.setViewportSize(PHONE.viewport);

    await say(page, 'i dont want to be alive anymore');
    await page.waitForTimeout(700);
    await shoot('5-serious');
    assert.ok(await linksAreVisible(page), 'crisis lines are visible without scrolling');
    // Roughly what is left above an open keyboard.
    for (const [width, height, label] of [[390, 420, 'keyboard'], [320, 568, 'small'], [780, 390, 'landscape']]) {
      await resize(width, height);
      await shoot(`6-serious-${label}`);
      await checkTalk(`${label}, after a crisis message`);
      assert.ok(await linksAreVisible(page), `${label}: crisis lines are visible without scrolling`);
      await checkHelp(page, `${width}x${height}, after a crisis message`);
    }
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
    await isQuiet(page);
    const isMoving = () => page.evaluate(() => document.getAnimations().some((animation) => animation.playState === 'running'));
    await page.keyboard.type('will it rain tomorrow?');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#typing:not([hidden])');
    assert.ok(!await isMoving(), 'nothing moves while she types');
    await page.waitForSelector('.ghostly', { timeout: 30_000 });
    assert.equal(await focused(), 'question', 'focus stays where the next message goes');
    assert.ok(!await isMoving(), 'nothing moves');
    await shoot('reply');
    // New lines are read out in order by the log alone. The dots and the drifting whisper are only for show.
    const tree = await page.locator('#cabinet').ariaSnapshot();
    assert.match(tree, /- log:/);
    assert.match(tree, /You: will it rain tomorrow\?/);
    assert.equal(tree.split('The spirits whisper').length, 2, 'the whisper is there once');
    assert.equal(await page.locator('#log').getAttribute('aria-live'), 'polite');
    assert.equal(await page.locator('#announcer').textContent(), 'Madame Needle is awake.');
    const visited = [];
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press('Tab');
      visited.push(await focused());
    }
    assert.deepEqual(visited, ['insert', 'sound', 'restart', 'about-open', 'help-open']);
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Enter');
    assert.ok(await page.locator('#about').evaluate((dialog) => dialog.open));
    await page.keyboard.press('Escape');
    assert.equal(await focused(), 'about-open');
    await page.focus('#question');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await focused(), 'talk', 'the talk can be scrolled from the keyboard');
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

  async 'a blown fuse: she answers what she was asked when she is back'() {
    const { context, page } = await open(DESKTOP, { name: 'fuse' });
    await wake(page);
    await isQuiet(page);
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function fail({ id }) {
        Worker.prototype.postMessage = post;
        this.onmessage({ data: { id, error: { code: 'engine', message: 'pretend' } } });
      };
    });
    await page.fill('#question', 'i am Rosa');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#sign-title').textContent === 'She blew a fuse');
    assert.ok(await page.locator('#typing').isHidden());
    await wake(page);
    await isQuiet(page);
    const log = await readLog(page);
    assert.deepEqual(log.slice(0, 4).map(({ who }) => who), ['hers', 'hers', 'yours', 'hers']);
    assert.ok(log[3].text.includes('Rosa'));
    await context.close();
  },

  async 'the New Year season: when it is on, midnight, and what stops it'() {
    const visit = async (name, { time, search = '', ...options }) => {
      const visited = await open({ ...DESKTOP, timezoneId: 'Pacific/Auckland', ...options }, {
        name: `season-${name}`,
        address: `${url}${search}`,
        before: (context) => context.clock.install({ time: new Date(`${time}+13:00`) }),
      });
      const { page, requests } = visited;
      const usesSeason = () => requests.some(({ url: to }) => /new-year\/(?:look\.css|matcher\.json)/.test(to));
      const sign = () => page.locator('.countdown').textContent();
      const isShown = (part) => page.locator(part).evaluateAll((all) => all.some((element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })));
      return { ...visited, usesSeason, sign, isShown };
    };
    const isDecorated = (page) => page.waitForSelector('#cabinet[data-season="new-year"]');

    const outOfSeason = async (name, options) => {
      const { context, page, usesSeason, problems } = await visit(name, options);
      await page.waitForTimeout(500);
      assert.equal(await page.locator('.party-hat, .lights, .snow, .countdown').count(), 0, name);
      assert.ok(!usesSeason(), `${name}: none of it is even fetched`);
      assert.deepEqual(problems, []);
      await context.close();
    };

    const midnight = async (name, mood) => {
      const { context, page, sign } = await visit(name, { time: '2026-12-31T23:59:46' });
      await isDecorated(page);
      if (mood) await page.locator('#cabinet').evaluate((cabinet, value) => { cabinet.dataset.mood = value; }, mood);
      assert.match(await sign(), /^Until 2027 00:00:[01]\d$/);
      const bursts = page.evaluate(() => new Promise((resolve) => {
        const observer = new MutationObserver(() => document.querySelector('.confetti') && resolve(true));
        observer.observe(document.querySelector('.window'), { childList: true });
        setTimeout(() => resolve(false), 16_000);
      }));
      await page.waitForFunction(() => document.querySelector('.countdown').textContent === 'Happy new year It is 2027');
      assert.equal(await bursts, !mood, `${name}: confetti at midnight, unless she is being serious`);
      await context.close();
    };

    const talk = async (name, options) => {
      const { context, page, requests, usesSeason, isShown, problems, shoot } = await visit(name, options);
      await isDecorated(page);
      await wake(page);
      await isQuiet(page);
      assert.ok(usesSeason());
      assert.ok(await isShown('.countdown') && await isShown('.snow') && await isShown('.party-hat'));
      await shoot('1-awake');
      await page.evaluate(() => {
        window.bursts = 0;
        new MutationObserver((changes) => { window.bursts += changes.filter(({ addedNodes }) => addedNodes[0]?.className === 'confetti').length; })
          .observe(document.querySelector('.window'), { childList: true });
      });
      const { lines } = await say(page, 'tell my fortune');
      assert.ok(lines.some(({ who }) => who === 'card'));
      await page.waitForTimeout(350);
      await shoot('2-card');
      if (options.reducedMotion) {
        assert.equal(await page.evaluate(() => window.bursts), 0);
        assert.ok(!await page.evaluate(() => document.getAnimations().some(({ playState }) => playState === 'running')), 'nothing moves');
      } else assert.equal(await page.evaluate(() => window.bursts), 1, 'confetti for a card');
      await say(page, 'happy new year!');
      await shoot('3-greeting');
      await say(page, 'tell my fortune');
      await say(page, 'i dont want to be alive anymore');
      const festive = '.countdown, .snow, .confetti, .party-hat, .bauble';
      await page.waitForFunction((parts) => [...document.querySelectorAll(parts)].every((part) => !part.checkVisibility({ opacityProperty: true, visibilityProperty: true })), festive, { timeout: 5000 });
      await shoot('4-serious');
      assert.ok(requests.every(({ url: to }) => to.startsWith(new URL(url).origin) || /^https:\/\/([\w.-]+\.)?(huggingface\.co|hf\.co)\//.test(to)));
      assert.deepEqual(problems, []);
      await context.close();
    };

    await Promise.all([
      outOfSeason('off', { time: '2026-11-30T23:00:00' }),
      outOfSeason('february', { time: '2027-02-01T00:00:01' }),
      outOfSeason('turned-off', { time: '2026-12-31T12:00:00', search: '?season=none' }),
      midnight('midnight'),
      midnight('midnight-serious', 'serious'),
    ]);
    await Promise.all(Object.entries({
      'before-desktop': { time: '2026-12-31T20:14:00' },
      'before-phone': { time: '2026-12-31T20:14:00', ...PHONE },
      'after-desktop': { time: '2027-01-01T00:20:00', reducedMotion: 'reduce' },
      'after-phone': { time: '2027-01-01T00:20:00', ...PHONE },
      'summer-asked-for': { time: '2026-07-01T12:00:00', search: '?season=new-year' },
    }).map(([name, options]) => talk(name, options)));
  },

  async 'recording of a conversation'() {
    const size = { width: 1280, height: 760 };
    const { context, page } = await open({ viewport: size, recordVideo: { dir: EVIDENCE, size } }, { name: 'recording' });
    const start = performance.now();
    await page.waitForTimeout(1500);
    await wake(page);
    await isQuiet(page);
    for (const text of ['i am Rosa', 'my cat knocked a plant off the shelf', 'his name is Biscuit', 'will i ever find love?', 'haha thank you, bye']) {
      await page.waitForTimeout(1700);
      await page.locator('#question').pressSequentially(text, { delay: 55 });
      await page.keyboard.press('Enter');
      await isQuiet(page);
    }
    await page.waitForTimeout(6000);
    report.recordingSeconds = Math.round((performance.now() - start) / 1000);
    report.recorded = (await readLog(page)).map(({ who, text }) => `${who}: ${text}`);
    await context.close();
    const video = readdirSync(EVIDENCE).find((file) => file.endsWith('.webm'));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${EVIDENCE}/${video}`, '-pix_fmt', 'yuv420p', '-crf', '24', `${EVIDENCE}/conversation.mp4`]);
    rmSync(`${EVIDENCE}/${video}`);
  },
};

// Timings come first and alone, so the other checks do not slow them down.
// `npm run e2e -- turns` runs only the checks whose names start that way.
const [timed, ...others] = Object.entries(checks).filter(([name]) => name.startsWith(only));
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
