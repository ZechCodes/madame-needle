// Scores Needle's decisions with the real model. `npm run eval -- [tuning|heldout] [--misses] [--only goodbyes]`
// With `--season new-year` it scores what she uses in that season, on the same messages, and
// `heldout/new-year` has the messages about the season itself.
//
// `tuning` holds the messages the cutoffs, examples and tool wording were tried on. `heldout` was
// written by somebody who had not seen them, and is only for measuring.
import { existsSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fillBlank } from '../site/js/blanks.js';
import { isCrisis } from '../site/js/crisis.js';
import { hardSubject } from '../site/js/hard-subjects.js';
import { Matcher, normalise } from '../site/js/matcher.js';
import { isHalfGoodbye, readAnswer, readMention, readSubject } from '../site/js/reader.js';
import { createNodeEngine } from './node-engine.mjs';
import { MATCHERS, embedMessages, findExamples, lessons } from './train.mjs';

/** Runs the blanks in a few threads, since each takes a second or two. */
async function fillAll(cases, blanks) {
  const threads = Math.min(8, Math.max(1, availableParallelism() >> 1), cases.length);
  const parts = await Promise.all(Array.from({ length: threads }, (_, offset) => new Promise((resolve, reject) => {
    const share = cases.filter((_, index) => index % threads === offset);
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { fill: share, blanks } });
    worker.once('message', resolve);
    worker.once('error', reject);
  })));
  return parts.flat();
}

