export interface CardInput {
  question: string;
  answer: string;
  topic: string;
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
}
