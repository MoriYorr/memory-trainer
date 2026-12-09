import { getCardStatus, shuffle } from './trainer';
import type { Card } from './types';

// Минимальное количество вопросов с готовыми вариантами для открытия экзамена.
export const MIN_EXAM_CARDS = 3;

// Снимок формулировки, правильного ответа и вариантов для текущего экзамена.
export type ExamQuestion = {
  question: string;
  answer: string;
  options: string[];
};

// Экзамен доступен после освоения всей темы, даже если варианты есть только у части карточек.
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

