// МОДУЛЬ: проверка импортируемого JSON и подготовка экспортируемых файлов.
// Функции чистые: они не читают файлы сами и не меняют коллекцию в приложении.
import { createCard, normalize, validateInput } from './trainer';
import { isCard } from './storage';
import type { Card } from './types';

// Разбирает JSON, проверяет карточки и готовит список добавления.
// existing нужен для поиска повторов, createId передаёт способ создания ID.
// Если хотя бы одна строка файла некорректна, выбрасываем ошибку с её номером,
// чтобы вызывающая сторона не сохранила половину файла.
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

// Превращает карточки в красиво отформатированный JSON.
// Обычный набор содержит учебный материал; резервная копия дополнительно сохраняет прогресс.
export function exportCards(cards: Card[], backup: boolean): string {
  const data = backup ? cards : cards.map(({ question, answer, topic, wrongAnswers }) =>
    ({ question, answer, topic, wrongAnswers }));
  return JSON.stringify(backup ? { version: 1, cards: data } : data, null, 2);
}

