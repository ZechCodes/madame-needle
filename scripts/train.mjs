// Fits data/matcher.json to the examples in data/oracle.js (kernel ridge regression).
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOPICS } from '../site/data/oracle.js';
import { WEIGHTS } from '../site/js/model-files.js';
import { centre, normalise, scaleToUnit, wordFeatures } from '../site/js/matcher.js';

const REGULARISATION = 0.3;
export const MATCHER_PATH = fileURLToPath(new URL('../site/data/matcher.json', import.meta.url));

/** Identifies the examples and weights a matcher was trained on, so tests can spot a stale one. */
export function fingerprint(topics) {
  const input = JSON.stringify([WEIGHTS.sha256, topics.map(({ id, examples }) => [id, examples])]);
  return createHash('sha256').update(input).digest('hex');
}

export function train(topics, examples, embeddings) {
  const mean = embeddings[0].map((_, i) => embeddings.reduce((sum, vector) => sum + vector[i], 0) / embeddings.length);
  const meanings = embeddings.map((vector) => centre(vector, mean));

  const features = examples.map(({ text }) => wordFeatures(text));
  const counts = new Map();
  for (const set of features) for (const feature of set) counts.set(feature, (counts.get(feature) ?? 0) + 1);
  const vocabulary = [...counts].map(([feature, count]) => [feature, Math.log(examples.length / count)]);
  const words = features.map((set) =>
    scaleToUnit(vocabulary.map(([feature, rarity]) => (set.has(feature) ? rarity : 0))));

  const kernel = examples.map((_, a) => examples.map((_, b) =>
    dot(meanings[a], meanings[b]) + dot(words[a], words[b]) + (a === b ? REGULARISATION : 0)));
  const targets = examples.map(({ topic }) => topics.map(({ id }) => (id === topic ? 1 : 0)));
  const solution = solve(kernel, targets);

  const rows = (vectors) => topics.map((_, topic) => {
    const row = new Float64Array(vectors[0].length);
    vectors.forEach((vector, example) => {
      const weight = solution[example][topic];
      for (let i = 0; i < row.length; i += 1) row[i] += weight * vector[i];
    });
    return encodeRow(row);
  });
  return {
    fingerprint: fingerprint(topics),
    topics: topics.map(({ id }) => id),
    mean: Buffer.from(mean.buffer).toString('base64'),
    meaning: rows(meanings),
    vocabulary: vocabulary.map(([feature, rarity]) => [feature, Number(rarity.toFixed(4))]),
    words: rows(words),
  };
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { embedAll } = await import('./node-engine.mjs');
  const examples = TOPICS.flatMap(({ id, examples: texts }) => texts.map((text) => ({ topic: id, text: normalise(text) })));
  const embeddings = await embedAll(examples.map(({ text }) => text));
  writeFileSync(MATCHER_PATH, `${JSON.stringify(train(TOPICS, examples, embeddings))}\n`);
  console.log(`Trained on ${examples.length} examples across ${TOPICS.length} topics.`);
}
