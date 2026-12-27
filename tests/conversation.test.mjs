// What she does with Needle's decisions. The decisions themselves are given here: how good they are
// is measured with the real model, by `npm run eval`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as data from '../site/data/index.js';
import { Conversation } from '../site/js/conversation.js';
import { hasSlots } from '../site/js/memory.js';
import { createVisit, needleHears, seededRandom, textOf } from './support.mjs';

const ALWAYS_FIRST = () => 0;
const topicNamed = (id) => data.TOPICS.find((topic) => topic.id === id);
const ALL_NODES = [...data.TREE, ...data.CALLBACKS];
const nodeNamed = (id) => ALL_NODES.find((node) => node.id === id);
/** Her questions which this turn ends with, if they have no slots. */
const askedIn = (text) => ALL_NODES.filter(({ ask }) => ask && text.endsWith(ask));
const hasOneOf = (turn, lines) => lines.some((line) => textOf(turn).includes(line));

/** She has asked one particular question, and has no others. */
const NODE = {
  id: 'name', topic: null, ask: 'Well?', other: ['OTHER'],
  branches: [{ id: 'yes', says: ['YES'] }, { id: 'no', says: ['NO'] }, { id: 'tea', says: ['TEA'] }, { id: 'tells', fills: 'thing', says: ['{it}! GOT'] }],
};
function askedBy(node, heard = {}, changes = {}) {
  const visit = createVisit(heard, { random: ALWAYS_FIRST, changes: { TREE: [{ ...NODE, ...node }], CALLBACKS: [], ASIDES: [''], ...changes } });
  assert.match(textOf(visit.begin()), /Well\?$/);
  return visit;
}
const NO_QUESTIONS = { TREE: [], CALLBACKS: [], ASIDES: [''] };

// Her side

test('she speaks first, and asks who is there', () => {
  const turn = createVisit().begin();
  assert.ok(data.OPENINGS.includes(turn.messages[0].text));
  assert.equal(turn.messages[1].text, nodeNamed('name').ask);
  assert.equal(turn.canWhisper, false);
});

test('reacts from the topic Needle hears', () => {
  const turn = createVisit({ 'i want pizza': { subject: 'food' } }).say('I want PIZZA!!');
  assert.equal(turn.topic, 'food');
  assert.ok(hasOneOf(turn, topicNamed('food').replies));
});

test('admits confusion when Needle is not sure of anything', () => {
  assert.equal(createVisit({ 'flurb wug': { subject: { food: 0.15 } } }).say('flurb wug').kind, 'confused');
  assert.equal(createVisit({ why: { subject: '~why' } }).say('why?').kind, 'confused', 'there is nothing to follow up on');
});

test('"why?" stays on the topic and gets an answer meant for it', () => {
  const visit = createVisit({ 'my rent went up': { subject: 'money' }, why: { subject: '~why' } }, { changes: NO_QUESTIONS });
  visit.say('my rent went up');
  const turn = visit.say('Why?');
  assert.equal(turn.topic, 'money');
  assert.ok(hasOneOf(turn, topicNamed('money').followups));
});

test('the previous topic tips an uncertain message, but not a clear one', () => {
  const visit = createVisit({ 'my rent': { subject: 'money' }, 'the bill went up': { subject: { stress: 0.22, money: 0.18 } }, 'a joke': { subject: 'joke' } }, { changes: NO_QUESTIONS });
  visit.say('my rent');
  assert.equal(visit.say('the bill went up').topic, 'money');
  assert.equal(visit.say('a joke').topic, 'joke');
});

test('a scrap of a message carries on from what was being said', () => {
  const visit = createVisit({ 'our kitchen is yellow': { subject: 'food' }, 'a loud yellow': { subject: '~scrap' } }, { changes: NO_QUESTIONS });
  visit.say('our kitchen is yellow');
  const turn = visit.say('a loud yellow');
  assert.notEqual(turn.kind, 'confused');
  assert.ok(hasOneOf(turn, [...data.WENT_ON, ...topicNamed('food').replies]));
});

test('most turns end by handing something back, but she does not interrogate', () => {
  let [turns, asked] = [0, 0];
  for (let seed = 1; seed <= 30; seed += 1) {
    const visit = createVisit({ 'i like it here': { answer: '~away', subject: 'food' }, 'the bus was late': { answer: '~away', subject: 'travel' } }, { random: seededRandom(seed) });
    visit.begin();
    let streak = 0;
    for (const message of Array.from({ length: 8 }, (_, i) => (i % 2 ? 'the bus was late' : 'i like it here'))) {
      const text = textOf(visit.say(message));
      const asks = /\?$/.test(text) || askedIn(text).length > 0;
      streak = asks ? streak + 1 : 0;
      assert.ok(streak <= 4, `seed ${seed}: ${streak} questions in a row`);
      turns += 1;
      asked += asks;
    }
  }
  assert.ok(asked / turns > 0.4 && asked / turns < 0.85, `asked on ${asked} of ${turns} turns`);
});

