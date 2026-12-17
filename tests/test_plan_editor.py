"""Automatic checks for reading, checking, changing and saving the weekly plan.

They work on copies in a temporary folder: they never touch config/plan.toml.
Run them from the project folder with:  python -m unittest -v
"""

import copy
import tempfile
import tomllib
import unittest
from datetime import date
from pathlib import Path

from plan_config import floors_for, load_plan, normalize_plan, week_type_for
from plan_editor import (
    PlanConflict,
    PlanInvalid,
    apply_from,
    fingerprint,
    plan_from_page,
    save_plan,
    to_toml,
    unknown_blocks,
    validate_plan,
)

EXAMPLE = Path(__file__).parent.parent / "config" / "plan.example.toml"

V1_PLAN = {
    "app": {"title": "Prova", "session_limit_minutes": 180, "limit_message": "Descansa 🏔️", "background_video": ""},
    "groups": {"PM": {"blocks": ["PM"], "floor": 10}},
    "weeks": {
        "default": {"PM": 10, "Python": 4.5},
        "2026-11-30": {"PM": 8, "Python": 1.5, "Formació presencial": 16},
    },
}


def sample_plan() -> dict:
    """A small plan in the current layout."""
    return {
        "app": {"title": "Prova", "session_limit_minutes": 180, "limit_message": "Hola", "background_video": ""},
        "plan": {"default_week_type": "Setmana tipus"},
        "groups": {"PM": {"blocks": ["PM"], "floor": 10}, "Dades": {"blocks": ["Python", "SQL"], "floor": 8}},
        "week_types": {
            "Setmana tipus": {"PM": 10, "Python": 4, "SQL": 3},
            "Curs": {"PM": 6, "Python": 1, "SQL": 0, "Formació": 16},
        },
        "floors": {},
        "calendar": {"2026-11-30": "Curs", "2027-01-04": "Curs"},
        "default_history": {},
    }


class V1ConversionTests(unittest.TestCase):
    def test_keeps_every_hour(self):
        plan = normalize_plan(V1_PLAN)
        self.assertEqual(plan["week_types"]["Setmana tipus"], {"PM": 10, "Python": 4.5})
        self.assertEqual(
            plan["week_types"]["Setmana del 30/11/2026"], {"PM": 8, "Python": 1.5, "Formació presencial": 16}
        )
        self.assertEqual(plan["calendar"], {"2026-11-30": "Setmana del 30/11/2026"})
        self.assertEqual(plan["plan"]["default_week_type"], "Setmana tipus")
        self.assertEqual(plan["groups"], V1_PLAN["groups"])
        self.assertEqual(plan["app"], V1_PLAN["app"])

    def test_converted_plan_is_valid(self):
        self.assertEqual(validate_plan(normalize_plan(V1_PLAN)), [])


class WeekTypeTests(unittest.TestCase):
    def test_calendar_then_default(self):
        plan = sample_plan()
        self.assertEqual(week_type_for(plan, date(2026, 11, 30)), "Curs")
        self.assertEqual(week_type_for(plan, date(2026, 12, 7)), "Setmana tipus")

    def test_default_history(self):
        plan = sample_plan()
        plan["week_types"]["Antiga"] = {"PM": 1}
        plan["week_types"]["Més antiga"] = {"PM": 2}
        plan["default_history"] = {"2026-12-14": "Antiga", "2026-11-16": "Més antiga"}
        self.assertEqual(week_type_for(plan, date(2026, 11, 9)), "Més antiga")
        self.assertEqual(week_type_for(plan, date(2026, 11, 23)), "Antiga")
        self.assertEqual(week_type_for(plan, date(2026, 12, 14)), "Setmana tipus")
        self.assertEqual(week_type_for(plan, date(2026, 11, 30)), "Curs")  # the calendar wins


