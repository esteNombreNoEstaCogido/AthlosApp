import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, ChevronRight, Dumbbell, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { getTemplateRecommendations } from '../utils/workoutTemplates.js';

const LEVEL_LABELS = {
  beginner: 'Principiante',
  intermediate: 'Intermedio',
  advanced: 'Avanzado',
  all: 'Todos los niveles',
};

const OBJECTIVES = [
  'Ganancia de masa',
  'Pérdida de grasa',
  'Fuerza',
  'Salud / longevidad',
  'Recomposición',
  'Rendimiento deportivo',
];

const emptyTemplateForm = {
  name: '',
  level: 'all',
  objective: '',
  trainingDays: '',
  trainingPlace: '',
  equipment: '',
};

export const WorkoutTemplateLibrary = ({
  templates = [],
  clients = [],
  initialClientId = '',
  onClose,
  onSave,
  onDelete,
  onAssign,
}) => {
  const [targetClientId, setTargetClientId] = useState(initialClientId);
  const [sourceClientId, setSourceClientId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [objectiveFilter, setObjectiveFilter] = useState('');
  const [assignmentMode, setAssignmentMode] = useState('replace');
  const [form, setForm] = useState(emptyTemplateForm);
  const [editingTemplateId, setEditingTemplateId] = useState('');
  const [formError, setFormError] = useState('');

  const targetClient = clients.find(client => client.id === targetClientId);
  const sourceClient = clients.find(client => client.id === sourceClientId);
  const sourceDays = Array.isArray(sourceClient?.profile?.workoutData?.days) ? sourceClient.profile.workoutData.days : [];

  useEffect(() => {
    if (initialClientId && clients.some(client => client.id === initialClientId) && targetClientId !== initialClientId) {
      setTargetClientId(initialClientId);
    } else if (!clients.some(client => client.id === targetClientId)) {
      setTargetClientId(clients[0]?.id || '');
    }

    if (!clients.some(client => client.id === sourceClientId)) {
      const firstWithRoutine = clients.find(client => Array.isArray(client.profile?.workoutData?.days) && client.profile.workoutData.days.length > 0);
      setSourceClientId(firstWithRoutine?.id || '');
    }
  }, [clients, initialClientId, sourceClientId, targetClientId]);

  const recommendations = useMemo(
    () => getTemplateRecommendations(templates, targetClient?.profile),
    [templates, targetClient]
  );
  const filteredTemplates = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('es');
    return recommendations.filter(({ template }) => {
      const matchesQuery = !query || `${template.name || ''} ${template.objective || ''} ${template.equipment || ''}`
        .toLocaleLowerCase('es').includes(query);
      const matchesLevel = !levelFilter || template.level === levelFilter;
      const matchesObjective = !objectiveFilter || template.objective === objectiveFilter;
      return matchesQuery && matchesLevel && matchesObjective;
    });
  }, [recommendations, search, levelFilter, objectiveFilter]);

  useEffect(() => {
    if (!filteredTemplates.some(({ template }) => template.id === selectedTemplateId)) {
      setSelectedTemplateId(filteredTemplates[0]?.template.id || '');
    }
  }, [filteredTemplates, selectedTemplateId]);

  const selectedTemplate = templates.find(template => template.id === selectedTemplateId);
  const selectedProfile = targetClient?.profile?.questionnaire || {};
  const hasProfile = Object.values(selectedProfile).some(value => String(value || '').trim());
  const hasSafetyNotes = Boolean(
    selectedProfile.injuries
    || selectedProfile.surgeries
    || selectedProfile.medicalConditions
    || selectedProfile.forbiddenExercises
    || selectedProfile.mobilityLimits
  );
  const previewDays = Array.isArray(selectedTemplate?.days) ? selectedTemplate.days : [];

  const editTemplate = template => {
    setEditingTemplateId(template.id);
    setForm({
      name: template.name || '',
      level: template.level || 'all',
      objective: template.objective || '',
      trainingDays: template.trainingDays ? String(template.trainingDays) : '',
      trainingPlace: template.trainingPlace || '',
      equipment: template.equipment || '',
    });
    setFormError('');
  };

  const resetForm = () => {
    setEditingTemplateId('');
    setForm(emptyTemplateForm);
    setFormError('');
  };

  const saveTemplate = event => {
    event.preventDefault();
    const name = form.name.trim();
    const days = editingTemplateId
      ? templates.find(template => template.id === editingTemplateId)?.days || []
      : sourceDays;

    if (!name) {
      setFormError('Escribe un nombre para la plantilla.');
      return;
    }
    if (!Array.isArray(days) || days.length === 0) {
      setFormError('Elige un cliente con una rutina antes de guardarla.');
      return;
    }

    onSave({
      id: editingTemplateId || `tmpl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      name,
      level: form.level,
      objective: form.objective,
      trainingDays: Number(form.trainingDays) || '',
      trainingPlace: form.trainingPlace,
      equipment: form.equipment.trim(),
      days,
      updatedAt: new Date().toISOString(),
    });
    resetForm();
  };

  const assignSelectedTemplate = () => {
    if (!targetClientId || !selectedTemplate || previewDays.length === 0) return;
    onAssign(targetClientId, selectedTemplate, assignmentMode);
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center bg-black/90 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-t-[2rem] border border-zinc-800 bg-zinc-950 p-4 text-white shadow-2xl sm:rounded-[2rem] sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-amber-400">
              <BookOpen size={18} /> Biblioteca de plantillas
            </h2>
            <p className="mt-1 text-[10px] text-zinc-500">Guarda rutinas reutilizables y asígnalas tras revisar la vista previa.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar biblioteca" className="rounded-xl p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white">
            <X size={20} />
          </button>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
          <section className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-[9px] font-bold uppercase text-zinc-500">
                Cliente para sugerencias / asignación
                <select value={targetClientId} onChange={event => setTargetClientId(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-800 bg-black px-3 py-3 text-xs font-medium normal-case text-white outline-none focus:border-amber-500">
                  <option value="">Selecciona un cliente</option>
                  {clients.map(client => <option key={client.id} value={client.id}>{client.profile.name || client.id}</option>)}
                </select>
              </label>
              <label className="text-[9px] font-bold uppercase text-zinc-500">
                Nivel para filtrar
                <select value={levelFilter} onChange={event => setLevelFilter(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-800 bg-black px-3 py-3 text-xs font-medium normal-case text-white outline-none focus:border-amber-500">
                  <option value="">Todos los niveles</option>
                  {Object.entries(LEVEL_LABELS).map(([value, label]) => value !== 'all' && <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>

            {targetClient && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
                <p className="text-[9px] font-black uppercase text-amber-300">Perfil usado para ordenar</p>
                <p className="mt-1 text-[10px] text-zinc-300">
                  {hasProfile
                    ? `${selectedProfile.mainObjective || 'Objetivo sin indicar'} · ${selectedProfile.trainingDays || '?'} días · ${selectedProfile.trainingExperience || 'experiencia sin indicar'}`
                    : 'Cuestionario sin completar: las plantillas se muestran sin personalización.'}
                </p>
                {hasSafetyNotes && <p className="mt-2 text-[9px] font-bold text-amber-200">Revisa lesiones, limitaciones y ejercicios excluidos antes de asignar.</p>}
                <p className="mt-1 text-[8px] text-zinc-500">La recomendación por nivel es orientativa; confirma la adecuación como entrenador.</p>
              </div>
            )}

            <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
              <label className="relative block">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Buscar nombre, objetivo o material" className="w-full rounded-xl border border-zinc-800 bg-black py-3 pl-9 pr-3 text-xs text-white outline-none focus:border-amber-500" />
              </label>
              <select value={objectiveFilter} onChange={event => setObjectiveFilter(event.target.value)} aria-label="Filtrar por objetivo" className="rounded-xl border border-zinc-800 bg-black px-3 py-3 text-xs text-white outline-none focus:border-amber-500">
                <option value="">Todos los objetivos</option>
                {OBJECTIVES.map(objective => <option key={objective} value={objective}>{objective}</option>)}
              </select>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {filteredTemplates.map(({ template, score }) => {
                const isSelected = template.id === selectedTemplateId;
                const dayCount = Array.isArray(template.days) ? template.days.length : 0;
                const exerciseCount = (template.days || []).reduce((total, day) => total + (Array.isArray(day.exercises) ? day.exercises.length : 0), 0);
                return (
                  <article key={template.id} className={`rounded-xl border p-3 ${isSelected ? 'border-amber-500/50 bg-amber-500/5' : 'border-zinc-800 bg-zinc-900/60'}`}>
                    <button type="button" onClick={() => setSelectedTemplateId(template.id)} className="w-full text-left">
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-black text-white">{template.name}</span>
                          <span className="mt-1 block text-[9px] text-zinc-400">
                            {LEVEL_LABELS[template.level] || 'Sin nivel'} · {template.objective || 'Sin objetivo'} · {dayCount} días · {exerciseCount} ejercicios
                          </span>
                          {(template.trainingDays || template.trainingPlace || template.equipment) && (
                            <span className="mt-1 block truncate text-[8px] text-zinc-500">
                              {template.trainingDays ? `${template.trainingDays} días/semana` : ''}
                              {template.trainingPlace ? ` · ${template.trainingPlace}` : ''}
                              {template.equipment ? ` · ${template.equipment}` : ''}
                            </span>
                          )}
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[8px] font-black ${score > 0 ? 'bg-emerald-500/10 text-emerald-300' : 'bg-zinc-800 text-zinc-500'}`}>
                          {score > 0 ? 'Sugerida' : 'Disponible'}
                        </span>
                      </span>
                    </button>
                    <div className="mt-2 flex gap-2 border-t border-zinc-800/80 pt-2">
                      <button type="button" onClick={() => editTemplate(template)} className="flex items-center gap-1 text-[8px] font-black uppercase text-zinc-400 hover:text-amber-300"><Pencil size={11} /> Editar</button>
                      <button type="button" onClick={() => {
                        if (window.confirm(`¿Eliminar la plantilla "${template.name}"? Las rutinas ya asignadas no cambiarán.`)) onDelete(template.id);
                      }} className="flex items-center gap-1 text-[8px] font-black uppercase text-zinc-500 hover:text-red-300"><Trash2 size={11} /> Eliminar</button>
                    </div>
                  </article>
                );
              })}
              {filteredTemplates.length === 0 && <p className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-[10px] text-zinc-500">No hay plantillas que coincidan con estos filtros.</p>}
            </div>
          </section>

          <section className="space-y-4">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-[10px] font-black uppercase text-zinc-200"><Dumbbell size={14} className="text-amber-400" /> Vista previa</h3>
                {selectedTemplate && <span className="text-[8px] text-zinc-500">{previewDays.length} días</span>}
              </div>
              {selectedTemplate ? (
                <>
                  <p className="text-sm font-black text-white">{selectedTemplate.name}</p>
                  <div className="mt-3 max-h-56 space-y-2 overflow-y-auto pr-1">
                    {previewDays.map((day, index) => (
                      <div key={`${day.id ?? index}-${index}`} className="rounded-xl border border-zinc-800 bg-black/50 p-3">
                        <p className="text-[10px] font-black text-amber-200">{day.title || `Día ${index + 1}`}</p>
                        <p className="mt-0.5 text-[8px] text-zinc-500">{day.focus || 'Sin enfoque'} · {(day.exercises || []).length} ejercicios</p>
                        <div className="mt-2 space-y-1">
                          {(day.exercises || []).map((exercise, exerciseIndex) => (
                            <p key={`${exercise.name}-${exerciseIndex}`} className="text-[9px] text-zinc-300">
                              {exercise.name} <span className="text-zinc-500">· {exercise.s || 3} × {exercise.r || '12'}</span>
                            </p>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setAssignmentMode('replace')} aria-pressed={assignmentMode === 'replace'} className={`rounded-xl border px-3 py-2 text-[8px] font-black uppercase ${assignmentMode === 'replace' ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-zinc-800 text-zinc-500'}`}>Reemplazar rutina</button>
                    <button type="button" onClick={() => setAssignmentMode('append')} aria-pressed={assignmentMode === 'append'} className={`rounded-xl border px-3 py-2 text-[8px] font-black uppercase ${assignmentMode === 'append' ? 'border-amber-500/50 bg-amber-500/15 text-amber-200' : 'border-zinc-800 text-zinc-500'}`}>Añadir días</button>
                  </div>
                  <button type="button" onClick={assignSelectedTemplate} disabled={!targetClientId || previewDays.length === 0} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-[9px] font-black uppercase text-black disabled:cursor-not-allowed disabled:opacity-40">
                    <Check size={14} /> Asignar a {targetClient?.profile?.name || 'cliente'}
                  </button>
                  {assignmentMode === 'replace' && targetClient?.profile?.workoutData?.days?.length > 0 && (
                    <p className="mt-2 text-[8px] text-amber-200">La rutina actual se conservará en el historial antes de reemplazarla.</p>
                  )}
                </>
              ) : <p className="text-[10px] text-zinc-500">Selecciona una plantilla para revisar sus días y ejercicios.</p>}
            </div>

            <form onSubmit={saveTemplate} className="space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.04] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[10px] font-black uppercase text-amber-300">{editingTemplateId ? 'Editar plantilla' : 'Guardar rutina como plantilla'}</h3>
                {editingTemplateId && <button type="button" onClick={resetForm} className="text-[8px] font-bold text-zinc-500">Cancelar edición</button>}
              </div>
              {!editingTemplateId && (
                <label className="block text-[8px] font-bold uppercase text-zinc-500">
                  Copiar rutina de
                  <select value={sourceClientId} onChange={event => setSourceClientId(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-xs font-medium normal-case text-white outline-none focus:border-amber-500">
                    <option value="">Selecciona una rutina existente</option>
                    {clients.filter(client => Array.isArray(client.profile?.workoutData?.days) && client.profile.workoutData.days.length > 0).map(client => (
                      <option key={client.id} value={client.id}>{client.profile.name || client.id} · {client.profile.workoutData.days.length} días</option>
                    ))}
                  </select>
                </label>
              )}
              <input value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} maxLength={70} placeholder="Nombre de la plantilla" className="w-full rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-xs text-white outline-none focus:border-amber-500" />
              <div className="grid grid-cols-2 gap-2">
                <select value={form.level} onChange={event => setForm(current => ({ ...current, level: event.target.value }))} aria-label="Nivel de la plantilla" className="rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-[10px] text-white outline-none focus:border-amber-500">
                  {Object.entries(LEVEL_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <select value={form.objective} onChange={event => setForm(current => ({ ...current, objective: event.target.value }))} aria-label="Objetivo de la plantilla" className="rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-[10px] text-white outline-none focus:border-amber-500">
                  <option value="">Objetivo libre</option>
                  {OBJECTIVES.map(objective => <option key={objective} value={objective}>{objective}</option>)}
                </select>
                <input type="number" min="1" max="7" value={form.trainingDays} onChange={event => setForm(current => ({ ...current, trainingDays: event.target.value }))} placeholder="Días/semana" aria-label="Días por semana" className="rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-[10px] text-white outline-none focus:border-amber-500" />
                <select value={form.trainingPlace} onChange={event => setForm(current => ({ ...current, trainingPlace: event.target.value }))} aria-label="Lugar de entrenamiento" className="rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-[10px] text-white outline-none focus:border-amber-500">
                  <option value="">Lugar libre</option>
                  {['Gimnasio completo', 'Casa', 'Parque', 'Mixto'].map(place => <option key={place} value={place}>{place}</option>)}
                </select>
              </div>
              <input value={form.equipment} onChange={event => setForm(current => ({ ...current, equipment: event.target.value }))} maxLength={120} placeholder="Material (opcional): máquinas, bandas..." className="w-full rounded-xl border border-zinc-800 bg-black px-3 py-2.5 text-[10px] text-white outline-none focus:border-amber-500" />
              {formError && <p role="alert" className="text-[9px] font-bold text-red-300">{formError}</p>}
              <button type="submit" className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 py-2.5 text-[9px] font-black uppercase text-amber-200 hover:bg-amber-500/20">
                {editingTemplateId ? <Pencil size={13} /> : <Plus size={14} />}
                {editingTemplateId ? 'Guardar cambios' : 'Guardar nueva plantilla'}
                <ChevronRight size={13} />
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};
