export type GymTopic = 'plans' | 'schedules' | 'sessions' | 'statistics' | 'notes' | 'weight' | `session:${string}`;
export type CacheSnapshot = {
  data: unknown;
  error: string;
  loading: boolean;
  stale: boolean;
};
const empty: CacheSnapshot = { data: undefined, error: '', loading: false, stale: true };
type Entry = {
  snapshot: CacheSnapshot;
  topics: GymTopic[];
  generation: number;
  pending?: Promise<unknown>;
};

export class GymResourceCache {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();
  private batchDepth = 0;
  private batchedTopics = new Set<GymTopic>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private notify() { this.listeners.forEach(listener => listener()); }
  snapshot(key: string): CacheSnapshot { return this.entries.get(key)?.snapshot ?? empty; }
  fetch<T>(key: string, topics: GymTopic[], load: () => Promise<T>): Promise<T> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { snapshot: empty, topics, generation: 0 };
      this.entries.set(key, entry);
    }
    if (entry.pending) return entry.pending as Promise<T>;
    if (!entry.snapshot.stale) {
      if (entry.snapshot.error) return Promise.reject(new Error(entry.snapshot.error));
      return Promise.resolve(entry.snapshot.data as T);
    }
    const target = entry;
    const generation = target.generation;
    target.snapshot = { ...target.snapshot, loading: true, stale: false, error: '' };
    const pending = Promise.resolve().then(load).then(data => {
      if (target.generation === generation) {
        target.snapshot = { data, error: '', loading: false, stale: false };
        target.pending = undefined;
        this.notify();
      }
      return data;
    }, error => {
      if (target.generation === generation) {
        target.snapshot = { ...target.snapshot, loading: false, stale: false,
          error: error instanceof Error ? error.message : 'Unable to load data.' };
        target.pending = undefined;
        this.notify();
      }
      throw error;
    });
    target.pending = pending;
    this.notify();
    return pending;
  }
  invalidate(topics: GymTopic[]) {
    if (this.batchDepth) {
      topics.forEach(topic => this.batchedTopics.add(topic));
      return;
    }
    const affected = new Set(topics);
    let changed = false;
    this.entries.forEach(entry => {
      if (!entry.topics.some(topic => affected.has(topic))) return;
      entry.generation++;
      entry.pending = undefined;
      entry.snapshot = { ...entry.snapshot, stale: true, loading: false, error: '' };
      changed = true;
    });
    if (changed) this.notify();
  }
  async batch<T>(action: () => Promise<T>): Promise<T> {
    this.batchDepth++;
    try { return await action(); }
    finally {
      this.batchDepth--;
      if (!this.batchDepth && this.batchedTopics.size) {
        const topics = [...this.batchedTopics];
        this.batchedTopics.clear();
        this.invalidate(topics);
      }
    }
  }
  invalidateKey(key: string) {
    const entry = this.entries.get(key);
    if (!entry) return;
    entry.generation++;
    entry.pending = undefined;
    entry.snapshot = { ...entry.snapshot, stale: true, loading: false, error: '' };
    this.notify();
  }
  invalidateSessionDetails() {
    const topics = new Set<GymTopic>();
    this.entries.forEach(entry => entry.topics.forEach(topic => {
      if (topic.startsWith('session:')) topics.add(topic);
    }));
    this.invalidate([...topics]);
  }
  invalidateAll() {
    const topics = new Set<GymTopic>();
    this.entries.forEach(entry => entry.topics.forEach(topic => topics.add(topic)));
    this.invalidate([...topics]);
  }
}
