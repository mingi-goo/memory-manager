"""Build a downloadable source snapshot from the explicit project inputs."""
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def main():
    root = Path(__file__).resolve().parents[1]
    build = root / "dist"
    report = root / "tests/autoplay-results.json"
    if not (build / "index.html").is_file() or not report.is_file():
        raise SystemExit("먼저 npm run build와 npm run simulate를 실행하세요.")

    filenames = (
        "README.md", "BALANCE-CHECK.md", "package.json", "index.html", "tests/autoplay-results.json",
        "scripts/build.mjs", "scripts/serve.mjs", "scripts/package-source.py",
        "public/assets/module.svg", "public/assets/favicon.svg", "public/assets/font-license.txt",
        "public/assets/memory-sans.woff2", "public/assets/memory-sans-bold.woff2",
    )
    files = {root / name for name in filenames}
    for pattern in ("src/**/*.ts", "src/**/*.css", "tests/*.mjs", "tests/fixtures/*.json.gz", "public/assets/campus/*.png", "analysis/*.mjs", "analysis/*.json"):
        files.update(root.glob(pattern))

    output = build / "downloads/memory-manager-source.zip"
    output.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=output.parent, suffix=".tmp", delete=False) as stream:
        partial = Path(stream.name)
    try:
        with ZipFile(partial, "w", compression=ZIP_DEFLATED) as archive:
            for path in sorted(files):
                if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(root):
                    raise ValueError(f"잘못된 소스 파일: {path.name}")
                relative = path.relative_to(root)
                if any(part.startswith(".") for part in relative.parts):
                    continue
                info = ZipInfo("memory-manager/" + relative.as_posix())
                info.compress_type = ZIP_DEFLATED
                info.external_attr = 0o100644 << 16
                archive.writestr(info, path.read_bytes())
        with ZipFile(partial) as archive:
            bad = archive.testzip()
            if bad:
                raise ValueError(f"ZIP 검증 실패: {bad}")
        partial.replace(output)
    finally:
        partial.unlink(missing_ok=True)
    print(f"{output.relative_to(root)} · {len(files)}개 파일 · {output.stat().st_size:,}바이트")


if __name__ == "__main__":
    main()
