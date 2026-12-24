#!/usr/bin/env python3
"""Rebuild tabs.js from tabs/*.txt. Run this after editing a tab."""
import json
from pathlib import Path

here = Path(__file__).parent
tabs = {p.stem: p.read_text() for p in sorted((here / "tabs").glob("*.txt"))}
(here / "tabs.js").write_text("window.TABS = " + json.dumps(tabs, indent=0) + ";\n")
print(f"{len(tabs)} tabs written to tabs.js")
