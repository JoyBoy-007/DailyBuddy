#!/usr/bin/env bash
set -euo pipefail
python -m pip install -r requirements.txt
python manage.py check --deploy
python manage.py collectstatic --noinput
# Run last so a failed build check never changes the live database.
python manage.py migrate --noinput
