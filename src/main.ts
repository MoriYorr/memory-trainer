// МОДУЛЬ: точка входа приложения.
// Здесь связываются экран, бизнес-правила, мини-экзамен, JSON-обмен и localStorage.
// Основные функции этого файла обновляют состояние и просят интерфейс перерисоваться.
import './style.css';
import { createDemoCards } from './demo';
import { createCardStorage } from './storage';
import { createCard, createSession, editCard, findCards, getCardStatus, getProgress, rateCard, validateInput, normalize } from './trainer';
import { element, setText } from './dom';
import { setupExamView } from './exam-view';
import { setupExchangeView } from './exchange-view';
import type { Card, CardStatus, LoadState, Mode, Rating, Session } from './types';

// Подключаем браузерное хранилище к адаптеру из storage.ts.
// Сам модуль хранения не обращается к глобальному localStorage напрямую.
const store = createCardStorage({
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
});
const statusLabels: Record<CardStatus, string> = {
  new: 'Новая',
  learning: 'В процессе',
  difficult: 'Трудная',
  mastered: 'Выучена',
};

const form = element<HTMLFormElement>('card-form');
const questionInput = element<HTMLTextAreaElement>('field-question');
const answerInput = element<HTMLTextAreaElement>('field-answer');
const topicInput = element<HTMLInputElement>('field-topic');
const searchInput = element<HTMLInputElement>('search');
const filterInput = element<HTMLSelectElement>('filter');
const cardList = element('card-list');
const cardTemplate = element<HTMLTemplateElement>('card-template');
const navPractice = element<HTMLButtonElement>('nav-practice');
const navCards = element<HTMLButtonElement>('nav-cards');

// Основное состояние приложения.
// cards — постоянные карточки в памяти; loadState — состояние загрузки;
// page — открытая вкладка; session и answerRevealed — текущая тренировка;
// editingId определяет, редактируем ли карточку или создаём новую.
let cards: Card[] = [];
let loadState: LoadState = { status: 'loading' };
let page: 'practice' | 'cards' = 'practice';
let session: Session | null = null;
let answerRevealed = false;
let editingId: string | undefined;
const practiceTopic = element<HTMLSelectElement>('practice-topic');
const libraryTopic = element<HTMLSelectElement>('library-topic');
const randomize = element<HTMLInputElement>('randomize');
const wrongFirst = element<HTMLTextAreaElement>('wrong-first');
const wrongSecond = element<HTMLTextAreaElement>('wrong-second');
const ALL_TOPICS = '*';

// Делает ключ темы однозначным для select и поиска карточек.
// Префикс отличает тему «*» от специального значения «Все темы».
function topicKey(topic: string): string {
  return 'topic:' + normalize(topic);
}

// Возвращает карточки темы по ключу из выпадающего списка.
// Специальный ключ ALL_TOPICS означает, что фильтр по теме не применяется.
function selectedCards(key: string): Card[] {
  return key === ALL_TOPICS ? cards : cards.filter(card => topicKey(card.topic) === key);
}

// Перестраивает варианты выпадающего списка тем.
// Для каждой темы показывает счётчики прогресса и пытается сохранить текущий выбор.
function renderTopics(select: HTMLSelectElement): void {
  const selected = select.value;
  const topics = new Map<string, string>();
  for (const card of cards) {
    const key = topicKey(card.topic);
    if (!topics.has(key)) topics.set(key, card.topic || 'Без темы');
  }
  const options = [...topics].sort((left, right) => left[1].localeCompare(right[1], 'ru'));
  select.replaceChildren(new Option('Все темы', ALL_TOPICS));
  for (const [key, label] of options) {
    const progress = getProgress(selectedCards(key));
    select.add(new Option(label + ' — ' + progress.mastered + '/' + progress.total
      + ' выучено, ' + progress.difficult + ' трудных', key));
  }
  if (topics.has(selected)) select.value = selected;
}

// Показывает или скрывает общее уведомление над основным экраном.
// Ошибки заполнения карточки вместо этого выводятся рядом с соответствующими полями.
function showNotice(message: string, isError = false): void {
  const notice = element('notice');
  notice.textContent = message;
  notice.dataset.error = String(isError);
  notice.hidden = !message;
}

