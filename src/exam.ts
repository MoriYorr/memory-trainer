// МОДУЛЬ: правила мини-экзамена без работы с HTML.
// Он решает, когда экзамен доступен, и готовит вопросы с перемешанными вариантами.
import { getCardStatus, shuffle } from './trainer';
import type { Card } from './types';

// Экзамен требует хотя бы три вопроса с одним правильным и двумя неверными вариантами.
export const MIN_EXAM_CARDS = 3;

// Вопрос экзамена — снимок нужных полей карточки.
// Он не включает счётчики попыток, потому что экзамен их не меняет.
export type ExamQuestion = {
  question: string;
  answer: string;
  options: string[];
};

// Проверяет условия запуска экзамена для выбранной темы.
// Кандидатами становятся карточки с вариантами ответов, но выучить нужно всю тему.
export function getExamAvailability(cards: Card[]) {
  const candidates = cards.filter(card => card.wrongAnswers?.length === 2);
  const remaining = cards.filter(card => getCardStatus(card) !== 'mastered').length;
  return { candidates, remaining, ready: remaining === 0 && candidates.length >= MIN_EXAM_CARDS };
}

// Создаёт проход экзамена: перемешивает вопросы и порядок вариантов.
// Сами карточки не меняются, выбранные пользователем ответы хранятся в exam-view.ts.
export function createExam(cards: Card[]): ExamQuestion[] {
  return shuffle(cards).map(({ question, answer, wrongAnswers }) => ({
    question, answer, options: shuffle([answer, ...(wrongAnswers ?? [])]),
  }));
}

