const GAS_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbzA3MhDTQyQL9cia04fj4k56OvqmaPVmdmyXTdE92ka6i-hF6bmLfw2PWDDhL9dH7mX/exec';

const DRAFT_STORAGE_KEY = 'workoutLoggerDraftV2';

const $ = (id) => document.getElementById(id);

/* =========================
   DOM
========================= */

const workoutDateInput = $('workoutDate');
const bodyPartSelect = $('bodyPart');
const extraBodyParts = $('extraBodyParts');
const sessionMemoInput = $('sessionMemo');

const loadExercisesButton = $('loadExercisesButton');
const createExerciseButton = $('createExerciseButton');
const archiveExercisesButton = $('archiveExercisesButton');
const addSelectedExercisesButton = $('addSelectedExercisesButton');

const exercisePicker = $('exercisePicker');
const exerciseList = $('exerciseList');
const statusMessage = $('statusMessage');

const submitButton = $('submitButton');
const submitMessage = $('submitMessage');

const pickerItemTemplate = $('pickerItemTemplate');
const exerciseTemplate = $('exerciseTemplate');
const setTemplate = $('setTemplate');
const subsetTemplate = $('subsetTemplate');

const tabButtons = document.querySelectorAll('.tab-button');
const logTab = $('logTab');
const calendarTab = $('calendarTab');

const prevMonthButton = $('prevMonthButton');
const nextMonthButton = $('nextMonthButton');
const todayMonthButton = $('todayMonthButton');

const calendarTitle = $('calendarTitle');
const calendarStatus = $('calendarStatus');
const calendarGrid = $('calendarGrid');

const togglePlanFormButton = $('togglePlanFormButton');
const planForm = $('planForm');
const planDateInput = $('planDate');
const planBodyPartSelect = $('planBodyPart');
const planMemoInput = $('planMemo');
const savePlanButton = $('savePlanButton');
const planMessage = $('planMessage');

// Modal DOM
const exerciseModal = $('exerciseModal');
const closeModalButton = $('closeModalButton');
const cancelModalButton = $('cancelModalButton');
const modalBodyPart = $('modalBodyPart');
const modalExerciseName = $('modalExerciseName');
const modalCategory = $('modalCategory');
const modalError = $('modalError');
const confirmCreateExerciseButton = $('confirmCreateExerciseButton');

/* =========================
   State
========================= */

let loadedExercises = [];
let selectedExerciseIds = [];
let loadedBodyPart = '';
let loadedBodyParts = [];

let currentCalendarDate = new Date();
let calendarRequestNumber = 0;

let isRestoringDraft = false;
let isClearingAfterSave = false;
let draftSaveTimer = null;

/* =========================
   Init
========================= */

function init() {
  const today = getTodayIsoDate();
  workoutDateInput.value = today;
  planDateInput.value = today;
  archiveExercisesButton.disabled = true;

  loadExercisesButton.addEventListener('click', handleLoadExercises);
  createExerciseButton.addEventListener('click', openExerciseModal);
  archiveExercisesButton.addEventListener('click', handleArchiveExercises);
  addSelectedExercisesButton.addEventListener('click', handleAddSelectedExercises);
  submitButton.addEventListener('click', handleSubmitWorkout);

  closeModalButton.addEventListener('click', closeExerciseModal);
  cancelModalButton.addEventListener('click', closeExerciseModal);
  confirmCreateExerciseButton.addEventListener('click', handleConfirmCreateExercise);
  exerciseModal.addEventListener('click', (e) => {
    if (e.target === exerciseModal) closeExerciseModal();
  });

  tabButtons.forEach((button) => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });

  prevMonthButton.addEventListener('click', () => {
    currentCalendarDate = new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth() - 1, 1);
    loadCalendar();
  });

  nextMonthButton.addEventListener('click', () => {
    currentCalendarDate = new Date(currentCalendarDate.getFullYear(), currentCalendarDate.getMonth() + 1, 1);
    loadCalendar();
  });

  todayMonthButton.addEventListener('click', () => {
    currentCalendarDate = new Date();
    loadCalendar();
  });

  togglePlanFormButton.addEventListener('click', togglePlanForm);
  savePlanButton.addEventListener('click', handleSavePlan);

  setupExtraBodyParts();
  setupDraftAutoSave();
  restoreDraftOnOpen();
}

/* =========================
   Tabs & Common
========================= */

