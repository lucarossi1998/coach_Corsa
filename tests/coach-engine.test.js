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
        targets: { distance: 8, zone: "Z2" },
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
    distance: 7, effortZone: "Z2",
    rpe: 7,
    fatigue: 8,
    recovery: "poor",
    pain: false,
    ...overrides
  };
}

function prepare(overrides = {}, options = {}) {
  const activity = makeActivity(overrides);
  const plan = makePlan(options);
  return {
    activity,
    plan,
    result: CoachEngine.prepareActivity({
      activity,
      plan,
      state: null,
      today: "2026-12-01"
    })
  };
}

test("il confronto misura distanza e zona senza inventare dati mancanti", () => {
  const session = { targets: { distance: 8, zone: "Z2" } };
  const comparison = CoachEngine.compareSession(session, { distance: 7, effortZone: "Z2" });
  assert.equal(comparison.items.length, 2);
  assert.match(comparison.items[0].result, /-1.00 km; -12.5%/);
  assert.match(comparison.items[1].result, /coerente/);
});

test("l'analisi crea una proposta ma non modifica né il programma né l'attività", () => {
  const { activity, plan, result } = prepare();
  assert.equal(result.planChanged, false);
  assert.equal(result.stateChanged, true);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(result.activity.linkedSessionId, undefined);
  assert.equal(activity.linkedSessionId, undefined);
  assert.equal(result.state.pendingProposals.length, 1);
  assert.equal(result.proposal.changes.length, 2);
  assert.equal(result.proposal.comparison.items.length, 2);
});

test("l'approvazione applica soltanto le modifiche mostrate nella proposta", () => {
  const { activity, plan, result } = prepare();
  const approved = CoachEngine.approveProposal({
    state: result.state,
    plan,
    activity,
    proposalId: result.proposal.id
  });

  assert.equal(approved.ok, true);
  assert.equal(approved.planChanged, true);
  assert.equal(approved.plan.rows[0].days[0].sessions[0].completed, true);
  assert.equal(approved.plan.rows[0].days[1].sessions[0].kind, "easy");
  assert.equal(approved.plan.rows[0].days[1].sessions[0].autoAdaptedByCoach, true);
  assert.equal(approved.activity.linkedSessionId, "session-run-1");
  assert.equal(approved.state.pendingProposals.length, 0);
  assert.equal(approved.state.undo.patches.length, 2);
});

test("il rifiuto elimina la proposta e lascia piano e attività invariati", () => {
  const { activity, plan, result } = prepare();
  const rejected = CoachEngine.rejectProposal({
    state: result.state,
    plan,
    activity,
    proposalId: result.proposal.id
  });

  assert.equal(rejected.ok, true);
  assert.equal(rejected.planChanged, false);
  assert.equal(rejected.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(rejected.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(rejected.activity.linkedSessionId, undefined);
  assert.equal(rejected.state.pendingProposals.length, 0);
  assert.equal(rejected.state.history[0].level, "rejected");
});

test("l'annullamento di una proposta approvata conserva le modifiche manuali successive", () => {
  const { activity, plan, result } = prepare();
  const approved = CoachEngine.approveProposal({
    state: result.state, plan, activity, proposalId: result.proposal.id
  });
  approved.plan.rows[0].days[1].sessions[0].title = "Titolo modificato manualmente";
  const undone = CoachEngine.undoLast({
    plan: approved.plan, state: approved.state, activity: approved.activity
  });

  assert.equal(undone.undone, true);
  assert.equal(undone.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(undone.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(undone.plan.rows[0].days[1].sessions[0].title, "Titolo modificato manualmente");
  assert.equal(undone.activity.linkedSessionId, undefined);
  assert.match(undone.message, /mantenute 1 modifiche successive/);
});

test("una modifica manuale successiva rende la proposta non applicabile", () => {
  const { activity, plan, result } = prepare();
  plan.rows[0].days[1].sessions[0].title = "Modifica manuale";
  const approved = CoachEngine.approveProposal({
    state: result.state, plan, activity, proposalId: result.proposal.id
  });

  assert.equal(approved.ok, false);
  assert.equal(approved.planChanged, false);
  assert.equal(approved.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(approved.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(approved.state.pendingProposals.length, 0);
  assert.equal(approved.state.history[0].level, "conflict");
});

test("un dolore segnalato genera un avviso ma nessuna proposta o modifica", () => {
  const { plan, result } = prepare({ pain: true, painNotes: "Caviglia" });
  assert.equal(result.planChanged, false);
  assert.equal(result.proposal, null);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "quality");
  assert.equal(result.state.history[0].level, "review");
  assert.equal(result.state.pendingProposals.length, 0);
});

test("la stessa attività non viene analizzata due volte", () => {
  const { activity, plan, result } = prepare();
  const second = CoachEngine.prepareActivity({
    activity, plan, state: result.state, today: "2026-12-01"
  });
  assert.equal(second.stateChanged, false);
  assert.equal(second.proposal, null);
  assert.match(second.message, /già stata analizzata/);
  assert.equal(second.state.pendingProposals.length, 1);
});

test("una settimana archiviata resta invariata e non genera proposte", () => {
  const { result } = prepare({}, { archived: true });
  assert.equal(result.planChanged, false);
  assert.equal(result.stateChanged, false);
  assert.equal(result.proposal, null);
  assert.equal(result.plan.rows[0].days[0].sessions[0].completed, false);
  assert.equal(result.plan.rows[0].days[1].sessions[0].kind, "quality");
});

test("un carico elevato senza sedute future non inventa o sposta allenamenti", () => {
  const { result } = prepare({ type: "Calciotto" }, { includeFuture: false });
  assert.equal(result.planChanged, false);
  assert.equal(result.plan.rows[0].days.length, 1);
  assert.match(result.message, /non trovo una seduta futura modificabile/);
  assert.equal(result.state.pendingProposals.length, 0);
});
