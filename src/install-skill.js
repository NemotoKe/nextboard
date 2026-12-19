import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dest = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'skills', 'nextboard');
const entry = join(dest, 'run.mjs');
const marker = '// Installed by nextboard';
if (existsSync(dest) && (!existsSync(entry) || !readFileSync(entry, 'utf8').startsWith(marker))) {
  console.error('同名のスキルがあります。上書きしません。', dest);
  process.exit(1);
}

mkdirSync(dest, { recursive: true });
const cli = new URL('./cli.js', import.meta.url);
writeFileSync(entry, marker + '\nimport ' + JSON.stringify(cli.href) + ';\n');
copyFileSync(fileURLToPath(new URL('../skills/nextboard/SKILL.md', import.meta.url)), join(dest, 'SKILL.md'));
console.log('登録しました。Claude Code で /nextboard を使用できます。', dest);
