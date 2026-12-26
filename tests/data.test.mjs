import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONFUSED, CRISIS, HARD_SUBJECTS, TOPICS } from '../site/data/oracle.js';
import { CSP } from '../scripts/csp.mjs';
import { addBase } from '../scripts/build.mjs';
import { fingerprint } from '../scripts/train.mjs';
import { Matcher, normalise } from '../site/js/matcher.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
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
  for (const { id, title, replies, followups } of [...TOPICS, ...Object.values(HARD_SUBJECTS), { ...CONFUSED, followups: ['-', '-'] }]) {
    assert.ok(title, id);
    assert.ok(replies.filter((reply) => !reply.includes('{')).length >= 3, id);
    assert.ok(followups.length >= 2 && followups.every((reply) => !reply.includes('{')), id);
  }
});

test('replies only use slots that exist, and none appears twice', () => {
  const replies = [...TOPICS.flatMap((topic) => [...topic.replies, ...topic.followups]), ...CONFUSED.replies];
  assert.equal(new Set(replies).size, replies.length);
  const slots = new Set(replies.flatMap((reply) => [...reply.matchAll(/\{(.*?)\}/g)].map(([, slot]) => slot)));
  assert.deepEqual([...slots].filter((slot) => !['name', 'pet', 'person', 'event', 'job', 'place', 'thing'].includes(slot)), []);
});

test('replies about loss and abuse have no slots', () => {
  for (const { replies, followups } of Object.values(HARD_SUBJECTS)) assert.doesNotMatch([...replies, ...followups].join(), /\{/);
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
