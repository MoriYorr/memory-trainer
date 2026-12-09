// Проверяем наличие обязательных элементов при обращении к разметке.
export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('В разметке нет элемента ' + id);
  return node as T;
}

// Присваиваем текст через textContent, чтобы введённые пользователем символы отображались как текст.
export function setText(id: string, value: string | number): void {
  element(id).textContent = String(value);
}
