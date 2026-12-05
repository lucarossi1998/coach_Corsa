const DB="rimini-marathon-2027",DB_VERSION=2,STORE="activities",LIBRARY_STORE="library";let db;let activityCache=[];const $=id=>document.getElementById(id);let libraryKind="all";
function openDB(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,DB_VERSION);r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains(STORE)){const s=d.createObjectStore(STORE,{keyPath:"id"});s.createIndex("date","date")}if(!d.objectStoreNames.contains(LIBRARY_STORE)){const l=d.createObjectStore(LIBRARY_STORE,{keyPath:"id"});l.createIndex("kind","kind")}};r.onsuccess=()=>{db=r.result;ok(db)};r.onerror=()=>no(r.error)})}
function readAll(store){return new Promise((ok,no)=>{const r=db.transaction(store).objectStore(store).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
function writeItem(store,x){return new Promise((ok,no)=>{const r=db.transaction(store,"readwrite").objectStore(store).put(x);r.onsuccess=()=>ok();r.onerror=()=>no(r.error)})}
function all(){return readAll(STORE).then(a=>a.sort((x,y)=>y.date.localeCompare(x.date)))}
function allLibrary(){return readAll(LIBRARY_STORE).then(a=>a.sort((x,y)=>x.title.localeCompare(y.title,"it")))}
async function seedLibrary(){const current=await allLibrary(),ids=new Set(current.map(x=>x.id));const starter=[...(window.STARTER_LIBRARY||[]),...((window.TRAINING_DATABASE&&window.TRAINING_DATABASE.items)||[])];for(const item of starter){if(!ids.has(item.id)){await writeItem(LIBRARY_STORE,{...item,builtin:true,createdAt:new Date().toISOString()});ids.add(item.id)}}}
function nav(id){document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id===id));document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("selected",x.dataset.go===id));window.scrollTo(0,0);if(id==="libreria")renderLibrary();if(id==="home")renderHome();if(id==="programma"){const saved=JSON.parse(localStorage.getItem("coach-race-plan")||"null");if(saved){ensureWeekSchedules(saved);renderRacePlan(saved);}}}
document.querySelectorAll("[data-go]").forEach(b=>b.addEventListener("click",()=>nav(b.dataset.go)));
function renderHome(){
const settings=JSON.parse(localStorage.getItem("coach-race-settings")||"null");
const plan=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
const profile=(window.TRAINING_DATABASE?.races||[]).find(x=>x.id===settings?.raceType);
const raceName=settings?(settings.raceType==="custom"?(settings.customDistance||"Gara personalizzata"):(profile?.label||"Gara selezionata")):"";
const title=$("homeRaceTitle"),subtitle=$("homeRaceSubtitle"),eyebrow=$("homeHeroEyebrow"),countdown=$("homeCountdown");
if(settings&&settings.date){
  if(title)title.textContent=raceName;
  if(subtitle){const dt=new Date(settings.date+"T00:00:00");subtitle.textContent="Obiettivo · "+dt.toLocaleDateString("it-IT",{day:"numeric",month:"long",year:"numeric"})+(settings.goalTime?" · Target "+settings.goalTime:"");}
  if(eyebrow)eyebrow.textContent="IL TUO PROSSIMO OBIETTIVO";
  if(countdown)countdown.hidden=false;
  const daysLeft=Math.ceil((new Date(settings.date+"T00:00:00")-new Date())/86400000);
  if($("days"))$("days").textContent=String(Math.max(0,daysLeft));
}else{
  if(title)title.textContent="Ogni gara.\nUn nuovo percorso.";
  if(subtitle)subtitle.textContent="Dalla prima corsa al prossimo grande obiettivo.";
  if(eyebrow)eyebrow.textContent="RUNNING PROFILE";
  if(countdown)countdown.hidden=true;
  if($("days"))$("days").textContent="—";
}
let currentWeek=0,currentRow=null;
if(plan&&plan.createdAt&&Array.isArray(plan.rows)){
  currentWeek=currentWeekNumber(plan);
  
  currentRow=plan.rows.find(row=>row.week===currentWeek)||plan.rows[plan.rows.length-1];
}
if($("week"))$("week").textContent=currentWeek?"W"+currentWeek+"/"+(plan.shownWeeks||plan.rows.length):"—";
const panelTitle=$("homePanelTitle"),panelCopy=$("homePanelCopy"),action=$("homePrimaryAction");
if(plan&&currentRow){
  if(panelTitle)panelTitle.textContent="La preparazione è in corso";
  if(panelCopy)panelCopy.textContent="Settimana "+currentWeek+" · "+currentRow.phase+". "+currentRow.focus;
  if(action)action.textContent="Apri il programma →";
}else{
  if(panelTitle)panelTitle.textContent=settings?"Obiettivo impostato":"Da dove vuoi iniziare?";
  if(panelCopy)panelCopy.textContent=settings?"La gara è selezionata. Completa i dati di partenza e genera la tua tabella di preparazione.":"Imposta una gara per costruire la tua preparazione, oppure registra la tua prima attività.";
  if(action)action.textContent=settings?"Completa il programma →":"＋ Imposta una gara";
}
}
function days(){renderHome()}
async function refresh(){
const activities=await all();
activityCache=activities;
$("sessions").textContent=activities.length;
$("totalActivities").textContent=activities.length;
const totalKm=activities.reduce((sum,item)=>sum+(Number(item.distance)||0),0);
$("totalKm").textContent=totalKm.toFixed(1);
const monday=new Date();monday.setDate(monday.getDate()-(monday.getDay()+6)%7);monday.setHours(0,0,0,0);
const weeklyKm=activities.filter(item=>new Date(item.date+"T12:00:00")>=monday).reduce((sum,item)=>sum+(Number(item.distance)||0),0);
$("kms").textContent=weeklyKm.toFixed(1);
$("lastRun").textContent=activities[0]?.date||"—";
$("workouts").innerHTML=activities.map(item=>{
  const metrics=[item.distance?Number(item.distance).toFixed(2)+" km":"",item.duration||"",item.hr?"FC "+item.hr+" bpm":"",item.rpe!=null?"RPE "+item.rpe+"/10":"",item.fatigue!=null?"Fatica "+item.fatigue+"/10":""].filter(Boolean).join(" · ");
  const recovery=item.recovery?("Recupero: "+(item.recovery==="good"?"buono":item.recovery==="normal"?"nella norma":"scarso")):"";
  const pain=item.pain?("Fastidio/dolore segnalato"+(item.painNotes?": "+esc(item.painNotes):"")):"";
  const linked=item.linkedSessionTitle?"Seduta associata: "+esc(item.linkedSessionTitle):"";
  return '<div class="entry"><strong>'+esc(item.type)+' · '+esc(item.date)+'</strong><p>'+esc(metrics)+'</p>'+(recovery?'<p>'+esc(recovery)+'</p>':'')+(pain?'<p>'+pain+'</p>':'')+(linked?'<p>'+linked+'</p>':'')+(item.notes?'<p>'+esc(item.notes)+'</p>':'')+'</div>';
}).join("")||'<p class="muted">Nessun allenamento registrato.</p>';
$("history").innerHTML=activities.slice(0,6).map(item=>'<div class="entry"><strong>'+esc(item.date)+' · '+esc(item.type)+'</strong><p>'+(item.distance||0)+' km</p></div>').join("")||'<p class="muted">Registra le prime attività per vedere i progressi.</p>';
const recent=$("homeRecent");
if(recent)recent.innerHTML=activities.slice(0,3).map(item=>'<div class="home-recent-item"><span class="recent-date">'+esc(new Date(item.date+"T12:00:00").toLocaleDateString("it-IT",{day:"2-digit",month:"short"}))+'</span><div><strong>'+esc(item.type)+'</strong><small>'+(item.distance?Number(item.distance).toFixed(2)+' km':'Attività registrata')+(item.duration?' · '+esc(item.duration):'')+'</small></div></div>').join("")||'<p class="muted">Le attività che registri compariranno qui.</p>';
renderHome();
}
function esc(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
$("date").value=new Date().toISOString().slice(0,10);
$("workoutForm").addEventListener("submit",async e=>{
  e.preventDefault();
  const activity={
    id:crypto.randomUUID(),type:$("type").value,date:$("date").value,
    distance:$("distance").value,duration:$("duration").value,hr:$("hr").value,
    rpe:$("rpe").value?Number($("rpe").value):null,
    fatigue:$("fatigue").value?Number($("fatigue").value):null,
    recovery:$("recovery").value||"",
    pain:$("pain").value==="yes",painNotes:$("painNotes").value.trim(),
    notes:$("notes").value,source:"manual"
  };
  await writeItem(STORE,activity);
  let coachResult=null;
  try{
    coachResult=applyCoachEngine(activity);
    if(activity.linkedSessionId)await writeItem(STORE,activity);
  }catch(error){
    console.error("Coach adattivo:",error);
    coachResult={message:"Attività salvata. Il motore non è riuscito ad aggiornare il programma: nessun dato registrato è stato perso.",level:"warning"};
  }
  e.target.reset();
  $("date").value=dateKey(new Date());
  $("pain").value="no";
  await refresh();
  const feedback=$("coachFeedback");
  if(feedback){
    feedback.textContent=coachResult?.message||"Attività salvata nel Diario.";
    feedback.className="coach-feedback"+(coachResult?.level==="warning"?" warning":coachResult?.level==="review"?" review":"");
    feedback.hidden=false;
  }
  nav("diario");
});
$("savePlan").onclick=()=>{localStorage.setItem("rm-plan",$("planText").value);$("planStatus").textContent="Programma salvato su questo dispositivo."};
$("planText").value=localStorage.getItem("rm-plan")||"";
$("themeBtn").onclick=()=>{document.body.classList.toggle("dark");localStorage.setItem("rm-dark",document.body.classList.contains("dark")?"1":"0")};
if(localStorage.getItem("rm-dark")==="1")document.body.classList.add("dark");
function googleSearchUrl(item){const q=encodeURIComponent(item.title+" "+item.category+" running training scientific research");return "https://www.google.com/search?q="+q}
function addToPlan(item){const block="\n\n["+ (item.kind==="method"?"METODOLOGIA":"ALLENAMENTO")+"] "+item.title+"\n"+(item.summary||"")+"\n"+(item.structure||"")+(item.adaptation?"\nNote: "+item.adaptation:"");$("planText").value=($("planText").value||"")+block;localStorage.setItem("rm-plan",$("planText").value);$("planStatus").textContent="Elemento aggiunto alle note del programma. Ricordati di adattarlo e approvarlo.";nav("programma")}
function renderCard(item){
const source=item.sourceUrl?'<div class="source-line">Riferimento: '+esc(item.sourceTitle||"Fonte esterna")+' · <a href="'+esc(item.sourceUrl)+'" target="_blank" rel="noopener">Apri fonte</a></div>':(item.sourceTitle?'<div class="source-line">Fonte: '+esc(item.sourceTitle)+'</div>':'<div class="source-line">Elemento personale · nessuna fonte indicata</div>');
const history=[...(item.relatedSources||[]).map(x=>({...x,historyLabel:"Fonte aggiuntiva"})),...(item.previousSources||[]).map(x=>({...x,historyLabel:"Riferimento precedente"}))];
const sourceHistory=history.length?'<div class="source-history"><strong>Cronologia fonti</strong>'+history.map(x=>'<p><span>'+esc(x.historyLabel)+'</span>: '+esc(x.title||"Fonte senza titolo")+(x.year?' · '+esc(x.year):'')+(x.url?' · <a href="'+esc(x.url)+'" target="_blank" rel="noopener">Apri</a>':'')+'</p>').join("")+'</div>':'';
const sourceRefs=(item.sourceIds||[]).map(id=>(window.TRAINING_DATABASE?.sources||[]).find(s=>s.id===id)).filter(Boolean);const evidenceRefs=sourceRefs.length?'<div class="source-history"><strong>Riferimenti della banca dati</strong>'+sourceRefs.map(s=>'<p><span>'+esc(s.authors||"Autori non indicati")+(s.year?" · "+esc(s.year):"")+': </span>'+esc(s.title)+' · <a href="'+esc(s.url)+'" target="_blank" rel="noopener">Apri fonte</a></p>').join("")+'</div>':"";
const updateNote=item.referenceUpdateNote?'<p class="reference-update-note">'+esc(item.referenceUpdateNote)+'</p>':'';
const summaryEditor=item.kind==="research"?'<details class="scientific-summary-editor"><summary>Riassunto scientifico in italiano</summary>'+(item.scientificSummary?'<div class="scientific-summary-text">'+esc(item.scientificSummary).replace(/\n/g,"<br>")+'</div>':'<p class="muted">Nessun riassunto salvato. Prepara la richiesta dalla ricerca, chiedi a ChatGPT il riassunto e incolla qui il risultato.</p>')+'<label>Incolla o aggiorna il riassunto<textarea data-summary-input="'+esc(item.id)+'" placeholder="Incolla qui il riassunto scientifico generato in ChatGPT…">'+esc(item.scientificSummary||"")+'</textarea></label><button type="button" class="save-scientific-summary" data-save-summary="'+esc(item.id)+'">Salva riassunto</button></details>':'';
return '<article class="library-card"><div class="library-card-top"><span class="kind-label">'+(item.kind==="method"?"METODOLOGIA / PROGRAMMA":item.kind==="research"?"STUDIO / PUBBLICAZIONE":"ALLENAMENTO SINGOLO")+'</span><span class="level-label">'+esc(item.level||"Da personalizzare")+'</span></div><h3>'+esc(item.title)+'</h3><div class="source-line">'+esc(item.category||"Senza categoria")+(item.sourceYear?' · '+esc(item.sourceYear):'')+'</div><p>'+esc(item.summary||"")+'</p>'+summaryEditor+'<details><summary>Struttura e adattamento</summary><p><strong>Struttura / contenuto</strong><br>'+esc(item.structure||"Non specificato.")+'</p><p><strong>Note di adattamento</strong><br>'+esc(item.adaptation||"Da definire in base all'atleta.")+'</p>'+source+evidenceRefs+updateNote+sourceHistory+'</details><div class="card-actions">'+(item.kind==="research"?'':'<button data-insert-library="'+esc(item.id)+'">＋ Nel programma</button>')+'<a class="search-link" href="'+googleSearchUrl(item)+'" target="_blank" rel="noopener">Cerca online ↗</a></div></article>'
}

function renderTrainingDatabase(){
  const db=window.TRAINING_DATABASE;
  if(!db)return;
  const count=$("trainingSourceCount");
  if(count)count.textContent=db.items.length+" schede tecniche · "+db.races.length+" profili gara · "+db.sources.length+" riferimenti bibliografici";
  const profiles=$("trainingRaceProfiles");
  if(profiles)profiles.innerHTML=db.races.map(r=>'<article class="race-profile"><strong>'+esc(r.label)+'</strong><p>'+esc(r.focus)+'</p><small>'+esc(r.family)+'</small></article>').join("");
  const sources=$("trainingSources");
  if(sources)sources.innerHTML=db.sources.map(s=>'<article class="source-record"><strong>'+esc(s.authors||"Autori non indicati")+(s.year?" · "+esc(s.year):"")+'</strong><p>'+esc(s.title)+'</p><small>'+esc(s.type)+' · '+esc(s.supports)+'</small><p><strong>Qualità/trasferibilità:</strong> '+esc(s.evidenceLevel||"Non classificata")+'</p><p class="muted">Limite: '+esc(s.limit)+'</p><a href="'+esc(s.url)+'" target="_blank" rel="noopener">Consulta la fonte ↗</a></article>').join("");
}
function phaseForWeek(index,total,profile){
  const taper=Math.min(profile.taper||1,total>8?Math.max(1,Math.min(3,profile.taper||1)):1);
  const prep=total-taper;
  if(index>prep)return "Taper / scarico pre-gara";
  if(prep<5)return "Specificità e mantenimento";
  let base=Math.max(1,Math.round(prep*(profile.family==="pista"||profile.family==="mezzofondo"?0.25:0.30)));
  let build=Math.max(1,Math.round(prep*0.34));
  if(base+build>=prep)build=Math.max(1,prep-base-1);
  if(index<=base)return "Preparazione generale";
  if(index<=base+build)return "Sviluppo";
  return "Preparazione specifica";
}
function volumeFactor(index,total,phase,level){
  if(phase.indexOf("Taper")===0){
    const left=total-index+1;
    if(left===1)return 0.60;
    if(left===2)return 0.80;
    if(left===3)return 0.90;
    return 1;
  }
  const step={beginner:0.012,recreational:0.02,intermediate:0.025,advanced:0.03}[level]||0.02;
  const cap={beginner:1.05,recreational:1.09,intermediate:1.13,advanced:1.16}[level]||1.09;
  let factor=Math.min(cap,1+Math.floor((index-1)/4)*step);
  if(index%4===0)factor*=0.93;
  return factor;
}
function weeklyFocus(phase,profile){
  if(phase==="Preparazione generale")return "Costruire continuità, corsa facile, tecnica e forza generale. Una sola seduta qualitativa leggera se già tollerata.";
  if(phase==="Sviluppo")return "Sviluppare le qualità prioritarie della gara, mantenendo la maggior parte del lavoro facile e giorni di recupero.";
  if(phase==="Preparazione specifica")return "Aumentare gradualmente la specificità del ritmo, della durata o del terreno gara, senza sommare tutte le sedute impegnative.";
  if(phase.indexOf("Taper")===0)return "Ridurre il volume, conservare brevi richiami di intensità e arrivare freschi. Evitare sedute nuove o prove massimali.";
  return "Consolidare la condizione e la specificità disponibile; non tentare di recuperare in poche settimane tutta la preparazione mancante.";
}

const WEEKDAY_NAMES=["Lunedì","Martedì","Mercoledì","Giovedì","Venerdì","Sabato","Domenica"];
function dateKey(date){const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,"0"),d=String(date.getDate()).padStart(2,"0");return y+"-"+m+"-"+d}
function mondayDate(date){const x=new Date(date);x.setHours(12,0,0,0);x.setDate(x.getDate()-((x.getDay()+6)%7));return x}
function nextPlanMonday(date){const current=mondayDate(date);return date.getDay()===1?current:addCalendarDays(current,7)}
function addCalendarDays(date,days){const x=new Date(date);x.setDate(x.getDate()+days);return x}
function displayDate(dateString){return new Date(dateString+"T12:00:00").toLocaleDateString("it-IT",{day:"2-digit",month:"short"})}
function currentWeekNumber(plan){
  const start=new Date((plan.startDate||dateKey(mondayDate(new Date())))+"T12:00:00");
  const now=mondayDate(new Date());
  return Math.max(1,Math.min(plan.shownWeeks||plan.rows.length,Math.floor((now-start)/604800000)+1));
}
function easyRunPrescription(plan){
  const level=plan.level==="beginner"?"RPE 2–3/10": "RPE 3–4/10";
  return "OBIETTIVO: costruire resistenza aerobica senza accumulare fatica.\n"+
    "• 5–10 min iniziali molto tranquilli, poi corsa continua facile.\n"+
    "• INTENSITÀ: Z2 se le zone personali sono impostate; in alternativa "+level+" e ritmo conversazionale (devi riuscire a parlare per frasi intere).\n"+
    "• FC: resta nel limite alto della tua Z2 personale, se conosci una FCmax/soglia affidabile; non usare bpm standard uguali per tutti. Se la FC sale per caldo o stanchezza, rallenta o alterna corsa e cammino.\n"+
    "• RITMO: non inseguire un passo fisso. Deve essere conseguenza dell'intensità corretta, non il contrario.\n"+
    "• CHIUSURA: 3–5 min molto facili. Niente finale veloce.";
}
function recoveryRunPrescription(){
  return "OBIETTIVO: recuperare mantenendo scioltezza.\n"+
    "• 20–40 min molto facili, oppure durata più breve se il carico recente lo richiede.\n"+
    "• INTENSITÀ: Z1–Z2 bassa se le zone personali sono impostate; altrimenti RPE 2–3/10, respirazione facile e conversazione senza affanno.\n"+
    "• Se le gambe sono pesanti, il battito è insolitamente alto o compare dolore: sostituisci con riposo o cammino. Non recuperare chilometri persi.";
}
function qualityPrescription(plan,row,profile){
  const phase=row.phase||"Preparazione generale";
  const family=profile?.family||"fondo";
  const beginner=plan.level==="beginner";
  const warm="• RISCALDAMENTO: 12–15 min facili + mobilità dinamica e 3–4 allunghi progressivi da 15–20 s (solo se già tollerati).";
  const cool="• DEFATICAMENTO: 10 min facili. Interrompi o riduci se la tecnica si deteriora o compare dolore.";
  let main="";
  if(phase.toLowerCase().includes("taper")){
    main="• LAVORO: 3–4 × 2 min a intensità brillante ma controllata, con 2 min facili; riduci a 2–3 ripetizioni se sei affaticato. Devi finire fresco, non stanco.";
  }else if(phase==="Preparazione generale"){
    main=beginner?"• LAVORO: 6 × 1 min a ritmo moderato (RPE 5/10), recupero 2 min di corsa/cammino facile. Se non hai continuità, fai solo corsa facile.":"• LAVORO: 6 × 2 min a ritmo aerobico sostenuto ma controllato (RPE 5–6/10), recupero 2 min facili. Non è una prova massimale.";
  }else if(["pista","mezzofondo"].includes(family)){
    main="• LAVORO: 6 × 2 min a intensità alta ma ripetibile (RPE 7–8/10), recupero 2–3 min facili. Per 60–400 m la seduta va adattata da un tecnico: questo schema non sostituisce un lavoro sprint specifico.";
  }else if(family==="fondo breve"||family==="fondo"){
    main=phase==="Sviluppo"?"• LAVORO: 5 × 3 min a intensità VO₂ controllata (RPE 7–8/10), recupero 2 min di corsa facile.":"• LAVORO: 3 × 8 min a soglia controllata (RPE 6–7/10), recupero 3 min facili. Devi riuscire a mantenere regolari tutte le prove.";
  }else if(family==="fondo lungo"){
    main=phase==="Sviluppo"?"• LAVORO: 3 × 8 min a soglia aerobica controllata (RPE 6–7/10), recupero 3 min facili.":"• LAVORO: 2 × 12 min a intensità sostenuta ma gestibile (RPE 6/10), recupero 4 min facili.";
  }else if(family.includes("trail")||family==="ultra"){
    main="• LAVORO: 5 × 4 min in salita a sforzo controllato (RPE 6–7/10), recupero tornando al passo/corsa facile. Se non hai salite, usa terreno ondulato. In discesa non forzare.";
  }else{
    main="• LAVORO: 3 × 6 min a intensità controllata (RPE 6/10), recupero 3 min facili. Adatta il numero di blocchi alla distanza e alla risposta individuale.";
  }
  if(beginner)main="• LAVORO: 6 × 1 min moderato (RPE 5/10), recupero 2 min facili. Se questa intensità è nuova o non hai continuità, sostituisci con corsa facile.";
  return "OBIETTIVO: "+(profile?.focus||"sviluppare la qualità prioritaria della gara")+".\n"+warm+"\n"+main+"\n"+cool+"\n"+
    "• CONTROLLO: usa RPE e respirazione. Ritmo e FC sono riferimenti secondari: senza soglia/zone personali affidabili non assegnare bpm o min/km standard.";
}
function longRunPrescription(plan,row,profile){
  const taper=(row.phase||"").toLowerCase().includes("taper");
  const isShort=["sprint","400","800","1500","3000-5000","10k"].includes(plan.raceType);
  if(isShort)return "OBIETTIVO: mantenere la base aerobica senza sottrarre freschezza al lavoro specifico.\n• 35–60 min di corsa facile, modulati sul volume già tollerato.\n• INTENSITÀ: Z2 personale oppure RPE 3–4/10 e conversazione agevole.\n• Niente progressione finale obbligatoria. Chiudi con 5 min facili.";
  if(taper)return "OBIETTIVO: arrivare alla gara recuperato.\n• Riduci la durata rispetto al lungo abituale; corsa facile e regolare, senza blocchi impegnativi.\n• INTENSITÀ: Z1–Z2 personale o RPE 2–3/10.\n• Non cercare di recuperare volume. Se la gara è questa settimana, questa seduta va sostituita dalla gara/attivazione prevista.";
  const duration=plan.raceType==="marathon"?"75–120 min, solo se compatibili con il lungo attuale e il volume settimanale":plan.raceType==="half"?"60–100 min":(plan.raceType==="trail-ultra"||plan.raceType==="ultra-road")?"90–150 min per tempo sulle gambe, con dislivello/terreno specifico se pertinente":"45–80 min";
  return "OBIETTIVO: sviluppare resistenza e abitudine alla durata.\n• DURATA INDICATIVA: "+duration+". Non aumentare automaticamente: scegli una durata già vicina a quella che recuperi bene.\n• INTENSITÀ: prevalentemente Z2 personale oppure RPE 3–4/10, conversazione possibile. In salita/caldo regola lo sforzo, non il passo.\n• STRUTTURA: primi 10 min molto facili, parte centrale regolare, ultimi 5–10 min facili. Nessun finale forte obbligatorio.\n• Dopo il lungo valuta recupero, sonno e fastidi prima di aumentare la settimana successiva.";
}
function specificPrescription(plan,row,profile){
  const phase=row.phase||"";
  if((phase.toLowerCase().includes("taper")))return "• 25–40 min facili con 4 × 20 s di allunghi sciolti, recupero completo.\n• Gli allunghi sono facoltativi: niente affanno e nessuna fatica residua.";
  if(plan.raceType==="marathon")return "• 15 min facili di riscaldamento.\n• 2 × 10 min a sforzo maratona controllato (RPE 5–6/10), 5 min facili tra i blocchi.\n• 10 min di defaticamento. Solo se hai già una base adeguata; altrimenti svolgi tutto in Z2/RPE 3–4.";
  if(plan.raceType==="half")return "• 15 min facili.\n• 3 × 6 min a ritmo sostenibile vicino allo sforzo mezza (RPE 6/10), recupero 3 min facili.\n• 10 min facili finali. Deve restare controllato e ripetibile.";
  if(["10k","3000-5000"].includes(plan.raceType))return "• 15 min facili + 3 allunghi.\n• 4 × 4 min a sforzo gara controllato (RPE 7/10), recupero 2 min facili.\n• 10 min di defaticamento. Se sei principiante, dimezza le ripetizioni o corri facile.";
  if(["trail-short","trail-ultra","ultra-road"].includes(plan.raceType))return "• 40–60 min su terreno simile alla gara, se disponibile.\n• Inserisci 4 × 4 min in salita o su fondo variabile a sforzo moderato (RPE 5–6/10), recuperando in facile.\n• Registra durata e dislivello; cura la tecnica in discesa senza forzare.";
  return qualityPrescription(plan,row,profile);
}
function strengthPrescription(profile){
  return "• 20–35 min, 1–2 serie per esercizio, tecnica pulita e senza arrivare a cedimento.\n• Esempi: squat a corpo libero, split squat, calf raise, ponte glutei, plank e push-up.\n• Mantieni 2–4 ripetizioni in riserva. Evita esercizi nuovi o DOMS importanti vicino al lungo/gara.\n• Se la forza non è già abituale, inizia con una sola seduta breve o salta: è opzionale.";
}
function sessionDescriptionFor(kind,plan,row,profile){
  if(kind==="easy"||kind==="aerobic")return easyRunPrescription(plan);
  if(kind==="recovery")return recoveryRunPrescription();
  if(kind==="quality")return qualityPrescription(plan,row,profile);
  if(kind==="long")return longRunPrescription(plan,row,profile);
  if(kind==="specific")return specificPrescription(plan,row,profile);
  if(kind==="strength")return strengthPrescription(profile);
  if(kind==="race")return "• RISVEGLIO/ATTIVAZIONE: 10–15 min facili + mobilità dinamica, se abituale.\n• GARA: parti controllato secondo il piano gara realistico; non inseguire un ritmo non verificato.\n• DOPO: defaticamento camminando e recupero, alimentazione e idratazione abituali.";
  if(kind==="mobility")return "• 15–25 min di mobilità leggera e cammino, senza dolore.\n• Mantieni tutto facile; se serve recupero, riposo completo.";
  return "Definisci contenuto, durata e intensità in base al tuo obiettivo e al carico che recuperi.";
}

