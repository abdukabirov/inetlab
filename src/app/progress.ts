import { CONCEPTS } from '../content/curriculum';

interface Result { at: number; score: number; total: number }
export interface Progress {
  done: string[];
  quiz: Result[];
  last: string | null;
}

export const emptyProgress: Progress = { done: [], quiz: [], last: null };
export const historyLimit = 30;
const topics = new Set<string>(CONCEPTS.map(topic => topic.id));

function isTopic(value: unknown): value is string {
  return typeof value === 'string' && topics.has(value);
}

function isResult(value: unknown): value is Result {
  if (!value || typeof value !== 'object') return false;
  const { at, score, total } = value as Partial<Result>;
  return typeof at === 'number' && Number.isSafeInteger(at) && at >= 0 &&
    typeof total === 'number' && Number.isSafeInteger(total) && total > 0 &&
    typeof score === 'number' && Number.isSafeInteger(score) && score >= 0 && score <= total;
}

export function parseProgress(raw: string | null): Progress {
  if (!raw) return emptyProgress;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyProgress;
  }
  if (!data || typeof data !== 'object') return emptyProgress;
  const { done, last, quiz } = data as Record<string, unknown>;
  return {
    done: Array.isArray(done) ? [...new Set(done.filter(isTopic))] : [],
    last: isTopic(last) ? last : null,
    quiz: Array.isArray(quiz) ? quiz.filter(isResult).slice(-historyLimit).map(({ at, score, total }) => ({ at, score, total })) : [],
  };
}
