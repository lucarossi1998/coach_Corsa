# Coach Corsa — Essential Edition

## Product direction
A lightweight, iOS-inspired personal running app. Priorities: reliability, clarity, fast daily use, local data ownership.

## Decisions
- Visual style: iOS-inspired, clean, light/dark themes.
- Coach: medium; compares planned and recorded sessions and can propose changes, but never changes the plan without explicit approval.
- Data: fresh start with a separate IndexedDB database. No migration from the previous app.
- Platform: installable PWA for iPhone, iPad and desktop.
- Hosting: GitHub Pages.
- No backend, paid services, external APIs, AI API calls, or Garmin integration.

## Navigation
Four sections only:
1. Home
2. Programma
3. Diario
4. Progressi

## Functional scope

### Home
- Today's/next planned session.
- Current week's recorded running kilometres.
- Planned sessions completed count, shown separately from recorded activities.
- Recent diary entries.

### Programma
- Weekly view, Monday to Sunday.
- Create, edit, move and delete planned sessions.
- Session fields: date, type, title, optional target distance, optional target duration, optional target pace, intensity, instructions.
- Mark a planned session complete or incomplete.
- Completion does not create a diary activity or invent performance data.

### Diario
- Record running, strength, football, or other activity.
- Fields: date, type, title, distance, duration, average heart rate, RPE, fatigue, notes.
- Calculate average pace when distance and duration are available.
- Activities are saved independently of planned-session completion.

### Progressi
- Recorded running kilometres by week.
- Recorded activity count.
- Recent activity history.
- Planned completion count kept distinct from recorded activity count.

### Coach (medium)
- When a diary activity can be matched unambiguously to a planned session, show a comparison.
- Compare only available and explicitly entered targets: distance, duration, pace, and intensity where supported.
- Explain missing data rather than guessing.
- Offer an explicit proposal to associate/mark the planned session complete and, when justified, suggest a change to a future session.
- Never apply a proposal without user approval.
- Never change macrostructure or training progression autonomously.

## Data and reliability
- IndexedDB with a new database name, separate from the legacy app.
- Manual JSON export and import.
- Validate imported JSON before writing.
- No fabricated values; recorded kilometres come only from diary activities.
- Clear empty states and error messages.
- Offline app shell through a versioned service worker.

## Explicitly out of scope
- Garmin Connect and other integrations.
- Scientific library and automated literature search.
- Automatic training plan generation.
- Advanced adaptive engine.
- Advanced interval/repetition parsing.
- Cloud sync, accounts, subscriptions, paid APIs.

## Delivery sequence
1. Build the new app in the `essential-edition` branch, leaving `main` untouched.
2. Implement the four core screens and local storage.
3. Add Coach comparison and approval flow.
4. Add backup/restore and PWA offline support.
5. Run syntax and functional checks, then ask for real-device verification.
6. Publish only after the new version is accepted.

## Acceptance criteria
- A planned session can be created, edited, completed, reopened, moved and deleted.
- A diary activity can be created, edited and deleted without losing unrelated records.
- Home and Progressi show consistent counts and kilometre totals.
- Planned completion never fabricates a diary activity or distance.
- Coach suggestions never change the plan before explicit approval.
- JSON export and restore work on a fresh database.
- The app loads from its installed PWA shell after a successful initial visit.
