import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { validateAuditChanges } from "./audit-changes.mjs";

try {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  const base = (
    await readFile(join(process.env.RUNNER_TEMP, "adr-audit-base.txt"), "utf8")
  ).trim();
  if (git("rev-parse", "HEAD").trim() !== base)
    throw new Error("The audit changed HEAD.");
  if (git("diff", "--summary", base, "--").trim())
    throw new Error(
      "ADR additions, deletions, renames, and file mode changes are forbidden.",
    );
  const untracked = git(
    "ls-files",
    "--others",
    "--exclude-standard",
    "--",
    "ADR/",
  ).trim();
  if (untracked) throw new Error("The audit created untracked ADR files.");
  const paths = git("diff", "--name-only", "-z", base, "--")
    .split("\0")
    .filter(Boolean);
  const changes = await Promise.all(
    paths.map(async (path) => ({
      path,
      before: git("show", `${base}:${path}`),
      after: await readFile(path, "utf8").catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      }),
    })),
  );
  const targets = JSON.parse(
    await readFile(
      join(process.env.RUNNER_TEMP, "adr-audit-targets.json"),
      "utf8",
    ),
  );
  validateAuditChanges(changes, targets);
  console.log(`Validated ADR metadata changes: ${changes.length}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
