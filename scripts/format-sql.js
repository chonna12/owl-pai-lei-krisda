// Format SQL files, or use --check to validate formatting without writing files.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { format } from 'sql-formatter';

const directory = new URL('../backend/database/', import.meta.url);
const check = process.argv.includes('--check');
const options = {
  language: 'postgresql',
  tabWidth: 2,
  keywordCase: 'preserve',
  dataTypeCase: 'preserve',
  functionCase: 'preserve',
  identifierCase: 'preserve',
};

// Format supported SQL bodies; preserve PostgreSQL syntax that the formatter cannot parse.
function formatBodies(sql) {
  return sql.replace(/(\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$)([\s\S]*?)\1/g, (original, tag, body) => {
    try {
      const lines = format(body, options).trim().split('\n');
      return (
        tag + '\n' + lines.map((line) => (line.trim() ? '  ' + line : '')).join('\n') + '\n' + tag
      );
    } catch {
      return original;
    }
  });
}

for (const name of await readdir(directory)) {
  if (!name.endsWith('.sql')) continue;
  const path = new URL(name, directory);
  const source = await readFile(path, 'utf8');
  const formatted = formatBodies(format(source, options)).trimEnd() + '\n';
  if (source === formatted) continue;
  if (check) {
    console.error(`SQL needs formatting: ${name}`);
    process.exitCode = 1;
  } else {
    await writeFile(path, formatted);
    console.log(`Formatted ${name}`);
  }
}
