import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { CSP } from '../scripts/csp.mjs';
import { addBase } from '../scripts/build.mjs';
import { hasSlots } from '../site/js/memory.js';
import { BLANKS } from '../site/data/blanks.js';
import { findExamples, fingerprint } from '../scripts/train.mjs';
import { Matcher } from '../site/js/matcher.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { CALLBACKS, CRISIS, GENTLY, HARD_SUBJECTS, TOPICS, TREE } = data;
const topics = new Set(TOPICS.map(({ id }) => id));
const asked = [...TREE, ...CALLBACKS];
const model = JSON.parse(read('../site/data/matcher.json'));

test('the matcher was trained on the current examples (if not: npm run vectors)', () => {
  assert.equal(model.fingerprint, fingerprint());
});

test('the matcher gives every way an answer can go a finite score', () => {
  const matcher = new Matcher(model);
  for (const { id, branches } of asked) {
    const { answer, subjects, mentions } = matcher.score(new Float32Array(3072).fill(0.01), id);
    for (const branch of branches) assert.ok(branch.id in answer, `${id} > ${branch.id}`);
    for (const scores of [answer, subjects, mentions]) assert.ok(Object.values(scores).every(Number.isFinite), id);
    for (const topic of topics) assert.ok(topic in subjects, topic);
  }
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
  if (typeof value === 'string') return ['id', 'topic', 'title', 'examples', 'near', 'learns', 'about', 'hears', 'fills', 'then', 'unless', 'label', 'href', 'BLANKS'].includes(key) ? [] : [value];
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
  const groups = [...TOPICS, ...asked, ...Object.values(HARD_SUBJECTS), ...Object.entries(data).filter(([name]) => !['TOPICS', 'TREE', 'CALLBACKS', 'HARD_SUBJECTS'].includes(name)).map(([, value]) => value)];
  const all = groups.flatMap((group) => [...new Set(collectLines(group).filter(Boolean))]);
  assert.deepEqual(all.filter((line, index) => all.indexOf(line) !== index), []);
  for (const { id, replies, followups } of TOPICS) assert.equal(new Set([...(replies ?? []), ...followups]).size, (replies ?? []).length + followups.length, id);
});

test('a line for a message she is unsure of claims nothing, and hints at nothing bad', () => {
  // On a sore subject she is never vague. Asking for a card, leaving or asking what she is are not to be vague about.
  assert.deepEqual(TOPICS.filter(({ cold }) => !cold).map(({ id }) => id).toSorted(), ['angry', 'future', 'goodbye', 'health', 'identity', 'sad', 'stress']);
  const vague = [...data.COLD, ...data.HALF_GOODBYE, ...data.DETAIL, ...TOPICS.flatMap(({ cold = [] }) => cold)];
  assert.ok(vague.every((line) => !hasSlots(line.replace('{it}', ''))));
  assert.deepEqual(vague.filter((line) => /\b(ill|sick|dead|death|die|dying|dies|grave|betray\w*|cheat\w*|lying|danger\w*|harm|warn\w*|afraid|curse\w*|blood|doom)\b/i.test(line)), []);
});

test('the visitor\'s own words only ever open a sentence', () => {
  for (const line of lines.filter((text) => text.includes('{it}'))) assert.match(line, /^(?:.*[.!?] )?\{it\}[^{]*$/, line);
});

test('every question can take any answer, and leads somewhere that exists', () => {
  const ids = asked.map(({ id }) => id);
  const facts = ['name', 'pet', 'person', 'event', 'job', 'place', 'thing'];
  assert.equal(new Set(ids).size, ids.length);
  for (const { id, topic, near = [], ask, branches, other = [], learns, about, unless } of asked) {
    assert.ok(typeof ask === 'string', id);
    assert.ok(other.length > 0 && !other.some((line) => line.includes('{it}')), `${id}: a reaction for an answer she could not place`);
    for (const subject of [topic, ...near].filter(Boolean)) assert.ok(topics.has(subject), `${id}: ${subject}`);
    for (const fact of [learns, about, unless].filter(Boolean)) assert.ok(facts.includes(fact), `${id}: ${fact}`);
    if (learns) assert.ok(branches.some(({ fills }) => BLANKS[fills]?.fact === learns), `${id}: a branch that learns ${learns}`);
    assert.equal(new Set(branches.map((branch) => branch.id)).size, branches.length, id);
    for (const { id: branch, hears, says, fills, then } of branches) {
      const at = `${id} > ${branch}`;
      assert.ok(hears, at);
      assert.ok(says.length > 0, at);
      if (then) assert.ok(ids.includes(then), `${at}: ${then}`);
      if (fills) assert.ok(BLANKS[fills], `${at}: ${fills}`);
      else assert.ok(!says.some((line) => line.includes('{it}')) && says.some((line) => !hasSlots(line) || (about && line.includes(`{${about}}`))), `${at}: nothing fills its lines`);
    }
  }
  for (const { id, about } of CALLBACKS) assert.ok(about, id);
});

test('replies about loss, abuse and a crisis have no slots', () => {
  for (const line of collectLines({ HARD_SUBJECTS, GENTLY, CRISIS })) assert.ok(!hasSlots(line), line);
});

test('nearly all of the held-out messages are new to her, and the rest are left out of the scores', () => {
  const isExample = findExamples();
  const heldOut = (name) => JSON.parse(read(`./heldout/${name}.json`));
  for (const name of ['replies', 'messages', 'subjects']) {
    const all = heldOut(name);
    const fresh = all.filter(({ node, text }) => !isExample(text, node));
    assert.ok(fresh.length >= 100 && fresh.length > all.length * 0.85, `${name}: ${fresh.length} of ${all.length}`);
  }
  assert.ok(isExample('Yes!') && isExample('bye'));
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
