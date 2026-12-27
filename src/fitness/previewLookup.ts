import lookup from './flow/lookup.json';
import { flowGroups } from './flow';

const aliases: Record<string, string> = {
  'dumbbell press': 'dumbbell bench press',
  'push-ups': 'push-up',
  'jump squat': 'jump squat',
};

export function findPreview(name: string): string[] | undefined {
  const normalized = name.toLowerCase();
  const match = (lookup as Record<string, string[]>)[aliases[normalized] || normalized];
  return match ? flowGroups[match[0]]?.().find(item => item.id === match[1])?.frames : undefined;
}
