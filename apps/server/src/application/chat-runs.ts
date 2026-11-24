export class ChatRun {
  readonly abort = new AbortController();
  private readonly chunks: string[] = [];
  private readonly readers = new Set<ReadableStreamDefaultController<string>>();
  private finished = false;
  private readonly onFinish: () => void;

  constructor(onFinish: () => void) {
    this.onFinish = onFinish;
  }

  record(stream: ReadableStream<string>) {
    void this.consume(stream)
      .catch((error) => console.error("A chat run failed:", error))
      .finally(this.onFinish);
  }

  subscribe(): ReadableStream<string> {
    let reader: ReadableStreamDefaultController<string>;
    return new ReadableStream<string>({
      start: (controller) => {
        reader = controller;
        for (const chunk of this.chunks) controller.enqueue(chunk);
        if (this.finished) controller.close();
        else this.readers.add(controller);
      },
      cancel: () => {
        this.readers.delete(reader);
      },
    });
  }

  private async consume(stream: ReadableStream<string>) {
    try {
      for await (const chunk of stream) {
        this.chunks.push(chunk);
        for (const reader of this.readers) reader.enqueue(chunk);
      }
    } finally {
      this.finished = true;
      for (const reader of this.readers) reader.close();
      this.readers.clear();
    }
  }
}

export class ChatRuns {
  private readonly runs = new Map<string, ChatRun>();

  isRunning(chatId: string) {
    return this.runs.has(chatId);
  }

  start(chatId: string) {
    const run = new ChatRun(() => {
      if (this.runs.get(chatId) === run) this.runs.delete(chatId);
    });
    this.runs.set(chatId, run);
    return run;
  }

  follow(chatId: string) {
    return this.runs.get(chatId)?.subscribe();
  }

  stop(chatId: string) {
    this.runs.get(chatId)?.abort.abort();
  }
}
