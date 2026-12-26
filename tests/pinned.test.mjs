// A long visit, pinned word for word. It fails on any change in reply choice, memory or screening,
// so a reshaping of the code can be shown to change nothing.
// After a deliberate change: UPDATE_PINNED=1 npm test
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { Conversation } from '../site/js/conversation.js';
import { normalise } from '../site/js/matcher.js';
import { VISIT, scoreByKeyword, seededRandom } from './support.mjs';

const PINNED = new URL('./fixtures/pinned-visit.json', import.meta.url);

function play(seed) {
  const visit = new Conversation({ matcher: scoreByKeyword, data, random: seededRandom(seed) });
  const pin = (message, { kind, topic, messages, canWhisper }) => ({
    message, kind, topic, canWhisper, said: messages.map(({ text, card, links }) => (card ? `[${card.title}] ${card.text}` : links ? `${text} (${links.length} lines)` : text)),
  });
  return [
    pin(null, visit.begin()),
    ...VISIT.map((message) => pin(message, visit.screen(message) ?? visit.answer(message, normalise(message) ? [] : null))),
  ];
}

test('a whole visit goes exactly as it did before', () => {
  const visits = JSON.parse(JSON.stringify([1, 2, 3].map(play)));
  if (process.env.UPDATE_PINNED) writeFileSync(PINNED, `${JSON.stringify(visits, null, 1)}\n`);
  assert.deepEqual(visits, JSON.parse(readFileSync(PINNED, 'utf8')));
});
