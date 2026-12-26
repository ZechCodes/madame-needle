// One visit: what has been said, what is going on, and what Madame Needle says next.
// No model, no page and no clock in here, only choices.
import { isCrisis } from './crisis.js';
import { hardSubject } from './hard-subjects.js';
import { LinePicker } from './line-picker.js';
import { normalise } from './matcher.js';
import { Memory } from './memory.js';
import { TopicFinder } from './topic-finder.js';

// How much of the previous turn's scores carry into this one.
const CARRY = 0.2;
const FOLLOW_UP_CARRY = 4;
// After a crisis message, this many turns stay out of character.
const QUIET_TURNS = 2;
// After a loss or abuse, the spirits stay silent for this many more turns.
const SILENT_TURNS = 2;

const FOLLOW_UP = /^(?:(?:but|and|so|ok|okay|wait|no|yes|um|uh|well|oh|hmm*|huh|lol) )*(?:why(?: not)?|how(?: so| come)?|what(?: do you mean(?: by that)?| does that mean)?|really|seriously|for real|tell me more|say more|go on|more|explain|explain that|like what|says who|and|then what|and then|what else|what then|are you sure|you sure|is that (?:true|so|bad|good)|ok|okay|yes|no|yeah|yep|nope|hmm*|oh|huh|wow|sure|maybe|i see|interesting)(?: (?:is that|though|please|exactly|then|tho|madame|madame needle))*$/;

export class Conversation {
  #data;
  #topics;
  #lines;
  #memory = new Memory();
  #quietTurns = 0;
  #hardSubject = null;
  #silentTurns = 0;

  constructor({ matcher, data, random = Math.random }) {
    this.#data = data;
    this.#topics = new TopicFinder(matcher);
    this.#lines = new LinePicker((template) => this.#memory.fill(template), random);
  }

  /**
   * Handles messages that must not reach the model. Call this first, for every message.
   * @returns {object | null} a serious card, or null when the message is an ordinary one
   */
  screen(message) {
    const crisis = isCrisis(normalise(message));
    if (!crisis && this.#quietTurns === 0) return null;
    this.#quietTurns = crisis ? QUIET_TURNS : this.#quietTurns - 1;
    this.#topics.forget();
    this.#hardSubject = null;
    const { first, after, links } = this.#data.CRISIS;
    return { kind: 'serious', title: '', text: crisis ? first : after, links };
  }

  /** @returns {object} the fortune card for an ordinary message. `canWhisper` says if the spirits may comment. */
  answer(message, embedding) {
    this.#memory.learn(message);
    const normalised = normalise(message);
    const isFollowUp = FOLLOW_UP.test(normalised);
    this.#hardSubject = hardSubject(message) ?? (isFollowUp ? this.#hardSubject : null);
    if (this.#hardSubject) {
      this.#silentTurns = SILENT_TURNS;
      this.#topics.forget();
      return { ...this.#reply(this.#data.HARD_SUBJECTS[this.#hardSubject], isFollowUp), canWhisper: false };
    }
    const canWhisper = this.#silentTurns === 0;
    if (!canWhisper) this.#silentTurns -= 1;
    const topic = this.#findTopic(normalised, embedding, isFollowUp);
    if (topic) return { ...this.#reply(topic, isFollowUp), canWhisper };
    this.#topics.forget();
    return { ...this.#card('confused', this.#data.CONFUSED, this.#data.CONFUSED.replies), canWhisper };
  }

  #findTopic(normalised, embedding, isFollowUp) {
    if (!normalised || (isFollowUp && !this.#topics.hasContext)) return null;
    const found = this.#topics.find(normalised, embedding, isFollowUp ? FOLLOW_UP_CARRY : CARRY);
    return found && this.#data.TOPICS.find(({ id }) => id === found);
  }

  #reply(topic, isFollowUp) {
    return this.#card('fortune', topic, isFollowUp ? topic.followups : topic.replies, topic.replies);
  }

  #card(kind, topic, ...pools) {
    return { kind, topic: topic.id, title: topic.title, text: this.#lines.pick(...pools) };
  }
}
