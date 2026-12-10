#!/usr/bin/env node
import { generateProject } from '../project.mjs';
import { isStop, migrate } from '../migrate.mjs';

const usage = `Usage:
  bitakit-data generate           join the model files and write the typed client files
  bitakit-data migrate            write a migration for what changed in the models and apply it
  bitakit-data migrate deploy     apply the migrations that are not yet in the database
  bitakit-data migrate status     say which migrations are applied

Options (migrate):
  --name <name>         name of the new migration (default: models)
  --migrations <path>   the migrations folder (default: db/migrations)
  --allow-removal       accept a change that removes or renames a table or column
`;

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  const [, value] = args.splice(index, 2);
  if (value === undefined || value.startsWith('--')) throw new Error(`${name} needs a value.`);
  return value;
};
const flag = (name) => {
  const index = args.indexOf(name);
  if (index < 0) return false;
  args.splice(index, 1);
  return true;
};

try {
  if (flag('--help') || flag('-h') || !args.length) {
    console.log(usage);
  } else {
    const name = option('--name');
    const migrations = option('--migrations');
    const allowRemoval = flag('--allow-removal');
    const [area, command = 'dev', ...rest] = args;
    if (area === 'generate' && args.length === 1) await generateProject(process.cwd());
    else if (area !== 'migrate' || rest.length) throw new Error(usage);
    else process.exitCode = await migrate({ command, name, migrations, allowRemoval });
  }
} catch (error) {
  console.error(isStop(error) ? error.message : error);
  process.exitCode = 1;
}
