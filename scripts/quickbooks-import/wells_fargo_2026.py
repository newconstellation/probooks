#!/usr/bin/env python3
"""Compare Wells Fargo statement PDFs (pdftotext -layout output) with the
QuickBooks Journal and write the bank lines QuickBooks never recorded.

Usage: wells_fargo_2026.py <dir of statement .txt files> <Journal.xlsx> <bank account name in QB> <out dir>

Writes:
  9-bank-new-transactions.csv  for ProBooks' bank transaction import
                               (Date, Payee, Description, Reference No., Amount)
  bank-review.csv              every new line with a suggested category and a flag
"""
import csv, json, os, re, sys, glob, collections
from datetime import date, datetime as D

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qbo_to_probooks import read_journal, apply_fixups  # noqa: E402

AMT = re.compile(r'(?<!\S)-?[\d,]+\.\d{2}(?!\S)')


def parse_statement(path, year):
    lines = open(path).read().split('\n')
    txs, cols, intx, summ = [], None, False, {}
    for ln in lines:
        for key, pat in (('begin', r'Beginning balance on \S+\s+\$([\d,]+\.\d\d)'),
                         ('end', r'Ending balance on \S+\s+\$([\d,]+\.\d\d)'),
                         ('cr', r'Deposits/Credits\s+([\d,]+\.\d\d)'),
                         ('dr', r'Withdrawals/Debits\s+- ([\d,]+\.\d\d)')):
            m = re.search(pat, ln)
            if m and key not in summ:
                summ[key] = float(m[1].replace(',', ''))
        if re.search(r'Date\s+Number Description\s+Credits\s+Debits\s+balance', ln):
            cols = [ln.index('Credits') + 7, ln.index('Debits') + 6, ln.index('balance') + 7]
            intx = True
            continue
        if not intx:
            continue
        if re.match(r'\s+Ending balance on|\s+Totals', ln):
            intx = False
            continue
        m = re.match(r'\s{3,9}(\d{1,2})/(\d{1,2})\s+(.*)$', ln)
        if m:
            found = list(AMT.finditer(ln))
            first = found[0].start() if found else len(ln)
            t = dict(date=date(year, int(m[1]), int(m[2])).isoformat(),
                     desc=ln[m.start(3):first].strip().lstrip('< ').strip(), amt=0.0)
            for a in found:
                v = float(a.group().replace(',', ''))
                k = min(range(3), key=lambda i: abs(cols[i] - a.end()))
                if k == 0:
                    t['amt'] = v
                elif k == 1:
                    t['amt'] = -v
            txs.append(t)
        elif txs and ln.strip() and re.match(r'\s{20,}\S', ln) and not re.search(r'Page \d+ of', ln):
            if len(ln) - len(ln.lstrip()) < cols[0] - 60:
                txs[-1]['desc'] += ' ' + ln.strip()
    cr = round(sum(t['amt'] for t in txs if t['amt'] > 0), 2)
    dr = round(-sum(t['amt'] for t in txs if t['amt'] < 0), 2)
    ok = abs(cr - summ['cr']) < .005 and abs(dr - summ['dr']) < .005 and abs(summ['begin'] + cr - dr - summ['end']) < .005
    if not ok:
        raise SystemExit(f'{path}: parsed totals do not match the statement summary')
    return txs, summ


