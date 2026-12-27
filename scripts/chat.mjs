// Plays a list of messages through the real model and prints the conversation, whispers included.
// `npm run chat -- messages.txt [seed]`, one message per line. Without a file it reads standard input.
// `TODAY=2026-12-31` plays it on that day, in the season it falls in. Without that, no season is on.
import { readFileSync } from 'node:fs';
import { fillBlank } from '../site/js/blanks.js';
import { Conversation } from '../site/js/conversation.js';
import { Matcher, normalise } from '../site/js/matcher.js';
import { seasonAt } from '../site/js/season.js';
import { createNodeEngine, embedAll } from './node-engine.mjs';
import { seededRandom } from './random.mjs';

const [path = 0, seed = String(Date.now())] = process.argv.slice(2);
const messages = readFileSync(path, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean);
const today = new Date(process.env.TODAY ? `${process.env.TODAY}T12:00` : Date.now());
const season = seasonAt(today, process.env.TODAY ? '' : '?season=none');
const talk = season.talk(today);
const matcher = new Matcher(JSON.parse(readFileSync(season.matcher, 'utf8')));
const [embeddings, engine] = await Promise.all([
  embedAll(messages.map((message) => normalise(message) || '?')),
  createNodeEngine(),
]);

const visit = new Conversation({ matcher, ...talk, random: seededRandom(Number(seed)) });
const print = ({ messages: said }) => {
  for (const { text, card, links } of said) {
    console.log(card ? `           [card: ${card.title}] ${card.text}` : `NEEDLE     ${text}`);
    for (const { label } of links ?? []) console.log(`             - ${label}`);
  }
};
const call = (message, tool) => engine.fill(message, tool);
/** What was decided, and by whom, for tuning: `EXPLAIN=1`. */
const explain = ({ by, node, answer, subject }) => {
  const choice = ({ branch, move, topic, certainty }) => `${branch ?? topic ?? `~${move}`}${{ clear: '', weak: '?', none: '??' }[certainty]}`;
  return `[${by}: ${node ? `${node.id} > ${answer ? choice(answer) : '-'}, ` : ''}subject ${choice(subject)}]`;
};
print(visit.begin());
for (const [index, message] of messages.entries()) {
  console.log(`\nVISITOR    ${message}`);
  let turn = visit.screen(message);
  if (!turn) {
    const reading = visit.read(message, embeddings[index]);
    const { value, tries } = reading.wants ? await fillBlank(reading.wants, message, call, talk.data.BLANKS) : {};
    if (process.env.EXPLAIN) console.log(`  ${explain(reading)}${reading.wants ? ` ${reading.wants}=${value} (${tries})` : ''}`);
    turn = visit.answer(reading, value);
  }
  print(turn);
  const whisper = process.env.WHISPERS !== '0' && turn.canWhisper && engine.reason(message);
  if (whisper) console.log(`  (spirits)  ${whisper}`);
}
