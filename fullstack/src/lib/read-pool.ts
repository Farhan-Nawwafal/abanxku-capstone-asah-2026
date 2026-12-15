type Read = (path: string, signal: AbortSignal) => Promise<unknown>;
type Entry = {
  promise: Promise<unknown>;
  controller: AbortController;
  users: number;
};

/** Scoped to one signed-in workspace. Live requests only share work while in flight. */
export class ReadPool {
  private readonly pending = new Map<string, Entry>();
  private readonly archive = new Map<string, { at: number; data: unknown }>();

  constructor(private readonly read: Read) {}

  acquire<T>(path: string, revision = 0, force = false) {
    const historical =
      path.startsWith("analytics?") &&
      new URLSearchParams(path.slice(10)).get("source") === "historical";
    const key = historical ? path : revision + ":" + path;
    const cached = this.archive.get(key);
    if (!force && cached && Date.now() - cached.at < 15_000)
      return { promise: Promise.resolve(cached.data as T), release() {} };
    this.archive.delete(key);
    let entry = this.pending.get(key);
    if (!entry) {
      const controller = new AbortController();
      const promise = this.read(path, controller.signal)
        .then((data) => {
          if (historical && !controller.signal.aborted) {
            if (this.archive.size >= 6)
              this.archive.delete(this.archive.keys().next().value!);
            this.archive.set(key, { data, at: Date.now() });
          }
          return data;
        })
        .finally(() => {
          if (this.pending.get(key)?.controller === controller)
            this.pending.delete(key);
        });
      entry = { controller, promise, users: 0 };
      this.pending.set(key, entry);
    }
    entry.users++;
    let released = false;
    return {
      promise: entry.promise as Promise<T>,
      release: () => {
        if (released) return;
        released = true;
        if (--entry.users === 0 && this.pending.get(key) === entry) {
          this.pending.delete(key);
          entry.controller.abort();
        }
      },
    };
  }
}
