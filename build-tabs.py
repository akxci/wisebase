#!/usr/bin/env python3
"""Rebuild tabs.js and chords.js from the text files. Run this after editing one."""
import json
from pathlib import Path

here = Path(__file__).parent
for folder in ("tabs", "chords"):
    texts = {p.stem: p.read_text() for p in sorted((here / folder).glob("*.txt"))}
    (here / f"{folder}.js").write_text(f"window.{folder.upper()} = " + json.dumps(texts, indent=0) + ";\n")
    print(f"{len(texts)} songs written to {folder}.js")
