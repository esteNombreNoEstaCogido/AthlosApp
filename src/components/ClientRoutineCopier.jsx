import { useMemo, useState } from 'react';
import { Copy } from 'lucide-react';
import { getCopyableClientRoutines } from '../utils/workoutTemplates.js';

export const ClientRoutineCopier = ({ clients = [], targetClientId = '', targetDays = [], onCopy }) => {
  const [sourceClientId, setSourceClientId] = useState('');
  const [mode, setMode] = useState('replace');
  const sourceClients = useMemo(
    () => getCopyableClientRoutines(clients, targetClientId),
    [clients, targetClientId]
  );
  const sourceClient = sourceClients.find(client => client.id === sourceClientId);
  const sourceDays = Array.isArray(sourceClient?.profile?.workoutData?.days)
    ? sourceClient.profile.workoutData.days
    : [];
  const exerciseCount = sourceDays.reduce(
    (total, day) => total + (Array.isArray(day.exercises) ? day.exercises.length : 0),
    0
  );

  const handleCopy = () => {
    if (!sourceClient || !onCopy) return;
    onCopy(sourceClient.id, mode);
    setSourceClientId('');
  };

  return (
    <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3" aria-label="Copiar rutina existente">
      <div>
        <h4 className="text-[9px] font-black uppercase text-zinc-200">Copiar rutina de otro cliente</h4>
        <p className="mt-1 text-[8px] text-zinc-500">Elige una rutina ya creada y revisa sus días antes de copiarla.</p>
      </div>
      {sourceClients.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-800 p-3 text-center text-[8px] text-zinc-500">
          No hay otros clientes con rutinas para copiar.
        </p>
      ) : (
        <>
          <label className="block text-[8px] font-bold uppercase text-zinc-500">
            Rutina de cliente
            <select
              aria-label="Rutina de cliente para copiar"
              value={sourceClient?.id || ''}
              onChange={event => setSourceClientId(event.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-xs font-medium normal-case text-white outline-none focus:border-amber-500"
            >
              <option value="">Selecciona un cliente</option>
              {sourceClients.map(({ id, profile }) => (
                <option key={id} value={id}>
                  {profile.name || id} · {profile.workoutData.days.length} días
                </option>
              ))}
            </select>
          </label>
          {sourceClient && (
            <div className="space-y-1 rounded-lg border border-amber-500/15 bg-amber-500/[0.04] p-2.5">
              <p className="text-[8px] font-bold text-zinc-300">
                Vista previa: {sourceDays.length} días · {exerciseCount} ejercicios
              </p>
              {sourceDays.map((day, index) => (
                <p key={`${day.id ?? index}-${index}`} className="truncate text-[8px] text-zinc-500">
                  • {day.title || `Día ${index + 1}`} · {Array.isArray(day.exercises) ? day.exercises.length : 0} ejercicios
                </p>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Modo de copia de rutina">
            <button
              type="button"
              aria-pressed={mode === 'replace'}
              onClick={() => setMode('replace')}
              className={`rounded-lg border px-2 py-2 text-[8px] font-black uppercase ${mode === 'replace' ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-zinc-800 text-zinc-500'}`}
            >
              Reemplazar rutina
            </button>
            <button
              type="button"
              aria-pressed={mode === 'append'}
              onClick={() => setMode('append')}
              className={`rounded-lg border px-2 py-2 text-[8px] font-black uppercase ${mode === 'append' ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-zinc-800 text-zinc-500'}`}
            >
              Añadir días
            </button>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            disabled={!sourceClient}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-[9px] font-black uppercase text-black disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Copy size={13} />
            {mode === 'append' ? 'Añadir días copiados' : 'Copiar rutina'}
          </button>
          {mode === 'replace' && targetDays.length > 0 && (
            <p className="text-[8px] text-amber-200">La rutina actual se guardará en el historial antes de reemplazarla.</p>
          )}
        </>
      )}
    </section>
  );
};