function switchTab(tabName) {
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  logTab.classList.toggle('active', tabName === 'log');
  calendarTab.classList.toggle('active', tabName === 'calendar');
  if (tabName === 'calendar') loadCalendar();
}

function getTodayIsoDate() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function setStatus(text) {
  statusMessage.textContent = text || '';
}

function setMessage(element, text, type) {
  element.textContent = text || '';
  element.className = element === submitMessage ? 'submit-message' : 'plan-message';
  if (type) element.classList.add(type);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/* =========================
   GAS API
========================= */

async function getFromGas(params) {
  const url = new URL(GAS_WEB_APP_URL);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!data.ok) throw new Error(data.error || 'API error');
  return data;
}

async function postToGas(payload) {
  const response = await fetch(GAS_WEB_APP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!data.ok) throw new Error(data.error || 'API error');
  return data;
}

/* =========================
   Body Parts
========================= */

function setupExtraBodyParts() {
  Array.from(bodyPartSelect.options).filter((o) => o.value).forEach((option) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = option.value;
    input.addEventListener('change', saveDraftDebounced);
    const text = document.createElement('span');
    text.textContent = option.value;
    label.append(input, text);
    extraBodyParts.appendChild(label);
  });
  bodyPartSelect.addEventListener('change', syncExtraBodyParts);
  syncExtraBodyParts();
}

function syncExtraBodyParts() {
  extraBodyParts.querySelectorAll('input').forEach((input) => {
    input.disabled = input.value === bodyPartSelect.value;
    if (input.disabled) input.checked = false;
  });
}

function getSelectedBodyParts() {
  const primary = bodyPartSelect.value;
  if (!primary) return [];
  return [
    primary,
    ...Array.from(extraBodyParts.querySelectorAll('input:checked'))
      .map((i) => i.value)
      .filter((v) => v !== primary)
  ];
}

function bodyPartsMatchLoaded() {
  const selected = getSelectedBodyParts();
  return selected.length === loadedBodyParts.length &&
    selected.every((part, i) => part === loadedBodyParts[i]);
}

async function fetchExercisesForParts(parts) {
  const results = await Promise.all(
    parts.map((bodyPart) => getFromGas({ action: 'getExercisesWithLastWorkout', bodyPart }))
  );
  return results.flatMap((data) => data.exercises || []);
}

/* =========================
   Load Exercises
========================= */

async function handleLoadExercises() {
  const bodyPart = bodyPartSelect.value;
  if (!bodyPart) {
    alert('Please select a target muscle group.');
    return;
  }

  if (
    exerciseList.querySelector('.exercise-card') &&
    !confirm('Reloading exercises will clear current workout cards. Continue?')
  ) {
    return;
  }

  loadExercisesButton.disabled = true;
  setStatus('Loading exercises...');
  setMessage(submitMessage, '', '');

  try {
    const parts = getSelectedBodyParts();
    loadedExercises = await fetchExercisesForParts(parts);
    selectedExerciseIds = [];
    loadedBodyPart = bodyPart;
    loadedBodyParts = parts;

    exerciseList.innerHTML = '';
    submitButton.disabled = true;
    renderExercisePicker(loadedExercises);

    setStatus(
      loadedExercises.length
        ? `Loaded ${loadedBodyParts.join(' + ')}. Select exercises to add.`
        : 'No exercises found. Tap "＋ New Exercise" to create one.'
    );
    saveDraftDebounced();
  } catch (error) {
    console.error(error);
    setStatus('Failed to load: ' + error.message);
  } finally {
    loadExercisesButton.disabled = false;
  }
}

async function refreshExerciseMaster(bodyPart) {
  const parts = loadedBodyParts.length ? loadedBodyParts : getSelectedBodyParts();
  const exercises = await fetchExercisesForParts(parts);
  selectedExerciseIds = selectedExerciseIds.filter((id) => exercises.some((ex) => ex.id === id));
  loadedExercises = exercises;
  loadedBodyPart = bodyPart;
  renderExercisePicker(loadedExercises);
  saveDraftDebounced();
}

/* =========================
   Exercise Picker
========================= */