class FloorTests(unittest.TestCase):
    def test_own_floor_or_general_floor(self):
        plan = sample_plan()
        plan["floors"] = {"Curs": {"PM": 0}}
        self.assertEqual(floors_for(plan, "Curs"), {"PM": 0, "Dades": 8})
        self.assertEqual(floors_for(plan, "Setmana tipus"), {"PM": 10, "Dades": 8})

    def test_group_without_floor(self):
        plan = sample_plan()
        plan["groups"]["Altres grups"] = {"blocks": []}
        self.assertIsNone(floors_for(plan, "Curs")["Altres grups"])

    def test_floor_errors(self):
        plan = sample_plan()
        plan["floors"] = {"Curs": {"PM": -1, "No existeix": 2}, "Tipus fantasma": {"PM": 1}}
        errors = " ".join(validate_plan(plan))
        self.assertIn("igual o més gran que 0", errors)
        self.assertIn("«No existeix»", errors)
        self.assertIn("«Tipus fantasma» no existeix", errors)

    def test_round_trip_with_floors(self):
        plan = sample_plan()
        plan["floors"] = {"Curs": {"PM": 0, "Dades": 2.5}}
        self.assertEqual(normalize_plan(tomllib.loads(to_toml(plan))), plan)

    def test_empty_floors_from_the_page_are_dropped(self):
        saved = sample_plan()
        sent = copy.deepcopy(saved)
        sent["floors"] = {"Curs": {}, "Setmana tipus": {"PM": 9}}
        self.assertEqual(plan_from_page(sent, saved)["floors"], {"Setmana tipus": {"PM": 9}})

    def test_apply_from_keeps_old_floors(self):
        saved = sample_plan()
        saved["floors"] = {"Curs": {"PM": 4}}
        edited = copy.deepcopy(saved)
        edited["floors"]["Curs"]["PM"] = 0
        plan = apply_from(saved, edited, "Curs", "Curs", date(2026, 12, 14))
        copy_name = "Curs (fins al 13/12/2026)"
        self.assertEqual(plan["floors"][copy_name], {"PM": 4})
        self.assertEqual(plan["floors"]["Curs"], {"PM": 0})
        self.assertEqual(validate_plan(plan), [])


class GroupChangeTests(unittest.TestCase):
    def test_apply_from_skips_floors_of_deleted_groups(self):
        saved = sample_plan()
        saved["floors"] = {"Curs": {"PM": 4, "Dades": 1}}
        edited = copy.deepcopy(saved)
        del edited["groups"]["Dades"]
        edited["floors"] = {"Curs": {"PM": 0}}
        plan = apply_from(saved, edited, "Curs", "Curs", date(2026, 12, 14))
        self.assertEqual(plan["floors"]["Curs (fins al 13/12/2026)"], {"PM": 4})
        self.assertEqual(validate_plan(plan), [])


class WriterTests(unittest.TestCase):
    def test_round_trip(self):
        plan = sample_plan()
        plan["app"]["limit_message"] = 'Cometes " i barra \\ i emoji 🏔️\nsegona línia'
        plan["week_types"]['Nom "estrany" / amb accents à'] = {"Excel/Power BI online": 2.25}
        plan["groups"]["Grup amb espais"] = {"blocks": ["Excel/Power BI online"]}
        plan["default_history"] = {"2026-12-14": "Curs"}
        self.assertEqual(normalize_plan(tomllib.loads(to_toml(plan))), plan)

    def test_example_file(self):
        plan = load_plan(EXAMPLE)
        self.assertEqual(validate_plan(plan), [])
        self.assertEqual(normalize_plan(tomllib.loads(to_toml(plan))), plan)


class ValidationTests(unittest.TestCase):
    def assert_error(self, plan, fragment):
        errors = validate_plan(plan)
        self.assertTrue(any(fragment in error for error in errors), errors)

    def test_valid_plan(self):
        self.assertEqual(validate_plan(sample_plan()), [])

    def test_negative_or_non_numeric_hours(self):
        for wrong in (-1, "3", True, float("nan")):
            plan = sample_plan()
            plan["week_types"]["Curs"]["PM"] = wrong
            self.assert_error(plan, "han de ser un número")

    def test_more_than_a_week(self):
        plan = sample_plan()
        plan["week_types"]["Curs"]["PM"] = 160
        self.assert_error(plan, "168")

    def test_dates_must_be_mondays(self):
        plan = sample_plan()
        plan["calendar"]["2026-12-01"] = "Curs"  # a Tuesday
        self.assert_error(plan, "no és un dilluns")

    def test_unknown_type(self):
        plan = sample_plan()
        plan["calendar"]["2026-12-07"] = "No existeix"
        self.assert_error(plan, "no existeix")
        plan = sample_plan()
        plan["plan"]["default_week_type"] = "No existeix"
        self.assert_error(plan, "tipus per defecte")

    def test_block_in_two_groups(self):
        plan = sample_plan()
        plan["groups"]["PM"]["blocks"].append("Python")
        self.assert_error(plan, "dos grups")

    def test_others_is_reserved(self):
        plan = sample_plan()
        plan["groups"]["altres"] = {"blocks": []}
        self.assert_error(plan, "reservat")

    def test_unknown_blocks(self):
        plan = sample_plan()
        self.assertEqual(unknown_blocks(plan, ["PM", "Python", "SQL"]), ["Formació"])