function makeSession(id,kind,title,description,options={}){
  return {id,kind,title,description,completed:false,optional:!!options.optional,planned:options.planned!==false};
}
function buildWeekDays(row,plan,index){
  const start=addCalendarDays(new Date(plan.startDate+"T12:00:00"),index*7);
  const days=WEEKDAY_NAMES.map((name,dayIndex)=>({dayIndex,name,date:dateKey(addCalendarDays(start,dayIndex)),sessions:[]}));
  const runDays=Number(plan.runDays)||3;
  const slotMap={2:[1,5],3:[1,3,6],4:[0,2,4,6],5:[0,1,3,5,6],6:[0,1,2,4,5,6],7:[0,1,2,3,4,5,6]};
  const slots=slotMap[runDays]||slotMap[3];
  const profile=(window.TRAINING_DATABASE?.races||[]).find(x=>x.id===plan.raceType);
  const endurance=!["pista","mezzofondo"].includes(profile?.family);
  const phase=row.phase||"Preparazione";
  const isTaper=phase.toLowerCase().includes("taper");
  slots.forEach((dayIndex,slotIndex)=>{
    let kind="easy",title="Corsa facile / tecnica",description="Corsa a intensità comoda. Adatta durata e contenuto al tuo carico e alle sensazioni.";
    if(slotIndex===0){
      kind="quality";
      title=isTaper?"Richiamo leggero pre-gara":row.quality;
      description=isTaper?"Richiamo breve e controllato. Mantieni freschezza, senza cercare fatica.": "Seduta prioritaria della settimana. Inserisci riscaldamento, lavoro principale e defaticamento secondo il tuo livello.";
    }else if(slotIndex===slots.length-1){
      kind=endurance?"long":"aerobic";
      title=endurance?(isTaper?"Fondo facile ridotto":row.long):"Aerobico di supporto / tecnica";
      description=endurance?"Seduta di resistenza. La durata deve essere compatibile con il volume recente e con il recupero.": "Lavoro di supporto a intensità facile, con attenzione alla tecnica e al recupero.";
    }else if(slots.length>=4&&slotIndex===Math.floor((slots.length-1)/2)&&["Sviluppo","Preparazione specifica"].includes(phase)){
      kind="specific";
      title=row.specific||"Lavoro specifico controllato";
      description="Contenuto specifico da dosare in base alla fase, senza trasformare ogni uscita in una seduta intensa.";
    }
    const session=makeSession("w"+row.week+"-d"+dayIndex+"-s"+slotIndex,kind,title,sessionDescriptionFor(kind,plan,row,profile));
    days[dayIndex].sessions.push(session);
  });
  const strengthDay=[2,4,0,5,1,3,6].find(dayIndex=>!slots.includes(dayIndex));
  if(strengthDay!==undefined&&!isTaper){
    days[strengthDay].sessions.push(makeSession("w"+row.week+"-d"+strengthDay+"-strength","strength","Forza complementare (opzionale)",sessionDescriptionFor("strength",plan,row,profile),{optional:true,planned:false}));
  }
  const raceDate=plan.date;
  if(raceDate){
    const raceDay=days.find(day=>day.date===raceDate);
    if(raceDay){
      raceDay.sessions=[];
      raceDay.sessions.push(makeSession("w"+row.week+"-race","race","Gara obiettivo",sessionDescriptionFor("race",plan,row,profile)));
    }
  }
  return days;
}
function ensureWeekSchedules(plan){
  if(!plan||!Array.isArray(plan.rows))return plan;
  if(!plan.startDate)plan.startDate=dateKey(nextPlanMonday(new Date()));
  const legacyDescriptions=new Set([
    "Corsa a intensità comoda. Adatta durata e contenuto al tuo carico e alle sensazioni.",
    "Seduta prioritaria della settimana. Inserisci riscaldamento, lavoro principale e defaticamento secondo il tuo livello.",
    "Richiamo breve e controllato. Mantieni freschezza, senza cercare fatica.",
    "Seduta di resistenza. La durata deve essere compatibile con il volume recente e con il recupero.",
    "Lavoro di supporto a intensità facile, con attenzione alla tecnica e al recupero.",
    "Contenuto specifico da dosare in base alla fase, senza trasformare ogni uscita in una seduta intensa.",
    "Forza generale da adattare a esperienza, attrezzatura e recupero.",
    "Gestione del riscaldamento, strategia e recupero post-gara."
  ]);
  const profile=(window.TRAINING_DATABASE?.races||[]).find(x=>x.id===plan.raceType);
  plan.rows.forEach((row,index)=>{
    if(!row.days||row.days.length!==7)row.days=buildWeekDays(row,plan,index);
    if(!row.weekStart)row.weekStart=row.days[0]?.date||dateKey(addCalendarDays(new Date(plan.startDate+"T12:00:00"),index*7));
    if(typeof row.archived!=="boolean")row.archived=false;
    row.days.forEach(day=>{
      day.sessions.forEach(session=>{
        // Migra soltanto il testo standard esatto; note e istruzioni personalizzate restano intatte.
        if(legacyDescriptions.has(String(session.description||""))){
          session.description=sessionDescriptionFor(session.kind,plan,row,profile);
          session.instructionsVersion=2;
        }
      });
    });
  });
  if(!plan.selectedWeek)plan.selectedWeek=currentWeekNumber(plan);
  return plan;
}
function buildRacePlan(data){
  const db=window.TRAINING_DATABASE;
  const profile=db.races.find(x=>x.id===data.raceType)||db.races.find(x=>x.id==="custom");
  const today=new Date();today.setHours(0,0,0,0);
  const planStart=nextPlanMonday(today);
  const raceDate=new Date(data.date+"T00:00:00");
  if(!Number.isFinite(raceDate.getTime())||raceDate<=today)throw new Error("Inserisci una data futura.");
  const total=Math.ceil((raceDate-planStart)/604800000);
  if(total<2)throw new Error("Mancano meno di due settimane: serve un piano di mantenimento e gestione gara individuale.");
  const weeks=Math.min(total,36);
  const runDays=Number(data.runDays),level=data.level,weeklyKm=Number(data.weeklyKm);
  const warnings=[];
  if(total>36)warnings.push("La gara è tra più di 36 settimane: la tabella mostra il primo blocco di 36 settimane e andrà aggiornata periodicamente.");
  if(total<8)warnings.push("Tempo di preparazione breve: la tabella non può sostituire la base che manca. Evita aumenti rapidi e valuta realisticamente l'obiettivo.");
  if(runDays<=2&&["half","marathon","trail-ultra","ultra-road"].includes(data.raceType))warnings.push("Con 2 sole uscite settimanali la preparazione per questa distanza è molto limitata: la tabella è una bozza minima, non un modello ottimale.");
  if(level==="beginner"&&["marathon","trail-ultra","ultra-road"].includes(data.raceType))warnings.push("Principiante e gara di lunga/ultra distanza: prima di avviare un piano specifico serve verificare esperienza, salute, continuità e adeguatezza della gara.");
  if(data.surface==="trail"&&!["trail-short","trail-ultra"].includes(data.raceType))warnings.push("Hai selezionato terreno trail: sostituisci progressivamente parte delle sedute su strada con terreno, salita e discesa simili alla gara.");
  if(Number(data.longRun)>0&&["marathon","trail-ultra","ultra-road"].includes(data.raceType)&&Number(data.longRun)<14)warnings.push("Il lungo attuale è ancora contenuto rispetto alla gara scelta: non saltare la costruzione di base e non forzare la progressione dei lunghi.");
  const rows=[];
  for(let i=1;i<=weeks;i++){
    const phase=phaseForWeek(i,total,profile);
    const phaseKey=phase.indexOf("Taper")===0?"taper":phase==="Preparazione generale"?"base":phase==="Sviluppo"?"build":"specific";
    const quality=phaseKey==="base"?"Tecnica, allunghi o variazioni controllate":phaseKey==="build"?profile.key1:profile.key2;
    const specific=phaseKey==="base"?"Fondo facile e continuità":phaseKey==="build"?"Secondo stimolo solo se livello e recupero lo consentono":profile.key2;
    const isShort=["sprint","400","800","1500","3000-5000","10k"].includes(data.raceType);
    let pattern="";
    if(runDays===2)pattern="2 sedute: 1 lavoro prioritario adattato + 1 seduta aerobica/specifica. Recupero ampio tra le due.";
    else if(runDays===3)pattern="3 sedute: 1 lavoro prioritario + 1 corsa facile/tecnica + 1 seduta lunga o specifica.";
    else if(runDays===4)pattern="4 sedute: 1 lavoro prioritario + 2 facili/tecnica + 1 lungo o specifico. Secondo lavoro intenso solo per atleti preparati.";
    else if(runDays>=5)pattern=runDays+" sedute: 1–2 lavori chiave distanziati + corse facili/rigeneranti + seduta lunga o specifica. Non rendere impegnative tutte le uscite.";
    if(level==="beginner"&&runDays>=4)pattern+=" Preferire inizialmente una sola seduta qualitativa.";
    if(isShort)pattern=pattern.replace("lungo","fondo aerobico di supporto");
    if(["sprint","400"].includes(data.raceType))pattern+=" Dare priorità a qualità tecnica e recupero completo, non al chilometraggio.";
    if(data.raceType==="trail-ultra"||data.raceType==="ultra-road")pattern+=" Per i lunghi registrare anche durata e, se trail, dislivello.";
    const factor=volumeFactor(i,total,phase,level);
    const km=Math.round(weeklyKm*factor*10)/10;
    const volumeLabel=(phase.indexOf("Taper")===0?"circa ":"")+(km.toLocaleString("it-IT")+" km");
    const strength=profile.strength;
    const recovery="Almeno 1 giorno di recupero completo o attività alternativa facile; separare le sedute chiave.";
    const longText=profile.long+(Number(data.longRun)>0?" Riferimento attuale inserito: "+data.longRun+" km.":"");
    rows.push({week:i,phase,focus:weeklyFocus(phase,profile),pattern,quality,specific,long:longText,strength,recovery,km:volumeLabel,factor});
  }
  const plan={createdAt:new Date().toISOString(),startDate:dateKey(planStart),raceType:data.raceType,raceLabel:profile.label+(data.raceType==="custom"&&data.customDistance?" · "+data.customDistance:""),customDistance:data.customDistance||"",date:data.date,level:data.level,runDays:data.runDays,weeklyKm:data.weeklyKm,longRun:data.longRun,surface:data.surface,goal:data.goal,goalTime:data.goalTime||"",weeks:total,shownWeeks:weeks,warnings,rows,profileNotes:profile.notes};
  rows.forEach((row,index)=>{row.weekStart=dateKey(addCalendarDays(new Date(plan.startDate+"T12:00:00"),index*7));row.days=buildWeekDays(row,plan,index);row.archived=false;});
  plan.selectedWeek=currentWeekNumber(plan);
  return plan;
}
function renderWeekSchedule(plan,row){
  const sessions=row.days.flatMap(day=>day.sessions||[]);
  const planned=sessions.filter(session=>session.planned!==false&&!session.optional);
  const completed=planned.filter(session=>session.completed).length;
  const start=row.weekStart;
  const end=dateKey(addCalendarDays(new Date(start+"T12:00:00"),6));
  const logged=activityCache.filter(item=>item.date>=start&&item.date<=end);
  const loggedKm=logged.filter(item=>item.type==="Corsa").reduce((sum,item)=>sum+(Number(item.distance)||0),0);
  const percent=planned.length?Math.round(completed/planned.length*100):0;
  const dayCards=row.days.map(day=>{
    const sessionsHtml=(day.sessions||[]).map(session=>'<article class="day-session '+(session.completed?"is-complete":"")+(session.optional?" is-optional":"")+'">'+
      '<div class="session-main"><span class="session-type '+esc(session.kind)+'">'+esc(session.kind==="quality"?"QUALITÀ":session.kind==="long"?"LUNGO":session.kind==="specific"?"SPECIFICO":session.kind==="easy"||session.kind==="aerobic"?"AEROBICO":session.kind==="strength"?"FORZA":session.kind==="race"?"GARA":session.kind.toUpperCase())+'</span>'+
      '<strong>'+esc(session.title)+'</strong><p>'+esc(session.description||"")+'</p>'+(session.optional?'<small>Opzionale · non conteggiata tra le sedute previste</small>':'')+'</div>'+
      '<div class="session-actions">'+
      '<button type="button" class="session-done '+(session.completed?"done":"")+'" data-toggle-session="'+esc(session.id)+'" data-day="'+day.dayIndex+'" aria-label="'+(session.completed?"Segna come non completata":"Segna come completata")+'">'+(session.completed?"✓":"○")+'</button>'+
      '<button type="button" class="session-edit" data-edit-session="'+esc(session.id)+'" data-day="'+day.dayIndex+'">Modifica</button>'+
      '</div></article>').join("");
    return '<article class="week-day-card"><header><div><span class="day-name">'+esc(day.name)+'</span><strong>'+esc(displayDate(day.date))+'</strong></div><button type="button" class="add-day-session" data-add-session="'+day.dayIndex+'">＋</button></header>'+
      (sessionsHtml||'<div class="rest-day"><span>RECUPERO</span><strong>Riposo / recupero</strong><p>Nessuna seduta programmata. Mantieni il recupero come parte della preparazione.</p></div>')+
      '<button type="button" class="day-add-link" data-add-session="'+day.dayIndex+'">＋ Aggiungi seduta</button></article>';
  }).join("");
  const weekOptions=plan.rows.map(item=>'<option value="'+item.week+'" '+(item.week===row.week?"selected":"")+'>'+("Settimana "+item.week+" · "+displayDate(item.weekStart))+(item.archived?" · Archiviata":"")+'</option>').join("");
  const form='<div class="session-editor-panel" id="sessionEditorPanel" hidden><div class="panel-kicker">EDITOR SEDUTA</div><h3 id="sessionEditorTitle">Modifica seduta</h3><form id="sessionEditorForm">'+
    '<input type="hidden" id="sessionOriginalDay"><input type="hidden" id="sessionOriginalId">'+
    '<label>Giorno<select id="sessionDay">'+WEEKDAY_NAMES.map((name,index)=>'<option value="'+index+'">'+name+'</option>').join("")+'</select></label>'+
    '<label>Tipo di seduta<select id="sessionKind"><option value="quality">Qualità</option><option value="easy">Corsa facile</option><option value="aerobic">Aerobico / tecnica</option><option value="long">Lungo</option><option value="specific">Specifico</option><option value="strength">Forza</option><option value="mobility">Mobilità / recupero</option><option value="race">Gara</option><option value="other">Altro</option></select></label>'+
    '<label>Nome seduta<input id="sessionTitle" maxlength="100" required placeholder="Es. Fondo facile"></label>'+
    '<label>Contenuto e note<textarea id="sessionDescription" rows="3" placeholder="Descrivi il lavoro, le indicazioni e le modifiche approvate…"></textarea></label>'+
    '<div class="session-editor-checks"><label><input id="sessionOptional" type="checkbox"> Seduta opzionale (non conteggiata nel piano)</label><label><input id="sessionCompleted" type="checkbox"> Seduta completata</label></div>'+
    '<div class="session-editor-actions"><button class="primary" type="submit">Salva seduta</button><button class="secondary" type="button" id="cancelSessionEdit">Annulla</button><button class="danger-button" type="button" id="deleteSessionEdit" hidden>Elimina seduta</button></div></form></div>';
  return '<section class="week-planner-panel">'+
    '<div class="week-planner-header"><div><span class="panel-kicker">PIANO SETTIMANALE</span><h3>La tua settimana</h3><p>'+esc(row.phase)+' · '+esc(displayDate(start))+' – '+esc(displayDate(end))+'</p></div><span class="week-status '+(row.archived?"archived":"")+'">'+(row.archived?"ARCHIVIATA":"IN PROGRAMMA")+'</span></div>'+
    '<div class="week-selector-row"><label>Seleziona settimana<select id="planWeekSelect">'+weekOptions+'</select></label><button type="button" class="archive-week-button" id="archiveWeekButton">'+(row.archived?"Ripristina settimana":"Archivia settimana")+'</button></div>'+
    '<div class="week-comparison-grid"><article><small>SEDUTE PREVISTE</small><strong>'+planned.length+'</strong><span>'+completed+' completate · '+percent+'%</span></article><article><small>ATTIVITÀ NEL DIARIO</small><strong>'+logged.length+'</strong><span>'+loggedKm.toFixed(1)+' km di corsa</span></article><article><small>VOLUME INDICATIVO</small><strong>'+esc(row.km)+'</strong><span>Obiettivo di questa settimana</span></article></div>'+
    '<div class="week-progress-track"><span style="width:'+percent+'%"></span></div>'+
    '<div class="week-day-grid">'+dayCards+'</div>'+
    form+
    '<p class="week-helper">Segna manualmente le sedute completate. Il Diario mostra le attività registrate nelle stesse date: il confronto non presume che un’attività corrisponda automaticamente a una seduta.</p>'+
    '</section>';
}

