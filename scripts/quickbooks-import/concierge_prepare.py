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

CATEGORY_RULES = [  # (pattern, account) for purchases; amount-dependent gear handled below
    (r'HOME MTG|ROCKET MORTGAGE|CMG MORTGAGE|APPLECARD|Payment to Chase card|Langley FCU|Online Realtime Transfer|SCHWAB|Jay-Mar|'
     r'SAFEWAY|ALBERTSONS|\bIGA\b|LIQUOR|WINERY|MACYS|MACY\'S|WAYFAIR|\bAUDI\b|BBQGUYS|NINTENDO|Unlimited Birthd|'
     r'TICKETMASTER|TM \*|SATCHVAI|HARD ROCK|SHOE REPAIR|SALT CREEK|JUST ADD', 'Owner draws'),
    (r'THOMAS DIFATO', 'Owner contributions'),
    (r'Magic audio|Jarrett Pritchard', 'Contract labor'),
    (r'DUKE ?ENERGY', 'Utilities (business property)'),
    (r'EXCS.BAG|SOUTHWES|JETBLUE|ALASKA AIR|AIR CANADA|UA INFLT|BRIGHTLINE|AGENT FEE|AA KIOSK', 'Airfare'),
    (r'HYATT|COURTYARD|CANOPY|OMNI HOTEL|GAYLORD|MOHEGAN|HILTON|MARRIOTT', 'Lodging'),
    (r'ABM |LANIER PARKING|DULLES DAILY|AA MCO CURB|PARKING', 'Parking and tolls'),
    (r'CHEVRON|WAWA|SHELL OIL|EXXON|SUNOCO', 'Gas and fuel'),
    (r'CAB\b|UBER|LYFT', 'Other travel expenses'),
    (r'\bUPS\b|UPS\*|FEDEX|USPS', 'Shipping fees'),
    (r'SQUARESPACE|SQSP', 'Advertising and Marketing'),
    (r'INSTANT INK', 'Office Expenses'),
    (r'SUNBIZ', 'Business licenses'),
    (r'SERVICE FEE|WIRE FEE|FOREIGN EXCHANGE|STANDARD ACH', 'Transaction fees'),
    (r'EPIDEMIC|DROPBOX|SOFTUBE|WAVES|PLUGIN|PLUG IN|MCDSP|SONNOX|UAUDIO|UNIVERSAL AUDIO|KIIVE|NATIVE INSTR|'
     r'TOONTRACK|FLUX|EVENTIDE|FIGURE 53|QLAB|ANTHROPIC|CLOUDFLARE|BABYAUDIO|AUDINATE|OEKSOUND|JELLY|MIXEDINKEY|'
     r'SUNO|QOBUZ|SOLIDSTATELOGIC|METRIC HALO|HARRISON|ALPHA LABS|COOLLABS|BOUTIQUE', 'Apps and software'),
    (r'REVERB|SWEETWATER|MUSICIAN|GUITAR CENTER|GENELEC|STAM AUDIO|FULLTONE|ALTO MUSIC|REDCO|KEELEY|PEDALPCB|'
     r'ELGATO|BOSE|CATHERINENORTH|DIGI KEY|BEST BUY|HARBOR FREIGHT|ACE HARDWARE|AMAZON|AMZN|SENSAPHONICS|'
     r'SOUND PURE|LAV MAGNET', 'GEAR'),
    (r'TST\*|TST |SQ \*|PY \*|SPO\*|SUSHI|RAMEN|GRILL|BREW|TAVERN|RESTAU|STEAK|BJ\'S|SANDWICH|IN-N-OUT|TACO|'
     r'DUMPLING|BASHAMICHI|LILY KAI|GASTROHUB|DUFFYS|CASK|FISH|HATTIE|CICCARO|WINGHOUSE|GERSHWIN|MAGURO|OYSTER|'
     r'CHOPHOUSE|GAUCHO|MEXICANA|PHO |NORI|CATTLEMEN|MAJESTIC|REBELLION|STREGA|SICKIES|SAPPORO|ATLANTIC 601|'
     r'BURNING BLADE|GREAT DIV|FOOD', 'Travel meals'),
]
def categorize(desc, amount):
    """Best-guess account for a purchase (amount < 0) or deposit; None if unsure."""
    for pat, acct in CATEGORY_RULES:
        if re.search(pat, desc, re.I):
            if acct == 'GEAR':
                return 'Tools and equipment (> $200)' if -amount >= 200 else 'Materials and supplies'
            return acct
    return None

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

