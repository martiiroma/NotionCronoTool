"""Check, change and safely save the weekly plan (config/plan.toml).

Used by the "Configuració del pla setmanal" tab. The plan is a dictionary in
the layout returned by plan_config.normalize_plan().
"""

import copy
import hashlib
import math
import os
import re
import tomllib
from datetime import date, timedelta
from pathlib import Path

from plan_config import CONFIG_PATH, normalize_plan

BACKUP_NAME = "plan.backup.toml"
OTHERS_GROUP = "Altres"  # shown by the weekly view for blocks in no group: reserved
HOURS_IN_A_WEEK = 168
BARE_KEY = re.compile(r"^[A-Za-z0-9_-]+$")


class PlanConflict(Exception):
    """plan.toml changed on disk after the page read it."""


class PlanInvalid(Exception):
    """The plan has errors and cannot be saved."""

    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors))
        self.errors = errors


# ---------- Reading ----------

def fingerprint(content: bytes) -> str:
    """A short code that changes whenever the file content changes."""
    return hashlib.sha256(content).hexdigest()


def read_plan_file(path: Path = CONFIG_PATH) -> tuple[dict, str]:
    """Return (the plan in the current layout, the fingerprint of the file)."""
    content = path.read_bytes()
    return normalize_plan(tomllib.loads(content.decode("utf-8"))), fingerprint(content)


def plan_from_page(data: dict, saved: dict) -> dict:
    """Build a plan from what the page sent.

    [app] always comes from the saved file: it is not edited from the tab.
    A group without a floor has no "floor" key, as in the file.
    """
    plan = normalize_plan({**data, "week_types": data.get("week_types", {})})
    plan["app"] = saved["app"]
    for group in plan["groups"].values():
        if group.get("floor") is None:
            group.pop("floor", None)
    plan["floors"] = {name: floors for name, floors in plan["floors"].items() if floors}
    return plan


# ---------- Checking ----------

def validate_plan(plan: dict) -> list[str]:
    """Return the errors that prevent saving (in Catalan). Empty list: all good."""
    errors = []
    errors += _week_type_errors(plan)
    errors += _floor_errors(plan)
    errors += _date_errors(plan, "calendar", "Calendari")
    errors += _date_errors(plan, "default_history", "Historial del tipus per defecte")
    errors += _group_errors(plan)
    return errors


def _week_type_errors(plan: dict) -> list[str]:
    errors = []
    types = plan["week_types"]
    if not types:
        return ["Hi ha d'haver almenys un tipus de setmana."]
    default = plan["plan"]["default_week_type"]
    if default not in types:
        errors.append(f"El tipus per defecte «{default}» no existeix.")
    for name, hours in types.items():
        if not name.strip():
            errors.append("Un tipus de setmana no té nom.")
        for block, value in hours.items():
            if not _is_hours(value):
                errors.append(f"«{name}»: les hores de «{block}» han de ser un número igual o més gran que 0.")
        if all(_is_hours(value) for value in hours.values()) and sum(hours.values()) > HOURS_IN_A_WEEK:
            errors.append(f"«{name}»: el total passa de {HOURS_IN_A_WEEK} h, les hores d'una setmana.")
    return errors


def _floor_errors(plan: dict) -> list[str]:
    """Floors of a week type: the type and the group must exist; the floor is >= 0."""
    errors = []
    for type_name, floors in plan["floors"].items():
        if type_name not in plan["week_types"]:
            errors.append(f"Terres: el tipus «{type_name}» no existeix.")
        for group, value in floors.items():
            if group not in plan["groups"]:
                errors.append(f"«{type_name}»: el grup «{group}» del terra no existeix.")
            if not _is_hours(value):
                errors.append(f"«{type_name}»: el terra de «{group}» ha de ser un número igual o més gran que 0.")
    return errors


def _date_errors(plan: dict, section: str, label: str) -> list[str]:
    errors = []
    for key, type_name in plan[section].items():
        if not _is_monday(key):
            errors.append(f"{label}: «{key}» no és un dilluns amb format AAAA-MM-DD.")
        if type_name not in plan["week_types"]:
            errors.append(f"{label}: el tipus «{type_name}» no existeix.")
    return errors