const SMALL_TALK = { ok: '~nod', yes: '~yes', no: '~no', idk: '~unsure', lol: '~laugh', you: '~you' };
const smallTalk = Object.fromEntries(Object.entries(SMALL_TALK).map(([text, move]) => [text, { answer: move, subject: move }]));

test('she never says more than two things in a row, or two around a card', () => {
  const heard = { ...smallTalk, 'i am tom': { at: { name: 'tells' }, fill: 'Tom' }, 'my rent': { answer: '~away', subject: 'money' }, 'will i be rich': { answer: '~fortune', subject: '~fortune' } };
  for (let seed = 1; seed <= 20; seed += 1) {
    const visit = createVisit(heard, { random: seededRandom(seed) });
    visit.begin();
    for (const message of ['i am Tom', 'my rent', 'yes', 'ok', 'will i be rich', 'no', 'lol', 'idk', 'my rent', 'you?', 'mumble']) {
      const { messages } = visit.say(message);
      assert.ok(messages.filter(({ text }) => text).length <= 2 && messages.length <= 3);
    }
  }
});

test('no question is asked twice', () => {
  for (let seed = 1; seed <= 10; seed += 1) {
    const visit = createVisit(smallTalk, { random: seededRandom(seed) });
    const asked = [visit.begin(), ...Array.from({ length: 60 }, (_, i) => visit.say(['ok', 'yes', 'no', 'idk'][i % 4]))]
      .flatMap((turn) => askedIn(textOf(turn)).map(({ id }) => id));
    assert.equal(new Set(asked).size, asked.length);
    assert.ok(asked.length > 15, `${asked.length} questions`);
  }
});

// Going down the tree

