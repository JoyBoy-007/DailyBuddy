from django.contrib import messages
from django.db import transaction
from django.http import FileResponse, Http404, HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from .models import MessGroup, MessMembership, WeeklyMenu, new_invite_code


def current_group(request):
    if not request.user.is_authenticated:
        return None
    return MessGroup.objects.filter(active=True, members__user=request.user).first()


def menus(request):
    group = current_group(request)
    if group:
        return WeeklyMenu.objects.filter(group=group)
    if request.user.is_authenticated:
        return WeeklyMenu.objects.filter(user=request.user)
    if not request.session.session_key:
        request.session.create()
    return WeeklyMenu.objects.filter(session_key=request.session.session_key)


@never_cache
@require_GET
def photo(request, pk):
    menu = get_object_or_404(menus(request), pk=pk)
    if not menu.photo:
        raise Http404
    try:
        return FileResponse(menu.photo.open("rb"), as_attachment=True)
    except FileNotFoundError:
        raise Http404


@transaction.atomic
def manage_group(request, action, week):
    user = request.user
    if not user.is_authenticated:
        return HttpResponseForbidden()
    group = current_group(request)
    destination = redirect(f"{request.path}?week={week.isoformat()}")
    if action in ("create_group", "join_group") and not group:
        if action == "create_group":
            name = request.POST.get("name", "").strip()
            if not 1 <= len(name) <= 80:
                messages.error(request, "Enter a group name up to 80 characters.")
                return destination
            group = MessGroup.objects.create(name=name, owner=user)
        else:
            code = request.POST.get("code", "").strip().upper()
            group = MessGroup.objects.select_for_update().filter(code=code, active=True).first()
            if not group:
                messages.error(request, "That invite code is invalid or expired.")
                return destination
        MessMembership.objects.create(user=user, group=group)
        messages.success(request, f"Now using the menu for {group.name}.")
    elif group and request.POST.get("group_id") == str(group.pk):
        group = MessGroup.objects.select_for_update().get(pk=group.pk)
        if action == "leave_group" and group.owner_id != user.pk:
            group.members.filter(user=user).delete()
        elif action == "rotate_code" and group.owner_id == user.pk:
            group.code = new_invite_code()
            group.save(update_fields=["code"])
            messages.success(request, "New code created. The old code no longer works.")
        elif action == "close_group" and group.owner_id == user.pk:
            group.active = False
            group.save(update_fields=["active"])
            group.members.all().delete()
        else:
            return HttpResponseForbidden()
    else:
        return HttpResponseForbidden()
    return destination
