import type { Card } from './types';
import { CARD_LIMITS, validateWrongAnswers } from './trainer';

// Версия в ключе отделяет текущий формат данных от возможных будущих форматов.
export const STORAGE_KEY = 'memory-trainer:v1';

// Счётчики должны быть неотрицательными целыми числами в безопасном диапазоне JavaScript.
function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Проверяем тип, длину и обязательность текста в сохранённых записях.
function isText(value: unknown, limit: number, required = true): value is string {
  return typeof value === 'string' && value.length <= limit && (!required || value.trim().length > 0);
}

// Проверяем одну запись перед восстановлением из браузера или резервной копии.
export function isCard(raw: unknown): raw is Card {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const card = raw as Record<string, unknown>;
  // Старые записи без вариантов остаются совместимыми с прежним localStorage.
  if (typeof card.answer !== 'string') return false;
  try { validateWrongAnswers(card.wrongAnswers, card.answer); } catch { return false; }
  return isText(card.id, 100)
    && isText(card.question, CARD_LIMITS.question)
    && isText(card.answer, CARD_LIMITS.answer)
    && isText(card.topic, CARD_LIMITS.topic, false)
    && isCounter(card.attempts)
    && isCounter(card.mistakes)
    && isCounter(card.streak)
    && card.streak + card.mistakes <= card.attempts;
}

// Адаптер принимает только чтение и запись. В тестах его можно подключить к памяти.
export function createCardStorage(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let failNextLoad = false;

  return {
    // Следующая попытка загрузки завершится ошибкой, чтобы проверить восстановление через интерфейс.
    simulateNextFailure(): void {
      failNextLoad = true;
    },

    async load(): Promise<Card[] | null> {
      // Имитируем задержку источника, чтобы можно было увидеть состояние загрузки.
      await new Promise<void>(resolve => setTimeout(resolve, 450));
      if (failNextLoad) {
        failNextLoad = false;
        throw new Error('Источник карточек недоступен. Попробуй загрузить ещё раз.');
      }

      // Если ключа нет, приложение загружает демо. Сохранённый пустой массив остаётся пустым.
      const saved = storage.getItem(STORAGE_KEY);
      if (saved === null) return null;
      let raw: unknown;
      try {
        raw = JSON.parse(saved);
      } catch {
        throw new Error('Сохранённые карточки повреждены.');
      }
      // Проверяем все записи и уникальность ID до передачи коллекции интерфейсу.
      if (!Array.isArray(raw) || !raw.every(isCard) || new Set(raw.map(card => card.id)).size !== raw.length) {
        throw new Error('Сохранённые карточки повреждены.');
      }
      return raw;
    },

    // Сохраняем коллекцию одним JSON-значением. Ошибку записи обрабатывает вызывающий код.
    save(cards: Card[]): void {
      storage.setItem(STORAGE_KEY, JSON.stringify(cards));
    },
  };
}
