# Architecture decision records

An ADR in this repo records one decision, the alternatives I considered and the reason I chose this one. I wrote each record when the decision was made or reconstructed it afterwards from the commit history. They exist so a reader can see why the code is the way it is.

1. [A web UI, not a terminal UI](0001-web-ui-instead-of-a-terminal-ui.md). Most agent products are web apps, and a browser is easier to inspect while learning.
2. [Runs locally as a coding agent](0002-run-locally-as-a-coding-agent.md). A real filesystem and shell give real tools without inventing a business domain.
3. [Vercel AI SDK and AI Gateway](0003-vercel-ai-sdk-and-ai-gateway.md). The SDK provides the stream the frontend consumes, and the gateway gives many models through one interface.
4. [`ToolLoopAgent` as the abstraction level](0004-toolloopagent-as-the-abstraction-level.md). Not a framework above it, not a hand-written loop below it.
5. [Three permission modes, enforced on the server](0005-permission-modes-enforced-on-the-server.md).
6. [The server owns the history](0006-server-owns-the-history-client-sends-actions.md). The client sends one action per request.
7. [The chat title as a data part in the stream](0007-chat-title-as-a-data-part-in-the-stream.md). The title travels in the response stream, not by polling. Replacement pending since 0008.
8. [Resumable streams](0008-resumable-streams-separate-the-run-from-the-connection.md). A run is separate from the connection, so chats keep running in the background.
9. [File writes approved against a reviewed diff](0009-file-writes-approved-by-reviewed-diff.md).

Every record has the same sections: Context, Decision, Why, Alternatives I considered and Consequences. Each one also carries a status and the date of the commit where the decision landed. When a later decision replaces an earlier one, the old file stays and its status changes to superseded with a link to the new record. I do not rewrite it.
