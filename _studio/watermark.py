"""Prepare and verify the only two files that may leave the computer."""
import hashlib
import io
import re
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from PIL import Image, ImageCms, ImageOps

MAX_UPLOAD = 128 * 1024**2
MAX_PIXELS = 100_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS
# TrustMark 0.9.2. Check against both the release checksums and pinned hashes
# before allowing the model loader to open the weights, including cached copies.
HASHES = {
    "trustmark_P.yaml": "43f37103f92efa8bd6b1c5902bb537cc12a981dc699fca19d9bb7de8c62d03d9",
    "encoder_P.ckpt": "659d427f72d16eea4e8fbda175ae72e3a78830dc6cf44b63642a5a4b28a2b4e2",
    "decoder_P.ckpt": "f5f1d570c889c5908c6e4a28c07dc90cf33990ebaf24037254ebe0b8849b1bdc",
    "trustmark_Q.yaml": "43f37103f92efa8bd6b1c5902bb537cc12a981dc699fca19d9bb7de8c62d03d9",
    "encoder_Q.ckpt": "dc382c3f6b4fd568b27d6fbb763d6ffc2d2587126d84afe9d5ee95b4c5d99826",
    "decoder_Q.ckpt": "e3d9cea5406a26590735719f8f15cb10802b11852ae69047eaf4cf17214df781",
}
SOURCES = (
    "https://cai-watermark.adobe.net/watermarking/trustmark-models/",
    "https://huggingface.co/briaai/trustmark-weights/resolve/main/",
    "https://huggingface.co/shelock/watermark-trustmark-model/resolve/main/",
)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def prepare_models(model):
    if model not in ("P", "Q"):
        raise ValueError("未知的水印模型。")
    folder = Path(find_spec("trustmark").origin).parent / "models"
    folder.mkdir(exist_ok=True)
    for name, expected in HASHES.items():
        if f"_{model}." not in name:
            continue
        target = folder / name
        if target.is_file() and digest(target.read_bytes()) == expected:
            continue
        for base in SOURCES:
            try:
                print(f"正在下载 {name} …", flush=True)
                with urlopen(base + name, timeout=60) as response:
                    data = response.read(50_000_000)
                if digest(data) != expected:
                    continue
                with NamedTemporaryFile(dir=folder, delete=False) as temp:
                    temp.write(data)
                Path(temp.name).replace(target)
                break
            except OSError as error:
                print(f"{name} 下载失败，{error}")
        else:
            raise ValueError(f"无法下载或验证 {name}，请检查网络后重试。")


@lru_cache(maxsize=2)
def engine(model):
    prepare_models(model)
    import torch
    from trustmark import TrustMark

    torch.set_num_threads(min(4, torch.get_num_threads()))
    return TrustMark(model_type=model, device="cpu", verbose=False, loadRemover=False)


def open_image(data, *, importing=False):
    try:
        with Image.open(io.BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as source:
            if getattr(source, "is_animated", False):
                raise ValueError("仅支持静态图片，请先导出单帧。")
            if source.width * source.height > MAX_PIXELS:
                raise ValueError("请先将原图缩小至 1 亿像素以内。")
            ImageOps.exif_transpose(source, in_place=True)
            has_alpha = source.has_transparency_data
            profile = source.info.get("icc_profile")
            if importing and profile:
                # Convert to sRGB before stripping the original metadata.
                try:
                    rgb = ImageCms.profileToProfile(
                        source if source.mode in ("RGB", "CMYK", "L") else source.convert("RGB"),
                        ImageCms.ImageCmsProfile(io.BytesIO(profile)),
                        ImageCms.createProfile("sRGB"), outputMode="RGB",
                    )
                except (ImageCms.PyCMSError, OSError) as error:
                    raise ValueError("色彩配置不兼容，请先导出为 sRGB 图片。") from error
            else:
                rgb = source.convert("RGB")
            if importing and has_alpha:
                alpha = source.convert("RGBA").getchannel("A")
                if alpha.getbbox() is None:
                    raise ValueError("整张图都是透明的，请检查原稿。")
                # Discard any hidden content in fully transparent source pixels.
                rgb.paste((0, 0, 0), mask=alpha.point(lambda x: 0 if x else 255))
                rgb.putalpha(alpha)
            rgb.info.clear()
            return rgb
    except (OSError, SyntaxError, Image.DecompressionBombError) as error:
        raise ValueError("图片无法读取，请使用完整的静态 PNG、JPEG 或 WebP。") from error


def read_code(rgb, model):
    code, present, _ = engine(model).decode(rgb)
    return code if present else None


def detect(data):
    rgb = open_image(data)
    unavailable = None
    for model in ("P", "Q"):
        try:
            code = read_code(rgb, model)
        except ValueError as error:
            unavailable = error
            continue
        # A different decoder can occasionally report an unrelated bit string.
        if code and re.fullmatch(r"SK[0-9]{6}", code):
            return code
    if unavailable:
        raise unavailable
    return None


def export(image, code, limit, quality):
    scaled = image.copy()
    scaled.thumbnail((limit, limit), Image.Resampling.LANCZOS)
    rgb = scaled.convert("RGB")
    # Always start from the clean pixels. Try preserving more signal in WebP
    # before increasing the strength, especially on flat backgrounds.
    for strength in (0.45, 0.60, 0.75):
        marked = engine("P").encode(rgb, code, WM_STRENGTH=strength)
        if scaled.mode == "RGBA":
            marked.putalpha(scaled.getchannel("A"))
        for q in ((quality, 98) if strength == 0.45 else (98,)):
            stream = io.BytesIO()
            # exact keeps the watermark signal in transparent regions intact.
            marked.save(stream, "WEBP", quality=q, method=5, exact=True)
            data = stream.getvalue()
            if read_code(open_image(data), "P") == code:
                return data, scaled.size
    raise ValueError(f"{limit}px 版本未能回读正确编号。没有写入画廊，请尝试更清晰或带底色的原稿。")


def process(data, code):
    source = open_image(data, importing=True)
    full, size = export(source, code, 3840, 97)
    thumb = full if max(size) <= 640 else export(source, code, 640, 92)[0]
    return full, thumb, size


if __name__ == "__main__":
    engine("P")
    engine("Q")
    print("TrustMark P 和 Q 已就绪。")
