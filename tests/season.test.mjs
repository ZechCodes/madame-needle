import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as everyday from '../site/data/index.js';
import { seasonAt } from '../site/js/season.js';
import { signAt } from '../site/seasons/new-year/countdown.js';
import { createVisit, seededRandom, textOf } from './support.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));

test('out of season she has her everyday lines and scores, and nothing else', () => {
  for (const [now, search] of [[new Date(2026, 6, 1), ''], [new Date(2026, 6, 1), '?season=nonsense'], [new Date(2026, 11, 31), '?season=none']]) {
    const season = seasonAt(now, search);
    const { data, plainData } = season.talk(now);
    assert.equal(season.id, 'none');
    assert.deepEqual(plain(data), plain(everyday));
    assert.deepEqual(plain(plainData), plain(everyday));
    assert.ok(season.matcher.href.endsWith('/site/data/matcher.json'));
  }
});

test('the New Year season runs from 1 December to 31 January by the visitor\'s own clock', () => {
  const idAt = (...date) => seasonAt(new Date(...date)).id;
  assert.equal(idAt(2026, 10, 30, 23, 59, 59), 'none');
  assert.equal(idAt(2026, 11, 1), 'new-year');
  assert.equal(idAt(2027, 0, 31, 23, 59, 59), 'new-year');
  assert.equal(idAt(2027, 1, 1), 'none');
});

test('the address can turn a season on or off, whatever the date', () => {
  assert.equal(seasonAt(new Date(2026, 6, 1), '?season=new-year').id, 'new-year');
  assert.equal(seasonAt(new Date(2026, 11, 31), '?season=none').id, 'none');
  assert.equal(seasonAt(new Date(2026, 11, 31), '?season=nonsense').id, 'new-year');
});

test('what is over by January is not said in January, and the other way round', () => {
  const said = (...date) => {
    const now = new Date(...date);
    const { data } = seasonAt(now).talk(now);
    return { ids: data.TREE.map(({ id }) => id), ...data };
  };
  const [before, after] = [said(2026, 11, 31, 23, 59), said(2027, 0, 1)];
  assert.ok(before.ids.includes('midnight') && !before.ids.includes('midnight-was'));
  assert.ok(!after.ids.includes('midnight') && after.ids.includes('midnight-was'));
  assert.notDeepEqual(before.ASIDES, after.ASIDES);
  assert.ok(before.OPENINGS.length > everyday.OPENINGS.length && after.OPENINGS.length > everyday.OPENINGS.length);
});

test('once something hard has been said, her remarks are the everyday ones and she asks nothing festive', () => {
  const now = new Date(2026, 11, 31);
  const { data, plainData } = seasonAt(now).talk(now);
  for (const name of ['OPENINGS', 'ASIDES', 'COLD', 'HALF_GOODBYE']) assert.deepEqual(plainData[name], everyday[name], name);
  for (const id of ['goodbye', 'future']) assert.deepEqual(plainData.TOPICS.find((topic) => topic.id === id), everyday.TOPICS.find((topic) => topic.id === id));

  const festive = data.TREE.filter((question) => question.festive);
  assert.equal(festive.length, data.TREE.length - everyday.TREE.length);
  const added = (name) => data[name].filter((line) => !everyday[name].includes(line));
  const addedTo = (id, name) => { const [here, usual] = [data, everyday].map(({ TOPICS }) => TOPICS.find((topic) => topic.id === id)[name]); return here.filter((line) => !usual.includes(line)); };
  const festiveLines = [...festive.map(({ ask }) => ask), ...added('ASIDES'), ...addedTo('goodbye', 'replies'), ...addedTo('future', 'fortunes')];
  const heard = { 'my future please': { subject: 'future' }, bye: { subject: '~bye' } };
  const hears = (loss) => {
    let count = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      const visit = createVisit(heard, { random: seededRandom(seed), changes: data, plainData });
      visit.begin();
      if (loss) visit.say(loss);
      for (const message of ['hm', 'hm', 'my future please', 'hm', 'hm', 'my future please', 'hm', 'hm', 'bye']) {
        const said = textOf(visit.say(message));
        if (festiveLines.some((line) => said.includes(line))) count += 1;
      }
    }
    return count;
  };
  assert.ok(hears() > 40, 'she does say them otherwise');
  for (const loss of ['my grandma died last week', 'i want to kill myself']) assert.equal(hears(loss), 0, loss);
});

