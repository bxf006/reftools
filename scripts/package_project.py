"""Package only deliverables; never include local dependencies or credentials."""
from pathlib import Path
import zipfile
ROOT=Path(__file__).resolve().parents[1]
TARGET=ROOT/'artifacts'/'refrigerant-pt-project.zip'
ROOT_FILES=['index.html','README.md','VALIDATION.md','LICENSE','THIRD_PARTY_NOTICES.md','.gitignore','package.json','requirements.txt']
DIRECTORIES=['assets','css','js','data','scripts','tests','.github','LICENSES','dist']

def main():
    TARGET.parent.mkdir(exist_ok=True)
    assert (ROOT/'dist/refrigerant-pt-offline.html').is_file(), 'Build first'
    assert (ROOT/'data/validation-report.json').is_file(), 'Validate data first'
    candidates=[ROOT/name for name in ROOT_FILES]
    for name in DIRECTORIES:
        candidates += [p for p in (ROOT/name).rglob('*') if p.is_file() and '__pycache__' not in p.parts and p.suffix != '.pyc']
    with zipfile.ZipFile(TARGET,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for p in sorted(candidates):
            archive.write(p,p.relative_to(ROOT).as_posix())
    with zipfile.ZipFile(TARGET) as archive:
        assert archive.testzip() is None
        assert '.github/workflows/deploy.yml' in archive.namelist()
        assert all(not n.startswith(('.deps/','.venv/','.git/')) for n in archive.namelist())
    print(TARGET)

if __name__ == '__main__':
    main()
