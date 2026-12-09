import './style.css';
import { createDemoCards } from './demo';
import { createCardStorage } from './storage';
import { createCard, createSession, editCard, findCards, getCardStatus, getProgress, rateCard, validateInput, normalize, shuffle } from './trainer';
import { exportCards, prepareImport } from './exchange';
import { createExam, getExamAvailability, MIN_EXAM_CARDS } from './exam';
import type { ExamQuestion } from './exam';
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
const practiceTopic = element<HTMLSelectElement>('practice-topic');
const libraryTopic = element<HTMLSelectElement>('library-topic');
const randomize = element<HTMLInputElement>('randomize');
const wrongFirst = element<HTMLTextAreaElement>('wrong-first');
const wrongSecond = element<HTMLTextAreaElement>('wrong-second');
const importFile = element<HTMLInputElement>('import-file');
let pendingImport: ReturnType<typeof prepareImport> | null = null;
let exam: { questions: ExamQuestion[]; answers: string[] } | null = null;

const ALL_TOPICS = '*';

// Префикс оставляет отдельные значения для всех карточек и карточек без темы.
function topicKey(topic: string): string {
  return 'topic:' + normalize(topic);
}

function selectedCards(key: string): Card[] {
  return key === ALL_TOPICS ? cards : cards.filter(card => topicKey(card.topic) === key);
}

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

// Экзамен ведёт свои ответы в памяти и не меняет статистику самооценки.
function renderExam(): void {
  const availability = getExamAvailability(selectedCards(practiceTopic.value));
  const available = practiceTopic.value !== ALL_TOPICS && availability.ready;
  const startButton = element<HTMLButtonElement>('exam-start');
  startButton.hidden = !!exam;
  startButton.disabled = !available;
  const question = exam?.questions[exam.answers.length];
  const title = element('exam-question');
  title.hidden = !question;
  title.textContent = question?.question ?? '';
  const options = element('exam-options');
  options.replaceChildren();
  const review = element('exam-review');
  review.replaceChildren();
  review.hidden = true;
  element('exam-close').hidden = !exam;
  element('exam-repeat').hidden = true;

  if (!exam) {
    const coverage = availability.candidates.length + ' из ' + selectedCards(practiceTopic.value).length
      + ' карточек с вариантами.';
    let message = 'Выбери тему для экзамена.';
    if (practiceTopic.value !== ALL_TOPICS) {
      message = coverage;
      if (availability.remaining) message += ' Осталось выучить: ' + availability.remaining + '.';
      if (availability.candidates.length < MIN_EXAM_CARDS) message += ' Нужно хотя бы три карточки с вариантами.';
    }
    setText('exam-status', message);
    return;
  }

  if (question) {
    setText('exam-status', 'Вопрос ' + (exam.answers.length + 1) + ' из ' + exam.questions.length);
    for (const option of question.options) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'secondary';
      button.textContent = option;
      button.addEventListener('click', () => {
        if (!exam || exam.questions[exam.answers.length] !== question) return;
        exam.answers.push(option);
        renderExam();
        element(exam.answers.length === exam.questions.length ? 'exam-title' : 'exam-question').focus();
      });
      options.append(button);
    }
    return;
  }

  const incorrect = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
  setText('exam-status', 'Результат: ' + (exam.questions.length - incorrect.length) + ' из ' + exam.questions.length);
  review.hidden = false;
  exam.questions.forEach((item, index) => {
    const line = document.createElement('li');
    const chosen = exam?.answers[index];
    line.textContent = item.question + ' — правильный ответ: ' + item.answer
      + (chosen !== item.answer ? '. Твой ответ: ' + chosen : ' ✓');
    review.append(line);
  });
  element('exam-repeat').hidden = incorrect.length === 0;
}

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
    exam = null;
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

function start(mode: Mode, selection = selectedCards(practiceTopic.value)): void {
  const next = createSession(selection, mode, randomize.checked);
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
  else session.missed.push(card.id);
  answerRevealed = false;
  showNotice('');
  renderPractice();
  element(session.remaining.length ? 'reveal-answer' : 'result-all').focus();
}

function renderPractice(): void {
  renderTopics(practiceTopic);
  const progress = getProgress(selectedCards(practiceTopic.value));
  if (!exam) renderExam();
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
  renderTopics(libraryTopic);
  const visible = findCards(selectedCards(libraryTopic.value), searchInput.value, filter);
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

practiceTopic.addEventListener('change', () => {
  session = null;
  exam = null;
  answerRevealed = false;
  renderPractice();
});
libraryTopic.addEventListener('change', renderList);
element('repeat-missed').addEventListener('click', () => {
  const missed = session?.missed ?? [];
  start('all', cards.filter(card => missed.includes(card.id)));
});

element('exam-start').addEventListener('click', () => {
  const availability = getExamAvailability(selectedCards(practiceTopic.value));
  if (practiceTopic.value === ALL_TOPICS || !availability.ready) return;
  exam = { questions: createExam(availability.candidates), answers: [] };
  renderExam();
  element('exam-question').focus();
});
element('exam-close').addEventListener('click', () => {
  exam = null;
  renderExam();
  element('exam-title').focus();
});
element('exam-repeat').addEventListener('click', () => {
  if (!exam || exam.answers.length !== exam.questions.length) return;
  const missed = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
  exam = { questions: shuffle(missed).map(item => ({ ...item, options: shuffle(item.options) })), answers: [] };
  renderExam();
  element('exam-question').focus();
});

function download(backup: boolean): void {
  const data = exportCards(backup ? cards : selectedCards(libraryTopic.value), backup);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = backup ? 'memory-trainer-backup.json' : 'memory-trainer-cards.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
let importRequest = 0;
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
    pendingImport = prepareImport(content, cards, () => crypto.randomUUID());
    previewImport();
  } catch (error) {
    if (request !== importRequest) return;
    setText('import-summary', error instanceof Error ? error.message : 'Не удалось прочитать набор.');
  }
});
element('import-confirm').addEventListener('click', () => {
  if (!pendingImport) return;
  // За время предпросмотра коллекция могла измениться. Сверяем дубликаты повторно.
  const next = prepareImport(importText, cards, () => crypto.randomUUID());
  if (!next.added.length) {
    pendingImport = next;
    previewImport();
    return;
  }
  if (!saveCards([...cards, ...next.added])) return;
  pendingImport = null;
  importFile.value = '';
  previewImport();
  setText('import-summary', 'Добавлено: ' + next.added.length + '. Пропущено: ' + next.duplicates + '.');
  showNotice('');
  renderList();
});

void loadCards();
