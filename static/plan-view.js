// NotionCronoTool - "Configuració del pla setmanal" tab.
//
// The page edits a copy of config/plan.toml (the "draft") and sends it to the
// server only when the user presses "Desa". Three sections:
// - Tipus de setmana: planned hours (and own floors) for each named week type;
// - Calendari: which week type each Monday uses;
// - Grups: the groups of the weekly view, their order, general floor and blocks.
// Uses ui, setText, setAttr, setHidden, showToast (app.js) and createGlassSelect.

const MAX_RANGE_WEEKS = 104; // longest interval assigned at once (two years)
const OTHERS_GROUP_NAME = "Altres";

let planSaved = null;       // the plan as it is on disk (last load or save)
let planDraft = null;       // the plan being edited
let planFingerprint = "";   // tells the server which version of the file we edited
let planBlocks = [];        // Notion "Bloc" options in Notion order (the plan's blocks if Notion is down)
let planNotionOk = true;
let typeOrigins = {};       // draft type name -> name of the saved type it comes from
let currentType = "";
let planSection = "types";
let nameFormMode = "";      // "new", "duplicate" or "rename" while the name form is open
let invalidHours = new Set(); // fields of the current type that are not a valid number ("block" or "floor:group")
let invalidGroupFloors = new Set(); // groups whose general floor field is not a valid number
let groupFormMode = null;   // { mode: "new" } or { mode: "rename", group } while the group form is open
let typeSelect = null;
let assignTypeSelect = null;
const moveSelects = {};     // one "move the hours to…" dropdown per unknown block
const blockGroupSelects = {}; // one "group of this block" dropdown per block

// ---------- Small helpers ----------

const clonePlan = (value) => structuredClone(value);

// JSON with the keys of every object sorted: two plans that only differ in
// key order are considered equal.
function stableJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableJson).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function isPlanDirty() {
  return planDraft !== null && stableJson(planDraft) !== stableJson(planSaved);
}

function pad(number) {
  return String(number).padStart(2, "0");
}

function isoDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseIsoDate(text) {
  const [year, month, day] = text.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// The Monday of the week that contains this date (YYYY-MM-DD in, YYYY-MM-DD out).
function mondayOf(text) {
  const date = parseIsoDate(text);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return isoDate(date);
}

function currentMonday() {
  return mondayOf(isoDate(new Date()));
}

function addWeeks(text, weeks) {
  const date = parseIsoDate(text);
  date.setDate(date.getDate() + 7 * weeks);
  return isoDate(date);
}

function longDate(text) {
  const date = parseIsoDate(text);
  return `dl. ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

function planHours(hours) {
  return `${hours.toLocaleString("ca-ES", { maximumFractionDigits: 2 })} h`;
}

function hoursFieldText(hours) {
  return hours === undefined ? "" : hours.toLocaleString("ca-ES", { maximumFractionDigits: 2, useGrouping: false });
}

// "" -> null (empty), "1,5" -> 1.5, anything else that is not a number -> NaN.
function parseHoursField(text) {
  const clean = text.trim().replace(",", ".");
  if (clean === "") {
    return null;
  }
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : NaN;
}

function roundHours(hours) {
  return Math.round(hours * 100) / 100;
}

function sumHours(values) {
  return roundHours(values.reduce((total, value) => total + value, 0));
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function smallButton(text, onClick, label) {
  const button = element("button", "plan-button glass", text);
  button.type = "button";
  if (label) {
    button.setAttribute("aria-label", label);
  }
  button.addEventListener("click", onClick);
  return button;
}

function showPlanMessage(text, kind = "") {
  setText("plan-message", text || "");
  setAttr(ui("plan-message"), "data-kind", kind);
  setHidden(ui("plan-message"), !text);
}

function showSaveMessage(text) {
  setText("plan-save-message", text || "");
  setHidden(ui("plan-save-message"), !text);
}

// ---------- Loading ----------

async function loadPlan() {
  showPlanMessage("Carregant el pla…");
  try {
    const response = await fetch("/api/plan");
    const result = await response.json();
    if (!response.ok || !result.ok) {
      throw new Error(result.message);
    }
    acceptPlan(result.plan, result.fingerprint);
    planNotionOk = result.blocks !== null;
    planBlocks = planNotionOk ? result.blocks : blocksUsedInPlan(result.plan);
    const fileErrors = result.errors.length ? `El fitxer té errors: ${result.errors.join(" ")}` : "";
    showPlanMessage([result.notionMessage, fileErrors].filter(Boolean).join(" "), fileErrors || result.notionMessage ? "error" : "");
    showSaveMessage("");
    renderPlan();
  } catch {
    showPlanMessage("No s'ha pogut llegir el pla (config/plan.toml). Comprova que el servidor està en marxa.", "error");
  }
}

function acceptPlan(plan, fingerprint) {
  planSaved = plan;
  planDraft = clonePlan(plan);
  planFingerprint = fingerprint;
  typeOrigins = Object.fromEntries(Object.keys(plan.week_types).map((name) => [name, name]));
  if (!(currentType in planDraft.week_types)) {
    currentType = planDraft.plan.default_week_type;
  }
  nameFormMode = "";
  groupFormMode = null;
  invalidHours = new Set();
  invalidGroupFloors = new Set();
}

function blocksUsedInPlan(plan) {
  const blocks = [];
  for (const hours of Object.values(plan.week_types)) {
    blocks.push(...Object.keys(hours));
  }
  for (const group of Object.values(plan.groups)) {
    blocks.push(...group.blocks);
  }
  return [...new Set(blocks)];
}

function unknownPlanBlocks() {
  if (!planNotionOk) {
    return [];
  }
  return blocksUsedInPlan(planDraft).filter((block) => !planBlocks.includes(block));
}

// ---------- Drawing everything ----------

function renderPlan() {
  if (!planDraft) {
    return;
  }
  renderPlanSections();
  renderTypes();
  renderCalendar();
  renderGroups();
  renderSaveBar();
}

function renderPlanSections() {
  for (const section of ["types", "calendar", "groups"]) {
    const isOpen = planSection === section;
    setAttr(ui(`plan-tab-${section}`), "aria-selected", String(isOpen));
    setHidden(ui(`plan-${section}`), !isOpen);
  }
}

function renderSaveBar() {
  const dirty = isPlanDirty();
  setText("plan-save-state", dirty ? "Canvis sense desar" : "Tot desat");
  setAttr(ui("plan-save-state"), "data-dirty", String(dirty));
  ui("plan-revert").disabled = !dirty;
  ui("plan-save").disabled = !dirty || invalidHours.size > 0 || invalidGroupFloors.size > 0;
}

// ---------- Week types ----------

function typeNames() {
  return Object.keys(planDraft.week_types);
}

function renderTypes() {
  const defaultName = planDraft.plan.default_week_type;
  typeSelect.setOptions(typeNames().map((name) => ({
    value: name,
    label: name === defaultName ? `${name} · per defecte` : name,
  })));
  typeSelect.setValue(currentType);

  const isDefault = currentType === defaultName;
  setHidden(ui("plan-default-badge"), !isDefault);
  ui("plan-make-default").disabled = isDefault;
  ui("plan-delete").disabled = isDefault;
  setAttr(ui("plan-delete"), "title", isDefault
    ? "El tipus per defecte no es pot esborrar. Abans, fes-ne un altre per defecte."
    : "Esborra aquest tipus");

  renderNameForm();
  renderHoursTable();
  renderUnknownBlocks();
}

function tableGroups() {
  const groups = Object.entries(planDraft.groups).map(([name, group]) => ({
    name,
    floor: group.floor,
    blocks: planBlocks.filter((block) => group.blocks.includes(block)),
  }));
  const grouped = new Set(Object.values(planDraft.groups).flatMap((group) => group.blocks));
  groups.push({ name: OTHERS_GROUP_NAME, floor: undefined, blocks: planBlocks.filter((block) => !grouped.has(block)) });
  return groups.filter((group) => group.blocks.length > 0);
}

function renderHoursTable() {
  const body = ui("plan-hours-body");
  body.replaceChildren();
  invalidHours = new Set();
  const hours = planDraft.week_types[currentType] || {};

  for (const group of tableGroups()) {
    const groupRow = element("tr", "is-group");
    groupRow.append(element("th", "", group.name));
    const cell = element("td", "plan-group-cell");
    const total = element("span", "plan-group-total");
    total.dataset.group = group.name;
    cell.append(total);
    if (group.name in planDraft.groups) {
      cell.append(floorField(group.name));
    }
    groupRow.append(cell);
    body.append(groupRow);

    for (const block of group.blocks) {
      const row = element("tr");
      const name = element("th", "", block);
      name.scope = "row";
      const cell = element("td");
      const input = element("input", "plan-input plan-hours-input");
      input.type = "text";
      input.inputMode = "decimal";
      input.placeholder = "0";
      input.value = hoursFieldText(hours[block]);
      input.setAttribute("aria-label", `Hores previstes de ${block}`);
      input.addEventListener("input", () => onHoursInput(block, input));
      cell.append(input);
      row.append(name, cell);
      body.append(row);
    }
  }
  renderTotals();
}

// "terra [  ]": empty = the group's general floor (shown in grey inside the box).
function floorField(groupName) {
  const label = element("label", "plan-floor-field");
  label.append(element("span", "", "terra"));
  const input = element("input", "plan-input plan-floor-input");
  input.type = "text";
  input.inputMode = "decimal";
  const general = planDraft.groups[groupName].floor;
  input.placeholder = typeof general === "number" ? hoursFieldText(general) : "—";
  input.value = hoursFieldText((planDraft.floors[currentType] || {})[groupName]);
  input.title = "Buit: fa servir el terra general del grup.";
  input.setAttribute("aria-label", `Terra de ${groupName} per a aquest tipus (buit: el general)`);
  input.addEventListener("input", () => onFloorInput(groupName, input));
  label.append(input, element("span", "", "h"));
  return label;
}

function onFloorInput(groupName, input) {
  const value = parseHoursField(input.value);
  const key = `floor:${groupName}`;
  if (Number.isNaN(value)) {
    invalidHours.add(key);
    input.setAttribute("aria-invalid", "true");
  } else {
    invalidHours.delete(key);
    input.removeAttribute("aria-invalid");
    const floors = planDraft.floors[currentType] || {};
    if (value === null) {
      delete floors[groupName];
    } else {
      floors[groupName] = value;
    }
    if (Object.keys(floors).length > 0) {
      planDraft.floors[currentType] = floors;
    } else {
      delete planDraft.floors[currentType];
    }
  }
  showInvalidMessage();
  renderTotals();
  renderSaveBar();
}

// The floor of a group for the current type: its own one or the general one.
function effectiveFloor(groupName) {
  const own = (planDraft.floors[currentType] || {})[groupName];
  return own !== undefined ? own : planDraft.groups[groupName]?.floor;
}

function showInvalidMessage() {
  setText("plan-hours-error", invalidHours.size
    ? "Hi ha hores o terres que no són un número (per exemple, 1,5). Corregeix-los per poder desar."
    : "");
}

function onHoursInput(block, input) {
  const value = parseHoursField(input.value);
  const hours = planDraft.week_types[currentType];
  if (Number.isNaN(value)) {
    invalidHours.add(block);
    input.setAttribute("aria-invalid", "true");
  } else {
    invalidHours.delete(block);
    input.removeAttribute("aria-invalid");
    if (value === null) {
      delete hours[block];
    } else {
      hours[block] = value;
    }
  }
  showInvalidMessage();
  renderTotals();
  renderSaveBar();
}

function renderTotals() {
  const hours = planDraft.week_types[currentType] || {};
  for (const group of tableGroups()) {
    const cell = ui("plan-hours-body").querySelector(`span[data-group="${CSS.escape(group.name)}"]`);
    if (!cell) {
      continue;
    }
    const total = sumHours(group.blocks.map((block) => hours[block] || 0));
    const floor = effectiveFloor(group.name);
    cell.textContent = `Total ${planHours(total)}`;
    cell.classList.toggle("is-behind", typeof floor === "number" && total < floor);
  }
  const weekTotal = sumHours(Object.values(hours));
  setText("plan-week-total", `Total de la setmana: ${planHours(weekTotal)}`);
}

// ---------- New, duplicate, rename ----------

function openNameForm(mode) {
  nameFormMode = mode;
  renderNameForm();
  const input = ui("plan-name-input");
  input.value = mode === "rename" ? currentType : mode === "duplicate" ? `${currentType} (còpia)` : "";
  input.focus();
  input.select();
}

function closeNameForm() {
  nameFormMode = "";
  renderNameForm();
}

function renderNameForm() {
  setHidden(ui("plan-name-form"), !nameFormMode);
  const labels = {
    new: "Nom del tipus nou (en blanc)",
    duplicate: `Nom de la còpia de «${currentType}»`,
    rename: `Nom nou per a «${currentType}»`,
  };
  setText("plan-name-label", labels[nameFormMode] || "");
  setText("plan-name-error", "");
}

function submitNameForm() {
  const name = ui("plan-name-input").value.trim();
  const unchangedRename = nameFormMode === "rename" && name === currentType;
  if (!name) {
    setText("plan-name-error", "Escriu un nom.");
    return;
  }
  if (name in planDraft.week_types && !unchangedRename) {
    setText("plan-name-error", `Ja hi ha un tipus que es diu «${name}».`);
    return;
  }
  if (nameFormMode === "new") {
    planDraft.week_types[name] = {};
  } else if (nameFormMode === "duplicate") {
    planDraft.week_types[name] = clonePlan(planDraft.week_types[currentType]);
    if (planDraft.floors[currentType]) {
      planDraft.floors[name] = clonePlan(planDraft.floors[currentType]);
    }
  } else if (!unchangedRename) {
    renameType(currentType, name);
  }
  currentType = name;
  nameFormMode = "";
  renderTypes();
  renderCalendar();
  renderSaveBar();
}

// Rename a type everywhere it is used, keeping its place in the list.
function renameType(oldName, newName) {
  planDraft.week_types = Object.fromEntries(
    Object.entries(planDraft.week_types).map(([name, hours]) => [name === oldName ? newName : name, hours]));
  if (planDraft.floors[oldName]) {
    planDraft.floors[newName] = planDraft.floors[oldName];
    delete planDraft.floors[oldName];
  }
  for (const section of [planDraft.calendar, planDraft.default_history]) {
    for (const [week, name] of Object.entries(section)) {
      if (name === oldName) {
        section[week] = newName;
      }
    }
  }
  if (planDraft.plan.default_week_type === oldName) {
    planDraft.plan.default_week_type = newName;
  }
  if (oldName in typeOrigins) {
    typeOrigins[newName] = typeOrigins[oldName];
    delete typeOrigins[oldName];
  }
}

function makeDefault() {
  planDraft.plan.default_week_type = currentType;
  renderTypes();
  renderCalendar();
  renderSaveBar();
}

async function deleteType() {
  const name = currentType;
  const defaultName = planDraft.plan.default_week_type;
  const weeks = Object.values(planDraft.calendar).filter((type) => type === name).length;
  let detail = "Cap setmana del calendari no el fa servir.";
  if (weeks === 1) {
    detail = `Una setmana del calendari el fa servir i passarà al tipus per defecte («${defaultName}»).`;
  } else if (weeks > 1) {
    detail = `${weeks} setmanes del calendari el fan servir i passaran al tipus per defecte («${defaultName}»).`;
  }
  if (!(await askPlanConfirm(`Segur que vols esborrar «${name}»? ${detail}`, "Sí, esborra'l"))) {
    return;
  }
  delete planDraft.week_types[name];
  delete planDraft.floors[name];
  for (const section of [planDraft.calendar, planDraft.default_history]) {
    for (const [week, type] of Object.entries(section)) {
      if (type === name) {
        delete section[week];
      }
    }
  }
  delete typeOrigins[name];
  currentType = defaultName;
  renderPlan();
}

// ---------- Blocks that are not in Notion ----------

function renderUnknownBlocks() {
  const box = ui("plan-unknown");
  const unknown = unknownPlanBlocks();
  box.replaceChildren();
  setHidden(box, unknown.length === 0);

  for (const block of unknown) {
    const types = typeNames().filter((name) => block in planDraft.week_types[name]);
    const item = element("div", "plan-unknown-item");
    item.append(element("p", "", `⚠ «${block}» és al pla però no és una opció de «Bloc» a Notion, i les seves hores no es compten.`));
    if (types.length) {
      item.append(element("p", "plan-unknown-types", `Tipus afectats: ${types.join(", ")}.`));
    }

    const actions = element("div", "plan-unknown-actions");
    actions.append(element("span", "", "Passa'n les hores a"));
    const select = moveSelectFor(block);
    actions.append(select.root);
    actions.append(smallButton("Passa-les", () => moveBlock(block, select.control.value)));
    actions.append(element("span", "", "o"));
    actions.append(smallButton("Esborra-les", () => removeBlock(block)));
    item.append(actions);
    box.append(item);
  }
}

function moveSelectFor(block) {
  if (!moveSelects[block]) {
    const root = element("div", "glass-select plan-select plan-select-small glass");
    root.id = `plan-move-${Object.keys(moveSelects).length}`;
    const control = createGlassSelect(root, { placeholder: "Tria un bloc…", label: `Bloc on passar les hores de ${block}`, onChange: () => {} });
    moveSelects[block] = { root, control };
  }
  moveSelects[block].control.setOptions(planBlocks);
  return moveSelects[block];
}

function moveBlock(from, to) {
  if (!to) {
    showToast("Tria primer el bloc on vols passar les hores.");
    return;
  }
  let moved = 0;
  let merged = 0;
  for (const hours of Object.values(planDraft.week_types)) {
    if (!(from in hours)) {
      continue;
    }
    if (to in hours) {
      hours[to] = roundHours(hours[to] + hours[from]);
      merged += 1;
    } else {
      hours[to] = hours[from];
    }
    delete hours[from];
    moved += 1;
  }
  replaceBlockInGroups(from, to);
  const mergedText = merged ? ` En ${merged} s'han sumat a les que ja hi havia.` : "";
  showToast(`Hores de «${from}» passades a «${to}» en ${moved} tipus.${mergedText} Recorda desar.`);
  renderTypes();
  renderSaveBar();
}

function replaceBlockInGroups(from, to) {
  const alreadyGrouped = Object.values(planDraft.groups).some((group) => group.blocks.includes(to));
  for (const group of Object.values(planDraft.groups)) {
    const index = group.blocks.indexOf(from);
    if (index === -1) {
      continue;
    }
    if (alreadyGrouped || to === null) {
      group.blocks.splice(index, 1);
    } else {
      group.blocks[index] = to;
    }
  }
}

async function removeBlock(block) {
  if (!(await askPlanConfirm(`Segur que vols esborrar les hores de «${block}» de tots els tipus de setmana?`, "Sí, esborra-les"))) {
    return;
  }
  for (const hours of Object.values(planDraft.week_types)) {
    delete hours[block];
  }
  replaceBlockInGroups(block, null);
  renderTypes();
  renderSaveBar();
}

// ---------- Calendar ----------

function renderCalendar() {
  const names = typeNames();
  assignTypeSelect.setOptions(names);
  if (!names.includes(assignTypeSelect.value)) {
    assignTypeSelect.setValue("");
  }
  renderAssignHint();

  const body = ui("plan-calendar-body");
  body.replaceChildren();
  const today = currentMonday();
  const weeks = Object.keys(planDraft.calendar).sort();
  for (const week of weeks) {
    const row = element("tr", week < today ? "is-past" : "");
    const date = element("th", "", longDate(week));
    date.scope = "row";
    const type = element("td", "plan-calendar-type", planDraft.calendar[week]);
    const actions = element("td");
    const box = element("div", "plan-row-actions");
    box.append(
      smallButton("Canvia", () => editAssignment(week), `Canvia el tipus de la setmana del ${longDate(week)}`),
      smallButton("Treu", () => removeAssignment(week), `Treu l'assignació de la setmana del ${longDate(week)}`),
    );
    actions.append(box);
    row.append(date, type, actions);
    body.append(row);
  }
  setHidden(ui("plan-calendar-table"), weeks.length === 0);

  const defaultName = planDraft.plan.default_week_type;
  const notes = [weeks.length
    ? `Les setmanes que no surten a la llista fan servir el tipus per defecte, «${defaultName}».`
    : `Encara no hi ha cap setmana assignada: totes fan servir el tipus per defecte, «${defaultName}».`];
  for (const [week, name] of Object.entries(planDraft.default_history).sort()) {
    notes.push(`Abans de la setmana del ${longDate(week)}, les setmanes sense assignació fan servir «${name}».`);
  }
  setText("plan-calendar-note", notes.join(" "));
}

// Mondays from the "Des de" date to the "Fins a" date (or only the first one).
function assignWeeks() {
  const from = ui("plan-from").value;
  const to = ui("plan-to").value || from;
  if (!from) {
    return { weeks: [], error: "" };
  }
  const first = mondayOf(from);
  const last = mondayOf(to);
  if (last < first) {
    return { weeks: [], error: "La data «fins a» és anterior a la data «des de»." };
  }
  const weeks = [];
  for (let week = first; week <= last && weeks.length <= MAX_RANGE_WEEKS; week = addWeeks(week, 1)) {
    weeks.push(week);
  }
  if (weeks.length > MAX_RANGE_WEEKS) {
    return { weeks: [], error: `Com a màxim es poden assignar ${MAX_RANGE_WEEKS} setmanes alhora.` };
  }
  return { weeks, error: "" };
}

function renderAssignHint() {
  const { weeks, error } = assignWeeks();
  let text = "Tria un dia qualsevol: l'eina fa servir el dilluns d'aquella setmana.";
  if (error) {
    text = error;
  } else if (weeks.length === 1) {
    text = `Setmana del ${longDate(weeks[0])}.`;
  } else if (weeks.length > 1) {
    text = `Del ${longDate(weeks[0])} al ${longDate(weeks[weeks.length - 1])}: ${weeks.length} setmanes.`;
  }
  setText("plan-assign-hint", text);
  ui("plan-assign").disabled = weeks.length === 0 || !assignTypeSelect.value;
}

function assignType() {
  const { weeks } = assignWeeks();
  const type = assignTypeSelect.value;
  if (weeks.length === 0 || !type) {
    return;
  }
  for (const week of weeks) {
    planDraft.calendar[week] = type;
  }
  ui("plan-from").value = "";
  ui("plan-to").value = "";
  showToast(`«${type}» assignat a ${weeks.length === 1 ? "1 setmana" : `${weeks.length} setmanes`}. Recorda desar.`);
  renderCalendar();
  renderSaveBar();
}

function editAssignment(week) {
  ui("plan-from").value = week;
  ui("plan-to").value = "";
  assignTypeSelect.setValue(planDraft.calendar[week]);
  renderAssignHint();
  ui("plan-from").focus();
}

function removeAssignment(week) {
  delete planDraft.calendar[week];
  renderCalendar();
  renderSaveBar();
}

// ---------- Groups ----------

function groupNames() {
  return Object.keys(planDraft.groups);
}

function renderGroups() {
  renderGroupForm();
  const body = ui("plan-groups-body");
  body.replaceChildren();
  const names = groupNames();

  names.forEach((name, index) => {
    const group = planDraft.groups[name];
    const row = element("tr");
    const title = element("th", "", name);
    title.scope = "row";
    const count = group.blocks.filter((block) => planBlocks.includes(block)).length;
    title.append(element("small", "", `  · ${count === 1 ? "1 bloc" : `${count} blocs`}`));

    const floorCell = element("td");
    const label = element("label", "plan-floor-field");
    const input = element("input", "plan-input plan-floor-input");
    input.type = "text";
    input.inputMode = "decimal";
    input.placeholder = "—";
    input.value = hoursFieldText(group.floor);
    input.setAttribute("aria-label", `Terra general de ${name} (buit: sense terra)`);
    input.addEventListener("input", () => onGroupFloorInput(name, input));
    label.append(input, element("span", "", "h"));
    floorCell.append(label);

    const actions = element("td");
    const box = element("div", "plan-row-actions");
    const up = smallButton("↑", () => moveGroup(name, -1), `Puja ${name}`);
    const down = smallButton("↓", () => moveGroup(name, 1), `Baixa ${name}`);
    up.disabled = index === 0;
    down.disabled = index === names.length - 1;
    box.append(up, down,
      smallButton("Canvia el nom", () => openGroupForm({ mode: "rename", group: name }), `Canvia el nom de ${name}`),
      smallButton("Esborra", () => deleteGroup(name), `Esborra el grup ${name}`));
    actions.append(box);
    row.append(title, floorCell, actions);
    body.append(row);
  });

  const others = element("tr", "is-past");
  const othersTitle = element("th", "", OTHERS_GROUP_NAME);
  othersTitle.scope = "row";
  others.append(othersTitle, element("td", "", "—"), element("td", "plan-note-cell", "Blocs sense grup"));
  body.append(others);

  renderBlockGroups();
}

function renderBlockGroups() {
  const body = ui("plan-blocks-body");
  body.replaceChildren();
  const options = [...groupNames(), { value: "", label: `Sense grup (${OTHERS_GROUP_NAME})` }];
  for (const block of planBlocks) {
    const row = element("tr");
    const name = element("th", "", block);
    name.scope = "row";
    const cell = element("td");
    const select = blockGroupSelectFor(block);
    select.control.setOptions(options);
    select.control.setValue(groupOf(block));
    cell.append(select.root);
    row.append(name, cell);
    body.append(row);
  }
}

function blockGroupSelectFor(block) {
  if (!blockGroupSelects[block]) {
    const root = element("div", "glass-select plan-select plan-select-small glass");
    root.id = `plan-block-group-${Object.keys(blockGroupSelects).length}`;
    const control = createGlassSelect(root, {
      placeholder: `Sense grup (${OTHERS_GROUP_NAME})`,
      label: `Grup de ${block}`,
      onChange: (group) => assignBlockToGroup(block, group),
    });
    blockGroupSelects[block] = { root, control };
  }
  return blockGroupSelects[block];
}

function groupOf(block) {
  return groupNames().find((name) => planDraft.groups[name].blocks.includes(block)) || "";
}

// A block is in one group at most: take it out of all of them, then add it to the chosen one.
function assignBlockToGroup(block, group) {
  for (const name of groupNames()) {
    planDraft.groups[name].blocks = planDraft.groups[name].blocks.filter((item) => item !== block);
  }
  if (group) {
    planDraft.groups[group].blocks.push(block);
  }
  renderPlan();
}

function onGroupFloorInput(name, input) {
  const value = parseHoursField(input.value);
  if (Number.isNaN(value)) {
    invalidGroupFloors.add(name);
    input.setAttribute("aria-invalid", "true");
  } else {
    invalidGroupFloors.delete(name);
    input.removeAttribute("aria-invalid");
    if (value === null) {
      delete planDraft.groups[name].floor;
    } else {
      planDraft.groups[name].floor = value;
    }
  }
  setText("plan-groups-error", invalidGroupFloors.size
    ? "Hi ha terres que no són un número (per exemple, 1,5). Corregeix-los per poder desar."
    : "");
  renderTypes(); // the "terra" boxes of the week types show the general floor in grey
  renderSaveBar();
}

// Change the order of the groups (= order of the tabs of the dial).
function moveGroup(name, step) {
  const names = groupNames();
  const from = names.indexOf(name);
  const to = from + step;
  if (to < 0 || to >= names.length) {
    return;
  }
  [names[from], names[to]] = [names[to], names[from]];
  planDraft.groups = Object.fromEntries(names.map((item) => [item, planDraft.groups[item]]));
  renderPlan();
}

function openGroupForm(mode) {
  groupFormMode = mode;
  renderGroupForm();
  const input = ui("plan-group-input");
  input.value = mode.mode === "rename" ? mode.group : "";
  input.focus();
  input.select();
}

function closeGroupForm() {
  groupFormMode = null;
  renderGroupForm();
}

function renderGroupForm() {
  setHidden(ui("plan-group-form"), !groupFormMode);
  setText("plan-group-label", groupFormMode?.mode === "rename"
    ? `Nom nou per al grup «${groupFormMode.group}»`
    : "Nom del grup nou");
  setText("plan-group-error", "");
}

function submitGroupForm() {
  const name = ui("plan-group-input").value.trim();
  const oldName = groupFormMode?.mode === "rename" ? groupFormMode.group : null;
  if (!name) {
    setText("plan-group-error", "Escriu un nom.");
    return;
  }
  if (name.toLocaleLowerCase("ca") === OTHERS_GROUP_NAME.toLocaleLowerCase("ca")) {
    setText("plan-group-error", `«${OTHERS_GROUP_NAME}» està reservat per als blocs sense grup.`);
    return;
  }
  if (name in planDraft.groups && name !== oldName) {
    setText("plan-group-error", `Ja hi ha un grup que es diu «${name}».`);
    return;
  }
  if (oldName === null) {
    planDraft.groups[name] = { blocks: [] };
  } else if (name !== oldName) {
    renameGroup(oldName, name);
  }
  groupFormMode = null;
  renderPlan();
}

// Rename a group, keeping its place, and the own floors of the week types with it.
function renameGroup(oldName, newName) {
  planDraft.groups = Object.fromEntries(
    Object.entries(planDraft.groups).map(([name, group]) => [name === oldName ? newName : name, group]));
  for (const floors of Object.values(planDraft.floors)) {
    if (oldName in floors) {
      floors[newName] = floors[oldName];
      delete floors[oldName];
    }
  }
  if (invalidGroupFloors.delete(oldName)) {
    invalidGroupFloors.add(newName);
  }
}

async function deleteGroup(name) {
  const count = planDraft.groups[name].blocks.length;
  const detail = count === 0
    ? "No té cap bloc."
    : `${count === 1 ? "El seu bloc passarà" : `Els seus ${count} blocs passaran`} a «${OTHERS_GROUP_NAME}».`;
  if (!(await askPlanConfirm(`Segur que vols esborrar el grup «${name}»? ${detail} També s'esborraran els terres propis que tenia als tipus de setmana.`, "Sí, esborra'l"))) {
    return;
  }
  delete planDraft.groups[name];
  for (const [type, floors] of Object.entries(planDraft.floors)) {
    delete floors[name];
    if (Object.keys(floors).length === 0) {
      delete planDraft.floors[type];
    }
  }
  invalidGroupFloors.delete(name);
  renderPlan();
}

// ---------- Saving ----------

// Week types whose hours or floors changed and that some past week was using.
function changesAffectingPastWeeks(fromMonday) {
  const changes = [];
  for (const [name, origin] of Object.entries(typeOrigins)) {
    const before = planSaved.week_types[origin];
    const changed = before && (!sameHours(planDraft.week_types[name], before)
      || !sameOwnFloors(planDraft.floors[name] || {}, planSaved.floors[origin] || {}));
    if (changed && wasUsedBefore(origin, fromMonday)) {
      changes.push({ previous: origin, current: name });
    }
  }
  return changes;
}

// Own floors of a type, compared only for the groups that exist both before and now
// (a renamed or deleted group is a change of the groups, not of the week type).
function sameOwnFloors(now, before) {
  const groups = Object.keys(planDraft.groups).filter((group) => group in planSaved.groups);
  return groups.every((group) => now[group] === before[group]);
}

function sameHours(first, second) {
  const blocks = new Set([...Object.keys(first), ...Object.keys(second)]);
  return [...blocks].every((block) => (first[block] || 0) === (second[block] || 0));
}

function wasUsedBefore(savedName, monday) {
  return planSaved.plan.default_week_type === savedName
    || Object.entries(planSaved.calendar).some(([week, name]) => name === savedName && week < monday)
    || Object.values(planSaved.default_history).includes(savedName);
}

// The draft name of the type that was the default when the plan was loaded (null if deleted).
function savedDefaultInDraft() {
  const savedDefault = planSaved.plan.default_week_type;
  return Object.keys(typeOrigins).find((name) => typeOrigins[name] === savedDefault) || null;
}

async function savePlan() {
  if (!isPlanDirty() || invalidHours.size > 0 || invalidGroupFloors.size > 0) {
    return;
  }
  const today = currentMonday();
  const changes = changesAffectingPastWeeks(today);
  const oldDefault = savedDefaultInDraft();
  const defaultChanged = planDraft.plan.default_week_type !== oldDefault;

  const plan = clonePlan(planDraft);
  let keepPast = [];
  if (changes.length > 0 || defaultChanged) {
    const from = await askWhenChangesApply(changes, defaultChanged, today);
    if (from === undefined) {
      return; // cancelled
    }
    if (from) {
      keepPast = changes.map((change) => ({ ...change, from }));
      const historyBefore = Object.keys(plan.default_history).every((week) => week < from);
      if (defaultChanged && oldDefault && historyBefore) {
        plan.default_history[from] = oldDefault; // past unassigned weeks keep the old default
      }
    }
  }
  await sendPlan(plan, keepPast);
}

async function sendPlan(plan, keepPast) {
  ui("plan-save").disabled = true;
  showSaveMessage("");
  try {
    const response = await fetch("/api/plan", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan, fingerprint: planFingerprint, keepPast }),
    });
    const result = await response.json();
    if (response.ok && result.ok) {
      acceptPlan(result.plan, result.fingerprint);
      renderPlan();
      showToast("Pla desat. La vista Setmana ja el fa servir.");
      return;
    }
    showSaveMessage([result.message, ...(result.errors || [])].join(" "));
  } catch {
    showSaveMessage("No s'ha pogut desar: el servidor no respon. Els canvis continuen aquí; torna-ho a provar.");
  }
  renderSaveBar();
}