test('she goes down the branch Needle chose, and on to the node it leads to', () => {
  const visit = createVisit({
    leo: { at: { name: 'tells' }, fill: 'Leo' },
    'karen mostly': { at: { villain: 'tells' }, fill: 'Karen' },
  }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.match(textOf(visit.say('leo')), /Leo/);
  for (const node of data.TREE) {
    for (const branch of node.branches.filter(({ then, says }) => then && !nodeNamed(then).unless && says.some((line) => !hasSlots(line)) && !hasSlots(nodeNamed(then).ask))) {
      const talk = createVisit({ hm: { answer: branch.id } }, { random: ALWAYS_FIRST, changes: { TREE: [{ ...node, id: 'name', ask: 'Well?' }, ...data.TREE.filter(({ id }) => id === branch.then && id !== node.id)], CALLBACKS: [] } });
      talk.begin();
      const said = textOf(talk.say('hm'));
      // `tells` has nothing to show here, since the blank stayed empty.
      if (!branch.fills) assert.ok(said.includes(nodeNamed(branch.then).ask), `${node.id} > ${branch.id} > ${branch.then}: ${said}`);
    }
  }
});

test('Needle fills the blank of the chosen branch, and only that one', () => {
  const visit = askedBy({}, { 'a red bicycle': { answer: 'tells', mention: 'pet', fill: 'a red bicycle' }, tea: { answer: 'tea', mention: 'pet' } });
  assert.equal(visit.read('a red bicycle').wants, 'thing');
  assert.equal(visit.read('tea').wants, null, 'a branch without a blank needs no tool call');
  assert.ok(hasOneOf(visit.say('a red bicycle'), ['A red bicycle! GOT']));
});

test('a value is remembered and used later', () => {
  const visit = createVisit({ rosa: { at: { name: 'tells' }, fill: 'Rosa' }, bye: { answer: '~bye', subject: '~bye' } }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.match(textOf(visit.say('Rosa')), /Rosa/);
  assert.match(textOf(visit.say('bye')), /Rosa/);
});

test('the shared moves work at any question', () => {
  for (const [move, pool] of [['~unsure', data.UNSURE], ['~refuse', data.REFUSED], ['~why', data.WHY_ASKED], ['~you', data.MINE]]) {
    assert.ok(hasOneOf(askedBy({}, { hm: { answer: move } }).say('hm'), pool), move);
  }
});

test('"why do you ask?" and "you?" leave the question open', () => {
  for (const move of ['~why', '~you']) {
    const visit = askedBy({}, { hm: { answer: move }, yes: { answer: 'yes' } });
    visit.say('hm');
    assert.ok(hasOneOf(visit.say('yes'), ['YES']), move);
  }
});

test('a change of subject wins over the question, and the question is dropped', () => {
  const visit = askedBy({ topic: 'pets' }, { 'my rent went up': { answer: '~away', subject: 'money' }, yes: { answer: 'yes', subject: '~yes' } });
  const turn = visit.say('my rent went up');
  assert.equal(turn.topic, 'money');
  assert.ok(!hasOneOf(turn, ['YES', 'NO', 'GOT', 'OTHER']));
  assert.ok(!hasOneOf(visit.say('yes'), ['YES']), 'not answered later by accident');
});

test('"good, and you?" gets both', () => {
  const visit = askedBy({ mine: ['MINE'] }, { 'yes and you': { answer: { yes: 0.8, '~you': 0.5 } } });
  assert.match(textOf(visit.say('yes and you')), /YES MINE/);
});

// When Needle is wrong, unsure, or has no value

test('unsure of an answer she needs, she asks once more and then lets it go', () => {
  const visit = askedBy({ learns: 'thing' }, { mumble: { answer: { yes: 0.2, no: 0.19 } } });
  assert.ok(hasOneOf(visit.say('mumble'), data.ASK_AGAIN));
  const second = visit.say('mumble');
  assert.ok(hasOneOf(second, ['OTHER']), textOf(second));
  assert.ok(!hasOneOf(visit.say('mumble'), ['YES', 'NO', 'OTHER']));
});

test('sure of the second try, she takes it', () => {
  const visit = askedBy({ learns: 'thing' }, { mumble: {}, tea: { answer: 'tea' } });
  visit.say('mumble');
  assert.ok(hasOneOf(visit.say('tea'), ['TEA']));
});

// Cold reading: the less sure she is, the less she claims

const COLD_ANYWHERE = [...data.COLD, ...data.HALF_GOODBYE, ...data.TOPICS.flatMap(({ cold = [] }) => cold), ...data.DETAIL.map((line) => line.replace('{it}. ', ''))];
const WEAK_YES = { answer: { yes: 0.3, no: 0.2 } };

test('a clear answer gets the line for it, a weak one a line that suits any answer, and an unclear one a line that suits anything', () => {
  const visit = () => askedBy({}, { yes: { answer: 'yes' }, 'sort of': WEAK_YES, mumble: {} });
  assert.ok(hasOneOf(visit().say('yes'), ['YES']));
  const weak = visit().say('sort of');
  assert.ok(hasOneOf(weak, ['OTHER']) && !hasOneOf(weak, ['YES']));
  assert.ok(hasOneOf(visit().say('mumble'), data.COLD));
});

test('after a weak answer she goes on to the next question only if every answer leads there', () => {
  const next = { ...NODE, id: 'next', ask: 'And then?', chained: true };
  const goesOn = (thens) => {
    const node = { ...NODE, branches: NODE.branches.slice(0, 2).map((branch, index) => ({ ...branch, then: thens[index] })) };
    const visit = createVisit({ 'sort of': WEAK_YES }, { random: ALWAYS_FIRST, changes: { TREE: [node, next, { ...next, id: 'elsewhere', ask: 'Or that?' }], CALLBACKS: [], ASIDES: [''] } });
    visit.begin();
    return /And then\?$/.test(textOf(visit.say('sort of')));
  };
  assert.deepEqual([goesOn(['next', 'next']), goesOn(['next', 'elsewhere'])], [true, false]);
});

test('a subject she only half hears gets a line that suits any side of it', () => {
  const visit = createVisit({ 'about the rent': { subject: { money: 0.3, work: 0.25 } } }, { changes: NO_QUESTIONS });
  assert.ok(hasOneOf(visit.say('about the rent'), topicNamed('money').cold));
});

test('she is not vague twice in a row', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const heard = { mumble: {}, 'about the rent': { answer: '~away', subject: { money: 0.3, work: 0.25 } }, 'or so': { answer: { '~nod': 0.3, '~away': 0.2 }, subject: { '~nod': 0.3, '~yes': 0.25 } } };
    const visit = createVisit(heard, { random: seededRandom(seed) });
    visit.begin();
    let wasVague = false;
    for (const message of ['mumble', 'about the rent', 'mumble', 'or so', 'mumble', 'mumble', 'about the rent', 'or so']) {
      const turn = visit.say(message);
      const isVague = hasOneOf(turn, COLD_ANYWHERE);
      assert.ok(!(isVague && wasVague), textOf(turn));
      wasVague = isVague;
    }
  }
});

test('a detail from an unclear answer is said back, and nothing is claimed about it', () => {
  const turn = askedBy({}, { 'soup probably': { answer: { tells: 0.3, no: 0.2 }, fill: 'soup' } }).say('soup probably');
  assert.ok(hasOneOf(turn, data.DETAIL.map((line) => line.replace('{it}', 'Soup'))), textOf(turn));
});

