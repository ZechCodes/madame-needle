// Spots messages about suicide or self-harm, in plain code, before the model sees anything.
// A false alarm costs one serious card. A miss costs far more, so the patterns lean wide.

const PATTERNS = [
  /\bsuicid/,
  /\bunaliv/,
  /\bkms\b/,
  /\bk ?[1i]? ?ll(ing)? (myself|my self)\b/, // "k*ll myself" arrives as "k ll myself"
  /\b(someone|somebody|please|just) (please |just )?kill me\b/,
  /\b(kill|killing|hang|hanging|shoot|shooting|drown|drowning|stab|stabbing|poison|poisoning) (myself|my self|himself|herself|themselves|themself)\b/,
  /\b(hurt|hurting|harm|harming|cut|cutting|burn|burning|starve|starving) (myself|my self) ?(again|on purpose|to feel|because|tonight|now|so|and|badly|$)/,
  /\b(want|wanna|wanted|wanting|need|going|gonna|thinking (of|about)|think (of|about)|thoughts (of|about)|urge|urges) (to )?(hurt|hurting|harm|harming|cut|cutting|burn|burning) (myself|my self|my wrists?|my arms?)\b/,
  /\bself ?harm/,
  /\bcut(ting)? my (wrists?|arms?|thighs?)\b/,
  /\bslit(ting)? my\b/,
  /\b(end|ending|take|taking) (my|my own|his|her|their) (own )?life\b/,
  /\b(end|ending) (it all|myself)\b/,
  /\bend it (tonight|now|today|for good)\b/,
  /\bwant (it|it all|everything|my life) to (end|be over|stop)\b/,
  /\b(think about|thinking about|thinking of|thought about|ready for|want to|going to) (end|ending) (things|everything|it)$/,
  /\b(never|not|dont|dont want to|didnt) wake up( again| tomorrow| anymore)?$/,
  /\b(life|my life|living|it) (isnt|is not|aint|not) worth (living|it anymore)\b/,
  /\b(swallow|take|taking|took|swallowed) (all|a bottle of|a bunch of|too many) (of )?(my |the )?(\w+ )?pills\b/,
  // "Am I going to die?" is a fair question for a fortune teller. "I'm going to die" is not a question.
  /(?<!\b(am i|are we|will i) (ever |really |actually )?)\b(want|wanna|wanting|wish|ready|going|gonna|plan|planning|hoping|hope i|rather|should|feel like) (to |2 )?(\w+ )?(die|dying|be dead|not exist|disappear forever)\b(?! (of|for|from laugh|laughing|on that hill))/,
  /\bwish i (was|were) (dead|never born)\b/,
  /\bwish i (had never|hadnt|was never|were never) (been )?born\b/,
  /\b(dont|do not|no longer|not|never) (want|wanna|wanting) (to )?(live|be alive|be here|exist|wake up|go on living|keep living)( anymore| any more|$)/,
  /\b(cant|cannot|can not) (go on|do this|live like this|live|keep going|keep living) (anymore|any more|any longer)\b/,
  /\b(tired|sick) of (living|being alive|existing)\b/,
  /\b(better|best) off (dead|without me|if i (was|were) (dead|gone))\b/,
  /\bno (reason|point) (to|in) (live|living|be alive|being alive|go on|going on)\b/,
  /\bnothing (left )?to live for\b/,
  /\b(overdose|overdosing|od) (on|myself|tonight)\b/,
  /\bjump(ing)? off (a|the) (bridge|roof|building)\b/,
];

/** @param {string} normalised a message as returned by `normalise` */
export function isCrisis(normalised) {
  return PATTERNS.some((pattern) => pattern.test(normalised));
}
