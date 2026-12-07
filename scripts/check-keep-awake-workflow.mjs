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

assert(
  workflow.startsWith("name: Keep-awake (trial)\n"),
  "workflow name should stay recognizable",
);
assert(
  !/^\s*schedule\s*:/m.test(workflow) && !/^\s*cron\s*:/m.test(workflow),
  "production schedule must stay disabled in the trial",
);
assert(
  workflow.includes("workflow_dispatch:"),
  "manual dry-run dispatch should stay available",
);
assert(
  workflow.includes("- dry-run") && !workflow.includes("- ping") && !workflow.includes("- live"),
  "manual dispatch must offer dry-run only",
);
assert(
  !workflow.includes("environment: production"),
  "dry run must not use the production environment",
);
assert(
  !/\bservice.role\b/i.test(workflow) && !workflow.includes("SERVICE_ROLE"),
  "workflow must not reference a service-role key",
);
assert(
  !workflow.includes("KEEP_AWAKE_TEST_BASE_URL") && !workflow.includes("KEEP_AWAKE_MODE: ping"),
  "workflow must not enable ping or the loopback test hook",
);
assert(
  workflow.includes("KEEP_AWAKE_MODE: dry-run"),
  "manual run must force dry-run mode",
);
assert(
  workflow.includes("node scripts/keep-awake.mjs"),
  "dry run must execute the local helper",
);
assert(
  script.includes('KEEP_AWAKE_PATH = "/rest/v1/gyms"') &&
    script.includes('KEEP_AWAKE_QUERY = "select=id&limit=0"') &&
    script.includes('method: "GET"'),
  "helper must stay a GET of the allowlisted zero-row path",
);
assert(
  script.includes("assertNoServiceRole") && script.includes("A service-role key is present"),
  "helper must refuse to run when a service-role key is set",
);

if (process.exitCode) {
  process.exit(process.exitCode);
}

console.log("Keep-awake workflow static checks passed.");
