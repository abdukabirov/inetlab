import { expect, it } from 'vitest';
import { CONCEPTS } from '../../content/curriculum';
import { parseProgress } from '../../app/progress';

const topic = CONCEPTS[0].id;
const result = { at: 123, score: 4, total: 5 };

it.each([null, '{', 'null', '[]', '{"done":null,"quiz":false}'])('handles invalid storage %s', raw => {
  expect(parseProgress(raw)).toEqual({ done: [], last: null, quiz: [] });
});

it('salvages independent fields and discards duplicate and retired topics', () => {
  expect(parseProgress(JSON.stringify({
    done: [topic, 3, topic, 'removed'], last: 'removed',
    quiz: [null, result, { ...result, score: -1 }, { ...result, total: 0 },
      { ...result, score: 6 }, { ...result, at: 'yesterday' }],
  }))).toEqual({ done: [topic], last: null, quiz: [result] });
});

it('retains the last 30 valid results even if other fields are damaged', () => {
  const quiz = Array.from({ length: 32 }, (_, at) => ({ ...result, at }));
  expect(parseProgress(JSON.stringify({ done: null, last: topic, quiz: [...quiz, {}] })))
    .toEqual({ done: [], last: topic, quiz: quiz.slice(2) });
});