const COACH_ADAPTATION_KEY="coach-adaptation-state";
function readCoachAdaptationState(){
  try{return JSON.parse(localStorage.getItem(COACH_ADAPTATION_KEY)||"null")||{history:[],undo:null};}
  catch(_){return {history:[],undo:null};}
}
function writeCoachAdaptationState(state){
  localStorage.setItem(COACH_ADAPTATION_KEY,JSON.stringify(state));
}
function addCoachHistory(state,event){
  state.history=Array.isArray(state.history)?state.history:[];
  state.history.unshift({...event,createdAt:new Date().toISOString()});
  state.history=state.history.slice(0,20);
}
function renderAdaptationPanel(){
  const state=readCoachAdaptationState();
  const last=state.history[0];
  if(!last)return "";
  const history=state.history.slice(0,4).map(item=>'<p><strong>'+esc(item.date||"")+'</strong> · '+esc(item.message||"")+'</p>').join("");
  return '<section class="coach-adaptation-panel"><div class="panel-kicker">COACH ADATTIVO</div><h3>Risposta al carico registrato</h3>'+history+(state.undo&&state.undo.beforePlan?'<button type="button" class="secondary coach-undo-button" data-undo-adaptation="1">Annulla ultimo adattamento</button>':'')+'<p class="coach-adaptation-note">Gli adattamenti riguardano solo le sedute future della settimana interessata. La macroperiodizzazione resta invariata.</p></section>';
}
function undoLastAdaptation(){
  const state=readCoachAdaptationState();
  if(!state.undo||!state.undo.beforePlan)return;
  const restored=state.undo.beforePlan;
  localStorage.setItem("coach-race-plan",JSON.stringify(restored));
  addCoachHistory(state,{date:dateKey(new Date()),level:"info",message:"Ultimo adattamento annullato: programma precedente ripristinato."});
  state.undo=null;
  writeCoachAdaptationState(state);
  renderRacePlan(restored);
  days();
}
function applyCoachEngine(activity){
  if(!activity||!activity.date||activity.type==="Riposo")return null;
  const plan=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
  if(!plan||!Array.isArray(plan.rows))return {message:"Attività salvata. Non c'è un programma settimanale attivo da adattare.",level:"info"};
  const row=plan.rows.find(item=>(item.days||[]).some(day=>day.date===activity.date));
  if(!row)return {message:"Attività salvata. La data non appartiene a una settimana del programma: nessun adattamento automatico applicato.",level:"info"};
  if(row.archived)return {message:"Attività salvata. La settimana è archiviata: il programma è stato lasciato invariato.",level:"info"};
  const day=row.days.find(item=>item.date===activity.date);
  const today=dateKey(new Date());
  const state=readCoachAdaptationState();
  const painReported=activity.pain===true;
  if(painReported){
    const message="Hai segnalato un dolore/fastidio. Non ho modificato né completato sedute automaticamente: valuta il sintomo e non forzare l'allenamento se persiste o peggiora.";
    addCoachHistory(state,{date:activity.date,level:"review",message});
    writeCoachAdaptationState(state);
    return {message,level:"review"};
  }
  const beforePlan=JSON.parse(JSON.stringify(plan));
  let matched=null;
  const matchKinds=activity.type==="Corsa"?["quality","easy","aerobic","long","specific"]:activity.type==="Calisthenics"?["strength"]:[];
  if(matchKinds.length&&day){
    const candidates=(day.sessions||[]).filter(session=>matchKinds.includes(session.kind)&&session.planned!==false&&!session.optional&&!session.completed);
    if(candidates.length===1){
      matched=candidates[0];
      matched.completed=true;
      matched.completedAt=new Date().toISOString();
      matched.diaryActivityId=activity.id;
      activity.linkedSessionId=matched.id;
      activity.linkedSessionTitle=matched.title;
    }
  }
  const rpe=Number(activity.rpe)||0;
  const fatigue=Number(activity.fatigue)||0;
  const recoveryPoor=activity.recovery==="poor";
  const highLoad=fatigue>=8||(rpe>=9&&fatigue>=6)||(recoveryPoor&&(fatigue>=6||rpe>=7))||(activity.type==="Calciotto"&&rpe>=8);
  let adapted=null;
  if(highLoad){
    const future=(row.days||[]).filter(item=>item.date>activity.date&&item.date>=today)
      .flatMap(item=>(item.sessions||[]).map(session=>({day:item,session})))
      .filter(x=>["quality","specific","long"].includes(x.session.kind)&&x.session.planned!==false&&!x.session.optional&&!x.session.completed)
      .sort((a,b)=>a.day.date.localeCompare(b.day.date));
    const target=future[0];
    if(target){
      const severe=fatigue>=9||(rpe>=9&&fatigue>=7);
      const wasLong=target.session.kind==="long";
      target.session.originalKind=target.session.kind;
      target.session.originalTitle=target.session.title;
      target.session.kind=severe?"mobility":"easy";
      target.session.title=severe?"Recupero al posto della seduta chiave":(wasLong?"Fondo facile ridotto":"Corsa facile di recupero (adattata)");
      target.session.description=severe
        ?"OBIETTIVO: recuperare. La seduta intensa è stata sostituita con riposo o cammino molto facile. Non recuperare il lavoro saltato. Riprendi solo quando le sensazioni sono tornate normali."
        :(wasLong
          ?"OBIETTIVO: ridurre il carico. Riduci la durata prevista di circa il 20–30%, resta a RPE 2–3/10 e interrompi se la fatica aumenta o compare dolore. Non recuperare i chilometri tagliati."
          :"OBIETTIVO: assorbire il carico recente. Sostituisci il lavoro qualitativo con corsa facile breve a RPE 2–3/10, senza progressioni né allunghi. Se la fatica non migliora, scegli riposo.");
      target.session.autoAdaptedByCoach=true;
      target.session.autoAdaptationReason="Carico percepito elevato registrato il "+activity.date+" (RPE "+(activity.rpe??"n.d.")+", fatica "+(activity.fatigue??"n.d.")+"/10).";
      adapted=target;
    }
  }
  if(matched||adapted){
    localStorage.setItem("coach-race-plan",JSON.stringify(plan));
    const parts=[];
    if(matched)parts.push("seduta del "+activity.date+" associata e segnata completata");
    if(adapted)parts.push("seduta del "+adapted.day.date+" alleggerita automaticamente");
    const message="Coach: "+parts.join("; ")+". Motivo: "+(adapted?"carico percepito elevato; ho ridotto il prossimo stimolo chiave.":"registrazione compatibile con la seduta prevista.")+" La macroperiodizzazione non è stata modificata.";
    addCoachHistory(state,{date:activity.date,level:"applied",message,activityId:activity.id});
    state.undo={beforePlan,activityId:activity.id,createdAt:new Date().toISOString()};
    writeCoachAdaptationState(state);
    return {message,level:"applied",changed:true};
  }
  if(highLoad){
    const message="Carico elevato registrato, ma non ci sono sedute future modificabili in questa settimana. Non ho recuperato né spostato allenamenti.";
    addCoachHistory(state,{date:activity.date,level:"info",message});
    writeCoachAdaptationState(state);
    return {message,level:"info"};
  }
  if(!matched){
    return {message:"Attività salvata. Non ho trovato una seduta programmata univoca da associare e non ci sono segnali sufficienti per modificare il piano.",level:"info"};
  }
  return null;
}