function renderExercisePicker(exercises) {
  exercisePicker.innerHTML = '';
  exercises.forEach((exercise) => {
    const node = pickerItemTemplate.content.cloneNode(true);
    const item = node.querySelector('.picker-item');
    const checkbox = node.querySelector('.picker-checkbox');

    item.dataset.exerciseId = exercise.id;
    checkbox.value = exercise.id;
    checkbox.checked = selectedExerciseIds.includes(exercise.id);

    node.querySelector('.picker-name').textContent = exercise.name;
    node.querySelector('.picker-category').textContent = [exercise.bodyPart, exercise.category].filter(Boolean).join(' · ');

    checkbox.addEventListener('change', () => handlePickerChange(exercise.id, checkbox.checked));
    exercisePicker.appendChild(node);
  });

  refreshPickerOrder();
  updatePickerButtons();
}

function handlePickerChange(exerciseId, checked) {
  if (checked) {
    if (!selectedExerciseIds.includes(exerciseId)) selectedExerciseIds.push(exerciseId);
  } else {
    selectedExerciseIds = selectedExerciseIds.filter((id) => id !== exerciseId);
  }
  refreshPickerOrder();
  updatePickerButtons();
  saveDraftDebounced();
}

function refreshPickerOrder() {
  exercisePicker.querySelectorAll('.picker-item').forEach((item) => {
    const order = selectedExerciseIds.indexOf(item.dataset.exerciseId);
    const el = item.querySelector('.picker-order');
    if (el) el.textContent = order >= 0 ? String(order + 1) : '';
    item.classList.toggle('selected', order >= 0);
  });
}

function updatePickerButtons() {
  const hasSelection = selectedExerciseIds.length > 0;
  addSelectedExercisesButton.disabled = !hasSelection;
  archiveExercisesButton.disabled = !hasSelection;
}

function handleAddSelectedExercises() {
  if (loadedBodyParts.length && !bodyPartsMatchLoaded()) {
    alert('Target changed. Please reload exercises.');
    return;
  }
  if (selectedExerciseIds.length === 0) return;

  selectedExerciseIds.forEach((exerciseId) => {
    const exercise = loadedExercises.find((item) => item.id === exerciseId);
    if (exercise && !isExerciseAlreadyAdded(exercise.id)) {
      renderExerciseCard(exercise);
    }
  });

  submitButton.disabled = !exerciseList.querySelector('.exercise-card');
  setStatus('Added selected exercises.');
  saveDraftDebounced();
}

function isExerciseAlreadyAdded(exerciseId) {
  return Array.from(exerciseList.querySelectorAll('.exercise-card'))
    .some((card) => card.dataset.exerciseId === exerciseId);
}

/* =========================
   New Exercise Modal
========================= */

function openExerciseModal() {
  const currentBodyPart = bodyPartSelect.value || '胸';
  modalBodyPart.value = currentBodyPart;
  modalExerciseName.value = '';
  modalCategory.value = 'Machine';
  modalError.textContent = '';
  exerciseModal.classList.remove('hidden');
  setTimeout(() => modalExerciseName.focus(), 50);
}

function closeExerciseModal() {
  exerciseModal.classList.add('hidden');
}

async function handleConfirmCreateExercise() {
  const bodyPart = modalBodyPart.value;
  const name = modalExerciseName.value.trim();
  const category = modalCategory.value;

  if (!name) {
    modalError.textContent = 'Please enter an exercise name.';
    return;
  }

  const duplicate = loadedExercises.some((ex) => ex.bodyPart === bodyPart && ex.name.trim() === name);
  if (duplicate) {
    modalError.textContent = 'This exercise already exists.';
    return;
  }

  confirmCreateExerciseButton.disabled = true;
  modalError.textContent = '';

  try {
    await postToGas({ action: 'createExercise', name, bodyPart, category });
    closeExerciseModal();

    if (!bodyPartSelect.value) {
      bodyPartSelect.value = bodyPart;
      syncExtraBodyParts();
    }
    if (!loadedBodyParts.length) {
      loadedBodyParts = getSelectedBodyParts();
      loadedBodyPart = bodyPartSelect.value;
    }
    await refreshExerciseMaster(loadedBodyPart);
    setStatus(`Added "${name}" (${category}).`);
  } catch (error) {
    modalError.textContent = error.message;
  } finally {
    confirmCreateExerciseButton.disabled = false;
  }
}

/* =========================
   Archive Exercise
========================= */

