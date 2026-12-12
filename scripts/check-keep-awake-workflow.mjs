import { readFileSync } from "node:fs";

const workflowPath = ".github/workflows/keep-awake.yml";
const scriptPath = "scripts/keep-awake.mjs";
const workflow = readFileSync(workflowPath, "utf8");
const script = readFileSync(scriptPath, "utf8");

function assert(condition, message) {
  if (!condition) {
    console.error(`${workflowPath}: ${message}`);
    process.exitCode = 1;
  }
}

assert(workflow.startsWith("name: Keep-awake\n"), "workflow name should stay recognizable");
assert(workflow.includes("schedule:"), "approved schedule must stay enabled");
assert(
  workflow.includes('cron: "17 18 */3 * *"'),
  "schedule must stay at 03:17 KST every third day",
);
assert((workflow.match(/cron:/g) || []).length === 1, "workflow must declare one cron");
assert(workflow.includes("workflow_dispatch:"), "manual dispatch should stay available");
assert(
  workflow.includes("- dry-run") && workflow.includes("- ping") && !workflow.includes("- live"),
  "manual dispatch must offer dry-run and ping only",
);
assert(
  workflow.includes("inputs.mode == 'dry-run'") && workflow.includes("inputs.mode == 'ping'"),
  "manual dispatch must accept only dry-run and ping",
);
assert(workflow.includes("contents: read"), "workflow permissions must stay contents: read");
assert(workflow.includes("persist-credentials: false"), "checkout must not persist credentials");
assert(workflow.includes("timeout-minutes: 5"), "job timeout must stay at 5 minutes");
assert(
  !workflow.includes("environment: production"),
  "keep-awake must not use the production environment",
);
assert(
  !/\bservice.role\b/i.test(workflow) && !workflow.includes("SERVICE_ROLE"),
  "workflow must not reference a privileged key",
);
assert(
  !workflow.includes("KEEP_AWAKE_TEST_BASE_URL"),
  "workflow must not enable the loopback test hook",
);
assert(
  workflow.includes("KEEP_AWAKE_MODE=ping node scripts/keep-awake.mjs"),
  "scheduled run must execute the ping mode",
);
assert(
  workflow.includes("KEEP_AWAKE_MODE: ${{ inputs.mode }}"),
  "manual run must pass the chosen mode",
);
assert(workflow.includes("node scripts/keep-awake.mjs"), "keep-awake must execute the local helper");

assert(!script.includes("ALLOWED_HOST_SUFFIX"), "host suffix allowlist must stay removed");
assert(
  !script.includes('endsWith(".supabase.co")'),
  "other Supabase hosts must not be allowed by suffix",
);
assert(
  script.includes("parsed.hostname !== ALLOWED_HOST"),
  "helper must accept only the single Re;Member host",
);
assert(
  script.includes('process.env.GITHUB_ACTIONS === "true"') &&
    script.includes('process.env.CI === "true"'),
  "loopback test base must be rejected in GitHub Actions and CI",
);
assert(
  script.includes('KEEP_AWAKE_PATH = "/rest/v1/gyms"') &&
    script.includes('KEEP_AWAKE_QUERY = "select=id&limit=0"') &&
    script.includes('method: "GET"') &&
    script.includes('Prefer: "count=none"'),
  "helper must stay a GET of the allowlisted zero-row path",
);
assert(
  script.includes("res.resume()") && script.includes("body discarded"),
  "response body must be discarded",
);
assert(
  script.includes("assertNoServiceRole") && script.includes("A service-role key is present"),
  "helper must refuse to run when a privileged key is set",
);
assert(
  script.includes("js/supabase-service.js") &&
    script.includes("config.anonKey") &&
    script.includes("js/config.js") &&
    script.includes('payload.role !== "anon"'),
  "helper must validate the publishable anon key used by the Supabase service",
);

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log("Keep-awake workflow static checks passed.");
