import assert from "node:assert/strict";
import { test } from "node:test";
import { validateAuditChanges } from "./audit-changes.mjs";

const adr = (status, audit, extra = "", body = "Decision\n") =>
  `---\nid: example\nstatus: ${status}\naudit: ${audit}\n${extra}---\n${body}`;
const target = "ADR/new.md";
const change = (after) => ({
  path: target,
  before: adr("draft", "pending"),
  after,
});

test("accepts pass, conflict, and unevaluated pending outcomes", () => {
  for (const [status, audit] of [
    ["accepted", "passed"],
    ["draft", "conflict"],
    ["draft", "pending"],
  ]) {
    assert.doesNotThrow(() =>
      validateAuditChanges([change(adr(status, audit))], [target]),
    );
  }
  assert.doesNotThrow(() => validateAuditChanges([], []));
});

test("allows replacement only when the corresponding target passes", () => {
  const extra = "supersedes: [old]\n";
  const replacement = {
    path: target,
    before: adr("draft", "pending", extra),
    after: adr("accepted", "passed", extra),
  };
  const replaced = {
    path: "ADR/old.md",
    before: adr("accepted", "passed").replace("id: example", "id: old"),
    after: adr("superseded", "passed").replace("id: example", "id: old"),
  };
  assert.doesNotThrow(() =>
    validateAuditChanges([replacement, replaced], [target]),
  );
  assert.throws(
    () => validateAuditChanges([replaced], [target]),
    /Unauthorized/,
  );
  assert.throws(
    () =>
      validateAuditChanges(
        [{ ...replacement, after: adr("draft", "conflict", extra) }, replaced],
        [target],
      ),
    /Unauthorized/,
  );
});

test("rejects body edits and unrelated metadata changes", () => {
  assert.throws(
    () =>
      validateAuditChanges(
        [change(adr("accepted", "passed", "", "Changed\n"))],
        [target],
      ),
    /body changed/,
  );
  assert.throws(
    () =>
      validateAuditChanges(
        [change(adr("accepted", "passed", "supersedes: [old]\n"))],
        [target],
      ),
    /outside status\/audit/,
  );
});

test("rejects additions, deletions, non-ADR changes, invalid YAML and unrelated states", () => {
  for (const edit of [
    { ...change(null) },
    { ...change(adr("accepted", "passed")), before: null },
    { ...change(adr("accepted", "passed")), path: "policy/documentation.md" },
    change("---\nstatus: [\n---\nDecision\n"),
    change(adr("accepted", "conflict")),
    change(adr("rejected", "passed")),
    { ...change(adr("accepted", "passed")), before: adr("draft", "conflict") },
  ])
    assert.throws(() => validateAuditChanges([edit], [target]));
  assert.throws(
    () => validateAuditChanges([change(adr("accepted", "passed"))], []),
    /Unauthorized/,
  );
});
