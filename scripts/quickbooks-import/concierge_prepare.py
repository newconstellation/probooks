#!/usr/bin/env python3
"""Concierge of Sound: fix known QuickBooks double-entries, then compare with Chase.

Usage: concierge_prepare.py <unzipped QBO export> <Chase activity CSV> <work folder> <output folder> <path to qbo_to_probooks.py>
"""
import csv, re, sys, datetime as dt, collections, openpyxl, os, subprocess

SRC, CHASE, WORK, OUT, CONVERTER = sys.argv[1:6]
BANK = 'BUS COMPLETE CHK (7621)'
def d(s): return dt.datetime.strptime(s, '%m/%d/%Y').date()

# ---------- 1. read journal rows, group into transactions
wb = openpyxl.load_workbook(os.path.join(SRC, 'Journal.xlsx'), data_only=True)
ws = wb.active
allrows = [list(r) + [None]*(9-len(r)) for r in ws.iter_rows(values_only=True)]
hdr_i = next(i for i, r in enumerate(allrows) if r[1] == 'Date')
head, body = allrows[:hdr_i+1], allrows[hdr_i+1:]
txns, cur = [], None
for r in body:
    if r[0] == 'TOTAL' or (r[0] and not r[1]): break
    if r[1]: cur = dict(d=d(r[1]), t=r[2], n=r[3], name=r[4], rows=[]); txns.append(cur)
    cur['rows'].append(r)

fixlog = []
UNCAT = 'Uncategorized Expense'
moved_from_sales = []
def lines(t): return [r for r in t['rows'] if r[6] and (r[7] or r[8])]
keep = []
for t in txns:
    ls = lines(t)
    amt = sum((r[7] or 0) for r in ls if r[6] == BANK)
    # a) QuickBooks Payments deposits entered twice: once by QuickBooks Payments
    #    (to Undeposited Funds) and again by hand from the bank feed as Sales.
    if t['t'] == 'Deposit' and any(r[6] == BANK for r in ls) and any(r[6] == 'Sales' for r in ls) \
       and any('Real Time Transfer' in str(r[5] or '') for r in ls):
        twin = [u for u in txns if u is not t and u['t'] == 'Deposit' and abs((u['d']-t['d']).days) <= 1
                and any(r[6] == 'Undeposited Funds' for r in lines(u))
                and abs(sum((r[7] or 0) for r in lines(u) if r[6] == BANK) - amt) < .005]
        if twin:
            fixlog.append(f"Removed duplicate deposit {t['d']} ${amt:,.2f} (Real Time Transfer booked to Sales; the same money is already recorded by the QuickBooks Payments deposit)")
            continue
    # b) client payments QuickBooks put in "Cash on hand" that actually landed in Chase
    if t['t'] == 'Payment' and any(r[6] == 'Cash on hand' for r in ls):
        a = sum(r[7] or 0 for r in ls if r[6] == 'Cash on hand')
        if t['name'] and 'Goose' in t['name']:
            for r in t['rows']:
                if r[6] == 'Cash on hand': r[6] = BANK
            fixlog.append(f"Moved {t['name']} payment {t['d']} ${a:,.2f} from Cash on hand to the Chase account (it's in the Chase statement)")
    # d) bank-feed deposits booked to Sales that are really QuickBooks Payments
    #    payouts of client payments already sitting in Undeposited Funds
    if t['t'] == 'Deposit' and t['d'] == dt.date(2026, 5, 13) and abs(amt - 21416.91) < .005:
        for r in t['rows']:
            if r[6] == 'Sales': r[6] = 'Undeposited Funds'
        fixlog.append("Deposit 2026-05-13 $21,416.91: Sales -> Undeposited Funds (it's the payout of Goose Touring's two 5/13 payments, which QuickBooks already counted as income)")
    if t['t'] == 'Deposit' and t['d'] == dt.date(2026, 1, 16) and abs(amt - 4074.41) < .005:
        for r in t['rows']:
            if r[6] == 'Sales': r[6], r[8] = 'Undeposited Funds', 4200.0
        t['rows'].insert(len(t['rows']) - 1, [None, None, None, None, None, 'QuickBooks Payments fee taken from payout', 'QuickBooks Payments Fees', 125.59, None])
        fixlog.append("Deposit 2026-01-16 $4,074.41: Sales -> payout of AFPC's three 1/8 payments ($4,200) less the $125.59 QuickBooks Payments fee")
    # e) purchases QuickBooks booked against Sales (income) -> real expenses to categorize
    if t['t'] in ('Expense', 'Check'):
        for r in t['rows']:
            if r[6] == 'Sales' and r[7] and not r[8]:
                r[6] = UNCAT; moved_from_sales.append((t['d'], r[7], r[5]))
    # c) QuickBooks Payments fee that never came out of Chase
    if t['t'] == 'Expense' and t['d'] == dt.date(2026, 1, 9) and any(r[6] == 'QuickBooks Payments Fees' for r in ls):
        fixlog.append(f"Removed QuickBooks Payments fee {t['d']} ${sum(r[8] or 0 for r in ls if r[6]==BANK):,.2f} as a bank withdrawal: it was taken out of the 1/16 payout instead")
        continue
    keep.append(t)

