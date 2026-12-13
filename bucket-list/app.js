'use strict';

const PASSWORD = '172516';
const MAX_GOALS = 10; // per year, shared by both people
// Not allowed in comments. Add more here, one word each, in lowercase.
const BLOCKED_WORDS = ['gago', 'tangina', 'bobo', 'baliw', 'gaga', 'kupal'];
const STORAGE_KEY = 'bucket-list';
const SESSION_KEY = 'bucket-list-session';

const $ = (id) => document.getElementById(id);

// ---------- Storage ----------
// names: [first, second]
// goal:  { id, year, text, by: 0 | 1, status: 'pending' | 'approved' | 'rejected', done,
//          comment (why it was rejected) }

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.goals)) return saved;
  } catch { /* unreadable data: start fresh */ }
  return { names: null, goals: [] };
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY)) || {};
  } catch {
    return {};
  }
}

function setSession(next) {
  session = next;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

let data = load();
let session = loadSession(); // { unlocked, person }
let year = new Date().getFullYear();
let editingNames = false;

// ---------- Rules ----------

const goalsIn = (y) => data.goals.filter((g) => g.year === y);
// Rejected goals do not use up one of the ten spots.
const activeIn = (y) => goalsIn(y).filter((g) => g.status !== 'rejected');
const hasRoom = (y) => activeIn(y).length < MAX_GOALS;

function addGoal(text) {
  data.goals.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2),
    year,
    text,
    by: session.person,
    status: 'pending',
    done: false,
  });
}

// What the current person may do with a goal, as [label, change, style].
function actionsFor(goal) {
  const mine = goal.by === session.person;
  const set = (changes) => () => Object.assign(goal, changes);
  const reject = (comment) => Object.assign(goal, { status: 'rejected', comment });
  const remove = () => { data.goals = data.goals.filter((g) => g !== goal); };

  if (goal.status === 'pending') {
    return mine
      ? [['Remove', remove, 'link']]
      : [['Approve', set({ status: 'approved' }), 'primary'], ['Reject', reject]];
  }
  if (goal.status === 'approved') {
    if (goal.done) return [['Mark as not done', set({ done: false }), 'link']];
    const actions = [['Mark as done', set({ done: true })]];
    if (!mine) actions.push(['Undo approval', set({ status: 'pending' }), 'link']);
    return actions;
  }
  if (!mine) return [];
  const actions = [['Remove', remove, 'link']];
  if (hasRoom(goal.year)) actions.unshift(['Ask again', set({ status: 'pending', comment: '' })]);
  return actions;
}

function statusText(goal) {
  const me = session.person;
  const author = goal.by === me ? 'you' : data.names[goal.by];
  const reviewer = goal.by === me ? data.names[1 - me] : 'you';
  if (goal.status === 'approved') return `Added by ${author}, approved by ${reviewer}`;
  if (goal.status === 'rejected') return `Added by ${author}, rejected by ${reviewer}`;
  return `Added by ${author}, waiting for ${reviewer} to approve`;
}

// ---------- Validation and alerts ----------
// Each check returns null when all is well, or { title, text, field } to show.

const normalize = (text) => text.trim().replace(/\s+/g, ' ').toLowerCase();
const hasLetterOrNumber = (text) => /[\p{L}\p{N}]/u.test(text);
const isDuplicate = (text, y) => activeIn(y).some((g) => normalize(g.text) === normalize(text));

const duplicateProblem = (y) => ({
  title: 'Already on the list',
  text: `This goal is already on your ${y} list. Try a different one.`,
  field: 'goal-text',
});

// Returns the first blocked word in the text, if any. Only whole words count, so "gagawin"
// is fine, but capitals, accents, stretched letters ("gagooo") and "-ng" endings are caught.
function findBlockedWord(text) {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/(\p{L})\1+/gu, '$1');
  const words = plain.split(/[^\p{L}]+/u);
  return BLOCKED_WORDS.find((blocked) => words.includes(blocked) || words.includes(`${blocked}ng`));
}

// Returns a message to show, or null when the comment is fine.
function checkComment(comment) {
  if (!hasLetterOrNumber(comment)) return 'Leave a comment to reject this goal.';
  const blocked = findBlockedWord(comment);
  return blocked ? `“${blocked}” is not allowed. Please reword your comment.` : null;
}

function checkPassword(password) {
  const field = 'password';
  if (!password) return { title: 'Enter the password', text: 'Type your password to open the list.', field };
  if (password !== PASSWORD) return { title: 'Wrong password', text: 'That password is not right. Try again.', field };
  return null;
}

function checkNames(names) {
  for (const i of [0, 1]) {
    const which = i === 0 ? 'first' : 'second';
    if (!hasLetterOrNumber(names[i])) {
      return { title: 'Name needed', text: `Enter a name for the ${which} person.`, field: `name-${i}` };
    }
  }
  if (normalize(names[0]) === normalize(names[1])) {
    return { title: 'Names must be different', text: 'Use two different names so you can tell each other apart.', field: 'name-1' };
  }
  return null;
}

