#!/usr/bin/env bash
set -euo pipefail
python manage.py migrate --noinput
exec python -m gunicorn mess_tracker.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 1 --threads 4 --timeout 120
