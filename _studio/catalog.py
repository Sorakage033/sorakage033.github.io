"""Local gallery catalog. Raw images and the watermark register never enter Git."""
import json
import os
import re
import secrets
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import urlsplit

from attribution import read_xmp, update_artist
from watermark import detect_mark, digest, process

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = Path(os.getenv("LOCALAPPDATA", Path.home() / ".local/share")) / "SorakageGallery"
CATEGORIES = ("illustration", "portrait", "chibi", "design", "other")
ID = re.compile(r"[a-f0-9]{16}")
FIELDS = {"title": 100, "ja": 100, "en": 100, "ko": 100, "artist": 80, "url": 500,
          "date": 10, "category": 20, "tags": 160}
DESCRIPTIONS = ("description", "descriptionJa", "descriptionEn", "descriptionKo")


def clean(values, *, stored=False):
    result = {}
    if "nsfw" in values:
        if not isinstance(values["nsfw"], bool):
            raise ValueError("NSFW 开关必须为开启或关闭。")
        result["nsfw"] = values["nsfw"]
    tag_limit = FIELDS["tags"] + (len(", NSFW") if result.get("nsfw") else 0)
    for key, limit in FIELDS.items():
        if key == "ko" and key not in values:
            continue  # Older catalogs have no Korean title.
        if key == "tags":
            limit += len(", NSFW")  # An edit may be removing the automatic tag.
        value = values.get(key, "")
        if not isinstance(value, str) or len(value) > limit or re.search(r"[\x00-\x1f\x7f]", value):
            raise ValueError(f"请检查 {key} 字段的格式和长度。")
        result[key] = value.strip()
    for key in DESCRIPTIONS:
        value = values.get(key, "")
        if not isinstance(value, str):
            raise ValueError("作品简介必须是文本。")
        value = value.replace("\r\n", "\n").replace("\r", "\n")
        if len(value) > 500 or re.search(r"[\x00-\x09\x0b-\x1f\x7f]", value):
            raise ValueError("每种语言的作品简介最多 500 字，支持换行。")
        if value.strip():
            result[key] = value.strip()
    if not result["title"]:
        raise ValueError("请填写一个公开的作品标题。")
    if result["url"]:
        link = urlsplit(result["url"])
        if (link.scheme != "https" or not link.hostname or link.username is not None
                or "\\" in result["url"] or re.search(r"\s", result["url"]) or not result["artist"]):
            raise ValueError("请填写画师署名和完整的 https:// 主页链接。")
    if result["date"]:
        try:
            result["date"] = date.fromisoformat(result["date"]).isoformat()
        except ValueError:
            raise ValueError("请选择有效的作品日期。") from None
    if result["category"] not in CATEGORIES:
        raise ValueError("请选择作品分类。")
    tags = list(dict.fromkeys(t.strip() for t in re.split("[,，、]", result["tags"]) if t.strip()))
    # Accept old manifests as written. Canonicalize the reserved tag on save only.
    if not stored and "nsfw" in result:
        tags = [tag for tag in tags if not re.fullmatch(r"[#＃]?nsfw", tag, re.I)]
        if result["nsfw"]:
            tags.append("NSFW")
    result["tags"] = ", ".join(tags)
    if len(result["tags"]) > tag_limit:
        raise ValueError("标签过长，请精简。")
    return result


def write_json(path, value):
    path.parent.mkdir(exist_ok=True, parents=True)
    replace_bytes(path, (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))


def replace_bytes(path, data):
    stream = NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False)
    temp = Path(stream.name)
    try:
        with stream:
            stream.write(data)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


