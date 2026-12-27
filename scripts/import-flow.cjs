// Import from a local checkout of the Flow Exercise Dataset.
const fs = require('node:fs');
const path = require('node:path');
const source = process.argv[2];
if (!source) throw new Error('Pass the Flow dataset directory.');
const output = path.resolve('src/fitness/flow');
fs.mkdirSync(output, { recursive: true });
const rows = JSON.parse(fs.readFileSync(path.join(source, 'data/exercises.json'), 'utf8'));
const groups = {};
const lookup = {};
function category(row) {
  const target = String(row.target).toLowerCase();
  if (row.bodyPart === 'upper arms') return target.includes('triceps') ? 'Triceps' : 'Biceps';
  if (row.bodyPart === 'upper legs') return /glute|adductor|abductor/.test(target) ? 'Glutes' : 'Legs';
  if (row.bodyPart === 'lower legs') return 'Calves';
  if (row.bodyPart === 'waist') return 'Core';
  if (row.bodyPart === 'lower arms') return 'Forearms';
  return row.bodyPart.charAt(0).toUpperCase() + row.bodyPart.slice(1);
}
for (const row of rows) {
  const group = category(row);
  lookup[row.name.toLowerCase()] = [group, row.id];
  const frames = row.animation ? row.animation.frames.map(file => {
    const svg = fs.readFileSync(path.join(source, file), 'utf8');
    return svg.slice(svg.indexOf('<svg')).trim();
  }) : [];
  (groups[group] ||= []).push({
    id: row.id, name: row.name.replace(/\b\w/g, c => c.toUpperCase()),
    equipment: row.equipment, type: /body weight|assisted body weight/i.test(row.equipment) ? 'Bodyweight' : 'Weighted',
    frames, duration: row.animation?.frameDurationMs || 0,
  });
}
for (const [group, entries] of Object.entries(groups)) {
  fs.writeFileSync(path.join(output, group.toLowerCase() + '.json'), JSON.stringify(entries));
}
const names = Object.keys(groups).sort();
fs.writeFileSync(path.join(output, 'lookup.json'), JSON.stringify(lookup));
fs.writeFileSync(path.join(output, 'index.ts'),
  'export const flowCategories = ' + JSON.stringify(names) + ' as const;\n' +
  'export const flowGroups: Record<string, () => FlowExercise[]> = {\n' +
  names.map(name => '  ' + JSON.stringify(name) + ': () => require("./' + name.toLowerCase() + '.json"),').join('\n') +
  '\n};\n' +
  "export type FlowExercise = { id: string; name: string; equipment: string; type: 'Weighted' | 'Bodyweight'; frames: string[]; duration: number };\n");
for (const file of ['LICENSE', 'ARTWORK-LICENSE', 'NOTICE.md']) {
  fs.copyFileSync(path.join(source, file), path.join(output, file));
}
