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
