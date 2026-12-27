// Stand-ins that make a visit repeatable without running the model.
import * as data from '../site/data/index.js';
import { Conversation } from '../site/js/conversation.js';
import { normalise } from '../site/js/matcher.js';

export { seededRandom } from '../scripts/random.mjs';

const TOPICS = data.TOPICS.map(({ id }) => id);
const MOVES = ['yes', 'no', 'unsure', 'refuse', 'why', 'you', 'laugh', 'nod', 'another', 'more', 'fortune', 'bye', 'recall', 'good_news', 'bad_news', 'trivia', 'scrap'].map((move) => `~${move}`);
/** Heard in any message, but as a reply to a question they are something else to talk about. */
const NOT_ANSWERS = ['~good_news', '~trivia', '~scrap'];
const FACTS = ['name', 'theirName', 'pet', 'person', 'job', 'event', 'place', 'thing', 'none'];
const NODES = new Map([...data.TREE, ...data.CALLBACKS].map((node) => [node.id, node]));

/** A full set of scores with all of them at zero, but for one label or a few. */
const scored = (labels, high) => ({ ...Object.fromEntries(labels.map((label) => [label, 0])), ...(typeof high === 'string' ? { [high]: 0.9 } : high) });

/**
 * A matcher that answers with what it is told to. The "embedding" it takes is the message itself.
 * @param {Record<string, {answer?: string | object, subject?: string | object, mention?: string | object, leaving?: number}>} heard
 *   for each normalised message, the label Needle is sure of in each scorer, or a score per label.
 *   `leaving` is how sure she is that they are going: very, if the subject is a goodbye.
 *   A message can also have an answer for one node only, as `at: {name: 'tells'}`.
 */
export const needleHears = (heard, nodes = NODES) => ({
  score(message, nodeId) {
    const { answer, at, subject, mention, leaving = subject === '~bye' ? 0.9 : 0 } = heard[message] ?? {};
    const labels = nodeId ? [...nodes.get(nodeId).branches.map(({ id }) => id), ...MOVES.filter((move) => !NOT_ANSWERS.includes(move)), '~away'] : [];
    const given = at?.[nodeId] ?? answer;
    // An answer that this question does not have is no answer to it.
    const heardHere = typeof given === 'string' ? (labels.includes(given) ? given : '~away')
      : given && Object.fromEntries(Object.entries(given).filter(([label]) => labels.includes(label)));
    return {
      answer: nodeId ? scored(labels, heardHere) : null,
      subjects: scored([...TOPICS, ...MOVES], subject),
      mentions: scored(FACTS, mention),
      leaving,
    };
  },
});

/** A visit in which Needle hears what the test says, and fills the blanks with what it says. */
export function createVisit(heard = {}, { random = Math.random, changes = {}, plainData } = {}) {
  const all = { ...data, ...changes };
  const nodes = new Map([...all.TREE, ...all.CALLBACKS].map((node) => [node.id, node]));
  const visit = new Conversation({ matcher: needleHears(heard, nodes), data: all, plainData, random });
  return {
    begin: () => visit.begin(),
    screen: (message) => visit.screen(message),
    read: (message) => visit.read(message, normalise(message)),
    /** What she says to a message, by the same steps as the page. */
    say(message) {
      const serious = visit.screen(message);
      if (serious) return serious;
      const reading = visit.read(message, normalise(message));
      return visit.answer(reading, reading.wants ? heard[normalise(message)]?.fill ?? null : null);
    },
  };
}

/** Everything she said in a turn, cards included. */
export const textOf = ({ messages }) => messages.map(({ text, card }) => text ?? card.text).join(' ');
