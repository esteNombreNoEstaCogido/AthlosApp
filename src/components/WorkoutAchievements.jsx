import { Trophy } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { getWorkoutAchievementProgress, WORKOUT_ACHIEVEMENTS } from '../utils/workoutAchievements.js';

export const WorkoutAchievements = ({ completedDays = 0, palette }) => {
  const reduceMotion = useReducedMotion();
  const progress = getWorkoutAchievementProgress(completedDays);
  const accent = palette?.accent || '#f59e0b';
  const card = palette?.card || '#18181b';
  const text = palette?.text || '#f4f4f5';

  return (
    <section
      aria-labelledby="workout-achievements-title"
      className="rounded-2xl border border-zinc-800/80 p-4"
      style={{ backgroundColor: card, borderColor: `${accent}30`, color: text }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="rounded-xl p-2" style={{ backgroundColor: `${accent}18`, color: accent }}>
            <Trophy size={20} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 id="workout-achievements-title" className="text-sm font-black">Medallas de entrenamiento</h3>
            <p className="mt-0.5 text-[10px] opacity-65">
              {progress.completedDays} {progress.completedDays === 1 ? 'día entrenado' : 'días entrenados'}
            </p>
            <p className="mt-1 text-[9px] opacity-50">Cada fecha cuenta una vez al registrar una serie o terminar una sesión.</p>
          </div>
        </div>
        <span className="shrink-0 rounded-full px-2.5 py-1 text-[9px] font-black" style={{ backgroundColor: `${accent}18`, color: accent }}>
          {progress.unlockedIds.length}/{WORKOUT_ACHIEVEMENTS.length}
        </span>
      </div>

      <div className="mt-4">
        {progress.next ? (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[9px]">
              <span className="font-bold">Siguiente: {progress.next.title}</span>
              <span className="shrink-0 opacity-65">{progress.completedDays}/{progress.next.days}</span>
            </div>
            <div
              role="progressbar"
              aria-label={`Progreso hacia la medalla ${progress.next.title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
              className="h-2 overflow-hidden rounded-full bg-zinc-700/70"
            >
              <motion.div
                initial={false}
                animate={{ width: `${progress.percent}%` }}
                transition={{ duration: reduceMotion ? 0 : 0.45 }}
                className="h-full rounded-full"
                style={{ backgroundColor: accent }}
              />
            </div>
            <p className="mt-1.5 text-[9px] opacity-60">
              {progress.remaining === 1 ? '¡Te falta 1 día!' : `Te faltan ${progress.remaining} días`}
            </p>
          </>
        ) : (
          <p className="text-[10px] font-bold" style={{ color: accent }}>¡Has desbloqueado todos los logros!</p>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2" role="list" aria-label="Colección de medallas">
        {WORKOUT_ACHIEVEMENTS.map(achievement => {
          const unlocked = progress.unlockedIds.includes(achievement.id);
          return (
            <div
              key={achievement.id}
              role="listitem"
              aria-label={`${unlocked ? 'Desbloqueada' : 'Bloqueada'}: ${achievement.title}, ${achievement.days} ${achievement.days === 1 ? 'día' : 'días'}`}
              title={achievement.description}
              className={`flex min-h-20 flex-col items-center justify-center rounded-xl border p-2 text-center transition-colors ${unlocked ? '' : 'opacity-45 grayscale'}`}
              style={unlocked ? { borderColor: `${accent}45`, backgroundColor: `${accent}12` } : { borderColor: 'rgba(161,161,170,0.18)', backgroundColor: 'rgba(39,39,42,0.45)' }}
            >
              <Trophy size={19} aria-hidden="true" style={{ color: unlocked ? accent : '#a1a1aa' }} />
              <span className="mt-1 text-[8px] font-black leading-tight">{achievement.title}</span>
              <span className="mt-0.5 text-[8px] opacity-65">{achievement.days} {achievement.days === 1 ? 'día' : 'días'}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
};
