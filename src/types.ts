// Общие поля формы и переносимого JSON-набора.
export interface CardInput {
  question: string;
  answer: string;
  topic: string;
  // Дополнительные варианты для экзамена. Старые карточки могут их не содержать.
  wrongAnswers?: string[];
}

// Сохранённая карточка дополняет пользовательские поля ID и статистикой тренировок.
export interface Card extends CardInput {
  id: string;
  attempts: number;
  mistakes: number;
  // Число оценок «Помню» подряд с момента последней ошибки.
  streak: number;
}

// Самооценка, которую пользователь выбирает после просмотра ответа.
export type Rating = 'remembered' | 'missed';
// Значения статуса используются в списке карточек, фильтре и правилах тренировки.
export type CardStatus = 'new' | 'learning' | 'difficult' | 'mastered';
// Тренировка включает всю выбранную подборку или только её трудные карточки.
export type Mode = 'all' | 'difficult';

// Сообщение предусмотрено только для состояния ошибки загрузки.
export type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

// Временные данные одного прохода. Отдельные оценки уже записаны в карточки.
export interface Session {
  remaining: string[];
  answered: number;
  remembered: number;
  // Храним идентификаторы ошибок текущего прохода для отдельного повтора.
  missed: string[];
}
