from decimal import Decimal
import secrets
from pathlib import Path

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models


class MealAttendance(models.Model):
    class Meal(models.TextChoices):
        BREAKFAST = "BREAKFAST", "Breakfast"
        LUNCH = "LUNCH", "Lunch"
        SNACKS = "SNACKS", "Snacks"
        DINNER = "DINNER", "Dinner"

    class Status(models.TextChoices):
        EATEN = "EATEN", "Eaten"
        SKIPPED = "SKIPPED", "Skipped"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="meal_attendances",
    )
    session_key = models.CharField(max_length=40, blank=True, null=True, db_index=True)
    date = models.DateField()
    meal = models.CharField(max_length=12, choices=Meal.choices)
    status = models.CharField(max_length=8, choices=Status.choices)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["date", "meal"]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "date", "meal"],
                condition=models.Q(user__isnull=False),
                name="unique_user_meal_attendance_per_day",
            ),
            models.UniqueConstraint(
                fields=["session_key", "date", "meal"],
                condition=models.Q(user__isnull=True, session_key__isnull=False),
                name="unique_guest_meal_attendance_per_day",
            ),
        ]

    def __str__(self):
        return f"{self.get_meal_display()} — {self.date}: {self.get_status_display()}"


class MealFood(models.Model):
    menu_servings = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    attendance = models.ForeignKey(
        MealAttendance, related_name="foods", on_delete=models.CASCADE
    )
    name = models.CharField(max_length=100)
    serving = models.CharField(
        max_length=60, blank=True, help_text="For example: 1 cup or 150 g"
    )
    calories = models.DecimalField(
        max_digits=8, decimal_places=2, default=Decimal("0"), blank=True,
        validators=[MinValueValidator(0)],
    )
    protein_g = models.DecimalField(
        "protein (g)", max_digits=8, decimal_places=2, default=Decimal("0"), blank=True,
        validators=[MinValueValidator(0)],
    )
    carbs_g = models.DecimalField(
        "carbohydrates (g)", max_digits=8, decimal_places=2, default=Decimal("0"), blank=True,
        validators=[MinValueValidator(0)],
    )
    fat_g = models.DecimalField(
        "fat (g)", max_digits=8, decimal_places=2, default=Decimal("0"), blank=True,
        validators=[MinValueValidator(0)],
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "food detail"
        verbose_name_plural = "food details"

    def __str__(self):
        return f"{self.name} — {self.attendance.get_meal_display()} on {self.attendance.date}"


def validate_menu_image(upload):
    allowed_types = {
        ".jpg": (b"\xff\xd8\xff",),
        ".jpeg": (b"\xff\xd8\xff",),
        ".png": (b"\x89PNG\r\n\x1a\n",),
        ".webp": (b"RIFF",),
    }
    suffix = Path(upload.name).suffix.lower()
    if suffix not in allowed_types:
        raise ValidationError("Upload a JPG, PNG, or WebP image.")
    if upload.size > 10 * 1024 * 1024:
        raise ValidationError("Choose an image smaller than 10 MB.")
    header = upload.read(12)
    upload.seek(0)
    if not any(header.startswith(signature) for signature in allowed_types[suffix]):
        raise ValidationError("The file contents do not match a supported image type.")
    if suffix == ".webp" and header[8:12] != b"WEBP":
        raise ValidationError("The file contents do not match a supported image type.")


def new_invite_code():
    return secrets.token_hex(8).upper()


class MessGroup(models.Model):
    name = models.CharField(max_length=80)
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    code = models.CharField(max_length=16, unique=True, default=new_invite_code)
    active = models.BooleanField(default=True)

    def __str__(self):
        return self.name


class MessMembership(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    group = models.ForeignKey(MessGroup, related_name="members", on_delete=models.CASCADE)


class WeeklyMenu(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE)
    group = models.ForeignKey(MessGroup, null=True, blank=True, on_delete=models.CASCADE)
    session_key = models.CharField(max_length=40, null=True, blank=True, editable=False)
    week_start = models.DateField(help_text="Monday of this menu week")
    photo = models.FileField(upload_to="menus/%Y/%m/", validators=[validate_menu_image], blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-week_start"]
        constraints = [
            models.UniqueConstraint(fields=["user", "week_start"], name="weekly_menu_user"),
            models.UniqueConstraint(fields=["group", "week_start"], name="weekly_menu_group"),
            models.UniqueConstraint(fields=["session_key", "week_start"], name="weekly_menu_guest"),
            # All-null historical menus have unknown ownership and stay unassigned.
            models.CheckConstraint(
                condition=(models.Q(group__isnull=True, session_key__isnull=True)
                           | models.Q(user__isnull=True, session_key__isnull=True)
                           | models.Q(user__isnull=True, group__isnull=True)),
                name="weekly_menu_single_owner",
            ),
        ]

    def __str__(self):
        return f"Menu for week of {self.week_start}"


class WeeklyMenuEntry(models.Model):
    class Day(models.IntegerChoices):
        MONDAY = 0, "Monday"
        TUESDAY = 1, "Tuesday"
        WEDNESDAY = 2, "Wednesday"
        THURSDAY = 3, "Thursday"
        FRIDAY = 4, "Friday"
        SATURDAY = 5, "Saturday"
        SUNDAY = 6, "Sunday"

    menu = models.ForeignKey(WeeklyMenu, related_name="entries", on_delete=models.CASCADE)
    day_of_week = models.PositiveSmallIntegerField(choices=Day.choices)
    meal = models.CharField(max_length=12, choices=MealAttendance.Meal.choices)
    dishes = models.CharField(max_length=600, blank=True)

    class Meta:
        ordering = ["day_of_week", "meal"]
        constraints = [
            models.UniqueConstraint(
                fields=["menu", "day_of_week", "meal"],
                name="unique_weekly_menu_day_meal",
            )
        ]

    def __str__(self):
        return f"{self.get_day_of_week_display()} {self.get_meal_display()}: {self.dishes}"


class NutritionFood(models.Model):
    """Local nutrition reference values; macros are stored per 100 grams."""

    name = models.CharField(max_length=100, unique=True)
    aliases = models.CharField(max_length=300, blank=True)
    calories = models.DecimalField(max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])
    protein_g = models.DecimalField("protein (g)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])
    carbs_g = models.DecimalField("carbohydrates (g)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])
    fat_g = models.DecimalField("fat (g)", max_digits=8, decimal_places=2, validators=[MinValueValidator(0)])
    serving_unit = models.CharField(max_length=24, default="serving")
    serving_grams = models.DecimalField(max_digits=7, decimal_places=2, default=Decimal("100"), validators=[MinValueValidator(Decimal("0.01"))])

    class Meta:
        ordering = ["name"]
        verbose_name = "local nutrition food"
        verbose_name_plural = "local nutrition foods"

    def __str__(self):
        return self.name


class NutritionGoal(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="nutrition_goals",
    )
    session_key = models.CharField(max_length=40, blank=True, null=True, db_index=True)
    calorie_target = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["user"], condition=models.Q(user__isnull=False),
                name="unique_user_nutrition_goal",
            ),
            models.UniqueConstraint(
                fields=["session_key"],
                condition=models.Q(user__isnull=True, session_key__isnull=False),
                name="unique_guest_nutrition_goal",
            ),
        ]

    def __str__(self):
        owner = self.user.username if self.user_id else "Guest"
        return f"{owner}: {self.calorie_target} kcal/day"


class WorkoutSession(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="workout_sessions",
    )
    session_key = models.CharField(max_length=40, blank=True, null=True, db_index=True)
    date = models.DateField()
    title = models.CharField(max_length=120, default="Workout")
    notes = models.CharField(max_length=600, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.title} — {self.date}"


class WorkoutActivity(models.Model):
    class Kind(models.TextChoices):
        STRENGTH = "STRENGTH", "Strength"
        RUNNING = "RUNNING", "Running"
        WALKING = "WALKING", "Walking"

    session = models.ForeignKey(WorkoutSession, related_name="activities", on_delete=models.CASCADE)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    name = models.CharField(max_length=100)
    distance_km = models.DecimalField(
        max_digits=7, decimal_places=2, null=True, blank=True,
        validators=[MinValueValidator(0)],
    )
    duration_minutes = models.PositiveSmallIntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]

    @property
    def elapsed(self):
        laps = list(self.laps.all())
        seconds = sum(lap.seconds for lap in laps) if laps else (self.duration_minutes or 0) * 60
        return f"{seconds // 60}:{seconds % 60:02d}"

    @property
    def total_reps(self):
        return sum(row.reps for row in self.sets.all())

    def __str__(self):
        return f"{self.name} — {self.session.title}"


class WorkoutLap(models.Model):
    activity = models.ForeignKey(WorkoutActivity, related_name="laps", on_delete=models.CASCADE)
    distance_km = models.DecimalField(max_digits=7, decimal_places=2, validators=[MinValueValidator(0)])
    seconds = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    prior_total = models.BooleanField(default=False)

    class Meta:
        ordering = ["id"]

    @property
    def elapsed(self):
        minutes, seconds = divmod(self.seconds, 60)
        return f"{minutes}:{seconds:02d}"


class WorkoutSet(models.Model):
    activity = models.ForeignKey(WorkoutActivity, related_name="sets", on_delete=models.CASCADE)
    set_number = models.PositiveSmallIntegerField()
    reps = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])
    weight_kg = models.DecimalField(
        max_digits=7, decimal_places=2, validators=[MinValueValidator(0)]
    )

    class Meta:
        ordering = ["set_number"]
        constraints = [
            models.UniqueConstraint(
                fields=["activity", "set_number"], name="unique_workout_activity_set"
            )
        ]

    def __str__(self):
        return f"Set {self.set_number}: {self.weight_kg} kg × {self.reps}"


