// Plays a list of messages through the real model and prints the conversation, whispers included.
// `npm run chat -- messages.txt [seed]`, one message per line. Without a file it reads standard input.
import { readFileSync } from 'node:fs';
import * as data from '../site/data/index.js';
import { Conversation } from '../site/js/conversation.js';
import { Matcher, normalise } from '../site/js/matcher.js';
import { createNodeEngine, embedAll } from './node-engine.mjs';
import { seededRandom } from './random.mjs';
import { MATCHER_PATH } from './train.mjs';

const [path = 0, seed = String(Date.now())] = process.argv.slice(2);
const messages = readFileSync(path, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
const matcher = new Matcher(JSON.parse(readFileSync(MATCHER_PATH, 'utf8')));
const [embeddings, engine] = await Promise.all([
  embedAll(messages.map((message) => normalise(message) || '?')),
  process.env.WHISPERS === '0' ? null : createNodeEngine(),
]);

const visit = new Conversation({ matcher, data, random: seededRandom(Number(seed)) });
const print = ({ messages: said }) => {
  for (const { text, card, links } of said) {
    console.log(card ? `           [card: ${card.title}] ${card.text}` : `NEEDLE     ${text}`);
    for (const { label } of links ?? []) console.log(`             - ${label}`);
  }
};
print(visit.begin());
messages.forEach((message, index) => {
  console.log(`\nVISITOR    ${message}`);
  const turn = visit.screen(message) ?? visit.answer(message, embeddings[index]);
  print(turn);
  const whisper = turn.canWhisper && engine?.reason(message);
  if (whisper) console.log(`  (spirits)  ${whisper}`);
});