# (pattern, payee, suggested category, flag)
RULES = [
    (r'Sqsp\*|Squarespace', 'Squarespace', 'Software & apps', ''),
    (r'Avid Technolog|Fs Avid', 'Avid Technology Inc', 'Software & apps', ''),
    (r'Waves Inc', 'Waves', 'Software & apps', ''),
    (r'Intuit \*Qbooks', 'Intuit QuickBooks', 'Software & apps', ''),
    (r'Shippo', 'Shippo', 'Shipping & postage', ''),
    (r'USPS', 'USPS', 'Shipping & postage', ''),
    (r'Uline', 'Uline', 'Shipping & postage', ''),
    (r'Dukeenergy|Duke ?energy', 'Duke Energy', 'Electricity', ''),
    (r'Monthly Service Fee', 'Wells Fargo', 'Bank fees & service charges', ''),
    (r'Reverb Com LLC Payout', 'Reverb.com', 'Sale of used equipment', ''),
    (r'Reverb\.Com Seller', 'Reverb.com', 'Sale of used equipment', 'Reverb selling fee'),
    (r'Transfer to Pritchard', 'Jarrett Pritchard', 'Jarrett Pritchard - Draws', 'Ask: draw, wages, or his share of a job?'),
    (r'Transfer From Pritchard', 'Jarrett Pritchard', 'Jarrett Pritchard - Capital', 'Ask: his money, or client payment he collected?'),
    (r'Transfer to Langley.*J\. Miller', 'Jeremy Miller', 'Salaries & wages', ''),
    (r'Transfer From Langley.*J\. Miller', 'Jeremy Miller', 'Jeremy Miller - Capital', ''),
    (r'Chase Credit Crd', 'Chase', None, 'Ask: business or personal credit card?'),
    (r'Zelle to Scott Hays', 'Scott Hays', 'Contract labor', 'Ask: contractor for Liv Golf job?'),
    (r'Zelle From Spotted Dog', 'Spotted Dog Live', 'Services', ''),
    (r'Forward Thinking', 'Forward Thinking Designs', 'Pays invoice 26-1001', ''),
    (r'Gusto', 'Streamline Technical Group', 'Pays Streamline invoices', ''),
    (r'Netflix', 'Netflix', 'Software & apps', ''),
    (r'Hulu', 'Hulu', 'Software & apps', ''),
    (r'Peacock', 'Peacock', 'Software & apps', ''),
    (r'Roku', 'Roku', 'Software & apps', ''),
    (r'Spotify', 'Spotify', 'Software & apps', ''),
    (r'Slate Digi', 'Slate Digital', 'Software & apps', ''),
    (r'Truthfinde', 'TruthFinder', 'Software & apps', ''),
    (r'Publix', 'Publix', 'Team meals', 'Ask: meals or supplies?'),
    (r'Aldi', 'Aldi', 'Team meals', 'Ask: meals or supplies?'),
    (r'Wal-Mart', 'Walmart', 'Supplies & materials', ''),
    (r'Apple\.Com/Bill', 'Apple', 'Software & apps', ''),
    (r'Amazon|Amzn', 'Amazon', 'Office supplies', ''),
    (r'Best Buy', 'Best Buy', 'Small tools & equipment', ''),
    (r'Lauten Audio', 'Lauten Audio', 'Small tools & equipment', ''),
    (r'Mwkaudiode', 'MWK Audio', 'Small tools & equipment', ''),
    (r'Sticker', 'Sticker Giant', 'Advertising & marketing', ''),
    (r'Sunbiz', 'Florida Sunbiz', 'Business licenses', ''),
    (r'Vimeo', 'Vimeo', 'Software & apps', ''),
    (r'Uber Eats', 'Uber Eats', 'Team meals', ''),
    (r'Uber', 'Uber', 'Travel', ''),
    (r'Bartaco', 'Bartaco', 'Meals with clients', ''),
    (r'Toojay', "TooJay's", 'Meals with clients', ''),
    (r'River Deck', 'River Deck', 'Meals with clients', ''),
    (r'Cash eWithdrawal', 'Cash withdrawal', None, 'Ask: what was the cash for?'),
    # 2021-2023 statements
    (r'Intuit \d+ Deposit', 'Intuit QuickBooks Payments', 'Cash', 'Transfer: QuickBooks Payments money QuickBooks booked to Cash'),
    (r'Recurring Payment.*Intuit|Intuit \*', 'Intuit QuickBooks', 'Software & apps', ''),
    (r'Sony Music', 'Sony Music', 'Services', ''),
    (r'Heroes Journ', 'The Heroes Journey, Inc.', 'Services', ''),
    (r'Target Group', 'Target Group ApS', 'Services', ''),
    (r'Stage Left', 'Stage Left Entertainment', 'Services', ''),
    (r'Madzabs', 'Madzabs Productions', 'Services', ''),
    (r'Big Wild Touring', 'Big Wild Touring', 'Services', ''),
    (r'Ross McP', 'Ross McP Inc.', 'Services', ''),
    (r'Profound Lore', 'Profound Lore records', 'Services', ''),
    (r'Online Transfer From Miller J.*Art', 'Arts and Sounds', 'Services', 'Client payment Jeremy passed on'),
    (r'Online Transfer From Miller J', 'Jeremy Miller', 'Jeremy Miller - Capital', ''),
    (r'Etransfer IN Branch', 'Jeremy Miller', 'Jeremy Miller - Capital', 'Ask: opening money from your own account?'),
    (r'Venmo Payment.*Jeremy Miller', 'Jeremy Miller', 'Salaries & wages', ''),
    (r'Bill\.Com Verify|Gusto Ebv', 'Bank test deposit', 'Bank fees & service charges', ''),
    (r'Wire Trans Svc|ATM Fee|Non-Wells Fargo ATM Tr', 'Wells Fargo', 'Bank fees & service charges', ''),
    (r'Purchase Return.*Reverb|Purchase authorized.*Reverb\.Com|Reverbcomll', 'Reverb.com', 'Tools, machinery, and equipment', ''),
    (r'Magic Audio|Tai Audio|Sweetwater|Guitar Center|Pro ?Sound|Metric Halo|Audioscape|Sensaphonics|Beamish|Redco|Audio Rehab|Ebay|Db Roberts|Mouser|Ortronics|Jmp Electr|Dontcrack|Asknet|Bosch Securit|Jifan|Alipa|Rfghj',
     None, 'Tools, machinery, and equipment', ''),
    (r'Plugin Allian|Ilok|Xln Audio|Celemony|Softube|Audinate|Sonnet|Relab|Intelligent A|Pond5|Istock|Cko\*|Solidstatelog|Ssl |Seeroq|Paypal \*Music|Cleverbri',
     None, 'Software & apps', ''),
    (r'Delta Air|United 0|Jetblue', None, 'Travel', 'Baggage / flights'),
    (r'Bar Taco|Pizza Lab|Fish Camp|Koy Wan|Rhythms Cafe|Starbucks|Aloma Food|Hinomaru|Breezes', None, 'Team meals', ''),
    (r'7-Eleven|Bp#|Wawa', None, 'Vehicle gas & fuel', ''),
    (r'UPS|Fedex', None, 'Shipping & postage', ''),
    (r'Staples|Wayfair', None, 'Office supplies', ''),
    (r'Zelle to Scott Dan', 'Dan Scott', 'Contract labor', ''),
    (r'Zelle to Turner Jimmy', 'Jimmy Turner', 'Contract labor', ''),
    (r'Zelle to Omar Izzy', 'Izzy Omar', 'Contract labor', ''),
    (r'Zelle to Garza Charles', 'Charles Garza', 'Tools, machinery, and equipment', 'Laptop'),
    (r'Zelle to Maldonado', 'Elnath Maldonado', 'Repairs & maintenance', 'Studio cleaning'),
    (r'Zelle to Pritchard Gage', 'Gage Pritchard', 'Tools, machinery, and equipment', 'Ask: gear bought from Gage?'),
    (r'Paypal Transfer \d+ +\d+ +Jarrett Pritchard', 'PayPal', 'Services', 'Ask: client payments that came in through PayPal?'),
    (r'Spokeo|Playstation|Aixdsp|Avid Technol', None, 'Software & apps', ''),
    (r'Jackson\.Tristan', 'Tristan Jackson', 'Contract labor', 'Ask: contractor?'),
    (r'Ace Ha', 'Ace Hardware', 'Supplies & materials', ''),
    (r'Target T-', 'Target', 'Supplies & materials', 'Jarrett paid this back ("Target payback")'),
    (r'Gashleydarkane', 'Gashley', None, 'Ask: what were the PayPal payments to Gashley?'),
    (r'Urgent Care', 'Urgent care', None, 'Ask: business or personal?'),
    (r'Withdrawal Made In A Branch|ATM Withdrawal', 'Cash withdrawal', None, 'Ask: what was the cash for?'),
    (r'Deposit Made In A Branch|Mobile Deposit|ATM Check Deposit|^Deposit$', 'Check deposit', 'Services', 'Ask: which client paid?'),
    (r'eDeposit', 'Branch deposit', 'Services', 'Ask: which client paid?'),
]