function renderRacePlan(plan){
  const root=$("planGenerated");if(!root)return;
  if(!plan){root.innerHTML="";return;}
  ensureWeekSchedules(plan);
  localStorage.setItem("coach-race-plan",JSON.stringify(plan));
  const selected=Number(plan.selectedWeek)||currentWeekNumber(plan);
  const row=plan.rows.find(item=>item.week===selected)||plan.rows[0];
  plan.selectedWeek=row.week;
  const warnings=(plan.warnings||[]).map(w=>'<li>'+esc(w)+'</li>').join("");
  const macroRows=plan.rows.map(item=>'<tr><td><strong>W'+item.week+'</strong><p>'+esc(displayDate(item.weekStart))+'</p><button type="button" class="macro-open-week" data-open-week="'+item.week+'">Apri settimana →</button></td><td><strong>'+esc(item.phase)+'</strong><p>'+esc(item.focus)+'</p></td><td><strong>'+esc(item.km)+'</strong></td><td>'+esc(item.pattern)+'</td><td>'+esc(item.quality)+'</td><td>'+esc(item.long)+'</td><td>'+esc(item.strength)+'<p>'+esc(item.recovery)+'</p></td></tr>').join("");
  const weekly=renderWeekSchedule(plan,row);
  root.innerHTML='<div class="generated-plan-head"><div><span class="kind-label">PROGRAMMA PERSONALIZZATO</span><h3>'+esc(plan.raceLabel)+'</h3><p>Gara: '+esc(plan.date)+' · '+esc(plan.surface)+' · '+esc(plan.runDays)+' uscite/settimana · base '+esc(plan.weeklyKm)+' km · '+esc(plan.shownWeeks)+' settimane</p></div><button type="button" class="secondary" id="removeRacePlan">Rimuovi programma</button></div>'+
  (warnings?'<div class="planner-warnings"><strong>Attenzioni da verificare</strong><ul>'+warnings+'</ul></div>':"")+
  '<p class="database-note">Le sedute giornaliere sono una distribuzione iniziale modificabile. Volumi e contenuti devono essere adattati al carico reale, ai recuperi e alla risposta individuale.</p>'+
  renderAdaptationPanel()+weekly+
  '<details class="macro-overview"><summary>Vista d’insieme delle '+plan.shownWeeks+' settimane</summary><div class="plan-table-wrap"><table class="plan-table"><thead><tr><th>Settimana</th><th>Fase e obiettivo</th><th>Volume indicativo</th><th>Struttura settimanale</th><th>Seduta prioritaria</th><th>Specificità / lungo</th><th>Forza e recupero</th></tr></thead><tbody>'+macroRows+'</tbody></table></div></details>'+
  '<p class="profile-note">'+esc(plan.profileNotes)+'</p><p class="muted">Il programma è modificabile e non assegna ritmi o carichi massimali senza test e storico adeguati. Archiviare una settimana ne conserva la struttura e i dati: non la elimina.</p>';
}
function closeSessionEditor(){
  const panel=$("sessionEditorPanel");if(panel)panel.hidden=true;
}
function openSessionEditor(plan,week,dayIndex,session){
  const panel=$("sessionEditorPanel"),row=plan.rows.find(item=>item.week===week);
  if(!panel||!row)return;
  $("sessionEditorTitle").textContent=session?"Modifica seduta":"Aggiungi seduta";
  $("sessionOriginalDay").value=session?String(dayIndex):"";
  $("sessionOriginalId").value=session?session.id:"";
  $("sessionDay").value=String(dayIndex);
  $("sessionKind").value=session?.kind||"easy";
  $("sessionTitle").value=session?.title||"";
  $("sessionDescription").value=session?.description||"";
  $("sessionOptional").checked=session?!!session.optional:false;
  $("sessionCompleted").checked=session?!!session.completed:false;
  $("deleteSessionEdit").hidden=!session;
  panel.hidden=false;
  panel.scrollIntoView({behavior:"smooth",block:"center"});
}
function savePlanState(plan){
  localStorage.setItem("coach-race-plan",JSON.stringify(plan));
  renderRacePlan(plan);
  days();
}

