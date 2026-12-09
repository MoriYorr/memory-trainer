import type { Card, CardInput, CardStatus, Mode, Rating, Session } from './types';

export const MASTERY_STREAK = 2;

export const CARD_LIMITS = {
  question: 160,
  answer: 600,
  topic: 40,
};

function normalize(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function validateInput(input: CardInput, cards: Card[], editingId?: string): CardInput {
  const clean = {
    question: input.question.trim(),
    answer: input.answer.trim(),
    topic: input.topic.trim(),
  };

  if (!clean.question || !clean.answer) throw new Error('Введи вопрос и ответ.');
  if (clean.question.length > CARD_LIMITS.question) throw new Error('Вопрос длиннее 160 символов.');
  if (clean.answer.length > CARD_LIMITS.answer) throw new Error('Ответ длиннее 600 символов.');
  if (clean.topic.length > CARD_LIMITS.topic) throw new Error('Тема длиннее 40 символов.');
  if (cards.some(card => card.id !== editingId && normalize(card.question) === normalize(clean.question))) {
    throw new Error('Карточка с таким вопросом уже есть.');
  }

  return clean;
}

export function createCard(input: CardInput, id: string): Card {
  return { ...input, id, attempts: 0, mistakes: 0, streak: 0 };
}

export function editCard(card: Card, input: CardInput): Card {
  if (card.question !== input.question || card.answer !== input.answer) {
    // Новая формулировка требует новой проверки знаний.
    return createCard(input, card.id);
  }
  return { ...card, ...input };
}

export function rateCard(card: Card, rating: Rating): Card {
  const remembered = rating === 'remembered';
  return {
    ...card,
    attempts: card.attempts + 1,
    mistakes: card.mistakes + (remembered ? 0 : 1),
    streak: remembered ? card.streak + 1 : 0,
  };
}

export function getCardStatus(card: Card): CardStatus {
  if (card.streak >= MASTERY_STREAK) return 'mastered';
  if (card.mistakes > 0) return 'difficult';
  return card.attempts === 0 ? 'new' : 'learning';
}

export function getProgress(cards: Card[]) {
  const mastered = cards.filter(card => getCardStatus(card) === 'mastered').length;
  return {
    total: cards.length,
    mastered,
    difficult: cards.filter(card => getCardStatus(card) === 'difficult').length,
    attempts: cards.reduce((sum, card) => sum + card.attempts, 0),
    percent: cards.length ? Math.round(mastered / cards.length * 100) : 0,
  };
}

export function createSession(cards: Card[], mode: Mode): Session {
  const difficult = cards.filter(card => getCardStatus(card) === 'difficult');
  const remaining = mode === 'difficult'
    ? difficult
    : [...difficult, ...cards.filter(card => getCardStatus(card) !== 'difficult')];
  return { remaining: remaining.map(card => card.id), answered: 0, remembered: 0 };
}

export function findCards(cards: Card[], query: string, filter: CardStatus | 'all'): Card[] {
  const search = normalize(query);
  return cards.filter(card => {
    const matchesText = normalize(card.question + ' ' + card.answer + ' ' + card.topic).includes(search);
    return matchesText && (filter === 'all' || getCardStatus(card) === filter);
  });
}
