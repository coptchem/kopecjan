// PreToolUse hook (Bash): before Claude runs `git commit`, run check-dashes and lint
// (eslint + prettier --check + tsc). A failure denies the commit and tells Claude why.
import { execSync } from "node:child_process";

let input = "";
for await (const chunk of process.stdin) input += chunk;
const command = JSON.parse(input || "{}").tool_input?.command ?? "";
if (!/\bgit\b[^|;&]*\bcommit\b/.test(command)) process.exit(0);

const steps = ["corepack pnpm exec tsx scripts/check-dashes.ts", "corepack pnpm lint"];
for (const step of steps) {
  try {
    execSync(step, { cwd: process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), stdio: "pipe" });
  } catch (err) {
    const output = `${err.stdout ?? ""}${err.stderr ?? ""}`
      .trim()
      .split("\n")
      .slice(-30)
      .join("\n");
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: `Commit blocked: \`${step}\` failed. Fix it and commit again.\n${output}`,
        },
      }),
    );
    process.exit(0);
  }
}