class Catalog:
    def __init__(self, root=ROOT, private=PRIVATE):
        self.root = root
        self.gallery = root / "gallery"
        self.manifest = self.gallery / "gallery.json"
        self.register = private / "watermarks.json"
        if private.resolve().is_relative_to(root.resolve()):
            raise ValueError("请把私密编号表保存在仓库之外。")

    def items(self):
        items = json.loads(self.manifest.read_text("utf-8"))
        seen = set()
        for row in items:
            key = row["id"]
            if not ID.fullmatch(key) or key in seen:
                raise ValueError("作品 ID 不合法或重复。")
            seen.add(key)
            if (row != dict(id=key, width=row["width"], height=row["height"], **clean(row, stored=True))
                    or not all(isinstance(row[k], int) and 0 < row[k] <= 3840 for k in ("width", "height"))):
                raise ValueError("作品清单格式有误，请检查 gallery.json。")
        return items

    def records(self):
        if not self.register.exists():
            return {}
        return json.loads(self.register.read_text("utf-8"))

    def files(self, key):
        if not ID.fullmatch(key):
            raise ValueError("作品编号无效。")
        return tuple(self.gallery / folder / (key + ".webp") for folder in ("images", "thumbs"))

    def save(self, values, data):
        items = self.items()
        records = self.records()
        if data:
            fields = clean(values)
            fingerprint = digest(data)
            for record in records.values():
                if fingerprint in (record["original"], *record["files"]):
                    if any(row["id"] == record["id"] for row in items):
                        raise ValueError("这张图片已导入，请在作品列表中编辑。")
            key = secrets.token_hex(8)
            code = f"SK{secrets.randbelow(1_000_000):06d}"
            while code in records:
                code = f"SK{secrets.randbelow(1_000_000):06d}"
            full, thumb, (width, height) = process(data, code, fields["artist"])
            row = dict(id=key, width=width, height=height, **fields)
            records[code] = dict(id=key, original=fingerprint, files=[digest(full), digest(thumb)])
            created = []
            try:
                for path, image in zip(self.files(key), (full, thumb)):
                    path.parent.mkdir(exist_ok=True)
                    with path.open("xb") as stream:
                        created.append(path)
                        stream.write(image)
                write_json(self.register, records)
                write_json(self.manifest, [row, *items])
            except Exception:
                for path in created:
                    path.unlink(missing_ok=True)
                raise
        else:
            row = next((item for item in items if item["id"] == values.get("id")), None)
            if row is None:
                raise ValueError("请先选择作品。")
            fields = clean({**row, **values})
            # Missing fields from older clients are distinct from an explicit clear.
            for key in DESCRIPTIONS:
                if key in values and key not in fields:
                    row.pop(key, None)
            previous_artist = row["artist"]
            row.update(fields)
            code = next((c for c, r in records.items() if r["id"] == row["id"]), None)
            if previous_artist != row["artist"]:
                if not code:
                    raise ValueError("缺少本机编号表，无法同步图片中的画师署名。请先恢复编号表。")

                def refresh_credits(previous):
                    return [update_artist(image, code, previous_artist, row["artist"]) for image in previous]

                self._replace_pair(records, code, refresh_credits, items)
            else:
                write_json(self.manifest, items)
        return {"item": row, "code": code}

    def reexport(self, key, data):
        row = next((item for item in self.items() if item["id"] == key), None)
        records = self.records()
        code = next((c for c, r in records.items() if r["id"] == key), None)
        if not row or not code:
            raise ValueError("找不到这幅作品或本机编号记录。")
        record = records[code]
        if digest(data) != record["original"]:
            raise ValueError("文件与首次导入的原稿不一致。请使用原稿，不要使用画廊导出的图片。")
        full, thumb, size = process(data, code, row["artist"])
        if size != (row["width"], row["height"]):
            raise ValueError("原稿导出尺寸与现有记录不一致。")
        changed = self._replace_pair(records, code, lambda previous: (full, thumb))
        return {"item": row, "code": code, "changed": changed}

    def _replace_pair(self, records, code, transform, items=None):
        record = records[code]
        paths = self.files(record["id"])
        if any(not p.is_file() or p.is_symlink() or not p.resolve().is_relative_to(self.gallery.resolve())
               for p in paths):
            raise ValueError("请检查画廊中的图像文件。")
        previous = [p.read_bytes() for p in paths]
        if [digest(image) for image in previous] != record["files"]:
            raise ValueError("本地图片已被修改，已停止替换。")
        full, thumb = transform(previous)
        record["files"] = [digest(full), digest(thumb)]
        old_register = self.register.read_bytes()
        register_written = False
        changed = []
        try:
            for path, old, new in zip(paths, previous, (full, thumb)):
                if old != new:
                    replace_bytes(path, new)
                    changed.append((path, old))
            if changed:
                write_json(self.register, records)
                register_written = True
            if items is not None:
                write_json(self.manifest, items)
        except Exception:
            if register_written:
                replace_bytes(self.register, old_register)
            for path, old in changed:
                replace_bytes(path, old)
            raise
        return bool(changed)

    def inspect(self, data):
        commissioner, code = detect_mark(data)
        result = {"code": code, "commissioner": commissioner, "xmp": read_xmp(data)}
        record = self.records().get(code)
        if record:
            result["item"] = next((r for r in self.items() if r["id"] == record["id"]), None)
            result["exact"] = digest(data) in record["files"]
        return result
