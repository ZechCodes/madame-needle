import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isHalfGoodbye, readAnswer, readChange, readMention, readRefusal, readSubject } from '../site/js/reader.js';

const NODE = { topic: 'pets', near: ['family'], branches: [{ id: 'yes' }, { id: 'dog' }, { id: 'tells' }] };
const NO_IDEA = { topic: null, move: null, certainty: 'none', strength: 0 };
const answer = (scores, subject = NO_IDEA) => {
  const { branch, move, certainty } = readAnswer({ yes: 0, dog: 0, tells: 0, '~nod': 0, '~you': 0, '~away': 0, ...scores }, subject, NODE);
  return certainty !== 'none' ? branch ?? `~${move}` : 'unsure';
};

test('takes the branch that is clearly ahead', () => assert.equal(answer({ dog: 0.6, yes: 0.2 }), 'dog'));
test('is unsure of a weak or a close one', () => {
  assert.equal(answer({ dog: 0.1 }), 'unsure');
  assert.equal(answer({ dog: 0.4, yes: 0.39 }), 'unsure');
});
test('between a branch and "in their own words", the second is always true', () => assert.equal(answer({ dog: 0.4, tells: 0.39 }), 'tells'));
test('an unclear answer that is clear by itself is taken as that', () => {
  assert.equal(answer({}, { ...NO_IDEA, topic: 'money', certainty: 'clear', strength: 0.7 }), '~away');
  assert.equal(answer({}, { ...NO_IDEA, move: 'nod', certainty: 'clear', strength: 0.7 }), '~nod');
  assert.equal(answer({}, { ...NO_IDEA, topic: 'family', certainty: 'clear', strength: 0.7 }), 'unsure', 'but not when it may be an answer after all');
});
test('asking what she is beats an answer she is not sure of, but not a clear one', () => {
  const asks = { ...NO_IDEA, topic: 'identity', certainty: 'weak', strength: 0.28, about: 'identity', score: 0.28 };
  const at = (node, scores, subject = asks) => {
    const { branch, move, certainty } = readAnswer({ yes: 0, dog: 0, tells: 0, '~you': 0, '~away': 0, ...scores }, subject, { ...NODE, ...node });
    return `${branch ?? `~${move}`} ${certainty}`;
  };
  const near = { near: ['identity'] };
  assert.equal(at(near, {}), '~away weak');
  assert.equal(at(near, { yes: 0.3, dog: 0.2 }), '~away weak');
  assert.equal(at(near, { yes: 0.9 }), 'yes clear');
  assert.equal(at(near, { '~you': 0.1 }, { ...asks, certainty: 'clear' }), '~away clear');
  assert.equal(at(near, { yes: 0.3, dog: 0.2 }, { ...asks, about: 'pets', score: 0.2 }), 'yes weak', 'nor because they were on the subject already');
  assert.equal(at({ topic: 'identity' }, { yes: 0.3, dog: 0.2 }), 'yes weak', 'nor when that is what she asked about');
});
test('a refusal to give a name sounds more like one than like an answer', () => {
  const refusal = (no, tells, refuse, isNo) => readRefusal({ no, tells }, { '~refuse': refuse }, isNo);
  assert.equal(refusal(0.26, 0.08, 0.27), 'refuse', 'rather not say');
  assert.equal(refusal(0.73, -0.13, -0.01), 'no', 'no way');
  assert.equal(refusal(0.49, 0.37, 0.17, true), 'refuse', 'nah pass');
  assert.equal(refusal(0.69, 0.12, 0.09, true), null, 'Noah');
  assert.equal(refusal(-0.02, 0.06, 0.01), null, 'Skye');
  assert.equal(refusal(0.35, 0.37, 0.22), null, 'its Noah');
});
test('a clear goodbye beats a clear answer', () => assert.equal(answer({ yes: 0.9 }, { ...NO_IDEA, move: 'bye', certainty: 'clear', strength: 0.6 }), '~bye'));
test('nothing but the scorer for leaving makes a goodbye', () => {
  const scores = { goodbye: 0.5, '~bye': 0.9, thanks: 0.2 };
  assert.deepEqual([readSubject(scores, null, 0.4).certainty, readChange(readSubject(scores, null, 0.4)).certainty], ['none', 'none']);
  assert.equal(answer({ '~bye': 0.9 }, readSubject(scores, null, 0.4)), 'unsure', 'however well it fits as a reply');
  assert.equal(answer({ '~bye': 0.9 }, { ...NO_IDEA, topic: 'money', certainty: 'clear', strength: 0.5 }), '~away', 'and what else it may be still counts');
  assert.equal(readSubject({ ...scores, thanks: 0.95 }, 'thanks', 0.7).move, 'bye');
});

