from django.urls import path
from django.views.decorators.cache import never_cache
from django.views.generic import TemplateView
from . import views
from . import offline_entries, personal, sync
from .friends import friends
from .menu_access import photo

app_name = "attendance"
urlpatterns = [
    path("sw.js", never_cache(TemplateView.as_view(
        template_name="attendance/sw.js", content_type="text/javascript",
    )), name="service_worker"),
    path("profile/", personal.settings_page, name="profile"),
    path("profile/avatar/", personal.avatar, name="avatar"),
    path("progress/", personal.progress, name="progress"),
    path("offline/history/", personal.offline_history, name="offline_history"),
    path("workouts/<int:pk>/edit/", personal.edit_workout, name="edit_workout"),
    path("friends/", friends, name="friends"),
    path("", views.dashboard, name="dashboard"),
    path("signup/", views.signup_view, name="signup"),
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("offline/entries/", offline_entries.sync_entry, name="sync_entry"),
    path("offline/foods/", offline_entries.food_catalog, name="food_catalog"),
    path("attendance/sync/", sync.sync_attendance, name="sync_attendance"),
    path("attendance/update/", views.update_attendance, name="update"),
    path("attendance/<int:attendance_id>/foods/", views.meal_foods, name="meal_foods"),
    path("food/<int:food_id>/delete/", views.delete_food, name="delete_food"),
    path("menu/", views.weekly_menu, name="weekly_menu"),
    path("menu/<int:pk>/photo/", photo, name="menu_photo"),
    path("nutrition/lookup/", views.nutrition_lookup, name="nutrition_lookup"),
    path("nutrition/analyze-photo/", views.analyze_photo, name="analyze_photo"),
    path("attendance/<int:attendance_id>/add-bulk-foods/", views.add_bulk_foods, name="add_bulk_foods"),
    path("workouts/", views.workouts, name="workouts"),
    path("nutrition/goal/", views.update_calorie_goal, name="update_calorie_goal"),
]
