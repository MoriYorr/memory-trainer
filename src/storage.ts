import type { Card } from './types';
import { CARD_LIMITS, validateWrongAnswers } from './trainer';

export const STORAGE_KEY = 'memory-trainer:v1';

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown, limit: number, required = true): value is string {
  return typeof value === 'string' && value.length <= limit && (!required || value.trim().length > 0);
}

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

export function createCardStorage(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let failNextLoad = false;

  return {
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

      const saved = storage.getItem(STORAGE_KEY);
      if (saved === null) return null;
      let raw: unknown;
      try {
        raw = JSON.parse(saved);
      } catch {
        throw new Error('Сохранённые карточки повреждены.');
      }
      if (!Array.isArray(raw) || !raw.every(isCard) || new Set(raw.map(card => card.id)).size !== raw.length) {
        throw new Error('Сохранённые карточки повреждены.');
      }
      return raw;
    },

    save(cards: Card[]): void {
      storage.setItem(STORAGE_KEY, JSON.stringify(cards));
    },
  };
}