async function handleArchiveExercises() {
  if (selectedExerciseIds.length === 0) return;

  const targetIds = [...selectedExerciseIds];
  const selectedNames = targetIds
    .map((id) => loadedExercises.find((ex) => ex.id === id)?.name)
    .filter(Boolean);

  if (!confirm(`Archive the following exercises?\n\n${selectedNames.join('\n')}\n\nPast logs will be kept.`)) {
    return;
  }

  const bodyPart = loadedBodyPart || bodyPartSelect.value;
  archiveExercisesButton.disabled = true;
  setStatus('Archiving...');

  try {
    for (const exerciseId of targetIds) {
      await postToGas({ action: 'archiveExercise', exerciseId });
    }
    selectedExerciseIds = [];
    await refreshExerciseMaster(bodyPart);
    setStatus('Archived selected exercises.');
  } catch (error) {
    setStatus('Archive failed: ' + error.message);
  } finally {
    updatePickerButtons();
  }
}

/* =========================
   Exercise Cards & Sets
========================= */

function renderExerciseCard(exercise, savedExerciseData) {
  const node = exerciseTemplate.content.cloneNode(true);
  const card = node.querySelector('.exercise-card');
  const setsContainer = node.querySelector('.sets-container');

  card.dataset.exerciseId = exercise.id;
  card.dataset.exerciseName = exercise.name;
  card.dataset.bodyPart = exercise.bodyPart || '';

  node.querySelector('.exercise-name').textContent = exercise.name;
  node.querySelector('.exercise-category').textContent = [exercise.bodyPart, exercise.category].filter(Boolean).join(' · ');
  node.querySelector('.last-workout-content').innerHTML = renderLastWorkoutHtml(exercise.lastWorkout);

  const memoInput = node.querySelector('.exercise-memo');
  memoInput.value = savedExerciseData?.memo || '';
  memoInput.addEventListener('input', saveDraftDebounced);

  const initialSets = savedExerciseData?.sets?.length
    ? savedExerciseData.sets
    : groupPreviousSets(exercise.lastWorkout);

  if (initialSets.length > 0) {
    initialSets.forEach((set) => addSetBlock(setsContainer, set));
  } else {
    for (let i = 0; i < 3; i += 1) {
      addSetBlock(setsContainer, { weight: '', reps: '', success: true, subsets: [] });
    }
  }

  node.querySelector('.add-set-button').addEventListener('click', () => {
    addSetBlock(setsContainer, { weight: '', reps: '', success: true, subsets: [] });
    saveDraftDebounced();
  });

  node.querySelector('.move-up-button').addEventListener('click', () => {
    if (card.previousElementSibling) exerciseList.insertBefore(card, card.previousElementSibling);
    saveDraftDebounced();
  });

  node.querySelector('.move-down-button').addEventListener('click', () => {
    if (card.nextElementSibling) exerciseList.insertBefore(card.nextElementSibling, card);
    saveDraftDebounced();
  });

  node.querySelector('.remove-exercise-button').addEventListener('click', () => {
    card.remove();
    submitButton.disabled = !exerciseList.querySelector('.exercise-card');
    saveDraftDebounced();
  });

  exerciseList.appendChild(node);
}

function renderLastWorkoutHtml(lastWorkout) {
  if (!lastWorkout || !Array.isArray(lastWorkout.sets) || lastWorkout.sets.length === 0) {
    return '<div class="last-workout-empty">No previous record</div>';
  }

  const previousMemo = getPreviousExerciseMemo(lastWorkout);
  const lines = lastWorkout.sets.map((set) => {
    const label = isDownSet(set) ? formatSetNo(set.setNo) + ' DROP' : `Set ${set.setNo}`;
    const mark = set.success === false ? 'FAIL' : 'OK';
    const failClass = set.success === false ? ' last-set-fail' : '';
    return `<div class="last-set-line${failClass}"><span>${escapeHtml(label)}:</span><span>${escapeHtml(set.weight ?? '')}kg × ${escapeHtml(set.reps ?? '')} (${mark})</span></div>`;
  }).join('');

  const memoHtml = previousMemo
    ? `<div class="previous-exercise-memo">${escapeHtml(previousMemo)}</div>`
    : '<div class="previous-exercise-memo empty">No note</div>';

  return `<div class="last-workout-date">${escapeHtml(lastWorkout.lastDate || '')}</div>${lines}${memoHtml}`;
}

function getPreviousExerciseMemo(lastWorkout) {
  if (!lastWorkout?.sets) return '';
  const memoSet = lastWorkout.sets.find((s) => Boolean(cleanExerciseMemo(s.memo)));
  return memoSet ? cleanExerciseMemo(memoSet.memo) : '';
}

