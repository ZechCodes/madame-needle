// Scores reply matching with the real model. `node scripts/evaluate.mjs [file]`
import { readFileSync } from 'node:fs';
import * as data from '../site/data/index.js';
import { Matcher, normalise } from '../site/js/matcher.js';
import { Conversation } from '../site/js/conversation.js';
import { embedAll } from './node-engine.mjs';
import { MATCHER_PATH } from './train.mjs';

const path = process.argv[2] ?? 'tests/heldout.json';
const cases = JSON.parse(readFileSync(path, 'utf8'))
  .map((entry) => (Array.isArray(entry) ? { text: entry[0], topics: [entry[1]] } : entry));
const matcher = new Matcher(JSON.parse(readFileSync(MATCHER_PATH, 'utf8')));
const embeddings = await embedAll(cases.map(({ text }) => normalise(text) || '?'));

const results = cases.map(({ text, topics }, index) => {
  const visit = new Conversation({ matcher, data });
  const card = visit.screen(text) ?? visit.answer(text, embeddings[index]);
  return { text, wanted: topics, got: card.topic ?? 'confused' };
});
const misses = results.filter(({ wanted, got }) => !wanted.includes(got));
const strict = results.filter(({ wanted, got }) => wanted[0] === got).length;
const known = results.filter(({ wanted }) => wanted[0] !== 'confused');
console.log(`${path}: ${results.length - misses.length}/${results.length} got an acceptable topic, ${strict} the best one.`);
console.log(`On-topic messages: ${known.filter(({ wanted, got }) => wanted.includes(got)).length}/${known.length}.`);
console.log(`Misses:`);
for (const { text, wanted, got } of misses) console.log(`  ${got.padEnd(11)} wanted ${wanted.join(' or ').padEnd(22)} ${text}`);
