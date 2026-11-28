# 9. File writes are approved against a reviewed diff

- Status: accepted
- Date: 2026-11-23
- Note: the reasoning in this record is reconstructed from the code and the commit history. It is pending the author's review.

## Context

`write_file` takes a path and the full new content. Its approval card shows that input as it is, so for an existing file the user sees the whole new file and has to work out what changes. Nothing ties the approval to the file on disk either. If the file changes between the card and the click, the write replaces it anyway.

## Decision

A tool can define `review(input)` in the [`Tool`](../../apps/server/src/domain/tool.ts) contract. When the permission mode makes a call ask ([ADR 0005](0005-permission-modes-enforced-on-the-server.md)), the server runs the review and attaches the result to the approval request. When the approved call runs, `execute` gets the review back.

[`write_file`](../../apps/server/src/infrastructure/tools/write-file.ts) reviews a write as a structured diff from the current file to the proposed content, with a SHA-256 hash of the current bytes, or `null` when the file does not exist. Before it writes, `execute` hashes the file again and throws if the hash differs. The browser renders the diff, and **Approve** stays disabled unless the review is a diff.

The review travels as JSON in the `reason` field of the SDK's approval request. [Tools and permissions](../tools-and-permissions.md#the-review-hook) describes the round trip.

## Why

The commit states the two parts. `write_file` shows "a structured diff" and "refuses stale previews". The diff shows the user what the write changes. The hash ties the approval to the file the diff was built from. A file that changed after the preview is not overwritten. The write fails, and the model gets an error telling it to request the write again.

## Alternatives I considered

Approving on the raw input, path and full content, with no diff. It needs no extra code, and `bash` keeps working this way. For a file write it hides the change inside the content and gives `execute` nothing to compare the disk against.

Computing the diff in the browser. The browser has the proposed content but not the file, so it would need another endpoint to read it, at a different moment from the server's check at write time. The browser does compute word highlights inside changed lines, from hunks the server built.

## Consequences

JSON in the `reason` field is a workaround. The field is a string meant for a readable explanation. Reading the review back also depends on where the SDK puts things in the history, with the answers in the last tool message and the request in the last assistant message. A change to either in the SDK breaks the check.

`full-access` asks for nothing, so there is no review. The tool writes with no diff and no hash check.

A binary file is never diffed, and the card shows it as replaced by text. The hash still protects it. A missing file gets a diff against empty content and a `null` hash, so a file that appears before the approval makes the write fail. When the review cannot read the target, a directory for example, it returns an `unavailable` message, and the write cannot be approved.

The hash check and the write are two separate file operations. A change between them goes undetected.

The review is stored with the message in SQLite ([ADR 0006](0006-server-owns-the-history-client-sends-actions.md)), next to the full content in the tool input. The SDK strips approval requests from the prompt, so the diff never reaches the model.
