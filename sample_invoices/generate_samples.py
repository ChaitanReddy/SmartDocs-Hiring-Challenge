"""
Generates 5 realistic synthetic test invoices for SmartDocs:
1. test1_normal_invoice.pdf - Complete, mathematically consistent invoice
2. test2_scanned_invoice.png - Image-based invoice requiring OCR
3. test3_missing_info.pdf - Missing invoice number and due date
4. test4_financial_mismatch.pdf - Line items and total do not match subtotal + tax
5. test5_duplicate_invoice.pdf - Duplicate of Test 1 (same vendor & invoice number)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import LETTER
from reportlab.pdfgen import canvas

OUT_DIR = Path(__file__).parent


def _draw_pdf_invoice(filename: str, lines: list[str]) -> None:
    c = canvas.Canvas(str(OUT_DIR / filename), pagesize=LETTER)
    y = 750
    c.setFont("Helvetica-Bold", 14)
    c.drawString(50, y, lines[0])
    y -= 28
    c.setFont("Helvetica", 11)
    for line in lines[1:]:
        c.drawString(50, y, line)
        y -= 18
    c.save()


def generate_all() -> None:
    # Test 1: Normal invoice
    _draw_pdf_invoice(
        "test1_normal_invoice.pdf",
        [
            "INVOICE - CivicRoad Maintenance Ltd",
            "Address: 42 Oakwood Industrial Park, Springfield",
            "Contact: billing@civicroad.example | +1-555-0142",
            "Invoice Number: INV-2026-1001",
            "Invoice Date: 2026-11-15",
            "Due Date: 2026-12-15",
            "PO Number: PO-88412",
            "Currency: USD",
            "------------------------------------------------------------",
            "Line Items:",
            "1. Asphalt Patching Mix (Qty: 10, Unit Price: 120.00) -> 1200.00",
            "2. Traffic Cone Rental (Qty: 20, Unit Price: 15.00) -> 300.00",
            "------------------------------------------------------------",
            "Subtotal: 1500.00",
            "Tax (10%): 150.00",
            "Discount: 0.00",
            "Total Amount: 1650.00",
            "Amount Due: 1650.00",
            "Payment Terms: Net 30",
        ],
    )

    # Test 2: Scanned invoice (PNG image)
    img = Image.new("RGB", (900, 700), color="white")
    draw = ImageDraw.Draw(img)
    font = ImageFont.load_default()
    scanned_lines = [
        "INVOICE - GreenScape Municipal Services",
        "Address: 19 Meadow Lane, Springfield",
        "Invoice Number: GS-2026-409",
        "Invoice Date: 2026-11-20",
        "Due Date: 2026-12-20",
        "Currency: USD",
        "",
        "Line Items:",
        "1. Park Lawn Mowing (Qty: 4, Unit Price: 250.00) -> 1000.00",
        "2. Tree Pruning Service (Qty: 2, Unit Price: 175.00) -> 350.00",
        "",
        "Subtotal: 1350.00",
        "Tax: 135.00",
        "Total Amount: 1485.00",
        "Amount Due: 1485.00",
    ]
    y = 40
    for line in scanned_lines:
        draw.text((40, y), line, fill="black", font=font)
        y += 30
    img.save(OUT_DIR / "test2_scanned_invoice.png")

    # Test 3: Missing information (missing invoice number and due date)
    _draw_pdf_invoice(
        "test3_missing_info.pdf",
        [
            "INVOICE - MetroClean Janitorial Co.",
            "Address: 88 River Street, Springfield",
            "Invoice Date: 2026-11-22",
            "Currency: USD",
            "------------------------------------------------------------",
            "Line Items:",
            "1. Town Hall Deep Clean (Qty: 1, Unit Price: 850.00) -> 850.00",
            "------------------------------------------------------------",
            "Subtotal: 850.00",
            "Tax: 85.00",
            "Total Amount: 935.00",
        ],
    )

    # Test 4: Financial inconsistency
    _draw_pdf_invoice(
        "test4_financial_mismatch.pdf",
        [
            "INVOICE - BrightLight Electrical Corp",
            "Address: 500 Volt Ave, Springfield",
            "Invoice Number: BL-2026-778",
            "Invoice Date: 2026-11-25",
            "Due Date: 2026-12-25",
            "Currency: USD",
            "------------------------------------------------------------",
            "Line Items:",
            "1. LED Streetlight Bulb (Qty: 10, Unit Price: 45.00) -> 450.00",
            "2. Installation Labor (Qty: 5, Unit Price: 80.00) -> 400.00",
            "------------------------------------------------------------",
            "Subtotal: 850.00",
            "Tax: 85.00",
            "Total Amount: 1050.00",  # Deliberate mismatch: 850 + 85 = 935.00
            "Amount Due: 1050.00",
        ],
    )

    # Test 5: Duplicate of Test 1
    _draw_pdf_invoice(
        "test5_duplicate_invoice.pdf",
        [
            "INVOICE - CivicRoad Maintenance Ltd",
            "Address: 42 Oakwood Industrial Park, Springfield",
            "Invoice Number: INV-2026-1001",
            "Invoice Date: 2026-11-15",
            "Due Date: 2026-12-15",
            "Currency: USD",
            "Subtotal: 1500.00",
            "Tax: 150.00",
            "Total Amount: 1650.00",
        ],
    )
    print(f"Generated 5 synthetic test invoices in {OUT_DIR}")


if __name__ == "__main__":
    generate_all()
