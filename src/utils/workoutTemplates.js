const normalizeText = value => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('es')
  .trim();

export const inferTrainingLevel = experience => {
  const value = normalizeText(experience);
  if (!value) return '';

  if (value.includes('avanzad')) return 'advanced';
  if (value.includes('intermedi')) return 'intermediate';
  if (value.includes('principiante') || value.includes('novato')) return 'beginner';

  const amount = value.match(/(\d+(?:[.,]\d+)?)/);
  if (!amount) return '';

  const duration = Number(amount[1].replace(',', '.'));
  if (!Number.isFinite(duration)) return '';
  const isMonths = /\b(mes|meses|month|months)\b/.test(value);
  const isYears = /\b(ano|anos|year|years)\b/.test(value);
  if (!isMonths && !isYears) return '';
  const months = isMonths ? duration : duration * 12;

  if (months < 6) return 'beginner';
  if (months <= 24) return 'intermediate';
  return 'advanced';
};

export const getTemplateRecommendations = (templates, profile = {}) => {
  const questionnaire = profile?.questionnaire || profile || {};
  const level = inferTrainingLevel(questionnaire.trainingExperience);
  const daysPerWeek = Number(questionnaire.trainingDays);
  const objective = normalizeText(questionnaire.mainObjective);
  const place = normalizeText(questionnaire.trainingPlace);
  const equipment = normalizeText(questionnaire.equipment);

  return (Array.isArray(templates) ? templates : [])
    .map((template, index) => {
      let score = 0;
      if (level && template.level === level) score += 4;
      if (objective && normalizeText(template.objective) === objective) score += 3;
      if (Number.isFinite(daysPerWeek) && daysPerWeek > 0 && Number(template.trainingDays) > 0) {
        score += Math.max(0, 3 - Math.abs(daysPerWeek - Number(template.trainingDays)));
      }
      if (place && normalizeText(template.trainingPlace) === place) score += 2;
      if (equipment && normalizeText(template.equipment) && (
        equipment.includes(normalizeText(template.equipment))
        || normalizeText(template.equipment).includes(equipment)
      )) score += 2;

      return { template, score, index };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ template, score }) => ({ template, score }));
};

export const cloneWorkoutDays = (days, idBase = Math.floor(Date.now() * 1000 + Math.random() * 1000)) => (
  Array.isArray(days)
    ? days.map((day, index) => ({
      ...structuredClone(day),
      id: idBase + index,
    }))
    : []
);

export const getCopyableClientRoutines = (clients, targetClientId) => (
  (Array.isArray(clients) ? clients : []).filter(client => (
    client
    && client.id !== targetClientId
    && Array.isArray(client.profile?.workoutData?.days)
    && client.profile.workoutData.days.length > 0
  ))
);
