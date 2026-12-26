// Stand-ins that make a visit repeatable without running the model.
import { TOPICS } from '../site/data/oracle.js';

/** mulberry32: small, repeatable random numbers. */
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const KEYWORDS = {
  greeting: /\b(hi|hello|name)\b/, pets: /\b(cat|dog)\b/, work: /\b(boss|job|nurse)\b/, love: /\b(love|crush)\b/,
  money: /\b(rich|rent)\b/, weather: /\brain\b/, future: /\bfuture\b/, travel: /\b(moving|trip)\b/, stress: /\binterview\b/,
  thanks: /\bthanks\b/, goodbye: /\bbye\b/, joke: /\bjoke\b/,
};
export const scoreByKeyword = {
  topics: TOPICS.map(({ id }) => id),
  score: (normalised) => TOPICS.map(({ id }) => (KEYWORDS[id]?.test(normalised) ? 0.8 : 0.05)),
};

export const VISIT = [
  'hi, my name is Rosa', 'my cat Biscuit hates me', 'why?', 'really', 'tell me more', 'ok', 'my boss is awful', 'yes', 'lol',
  'will i ever be rich', 'flurb wug', 'why', 'i have an interview tomorrow', 'we are moving to Ohio', 'i love black metal',
  'my crush ignored me', 'maybe', 'hello', 'hello again', 'will it rain', 'im a nurse', 'my cat did it again', '???',
  'my grandma died', 'why', 'she was 84', 'my cat is sad', 'hello', 'my job is dull', 'what does my future hold',
  'i want to kill myself', 'whatever', 'ok', 'hello', 'why', 'my boyfriend hit me', 'my boss again', 'tell me a joke',
  'another joke', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'my cat', 'thanks', 'bye',
];
