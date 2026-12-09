import { afterEach, expect, it, vi } from 'vitest';
import { createCardStorage, STORAGE_KEY } from '../src/storage';
import { createCard } from '../src/trainer';

function storageInMemory() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

afterEach(() => vi.useRealTimers());

it('восстанавливает сохранённые карточки и отличает пустую подборку от первого запуска', async () => {
  vi.useFakeTimers();
  const storage = storageInMemory();
  const store = createCardStorage(storage);
  const load = async () => {
    const result = createCardStorage(storage).load();
    await vi.advanceTimersByTimeAsync(450);
    return result;
  };

  expect(await load()).toBeNull();

  const card = createCard({ question: 'Вопрос', answer: 'Ответ', topic: '' }, 'card1');
  store.save([card]);
  expect(await load()).toEqual([card]);

  store.save([]);
  expect(await load()).toEqual([]);
});

it('воспроизводит ровно один отказ и сохраняет данные для повторной попытки', async () => {
  vi.useFakeTimers();
  const store = createCardStorage(storageInMemory());
  store.save([]);
  store.simulateNextFailure();

  const failed = expect(store.load()).rejects.toThrow('Источник карточек недоступен');
  await vi.advanceTimersByTimeAsync(450);
  await failed;

  const retry = expect(store.load()).resolves.toEqual([]);
  await vi.advanceTimersByTimeAsync(450);
  await retry;
});

it('отклоняет повреждённую запись без изменения сохранённых данных', async () => {
  vi.useFakeTimers();
  const storage = storageInMemory();
  const damaged = '[{"id":"card1","question":"Вопрос","answer":42}]';
  storage.setItem(STORAGE_KEY, damaged);

  const result = expect(createCardStorage(storage).load()).rejects.toThrow('повреждены');
  await vi.advanceTimersByTimeAsync(450);
  await result;
  expect(storage.getItem(STORAGE_KEY)).toBe(damaged);
});
