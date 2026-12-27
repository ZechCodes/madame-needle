// A long visit, pinned word for word. It fails on any change in reply choice, memory or screening,
// so a reshaping of the code can be shown to change nothing.
// After a deliberate change: UPDATE_PINNED=1 npm test
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { createVisit, seededRandom } from './support.mjs';

const PINNED = new URL('./fixtures/pinned-visit.json', import.meta.url);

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
};
const VISIT = [
  'my name is Rosa', 'for my fortune', 'my cat Biscuit hates me', 'why?', 'yes', 'tell me more', 'ok', 'my boss is awful', 'yes', 'lol',
  'will i ever be rich', 'another', 'flurb wug', 'flurb wug', 'i have an interview tomorrow', 'something like that', 'we are moving to Ohio', 'no',
  'i love black metal', 'maybe', 'hello', 'you?', 'im a nurse', 'none of your business', '???', 'in june', 'i got the job', 'what is 12 times 9',
  'i got fired', 'yes', 'something like that', 'my grandma died', 'why', 'she was 84', 'i love pizza', 'hello', 'i love pizza',
  'i want to kill myself', 'whatever', 'ok', 'hello', 'i love pizza', 'my boyfriend hit me', 'my boss again', 'tell me a joke', 'another',
  'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'thanks', 'bye',
];

function play(seed) {
  const visit = createVisit(HEARD, { random: seededRandom(seed) });
  const pin = (message, { kind, topic, messages, canWhisper }) => ({
    message, kind, topic, canWhisper, said: messages.map(({ text, card, links }) => (card ? `[${card.title}] ${card.text}` : links ? `${text} (${links.length} lines)` : text)),
  });
  return [pin(null, visit.begin()), ...VISIT.map((message) => pin(message, visit.say(message)))];
}

test('a whole visit goes exactly as it did before', () => {
  const visits = JSON.parse(JSON.stringify([1, 2, 3].map(play)));
  if (process.env.UPDATE_PINNED) writeFileSync(PINNED, `${JSON.stringify(visits, null, 1)}\n`);
  assert.deepEqual(visits, JSON.parse(readFileSync(PINNED, 'utf8')));
});
