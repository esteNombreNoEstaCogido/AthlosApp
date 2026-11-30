import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkoutSetInput } from '../src/utils/workoutLogInput.js';

test('requires both weight and reps instead of inferring missing values', () => {
  assert.equal(parseWorkoutSetInput('', ''), null);
  assert.equal(parseWorkoutSetInput('20', ''), null);
  assert.equal(parseWorkoutSetInput('', '10'), null);
});

test('accepts valid weights and whole-number reps, including bodyweight sets', () => {
  assert.deepEqual(parseWorkoutSetInput('22.5', '8'), { weight: 22.5, reps: 8 });
  assert.deepEqual(parseWorkoutSetInput('0', '12'), { weight: 0, reps: 12 });
});

test('rejects malformed, fractional, and out-of-range values', () => {
  assert.equal(parseWorkoutSetInput('abc', '8'), null);
  assert.equal(parseWorkoutSetInput('20', '8.5'), null);
  assert.equal(parseWorkoutSetInput('-1', '8'), null);
  assert.equal(parseWorkoutSetInput('501', '8'), null);
  assert.equal(parseWorkoutSetInput('20', '101'), null);
});
