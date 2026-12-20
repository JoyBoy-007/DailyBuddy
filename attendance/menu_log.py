from decimal import Decimal

from django.core.exceptions import ValidationError

from .local_nutrition import calculate_macros, NutritionLookupError
from .models import MealFood


def choices(dishes, foods):
    saved = {item.name.casefold(): item.menu_servings for item in foods}
    options = []
    seen = set()
    for name in map(str.strip, dishes.split(",")):
        key = name.casefold()
        if not key or key in seen:
            continue
        seen.add(key)
        manual = key in saved and saved[key] is None
        options.append({
            "name": name, "manual": manual, "amount": saved.get(key) or 1,
            "selected": not manual and (not any(saved.values()) or key in saved),
        })
    return options


def prepare_items(post, dishes, existing):
    if not dishes or dishes != post.get("menu_snapshot"):
        raise ValueError("The menu changed. Please review it again.")
    items = []
    missing = []
    options = choices(dishes, existing)
    for index, option in enumerate(options):
        if option["manual"]:
            continue
        if str(index) not in post.getlist("dish"):
            continue
        name = option["name"]
        raw = post.get(f"amount_{index}", "")
        try:
            amount = MealFood._meta.get_field("menu_servings").clean(raw, None)
        except ValidationError:
            amount = None
        if not amount or not Decimal("0.01") <= amount <= 50 or len(name) > 100:
            raise ValueError("Use 0.01 to 50 servings and dish names up to 100 characters.")
        if len(items) >= 20:
            raise ValueError("Select up to 20 dishes at a time.")
        try:
            result = calculate_macros(name, "" if amount == 1 else f"{amount:f} servings")
            item = MealFood(name=name, menu_servings=amount, serving=result["serving"],
                            **result["macros"])
            item.clean_fields(exclude=["attendance"])
        except (NutritionLookupError, ValidationError, ArithmeticError, ValueError):
            missing.append(name)
            item = MealFood(name=name, menu_servings=amount, serving=f"{amount:f} servings")
        items.append(item)
    if not items and not all(option["manual"] for option in options):
        raise ValueError("Select at least one dish or choose manual logging.")
    return items, missing
