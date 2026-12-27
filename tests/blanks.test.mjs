import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLANKS } from '../site/data/blanks.js';
import { check, fillBlank } from '../site/js/blanks.js';
import { SEASONS, seasonAt } from '../site/js/season.js';

/** What becomes of a value Needle gave for a message. */
const checked = (id, message, value, kind) => check(id, { [BLANKS[id].tool[2]]: value, ...(kind && { kind }) }, message);

const KEPT = [
  ['name', 'its dave', 'dave', 'Dave'],
  ['name', 'its kit', 'its kit', 'Kit'],
  ['name', 'im owen', 'im owen', 'Owen'],
  ['name', 'call me tj lol', 'tj lol', 'Tj'],
  ['name', 'MY NAME IS BOB', 'BOB', 'Bob'],
  ['name', 'My name’s Zoë!', 'Zoë', 'Zoë'],
  ['pet', 'i have a dog named rex', 'rex', 'Rex', 'dog'],
  ['pet', 'MY CAT HATES ME', 'CAT', 'your cat', 'CAT'],
  ['person', 'my boss is awful', 'boss', 'your boss', undefined, 'my boss'],
  ['person', 'Karen from work', 'Karen', 'Karen'],
  ['event', 'i have a job interview tomorrow', 'job interview', 'your job interview'],
  ['job', 'im a nurse', 'nurse', 'a nurse'],
  ['job', 'im writing a compiler', 'a compiler', 'compiler'],
  ['job', "I'm an engineer", 'engineer', 'an engineer'],
  ['place', 'We are moving to New Zealand soon', 'New Zealand', 'New Zealand'],
  ['thing', 'i love my old bike', 'my old bike', 'your old bike'],
  ['name', 'im Merry', 'im Merry', 'Merry'],
  ['name', 'merry christmas, im merry', 'merry', 'Merry'],
  ['name', 'holly', 'holly', 'Holly'],
  ['name', 'im april', 'april', 'April'],
  ['person', 'June from work', 'June', 'June'],
  ['event', 'its my birthday on saturday', 'birthday', 'your birthday'],
];
for (const [id, message, value, expected, kind] of KEPT) {
  test(`keeps ${id} "${value}" as "${expected}"`, () => assert.equal(checked(id, message, value, kind), expected));
}

const REFUSED = [
  ['a value the visitor did not type', 'name', 'i am new here', 'Sam'],
  ['part of a word', 'thing', 'i love carpets', 'car'],
  ['the animal instead of its name', 'petName', 'the cat hates me', 'cat'],
  ['a greeting for a name', 'name', 'hi', 'hi'],
  ['a season\'s greeting for a name', 'name', 'Merry Christmas!', 'Merry'],
  ['a season\'s greeting for a name', 'name', 'happy new year', 'happy new year'],
  ['a season\'s greeting for a name', 'name', 'merry xmas darling', 'merry xmas'],
  ['a season\'s greeting for a name', 'name', 'happy hanukkah', 'hanukkah'],
  ['a greeting for an event', 'event', 'season\'s greetings', 'season\'s greetings'],
  ['a month for a place', 'place', 'getting laid off in march', 'march'],
  ['a month for something they love', 'thing', 'i love it in march', 'march'],
  ['bad news for an event', 'event', 'getting laid off in march', 'getting laid off'],
  ['a month for an event', 'event', 'its in late april', 'late april'],
  ['a month nobody is named after', 'name', 'gave up by feb', 'feb'],
  ['a mood for a name', 'name', 'im sad', 'im sad'],
  ['a clause', 'thing', 'i love it when it rains', 'when it rains'],
  ['something to do for an event', 'event', 'i have to give a speech', 'give a speech'],
  ['the day for the event', 'event', 'im going on a date on friday', 'friday'],
  ['markup', 'thing', 'i love <img src=x onerror=alert(1)>', 'img'],
  ['a slot', 'name', '{name}', 'name'],
  ['nothing worth repeating', 'thing', 'i like stuff', 'stuff'],
  ['something not to be cheerful about', 'thing', 'i like cocaine', 'cocaine'],
  ['a missing value', 'name', 'i am new here', undefined],
  ['a value that is not text', 'name', 'call me 7', 7],
];
for (const [what, id, message, value] of REFUSED) test(`refuses ${what}: "${message}"`, () => assert.equal(checked(id, message, value), null));

test('a pet that only repeats its animal is "your cat"', () => assert.equal(checked('pet', 'my cat is odd', 'cat', 'cat'), 'your cat'));

test('asks with one narrow tool, and once more with another when the first answer will not do', async () => {
  const asked = [];
  const answers = [null, { [BLANKS.name.retry[2]]: 'Leo' }];
  const result = await fillBlank('name', 'leo', async (message, tool) => {
    asked.push([message, tool.name]);
    return answers[asked.length - 1];
  });
  assert.deepEqual(result, { value: 'Leo', tries: 2 });
  assert.deepEqual(asked, [['leo', BLANKS.name.tool[0]], ['leo', BLANKS.name.retry[0]]]);
});

test('gives up after that', async () => {
  for (const answer of [null, {}, { name: 'Sam' }]) assert.equal((await fillBlank('name', 'who knows', async () => answer)).value, null);
});

test('the blanks of every season can be filled too', async () => {
  for (const season of SEASONS) {
    for (const [id, { tool: [, , argument] }] of Object.entries(season.everything.BLANKS)) {
      const { BLANKS } = seasonAt(new Date(), `?season=${season.id}`).talk(new Date()).data;
      const { value } = await fillBlank(id, 'a garden gnome', async () => ({ [argument]: 'garden gnome' }), BLANKS);
      assert.equal(value, 'garden gnome', id);
    }
  }
});
