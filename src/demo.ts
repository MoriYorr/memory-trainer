import { createCard } from './trainer';

// Создаём стартовый набор для первого запуска приложения.
export function createDemoCards() {
  // Одна учебная тема содержит три готовых вопроса для демонстрации экзамена.
  const examples = [
    { question: 'Что возвращает async-функция?', answer: 'Promise. Даже простой return 42 становится успешно выполненным Promise со значением 42.', topic: 'Асинхронность', wrongAnswers: ['Значение без обёртки', 'Объект Response'] },
    { question: 'Что делает await с Promise?', answer: 'Приостанавливает выполнение async-функции до завершения Promise.', topic: 'Асинхронность', wrongAnswers: ['Блокирует весь поток до перезагрузки', 'Запускает Promise повторно'] },
    { question: 'Как обработать отклонение Promise рядом с await?', answer: 'Поместить await внутрь try и обработать ошибку в catch.', topic: 'Асинхронность', wrongAnswers: ['Объявить переменную через const', 'Добавить finally без catch'] },
    { question: 'Когда response.ok равен true?', answer: 'Когда код HTTP-ответа находится в диапазоне от 200 до 299.', topic: 'HTTP' },
    { question: 'Чем map отличается от filter?', answer: 'map преобразует каждый элемент, а filter оставляет только элементы, прошедшие проверку.', topic: 'Коллекции' },
    { question: 'Меняет ли sort() исходный массив?', answer: 'Да. Чтобы сохранить исходный порядок, сначала сделай копию: [...items].sort(...).', topic: 'Коллекции' },
    { question: 'Что делает проверка typeof в if?', answer: 'TypeScript уточняет тип переменной внутри ветки, где проверка выполнена.', topic: 'Типизация' },
    { question: 'Зачем нужен интерфейс BookSource?', answer: 'Он задаёт контракт load(). Загрузчик может работать с API или тестовым источником через один и тот же метод.', topic: 'Модульность' },
  ];
  return examples.map((card, index) => createCard(card, 'demo-' + (index + 1)));
}
