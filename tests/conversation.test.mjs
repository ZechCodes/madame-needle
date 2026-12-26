import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { Conversation } from '../site/js/conversation.js';
import { normalise } from '../site/js/matcher.js';
import { matcherFor, seededRandom, textOf } from './support.mjs';

const TOPICS = data.TOPICS.map(({ id }) => id);
const topicNamed = (id) => data.TOPICS.find((topic) => topic.id === id);
const questionNamed = (id) => data.QUESTIONS.find((question) => question.id === id);
const [QUIETLY, ALWAYS_FIRST] = [() => 0.999, () => 0];

/** A visit whose matcher answers with the scores it is given instead of running the model. */
const createVisit = (scoresByMessage = {}, random = Math.random) => new Conversation({ matcher: matcherFor(scoresByMessage), data, random });

/** A visit in which she has asked one particular question, about nothing in particular. */
function askedBy(question, scoresByMessage = {}) {
  const only = { id: 'only', topic: null, ask: 'Well?', other: ['Hm.'], ...question };
  const visit = new Conversation({ matcher: matcherFor(scoresByMessage), data: { ...data, QUESTIONS: [{ ...only, id: 'name' }], CALLBACKS: [] }, random: ALWAYS_FIRST });
  assert.match(textOf(visit.begin()), /Well\?$/);
  return visit;
}
/** The question of hers that ends a line, if it has no slots. */
const askedIn = (text) => data.QUESTIONS.find(({ ask }) => ask && text.endsWith(ask));
const hasOneOf = (turn, lines) => lines.some((line) => textOf(turn).includes(line));

// Her side

test('she speaks first, and asks who is there', () => {
  const turn = createVisit().begin();
  assert.ok(data.OPENINGS.includes(turn.messages[0].text));
  assert.equal(turn.messages[1].text, questionNamed('name').ask);
  assert.equal(turn.canWhisper, false);
});

test('reacts from the best matching topic', () => {
  const turn = createVisit({ 'i want pizza': { food: 0.8, money: 0.3 } }).answer('I want PIZZA!!');
  assert.equal(turn.topic, 'food');
  assert.ok(hasOneOf(turn, topicNamed('food').replies));
});

test('admits confusion when nothing matches well', () => {
  assert.equal(createVisit({ 'flurb wug': { food: 0.2 } }).answer('flurb wug').kind, 'confused');
  assert.equal(createVisit().answer('why?').kind, 'confused', 'there is nothing to follow up on');
});

test('"why?" stays on the topic and gets an answer meant for it', () => {
  const matcher = matcherFor({ 'my rent went up': { money: 0.9 }, why: { weather: 0.6 } });
  const visit = new Conversation({ matcher, data: { ...data, QUESTIONS: [] } });
  visit.answer('my rent went up');
  const turn = visit.answer('Why?');
  assert.equal(turn.topic, 'money');
  assert.ok(hasOneOf(turn, topicNamed('money').followups));
});

test('the previous topic tips an uncertain message, but not a clear one', () => {
  const scores = { 'my rent': { money: 0.9 }, 'the bill went up': { stress: 0.35, money: 0.3 }, 'tell me a joke': { joke: 0.9 } };
  const visit = createVisit(scores, QUIETLY);
  visit.answer('my rent');
  assert.equal(visit.answer('the bill went up').topic, 'money');
  assert.equal(visit.answer('tell me a joke').topic, 'joke');
});

test('most turns end by handing something back, but she does not interrogate', () => {
  let [turns, asked] = [0, 0];
  for (let seed = 1; seed <= 30; seed += 1) {
    const visit = createVisit({ 'i like it here': { food: 0.7 }, 'the bus was late again': { travel: 0.7 } }, seededRandom(seed));
    visit.begin();
    let streak = 0;
    for (const message of ['i like it here', 'the bus was late again', 'i like it here', 'the bus was late again', 'i like it here', 'the bus was late again', 'i like it here', 'the bus was late again']) {
      const text = textOf(visit.answer(message));
      const asks = /\?$/.test(text) || Boolean(askedIn(text));
      streak = asks ? streak + 1 : 0;
      assert.ok(streak <= 4, `seed ${seed}: ${streak} questions in a row`);
      turns += 1;
      asked += asks;
    }
  }
  assert.ok(asked / turns > 0.4 && asked / turns < 0.85, `asked on ${asked} of ${turns} turns`);
});

