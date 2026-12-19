"""The pixel payload and the independently readable, public WebP attribution."""
import io
import re
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape

from PIL import Image

COMMISSIONER = "@sorakage033"
GALLERY_URL = "https://sorakage.com/gallery/"
NS = {
    "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    "dc": "http://purl.org/dc/elements/1.1/",
    "sk": "https://sorakage.com/ns/gallery/1.0/",
}


def pack(commissioner, code):
    """Eight base-26 letters, three decimal digits and a six-digit ID fit in 68 bits."""
    if not re.fullmatch(r"@[a-z]{8}[0-9]{3}", commissioner) or not re.fullmatch(r"SK[0-9]{6}", code):
        raise ValueError("账号或编号不符合 68 位水印格式。")
    name = 0
    for letter in commissioner[1:9]:
        name = name * 26 + ord(letter) - ord("a")
    number = (name * 1000 + int(commissioner[9:])) * 1_000_000 + int(code[2:])
    return f"{number:068b}"


def unpack(bits):
    if not re.fullmatch(r"[01]{68}", bits):
        return None
    account, number = divmod(int(bits, 2), 1_000_000)
    name, suffix = divmod(account, 1000)
    if name >= 26 ** 8:
        return None
    letters = ""
    for _ in range(8):
        name, index = divmod(name, 26)
        letters = chr(ord("a") + index) + letters
    return f"@{letters}{suffix:03d}", f"SK{number:06d}"


def xmp_packet(code, artist):
    # Write only the explicit public fields. Never merge the original's metadata.
    creator = (f"<dc:creator><rdf:Seq><rdf:li>{escape(artist)}</rdf:li></rdf:Seq></dc:creator>"
               if artist else "")
    return (
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">'
        f'<rdf:RDF xmlns:rdf="{NS["rdf"]}">'
        f'<rdf:Description rdf:about="" xmlns:dc="{NS["dc"]}" xmlns:sk="{NS["sk"]}">'
        f'<sk:Commissioner>{COMMISSIONER}</sk:Commissioner>'
        '<dc:description><rdf:Alt><rdf:li xml:lang="x-default">'
        f'Commissioned by {COMMISSIONER}</rdf:li></rdf:Alt></dc:description>'
        f'<dc:source>{GALLERY_URL}</dc:source><dc:identifier>{escape(code)}</dc:identifier>'
        f'{creator}</rdf:Description></rdf:RDF></x:xmpmeta>'
    ).encode("utf-8")


def packet_from(data):
    with Image.open(io.BytesIO(data), formats=("WEBP",)) as image:
        return image.info.get("xmp", b"")


def read_xmp(data):
    """Read file metadata separately. It is never evidence of a pixel watermark."""
    if data[:4] != b"RIFF" or data[8:12] != b"WEBP":
        return None
    packet = packet_from(data)
    if not packet or len(packet) > 8192 or b"<!" in packet or b"\0" in packet:
        return None
    try:
        root = ET.fromstring(packet.decode("utf-8"))
    except (ET.ParseError, UnicodeError):
        return None
    description = root.find("rdf:RDF/rdf:Description", NS)
    if description is None or description.find("sk:Commissioner", NS) is None:
        return None
    return {
        "commissioner": description.findtext("sk:Commissioner", "", NS),
        "code": description.findtext("dc:identifier", "", NS),
        "source": description.findtext("dc:source", "", NS),
        "artist": description.findtext("dc:creator/rdf:Seq/rdf:li", "", NS),
    }


def update_artist(data, code, previous, artist):
    """Replace just the final XMP chunk in a verified studio export, without recompression."""
    def chunk(packet):
        return b"XMP " + len(packet).to_bytes(4, "little") + packet + b"\0" * (len(packet) % 2)

    current = packet_from(data)
    if not current:
        return data  # Legacy text-only export. Re-export the original to upgrade it.
    if current != xmp_packet(code, previous) or not data.endswith(chunk(current)):
        raise ValueError("图片的 XMP 信息与画廊不一致，请使用原稿重新导出。")
    packet = xmp_packet(code, artist)
    body = data[8:-len(chunk(current))] + chunk(packet)
    result = b"RIFF" + len(body).to_bytes(4, "little") + body
    if packet_from(result) != packet:
        raise ValueError("画师署名写入失败。")
    return result
