"""
pdf_gen.py - Official PDF Receipt and Financial Report generator using ReportLab.
"""
import io
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle

DARK_GREEN = colors.HexColor("#0B3D2E")
GOLD = colors.HexColor("#C9A227")
SOFT_MINT = colors.HexColor("#F4F9F6")
BORDER = colors.HexColor("#D8E4DF")
TEXT_DARK = colors.HexColor("#12211B")
TEXT_MUTED = colors.HexColor("#4F635B")

APP_NAME_EN = "AMBARDI MUMBAI GODAVARIYA BHAYU KUTUMB"
SUBTITLE_EN = "Digital Management System"


def fmt_inr(amount):
    num = float(amount or 0)
    neg = num < 0
    s = f"{abs(num):.2f}"
    int_part, dec_part = s.split(".")
    if len(int_part) > 3:
        last3 = int_part[-3:]
        rest = int_part[:-3]
        groups = []
        while len(rest) > 2:
            groups.insert(0, rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.insert(0, rest)
        int_part = ",".join(groups) + "," + last3
    formatted = int_part if dec_part == "00" else f"{int_part}.{dec_part}"
    return f"{'-' if neg else ''}Rs. {formatted}"


def amount_to_words_inr(amount):
    num = int(abs(float(amount or 0)))
    if num == 0:
        return "Zero Rupees Only"
    ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
            "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
            "Seventeen", "Eighteen", "Nineteen"]
    tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

    def two(n):
        return ones[n] if n < 20 else tens[n // 10] + (f" {ones[n % 10]}" if n % 10 else "")

    def three(n):
        h, r = divmod(n, 100)
        return (f"{ones[h]} Hundred" + (" " if r else "") if h else "") + (two(r) if r else "")

    parts = []
    crore, rem = divmod(num, 10000000)
    lakh, rem = divmod(rem, 100000)
    thousand, rem = divmod(rem, 1000)
    if crore:
        parts.append(f"{three(crore)} Crore")
    if lakh:
        parts.append(f"{two(lakh)} Lakh")
    if thousand:
        parts.append(f"{two(thousand)} Thousand")
    if rem:
        parts.append(three(rem))
    return " ".join(parts) + " Rupees Only"


def build_receipt_pdf(contrib, generated_at_str):
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("OrgTitle", parent=styles["Heading1"], fontSize=15, textColor=colors.white, alignment=1, spaceAfter=2)
    sub_st = ParagraphStyle("OrgSub", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#E5C158"), alignment=1)
    lbl_st = ParagraphStyle("Lbl", parent=styles["Normal"], fontSize=9.5, textColor=TEXT_MUTED)
    val_st = ParagraphStyle("Val", parent=styles["Normal"], fontSize=10, textColor=TEXT_DARK)
    amt_st = ParagraphStyle("Amt", parent=styles["Heading1"], fontSize=18, textColor=DARK_GREEN, alignment=2)

    elems = []
    header_tbl = Table([[Paragraph(f"<b>{APP_NAME_EN}</b>", title_st)], [Paragraph(f"{SUBTITLE_EN} • OFFICIAL CONTRIBUTION RECEIPT", sub_st)]], colWidths=[174 * mm])
    header_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), DARK_GREEN),
        ("TOPPADDING", (0, 0), (-1, 0), 14),
        ("BOTTOMPADDING", (0, -1), (-1, -1), 12),
        ("LINEBELOW", (0, -1), (-1, -1), 3, GOLD),
    ]))
    elems.append(header_tbl)
    elems.append(Spacer(1, 5 * mm))

    meta_tbl = Table([[
        Paragraph(f"<b>Receipt No:</b> {contrib['receiptNo']}", val_st),
        Paragraph("<b>STATUS: VERIFIED</b>", ParagraphStyle("V", parent=val_st, textColor=DARK_GREEN, alignment=1)),
        Paragraph(f"<b>Date:</b> {str(contrib.get('verifiedAt') or contrib.get('createdAt') or '')[:10]}", ParagraphStyle("R", parent=val_st, alignment=2)),
    ]], colWidths=[62 * mm, 54 * mm, 58 * mm])
    meta_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SOFT_MINT),
        ("BOX", (0, 0), (-1, -1), 0.75, BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ]))
    elems.append(meta_tbl)
    elems.append(Spacer(1, 5 * mm))

    rows = [
        ("Received From", contrib["memberName"]),
        ("Village / Area", contrib["area"]),
        ("Mobile Number", contrib["mobile"]),
        ("Payment Mode", contrib["paymentMode"]),
        ("Transaction Ref", contrib.get("transactionId") or "-"),
        ("Remarks", contrib.get("remarks") or "Community Contribution"),
    ]
    detail_tbl = Table([[Paragraph(f"<b>{k}</b>", lbl_st), Paragraph(str(v), val_st)] for k, v in rows], colWidths=[58 * mm, 116 * mm])
    detail_tbl.setStyle(TableStyle([
        ("LINEBELOW", (0, 0), (-1, -1), 0.5, BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]))
    elems.append(detail_tbl)
    elems.append(Spacer(1, 6 * mm))

    amt_tbl = Table([[
        Paragraph(f"<b>Contribution Amount</b><br/><font size='8.5' color='#4F635B'>{amount_to_words_inr(contrib['amount'])}</font>", val_st),
        Paragraph(f"<b>{fmt_inr(contrib['amount'])}</b>", amt_st),
    ]], colWidths=[114 * mm, 60 * mm])
    amt_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SOFT_MINT),
        ("BOX", (0, 0), (-1, -1), 1.4, GOLD),
        ("TOPPADDING", (0, 0), (-1, -1), 10),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    elems.append(amt_tbl)
    elems.append(Spacer(1, 10 * mm))

    foot_tbl = Table([[
        Paragraph(f"Thank you for your generous contribution.<br/><font size='8' color='#4F635B'>Generated: {generated_at_str} IST</font>", lbl_st),
        Paragraph(f"<b>VERIFIED BY: {contrib.get('verifiedBy') or 'Committee'}</b><br/><font size='8' color='#4F635B'>Authorized Signatory</font>", ParagraphStyle("FR", parent=lbl_st, alignment=2)),
    ]], colWidths=[94 * mm, 80 * mm])
    foot_tbl.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 0.75, BORDER), ("TOPPADDING", (0, 0), (-1, -1), 8)]))
    elems.append(foot_tbl)

    doc.build(elems)
    return buf.getvalue()