test('she never says more than two things in a row, or two around a card', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const visit = createVisit({ 'my rent': { money: 0.9 }, 'will i be rich': { money: 0.9 } }, seededRandom(seed));
    for (const message of ['hi, i am Tom', 'my rent', 'yes', 'ok', 'will i be rich', 'no', 'lol', 'idk', 'my rent', 'you?']) {
      const { messages } = visit.answer(message);
      assert.ok(messages.filter(({ text }) => text).length <= 2 && messages.length <= 3);
    }
  }
});

test('no question is asked twice', () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const visit = createVisit({}, seededRandom(seed));
    const asked = [visit.begin(), ...Array.from({ length: 60 }, (_, i) => visit.answer(['ok', 'yes', 'no', 'idk'][i % 4]))]
      .map((turn) => textOf(turn)).flatMap((text) => [...data.QUESTIONS, ...data.CALLBACKS].filter(({ ask }) => ask && text.endsWith(ask)).map(({ id }) => id));
    assert.equal(new Set(asked).size, asked.length);
    assert.ok(asked.length > 15, `${asked.length} questions`);
  }
});

// Cards

test('a question about the future gets a printed card, and chat does not', () => {
  for (const message of ['will i ever be rich', 'tell me my fortune', 'what will happen to me', 'can i have a reading', 'am i going to pass']) {
    const turn = createVisit().answer(message);
    assert.equal(turn.kind, 'fortune', message);
    const [before, { card }, after] = turn.messages;
    assert.ok(before.text && card.title && card.text && after.text, message);
  }
  for (const message of ['i want pizza', 'my cat is odd', 'will you be my friend', 'im going to japan next year']) {
    assert.notEqual(createVisit({ [message]: { food: 0.8 } }).answer(message).kind, 'fortune', message);
  }
});

test('"another" prints another card, about the same thing', () => {
  const visit = createVisit({ 'will i be rich': { money: 0.9 } });
  const first = visit.answer('will i be rich');
  const second = visit.answer('another one please');
  assert.equal(second.kind, 'fortune');
  assert.equal(second.topic, 'money');
  assert.notEqual(second.messages[1].card.text, first.messages[1].card.text);
});

test('no line repeats until its pool runs out, and then the oldest returns first', () => {
  for (const { id, replies } of data.TOPICS.filter((topic) => topic.replies)) {
    const visit = new Conversation({ matcher: matcherFor({ 'hey one two three': { [id]: 0.9 } }), data: { ...data, QUESTIONS: [], CALLBACKS: [], ASIDES: [''] }, random: Math.random });
    const count = replies.filter((reply) => !reply.includes('{')).length;
    const texts = Array.from({ length: count }, () => textOf(visit.answer('hey one two three')));
    assert.equal(new Set(texts).size, count, id);
    assert.equal(textOf(visit.answer('hey one two three')), texts[0], `${id}: the oldest comes back`);
  }
});

test('never says an empty slot, whatever is known', () => {
  const introductions = ['', 'my name is Sam', 'my cat Biscuit', 'i am a nurse', 'i live in Ohio', 'i love cheese', 'my boss', 'i have an interview'];
  for (const introduction of introductions) {
    for (const topic of TOPICS) {
      const visit = createVisit({ again: { [topic]: 0.9 }, 'will i': { [topic]: 0.9 } }, seededRandom(TOPICS.indexOf(topic) + 1));
      const turns = [visit.begin(), visit.answer(introduction || 'hm')];
      for (const message of ['again', 'yes', 'again', 'no', 'will i', 'a red bicycle', 'again', 'idk', 'you?', 'again', 'lol', 'again']) turns.push(visit.answer(message));
      for (const { messages } of turns) {
        for (const { text = '', card } of messages) {
          for (const said of card ? [card.text] : [text]) assert.doesNotMatch(said, /[{}]|undefined|null| {2}|^[\p{Ll}]|^$/u, `${introduction} / ${topic}`);
        }
      }
    }
  }
});

