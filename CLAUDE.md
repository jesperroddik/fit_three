# CLAUDE.md

Fit 3 is a minimalistic training app for planning, logging and visualising any mix of runs, gym sessions and other workouts. It is meant to be open source, so everyone starts from a blank slate and shapes it to their own training.

**Motto: flexibility and adaptability.** Everything should be adjustable as the user goes along.

## Product rules

Check every change against these.

- **Log as much or as little as you like.** A session needs only a date and a type. Everything else is optional, and all code must cope without it.
- **One main goal at a time.** It is optional: logging and planning a week work without one. Users can also make their own goal.
- **Few, broad workout types.** Users add detail by naming the session ("Padel", "Trail run"). Don't add narrow types.
- **The app suggests, the user decides.** Never change a goal, week or gym programme without the user choosing it. Show the new week before it is saved.
- **Prompts can be turned off.** Every question about the programme respects the suggestions setting. A new optional step gets its own setting.
- **The plan is a guide.** A planned session counts on whatever day of the week it is done.
- **Minimal interface.** No streaks or badges, and very few boxes.

## Privacy

- Never put anyone's real training data, body weight, name or other personal details in code, tests, docs, screenshots or commits. Use made-up examples.
- Files downloaded from the app (`fit3-YYYY-MM-DD.json`) hold a full training log. Never commit them.
- A traced route can show where someone lives. Use made-up routes in tests and examples, away from real homes.
- Never commit private links or keys. Personal notes for Claude go in `CLAUDE.local.md`, which must be git-ignored.

## Running it

Plain JavaScript modules, HTML and CSS. No framework, dependencies or build step. The font comes from Google Fonts, with system fonts as fallback.

Modules don't load from `file://`, so serve the folder:

```
python3 -m http.server 8000
```

Then open http://localhost:8000. The log is saved in that browser's `localStorage`, under the key `fit3`.

## Files

| File | What it holds |
|---|---|
| `index.html` | Page shell: header, navigation, `#view` for the page, `#sheet` for dialogs |
| `manifest.webmanifest` | Lets a phone install the app: name, colours and icons |
| `icons/` | The app icon: `icon.svg` is the original, the PNG files are made from it |
| `css/app.css` | All styles, with the colours as variables at the top |
| `js/app.js` | All page code: the four sections (Today, History, Goal, Settings), the log form, the week editor and the review card |
| `js/store.js` | Where the log is saved |
| `js/types.js` | Workout types |
| `js/goals.js` | Goal types: fields, suggested week, progress, next step and rules |
| `js/weeks.js` | The training week, week templates, and matching logged sessions to planned ones |
| `js/programmes.js` | Gym splits and their template sessions |
| `js/calendar.js` | Planned sessions as calendar events: the iCal file and the Google Calendar links |
| `js/exercises.js` | The exercises to pick from |
| `js/review.js` | Finds at most one thing to ask about, and works out the suggested week |
| `js/route.js` | Traced routes: length, saving as text, map positions, and where the map images come from |
| `js/stats.js` | Dates, totals, pace, lifts and how a session is described |
| `tests/` | Tests for everything except `app.js` |

Only `app.js` touches the page. Only `store.js` saves and loads. The other modules are functions and lists without page code, so they can be tested in Node. Keep it that way.

## Common changes

- **Workout type, exercise, gym split or week template:** add an entry to `TYPES`, `EXERCISES`, `SPLITS` or `WEEKS`.
- **Goal type:** add an object to `GOALS`. The comment at the top of `goals.js` explains each property.
- **When the app asks something:** the limits are in `RULES` in `review.js`, and the first match in `review()` wins.
- **What a calendar event holds:** change `eventsOf()` in `calendar.js`. The iCal file and the Google links both use it. Keep `uid` stable, so adding a week again can update its events.
- **App icon:** replace `icons/icon.svg`, then export it as `icon-192.png` and `icon-512.png`. Fill the whole square, since phones cut it to their own shape, and keep the drawing inside the middle circle, 80% of the width.
- **Another place to save data:** write a store with the same calls as those in `store.js`: `open`, `putSession`, `removeSession`, `putProfile`.
- **Another map:** change `MAP` in `route.js`. The map is only fetched when someone opens it, and the credit must stay visible. Follow the [OpenStreetMap tile rules](https://operations.osmfoundation.org/policies/tiles/): no prefetching or offline copies. A claude.ai page blocks map images, so the map is left out there.

`store.js` picks the store when the app starts: the page's own database when it runs as a claude.ai page, otherwise `localStorage`. Changes must work with both.

## Data

There are two kinds of data. The comments at the top of the modules describe the fields.

- **Session:** `id`, `date` (`YYYY-MM-DD`, local time) and `kind`, plus optional fields such as `title`, `note`, `seconds`, `km`, `felt` and `exercises`. Empty fields are left out.
- **Profile:** one object with the goal, week, gym programme, weigh-ins, review answers, calendar times and settings.

Rules:

- Save the profile through `putProfile` in `app.js`. It also records which plan each week had, and the review depends on that.
- `putProfile` replaces the whole profile, so spread the old one: `{ ...data.profile, week }`.
- Save sessions through `putSession` in `app.js`. It keeps the "how it felt" answers that are hidden while that setting is off.
- People have saved logs. Don't rename or repurpose a stored field without handling the old form.
- A setting that is missing counts as on. "How a session felt" is `profile.settings.felt`, the route map is `profile.settings.route`; suggestions are turned off with `profile.review.off`.

## Code and design conventions

- Build elements with `h()` in `app.js`. Never use `innerHTML`: names and notes are typed by users.
- Weeks start on Monday. Use the date helpers in `stats.js`, not `toISOString()`, which can shift the day.
- Weights are in kg and distances in km. Durations are stored in seconds.
- Interface text is plain, short English that doesn't blame the user for missed sessions.
- Each session is one mark. Circle: endurance. Square: strength. Half circle: calm. Diamond: everything else. Planned sessions are outlines.
- Red (`--track`) marks running, and is otherwise used only for the focus outline and error messages. Don't use it for other workout types.
- Support light and dark mode by using the colour variables. Buttons are at least 44 px high.

## Checking a change

Run the tests with Node 22.7 or later. There is nothing to install:

```
node --test
node --test tests/goals.test.js
```

They cover the modules without page code, `store.js` with stand-ins for the browser and the claude.ai database, the lists people add to, and the files needed to install the app. They don't cover `app.js`.

1. Add or change tests along with the logic. There is one file per module, plus `lists.test.js` for types, exercises, splits, week templates and goals.
2. Try changes to `app.js` or the styles in a browser at phone and desktop width, in light and dark mode, and reload to check that it was saved. Try it with an empty log, and with sessions that have only a date and a type.

When writing tests:

- Use made-up data and a fixed date. The helpers in `tests/helpers.js` make sessions and hold the date. Pass it as `today`, so no test depends on the real one.
- A new goal type, or a new way to measure one, needs an example in `GOAL_EXAMPLES`. The checks for empty and sparse logs then cover it.
- Use only Node's built-in runner, so the app stays free of dependencies.

## Not built yet

Don't describe these as existing, and don't build them unless asked: signing in to a calendar or keeping it in sync, importing data (including the app's own download), other units or languages, a light/dark switch in the app, and choosing what Today shows.