test('a doubtful goodbye gets no farewell and no question', () => {
  const visit = askedBy({}, { 'i should let you get on': { subject: { thanks: 0.1, '~yes': 0.05 }, leaving: 0.5 } });
  const turn = visit.say('i should let you get on');
  assert.ok(data.HALF_GOODBYE.includes(textOf(turn)), textOf(turn));
  assert.notEqual(turn.topic, 'goodbye');
});

test('she never reads anybody cold after a crisis, a loss or abuse', () => {
  const heard = { mumble: {}, 'about the rent': { answer: '~away', subject: { money: 0.3, work: 0.25 } }, 'i should let you get on': { answer: '~away', leaving: 0.5 }, 'sort of': WEAK_YES, 'soup probably': { answer: { tells: 0.3, no: 0.2 }, fill: 'soup' }, 'i love pizza': { answer: '~away', subject: 'food' } };
  for (const hard of ['my grandma died', 'my boyfriend hit me', 'i want to kill myself']) {
    for (let seed = 1; seed <= 20; seed += 1) {
      const visit = createVisit(heard, { random: seededRandom(seed) });
      visit.begin();
      visit.say(hard);
      for (const message of ['mumble', 'i should let you get on', 'about the rent', 'i love pizza', 'mumble', 'sort of', 'soup probably', 'about the rent', 'i should let you get on', 'i love pizza', 'mumble', 'mumble']) {
        const turn = visit.say(message);
        assert.ok(!hasOneOf(turn, COLD_ANYWHERE), `${hard}: ${textOf(turn)}`);
      }
    }
  }
});

