export const parseWorkoutSetInput = (weightInput, repsInput) => {
  const weightText = String(weightInput ?? '').trim();
  const repsText = String(repsInput ?? '').trim();
  if (!weightText || !repsText) return null;

  const weight = Number(weightText);
  const reps = Number(repsText);
  if (!Number.isFinite(weight) || weight < 0 || weight > 500) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > 100) return null;

  return { weight, reps };
};
