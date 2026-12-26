import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saysGoodbye, saysHello } from '../site/js/hello-and-goodbye.js';

const check = (says, expected, messages) => messages.forEach((message) => assert.equal(says(message), expected, message));

test('hears a goodbye, with or without punctuation, wherever it comes', () => {
  check(saysGoodbye, true, [
    'this was fun, bye!', 'well it was lovely to meet you, goodbye', 'thanks for the chat, see you later', 'nice talking to you, gotta go',
    'anyway I should get back to work, bye', 'this was fun bye', 'nice talking to you gotta go', 'ok bye', 'gtg', 'i have to go',
    'bye bye madame needle', 'goodbye my friend', 'my bus is here, gotta run', 'bye, thanks for everything', 'Goodnight! Sleep well',
    'it was fun but i have to go', "it's late so i should go", 'I got the job, bye!', 'will it rain? ok bye', "i'll say goodnight then", 'byeee',
    'thanks for the reading, see ya', 'my cat needs feeding so goodbye', 'ok i really should get going now', 'have a nice day!', 'see you tomorrow',
    "I'm at the vet, gotta go", "i'll see you soon", "that's my train. Bye!", 'haha ok cya', 'well goodnight darling', 'so this is goodbye',
    'I enjoyed this. Take care!', 'sorry, need to run', "I'll talk to you later", "ok I'm off, bye bye",
  ]);
});

test('is not fooled by talk about goodbyes, about going somewhere, or by somebody who wants one more thing', () => {
  check(saysGoodbye, false, [
    'my dog hates it when I say bye', 'I have to go to the dentist', 'she never said goodbye', 'he left without a goodbye', 'i hate goodbyes',
    'we had a good night', 'it was a good night', 'i cant wait to see you', 'when can i see you tomorrow?', 'do i have to go?',
    'my mum says i have to go', 'he said, bye, and left', 'he waved bye', 'my favourite song is bye bye bye', 'a song called Goodbye',
    "there's a wedding and i have to go", 'i hate weddings but i have to go', 'my sister has to leave', 'my dog just had to go', 'he told me goodbye',
    'bye, but first tell me my fortune', 'I have to go soon but tell me a joke', 'i need to leave my job', 'I never got to say goodbye',
    'she kissed me goodnight', 'later', 'can i talk to you later?', 'he never texts me goodnight', "i'm bad at saying goodbye", 'should i go?',
    'i want to take care of my mum', 'how do you say goodbye?', 'i have to go to bed early', 'my son is leaving for college',
    'i dont want to say bye', "it's hard to say goodbye", 'she said see you later', 'when you gotta go you gotta go', 'the baby waves bye bye',
    'my flight is a red eye', 'what does goodbye mean',
  ]);
});

test('hears a hello', () => {
  check(saysHello, true, [
    'hi', 'heyyy', 'hello again', 'oh hello there cactus lady', 'good afternoon', 'heyyy its me again', 'well hello', 'nice to meet you',
    'hey madame, you there?', 'knock knock', 'morning!', 'hiya',
  ]);
});

test('is not fooled by good evenings, or by talk about hellos', () => {
  check(saysHello, false, [
    "it's ok, the people are nice", 'it was a nice day', 'we had a good evening', 'my mum says hi', 'the evening was quiet',
    'it was a lovely morning', 'he never says hello', 'history is fun', 'high time', 'morning is my best time', 'i said hello to a pigeon',
    'young people',
  ]);
});