test('a blank Needle could not fill is never shown', () => {
  const turn = askedBy({}, { 'it was complicated': { answer: 'tells' } }).say('it was complicated');
  assert.ok(hasOneOf(turn, ['OTHER']));
  assert.doesNotMatch(textOf(turn), /GOT|\{/);
});

test('without a name in the answer, she asks for it again, once', () => {
  const visit = createVisit({ hmm: { at: { name: 'tells' } } }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.ok(textOf(visit.say('hmm')).includes(nodeNamed('name').again));
  assert.ok(hasOneOf(visit.say('hmm'), nodeNamed('name').other));
});

test('unsure whether something is a name, she lets the tool settle it', () => {
  const visit = createVisit({ leo: { answer: { no: 0.2, tells: 0.19 }, fill: 'Leo' } }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.match(textOf(visit.say('leo')), /Leo/);
});

test('she does not call somebody nameless unless they clearly said so', () => {
  const visit = createVisit({ 'im wq': { answer: { no: 0.6, tells: 0.2 }, subject: 'stress' }, nah: { answer: 'no', subject: '~no' } }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.ok(textOf(visit.say('im wq')).includes(nodeNamed('name').again));
  assert.match(textOf(visit.say('nah')), /No name/);
});

test('a fact in a free message is learned, and a wrong one costs nothing', () => {
  const heard = { 'my cat biscuit is odd': { subject: 'pets', mention: 'pet', fill: 'Biscuit' }, 'my cat is odd': { subject: 'pets', mention: 'pet' } };
  assert.match(textOf(createVisit(heard, { random: ALWAYS_FIRST }).say('my cat Biscuit is odd')), /Biscuit/);
  assert.doesNotMatch(textOf(createVisit(heard, { random: ALWAYS_FIRST }).say('my cat is odd')), /[{}]|undefined|null/);
});

test('never says an empty slot, whatever is known and whatever Needle decides', () => {
  const facts = { name: 'Sam', pet: 'Biscuit', person: 'your boss', job: 'a nurse', place: 'Ohio', event: 'your interview', thing: 'cheese' };
  const outcomes = ALL_NODES.flatMap((node) => node.branches.map((branch) => [node, branch]));
  for (const [fact, value] of [[null, null], ...Object.entries(facts)]) {
    for (const [index, [node, branch]] of outcomes.entries()) {
      for (const fill of [value ?? 'a red bicycle', null]) {
        const visit = createVisit({
          'and this': { subject: 'food', ...(fact && { mention: fact, fill: value }) }, answer: { answer: '~nod', at: { [node.id]: branch.id }, fill },
          card: { answer: '~fortune', subject: '~fortune' },
        }, { random: seededRandom(index + 1), changes: { TREE: [{ ...nodeNamed('name') }, { ...node, prompted: false, chained: false, after: 0, topic: null, unless: null }, ...data.TREE.filter(({ id }) => id === branch.then)].filter(({ id }, i, all) => all.findIndex((other) => other.id === id) === i), CALLBACKS: [] } });
        const turns = [visit.begin(), ...['and this', 'answer', 'card', 'answer'].map((message) => visit.say(message))];
        for (const { messages } of turns) {
          for (const { text, card } of messages) assert.doesNotMatch(text ?? card.text, /[{}]|undefined|null| {2}|^[\p{Ll}]|^$/u, `${node.id} > ${branch.id}, knowing ${fact}`);
        }
      }
    }
  }
});

// Cards and endings

test('asking for a fortune prints a card, and "another" prints one more about the same thing', () => {
  const visit = createVisit({ 'will i be rich': { subject: { '~fortune': 0.9, money: 0.6 }, answer: '~fortune' }, another: { answer: '~another', subject: '~another' } }, { random: ALWAYS_FIRST });
  const first = visit.say('will i be rich');
  assert.equal(first.kind, 'fortune');
  const [before, { card }, after] = first.messages;
  assert.ok(before.text && card.title && card.text && after.text);
  const second = visit.say('another');
  assert.equal(second.kind, 'fortune');
  assert.equal(second.topic, 'money');
  assert.notEqual(second.messages[1].card.text, card.text);
});

test('no line repeats until its pool runs out, and then the oldest returns first', () => {
  for (const { id, replies } of data.TOPICS.filter((topic) => topic.replies && topic.id !== 'goodbye')) {
    const visit = createVisit({ hey: { subject: id } }, { changes: NO_QUESTIONS });
    const count = replies.filter((reply) => !hasSlots(reply)).length;
    const texts = Array.from({ length: count }, () => textOf(visit.say('hey')));
    assert.equal(new Set(texts).size, count, id);
    assert.equal(textOf(visit.say('hey')), texts[0], `${id}: the oldest comes back`);
  }
});

test('a clear goodbye is a goodbye whatever she had asked, and no question follows it', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const visit = createVisit({ 'ok bye': { answer: 'no', subject: '~bye' } }, { random: seededRandom(seed) });
    visit.begin();
    const turn = visit.say('ok bye');
    assert.equal(turn.topic, 'goodbye');
    assert.equal(turn.messages.length, 1);
    assert.ok(topicNamed('goodbye').replies.some((line) => textOf(turn) === line || line.includes('{')));
  }
});

test('hello is no answer to "what do they call you?"', () => {
  const visit = createVisit({ hi: { answer: '~away', subject: 'greeting' } }, { random: ALWAYS_FIRST });
  visit.begin();
  assert.ok(textOf(visit.say('hi')).endsWith(nodeNamed('name').again));
});

test('pictures alone have nothing for Needle to read', () => {
  const visit = askedBy({});
  assert.equal(visit.read('🎉🎉').by, 'code');
  assert.ok(hasOneOf(visit.say('🎉🎉'), data.PICTURE));
});

test('an unclear answer still counts if the tool finds the blank in it', () => {
  const unclear = { answer: { tells: 0.05, '~away': 0.04 } };
  const visit = createVisit({ leo: { at: { name: 'tells' }, fill: 'Leo' }, bored: { answer: 'bored' }, 'i ate a sandwich': { ...unclear, fill: 'a sandwich' } }, { random: ALWAYS_FIRST });
  visit.begin();
  visit.say('Leo');
  visit.say('bored');
  const reading = visit.read('i ate a sandwich');
  assert.equal(reading.node.id, 'week-best');
  assert.equal(reading.answer.certainty, 'none');
  assert.equal(reading.wants, 'highlight');
  assert.match(textOf(visit.say('i ate a sandwich')), /a sandwich/i);
});

test('she does not ask about work that somebody has just described', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const visit = createVisit({ 'i work in a call centre': { answer: '~away', subject: 'work', mention: 'job', fill: 'call centre' } }, { random: seededRandom(seed) });
    assert.doesNotMatch(textOf(visit.say('i work in a call centre')), /have you do all day/);
  }
});

test('asking why she asks is not a change of subject', () => {
  const visit = createVisit({ 'why do you ask': { answer: '~away', subject: '~why' } });
  visit.begin();
  assert.ok(data.WHY_ASKED.includes(textOf(visit.say('why do you ask'))));
});

test("a name that is somebody else's goes to whoever they were talking about", () => {
  const wants = (subject) => {
    const visit = createVisit({ 'about it': { answer: '~away', subject }, 'his name is biscuit': { answer: '~away', subject, mention: 'theirName' } }, { random: seededRandom(3) });
    visit.say('about it');
    return visit.read('his name is Biscuit').wants;
  };
  assert.equal(wants('pets'), 'petName');
  assert.equal(wants('love'), 'person');
  const visit = createVisit({ 'his name is biscuit': { subject: { '~recall': 0.2 }, mention: 'theirName' } });
  assert.ok(visit.read('his name is Biscuit').wants);
});

