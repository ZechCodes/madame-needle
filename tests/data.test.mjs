import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { CSP } from '../scripts/csp.mjs';
import { addBase } from '../scripts/build.mjs';
import { dress } from '../site/js/season.js';
import { newYear } from '../site/seasons/new-year/index.js';
import { hasSlots } from '../site/js/memory.js';
import { MATCHERS, findExamples, fingerprint, lessons } from '../scripts/train.mjs';
import { Matcher } from '../site/js/matcher.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const heldOut = (name) => JSON.parse(read(`./heldout/${name}.json`));
const { CRISIS, HARD_SUBJECTS } = data;
/** All that she can say, in and out of season. */
const WAYS = Object.entries({ 'every day': data, 'new year, before and after midnight': dress(newYear.everything).data }).map(([when, said]) => ({
  ...said, when, said, asked: [...said.TREE, ...said.CALLBACKS], topics: new Set(said.TOPICS.map(({ id }) => id)), lines: collectLines({ ...said }).filter(Boolean),
}));
/** A rule for every one of them. */
const testEach = (name, check) => WAYS.forEach((way) => test(`${name} (${way.when})`, () => check(way)));

/** Every line in part of what she says, wherever it is kept. */
function collectLines(value, key = '') {
  if (typeof value === 'string') return ['id', 'topic', 'title', 'examples', 'asks', 'near', 'learns', 'about', 'hears', 'fills', 'then', 'unless', 'card', 'label', 'href', 'BLANKS'].includes(key) ? [] : [value];
  if (Array.isArray(value)) return value.flatMap((item) => collectLines(item, key));
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([name, item]) => collectLines(item, name)) : [];
}

test('each matcher was trained on the current examples (if not: npm run vectors)', () => {
  for (const { id, path, data: known } of MATCHERS) assert.equal(JSON.parse(readFileSync(path, 'utf8')).fingerprint, fingerprint(lessons(known)), id);
});

test('each matcher gives every way an answer can go a finite score', () => {
  for (const { path, data: known } of MATCHERS) {
    const matcher = new Matcher(JSON.parse(readFileSync(path, 'utf8')));
    for (const { id, branches } of [...known.TREE, ...known.CALLBACKS]) {
      const { answer, subjects, mentions } = matcher.score(new Float32Array(3072).fill(0.01), id);
      for (const branch of branches) assert.ok(branch.id in answer, `${id} > ${branch.id}`);
      for (const scores of [answer, subjects, mentions]) assert.ok(Object.values(scores).every(Number.isFinite), id);
      for (const topic of known.TOPICS) assert.ok(topic.id in subjects, topic.id);
    }
  }
});

testEach('every topic has enough to say without knowing anything about the visitor', ({ TOPICS }) => {
  for (const { id, title, replies, fortunes, followups } of TOPICS) {
    assert.ok(title, id);
    assert.ok(replies || fortunes, id);
    for (const lines of [replies, fortunes].filter(Boolean)) assert.ok(lines.filter((line) => !hasSlots(line)).length >= 3, id);
    assert.ok(followups.length >= 2 && !followups.some(hasSlots), id);
  }
  assert.ok(TOPICS.find(({ id }) => id === 'future').fortunes, 'the cards every other topic falls back on');
});

testEach('lines only use slots that exist', ({ lines }) => {
  assert.ok(lines.length > 700, `${lines.length} lines`);
  const slots = new Set(lines.flatMap((line) => [...line.matchAll(/\{(.*?)\}/g)].map(([, slot]) => slot)));
  assert.deepEqual([...slots].filter((slot) => !['name', 'pet', 'person', 'event', 'job', 'place', 'thing', 'it'].includes(slot)), []);
});

