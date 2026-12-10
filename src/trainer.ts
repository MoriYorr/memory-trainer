// МОДУЛЬ: предметные правила карточек и обычной тренировки.
// Функции здесь принимают данные и возвращают результат. Они не обращаются к HTML
// или localStorage, поэтому их проще читать и отдельно проверять.
import type { Card, CardInput, CardStatus, Mode, Rating, Session } from './types';

// Минимальная серия правильных самооценок для статуса «Выучена».
export const MASTERY_STREAK = 2;

// Ограничения используются при редактировании, импорте и восстановлении данных.
export const CARD_LIMITS = {
  question: 160,
  answer: 600,
  topic: 40,
};

// Приводит строку к единому виду для поиска и сравнения.
// Например, «  TypeScript  » и «typescript» после нормализации совпадают.
export function normalize(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Очищает и проверяет ввод формы до создания/обновления карточки.
// editingId позволяет сохранить прежний вопрос при редактировании самой карточки,
// но запрещает создать такой же вопрос для другой карточки.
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

// Превращает проверенный пользовательский ввод в новую карточку.
// В начале обучения счётчики попыток, ошибок и серия равны нулю.
export function createCard(input: CardInput, id: string): Card {
  return { ...input, id, attempts: 0, mistakes: 0, streak: 0 };
}

// Создаёт новую версию редактируемой карточки с тем же ID.
// Если изменились вопрос или ответ, прежняя статистика больше не описывает знания
// пользователя об обновлённом содержимом, поэтому прогресс начинается заново.
export function editCard(card: Card, input: CardInput): Card {
  if (card.question !== input.question || card.answer !== input.answer) {
    // Новая формулировка требует новой проверки знаний.
    return createCard(input, card.id);
  }
  return { ...card, ...input, wrongAnswers: input.wrongAnswers };
}

// Возвращает карточку с учётом новой самооценки.
// Обе оценки увеличивают attempts; «Не помню» дополнительно увеличивает mistakes
// и сбрасывает серию remembered, а «Помню» увеличивает серию.
export function rateCard(card: Card, rating: Rating): Card {
  const remembered = rating === 'remembered';
  return {
    ...card,
    attempts: card.attempts + 1,
    mistakes: card.mistakes + (remembered ? 0 : 1),
    streak: remembered ? card.streak + 1 : 0,
  };
}

// Вычисляет видимый статус карточки по её истории.
// Две успешные оценки подряд дают mastered; любая ошибка оставляет карточку difficult,
// остальные карточки считаются новыми или находящимися в процессе.
export function getCardStatus(card: Card): CardStatus {
  if (card.streak >= MASTERY_STREAK) return 'mastered';
  if (card.mistakes > 0) return 'difficult';
  return card.attempts === 0 ? 'new' : 'learning';
}

// Подсчитывает сводные показатели для коллекции или одной выбранной темы.
// Процент показывает долю карточек со статусом mastered, а не процент правильных ответов.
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

// Перемешивает копию массива алгоритмом Fisher–Yates.
// Возвращает новый порядок и не меняет исходный массив карточек.
export function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

// Создаёт состояние нового прохода тренировки.
// Режим all включает все карточки и ставит трудные в начало; режим difficult
// формирует очередь только из трудных. randomize перемешивает карточки внутри групп.
export function createSession(cards: Card[], mode: Mode, randomize = false): Session {
  const difficult = cards.filter(card => getCardStatus(card) === 'difficult');
  const others = mode === 'all' ? cards.filter(card => getCardStatus(card) !== 'difficult') : [];
  // Перемешиваем группы отдельно, чтобы трудные вопросы всё равно шли первыми.
  const remaining = randomize ? [...shuffle(difficult), ...shuffle(others)] : [...difficult, ...others];
  return { remaining: remaining.map(card => card.id), answered: 0, remembered: 0, missed: [] };
}

// Ищет карточки по тексту и статусу.
// Текст запроса ищется сразу в вопросе, ответе и теме; пустая строка подходит всем.
export function findCards(cards: Card[], query: string, filter: CardStatus | 'all'): Card[] {
  const search = normalize(query);
  return cards.filter(card => {
    const matchesText = normalize(card.question + ' ' + card.answer + ' ' + card.topic).includes(search);
    return matchesText && (filter === 'all' || getCardStatus(card) === filter);
  });
}


// Проверяет два неверных варианта ответа для мини-экзамена.
// Функция используется при вводе формы, импорте и чтении сохранённых данных,
// поэтому правила для вариантов одинаковы во всём приложении.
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
