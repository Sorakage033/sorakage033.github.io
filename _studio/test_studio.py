"""Run with the gallery venv. Tests write only into temporary directories."""
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from PIL import Image
import attribution
from catalog import Catalog, ROOT, clean, write_json
import publish
import watermark

META = dict(title="空影", en="Sora", artist="Example", category="illustration",
            url="https://example.org/", date="2024-02-29", tags="春，夏, 春")


class GalleryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name)
        self.catalog = Catalog(base / "repo", base / "private")
        self.catalog.gallery.mkdir(parents=True)
        self.catalog.manifest.write_text("[]", "utf-8")

    def test_metadata(self):
        self.assertEqual(clean(META)["tags"], "春, 夏")
        for key, value in [("url", "javascript:alert(1)"), ("date", "2023-02-29"),
                           ("category", "../"), ("artist", ""), ("title", " ")]:
            with self.assertRaises(ValueError):
                clean({**META, key: value})
        with self.assertRaises(ValueError):
            self.catalog.files("../test")
        with self.assertRaises(ValueError):
            Catalog(self.catalog.root, self.catalog.gallery)

    def test_optional_descriptions(self):
        original = dict(id="0123456789abcdef", width=800, height=600, **clean(META))
        self.catalog.manifest.write_text(json.dumps([original]), "utf-8")
        self.assertEqual(self.catalog.items(), [original])
        fields = dict(description=" 第一行\r\n第二行 ", descriptionJa="春の空", descriptionEn="Sky")
        with patch("catalog.process") as process:
            self.catalog.save({**original, **fields}, None)
            item = self.catalog.items()[0]
            self.assertEqual(item["description"], "第一行\n第二行")
            self.assertEqual(item["descriptionJa"], "春の空")
            self.assertEqual(item["descriptionEn"], "Sky")
            self.catalog.save({**original, "descriptionJa": ""}, None)
            item = self.catalog.items()[0]
            self.assertNotIn("descriptionJa", item)
            self.assertEqual(item["descriptionEn"], "Sky")
            self.catalog.save({**item, "description": " \n", "descriptionEn": ""}, None)
            self.assertEqual(self.catalog.items(), [original])
            process.assert_not_called()

    def test_korean_translation(self):
        original = dict(id="0123456789abcdef", width=800, height=600, **clean(META))
        write_json(self.catalog.manifest, [original])
        item_id = original["id"]
        with patch("catalog.process") as process:
            self.catalog.save(dict(id=item_id, ko=" 여름 ", descriptionKo="바다!\r\n수영복!"), None)
            self.catalog.save(dict(id=item_id, en="Summer"), None)
            item = self.catalog.items()[0]
            self.assertEqual(item["ko"], "여름")
            self.assertEqual(item["descriptionKo"], "바다!\n수영복!")
            self.catalog.save(dict(id=item_id, ko="", descriptionKo=""), None)
            self.assertEqual(self.catalog.items(), [dict(original, ko="", en="Summer")])
            process.assert_not_called()
        for bad in ({"ko": "하" * 101}, {"descriptionKo": "늘" * 501}):
            with self.assertRaises(ValueError):
                clean({**META, **bad})

    def test_description_limits(self):
        self.assertEqual(clean({**META, "description": "空" * 500})["description"], "空" * 500)
        for value in ("空" * 501, None, ["test"], "test\x00"):
            with self.assertRaises(ValueError):
                clean({**META, "descriptionEn": value})

    def test_nsfw_toggle(self):
        original = dict(id="0123456789abcdef", width=800, height=600, **clean(META))
        self.catalog.manifest.write_text(json.dumps([original]), "utf-8")
        self.assertFalse(self.catalog.items()[0].get("nsfw", False))
        with patch("catalog.process") as process:
            self.catalog.save({**original, "nsfw": True}, None)
            self.assertIs(self.catalog.items()[0]["nsfw"], True)
            self.assertEqual(self.catalog.items()[0]["tags"], "春, 夏, NSFW")
            self.catalog.save({**original, "description": "Edited"}, None)
            self.assertIs(self.catalog.items()[0]["nsfw"], True)
            self.assertEqual(self.catalog.items()[0]["tags"], "春, 夏, NSFW")
            self.catalog.save({"id": original["id"], "nsfw": False}, None)
            self.assertIs(self.catalog.items()[0]["nsfw"], False)
            self.assertEqual(self.catalog.items()[0]["tags"], "春, 夏")
            process.assert_not_called()
        for flag in (0, 1, "false", "on", None):
            with self.assertRaisesRegex(ValueError, "NSFW"):
                clean({**META, "nsfw": flag})

    def test_nsfw_tags(self):
        for tags, expected in [("", "NSFW"), ("NSFW，春、nsfw,#NSFW,夏", "春, 夏, NSFW"),
                               ("NSFW艺术, ＃Nsfw", "NSFW艺术, NSFW"), ("春" * 160, "春" * 160 + ", NSFW")]:
            marked = clean({**META, "tags": tags, "nsfw": True})
            self.assertEqual(marked["tags"], expected)
            self.assertEqual(clean(marked), marked)
        legacy = dict(id="0123456789abcdef", width=800, height=600, **clean(META), nsfw=True)
        self.catalog.manifest.write_text(json.dumps([legacy]), "utf-8")
        self.assertEqual(self.catalog.items(), [legacy])
        self.catalog.save({"id": legacy["id"], "title": "Updated"}, None)
        self.assertEqual(self.catalog.items()[0]["tags"], "春, 夏, NSFW")

    def test_binary_payload(self):
        for account, code in [("@aaaaaaaa000", "SK000000"), ("@zzzzzzzz999", "SK999999"),
                              ("@sorakage033", "SK000012")]:
            bits = attribution.pack(account, code)
            self.assertEqual(len(bits), 68)
            self.assertEqual(attribution.unpack(bits), (account, code))
        for account, code in [("@too_long123", "SK123456"), ("@sorakage033", "SK1234567")]:
            with self.assertRaises(ValueError):
                attribution.pack(account, code)
        self.assertIsNone(attribution.unpack("0" * 67))
        self.assertIsNone(attribution.unpack("1" * 68))
        with patch("watermark.engine") as engine:
            engine().decode.return_value = attribution.pack("@aaaaaaaa000", "SK000001"), True, 2
            self.assertIsNone(watermark.read_mark(None, "P"))

    def test_fail_closed(self):
        with self.assertRaises(ValueError):
            self.catalog.save(META, b"not an image")
        with patch("watermark.engine") as engine:
            engine().encode.side_effect = lambda im, code, **kw: im
            engine().decode.return_value = (attribution.pack("@sorakage033", "SK999999"), True, 2)
            with patch("catalog.secrets.randbelow", return_value=1):
                stream = io.BytesIO()
                Image.new("RGB", (320, 320)).save(stream, "PNG")
                with self.assertRaisesRegex(ValueError, "未能回读"):
                    self.catalog.save(META, stream.getvalue())
                self.assertEqual([call.kwargs["WM_STRENGTH"] for call in engine().encode.call_args_list],
                                 [0.45, 0.60, 0.75])
                self.assertEqual(engine().decode.call_count, 4)
        self.assertEqual(list(self.catalog.gallery.iterdir()), [self.catalog.manifest])
        self.assertEqual(self.catalog.records(), {})

    def test_reexport(self):
        with patch("catalog.process", return_value=(b"old", b"old thumb", (960, 640))):
            saved = self.catalog.save({**META, "nsfw": True, "descriptionJa": "春の空"}, b"raw")
        row, code = saved["item"], saved["code"]
        key = row["id"]
        paths = self.catalog.files(key)
        manifest = self.catalog.manifest.read_bytes()
        register = self.catalog.register.read_bytes()
        with patch("catalog.process", return_value=(b"new", b"new thumb", (960, 640))) as process:
            for wrong in (b"another original", b"old", b"old thumb"):
                with self.assertRaisesRegex(ValueError, "原稿不一致"):
                    self.catalog.reexport(key, wrong)
            process.assert_not_called()
            with patch("catalog.write_json", side_effect=OSError("disk full")):
                with self.assertRaises(OSError):
                    self.catalog.reexport(key, b"raw")
            self.assertEqual(self.catalog.register.read_bytes(), register)
            self.assertEqual([p.read_bytes() for p in paths], [b"old", b"old thumb"])
            result = self.catalog.reexport(key, b"raw")
            process.assert_called_with(b"raw", code, row["artist"])
            self.assertEqual(result, {**saved, "changed": True})
            self.assertFalse(self.catalog.reexport(key, b"raw")["changed"])
            self.assertEqual(self.catalog.manifest.read_bytes(), manifest)
            self.assertEqual([p.read_bytes() for p in paths], [b"new", b"new thumb"])
            self.assertEqual(self.catalog.records()[code]["files"],
                             [watermark.digest(p.read_bytes()) for p in paths])
            paths[1].write_bytes(b"other")
            with self.assertRaisesRegex(ValueError, "本地图片已被修改"):
                self.catalog.reexport(key, b"raw")
            self.assertEqual(paths[1].read_bytes(), b"other")

    def test_legacy_q(self):
        sample = Image.new("RGB", (896, 768), "#e0e6ff")
        marked = watermark.engine("Q").encode(sample, "SK481293", WM_STRENGTH=1.0)
        stream = io.BytesIO()
        marked.save(stream, "WEBP", quality=95, method=5)
        self.assertEqual(watermark.detect_mark(stream.getvalue()), (None, "SK481293"))

    def test_xmp_without_watermark(self):
        stream = io.BytesIO()
        packet = attribution.xmp_packet("SK001234", "画师 & <name>")
        Image.new("RGB", (680, 480), "#d2a4ae").save(stream, "WEBP", xmp=packet)
        result = self.catalog.inspect(stream.getvalue())
        self.assertIsNone(result["code"])
        self.assertIsNone(result["commissioner"])
        self.assertEqual(result["xmp"]["artist"], "画师 & <name>")
        self.assertEqual(result["xmp"]["commissioner"], "@sorakage033")

    def test_update_artist_without_reencoding(self):
        stream = io.BytesIO()
        Image.new("RGB", (740, 550), "#f5c4de").save(stream, "PNG")
        saved = self.catalog.save(META, stream.getvalue())
        paths = self.catalog.files(saved["item"]["id"])
        originals = [p.read_bytes() for p in paths]
        register = self.catalog.register.read_bytes()
        # Simulate a failure after replacing both images and updating the register.
        def fail_on_manifest(path, value):
            if path == self.catalog.manifest:
                raise OSError("disk full")
            write_json(path, value)

        with patch("catalog.write_json", side_effect=fail_on_manifest):
            with self.assertRaises(OSError):
                self.catalog.save({**saved["item"], "artist": "A & B"}, None)
        self.assertEqual([p.read_bytes() for p in paths], originals)
        self.assertEqual(self.catalog.register.read_bytes(), register)
        self.assertEqual(self.catalog.items(), [saved["item"]])
        with patch("catalog.process") as process:
            for artist in ["春 & 夏 <A>", "", "Kai"]:
                self.catalog.save({**saved["item"], "artist": artist, "url": ""}, None)
                for p, old in zip(paths, originals):
                    updated = p.read_bytes()
                    self.assertEqual(updated[8:].rsplit(b"XMP ", 1)[0], old[8:].rsplit(b"XMP ", 1)[0])
                    result = self.catalog.inspect(updated)
                    self.assertTrue(result["exact"])
                    self.assertEqual(result["xmp"]["artist"], artist)
            process.assert_not_called()

    def test_real_transparent(self):
        original = (ROOT / "assets/main-Dxf-bem1.webp").read_bytes()
        with patch("catalog.secrets.randbelow", return_value=123456):
            saved = self.catalog.save({**META, "nsfw": True}, original)
        self.assertIs(self.catalog.items()[0]["nsfw"], True)
        self.assertEqual(saved["item"]["tags"], "春, 夏, NSFW")
        code, row = saved["code"], saved["item"]
        paths = self.catalog.files(row["id"])
        self.assertRegex(code, r"^SK[0-9]{6}$")
        self.assertEqual((row["width"], row["height"]), (3607, 2465))
        self.assertNotIn(code, self.catalog.manifest.read_text("utf-8"))
        self.assertEqual(json.loads(self.catalog.register.read_bytes())[code]["id"], row["id"])
        for path, size in zip(paths, (3607, 640)):
            expected = {"commissioner": "@sorakage033", "code": code, "artist": row["artist"],
                        "source": "https://sorakage.com/gallery/"}
            self.assertEqual(self.catalog.inspect(path.read_bytes()),
                             {"code": code, "item": row, "exact": True,
                              "commissioner": "@sorakage033", "xmp": expected})
            with Image.open(path) as im:
                self.assertEqual((im.format, im.mode, max(im.size)), ("WEBP", "RGBA", size))
        with self.assertRaisesRegex(ValueError, "已导入"):
            self.catalog.save(META, original)
        self.catalog.save({**row, "title": "Edited"}, None)
        self.assertEqual(self.catalog.inspect(paths[0].read_bytes())["item"]["title"], "Edited")

    def test_real_resize_and_orientation(self):
        exif = Image.Exif()
        exif[274] = 6
        exif[315] = "NEVER_PUBLISH"
        stream = io.BytesIO()
        Image.new("RGB", (4320, 2160), "#f3dce8").save(stream, "JPEG", exif=exif,
                                                       xmp=b"<private>NEVER_PUBLISH</private>")
        full, thumb, size = watermark.process(stream.getvalue(), "SK724950")
        self.assertEqual(size, (1920, 3840))
        for data in [full, thumb]:
            self.assertNotIn(b"NEVER_PUBLISH", data)
            self.assertEqual(watermark.detect(data), "SK724950")
            self.assertNotIn(b"dc:creator", attribution.packet_from(data))
            with Image.open(io.BytesIO(data)) as im:
                self.assertFalse(im.getexif())
                self.assertEqual(im.height, im.width * 2)

    def test_small(self):
        stream = io.BytesIO()
        Image.new("RGB", (448, 512), "#c4d5f6").save(stream, "PNG")
        full, thumb, size = watermark.process(stream.getvalue(), "SK203709")
        self.assertEqual(size, (448, 512))
        self.assertEqual(full, thumb)
        self.assertEqual(watermark.detect(thumb), "SK203709")

    def test_publish_to_temporary_remote(self):
        root = self.catalog.root
        remote = (root.parent / "remote.git").as_posix()

        def git(*args):
            return subprocess.check_output(["git", *args], cwd=root, encoding="utf-8").strip()

        git("init", "-q", "-b", "main")
        git("init", "-q", "--bare", "-b", "main", remote)
        git("remote", "add", "origin", remote)
        git("add", "gallery/gallery.json")
        git(*publish.IDENTITY, "commit", "-q", "-m", "Init")
        git("push", "-q", "origin", "main")
        stream = io.BytesIO()
        Image.new("RGB", (730, 610), "#ead8e9").save(stream, "PNG")
        saved = self.catalog.save(META, stream.getvalue())
        (root / "gallery/original.png").write_bytes(stream.getvalue())
        (root / "notes.txt").write_text("local only")
        with patch.object(publish, "REPO", remote):
            self.assertIn("已推送", publish.publish(self.catalog)["message"])
            paths = git("--git-dir=" + remote, "ls-tree", "-r", "--name-only", "main").splitlines()
            self.assertEqual(sorted(paths), sorted(["gallery/gallery.json"] + [
                path.relative_to(root).as_posix() for path in self.catalog.files(saved["item"]["id"])]))
            self.assertIn("没有", publish.publish(self.catalog)["message"])
            self.catalog.save({**saved["item"], "artist": "New artist"}, None)
            self.assertIn("已推送", publish.publish(self.catalog)["message"])
            self.catalog.files(saved["item"]["id"])[0].write_bytes(stream.getvalue())
            with self.assertRaisesRegex(ValueError, "未通过"):
                publish.publish(self.catalog)


if __name__ == "__main__":
    unittest.main()