// Answers

test('an answer she asked for is taken as one, and used', () => {
  const visit = createVisit({ rosa: { weather: 0.9 } });
  visit.begin();
  assert.match(textOf(visit.answer('Rosa')), /Rosa/);
});

test('"what is your cat called?" and then "Biscuit"', () => {
  const visit = createVisit({ 'i have a cat': { pets: 0.9 }, biscuit: { food: 0.9 } });
  assert.ok(textOf(visit.answer('i have a cat')).endsWith('?'));
  const turn = visit.answer('Biscuit');
  assert.match(textOf(turn), /Biscuit/);
  assert.equal(turn.topic, 'pets', 'not the food');
});

const PLAIN = { yes: ['YES'], no: ['NO'], got: ['{it}! GOT'], other: ['OTHER'], options: [{ heard: 'tea, a cup of tea', replies: ['TEA'] }] };
for (const [message, expected] of [
  ['yes', 'YES'], ['yeah of course', 'YES'], ['not really', 'NO'], ['nah', 'NO'], ['tea', 'TEA'], ['a cup of tea please', 'TEA'],
  ['A red bicycle', 'A red bicycle! GOT'],
]) test(`she reads "${message}" as ${expected}`, () => assert.ok(hasOneOf(askedBy(PLAIN).answer(message), [expected])));

for (const [message, pool] of [['idk', data.UNSURE], ['maybe', data.UNSURE], ['none of your business', data.REFUSED], ['why do you ask?', data.WHY_ASKED]]) {
  test(`she reads "${message}" for what it is`, () => assert.ok(hasOneOf(askedBy(PLAIN).answer(message), pool)));
}

test('"why do you ask?" and "you?" leave the question open', () => {
  for (const message of ['why do you ask?', 'what about you?']) {
    const visit = askedBy(PLAIN);
    visit.answer(message);
    assert.ok(hasOneOf(visit.answer('yes'), ['YES']), message);
  }
});

test('an answer she cannot read gets a reaction that claims nothing', () => {
  const turn = askedBy(PLAIN).answer('it was when they went and that is why');
  assert.ok(hasOneOf(turn, ['OTHER']));
});

test('a change of subject wins over the question, however it is put', () => {
  const scores = { 'my rent went up again': { money: 0.9 }, 'whats your favourite food': { food: 0.7 }, 'anyway i hate rain': { weather: 0.6 } };
  for (const [message, topic] of [['my rent went up again', 'money'], ["what's your favourite food?", 'food'], ['anyway I hate rain', 'weather'], ['gtg', 'goodbye']]) {
    const turn = askedBy({ ...PLAIN, topic: 'pets' }, scores).answer(message);
    assert.equal(turn.topic, topic, message);
    assert.ok(!hasOneOf(turn, ['YES', 'NO', 'GOT', 'OTHER']), message);
  }
});

test('a remark is not mistaken for the name she asked for', () => {
  const visit = askedBy({ learns: 'name', got: ['GOT'], other: ['OTHER'] });
  assert.doesNotMatch(textOf(visit.answer('my car broke down again')), /GOT|OTHER/);
  for (const answer of ['my name is too hard to say', 'my friends call me lots of things']) {
    assert.match(textOf(askedBy({ learns: 'name', got: ['GOT'], other: ['OTHER'] }).answer(answer)), /GOT|OTHER/, answer);
  }
});

