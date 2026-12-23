// Fails when something shown through tr() has no Sinhala and Tamil entry.
const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'src');
const table = fs.readFileSync(path.join(src, 'lib', 'strings.ts'), 'utf8');
const known = new Set([...table.matchAll(/^ {2}("(?:[^"\\]|\\.)*"): \[/gm)].map((m) => JSON.parse(m[1])));

const files = fs.readdirSync(src, { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.endsWith('strings.ts'));
const missing = [];
for (const f of files) {
  const code = fs.readFileSync(path.join(src, f), 'utf8');
  for (const call of code.matchAll(/\btr\(/g)) {
    // The text of this call: up to its closing bracket, minus the placeholder values.
    let depth = 0;
    let end = call.index + 2;
    for (; end < code.length; end++) {
      if (code[end] === '(') depth++;
      if (code[end] === ')' && --depth === 0) break;
    }
    const args = code.slice(call.index + 3, end).split(/,\s*\{/)[0];
    // Quoted literals, both sides of a ternary included; comparison values are not shown.
    for (const m of args.matchAll(/(?<![=!]== )(?<![\w[])(['"])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      if (!known.has(m[2])) missing.push(`${f}: ${m[2]}`);
    }
  }
}
if (missing.length) {
  console.error(`Missing translations:\n${[...new Set(missing)].join('\n')}`);
  process.exit(1);
}
console.log(`${known.size} strings translated`);