async function revertPlan() {
  if (await askPlanConfirm("Vols desfer tots els canvis que no has desat?", "Sí, desfés-los")) {
    acceptPlan(planSaved, planFingerprint);
    showSaveMessage("");
    renderPlan();
  }
}

// Called before leaving the tab (week-view.js). Returns true if it can leave.
async function confirmLeavePlan() {
  if (!isPlanDirty()) {
    return true;
  }
  const leave = await askPlanConfirm("Tens canvis del pla sense desar. Si surts ara, es perdran.", "Surt sense desar");
  if (leave) {
    acceptPlan(planSaved, planFingerprint);
    showSaveMessage("");
  }
  return leave;
}

// ---------- Dialogs ----------

// A yes/no question. Resolves true (yes) or false (no, Esc).
function askPlanConfirm(text, yesLabel) {
  setText("plan-confirm-text", text);
  setText("plan-confirm-yes", yesLabel);
  return runDialog(ui("plan-confirm"), ui("plan-confirm-no"), {
    "plan-confirm-yes": () => true,
    "plan-confirm-no": () => false,
  }, false);
}

// "Only from this Monday on" or "all weeks". Resolves the Monday (YYYY-MM-DD),
// null for all weeks, or undefined if cancelled.
function askWhenChangesApply(changes, defaultChanged, today) {
  const items = changes.map((change) => change.previous === change.current
    ? `Hores o terres de «${change.current}»`
    : `Hores o terres de «${change.current}» (abans «${change.previous}»)`);
  if (defaultChanged) {
    items.push(`Tipus per defecte: ara és «${planDraft.plan.default_week_type}»`);
  }
  const list = ui("plan-dialog-list");
  list.replaceChildren(...items.map((text) => element("li", "", text)));
  ui("plan-dialog-from").value = today;
  ui("plan-apply-from").checked = true;
  updateDialogHint();

  return runDialog(ui("plan-dialog"), ui("plan-dialog-save"), {
    "plan-dialog-save": () => (ui("plan-apply-all").checked ? null : mondayOf(ui("plan-dialog-from").value || today)),
    "plan-dialog-cancel": () => undefined,
  }, undefined);
}

