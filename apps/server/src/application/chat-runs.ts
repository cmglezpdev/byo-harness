/**
 * A generation in progress. The HTTP request that started it is just one reader: the run keeps the
 * SSE text it has produced, so a later request can replay it and then follow it live.
 */
export class ChatRun {
    /** Aborts the model call. Only the stop endpoint uses it; a closed connection doesn't. */
    readonly abort = new AbortController();
    private readonly chunks: string[] = [];
    private readonly readers = new Set<ReadableStreamDefaultController<string>>();
    private finished = false;

    /** Reads the SSE stream to the end, whether or not any client is still connected. */
    async consume(stream: ReadableStream<string>) {
        const reader = stream.getReader();
        try {
            for (; ;) {
                const { done, value } = await reader.read();
                if (done) break;
                this.chunks.push(value);
                for (const controller of this.readers) controller.enqueue(value);
            }
        } finally {
            this.finished = true;
            for (const controller of this.readers) controller.close();
            this.readers.clear();
        }
    }

    /** Everything produced so far, then whatever comes next. */
    subscribe(): ReadableStream<string> {
        let self: ReadableStreamDefaultController<string>;
        return new ReadableStream<string>({
            // Replay and registration happen in one synchronous block, so no chunk falls in between.
            start: (controller) => {
                self = controller;
                for (const chunk of this.chunks) controller.enqueue(chunk);
                if (this.finished) controller.close();
                else this.readers.add(controller);
            },
            cancel: () => {
                this.readers.delete(self);
            },
        });
    }
}

export class ChatRuns {
    private readonly runs = new Map<string, ChatRun>();

    get(chatId: string) {
        return this.runs.get(chatId);
    }

    start(chatId: string) {
        const run = new ChatRun();
        this.runs.set(chatId, run);
        return run;
    }

    /** Only removes the run if it's still the current one for that chat. */
    end(chatId: string, run: ChatRun) {
        if (this.runs.get(chatId) === run) this.runs.delete(chatId);
    }
}