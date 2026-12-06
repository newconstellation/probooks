#!/usr/bin/env python3
"""Convert a QuickBooks Online "Export data" bundle into ProBooks import files.

Usage:
    python3 qbo_to_probooks.py <folder with the unzipped QBO export> <output folder>

Reads Journal.xlsx (every transaction, all dates), Balance_sheet.xlsx and
Profit_and_loss.xlsx (to learn each account's type, since the bundle has no
account list), Customers.xlsx and Vendors.xlsx.

Writes CSV files whose headers match ProBooks' import field labels, so the
import screen maps every column on its own. Import them in the numbered order:

    1-accounts.csv        top-level accounts
    2-sub-accounts.csv    sub-accounts (their parent must exist first)
    3-clients.csv         QuickBooks customers
    4-vendors.csv
    5-items.csv           one service item used by the open invoices
    6-expenses.csv        simple QuickBooks expenses/checks (one bank line, one
                          expense category) as real ProBooks expenses, so they
                          can be tagged and recategorized later
    7-journals.csv        every other QuickBooks transaction as a published journal
    8-open-invoices.csv   invoices still unpaid, so they can be collected

Pass --partners "Name One,Name Two" to add a capital (contributions) and a
draws equity account for each partner of a partnership.

How the open invoices stay correct: each history journal keeps its A/R lines,
so A/R per client matches QuickBooks. Each open invoice is then re-created as
a real invoice whose line goes to the "QuickBooks Conversion" income account,
and 7-journals.csv carries a same-day journal (debit QuickBooks Conversion,
credit A/R) for the same amount. A/R and income therefore are not doubled, and
the conversion account nets to zero on every date.

Which invoices are open is worked out per client by applying payments to the
oldest invoices first (the QuickBooks journal does not say which invoice a
payment paid). A report of the result is written to import-report.md.
"""
import csv
import collections
import datetime as dt
import os
import re
import sys

import openpyxl

CONVERSION_ACCOUNT = "QuickBooks Conversion"
CONVERSION_ITEM = "QuickBooks open balance"

# QuickBooks report section -> ProBooks account type label.
SECTION_TYPES = {
    "Bank Accounts": "Bank",
    "Accounts Receivable": "Accounts Receivable",
    "Other Current Assets": "Other Current Asset",
    "Fixed Assets": "Fixed Asset",
    "Other Assets": "Non-Current Asset",
    "Accounts Payable": "Accounts Payable",
    "Credit Cards": "Credit Card",
    "Other Current Liabilities": "Other Current Liability",
    "Long-Term Liabilities": "Long Term Liability",
    "Long Term Liabilities": "Long Term Liability",
    "Equity": "Equity",
    "Income": "Income",
    "Cost of Goods Sold": "Cost of Goods Sold",
    "Expenses": "Expense",
    "Other Income": "Other Income",
    "Other Expenses": "Other Expense",
}

# Report rows that group accounts but are not accounts themselves.
GROUP_ROWS = {
    "ASSETS", "Current Assets", "LIABILITIES AND EQUITY", "Liabilities",
    "Current Liabilities", "Long-Term Liabilities", "Gross Profit",
    "Net Operating Income", "Net Other Income", "Net Income",
}

# QuickBooks accounts that ProBooks already has under another name.
RENAME_ACCOUNTS = {
    "Payments to deposit": "Undeposited Funds",
    "Accounts Receivable (A/R)": "Accounts Receivable (A/R)",
    "Accounts Payable (A/P)": "Accounts Payable (A/P)",
}

# Accounts every ProBooks business starts with (database seeds). Matching
# QuickBooks accounts are reused instead of created.
PROBOOKS_DEFAULT_ACCOUNTS = {
    "Other Expenses", "Tax Payable", "Unearned Revenue", "Prepaid Expenses",
    "Stripe Clearing", "Discount", "Purchase Discount", "Other Charges",
    "Bank Account", "Saving Bank Account", "Undeposited Funds", "Petty Cash",
    "Computer Equipment", "Office Equipment", "Accounts Receivable (A/R)",
    "Inventory Asset", "Accounts Payable (A/P)", "Owner A Drawings", "Loan",
    "Opening Balance Liabilities", "Revenue Received in Advance",
    "Retained Earnings", "Opening Balance Equity", "Owner's Equity", "Drawings",
    "Cost of Goods Sold", "Office expenses", "Rent", "Exchange Gain or Loss",
    "Bank Fees and Charges", "Depreciation Expense", "Sales of Product Income",
    "Sales of Service Income", "Uncategorized Income", "Other Income",
}