function cleanExerciseMemo(memo) {
  return String(memo || '').replaceAll('【ダウンセット】', '').trim();
}

function isDownSet(set) {
  return !Number.isInteger(Number(set.setNo)) || String(set.memo || '').includes('【ダウンセット】');
}

function formatSetNo(setNo) {
  const n = Number(setNo);
  const p = Math.floor(n);
  const c = Math.round((n - p) * 10);
  return `${p}-${c || 1}`;
}

function groupPreviousSets(lastWorkout) {
  if (!lastWorkout?.sets) return [];
  const normalSets = [];
  const setMap = {};

  lastWorkout.sets.forEach((set) => {
    const n = Number(set.setNo) || 1;
    const p = Math.floor(n);
    const c = Math.round((n - p) * 10);

    if (c > 0 || isDownSet(set)) {
      if (!setMap[p]) {
        setMap[p] = { weight: '', reps: '', success: true, subsets: [] };
        normalSets.push(setMap[p]);
      }
      setMap[p].subsets.push({ weight: set.weight ?? '', reps: set.reps ?? '' });
    } else {
      const parentSet = { weight: set.weight ?? '', reps: set.reps ?? '', success: set.success !== false, subsets: [] };
      normalSets.push(parentSet);
      setMap[p] = parentSet;
    }
  });
  return normalSets;
}

function addSetBlock(container, initialValue = {}) {
  const node = setTemplate.content.cloneNode(true);
  const block = node.querySelector('.set-block');
  const row = node.querySelector('.set-row');
  const weightInput = node.querySelector('.set-weight');
  const repsInput = node.querySelector('.set-reps');
  const subsetsContainer = node.querySelector('.subsets-container');

  weightInput.value = initialValue.weight ?? '';
  repsInput.value = initialValue.reps ?? '';
  row.dataset.success = initialValue.success === false ? 'false' : 'true';

  [weightInput, repsInput].forEach((input) => {
    enableSelectAllOnFocus(input);
    input.addEventListener('input', saveDraftDebounced);
  });

  updateResultButtons(row);

  node.querySelectorAll('.result-button').forEach((button) => {
    button.addEventListener('click', () => {
      row.dataset.success = button.dataset.success;
      updateResultButtons(row);
      saveDraftDebounced();
    });
  });

  node.querySelector('.remove-set-button').addEventListener('click', () => {
    block.remove();
    refreshSetNumbers(container);
    saveDraftDebounced();
  });

  node.querySelector('.add-subset-button').addEventListener('click', () => {
    addSubsetRow(subsetsContainer, {});
    saveDraftDebounced();
  });

  (initialValue.subsets || []).forEach((s) => addSubsetRow(subsetsContainer, s));
  container.appendChild(node);
  refreshSetNumbers(container);
}

function addSubsetRow(container, initialValue = {}) {
  const node = subsetTemplate.content.cloneNode(true);
  const row = node.querySelector('.subset-row');
  const weightInput = node.querySelector('.subset-weight');
  const repsInput = node.querySelector('.subset-reps');

  weightInput.value = initialValue.weight ?? '';
  repsInput.value = initialValue.reps ?? '';

  [weightInput, repsInput].forEach((input) => {
    enableSelectAllOnFocus(input);
    input.addEventListener('input', saveDraftDebounced);
  });

  node.querySelector('.remove-subset-button').addEventListener('click', () => {
    row.remove();
    refreshSubsetNumbers(container);
    saveDraftDebounced();
  });

  container.appendChild(node);
  refreshSubsetNumbers(container);
}

function refreshSetNumbers(container) {
  container.querySelectorAll(':scope > .set-block').forEach((block, i) => {
    block.querySelector('.set-number').textContent = String(i + 1);
  });
}

function refreshSubsetNumbers(container) {
  container.querySelectorAll(':scope > .subset-row').forEach((row, i) => {
    row.querySelector('.subset-number').textContent = `#${i + 1}`;
  });
}

function enableSelectAllOnFocus(input) {
  const selectAll = () => setTimeout(() => { try { input.select(); } catch (e) {} }, 0);
  input.addEventListener('focus', selectAll);
  input.addEventListener('mouseup', (e) => e.preventDefault());
  input.addEventListener('touchend', selectAll);
}

function updateResultButtons(row) {
  const success = row.dataset.success !== 'false';
  row.querySelector('.result-button.success').classList.toggle('active', success);
  row.querySelector('.result-button.fail').classList.toggle('active', !success);
}