function bindPlanInteractions(){
  const root=$("planGenerated");
  if(!root||root.dataset.eventsBound==="1")return;
  root.dataset.eventsBound="1";
  root.addEventListener("change",event=>{
    if(event.target.id==="planWeekSelect"){
      const plan=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
      if(!plan)return;
      plan.selectedWeek=Number(event.target.value)||1;
      savePlanState(plan);
    }
  });
  root.addEventListener("click",event=>{
    const button=event.target.closest("button");
    if(!button)return;
    const plan=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
    if(button.dataset.undoAdaptation){undoLastAdaptation();return;}
    if(button.id==="removeRacePlan"){
      localStorage.removeItem("coach-race-plan");
      localStorage.removeItem("coach-race-settings");
      renderRacePlan(null);days();
      $("planBuilderStatus").textContent="Programma rimosso. Diario, libreria e note non sono stati modificati.";
      return;
    }
    if(!plan)return;
    ensureWeekSchedules(plan);
    if(button.dataset.openWeek){
      plan.selectedWeek=Number(button.dataset.openWeek);
      savePlanState(plan);return;
    }
    if(button.id==="archiveWeekButton"){
      const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
      if(row){row.archived=!row.archived;row.archivedAt=row.archived?new Date().toISOString():null;savePlanState(plan);}
      return;
    }
    if(button.dataset.toggleSession){
      const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
      const day=row?.days?.find(item=>item.dayIndex===Number(button.dataset.day));
      const session=day?.sessions?.find(item=>item.id===button.dataset.toggleSession);
      if(session){session.completed=!session.completed;session.completedAt=session.completed?new Date().toISOString():null;savePlanState(plan);}
      return;
    }
    if(button.dataset.editSession){
      const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
      const dayIndex=Number(button.dataset.day);
      const session=row?.days?.find(item=>item.dayIndex===dayIndex)?.sessions?.find(item=>item.id===button.dataset.editSession);
      if(session)openSessionEditor(plan,row.week,dayIndex,session);
      return;
    }
    if(button.dataset.addSession!==undefined){
      const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
      if(row)openSessionEditor(plan,row.week,Number(button.dataset.addSession),null);
      return;
    }
    if(button.id==="cancelSessionEdit"){closeSessionEditor();return;}
    if(button.id==="deleteSessionEdit"){
      const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
      const oldDay=Number($("sessionOriginalDay").value),sessionId=$("sessionOriginalId").value;
      if(row&&sessionId){
        row.days[oldDay].sessions=row.days[oldDay].sessions.filter(item=>item.id!==sessionId);
        savePlanState(plan);
      }
      return;
    }
  });
  root.addEventListener("submit",event=>{
    if(event.target.id!=="sessionEditorForm")return;
    event.preventDefault();
    const plan=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
    if(!plan)return;
    ensureWeekSchedules(plan);
    const row=plan.rows.find(item=>item.week===Number(plan.selectedWeek));
    if(!row)return;
    const originalDay=$("sessionOriginalDay").value;
    const originalId=$("sessionOriginalId").value;
    const targetDay=Number($("sessionDay").value);
    const oldSession=originalId&&originalDay!==""?row.days[Number(originalDay)].sessions.find(item=>item.id===originalId):null;
    const optional=$("sessionOptional").checked;
    const session={
      id:originalId||("custom-"+(crypto.randomUUID?crypto.randomUUID():Date.now())),
      kind:$("sessionKind").value,
      title:$("sessionTitle").value.trim(),
      description:$("sessionDescription").value.trim(),
      completed:$("sessionCompleted").checked,
      completedAt:$("sessionCompleted").checked?(oldSession?.completedAt||new Date().toISOString()):null,
      optional,
      planned:!optional
    };
    if(!session.title){$("sessionTitle").focus();return;}
    if(originalId&&originalDay!=="")row.days[Number(originalDay)].sessions=row.days[Number(originalDay)].sessions.filter(item=>item.id!==originalId);
    row.days[targetDay].sessions.push(session);
    savePlanState(plan);
  });
}