def _group_errors(plan: dict) -> list[str]:
    errors = []
    owner: dict[str, str] = {}
    for name, group in plan["groups"].items():
        if not name.strip():
            errors.append("Un grup no té nom.")
        if name.strip().casefold() == OTHERS_GROUP.casefold():
            errors.append(f"El nom «{OTHERS_GROUP}» està reservat per als blocs sense grup.")
        if not isinstance(group.get("blocks", []), list):
            errors.append(f"Grup «{name}»: la llista de blocs no és vàlida.")
            continue
        floor = group.get("floor")
        if floor is not None and not _is_hours(floor):
            errors.append(f"Grup «{name}»: el terra ha de ser un número igual o més gran que 0.")
        for block in group.get("blocks", []):
            if block in owner:
                errors.append(f"El bloc «{block}» és a dos grups: «{owner[block]}» i «{name}».")
            owner[block] = name
    return errors


def _is_hours(value) -> bool:
    """A real number (not True/False), finite and not negative."""
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value >= 0
    )


def _is_monday(text: str) -> bool:
    try:
        return date.fromisoformat(text).weekday() == 0 and len(text) == 10
    except ValueError:
        return False


def unknown_blocks(plan: dict, notion_blocks: list[str]) -> list[str]:
    """Blocks used by the plan (hours or groups) that are not options of "Bloc" in Notion."""
    used = []
    for hours in plan["week_types"].values():
        used += list(hours)
    for group in plan["groups"].values():
        used += group.get("blocks", [])
    return [block for block in dict.fromkeys(used) if block not in notion_blocks]


# ---------- "Apply the changes only from this Monday on" ----------

def apply_from(saved: dict, edited: dict, previous: str, current: str, monday: date) -> dict:
    """Keep the saved hours (and floors) of a week type for the weeks before `monday`.

    saved: the plan as it is on disk. edited: the plan the user wants to save.
    previous / current: the type's name in each (the same unless renamed).
    The old hours are kept in a copy, "Name (fins al dd/mm/aaaa)", assigned to the
    past weeks that used the type. If no past week used it, nothing is added.
    """
    if monday.weekday() != 0:
        raise PlanInvalid([f"«A partir de» ha de ser un dilluns ({monday:%d/%m/%Y} no ho és)."])
    plan = copy.deepcopy(edited)
    old_hours = saved["week_types"].get(previous)
    if old_hours is None:
        return plan
    key = monday.isoformat()
    copy_name = _unique_name(f"{previous} (fins al {monday - timedelta(days=1):%d/%m/%Y})", plan["week_types"])
    used = False

    for week, type_name in plan["calendar"].items():
        if week < key and type_name == current:
            plan["calendar"][week] = copy_name
            used = True
    for change, type_name in plan["default_history"].items():
        if change <= key and type_name == current:
            plan["default_history"][change] = copy_name
            used = True
    if saved["plan"]["default_week_type"] == previous and _default_was_in_force_before(plan, key):
        plan["default_history"][key] = copy_name
        used = True

    if used:
        plan["week_types"][copy_name] = dict(old_hours)
        # Only the floors of groups that still exist (a group may have been renamed or deleted).
        old_floors = {group: value for group, value in saved["floors"].get(previous, {}).items()
                      if group in plan["groups"]}
        if old_floors:
            plan["floors"][copy_name] = old_floors
    return plan


def _default_was_in_force_before(plan: dict, key: str) -> bool:
    """True if some unassigned week before this Monday was using the current default.

    Weeks before an existing [default_history] date use an older type, so only
    the weeks after the last of those dates count.
    """
    return all(change < key for change in plan["default_history"])


def _unique_name(name: str, existing: dict) -> str:
    candidate, number = name, 2
    while candidate in existing:
        candidate, number = f"{name} {number}", number + 1
    return candidate


# ---------- Writing ----------

HEADER = """\
# NotionCronoTool weekly plan.
# Written by the tool ("Configuració del pla setmanal" tab). You can still edit it by hand,
# but comments added by hand are not kept the next time the tool saves it.
# Block names must match the options of the "Bloc" property in Notion exactly.
"""

APP_COMMENTS = {
    "title": "Big title on the main page.",
    "session_limit_minutes": "Maximum ACTIVE time per session, in minutes (pauses do not count).",
    "limit_message": "Message shown when a session reaches the limit.",
    "background_video": 'Background video: file name inside static/media/ (empty: plain gradient).',
}


