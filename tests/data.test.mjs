import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { CSP } from '../scripts/csp.mjs';
import { addBase } from '../scripts/build.mjs';
import { hasSlots } from '../site/js/memory.js';
import { fingerprint } from '../scripts/train.mjs';
import { Matcher, normalise } from '../site/js/matcher.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { CALLBACKS, CRISIS, GENTLY, HARD_SUBJECTS, QUESTIONS, TOPICS } = data;
const topics = new Set(TOPICS.map(({ id }) => id));
const asked = [...QUESTIONS, ...CALLBACKS];
const model = JSON.parse(read('../site/data/matcher.json'));

test('the matcher was trained on the current examples (if not: npm run vectors)', () => {
  assert.equal(model.fingerprint, fingerprint(TOPICS));
});

test('the matcher gives every topic a finite score', () => {
  const scores = new Matcher(model).score('will i be rich', new Float32Array(3072).fill(0.01));
  assert.equal(scores.length, TOPICS.length);
  assert.ok(scores.every(Number.isFinite));
});

test('every topic has enough to say without knowing anything about the visitor', () => {
  for (const { id, title, replies, fortunes, followups } of TOPICS) {
    assert.ok(title, id);
    assert.ok(replies || fortunes, id);
    for (const lines of [replies, fortunes].filter(Boolean)) assert.ok(lines.filter((line) => !hasSlots(line)).length >= 3, id);
    assert.ok(followups.length >= 2 && !followups.some(hasSlots), id);
  }
  assert.ok(TOPICS.find(({ id }) => id === 'future').fortunes, 'the cards every other topic falls back on');
});

/** Every line she can say, wherever it is kept. */
function collectLines(value, key = '') {
  if (typeof value === 'string') return ['id', 'topic', 'title', 'examples', 'near', 'learns', 'about', 'heard', 'then', 'thenNo', 'label', 'href'].includes(key) ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((item) => collectLines(item, key));
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([name, item]) => collectLines(item, name)) : [];
}
const lines = collectLines({ ...data }).filter(Boolean);

test('lines only use slots that exist', () => {
  assert.ok(lines.length > 700, `${lines.length} lines`);
  const slots = new Set(lines.flatMap((line) => [...line.matchAll(/\{(.*?)\}/g)].map(([, slot]) => slot)));
  assert.deepEqual([...slots].filter((slot) => !['name', 'pet', 'person', 'event', 'job', 'place', 'thing', 'it'].includes(slot)), []);
});

test('no line belongs to two subjects', () => {
  // One question may use a line both for an answer in the visitor's words and for one it could not read.
  const groups = [...TOPICS, ...asked, ...Object.values(HARD_SUBJECTS), ...Object.entries(data).filter(([name]) => !['TOPICS', 'QUESTIONS', 'CALLBACKS', 'HARD_SUBJECTS'].includes(name)).map(([, value]) => value)];
  const all = groups.flatMap((group) => [...new Set(collectLines(group).filter(Boolean))]);
  assert.deepEqual(all.filter((line, index) => all.indexOf(line) !== index), []);
  for (const { id, replies, followups } of TOPICS) assert.equal(new Set([...(replies ?? []), ...followups]).size, (replies ?? []).length + followups.length, id);
});

test('the visitor\'s own words only ever open a sentence', () => {
  for (const line of lines.filter((text) => text.includes('{it}'))) assert.match(line, /^(?:.*[.!?] )?\{it\}[^{]*$/, line);
});

test('every question can take any answer, and leads somewhere that exists', () => {
  const ids = asked.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const question of asked) {
    const { id, topic, near = [], ask, options = [], got = [], other = [], learns, about, then, thenNo } = question;
    assert.ok(typeof ask === 'string', id);
    assert.ok(other.length > 0 && !other.some((line) => /\{it\}/.test(line)), `${id}: a reaction for an answer she could not read`);
    // Lines with {it} are skipped when the words are not fit to say back.
    assert.ok(got.length === 0 || got.concat(other).some((line) => !line.includes('{it}')), id);
    for (const subject of [topic, ...near].filter(Boolean)) assert.ok(topics.has(subject), `${id}: ${subject}`);
    for (const next of [then, thenNo, ...options.map((option) => option.then)].filter(Boolean)) assert.ok(ids.includes(next), `${id}: ${next}`);
    for (const slot of [learns, about].filter(Boolean)) assert.ok(['name', 'pet', 'person', 'event', 'job', 'place', 'thing'].includes(slot), `${id}: ${slot}`);
    const heard = options.flatMap((option) => option.heard.split(',').map((phrase) => phrase.trim()));
    assert.equal(new Set(heard).size, heard.length, `${id}: no answer belongs to two options`);
    for (const phrase of heard) assert.equal(normalise(phrase), phrase, `${id}: "${phrase}" could never be heard`);
  }
  for (const { id, about } of CALLBACKS) assert.ok(about, id);
});

test('replies about loss, abuse and a crisis have no slots', () => {
  for (const line of collectLines({ HARD_SUBJECTS, GENTLY, CRISIS })) assert.ok(!hasSlots(line), line);
});

test('none of the held-out messages is a training example', () => {
  const examples = new Set(TOPICS.flatMap((topic) => topic.examples.map(normalise)));
  const heldOut = JSON.parse(read('./heldout.json'));
  assert.ok(heldOut.length >= 40);
  assert.deepEqual(heldOut.map((entry) => normalise(entry.text)).filter((text) => examples.has(text)), []);
});

test('crisis links are phone numbers or https', () => {
  for (const { href } of CRISIS.links) assert.match(href, /^(tel:\d+|https:\/\/)/);
});

test('the page carries the policy it is tested under, and has nothing inline', () => {
  const html = read('../site/index.html');
  assert.ok(html.includes(`content="${CSP}"`));
  assert.doesNotMatch(html, /<style|\sstyle=|\son\w+=|<script(?![^>]*\ssrc=)/);
  assert.ok(read('../README.md').includes(CSP.replaceAll('; ', ';\n')), 'the README lists the same policy');
});

test('the build puts the base before the first relative URL and rejects odd ones', () => {
  const html = addBase(read('../site/index.html'), '/a/b/');
  assert.ok(html.indexOf('<base href="/a/b/">') < html.search(/(href|src)="(?!\/a\/b\/)/));
  for (const base of ['a/', '/a', '/a"/', 'https://x/']) assert.throws(() => addBase('<meta charset="utf-8">', base));
});
