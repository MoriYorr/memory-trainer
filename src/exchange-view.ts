import { element, setText } from './dom';
import { exportCards, prepareImport } from './exchange';
import type { Card } from './types';

// Подключает элементы импорта и экспорта к текущей коллекции и общему способу сохранения.
export function setupExchangeView(
  getCards: () => Card[],
  getSelection: () => Card[],
  saveCards: (cards: Card[]) => boolean,
  onImported: () => void,
): void {
  const importFile = element<HTMLInputElement>('import-file');
  let pendingImport: ReturnType<typeof prepareImport> | null = null;

  // Создаём временную ссылку для скачивания JSON и освобождаем URL после запуска скачивания.
  function download(backup: boolean): void {
    const data = exportCards(backup ? getCards() : getSelection(), backup);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = backup ? 'memory-trainer-backup.json' : 'memory-trainer-cards.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Кнопка подтверждения появляется, если предпросмотр нашёл новые карточки.
  function previewImport(): void {
    const button = element('import-confirm');
    button.hidden = !pendingImport?.added.length;
    if (pendingImport) {
      setText('import-summary', 'Добавится: ' + pendingImport.added.length
        + '. Будет пропущено повторов: ' + pendingImport.duplicates + '.');
    }
  }

  element('export-set').addEventListener('click', () => download(false));
  element('export-backup').addEventListener('click', () => download(true));
  let importText = '';
  // Если пользователь выбрал другой файл, игнорируем результат предыдущего чтения.
  let importRequest = 0;
  // Файл читается асинхронно. На этом этапе показываем результат проверки без записи карточек.
  importFile.addEventListener('change', async () => {
    const request = ++importRequest;
    pendingImport = null;
    previewImport();
    const file = importFile.files?.[0];
    setText('import-summary', file ? 'Читаем файл…' : '');
    if (!file) return;
    try {
      const content = await file.text();
      if (request !== importRequest) return;
      importText = content;
      pendingImport = prepareImport(content, getCards(), () => crypto.randomUUID());
      previewImport();
    } catch (error) {
      if (request !== importRequest) return;
      setText('import-summary', error instanceof Error ? error.message : 'Не удалось прочитать набор.');
    }
  });
  // Сохраняем весь проверенный набор за одну операцию после подтверждения.
  element('import-confirm').addEventListener('click', () => {
    if (!pendingImport) return;
    // За время предпросмотра коллекция могла измениться. Сверяем дубликаты повторно.
    const next = prepareImport(importText, getCards(), () => crypto.randomUUID());
    if (!next.added.length) {
      pendingImport = next;
      previewImport();
      return;
    }
    if (!saveCards([...getCards(), ...next.added])) return;
    pendingImport = null;
    importFile.value = '';
    previewImport();
    setText('import-summary', 'Добавлено: ' + next.added.length + '. Пропущено: ' + next.duplicates + '.');
    onImported();
  });
}
