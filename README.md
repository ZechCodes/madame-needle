# Madame Needle

A chatbot in the shape of a haunted arcade fortune teller, who is also a cactus. She starts the conversation, asks you things, listens to the answers and brings them up again later. Ask about your future and she prints you a card. Now and then the spirits whisper.

She runs entirely in your browser tab on [Cactus Needle 3](https://cactuscompute.com/needle). There is no server and no analytics, and what you type never leaves the tab.

## Run her

You need Node 22 or newer. There is nothing to install or build first.

```sh
npm start            # http://localhost:8080
```

The first visit downloads 35 MB of model weights from Hugging Face. The browser keeps them after that.

## How she thinks

A conversation is a path through a tree. Each place in the tree in `site/data/tree.js` is a question she asks, with the branches an answer can take. A branch has replies somebody might give, what she says back, sometimes a blank to fill, and where it leads.

Needle is a tiny model built to call tools. It cannot chat, so it does two smaller jobs:

1. **It picks the branch.** Needle turns your message into a vector. `site/js/matcher.js` compares that with the example replies for each branch, and with "you changed the subject". It never looks at the words themselves. `site/js/reader.js` decides how clear the best match is, and that decides how specific she may be. See [Cold reading](#cold-reading).
2. **It fills the blanks.** If the branch has a blank, such as a pet's name, Needle is given one small tool for that blank and your message. `site/js/blanks.js` lists the tools. The code only checks the answer: you must have typed it, and it must fit the sentence. If it fails, some blanks get a second try with different wording. After that she uses a line without the blank.

If you change the subject, Needle matches the message to one of her 32 subjects and she follows you there. `site/js/conversation.js` keeps your place in the tree, `memory.js` keeps what you told her, and `prompter.js` picks what she asks next.

Afterwards Needle is asked which fortune-telling tool it would use. Its `reasoning` text is the whisper, word for word. If it has none, there is no whisper.

**What Needle does not do.** It writes none of her lines: somebody wrote every one in advance, and only the whispers are the model's words. Which of several lines she uses, and which question comes next, is chosen by ordinary code, partly at random. A few subjects are handled by fixed rules instead of the model. And Needle often gets it wrong: see the scores below.

The model runs in a Web Worker, so the cabinet keeps moving while she thinks.

## Cold reading

Real fortune tellers say things you can take as being about you, whatever you meant. She does the same, on purpose, because Needle misreads people. Each reading is clear, weak or neither, and the less clear it is, the less she claims:

| The reading | What she says | Where the lines are |
| --- | --- | --- |
| Clear | A line for that answer or subject | `says` in `tree.js`, `replies` in `oracle.js` |
| Weak | A line that touches the subject and fits any answer to it | `other` in `tree.js`, `cold` in `oracle.js` |
| Neither | A line that fits nearly anything: "You say that as if it were the whole story." | `COLD` in `small-talk.js` |

She avoids two vague lines in a row, and asks again only when she needs the answer, such as a name. If Needle found a real detail in a doubtful answer, she says it back and claims nothing about it (`DETAIL`). If you may be leaving and may not, she says something that suits both (`HALF_GOODBYE`).

Even a clear reading can be wrong. So before you add a line under `says`, ask: if they had said the opposite, would this still sound like an answer? Keep the lines that fail that test few, and funny.

It helps a little. An agent wrote 200 new messages without seeing her examples, and two other agents judged her replies without knowing the version or how she had read the message. This is how often both said a reply made at least some sense:

| How she read the message | Before | After |
| --- | --- | --- |
| Right | 83% of 94 | 79% of 94 |
| Wrong | 56% of 55 | 67% of 51 |
| Unsure | 41% of 51 | 60% of 55 |
| All 200 | 65% | 71% |

So the vaguer lines help when she misreads you and cost a little when she doesn't. Replies that made complete sense did not become more common: 45% and 46% before, by the two judges, and 44% and 40% after. In a long chat about something she has no subject for, she still comes across as dodging. The messages are in `tests/heldout/visits.json`.

## How well she listens

These are messages nobody tuned on, written without seeing her examples. `npm run eval -- heldout` scores them, leaving out any that match an example word for word. "Unsure" means she does not act on a guess.

| What Needle decides | Messages | Right | Wrong | Unsure |
| --- | --- | --- | --- | --- |
| Which branch your answer takes | 245 | 52% | 29% | 19% |
| What a new subject is | 103 | 57% | 14% | 29% |
| Whether you mentioned a pet, a job, a place and so on | 148 | 72% | 18% | 10% |
| The word for the blank, once the branch is right | 82 | 88% | 4% | 9% |

So when you put something in a way she has no example of, she is right about half the time. On the messages used for tuning she picks the right branch 80% of the time, which flatters her. An earlier version also compared the words themselves, and got 82% of those 103 subjects right. This one leaves it all to Needle.

A wrong goodbye spoils a chat more than any other mistake, so leaving has a scorer of its own and has to be very clear. On a separate set of 145 new messages, she saw off none of the 87 people who were staying, and missed 27 of the 58 who were leaving. That was her second try: the first missed 29, so goodbyes were given more weight, tuned on other messages.

Known miss: a very short name after "hi im", as in "hi im jo", is not picked up, so she asks for it again. "im jo" works.

## Change what she says

Her questions and branches are in `site/data/tree.js`. Her reactions and fortunes are in `oracle.js`, and things people say anywhere, such as "ok" or "why?", in `moves.js`. Small talk and openings are in `small-talk.js`. Edit them freely, then read a conversation to see how it sounds:

```sh
npm run model                    # once, downloads the weights to .cache/
npm run chat -- visitor.txt 7    # says each line of the file to her; the number makes a visit repeatable
```

After changing any example replies, teach her again:

```sh
npm run vectors      # rewrites matcher.json, about two minutes
```

## Seasons

From 1 December to 31 January, by the visitor's own clock, it is New Year's Eve in the arcade and nobody has taken down the Christmas decorations. The cabinet gets lights, tinsel, snow, a party hat and a sign counting down to midnight, and she gets extra lines, questions, subjects and cards. The rest of the year the page downloads none of it.

A season is one folder, such as `site/seasons/new-year`, and `site/js/season.js` lists them and decides which is on. To see one out of season, add `?season=new-year` to the address, or `?season=none` to turn it off.

Each season has a trained file of its own, because she has more questions to tell apart. `npm run vectors` rewrites them all. To hear a season, give `npm run chat` a date: `TODAY=2026-12-31 npm run chat -- visitor.txt 7`.

## Tests

```sh
npm test                    # the tree, blanks, conversation, repeats, loading
npm run eval -- tuning      # the real model on messages used for tuning
npm run eval -- heldout     # the real model on messages kept apart
npm run eval -- heldout --only goodbyes   # one file of a set
npm run replies -- tests/heldout/visits.json out.json   # her replies to new messages, for people to judge
npm ci && npm run e2e       # the real model in Chromium, with screenshots in dist/evidence/none
npm run e2e -- --season new-year                      # the same with a season on
npm run eval -- heldout/new-year --season new-year    # and its own messages
```

`tests/heldout` is for measuring only. Do not add examples because of what it misses, or it stops meaning anything. Tune on `tests/tuning`. `npm run e2e` uses `/usr/bin/chromium`, or whatever `CHROMIUM` points to, and needs `ffmpeg` for the recording.

## Put her on a site

```sh
npm run build                          # for /experiments/madame-needle
npm run build -- --base /some/path/    # for anywhere else
npm run social                         # redraws the preview image, site/social.png
```

This writes `dist/madame-needle`, a self-contained folder of static files. Copy it as is. The page works with and without a trailing slash, because the build writes the path into a `<base>` tag. The canonical link and social preview image are fixed to `https://zech.sh/experiments/madame-needle`, in `site/index.html`.

The host must send `.js` files as JavaScript, use https (browsers only allow the cache there), and allow this Content Security Policy:

```
default-src 'none';
script-src 'self' 'wasm-unsafe-eval';
worker-src 'self';
connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co;
style-src 'self';
img-src 'self';
font-src 'self';
base-uri 'self';
form-action 'none'
```

On a site that already allows `'self'`, the additions are `'wasm-unsafe-eval'` for scripts and the three Hugging Face hosts for connections. Hugging Face redirects the weights to a download host under `hf.co` that can vary by region. The policy must also be sent with `js/worker.js`, because a worker follows its own headers and not the page's. There are no inline scripts, no inline styles and no `unsafe-eval`.

## Credits

- [Needle 3](https://huggingface.co/Cactus-Compute/needle3) and the [Cactus engine](https://huggingface.co/Cactus-Compute/cactus) 4.2.2 by Cactus Compute, Apache License 2.0. The engine is included unmodified in `site/vendor/cactus` with its licence. The weights are downloaded from a pinned revision and checked against a SHA-256 checksum. Both are pinned in `site/js/model-files.js`.
- [Rye](https://github.com/googlefonts/rye) by Sorkin Type and IM Fell DW Pica by Igino Marini, SIL Open Font License 1.1, in `site/fonts`.

## Licence

The code is under the [MIT License](LICENSE). The model, engine and fonts keep their own licences, listed above.