// Загружает сохранённые карточки и обновляет состояние экрана.
// Если сохранений нет, подставляет демо; если произошла ошибка, оставляет кнопку повтора.
async function loadCards(): Promise<void> {
  loadState = { status: 'loading' };
  render();

  try {
    cards = await store.load() ?? createDemoCards();
    session = null;
    examView.reset();
    answerRevealed = false;
    closeForm();
    showNotice('');
    loadState = { status: 'ready' };
  } catch (error) {
    loadState = {
      status: 'error',
      message: error instanceof Error ? error.message : 'Не удалось загрузить карточки.',
    };
  }
  render();
}

// Сохраняет новую версию коллекции, а затем заменяет её в памяти.
// Возвращает false при отказе браузерного хранилища, чтобы вызывающая функция
// не продолжала действие, которое пользователь может считать сохранённым.
function saveCards(next: Card[]): boolean {
  try {
    store.save(next);
    cards = next;
    return true;
  } catch {
    showNotice('Не удалось сохранить данные в браузере. Попробуй ещё раз.', true);
    return false;
  }
}

// Переключает вкладку на тренировку или библиотеку карточек.
// Сама сессия не удаляется, поэтому пользователь может вернуться к незавершённой тренировке.
function switchPage(next: 'practice' | 'cards'): void {
  page = next;
  render();
}

// Создаёт новую очередь тренировочных карточек и открывает первый вопрос.
// selection позволяет повторить отдельный список ошибок, а по умолчанию берётся выбранная тема.
function start(mode: Mode, selection = selectedCards(practiceTopic.value)): void {
  const next = createSession(selection, mode, randomize.checked);
  if (next.remaining.length === 0) return;
  session = next;
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element('reveal-answer').focus();
}

// Находит текущую карточку по первому ID в очереди.
// Очередь хранит ID, а не копии объектов, чтобы после редактирования показывались свежие данные.
function currentCard(): Card | undefined {
  return cards.find(card => card.id === session?.remaining[0]);
}

// Сохраняет самооценку и переводит тренировку к следующей карточке.
// Оценка принимается только после раскрытия ответа; очередь двигается после успешного сохранения.
function rate(rating: Rating): void {
  const card = currentCard();
  if (!session || !card || !answerRevealed) return;
  const updated = rateCard(card, rating);
  if (!saveCards(cards.map(item => item.id === card.id ? updated : item))) return;

  // Продвигаем сессию только после успешной записи оценки.
  session.remaining.shift();
  session.answered += 1;
  if (rating === 'remembered') session.remembered += 1;
  else session.missed.push(card.id);
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element(session.remaining.length ? 'reveal-answer' : 'result-all').focus();
}

// Перерисовывает тренировку и показатели выбранной темы.
// В зависимости от состояния показывает старт, текущую карточку или итог прохода.
function renderPractice(): void {
  // Сначала обновляем темы и общий прогресс, чтобы боковая панель отражала новые данные.
  renderTopics(practiceTopic);
  const progress = getProgress(selectedCards(practiceTopic.value));
  examView.refresh();
  setText('total-cards', progress.total);
  setText('mastered-cards', progress.mastered);
  setText('difficult-cards', progress.difficult);
  setText('total-attempts', progress.attempts);
  setText('mastery-percent', progress.percent + '%');
  const ring = element('mastery-progress');
  ring.style.setProperty('--completed', progress.percent + '%');
  ring.setAttribute('aria-valuenow', String(progress.percent));

  // Переключаем панели в зависимости от того, идёт ли тренировка и остались ли карточки.
  const card = currentCard();
  element('start-panel').hidden = session !== null;
  element('study-panel').hidden = !card;
  element('result-panel').hidden = session === null || !!card;
  element('start-all').hidden = progress.total === 0;
  element('start-difficult').hidden = progress.total === 0;
  element('start-add').hidden = cards.length > 0;
  element<HTMLButtonElement>('start-difficult').disabled = progress.difficult === 0;
  element<HTMLButtonElement>('result-difficult').disabled = progress.difficult === 0;
  element<HTMLButtonElement>('result-all').disabled = progress.total === 0;

  let hint = 'Начни со всех карточек или сосредоточься на трудных.';
  if (!cards.length) hint = 'Создай первую карточку, чтобы начать тренировку.';
  else if (!progress.difficult) hint = 'Трудных карточек пока нет. Они появятся после выбора «Не помню».';
  setText('start-hint', hint);

  element('repeat-missed').hidden = !session?.missed.some(id => cards.some(card => card.id === id));
  if (session && card) {
    const total = session.answered + session.remaining.length;
    setText('study-step', (session.answered + 1) + ' из ' + total);
    setText('study-topic', card.topic || 'Без темы');
    setText('study-question', card.question);
    setText('study-answer', answerRevealed ? card.answer : '');
    const meter = element<HTMLProgressElement>('study-progress');
    meter.max = total;
    meter.value = session.answered;
    element('study-answer-box').hidden = !answerRevealed;
    element('rating-actions').hidden = !answerRevealed;
    element('reveal-answer').hidden = answerRevealed;
  } else if (session) {
    setText('result-summary', session.answered
      ? 'Вспомнил: ' + session.remembered + ' из ' + session.answered + '. Не вспомнил: ' + (session.answered - session.remembered) + '.'
      : 'В этой тренировке пока нет оценок.');
  }
}

