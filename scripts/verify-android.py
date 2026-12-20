"""Check archive integrity, embedded JS, and load-segment alignment for Android artifacts."""
import argparse
import struct
from collections import Counter
from zipfile import ZipFile


def load_segments(data):
    if data[:4] != b"\x7fELF" or data[5] != 1:
        raise ValueError("Expected a little-endian ELF")
    if data[4] == 2:
        offset = struct.unpack_from("<Q", data, 32)[0]
        size, count = struct.unpack_from("<HH", data, 54)
        layout = "<IIQQQQQQ"
        file_offset, virtual_address, alignment = 2, 3, 7
    elif data[4] == 1:
        offset = struct.unpack_from("<I", data, 28)[0]
        size, count = struct.unpack_from("<HH", data, 42)
        layout = "<IIIIIIII"
        file_offset, virtual_address, alignment = 1, 2, 7
    else:
        raise ValueError("Unsupported ELF class")

    for i in range(count):
        header = struct.unpack_from(layout, data, offset + i * size)
        if header[0] == 1:
            yield header[file_offset], header[virtual_address], header[alignment]


def verify(path, expected_abis):
    with ZipFile(path) as archive:
        bad_entry = archive.testzip()
        if bad_entry:
            raise ValueError(f"Invalid CRC: {bad_entry}")
        prefix = "base/" if path.endswith(".aab") else ""
        if archive.getinfo(prefix + "assets/index.android.bundle").file_size == 0:
            raise ValueError("Empty JavaScript bundle")
        abis = Counter()
        failures = []
        for name in archive.namelist():
            if not name.startswith(prefix + "lib/") or not name.endswith(".so"):
                continue
            abi = name.split("/")[-2]
            abis[abi] += 1
            segments = list(load_segments(archive.read(name)))
            # Android 16 KB page-size devices use a 64-bit kernel and 64-bit app ABI.
            page_size = 16384 if abi in ("arm64-v8a", "x86_64") else 4096
            if (
                not segments or any(a < page_size or (f - v) % page_size for f, v, a in segments)
            ):
                failures.append(name)
        print(f"{path}: {dict(abis)}")
        if failures:
            raise ValueError("Failed ELF alignment: " + ", ".join(failures))
        if set(abis) != expected_abis:
            raise ValueError(f"Expected ABIs {sorted(expected_abis)}, found {sorted(abis)}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arm64-only", action="store_true")
    parser.add_argument("artifacts", nargs="+")
    args = parser.parse_args()
    expected = {"arm64-v8a"}
    if not args.arm64_only:
        expected.update({"armeabi-v7a", "x86", "x86_64"})
    for artifact in args.artifacts:
        verify(artifact, expected)