function updateDialogHint() {
  const value = ui("plan-dialog-from").value;
  setText("plan-dialog-hint", value
    ? `Setmana del ${longDate(mondayOf(value))}. Les setmanes anteriors conserven el previst que tenien.`
    : "Tria una data.");
}

// Opens a modal dialog and resolves with the result of the button pressed
// (buttons: id -> function giving the result). Esc gives escapeResult.
function runDialog(dialog, firstFocus, buttons, escapeResult) {
  return new Promise((resolve) => {
    const handlers = [];
    const finish = (result) => {
      for (const [target, type, handler] of handlers) {
        target.removeEventListener(type, handler);
      }
      dialog.close();
      resolve(result);
    };
    for (const [id, getResult] of Object.entries(buttons)) {
      const handler = () => finish(getResult());
      ui(id).addEventListener("click", handler);
      handlers.push([ui(id), "click", handler]);
    }
    const onCancel = (event) => {
      event.preventDefault();
      finish(escapeResult);
    };
    dialog.addEventListener("cancel", onCancel);
    handlers.push([dialog, "cancel", onCancel]);
    dialog.showModal();
    firstFocus.focus();
  });
}

// ---------- Start-up ----------

function setUpPlanView() {
  typeSelect = createGlassSelect(ui("plan-type-select"), {
    placeholder: "Tria un tipus…",
    label: "Tipus de setmana",
    onChange: (value) => {
      currentType = value;
      nameFormMode = "";
      renderTypes();
    },
  });
  assignTypeSelect = createGlassSelect(ui("plan-assign-type"), {
    placeholder: "Tria un tipus…",
    label: "Tipus de setmana per assignar",
    onChange: renderAssignHint,
  });

  ui("plan-tab-types").addEventListener("click", () => { planSection = "types"; renderPlanSections(); });
  ui("plan-tab-calendar").addEventListener("click", () => { planSection = "calendar"; renderPlanSections(); });
  ui("plan-tab-groups").addEventListener("click", () => { planSection = "groups"; renderPlanSections(); });

  ui("plan-group-new").addEventListener("click", () => openGroupForm({ mode: "new" }));
  ui("plan-group-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitGroupForm();
  });
  ui("plan-group-cancel").addEventListener("click", closeGroupForm);
  ui("plan-group-input").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeGroupForm();
    }
  });

  ui("plan-new").addEventListener("click", () => openNameForm("new"));
  ui("plan-duplicate").addEventListener("click", () => openNameForm("duplicate"));
  ui("plan-rename").addEventListener("click", () => openNameForm("rename"));
  ui("plan-make-default").addEventListener("click", makeDefault);
  ui("plan-delete").addEventListener("click", deleteType);
  ui("plan-name-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitNameForm();
  });
  ui("plan-name-cancel").addEventListener("click", closeNameForm);
  ui("plan-name-input").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeNameForm();
    }
  });

  ui("plan-from").addEventListener("input", renderAssignHint);
  ui("plan-to").addEventListener("input", renderAssignHint);
  ui("plan-assign-form").addEventListener("submit", (event) => {
    event.preventDefault();
    assignType();
  });

  ui("plan-dialog-from").addEventListener("input", () => {
    ui("plan-apply-from").checked = true;
    updateDialogHint();
  });
  ui("plan-save").addEventListener("click", savePlan);
  ui("plan-revert").addEventListener("click", revertPlan);

  // Closing or reloading the page with unsaved changes: the browser asks first.
  window.addEventListener("beforeunload", (event) => {
    if (isPlanDirty()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
}