test('a doubtful goodbye is only half of one, and only if it is nothing else', () => {
  const half = readSubject({ thanks: 0.1, '~yes': 0.05 }, null, 0.55);
  assert.ok(isHalfGoodbye(half));
  assert.ok(isHalfGoodbye(readAnswer({ yes: 0, dog: 0, tells: 0, '~nod': 0 }, half, NODE)));
  assert.equal(answer({ yes: 0.9 }, half), 'yes', 'an answer comes first');
  assert.equal(readSubject({ money: 0.9, thanks: 0.1 }, null, 0.55).topic, 'money');
  assert.ok(!isHalfGoodbye(readSubject({ thanks: 0.1, '~yes': 0.05 }, null, 0.7)));
});

test('says how clear a decision is', () => {
  const certainty = (scores, subject = NO_IDEA) => readAnswer({ yes: 0, dog: 0, tells: 0, '~nod': 0, '~away': 0, ...scores }, subject, NODE).certainty;
  assert.deepEqual([certainty({ dog: 0.6, yes: 0.2 }), certainty({ dog: 0.4, yes: 0.3 }), certainty({ dog: 0.4, yes: 0.39 }), certainty({ dog: 0.4, tells: 0.39 })], ['clear', 'weak', 'none', 'weak']);
  assert.deepEqual([readSubject({ money: 0.7, work: 0.2 }, null), readSubject({ money: 0.3, work: 0.28 }, null), readSubject({ money: 0.2, work: 0.1 }, null), readSubject({ money: 0.18, work: 0.22 }, 'money')].map((subject) => subject.certainty), ['clear', 'weak', 'none', 'weak']);
});

test('stays on the subject unless another is clearly meant', () => {
  assert.equal(readSubject({ money: 0.18, work: 0.22 }, 'money').topic, 'money');
  assert.equal(readSubject({ money: 0.18, work: 0.7 }, 'money').topic, 'work');
  assert.equal(readSubject({ money: 0.05, work: 0.1 }, 'money').certainty, 'none');
});
test('asking about the future is asking for a card', () => assert.equal(readSubject({ future: 0.8, money: 0.1 }, null).move, 'fortune'));

test('a mention has to be clear too, and may be of nothing', () => {
  assert.equal(readMention({ pet: 0.7, none: 0.1 }), 'pet');
  assert.equal(readMention({ pet: 0.1, none: 0.05 }), null);
  assert.equal(readMention({ pet: 0.2, none: 0.7 }), null);
});

test('asking for the card of a subject is a clear wish for a fortune about it, however near the subject itself is', () => {
  const { move, topic, about, certainty } = readSubject({ '~fortune:newyear': 0.45, newyear: 0.42, '~fortune': 0.4, work: 0.1 }, null);
  assert.deepEqual({ move, topic, about, certainty }, { move: 'fortune', topic: null, about: 'newyear', certainty: 'clear' });
  assert.equal(readSubject({ newyear: 0.45, '~fortune:newyear': 0.42 }, null).topic, 'newyear');
});
