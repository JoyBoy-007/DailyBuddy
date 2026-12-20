from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.forms import AuthenticationForm, UserCreationForm

from .models import MealFood, WeeklyMenu, WorkoutActivity

User = get_user_model()


class SignUpForm(UserCreationForm):
    email = forms.EmailField(
        required=True,
        label="Email address",
        widget=forms.EmailInput(attrs={"placeholder": "e.g. name@college.edu"}),
    )

    class Meta(UserCreationForm.Meta):
        model = User
        fields = ("username", "email")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].widget.attrs.update({"placeholder": "Choose a username"})
        if "password1" in self.fields:
            self.fields["password1"].widget.attrs.update({"placeholder": "Enter password"})
        if "password2" in self.fields:
            self.fields["password2"].widget.attrs.update({"placeholder": "Confirm password"})

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        if User._default_manager.filter(email__iexact=email).exists():
            raise forms.ValidationError("An account with this email address already exists. Sign in instead.")
        return email


class LoginForm(AuthenticationForm):
    username = forms.CharField(
        label="Email or username",
        widget=forms.TextInput(attrs={"placeholder": "Your email or username"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["username"].widget.attrs.update({
            "placeholder": "Your email or username",
            "autofocus": True,
        })
        self.fields["password"].widget.attrs.update({
            "placeholder": "Your password",
        })

    def clean(self):
        username = self.cleaned_data.get("username")
        password = self.cleaned_data.get("password")
        if username and "@" in username:
            users = User._default_manager.filter(email__iexact=username.strip())
            if users.count() == 1:
                self.cleaned_data["username"] = users.first().get_username()
            elif users.count() > 1:
                raise forms.ValidationError("More than one account uses this email. Sign in with your username.")
        return super().clean()


class MealFoodForm(forms.ModelForm):
    class Meta:
        model = MealFood
        fields = ("name", "serving", "calories", "protein_g", "carbs_g", "fat_g")
        labels = {
            "name": "Food name",
            "serving": "Portion",
            "calories": "Calories (kcal)",
            "protein_g": "Protein (g)",
            "carbs_g": "Carbs (g)",
            "fat_g": "Fat (g)",
        }
        widgets = {
            "name": forms.TextInput(attrs={"placeholder": "e.g. Dal"}),
            "serving": forms.TextInput(attrs={"placeholder": "e.g. 1 bowl"}),
            "calories": forms.NumberInput(attrs={"min": "0", "step": "0.1"}),
            "protein_g": forms.NumberInput(attrs={"min": "0", "step": "0.1"}),
            "carbs_g": forms.NumberInput(attrs={"min": "0", "step": "0.1"}),
            "fat_g": forms.NumberInput(attrs={"min": "0", "step": "0.1"}),
        }


class WeeklyMenuPhotoForm(forms.ModelForm):
    class Meta:
        model = WeeklyMenu
        fields = ("photo",)
        widgets = {
            "photo": forms.ClearableFileInput(
                attrs={"accept": "image/jpeg,image/png,image/webp"}
            )
        }


class WorkoutSessionForm(forms.Form):
    kind = forms.ChoiceField(required=False, choices=WorkoutActivity.Kind.choices)
    date = forms.DateField(widget=forms.DateInput(attrs={"type": "date"}))
    title = forms.CharField(max_length=120, initial="Workout", widget=forms.TextInput(
        attrs={"placeholder": "e.g. Upper body"}
    ))
    notes = forms.CharField(required=False, max_length=600, widget=forms.Textarea(
        attrs={"placeholder": "Goals, warm-up or how you felt", "rows": 2}
    ))


class SetValuesForm(forms.Form):
    weight_kg = forms.DecimalField(
        min_value=0, max_digits=7, decimal_places=2, label="Weight (kg)",
        widget=forms.NumberInput(attrs={"min": "0", "step": "0.25", "placeholder": "0"}),
    )
    reps = forms.IntegerField(
        min_value=1, max_value=999, label="Reps",
        widget=forms.NumberInput(attrs={"min": "1", "placeholder": "8"}),
    )


class WorkoutSetForm(SetValuesForm):
    set_count = forms.IntegerField(min_value=1, max_value=100, initial=1, required=False)

    @property
    def rows(self):
        if not self.is_bound:
            return [{}]
        def values(key):
            if hasattr(self.data, "getlist"):
                return self.data.getlist(key)
            return [self.data.get(key, "")]

        weights, reps = values("weight_kg"), values("reps")
        size = max(len(weights), len(reps), 1)
        return [
            {"weight_kg": weights[i] if i < len(weights) else "",
             "reps": reps[i] if i < len(reps) else ""}
            for i in range(size)
        ]

    def clean(self):
        data = super().clean()
        rows = self.rows
        if len(rows) > 100:
            raise forms.ValidationError("Enter up to 100 sets at a time.")
        sets = []
        for i, row in enumerate(rows, 1):
            values = SetValuesForm(row)
            if not values.is_valid():
                raise forms.ValidationError(f"Check set {i}. Enter a non-negative weight and 1–999 reps.")
            sets.append(values.cleaned_data)
        # Older clients submit one weight and rep pair with a repeat count.
        data["sets"] = sets * (data.get("set_count") or 1) if len(sets) == 1 else sets
        return data


class StrengthActivityForm(WorkoutSetForm):
    name = forms.CharField(max_length=100, label="Exercise", widget=forms.TextInput(
        attrs={"placeholder": "e.g. Bench press"}
    ))


class LapForm(forms.Form):
    lap_count = forms.IntegerField(min_value=1, max_value=100, initial=1, required=False)
    distance_km = forms.DecimalField(
        min_value=0, max_digits=7, decimal_places=2, label="Distance (km)",
        widget=forms.NumberInput(attrs={"min": "0", "step": "0.01", "placeholder": "e.g. 3.5"}),
    )
    duration_minutes = forms.IntegerField(
        min_value=0, max_value=1440, required=False, label="Minutes",
        widget=forms.NumberInput(attrs={"placeholder": "0"}),
    )
    duration_seconds = forms.IntegerField(min_value=0, max_value=59, required=False,
                                         widget=forms.NumberInput(attrs={"placeholder": "00"}))

    def clean(self):
        data = super().clean()
        count = data.get("lap_count") or 1
        seconds = (data.get("duration_minutes") or 0) * 60 + (data.get("duration_seconds") or 0)
        if not seconds or seconds * count > 86400:
            raise forms.ValidationError("Enter a positive time and up to 24 hours total.")
        if (data.get("distance_km") or 0) * count > 99999:
            raise forms.ValidationError("Total distance must be at most 99,999 km.")
        data["seconds"] = seconds
        return data


class CardioActivityForm(LapForm):
    tracking = forms.ChoiceField(choices=(("distance", "Distance"), ("laps", "Laps")), required=False)

    def clean_lap_count(self):
        if self.data.get("tracking") == "distance":
            return 1
        return self.cleaned_data["lap_count"]

    kind = forms.ChoiceField(choices=(
        (WorkoutActivity.Kind.RUNNING, "Running"),
        (WorkoutActivity.Kind.WALKING, "Walking"),
    ))


class NutritionGoalForm(forms.Form):
    calorie_target = forms.IntegerField(
        min_value=1,
        max_value=10000,
        label="Calories per day",
        widget=forms.NumberInput(attrs={
            "min": "1", "max": "10000", "step": "50", "placeholder": "e.g. 2200"
        }),
    )