# ---------- J Rock's answers (2026-12-06)
DRAWS, CONTRIB, LABOR = 'Owner draws', 'Owner contributions', 'Contract labor'
GLEN_DUPLICATE = os.environ.get('GLEN_DUPLICATE', '10232')   # which Glen Clarke invoice is the duplicate
RENAME = {'Equity clearing (Credit Card Payment)': DRAWS,   # Chase cards 9906/9726 are personal
          'Mortgage': DRAWS, 'Owners pay': DRAWS, 'Personal income': CONTRIB}
# Equity clearing (Transfer), line by line: (date, amount) -> account
TRANSFERS = {
    ('2024-12-24', 1000.0): DRAWS,      # to Langley FCU
    ('2025-01-28', 183.71): UNCAT,      # Online ACH payment to PWS
    ('2025-04-10', 1275.0): LABOR,      # Zelle to Jarrett Pritchard (business)
    ('2025-06-24', 191.7): UNCAT,       # Online ACH payment to PWS
    ('2025-12-28', 1842.5): DRAWS,      # Jay-Mar Fencing (personal)
    ('2026-01-03', 1842.5): DRAWS,      # Jay-Mar Fencing (personal)
    ('2026-01-10', 2500.0): LABOR,      # Zelle to Jarrett Pritchard (business)
    ('2026-04-15', 4000.0): DRAWS,      # to Schwab
    ('2026-01-03', 1000.0): CONTRIB,    # Zelle in from Stephanie Lewis
    ('2026-01-06', 150.0): CONTRIB,     # Zelle in from Stephanie Lewis
    ('2026-01-16', 1250.0): CONTRIB,    # Zelle in from Adrian Pritchard
}
answers = []
kept2 = []
for t in keep:
    ls = lines(t)
    nm = t['name'] or ''
    num = str(t['n'] if t['n'] is not None else '').replace('.0', '')
    # AFPC invoice 24-106 duplicates 24-106e + 24-106L
    if t['t'] == 'Invoice' and 'AFPC' in nm and num == '24-106':
        answers.append("Removed AFPC invoice 24-106 ($4,572.55): duplicate of 24-106e + 24-106L"); continue
    # Glen Clarke: one of the two big invoices (and its cash payment) is a duplicate
    if 'Glen Clarke' in nm and t['d'] == dt.date(2026, 9, 7):
        dup_amt = 11000.0 if GLEN_DUPLICATE == '10232' else 14960.0
        if t['t'] == 'Invoice' and num == GLEN_DUPLICATE:
            answers.append(f"Removed Glen Clarke invoice {num} (${dup_amt:,.2f}) as a duplicate"); continue
        if t['t'] == 'Payment' and any(abs((r[7] or 0) - dup_amt) < .005 for r in ls):
            answers.append(f"Removed its ${dup_amt:,.2f} cash payment too"); continue
    for r in t['rows']:
        if r[6] in RENAME: r[6] = RENAME[r[6]]
        if r[6] == 'Equity clearing (Transfer)':
            key = (t['d'].isoformat(), round((r[7] or 0) + (r[8] or 0), 2))
            r[6] = TRANSFERS[key]
        if r[6] == UNCAT:
            cat = categorize(str(r[5] or ''), -(r[7] or 0))
            if cat: r[6] = cat
    kept2.append(t)
