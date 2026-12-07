import fs from "node:fs";
import assert from "node:assert/strict";

const html = fs.readFileSync("index.html", "utf8");
const app = fs.readFileSync("app.js", "utf8");
const db = fs.readFileSync("db.js", "utf8");
const css = fs.readFileSync("styles.css", "utf8");

const requiredIds = [
  "screen-home", "screen-program", "screen-diary", "screen-progress",
  "homeKm", "homeDone", "nextSession", "weekSessions",
  "sessionForm", "activityForm", "diaryList", "weeklyProgress",
  "exportData", "importData", "coachDialog", "coachActions"
];
for (const id of requiredIds) {
  assert.ok(html.includes('id="' + id + '"'), "Missing interface element: " + id);
}
assert.ok(html.includes('./styles.css'), "Essential stylesheet not linked");
assert.ok(html.includes('./db.js'), "Essential database module not linked");
assert.ok(html.includes('./app.js'), "Essential app module not linked");
assert.ok(app.includes('coach-corsa-theme'), "Theme preference persistence missing");
assert.ok(app.includes('data-coach="approve"'), "Coach approval action missing");
assert.ok(app.includes('coach-corsa-backup-'), "Backup export missing");
assert.ok(db.includes('coach-corsa-essential'), "Fresh isolated database name missing");
assert.ok(css.includes('--bg:#000'), "Dark screenshot-inspired theme missing");
console.log("Essential Edition smoke checks passed.");
