// The shapes that most of the program passes around. They are only read by editors and by `npm run types`.
//
// A thread is a list of events in a .jsonl file (see store.mjs); Message, Act, Job, Report and Meta are what is written there.
import type { Rooms } from './rooms.mjs';
import type { Thread } from './thread.mjs';
import type { Work } from './work.mjs';

/** A moment, as `new Date().toISOString()` writes it. */
type When = string;

/** One model in the room. */
export interface Seat {
  id: string;
  name: string;
  provider: 'claude' | 'codex' | 'cursor' | 'grok' | 'kimi' | 'opencode' | (string & {});
  model: string;
  effort?: string;
  fast?: boolean;
  /** Who it is in every room of a thread, when that is not `<thread>-<seat>`. */
  soul?: string;
  /** What the user, or it itself, says it is there for. */
  role?: string;
  part?: string;
  about?: string;
  color?: number;
  image?: string;
  mark?: string;
  /** Muted by the user. */
  muted?: boolean;
  /** Left the room by itself for now. `left`: until somebody asks for it. */
  away?: boolean | string;
  /** Put aside until a moment, or until its limit is over. */
  ice?: { until?: When; [more: string]: any } | null;
  notes?: string;
  /** The names it had before. */
  known?: string[];
}

export interface Message {
  /** Its number in the thread, from 1. */
  n: number;
  /** A seat, or `user`. */
  from: string;
  /** The seats it is meant for. Without it, it is for everyone. */
  to?: string[];
  text: string;
  at: When;
  /** Who wrote it, as they were called then. */
  name?: string;
  model?: string;
  provider?: string;
  reply?: { n: number; [more: string]: any };
  files?: { id: string; name: string; type: string; [more: string]: any }[];
  reports?: string[];
  [more: string]: any;
}

/** Something a model did, or wants to do, on this computer. */
export interface Act {
  id: string;
  kind:
    | 'run'
    | 'file'
    | 'browser'
    | 'mac'
    | 'device'
    | 'tool'
    | 'picture'
    | 'person'
    | 'saved'
    | 'past'
    | (string & {});
  state: 'waiting' | 'running' | 'done' | 'failed' | 'denied' | 'stopped' | 'lost' | 'undone' | (string & {});
  /** The seat. */
  by: string;
  /** The number of the message it comes after. */
  after: number;
  at: When;
  title: string;
  detail: string;
  /** What it is for, in the words of the model. */
  why: string;
  /** What deserves a second look; with one of these it always asks (see risks.mjs). */
  warn: string[];
  out?: string;
  [more: string]: any;
}

/** One job on the list of a thread. The rooms of a thread share one list. */
export interface Job {
  id: string;
  title: string;
  state: 'open' | 'doing' | 'check' | 'paused' | 'done' | 'dropped' | (string & {});
  /** Who does it, by `soul`. */
  by: string | null;
  /** The thread or room it is done in. */
  room?: string;
  /** Jobs that have to be done first. */
  after?: string | string[];
  result?: string;
  at?: When;
  began?: When;
  [more: string]: any;
}

/** A document somebody wrote. */
export interface Report {
  id: string;
  title: string;
  summary: string;
  text: string;
  by: string;
  name: string;
  at: When;
  rev: number;
  [more: string]: any;
}

/** What is set for a thread. */
export interface Meta {
  title: string;
  created: When;
  seats: Seat[];
  mode: 'open' | 'work' | 'round' | 'build' | 'challenge' | (string & {});
  depth: number;
  /** Whether they may read files here, and do things (`hands`), and how much of that goes ahead without asking. */
  files: boolean;
  hands: boolean;
  access: 'ask' | 'edits' | 'auto' | 'yolo';
  /** Whether they may open rooms of their own. */
  rooms: boolean;
  /** Set when this is a room: the thread it belongs to, and who runs it. */
  room?: { from: string; by: string; admins?: string[]; pair?: string[]; [more: string]: any };
  folder?: string;
  web?: boolean;
  stopped?: boolean;
  archived?: boolean;
  /** Somebody else at the same keyboard or link. */
  guest?: { name: string; me?: string } | null;
  [more: string]: any;
}

/** A model that is running, as providers.mjs makes them. */
export interface Agent {
  ask(prompt: string, on?: Record<string, (...given: any[]) => void>): Promise<any>;
  close?(): void;
  [more: string]: any;
}

/** What a thread is made with. Only the first six are needed; the rest are ways to the things around it. */
export interface ThreadParts {
  id: string;
  /** What was saved before. */
  events?: any[];
  defaults?: Partial<Meta>;
  agentFor?: (...given: any[]) => any;
  /** Tells the open pages. */
  emit?: (type: string, data: any) => void;
  /** Writes one event down. */
  save?: (thread: string, event: any) => void;
  prefs?: () => any;
  load?: () => any;
  main?: () => Thread | null;
  find?: (wish: any, thread: Thread) => Promise<string>;
  bring?: (...given: any[]) => string;
  /** conversations from outside that go on here (src/bringin.mjs) */
  bringin?: any;
  /** What a provider can use, as text: the apps the user connected, and the skills its own app does not show. */
  tools?: { apps: (provider: string) => string; skills: (provider: string, full: boolean) => string } | null;
  oops?: (...given: any[]) => void;
  present?: () => number;
  held?: (seat: any) => any;
  top?: () => Thread;
  kin?: () => Thread[];
  memory?: (...given: any[]) => string;
  skills?: (text?: string) => any[];
  /** How much of its limit a provider has left, from 0 to 1. */
  spare?: (provider: string) => number;
  elsewhere?: (...given: any[]) => string;
  spent?: (provider: string, seat?: any) => boolean;
  noteMs?: number;
  rested?: (thread: Thread) => void;
  canvas?: (...given: any[]) => string;
  work?: Work | null;
  driver?: any;
  selves?: any;
  crews?: any;
  place?: any;
  intake?: any;
  later?: any;
  pins?: any;
  ice?: any;
  /** How long the thread waits: for more words, for the last to finish, and before it tries again. In milliseconds. */
  settleMs?: number;
  graceMs?: number;
  hushMs?: number;
  reachMs?: number;
  awayMs?: number;
  retryMs?: number;
  againMs?: number;
}

export interface RoomsParts {
  threads: Map<string, Thread>;
  create: (...given: any[]) => Thread;
  catalog: (...given: any[]) => any;
  ask: (...given: any[]) => any;
  work?: () => Work | null;
  face?: (...given: any[]) => Promise<any>;
}

export interface WorkParts {
  rooms: Rooms;
  /** How much of its limit a provider has left, from 0 to 1. */
  spare?: (provider: string) => number;
  copies?: any;
  settle?: any;
  begin?: any;
  build?: any;
  wisdom?: any;
  /** How long a job may stand still, and how long a test may take before it goes on by itself. In milliseconds. */
  holdMs?: number;
  lateMs?: number;
  nearMs?: number;
  quickMs?: number;
}
