#!/usr/bin/env python3
"""Verify unsigned iOS smoke-test IPA packaging without external dependencies."""

import plistlib
import sys
import zipfile

MACHO_MAGICS = {
    b"\xcf\xfa\xed\xfe",  # MH_MAGIC_64 (little-endian)
    b"\xfe\xed\xfa\xcf",  # MH_CIGAM_64 (big-endian)
    b"\xca\xfe\xba\xbe",  # FAT_MAGIC
    b"\xbe\xba\xfe\xca",  # FAT_CIGAM
}


def fail(message: str) -> None:
    print(f"ERROR: {message}", file=sys.stderr)
    sys.exit(1)


def verify_ipa(ipa_path: str) -> None:
    if not zipfile.is_zipfile(ipa_path):
        fail("File is not a valid ZIP/IPA archive")

    with zipfile.ZipFile(ipa_path, "r") as zf:
        names = zf.namelist()
        app_dirs = sorted(
            {
                "/".join(name.split("/")[:2])
                for name in names
                if name.startswith("Payload/") and len(name.split("/")) >= 3 and name.split("/")[1].endswith(".app")
            }
        )
        if len(app_dirs) != 1:
            fail(f"Expected exactly one Payload/*.app bundle, found: {app_dirs}")

        app_dir = app_dirs[0]
        info_path = f"{app_dir}/Info.plist"
        if info_path not in names:
            fail(f"Missing {info_path}")

        try:
            info = plistlib.loads(zf.read(info_path))
        except Exception as exc:
            fail(f"Failed to parse Info.plist: {exc}")

        executable = info.get("CFBundleExecutable")
        bundle_id = info.get("CFBundleIdentifier")
        short_ver = info.get("CFBundleShortVersionString")
        min_os = info.get("MinimumOSVersion")

        if not executable or not bundle_id:
            fail("Info.plist missing CFBundleExecutable or CFBundleIdentifier")

        exec_path = f"{app_dir}/{executable}"
        if exec_path not in names:
            fail(f"Missing executable {exec_path}")

        magic = zf.read(exec_path)[:4]
        if magic not in MACHO_MAGICS:
            fail(f"Executable {exec_path} is not a valid 64-bit/universal Mach-O binary")

        forbidden = [
            name
            for name in names
            if name.endswith("embedded.mobileprovision")
            or "/_CodeSignature/CodeResources" in name
        ]
        if forbidden:
            fail(f"Expected unsigned IPA, but found signing artifacts: {forbidden}")

        print(
            f"OK: unsigned IPA verified "
            f"(bundle={bundle_id}, version={short_ver}, minOS={min_os}, executable={executable})"
        )


if __name__ == "__main__":
    if len(sys.argv) != 2:
        fail("Usage: python3 scripts/verify-ios-ipa.py <path-to-unsigned.ipa>")
    verify_ipa(sys.argv[1])
