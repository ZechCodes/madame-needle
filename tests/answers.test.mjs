import assert from 'node:assert/strict';
import { test } from 'node:test';
import { echoOf, readAnswer, smallTalk } from '../site/js/answers.js';
import { answerFor } from '../site/js/memory.js';

const ANYTHING = { options: [{ heard: 'sweet, something sweet', replies: [] }, { heard: 'salty', replies: [] }] };
const READ = {
  yes: ['yes', 'Yeah!', 'yep, sure do', 'definitely', 'I think so', 'i do actually', 'mhm'],
  no: ['no', 'Nope.', 'not really', 'never', 'i dont', 'nah lol', 'of course not'],
  unsure: ['idk', "I don't know", 'maybe', 'not sure', 'no idea', 'hard to say', 'it depends'],
  refused: ['none of your business', 'I would rather not say', 'its a secret', 'pass'],
  option: ['sweet', 'Salty!', 'something sweet', 'um, salty i guess'],
  words: ['my grandmother’s old piano', 'a red bicycle'],
  why: ['why?', 'why do you ask?', 'who wants to know'],
  mine: ['what about you?', 'you first', 'and you?', 'hbu?'],
};
for (const [kind, messages] of Object.entries(READ)) {
  test(`reads as ${kind}`, () => {
    for (const message of messages) assert.equal(readAnswer(message, ANYTHING).kind, kind, message);
  });
}

test('news is not mistaken for a yes or a no', () => {
  for (const message of ['i have a cat', "I can't sleep", 'I never finished school']) assert.ok(!readAnswer(message, ANYTHING).isFirm, message);
});

test('two options at once, or a negated one, are not taken for a choice', () => {
  for (const message of ['sweet and salty', 'not salty']) assert.notEqual(readAnswer(message, ANYTHING).kind, 'option', message);
});

test('notices when the question is handed back', () => {
  const answer = readAnswer('salty, you?', ANYTHING);
  assert.equal(answer.kind, 'option');
  assert.ok(answer.returned);
});

test('"ok" and "go on" accept an offer, and nothing else', () => {
  assert.equal(readAnswer('go on', { offer: true }).kind, 'yes');
  assert.notEqual(readAnswer('go on', {}).kind, 'yes');
});

test('messages with no subject of their own', () => {
  const said = { laugh: ['lol', 'hahaha', 'LMAO', 'haha ok fair', 'good one'], nod: ['ok', 'cool cool', 'oh, i see', 'fair enough'], yes: ['yes'], no: ['nope'], unsure: ['idk'], picture: ['🌵🌵', '...'] };
  for (const [kind, messages] of Object.entries(said)) for (const message of messages) assert.equal(smallTalk(message), kind, message);
  for (const message of ['ok so my cat died', 'yes but what about my rent money', 'gtg']) assert.equal(smallTalk(message), null, message);
});

test('says the visitor’s words back only when they are short, clean and tidy', () => {
  const echoed = [['I had some leftover pizza lol', 'leftover pizza'], ['My old blue guitar', 'your old blue guitar'], ['FIFA', 'FIFA'], ['probably the beach, because its quiet', 'the beach']];
  for (const [message, echo] of echoed) assert.equal(echoOf(message)?.toLowerCase(), echo.toLowerCase(), message);
  for (const message of ['', '???', 'fine', 'because he said so', '<b>bold</b>', 'https://example.com', 'a funeral', 'my gun', '{name}', 'a very long list of things that goes on', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa']) {
    assert.equal(echoOf(message), null, message);
  }
});

test('finds the fact she asked for in a bare answer', () => {
  for (const [slot, message, value] of [['name', 'Rosa', 'Rosa'], ['name', "it's Dana", 'Dana'], ['pet', 'Biscuit', 'Biscuit'], ['pet', 'his name is rex', 'Rex']]) {
    assert.equal(answerFor(slot, message), value, message);
  }
  for (const message of ['no', 'idk', 'why', 'guess', 'not telling you', '<img src=x>', '12345']) assert.ok(!answerFor('name', message), message);
});