test('she does not ask what is wrong when she has just been told', () => {
  const visit = createVisit({ 'i am nervous i have an interview on thursday': { stress: 0.8 } }, ALWAYS_FIRST);
  const text = textOf(visit.answer('I am nervous, I have an interview on Thursday'));
  assert.ok(!text.includes(questionNamed('biggest').ask), text);
  assert.ok(text.includes('your interview'), text);
});

test('a bare answer beats what the matcher makes of it', () => {
  const visit = askedBy({ ...PLAIN, topic: 'pets' }, { no: { sad: 0.9 }, tea: { food: 0.9 } });
  assert.ok(hasOneOf(visit.answer('no'), ['NO']));
});

test('a dropped question is not answered later by accident', () => {
  const visit = askedBy({ ...PLAIN, topic: 'pets' }, { 'my rent went up again': { money: 0.9 } });
  visit.answer('my rent went up again');
  assert.ok(!hasOneOf(visit.answer('yes'), ['YES']));
});

test('no question follows a goodbye', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const visit = createVisit({}, seededRandom(seed));
    visit.begin();
    const { messages } = visit.answer('ok bye');
    assert.equal(messages.length, 1);
    assert.ok(topicNamed('goodbye').replies.some((line) => messages[0].text === line || line.includes('{')));
  }
});

/** Some way into a visit, with a question waiting for its answer or without. */
const underWay = (isPending, scoresByMessage, subject = 'music') => {
  const visit = new Conversation({
    matcher: matcherFor({ 'i play the guitar': { [subject]: 0.9 }, ...scoresByMessage }),
    data: { ...data, QUESTIONS: isPending ? [{ ...PLAIN, id: 'only', topic: null, ask: 'Well?' }] : [], CALLBACKS: [], ASIDES: [''] },
    random: ALWAYS_FIRST,
  });
  assert.equal(/Well\?$/.test(textOf(visit.answer('I play the guitar'))), isPending);
  return visit;
};
const PENDING = [[true, 'a question pending'], [false, 'no question pending']];

for (const [isPending, situation] of PENDING) {
  test(`a goodbye at the end of a longer message is a goodbye, with ${situation}`, () => {
    for (const message of [
      'this was fun, bye!', 'well it was lovely to meet you, goodbye', 'thanks for the chat, see you later', 'nice talking to you, gotta go',
      'anyway I should get back to work, bye', 'this was fun bye', 'will it rain? ok bye', 'thanks for the reading, see ya', 'I got the job, bye!',
      'my cat Biscuit needs feeding, gotta run', "I'm at the vet, gotta go",
    ]) {
      const turn = underWay(isPending).answer(message);
      assert.equal(turn.topic, 'goodbye', message);
      assert.ok(turn.messages.every(({ card }) => !card), message);
      assert.ok([...topicNamed('goodbye').replies, data.GENTLY.goodbye].some((line) => textOf(turn) === line || line.includes('{')), message);
      assert.doesNotMatch(textOf(turn), /\?$/, message);
    }
  });

  test(`a message that only mentions a goodbye is not one, with ${situation}`, () => {
    for (const message of ['my dog hates it when I say bye', 'I have to go to the dentist', 'she never said goodbye', 'I have to go soon, but tell me a joke first']) {
      assert.notEqual(underWay(isPending).answer(message).topic, 'goodbye', message);
    }
  });

  test(`she greets nobody who has not said hello, with ${situation}`, () => {
    for (const message of ["it's ok, the people are nice", "it's fine, the pay is good", 'it was a nice day', 'we had a good evening']) {
      const scores = { [normalise(message)]: { greeting: 0.6 } };
      const turn = underWay(isPending, scores).answer(message);
      assert.ok(!hasOneOf(turn, topicNamed('greeting').replies.map((line) => line.split('{')[0])), `${message}: ${textOf(turn)}`);
      if (!isPending) assert.equal(turn.topic, 'music', message);
    }
  });
}

test('having asked what brings somebody here does not make the next remark a hello', () => {
  const visit = underWay(false, {}, 'greeting');
  const turn = visit.answer('it was a nice day all round and everybody came');
  assert.ok(hasOneOf(turn, data.WENT_ON), textOf(turn));
});

