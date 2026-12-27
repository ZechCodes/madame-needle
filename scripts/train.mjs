// Fits each matcher.json to the example messages in data/ and in its season (ridge regression on Needle's embeddings).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GOODBYE, MENTIONS, MOVES, SCRAPS, TRIVIA } from '../site/data/moves.js';
import * as everyday from '../site/data/index.js';
import { normalise } from '../site/js/matcher.js';
import { WEIGHTS } from '../site/js/model-files.js';
import { SEASONS, dress } from '../site/js/season.js';
import { seededRandom } from './random.mjs';

export const MATCHER_PATH = fileURLToPath(new URL('../site/data/matcher.json', import.meta.url));
const EMBEDDINGS_PATH = fileURLToPath(new URL('../.cache/embeddings.json', import.meta.url));

// The embeddings vary in far fewer than 3072 directions. This many keep all the accuracy.
const AXES = 256;
// A node has few examples of its own and hundreds of messages about something else, so those must not
// win by sheer number: its own count for more, and there is no constant to tilt the scores.
const NODE_FIT = { regularisation: 3, ownWeight: 5, hasConstant: false };
const SUBJECT_FIT = { regularisation: 0.3, ownWeight: 1, hasConstant: true };
const MENTION_FIT = { regularisation: 1, ownWeight: 1, hasConstant: true };
// Goodbyes and what only sounds like one count for more than the thousands of messages nothing like it.
const GOODBYE_FIT = { regularisation: 0.2, ownWeight: 4, hasConstant: true };
// A season adds hundreds more of those, so goodbyes need more weight for her to hear as many as before.
const SEASON_GOODBYE_FIT = { ...GOODBYE_FIT, ownWeight: 6 };
/** One for every day, and one for each season, which knows her everyday questions as well. */
export const MATCHERS = [
  { id: 'none', path: MATCHER_PATH, data: everyday, goodbyeFit: GOODBYE_FIT },
  ...SEASONS.map(({ id, matcher, everything }) => ({ id, path: fileURLToPath(matcher), data: { ...dress(everything).plainData, GOODBYE: everything.GOODBYE }, goodbyeFit: SEASON_GOODBYE_FIT })),
];
// Ways of not answering that every node listens for. Good news is left to the subjects.
const EVERYWHERE = ['unsure', 'refuse', 'why', 'you', 'laugh', 'nod', 'another', 'more', 'fortune', 'bye', 'recall', 'bad_news'];
// Subjects that the moves above already cover.
const COVERED = new Set(['goodbye', 'future']);

const split = (text) => text.split('|').map((example) => normalise(example) || '?');

/**
 * Everything the matcher learns from: for each scorer, a list of [label, message] pairs.
 * A label with a `~` is a move (see moves.js) or a subject away from the question, not a branch.
 * @param {object} [data] what she can say, if that is more than she says every day. Its GOODBYE has
 *   more examples of leaving and staying, like the one in moves.js
 */
export function lessons({ TOPICS, TREE, CALLBACKS, GOODBYE: more } = everyday) {
  const moves = Object.fromEntries(Object.entries(MOVES).map(([move, text]) => [move, split(text)]));
  // "Merry christmas" is a greeting, unless the season has more to say to it.
  const owner = new Map(TOPICS.flatMap(({ id, examples }) => examples.map((text) => [text, id])));
  const topics = Object.fromEntries(TOPICS.map(({ id, examples }) => [id, examples.filter((text) => owner.get(text) === id).map((text) => normalise(text) || '?')]));
  const asks = TOPICS.flatMap(({ id, asks = '' }) => split(asks).filter(() => asks).map((message) => [id, message]));
  const label = (name, messages) => messages.map((message) => [name, message]);
  const nodes = Object.fromEntries([...TREE, ...CALLBACKS].map(({ id, topic, near = [], branches }) => {
    const own = branches.flatMap((branch) => label(branch.id, branch.hears.startsWith('+') ? [] : split(branch.hears)));
    const taken = new Set(own.map(([, message]) => message));
    const isBranch = (move) => branches.some((branch) => branch.id === move);
    const others = [
      ...['yes', 'no'].flatMap((move) => label(isBranch(move) ? move : `~${move}`, moves[move])),
      ...EVERYWHERE.flatMap((move) => label(`~${move}`, moves[move])),
      ...label('~fortune', asks.map(([, message]) => message)),
      ...Object.entries(topics).filter(([other]) => other !== topic && !near.includes(other) && !COVERED.has(other))
        .flatMap(([, messages]) => label('~away', messages)),
    ];
    return [id, [...own, ...others.filter(([name, message]) => !name.startsWith('~') || !taken.has(message))]];
  }));
  const subjects = [
    ...Object.entries(topics).flatMap(([id, messages]) => label(id, messages)),
    ...Object.entries(moves).flatMap(([move, messages]) => label(`~${move}`, messages)),
    ...asks.map(([id, message]) => [`~fortune:${id}`, message]),
    ...label('~trivia', split(TRIVIA)),
    ...label('~scrap', split(SCRAPS)),
  ];
  const mentions = Object.entries(MENTIONS).flatMap(([fact, text]) => label(fact, split(text)));
  return { nodes, subjects, mentions, goodbyes: farewells({ nodes, subjects, mentions }, more) };
}

