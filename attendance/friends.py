from datetime import timedelta

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.db.models import Count, Q, Sum
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods

from .models import Friendship, WorkoutActivity


def invite(request):
    username = request.POST.get("username", "").strip()
    other = get_user_model().objects.filter(username=username, is_active=True).first()
    if not other or other == request.user:
        messages.error(request, "Enter another member’s exact username.")
        return
    low, high = sorted((request.user.pk, other.pk))
    _, created = Friendship.objects.get_or_create(
        lower_id=low, higher_id=high, defaults={"sent_by_lower": low == request.user.pk}
    )
    if created:
        messages.success(request, "Request sent. Sharing starts when they accept.")
    else:
        messages.info(request, "You’re already connected or have a pending request.")


def standings(members, start, today):
    totals = WorkoutActivity.objects.filter(
        session__user_id__in=members, session__date__range=(start, today)
    ).order_by().values("session__user_id").annotate(
        days=Count("session__date", distinct=True),
        sessions=Count("session_id", distinct=True),
        km=Sum("distance_km", filter=Q(kind__in=[
            WorkoutActivity.Kind.WALKING, WorkoutActivity.Kind.RUNNING
        ])),
    )
    scores = {row["session__user_id"]: row for row in totals}
    rows = []
    for pk, name in members.items():
        score = scores.get(pk, {})
        rows.append({"pk": pk, "name": name, "days": score.get("days", 0),
                     "sessions": score.get("sessions", 0), "km": score.get("km") or 0})
    rows.sort(key=lambda row: (-row["days"], row["name"].casefold()))
    for i, row in enumerate(rows):
        if i == 0 or row["days"] != rows[i - 1]["days"]:
            rank = i + 1
        row["rank"] = rank
    return rows


@never_cache
@login_required
@require_http_methods(["GET", "POST"])
def friends(request):
    me = request.user
    links = Friendship.objects.filter(Q(lower=me) | Q(higher=me))
    if request.method == "POST":
        action = request.POST.get("action")
        if action == "invite":
            invite(request)
        elif action in ("accept", "remove"):
            key = request.POST.get("link", "")
            if key.isdecimal() and len(key) <= 18:
                link = get_object_or_404(links, pk=int(key))
                if action == "remove":
                    link.delete()
                elif (link.lower_id == me.pk) != link.sent_by_lower:
                    links.filter(pk=link.pk, accepted=False).update(accepted=True)
        return redirect("attendance:friends")

    members = {me.pk: me.username}
    connections = []
    for link in links.select_related("lower", "higher"):
        lower = link.lower_id == me.pk
        other = link.higher if lower else link.lower
        if link.accepted and other.is_active:
            members[other.pk] = other.username
        connections.append({
            "id": link.pk, "name": other.username, "accepted": link.accepted,
            "incoming": lower != link.sent_by_lower and not link.accepted,
        })
    today = timezone.localdate()
    start = today - timedelta(days=today.weekday())
    return render(request, "attendance/friends.html", {
        "connections": connections, "start": start, "end": start + timedelta(days=6),
        "rows": standings(members, start, today), "segments": range(7),
    })
