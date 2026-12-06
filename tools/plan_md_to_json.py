"""Convert the CS231n PLAN.md into the app's course JSON (data/cs231n.json).

Usage: python tools/plan_md_to_json.py <PLAN.md> <out.json>
"""
import json
import re
import sys

LABEL_OFFSETS = {"P1": 0, "P2": 1, "P3": 2}
for i in range(1, 13):
    LABEL_OFFSETS[f"W{i}"] = i + 2
LABEL_OFFSETS["W13–14"] = 15


def clean(s: str) -> str:
    s = re.sub(r"\*\*(.+?)\*\*", r"\1", s)
    s = re.sub(r"`(.+?)`", r"\1", s)
    return s.strip()


def convert(text: str) -> dict:
    lines = text.splitlines()
    weeks, notes = [], []
    phase = None
    week = None
    task = None
    in_rules = False
    for raw in lines:
        line = raw.rstrip()
        if line.startswith("## Rules"):
            in_rules = True
            continue
        if in_rules:
            m = re.match(r"\d+\.\s+(.*)", line)
            if m:
                notes.append(clean(m.group(1)))
            continue
        m = re.match(r"## (Phase .*)", line)
        if m:
            phase = clean(m.group(1))
            continue
        m = re.match(r"### (\S+) · (.+?) · (.+?)\s*$", line)
        if m:
            label = m.group(1)
            week = {
                "id": label.lower().replace("–", "-"),
                "label": label,
                "offsetWeeks": LABEL_OFFSETS[label],
                "spanWeeks": 2 if label == "W13–14" else 1,
                "phase": phase,
                "title": clean(m.group(3)),
                "tasks": [],
            }
            weeks.append(week)
            task = None
            continue
        m = re.match(r"⚠️\s*\*\*(.+?)\*\*", line.strip())
        if m and week:
            week["warning"] = m.group(1)
            continue
        m = re.match(r"- \[ \] (.*)", line)
        if m and week:
            body = m.group(1).rstrip()
            ref = None
            if " → " in body:
                body, ref = body.rsplit(" → ", 1)
                ref = clean(ref)
            task = {"id": f"{week['id']}-t{len(week['tasks']) + 1}", "text": clean(body), "done": False}
            if ref:
                task["ref"] = ref
            week["tasks"].append(task)
            continue
        m = re.match(r"\s+_(.+)_\s*$", line)
        if m and task:
            task["hint"] = m.group(1).strip()
            continue
    return {
        "id": "cs231n",
        "name": "CS231n · Deep Learning for Computer Vision",
        "startDate": "2026-11-30",
        "notes": "Rules\n" + "\n".join(f"{i + 1}. {n}" for i, n in enumerate(notes)),
        "weeks": weeks,
    }


if __name__ == "__main__":
    src, out = sys.argv[1], sys.argv[2]
    with open(src, encoding="utf-8") as f:
        data = convert(f.read())
    with open(out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    print(len(data["weeks"]), "weeks,", sum(len(w["tasks"]) for w in data["weeks"]), "tasks")
    for w in data["weeks"]:
        print(w["label"], w["offsetWeeks"], len(w["tasks"]), w.get("warning", ""))
