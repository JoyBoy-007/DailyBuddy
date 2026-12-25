from datetime import date, timedelta
from io import BytesIO

from django import forms
from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.db.models import Count, Sum
from django.http import Http404, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .models import Profile, MealFood, MealAttendance, WorkoutSession, WorkoutActivity, WorkoutLap, WorkoutSet
from .views import _get_owner_filter


class ProfileForm(forms.ModelForm):
    cover = forms.ChoiceField(choices=Profile.Cover.choices, required=False)

    def clean_cover(self):
        # Older profile pages can still submit a photo without a cover.
        return self.cleaned_data["cover"] or self.instance.cover

    photo = forms.FileField(required=False, widget=forms.FileInput(attrs={"accept": "image/jpeg,image/png,image/webp"}))
    remove = forms.BooleanField(required=False, label="Remove current photo")

    class Meta:
        model = Profile
        fields = ("display_name", "period", "cover")
        labels = {"period": "Default progress view"}
        widgets = {"display_name": forms.TextInput(attrs={"placeholder": "Use my username"})}

    def clean_photo(self):
        upload = self.cleaned_data["photo"]
        if not upload:
            return None
        if upload.size > 5 * 1024 * 1024:
            raise forms.ValidationError("Choose a photo smaller than 5 MB.")
        from PIL import Image, ImageOps
        try:
            with Image.open(upload, formats=["JPEG", "PNG", "WEBP"]) as image:
                if image.width * image.height > 25000000:
                    raise forms.ValidationError("Choose a photo under 25 megapixels.")
                avatar = ImageOps.fit(ImageOps.exif_transpose(image).convert("RGB"), (256, 256))
                output = BytesIO()
                avatar.save(output, "JPEG", quality=88)
                return output.getvalue()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            raise forms.ValidationError("Choose a valid JPG, PNG or WebP photo.")


@never_cache
@login_required
def avatar(request):
    profile = get_object_or_404(Profile, user=request.user)
    if not profile.avatar:
        raise Http404
    return HttpResponse(bytes(profile.avatar), content_type="image/jpeg")


@never_cache
@login_required
@require_http_methods(["GET", "POST"])
def settings_page(request):
    profile = getattr(request.user, "profile", None) or Profile(user=request.user)
    form = ProfileForm(request.POST, request.FILES, instance=profile) if request.method == "POST" else ProfileForm(instance=profile)
    if form.is_valid():
        if form.cleaned_data["photo"]:
            profile.avatar = form.cleaned_data["photo"]
        elif form.cleaned_data["remove"]:
            profile.avatar = b""
        form.save()
        messages.success(request, "Profile saved.")
        return redirect("attendance:profile")
    return render(request, "attendance/personal.html", {"section": "profile", "form": form})


def progress_charts(user, start, end):
    length = (end - start).days + 1
    dates = [start + timedelta(days=i) for i in range(length)]
    meals = MealAttendance.objects.filter(user=user, date__range=(start, end))
    food = MealFood.objects.filter(attendance__in=meals)
    activities = WorkoutActivity.objects.filter(session__user=user, session__date__range=(start, end))
    charts = []
    def chart(title, unit, qs, day, aggregate):
        totals = dict(qs.order_by().values(day).annotate(total=aggregate).values_list(day, "total"))
        maximum = max((n or 0 for n in totals.values()), default=0) or 1
        bars = []
        for d in dates:
            value = totals.get(d) or 0
            bars.append({"day": d, "value": value, "height": round(100 * value / maximum)})
        charts.append({"title": title, "unit": unit, "bars": bars, "total": sum(b["value"] for b in bars)})
    chart("Meals eaten", "meals", meals.filter(status="EATEN"), "date", Count("pk"))
    chart("Calories logged", "kcal", food, "attendance__date", Sum("calories"))
    chart("Workouts", "sessions", activities, "session__date", Count("session", distinct=True))
    chart("Running & walking", "km", activities, "session__date", Sum("distance_km"))
    return charts


@never_cache
@require_http_methods(["GET"])
def offline_history(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "login"}, status=401)
    end = timezone.localdate()
    start = end - timedelta(days=89)
    charts = progress_charts(request.user, start, end)
    return JsonResponse({
        "owner": str(request.user.pk),
        "updated": timezone.now(),
        "days": [bar["day"] for bar in charts[0]["bars"]],
        "charts": [
            {"title": chart["title"], "unit": chart["unit"],
             "values": [float(bar["value"]) for bar in chart["bars"]]}
            for chart in charts
        ],
    })


