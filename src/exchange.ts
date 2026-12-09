import { createCard, normalize, validateInput } from './trainer';
import { isCard } from './storage';
import type { Card } from './types';

// Сначала проверяем весь файл, затем интерфейс записывает набор одним действием.
export function prepareImport(json: string, existing: Card[], createId: () => string) {
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { throw new Error('Файл содержит некорректный JSON.'); }
  // Обычный набор переносит учебный материал. Версионированная копия может содержать статистику.
  const backup = raw && typeof raw === 'object' && 'version' in raw && raw.version === 1 && 'cards' in raw ? raw : null;
  const records = backup ? backup.cards : raw;
  if (!Array.isArray(records)) throw new Error('В JSON ожидается массив карточек или резервная копия версии 1.');
  // Запоминаем нормализованные вопросы из коллекции и из уже принятых записей файла.
  const known = new Set(existing.map(card => normalize(card.question)));
  const added: Card[] = [];
  let duplicates = 0;
  for (const [index, record] of records.entries()) {
    try {
      if (!record || typeof record.question !== 'string' || typeof record.answer !== 'string'
        || (record.topic !== undefined && typeof record.topic !== 'string')) {
        throw new Error('Ожидаются текстовые вопрос, ответ и необязательная тема.');
      }
      if (backup && !isCard(record)) throw new Error('Некорректная карточка в резервной копии.');
      const input = validateInput({
        question: record.question, answer: record.answer, topic: record.topic ?? '',
        wrongAnswers: record.wrongAnswers,
      }, []);
      const key = normalize(input.question);
      if (known.has(key)) {
        duplicates++;
        continue;
      }
      known.add(key);
      const card = createCard(input, createId());
      // Копия переносит прогресс новых карточек, ID генерируем для текущего браузера.
      if (backup) {
        card.attempts = record.attempts;
        card.mistakes = record.mistakes;
        card.streak = record.streak;
      }
      added.push(card);
    } catch (error) {
      throw new Error('Карточка №' + (index + 1) + '. ' + (error instanceof Error ? error.message : String(error)));
    }
  }
  return { added, duplicates };
}

// Общий формат для обмена наборами. Резервная копия также содержит счётчики.
export function exportCards(cards: Card[], backup: boolean): string {
  const data = backup ? cards : cards.map(({ question, answer, topic, wrongAnswers }) =>
    ({ question, answer, topic, wrongAnswers }));
  return JSON.stringify(backup ? { version: 1, cards: data } : data, null, 2);
}