keep = kept2
# AFPC paid the old 2024/early-2025 invoices, but not into Chase: received by the owner
for date, inv, amt in [('11/07/2024', '24-102', 300.0), ('11/27/2024', '24-106e', 252.55),
                       ('11/27/2024', '24-106L', 4320.0), ('12/09/2024', '24-109', 2724.0),
                       ('12/12/2024', '24-112', 975.0), ('02/16/2025', '25-202', 2250.0),
                       ('02/22/2025', '25-206', 1250.0)]:
    keep.append(dict(d=d(date), t='Payment', n=None, name='AFPC, INC', rows=[
        [None, date, 'Payment', None, 'AFPC, INC', f'AFPC paid {inv}; money did not go into Chase', DRAWS, amt, None],
        [None, None, None, None, None, None, 'Accounts Receivable (A/R)', None, amt],
        [None, None, None, None, None, None, None, amt, amt]]))
answers.append("Marked 7 old AFPC invoices ($12,071.55) paid. The money never reached Chase, so it's recorded as received by you (owner draws)")
keep.sort(key=lambda t: t['d'])

os.makedirs(WORK, exist_ok=True)
for f in os.listdir(SRC):
    if f not in ('Journal.xlsx', 'Profit_and_loss.xlsx', 'Balance_sheet.xlsx'):
        subprocess.run(['cp', os.path.join(SRC, f), WORK], check=True)
fixlog.append(f"{len(moved_from_sales)} purchases (${sum(x[1] for x in moved_from_sales):,.2f}) that QuickBooks booked against Sales income now go to '{UNCAT}' so they can be categorized")
pl = openpyxl.load_workbook(os.path.join(SRC, 'Profit_and_loss.xlsx'))
ps = pl.active
at = next(i for i, row in enumerate(ps.iter_rows(values_only=True), 1) if row[0] == 'Expenses')
ps.insert_rows(at + 1); ps.cell(at + 1, 1, '   ' + UNCAT); ps.cell(at + 1, 2, 0.0)
ps.insert_rows(at + 1); ps.cell(at + 1, 1, '   Contract labor'); ps.cell(at + 1, 2, 0.0)
pl.save(os.path.join(WORK, 'Profit_and_loss.xlsx'))
bs = openpyxl.load_workbook(os.path.join(SRC, 'Balance_sheet.xlsx'))
bss = bs.active
at = next(i for i, row in enumerate(bss.iter_rows(values_only=True), 1) if (row[0] or '').strip() == 'Equity')
for nm in ('Owner draws', 'Owner contributions'):
    bss.insert_rows(at + 1); bss.cell(at + 1, 1, '      ' + nm); bss.cell(at + 1, 2, 0.0)
bs.save(os.path.join(WORK, 'Balance_sheet.xlsx'))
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

# ---------- 3. new Chase rows: book the clear ones, leave the rest to categorize
def payee(desc):
    p = re.sub(r'\s+\d{2}/\d{2}$', '', desc)
    m = re.search(r'ORIG CO NAME:(.+?) ORIG ID', p)
    if m: return m.group(1).strip()
    m = re.search(r'Zelle payment (?:to|from) (.+?) \w*$', p)
    if m: return m.group(1).strip()
    return re.sub(r'\s{2,}.*', '', p)[:60]

