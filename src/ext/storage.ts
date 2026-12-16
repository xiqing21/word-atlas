export type AiProvider = "openai-compat" | "gemini";

export interface AiConfig {
  provider: AiProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface BookChapter {
  title: string;
  paragraphs: string[];
}

export interface ReaderBook {
  id: string;
  title: string;
  author?: string;
  chapters: BookChapter[];
  lastChapter: number;
  addedAt: number;
  builtIn?: boolean;
}

export interface CloudSyncConfig {
  provider: "gist" | "webdav";
  gistToken: string;
  gistId: string;
  webdavUrl: string;
  webdavUser: string;
  webdavPass: string;
  lastSyncedAt?: number;
}

export interface WritingRecord {
  id: string;
  task: "task1" | "task2";
  prompt: string;
  essay: string;
  overallBand: number;
  resultJson: string;
  createdAt: number;
}

const AI_KEY = "word-atlas-ext-ai-v1";
const BOOKS_KEY = "word-atlas-ext-books-v1";
const SYNC_KEY = "word-atlas-ext-sync-v1";
const WRITING_KEY = "word-atlas-ext-writing-v1";

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: "openai-compat",
  baseUrl: "https://api.deepseek.com/v1",
  apiKey: "",
  model: "deepseek-chat",
};

export const AI_PRESETS: { label: string; provider: AiProvider; baseUrl: string; model: string }[] = [
  { label: "DeepSeek", provider: "openai-compat", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  { label: "Gemini", provider: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash" },
  { label: "OpenAI", provider: "openai-compat", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { label: "SiliconFlow", provider: "openai-compat", baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen2.5-72B-Instruct" },
];

export const DEFAULT_SYNC_CONFIG: CloudSyncConfig = {
  provider: "gist",
  gistToken: "",
  gistId: "",
  webdavUrl: "https://dav.jianguoyun.com/dav/word-atlas/",
  webdavUser: "",
  webdavPass: "",
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadAiConfig(): AiConfig {
  return readJson(AI_KEY, DEFAULT_AI_CONFIG);
}

export function saveAiConfig(cfg: AiConfig): void {
  try {
    localStorage.setItem(AI_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadUserBooks(): ReaderBook[] {
  return readArray<ReaderBook>(BOOKS_KEY);
}

export function saveUserBooks(books: ReaderBook[]): void {
  try {
    localStorage.setItem(BOOKS_KEY, JSON.stringify(books.filter((b) => !b.builtIn)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSyncConfig(): CloudSyncConfig {
  return readJson(SYNC_KEY, DEFAULT_SYNC_CONFIG);
}

export function saveSyncConfig(cfg: CloudSyncConfig): void {
  try {
    localStorage.setItem(SYNC_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWritingHistory(): WritingRecord[] {
  return readArray<WritingRecord>(WRITING_KEY);
}

export function saveWritingHistory(records: WritingRecord[]): void {
  try {
    localStorage.setItem(WRITING_KEY, JSON.stringify(records.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

export interface AndroidBridgeApi {
  isAndroidApp?: () => boolean;
  getReminderConfig?: () => string;
  setDailyReminder?: (enabled: boolean, hour: number, minute: number) => boolean;
  sendTestNotification?: () => boolean;
}

export function getAndroidBridge(): AndroidBridgeApi | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { WordAtlasAndroid?: AndroidBridgeApi };
  return w.WordAtlasAndroid ?? null;
}
