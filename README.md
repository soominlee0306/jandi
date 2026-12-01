# Jandi — a habit tracker web app for iPhone

A time-based habit tracker with no subscription. It is plain HTML/CSS/JS with no build step, so publishing is just pushing to GitHub, and you can edit it from your phone.
Records stay on the phone (localStorage) and are never sent to a server.

## Files

| File | What it does |
| --- | --- |
| `index.html` | App shell |
| `css/app.css` | All styling |
| `js/app.js` | Screens, buttons, timer, backup |
| `js/wheel.js` | Alarm-style time wheel |
| `js/store.js` | Storage and data shape |
| `js/stats.js` | Cell intensity, totals, streaks |
| `js/dates.js` | Date helpers |
| `sw.js` | Offline support (file list in `ASSETS`) |
| `manifest.webmanifest`, `icons/` | Home Screen icon and name |

## Preview on a computer

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765 in a browser.

## Publish with GitHub Pages (once)

1. Create a new repository on GitHub (for example `jandi`). On a free account it must be Public to use Pages. The code is public, but your records stay on your phone.
2. Push every file in this folder (`git push`, or **Add file → Upload files** on the repository page).
3. In the repository, go to **Settings → Pages → Build and deployment**, set Source to **Deploy from a branch** and Branch to **main / (root)**, then Save.
4. After a minute or two it is live at `https://<username>.github.io/jandi/`.

## Install on iPhone

1. Open the address above in Safari.
2. Tap Share → **Add to Home Screen**.
3. From then on, **open it only from the Home Screen icon**. Safari and the Home Screen app keep separate storage, so records made in Safari do not show up in the app.

## Edit from your phone

- **Claude app (Claude Code)**: connect this repository, describe the change, and get it onto main.
- **GitHub web**: open a file, tap the pencil, edit, Commit.
- To apply: in the app, **⋯ → Check for updates**. Otherwise it shows up after opening the app twice (GitHub's cache can add up to about 10 minutes).
- If you add a new file, also add it to `ASSETS` in `sw.js` so it works offline.

## Records and backups

- **⋯ → Export backup file** saves a JSON file to the Files app or iCloud Drive. A reminder appears at the top after 7 days.
- **Import backup file** replaces your current records with the file. The records from just before the import are kept once more under `jandi.data.before-import`.
- Assume deleting the Home Screen icon may also delete your records, and back up.
- To change the data shape, bump `DATA_VERSION` in `js/store.js` and add a step to `migrate()`. The original is saved separately before conversion.

## Settings worth tweaking

| Where | Value | Meaning |
| --- | --- | --- |
| `js/app.js` | `APP_NAME` | Name shown in the app (Home Screen name is in `index.html` and `manifest.webmanifest`) |
| `js/app.js` | `LONG_TIMER_MIN = 240` | A timer running longer than this asks for the real time when the app reopens |
| `js/app.js` | `BACKUP_REMIND_DAYS = 7` | Backup reminder threshold |
| `js/stats.js` | `LEVEL_STEPS = [0.5, 1, 2]` | Intensity boundaries (50%, 100%, 200% of the daily goal) |
| `js/store.js` | `PALETTE` | Habit colors |

## Recording rules

- Time is recorded in minutes. Any day with at least 1 minute extends the streak.
- Rest days (shared by all habits) neither break nor extend a streak.
- The timer stores only its start time. A run that crosses midnight is split by day.
- Dates use the phone's local date.
