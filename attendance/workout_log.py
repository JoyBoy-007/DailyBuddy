from django.db import transaction

from .models import WorkoutActivity, WorkoutLap, WorkoutSet


def add_sets(activity, data):
    last = activity.sets.order_by("-set_number").first()
    start = last.set_number + 1 if last else 1
    WorkoutSet.objects.bulk_create([
        WorkoutSet(activity=activity, set_number=start + i, **values)
        for i, values in enumerate(data["sets"])
    ])


def add_laps(activity, data):
    previous = list(activity.laps.all())
    rows = []
    if not previous and (activity.distance_km or activity.duration_minutes):
        rows.append(WorkoutLap(activity=activity, prior_total=True,
                               distance_km=activity.distance_km or 0,
                               seconds=(activity.duration_minutes or 0) * 60))
    # A continuous distance is one aggregate, not a timed lap.
    rows.extend(WorkoutLap(activity=activity, distance_km=data["distance_km"], seconds=data["seconds"],
                           prior_total=data.get("tracking") == "distance")
                for _ in range(data["lap_count"] or 1))
    total = previous + rows
    seconds = sum(row.seconds for row in total)
    distance = sum(row.distance_km for row in total)
    if seconds > 86400 or distance > 99999:
        return False
    WorkoutLap.objects.bulk_create(rows)
    activity.distance_km = distance
    activity.duration_minutes = seconds // 60
    activity.save(update_fields=["distance_km", "duration_minutes"])
    return True


@transaction.atomic
def log_activity(workout, data):
    if "name" in data:
        activity = workout.activities.create(kind=WorkoutActivity.Kind.STRENGTH, name=data["name"])
        add_sets(activity, data)
    else:
        kind = WorkoutActivity.Kind(data["kind"])
        activity = workout.activities.create(kind=kind, name=kind.label)
        add_laps(activity, data)
    return activity
