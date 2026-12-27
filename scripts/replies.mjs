// Has her answer one question at a time, or play whole chats, so that people can judge the replies.
// `npm run replies -- messages.json out.json [path of another checkout]`
//
// The messages: {answers: [{node, text}], free: [{text}], chats: [[line, ...]]}. Each answer is given
// to its question in a visit of its own. What is kept is her reaction alone, without what she would
// ask next, and how Needle read the message. With another checkout, the lines and the code are that
// version's, so the same messages can be tried before and after a change.
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createNodeEngine, embedAll } from './node-engine.mjs';
import { seededRandom } from './random.mjs';

/** What her questions about something she was told are asked about here. */
const TOLD = { name: 'Rosa', pet: 'Biscuit', person: 'your sister', event: 'your interview', place: 'Lisbon', job: 'a nurse', thing: 'chess' };
const HERE = fileURLToPath(new URL('../', import.meta.url));

async function load(root) {
  const from = (path) => import(pathToFileURL(resolve(root, path)));
  const [data, { fillBlank }, { Conversation }, { Matcher, normalise }] = await Promise.all(['site/data/index.js', 'site/js/blanks.js', 'site/js/conversation.js', 'site/js/matcher.js'].map(from));
  const { MATCHER_PATH } = await from('scripts/train.mjs');
  return { data, fillBlank, Conversation, normalise, matcher: new Matcher(JSON.parse(readFileSync(MATCHER_PATH, 'utf8'))) };
}

/** A visit that opens with one of her questions, and in which she has no others. */
function visitAt(id, { data, Conversation, matcher }, random) {
  const node = [...data.TREE, ...data.CALLBACKS].find((each) => each.id === id);
  // Only what the question itself mentions: she has been told nothing else.
  const told = JSON.parse(JSON.stringify(node).replace(/\{(\w+)\}/g, (slot, name) => (node.ask.includes(slot) ? TOLD[name] ?? slot : slot)));
  const { unless, early, after, about, ...asked } = told;
  const visit = new Conversation({
    matcher: { score: (embedding, at) => matcher.score(embedding, at ? id : null) },
    data: { ...data, TREE: node ? [{ ...asked, id: 'name' }] : [], CALLBACKS: [], ASIDES: [''] },
    random,
  });
  visit.begin();
  return { visit, ask: asked.ask };
}

async function play(visit, message, embedding, { fillBlank }, engine) {
  const serious = visit.screen(message);
  if (serious) return { turn: serious, reading: null };
  const reading = visit.read(message, embedding);
  const { value = null } = reading.wants ? await fillBlank(reading.wants, message, async (text, tool) => engine.fill(text, tool)) : {};
  return { turn: visit.answer(reading, value), reading, value };
}

const textOf = ({ messages }) => messages.map(({ text, card }) => text ?? `[prints a card: ${card.text}]`).join(' ');
const pick = (decision) => decision && { got: decision.branch ?? decision.topic ?? `~${decision.move}`, certainty: decision.certainty ?? (decision.isSure ? 'sure' : 'none') };

async function work({ root, jobs }) {
  const version = await load(root);
  const engine = await createNodeEngine();
  const results = [];
  for (const { index, node, text, chat, embeddings } of jobs) {
    const random = seededRandom(index + 1);
    if (chat) {
      const visit = new version.Conversation({ matcher: version.matcher, data: version.data, random });
      const lines = [{ she: textOf(visit.begin()) }];
      for (const [turn, message] of chat.entries()) {
        const said = await play(visit, message, embeddings[turn], version, engine);
        lines.push({ visitor: message, she: textOf(said.turn), answer: pick(said.reading?.answer), subject: pick(said.reading?.subject) });
      }
      results.push({ index, lines });
      continue;
    }
    const { visit, ask } = node ? visitAt(node, version, random) : { visit: new version.Conversation({ matcher: version.matcher, data: { ...version.data, TREE: [], CALLBACKS: [], ASIDES: [''] }, random }) };
    const { turn, reading, value } = await play(visit, text, embeddings[0], version, engine);
    results.push({ index, node, ask, text, reply: textOf(turn), kind: turn.kind, value, answer: pick(reading?.answer), subject: pick(reading?.subject) });
  }
  return results;
}

if (isMainThread) {
  const [input, output, root = HERE] = process.argv.slice(2);
  const { answers = [], free = [], chats = [] } = JSON.parse(readFileSync(input, 'utf8'));
  const { normalise } = await load(root);
  const jobs = [...chats.map((chat) => ({ chat })), ...answers, ...free].map((job, index) => ({ ...job, index }));
  const messages = [...new Set(jobs.flatMap(({ chat, text }) => chat ?? [text]))];
  const embeddings = new Map((await embedAll(messages.map((message) => normalise(message) || '?'))).map((embedding, index) => [messages[index], embedding]));
  for (const job of jobs) job.embeddings = (job.chat ?? [job.text]).map((message) => embeddings.get(message));
  const threads = Math.min(8, Math.max(1, availableParallelism() >> 2));
  const parts = await Promise.all(Array.from({ length: threads }, (_, offset) => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { root, jobs: jobs.filter((job, index) => index % threads === offset) } });
    worker.once('message', done);
    worker.once('error', fail);
  })));
  writeFileSync(output, `${JSON.stringify(parts.flat().sort((a, b) => a.index - b.index), null, 1)}\n`);
} else {
  parentPort.postMessage(await work(workerData));
}
