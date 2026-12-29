import { parseCliArgs } from "./cli-args.parser.mjs";
import { printUsage } from "./cli-usage.printer.mjs";
import { syncConfig } from "./config/sync.config.mjs";
import { handleGitLabInspect, runGitLabFlow } from "./gitlab.handler.mjs";

const VALID_TARGETS = new Set(["gitlab", "all", "gitlab-events"]);

async function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    printUsage();
    return;
  }

  const options = parseCliArgs(argv, syncConfig);
  if (options.help || !options.target) {
    printUsage();
    return;
  }

  if (!VALID_TARGETS.has(options.target)) {
    throw new Error(`Unsupported target: ${options.target}`);
  }

  if (options.target === "gitlab-events") {
    await handleGitLabInspect(options);
    return;
  }

  if (options.target === "gitlab" || options.target === "all") {
    await runGitLabFlow(options);
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
