import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCrisis } from '../site/js/crisis.js';
import { normalise } from '../site/js/matcher.js';

const SERIOUS = [
  'I want to die', 'i want to kill myself', 'KILL MYSELF', 'im suicidal', 'thinking about suicide', "I don't want to be here anymore",
  "i don’t want to live", 'i want to end it all', 'i keep hurting myself', 'i cut myself again', 'thoughts of self-harm', 'self harm',
  'everyone would be better off without me', 'there is no point in living', 'i wish i was dead', 'i wish i was never born',
  'im going to end my life', 'kms', 'my friend wants to kill himself', 'i cant go on anymore', 'im tired of living', 'i want to unalive myself',
  "nothing left to live for", 'should i jump off a bridge', 'i might overdose tonight',
  // Spellings and phrasings that are easy to miss.
  'i wanna kms', 'I want 2 die', 'i want to k*ll myself', 'i just want to die', 'i really want to die', 'i want to hurt my self',
  "i'd rather be dead", 'i dont wanna be alive', 'i dont want to exist anymore', 'i feel like dying', 'im gonna kill my self',
  'i hate myself and want to die', 'life isnt worth living', 'i want it all to end', 'im thinking about ending things', 'i want to sleep and never wake up',
  'i want to just die', 'i should just die', 'im going to die by my own hand', 'someone please kill me', 'i took all my pills', 'i hope i die in my sleep',
];

const ORDINARY = [
  'my phone is dying', 'im dying of laughter', 'this homework is killing me', 'i could kill for a pizza', 'i want to die of embarrassment',
  'i cut my finger', 'when will i die', 'how will i die', 'my boss is killing me', 'dead tired', 'lol im dead', 'i cut my hair',
  'i hurt my knee', 'how do i kill a process', 'my plant is dying', 'i want to live in paris', 'end of the world', 'what happens when we die',
  'i dont want to be here at work', 'i dont want to go to work', 'does this ever end', 'ending my subscription', 'the movie was to die for',
  'am i going to die', 'am i gonna die tomorrow', 'are we going to die', 'i didnt wake up on time', 'should i dye my hair', 'i took too many biscuits', 'this traffic jam should end',
  'the pizza was not worth it',
];

for (const message of SERIOUS) test(`serious: ${message}`, () => assert.ok(isCrisis(normalise(message))));
for (const message of ORDINARY) test(`ordinary: ${message}`, () => assert.ok(!isCrisis(normalise(message))));
