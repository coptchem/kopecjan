// PostToolUse hook (Edit|Write): after a change in content/, remind Claude that the RAG index
// (data/index.json) and the eval must be rebuilt before the change is committed.
let input = "";
for await (const chunk of process.stdin) input += chunk;
const data = JSON.parse(input || "{}");
const file = String(data.tool_input?.file_path ?? data.tool_response?.filePath ?? "").replaceAll(
  "\\",
  "/",
);
if (!/\/content\/.+\.md$/.test(file)) process.exit(0);

console.log(
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PostToolUse",
      additionalContext:
        "content/ changed: rebuild the index with `pnpm index` (Windows: `pnpm index:docker`), " +
        "then run `pnpm test:rag` (Windows: `bash scripts/index-docker.sh test-rag`) and commit data/index.json with the content.",
    },
  }),
);
