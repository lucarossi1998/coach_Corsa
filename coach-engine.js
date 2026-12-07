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
    state.pendingProposals = Array.isArray(state.pendingProposals) ? state.pendingProposals : [];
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

  function fieldMatches(target, field, side) {
    const existsKey = side + "Exists";
    const valueKey = side + "Value";
    const exists = Object.prototype.hasOwnProperty.call(target, field.key);
    return exists === field[existsKey] && (!exists || sameValue(target[field.key], field[valueKey]));
  }

  function writeFields(target, fields, side) {
    for (const field of fields || []) {
      if (field[side + "Exists"]) target[field.key] = clone(field[side + "Value"]);
      else delete target[field.key];
    }
  }

  function restoreFields(target, fields) {
    let restored = 0;
    let preserved = 0;
    for (const field of fields || []) {
      if (!fieldMatches(target, field, "after")) {
        preserved++;
        continue;
      }
      writeFields(target, [field], "before");
      restored++;
    }
    return { restored, preserved };
  }

  function parseDurationMinutes(value) {
    if (value == null || value === "") return null;
    if (typeof value === "number") return value;
    const parts = String(value).trim().split(":").map(Number);
    if (!parts.length || parts.some(x => !Number.isFinite(x))) return null;
    if (parts.length === 3) return parts[0] * 60 + parts[1] + parts[2] / 60;
    if (parts.length === 2) return parts[0] + parts[1] / 60;
    return Number(value) || null;
  }

  function compareSession(session, activity) {
    const targets = session.targets || {};
    const items = [];
    const distance = Number(activity.distance);
    if (Number(targets.distance) > 0 && distance > 0) {
      const delta = distance - Number(targets.distance);
      const pct = delta / Number(targets.distance) * 100;
      items.push({ label: "Distanza", result: distance.toFixed(2) + " / " + Number(targets.distance).toFixed(2) + " km (" + (delta > 0 ? "+" : "") + delta.toFixed(2) + " km; " + (pct > 0 ? "+" : "") + pct.toFixed(1) + "%)" });
    }
    const actualMinutes = parseDurationMinutes(activity.duration);
    if (Number(targets.duration) > 0 && actualMinutes != null) {
      const delta = actualMinutes - Number(targets.duration);
      items.push({ label: "Durata", result: actualMinutes.toFixed(1) + " / " + Number(targets.duration).toFixed(0) + " min (" + (delta > 0 ? "+" : "") + delta.toFixed(1) + " min)" });
    }
    if (targets.zone && activity.effortZone) items.push({ label: "Zona", result: activity.effortZone + " eseguita · " + targets.zone + " prevista · " + (activity.effortZone === targets.zone ? "coerente" : "diversa") });
    const actualPace = distance > 0 && actualMinutes > 0 ? actualMinutes / distance : null;
    if (Number(targets.pace) > 0 && actualPace != null) items.push({ label: "Passo medio", result: actualPace.toFixed(2) + " vs " + Number(targets.pace).toFixed(2) + " min/km" });
    return { items, summary: items.length ? "Confronto descrittivo: non è un giudizio automatico sulla qualità della seduta." : "Non ci sono ancora obiettivi strutturati o dati effettivi sufficienti per un confronto quantitativo." };
  }

  function findSession(plan, patch) {
    if (!plan || !Array.isArray(plan.rows)) return null;
    const row = (plan.rows || []).find(item => (item.days || []).some(day => day.date === patch.dayDate));
    const day = row && (row.days || []).find(item => item.date === patch.dayDate);
    if (!day || !Array.isArray(day.sessions)) return null;
    const session = patch.sessionId
      ? day.sessions.find(item => item.id === patch.sessionId)
      : (Number.isInteger(patch.sessionIndex) ? day.sessions[patch.sessionIndex] : null);
    return session ? { row, day, session } : null;
  }

  function prepareActivity(input) {
    const activity = clone(input && input.activity);
    const plan = clone(input && input.plan);
    const state = normalizeState(input && input.state);
    const today = input && input.today ? input.today : new Date().toISOString().slice(0, 10);
    const result = (message, level, stateChanged, proposal = null) => ({
      activity, plan, state, message, level, proposal,
      planChanged: false, stateChanged: Boolean(stateChanged)
    });

    if (!activity || !activity.date || activity.type === "Riposo") {
      return result("Attività non idonea all'analisi adattiva.", "info", false);
    }
    if (activity.id && state.processedActivityIds.includes(activity.id)) {
      return result("Questa attività è già stata analizzata dal coach: nessuna seconda proposta è stata creata.", "info", false);
    }
    if (!plan || !Array.isArray(plan.rows)) {
      return result("Attività salvata. Non c'è un programma settimanale attivo da analizzare: nessuna modifica è stata proposta.", "info", false);
    }

    const row = plan.rows.find(item => (item.days || []).some(day => day.date === activity.date));
    if (!row) {
      return result("Attività salvata. La data non appartiene a una settimana del programma: il piano resta invariato.", "info", false);
    }
    if (row.archived) {
      return result("Attività salvata. La settimana è archiviata: non preparo proposte su questa settimana.", "info", false);
    }

    const day = (row.days || []).find(item => item.date === activity.date);
    if (activity.pain === true) {
      const message = "Hai segnalato un dolore/fastidio" +
        (activity.painNotes ? " (" + activity.painNotes + ")" : "") +
        ". Non preparo modifiche automatiche: evita di forzare se il sintomo persiste o peggiora e valuta la situazione prima della prossima seduta.";
      addHistory(state, { date: activity.date, level: "review", message, activityId: activity.id });
      markProcessed(state, activity.id);
      return result(message, "review", true);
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
    const changes = [];
    let activityAfter = clone(activity);
    let comparison = null;

    if (matched) {
      comparison = compareSession(matched, activity);
      activityAfter.trainingComparison = clone(comparison);
      const before = clone(matched);
      const after = clone(matched);
      after.completed = true;
      after.completedAt = new Date().toISOString();
      after.diaryActivityId = activity.id || null;
      const fields = captureFields(before, after, ["completed", "completedAt", "diaryActivityId"]);
      if (fields.length) {
        patches.push({
          dayDate: day.date,
          sessionId: matched.id || null,
          sessionIndex: matchedIndex,
          fields
        });
        changes.push("Associare l'attività alla seduta \"" + (matched.title || "programmata") +
          "\" del " + day.date + " e segnarla come completata.");
        activityAfter.linkedSessionId = matched.id || null;
        activityAfter.linkedSessionTitle = matched.title || "";
      }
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
        const after = clone(target.session);
        const severe = fatigue >= 9 || (rpe >= 9 && fatigue >= 7);
        const wasLong = target.session.kind === "long";
        after.originalKind = target.session.kind;
        after.originalTitle = target.session.title;
        after.kind = severe ? "mobility" : "easy";
        after.title = severe
          ? "Recupero al posto della seduta chiave"
          : (wasLong ? "Fondo facile ridotto" : "Corsa facile di recupero (proposta)");
        after.description = severe
          ? "PROPOSTA — OBIETTIVO: recuperare. Sostituire la seduta intensa con riposo o cammino molto facile. Non recuperare il lavoro saltato. Riprendere solo quando le sensazioni sono tornate normali."
          : (wasLong
            ? "PROPOSTA — OBIETTIVO: ridurre il carico. Ridurre la durata prevista di circa il 20–30%, restare a RPE 2–3/10 e interrompere se la fatica aumenta o compare dolore. Non recuperare i chilometri tagliati."
            : "PROPOSTA — OBIETTIVO: assorbire il carico recente. Sostituire il lavoro qualitativo con corsa facile breve a RPE 2–3/10, senza progressioni né allunghi. Se la fatica non migliora, scegliere riposo.");
        after.autoAdaptedByCoach = true;
        after.autoAdaptationReason = "Proposta generata dal coach dopo l'attività del " + activity.date +
          " (RPE " + (activity.rpe ?? "n.d.") + ", fatica " + (activity.fatigue ?? "n.d.") + "/10).";
        const fields = captureFields(before, after, [
          "originalKind", "originalTitle", "kind", "title", "description",
          "autoAdaptedByCoach", "autoAdaptationReason"
        ]);
        if (fields.length) {
          patches.push({
            dayDate: target.day.date,
            sessionId: target.session.id || null,
            sessionIndex: target.index,
            fields
          });
          adapted = target;
          changes.push("Alleggerire la seduta chiave del " + target.day.date + ": " +
            target.session.title + " → " + after.title + ".");
        }
      }
    }

    const activityFields = captureFields(activity, activityAfter, ["linkedSessionId", "linkedSessionTitle", "trainingComparison"]);
    markProcessed(state, activity.id);

    if (!patches.length) {
      const message = highLoad
        ? "Ho rilevato un carico percepito elevato, ma non trovo una seduta futura modificabile in questa settimana. Il programma resta invariato."
        : "Attività salvata. Non ho trovato una seduta programmata univoca da associare e non ci sono segnali sufficienti per proporre un adattamento.";
      addHistory(state, { date: activity.date, level: "info", message, activityId: activity.id });
      return result(message, "info", true);
    }

    const message = highLoad
      ? "Ho preparato una proposta perché il carico percepito risulta elevato. Nessuna seduta è stata modificata."
      : "Ho preparato una proposta per associare l'attività alla seduta programmata. Nessuna seduta è stata modificata.";
    const proposal = {
      id: String(activity.id || ("activity-" + Date.now())) + "-proposal",
      activityId: activity.id || null,
      date: activity.date,
      title: highLoad ? "Proposta di adattamento del carico" : "Proposta di associazione attività",
      message,
      reason: highLoad
        ? "Segnali registrati: RPE " + (activity.rpe ?? "non indicato") +
          "/10, fatica generale " + (activity.fatigue ?? "non indicata") +
          "/10, recupero " + (activity.recovery || "non indicato") + ". Le soglie sono euristiche iniziali."
        : "È stata trovata una sola seduta compatibile, non ancora completata, nella stessa data.",
      changes,
      comparison,
      patches,
      activityFields,
      createdAt: new Date().toISOString()
    };
    state.pendingProposals.unshift(proposal);
    return result(message, "proposal", true, proposal);
  }

  function approveProposal(input) {
    const state = normalizeState(input && input.state);
    const plan = clone(input && input.plan);
    const activity = clone(input && input.activity);
    const proposalIndex = state.pendingProposals.findIndex(item => item.id === input.proposalId);
    if (proposalIndex < 0) {
      return { state, plan, activity, ok: false, planChanged: false, stateChanged: false,
        message: "La proposta non è più disponibile: aggiorna la schermata e controlla lo storico." };
    }
    const proposal = state.pendingProposals[proposalIndex];
    const located = [];
    let conflict = !plan || !Array.isArray(plan.rows);
    for (const patch of proposal.patches || []) {
      const found = findSession(plan, patch);
      if (!found || !(patch.fields || []).every(field => fieldMatches(found.session, field, "before"))) {
        conflict = true;
        break;
      }
      located.push({ found, fields: patch.fields || [] });
    }
    const activityConflict = proposal.activityFields?.length &&
      (!activity || (proposal.activityId && activity.id !== proposal.activityId) ||
       !proposal.activityFields.every(field => fieldMatches(activity, field, "before")));
    if (conflict || activityConflict) {
      state.pendingProposals.splice(proposalIndex, 1);
      const message = "Non ho applicato la proposta: il programma o l'attività sono cambiati dopo la sua creazione. Ho evitato di sovrascrivere modifiche successive. Riesamina la settimana e registra una nuova analisi.";
      addHistory(state, { date: proposal.date, level: "conflict", message, activityId: proposal.activityId });
      return { state, plan, activity, ok: false, planChanged: false, stateChanged: true, message };
    }

    for (const item of located) writeFields(item.found.session, item.fields, "after");
    if (activity && proposal.activityFields?.length) writeFields(activity, proposal.activityFields, "after");
    state.pendingProposals.splice(proposalIndex, 1);
    state.undo = {
      activityId: proposal.activityId,
      patches: clone(proposal.patches || []),
      activityFields: clone(proposal.activityFields || []),
      createdAt: new Date().toISOString()
    };
    const message = "Proposta approvata. Ho applicato soltanto le modifiche mostrate: " +
      (proposal.changes || []).join(" ") + " La macroperiodizzazione è rimasta invariata.";
    addHistory(state, { date: proposal.date, level: "approved", message, activityId: proposal.activityId });
    return { state, plan, activity, ok: true, planChanged: located.length > 0, stateChanged: true, message };
  }

  function rejectProposal(input) {
    const state = normalizeState(input && input.state);
    const proposalIndex = state.pendingProposals.findIndex(item => item.id === input.proposalId);
    if (proposalIndex < 0) {
      return { state, ok: false, stateChanged: false, planChanged: false,
        message: "La proposta non è più disponibile." };
    }
    const proposal = state.pendingProposals.splice(proposalIndex, 1)[0];
    const message = "Proposta rifiutata. Il programma e la macroperiodizzazione non sono stati modificati.";
    addHistory(state, { date: proposal.date, level: "rejected", message, activityId: proposal.activityId });
    return { state, plan: clone(input && input.plan), activity: clone(input && input.activity),
      ok: true, stateChanged: true, planChanged: false, message };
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
    const message = "Ultimo intervento approvato del coach annullato: ripristinate " + restored +
      " proprietà; mantenute " + preserved + " modifiche successive.";
    addHistory(state, { date: new Date().toISOString().slice(0, 10), level: "info", message });
    return { state, plan, activity: restoredActivity, undone: true, message };
  }

  return { normalizeState, prepareActivity, approveProposal, rejectProposal, undoLast, compareSession };
});