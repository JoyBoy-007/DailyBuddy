from django.contrib import admin

from .models import (
    MealAttendance, MealFood, NutritionFood, NutritionGoal, WeeklyMenu, WeeklyMenuEntry,
    WorkoutActivity, WorkoutSession, WorkoutSet,
)


class MealFoodInline(admin.TabularInline):
    model = MealFood
    extra = 0


@admin.register(MealAttendance)
class MealAttendanceAdmin(admin.ModelAdmin):
    list_display = ("date", "meal", "status", "updated_at")
    list_filter = ("date", "meal", "status")
    date_hierarchy = "date"
    ordering = ("-date", "meal")
    inlines = (MealFoodInline,)


@admin.register(MealFood)
class MealFoodAdmin(admin.ModelAdmin):
    list_display = ("name", "attendance", "serving", "calories", "protein_g", "carbs_g", "fat_g")
    list_filter = ("attendance__date", "attendance__meal")
    search_fields = ("name",)


class WeeklyMenuEntryInline(admin.TabularInline):
    model = WeeklyMenuEntry
    extra = 0


@admin.register(WeeklyMenu)
class WeeklyMenuAdmin(admin.ModelAdmin):
    list_display = ("week_start", "user", "group", "updated_at")
    ordering = ("-week_start",)
    inlines = (WeeklyMenuEntryInline,)


@admin.register(NutritionFood)
class NutritionFoodAdmin(admin.ModelAdmin):
    list_display = ("name", "calories", "protein_g", "carbs_g", "fat_g", "serving_unit", "serving_grams")
    search_fields = ("name", "aliases")
    ordering = ("name",)


@admin.register(NutritionGoal)
class NutritionGoalAdmin(admin.ModelAdmin):
    list_display = ("user", "session_key", "calorie_target", "updated_at")
    search_fields = ("user__username",)


class WorkoutSetInline(admin.TabularInline):
    model = WorkoutSet
    extra = 0


class WorkoutActivityInline(admin.TabularInline):
    model = WorkoutActivity
    extra = 0


@admin.register(WorkoutSession)
class WorkoutSessionAdmin(admin.ModelAdmin):
    list_display = ("date", "title", "user", "created_at")
    list_filter = ("date",)
    search_fields = ("title", "user__username")
    date_hierarchy = "date"
    inlines = (WorkoutActivityInline,)


@admin.register(WorkoutActivity)
class WorkoutActivityAdmin(admin.ModelAdmin):
    list_display = ("name", "kind", "session", "distance_km", "duration_minutes")
    list_filter = ("kind", "session__date")
    search_fields = ("name", "session__title")
    inlines = (WorkoutSetInline,)
