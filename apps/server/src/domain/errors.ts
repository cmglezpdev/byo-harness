export type AppErrorKind = "invalid" | "not-found" | "conflict" | "unavailable";

export class AppError extends Error {
  readonly kind: AppErrorKind;

  constructor(kind: AppErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export const chatNotFound = (chatId: string) => new AppError("not-found", `Unknown chat: ${chatId}`);