/* =========================
   Save Workout
========================= */

function collectWorkoutPayload() {
  const date = workoutDateInput.value;
  const bodyPart = bodyPartSelect.value;

  if (!date) throw new Error('Date is required.');
  if (!bodyPart) throw new Error('Primary target is required.');
  if (loadedBodyParts.length && !bodyPartsMatchLoaded()) {
    throw new Error('Selected target does not match loaded exercises.');
  }

  const sets = [];
  exerciseList.querySelectorAll('.exercise-card').forEach((card) => {
    const exerciseMemo = card.querySelector('.exercise-memo').value.trim();
    card.querySelectorAll('.sets-container > .set-block').forEach((block, index) => {
      const parentSetNo = index + 1;
      const normalSet = readInputPair(block.querySelector('.set-weight'), block.querySelector('.set-reps'));
      if (normalSet) {
        sets.push({
          exerciseId: card.dataset.exerciseId,
          exerciseName: card.dataset.exerciseName,
          bodyPart: card.dataset.bodyPart || '',
          setNo: parentSetNo,
          weight: normalSet.weight,
          reps: normalSet.reps,
          success: block.querySelector('.set-row').dataset.success !== 'false',
          memo: exerciseMemo
        });
      }
      block.querySelectorAll('.subset-row').forEach((subset, subsetIndex) => {
        const pair = readInputPair(subset.querySelector('.subset-weight'), subset.querySelector('.subset-reps'));
        if (!pair) return;
        sets.push({
          exerciseId: card.dataset.exerciseId,
          exerciseName: card.dataset.exerciseName,
          bodyPart: card.dataset.bodyPart || '',
          setNo: Number(`${parentSetNo}.${subsetIndex + 1}`),
          weight: pair.weight,
          reps: pair.reps,
          success: true,
          memo: `【ダウンセット】${exerciseMemo}`
        });
      });
    });
  });

  if (sets.length === 0) throw new Error('No sets to save.');

  return {
    date,
    bodyPart,
    sessionName: `${date.replaceAll('-', '/')} ${[bodyPart, ...loadedBodyParts.filter((p) => p !== bodyPart && sets.some((s) => s.bodyPart === p))].join('＋')}`,
    memo: sessionMemoInput.value.trim(),
    sets
  };
}

function readInputPair(weightInput, repsInput) {
  const w = weightInput.value;
  const r = repsInput.value;
  if (w === '' && r === '') return null;
  if (w === '' || r === '') throw new Error('Please enter both weight and reps.');
  const weight = Number(w);
  const reps = Number(r);
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight < 0 || reps < 0) {
    throw new Error('Weight and reps must be 0 or greater.');
  }
  return { weight, reps };
}

async function handleSubmitWorkout() {
  let payload;
  try {
    payload = collectWorkoutPayload();
  } catch (error) {
    setMessage(submitMessage, error.message, 'error');
    return;
  }

  if (!confirm('Save this workout?')) return;

  submitButton.disabled = true;
  setMessage(submitMessage, 'Saving...', '');

  try {
    await postToGas(payload);
    isClearingAfterSave = true;
    clearDraft();
    resetWorkoutForm();
    isClearingAfterSave = false;
    setMessage(submitMessage, 'Workout saved.', 'success');
    await loadCalendar();
  } catch (error) {
    isClearingAfterSave = false;
    submitButton.disabled = false;
    setMessage(submitMessage, 'Save failed: ' + error.message, 'error');
    saveDraftDebounced();
  }
}

function resetWorkoutForm() {
  workoutDateInput.value = getTodayIsoDate();
  bodyPartSelect.value = '';
  sessionMemoInput.value = '';
  exercisePicker.innerHTML = '';
  exerciseList.innerHTML = '';
  loadedExercises = [];
  selectedExerciseIds = [];
  loadedBodyPart = '';
  loadedBodyParts = [];
  extraBodyParts.querySelectorAll('input').forEach((i) => { i.checked = false; });
  syncExtraBodyParts();
  addSelectedExercisesButton.disabled = true;
  archiveExercisesButton.disabled = true;
  submitButton.disabled = true;
  setStatus('Select a target muscle group and tap "Load Exercises".');
}

/* =========================
   Draft Auto-Save
========================= */

function setupDraftAutoSave() {
  workoutDateInput.addEventListener('change', saveDraftDebounced);
  bodyPartSelect.addEventListener('change', saveDraftDebounced);
  sessionMemoInput.addEventListener('input', saveDraftDebounced);
  window.addEventListener('beforeunload', saveDraftNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveDraftNow();
  });
}