def to_toml(plan: dict) -> str:
    """Write the plan as TOML text, with fixed explanatory comments."""
    lines = [HEADER, "[app]"]
    for name, value in plan["app"].items():
        if name in APP_COMMENTS:
            lines.append(f"# {APP_COMMENTS[name]}")
        lines.append(f"{_key(name)} = {_value(value)}")

    lines += ["", "", "# ---------- Default week type ----------",
              "# Used for every week that has no type in [calendar].", "[plan]",
              f"default_week_type = {_value(plan['plan']['default_week_type'])}"]

    lines += ["", "", "# ---------- Groups and weekly minimums (floors) ----------",
              '# Blocks that are in no group are shown under "Altres".']
    for name, group in plan["groups"].items():
        lines += ["", f"[groups.{_key(name)}]", "blocks = ["]
        lines += [f"  {_value(block)}," for block in group.get("blocks", [])]
        lines.append("]")
        if group.get("floor") is not None:
            lines.append(f"floor = {_value(group['floor'])}")

    lines += ["", "", "# ---------- Week types: planned hours per block ----------"]
    for name, hours in plan["week_types"].items():
        lines += ["", f"[week_types.{_key(name)}]"]
        lines += [f"{_key(block, always_quote=True)} = {_value(value)}" for block, value in hours.items()]

    own_floors = {name: floors for name, floors in plan["floors"].items() if floors}
    if own_floors:
        lines += ["", "", "# ---------- Floors of a week type (instead of the group's general floor) ----------"]
        for name, floors in own_floors.items():
            lines += ["", f"[floors.{_key(name)}]"]
            lines += [f"{_key(group, always_quote=True)} = {_value(value)}" for group, value in floors.items()]

    lines += ["", "", "# ---------- Calendar: week type for a given Monday (YYYY-MM-DD) ----------", "[calendar]"]
    lines += [f"{_key(week, always_quote=True)} = {_value(name)}" for week, name in sorted(plan["calendar"].items())]

    if plan["default_history"]:
        lines += ["", "", "# ---------- Earlier default types ----------",
                  "# Unassigned weeks before each Monday use this type (\"from this Monday on\" changes).",
                  "[default_history]"]
        lines += [f"{_key(week, always_quote=True)} = {_value(name)}"
                  for week, name in sorted(plan["default_history"].items())]
    return "\n".join(lines) + "\n"


def _key(name: str, always_quote: bool = False) -> str:
    if not always_quote and BARE_KEY.match(name):
        return name
    return _string(name)


def _value(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return str(int(value)) if value.is_integer() else repr(value)
    if isinstance(value, str):
        return _string(value)
    if isinstance(value, list):
        return "[" + ", ".join(_value(item) for item in value) + "]"
    raise ValueError(f"Tipus de valor no admès a plan.toml: {type(value).__name__}")


def _string(text: str) -> str:
    """A TOML basic string, with the characters that need it escaped."""
    escaped = []
    for char in text:
        if char == "\\":
            escaped.append("\\\\")
        elif char == '"':
            escaped.append('\\"')
        elif char == "\n":
            escaped.append("\\n")
        elif char == "\t":
            escaped.append("\\t")
        elif ord(char) < 0x20 or ord(char) == 0x7F:
            escaped.append(f"\\u{ord(char):04x}")
        else:
            escaped.append(char)
    return '"' + "".join(escaped) + '"'


# ---------- Saving ----------

def save_plan(plan: dict, expected_fingerprint: str, path: Path = CONFIG_PATH) -> str:
    """Save the plan safely. Returns the new fingerprint.

    1. Refuse if the file changed since the page read it (PlanConflict).
    2. Refuse if the plan has errors (PlanInvalid).
    3. Keep the previous version in plan.backup.toml.
    4. Write a temporary file and then put it in place, so the plan is never half written.
    """
    current = path.read_bytes()
    if fingerprint(current) != expected_fingerprint:
        raise PlanConflict("plan.toml ha canviat fora de l'eina.")
    errors = validate_plan(plan)
    if errors:
        raise PlanInvalid(errors)

    text = to_toml(plan)
    if normalize_plan(tomllib.loads(text)) != plan:
        raise ValueError("El pla escrit no coincideix amb el pla rebut.")  # should never happen

    content = text.encode("utf-8")
    path.with_name(BACKUP_NAME).write_bytes(current)
    temporary = path.with_name(path.name + ".tmp")
    temporary.write_bytes(content)
    os.replace(temporary, path)
    return fingerprint(content)