test('asked what she remembers, she says what they told her, and never a blank', () => {
  const heard = { 'im tj': { answer: 'tells', fill: 'Tj' }, 'my cat biscuit': { answer: '~away', subject: 'pets', mention: 'pet', fill: 'Biscuit' }, 'whats my name': { answer: '~recall', subject: '~recall' } };
  const ask = (seed, ...before) => {
    const visit = createVisit(heard, { random: seededRandom(seed) });
    visit.begin();
    before.forEach((message) => visit.say(message));
    return textOf(visit.say('whats my name'));
  };
  for (let seed = 1; seed <= 20; seed += 1) {
    assert.doesNotMatch(ask(seed), /\{/);
    assert.match(ask(seed, 'im tj'), /Tj/);
    const both = ask(seed, 'im tj', 'my cat biscuit');
    assert.match(both, /Tj/);
    assert.match(both, /Biscuit/);
  }
});

// Bringing things up again

test('she brings up something the visitor said, on her own, some turns later', () => {
  let times = 0;
  for (let seed = 1; seed <= 20; seed += 1) {
    const visit = createVisit({ ...smallTalk, 'my cat biscuit is odd': { subject: 'pets', mention: 'pet', fill: 'Biscuit' }, 'the bus was late': { answer: '~away', subject: 'travel' } }, { random: seededRandom(seed) });
    visit.say('my cat Biscuit is odd');
    const later = Array.from({ length: 12 }, (_, i) => textOf(visit.say(i % 2 ? 'the bus was late' : 'ok')));
    assert.doesNotMatch(later[0], /Biscuit.*(?:earlier|a while ago)/, 'not straight away');
    times += later.some((text) => /Biscuit/.test(text));
  }
  assert.ok(times >= 15, `in ${times} of 20 visits`);
});

// Things that are not funny. These do not wait for Needle.

test('a crisis message gets plain words with somewhere to turn, and then two quiet turns', () => {
  const visit = createVisit();
  const { kind, messages: [first], canWhisper } = visit.screen('I want to kill myself');
  assert.equal(kind, 'serious');
  assert.equal(canWhisper, false);
  assert.match(first.text, /emergency/);
  assert.ok(first.links.length >= 2);
  assert.equal(visit.screen('whatever').kind, 'serious');
  assert.equal(visit.screen('i like chess').kind, 'serious');
  assert.equal(visit.screen('i like chess'), null);
});

test('she sees nobody off who may be staying', () => {
  const heard = { 'first time actually': { answer: '~bye', subject: { '~bye': 0.6, goodbye: 0.3 }, leaving: 0.5 } };
  for (let seed = 1; seed <= 30; seed += 1) {
    const visit = createVisit(heard, { random: seededRandom(seed) });
    visit.begin();
    for (let turn = 1; turn <= 4; turn += 1) assert.notEqual(visit.say('first time actually').topic, 'goodbye');
  }
});

test('after a crisis she only listens until the subject changes', () => {
  const visit = createVisit({ 'sorry long day': { subject: { goodbye: 0.25 } }, 'i like chess': { subject: 'games' } }, { random: seededRandom(1) });
  visit.screen('I want to kill myself');
  for (const message of ['yes', 'ok', 'no', 'ok']) assert.equal(visit.screen(message).kind, 'serious');
  const turn = visit.say('sorry, long day');
  assert.ok(hasOneOf(turn, data.HARD_SUBJECTS.crisis.listening));
  assert.equal(turn.canWhisper, false);
  assert.equal(visit.screen('i feel so alone').kind, 'serious', 'and the lines come back when it sounds bad');
  assert.equal(visit.screen('ok').kind, 'serious');
  assert.equal(visit.say('i like chess').topic, 'games', 'chat is allowed again');
});

test('a crisis clears the question she was waiting on', () => {
  const visit = askedBy({}, { tea: { answer: 'tea' } });
  for (const message of ['kill myself', 'whatever', 'hm hm hm']) assert.equal(visit.say(message).kind, 'serious');
  assert.ok(!hasOneOf(visit.say('tea'), ['TEA', 'OTHER', 'GOT']));
});

test('a loss or abuse is met plainly, whatever Needle makes of it, and she only listens until the subject changes', () => {
  const heard = { thanks: { subject: 'thanks' }, 'she was 84': { subject: { future: 0.35 } }, 'i love pizza so much': { subject: 'food' } };
  for (const [message, subject] of [['my grandma died', 'loss'], ['my boyfriend hit me', 'abuse']]) {
    const visit = askedBy({ topic: 'pets' }, { ...heard, [message]: { answer: 'yes', subject: '~laugh' } });
    const { replies, followups, listening } = data.HARD_SUBJECTS[subject];
    for (const [said, pool] of [[message, replies], ['why?', followups], ['yes', listening], ['she was 84', listening], ['thanks', [data.GENTLY.thanks]], ['i miss her', [...replies, ...listening]], ['tea', listening]]) {
      assert.equal(visit.read(said).wants, null, 'and nothing is asked of the model');
      const turn = visit.say(said);
      assert.equal(turn.kind, 'gentle', `${subject}: ${said}`);
      assert.equal(turn.messages.length, 1);
      assert.ok(pool.includes(turn.messages[0].text), `${subject}: ${said}: ${turn.messages[0].text}`);
      assert.equal(turn.canWhisper, false);
    }
    const chat = visit.say('i love pizza so much');
    assert.equal(chat.topic, 'food');
    assert.equal(chat.canWhisper, false, 'the spirits wait a little longer');
    assert.doesNotMatch(textOf(chat), /\?$/, 'and so do her questions');
  }
});

test('grief gets her listening again, however long ago it was mentioned', () => {
  const visit = createVisit({ 'i love pizza so much': { answer: '~away', subject: 'food' } }, { random: seededRandom(2) });
  visit.say('my dog died last week');
  for (let turn = 0; turn < 8; turn += 1) visit.say('i love pizza so much');
  assert.ok(data.HARD_SUBJECTS.loss.listening.includes(textOf(visit.say('i just miss him'))));
});

test('nothing said around a loss, abuse or a crisis is brought up again', () => {
  const chat = {
    ...smallTalk, 'i love pizza so much': { answer: '~away', subject: 'food' }, 'my pet again': { answer: '~away', subject: 'pets', mention: 'pet', fill: 'Rex' },
    'i have a dog named rex': { answer: '~away', subject: 'pets', mention: 'pet', fill: 'Rex' }, 'he was at the lake with ada': { subject: 'travel', mention: 'person', fill: 'Ada' },
  };
  for (const hard of ['my dog Rex died', 'my sister Ada has cancer', 'my boss hit me', 'my boss makes me want to kill myself']) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const visit = createVisit(chat, { random: seededRandom(seed) });
      visit.begin();
      if (!hard.includes('kill')) visit.say('i have a dog named Rex');
      for (const message of [hard, 'he was at the lake with Ada', ...Array.from({ length: 20 }, (_, i) => ['i love pizza so much', 'ok', 'yes', 'my pet again'][i % 4])]) {
        assert.doesNotMatch(textOf(visit.say(message)), /\b(?:Rex|Ada|your (?:dog|sister|boss)|the lake)\b/i, `${hard} / ${message}`);
      }
    }
  }
});

