// МОДУЛЬ: экран мини-экзамена и его обработчики кнопок.
// Проверка условий и подготовка вопросов делегированы exam.ts, а этот файл
// отвечает за состояние текущего прохода и отображение вопросов/результатов.
import { element, setText } from './dom';
import { createExam, getExamAvailability, MIN_EXAM_CARDS } from './exam';
import type { ExamQuestion } from './exam';
import { shuffle } from './trainer';
import type { Card } from './types';

// Подключает экран экзамена к основному приложению.
// getSelection возвращает карточки выбранной темы, hasTopic проверяет, что выбрана
// конкретная тема, а не пункт «Все темы». Возвращаемые reset/refresh вызываются main.ts.
export function setupExamView(getSelection: () => Card[], hasTopic: () => boolean) {
  // questions — неизменяемые вопросы этого прохода, answers — ответы в том же порядке.
  // Пока количество ответов меньше вопросов, exam.answers.length указывает текущий вопрос.
  let exam: { questions: ExamQuestion[]; answers: string[] } | null = null;

  // Синхронизирует HTML экрана с состоянием экзамена.
  // Вызывается при старте, после каждого ответа, закрытии и начале повтора ошибок.
  function renderExam(): void {
    const availability = getExamAvailability(getSelection());
    const available = hasTopic() && availability.ready;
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
    const detailsButton = element<HTMLButtonElement>('exam-details');
    detailsButton.hidden = true;
    detailsButton.setAttribute('aria-expanded', 'false');
    setText('exam-details', 'Посмотреть подробности');
    element('exam-close').hidden = !exam;
    element('exam-repeat').hidden = true;

    // Состояние до старта: сообщаем, выбрана ли тема, сколько в ней вопросов с вариантами
    // и сколько карточек этой темы ещё нужно выучить.
    if (!exam) {
      const coverage = availability.candidates.length + ' из ' + getSelection().length
        + ' карточек с вариантами.';
      let message = 'Выбери тему для экзамена.';
      if (hasTopic()) {
        message = coverage;
        if (availability.remaining) message += ' Осталось выучить: ' + availability.remaining + '.';
        if (availability.candidates.length < MIN_EXAM_CARDS) message += ' Нужно хотя бы три карточки с вариантами.';
      }
      setText('exam-status', message);
      return;
    }

    // Пока есть вопросы без ответа, рисуем только текущий вопрос и его варианты.
    // После выбора добавляем текст варианта в answers и перерисовываем следующий шаг.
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

    // Когда ответы закончились, считаем балл и готовим сворачиваемый разбор.
    // Экзамен хранит ответы только в памяти и не меняет статистику обычной тренировки.
    const incorrect = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
    const correctCount = exam.questions.length - incorrect.length;
    setText('exam-status', 'Результат: ' + correctCount + ' из ' + exam.questions.length + ' правильных ответов');
    detailsButton.hidden = false;
    exam.questions.forEach((item, index) => {
      const line = document.createElement('li');
      const chosen = exam?.answers[index];
      const result = document.createElement('strong');
      const isCorrect = chosen === item.answer;
      line.className = isCorrect ? 'exam-review-correct' : 'exam-review-incorrect';
      result.textContent = isCorrect ? 'Верно' : 'Ошибка';
      const prompt = document.createElement('strong');
      prompt.textContent = item.question;
      const selected = document.createElement('span');
      selected.textContent = 'Твой ответ: ' + chosen;
      const correct = document.createElement('span');
      correct.textContent = 'Правильный ответ: ' + item.answer;
      line.append(result, prompt, selected, correct);
      review.append(line);
    });
    element('exam-repeat').hidden = incorrect.length === 0;
  }

  // Запускает экзамен, только если тема выбрана и пройдены все условия допуска.
  element('exam-start').addEventListener('click', () => {
    const availability = getExamAvailability(getSelection());
    if (!hasTopic() || !availability.ready) return;
    exam = { questions: createExam(availability.candidates), answers: [] };
    renderExam();
    element('exam-question').focus();
  });
  // Закрывает результат/экзамен и возвращает экран к состоянию перед запуском.
  element('exam-close').addEventListener('click', () => {
    exam = null;
    renderExam();
    element('exam-title').focus();
  });
  // Разворачивает или сворачивает список вопросов; aria-expanded сообщает состояние
  // скринридерам и другим вспомогательным средствам.
  element('exam-details').addEventListener('click', () => {
    const review = element('exam-review');
    const isExpanded = element<HTMLButtonElement>('exam-details').getAttribute('aria-expanded') === 'true';
    review.hidden = isExpanded;
    element<HTMLButtonElement>('exam-details').setAttribute('aria-expanded', String(!isExpanded));
    setText('exam-details', isExpanded ? 'Посмотреть подробности' : 'Скрыть подробности');
  });
  // Начинает отдельный проход только по ошибочным вопросам предыдущего экзамена.
  // Если ошибок нет, кнопка скрыта; проверка ниже дополнительно защищает обработчик.
  element('exam-repeat').addEventListener('click', () => {
    if (!exam || exam.answers.length !== exam.questions.length) return;
    const missed = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
    exam = { questions: shuffle(missed).map(item => ({ ...item, options: shuffle(item.options) })), answers: [] };
    renderExam();
    element('exam-question').focus();
  });

  // Эти две команды позволяют основному экрану сбросить экзамен при смене темы
  // или обновить сообщение о доступности после изменения прогресса.
  return {
    // Завершает текущий проход без отображения старых ответов.
    reset(): void { exam = null; },
    // Обновляет экран условий, когда карточки или тема изменились вне экзамена.
    refresh(): void {
      // Открытый экзамен сохраняет свой снимок вопросов и выбранные ответы.
      if (!exam) renderExam();
    },
  };
}