class Friendship(models.Model):
    # Canonical order prevents duplicate requests in either direction.
    lower = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    higher = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    sent_by_lower = models.BooleanField()
    accepted = models.BooleanField(default=False)

    class Meta:
        constraints = [
            models.CheckConstraint(condition=models.Q(lower__lt=models.F("higher")), name="ordered_friend_pair"),
            models.UniqueConstraint(fields=["lower", "higher"], name="unique_friend_pair"),
        ]


class Profile(models.Model):
    class Cover(models.TextChoices):
        MOUNTAINS = "mountains", "Mountains"
        COAST = "coast", "Beach"
        FOREST = "forest", "Forest"
        CITY = "city", "Skyline"
        TRACK = "track", "Track"
        ORBIT = "orbit", "Orbit"

    cover = models.CharField(max_length=16, choices=Cover.choices, default=Cover.MOUNTAINS)
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    display_name = models.CharField(max_length=40, blank=True)
    avatar = models.BinaryField(blank=True, default=bytes)
    period = models.CharField(max_length=5, choices=[("week", "Weekly"), ("month", "Monthly")], default="week")

class OfflineReceipt(models.Model):
    """Keep a retry from recreating even a subsequently deleted log."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    entry_id = models.UUIDField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "entry_id"], name="unique_offline_entry"),
        ]
