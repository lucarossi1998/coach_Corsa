const test = require("node:test");
const assert = require("node:assert/strict");
const CoachEngine = require("../coach-engine.js");

function makePlan({ archived = false, includeFuture = true } = {}) {
  const days = [
    {
      date: "2026-12-01",
      sessions: [{
        id: "session-run-1",
        kind: "easy",
        title: "Corsa facile",
        description: "35 minuti facili",
        planned: true,
        optional: false,
        completed: false
      }]
    }
  ];
  if (includeFuture) {
    days.push({
      date: "2026-12-03",
      sessions: [{
        id: "session-quality-1",
        kind: "quality",
        title: "Ripetute controllate",
        description: "Riscaldamento + 5 x 3 minuti + defaticamento",
        planned: true,
        optional: false,
        completed: false
      }]
    });
  }
  return { rows: [{ week: 1, archived, days }] };
}

function makeActivity(overrides = {}) {
  return {
    id: "activity-1",
    type: "Corsa",
    date: "2026-12-01",
    rpe: 7,
    fatigue: 8,
    recovery: "poor",
    pain: false,
    ...overrides
  };
}

test("un carico elevato completa la seduta del giorno e alleggerisce la prima seduta chiave futura", () => {
  const result = CoachEngine.applyActivity({
    activity: makeActivity(),
    plan: makePlan(),
    state: null,
    today: "2026-12-01"
  });

  assert.equal(result.planChanged, true);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, true);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "easy");
  assert.equal(result.plan.rows[0].days[1].sessions[0].autoAdaptedByCoach, true);
  assert.equal(result.activity.linkedSessionId, "session-run-1");
  assert.equal(result.state.undo.patches.length, 2);
});

test("l'annullamento ripristina i campi del coach ma conserva le modifiche manuali successive", () => {
  const applied = CoachEngine.applyActivity({
    activity: makeActivity(),
    plan: makePlan(),
    state: null,
    today: "2026-12-01"
  });

  // Simula una modifica manuale fatta dopo l'adattamento automatico.
  applied.plan.rows[0].days[1].sessions[0].title = "Titolo modificato manualmente";

  const undone = CoachEngine.undoLast({
    plan: applied.plan,
    state: applied.state,
    activity: applied.activity
  });

  const completedDaySession = undone.plan.rows[0].days[0].sessions[0];
  const futureSession = undone.plan.rows[0].days[1].sessions[0];

  assert.equal(undone.undone, true);
  assert.equal(completedDaySession.completed, false);
  assert.equal(completedDaySession.diaryActivityId, undefined);
  assert.equal(futureSession.kind, "quality");
  assert.equal(futureSession.title, "Titolo modificato manualmente");
  assert.equal(futureSession.description, "Riscaldamento + 5 x 3 minuti + defaticamento");
  assert.equal(futureSession.autoAdaptedByCoach, undefined);
  assert.equal(undone.activity.linkedSessionId, undefined);
  assert.equal(undone.activity.linkedSessionTitle, undefined);
  assert.match(undone.message, /mantenute 1 modifiche successive/);
});

test("un dolore segnalato non modifica né completa alcuna seduta", () => {
  const plan = makePlan();
  const result = CoachEngine.applyActivity({
    activity: makeActivity({ pain: true, painNotes: "Caviglia" }),
    plan,
    state: null,
    today: "2026-12-01"
  });

  assert.equal(result.planChanged, false);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(result.state.history[0].level, "review");
  assert.equal(result.state.undo, null);
});

test("la stessa attività non viene elaborata due volte", () => {
  const first = CoachEngine.applyActivity({
    activity: makeActivity(),
    plan: makePlan(),
    state: null,
    today: "2026-12-01"
  });
  const second = CoachEngine.applyActivity({
    activity: makeActivity(),
    plan: first.plan,
    state: first.state,
    today: "2026-12-01"
  });

  assert.equal(second.planChanged, false);
  assert.equal(second.stateChanged, false);
  assert.match(second.message, /già stata analizzata/);
  assert.equal(second.state.history.length, 1);
});

test("una settimana archiviata resta invariata", () => {
  const plan = makePlan({ archived: true });
  const result = CoachEngine.applyActivity({
    activity: makeActivity(),
    plan,
    state: null,
    today: "2026-12-01"
  });

  assert.equal(result.planChanged, false);
  assert.equal(result.stateChanged, false);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "quality");
});

test("un carico elevato senza sedute future non inventa o sposta allenamenti", () => {
  const plan = makePlan({ includeFuture: false });
  const result = CoachEngine.applyActivity({
    activity: makeActivity({ type: "Calciotto" }),
    plan,
    state: null,
    today: "2026-12-01"
  });

  assert.equal(result.planChanged, false);
  assert.equal(result.plan.rows[0].days.length, 1);
  assert.match(result.message, /non ci sono sedute future modificabili/);
  assert.equal(result.state.history.length, 1);
});