function checkGoal(text) {
  const field = 'goal-text';
  if (!text) return { title: 'Goal needed', text: 'Type a goal before adding it.', field };
  if (!hasLetterOrNumber(text)) return { title: 'Goal needs words', text: 'Use at least one letter or number.', field };
  if (!hasRoom(year)) return { title: 'List is full', text: `You already have ${MAX_GOALS} goals for ${year}.` };
  if (isDuplicate(text, year)) return duplicateProblem(year);
  return null;
}

const alertBox = Swal.mixin({
  heightAuto: false,
  buttonsStyling: false,
  customClass: { popup: 'alert', confirmButton: 'primary' },
});

// Shows the problem, then puts the cursor in the field that needs fixing.
function showProblem({ title, text, field }) {
  alertBox.fire({
    icon: 'warning',
    title,
    text,
    returnFocus: !field,
    didClose: () => { if (field) $(field).focus(); },
  });
}

// Actions that ask first.
const CONFIRM = {
  Reject: {
    title: 'Reject this goal?',
    confirmButtonText: 'Reject goal',
    input: 'textarea',
    inputLabel: 'Why are you rejecting it?',
    inputAttributes: { maxlength: 300 },
    inputValidator: checkComment,
    focusCancel: false,
    allowOutsideClick: false, // a stray tap should not throw away the comment
  },
  Remove: { title: 'Remove this goal?', confirmButtonText: 'Remove goal' },
};

async function runAction(id, label) {
  const find = () => data.goals.find((g) => g.id === id);
  let comment;
  if (CONFIRM[label]) {
    const answer = await alertBox.fire({
      icon: 'question',
      text: find().text,
      showCancelButton: true,
      focusCancel: true,
      ...CONFIRM[label],
    });
    if (!answer.isConfirmed) return;
    if (label === 'Reject') comment = answer.value.trim();
  }
  // Look the goal up again: another tab may have changed it while the alert was open.
  const goal = find();
  const action = goal && actionsFor(goal).find(([name]) => name === label);
  if (!action) {
    render();
    return;
  }
  if (label === 'Ask again' && isDuplicate(goal.text, goal.year)) {
    showProblem({ ...duplicateProblem(goal.year), field: null });
    return;
  }
  action[1](comment);
  save();
  render();
  // The clicked button is gone, so give keyboard users a steady place to continue from.
  $('summary').focus({ preventScroll: true });
}

// ---------- Rendering ----------

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const initial = (person) => [...data.names[person]][0].toUpperCase();
const hasAgreed = (goal, person) => goal.by === person || goal.status === 'approved';

function goalRow(goal) {
  const row = el('li', goal.done ? 'goal done' : 'goal');

  const marks = el('div', 'marks');
  marks.setAttribute('aria-hidden', 'true'); // the status line says the same thing
  for (const person of [0, 1]) {
    marks.append(el('span', `mark p${person}${hasAgreed(goal, person) ? ' signed' : ''}`, initial(person)));
  }

  const body = el('div');
  body.append(el('p', 'text', goal.text), el('p', 'status', statusText(goal)));
  if (goal.status === 'rejected' && goal.comment) {
    const comment = el('p', 'comment');
    comment.append(el('strong', '', `${data.names[1 - goal.by]}: `), goal.comment);
    body.append(comment);
  }
  row.append(marks, body);

  const actions = actionsFor(goal);
  if (actions.length) {
    const bar = el('div', 'actions');
    for (const [label, , style] of actions) {
      const button = el('button', style, label);
      button.setAttribute('aria-label', `${label}: ${goal.text}`);
      button.onclick = () => runAction(goal.id, label);
      bar.append(button);
    }
    row.append(bar);
  }
  return row;
}

function group(title, goals, className = '') {
  const section = el('section', `group ${className}`);
  const list = el('ul');
  list.append(...goals.map(goalRow));
  const heading = el('h2', '', title);
  heading.append(' ', el('span', 'count', goals.length));
  section.append(heading, list);
  return section;
}

function renderGroups() {
  const goals = goalsIn(year);
  const me = session.person;
  const other = data.names[1 - me];
  const pending = goals.filter((g) => g.status === 'pending');

  const groups = [
    ['Waiting for your approval', pending.filter((g) => g.by !== me), 'yours'],
    ['Agreed goals', goals.filter((g) => g.status === 'approved' && !g.done)],
    [`Waiting for ${other}`, pending.filter((g) => g.by === me)],
    ['Done', goals.filter((g) => g.done)],
    ['Not approved', goals.filter((g) => g.status === 'rejected')],
  ].filter(([, list]) => list.length);

  if (groups.length) {
    // Goals that need a decision stand apart; everything else shares one sheet.
    const sections = groups.map((args) => group(...args));
    const rest = sections.filter((section) => !section.classList.contains('yours'));
    const sheet = el('div', 'sheet');
    sheet.append(...rest);
    $('groups').replaceChildren(...sections.filter((s) => !rest.includes(s)), ...(rest.length ? [sheet] : []));
    return;
  }
  const empty = el('div', 'empty');
  empty.append(
    el('h2', '', `No goals for ${year} yet`),
    el('p', '', `Add the first one, and ${other} can approve or reject it.`),
  );
  $('groups').replaceChildren(empty);
}

