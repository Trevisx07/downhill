// Fails when text a user can read contains a dash or italic style we do not allow.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');

const banned = [
  { name: 'em dash', pattern: /\u2014|&mdash;|&#8212;|&#x2014;/i },
  { name: 'en dash', pattern: /\u2013|&ndash;|&#8211;|&#x2013;/i },
  { name: '<em> tag', pattern: /<em(\s[^>]*)?>/i },
  { name: '<i> tag', pattern: /<i(\s[^>]*)?>/i },
  { name: 'italic font style', pattern: /font-style:\s*italic/i },
];

const sourceFiles = readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name));

const pages = [
  'index.html',
  'lab.html',
  'public/manifest.webmanifest',
  'README.md',
  'THIRD_PARTY.md',
].map((name) => join(root, name));

const problems = [...sourceFiles, ...pages].flatMap((path) =>
  readFileSync(path, 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      banned
        .filter(({ pattern }) => pattern.test(line))
        .map(({ name }) => `${path}:${index + 1} contains banned copy: ${name}`),
    ),
);

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`Copy check passed (${sourceFiles.length + pages.length} files).`);
