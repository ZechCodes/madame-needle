// Finds which topic a message is about, leaning a little towards what was being talked about.

// Below this best score a message matches nothing well enough. Chosen on tests/dev.json.
const UNCLEAR_BELOW = 0.25;

export class TopicFinder {
  #matcher;
  #context = null;

  constructor(matcher) {
    this.#matcher = matcher;
  }

  get hasContext() {
    return this.#context !== null;
  }

  forget() {
    this.#context = null;
  }

  /**
   * @param {number} carry how much the previous message's scores count
   * @returns {string | null} a topic id, or null when nothing fits
   */
  find(normalised, embedding, carry) {
    const scores = this.#matcher.score(normalised, embedding)
      .map((score, index) => score + carry * (this.#context?.[index] ?? 0));
    const best = Math.max(...scores);
    if (best < UNCLEAR_BELOW) return null;
    // Capped at 1 so that a run of follow-ups does not pin the conversation to one topic.
    this.#context = scores.map((score) => score / Math.max(1, best));
    return this.#matcher.topics[scores.indexOf(best)];
  }
}
