import { isUtf8 } from "node:buffer";
import { createHash } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { structuredPatch, type StructuredPatchHunk } from "diff";
import { z } from "zod";
import { defineTool } from "../../domain/tool.ts";

export type FileWritePreview =
  | { kind: "diff"; isNew: boolean; binary: boolean; originalHash: string | null; hunks: StructuredPatchHunk[] }
  | { kind: "unavailable"; message: string };

const approvedDiffSchema = z.object({ kind: z.literal("diff"), originalHash: z.string().nullable() });

async function readOriginal(path: string): Promise<Buffer | null> {
  const info = await stat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!info) return null;
  if (!info.isFile()) throw new Error("The target must be a regular file.");
  return readFile(path);
}

const hashOf = (content: Buffer | null) => content && createHash("sha256").update(content).digest("hex");

async function previewWrite(path: string, content: string): Promise<FileWritePreview> {
  try {
    const original = await readOriginal(path);
    const binary = original !== null && (!isUtf8(original) || original.includes(0));
    const before = original === null || binary ? "" : original.toString();
    const { hunks } = structuredPatch("", "", before, content, undefined, undefined, { context: 3 });
    return { kind: "diff", isNew: original === null, binary, originalHash: hashOf(original), hunks };
  } catch (error) {
    return { kind: "unavailable", message: error instanceof Error ? error.message : String(error) };
  }
}

async function assertUnchangedSince(path: string, review: unknown) {
  const approved = approvedDiffSchema.safeParse(review);
  if (!approved.success) throw new Error("A file diff is required. Request the write again to review it.");
  if (hashOf(await readOriginal(path)) !== approved.data.originalHash) {
    throw new Error("The file changed after the diff was prepared. Request the write again to review the new changes.");
  }
}

export const writeFileTool = defineTool({
  name: "write_file",
  description: "Write content to a file (creating or overwriting it).",
  inputSchema: z.object({
    path: z.string().describe("Filesystem path to write."),
    content: z.string().describe("The content to write."),
  }),
  readOnly: false,
  review: ({ path, content }) => previewWrite(path, content),
  execute: async ({ path, content }, approvedReview) => {
    if (approvedReview !== undefined) await assertUnchangedSince(path, approvedReview);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
    return { content: `wrote ${path}`, isError: false };
  },
});
