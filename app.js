(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { sessions: [], activities: [], weekStart: monday(new Date()), coachPending: null };
  let toastTimer;

  function monday(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day);
    d.setHours(0,0,0,0);
    return d;
  }
  function dateKey(value) {
    const d = value instanceof Date ? value : new Date(value);
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
  }
  function fromKey(key) {
    const [y,m,d] = String(key).split("-").map(Number);
    return new Date(y, (m||1)-1, d||1);
  }
  function addDays(date, days) {
    const d = new Date(date); d.setDate(d.getDate()+days); return d;
  }
  function formatDate(key, options) {
    if (!key) return "—";
    return new Intl.DateTimeFormat("it-IT", options || {day:"numeric",month:"long"}).format(fromKey(key));
  }
  function formatWeek(start) {
    const end = addDays(start,6);
    const a = new Intl.DateTimeFormat("it-IT",{day:"numeric",month:"short"}).format(start);
    const b = new Intl.DateTimeFormat("it-IT",{day:"numeric",month:"short",year:"numeric"}).format(end);
    return a + " – " + b;
  }
  function number(value, digits=1) {
    const n = Number(value);
    return Number.isFinite(n) ? n.toLocaleString("it-IT",{minimumFractionDigits:digits,maximumFractionDigits:digits}) : "—";
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  }
  function makeId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : "cc-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }
  function showToast(message) {
    const el = $("toast"); el.textContent = message; el.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(()=>el.classList.remove("show"),2400);
  }
  function typeName(type) {
    return ({run:"Corsa",strength:"Forza",football:"Calcio",rest:"Riposo",other:"Altro"})[type] || "Attività";
  }
  function weekSessions(start=state.weekStart) {
    const first = dateKey(start), last = dateKey(addDays(start,6));
    return state.sessions.filter(s=>s.date>=first && s.date<=last).sort((a,b)=>a.date.localeCompare(b.date));
  }
  function weekActivities(start=state.weekStart) {
    const first = dateKey(start), last = dateKey(addDays(start,6));
    return state.activities.filter(a=>a.date>=first && a.date<=last);
  }
  function kmIn(activities) {
    return activities.filter(a=>a.type==="run").reduce((sum,a)=>sum+(Number(a.distance)||0),0);
  }
  async function reload() {
    state.sessions = await CoachDB.all("sessions");
    state.activities = await CoachDB.all("activities");
    renderAll();
  }
  function navigate(tab) {
    document.querySelectorAll(".screen").forEach(el=>el.classList.toggle("active",el.id==="screen-"+tab));
    document.querySelectorAll(".tab").forEach(el=>el.classList.toggle("active",el.dataset.tab===tab));
    if (tab==="program") renderProgram();
    if (tab==="diary") renderDiary();
    if (tab==="progress") renderProgress();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function renderHome() {
    const now = new Date(), today = dateKey(now);
    $("todayLabel").textContent = new Intl.DateTimeFormat("it-IT",{weekday:"long",day:"numeric",month:"long"}).format(now).toUpperCase();
    const hour=now.getHours();
    $("greeting").textContent = hour<12 ? "Buongiorno!" : hour<18 ? "Buon pomeriggio!" : "Buonasera!";
    const start=monday(now), sessions=weekSessions(start), activities=weekActivities(start);
    $("homeKm").textContent=number(kmIn(activities),1);
    $("homeDone").textContent=sessions.filter(s=>s.completed).length+"/"+sessions.length;
    const next=state.sessions.filter(s=>!s.completed && s.date>=today).sort((a,b)=>a.date.localeCompare(b.date))[0]
      || state.sessions.filter(s=>!s.completed).sort((a,b)=>a.date.localeCompare(b.date))[0];
    const box=$("nextSession");
    if (!next) {
      box.innerHTML='<p class="eyebrow">PROSSIMO ALLENAMENTO</p><div class="empty-next"><h3>Nessuna seduta programmata</h3><p>Aggiungi il tuo prossimo allenamento per visualizzarlo qui.</p><button class="button button-dark" data-go="program">Apri programma</button></div>';
    } else {
      const target = next.targetDistance ? number(next.targetDistance, next.targetDistance%1?1:0)+" km" : next.targetDuration ? number(next.targetDuration,0)+" min" : "";
      const intensity=next.targetEffort ? "Intensità "+next.targetEffort : "";
      const meta=[formatDate(next.date,{weekday:"long",day:"numeric",month:"long"}),intensity].filter(Boolean).join(" · ");
      box.innerHTML='<p class="eyebrow">PROSSIMO ALLENAMENTO</p><h3>'+esc(next.title)+'</h3>'+(target?'<strong class="next-distance">'+esc(target)+'</strong>':'')+(meta?'<p class="next-meta">'+esc(meta)+'</p>':'')+(next.notes?'<p class="next-notes">'+esc(next.notes)+'</p>':'')+'<button class="button button-dark" data-go="program">Apri allenamento</button>';
    }
    const recent=state.activities.slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
    $("homeRecent").innerHTML=recent.length?recent.map(activityMarkup).join(""):'<div class="empty-state">Non hai ancora registrato attività nel Diario.</div>';
  }
  function sessionSummary(s) {
    const bits=[];
    if (s.targetDistance) bits.push(number(s.targetDistance,1)+" km");
    if (s.targetDuration) bits.push(number(s.targetDuration,0)+" min");
    if (s.targetPace) bits.push("Passo "+s.targetPace);
    if (s.targetEffort) bits.push(s.targetEffort);
    return bits.join(" · ");
  }
  function renderProgram() {
    $("programWeek").textContent=formatWeek(state.weekStart);
    const sessions=weekSessions();
    $("weekSessions").innerHTML=sessions.length?sessions.map(s=>{
      const summary=sessionSummary(s);
      return '<article class="session-card" data-session="'+esc(s.id)+'"><div class="card-topline"><span class="day-label">'+esc(formatDate(s.date,{weekday:"long",day:"numeric",month:"long"}))+'</span><span class="status '+(s.completed?"":"pending")+'">'+(s.completed?"COMPLETATA":"PROGRAMMATA")+'</span></div><h3>'+esc(s.title)+'</h3><p class="session-summary">'+esc(typeName(s.type)+(summary?" · "+summary:""))+'</p>'+(s.notes?'<p class="session-notes">'+esc(s.notes)+'</p>':'')+'<div class="card-actions"><button class="small-button complete" data-action="toggle-session" data-id="'+esc(s.id)+'">'+(s.completed?"Segna da completare":"Segna completata")+'</button><button class="small-button" data-action="edit-session" data-id="'+esc(s.id)+'">Modifica</button><button class="small-button" data-action="delete-session" data-id="'+esc(s.id)+'">Elimina</button></div></article>';
    }).join(""):'<div class="empty-state">Nessuna seduta programmata in questa settimana. Aggiungi il primo allenamento con il pulsante qui sotto.</div>';
  }
  function paceFrom(activity) {
    const dist=Number(activity.distance), duration=Number(activity.duration);
    if (!(dist>0) || !(duration>0)) return "";
    const totalSeconds=Math.round(duration*60/dist), mins=Math.floor(totalSeconds/60), secs=totalSeconds%60;
    return mins+":"+String(secs).padStart(2,"0")+"/km";
  }
  function activityMarkup(a) {
    const parts=[];
    if (a.type==="run" && a.distance) parts.push(number(a.distance,2)+" km");
    if (a.duration) parts.push(number(a.duration,0)+" min");
    const pace=paceFrom(a); if(pace) parts.push(pace);
    if (a.averageHr) parts.push(Math.round(a.averageHr)+" bpm");
    return '<article class="activity-card"><div class="card-topline"><span class="day-label">'+esc(formatDate(a.date,{weekday:"short",day:"numeric",month:"short",year:"numeric"}))+'</span><span class="type-label">'+esc(typeName(a.type))+'</span></div><h3>'+esc(a.title)+'</h3><p class="activity-summary">'+esc(parts.join(" · ")||"Nessun dato quantitativo")+'</p><div class="card-actions"><button class="small-button" data-action="edit-activity" data-id="'+esc(a.id)+'">Modifica</button><button class="small-button" data-action="delete-activity" data-id="'+esc(a.id)+'">Elimina</button></div></article>';
  }
  function renderDiary() {
    $("activityCount").textContent=state.activities.length+" attività";
    $("diaryList").innerHTML=state.activities.length?state.activities.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(activityMarkup).join(""):'<div class="empty-state">Non hai ancora registrato attività. Usa il pulsante qui sopra dopo il prossimo allenamento.</div>';
  }
  function renderProgress() {
    $("totalKm").textContent=number(kmIn(state.activities),1);
    $("totalActivities").textContent=state.activities.length;
    $("totalCompleted").textContent=state.sessions.filter(s=>s.completed).length;
    const last=state.activities[0];
    $("lastActivity").textContent=last?formatDate(last.date,{day:"numeric",month:"short"}):"—";
    const weeks=[];
    for(let i=0;i<6;i++) {
      const start=addDays(monday(new Date()),-7*i);
      const km=kmIn(weekActivities(start));
      weeks.push({start,km});
    }
    const max=Math.max(1,...weeks.map(w=>w.km));
    $("weeklyProgress").innerHTML=weeks.some(w=>w.km>0)?weeks.map(w=>'<article class="week-card"><div class="week-card-top"><strong>'+esc(formatWeek(w.start))+'</strong><span class="week-value">'+number(w.km,1)+' km</span></div><div class="bar-track"><div class="bar-fill" style="width:'+Math.max(0,Math.min(100,w.km/max*100))+'%"></div></div></article>').join(""):'<div class="empty-state">Non ci sono ancora chilometri registrati. I dati appariranno qui dopo le prime corse.</div>';
  }
  function renderAll() { renderHome();renderProgram();renderDiary();renderProgress(); }
  function resetForm(form) { form.reset(); }
  function openSessionEditor(session) {
    const form=$("sessionForm");form.classList.remove("hidden");
    $("sessionFormTitle").textContent=session?"Modifica seduta":"Nuova seduta";
    $("sessionId").value=session?.id||"";
    $("sessionDate").value=session?.date||dateKey(state.weekStart);
    $("sessionType").value=session?.type||"run";
    $("sessionTitle").value=session?.title||"";
    $("targetDistance").value=session?.targetDistance??"";
    $("targetDuration").value=session?.targetDuration??"";
    $("targetPace").value=session?.targetPace||"";
    $("targetEffort").value=session?.targetEffort||"";
    $("sessionNotes").value=session?.notes||"";
    form.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function closeSessionEditor() { $("sessionForm").classList.add("hidden");resetForm($("sessionForm")); }
  function openActivityEditor(activity) {
    const form=$("activityForm");form.classList.remove("hidden");
    $("activityFormTitle").textContent=activity?"Modifica attività":"Nuova attività";
    $("activityId").value=activity?.id||"";
    $("activityDate").value=activity?.date||dateKey(new Date());
    $("activityType").value=activity?.type||"run";
    $("activityTitle").value=activity?.title||"";
    $("activityDistance").value=activity?.distance??"";
    $("activityDuration").value=activity?.duration??"";
    $("activityHr").value=activity?.averageHr??"";
    $("activityEffort").value=activity?.effortZone||"";
    $("activityRpe").value=activity?.rpe??"";
    $("activityFatigue").value=activity?.fatigue??"";
    $("activityNotes").value=activity?.notes||"";
    form.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function closeActivityEditor() { $("activityForm").classList.add("hidden");resetForm($("activityForm")); }
  function compareMarkup(session,activity) {
    const rows=[];
    function add(label, planned, actual, suffix) {
      if(planned!=="" && planned!==null && planned!==undefined && actual!=="" && actual!==null && actual!==undefined) rows.push([label,String(planned)+suffix,String(actual)+suffix]);
    }
    add("Distanza",session.targetDistance,activity.distance," km");
    add("Durata",session.targetDuration,activity.duration," min");
    add("Intensità",session.targetEffort,activity.effortZone,"");
    if(session.targetPace && paceFrom(activity)) add("Passo",session.targetPace,paceFrom(activity),"");
    if(!rows.length) return '<p class="coach-note">Non ci sono obiettivi e dati sufficienti per un confronto numerico. Potrai comunque associare questa attività alla seduta.</p>';
    return '<div class="compare-list">'+rows.map(r=>'<div class="compare-row"><span>'+esc(r[0])+'</span><strong>'+esc(r[1])+' → '+esc(r[2])+'</strong></div>').join("")+'</div>';
  }
  function openCoachForActivity(activity) {
    const candidates=state.sessions.filter(s=>s.date===activity.date&&s.type===activity.type);
    const dialog=$("coachDialog");
    if(candidates.length===1) {
      const session=candidates[0];
      state.coachPending={kind:"associate",activityId:activity.id,sessionId:session.id};
      $("coachTitle").textContent="Confronto con il Programma";
      $("coachComparison").innerHTML=compareMarkup(session,activity);
      $("coachNote").textContent="Ho trovato una sola seduta dello stesso tipo e nella stessa data. Il Diario è già salvato; scegli se collegare l'attività e segnare la seduta come completata.";
      $("coachActions").innerHTML='<button class="button primary full" data-coach="approve">Associa e completa la seduta</button><button class="button secondary full" data-coach="reject">Non associare</button>';
      dialog.showModal();
      return;
    }
    const highEffort=Number(activity.rpe)>=9||Number(activity.fatigue)>=8;
    const next=state.sessions.filter(s=>s.type==="run"&&!s.completed&&s.date>activity.date&&Number(s.targetDistance)>0).sort((a,b)=>a.date.localeCompare(b.date))[0];
    if(highEffort&&next) {
      state.coachPending={kind:"adjust",sessionId:next.id,newDistance:Math.round(Number(next.targetDistance)*.8*10)/10};
      $("coachTitle").textContent="Valutiamo il prossimo allenamento";
      $("coachComparison").innerHTML='<div class="compare-list"><div class="compare-row"><span>Prossima seduta</span><strong>'+esc(next.title)+' · '+esc(formatDate(next.date))+'</strong></div><div class="compare-row"><span>Distanza prevista</span><strong>'+number(next.targetDistance,1)+' km</strong></div><div class="compare-row"><span>Proposta da valutare</span><strong>'+number(state.coachPending.newDistance,1)+' km</strong></div></div>';
      $("coachNote").textContent="Hai registrato RPE o fatica elevati. Questa è solo una proposta prudenziale di riduzione del volume della prossima corsa. Valuta anche sonno, sensazioni e recupero: non viene applicata senza il tuo consenso.";
      $("coachActions").innerHTML='<button class="button primary full" data-coach="approve">Approva riduzione</button><button class="button secondary full" data-coach="reject">Mantieni il programma</button>';
      dialog.showModal();
      return;
    }
    showToast(candidates.length>1?"Ci sono più sedute possibili: nessuna associazione automatica.":"Attività salvata nel Diario.");
  }
  function openComparisonAfterSave(activity) {
    const candidate=state.sessions.filter(s=>s.date===activity.date&&s.type===activity.type);
    if(candidate.length===1||Number(activity.rpe)>=9||Number(activity.fatigue)>=8) openCoachForActivity(activity);
    else showToast("Attività salvata nel Diario.");
  }
  async function handleCoach(action) {
    const pending=state.coachPending;
    $("coachDialog").close();state.coachPending=null;
    if(!pending)return;
    if(action!=="approve"){showToast("Nessuna modifica al Programma.");return;}
    if(pending.kind==="associate") {
      const session=state.sessions.find(s=>s.id===pending.sessionId);
      const activity=state.activities.find(a=>a.id===pending.activityId);
      if(!session||!activity){showToast("Dati non più disponibili: nessuna modifica.");return;}
      session.completed=true;session.completedAt=new Date().toISOString();session.activityId=activity.id;
      activity.sessionId=session.id;
      await CoachDB.put("sessions",session);await CoachDB.put("activities",activity);
      showToast("Attività associata e seduta completata.");
    } else if(pending.kind==="adjust") {
      const session=state.sessions.find(s=>s.id===pending.sessionId);
      if(!session||session.completed){showToast("La seduta è cambiata: proposta non applicata.");return;}
      session.targetDistance=pending.newDistance;
      session.coachNote="Riduzione proposta dal Coach e approvata dall'utente il "+new Date().toLocaleDateString("it-IT");
      await CoachDB.put("sessions",session);showToast("Modifica approvata e salvata.");
    }
    await reload();
  }
  async function exportBackup() {
    const payload={format:"coach-corsa-essential",version:1,exportedAt:new Date().toISOString(),sessions:state.sessions,activities:state.activities};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="coach-corsa-backup-"+dateKey(new Date())+".json";a.click();URL.revokeObjectURL(url);
    showToast("Backup esportato.");
  }
  async function importBackup(file) {
    try {
      const raw=JSON.parse(await file.text());
      if(raw.format!=="coach-corsa-essential"||raw.version!==1||!Array.isArray(raw.sessions)||!Array.isArray(raw.activities)) throw new Error("Formato non riconosciuto");
      const validRecord=item=>item&&typeof item==="object"&&typeof item.id==="string"&&item.id.length>0&&typeof item.title==="string"&&item.title.trim().length>0&&/^\\d{4}-\\d{2}-\\d{2}$/.test(item.date)&&!Number.isNaN(fromKey(item.date).getTime());
      const uniqueIds=items=>new Set(items.map(item=>item.id)).size===items.length;
      if(!raw.sessions.every(validRecord)||!raw.activities.every(validRecord)||!uniqueIds(raw.sessions)||!uniqueIds(raw.activities)) throw new Error("Il backup contiene record incompleti o duplicati");
      if(!confirm("Il ripristino sostituirà i dati presenti nella nuova app. Vuoi continuare?"))return;
      await CoachDB.replaceAll(raw.sessions,raw.activities);
      await reload();showToast("Backup ripristinato.");
    } catch(error) { showToast("Backup non valido: "+(error.message||"errore di lettura")); }
    $("importFile").value="";
  }
  function bind() {
    document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.tab)));
    document.addEventListener("click",e=>{
      const go=e.target.closest("[data-go]");if(go)navigate(go.dataset.go);
      const action=e.target.closest("[data-action]");if(!action)return;
      const itemId=action.dataset.id,kind=action.dataset.action;
      if(kind==="toggle-session") {
        const s=state.sessions.find(x=>x.id===itemId);if(!s)return;
        s.completed=!s.completed;s.completedAt=s.completed?new Date().toISOString():null;
        CoachDB.put("sessions",s).then(reload).then(()=>showToast(s.completed?"Seduta completata.":"Seduta riaperta."));
      } else if(kind==="edit-session") openSessionEditor(state.sessions.find(x=>x.id===itemId));
      else if(kind==="delete-session") {
        if(confirm("Eliminare questa seduta dal Programma?")) CoachDB.remove("sessions",itemId).then(reload).then(()=>showToast("Seduta eliminata."));
      } else if(kind==="edit-activity") openActivityEditor(state.activities.find(x=>x.id===itemId));
      else if(kind==="delete-activity") {
        if(confirm("Eliminare questa attività dal Diario?")) CoachDB.remove("activities",itemId).then(reload).then(()=>showToast("Attività eliminata."));
      }
    });
    $("prevWeek").addEventListener("click",()=>{state.weekStart=addDays(state.weekStart,-7);renderProgram()});
    $("nextWeek").addEventListener("click",()=>{state.weekStart=addDays(state.weekStart,7);renderProgram()});
    $("addSession").addEventListener("click",()=>openSessionEditor(null));
    $("cancelSession").addEventListener("click",closeSessionEditor);
    $("sessionForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const id=$("sessionId").value||makeId();
      const old=state.sessions.find(x=>x.id===id);
      const value={id,date:$("sessionDate").value,type:$("sessionType").value,title:$("sessionTitle").value.trim(),targetDistance:$("targetDistance").value?Number($("targetDistance").value):null,targetDuration:$("targetDuration").value?Number($("targetDuration").value):null,targetPace:$("targetPace").value.trim(),targetEffort:$("targetEffort").value,notes:$("sessionNotes").value.trim(),completed:old?.completed||false,completedAt:old?.completedAt||null};
      if(!value.date||!value.title){showToast("Inserisci data e nome della seduta.");return}
      await CoachDB.put("sessions",value);closeSessionEditor();state.weekStart=monday(fromKey(value.date));await reload();showToast("Seduta salvata.");
    });
    $("addActivity").addEventListener("click",()=>openActivityEditor(null));
    $("cancelActivity").addEventListener("click",closeActivityEditor);
    $("activityForm").addEventListener("submit",async e=>{
      e.preventDefault();
      const id=$("activityId").value||makeId(),old=state.activities.find(x=>x.id===id);
      const value={id,date:$("activityDate").value,type:$("activityType").value,title:$("activityTitle").value.trim(),distance:$("activityDistance").value?Number($("activityDistance").value):null,duration:$("activityDuration").value?Number($("activityDuration").value):null,averageHr:$("activityHr").value?Number($("activityHr").value):null,effortZone:$("activityEffort").value,rpe:$("activityRpe").value?Number($("activityRpe").value):null,fatigue:$("activityFatigue").value?Number($("activityFatigue").value):null,notes:$("activityNotes").value.trim(),createdAt:old?.createdAt||new Date().toISOString(),sessionId:old?.sessionId||null};
      if(!value.date||!value.title){showToast("Inserisci data e nome dell'attività.");return}
      await CoachDB.put("activities",value);closeActivityEditor();await reload();
      if(!old)openComparisonAfterSave(value);else showToast("Attività aggiornata.");
    });
    $("coachActions").addEventListener("click",e=>{
      const b=e.target.closest("[data-coach]");if(b)handleCoach(b.dataset.coach);
    });
    $("exportData").addEventListener("click",exportBackup);
    $("importData").addEventListener("click",()=>$("importFile").click());
    $("importFile").addEventListener("change",e=>{const file=e.target.files&&e.target.files[0];if(file)importBackup(file)});
    $("themeToggle").addEventListener("click",()=>{
      document.body.classList.toggle("light");
      localStorage.setItem("coach-corsa-theme",document.body.classList.contains("light")?"light":"dark");
    });
  }
  async function start() {
    try {
      if(localStorage.getItem("coach-corsa-theme")==="light")document.body.classList.add("light");
      bind();await CoachDB.open();await reload();
    } catch(error) {
      console.error(error);showToast("Impossibile aprire l'archivio locale. Ricarica l'app.");
    }
  }
  document.addEventListener("DOMContentLoaded",start);
})();