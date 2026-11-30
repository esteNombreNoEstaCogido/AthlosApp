import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cloneWorkoutDays,
  getCopyableClientRoutines,
  getTemplateRecommendations,
  inferTrainingLevel,
} from '../src/utils/workoutTemplates.js';

test('infers an approximate level from common experience answers', () => {
  assert.equal(inferTrainingLevel('4 meses'), 'beginner');
  assert.equal(inferTrainingLevel('1 año'), 'intermediate');
  assert.equal(inferTrainingLevel('3 años'), 'advanced');
  assert.equal(inferTrainingLevel('5'), '');
  assert.equal(inferTrainingLevel(''), '');
});

test('ranks matching templates first using questionnaire profile fields', () => {
  const templates = [
    { id: 'advanced', level: 'advanced', objective: 'Fuerza', trainingDays: 5, trainingPlace: 'Gimnasio completo' },
    { id: 'match', level: 'intermediate', objective: 'Ganancia de masa', trainingDays: 3, trainingPlace: 'Gimnasio completo' },
    { id: 'beginner', level: 'beginner', objective: 'Salud / longevidad', trainingDays: 2 },
  ];

  const ranked = getTemplateRecommendations(templates, {
    trainingExperience: '1 año',
    mainObjective: 'Ganancia de masa',
    trainingDays: '3',
    trainingPlace: 'Gimnasio completo',
  });

  assert.equal(ranked[0].template.id, 'match');
  assert.ok(ranked[0].score > ranked[1].score);
});

test('clones workout days with independent exercise data and unique IDs', () => {
  const days = [
    { id: 1, title: 'Día 1', exercises: [{ name: 'Sentadilla', s: 3 }] },
    { id: 2, title: 'Día 2', exercises: [{ name: 'Peso muerto', s: 3 }] },
  ];
  const copy = cloneWorkoutDays(days, 5000);

  assert.equal(copy[0].id, 5000);
  assert.equal(copy[1].id, 5001);
  assert.notEqual(copy[0], days[0]);
  assert.notEqual(copy[0].exercises[0], days[0].exercises[0]);
  copy[0].exercises[0].s = 5;
  assert.equal(days[0].exercises[0].s, 3);
});

test('lists only other clients with routines as copy sources', () => {
  const clients = [
    { id: 'target', profile: { workoutData: { days: [] } } },
    { id: 'source', profile: { workoutData: { days: [{ id: 1 }] } } },
    { id: 'empty', profile: { workoutData: { days: [] } } },
    { id: 'missing', profile: {} },
  ];

  assert.deepEqual(getCopyableClientRoutines(clients, 'target').map(client => client.id), ['source']);
});
