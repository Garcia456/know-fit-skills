import { runCli } from './run.js';

const result = runCli(process.argv.slice(2));
process.stdout.write(`${JSON.stringify(result.output)}\n`);
process.exitCode = result.exitCode;
