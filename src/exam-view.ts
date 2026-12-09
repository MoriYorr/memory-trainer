import { element, setText } from './dom';
import { createExam, getExamAvailability, MIN_EXAM_CARDS } from './exam';
import type { ExamQuestion } from './exam';
import { shuffle } from './trainer';
import type { Card } from './types';

// Управляет экраном экзамена и получает актуальную тему из основного интерфейса.
export function setupExamView(getSelection: () => Card[], hasTopic: () => boolean) {
  let exam: { questions: ExamQuestion[]; answers: string[] } | null = null;

  // Экзамен ведёт свои ответы в памяти и не меняет статистику самооценки.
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
    element('exam-close').hidden = !exam;
    element('exam-repeat').hidden = true;

    // До начала экзамена показываем условия допуска и число готовых вопросов.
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

    // По количеству принятых ответов выбираем текущий вопрос.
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

    // После последнего ответа показываем итог и разбор каждого вопроса.
    const incorrect = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
    setText('exam-status', 'Результат: ' + (exam.questions.length - incorrect.length) + ' из ' + exam.questions.length);
    review.hidden = false;
    exam.questions.forEach((item, index) => {
      const line = document.createElement('li');
      const chosen = exam?.answers[index];
      const prompt = document.createElement('strong');
      prompt.textContent = item.question;
      const correct = document.createElement('span');
      correct.textContent = 'Правильный ответ: ' + item.answer;
      line.append(prompt, correct);
      if (chosen !== item.answer) {
        const selected = document.createElement('span');
        selected.className = 'exam-incorrect';
        selected.textContent = 'Твой ответ: ' + chosen;
        line.append(selected);
      }
      review.append(line);
    });
    element('exam-repeat').hidden = incorrect.length === 0;
  }

  element('exam-start').addEventListener('click', () => {
    const availability = getExamAvailability(getSelection());
    if (!hasTopic() || !availability.ready) return;
    exam = { questions: createExam(availability.candidates), answers: [] };
    renderExam();
    element('exam-question').focus();
  });
  element('exam-close').addEventListener('click', () => {
    exam = null;
    renderExam();
    element('exam-title').focus();
  });
  // Новый проход включает только ошибки завершённого экзамена.
  element('exam-repeat').addEventListener('click', () => {
    if (!exam || exam.answers.length !== exam.questions.length) return;
    const missed = exam.questions.filter((item, index) => item.answer !== exam?.answers[index]);
    exam = { questions: shuffle(missed).map(item => ({ ...item, options: shuffle(item.options) })), answers: [] };
    renderExam();
    element('exam-question').focus();
  });

  return {
    reset(): void { exam = null; },
    refresh(): void {
      // Открытый экзамен сохраняет свой снимок вопросов и выбранные ответы.
      if (!exam) renderExam();
    },
  };
}
