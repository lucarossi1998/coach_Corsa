(function(root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.CoachEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function() {
  "use strict";

  const HISTORY_LIMIT = 20;
  const PROCESSED_LIMIT = 200;

  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function normalizeState(value) {
    const state = value && typeof value === "object" ? clone(value) : {};
    state.history = Array.isArray(state.history) ? state.history : [];
    state.processedActivityIds = Array.isArray(state.processedActivityIds) ? state.processedActivityIds : [];
    if (!state.undo || typeof state.undo !== "object") state.undo = null;
    return state;
  }

  function addHistory(state, event) {
    state.history.unshift({ ...event, createdAt: new Date().toISOString() });
    state.history = state.history.slice(0, HISTORY_LIMIT);
  }

  function markProcessed(state, activityId) {
    if (!activityId) return;
    state.processedActivityIds = state.processedActivityIds.filter(id => id !== activityId);
    state.processedActivityIds.unshift(activityId);
    state.processedActivityIds = state.processedActivityIds.slice(0, PROCESSED_LIMIT);
  }

  function numeric(value) {
    if (value === null || value === undefined || value === "") return 0;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.min(10, Math.max(0, parsed)) : 0;
  }

  function sameValue(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function captureFields(before, after, keys) {
    return keys.map(key => ({
      key,
      beforeExists: Object.prototype.hasOwnProperty.call(before, key),
      beforeValue: clone(before[key]),
      afterExists: Object.prototype.hasOwnProperty.call(after, key),
      afterValue: clone(after[key])
    })).filter(field => field.beforeExists !== field.afterExists ||
      !sameValue(field.beforeValue, field.afterValue));
  }

  function restoreFields(target, fields) {
    let restored = 0;
    let preserved = 0;
    for (const field of fields || []) {
      const currentExists = Object.prototype.hasOwnProperty.call(target, field.key);
      const currentValue = target[field.key];
      // Never overwrite a value that the user or another action changed after the coach.
      if (currentExists !== field.afterExists ||
          (currentExists && !sameValue(currentValue, field.afterValue))) {
        preserved++;
        continue;
      }
      if (field.beforeExists) target[field.key] = clone(field.beforeValue);
      else delete target[field.key];
      restored++;
    }
    return { restored, preserved };
  }

  function findSession(plan, patch) {
    if (!plan || !Array.isArray(plan.rows)) return null;
    const row = (plan.rows || []).find(item => (item.days || []).some(day => day.date === patch.dayDate));
    const day = row && (row.days || []).find(item => item.date === patch.dayDate);
    if (!day || !Array.isArray(day.sessions)) return null;
    let session = patch.sessionId
      ? day.sessions.find(item => item.id === patch.sessionId)
      : null;
    if (!session && Number.isInteger(patch.sessionIndex)) session = day.sessions[patch.sessionIndex] || null;
    return session ? { row, day, session } : null;
  }

  function applyActivity(input) {
    const activity = clone(input && input.activity);
    const plan = clone(input && input.plan);
    const state = normalizeState(input && input.state);
    const today = input && input.today ? input.today : new Date().toISOString().slice(0, 10);
    const result = (message, level, planChanged, stateChanged) => ({
      activity, plan, state, message, level,
      planChanged: Boolean(planChanged), stateChanged: Boolean(stateChanged)
    });

    if (!activity || !activity.date || activity.type === "Riposo") {
      return result("Attività non idonea all'analisi adattiva.", "info", false, false);
    }
    if (activity.id && state.processedActivityIds.includes(activity.id)) {
      return result("Questa attività è già stata analizzata dal coach: nessuna seconda modifica applicata.", "info", false, false);
    }
    if (!plan || !Array.isArray(plan.rows)) {
      return result("Attività salvata. Non c'è un programma settimanale attivo da adattare.", "info", false, false);
    }

    const row = plan.rows.find(item => (item.days || []).some(day => day.date === activity.date));
    if (!row) {
      return result("Attività salvata. La data non appartiene a una settimana del programma: nessun adattamento automatico applicato.", "info", false, false);
    }
    if (row.archived) {
      return result("Attività salvata. La settimana è archiviata: il programma è stato lasciato invariato.", "info", false, false);
    }

    const day = (row.days || []).find(item => item.date === activity.date);
    const painReported = activity.pain === true;
    if (painReported) {
      const message = "Hai segnalato un dolore/fastidio. Non ho modificato né completato sedute automaticamente: valuta il sintomo e non forzare l'allenamento se persiste o peggiora.";
      addHistory(state, { date: activity.date, level: "review", message, activityId: activity.id });
      markProcessed(state, activity.id);
      return result(message, "review", false, true);
    }

    let matched = null;
    let matchedIndex = -1;
    const matchKinds = activity.type === "Corsa"
      ? ["quality", "easy", "aerobic", "long", "specific"]
      : activity.type === "Calisthenics" ? ["strength"] : [];

    if (matchKinds.length && day) {
      const candidates = (day.sessions || []).map((session, index) => ({ session, index }))
        .filter(item => matchKinds.includes(item.session.kind) &&
          item.session.planned !== false && !item.session.optional && !item.session.completed);
      if (candidates.length === 1) {
        matched = candidates[0].session;
        matchedIndex = candidates[0].index;
      }
    }

    const rpe = numeric(activity.rpe);
    const fatigue = numeric(activity.fatigue);
    const recoveryPoor = activity.recovery === "poor";
    const highLoad = fatigue >= 8 ||
      (rpe >= 9 && fatigue >= 6) ||
      (recoveryPoor && (fatigue >= 6 || rpe >= 7)) ||
      (activity.type === "Calciotto" && rpe >= 8);

    const patches = [];
    let planChanged = false;
    let activityAfter = clone(activity);

    if (matched) {
      const before = clone(matched);
      matched.completed = true;
      matched.completedAt = new Date().toISOString();
      matched.diaryActivityId = activity.id || null;
      const keys = ["completed", "completedAt", "diaryActivityId"];
      const fields = captureFields(before, matched, keys);
      if (fields.length) {
        patches.push({
          dayDate: day.date,
          sessionId: matched.id || null,
          sessionIndex: matchedIndex,
          fields
        });
        planChanged = true;
      }
      activityAfter.linkedSessionId = matched.id || null;
      activityAfter.linkedSessionTitle = matched.title || "";
    }

    let adapted = null;
    if (highLoad) {
      const future = (row.days || [])
        .filter(item => item.date > activity.date && item.date >= today)
        .flatMap(item => (item.sessions || []).map((session, index) => ({ day: item, session, index })))
        .filter(item => ["quality", "specific", "long"].includes(item.session.kind) &&
          item.session.planned !== false && !item.session.optional &&
          !item.session.completed && !item.session.autoAdaptedByCoach)
        .sort((a, b) => a.day.date.localeCompare(b.day.date));

      const target = future[0];
      if (target) {
        const before = clone(target.session);
        const severe = fatigue >= 9 || (rpe >= 9 && fatigue >= 7);
        const wasLong = target.session.kind === "long";
        target.session.originalKind = target.session.kind;
        target.session.originalTitle = target.session.title;
        target.session.kind = severe ? "mobility" : "easy";
        target.session.title = severe
          ? "Recupero al posto della seduta chiave"
          : (wasLong ? "Fondo facile ridotto" : "Corsa facile di recupero (adattata)");
        target.session.description = severe
          ? "OBIETTIVO: recuperare. La seduta intensa è stata sostituita con riposo o cammino molto facile. Non recuperare il lavoro saltato. Riprendi solo quando le sensazioni sono tornate normali."
          : (wasLong
            ? "OBIETTIVO: ridurre il carico. Riduci la durata prevista di circa il 20–30%, resta a RPE 2–3/10 e interrompi se la fatica aumenta o compare dolore. Non recuperare i chilometri tagliati."
            : "OBIETTIVO: assorbire il carico recente. Sostituisci il lavoro qualitativo con corsa facile breve a RPE 2–3/10, senza progressioni né allunghi. Se la fatica non migliora, scegli riposo.");
        target.session.autoAdaptedByCoach = true;
        target.session.autoAdaptationReason = "Carico percepito elevato registrato il " + activity.date +
          " (RPE " + (activity.rpe ?? "n.d.") + ", fatica " + (activity.fatigue ?? "n.d.") + "/10).";
        const keys = ["originalKind", "originalTitle", "kind", "title", "description", "autoAdaptedByCoach", "autoAdaptationReason"];
        const fields = captureFields(before, target.session, keys);
        if (fields.length) {
          patches.push({
            dayDate: target.day.date,
            sessionId: target.session.id || null,
            sessionIndex: target.index,
            fields
          });
          adapted = target;
          planChanged = true;
        }
      }
    }

    const activityFields = captureFields(activity, activityAfter, ["linkedSessionId", "linkedSessionTitle"]);
    if (patches.length) {
      const parts = [];
      if (matched) parts.push("seduta del " + activity.date + " associata e segnata completata");
      if (adapted) parts.push("seduta del " + adapted.day.date + " alleggerita automaticamente");
      const message = "Coach: " + parts.join("; ") + ". Motivo: " +
        (adapted ? "carico percepito elevato; ho ridotto il prossimo stimolo chiave." :
          "registrazione compatibile con la seduta prevista.") +
        " La macroperiodizzazione non è stata modificata.";
      addHistory(state, { date: activity.date, level: "applied", message, activityId: activity.id });
      state.undo = {
        activityId: activity.id || null,
        patches,
        activityFields,
        createdAt: new Date().toISOString()
      };
      markProcessed(state, activity.id);
      return {
        activity: activityAfter, plan, state, message, level: "applied",
        planChanged, stateChanged: true
      };
    }

    if (highLoad) {
      const message = "Carico elevato registrato, ma non ci sono sedute future modificabili in questa settimana. Non ho recuperato né spostato allenamenti.";
      addHistory(state, { date: activity.date, level: "info", message, activityId: activity.id });
      markProcessed(state, activity.id);
      return result(message, "info", false, true);
    }

    if (matched) {
      const message = "Attività associata alla seduta del " + activity.date + " e segnata completata. La macroperiodizzazione non è stata modificata.";
      addHistory(state, { date: activity.date, level: "applied", message, activityId: activity.id });
      markProcessed(state, activity.id);
      return result(message, "applied", false, true);
    }

    return result("Attività salvata. Non ho trovato una seduta programmata univoca da associare e non ci sono segnali sufficienti per modificare il piano.", "info", false, false);
  }

  function undoLast(input) {
    const state = normalizeState(input && input.state);
    const plan = clone(input && input.plan);
    const activity = clone(input && input.activity);
    const undo = state.undo;
    if (!undo || !Array.isArray(undo.patches)) {
      return { state, plan, activity, undone: false, message: "Non è disponibile un annullamento sicuro per questa versione dell'adattamento." };
    }

    let restored = 0;
    let preserved = 0;
    for (const patch of undo.patches) {
      const found = findSession(plan, patch);
      if (!found) { preserved += (patch.fields || []).length; continue; }
      const result = restoreFields(found.session, patch.fields);
      restored += result.restored;
      preserved += result.preserved;
    }
    let restoredActivity = activity;
    if (restoredActivity && undo.activityId && restoredActivity.id === undo.activityId) {
      restoreFields(restoredActivity, undo.activityFields || []);
    }
    state.undo = null;
    const message = "Ultimo intervento del coach annullato: ripristinate " + restored +
      " proprietà; mantenute " + preserved + " modifiche successive.";
    addHistory(state, { date: new Date().toISOString().slice(0, 10), level: "info", message });
    return { state, plan, activity: restoredActivity, undone: true, message };
  }

  return { normalizeState, applyActivity, undoLast };
});