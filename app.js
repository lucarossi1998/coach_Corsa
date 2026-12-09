(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const state = { plan:null, logs:new Map(), selectedWeek:null, toastTimer:null };

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const toDate = key => { const [y,m,d]=String(key).split("-").map(Number); return new Date(y,(m||1)-1,d||1); };
  const dateKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  const fmtDate = key => new Intl.DateTimeFormat("it-IT",{weekday:"long",day:"numeric",month:"long"}).format(toDate(key));
  const fmtShort = key => new Intl.DateTimeFormat("it-IT",{day:"2-digit",month:"2-digit"}).format(toDate(key));
  const fmtKm = value => Number(value||0).toLocaleString("it-IT",{minimumFractionDigits:2,maximumFractionDigits:2});
  const fmtPlanned = value => value==null ? "—" : Number(value).toLocaleString("it-IT",{maximumFractionDigits:3})+" km";
  const weekForDate = key => state.plan.weeks.find(w=>key>=w.start && key<=w.end) || null;
  const getLog = code => state.logs.get(code) || {code,days:{},fatigue:"",notes:""};
  const getDayLog = (week,day) => {
    const log=getLog(week.code);
    const saved=log.days && log.days[day.date] || {};
    const seed=day.completed || day.actualKm!==null;
    return {
      actualKm: Object.prototype.hasOwnProperty.call(saved,"actualKm") ? saved.actualKm : (seed?day.actualKm:null),
      completed: Object.prototype.hasOwnProperty.call(saved,"completed") ? !!saved.completed : !!day.completed,
    };
  };
  const actualKmForWeek = week => week.sessions.reduce((sum,day)=>{
    const value=getDayLog(week,day).actualKm;
    return sum+(value===null||value===""?0:Number(value)||0);
  },0);
  const completedForWeek = week => week.sessions.filter(day=>getDayLog(week,day).completed).length;
  const plannedKmForWeek = week => week.sessions.reduce((sum,day)=>sum+(Number(day.plannedKm)||0),0);

  function toast(message) {
    const el=$("toast"); el.textContent=message; el.classList.add("show");
    clearTimeout(state.toastTimer); state.toastTimer=setTimeout(()=>el.classList.remove("show"),2200);
  }
  async function saveWeekLog(week, updater) {
    const current=structuredClone(getLog(week.code));
    updater(current);
    current.code=week.code;
    state.logs.set(week.code,current);
    try {
      await RiminiLogDB.put(current);
      const status=$("weekSaveStatus");
      if(status && state.selectedWeek===week.code) status.textContent="Salvato su questo dispositivo.";
      renderHome();
      renderIndex();
      renderDiary();
      renderProgress();
    } catch(error) {
      console.error(error);
      toast("Non sono riuscito a salvare. Riprova.");
    }
  }
  function navigate(tab) {
    document.querySelectorAll(".screen").forEach(el=>el.classList.toggle("active",el.id==="screen-"+tab));
    document.querySelectorAll(".tab").forEach(el=>el.classList.toggle("active",el.dataset.tab===tab));
    if(tab==="home") renderHome();
    if(tab==="program") renderProgram();
    if(tab==="diary") renderDiary();
    if(tab==="progress") renderProgress();
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function findCurrentWeek() {
    const today=dateKey(new Date());
    return weekForDate(today) || state.plan.weeks.find(w=>w.start>today) || state.plan.weeks[state.plan.weeks.length-1];
  }
  function renderHome() {
    const now=new Date(),today=dateKey(now),week=findCurrentWeek();
    $("todayLabel").textContent=new Intl.DateTimeFormat("it-IT",{weekday:"long",day:"numeric",month:"long"}).format(now).toUpperCase();
    const hour=now.getHours();
    $("greeting").textContent=hour<12?"Buongiorno!":hour<18?"Buon pomeriggio!":"Buonasera!";
    const next=week.sessions.find(day=>day.date>=today&&!getDayLog(week,day).completed) ||
      state.plan.weeks.flatMap(w=>w.sessions.map(day=>({week:w,day}))).find(item=>item.day.date>=today&&!getDayLog(item.week,item.day).completed)?.day;
    const nextWeek=next ? (week.sessions.includes(next)?week:weekForDate(next.date)) : week;
    const day=next||week.sessions[0];
    const distance=day.plannedKm!==null ? fmtPlanned(day.plannedKm) : (day.isRunning?"Distanza non indicata":"");
    $("homeNext").innerHTML='<p class="eyebrow">PROSSIMO ALLENAMENTO · '+escapeHtml(nextWeek?.code||week.code)+'</p><h3>'+escapeHtml(day.title)+'</h3>'+(distance?'<strong class="hero-distance">'+escapeHtml(distance)+'</strong>':'')+'<p class="hero-meta">'+escapeHtml(fmtDate(day.date))+'</p>'+(day.instructions?'<p class="hero-instructions">'+escapeHtml(day.instructions)+'</p>':'')+'<button class="button dark" id="homeOpenWeek">Apri settimana '+escapeHtml(nextWeek?.code||week.code)+'</button>';
    $("homeOpenWeek").addEventListener("click",()=>openWeek(nextWeek?.code||week.code));
    $("homeKm").textContent=fmtKm(actualKmForWeek(week));
    $("homeDone").textContent=completedForWeek(week)+"/7";
    $("homeWeek").innerHTML='<div class="card-topline"><strong>'+escapeHtml(week.code)+' · '+escapeHtml(week.period)+'</strong><span class="status">'+completedForWeek(week)+'/7</span></div><p>'+escapeHtml(week.focus)+'</p><div class="week-index-progress">Km fatti: '+fmtKm(actualKmForWeek(week))+' · Previsti: '+fmtKm(plannedKmForWeek(week))+'</div>';
    const recent=[];
    for(const w of state.plan.weeks) for(const d of w.sessions) {
      const log=getDayLog(w,d);
      if(log.completed || (log.actualKm!==null && log.actualKm!=="")) recent.push({week:w,day:d,log});
    }
    recent.sort((a,b)=>b.day.date.localeCompare(a.day.date));
    $("homeRecent").innerHTML=recent.slice(0,3).length?recent.slice(0,3).map(item=>diaryMarkup(item.week,item.day,item.log)).join(""):'<div class="empty-state">Qui appariranno le sedute che segnerai come completate o a cui aggiungerai i km fatti.</div>';
  }
  function renderProgram() {
    $("weekIndex").classList.remove("hidden");
    $("weekDetail").classList.add("hidden");
    renderIndex();
  }
  function renderIndex() {
    $("weeksList").innerHTML=state.plan.weeks.map(week=>{
      const done=completedForWeek(week),km=actualKmForWeek(week);
      return '<button class="week-index-card" data-open-week="'+escapeHtml(week.code)+'"><span class="week-index-code">'+escapeHtml(week.code)+'</span><span class="week-index-main"><span class="week-index-period">'+escapeHtml(week.period)+'</span><span class="week-index-focus">'+escapeHtml(week.focus)+'</span><span class="week-index-progress">'+done+'/7 sedute · '+fmtKm(km)+' km fatti</span></span><span class="week-index-arrow">›</span></button>';
    }).join("");
  }
  function openWeek(code) {
    const week=state.plan.weeks.find(w=>w.code===code);if(!week)return;
    state.selectedWeek=code;
    $("weekIndex").classList.add("hidden");
    $("weekDetail").classList.remove("hidden");
    $("weekCode").textContent=week.code;
    $("weekPeriod").textContent=week.period;
    $("weekFocus").textContent=week.focus;
    const log=getLog(code);
    $("weekFatigue").value=log.fatigue??"";
    $("weekNotes").value=log.notes??"";
    renderWeekDays(week);
    renderWeekTotals(week);
    $("weekSaveStatus").textContent="I dati si salvano automaticamente su questo dispositivo.";
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function renderWeekDays(week) {
    $("daysList").innerHTML=week.sessions.map(day=>{
      const log=getDayLog(week,day);
      const target=day.plannedKm!==null?'<p class="planned-line">KM PREVISTI: <strong>'+escapeHtml(fmtPlanned(day.plannedKm))+'</strong></p>':'';
      const kmField=day.isRunning?'<div class="km-entry"><label for="km-'+escapeHtml(day.date)+'">Km fatti</label><input id="km-'+escapeHtml(day.date)+'" data-km-date="'+escapeHtml(day.date)+'" type="number" min="0" max="100" step="0.01" inputmode="decimal" placeholder="0,00" value="'+(log.actualKm===null||log.actualKm===""?"":escapeHtml(log.actualKm))+'"></div>':'';
      return '<article class="day-card '+(log.completed?"completed":"")+'"><div class="day-top"><span class="day-date">'+escapeHtml(day.day)+' · '+escapeHtml(day.dateLabel)+'</span><span class="day-state '+(log.completed?"":"pending")+'">'+(log.completed?"COMPLETATA":"DA COMPLETARE")+'</span></div><h3>'+escapeHtml(day.title)+'</h3>'+target+(day.instructions?'<p class="day-instructions">'+escapeHtml(day.instructions)+'</p>':'')+kmField+'<label class="complete-toggle"><input type="checkbox" data-complete-date="'+escapeHtml(day.date)+'" '+(log.completed?"checked":"")+'> Segna seduta come completata</label></article>';
    }).join("");
  }
  function renderWeekTotals(week) {
    const actual=actualKmForWeek(week);
    $("weekPlanned").textContent=fmtKm(plannedKmForWeek(week));
    $("weekActual").textContent=fmtKm(actual);
    $("weekCompletion").textContent=completedForWeek(week)+"/7";
    $("recapKm").textContent=fmtKm(actual)+" km";
  }
  function diaryMarkup(week,day,log) {
    const km=log.actualKm!==null&&log.actualKm!==""?fmtKm(log.actualKm)+" km":"Km non inseriti";
    return '<article class="diary-item"><div class="diary-item-top"><span class="diary-item-date">'+escapeHtml(day.dateLabel)+' · '+escapeHtml(week.code)+'</span><span class="status">'+(log.completed?"COMPLETATA":"REGISTRATA")+'</span></div><h3>'+escapeHtml(day.title)+'</h3><p class="diary-item-meta">'+escapeHtml(km)+'</p></article>';
  }
  function renderDiary() {
    const records=[];
    for(const week of state.plan.weeks) for(const day of week.sessions) {
      const log=getDayLog(week,day);
      if(log.completed || (log.actualKm!==null && log.actualKm!=="")) records.push({week,day,log});
    }
    records.sort((a,b)=>b.day.date.localeCompare(a.day.date));
    const total=state.plan.weeks.reduce((sum,w)=>sum+actualKmForWeek(w),0);
    $("diaryTotalKm").textContent=fmtKm(total);
    $("diaryCount").textContent=records.length;
    $("diaryList").innerHTML=records.length?records.map(item=>diaryMarkup(item.week,item.day,item.log)).join(""):'<div class="empty-state">Non hai ancora registrazioni. Apri una settimana e inserisci i km fatti sotto la seduta.</div>';
  }
  function renderProgress() {
    const total=state.plan.weeks.reduce((sum,w)=>sum+actualKmForWeek(w),0);
    const done=state.plan.weeks.reduce((sum,w)=>sum+completedForWeek(w),0);
    $("progressKm").textContent=fmtKm(total);
    $("progressDone").textContent=done;
    $("progressWeeks").innerHTML=state.plan.weeks.map(week=>{
      const actual=actualKmForWeek(week),planned=plannedKmForWeek(week);
      const pct=planned>0?Math.max(0,Math.min(100,actual/planned*100)):0;
      return '<article class="progress-week"><div class="progress-week-top"><strong>'+escapeHtml(week.code)+' · '+escapeHtml(week.period)+'</strong><span>'+fmtKm(actual)+' / '+fmtKm(planned)+' km</span></div><div class="bar-track"><div class="bar-fill" style="width:'+pct.toFixed(1)+'%"></div></div></article>';
    }).join("");
  }
  async function saveDayField(date,field,value) {
    const week=weekForDate(date);if(!week)return;
    await saveWeekLog(week,log=>{
      log.days=log.days||{};
      const current=log.days[date]||{};
      current[field]=value;
      log.days[date]=current;
    });
    renderWeekTotals(week);
    if(field==="completed") {
      const day=week.sessions.find(d=>d.date===date);
      const card=document.querySelector('[data-complete-date="'+date+'"]')?.closest(".day-card");
      if(card) {
        card.classList.toggle("completed",!!value);
        const status=card.querySelector(".day-state");
        status.textContent=value?"COMPLETATA":"DA COMPLETARE";
        status.classList.toggle("pending",!value);
      }
    }
  }
  async function saveWeekMeta() {
    const week=state.plan.weeks.find(w=>w.code===state.selectedWeek);if(!week)return;
    const fatigue=$("weekFatigue").value;
    const notes=$("weekNotes").value;
    await saveWeekLog(week,log=>{log.fatigue=fatigue;log.notes=notes;});
  }
  function validateLogs(items) {
    if(!Array.isArray(items)) throw new Error("Archivio non valido");
    const codes=new Set(state.plan.weeks.map(w=>w.code));
    const seen=new Set();
    for(const log of items) {
      if(!log||!codes.has(log.code)||seen.has(log.code)||typeof log.days!=="object"||log.days===null) throw new Error("Settimana non riconosciuta o duplicata");
      seen.add(log.code);
      const week=state.plan.weeks.find(w=>w.code===log.code),dates=new Set(week.sessions.map(d=>d.date));
      for(const [date,value] of Object.entries(log.days)) {
        if(!dates.has(date)||!value||typeof value!=="object") throw new Error("Giorno non valido");
        if(value.actualKm!==null&&value.actualKm!==undefined&&value.actualKm!==""&&(!Number.isFinite(Number(value.actualKm))||Number(value.actualKm)<0||Number(value.actualKm)>100)) throw new Error("Km non validi");
        if(value.completed!==undefined&&typeof value.completed!=="boolean") throw new Error("Stato seduta non valido");
      }
      if(log.fatigue!==""&&log.fatigue!==null&&log.fatigue!==undefined&&(!Number.isInteger(Number(log.fatigue))||Number(log.fatigue)<1||Number(log.fatigue)>10)) throw new Error("Fatica media non valida");
      if(log.notes!==undefined&&typeof log.notes!=="string") throw new Error("Note non valide");
    }
  }
  async function exportBackup() {
    const logs=await RiminiLogDB.all();
    const payload={format:"coach-corsa-rimini-weekly-log",version:1,source:state.plan.source,exportedAt:new Date().toISOString(),weeks:logs};
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="rimini-marathon-2027-consuntivo-"+dateKey(new Date())+".json";a.click();URL.revokeObjectURL(url);
    toast("Backup esportato.");
  }
  async function importBackup(file) {
    try {
      const raw=JSON.parse(await file.text());
      if(raw.format!=="coach-corsa-rimini-weekly-log"||raw.version!==1) throw new Error("Backup non compatibile");
      validateLogs(raw.weeks);
      if(!confirm("Il ripristino sostituirà tutte le registrazioni presenti in questa app. Continuare?"))return;
      await RiminiLogDB.replaceAll(raw.weeks);
      await loadLogs();
      toast("Backup ripristinato.");
    } catch(error) { toast("Backup non valido: "+error.message); }
    $("importFile").value="";
  }
  async function loadLogs() {
    const logs=await RiminiLogDB.all();
    state.logs=new Map(logs.map(log=>[log.code,log]));
    const w8=state.plan.weeks.find(w=>w.code==="W8"),tuesday=w8&&w8.sessions.find(d=>d.day==="Mar");
    if(w8&&tuesday&&!state.logs.has("W8")) {
      const initial={code:"W8",days:{[tuesday.date]:{actualKm:9.02,completed:true}},fatigue:"",notes:""};
      await RiminiLogDB.put(initial);state.logs.set("W8",initial);
    }
  }
  function bind() {
    document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>navigate(b.dataset.tab)));
    document.addEventListener("click",e=>{
      const go=e.target.closest("[data-go]");if(go)navigate(go.dataset.go);
      const weekButton=e.target.closest("[data-open-week]");if(weekButton)openWeek(weekButton.dataset.openWeek);
    });
    $("backToWeeks").addEventListener("click",()=>{state.selectedWeek=null;renderProgram();window.scrollTo({top:0,behavior:"smooth"});});
    $("openCurrentWeek").addEventListener("click",()=>{const week=findCurrentWeek();navigate("program");openWeek(week.code);});
    $("daysList").addEventListener("change",async e=>{
      const km=e.target.closest("[data-km-date]");
      const checkbox=e.target.closest("[data-complete-date]");
      if(km) {
        const value=km.value.trim()===""?null:Number(km.value);
        if(value!==null&&(!Number.isFinite(value)||value<0||value>100)){toast("Inserisci un valore tra 0 e 100 km.");km.value="";return;}
        await saveDayField(km.dataset.kmDate,"actualKm",value);
      } else if(checkbox) await saveDayField(checkbox.dataset.completeDate,"completed",checkbox.checked);
    });
    $("weekFatigue").addEventListener("change",saveWeekMeta);
    $("weekNotes").addEventListener("change",saveWeekMeta);
    $("exportData").addEventListener("click",exportBackup);
    $("importData").addEventListener("click",()=>$("importFile").click());
    $("importFile").addEventListener("change",e=>{const file=e.target.files&&e.target.files[0];if(file)importBackup(file);});
    $("themeToggle").addEventListener("click",()=>{
      document.body.classList.toggle("light");
      localStorage.setItem("coach-corsa-rimini-theme",document.body.classList.contains("light")?"light":"dark");
    });
  }
  async function start() {
    try {
      if(localStorage.getItem("coach-corsa-rimini-theme")==="light")document.body.classList.add("light");
      bind();
      state.plan=await window.RIMINI_PLAN_READY;
      await RiminiLogDB.open();
      await loadLogs();
      renderHome();renderIndex();renderDiary();renderProgress();
    } catch(error) {
      console.error(error);
      $("screen-home").innerHTML='<div class="empty-state">Non riesco a caricare il programma. Aggiorna la pagina; se il problema continua, comunicamelo.</div>';
      toast("Errore nel caricamento del piano.");
    }
  }
  document.addEventListener("DOMContentLoaded",start);
})();