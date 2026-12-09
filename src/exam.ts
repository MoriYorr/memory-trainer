import { getCardStatus, shuffle } from './trainer';
import type { Card } from './types';

export const MIN_EXAM_CARDS = 3;

export type ExamQuestion = {
  question: string;
  answer: string;
  options: string[];
};

export function getExamAvailability(cards: Card[]) {
  const candidates = cards.filter(card => card.wrongAnswers?.length === 2);
  const remaining = cards.filter(card => getCardStatus(card) !== 'mastered').length;
  return { candidates, remaining, ready: remaining === 0 && candidates.length >= MIN_EXAM_CARDS };
}

// Снимок вопросов фиксирует правильные ответы на весь проход экзамена.
export function createExam(cards: Card[]): ExamQuestion[] {
  return shuffle(cards).map(({ question, answer, wrongAnswers }) => ({
    question, answer, options: shuffle([answer, ...(wrongAnswers ?? [])]),
  }));
}

