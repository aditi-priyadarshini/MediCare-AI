"""One page of a stored document as a plain JPEG.

The browser never gets the original to display: a PDF can carry scripts, links and forms, and a
photo its place and time. Drawing the page here leaves only pixels. Nothing is written to disk.
"""

import io

from app.records.extract import _pdfium

MAX_WIDTH = 1400
MAX_HEIGHT = 4000
MAX_PAGES = 50


class NotShown(Exception):  # noqa: N818 - says what happened
    """The page cannot be drawn: damaged, protected, too large, or there is no such page."""


def _jpeg(img) -> bytes:
    from PIL import Image

    if img.mode != "RGB":  # transparent parts become white, not black
        img = img.convert("RGBA")
        sheet = Image.new("RGB", img.size, "white")
        sheet.paste(img, mask=img.getchannel("A"))
        img = sheet
    img.thumbnail((MAX_WIDTH, MAX_HEIGHT))
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=85)  # a new file: no EXIF is carried over
    return out.getvalue()


def _photo(data: bytes, max_pixels: int) -> bytes:
    from PIL import Image, ImageOps

    with Image.open(io.BytesIO(data)) as img:
        if img.width * img.height > max_pixels:
            raise NotShown
        return _jpeg(ImageOps.exif_transpose(img))


def _pdf_page(data: bytes, number: int) -> tuple[bytes, int]:
    import pypdfium2 as pdfium

    with _pdfium:
        pdf = pdfium.PdfDocument(data)
        try:
            pages = min(len(pdf), MAX_PAGES)
            if number > pages:
                raise NotShown
            page = pdf[number - 1]
            width, height = page.get_size()
            if width <= 0 or height <= 0:
                raise NotShown
            scale = min(MAX_WIDTH / width, MAX_HEIGHT / height)
            return _jpeg(page.render(scale=scale).to_pil()), pages
        finally:
            pdf.close()


def draw(data: bytes, content_type: str, number: int, max_pixels: int) -> tuple[bytes, int]:
    """(JPEG, number of pages). `number` counts from 1."""
    try:
        if content_type == "application/pdf":
            return _pdf_page(data, number)
        if number != 1:
            raise NotShown
        return _photo(data, max_pixels), 1
    except NotShown:
        raise
    except Exception as exc:  # both libraries raise many types for damaged or hostile files
        raise NotShown from exc
