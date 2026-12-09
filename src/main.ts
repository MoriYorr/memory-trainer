import './style.css';
import { createDemoCards } from './demo';
import { createCardStorage } from './storage';
import { createCard, createSession, editCard, findCards, getCardStatus, getProgress, rateCard, validateInput } from './trainer';
import type { Card, CardStatus, LoadState, Mode, Rating, Session } from './types';

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error('В разметке нет элемента ' + id);
  return node as T;
}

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

let cards: Card[] = [];
let loadState: LoadState = { status: 'loading' };
let page: 'practice' | 'cards' = 'practice';
let session: Session | null = null;
let answerRevealed = false;
let editingId: string | undefined;

function setText(id: string, value: string | number): void {
  element(id).textContent = String(value);
}

function showNotice(message: string, isError = false): void {
  const notice = element('notice');
  notice.textContent = message;
  notice.dataset.error = String(isError);
  notice.hidden = !message;
}

async function loadCards(): Promise<void> {
  loadState = { status: 'loading' };
  render();

  try {
    cards = await store.load() ?? createDemoCards();
    session = null;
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

function switchPage(next: 'practice' | 'cards'): void {
  page = next;
  render();
}

function start(mode: Mode): void {
  const next = createSession(cards, mode);
  if (next.remaining.length === 0) return;
  session = next;
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element('reveal-answer').focus();
}

function currentCard(): Card | undefined {
  return cards.find(card => card.id === session?.remaining[0]);
}

function rate(rating: Rating): void {
  const card = currentCard();
  if (!session || !card || !answerRevealed) return;
  const updated = rateCard(card, rating);
  if (!saveCards(cards.map(item => item.id === card.id ? updated : item))) return;

  // Продвигаем сессию только после успешной записи оценки.
  session.remaining.shift();
  session.answered += 1;
  if (rating === 'remembered') session.remembered += 1;
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element(session.remaining.length ? 'reveal-answer' : 'result-all').focus();
}

function renderPractice(): void {
  const progress = getProgress(cards);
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
  element('start-all').hidden = cards.length === 0;
  element('start-difficult').hidden = cards.length === 0;
  element('start-add').hidden = cards.length > 0;
  element<HTMLButtonElement>('start-difficult').disabled = progress.difficult === 0;
  element<HTMLButtonElement>('result-difficult').disabled = progress.difficult === 0;
  element<HTMLButtonElement>('result-all').disabled = cards.length === 0;

  let hint = 'Начни со всех карточек или сосредоточься на трудных.';
  if (!cards.length) hint = 'Создай первую карточку, чтобы начать тренировку.';
  else if (!progress.difficult) hint = 'Трудных карточек пока нет. Они появятся после выбора «Не помню».';
  setText('start-hint', hint);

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

function openForm(card?: Card): void {
  editingId = card?.id;
  setText('form-title', card ? 'Редактировать карточку' : 'Новая карточка');
  questionInput.value = card?.question ?? '';
  answerInput.value = card?.answer ?? '';
  topicInput.value = card?.topic ?? '';
  setText('form-error', '');
  form.hidden = false;
  questionInput.focus();
}

function closeForm(): void {
  editingId = undefined;
  form.reset();
  setText('form-error', '');
  form.hidden = true;
}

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

function renderList(): void {
  const filter = filterInput.value as CardStatus | 'all';
  const visible = findCards(cards, searchInput.value, filter);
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

form.addEventListener('submit', event => {
  event.preventDefault();
  setText('form-error', '');
  try {
    const input = validateInput({ question: questionInput.value, answer: answerInput.value, topic: topicInput.value }, cards, editingId);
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

navPractice.addEventListener('click', () => switchPage('practice'));
navCards.addEventListener('click', () => switchPage('cards'));
element('start-add').addEventListener('click', () => { switchPage('cards'); openForm(); });
element('add-card').addEventListener('click', () => openForm());
element('cancel-form').addEventListener('click', () => { closeForm(); element('add-card').focus(); });
searchInput.addEventListener('input', renderList);
filterInput.addEventListener('change', renderList);
element('start-all').addEventListener('click', () => start('all'));
element('start-difficult').addEventListener('click', () => start('difficult'));
element('result-all').addEventListener('click', () => start('all'));
element('result-difficult').addEventListener('click', () => start('difficult'));
element('reveal-answer').addEventListener('click', () => {
  answerRevealed = true;
  renderPractice();
  element('rate-remembered').focus();
});
element('rate-remembered').addEventListener('click', () => rate('remembered'));
element('rate-missed').addEventListener('click', () => rate('missed'));
element('finish').addEventListener('click', () => {
  if (!session) return;
  session.remaining = [];
  answerRevealed = false;
  renderPractice();
  element('result-all').focus();
});
element('retry').addEventListener('click', () => { void loadCards(); });
element('simulate-error').addEventListener('click', () => {
  store.simulateNextFailure();
  void loadCards();
});

void loadCards();