class ApplyFromTests(unittest.TestCase):
    def test_default_type_keeps_past_weeks(self):
        saved = sample_plan()
        edited = copy.deepcopy(saved)
        edited["week_types"]["Setmana tipus"]["PM"] = 12
        plan = apply_from(saved, edited, "Setmana tipus", "Setmana tipus", date(2026, 12, 14))

        copy_name = "Setmana tipus (fins al 13/12/2026)"
        self.assertEqual(plan["week_types"][copy_name], saved["week_types"]["Setmana tipus"])
        past, future = date(2026, 12, 7), date(2026, 12, 21)
        self.assertEqual(plan["week_types"][week_type_for(plan, past)]["PM"], 10)
        self.assertEqual(plan["week_types"][week_type_for(plan, future)]["PM"], 12)
        self.assertEqual(validate_plan(plan), [])

    def test_assigned_type_only_past_assignments_change(self):
        saved = sample_plan()
        edited = copy.deepcopy(saved)
        edited["week_types"]["Curs"]["PM"] = 2
        plan = apply_from(saved, edited, "Curs", "Curs", date(2026, 12, 14))

        self.assertEqual(plan["calendar"]["2026-11-30"], "Curs (fins al 13/12/2026)")
        self.assertEqual(plan["calendar"]["2027-01-04"], "Curs")
        self.assertEqual(plan["default_history"], {})  # "Curs" is not the default

    def test_renamed_type(self):
        saved = sample_plan()
        edited = copy.deepcopy(saved)
        edited["week_types"]["Curs intensiu"] = edited["week_types"].pop("Curs")
        edited["calendar"] = {week: "Curs intensiu" for week in edited["calendar"]}
        plan = apply_from(saved, edited, "Curs", "Curs intensiu", date(2026, 12, 14))
        self.assertEqual(plan["calendar"]["2026-11-30"], "Curs (fins al 13/12/2026)")
        self.assertEqual(plan["calendar"]["2027-01-04"], "Curs intensiu")

    def test_unused_type_adds_no_copy(self):
        saved = sample_plan()
        saved["calendar"] = {"2027-01-04": "Curs"}  # only a future week
        edited = copy.deepcopy(saved)
        edited["week_types"]["Curs"]["PM"] = 2
        plan = apply_from(saved, edited, "Curs", "Curs", date(2026, 12, 14))
        self.assertEqual(plan, edited)

    def test_date_must_be_a_monday(self):
        saved = sample_plan()
        with self.assertRaises(PlanInvalid):
            apply_from(saved, saved, "Curs", "Curs", date(2026, 12, 15))


class SaveTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.path = Path(self.folder.name) / "plan.toml"
        self.original = to_toml(sample_plan()).encode("utf-8")
        self.path.write_bytes(self.original)

    def tearDown(self):
        self.folder.cleanup()

    def test_save_writes_plan_and_backup(self):
        plan = sample_plan()
        plan["week_types"]["Setmana tipus"]["PM"] = 11
        new_fingerprint = save_plan(plan, fingerprint(self.original), self.path)

        self.assertEqual(load_plan(self.path), plan)
        self.assertEqual((self.path.parent / "plan.backup.toml").read_bytes(), self.original)
        self.assertEqual(new_fingerprint, fingerprint(self.path.read_bytes()))
        self.assertFalse((self.path.parent / "plan.toml.tmp").exists())

    def test_refuses_if_file_changed(self):
        expected = fingerprint(self.original)
        self.path.write_bytes(self.original + b"\n# edited by hand\n")
        with self.assertRaises(PlanConflict):
            save_plan(sample_plan(), expected, self.path)
        self.assertTrue(self.path.read_bytes().endswith(b"# edited by hand\n"))

    def test_refuses_invalid_plan(self):
        plan = sample_plan()
        plan["week_types"]["Curs"]["PM"] = -3
        with self.assertRaises(PlanInvalid):
            save_plan(plan, fingerprint(self.original), self.path)
        self.assertEqual(self.path.read_bytes(), self.original)

    def test_app_settings_always_come_from_the_file(self):
        saved = sample_plan()
        sent = copy.deepcopy(saved)
        sent["app"] = {"title": "Canviat des de la pàgina"}
        sent["groups"]["PM"]["floor"] = None
        plan = plan_from_page(sent, saved)
        self.assertEqual(plan["app"], saved["app"])
        self.assertNotIn("floor", plan["groups"]["PM"])


if __name__ == "__main__":
    unittest.main()