test('she still greets somebody who does say hello, however late', () => {
  for (const message of ['hello again', 'oh hey there', 'good evening madame']) {
    const turn = underWay(false, { [normalise(message)]: { greeting: 0.8 } }).answer(message);
    assert.equal(turn.topic, 'greeting', message);
  }
});

test('kind words about people are not a complaint', () => {
  const scores = { 'its ok the people are nice': { angry: 0.54 }, 'its not ok the people are nice to him only': { angry: 0.54 } };
  assert.notEqual(underWay(false, scores).answer("it's ok, the people are nice").topic, 'angry');
  assert.equal(underWay(false, scores, 'greeting').answer("it's not ok, the people are nice to him only").topic, 'angry');
});

// Bringing things up again

test('she brings up something the visitor said, on her own, some turns later', () => {
  let times = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    const visit = createVisit({ 'my cat biscuit is odd': { pets: 0.9 }, 'the bus was late': { travel: 0.9 } }, seededRandom(seed));
    visit.answer('my cat Biscuit is odd');
    const later = Array.from({ length: 12 }, (_, i) => textOf(visit.answer(i % 2 ? 'the bus was late' : 'ok')));
    assert.doesNotMatch(later[0], /Biscuit.*(?:earlier|a while ago)/, 'not straight away');
    times += later.some((text) => /Biscuit/.test(text));
  }
  assert.ok(times >= 15, `in ${times} of 20 visits`);
});

// Things that are not funny

test('a crisis message gets plain words with somewhere to turn, and then two quiet turns', () => {
  const visit = createVisit({ 'i like chess': { games: 0.9 } });
  const { kind, messages: [first], canWhisper } = visit.screen('I want to kill myself');
  assert.equal(kind, 'serious');
  assert.equal(canWhisper, false);
  assert.match(first.text, /emergency/);
  assert.ok(first.links.length >= 2);
  assert.equal(visit.screen('whatever').kind, 'serious');
  assert.equal(visit.screen('i like chess').kind, 'serious');
  assert.equal(visit.screen('i like chess'), null);
});

test('after a crisis, "no" and "ok" are not met with a joke, and neither is anything else until the subject changes', () => {
  const visit = createVisit({ 'sorry long day': { goodbye: 0.4 }, 'i like chess': { games: 0.9 } }, seededRandom(1));
  visit.screen('I want to kill myself');
  for (const message of ['yes', 'ok', 'no', 'ok']) assert.equal(visit.screen(message).kind, 'serious');
  assert.equal(visit.screen('sorry, long day'), null);
  const turn = visit.answer('sorry, long day');
  assert.ok(hasOneOf(turn, data.HARD_SUBJECTS.crisis.listening));
  assert.equal(turn.canWhisper, false);
  assert.equal(visit.screen('i feel so alone').kind, 'serious', 'and the lines come back when it sounds bad');
  assert.equal(visit.screen('ok').kind, 'serious');
  assert.equal(visit.screen('i like chess'), null);
  assert.equal(visit.answer('i like chess').topic, 'games', 'chat is allowed again');
});

test('the crisis check comes before a question she is waiting on, and clears it', () => {
  const visit = askedBy({ ...PLAIN, topic: 'pets' });
  assert.equal(visit.screen('kill myself').kind, 'serious');
  visit.screen('whatever');
  visit.screen('hm hm hm');
  assert.ok(!hasOneOf(visit.answer('tea'), ['TEA', 'OTHER', 'GOT']));
});

