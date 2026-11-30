import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkoutAchievementAtCount, getWorkoutAchievementProgress, WORKOUT_ACHIEVEMENTS } from '../src/utils/workoutAchievements.js';

test('unlocks every achievement at its exact training-day count and not before', () => {
  for (const [index, achievement] of WORKOUT_ACHIEVEMENTS.entries()) {
    const progressAtMilestone = getWorkoutAchievementProgress(achievement.days);
    const progressBeforeMilestone = getWorkoutAchievementProgress(achievement.days - 1);

    assert.equal(getWorkoutAchievementAtCount(achievement.days).id, achievement.id);
    assert.ok(progressAtMilestone.unlockedIds.includes(achievement.id));
    assert.ok(!progressBeforeMilestone.unlockedIds.includes(achievement.id));
    assert.equal(progressAtMilestone.next?.days ?? null, WORKOUT_ACHIEVEMENTS[index + 1]?.days ?? null);
  }

  assert.equal(getWorkoutAchievementAtCount(2), null);
});

test('reports progress toward the next achievement without losing earned medals', () => {
  assert.deepEqual(getWorkoutAchievementProgress(2), {
    completedDays: 2,
    unlockedIds: ['first-day'],
    next: { id: 'three-days', days: 3, title: 'En marcha', description: 'Tres días sumando esfuerzo.' },
    remaining: 1,
    percent: 67,
  });
});

test('handles empty, invalid, and fully completed progress', () => {
  assert.equal(getWorkoutAchievementProgress(-1).completedDays, 0);
  assert.equal(getWorkoutAchievementProgress('invalid').percent, 0);
  assert.equal(getWorkoutAchievementProgress(Infinity).completedDays, 0);
  assert.equal(getWorkoutAchievementProgress(50).next, null);
  assert.equal(getWorkoutAchievementProgress(50).percent, 100);
});
