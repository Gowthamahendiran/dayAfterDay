import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const categories = ['back', 'biceps', 'calves', 'cardio', 'chest', 'core', 'forearms', 'glutes', 'legs', 'neck', 'shoulders', 'triceps'];
for (const category of categories) {
  test(category + ' contains usable animated SVG previews', () => {
    const exercises = JSON.parse(readFileSync(new URL('../src/fitness/flow/' + category + '.json', import.meta.url), 'utf8'));
    assert.ok(exercises.some(exercise => Array.isArray(exercise.frames) &&
      new Set(exercise.frames).size > 1 && exercise.frames.every(frame => typeof frame === 'string' && frame.includes('<svg'))));
  });
}