async function main() {
  const args = process.argv.slice(2);
  // One file of a set, so that the others stay unseen.
  const only = args.includes('--only') ? args.splice(args.indexOf('--only'), 2)[1] : null;
  const season = args.includes('--season') ? args.splice(args.indexOf('--season'), 2)[1] : 'none';
  const chosen = MATCHERS.find(({ id }) => id === season);
  if (!chosen) throw new Error(`There is no season called ${season}.`);
  const { CALLBACKS, TREE, BLANKS } = chosen.data;
  const set = args.find((arg) => !arg.startsWith('-'));
  // No default: the held-out set is only fair while nobody has tuned on it.
  if (!/^(?:tuning|heldout)(?:\/[\w-]+)?$/.test(set)) throw new Error('Say which set to score: tuning or heldout.');
  const showMisses = args.includes('--misses');
  const isExample = findExamples(lessons(chosen.data));
  const seen = {};
  const byCode = { crisis: 0, 'loss or abuse': 0, 'no words': 0 };
  let total = 0;
  const read = (name) => {
    if (only && name !== only) return [];
    const path = fileURLToPath(new URL(`../tests/${set}/${name}.json`, import.meta.url));
    const all = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
    // Word for word one of her examples: that would be too easy.
    const fresh = all.filter(({ text, node }) => name === 'blanks' || !isExample(text, node, name === 'goodbyes'));
    if (fresh.length < all.length) seen[name] = all.length - fresh.length;
    return fresh.filter(({ text }) => {
      total += 1;
      const why = isCrisis(normalise(text)) ? 'crisis' : hardSubject(text) ? 'loss or abuse' : normalise(text) ? null : 'no words';
      if (why) byCode[why] += 1;
      return !why;
    });
  };
  const matcher = new Matcher(JSON.parse(readFileSync(chosen.path, 'utf8')));
  const nodes = new Map([...TREE, ...CALLBACKS].map((node) => [node.id, node]));
  const files = { replies: read('replies'), subjects: read('subjects'), messages: read('messages'), mentions: read('mentions'), goodbyes: read('goodbyes') };
  if (Object.keys(seen).length > 0) console.log(`Left out, as they are among her examples: ${Object.entries(seen).map(([name, count]) => `${count} ${name}`).join(', ')}.`);
  console.log(`Needle decides ${total - Object.values(byCode).reduce((sum, count) => sum + count, 0)} of ${total} messages. Code decides ${Object.entries(byCode).map(([why, count]) => `${count} (${why})`).join(', ')}.`);
  const words = (text) => normalise(text) || '?';
  const embeddings = await embedMessages([...new Set(Object.values(files).flat().map(({ text }) => words(text)))]);
  const score = (text, node = null) => matcher.score(embeddings.get(words(text)), node);

  // Half a goodbye is a doubt she says aloud, not a decision.
  const isDecided = (said) => said.certainty !== 'none' && !isHalfGoodbye(said);

  const report = (title, results) => {
    const count = (kind) => results.filter(({ outcome }) => outcome === kind).length;
    if (results.length === 0) return;
    const kinds = ['right', 'wrong', 'unsure'].map((kind) => `${count(kind)} ${kind}`).join(', ');
    console.log(`${title.padEnd(34)} ${results.length} messages: ${kinds}. ${Math.round((100 * count('right')) / results.length)}% right.`);
    if (showMisses) for (const { outcome, text, got, want } of results) if (outcome !== 'right') console.log(`    ${outcome.padEnd(6)} ${text}  =>  ${got}, wanted ${want.join(' or ')}`);
  };

  const branches = files.replies.filter(({ node }) => nodes.has(node)).map(({ node: id, text, want, value }) => {
    const node = nodes.get(id);
    const scores = score(text, id);
    const answer = readAnswer(scores.answer, readSubject(scores.subjects, node.topic ?? null, scores.leaving), node);
    const got = answer.branch ?? answer.move;
    const isRight = want.includes(got) || (want.includes('away') && ['fortune', 'bad_news'].includes(got));
    return { id, text, value, want, got, outcome: isDecided(answer) ? (isRight ? 'right' : 'wrong') : 'unsure', fills: answer.branch && node.branches.find((branch) => branch.id === answer.branch).fills };
  });
  report('Branch at a question', branches);

  // The moves have topics of their own.
  const MEANS = { bye: ['goodbye'], fortune: ['future', 'decision'], bad_news: ['sad'], trivia: ['confused'], scrap: ['confused'] };
  const topical = files.subjects.map(({ text, topics }) => {
    const { subjects, leaving } = score(text);
    const subject = readSubject(subjects, null, leaving);
    const got = isDecided(subject) ? subject.topic ?? subject.move : 'unsure';
    const isRight = topics.includes(got) || (MEANS[got] ?? []).some((topic) => topics.includes(topic));
    const isRightlyLost = got === 'unsure' && topics.includes('confused');
    return { text, want: topics, got, outcome: isRight || isRightlyLost ? 'right' : got === 'unsure' ? 'unsure' : 'wrong' };
  });
  report('Subject of a free message', topical);

  report('Move or statement', files.messages.map(({ text, act }) => {
    const { subjects, leaving } = score(text);
    const subject = readSubject(subjects, null, leaving);
    const got = isDecided(subject) ? subject.move ?? 'statement' : 'unsure';
    const accepted = act.flatMap((name) => ({ statement: ['statement', 'trivia'], ask: ['statement', 'trivia', 'you', 'more'], more: ['more', 'why'] }[name] ?? [name]));
    return { text, want: act, got, outcome: got === 'unsure' ? 'unsure' : accepted.includes(got) ? 'right' : 'wrong' };
  }));

  // Seeing off somebody who is staying is worse than missing that they are going, so these are counted apart.
  const farewells = files.goodbyes.map(({ node: id, text, leaving }) => {
    const node = nodes.get(id);
    const scores = score(text, id);
    const subject = readSubject(scores.subjects, node?.topic ?? null, scores.leaving);
    const answer = node ? readAnswer(scores.answer, subject, node) : null;
    const isFree = !answer || (answer.certainty !== 'none' && answer.move === 'away');
    const said = isFree ? subject : answer;
    const isBye = isDecided(said) && said.move === 'bye';
    return { text: `[${id ?? 'free'}] ${text}`, leaving, want: [leaving ? 'bye' : 'no goodbye'], got: isBye ? 'bye' : 'no goodbye', outcome: isBye === leaving ? 'right' : 'wrong' };
  });
  report('Leaving: heard, or missed', farewells.filter(({ leaving }) => leaving));
  report('Staying: let be, or seen off', farewells.filter(({ leaving }) => !leaving));

  // What a message mentions, and then the blank itself.
  const FACT_NAMES = { name: ['name'], job: ['job'], place: ['place'], event: ['event'], thing: ['thing'], pet: ['pet_name', 'pet_kind'], person: ['person_name', 'person_relation'] };
  const wantedFacts = (facts) => Object.entries(FACT_NAMES).filter(([, names]) => names.some((name) => facts[name])).map(([id]) => id);
  const mentions = [...files.mentions, ...files.messages.map(({ text, facts }) => ({ text, facts, want: wantedFacts(facts) }))].map(({ text, want, facts }) => {
    const heard = readMention(score(text).mentions) ?? 'none';
    const got = heard === 'theirName' ? (want.includes('pet') ? 'pet' : 'person') : heard;
    const wanted = want.length > 0 ? want : ['none'];
    return { text, facts, want: wanted, got, outcome: wanted.includes(got) ? 'right' : got === 'none' ? 'unsure' : 'wrong' };
  });
  report('Which fact it mentions', mentions);

  const cases = [
    ...read('blanks'),
    ...branches.filter(({ value, fills, outcome }) => value && fills && outcome === 'right').map(({ text, value, fills }) => ({ blank: fills, text, want: [value] })),
    ...mentions.filter(({ facts, got, outcome }) => facts && outcome === 'right' && got !== 'none').map(({ text, facts, got }) => ({ blank: got, text, want: FACT_NAMES[got].map((name) => facts[name]).filter(Boolean) })),
  ];
  const filled = cases.length > 0 ? await fillAll(cases, BLANKS) : [];
  report('Blank, given the right tool', filled);
  if (filled.length > 0) {
    const times = filled.map(({ ms }) => ms).sort((a, b) => a - b);
    console.log(`${filled.filter(({ tries }) => tries > 1).length} blanks took a second try. Median ${times[times.length >> 1]} ms with every thread busy.`);
  }
}

if (isMainThread) {
  await main();
} else {
  const engine = await createNodeEngine();
  const results = [];
  for (const { blank, text, want } of workerData.fill) {
    const start = performance.now();
    const { value, tries } = await fillBlank(blank, text, async (message, tool) => engine.fill(message, tool), workerData.blanks);
    const ms = Math.round(performance.now() - start);
    const isNone = want.length === 1 && want[0] === '-';
    const agrees = (wanted) => normalise(value).includes(normalise(String(wanted))) || normalise(String(wanted)).includes(normalise(value));
    const isRight = isNone ? value === null : value !== null && want.some(agrees);
    results.push({ text: `[${blank}] ${text}`, want, got: value, tries, ms, outcome: value === null && !isNone ? 'unsure' : isRight ? 'right' : 'wrong' });
  }
  parentPort.postMessage(results);
}