// Открывает форму добавления или редактирования.
// При редактировании заполняет поля текущими значениями, чтобы пользователь менял только нужное.
function openForm(card?: Card): void {
  editingId = card?.id;
  setText('form-title', card ? 'Редактировать карточку' : 'Новая карточка');
  questionInput.value = card?.question ?? '';
  answerInput.value = card?.answer ?? '';
  topicInput.value = card?.topic ?? '';
  wrongFirst.value = card?.wrongAnswers?.[0] ?? '';
  wrongSecond.value = card?.wrongAnswers?.[1] ?? '';
  element<HTMLDetailsElement>('wrong-answers').open = !!card?.wrongAnswers;
  setText('form-error', '');
  form.hidden = false;
  questionInput.focus();
}

// Закрывает форму и возвращает её к чистому состоянию для следующего открытия.
function closeForm(): void {
  editingId = undefined;
  form.reset();
  setText('form-error', '');
  form.hidden = true;
}

// Удаляет карточку после подтверждения пользователя.
// Также убирает её ID из очереди тренировки и закрывает форму, если удаляется редактируемая запись.
function removeCard(card: Card): void {
  if (!window.confirm('Удалить карточку и её прогресс?')) return;
  if (!saveCards(cards.filter(item => item.id !== card.id))) return;
  if (editingId === card.id) closeForm();
  if (session?.remaining.includes(card.id)) {
    if (session.remaining[0] === card.id) answerRevealed = false;
    session.remaining = session.remaining.filter(id => id !== card.id);
  }
  showNotice('Карточка удалена.');
  render();
}

// Формирует библиотеку карточек для текущих настроек темы, поиска и статуса.
// Карточки строятся из HTML-шаблона, а значения пользователя вставляются как текст.
function renderList(): void {
  const filter = filterInput.value as CardStatus | 'all';
  renderTopics(libraryTopic);
  const visible = findCards(selectedCards(libraryTopic.value), searchInput.value, filter);
  // Собираем карточки вне страницы и обновляем список одним действием.
  const items = document.createDocumentFragment();

  for (const card of visible) {
    const node = cardTemplate.content.cloneNode(true) as DocumentFragment;
    const topic = node.querySelector<HTMLElement>('.item-topic')!;
    const badge = node.querySelector<HTMLElement>('.badge')!;
    const status = getCardStatus(card);
    topic.textContent = card.topic || 'Без темы';
    badge.textContent = statusLabels[status];
    badge.dataset.status = status;
    node.querySelector('.item-question')!.textContent = card.question;
    node.querySelector('.item-answer')!.textContent = card.answer;
    node.querySelector('.edit-card')!.addEventListener('click', () => openForm(card));
    node.querySelector('.delete-card')!.addEventListener('click', () => removeCard(card));
    items.append(node);
  }

  cardList.replaceChildren(items);
  if (!cards.length) setText('list-summary', 'Карточек пока нет. Добавь первую.');
  else if (!visible.length) setText('list-summary', 'По этим условиям ничего не найдено.');
  else setText('list-summary', 'Показано ' + visible.length + ' из ' + cards.length);
}

// Главный рендер приложения.
// Сначала обрабатывает состояния загрузки и ошибки; в готовом состоянии показывает
// нужную вкладку и вызывает её узкий рендер — тренировки или библиотеки.
function render(): void {
  const ready = loadState.status === 'ready';
  element('app').hidden = !ready;
  element('load-screen').hidden = ready;
  navPractice.disabled = !ready;
  navCards.disabled = !ready;

  if (loadState.status === 'loading') {
    setText('load-title', 'Загружаем карточки');
    setText('load-message', 'Подождите немного.');
    element('retry').hidden = true;
    return;
  }
  if (loadState.status === 'error') {
    setText('load-title', 'Загрузка не удалась');
    setText('load-message', loadState.message);
    element('retry').hidden = false;
    return;
  }

  navPractice.setAttribute('aria-pressed', String(page === 'practice'));
  navCards.setAttribute('aria-pressed', String(page === 'cards'));
  element('practice-screen').hidden = page !== 'practice';
  element('cards-screen').hidden = page !== 'cards';
  if (page === 'practice') renderPractice();
  else renderList();
}