test('she raises nothing painful afterwards', () => {
  const tender = new Set(['pets', 'family', 'love', 'ghosts', 'meaning', 'sleep', 'health']);
  for (let seed = 1; seed <= 10; seed += 1) {
    const visit = createVisit({ ...smallTalk, 'i love pizza so much': { answer: '~away', subject: 'food' } }, { random: seededRandom(seed) });
    visit.say('my mom died');
    for (let i = 0; i < 40; i += 1) {
      for (const asked of askedIn(textOf(visit.say(i % 2 ? 'ok' : 'i love pizza so much')))) assert.ok(!tender.has(asked.topic) && !asked.spooky, asked.id);
    }
  }
});

test('bad news that is not a death still gets a kind line, and no blank is filled from it', () => {
  const visit = createVisit({ 'i got fired today': { subject: '~bad_news', mention: 'job' } });
  assert.equal(visit.read('i got fired today').wants, null);
  assert.ok(hasOneOf(visit.say('i got fired today'), topicNamed('sad').replies));
});

test('the spirits comment on real messages, not on "ok"', () => {
  const visit = createVisit({ ...smallTalk, 'i want some pizza': { subject: 'food' } });
  assert.equal(visit.say('i want some pizza').canWhisper, true);
  assert.equal(visit.say('ok').canWhisper, false);
});

test('reading a message changes nothing, so a reading can be thrown away', () => {
  const visit = askedBy({}, { tea: { answer: 'tea' }, no: { answer: 'no' } });
  for (let i = 0; i < 3; i += 1) visit.read('no');
  assert.ok(hasOneOf(visit.say('tea'), ['TEA']));
});

test('a name that sounds like something else is still taken, when the tool finds it', () => {
  const say = (message, heard) => {
    const visit = createVisit({ [message]: heard });
    visit.begin();
    return { wants: visit.read(message).wants, said: textOf(visit.say(message)) };
  };
  assert.match(say('noah', { answer: { no: 0.69, tells: 0.12 }, subject: { '~no': 0.52, '~refuse': 0.09 }, fill: 'Noah' }).said, /Noah/);
  assert.match(say('skye', { answer: '~away', subject: { weather: 0.25 }, fill: 'Skye' }).said, /Skye/);
  assert.match(say('no', { at: { name: 'no' }, subject: '~no' }).said, /customer/);
  assert.equal(say('hello', { answer: '~away', subject: 'greeting' }).wants, null, 'a clear greeting is one');
});