function initRacePlanner(){
  const form=$("racePlanForm");if(!form)return;
  bindPlanInteractions();
  const settings=JSON.parse(localStorage.getItem("coach-race-settings")||"null");
  if(settings){
    $("planRaceType").value=settings.raceType||"";
    $("planRaceDate").value=settings.date||"";
    $("planLevel").value=settings.level||"recreational";
    $("planRunDays").value=String(settings.runDays||3);
    $("planWeeklyKm").value=settings.weeklyKm||"";
    $("planLongRun").value=settings.longRun||"";
    $("planSurface").value=settings.surface||"road";
    $("planGoal").value=settings.goal||"finish";
    $("planGoalTime").value=settings.goalTime||"";$("planCustomDistance").value=settings.customDistance||"";
  }
  const saved=JSON.parse(localStorage.getItem("coach-race-plan")||"null");
  if(saved){ensureWeekSchedules(saved);localStorage.setItem("coach-race-plan",JSON.stringify(saved));renderRacePlan(saved);}
  if(form.dataset.initialized==="1")return;form.dataset.initialized="1";
  form.addEventListener("submit",e=>{
    e.preventDefault();
    try{
      const data={raceType:$("planRaceType").value,date:$("planRaceDate").value,level:$("planLevel").value,runDays:Number($("planRunDays").value),weeklyKm:Number($("planWeeklyKm").value),longRun:Number($("planLongRun").value||0),surface:$("planSurface").value,goal:$("planGoal").value,goalTime:$("planGoalTime").value.trim(),customDistance:$("planCustomDistance").value.trim()};
      if(!data.raceType)throw new Error("Seleziona prima il tipo di gara.");if(!data.date||!data.weeklyKm||data.weeklyKm<=0)throw new Error("Inserisci la data della gara e il volume medio attuale.");
      const plan=buildRacePlan(data);
      localStorage.setItem("coach-race-settings",JSON.stringify(data));
      localStorage.setItem("coach-race-plan",JSON.stringify(plan));
      renderRacePlan(plan);days();
      $("planBuilderStatus").textContent="Bozza generata e salvata su questo dispositivo. Controlla attentamente le avvertenze prima di utilizzarla.";
    }catch(error){$("planBuilderStatus").textContent=error.message}
  });
}
async function renderLibrary(){const items=await allLibrary(),term=($("librarySearch").value||"").trim().toLowerCase(),cat=$("libraryCategory").value;const filtered=items.filter(x=>(libraryKind==="all"||x.kind===libraryKind)&&(cat==="all"||x.category===cat)&&(!term||[x.title,x.category,x.summary,x.structure,x.adaptation,x.tags].join(" ").toLowerCase().includes(term)));$("libraryCount").textContent=items.length+" ELEMENTI";$("libraryList").innerHTML=filtered.map(renderCard).join("")||'<div class="empty-library">Nessun elemento trovato. Prova a cambiare ricerca o categoria.</div>';const cats=[...new Set(items.map(x=>x.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"it"));const previous=$("libraryCategory").value;$("libraryCategory").innerHTML='<option value="all">Tutte le categorie</option>'+cats.map(c=>'<option value="'+esc(c)+'">'+esc(c)+'</option>').join("");$("libraryCategory").value=cats.includes(previous)?previous:"all"}
document.querySelectorAll("[data-library-kind]").forEach(b=>b.addEventListener("click",()=>{libraryKind=b.dataset.libraryKind;document.querySelectorAll("[data-library-kind]").forEach(x=>x.classList.toggle("selected",x===b));renderLibrary()}));
$("librarySearch").addEventListener("input",renderLibrary);$("libraryCategory").addEventListener("change",renderLibrary);
$("libraryList").addEventListener("click",async e=>{const save=e.target.closest("[data-save-summary]");if(save){const item=(await allLibrary()).find(x=>x.id===save.dataset.saveSummary);const field=$("libraryList").querySelector('[data-summary-input="'+CSS.escape(save.dataset.saveSummary)+'"]');if(!item||!field)return;item.scientificSummary=field.value.trim();item.scientificSummaryUpdatedAt=new Date().toISOString();await writeItem(LIBRARY_STORE,item);await renderLibrary();return}const insert=e.target.closest("[data-insert-library]");if(insert){const item=(await allLibrary()).find(x=>x.id===insert.dataset.insertLibrary);if(item)addToPlan(item)}});
$("libraryForm").addEventListener("submit",async e=>{e.preventDefault();const title=$("newLibraryTitle").value.trim();const url=$("newLibraryUrl").value.trim();if(url&&!/^https?:\/\//i.test(url)){alert("Il link deve iniziare con http:// o https://");return}const item={id:"custom-"+crypto.randomUUID(),kind:$("newLibraryKind").value,category:$("newLibraryCategory").value.trim(),title,level:"Elemento personale",summary:$("newLibrarySummary").value.trim(),structure:$("newLibraryStructure").value.trim(),adaptation:$("newLibraryAdaptation").value.trim(),sourceTitle:$("newLibrarySource").value.trim(),sourceUrl:url,tags:"personale",builtin:false,createdAt:new Date().toISOString()};await writeItem(LIBRARY_STORE,item);e.target.reset();$("librarySearch").value="";$("libraryCategory").value="all";libraryKind="all";document.querySelectorAll("[data-library-kind]").forEach(x=>x.classList.toggle("selected",x.dataset.libraryKind==="all"));await renderLibrary();$("add-library")?.removeAttribute("open")});
$("savePlan").onclick=()=>{localStorage.setItem("rm-plan",$("planText").value);$("planStatus").textContent="Programma salvato su questo dispositivo."};
$("exportBtn").onclick=async()=>{const data={app:"COACH CORSA",version:3,exportedAt:new Date().toISOString(),activities:await all(),library:await allLibrary(),plan:localStorage.getItem("rm-plan")||"",raceSettings:JSON.parse(localStorage.getItem("coach-race-settings")||"null"),generatedRacePlan:JSON.parse(localStorage.getItem("coach-race-plan")||"null"),coachAdaptation:JSON.parse(localStorage.getItem("coach-adaptation-state")||"null")};const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="coach-corsa-backup-"+new Date().toISOString().slice(0,10)+".json";a.click();URL.revokeObjectURL(url)};
$("importBtn").onclick=async()=>{const f=$("importFile").files[0];if(!f){$("dataStatus").textContent="Seleziona prima un file JSON.";return}try{const data=JSON.parse(await f.text());if(!Array.isArray(data.activities))throw Error("Formato non valido");const existing=new Set((await all()).map(x=>x.id));let n=0;for(const x of data.activities){if(x.id&&!existing.has(x.id)){await writeItem(STORE,x);n++}}const existingLib=new Set((await allLibrary()).map(x=>x.id));let m=0;if(Array.isArray(data.library)){for(const x of data.library){if(x.id&&!existingLib.has(x.id)){await writeItem(LIBRARY_STORE,x);m++}}}if(typeof data.plan==="string"&&!localStorage.getItem("rm-plan")){$("planText").value=data.plan;localStorage.setItem("rm-plan",data.plan)}if(data.raceSettings)localStorage.setItem("coach-race-settings",JSON.stringify(data.raceSettings));if(data.generatedRacePlan)localStorage.setItem("coach-race-plan",JSON.stringify(data.generatedRacePlan));if(data.coachAdaptation)localStorage.setItem("coach-adaptation-state",JSON.stringify(data.coachAdaptation));await refresh();await renderLibrary();renderTrainingDatabase();initRacePlanner();$("dataStatus").textContent="Importate "+n+" attività e "+m+" elementi della libreria nuovi."}catch(e){$("dataStatus").textContent="Impossibile importare: file non valido."}};
$("planText").value=localStorage.getItem("rm-plan")||"";
openDB().then(async()=>{await seedLibrary();days();await refresh();await renderLibrary();renderTrainingDatabase();initRacePlanner()}).catch(e=>alert("Errore archivio locale: "+e));
if("serviceWorker"in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));