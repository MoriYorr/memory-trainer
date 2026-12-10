// МОДУЛЬ: обработчики интерфейса для импорта и экспорта JSON.
// Сами правила формата находятся в exchange.ts; этот модуль работает с кнопками,
// выбором файла, предпросмотром, подтверждением и скачиванием.
import { element, setText } from './dom';
import { exportCards, prepareImport } from './exchange';
import type { Card } from './types';

// Подключает секцию обмена к приложению через функции-параметры.
// getCards/getSelection читают текущие данные, saveCards сохраняет новые,
// onImported просит основное приложение обновить экран после успешного импорта.
export function setupExchangeView(
  getCards: () => Card[],
  getSelection: () => Card[],
  saveCards: (cards: Card[]) => boolean,
  onImported: () => void,
): void {
  const importFile = element<HTMLInputElement>('import-file');
  let pendingImport: ReturnType<typeof prepareImport> | null = null;

  // Готовит JSON и скачивает его как файл.
  // backup=false выгружает выбранный набор без статистики; backup=true сохраняет
  // все карточки вместе с учебным прогрессом для полного восстановления.
  function download(backup: boolean): void {
    const data = exportCards(backup ? getCards() : getSelection(), backup);
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = backup ? 'memory-trainer-backup.json' : 'memory-trainer-cards.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Обновляет предварительное сообщение после выбора файла или изменения данных.
  // Подтвердить импорт можно только тогда, когда найдены новые карточки.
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
  // Номер запроса позволяет отбросить результат чтения предыдущего файла,
  // если пользователь успел выбрать другой файл раньше завершения чтения.
  let importRequest = 0;
  // При выборе файла читаем его асинхронно и готовим предпросмотр.
  // Коллекция пока не меняется: запись будет только после отдельного нажатия кнопки.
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
  // Повторно проверяет файл и сохраняет добавленные карточки после подтверждения.
  // Повторная проверка нужна, потому что во время предпросмотра коллекция могла измениться.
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
