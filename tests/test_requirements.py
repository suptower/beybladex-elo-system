"""
Guard: every third-party package imported by the code must be declared.

`requirements.txt` (pinned, used by CI) and `pyproject.toml` (direct dependencies)
must both list it. This caught `reportlab` being imported by the PDF export
without being listed anywhere.
"""
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# import name -> distribution name, where they differ
DIST_NAMES = {
    'PIL': 'pillow',
    'yaml': 'pyyaml',
    'dateutil': 'python-dateutil',
}


def _local_module_names():
    names = {'src', 'tests', 'update'}
    for base in (ROOT / 'src', ROOT / 'tests'):
        for path in base.rglob('*'):
            if path.suffix == '.py':
                names.add(path.stem)
            elif path.is_dir():
                names.add(path.name)
    return names


def _third_party_imports(include_tests):
    local = _local_module_names()
    stdlib = set(sys.stdlib_module_names)
    files = list((ROOT / 'src').rglob('*.py')) + [ROOT / 'update.py']
    if include_tests:
        files += list((ROOT / 'tests').rglob('*.py'))
    found = {}
    for path in files:
        tree = ast.parse(path.read_text(encoding='utf-8'))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                modules = [alias.name.split('.')[0] for alias in node.names]
            elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                modules = [node.module.split('.')[0]]
            else:
                continue
            for module in modules:
                if module not in stdlib and module not in local:
                    found.setdefault(DIST_NAMES.get(module, module).lower(), set()).add(path.name)
    return found


def _normalize(name):
    return re.sub(r'[-_.]+', '-', name).lower()


def _requirements_txt_names():
    names = set()
    for line in (ROOT / 'requirements.txt').read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if line and not line.startswith('#'):
            names.add(_normalize(re.split(r'[=<>!~\[ ;]', line, maxsplit=1)[0]))
    return names


def _pyproject_names():
    text = (ROOT / 'pyproject.toml').read_text(encoding='utf-8')
    names = set()
    for block in re.findall(r'(?:^dependencies|^\w+) = \[(.*?)\]', text, flags=re.S | re.M):
        for item in re.findall(r'"([^"]+)"', block):
            names.add(_normalize(re.split(r'[=<>!~\[ ;]', item, maxsplit=1)[0]))
    return names


def test_all_imported_packages_are_pinned_in_requirements_txt():
    declared = _requirements_txt_names()
    missing = {dist: sorted(files) for dist, files in _third_party_imports(include_tests=True).items()
               if _normalize(dist) not in declared}
    assert not missing, f'Imported but not in requirements.txt: {missing}'


def test_runtime_imports_are_declared_in_pyproject():
    declared = _pyproject_names()
    missing = {dist: sorted(files) for dist, files in _third_party_imports(include_tests=False).items()
               if _normalize(dist) not in declared}
    assert not missing, f'Imported by src/ or update.py but not in pyproject.toml dependencies: {missing}'
