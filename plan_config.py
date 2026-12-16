"""Read the user's settings from config/plan.toml.

Two layouts are understood:
- current (phase 6): [plan], [week_types], [calendar] and, optionally,
  [floors] (a floor per week type) and [default_history];
- v1: [weeks.default] plus special weeks named by their Monday.
A v1 file is converted in memory only. It is rewritten in the current layout
the first time the user saves from the configuration tab.
"""

import tomllib
from datetime import date
from pathlib import Path

CONFIG_PATH = Path(__file__).parent / "config" / "plan.toml"
DEFAULT_TYPE_NAME = "Setmana tipus"
V1_DEFAULT_WEEK = "default"


def load_plan(path: Path = CONFIG_PATH) -> dict:
    """Read plan.toml and return it in the current layout.

    The file is read on every call, so edits apply without restarting the server.
    """
    with path.open("rb") as file:
        return normalize_plan(tomllib.load(file))


def normalize_plan(raw: dict) -> dict:
    """Return the plan in the current layout, with every section present."""
    if "week_types" not in raw:
        return convert_v1(raw)
    return {
        "app": raw.get("app", {}),
        "plan": {"default_week_type": raw.get("plan", {}).get("default_week_type", "")},
        "groups": raw.get("groups", {}),
        "week_types": raw["week_types"],
        "floors": raw.get("floors", {}),
        "calendar": raw.get("calendar", {}),
        "default_history": raw.get("default_history", {}),
    }


def convert_v1(raw: dict) -> dict:
    """Convert a v1 plan: "default" becomes "Setmana tipus" and each special
    week becomes its own type ("Setmana del dd/mm/aaaa"), assigned to its Monday."""
    weeks = raw.get("weeks", {})
    week_types = {DEFAULT_TYPE_NAME: dict(weeks.get(V1_DEFAULT_WEEK, {}))}
    calendar = {}
    for monday, hours in weeks.items():
        if monday == V1_DEFAULT_WEEK:
            continue
        name = f"Setmana del {date.fromisoformat(monday):%d/%m/%Y}"
        week_types[name] = dict(hours)
        calendar[monday] = name
    return {
        "app": raw.get("app", {}),
        "plan": {"default_week_type": DEFAULT_TYPE_NAME},
        "groups": raw.get("groups", {}),
        "week_types": week_types,
        "floors": {},
        "calendar": calendar,
        "default_history": {},
    }


def week_type_for(plan: dict, monday: date) -> str:
    """The name of the week type that applies to the week starting on this Monday.

    Order: the calendar; then the default type that was in force before a
    "from this Monday on" change ([default_history]); then the current default.
    """
    key = monday.isoformat()
    if key in plan["calendar"]:
        return plan["calendar"][key]
    for change in sorted(plan["default_history"]):
        if key < change:
            return plan["default_history"][change]
    return plan["plan"]["default_week_type"]


def get_ui_config() -> dict:
    """Return only the settings that the web page needs."""
    plan = load_plan()
    settings = plan["app"]
    default_type = plan["week_types"].get(plan["plan"]["default_week_type"], {})
    return {
        "title": settings["title"],
        "limitMinutes": settings["session_limit_minutes"],
        "limitMessage": settings["limit_message"],
        "backgroundVideo": settings.get("background_video", ""),
        # Used only if Notion cannot be reached the very first time.
        "fallbackBlocks": list(default_type.keys()),
    }


def get_week_plan(monday: date) -> tuple[str, dict[str, float]]:
    """Return (name of the week type, planned hours per block) for a week."""
    plan = load_plan()
    name = week_type_for(plan, monday)
    return name, plan["week_types"].get(name, {})


def get_groups() -> dict[str, dict]:
    """Return the groups, e.g. {"PM": {"blocks": [...], "floor": 10}}."""
    return load_plan()["groups"]


def floors_for(plan: dict, type_name: str) -> dict[str, float | None]:
    """The weekly minimum of each group for a week type.

    A type can have its own floor for a group ([floors]); otherwise the
    group's general floor applies (None if the group has no floor).
    """
    own = plan["floors"].get(type_name, {})
    return {name: own.get(name, group.get("floor")) for name, group in plan["groups"].items()}


def get_week_floors(type_name: str) -> dict[str, float | None]:
    """The floors that apply to a week of this type."""
    return floors_for(load_plan(), type_name)