function saveDraftDebounced() {
  if (isRestoringDraft || isClearingAfterSave) return;
  if (draftSaveTimer) clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => { draftSaveTimer = null; saveDraftNow(); }, 300);
}

function collectDraftState() {
  const exerciseCards = Array.from(exerciseList.querySelectorAll('.exercise-card')).map((card) => ({
    exerciseId: card.dataset.exerciseId,
    exerciseName: card.dataset.exerciseName,
    bodyPart: card.dataset.bodyPart || '',
    memo: card.querySelector('.exercise-memo').value,
    sets: Array.from(card.querySelectorAll('.sets-container > .set-block')).map((block) => ({
      weight: block.querySelector('.set-weight').value,
      reps: block.querySelector('.set-reps').value,
      success: block.querySelector('.set-row').dataset.success !== 'false',
      subsets: Array.from(block.querySelectorAll('.subset-row')).map((s) => ({
        weight: s.querySelector('.subset-weight').value,
        reps: s.querySelector('.subset-reps').value
      }))
    }))
  }));

  return {
    savedAt: new Date().toISOString(),
    date: workoutDateInput.value,
    bodyPart: bodyPartSelect.value,
    loadedBodyPart,
    loadedBodyParts: [...loadedBodyParts],
    extraBodyParts: Array.from(extraBodyParts.querySelectorAll('input:checked')).map((i) => i.value),
    sessionMemo: sessionMemoInput.value,
    loadedExercises,
    selectedPickerIds: [...selectedExerciseIds],
    exerciseCards
  };
}

function hasMeaningfulDraftData(d) {
  return Boolean(d.bodyPart || d.sessionMemo?.trim() || d.selectedPickerIds?.length || d.exerciseCards?.length);
}

function saveDraftNow() {
  if (isRestoringDraft || isClearingAfterSave) return;
  try {
    const draft = collectDraftState();
    if (hasMeaningfulDraftData(draft)) localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    else clearDraft();
  } catch (e) {}
}

function clearDraft() {
  if (draftSaveTimer) { clearTimeout(draftSaveTimer); draftSaveTimer = null; }
  try { localStorage.removeItem(DRAFT_STORAGE_KEY); } catch (e) {}
}

function loadDraft() {
  try {
    const text = localStorage.getItem(DRAFT_STORAGE_KEY);
    return text ? JSON.parse(text) : null;
  } catch (e) { return null; }
}

async function restoreDraftOnOpen() {
  const draft = loadDraft();
  if (!draft || !hasMeaningfulDraftData(draft)) return;
  const savedDate = draft.savedAt ? new Date(draft.savedAt).toLocaleString('ja-JP') : '';
  if (!confirm(`Restore unsaved draft?\n${savedDate}`)) {
    if (confirm('Delete this draft?')) clearDraft();
    return;
  }
  await restoreDraft(draft);
}

async function restoreDraft(draft) {
  isRestoringDraft = true;
  try {
    workoutDateInput.value = draft.date || getTodayIsoDate();
    bodyPartSelect.value = draft.bodyPart || '';
    const savedExtra = Array.isArray(draft.extraBodyParts) ? draft.extraBodyParts : [];
    extraBodyParts.querySelectorAll('input').forEach((i) => { i.checked = savedExtra.includes(i.value); });
    syncExtraBodyParts();
    sessionMemoInput.value = draft.sessionMemo || '';

    loadedBodyPart = draft.loadedBodyPart || draft.bodyPart || '';
    loadedBodyParts = draft.loadedBodyParts?.length ? draft.loadedBodyParts : (loadedBodyPart ? [loadedBodyPart] : []);
    loadedExercises = Array.isArray(draft.loadedExercises) ? draft.loadedExercises : [];
    selectedExerciseIds = Array.isArray(draft.selectedPickerIds) ? [...draft.selectedPickerIds] : [];
    exerciseList.innerHTML = '';

    if (loadedExercises.length === 0 && loadedBodyPart) {
      try { loadedExercises = await fetchExercisesForParts(loadedBodyParts); } catch (e) {}
    }

    renderExercisePicker(loadedExercises);
    (draft.exerciseCards || []).forEach((saved) => {
      const ex = loadedExercises.find((i) => i.id === saved.exerciseId) || {
        id: saved.exerciseId, name: saved.exerciseName || 'Exercise', bodyPart: saved.bodyPart || loadedBodyPart, category: '', lastWorkout: null
      };
      renderExerciseCard(ex, saved);
    });

    submitButton.disabled = !exerciseList.querySelector('.exercise-card');
    setStatus(`Restored draft (${loadedBodyParts.join(' + ')}).`);
  } finally {
    isRestoringDraft = false;
  }
}

