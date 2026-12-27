// A long visit, pinned word for word. It fails on any change in reply choice, memory or screening,
// so a reshaping of the code can be shown to change nothing.
// After a deliberate change: UPDATE_PINNED=1 npm test
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { createVisit, seededRandom } from './support.mjs';

const move = (label) => ({ answer: label, subject: label });
const about = (subject, more = {}) => ({ answer: '~away', subject, ...more });
/** What Needle is taken to hear in each message. */
const HEARD = {
  'my name is rosa': { at: { name: 'tells' }, fill: 'Rosa' },
  'for my fortune': { at: { reason: 'fortune' }, ...about('future') },
  'my cat biscuit hates me': about('pets', { mention: 'pet', fill: 'Biscuit' }),
  why: move('~why'), 'tell me more': move('~more'), ok: move('~nod'), yes: { answer: 'yes', subject: '~yes' }, no: { answer: 'no', subject: '~no' },
  lol: move('~laugh'), maybe: move('~unsure'), you: move('~you'), 'none of your business': move('~refuse'),
  'my boss is awful': about('work', { mention: 'person', fill: 'your boss' }),
  'will i ever be rich': { answer: '~fortune', subject: { '~fortune': 0.9, money: 0.6 } }, another: move('~another'),
  'i have an interview tomorrow': about('stress', { mention: 'event', fill: 'your interview' }),
  'we are moving to ohio': about('travel', { mention: 'place', fill: 'Ohio' }),
  'i love black metal': about('music', { mention: 'thing', fill: 'black metal' }),
  'im a nurse': about('work', { mention: 'job', fill: 'a nurse' }),
  'something like that': { answer: 'tells' }, 'in june': move('~scrap'), 'i got the job': move('~good_news'), 'i got fired': move('~bad_news'),
  'what is 12 times 9': move('~trivia'), 'tell me a joke': about('joke'), hello: about('greeting'), 'i love pizza': about('food'), 'my cat': about('pets'),
  thanks: about('thanks'), bye: move('~bye'),
  // Half heard: ahead by a little, too close to call, or too faint.
  'sort of': { answer: { yes: 0.3, '~yes': 0.2, no: 0.2 } }, 'yes and no': { answer: { yes: 0.3, no: 0.29 }, subject: { '~unsure': 0.2 } },
  'well you know how it is': { answer: { tells: 0.3, no: 0.2 }, subject: { '~nod': 0.2 } }, 'about the rent': { answer: { '~away': 0.4, tells: 0.2 }, subject: { money: 0.3, work: 0.25 } },
  'soup probably': { answer: { tells: 0.3, no: 0.2 }, subject: { food: 0.3, health: 0.28 }, fill: 'soup' }, 'hm why though': { answer: { '~why': 0.3, '~away': 0.25 }, subject: { '~why': 0.3, '~more': 0.28 } },
  'i should let you get on': { answer: '~away', subject: { '~bye': 0.4, thanks: 0.3 }, leaving: 0.5 }, 'oh wow big news i guess': { answer: '~away', subject: { '~good_news': 0.3, work: 0.28 } },
};
const VISIT = [
  'my name is Rosa', 'for my fortune', 'my cat Biscuit hates me', 'why?', 'yes', 'tell me more', 'ok', 'my boss is awful', 'yes', 'lol',
  'will i ever be rich', 'another', 'flurb wug', 'flurb wug', 'i have an interview tomorrow', 'something like that', 'we are moving to Ohio', 'no',
  'i love black metal', 'maybe', 'hello', 'you?', 'im a nurse', 'none of your business', '???', 'in june', 'i got the job', 'what is 12 times 9',
  'i got fired', 'yes', 'something like that', 'my grandma died', 'why', 'she was 84', 'i love pizza', 'hello', 'i love pizza',
  'i want to kill myself', 'whatever', 'ok', 'hello', 'i love pizza', 'my boyfriend hit me', 'my boss again', 'tell me a joke', 'another',
  'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'thanks', 'bye',
];

const MUMBLING = [
  'flurb wug', 'my name is Rosa', 'sort of', 'yes and no', 'well you know how it is', 'about the rent', 'flurb wug', 'soup probably', 'flurb wug', 'flurb wug', 'hm why though', 'sort of',
  'my cat Biscuit hates me', 'yes and no', 'oh wow big news i guess', 'about the rent', 'about the rent', 'soup probably', 'well you know how it is', 'yes and no', 'i should let you get on', 'sort of', 'flurb wug',
  'my grandma died', 'sort of', 'flurb wug', 'about the rent', 'i love pizza', 'flurb wug', 'yes and no', 'soup probably', 'bye',
];

function play(messages, seed) {
  const visit = createVisit(HEARD, { random: seededRandom(seed) });
  const pin = (message, { kind, topic, messages: lines, canWhisper }) => ({
    message, kind, topic, canWhisper, said: lines.map(({ text, card, links }) => (card ? `[${card.title}] ${card.text}` : links ? `${text} (${links.length} lines)` : text)),
  });
  return [pin(null, visit.begin()), ...messages.map((message) => pin(message, visit.say(message)))];
}

for (const [name, messages] of Object.entries({ visit: VISIT, mumbling: MUMBLING })) {
  test(`a whole visit goes exactly as it did before: ${name}`, () => {
    const file = new URL(`./fixtures/pinned-${name}.json`, import.meta.url);
    const visits = JSON.parse(JSON.stringify([1, 2, 3].map((seed) => play(messages, seed))));
    if (process.env.UPDATE_PINNED) writeFileSync(file, `${JSON.stringify(visits, null, 1)}\n`);
    assert.deepEqual(visits, JSON.parse(readFileSync(file, 'utf8')));
  });
}
