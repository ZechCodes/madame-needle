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

Needle is a tiny model built to choose tools. It cannot chat, so the work is split:

1. `site/js/crisis.js` looks for messages about suicide or self-harm, in plain code. That check runs before anything else, even when she is waiting for an answer. Those messages get a plain reply with crisis lines, and the model never sees them. `site/js/hard-subjects.js` spots death, illness and abuse. Those get a plain, kind reply, and the model is never asked to whisper about them. After any of these she stops asking things, and never brings them up again. Both are lists of phrasings, so they will miss some. That is why "Need real help?" is always in the footer, with the same crisis lines.
2. Needle turns the message into a vector. `site/js/matcher.js` scores it, together with its words, against 32 topics. Recent topics carry over a little, so "why?" makes sense.
3. `site/js/conversation.js` holds the conversation: whose turn it is, what she asked, and what has been said. If she has just asked something, `answers.js` reads your message as the answer first: yes, no, not sure, or your own words. A change of subject always wins, and so does a goodbye, which `hello-and-goodbye.js` listens for. If she cannot read the answer she says something that does not pretend she did.
4. She picks a reply she has not used yet, and may fill in something you told her. Then `prompter.js` decides whether she asks something back, returns to something from earlier, or leaves it there.
5. Needle is asked which fortune-telling tool it would use. Its `reasoning` text is the whisper, word for word. If it has none, there is no whisper.

Every line she says was written by hand. Only the whispers come from the model.

The model runs in a Web Worker, so the cabinet keeps moving while she thinks.

## Change what she says

Her reactions and fortunes are in `site/data/oracle.js`. What she asks, and how she takes the answer, is in `questions.js`. Small talk, openings and the plain replies are in `small-talk.js`. Edit them freely, then read a conversation to see how it sounds:

```sh
npm run model                    # once, downloads the weights to .cache/
npm run chat -- visitor.txt 7    # says each line of the file to her; the number makes a visit repeatable
```

After changing any `examples`, teach her again:

```sh
npm run vectors      # rewrites site/data/matcher.json, about 40 seconds
```

## Tests

```sh
npm test             # the conversation, answers, memory, repeats, crisis check, loading
npm run eval         # the real model on 104 messages she was not taught
npm ci && npm run e2e   # the real model in Chromium, with screenshots in dist/evidence
```

`tests/heldout.json` is for measuring only. Do not add examples because of what it misses, or it stops meaning anything. Tune on `tests/dev.json`. `npm run e2e` uses `/usr/bin/chromium`, or whatever `CHROMIUM` points to, and needs `ffmpeg` for the recording.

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
