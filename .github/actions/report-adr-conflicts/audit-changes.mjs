import { isDeepStrictEqual } from "node:util";
import { extractFrontmatter } from "../../../.agents/skills/context-discovery/scripts/lib/frontmatter.mjs";

function parseAdr(source) {
  const match = /^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(source);
  const { metadata, diagnostics } = extractFrontmatter(source);
  if (!match || diagnostics.length)
    throw new Error("Invalid ADR front matter.");
  return { metadata, body: source.slice(match[0].length) };
}

// Only audit outcomes and intentional replacement of an accepted ADR may change.
export function validateAuditChanges(changes, targets) {
  const targetPaths = new Set(targets);
  const parsed = changes.map(({ path, before, after }) => {
    if (!path.startsWith("ADR/") || before === null || after === null) {
      throw new Error(
        `ADR additions, deletions, and non-ADR edits are forbidden: ${path}`,
      );
    }
    const old = parseAdr(before);
    const updated = parseAdr(after);
    if (old.body !== updated.body) throw new Error(`ADR body changed: ${path}`);
    const { status: oldStatus, audit: oldAudit, ...oldMetadata } = old.metadata;
    const { status, audit, ...metadata } = updated.metadata;
    if (!isDeepStrictEqual(oldMetadata, metadata)) {
      throw new Error(`Metadata outside status/audit changed: ${path}`);
    }
    return {
      path,
      old: old.metadata,
      updated: updated.metadata,
      oldStatus,
      oldAudit,
      status,
      audit,
    };
  });
  const replacedIds = new Set(
    parsed
      .filter(
        ({ path, oldStatus, oldAudit, status, audit }) =>
          targetPaths.has(path) &&
          oldStatus === "draft" &&
          oldAudit === "pending" &&
          status === "accepted" &&
          audit === "passed",
      )
      .flatMap(({ updated }) =>
        Array.isArray(updated.supersedes) ? updated.supersedes : [],
      ),
  );
  for (const { path, old, oldStatus, oldAudit, status, audit } of parsed) {
    if (targetPaths.has(path)) {
      if (
        oldStatus === "draft" &&
        oldAudit === "pending" &&
        ((status === "accepted" && audit === "passed") ||
          (status === "draft" && ["pending", "conflict"].includes(audit)))
      )
        continue;
    } else if (
      oldStatus === "accepted" &&
      status === "superseded" &&
      audit === oldAudit &&
      replacedIds.has(old.id)
    )
      continue;
    throw new Error(`Unauthorized ADR state transition: ${path}`);
  }
}