/* =========================
   Calendar & Plans
========================= */

function togglePlanForm() {
  const opening = planForm.classList.contains('hidden');
  planForm.classList.toggle('hidden', !opening);
  togglePlanFormButton.textContent = opening ? 'Close' : '＋ Add Plan';
  if (opening && !planDateInput.value) planDateInput.value = getTodayIsoDate();
}

function openPlanFormForDate(date) {
  planDateInput.value = date;
  planForm.classList.remove('hidden');
  togglePlanFormButton.textContent = 'Close';
  setMessage(planMessage, '', '');
  planForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function handleSavePlan() {
  const date = planDateInput.value;
  const bodyPart = planBodyPartSelect.value;
  if (!date || !bodyPart) {
    alert('Please select date and target.');
    return;
  }

  savePlanButton.disabled = true;
  setMessage(planMessage, 'Saving...', '');

  try {
    await postToGas({ action: 'createPlan', date, bodyPart, memo: planMemoInput.value.trim() });
    setMessage(planMessage, 'Plan saved.', 'success');
    planMemoInput.value = '';
    planBodyPartSelect.value = '';
    currentCalendarDate = new Date(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, 1);
    await loadCalendar();
  } catch (error) {
    setMessage(planMessage, 'Failed: ' + error.message, 'error');
  } finally {
    savePlanButton.disabled = false;
  }
}

async function loadCalendar() {
  const requestNumber = ++calendarRequestNumber;
  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth() + 1;

  calendarTitle.textContent = `${year}.${String(month).padStart(2, '0')}`;
  calendarStatus.textContent = 'Loading...';
  calendarGrid.innerHTML = '';

  try {
    const data = await getFromGas({ action: 'getMonthlySessions', year, month });
    if (requestNumber !== calendarRequestNumber) return;
    const sessions = data.sessions || [];
    renderCalendar(year, month, sessions);

    if (sessions.length === 0) {
      calendarStatus.textContent = 'No sessions';
      return;
    }
    const actualCount = sessions.filter((s) => getSessionType(s) === 'actual').length;
    const planCount = sessions.filter((s) => getSessionType(s) === 'plan').length;
    calendarStatus.textContent = `${actualCount} Done · ${planCount} Planned`;
  } catch (error) {
    if (requestNumber === calendarRequestNumber) {
      calendarStatus.textContent = 'Error: ' + error.message;
    }
  }
}

function renderCalendar(year, month, sessions) {
  calendarGrid.innerHTML = '';
  const grouped = {};
  sessions.forEach((s) => {
    if (!s.date) return;
    const key = String(s.date).slice(0, 10);
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(s);
  });

  const firstDayOffset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();

  for (let i = 0; i < firstDayOffset; i += 1) {
    const empty = document.createElement('div');
    empty.className = 'calendar-day empty';
    calendarGrid.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'calendar-day';
    if (date === getTodayIsoDate()) cell.classList.add('today');
    cell.addEventListener('click', () => openPlanFormForDate(date));

    const num = document.createElement('div');
    num.className = 'calendar-day-number';
    num.textContent = String(day);

    const badges = document.createElement('div');
    badges.className = 'calendar-badges';

    const bodyPartMap = {};
    (grouped[date] || []).forEach((s) => {
      if (!s.bodyPart) return;
      const type = getSessionType(s);
      if (!bodyPartMap[s.bodyPart] || type === 'actual') bodyPartMap[s.bodyPart] = type;
    });

    Object.entries(bodyPartMap).forEach(([bp, type]) => {
      const badge = document.createElement('span');
      badge.className = `body-badge ${type}`;
      const shortNames = { '背中': '背', '全身': '全' };
      badge.textContent = shortNames[bp] || bp.slice(0, 1);
      badges.appendChild(badge);
    });

    cell.append(num, badges);
    calendarGrid.appendChild(cell);
  }
}

function getSessionType(session) {
  return (session.type === 'actual' || session.status === 'Done') ? 'actual' : 'plan';
}

init();