// What the tracker showed last time, so only spots that changed animate.
let shown = { key: '', looks: new Map() };

function renderTracker(active) {
  const key = `${year}/${session.person}`;
  const looks = new Map();
  const spots = buildSpots(active);
  for (const { goal, spot } of spots) {
    if (!goal) continue;
    const look = spot.className + spot.textContent;
    looks.set(goal.id, look);
    if (shown.key === key && shown.looks.get(goal.id) !== look) spot.classList.add('changed');
  }
  $('tracker').replaceChildren(...spots.map(({ spot }) => spot));
  shown = { key, looks };
}

// One tile per spot: done goals first, then agreed, then waiting, then empty.
function buildSpots(active) {
  const rank = (g) => (g.done ? 0 : g.status === 'approved' ? 1 : 2);
  const sorted = [...active].sort((a, b) => rank(a) - rank(b));
  return Array.from({ length: MAX_GOALS }, (_, i) => {
    const goal = sorted[i];
    const spot = el('span', 'spot', goal && goal.done ? '✓' : '');
    for (const person of [0, 1]) {
      if (goal && hasAgreed(goal, person)) spot.classList.add(`s${person}`);
    }
    return { goal, spot };
  });
}

function summaryText(active) {
  const done = active.filter((g) => g.done).length;
  return `${active.length} of ${MAX_GOALS} goals${done ? `, ${done} done` : ''}`;
}

function renderWho() {
  const active = activeIn(year);
  $('who-tracker').replaceChildren(...buildSpots(active).map(({ spot }) => spot));
  $('who-summary').textContent = `${year}: ${summaryText(active)}`;

  document.querySelectorAll('.person').forEach((button, person) => {
    const waiting = active.filter((g) => g.status === 'pending' && g.by !== person).length;
    let note = 'Nothing waiting for you';
    if (waiting) note = `${waiting} ${waiting === 1 ? 'goal' : 'goals'} waiting for you`;
    button.style.setProperty('--letters', Math.max(6, [...data.names[person]].length)); // sizes the name
    button.replaceChildren(el('span', 'person-name', data.names[person]), ' ', el('span', 'person-note', note));
  });
}

function renderList() {
  const active = activeIn(year);

  $('me-mark').className = `mark signed p${session.person}`;
  $('me-mark').textContent = initial(session.person);
  $('me-name').textContent = data.names[session.person];
  $('year').textContent = year;
  $('summary').textContent = summaryText(active);
  $('goal-label').textContent = `New goal for ${year}`;
  $('add-form').hidden = !hasRoom(year);
  $('full').hidden = hasRoom(year);

  renderTracker(active);
  renderGroups();
}

function render() {
  let screen = 'app';
  if (!session.unlocked) screen = 'login';
  else if (!data.names || editingNames) screen = 'names';
  else if (session.person === undefined) screen = 'who';

  for (const id of ['login', 'names', 'who', 'app']) $(id).hidden = id !== screen;

  // Buttons and highlights take the colour of whoever is using the app.
  document.documentElement.dataset.me = screen === 'app' ? session.person : '';

  if (screen === 'app') renderList();
  if (screen === 'login') $('password').focus();
  if (screen === 'names') {
    for (const i of [0, 1]) $(`name-${i}`).value = data.names ? data.names[i] : '';
    $('name-0').focus();
  }
  if (screen === 'who') renderWho();
}

// ---------- Events ----------

$('login-form').onsubmit = (event) => {
  event.preventDefault();
  const problem = checkPassword($('password').value);
  $('password').value = '';
  if (problem) {
    showProblem(problem);
    return;
  }
  setSession({ unlocked: true });
  render();
};

$('names-form').onsubmit = (event) => {
  event.preventDefault();
  const names = [$('name-0').value.trim(), $('name-1').value.trim()];
  const problem = checkNames(names);
  if (problem) {
    showProblem(problem);
    return;
  }
  data.names = names;
  editingNames = false;
  save();
  render();
};

document.querySelectorAll('.person').forEach((button) => {
  button.onclick = () => {
    setSession({ unlocked: true, person: Number(button.dataset.person) });
    render();
  };
});

$('add-form').onsubmit = (event) => {
  event.preventDefault();
  const text = $('goal-text').value.trim();
  const problem = checkGoal(text);
  if (problem) {
    showProblem(problem);
    return;
  }
  addGoal(text);
  $('goal-text').value = '';
  save();
  render();
  if (hasRoom(year)) $('goal-text').focus();
};

$('edit-names').onclick = () => { editingNames = true; render(); };
$('switch').onclick = () => { $('goal-text').value = ''; setSession({ unlocked: true }); render(); };
$('logout').onclick = () => { $('goal-text').value = ''; setSession({}); render(); };
$('prev').onclick = () => { year--; render(); };
$('next').onclick = () => { year++; render(); };

// Keep other open tabs up to date.
window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  data = load();
  render();
});

render();
