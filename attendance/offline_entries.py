from datetime import date
from uuid import UUID

from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from . import workout_log
from .forms import (
    CardioActivityForm, LapForm, MealFoodForm, StrengthActivityForm, WorkoutSessionForm, WorkoutSetForm,
)
from .models import MealAttendance, NutritionFood, OfflineReceipt, WorkoutActivity, WorkoutSession


@require_GET
def food_catalog(request):
    fields = ("name", "aliases", "serving_unit", "serving_grams", "calories", "protein_g", "carbs_g", "fat_g")
    return JsonResponse(list(NutritionFood.objects.values(*fields)), safe=False)


def validated(form):
    if not form.is_valid():
        raise ValidationError([str(error) for errors in form.errors.values() for error in errors])
    return form.cleaned_data


def add_food(user, data, day):
    meal = data.get("meal")
    if meal not in MealAttendance.Meal.values:
        raise ValidationError("Choose a meal.")
    form = MealFoodForm(data)
    validated(form)
    slot = MealAttendance.objects.select_for_update().filter(user=user, date=day, meal=meal)
    if data.get("attendance_id"):
        row = slot.get(pk=int(data["attendance_id"]))
    elif data.get("mark_eaten") == "yes":
        # The offline form explicitly offers to mark an unlogged meal.
        row, _ = slot.get_or_create(user=user, date=day, meal=meal, defaults={"status": "EATEN"})
    else:
        row = slot.get()
    food = form.save(commit=False)
    food.attendance = row
    food.save()


def add_workout(user, data, day):
    action = data.get("action")
    if action == "create_session":
        session = validated(WorkoutSessionForm(data))
        workout = WorkoutSession.objects.create(
            user=user, date=day, title=session["title"], notes=session["notes"],
        )
        if not session["kind"]:
            return
        action = "add_strength" if session["kind"] == "STRENGTH" else "add_cardio"
    elif action in ("add_strength", "add_cardio"):
        workout = WorkoutSession.objects.select_for_update().get(
            pk=int(data.get("session_id", "")), user=user, date=day,
        )
    elif action in ("add_set", "add_lap"):
        activity = WorkoutActivity.objects.select_for_update().get(
            pk=int(data.get("activity_id", "")), session__user=user, session__date=day,
        )
        if (activity.kind == "STRENGTH") != (action == "add_set"):
            raise ValidationError("The workout type changed.")
        if action == "add_set":
            workout_log.add_sets(activity, validated(WorkoutSetForm(data)))
        elif not workout_log.add_laps(activity, validated(LapForm(data))):
            raise ValidationError("This exceeds 24 hours or 99,999 km.")
        return
    else:
        raise ValidationError("Unknown workout action.")
    form = StrengthActivityForm(data) if action == "add_strength" else CardioActivityForm(data)
    workout_log.log_activity(workout, validated(form))


@never_cache
@require_POST
def sync_entry(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "login"}, status=401)
    data = request.POST
    if data.get("owner") != str(request.user.pk):
        return JsonResponse({"error": "account"}, status=403)
    try:
        entry_id = UUID(data.get("entry_id", ""))
        day = date.fromisoformat(data.get("date", ""))
        if not 1901 <= day.year <= 9998:
            raise ValueError
        with transaction.atomic():
            _, new = OfflineReceipt.objects.get_or_create(user=request.user, entry_id=entry_id)
            if new:
                if data.get("action") == "food":
                    add_food(request.user, data, day)
                else:
                    add_workout(request.user, data, day)
    except (MealAttendance.DoesNotExist, WorkoutSession.DoesNotExist, WorkoutActivity.DoesNotExist):
        return JsonResponse({"error": "Original meal or workout missing. Review it online.", "missing": True}, status=409)
    except ValidationError as error:
        return JsonResponse({"error": error.messages[0]}, status=400)
    except (ValueError, OverflowError):
        return JsonResponse({"error": "Invalid entry or date."}, status=400)
    return JsonResponse({"saved": str(entry_id)})
