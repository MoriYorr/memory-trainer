// МОДУЛЬ: общие помощники для обращения к HTML-разметке.
// Здесь нет бизнес-логики: модуль только находит элементы и задаёт текст.

// Ищет элемент по id и сообщает понятную ошибку, если id забыли добавить в index.html.
// Параметр T позволяет вызывающему коду указать точный тип элемента, например форму.
export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('В разметке нет элемента ' + id);
  return node as T;
}

// Задаёт пользователю обычный текст, а не HTML-разметку.
// Поэтому строки из карточек отображаются буквально и не исполняются как HTML.
export function setText(id: string, value: string | number): void {
  element(id).textContent = String(value);
}