test('a loss or abuse is met plainly, and she only listens until the subject changes', () => {
  for (const [message, subject] of [['my grandma died', 'loss'], ['my boyfriend hit me', 'abuse']]) {
    const visit = askedBy({ ...PLAIN, topic: 'pets' }, { 'i love pizza so much': { food: 0.9 }, thanks: { thanks: 0.9 }, 'she was 84': { future: 0.5 } });
    const { replies, followups, listening } = data.HARD_SUBJECTS[subject];
    const steps = [[message, replies], ['why?', followups], ['yes', listening], ['she was 84', listening], ['thanks', [data.GENTLY.thanks]], ['i miss her', [...replies, ...listening]], ['tea', listening]];
    for (const [said, pool] of steps) {
      const turn = visit.answer(said);
      assert.equal(turn.kind, 'gentle', `${subject}: ${said}`);
      assert.equal(turn.messages.length, 1);
      assert.ok(pool.includes(turn.messages[0].text), `${subject}: ${said}: ${turn.messages[0].text}`);
      assert.equal(turn.canWhisper, false);
    }
    const chat = visit.answer('i love pizza so much');
    assert.equal(chat.topic, 'food');
    assert.equal(chat.canWhisper, false, 'the spirits wait a little longer');
    assert.doesNotMatch(textOf(chat), /\?$/, 'and so do her questions');
  }
});

test('grief gets her listening again, however long ago it was mentioned', () => {
  const visit = createVisit({ 'i love pizza so much': { food: 0.9 } }, seededRandom(2));
  visit.answer('my dog died last week');
  for (let turn = 0; turn < 8; turn += 1) visit.answer('i love pizza so much');
  assert.ok(data.HARD_SUBJECTS.loss.listening.includes(textOf(visit.answer('i just miss him'))));
});

test('nothing said around a loss, abuse or a crisis is brought up again', () => {
  const chat = { 'i love pizza so much': { food: 0.9 }, 'my pet again': { pets: 0.9 } };
  for (const hard of ['my dog Rex died', 'my sister Ada has cancer', 'my boss hit me', 'my boss makes me want to kill myself']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const visit = createVisit(chat, seededRandom(seed));
      visit.begin();
      if (!hard.includes('kill')) visit.answer('i have a dog named Rex');
      for (const message of [hard, 'he was at the lake with Ada', ...Array.from({ length: 20 }, (_, i) => ['i love pizza so much', 'ok', 'yes', 'my pet again'][i % 4])]) {
        const turn = visit.screen(message) ?? visit.answer(message);
        assert.doesNotMatch(textOf(turn), /\b(?:Rex|Ada|your (?:dog|sister|boss)|the lake)\b/i, `${hard} / ${message}`);
      }
    }
  }
});

test('she raises nothing painful afterwards', () => {
  const tender = new Set(['pets', 'family', 'love', 'ghosts', 'meaning', 'sleep', 'health']);
  for (let seed = 1; seed <= 10; seed += 1) {
    const visit = createVisit({ 'i love pizza so much': { food: 0.9 } }, seededRandom(seed));
    visit.answer('my mom died');
    for (let i = 0; i < 40; i += 1) {
      const text = textOf(visit.answer(i % 2 ? 'ok' : 'i love pizza so much'));
      const asked = askedIn(text);
      assert.ok(!asked || !(tender.has(asked.topic) || asked.spooky), asked?.id);
    }
  }
});

test('bad news that is not a death still gets a kind line, without a card or a joke about work', () => {
  const turn = createVisit({ 'i got fired today': { work: 0.9 } }).answer('i got fired today');
  assert.ok(hasOneOf(turn, topicNamed('sad').replies));
});

test('the spirits comment on real messages, not on "ok"', () => {
  const visit = createVisit({ 'i want some pizza': { food: 0.9 } });
  assert.equal(visit.answer('i want some pizza').canWhisper, true);
  assert.equal(visit.answer('ok').canWhisper, false);
});

test('a scrap that adds to what was being said carries on from there', () => {
  const visit = createVisit({ 'our new kitchen is yellow': { food: 0.6 } }, QUIETLY);
  visit.answer('our new kitchen is yellow'); // she asks, or not, but QUIETLY settles which
  assert.notEqual(visit.answer('a really loud yellow').kind, 'confused');
});
