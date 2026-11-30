"""Tests for the Bey image optimisation (src/utils/optimize_bey_images.py) and the image files of the repo."""
import json
import os
import random
from pathlib import Path

import pytest
from PIL import Image

from src.utils import optimize_bey_images as opt
from tests.quick_entry_sources import quick_entry_source

REPO = Path(__file__).resolve().parent.parent
BEYS_DIR = REPO / "docs" / "data" / "beys"
MAX_FILE_KB = 400


def _make_png(path, size, mode="RGBA"):
    rng = random.Random(1)
    im = Image.new(mode, size)
    px = [(rng.randrange(256), rng.randrange(256), rng.randrange(256), 128 if mode == "RGBA" else 255)[:len(mode)]
          for _ in range(64)]
    im.putdata([px[i % 64] for i in range(size[0] * size[1])])
    im.save(path)


class TestConversion:
    def test_resizes_keeps_ratio_and_alpha(self, tmp_path):
        png = tmp_path / "Big.png"
        _make_png(png, (2000, 1000))
        webp = opt.convert_image(str(png), max_size=800)
        with Image.open(webp) as im:
            assert im.size == (800, 400)
            assert "A" in im.getbands()

    def test_small_image_is_not_enlarged(self, tmp_path):
        png = tmp_path / "Small.png"
        _make_png(png, (300, 200), mode="RGB")
        with Image.open(opt.convert_image(str(png))) as im:
            assert im.size == (300, 200)

    def test_optimize_converts_deletes_and_rewrites_json(self, tmp_path):
        _make_png(tmp_path / "A.png", (900, 900))
        _make_png(tmp_path / "B.png", (400, 400))
        data = [{"name": "A", "image": "./data/beys/A.png"}, {"name": "B", "image": "./data/beys/B.png"},
                {"name": "C", "image": "./data/beys/C.png"}]
        (tmp_path / "beys_data.json").write_text(json.dumps(data, indent=2), encoding="utf-8")
        converted, before, after, rewritten = opt.optimize(str(tmp_path))
        assert converted == 2 and rewritten == 2 and after > 0 and before > 0
        assert sorted(os.listdir(tmp_path)) == ["A.webp", "B.webp", "beys_data.json"]
        images = [e["image"] for e in json.loads((tmp_path / "beys_data.json").read_text(encoding="utf-8"))]
        assert images == ["./data/beys/A.webp", "./data/beys/B.webp", "./data/beys/C.png"]  # C has no file

    def test_second_run_changes_nothing(self, tmp_path):
        _make_png(tmp_path / "A.png", (900, 900))
        (tmp_path / "beys_data.json").write_text('[{"image": "./data/beys/A.png"}]', encoding="utf-8")
        opt.optimize(str(tmp_path))
        snapshot = (tmp_path / "beys_data.json").read_text(encoding="utf-8")
        assert opt.optimize(str(tmp_path)) == (0, 0, 0, 0)
        assert (tmp_path / "beys_data.json").read_text(encoding="utf-8") == snapshot

    def test_keep_png_flag(self, tmp_path):
        _make_png(tmp_path / "A.png", (500, 500))
        opt.optimize(str(tmp_path), keep_png=True)
        assert (tmp_path / "A.png").exists() and (tmp_path / "A.webp").exists()

    def test_main_reports_and_handles_missing_dir(self, tmp_path, capsys):
        _make_png(tmp_path / "A.png", (500, 500))
        assert opt.main(["--dir", str(tmp_path)]) == 0
        assert "1 image(s) converted" in capsys.readouterr().out
        assert opt.main(["--dir", str(tmp_path / "missing")]) == 1


@pytest.mark.skipif(not BEYS_DIR.exists(), reason="no Bey image directory")
class TestRepositoryImages:
    """Guards against big images creeping back in. Fix: python src/utils/optimize_bey_images.py"""

    def test_no_png_left(self):
        assert [p.name for p in BEYS_DIR.glob("*.png")] == []

    def test_no_image_is_big(self):
        big = [p.name for p in BEYS_DIR.iterdir() if p.suffix in (".webp", ".jpg", ".jpeg")
               and p.stat().st_size > MAX_FILE_KB * 1024]
        assert big == []

    def test_every_image_path_in_beys_data_exists(self):
        data = json.loads((BEYS_DIR / "beys_data.json").read_text(encoding="utf-8"))
        missing = [e["image"] for e in data if e.get("image") and not (REPO / "docs" / e["image"]).exists()]
        assert missing == []

    def test_quick_entry_uses_webp(self):
        source = quick_entry_source()
        assert "data/beys/${match.beyA}.webp" in source and "data/beys/${bey.name}.webp" in source
        assert "data/beys/${match.beyA}.png" not in source
