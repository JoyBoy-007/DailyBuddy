from django.contrib import admin
from django.urls import include, path
from django.db import DatabaseError, connection
from django.http import HttpResponse
from django.views.decorators.cache import never_cache


@never_cache
def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
    except DatabaseError:
        return HttpResponse("Unavailable", status=503)
    return HttpResponse("OK")

urlpatterns = [
    path("health/", health),
    path("admin/", admin.site.urls),
    path("", include("attendance.urls")),
]

# Menu uploads are served only through the access-controlled menu_photo view.