@never_cache
@login_required
def progress(request):
    profile = getattr(request.user, "profile", None)
    monthly = request.GET.get("period", getattr(profile, "period", "week")) == "month"
    length = 30 if monthly else 7
    today = timezone.localdate()
    try:
        end = date.fromisoformat(request.GET.get("date", request.GET.get("end", "")))
        if not 1901 <= end.year <= 9998:
            end = today
    except ValueError:
        end = today
    start = end - timedelta(days=length - 1)
    charts = progress_charts(request.user, start, end)
    monday = end - timedelta(days=end.weekday())
    week = [monday + timedelta(days=i) for i in range(7)]
    meal_days = set(MealAttendance.objects.filter(
        user=request.user, date__in=week, status="EATEN"
    ).values_list("date", flat=True))
    workout_days = set(WorkoutActivity.objects.filter(
        session__user=request.user, session__date__in=week
    ).values_list("session__date", flat=True))
    week_days = []
    for day in week:
        labels = []
        if day in meal_days:
            labels.append("Meals eaten")
        if day in workout_days:
            labels.append("Workout logged")
        week_days.append({
            "date": day, "iso": day.isoformat(), "weekday_short": day.strftime("%a").upper(),
            "day_number": day.day, "is_selected": day == end, "is_today": day == today,
            "dots": ["eaten" if day in meal_days else "unmarked",
                     "workout" if day in workout_days else "unmarked"],
            "dot_aria_label": ", ".join(labels) or "No meals eaten or workouts recorded",
        })
    return render(request, "attendance/personal.html", {
        "section": "progress", "charts": charts, "start": start, "end": end,
        "period": "month" if monthly else "week", "length": length,
        "selected_date": end, "week_days": week_days, "today": today, "is_today_selected": end == today,
        "previous_date": end - timedelta(days=1), "next_date": end + timedelta(days=1),
        "previous_week_iso": (end - timedelta(days=7)).isoformat(),
        "next_week_iso": (end + timedelta(days=7)).isoformat(),
        "calendar_query": "&period=month" if monthly else "&period=week",
    })


@never_cache
@require_http_methods(["GET", "POST"])
@transaction.atomic
def edit_workout(request, pk):
    sessions = WorkoutSession.objects.filter(**_get_owner_filter(request))
    if request.method == "POST":
        sessions = sessions.select_for_update()
    session = get_object_or_404(sessions, pk=pk)
    original = session.date
    post = request.POST if request.method == "POST" else None
    form = SessionEdit(post, instance=session)
    blocks = []
    forms_to_save = [form]
    for activity in session.activities.prefetch_related("sets", "laps"):
        strength = activity.kind == "STRENGTH"
        rows = []
        if strength:
            for item in activity.sets.all():
                rows.append((f"Set {item.set_number}", SetEdit(post, instance=item, prefix=f"set-{item.pk}")))
            header = LiftEdit(post, instance=activity, prefix=f"lift-{activity.pk}")
        else:
            for index, item in enumerate(activity.laps.all(), 1):
                label = "Distance" if item.prior_total else f"Lap {index}"
                rows.append((label, LapEdit(post, instance=item, prefix=f"lap-{item.pk}")))
            header = None if rows else CardioEdit(post, instance=activity, prefix=f"cardio-{activity.pk}")
        if header is not None:
            forms_to_save.append(header)
        forms_to_save.extend(row for label, row in rows)
        blocks.append((activity, header, rows))
    if post is not None and all([entry.is_valid() for entry in forms_to_save]):
        for activity, header, rows in blocks:
            if activity.kind != "STRENGTH" and rows:
                seconds = sum(row.cleaned_data["seconds"] for _, row in rows)
                distance = sum(row.cleaned_data["distance_km"] for _, row in rows)
                if seconds > 86400 or distance > 99999:
                    form.add_error(None, "Keep each activity within 24 hours and 99,999 km.")
                    break
                activity.distance_km = distance
                activity.duration_minutes = seconds // 60
                forms_to_save.append(activity)
        if not form.errors:
            for entry in forms_to_save:
                entry.save()
            messages.success(request, "Workout updated.")
            return redirect(f"{reverse('attendance:workouts')}?date={session.date.isoformat()}#session-{pk}")
    return render(request, "attendance/personal.html", {
        "section": "workouts", "form": form, "blocks": blocks, "original": original, "pk": pk,
    })


class SessionEdit(forms.ModelForm):
    class Meta:
        model = WorkoutSession
        fields = ("title", "date", "notes")
        widgets = {"date": forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
                   "notes": forms.Textarea(attrs={"rows": 2})}


LiftEdit = forms.modelform_factory(WorkoutActivity, fields=["name"])
class CardioEdit(forms.ModelForm):
    distance_km = forms.DecimalField(min_value=0, max_digits=7, decimal_places=2)
    duration_minutes = forms.IntegerField(min_value=1, max_value=1440)

    class Meta:
        model = WorkoutActivity
        fields = ("distance_km", "duration_minutes")


SetEdit = forms.modelform_factory(WorkoutSet, fields=["weight_kg", "reps"])
LapEdit = forms.modelform_factory(WorkoutLap, fields=["distance_km", "seconds"])
