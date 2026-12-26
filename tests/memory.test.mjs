import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Memory, extract } from '../site/js/memory.js';

const FOUND = [
  ['my name is dave', { name: 'Dave' }],
  ['My name’s Zoë!', { name: 'Zoë' }],
  ["Hi, I'm Priya", { name: 'Priya' }],
  ['MY NAME IS BOB', { name: 'Bob' }],
  ['my cat Biscuit hates me', { pet: 'Biscuit' }],
  ['i have a dog named rex', { pet: 'Rex' }],
  ['my cat hates me', { pet: 'your cat' }],
  ['MY CAT HATES ME', { pet: 'your cat' }],
  ['my boss is awful', { person: 'your boss' }],
  ['i have a job interview tomorrow', { event: 'your interview' }],
  ['im a nurse', { job: 'a nurse' }],
  ["I'm an engineer", { job: 'an engineer' }],
  ['i live in ohio', { place: 'Ohio' }],
  ['We are moving to New Zealand soon', { place: 'New Zealand' }],
  ['i love black metal', { thing: 'black metal' }],
];
for (const [message, facts] of FOUND) test(`finds: ${message}`, () => assert.deepEqual(extract(message), facts));

const NOTHING = [
  '', 'hello', "Hi, I'm Tired", 'i am sad', 'call me maybe', 'my name is not important', 'i love you', 'i love it when it rains and nobody calls',
  'I am from the future', 'my interview went badly', 'I am a mess', 'i love <img src=x onerror=alert(1)>', '{name}', 'im going to bed',
];
for (const message of NOTHING) test(`finds nothing: ${message}`, () => assert.deepEqual(extract(message), {}));

test('fills slots, starts sentences with a capital, and refuses when a slot is unknown', () => {
  const memory = new Memory();
  assert.equal(memory.fill('No slots here.'), 'No slots here.');
  assert.equal(memory.fill('Hello, {name}.'), null);
  memory.learn('my cat is weird');
  assert.equal(memory.fill('{pet} knows. {pet} always knows.'), 'Your cat knows. Your cat always knows.');
  assert.equal(memory.fill('Ask {pet}, {name}.'), null);
});

test('newer facts win, but a pet keeps the name it already has', () => {
  const memory = new Memory();
  memory.learn('my name is Sam');
  memory.learn('my name is Alex');
  memory.learn('my cat Biscuit');
  memory.learn('my cat did it again');
  assert.equal(memory.fill('{name} and {pet}'), 'Alex and Biscuit');
});
