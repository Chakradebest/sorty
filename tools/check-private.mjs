// Stops a commit that would publish something personal: this repository is public.
// Runs before every commit once hooks are on, see docs/DEVELOPMENT.md.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { basename } from 'node:path';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const quietly = (...args) => {
  try {
    return git(...args);
  } catch {
    return '';
  }
};

// The name of the account is public anyway: it's in the project's address.
const owner = /github\.com[/:]([^/]+)\//.exec(quietly('remote', 'get-url', 'origin'))?.[1];
const words = [
  userInfo().username,
  basename(homedir()),
  quietly('config', '--global', 'user.email').split('@')[0],
  ...(process.env.SORTY_PRIVATE ?? '').split(','),
]
  .map((word) => word?.trim().toLowerCase() ?? '')
  .filter((word) => word.length > 2);
const patterns = [
  ['a path on this computer', /[a-z]:[\\/]+users[\\/]+(?![\\/]|ana\b|you\b)/i],
  ['an email address', /[\w.+-]+@(gmail|outlook|hotmail|icloud|yahoo)\./i],
  ['a key or token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,}|sk-[\w-]{30,}|AKIA[0-9A-Z]{16})\b/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0');
const problems = [];
for (const path of new Set(files.filter(Boolean))) {
  let text;
  try {
    text = readFileSync(path, 'latin1');
  } catch {
    // Deleted, but not committed yet.
    continue;
  }
  if (owner) text = text.replaceAll(new RegExp(owner, 'gi'), '');
  const lower = text.toLowerCase();
  const word = words.find((candidate) => lower.includes(candidate));
  const pattern = patterns.find(([, candidate]) => candidate.test(text));
  if (word) problems.push(`${path}: a personal name or word`);
  else if (pattern) problems.push(`${path}: ${pattern[0]}`);
}
if (problems.length > 0) {
  console.error(`This would publish something personal:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`${files.length} files checked. Nothing personal in them.`);