def build_report_pdf(report_data, generated_by):
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=15 * mm, rightMargin=15 * mm, topMargin=15 * mm, bottomMargin=15 * mm)
    styles = getSampleStyleSheet()
    title_st = ParagraphStyle("RT", parent=styles["Heading1"], fontSize=14, textColor=DARK_GREEN, spaceAfter=2)
    meta_st = ParagraphStyle("RM", parent=styles["Normal"], fontSize=8.5, textColor=TEXT_MUTED, spaceAfter=8)
    cell_st = ParagraphStyle("RC", parent=styles["Normal"], fontSize=8.5, textColor=TEXT_DARK)
    head_st = ParagraphStyle("RH", parent=styles["Normal"], fontSize=8.5, textColor=colors.white)

    elems = [
        Paragraph(f"<b>{APP_NAME_EN}</b>", title_st),
        Paragraph(f"{report_data['title']} • Generated {report_data['generatedAt']} IST by {generated_by}", meta_st),
    ]

    s = report_data["summary"]
    if report_data["reportType"] == "pending":
        kpi_row = [[
            Paragraph(f"<b>Pending Members</b><br/>{s['pendingMembersCount']}", cell_st),
            Paragraph(f"<b>Total Pledged</b><br/>{fmt_inr(s['totalPledged'])}", cell_st),
            Paragraph(f"<b>Total Pending</b><br/>{fmt_inr(s['totalPending'])}", cell_st),
        ]]
        headers = ["Member", "Area", "Mobile", "Pledged", "Paid", "Pending"]
        col_w = [44 * mm, 32 * mm, 26 * mm, 26 * mm, 26 * mm, 26 * mm]
        body = [[r["name"], r["area"], r["mobile"], fmt_inr(r["pledged"]), fmt_inr(r["paid"]), fmt_inr(r["pending"])] for r in report_data["rows"]]
    elif report_data["reportType"] == "summary":
        kpi_row = [[
            Paragraph(f"<b>Total Income</b><br/>{fmt_inr(s['totalIncome'])}", cell_st),
            Paragraph(f"<b>Total Expense</b><br/>{fmt_inr(s['totalExpense'])}", cell_st),
            Paragraph(f"<b>Net Balance</b><br/>{fmt_inr(s['netBalance'])}", cell_st),
        ]]
        headers = ["Category", "Income", "Expense", "Net"]
        col_w = [72 * mm, 36 * mm, 36 * mm, 36 * mm]
        body = [[r["category"], fmt_inr(r["income"]), fmt_inr(r["expense"]), fmt_inr(r["net"])] for r in report_data["rows"]]
    else:
        kpi_row = [[
            Paragraph(f"<b>Total Income</b><br/>{fmt_inr(s['totalIncome'])}", cell_st),
            Paragraph(f"<b>Total Expense</b><br/>{fmt_inr(s['totalExpense'])}", cell_st),
            Paragraph(f"<b>Net Balance</b><br/>{fmt_inr(s['netBalance'])}", cell_st),
        ]]
        headers = ["Date", "Description", "Category", "Income", "Expense", "By"]
        col_w = [22 * mm, 58 * mm, 32 * mm, 24 * mm, 24 * mm, 20 * mm]
        body = [[r["date"], r["description"], r["category"], fmt_inr(r["income"]) if r["income"] else "-", fmt_inr(r["expense"]) if r["expense"] else "-", r["addedBy"]] for r in report_data["rows"]]

    kpi_tbl = Table(kpi_row, colWidths=[60 * mm, 60 * mm, 60 * mm])
    kpi_tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), SOFT_MINT),
        ("BOX", (0, 0), (-1, -1), 0.75, GOLD),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
    ]))
    elems.append(kpi_tbl)
    elems.append(Spacer(1, 5 * mm))

    table_data = [[Paragraph(f"<b>{h}</b>", head_st) for h in headers]]
    if not body:
        table_data.append([Paragraph("No records found for this period.", cell_st)] + [""] * (len(headers) - 1))
    else:
        for row in body:
            table_data.append([Paragraph(str(v), cell_st) for v in row])

    tbl = Table(table_data, colWidths=col_w, repeatRows=1)
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), DARK_GREEN),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SOFT_MINT]),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, BORDER),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
    ]))
    elems.append(tbl)

    doc.build(elems)
    return buf.getvalue()