/** Leaving, against everything else she has been taught, since nobody who says any of that is leaving. */
function farewells({ nodes, subjects, mentions }, more = { leaving: '', staying: '' }) {
  const examples = (name) => [GOODBYE[name], more[name]].filter(Boolean).flatMap(split);
  const isBye = ([label]) => label === '~bye' || label === 'goodbye';
  const leaving = new Set([...examples('leaving'), ...subjects.filter(isBye).map(([, message]) => message)]);
  const answers = Object.values(nodes).flat().filter(([label]) => !label.startsWith('~'));
  const lookalikes = new Set(examples('staying'));
  const rest = new Set([...answers, ...subjects, ...mentions].map(([, message]) => message).filter((message) => !leaving.has(message) && !lookalikes.has(message)));
  const label = (name, messages) => [...messages].map((message) => [name, message]);
  return [...label('leaving', leaving), ...label('lookalike', lookalikes), ...label('~staying', rest)];
}

/** Identifies the examples and weights a matcher was trained on, so tests can spot a stale one. */
export function fingerprint(all = lessons()) {
  return createHash('sha256').update(JSON.stringify([WEIGHTS.sha256, all])).digest('hex');
}

/** @returns {(text: string, node?: string, isBye?: boolean) => boolean} whether she has seen a message word for word, which makes it no test */
export function findExamples({ nodes, subjects, mentions, goodbyes } = lessons()) {
  const taught = (pairs) => new Set(pairs.map(([, message]) => message));
  const free = taught([...subjects, ...mentions]);
  const atNode = Object.fromEntries(Object.entries(nodes).map(([id, pairs]) => [id, taught(pairs)]));
  const taughtBye = taught(goodbyes);
  return (text, node, isBye = false) => (isBye ? taughtBye : node ? atNode[node] : free).has(normalise(text) || '?');
}

export const messagesIn = ({ nodes, subjects, mentions, goodbyes }) =>
  [...new Set([...Object.values(nodes).flat(), ...subjects, ...mentions, ...goodbyes].map(([, message]) => message))];

/** @param {Map<string, Float32Array>} embeddings one for each message in the lessons */
export function train(all, embeddings, goodbyeFit = GOODBYE_FIT) {
  const messages = messagesIn(all);
  const size = embeddings.get(messages[0]).length;
  const mean = new Float32Array(size);
  for (const message of messages) embeddings.get(message).forEach((value, i) => { mean[i] += value / messages.length; });
  const centred = messages.map((message) => toUnit(Float64Array.from(embeddings.get(message), (value, i) => value - mean[i])));
  const axes = principalAxes(centred, Math.min(AXES, messages.length - 1));
  const points = new Map(messages.map((message, index) =>
    [message, Float64Array.of(...toUnit(Float64Array.from(axes, (axis) => dot(axis, centred[index]))), 1)]));
  const fitted = (pairs, options) => fit(pairs.map(([label, message]) => ({ label, point: points.get(message) })), options);
  return {
    fingerprint: fingerprint(all),
    mean: Buffer.from(mean.buffer).toString('base64'),
    axes: axes.map(encodeRow),
    subjects: fitted(all.subjects, SUBJECT_FIT),
    mentions: fitted(all.mentions, MENTION_FIT),
    goodbyes: fitted(all.goodbyes, goodbyeFit),
    nodes: Object.fromEntries(Object.entries(all.nodes).map(([id, pairs]) => [id, fitted(pairs, NODE_FIT)])),
  };
}