os.makedirs(WORK, exist_ok=True)
for f in os.listdir(SRC):
    if f not in ('Journal.xlsx', 'Profit_and_loss.xlsx'):
        subprocess.run(['cp', os.path.join(SRC, f), WORK], check=True)
fixlog.append(f"{len(moved_from_sales)} purchases (${sum(x[1] for x in moved_from_sales):,.2f}) that QuickBooks booked against Sales income now go to '{UNCAT}' so they can be categorized")
pl = openpyxl.load_workbook(os.path.join(SRC, 'Profit_and_loss.xlsx'))
ps = pl.active
at = next(i for i, row in enumerate(ps.iter_rows(values_only=True), 1) if row[0] == 'Expenses')
ps.insert_rows(at + 1); ps.cell(at + 1, 1, '   ' + UNCAT); ps.cell(at + 1, 2, 0.0)
pl.save(os.path.join(WORK, 'Profit_and_loss.xlsx'))
nb = openpyxl.Workbook(); ns = nb.active; ns.title = 'Journal'
for r in head: ns.append(r)
for t in keep:
    for r in t['rows']: ns.append(r)
nb.save(os.path.join(WORK, 'Journal.xlsx'))
subprocess.run([sys.executable, '-I', CONVERTER, '--match-exact', WORK, OUT], check=True, stdout=subprocess.DEVNULL)

# ---------- 2. match Chase against QuickBooks bank lines
qb = []
for i, t in enumerate(keep):
    ls = lines(t)
    for r in ls:
        if r[6] == BANK:
            other = [x for x in ls if x is not r]
            qb.append(dict(d=t['d'], amt=round((r[7] or 0) - (r[8] or 0), 2), t=t['t'], name=t['name'],
                           cat=', '.join(sorted({x[6] for x in other})), m=None))
ch = []
for x in list(csv.reader(open(CHASE)))[1:]:
    ch.append(dict(d=d(x[1]), amt=float(x[3]), desc=' '.join(x[2].split()), type=x[4], bal=float(x[5] or 0), m=None))
for tol in (0, 1, 2, 3, 5, 7, 10):
    for c in ch:
        if c['m'] is not None: continue
        for q in qb:
            if q['m'] is None and abs(q['amt']-c['amt']) < .005 and abs((q['d']-c['d']).days) <= tol:
                c['m'] = q; q['m'] = c; break
# one Chase deposit = several QuickBooks payments on the same day
for c in ch:
    if c['m'] is None and c['amt'] > 0:
        same = [q for q in qb if q['m'] is None and q['d'] == c['d'] and q['amt'] > 0]
        if same and abs(sum(q['amt'] for q in same) - c['amt']) < .005:
            c['m'] = same[0]
            for q in same: q['m'] = c
start = min(c['d'] for c in ch)
opening = round(ch[-1]['bal'] - ch[-1]['amt'], 2)