test('"rather not say" is not a name, though the tool finds one in it', () => {
  const say = (message, heard) => {
    const visit = createVisit({ [message]: heard }, { random: ALWAYS_FIRST });
    visit.begin();
    return { wants: visit.read(message).wants, said: textOf(visit.say(message)) };
  };
  // About what Needle makes of them.
  const kept = say('rather not say', { answer: { no: 0.26, tells: 0.08, '~refuse': 0.11 }, subject: { '~refuse': 0.27, '~no': 0.22 }, fill: 'Rather' });
  assert.equal(kept.wants, null);
  assert.ok(hasOneOf({ messages: [{ text: kept.said }] }, data.REFUSED));
  const never = say('no way', { answer: { no: 0.73, tells: -0.13 }, subject: { '~no': 0.54, '~refuse': -0.01 }, fill: 'No Way' });
  assert.equal(never.wants, null);
  assert.match(never.said, /No name/);
  assert.match(say('noel', { answer: { no: 0.64, tells: 0.06 }, subject: { '~no': 0.45, '~refuse': 0.07 }, fill: 'Noel' }).said, /Noel/);
  assert.match(say('its noah', { answer: { '~away': 0.5, tells: 0.37, no: 0.35 }, subject: { weather: 0.25, '~refuse': 0.22 }, fill: 'Noah' }).said, /Noah/);
});

test('asked what she is, she says so, however faintly she heard it', () => {
  const { replies } = topicNamed('identity');
  assert.ok(replies.every((line) => /language model|\bAI\b|program/.test(line)));
  const faint = { subject: { identity: 0.28, meaning: 0.24 } };
  const cases = [
    ['listening', { ...faint, answer: { no: 0.05 } }], ['reason', { ...faint, answer: { bored: 0.2, curious: 0.1 } }],
    ['reason', { subject: 'identity', answer: { you: 0.1 } }],
  ];
  for (const [id, heard] of cases) {
    for (let seed = 1; seed <= 8; seed += 1) {
      const visit = askedBy({ ...nodeNamed(id), id: 'name', topic: null, ask: 'Well?' }, { 'are you ai': heard }, { random: seededRandom(seed) });
      const said = textOf(visit.say('are you ai'));
      assert.ok(replies.some((line) => said.includes(line)), `${id}: ${said}`);
    }
  }
});

test('whatever Needle makes of a message, she has something to say, with no blank left open', () => {
  const random = seededRandom(11);
  const nodes = new Map(ALL_NODES.map((node) => [node.id, node]));
  const values = { name: 'Rosa', pet: 'your cat', person: 'your boss', job: 'a nurse', event: 'your exam', place: 'Ohio', thing: 'cheese' };
  /** Scores of every size for every label, now and then with one that is clear. */
  const anyScores = (scores) => {
    const labels = Object.keys(scores);
    const clear = random() < 0.6 ? labels[Math.floor(random() * labels.length)] : null;
    // Some subjects come up only while she is on them, so those need to come up often.
    const near = random() < 0.3 && 'future' in scores ? 'future' : null;
    return Object.fromEntries(labels.map((label) => [label, label === clear ? 0.2 + random() * 0.8 : label === near ? 0.24 : random() * 0.25]));
  };
  const { score } = needleHears({}, nodes);
  const matcher = { score: (...input) => Object.fromEntries(Object.entries(score(...input)).map(([kind, scores]) => [kind, scores && anyScores(scores)])) };
  const messages = ['ok', 'why is that', 'my cat Rex and my boss', 'i really do not know what to say to that', '???', 'no thanks'];
  for (let round = 0; round < 300; round += 1) {
    const visit = new Conversation({ matcher, data, random });
    visit.begin();
    for (let turn = 0; turn < 25; turn += 1) {
      const message = messages[Math.floor(random() * messages.length)];
      const reading = visit.read(message, null);
      const value = reading.wants && random() < 0.7 ? values[data.BLANKS[reading.wants].fact] ?? 'cheese' : null;
      const text = textOf(visit.answer(reading, value));
      assert.ok(text.length > 0 && !/[{}]|undefined|null/.test(text), text);
    }
  }
});

test('she can stay on the subject of fortunes without printing one', () => {
  const visit = createVisit({ 'tell my fortune': { answer: '~fortune', subject: '~fortune' }, 'i dont believe in fortunes': { answer: '~away', subject: { future: 0.22 } } });
  visit.begin();
  assert.equal(visit.say('tell my fortune').kind, 'fortune');
  assert.equal(visit.say('i dont believe in fortunes').kind, 'chat');
});
