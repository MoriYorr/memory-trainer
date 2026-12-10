// МОДУЛЬ: чтение и запись карточек в источнике данных.
// Сейчас источник — localStorage. Адаптер скрывает детали браузерного API от main.ts.
import type { Card } from './types';
import { CARD_LIMITS, validateWrongAnswers } from './trainer';

// Версия в ключе отделяет текущий формат данных от возможных будущих форматов.
export const STORAGE_KEY = 'memory-trainer:v1';

// Проверяет число попыток, ошибок или текущей серии.
// Счётчики не могут быть дробными, отрицательными или слишком большими для точных вычислений.
function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Проверяет текстовое поле карточки: его тип, максимальную длину и обязательность.
// Тема передаёт required=false, потому что карточка может быть без темы.
function isText(value: unknown, limit: number, required = true): value is string {
  return typeof value === 'string' && value.length <= limit && (!required || value.trim().length > 0);
}

// Проверяет неизвестное значение перед тем, как считать его объектом Card.
// Такая проверка нужна для данных из localStorage: они могли быть повреждены вручную.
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

// Создаёт адаптер над объектом с методами чтения и записи.
// Передаваемый storage делает модуль независимым от localStorage и позволяет подменить
// источник в тестах. Возвращаемый объект содержит операции и имитацию сбоя загрузки.
export function createCardStorage(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let failNextLoad = false;

  return {
    // Помечает следующую загрузку как неудачную. Сбой одноразовый, чтобы кнопка повтора
    // могла тут же успешно загрузить данные. Сами сохранённые карточки не удаляются.
    simulateNextFailure(): void {
      failNextLoad = true;
    },

    // Асинхронно загружает, разбирает и проверяет сохранённые карточки.
    // null означает «данных ещё нет» и позволяет main.ts подставить демо-набор.
    // При ошибке JSON или проверке записи метод отклоняет Promise с понятным сообщением.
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

    // Сохраняет весь массив одним JSON-значением. localStorage может выбросить ошибку,
    // например, если браузер запретил запись или закончилось место; её обработает main.ts.
    save(cards: Card[]): void {
      storage.setItem(STORAGE_KEY, JSON.stringify(cards));
    },
  };
}
