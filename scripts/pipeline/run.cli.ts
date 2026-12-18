import { usage } from "./production/args.ts";

const argv = process.argv.slice(2);
const cwd = process.cwd();
const flags = new Set(argv.map((arg) => arg.split("=", 1)[0]));

if (!argv.length || flags.has("--help") || flags.has("-h")) {
  console.log(usage);
} else if (flags.has("--inspect")) {
  const { inspectProduction } = await import("./production/inspect.ts");
  console.log(JSON.stringify(await inspectProduction(argv, cwd), null, 2));
} else {
  const { runProduction } = await import("./production/produce.ts");
  const explicit = flags.has("--deep") || flags.has("--produce");
  process.exitCode = await runProduction(
    explicit ? argv : ["--produce", ...argv],
    cwd,
    console.error,
  );
}
