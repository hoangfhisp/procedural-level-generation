import { writeFileSync } from 'node:fs';
import { generateLevel } from './core/levelGenerator.js';
import { toMinimalJson } from './core/types.js';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    }
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const level = generateLevel({
  width: args.width ?? 10,
  height: args.height ?? 10,
  difficulty: args.difficulty ?? 5,
  seed: args.seed ?? `cli-${Date.now()}`,
  energy: args.energy ?? 5,
  candidates: args.candidates ?? 35,
  targetCoverage: args.coverage !== undefined ? Number(args.coverage) : null,
  mask: args.mask ?? 'NONE',
});

const json = JSON.stringify(toMinimalJson(level), null, 2);

if (args.out) {
  writeFileSync(args.out, json, 'utf8');
  console.log(`Saved level to ${args.out}`);
} else {
  console.log(json);
}

console.error(
  `[${level.width}x${level.height} | Diff ${level.difficulty} (${level.label}) | ` +
    `Score: ${level.difficultyScore} | Coverage: ${(level.coverage * 100).toFixed(1)}% | ` +
    `Arrows: ${level.arrowCount} | Depth: ${level.dependencyDepth} | ${level.meta.generationMs}ms]`
);
