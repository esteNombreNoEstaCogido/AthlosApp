export const WORKOUT_ACHIEVEMENTS = [
  { id: 'first-day', days: 1, title: 'Primer paso', description: 'Has registrado tu primer día de entrenamiento.' },
  { id: 'three-days', days: 3, title: 'En marcha', description: 'Tres días sumando esfuerzo.' },
  { id: 'one-week', days: 7, title: 'Semana fuerte', description: 'Siete días de entrenamiento completados.' },
  { id: 'two-weeks', days: 14, title: 'Imparable', description: 'Catorce días construyendo constancia.' },
  { id: 'thirty-days', days: 30, title: 'Hábito de acero', description: 'Treinta días dando un paso más.' },
  { id: 'fifty-days', days: 50, title: 'Leyenda Athlos', description: 'Cincuenta días de progreso.' },
];

export const getWorkoutAchievementAtCount = (completedDays) => (
  WORKOUT_ACHIEVEMENTS.find(achievement => achievement.days === completedDays) || null
);

export const getWorkoutAchievementProgress = (completedDays) => {
  const parsedCount = Number(completedDays);
  const count = Number.isFinite(parsedCount) ? Math.max(0, Math.floor(parsedCount)) : 0;
  const unlocked = WORKOUT_ACHIEVEMENTS.filter(achievement => achievement.days <= count);
  const next = WORKOUT_ACHIEVEMENTS.find(achievement => achievement.days > count) || null;

  return {
    completedDays: count,
    unlockedIds: unlocked.map(achievement => achievement.id),
    next,
    remaining: next ? next.days - count : 0,
    percent: next ? Math.min(100, Math.round((count / next.days) * 100)) : 100,
  };
};
