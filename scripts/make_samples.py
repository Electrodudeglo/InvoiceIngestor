"""Generate sample supplier invoices to upload into the app.

Each one matches an open PO in src/data.js (PO-10240 to PO-10243).
Run:  pip install reportlab pillow  then  python scripts/make_samples.py
The scanned sample also needs pdftoppm (poppler) on the PATH.
"""
import os
import random
import subprocess
import tempfile

from PIL import Image, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

OUT = os.path.join(os.path.dirname(__file__), "..", "samples")

SAMPLES = [
    dict(file="greenleaf-GL-4502.pdf", supplier="Greenleaf Nurseries", addr="Teme Lane, Tenbury Wells, WR15 8AA",
         inv="GL-4502", date="1 Dec 2026", po="PO-10240", site="Kidderminster", vat=20,
         lines=[("PLT-LAV-2L", "Lavender Hidcote 2L", 80, 3.40), ("PLT-HEB-3L", "Hebe Pink Paradise 3L", 30, 4.85)],
         note="Clean: should go straight through"),
    dict(file="severn-dairy-SVD-21007.pdf", supplier="Severn Valley Dairy", addr="Mill Farm, Bewdley, DY12 1AB",
         inv="SVD-21007", date="2 Dec 2026", po="PO-10241", site="Leominster cafe", vat=0,
         lines=[("MILK-WH-4L", "Whole milk 4L", 30, 3.15), ("CREAM-DBL-1L", "Double cream 1L", 10, 4.60)],
         note="Clean, zero-rated VAT"),
    dict(file="marlow-MGT-1017.pdf", supplier="Marlow Garden Tools", addr="14 Forge Street, Redditch, B97 4AA",
         inv="MGT-1017", date="2 Dec 2026", po="PO-10243", site="Bromsgrove", vat=20,
         lines=[("SPADE-SS", "Stainless border spade", 10, 18.60), ("TROW-ERG", "Ergonomic trowel", 20, 13.20)],
         note="Exception: trowel price above PO"),
    dict(file="ashby-scan-AB-11990.jpg", supplier="Ashby Compost & Bark", addr="Unit 7, Ashby Trading Estate, LE65 1AA",
         inv="AB/11990", date="30 Nov 2026", po="PO-10242", site="Bromsgrove", vat=20,
         lines=[("COMP-MP-50", "Multi-purpose compost 50L", 150, 3.10), ("BARK-60", "Bark chippings 60L", 40, 4.20)],
         note="Scanned paper invoice, clean", scan=True),
]


def draw(path, s):
    c = canvas.Canvas(path, pagesize=A4)
    w, h = A4
    c.setFont("Helvetica-Bold", 20); c.drawString(50, h - 70, s["supplier"])
    c.setFont("Helvetica", 10); c.drawString(50, h - 86, s["addr"]); c.drawString(50, h - 100, "VAT reg. GB 123 4567 89")
    c.setFont("Helvetica-Bold", 22); c.drawRightString(w - 50, h - 70, "INVOICE")
    c.setLineWidth(2); c.line(50, h - 112, w - 50, h - 112)
    c.setFont("Helvetica", 10)
    c.drawString(50, h - 135, "Bill to:")
    c.setFont("Helvetica-Bold", 11); c.drawString(50, h - 150, "Fernhallow Garden Centres Ltd")
    c.setFont("Helvetica", 10); c.drawString(50, h - 164, f"Accounts Payable, {s['site']}")
    for i, (k, v) in enumerate([("Invoice no.", s["inv"]), ("Invoice date", s["date"]), ("Your order", s["po"]), ("Terms", "30 days")]):
        c.drawString(w - 230, h - 135 - i * 15, k); c.drawRightString(w - 50, h - 135 - i * 15, v)
    y = h - 225
    c.setFont("Helvetica-Bold", 10)
    for x, t in [(50, "Code"), (150, "Description")]: c.drawString(x, y, t)
    for x, t in [(400, "Qty"), (470, "Unit price"), (w - 50, "Amount")]: c.drawRightString(x, y, t)
    c.setLineWidth(.5); c.line(50, y - 6, w - 50, y - 6)
    c.setFont("Helvetica", 10)
    net = 0
    for code, desc, q, p in s["lines"]:
        y -= 22; amt = round(q * p, 2); net += amt
        c.drawString(50, y, code); c.drawString(150, y, desc)
        c.drawRightString(400, y, str(q)); c.drawRightString(470, y, f"£{p:,.2f}"); c.drawRightString(w - 50, y, f"£{amt:,.2f}")
    net = round(net, 2); vat = round(net * s["vat"] / 100, 2)
    y -= 40
    for label, val, bold in [("Net", net, False), (f"VAT @ {s['vat']}%", vat, False), ("Total due", net + vat, True)]:
        c.setFont("Helvetica-Bold" if bold else "Helvetica", 11)
        c.drawString(w - 230, y, label); c.drawRightString(w - 50, y, f"£{val:,.2f}"); y -= 18
    c.setFont("Helvetica", 9); c.drawString(50, 60, "Payment by BACS. Please quote the invoice number.")
    c.save()
    return net, vat


def scanify(pdf, jpg):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run(["pdftoppm", "-r", "110", "-png", "-singlefile", pdf, os.path.join(d, "p")], check=True)
        im = Image.open(os.path.join(d, "p.png")).convert("L")
    im = im.rotate(-1.4, expand=True, fillcolor=235)
    px = im.load(); random.seed(4)
    for _ in range(im.width * im.height // 60):
        x, y = random.randrange(im.width), random.randrange(im.height)
        px[x, y] = max(0, px[x, y] - random.randint(30, 90))
    im = im.filter(ImageFilter.GaussianBlur(.6)).point(lambda v: int(25 + v * .85))
    im.save(jpg, quality=70)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    for s in SAMPLES:
        target = os.path.join(OUT, s["file"])
        if s.get("scan"):
            tmp = target.replace(".jpg", ".tmp.pdf"); net, vat = draw(tmp, s); scanify(tmp, target); os.remove(tmp)
        else:
            net, vat = draw(target, s)
        print(f"{s['file']:<30} net £{net:,.2f}  total £{net + vat:,.2f}  ({s['note']})")
