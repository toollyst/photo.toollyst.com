"""Adds Korean to a file of packages/locale-ko/src, leaving what is there.

python3 scripts/dev/ko.py packages/locale-ko/src/features.ts < words.json
(words.json: {"English": "한국어"}; then `npx biome check --write` the file)
"""
import json
import re
import sys

path = sys.argv[1]
text = open(path).read()
end = text.rindex("};")
added = ""
for english, korean in json.load(sys.stdin).items():
    quote = '"' if "'" in english else "'"
    key = quote + english + quote
    there = re.search(r"^\s*" + re.escape(key) + ":", text, re.M)
    if there or re.search(r"^  " + re.escape(english) + ":", text, re.M):
        print("there already:", english)
        continue
    added += f"  {key}:\n    '{korean}',\n"
open(path, "w").write(text[:end] + added + text[end:])
