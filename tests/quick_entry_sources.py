"""Source of the Quick Entry page: quick-entry.js plus its module scripts."""
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
# quick-entry-placement.js is a separate feature with its own tests
MODULE_EXCLUDE = {"quick-entry-placement.js"}


def module_names():
    """Names of the split-out scripts, sorted."""
    return sorted(p.name for p in DOCS.glob("quick-entry-*.js") if p.name not in MODULE_EXCLUDE)


def quick_entry_source():
    names = ["quick-entry.js"] + module_names()
    return "\n".join((DOCS / n).read_text(encoding="utf-8") for n in names)
