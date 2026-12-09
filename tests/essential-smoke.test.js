import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";

const html=fs.readFileSync("index.html","utf8");
const app=fs.readFileSync("app.js","utf8");
const db=fs.readFileSync("db.js","utf8");
const css=fs.readFileSync("styles.css","utf8");
const dataJs=fs.readFileSync("plan-data.js","utf8");
const sw=fs.readFileSync("sw.js","utf8");

for(const id of ["screen-home","screen-program","screen-diary","screen-progress","weekIndex","weekDetail","weeksList","daysList","weekFatigue","weekNotes","exportData","importData"]){
  assert.ok(html.includes('id="'+id+'"'),"Missing UI element: "+id);
}
assert.ok(html.includes("./plan-data.js"),"Plan data loader is not included");
assert.ok(html.includes("./db.js")&&html.includes("./app.js"),"Application modules are not linked");
assert.ok(db.includes("coach-corsa-rimini-pdf"),"Dedicated Rimini log database missing");
assert.ok(db.includes("weekLogs"),"Weekly log store missing");
assert.ok(app.includes("data-km-date"),"Actual kilometres input missing");
assert.ok(app.includes("actualKmForWeek"),"Weekly actual kilometre totals missing");
assert.ok(app.includes("weekFatigue")&&app.includes("weekNotes"),"Weekly recap fields missing");
assert.ok(app.includes("coach-corsa-rimini-weekly-log"),"Backup format missing");
assert.ok(css.includes("--bg:#000")&&css.includes("--panel:#242424"),"Reference dark theme missing");
assert.ok(sw.includes("plan-data.js"),"Offline cache does not include the plan data");

const match=dataJs.match(/const b64 = "([A-Za-z0-9+/=]+)";/);
assert.ok(match,"Compressed PDF plan data missing");
const plan=JSON.parse(gunzipSync(Buffer.from(match[1],"base64")).toString("utf8"));
assert.equal(plan.weeks.length,19,"Expected all W8-W26 weeks");
assert.ok(plan.weeks.every(w=>w.sessions.length===7),"Every week must contain seven days");
assert.equal(plan.weeks[0].code,"W8");
assert.equal(plan.weeks[0].sessions[1].actualKm,9.02,"W8 Tuesday completed run should be preserved");
assert.equal(plan.weeks.at(-1).code,"W26");
assert.equal(plan.weeks.at(-1).sessions.at(-1).plannedKm,42.195,"Race day distance missing");
console.log("Rimini PDF plan checks passed: 19 weeks / 133 days.");
