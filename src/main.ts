// Точка входа. Здесь хранится состояние приложения и связываются DOM, тренировка и хранилище.
import './style.css';
import { createDemoCards } from './demo';
import { createCardStorage } from './storage';
import { createCard, createSession, editCard, findCards, getCardStatus, getProgress, rateCard, validateInput, normalize } from './trainer';
import { element, setText } from './dom';
import { setupExamView } from './exam-view';
import { setupExchangeView } from './exchange-view';
import type { Card, CardStatus, LoadState, Mode, Rating, Session } from './types';

// Передаём операции localStorage через адаптер, чтобы модуль хранения можно было тестировать отдельно.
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

// Коллекция хранится отдельно от состояния текущего экрана, формы и тренировки.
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

// Префикс оставляет отдельные значения для всех карточек и карточек без темы.
function topicKey(topic: string): string {
  return 'topic:' + normalize(topic);
}

// Оба режима тренировки используют один и тот же выбор темы.
function selectedCards(key: string): Card[] {
  return key === ALL_TOPICS ? cards : cards.filter(card => topicKey(card.topic) === key);
}

// При обновлении счётчиков восстанавливаем выбранную тему, если в ней ещё есть карточки.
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

// Общее уведомление используется для операций вне формы. Ошибки полей выводятся рядом с формой.
function showNotice(message: string, isError = false): void {
  const notice = element('notice');
  notice.textContent = message;
  notice.dataset.error = String(isError);
  notice.hidden = !message;
}

// Демо загружается при первом запуске. Сохранённая пустая коллекция остаётся пустой.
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

// Обновляем коллекцию на экране только после успешной записи в браузер.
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

// Перерисовываем выбранный раздел, сохраняя активную тренировку при переходе между вкладками.
function switchPage(next: 'practice' | 'cards'): void {
  page = next;
  render();
}

// Создаём новую очередь для выбранной темы или списка вопросов на повтор.
function start(mode: Mode, selection = selectedCards(practiceTopic.value)): void {
  const next = createSession(selection, mode, randomize.checked);
  if (next.remaining.length === 0) return;
  session = next;
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element('reveal-answer').focus();
}

// Очередь хранит ID, поэтому отображается актуальная версия карточки из коллекции.
function currentCard(): Card | undefined {
  return cards.find(card => card.id === session?.remaining[0]);
}

// Принимаем оценку после раскрытия ответа и сначала сохраняем изменённую карточку.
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

// Обновляем прогресс темы и показываем один из трёх этапов тренировки.
function renderPractice(): void {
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

// Для редактирования заполняем поля из карточки, для создания открываем пустую форму.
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

// Сбрасываем ID редактируемой карточки, поля и сообщение об ошибке.
function closeForm(): void {
  editingId = undefined;
  form.reset();
  setText('form-error', '');
  form.hidden = true;
}

// После удаления убираем идентификатор из активной очереди тренировки.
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

// Сначала выбираем тему, затем применяем поисковый запрос и фильтр по статусу.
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

// На время загрузки и при ошибке скрываем рабочие разделы. После загрузки показываем текущий раздел.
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

// Перед записью проверяем форму. При редактировании сохраняется ID, при создании генерируется новый.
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

// Навигация, форма и фильтры списка.
navPractice.addEventListener('click', () => switchPage('practice'));
navCards.addEventListener('click', () => switchPage('cards'));
element('start-add').addEventListener('click', () => { switchPage('cards'); openForm(); });
element('add-card').addEventListener('click', () => openForm());
element('cancel-form').addEventListener('click', () => { closeForm(); element('add-card').focus(); });
searchInput.addEventListener('input', renderList);
filterInput.addEventListener('change', renderList);
// Начало тренировки и повтор по выбранной теме.
element('start-all').addEventListener('click', () => start('all'));
element('start-difficult').addEventListener('click', () => start('difficult'));
element('result-all').addEventListener('click', () => start('all'));
element('result-difficult').addEventListener('click', () => start('difficult'));
// После раскрытия переносим фокус на оценку, чтобы тренировку можно было проходить с клавиатуры.
element('reveal-answer').addEventListener('click', () => {
  answerRevealed = true;
  renderPractice();
  element('rate-remembered').focus();
});
element('rate-remembered').addEventListener('click', () => rate('remembered'));
element('rate-missed').addEventListener('click', () => rate('missed'));
// Досрочное завершение очищает очередь. Уже записанные оценки сохраняются.
element('finish').addEventListener('click', () => {
  if (!session) return;
  session.remaining = [];
  answerRevealed = false;
  renderPractice();
  element('result-all').focus();
});
// Повтор и имитация сбоя проходят через тот же путь, что и обычная загрузка.
element('retry').addEventListener('click', () => { void loadCards(); });
element('simulate-error').addEventListener('click', () => {
  store.simulateNextFailure();
  void loadCards();
});

// При смене темы сбрасываем текущие проходы, чтобы вопросы не смешивались между темами.
practiceTopic.addEventListener('change', () => {
  session = null;
  examView.reset();
  answerRevealed = false;
  renderPractice();
});
libraryTopic.addEventListener('change', renderList);
// Для повтора берём ошибки последнего прохода и пропускаем карточки, которые уже удалены.
element('repeat-missed').addEventListener('click', () => {
  const missed = session?.missed ?? [];
  start('all', cards.filter(card => missed.includes(card.id)));
});


// Отдельные экраны получают доступ к актуальной подборке через функции, а импорт использует общий путь сохранения.
const examView = setupExamView(() => selectedCards(practiceTopic.value), () => practiceTopic.value !== ALL_TOPICS);
setupExchangeView(() => cards, () => selectedCards(libraryTopic.value), saveCards, () => {
  showNotice('');
  renderList();
});

void loadCards();