def rows(path):
    ws = openpyxl.load_workbook(path, data_only=True).active
    return list(ws.iter_rows(values_only=True))


def money(v):
    return round(float(v or 0), 2)


def fmt_num(v):
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def clean(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def iso(date_text):
    if isinstance(date_text, (dt.date, dt.datetime)):
        return date_text.strftime("%Y-%m-%d")
    return dt.datetime.strptime(date_text, "%m/%d/%Y").strftime("%Y-%m-%d")


def contact_name(name):
    """QuickBooks sub-customers are "Parent:Child"; ProBooks names can't nest."""
    return " - ".join(p.strip() for p in str(name).split(":")) if name else name


# --------------------------------------------------------------------------
# Accounts
# --------------------------------------------------------------------------
def account_sections(*report_paths):
    """Map each account path ("Parent:Child") to its ProBooks type label."""
    types = {}
    for path in report_paths:
        stack = []  # (indent, label)
        for r in rows(path)[5:]:
            label = r[0]
            if not isinstance(label, str) or not label.strip():
                continue
            text = label.strip()
            if text.startswith("Total ") or text.startswith("TOTAL "):
                continue
            indent = len(label) - len(label.lstrip(" "))
            while stack and stack[-1][0] >= indent:
                stack.pop()
            stack.append((indent, text))
            labels = [t for _, t in stack]
            section = next((SECTION_TYPES[t] for t in reversed(labels) if t in SECTION_TYPES), None)
            if section is None or text in SECTION_TYPES or text in GROUP_ROWS:
                continue
            # account path = labels after the innermost section/group row
            path_parts = []
            for t in reversed(labels):
                if t in SECTION_TYPES or t in GROUP_ROWS:
                    break
                path_parts.insert(0, t)
            types[":".join(path_parts)] = section
    return types


def build_accounts(journal_accounts, types):
    """Returns (top_level_rows, sub_rows, qb_name -> probooks_name)."""
    names = {}
    top, sub = {}, {}
    all_paths = set(journal_accounts) | set(types)
    # include parents of every sub-account
    for p in list(all_paths):
        parts = p.split(":")
        for i in range(1, len(parts)):
            all_paths.add(":".join(parts[:i]))
    leaf_count = collections.Counter(p.split(":")[-1] for p in all_paths)

    for path in sorted(all_paths, key=lambda p: (p.count(":"), p)):
        parts = path.split(":")
        leaf = parts[-1]
        if path in RENAME_ACCOUNTS:
            names[path] = RENAME_ACCOUNTS[path]
            continue
        name = leaf
        if len(parts) > 1 and (leaf_count[leaf] > 1 or leaf in PROBOOKS_DEFAULT_ACCOUNTS):
            name = f"{parts[-2]} - {leaf}"
        names[path] = name
        if name in PROBOOKS_DEFAULT_ACCOUNTS:
            continue
        acct_type = types.get(path) or types.get(parts[0])
        if acct_type is None:
            raise SystemExit(f"Can't tell the type of account {path!r}")
        row = {
            "Account name": name,
            "Type": acct_type,
            "Description": f"From QuickBooks: {path}",
            "Parent Account": names[":".join(parts[:-1])] if len(parts) > 1 else "",
            "Active": "TRUE",
        }
        (sub if len(parts) > 1 else top)[name] = row
    return list(top.values()), list(sub.values()), names


# --------------------------------------------------------------------------
# Contacts
# --------------------------------------------------------------------------
ADDR_RE = re.compile(r"^(?P<city>.+?)\s+(?P<state>[A-Z]{2})\s+(?P<zip>[A-Z0-9][A-Z0-9 -]{2,9})$")


def parse_address(text):
    out = {"1": "", "2": "", "city": "", "state": "", "zip": "", "country": ""}
    if not text:
        return out
    lines = [l.strip() for l in str(text).split("\n") if l.strip()]
    if lines and lines[-1].upper() in {"US", "USA", "UNITED STATES", "CANADA"}:
        out["country"] = "US" if lines[-1].upper().startswith("U") else "Canada"
        lines = lines[:-1]
    if lines:
        m = ADDR_RE.match(lines[-1])
        if m:
            out.update(city=m["city"], state=m["state"], zip=m["zip"])
            lines = lines[:-1]
        elif len(lines) == 1 and len(lines[0].split()) <= 4:
            parts = lines[0].rsplit(" ", 1)
            if len(parts) == 2 and len(parts[1]) == 2:
                out.update(city=parts[0], state=parts[1])
                lines = []
    out["1"] = lines[0] if lines else ""
    out["2"] = ", ".join(lines[1:])
    return out


def parse_phones(text):
    work = personal = ""
    for line in str(text or "").split("\n"):
        if ":" not in line:
            continue
        kind, num = line.split(":", 1)
        kind, num = kind.strip().lower(), num.strip()
        if kind == "phone" and not work:
            work = num
        elif kind == "mobile" and not personal:
            personal = num
    return work, personal


def read_contacts(path, kind):
    data = rows(path)
    hdr_idx = next(i for i, r in enumerate(data) if r[1] in ("Customer", "Vendor"))
    hdr = data[hdr_idx]
    out = []
    for r in data[hdr_idx + 1:]:
        if not r[1]:
            continue
        rec = dict(zip(hdr, r))
        display = contact_name(rec[kind])
        work, personal = parse_phones(rec.get("Phone Numbers"))
        full = clean(rec.get("Full Name"))
        first, _, last = full.partition(" ") if full and full != rec[kind] else ("", "", "")
        addr = parse_address(rec.get("Billing Address") or rec.get("Address"))
        ship = parse_address(rec.get("Shipping Address") or rec.get("Address"))
        row = {}
        if kind == "Customer":
            row["Customer Type"] = "Business"
        row.update({
            "Display Name": display,
            "Company Name": display if not (first and full == rec[kind]) else "",
            "First Name": first,
            "Last Name": last,
            "Email": clean(rec.get("Email")),
            "Work Phone": work,
            "Personal Phone": personal,
            "Billing Address 1": addr["1"],
            "Billing Address 2": addr["2"],
            "Billing Address City": addr["city"],
            "Billing Address State": addr["state"],
            "Billing Address Postcode": addr["zip"],
            "Billing Address Country": addr["country"],
            "Shipping Address 1": ship["1"],
            "Shipping Address 2": ship["2"],
            "Shipping Address City": ship["city"],
            "Shipping Address State": ship["state"],
            "Shipping Address Postcode": ship["zip"],
            "Shipping Address Country": ship["country"],
            "Note": f"Account #: {rec['Account #']}" if rec.get("Account #") else "",
            "Active": "TRUE",
        })
        out.append(row)
    return out


# --------------------------------------------------------------------------
# Journal
# --------------------------------------------------------------------------
def read_journal(path):
    txns, cur, hdr = [], None, None
    for r in rows(path):
        if hdr is None:
            if len(r) > 1 and r[1] == "Date":
                hdr = r
            continue
        _, date, typ, num, name, memo, acct, dr, cr = (list(r) + [None] * 9)[:9]
        if date:
            cur = dict(date=iso(date), type=typ, num=fmt_num(num), name=name, lines=[])
            txns.append(cur)
        if acct and cur is not None:
            cur["lines"].append(dict(acct=acct, memo=clean(memo), dr=money(dr), cr=money(cr)))
    return txns


def apply_fixups(txns, path):
    """Corrections found by comparing QuickBooks with the bank statements.

    Each fixup names a QuickBooks transaction by date (YYYY-MM-DD), type, name
    and amount, plus one action:
      {"action": "drop"}                       remove a duplicate entry
      {"action": "redate", "to": "YYYY-MM-DD"} move it to the day the bank shows
      {"action": "bank_match", "to": "YYYY-MM-DD"}  the bank shows it on another
                                               day (bank comparison only)
      {"action": "income_to_ar"}               a deposit booked straight to income
                                               that really paid an invoice: its
                                               income lines go to A/R instead
    """
    if not path:
        return txns
    import json
    fixups = json.load(open(path))
    out = list(txns)
    for f in fixups:
        if f["action"] == "bank_match":  # used only by the bank comparison
            continue
        hits = [t for t in out if t["date"] == f["date"] and t["type"] == f["type"]
                and (t["name"] or "") == f.get("name", "")
                and any(abs(max(l["dr"], l["cr"]) - f["amount"]) < .005 for l in t["lines"])]
        if len(hits) != 1:
            raise SystemExit(f"Fixup matches {len(hits)} transactions: {f}")
        t = hits[0]
        if f["action"] == "drop":
            out.remove(t)
        elif f["action"] == "redate":
            t["date"] = f["to"]
        elif f["action"] == "income_to_ar":
            for l in t["lines"]:
                if l["cr"] and not l["dr"]:
                    l["acct"] = "Accounts Receivable (A/R)"
            t["type"] = "Payment"
        if f.get("set_name"):
            t["name"] = f["set_name"]
        t.setdefault("fixed", f.get("why", f["action"]))
    return out


def open_invoices(txns, is_ar):
    invoices = collections.defaultdict(list)
    credits = collections.defaultdict(float)
    for i, t in enumerate(txns):
        for l in t["lines"]:
            if not is_ar(l["acct"]):
                continue
            if t["type"] == "Invoice" and l["dr"]:
                invoices[t["name"]].append(dict(date=t["date"], num=t["num"], amount=l["dr"], idx=i, memo=l["memo"]))
            else:
                credits[t["name"]] += l["cr"] - l["dr"]
    result = []
    for customer, invs in invoices.items():
        left = round(credits[customer], 2)
        for inv in sorted(invs, key=lambda x: (x["date"], x["num"])):
            used = min(left, inv["amount"])
            left = round(left - used, 2)
            open_amt = round(inv["amount"] - used, 2)
            if open_amt > 0.004:
                result.append(dict(inv, customer=customer, open=open_amt, partial=used > 0))
    return sorted(result, key=lambda x: (x["date"], x["num"])), credits, invoices


EXPENSE_TYPES = {"Expense", "Other Expense", "Cost of Goods Sold"}
PAYMENT_TYPES = {"Bank", "Cash", "Credit Card", "Other Current Asset", "Non-Current Asset", "Fixed Asset"}


def as_expense(t, lines, acct_type):
    """A QuickBooks Expense/Check paid from one account to one expense category."""
    if t["type"] not in ("Expense", "Check") or len(lines) != 2:
        return None
    pay = [l for l in lines if l["cr"] and not l["dr"]]
    cat = [l for l in lines if l["dr"] and not l["cr"]]
    if len(pay) != 1 or len(cat) != 1:
        return None
    if acct_type(pay[0]["acct"]) not in PAYMENT_TYPES or acct_type(cat[0]["acct"]) not in EXPENSE_TYPES:
        return None
    return pay[0], cat[0]


def main(src, out, partners=(), fixups=None):
    os.makedirs(out, exist_ok=True)
    txns = apply_fixups(read_journal(os.path.join(src, "Journal.xlsx")), fixups)
    types = account_sections(os.path.join(src, "Balance_sheet.xlsx"), os.path.join(src, "Profit_and_loss.xlsx"))
    journal_accounts = {l["acct"] for t in txns for l in t["lines"]}
    top, sub, acct_names = build_accounts(journal_accounts, types)
    ar_accounts = {a for a, ty in types.items() if ty == "Accounts Receivable"}
    ap_accounts = {a for a, ty in types.items() if ty == "Accounts Payable"}
    is_ar = lambda a: a in ar_accounts or a.startswith("Accounts Receivable")
    is_ap = lambda a: a in ap_accounts or a.startswith("Accounts Payable")

    for partner in partners:
        for kind, desc in (("Capital", "Money the partner put into the business"),
                           ("Draws", "Money the partner took out of the business")):
            top.append({"Account name": f"{partner} - {kind}", "Type": "Equity",
                        "Description": desc, "Parent Account": "", "Active": "TRUE"})
    for name, typ, desc in (("Travel", "Expense", "Uber, Lyft, taxi, flights and other job travel"),
                            ("Sale of used equipment", "Other Income", "Money from selling old gear (Reverb etc.)")):
        if name not in {r["Account name"] for r in top} and name not in acct_names.values():
            top.append({"Account name": name, "Type": typ, "Description": desc,
                        "Parent Account": "", "Active": "TRUE"})
    top.append({"Account name": CONVERSION_ACCOUNT, "Type": "Income",
                "Description": "Balances the open invoices brought over from QuickBooks. Nets to zero.",
                "Parent Account": "", "Active": "TRUE"})

    clients = read_contacts(os.path.join(src, "Customers.xlsx"), "Customer")
    vendors = read_contacts(os.path.join(src, "Vendors.xlsx"), "Vendor")
    client_names = {c["Display Name"] for c in clients}
    vendor_names = {v["Display Name"] for v in vendors}
    for t in txns:  # clients/vendors used on A/R or A/P lines but missing from the lists
        nm = contact_name(t["name"])
        if not nm:
            continue
        if any(is_ar(l["acct"]) for l in t["lines"]) and nm not in client_names:
            clients.append({"Customer Type": "Business", "Display Name": nm, "Company Name": nm, "Active": "TRUE"})
            client_names.add(nm)
        if any(is_ap(l["acct"]) for l in t["lines"]) and nm not in vendor_names:
            vendors.append({"Display Name": nm, "Company Name": nm, "Active": "TRUE"})
            vendor_names.add(nm)
    both = client_names & vendor_names

    # ---- journals
    acct_type = lambda a: types.get(a) or types.get(a.split(":")[0])
    jrows, erows, problems, skipped = [], [], [], []
    txns_sorted = sorted(enumerate(txns), key=lambda it: (it[1]["date"], it[0]))
    seq = 0
    for _, t in txns_sorted:
        lines = [l for l in t["lines"] if l["dr"] or l["cr"]]
        if len(lines) < 2:
            skipped.append(t)
            continue
        dr, cr = round(sum(l["dr"] for l in lines), 2), round(sum(l["cr"] for l in lines), 2)
        if dr != cr:
            problems.append(f"Unbalanced {t['type']} {t['num']} on {t['date']}: {dr} vs {cr}")
            continue
        name = contact_name(t["name"])
        ref = " ".join(x for x in [t["type"], t["num"]] if x)
        desc = " - ".join(x for x in [ref, name] if x)
        exp = as_expense(t, lines, acct_type)
        if exp:
            pay, cat = exp
            erows.append({
                "Payment Date": t["date"], "Reference No.": t["num"] or "",
                "Payment Account": acct_names[pay["acct"]],
                "Description": " - ".join(x for x in [name, cat["memo"] or pay["memo"]] if x)[:250],
                "Expense Account": acct_names[cat["acct"]], "Amount": cat["dr"],
                "Line Description": f"QuickBooks {ref}" + (f" - {name}" if name else ""),
                "Publish": "TRUE",
            })
            continue
        seq += 1
        for l in lines:
            contact = ""
            if is_ar(l["acct"]) or is_ap(l["acct"]):
                if not name:
                    problems.append(f"{ref} on {t['date']} has an A/R or A/P line with no name")
                contact = name or ""
            jrows.append({
                "Date": t["date"], "Journal No.": f"QB-{seq:05d}", "Reference No.": ref,
                "Journal Type": f"QuickBooks {t['type']}", "Description": desc,
                "Account": acct_names[l["acct"]], "Debit": l["dr"] or 0, "Credit": l["cr"] or 0,
                "Contact": contact, "Note": l["memo"][:250], "Publish": "TRUE",
            })

    opens, credits, invoices = open_invoices(txns, is_ar)
    ar_name = next((acct_names[a] for a in journal_accounts if is_ar(a)), "Accounts Receivable (A/R)")
    irows = []
    for n, inv in enumerate(opens, 1):
        cust = contact_name(inv["customer"])
        jno = f"QB-OPEN-{n:03d}"
        ref = f"Invoice {inv['num']}"
        desc = f"Moves open QuickBooks invoice {inv['num']} onto a ProBooks invoice"
        for acct, d, c, contact in ((CONVERSION_ACCOUNT, inv["open"], 0, ""), (ar_name, 0, inv["open"], cust)):
            jrows.append({"Date": inv["date"], "Journal No.": jno, "Reference No.": ref,
                          "Journal Type": "QuickBooks conversion", "Description": desc,
                          "Account": acct, "Debit": d, "Credit": c, "Contact": contact,
                          "Note": "", "Publish": "TRUE"})
        due = (dt.date.fromisoformat(inv["date"]) + dt.timedelta(days=30)).isoformat()
        note = "Balance brought over from QuickBooks"
        if inv["partial"]:
            note += f" (original total {inv['amount']:.2f}, partly paid)"
        irows.append({"Customer": cust, "Invoice date": inv["date"], "Due date": due,
                      "Invoice No.": inv["num"], "Reference No.": f"QuickBooks {inv['num']}",
                      "Item Name": CONVERSION_ITEM, "Rate": inv["open"], "Quantity": 1,
                      "Description": note, "Invoice message": "", "Delivered": "TRUE"})

    items = [{"Item Type": "Service", "Item Name": CONVERSION_ITEM, "Sellable": "TRUE",
              "Purchasable": "FALSE", "Sell Account": CONVERSION_ACCOUNT,
              "Sell Description": "Open balance brought over from QuickBooks"}]

    def write(fname, data):
        if not data:
            return
        keys = list(dict.fromkeys(k for r in data for k in r))
        with open(os.path.join(out, fname), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=keys)
            w.writeheader()
            w.writerows(data)

    write("1-accounts.csv", top)
    write("2-sub-accounts.csv", sub)
    write("3-clients.csv", clients)
    write("4-vendors.csv", vendors)
    write("5-items.csv", items)
    write("6-expenses.csv", erows)
    write("7-journals.csv", jrows)
    write("8-open-invoices.csv", irows)

    # ---- report: balances to check against after import
    bal = collections.defaultdict(float)
    for r in jrows:
        bal[r["Account"]] += float(r["Debit"]) - float(r["Credit"])
    for r in erows:
        bal[r["Expense Account"]] += r["Amount"]
        bal[r["Payment Account"]] -= r["Amount"]
    for r in irows:  # the invoices post Dr A/R, Cr conversion
        bal[ar_name] += r["Rate"]
        bal[CONVERSION_ACCOUNT] -= r["Rate"]
    years = sorted({t["date"][:4] for t in txns})
    with open(os.path.join(out, "import-report.md"), "w", encoding="utf-8") as f:
        f.write("# QuickBooks import report\n\n")
        f.write(f"- Transactions: {len(txns)} ({years[0]} to {years[-1]}), {len(erows)} expenses, {seq} journals, {len(jrows)} journal lines\n")
        f.write(f"- Types: {dict(collections.Counter(t['type'] for t in txns))}\n")
        f.write(f"- Accounts to create: {len(top)} top-level, {len(sub)} sub-accounts\n")
        f.write(f"- Clients: {len(clients)}, vendors: {len(vendors)}\n")
        f.write(f"- Open invoices: {len(irows)}, total {sum(r['Rate'] for r in irows):,.2f}\n\n")
        if both:
            f.write(f"Names that are both a client and a vendor: {sorted(both)}\n\n")
        f.write("## Account mapping (QuickBooks -> ProBooks)\n\n| QuickBooks | ProBooks | Type |\n|---|---|---|\n")
        for qb in sorted(acct_names):
            f.write(f"| {qb} | {acct_names[qb]} | {types.get(qb) or types.get(qb.split(':')[0], '')} |\n")
        f.write("\n## Open invoices (payments applied oldest first)\n\n| Date | Invoice | Client | Original | Open |\n|---|---|---|---|---:|\n")
        for inv in opens:
            f.write(f"| {inv['date']} | {inv['num']} | {contact_name(inv['customer'])} | {inv['amount']:,.2f} | {inv['open']:,.2f} |\n")
        f.write("\n## Expected balances after import (all dates)\n\n| Account | Debit - Credit |\n|---|---:|\n")
        for a in sorted(bal):
            if abs(bal[a]) > 0.004:
                f.write(f"| {a} | {bal[a]:,.2f} |\n")
        f.write(f"\nTotal of all balances (must be 0.00): {sum(bal.values()):.2f}\n")
        if skipped:
            f.write("\n## Skipped (fewer than two non-zero lines)\n\n")
            for t in skipped:
                f.write(f"- {t['date']} {t['type']} {t['num']} {t['name'] or ''}\n")
        if problems:
            f.write("\n## Problems\n\n" + "".join(f"- {p}\n" for p in problems))
    print(open(os.path.join(out, "import-report.md")).read())


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--partners", default="", help="comma-separated partner names")
    ap.add_argument("--fixups", help="JSON file of corrections (see apply_fixups)")
    a = ap.parse_args()
    main(a.src, a.out, [p.strip() for p in a.partners.split(",") if p.strip()], a.fixups)