test('the sign counts down to midnight, and says something else after it', () => {
  const says = (...date) => { const { label, value } = signAt(new Date(...date)); return `${label}: ${value}`; };
  assert.equal(says(2026, 11, 26, 21, 0, 0), 'Until 2027: 5d 3h');
  assert.equal(says(2026, 11, 30, 23, 59, 59), 'Until 2027: 1d 1h');
  assert.equal(says(2026, 11, 31, 0, 0, 0), 'Until 2027: 24:00:00');
  assert.equal(says(2026, 11, 31, 23, 59, 59, 1), 'Until 2027: 00:00:01');
  assert.equal(says(2027, 0, 1, 0, 0, 0), 'Happy new year: It is 2027');
  // It asks to be looked at again exactly when it changes.
  for (const date of [[2026, 11, 26, 21, 30], [2026, 11, 30, 23, 59, 30], [2026, 11, 31, 12, 0, 0, 250], [2026, 11, 31, 23, 59, 59, 900]]) {
    const now = new Date(...date);
    const { value, changesIn } = signAt(now);
    assert.equal(signAt(new Date(+now + changesIn - 1)).value, value, String(now));
    assert.notEqual(signAt(new Date(+now + changesIn)).value, value, String(now));
  }
});

// The scores Needle gives these. No name is left of the first by the time she answers (see blanks.js).
const GREETINGS = {
  'merry christmas': { answer: { tells: 0.31, '~away': 0.24 }, subject: { christmas: 0.85, greeting: 0.2 } },
  'happy new year': { answer: { mood: 0.27, '~away': 0.1 }, subject: { newyear: 0.67, greeting: 0.2 } },
  'im merry': { answer: { tells: 0.6 }, subject: { food: 0.19 }, fill: 'Merry' },
};
const EVERYDAY_GREETINGS = Object.fromEntries(Object.entries(GREETINGS).map(([message, heard]) =>
  [message, heard.answer.mood || heard.answer['~away'] ? { ...heard, subject: { greeting: 0.52, sad: 0.08 } } : heard]));

for (const [when, now, heard, topicOf] of [
  ['in season', new Date(2026, 11, 31), GREETINGS, { 'merry christmas': 'christmas', 'happy new year': 'newyear' }],
  ['out of season', new Date(2026, 6, 1), EVERYDAY_GREETINGS, { 'merry christmas': 'greeting', 'happy new year': 'greeting' }],
]) {
  for (const [greeting, topic] of Object.entries(topicOf)) {
    test(`"${greeting}" for a name is greeted, and she still learns who it is (${when})`, () => {
      const { data, plainData } = seasonAt(now).talk(now);
      const visit = createVisit(heard, { random: seededRandom(3), changes: data, plainData });
      visit.begin();
      const said = textOf(visit.say(greeting));
      assert.ok(data.TOPICS.find(({ id }) => id === topic).replies.some((reply) => said.includes(reply)), said);
      assert.ok(said.endsWith(data.TREE.find(({ id }) => id === 'name').again), said);
      assert.match(textOf(visit.say('im merry')), /Merry/);
    });
  }
}

test('asking what the year will bring prints a card about the year', () => {
  const now = new Date(2026, 11, 31);
  const { data, plainData } = seasonAt(now).talk(now);
  const visit = createVisit({ 'hows my year looking': { subject: { '~fortune:newyear': 0.45, newyear: 0.42 } } }, { random: seededRandom(3), changes: data, plainData });
  visit.begin();
  const { card } = visit.say('hows my year looking').messages.find((message) => message.card);
  assert.equal(card.title, data.TOPICS.find(({ id }) => id === 'newyear').title);
});
