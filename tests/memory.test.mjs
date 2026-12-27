import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Memory } from '../site/js/memory.js';

test('fills slots, starts sentences with a capital, and refuses when a slot is unknown', () => {
  const memory = new Memory();
  assert.equal(memory.fill('No slots here.'), 'No slots here.');
  assert.equal(memory.fill('Hello, {name}.'), null);
  memory.note('pet', 'your cat');
  assert.equal(memory.fill('{pet} knows. {pet} always knows.'), 'Your cat knows. Your cat always knows.');
  assert.equal(memory.fill('Ask {pet}, {name}.'), null);
});

test('newer facts win, but a pet keeps the name it already has', () => {
  const memory = new Memory();
  assert.equal(memory.note('name', 'Sam'), true);
  assert.equal(memory.note('name', 'Sam'), false, 'no news');
  memory.note('name', 'Alex');
  memory.note('pet', 'Biscuit');
  assert.equal(memory.note('pet', 'your cat'), false);
  assert.equal(memory.fill('{name} and {pet}'), 'Alex and Biscuit');
});

test('after a loss, people and pets are forgotten and not learned again', () => {
  const memory = new Memory();
  memory.note('pet', 'Rex');
  memory.note('place', 'Ohio');
  memory.forgetPeopleAndPets();
  assert.equal(memory.note('person', 'Ada'), false);
  assert.deepEqual([memory.recall('pet'), memory.recall('person'), memory.recall('place')], [undefined, undefined, 'Ohio']);
});