def suggest(desc):
    for pat, payee, cat, flag in RULES:
        if re.search(pat, desc, re.I):
            return payee or payee_from(desc), cat or '', flag
    return None, '', 'Ask'


def payee_from(desc):
    m = re.search(r'authorized on \d\d/\d\d (?:Pp\*|Paypal \*|Sqsp\* )?([A-Za-z][A-Za-z.\'& -]+?)(?:\s+[\d#*]|\s+\d{3}-|$)', desc)
    return m[1].strip() if m else desc[:40]


def main(stmt_dir, journal, bank_acct, out, fixups=None):
    bank, first = [], None
    for p in sorted(glob.glob(os.path.join(stmt_dir, '*.txt'))):
        year = 2000 + int(re.search(r'_(\d\d)\.txt$', p)[1])
        t, s = parse_statement(p, year)
        if first is None or t and t[0]['date'] < first[0]:
            first = (t[0]['date'], s) if t else first
        bank += t
    bank.sort(key=lambda t: t['date'])
    start = bank[0]['date']
    qb, qb_open = [], 0.0
    import json as _j
    moves = {(f["date"], f["type"], f.get("name", ""), f["amount"]): f["to"]
             for f in (_j.load(open(fixups)) if fixups else []) if f["action"] == "bank_match"}
    for x in apply_fixups(read_journal(journal), fixups):
        for l in x['lines']:
            if l['acct'] != bank_acct:
                continue
            amt = round(l['dr'] - l['cr'], 2)
            when = moves.get((x['date'], x['type'], x['name'] or '', abs(amt)), x['date'])
            if x['date'] < start:
                qb_open += amt
            else:
                qb.append(dict(date=when, amt=amt, type=x['type'], name=x['name']))
    used, qb_only = set(), []
    for q in qb:
        best = None
        for i, b in enumerate(bank):
            if i in used or round(b['amt'], 2) != q['amt']:
                continue
            dd = abs((D.fromisoformat(b['date']) - D.fromisoformat(q['date'])).days)
            if dd <= 7 and (best is None or dd < best[0]):
                best = (dd, i)
        if best:
            used.add(best[1])
        else:
            qb_only.append(q)
    new = [b for i, b in enumerate(bank) if i not in used]
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, '9-bank-new-transactions.csv'), 'w', newline='') as f1, \
         open(os.path.join(out, 'bank-review.csv'), 'w', newline='') as f2:
        w1 = csv.writer(f1); w2 = csv.writer(f2)
        w1.writerow(['Date', 'Payee', 'Description', 'Reference No.', 'Amount'])
        w2.writerow(['Date', 'Amount', 'Payee', 'Suggested category', 'Flag', 'Bank description'])
        for b in new:
            payee, cat, flag = suggest(b['desc'])
            payee = payee or payee_from(b['desc'])
            desc = re.sub(r'\s+', ' ', b['desc'])
            w1.writerow([b['date'], payee, desc[:250], '', f"{b['amt']:.2f}"])
            w2.writerow([b['date'], f"{b['amt']:.2f}", payee, cat, flag, desc])
    summary = dict(statement_lines=len(bank), already_in_quickbooks=len(used), new=len(new),
                   new_in=round(sum(b['amt'] for b in new if b['amt'] > 0), 2),
                   new_out=round(-sum(b['amt'] for b in new if b['amt'] < 0), 2),
                   bank_opening=first[1]['begin'], quickbooks_opening=round(qb_open, 2),
                   quickbooks_only=qb_only)
    json.dump(summary, open(os.path.join(out, 'bank-summary.json'), 'w'), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == '__main__':
    if len(sys.argv) not in (5, 6):
        raise SystemExit(__doc__ + '\n  optional 5th argument: fixups JSON')
    main(*sys.argv[1:])
