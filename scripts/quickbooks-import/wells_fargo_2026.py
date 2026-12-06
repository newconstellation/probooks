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
from qbo_to_probooks import read_journal  # noqa: E402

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
    (r'Dukeenergy|Duke ?energy', 'Duke Energy', 'Electricity', 'Ask: studio or home?'),
    (r'Monthly Service Fee', 'Wells Fargo', 'Bank fees & service charges', ''),
    (r'Reverb Com LLC Payout', 'Reverb.com', 'Sales of Product Income', 'Ask: gear sales (income) or selling business equipment?'),
    (r'Reverb\.Com Seller', 'Reverb.com', 'Small tools & equipment', 'Ask: Reverb seller fees or a purchase?'),
    (r'Transfer to Pritchard', 'Jarrett Pritchard', 'Jarrett Pritchard - Draws', 'Ask: draw, wages, or his share of a job?'),
    (r'Transfer From Pritchard', 'Jarrett Pritchard', 'Jarrett Pritchard - Capital', 'Ask: his money, or client payment he collected?'),
    (r'J\. Miller', 'Jeremy Miller', None, 'Ask: owner draw (out) or contribution (in)?'),
    (r'Chase Credit Crd', 'Chase', None, 'Ask: business or personal credit card?'),
    (r'Zelle to Scott Hays', 'Scott Hays', 'Contract labor', 'Ask: contractor for Liv Golf job?'),
    (r'Zelle From Spotted Dog', 'Spotted Dog Live', 'Services', ''),
    (r'Forward Thinking', 'Forward Thinking Designs', 'Pays invoice 26-1001', ''),
    (r'Gusto', 'Streamline Technical Group', 'Pays Streamline invoices', ''),
    (r'Netflix', 'Netflix', None, 'Looks personal'),
    (r'Hulu', 'Hulu', None, 'Looks personal'),
    (r'Peacock', 'Peacock', None, 'Looks personal'),
    (r'Roku', 'Roku', None, 'Looks personal'),
    (r'Spotify', 'Spotify', None, 'Looks personal'),
    (r'Slate Digi', 'Slate Digital', None, 'Ask: plugin subscription (business)?'),
    (r'Truthfinde', 'TruthFinder', None, 'Looks personal'),
    (r'Publix', 'Publix', None, 'Looks personal'),
    (r'Aldi', 'Aldi', None, 'Looks personal'),
    (r'Wal-Mart', 'Walmart', None, 'Looks personal'),
    (r'Apple\.Com/Bill', 'Apple', None, 'Ask: business apps or personal?'),
    (r'Amazon|Amzn', 'Amazon', 'Office supplies', 'Ask: business?'),
    (r'Best Buy', 'Best Buy', 'Small tools & equipment', 'Ask: business?'),
    (r'Lauten Audio', 'Lauten Audio', 'Small tools & equipment', ''),
    (r'Mwkaudiode', 'MWK Audio', 'Small tools & equipment', ''),
    (r'Sticker', 'Sticker Giant', 'Advertising & marketing', ''),
    (r'Sunbiz', 'Florida Sunbiz', 'Business licenses', ''),
    (r'Vimeo', 'Vimeo', 'Software & apps', ''),
    (r'Uber', 'Uber', None, 'Ask: job travel or personal?'),
    (r'Bartaco', 'Bartaco', 'Meals with clients', 'Ask: business meal?'),
    (r'Toojay', "TooJay's", 'Meals with clients', 'Ask: business meal?'),
    (r'River Deck', 'River Deck', 'Meals with clients', 'Ask: business meal?'),
    (r'Cash eWithdrawal', 'Cash withdrawal', None, 'Ask: what was the cash for?'),
    (r'eDeposit', 'Branch deposit', 'Services', 'Ask: which client paid?'),
]


def suggest(desc):
    for pat, payee, cat, flag in RULES:
        if re.search(pat, desc, re.I):
            return payee, cat or '', flag
    return None, '', 'Ask'


def payee_from(desc):
    m = re.search(r'authorized on \d\d/\d\d (?:Pp\*|Paypal \*|Sqsp\* )?([A-Za-z][A-Za-z.\'& -]+?)(?:\s+[\d#*]|\s+\d{3}-|$)', desc)
    return m[1].strip() if m else desc[:40]


def main(stmt_dir, journal, bank_acct, out):
    bank, first = [], None
    for p in sorted(glob.glob(os.path.join(stmt_dir, '*.txt'))):
        year = 2000 + int(re.search(r'_(\d\d)\.txt$', p)[1])
        t, s = parse_statement(p, year)
        first = first or s
        bank += t
    bank.sort(key=lambda t: t['date'])
    start = bank[0]['date']
    qb, qb_open = [], 0.0
    for x in read_journal(journal):
        for l in x['lines']:
            if l['acct'] != bank_acct:
                continue
            amt = round(l['dr'] - l['cr'], 2)
            if x['date'] < start:
                qb_open += amt
            else:
                qb.append(dict(date=x['date'], amt=amt, type=x['type'], name=x['name']))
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
                   bank_opening=first['begin'], quickbooks_opening=round(qb_open, 2),
                   quickbooks_only=qb_only)
    json.dump(summary, open(os.path.join(out, 'bank-summary.json'), 'w'), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == '__main__':
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    main(*sys.argv[1:])
