import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hardSubject } from '../site/js/hard-subjects.js';

const EXPECTED = {
  loss: [
    'my best friend took his own life', 'we buried my sister today', 'grandpa is gone', 'my dad is really sick', 'my son is in the icu',
    'my mom has cancer', 'my grandma died', 'i had a miscarriage', 'we lost the baby', 'our baby was stillborn', 'i have cancer', 'im going to a funeral tomorrow',
    'my dad passed away', 'I lost my dog last week', 'my best friend was killed', 'we had to put him down', 'my husband had a stroke', 'she is in hospice', 'my nan has dementia',
    'im a widow', 'my cat is dying', "my friend's mom is dead", 'they found a tumor in my brother',
    "my mother died last year", "my dad is dying", "i lost my grandma", "my brother passed", "i miscarried", "grandpa has alzheimers", "my sister is in a coma", "my dad had a heart attack", "my best friend died in a crash", "she passed away", "my dads cancer is back", "my wife has breast cancer", "i lost my mum to cancer", "my baby died", "the vet put my cat to sleep", "my uncle was murdered", "my dad has 6 months to live", "i was diagnosed with cancer", "my dog has cancer", "i lost her",
  ],
  abuse: [
    'my boyfriend put his hands on me', 'my stepdad gets violent when hes drunk',
    'my boyfriend hit me', 'my dad beats me', 'i was abused', 'he is abusive', 'i was raped', 'i got sexually assaulted', 'my husband chokes me', 'my ex threatened me',
    'im scared of my husband', 'my stepdad hits my mom', 'he touched me', 'she keeps hitting me', 'i was molested', 'my wife slapped me', 'someone beat me up', 'my parents hurt me',
    "my boyfriend hits me", "my girlfriend punched me", "he hit me again", "my dad hit me with a belt", "my mum hits me", "my husband hurts me", "i am being abused", "my partner is abusive", "i was assaulted", "my uncle touched me", "my teacher touched me", "im afraid of my boyfriend", "he pushed me down the stairs", "he wont let me leave the house", "my ex is stalking me", "he raped me", "my boyfriend choked me", "my dad threw a chair at me", "my mom slaps me", "he forces me to have sex",
  ],
  none: [
    'my dad is really sick of me', 'my boss is gone for the week', 'this game is violent',
    'my phone died', 'im a cancer', 'my boyfriend is a cancer', 'cancer and leo', 'im dead tired', 'my brother beats me at chess', 'beats me', 'my mom hit me up', 'hit me with a fortune',
    'my kid is dying to meet you', 'i lost my keys', 'my friend killed it at karaoke', 'my cat hates me', 'my boss is annoying', 'im scared of spiders', 'i miss my ex', 'my dog hit me with his tail', 'my plant died',
    'am i going to die alone', 'my team lost', 'the stroke of midnight',
    "my brother is dead to me", "cancer season", "what does cancer mean for me", "my boss is killing me", "i lost my mind", "my mom lost her keys", "my friend is a cancer", "he hit on me", "he beat me at mario kart", "my cat hits me", "my sister beat me to it", "my mom kicked me off the wifi", "my kids are driving me crazy", "she touched my heart", "my dog killed a squirrel", "im scared of my exam", "im dead", "my laptop is dying", "a stroke of luck",
  ],
};

for (const [subject, messages] of Object.entries(EXPECTED)) {
  for (const message of messages) test(`${subject}: ${message}`, () => assert.equal(hardSubject(message) ?? 'none', subject));
}
