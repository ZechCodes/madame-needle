import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as data from '../site/data/oracle.js';
import { Oracle } from '../site/js/oracle.js';

const TOPICS = data.TOPICS.map(({ id }) => id);
const topicNamed = (id) => data.TOPICS.find((topic) => topic.id === id);

/** A matcher that answers with the scores it is given instead of running the model. */
function createOracle(scoresByMessage, random = Math.random) {
  const matcher = {
    topics: TOPICS,
    score: (normalised) => TOPICS.map((topic) => scoresByMessage[normalised]?.[topic] ?? 0),
  };
  return new Oracle({ matcher, data, random });
}

test('replies from the best matching topic', () => {
  const card = createOracle({ 'i want pizza': { food: 0.8, money: 0.3 } }).answer('I want PIZZA!!');
  assert.equal(card.kind, 'fortune');
  assert.equal(card.topic, 'food');
  assert.equal(card.title, topicNamed('food').title);
  assert.ok(topicNamed('food').replies.includes(card.text));
});

test('admits confusion when nothing matches well', () => {
  const oracle = createOracle({ 'flurb wug': { food: 0.2 } });
  assert.equal(oracle.answer('flurb wug').kind, 'confused');
  assert.equal(oracle.answer('🌵🌵🌵', null).kind, 'confused');
  assert.equal(oracle.answer('why?').kind, 'confused', 'there is nothing to follow up on');
});

test('"why?" stays on the topic and gets an answer meant for it', () => {
  const oracle = createOracle({ 'will i be rich': { money: 0.9 }, why: { weather: 0.6 } });
  oracle.answer('will i be rich');
  const card = oracle.answer('Why?');
  assert.equal(card.topic, 'money');
  assert.ok(topicNamed('money').followups.includes(card.text));
});

test('the previous topic tips an uncertain message, but not a clear one', () => {
  const scores = { 'my rent': { money: 0.9 }, 'it went up': { stress: 0.35, money: 0.3 }, 'tell me a joke': { joke: 0.9 } };
  const oracle = createOracle(scores);
  oracle.answer('my rent');
  assert.equal(oracle.answer('it went up').topic, 'money');
  assert.equal(oracle.answer('tell me a joke').topic, 'joke');
});

test('confusion clears the topic', () => {
  const oracle = createOracle({ 'will i be rich': { money: 0.9 } });
  oracle.answer('will i be rich');
  // Carried context alone is too weak to keep the topic.
  assert.equal(oracle.answer('flurb').kind, 'confused');
  assert.equal(oracle.answer('why').kind, 'confused');
});

test('no reply repeats until its topic runs out, and then the oldest returns first', () => {
  for (const topic of data.TOPICS) {
    const oracle = createOracle({ again: { [topic.id]: 0.9 } });
    const plain = [...topic.replies, ...topic.followups].filter((reply) => !reply.includes('{'));
    const texts = Array.from({ length: topic.replies.filter((reply) => !reply.includes('{')).length }, () => oracle.answer('again').text);
    assert.equal(new Set(texts).size, texts.length, topic.id);
    const next = oracle.answer('again').text;
    assert.equal(next, texts[0], `${topic.id}: the oldest reply comes back`);
    assert.ok(plain.includes(next));
  }
});

test('uses what the visitor said earlier, in a later turn', () => {
  const oracle = createOracle({ 'my name is priya': { greeting: 0.9 }, hello: { greeting: 0.9 } }, () => 0);
  oracle.answer('my name is priya');
  assert.match(oracle.answer('hello').text, /Priya/);
});

test('never prints an empty slot, whatever is known', () => {
  const introductions = ['', 'my name is Sam', 'my cat Biscuit', 'i am a nurse', 'i live in Ohio', 'i love cheese', 'my boss', 'i have an interview'];
  for (const introduction of introductions) {
    for (const topic of TOPICS) {
      const oracle = createOracle({ again: { [topic]: 0.9 } });
      if (introduction) oracle.answer(introduction);
      for (let turn = 0; turn < 12; turn += 1) {
        const { text } = oracle.answer('again');
        assert.doesNotMatch(text, /[{}]|undefined|null| {2}|^[\p{Ll}]/u, `${introduction} / ${topic}`);
      }
    }
  }
});

test('a crisis message gets a plain card with somewhere to turn, and then two quiet turns', () => {
  const oracle = createOracle({ hello: { greeting: 0.9 }, why: { joke: 0.9 } });
  const card = oracle.screen('I want to kill myself');
  assert.equal(card.kind, 'serious');
  assert.match(card.text, /emergency/);
  assert.ok(card.links.length >= 2);
  assert.equal(oracle.screen('whatever').kind, 'serious');
  assert.equal(oracle.screen('ok').kind, 'serious');
  assert.equal(oracle.screen('hello'), null);
  assert.equal(oracle.answer('why').kind, 'confused', 'the old topic is forgotten');
});

test('losing someone is met with sympathy, and they are not joked about later', () => {
  const oracle = createOracle({ 'my dog rex died': { pets: 0.9 }, 'my fish died': { pets: 0.9 }, again: { pets: 0.9 } });
  oracle.answer('i have a dog named Rex');
  assert.equal(oracle.answer('my dog Rex died').topic, 'loss');
  assert.equal(oracle.answer('my fish died').topic, 'loss');
  for (let turn = 0; turn < 10; turn += 1) assert.doesNotMatch(oracle.answer('again').text, /Rex|your (dog|fish)/i);
});

test('a loss or abuse gets a plain reply and no whisper, for a while after too', () => {
  const oracle = createOracle({ hello: { greeting: 0.9 }, 'she was 84': { future: 0.9 } });
  assert.equal(oracle.answer('hello').canWhisper, true);
  const card = oracle.answer('my grandma died');
  assert.ok(data.HARD_SUBJECTS.loss.replies.includes(card.text));
  assert.equal(card.canWhisper, false);
  const followUp = oracle.answer('why?');
  assert.ok(data.HARD_SUBJECTS.loss.followups.includes(followUp.text));
  assert.equal(followUp.canWhisper, false);
  assert.equal(oracle.answer('she was 84').canWhisper, false);
  assert.equal(oracle.answer('flurb').canWhisper, false);
  assert.equal(oracle.answer('hello').canWhisper, true);
  assert.ok(data.HARD_SUBJECTS.abuse.replies.includes(oracle.answer('my boyfriend hit me').text));
});
