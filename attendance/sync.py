from datetime import date

from django.contrib import messages
from django.db import transaction
from django.http import JsonResponse
from django.middleware.csrf import get_token
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .models import MealAttendance


@never_cache
@require_http_methods(["GET", "POST"])
def sync_attendance(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "login"}, status=401)
    owner = str(request.user.pk)
    if request.method == "GET":
        return JsonResponse({"owner": owner, "csrf": get_token(request)})
    data = request.POST
    if data.get("owner") != owner:
        return JsonResponse({"error": "account"}, status=403)
    try:
        day = date.fromisoformat(data.get("date", ""))
    except ValueError:
        return JsonResponse({"error": "date"}, status=400)
    meal, status = data.get("meal"), data.get("status")
    if (meal not in MealAttendance.Meal.values or status not in MealAttendance.Status.values
            or not 1901 <= day.year <= 9998 or "base" not in data):
        return JsonResponse({"error": "entry"}, status=400)

    # An empty base means the device hasn't seen a record. Never silently
    # replace a different status, including an automatic skip after midnight.
    with transaction.atomic():
        slot = MealAttendance.objects.select_for_update().filter(
            user=request.user, date=day, meal=meal,
        )
        if data["base"] and not slot.exists():
            return JsonResponse({"status": "UNMARKED", "base": ""}, status=409)
        row, created = MealAttendance.objects.select_for_update().get_or_create(
            user=request.user, date=day, meal=meal, defaults={"status": status},
        )
        if not created and row.status != status:
            version = row.updated_at.isoformat()
            imports = status == "SKIPPED" and row.foods.filter(menu_servings__isnull=False).exists()
            if imports or data["base"] != version:
                return JsonResponse({"status": row.status, "base": version, "imports": imports}, status=409)
            row.status = status
            row.save(update_fields=["status", "updated_at"])
        if data.get("notify") == "1":
            messages.success(request, "Attendance saved.", extra_tags=f"saved-{meal}")
        return JsonResponse({"status": row.status, "base": row.updated_at.isoformat()})