# ---------- 3. personal / check flags
RULES = [
    (r'HOME MTG|ROCKET MORTGAGE|CMG MORTGAGE', 'Likely personal', 'Home mortgage payment'),
    (r'APPLECARD', 'Likely personal', 'Apple Card payment'),
    (r'Payment to Chase card', 'Ask', 'Chase credit card payment: business or personal card?'),
    (r'Langley FCU|SCHWAB|Online Realtime Transfer|Realtime Transfer to', 'Likely personal', 'Transfer to another account (owner draw?)'),
    (r'Zelle payment to', 'Ask', 'Zelle to a person: contractor pay or personal?'),
    (r'Zelle payment from THOMAS DIFATO', 'Likely personal', 'QuickBooks called this personal income'),
    (r'SAFEWAY|ALBERTSONS|\bIGA\b|PUBLIX|WINN-DIXIE|TRADER JOE|WHOLE FOODS', 'Likely personal', 'Groceries'),
    (r'LIQUOR|WINERY', 'Likely personal', 'Alcohol / winery'),
    (r'MACYS|MACY\'S|WAYFAIR|\bAUDI\b|BBQGUYS|NINTENDO|Unlimited Birthd|TICKETMASTER|TM \*|SHOE REPAIR', 'Likely personal', 'Household / personal purchase'),
    (r'DUKEENERGY|DUKE ENERGY', 'Ask', 'Electric bill: studio, or home (home-office share only)?'),
    (r'SALT CREEK', 'Ask', 'QuickBooks called this owner pay'),
]
def flag(desc):
    for pat, f, why in RULES:
        if re.search(pat, desc, re.I): return f, why
    return '', ''

def payee(desc):
    p = re.sub(r'\s+\d{2}/\d{2}$', '', desc)
    m = re.search(r'ORIG CO NAME:(.+?) ORIG ID', p)
    if m: return m.group(1).strip()
    m = re.search(r'Zelle payment (?:to|from) (.+?) \w*$', p)
    if m: return m.group(1).strip()
    return re.sub(r'\s{2,}.*', '', p)[:60]

new_rows, review = [], []
for c in ch:
    f, why = flag(c['desc'])
    inqb = c['m'] is not None
    if not inqb:
        new_rows.append({'Date': c['d'].isoformat(), 'Payee': payee(c['desc']), 'Amount': f"{c['amt']:.2f}",
                         'Reference No.': '', 'Description': c['desc'][:250]})
    if f or not inqb:
        review.append({'Date': c['d'].isoformat(), 'Amount': f"{c['amt']:.2f}", 'Description': c['desc'][:120],
                       'In QuickBooks': 'yes: ' + c['m']['cat'] if inqb else 'no (new, to categorize)',
                       'Flag': f, 'Why': why})
new_rows.sort(key=lambda r: r['Date']); review.sort(key=lambda r: r['Date'])
def write(name, rows):
    with open(os.path.join(OUT, name), 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
write('9-chase-new-transactions.csv', new_rows)
write('chase-review.csv', review)

qb_extra = [q for q in qb if q['m'] is None and q['d'] >= start]
qb_before = [q for q in qb if q['m'] is None and q['d'] < start]
bank_after = round(sum(q['amt'] for q in qb) + sum(float(r['Amount']) for r in new_rows), 2)
with open(os.path.join(OUT, 'chase-summary.md'), 'w') as fh:
    fh.write(f"Chase rows: {len(ch)} ({start} to {max(c['d'] for c in ch)}); already in QuickBooks: {sum(c['m'] is not None for c in ch)}; new: {len(new_rows)} (${sum(float(r['Amount']) for r in new_rows):,.2f} net)\n")
    fh.write(f"Opening balance before first Chase row: {opening:,.2f}; QuickBooks bank lines before that date: {sum(q['amt'] for q in qb_before):,.2f}\n")
    fh.write(f"QuickBooks bank lines not in Chase (after start): {[(str(q['d']), q['amt'], q['t'], q['name']) for q in qb_extra]}\n")
    fh.write(f"Chase account balance in ProBooks after import: {bank_after:,.2f}; Chase says {ch[0]['bal']:,.2f}\n")
    fh.write(f"Flags: {collections.Counter(r['Flag'] for r in review if r['Flag'])}\n")
    fh.write('\nFixes:\n' + ''.join(f'- {x}\n' for x in fixlog))
print(open(os.path.join(OUT, 'chase-summary.md')).read())