// Обработчик отправки формы карточки.
// Проверяет поля, создаёт или обновляет запись, сохраняет коллекцию и показывает результат.
form.addEventListener('submit', event => {
  event.preventDefault();
  setText('form-error', '');
  try {
    const variants = [wrongFirst.value, wrongSecond.value];
    const input = validateInput({
      question: questionInput.value, answer: answerInput.value, topic: topicInput.value,
      wrongAnswers: variants.some(value => value.trim()) ? variants : undefined,
    }, cards, editingId);
    const previous = cards.find(card => card.id === editingId);
    const updated = previous ? editCard(previous, input) : createCard(input, crypto.randomUUID());
    const next = previous ? cards.map(card => card.id === previous.id ? updated : card) : [...cards, updated];
    if (!saveCards(next)) return;
    if (previous?.id === currentCard()?.id) answerRevealed = false;
    closeForm();
    showNotice(previous ? 'Карточка обновлена.' : 'Карточка добавлена.');
    renderList();
    element('add-card').focus();
  } catch (error) {
    setText('form-error', error instanceof Error ? error.message : 'Не удалось сохранить карточку.');
  }
});

// Обработчики навигации и формы.
// Каждое событие вызывает небольшую функцию выше, чтобы правила интерфейса не дублировались.
navPractice.addEventListener('click', () => switchPage('practice'));
navCards.addEventListener('click', () => switchPage('cards'));
element('start-add').addEventListener('click', () => { switchPage('cards'); openForm(); });
element('add-card').addEventListener('click', () => openForm());
element('cancel-form').addEventListener('click', () => { closeForm(); element('add-card').focus(); });
searchInput.addEventListener('input', renderList);
filterInput.addEventListener('change', renderList);
// Кнопки запускают новую тренировку: по всем карточкам или только по трудным.
element('start-all').addEventListener('click', () => start('all'));
element('start-difficult').addEventListener('click', () => start('difficult'));
element('result-all').addEventListener('click', () => start('all'));
element('result-difficult').addEventListener('click', () => start('difficult'));
// После показа ответа переносим фокус на оценку — это помогает проходить тренировку клавиатурой.
element('reveal-answer').addEventListener('click', () => {
  answerRevealed = true;
  renderPractice();
  element('rate-remembered').focus();
});
element('rate-remembered').addEventListener('click', () => rate('remembered'));
element('rate-missed').addEventListener('click', () => rate('missed'));
// Кнопка завершения очищает оставшуюся очередь, но не отменяет оценки, уже сохранённые в карточках.
element('finish').addEventListener('click', () => {
  if (!session) return;
  session.remaining = [];
  answerRevealed = false;
  renderPractice();
  element('result-all').focus();
});
// Повторная загрузка использует тот же loadCards, что и первый запуск.
// Кнопка демонстрации сначала помечает загрузку как неудачную, затем запускает этот путь.
element('retry').addEventListener('click', () => { void loadCards(); });
element('simulate-error').addEventListener('click', () => {
  store.simulateNextFailure();
  void loadCards();
});

// Смена темы завершает текущий проход и экзамен, чтобы в очереди не остались карточки старой темы.
practiceTopic.addEventListener('change', () => {
  session = null;
  examView.reset();
  answerRevealed = false;
  renderPractice();
});
libraryTopic.addEventListener('change', renderList);
// Повторяет ошибки последней тренировки. Перед запуском убираем ID карточек,
// которые могли быть удалены после завершения прохода.
element('repeat-missed').addEventListener('click', () => {
  const missed = session?.missed ?? [];
  start('all', cards.filter(card => missed.includes(card.id)));
});


// Подключаем самостоятельные модули экзамена и обмена JSON.
// Импорт сохраняет данные через saveCards, как и форма, а затем обновляет библиотеку.
const examView = setupExamView(() => selectedCards(practiceTopic.value), () => practiceTopic.value !== ALL_TOPICS);
setupExchangeView(() => cards, () => selectedCards(libraryTopic.value), saveCards, () => {
  showNotice('');
  renderList();
});

void loadCards();
