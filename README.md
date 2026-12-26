# DailyBuddy

[Open DailyBuddy](https://dailybuddy-ljv1.onrender.com/) · [Try offline mode](#try-offline-mode) · [Run locally](#run-locally) · [Deploy on Render](DEPLOY.md)

DailyBuddy is an installable Django app for students who eat from a shared dining hall menu and want to track their training alongside meals. Turn a weekly menu photo into an editable meal plan, log what you actually ate, and record workouts even when the gym has no signal.

![DailyBuddy meal dashboard with breakfast, lunch and snacks logged, a calorie target and daily macros](docs/screenshots/meals.png)

## What you can do

- **Meals and nutrition.** Mark breakfast, lunch, snacks and dinner as eaten or skipped. When you choose **Eaten**, confirm which menu items to include or log food separately. Review calorie, protein, carbohydrate and fat estimates against a daily calorie target. The dashboard fills unmarked past meals as skipped.
- **Shared menus.** Enter dishes manually or extract a week of meals from a photo. Keep a private menu or join a dining group by invite code. Sharing the menu leaves personal food logs private.
- **Workouts.** Record weight and reps for each set. For a run or walk, enter total distance and time or log laps.
- **Progress.** Compare meals eaten, calories, workout sessions and distance over 7 or 30 days. Swipe between tabs while keeping the selected date.
- **Friends.** Invite someone by username. Confirmed friends see weekly active days, session counts and running or walking distance. The leaderboard ranks by active days starting Monday, with equal scores sharing a rank. Meal logs, exercises and notes stay private.
- **Personalization.** Switch between day and night, add a profile photo and choose profile artwork.

| Offline workout | Progress | Friends |
| :---: | :---: | :---: |
| ![Strength workout form with a bench press set saved locally when submitted](docs/screenshots/offline.png) | ![Seven-day meal chart and calendar](docs/screenshots/progress.png) | ![Friends comparing weekly activity totals](docs/screenshots/friends.png) |

*Screenshots use fictional accounts and sample activity.*

## Try offline mode

You can explore meals and workouts as a guest. Sign up or log in from the same browser to transfer guest records to your account. Offline logging requires a prior online sign-in on that device.

1. Open [DailyBuddy](https://dailybuddy-ljv1.onrender.com/) while connected and sign in. To install it, open **Profile → Install DailyBuddy** or use your browser's installation menu.
2. On a private device, optionally choose **Progress → Sync & storage → Save offline history**. This stores 90 days of daily totals in the browser. You can remove the copy from the same panel.
3. Disconnect, reopen the app and log a meal, food portion or workout. The offline view keeps the Classic calendar, navigation, theme and meal cards. Pending entries appear separately from saved totals.
4. Reconnect and open the app. Changes sync automatically. Check **Sync & storage** for pending entries or conflicts. If the same meal changed on another device, review the two statuses before choosing **Use mine** or **Keep online**.

The offline view uses the last signed-in account. Avoid shared devices and let pending entries sync before clearing browser storage. Friends, menu imports and AI photo analysis require a connection. The saved food list supports offline estimates, and you can enter nutrition values manually.

## How it works

| Component | Responsibility |
| --- | --- |
| [Django views](attendance/views.py) and [models](attendance/models.py) | Render the dashboards and keep attendance, food and workouts scoped to the account or guest session. SQLite is the local default. Production uses PostgreSQL. |
| [Service worker](attendance/templates/attendance/sw.js) | Cache public UI files and the food catalog. When navigation fails offline, serve the offline interface without caching signed-in HTML. |
| [IndexedDB queue](attendance/static/attendance/meal_queue.js) | Keep the latest attendance choice per meal and queue food and workout entries separately. Check the signed-in account before uploading. |
| [Attendance sync](attendance/sync.py) and [entry sync](attendance/offline_entries.py) | Detect conflicting attendance changes and use unique receipt IDs to prevent duplicate food or workout entries on retries. |
| [Progress](attendance/personal.py) and [friends](attendance/friends.py) | Calculate chart totals and rank accepted friends by distinct workout days. |

## Run locally

Use Python 3.10 or newer. From a terminal, clone the project and enter the folder containing `manage.py`.

```bash
git clone https://github.com/JoyBoy-007/DailyBuddy.git
cd DailyBuddy
python -m venv .venv
```

Activate the virtual environment with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS and Linux.

```bash
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 8002
```

Open [localhost:8002](http://127.0.0.1:8002/). Local development uses SQLite and the Asia/Kolkata time zone. For the [admin panel](http://127.0.0.1:8002/admin/), run `python manage.py createsuperuser`.

### Optional integrations

Manual logging and the built-in nutrition list work without API keys. Put optional settings in a local `.env` beside `manage.py` or set them in the server environment. Keep credentials out of Git.

| Setting | Purpose |
| --- | --- |
| `OPENAI_API_KEY` | Send weekly menu photos to OpenAI for dish extraction. `OPENAI_MENU_MODEL` defaults to `gpt-4.1-mini`. |
| `GEMINI_API_KEY` | Send plate photos to Gemini for food estimates. Text lookup tries the local catalog first and can fall back to Gemini for unknown foods or portions. `GEMINI_MODEL` selects the model. |
| `DATABASE_URL` | Use PostgreSQL in place of local SQLite. Required in production. |
| `AWS_STORAGE_BUCKET_NAME` | Enable persistent menu photo uploads in production with the storage settings in [DEPLOY.md](DEPLOY.md). |

API calls may incur charges. Review estimated portions and nutrition values before saving.

## Tests and deployment

```bash
python manage.py check
python manage.py test attendance
```

**78 Django tests passed** on [release a382ed8](https://github.com/JoyBoy-007/DailyBuddy/commit/a382ed8). Coverage includes guest record transfers, menu permissions, workout ownership, leaderboard privacy, offline history and duplicate-safe retries.

The live app runs on Render with Gunicorn, WhiteNoise and Neon PostgreSQL. [build.sh](build.sh) checks production settings, collects static files and applies migrations. [start.sh](start.sh) starts Gunicorn. Follow the [deployment guide](DEPLOY.md) for environment variables, private storage, backups and the `/health/` check.
