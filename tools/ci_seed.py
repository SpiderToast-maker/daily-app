"""Build data/comm-interfaces.json from tools/ci_schedules.json (module day-by-day schedules,
taken from each module PDF) and the 'Suggested calendar' in OVERVIEW GUID.pdf.

Usage: python tools/ci_seed.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
mods = json.loads((ROOT / "tools/ci_schedules.json").read_text(encoding="utf-8"))

# OVERVIEW GUID.pdf, "Suggested calendar"
CALENDAR = [
    ("W1", 0, 1, "Physical layer, KiCad basics, Lab 00", [("00", None)]),
    ("W2", 1, 1, "UART + Lab 01", [("01", None)]),
    ("W3", 2, 1, "I2C + Lab 02", [("02", None)]),
    ("W4", 3, 1, "SPI + Lab 03", [("03", None)]),
    ("W5", 4, 1, "Signal integrity + Lab 04, start Module 06", [("04", None), ("06", (0, 2))]),
    ("W6", 5, 1, "RS-485 & CAN + Lab 05, finish Module 06", [("05", None), ("06", (2, None))]),
    ("W7–8", 6, 2, "Capstone: schematic, layout, order, solder, bring-up", [("07", None)]),
]

NOTES = """How to study a lesson
1. Read the Concept, then redraw the timing diagram on paper without looking.
2. Read Common mistakes: these are the bugs you will actually hit on real hardware.
3. Answer the Check, then compare with Answers.pdf. If you got it wrong, reread the lesson before moving on.
4. When you finish all lessons in a module, prepare its Lab at home and do it in one school session.
5. Write the TODO (you) code, and only open solution/ when you're stuck or done.

Safety
1. Share ground between every instrument and board.
2. Check voltage levels before connecting. 5 V into a 3.3 V pin (PYNQ!) slowly kills it.
3. Never connect two push-pull outputs together.
4. The myDAQ supply pins (+5 V, ±15 V) are for small loads only.
5. Set a current limit (50-100 mA) on the bench supply for every first power-up."""


def row_text(code, row):
    day = row["day"]
    prefix = f"M{code} " + (f"Day {day}" if day.isdigit() else day)
    return f"{prefix} · {row['lessons']}"


def build():
    weeks = []
    for label, offset, span, title, parts in CALENDAR:
        wid = "ci-" + label.lower().replace("–", "-")
        tasks = []

        def add(text, hint=None, ref=None):
            t = {"id": f"{wid}-t{len(tasks) + 1}", "text": text, "done": False}
            if hint:
                t["hint"] = hint
            if ref:
                t["ref"] = ref
            tasks.append(t)

        for code, rng in parts:
            m = mods[code]
            rows = m["rows"] if rng is None else m["rows"][rng[0]:rng[1]]
            first = rng is None or rng[0] == 0
            if first:
                add(f"M{code} {m['name']}: skim the module schedule", "Lessons, Lab and project are in the module folder.",
                    f"{m['folder']}/{m['pdf']}")
            for r in rows:
                add(row_text(code, r), r["also"] or None)
            last = rng is None or rng[1] is None
            if last:
                add(f"M{code}: answer every Check on paper, then compare", None, f"{m['folder']}/Answers.pdf")
                add(f"M{code} commsniff: {m['tool']}", "Write the TODO (you) parts; open solution/ only when stuck or done.",
                    f"{m['folder']}/Project_Guide.pdf" if code != "00" else f"{m['folder']}/Project Guide.pdf")
        weeks.append({"id": wid, "label": label, "offsetWeeks": offset, "spanWeeks": span, "title": title, "tasks": tasks})
    return {
        "id": "comm-interfaces",
        "name": "Communication Interfaces · Wires, Waves and Bits",
        "startDate": "2026-12-07",
        "notes": NOTES,
        "weeks": weeks,
    }


if __name__ == "__main__":
    data = build()
    (ROOT / "data/comm-interfaces.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    for w in data["weeks"]:
        print(w["label"], len(w["tasks"]))