function fit(examples, { regularisation, ownWeight, hasConstant }) {
  const labels = [...new Set(examples.map(({ label }) => label))];
  const size = examples[0].point.length;
  const matrix = Array.from({ length: size }, () => new Float64Array(size));
  const targets = Array.from({ length: size }, () => new Float64Array(labels.length));
  for (const { label, point } of examples) {
    const weight = label.startsWith('~') ? 1 : ownWeight;
    const column = labels.indexOf(label);
    for (let i = 0; i < size; i += 1) {
      const value = weight * point[i];
      targets[i][column] += value;
      for (let j = 0; j <= i; j += 1) matrix[i][j] += value * point[j];
    }
  }
  // The last input is a constant, which should not be held back.
  for (let i = 0; i < size; i += 1) matrix[i][i] += i < size - 1 ? regularisation : hasConstant ? 1e-3 : 1e9;
  const solution = solve(matrix, targets);
  return { labels, rows: labels.map((_, column) => encodeRow(Float64Array.from(solution, (row) => row[column]))) };
}

/** The directions in which the vectors vary most, by subspace iteration. */
function principalAxes(vectors, count) {
  const random = seededRandom(3);
  const size = vectors[0].length;
  let axes = Array.from({ length: Math.min(count + 32, vectors.length) }, () => Float64Array.from({ length: size }, () => random() - 0.5));
  for (let round = 0; round < 3; round += 1) {
    const next = axes.map(() => new Float64Array(size));
    for (const vector of vectors) {
      axes.forEach((axis, index) => {
        const amount = dot(axis, vector);
        const sum = next[index];
        for (let i = 0; i < size; i += 1) sum[i] += amount * vector[i];
      });
    }
    // Strongest first, so that the extra ones at the end can be dropped.
    axes = orthonormal(next.sort((a, b) => dot(b, b) - dot(a, a)));
  }
  return axes.slice(0, count);
}

function orthonormal(vectors) {
  const done = [];
  for (const vector of vectors) {
    for (const axis of done) {
      const amount = dot(axis, vector);
      for (let i = 0; i < vector.length; i += 1) vector[i] -= amount * axis[i];
    }
    done.push(toUnit(vector));
  }
  return done;
}

function toUnit(vector) {
  const length = Math.sqrt(dot(vector, vector)) || 1;
  return vector.map((value) => value / length);
}

function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i];
  return sum;
}

function encodeRow(row) {
  const scale = row.reduce((largest, value) => Math.max(largest, Math.abs(value)), 0) / 127;
  return { scale, values: Buffer.from(Int8Array.from(row, (value) => Math.round(value / scale)).buffer).toString('base64') };
}

/** Solves a symmetric positive definite system by Cholesky factorisation. */
export function solve(matrix, targets) {
  const size = matrix.length;
  const lower = matrix.map(() => new Float64Array(size));
  for (let i = 0; i < size; i += 1) {
    for (let j = 0; j <= i; j += 1) {
      let sum = matrix[i][j];
      for (let k = 0; k < j; k += 1) sum -= lower[i][k] * lower[j][k];
      lower[i][j] = i === j ? Math.sqrt(sum) : sum / lower[j][j];
    }
  }
  const result = targets.map((row) => Float64Array.from(row));
  for (let column = 0; column < targets[0].length; column += 1) {
    for (let i = 0; i < size; i += 1) {
      for (let k = 0; k < i; k += 1) result[i][column] -= lower[i][k] * result[k][column];
      result[i][column] /= lower[i][i];
    }
    for (let i = size - 1; i >= 0; i -= 1) {
      for (let k = i + 1; k < size; k += 1) result[i][column] -= lower[k][i] * result[k][column];
      result[i][column] /= lower[i][i];
    }
  }
  return result;
}

/** Embeds the messages, keeping the results so that a changed example costs only itself. */
export async function embedMessages(messages) {
  const { embedAll } = await import('./node-engine.mjs');
  const kept = existsSync(EMBEDDINGS_PATH) ? JSON.parse(readFileSync(EMBEDDINGS_PATH, 'utf8')) : {};
  const known = kept.weights === WEIGHTS.sha256 ? kept.vectors : {};
  const missing = messages.filter((message) => !known[message]);
  if (missing.length > 0) {
    (await embedAll(missing)).forEach((vector, index) => { known[missing[index]] = Buffer.from(vector.buffer).toString('base64'); });
    writeFileSync(EMBEDDINGS_PATH, JSON.stringify({ weights: WEIGHTS.sha256, vectors: known }));
  }
  return new Map(messages.map((message) => [message, new Float32Array(Uint8Array.from(Buffer.from(known[message], 'base64')).buffer)]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const { id, path, data, goodbyeFit } of MATCHERS) {
    const all = lessons(data);
    const messages = messagesIn(all);
    writeFileSync(path, `${JSON.stringify(train(all, await embedMessages(messages), goodbyeFit))}\n`);
    console.log(`${id}: trained on ${messages.length} example messages for ${Object.keys(all.nodes).length} questions.`);
  }
}