testEach('no line belongs to two subjects', ({ said, asked, TOPICS }) => {
  // One question may use a line both for an answer in the visitor's words and for one it could not read.
  const groups = [...TOPICS, ...asked, ...Object.values(HARD_SUBJECTS), ...Object.entries(said).filter(([name]) => !['TOPICS', 'TREE', 'CALLBACKS', 'HARD_SUBJECTS'].includes(name)).map(([, value]) => value)];
  const all = groups.flatMap((group) => [...new Set(collectLines(group).filter(Boolean))]);
  assert.deepEqual(all.filter((line, index) => all.indexOf(line) !== index), []);
  for (const { id, replies, followups } of TOPICS) assert.equal(new Set([...(replies ?? []), ...followups]).size, (replies ?? []).length + followups.length, id);
});

testEach('a line for a message she is unsure of claims nothing, and hints at nothing bad', ({ TOPICS }) => {
  // On a sore subject she is never vague. Asking for a card, leaving or asking what she is are not to be vague about.
  assert.deepEqual(TOPICS.filter(({ cold }) => !cold).map(({ id }) => id).toSorted(), ['angry', 'future', 'goodbye', 'health', 'identity', 'sad', 'stress']);
  const vague = [...data.COLD, ...data.HALF_GOODBYE, ...data.DETAIL, ...TOPICS.flatMap(({ cold = [] }) => cold)];
  assert.ok(vague.every((line) => !hasSlots(line.replace('{it}', ''))));
  assert.deepEqual(vague.filter((line) => /\b(ill|sick|dead|death|die|dying|dies|grave|betray\w*|cheat\w*|lying|danger\w*|harm|warn\w*|afraid|curse\w*|blood|doom)\b/i.test(line)), []);
});

testEach('the visitor\'s own words only ever open a sentence', ({ lines }) => {
  for (const line of lines.filter((text) => text.includes('{it}'))) assert.match(line, /^(?:.*[.!?] )?\{it\}[^{]*$/, line);
});

testEach('every question can take any answer, and leads somewhere that exists', ({ asked, topics, CALLBACKS, BLANKS, TOPICS }) => {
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
    for (const { id: branch, hears, says, fills, then, card } of branches) {
      const at = `${id} > ${branch}`;
      assert.ok(hears, at);
      assert.ok(says.length > 0, at);
      if (card && card !== true) assert.ok(TOPICS.some((topic) => topic.id === card && topic.fortunes?.length >= 3), `${at}: ${card}`);
      if (then) assert.ok(ids.includes(then), `${at}: ${then}`);
      if (fills) assert.ok(BLANKS[fills], `${at}: ${fills}`);
      else assert.ok(!says.some((line) => line.includes('{it}')) && says.some((line) => !hasSlots(line) || (about && line.includes(`{${about}}`))), `${at}: nothing fills its lines`);
    }
  }
  for (const { id, about } of CALLBACKS) assert.ok(about, id);
});

testEach('replies about loss, abuse and a crisis have no slots', ({ GENTLY }) => {
  for (const line of collectLines({ HARD_SUBJECTS, GENTLY, CRISIS })) assert.ok(!hasSlots(line), line);
});

test('nearly all of the held-out messages are new to her, and the rest are left out of the scores', () => {
  const isExample = findExamples();
  for (const name of ['replies', 'messages', 'subjects']) {
    const all = heldOut(name);
    const fresh = all.filter(({ node, text }) => !isExample(text, node));
    assert.ok(fresh.length >= 100 && fresh.length > all.length * 0.85, `${name}: ${fresh.length} of ${all.length}`);
  }
  const isSeasonal = findExamples(lessons(MATCHERS.find(({ id }) => id === newYear.id).data));
  for (const name of ['replies', 'subjects', 'goodbyes']) {
    const all = heldOut(`new-year/${name}`);
    const fresh = all.filter(({ node, text }) => !isSeasonal(text, node, name === 'goodbyes'));
    assert.ok(fresh.length > all.length * 0.75, `new-year/${name}: ${fresh.length} of ${all.length}`);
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

test('an example that a season has its own subject for is taught as that subject only', () => {
  const subjectsOf = (which) => lessons(MATCHERS.find(({ id }) => id === which).data).subjects.filter(([, message]) => message === 'merry christmas').map(([label]) => label);
  assert.deepEqual(subjectsOf('none'), ['greeting']);
  assert.deepEqual(subjectsOf(newYear.id), ['christmas']);
});