NOT_EXPENSE = {'Owner draws', 'Owner contributions', 'Tools and equipment (> $200)'}
PERSONAL = {'Owner draws', 'Owner contributions'}
new_rows, review, exp_rows, jrn_rows = [], [], [], []
for c in ch:
    inqb = c['m'] is not None
    if inqb:
        cat = c['m']['cat']
        if cat in PERSONAL:
            review.append({'Date': c['d'].isoformat(), 'Amount': f"{c['amt']:.2f}", 'Description': c['desc'][:120],
                           'Source': 'QuickBooks', 'Booked as': cat})
        continue
    cat = categorize(c['desc'], c['amt'])
    if c['amt'] > 0 and cat not in PERSONAL:
        cat = None   # deposits: match to invoices in ProBooks
    review.append({'Date': c['d'].isoformat(), 'Amount': f"{c['amt']:.2f}", 'Description': c['desc'][:120],
                   'Source': 'Chase only', 'Booked as': cat or 'To categorize in ProBooks'})
    if cat is None:
        new_rows.append({'Date': c['d'].isoformat(), 'Payee': payee(c['desc']), 'Amount': f"{c['amt']:.2f}",
                         'Reference No.': '', 'Description': c['desc'][:250]})
    elif cat not in NOT_EXPENSE and c['amt'] < 0:
        exp_rows.append({'Payment Date': c['d'].isoformat(), 'Reference No.': '', 'Payment Account': BANK,
                         'Description': payee(c['desc'])[:250], 'Expense Account': cat, 'Amount': -c['amt'],
                         'Line Description': 'Chase ' + c['desc'][:200], 'Publish': 'TRUE'})
    else:
        jno = f"CH-{len({r['Journal No.'] for r in jrn_rows}) + 1:05d}"
        dr, cr = (cat, BANK) if c['amt'] < 0 else (BANK, cat)
        for acct, debit in ((dr, True), (cr, False)):
            jrn_rows.append({'Date': c['d'].isoformat(), 'Journal No.': jno, 'Reference No.': 'Chase',
                             'Journal Type': 'Chase transaction', 'Description': payee(c['desc'])[:250],
                             'Account': acct, 'Debit': abs(c['amt']) if debit else 0,
                             'Credit': 0 if debit else abs(c['amt']), 'Contact': '',
                             'Note': c['desc'][:250], 'Publish': 'TRUE'})
new_rows.sort(key=lambda r: r['Date']); review.sort(key=lambda r: r['Date'])
def write(name, rows, append=False):
    path = os.path.join(OUT, name)
    if append:
        with open(path, newline='') as fh: rows = list(csv.DictReader(fh)) + rows
    with open(path, 'w', newline='') as fh:
        w = csv.DictWriter(fh, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
write('9-chase-new-transactions.csv', new_rows)
write('personal-and-chase-review.csv', review)
write('6-expenses.csv', exp_rows, append=True)
write('7-journals.csv', jrn_rows, append=True)

qb_extra = [q for q in qb if q['m'] is None and q['d'] >= start]
qb_before = [q for q in qb if q['m'] is None and q['d'] < start]
bank_after = round(sum(q['amt'] for q in qb) + sum(c['amt'] for c in ch if c['m'] is None), 2)
with open(os.path.join(OUT, 'chase-summary.md'), 'w') as fh:
    fh.write(f"Chase rows: {len(ch)} ({start} to {max(c['d'] for c in ch)}); already in QuickBooks: {sum(c['m'] is not None for c in ch)}; new: {sum(c['m'] is None for c in ch)}\n")
    fh.write(f"Opening balance before first Chase row: {opening:,.2f}; QuickBooks bank lines before that date: {sum(q['amt'] for q in qb_before):,.2f}\n")
    fh.write(f"QuickBooks bank lines not in Chase (after start): {[(str(q['d']), q['amt'], q['t'], q['name']) for q in qb_extra]}\n")
    fh.write(f"Chase account balance in ProBooks after import: {bank_after:,.2f}; Chase says {ch[0]['bal']:,.2f}\n")
    fh.write(f"New Chase rows booked: {len(exp_rows)} expenses, {len({r['Journal No.'] for r in jrn_rows})} journals; left to categorize: {len(new_rows)}\n")
    fh.write(f"Booked as: {collections.Counter(r['Booked as'] for r in review if r['Source'] == 'Chase only')}\n")
    fh.write('\nFixes:\n' + ''.join(f'- {x}\n' for x in fixlog))
    fh.write('\nAnswers applied:\n' + ''.join(f'- {x}\n' for x in answers))
print(open(os.path.join(OUT, 'chase-summary.md')).read())
