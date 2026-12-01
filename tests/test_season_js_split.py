"""season.js is split into classic scripts that share one global scope."""
import re
import shutil
import subprocess
from pathlib import Path

import pytest

DOCS = Path(__file__).resolve().parent.parent / "docs"
MODULES = ["season-matches.js", "season-tier-table.js", "season-leagues.js", "season-fixtures.js"]
HANDLERS = "season-handlers.js"


def all_source():
    return "\n".join((DOCS / n).read_text(encoding="utf-8") for n in ["season.js"] + MODULES + [HANDLERS])


def test_modules_loaded_once_after_core():
    html = (DOCS / "season.html").read_text(encoding="utf-8")
    core = html.index('src="season.js"')
    for name in MODULES:
        assert html.count(f'src="{name}"') == 1, name
        assert html.index(f'src="{name}"') > core, name


def test_no_function_is_defined_twice():
    names = re.findall(r"^(?:async\s+)?function\s+(\w+)\s*\(", all_source(), re.M)
    assert sorted({n for n in names if names.count(n) > 1}) == []


@pytest.mark.parametrize("name", MODULES)
def test_module_has_only_declarations_at_top_level(name):
    for line in (DOCS / name).read_text(encoding="utf-8").split("\n"):
        if not line or line[0] in " \t}/*":
            continue
        assert re.match(r"(?:async\s+)?function\s", line), f"{name}: {line}"


@pytest.mark.parametrize("name", ["season.js"] + MODULES + [HANDLERS])
def test_script_parses(name):
    node = shutil.which("node")
    if node is None:
        pytest.skip("Node.js not available")
    res = subprocess.run([node, "--check", str(DOCS / name)], capture_output=True, text=True)
    assert res.returncode == 0, res.stderr


def test_handlers_used_by_onclick_are_exposed():
    """Inline onclick attributes need globals; functions in modules are global, window.* stays in core."""
    source = all_source()
    for fn in re.findall(r"window\.(\w+)\s*=\s*\1\s*;", source):
        assert re.search(rf"function\s+{fn}\s*\(", source), fn


def test_handlers_script_loads_last():
    """window.x = x lines run at load time and need every function to exist already."""
    html = (DOCS / "season.html").read_text(encoding="utf-8")
    pos = html.index(f'src="{HANDLERS}"')
    assert all(pos > html.index(f'src="{n}"') for n in ["season.js"] + MODULES)
    assert "window." not in (DOCS / "season.js").read_text(encoding="utf-8").replace("window.location", "")
