// Stand-ins that make a visit repeatable without running the model.
import { TOPICS } from '../site/data/oracle.js';

export { seededRandom } from '../scripts/random.mjs';

const KEYWORDS = {
  greeting: /\b(hi|hello|name)\b/, pets: /\b(cat|dog)\b/, work: /\b(boss|job|nurse)\b/, love: /\b(love|crush)\b/,
  money: /\b(rich|rent)\b/, weather: /\brain\b/, future: /\bfuture\b/, travel: /\b(moving|trip)\b/, stress: /\binterview\b/,
  thanks: /\bthanks\b/, goodbye: /\bbye\b/, joke: /\bjoke\b/,
};
export const scoreByKeyword = {
  topics: TOPICS.map(({ id }) => id),
  score: (normalised) => TOPICS.map(({ id }) => (KEYWORDS[id]?.test(normalised) ? 0.8 : 0.05)),
};

/** @param {Record<string, Record<string, number>>} scoresByMessage a score per topic, for each normalised message */
export const matcherFor = (scoresByMessage) => ({
  topics: scoreByKeyword.topics,
  score: (normalised) => scoreByKeyword.topics.map((topic) => scoresByMessage[normalised]?.[topic] ?? 0),
});

/** Everything she said in a turn, cards included. */
export const textOf = ({ messages }) => messages.map(({ text, card }) => text ?? card.text).join(' ');

export const VISIT = [
  'hi, my name is Rosa', 'my cat Biscuit hates me', 'why?', 'really', 'tell me more', 'ok', 'my boss is awful', 'yes', 'lol',
  'will i ever be rich', 'flurb wug', 'why', 'i have an interview tomorrow', 'we are moving to Ohio', 'i love black metal',
  'my crush ignored me', 'maybe', 'hello', 'hello again', 'will it rain', 'im a nurse', 'my cat did it again', '???',
  'my grandma died', 'why', 'she was 84', 'my cat is sad', 'hello', 'my job is dull', 'what does my future hold',
  'i want to kill myself', 'whatever', 'ok', 'hello', 'why', 'my boyfriend hit me', 'my boss again', 'tell me a joke',
  'another joke', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'thanks', 'bye',
];
