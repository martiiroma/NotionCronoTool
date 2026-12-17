"""NotionCronoTool local web server.

Serves the stopwatch page and small JSON endpoints that the page calls.
"""

import os
from datetime import date
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request, url_for

from notion_api import NotionError, get_block_options, get_data_source, list_open_tasks
from plan_config import get_ui_config
from plan_editor import (
    PlanConflict,
    PlanInvalid,
    apply_from,
    plan_from_page,
    read_plan_file,
    save_plan,
    unknown_blocks,
    validate_plan,
)
from session_sender import check_sessions, count_queued, flush_queue, send_session, validate_session
from weekly_report import build_week_report

# Load NOTION_TOKEN and the data source IDs from the .env file.
load_dotenv()

app = Flask(__name__)
# Keep the order of the plan (groups, week types) in the JSON answers.
app.json.sort_keys = False

# Folders with the files of the page (code, styles, template).
PAGE_FOLDERS = [Path(app.root_path) / "static", Path(app.root_path) / "templates"]


# ---------- Versions of the page files ----------
# A browser can keep an old copy of the page files. Each file is asked for with
# its version (?v=...), so after an update a reload always gets the new one.

def file_version(filename: str) -> str:
    """Version of one file of static/: the moment it was last changed."""
    return str(int((Path(app.static_folder) / filename).stat().st_mtime))


def page_version() -> str:
    """Version of the whole page: the most recent change in static/ or templates/.

    Background videos (static/media) are left out: they do not change the code.
    """
    newest = 0.0
    for folder in PAGE_FOLDERS:
        for path in folder.rglob("*"):
            if path.is_file() and "media" not in path.relative_to(folder).parts:
                newest = max(newest, path.stat().st_mtime)
    return str(int(newest))


@app.context_processor
def page_helpers():
    """asset_url('app.js') -> /static/app.js?v=..., and the page version, for the template."""
    return {
        "asset_url": lambda filename: url_for("static", filename=filename, v=file_version(filename)),
        "page_version": page_version(),
    }


@app.route("/api/version")
def version():
    """The page compares this with the version it was loaded with, to warn about updates."""
    return jsonify(version=page_version())


@app.route("/")
def home():
    """Show the stopwatch page."""
    return render_template("index.html")


@app.route("/api/config")
def config():
    """Give the page its settings from plan.toml (limit, messages, video)."""
    return jsonify(get_ui_config())


@app.route("/api/status")
def notion_status():
    """Tell the page whether ⏱ Sessions is reachable and well formed, and give its blocks."""
    queued = count_queued()
    try:
        name, problems, blocks = check_sessions([])
    except NotionError as error:
        return jsonify(connected=False, message=f"No connectat: {error}", queued=queued, blocks=[])
    if problems:
        message = f"{name}: no s'hi enviarà res fins que ho arreglis a Notion: " + "; ".join(problems) + "."
        return jsonify(connected=False, message=message, queued=queued, blocks=blocks)
    return jsonify(connected=True, message=f"Connectat a {name}", queued=queued, blocks=blocks)


@app.route("/api/tasks")
def tasks():
    """List the open tasks of ✅ Tasques, for the task selector."""
    try:
        return jsonify(ok=True, tasks=list_open_tasks(os.getenv("NOTION_TASKS_DS_ID")))
    except NotionError as error:
        return jsonify(ok=False, message=str(error)), 502


@app.route("/api/week")
def week():
    """Planned vs actual hours for the week that contains ?start=YYYY-MM-DD (default: today)."""
    try:
        day = date.fromisoformat(request.args.get("start", "")) if request.args.get("start") else date.today()
    except ValueError:
        return jsonify(ok=False, message="La data de la setmana no és vàlida."), 400
    try:
        return jsonify(ok=True, week=build_week_report(day))
    except NotionError as error:
        return jsonify(ok=False, message=str(error)), 502


CONFLICT_MESSAGE = (
    "El pla ha canviat fora de l'eina des que has obert aquesta pestanya. "
    "Recarrega la pàgina per veure'l i torna a fer els canvis."
)


@app.get("/api/plan")
def plan_settings():
    """The weekly plan for the configuration tab, with the blocks of Notion."""
    plan, plan_fingerprint = read_plan_file()
    try:
        blocks = get_block_options(get_data_source(os.getenv("NOTION_SESSIONS_DS_ID")))
        notion_message = ""
    except NotionError as error:
        blocks = None
        notion_message = f"No s'han pogut llegir els blocs de Notion: {error}"
    return jsonify(
        ok=True,
        plan=plan,
        fingerprint=plan_fingerprint,
        blocks=blocks,
        unknownBlocks=unknown_blocks(plan, blocks) if blocks is not None else [],
        errors=validate_plan(plan),
        notionMessage=notion_message,
    )


@app.put("/api/plan")
def save_plan_settings():
    """Save the plan edited in the configuration tab.

    Body: {plan, fingerprint, keepPast: [{previous, current, from}]}.
    keepPast lists the week types whose changes apply only from a Monday on.
    """
    data = request.get_json(silent=True) or {}
    saved, plan_fingerprint = read_plan_file()
    if data.get("fingerprint") != plan_fingerprint:
        return jsonify(ok=False, conflict=True, message=CONFLICT_MESSAGE), 409
    try:
        plan = plan_from_page(data.get("plan") or {}, saved)
        for change in data.get("keepPast", []):
            previous = change["previous"]
            current = change.get("current", previous)
            plan = apply_from(saved, plan, previous, current, date.fromisoformat(change["from"]))
        new_fingerprint = save_plan(plan, plan_fingerprint)
    except PlanConflict:
        return jsonify(ok=False, conflict=True, message=CONFLICT_MESSAGE), 409
    except PlanInvalid as error:
        return jsonify(ok=False, errors=error.errors, message="El pla té errors i no s'ha desat."), 400
    except (KeyError, TypeError, ValueError, AttributeError):
        return jsonify(ok=False, message="Les dades enviades no són vàlides. No s'ha desat res."), 400
    return jsonify(ok=True, plan=plan, fingerprint=new_fingerprint)


@app.post("/api/sessions")
def create_session():
    """Receive a finished session from the page and send it to Notion."""
    try:
        session = validate_session(request.get_json(silent=True))
    except ValueError as error:
        return jsonify(ok=False, message=str(error)), 400
    try:
        result = send_session(session)
    except NotionError as error:
        return jsonify(ok=False, message=str(error)), 502
    return jsonify(ok=True, result=result, queued=count_queued())


@app.post("/api/queue/flush")
def retry_queue():
    """Try again to send the sessions that are waiting in the local queue."""
    return jsonify(queued=flush_queue())


if __name__ == "__main__":
    # Only reachable from this computer (localhost).
    app.run(host="127.0.0.1", port=5000, debug=True)
