"""The icon generator must emit well-formed SVGs for every icon the site references."""
import glob
import os
import re
import sys
import xml.dom.minidom

import pytest

ROOT = os.path.join(os.path.dirname(__file__), "..")
sys.path.insert(0, os.path.join(ROOT, "src", "utils"))

import generate_icons  # noqa: E402

DOCS = os.path.join(ROOT, "docs")


def test_generated_icons_are_valid_svg():
    files = glob.glob(os.path.join(DOCS, "icons", "**", "*.svg"), recursive=True)
    assert len(files) >= 60
    for path in files:
        xml.dom.minidom.parse(path)


@pytest.mark.parametrize("slug", [slug for slug, *_ in generate_icons.RANKS] + ["unranked"])
def test_rank_icons_exist(slug):
    assert os.path.isfile(os.path.join(DOCS, "icons", "ranks", slug + ".svg"))


def test_ui_icon_classes_have_files():
    css = open(os.path.join(DOCS, "design.css"), encoding="utf-8").read()
    for name in re.findall(r"url\(icons/ui/([a-z-]+)\.svg\)", css):
        assert os.path.isfile(os.path.join(DOCS, "icons", "ui", name + ".svg")), name
    for name in generate_icons.UI:
        assert os.path.isfile(os.path.join(DOCS, "icons", "ui", name + ".svg")), name


def _archetype_slugs():
    sys.path.insert(0, os.path.join(ROOT, "src", "analytics"))
    from rpg_stats import ARCHETYPE_DEFINITIONS

    return [re.sub(r"[^a-z]+", "-", d["name"].lower()) for d in ARCHETYPE_DEFINITIONS.values()]


def test_every_archetype_has_an_icon():
    """The site derives the file name from the archetype name (see wiki.html / bey.html)."""
    for slug in _archetype_slugs():
        assert os.path.isfile(os.path.join(DOCS, "icons", "archetypes", slug + ".svg")), slug


@pytest.mark.parametrize("level", [1, 2, 3, 4, 5])
def test_prestige_icons_exist(level):
    assert os.path.isfile(os.path.join(DOCS, "icons", "badges", "prestige", "prestige%d.svg" % level))
