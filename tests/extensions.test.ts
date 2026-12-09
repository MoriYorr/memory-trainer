import { expect, it } from 'vitest';
import { createExam, getExamAvailability } from '../src/exam';
import { exportCards, prepareImport } from '../src/exchange';
import { createCard, createSession, rateCard } from '../src/trainer';

const makeCard = (id: string) => createCard({
  question: 'Вопрос ' + id, answer: 'Правильно', topic: 'Тема', wrongAnswers: ['Ошибка 1', 'Ошибка 2'],
}, id);

it('открывает экзамен только после освоения темы и показывает три разных варианта', () => {
  const cards = ['1', '2', '3'].map(makeCard);
  expect(getExamAvailability(cards).ready).toBe(false);
  const mastered = cards.map(card => rateCard(rateCard(card, 'remembered'), 'remembered'));
  expect(getExamAvailability(mastered.slice(1)).ready).toBe(false);
  expect(getExamAvailability(mastered).ready).toBe(true);
  for (const question of createExam(mastered)) {
    expect(question.options).toHaveLength(3);
    expect(question.options).toContain(question.answer);
  }
});

it('при перемешивании оставляет трудные карточки в начале очереди', () => {
  const cards = [makeCard('1'), rateCard(makeCard('2'), 'missed'), makeCard('3')];
  expect(createSession(cards, 'all', true).remaining[0]).toBe('2');
  expect(createSession(cards, 'difficult', true).remaining).toEqual(['2']);
});

it('переносит варианты и восстанавливает статистику только из резервной копии', () => {
  const cards = [rateCard(makeCard('1'), 'missed')];
  const exchange = prepareImport(exportCards(cards, false), [], () => 'exchange');
  expect(exchange.added[0]).toMatchObject({ attempts: 0, wrongAnswers: ['Ошибка 1', 'Ошибка 2'] });
  const backup = prepareImport(exportCards(cards, true), [], () => 'backup');
  expect(backup.added[0]).toMatchObject({ id: 'backup', attempts: 1, mistakes: 1 });
  expect(prepareImport(exportCards(cards, true), cards, () => 'duplicate')).toEqual({ added: [], duplicates: 1 });
});

it('выявляет номер некорректной карточки до изменения коллекции', () => {
  const json = JSON.stringify([makeCard('1'), { ...makeCard('2'), wrongAnswers: ['Правильно', 'Ошибка'] }]);
  expect(() => prepareImport(json, [], () => 'new')).toThrow('Карточка №2');
});
