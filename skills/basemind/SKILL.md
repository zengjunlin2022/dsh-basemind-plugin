---
name: basemind
description: Use the session's BaseMind code-intelligence tools before broad file reading — locate definitions, trace references and callers, and read history at symbol resolution. Covers which capability to reach for, how to check the evidence a result returns, workspace routing, and when to fall back to the harness's own file tools.
---

# BaseMind through DeepSeek Harness

This plugin bridges a locally installed BaseMind as an MCP server whose tools are
named `mcp__<server>__<tool>` (default server name `basemind`). The tool list,
descriptions and JSON schemas come from the running BaseMind itself, so read them
instead of assuming a verb exists.

## What BaseMind owns

A tree-sitter code map plus git history, resolved at symbol level: definitions,
signatures, references, callers, implementations, imports, structural diffs,
per-line and per-symbol blame, and a semantic index over documents.

## Choosing a capability

- "Where is X defined?" → symbol search first; a file outline when you know the file.
- "What calls / implements / imports X?" → reference, caller or implementation lookup.
- "What is in this file?" → outline, then read only the symbol you need.
- "What changed, when, and who changed it?" → history, structural diff or blame.
- "What will this change affect?" → impact or dependents, before editing.
- "What does the documentation say?" → document search.
- "This looks like a bug in BaseMind itself" → its diagnostics capability.

Prefer a code-map lookup over reading a whole file, and over text search, whenever
the question is about structure rather than literal strings.

## Retrieval discipline

- Ask for an outline before reading a file; feed the returned line span to a
  symbol-scoped read instead of pulling the whole file into context.
- Search by what the code does when you do not know a name; use literal search when
  you know a string, identifier or comment.
- Keep result limits small and page with the cursor rather than requesting
  everything at once.

## Verifying evidence

- Results are pointers: open the file span before quoting code or claiming a line.
- A caller list reports call sites, not type uses; check the resolution field before
  treating a hit as proof.
- An empty result is not proof of absence. If the tool says the workspace is not
  indexed, is stale or is degraded, the index is the problem — fall back and say so.
- Do not infer versions, tool names or protocol details from a result; the server's
  own schema is the contract.

## Workspace routing

The index follows the workspace this session is working in, not a fixed directory.
One relay is shared per repository root, and after you change directory the next
call is routed to the new root automatically. Two sessions in different
repositories have separate indexes; a result from one is never evidence about the
other. Ask the tool which root it answered for when a result looks surprising.

## Fallback to native tools

Fall back to the harness's own read, grep, glob and shell tools when:

- the file type or language is outside the index;
- the result is empty, stale or degraded;
- the question is about literal text or generated files;
- you need to modify anything — BaseMind is read-only, and edits always go through
  the harness's file tools.

Do not retry the same failing call repeatedly; report the limitation and continue
with the native tools.

## Cost

These tools are cheap compared with reading files, but not free. Batch independent
lookups, reuse a symbol's span across questions, and skip the code map entirely for
a single small file you are about to read anyway.
