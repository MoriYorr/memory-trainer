import { describe, expect, it } from 'vitest';
import { createCard, createSession, editCard, findCards, getCardStatus, getProgress, rateCard, validateInput } from '../src/trainer';

const input = { question: 'Что такое Promise?', answer: 'Обещание', topic: 'TypeScript' };
const card = createCard(input, 'q1');

describe('Тренировка', () => {
  it('сбрасывает серию при ошибке и убирает из трудных после двух успешных повторов', () => {
    const first = rateCard(card, 'remembered');
    const missed = rateCard(first, 'missed');
    const repeated = rateCard(missed, 'remembered');
    const mastered = rateCard(repeated, 'remembered');

    expect(first.streak).toBe(1);
    expect(missed).toMatchObject({ attempts: 2, mistakes: 1, streak: 0 });
    expect(getCardStatus(repeated)).toBe('difficult');
    expect(getCardStatus(mastered)).toBe('mastered');
    expect(card.attempts).toBe(0);
  });

  it('ставит трудные карточки в начало и может выбрать только их', () => {
    const hard = rateCard(createCard({ ...input, question: 'Что такое await?' }, 'q2'), 'missed');

    expect(createSession([card, hard], 'all').remaining).toEqual(['q2', 'q1']);
    expect(createSession([card, hard], 'difficult').remaining).toEqual(['q2']);
    expect(createSession([card], 'difficult').remaining).toEqual([]);
  });

  it('вычисляет прогресс коллекции, в том числе пустой', () => {
    const second = createCard({ ...input, question: 'Что такое await?' }, 'q2');
    const mastered = rateCard(rateCard(card, 'remembered'), 'remembered');

    expect(getProgress([mastered, second])).toEqual({ total: 2, mastered: 1, difficult: 0, attempts: 2, percent: 50 });
    expect(getProgress([]).percent).toBe(0);
  });
});

describe('Карточки', () => {
  it('отклоняет пустые поля, длинный ответ и дубликат вопроса', () => {
    expect(() => validateInput({ ...input, answer: '   ' }, [])).toThrow('Введи вопрос и ответ.');
    expect(() => validateInput({ ...input, answer: 'а'.repeat(601) }, [])).toThrow('длиннее');
    expect(() => validateInput({ ...input, question: '  Что  ТАКОЕ Promise?  ' }, [card])).toThrow('уже есть');
    expect(validateInput({ ...input, question: '  Что такое Promise? ' }, [card], card.id)).toEqual(input);
  });

  it('сохраняет прогресс при смене темы и сбрасывает при изменении ответа', () => {
    const reviewed = rateCard(card, 'remembered');
    expect(editCard(reviewed, { ...input, topic: 'JS' }).streak).toBe(1);
    expect(editCard(reviewed, { ...input, answer: 'Новый ответ' })).toMatchObject({
      id: card.id, attempts: 0, mistakes: 0, streak: 0,
    });
  });

  it('сочетает поиск без учёта регистра с фильтром по статусу', () => {
    expect(findCards([card], 'typescript', 'new')).toEqual([card]);
    expect(findCards([card], 'typescript', 'mastered')).toEqual([]);
  });
});
