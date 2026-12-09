export interface CardInput {
  question: string;
  answer: string;
  topic: string;
  // Дополнительные варианты для экзамена. Старые карточки могут их не содержать.
  wrongAnswers?: string[];
}

export interface Card extends CardInput {
  id: string;
  attempts: number;
  mistakes: number;
  streak: number;
}

export type Rating = 'remembered' | 'missed';
export type CardStatus = 'new' | 'learning' | 'difficult' | 'mastered';
export type Mode = 'all' | 'difficult';

export type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'error'; message: string };

export interface Session {
  remaining: string[];
  answered: number;
  remembered: number;
  // Храним идентификаторы ошибок текущего прохода для отдельного повтора.
  missed: string[];
}
