// Правила тренировки и проверки карточек. Эти функции работают с данными без DOM и localStorage.
import type { Card, CardInput, CardStatus, Mode, Rating, Session } from './types';

// Минимальная серия правильных самооценок для статуса «Выучена».
export const MASTERY_STREAK = 2;

// Ограничения используются при редактировании, импорте и восстановлении данных.
export const CARD_LIMITS = {
  question: 160,
  answer: 600,
  topic: 40,
};

// Поиск и сравнение игнорируют регистр, пробелы по краям и повторяющиеся пробелы внутри.
export function normalize(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Проверяем поля и дубликаты. При редактировании исключаем из сравнения саму карточку.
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

  const wrongAnswers = validateWrongAnswers(input.wrongAnswers, clean.answer);
  return wrongAnswers ? { ...clean, wrongAnswers } : clean;
}

// Новая карточка начинается без попыток и ошибок.
export function createCard(input: CardInput, id: string): Card {
  return { ...input, id, attempts: 0, mistakes: 0, streak: 0 };
}

// Правки темы и вариантов экзамена сохраняют прогресс. При изменении вопроса или ответа прогресс сбрасывается.
export function editCard(card: Card, input: CardInput): Card {
  if (card.question !== input.question || card.answer !== input.answer) {
    // Новая формулировка требует новой проверки знаний.
    return createCard(input, card.id);
  }
  return { ...card, ...input, wrongAnswers: input.wrongAnswers };
}

// Любая оценка увеличивает число попыток. Ошибка увеличивает счётчик ошибок и прерывает серию.
export function rateCard(card: Card, rating: Rating): Card {
  const remembered = rating === 'remembered';
  return {
    ...card,
    attempts: card.attempts + 1,
    mistakes: card.mistakes + (remembered ? 0 : 1),
    streak: remembered ? card.streak + 1 : 0,
  };
}

// Статус вычисляется из счётчиков. Успешная серия может вывести карточку из трудных.
export function getCardStatus(card: Card): CardStatus {
  if (card.streak >= MASTERY_STREAK) return 'mastered';
  if (card.mistakes > 0) return 'difficult';
  return card.attempts === 0 ? 'new' : 'learning';
}

// Считаем показатели для переданной подборки, в том числе для одной темы.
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

// Fisher–Yates перемешивает копию массива, сохраняя исходную коллекцию.
export function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

// Формируем очередь ID. Обычный режим начинает с трудных, специальный включает только их.
export function createSession(cards: Card[], mode: Mode, randomize = false): Session {
  const difficult = cards.filter(card => getCardStatus(card) === 'difficult');
  const others = mode === 'all' ? cards.filter(card => getCardStatus(card) !== 'difficult') : [];
  // Перемешиваем группы отдельно, чтобы трудные вопросы всё равно шли первыми.
  const remaining = randomize ? [...shuffle(difficult), ...shuffle(others)] : [...difficult, ...others];
  return { remaining: remaining.map(card => card.id), answered: 0, remembered: 0, missed: [] };
}

// Фильтр по статусу применяется одновременно с поиском по вопросу, ответу и теме.
export function findCards(cards: Card[], query: string, filter: CardStatus | 'all'): Card[] {
  const search = normalize(query);
  return cards.filter(card => {
    const matchesText = normalize(card.question + ' ' + card.answer + ' ' + card.topic).includes(search);
    return matchesText && (filter === 'all' || getCardStatus(card) === filter);
  });
}


// Одинаковая проверка для формы, JSON и localStorage держит варианты теста согласованными.
export function validateWrongAnswers(raw: unknown, answer: string): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw new Error('Укажи два неверных варианта или оставь оба поля пустыми.');
  }
  const variants = raw.map(value => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > CARD_LIMITS.answer) {
      throw new Error('Каждый неверный вариант должен содержать от 1 до 600 символов.');
    }
    return value.trim();
  });
  if (new Set([answer, ...variants].map(normalize)).size !== 3) {
    throw new Error('Все варианты ответа должны различаться.');
  }
  return variants;
}
