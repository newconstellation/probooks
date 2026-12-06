import csv, collections, re, sys
O = '/tmp/cos_out/'
r = open(O+'import-report.md').read(); s = open(O+'chase-summary.md').read()
bal = collections.defaultdict(float)
for x in csv.DictReader(open(O+'7-journals.csv')): bal[x['Account']] += float(x['Debit']) - float(x['Credit'])
for x in csv.DictReader(open(O+'6-expenses.csv')): bal[x['Expense Account']] += float(x['Amount']); bal[x['Payment Account']] -= float(x['Amount'])
for x in csv.DictReader(open(O+'8-open-invoices.csv')): bal['Accounts Receivable (A/R)'] += float(x['Rate']); bal['QuickBooks Conversion'] -= float(x['Rate'])
new = list(csv.DictReader(open(O+'9-chase-new-transactions.csv')))
for x in new: bal['BUS COMPLETE CHK (7621)'] += float(x['Amount'])
assert abs(sum(bal.values()) - sum(float(x['Amount']) for x in new)) < .01
nexp = sum(1 for _ in csv.DictReader(open(O+'6-expenses.csv')))
njr = len({x['Journal No.'] for x in csv.DictReader(open(O+'7-journals.csv'))})
opens = r.split('## Open invoices (payments applied oldest first)\n')[1].split('\n## ')[0].strip()
mapping = r.split('## Account mapping (QuickBooks -> ProBooks)\n')[1].split('\n## ')[0].strip()
fixes = s.split('Fixes:\n')[1].split('\nAnswers applied:')[0].strip()
answers = s.split('Answers applied:\n')[1].strip()
inc = -(bal['Services'] + bal['Sales'])
btab = '\n'.join(f'| {a} | {v:,.2f} |' for a, v in sorted(bal.items()) if abs(v) > .004)
newtab = '\n'.join(f"| {x['Date']} | {x['Payee']} | {float(x['Amount']):,.2f} |" for x in new)
out = f"""# Concierge of Sound: import report (v2, with your answers)

Source: QuickBooks Online export (Jun 2024 to Dec 3, 2026) and Chase business checking 7621 (Dec 20, 2024 to Dec 4, 2026). Nothing has been written to ProBooks yet.

## Bottom line

- Chase account in ProBooks ends at **$13,690.14**, exactly the Chase balance on Dec 4, 2026 (once the 7 transactions below are categorized; they don't change the balance).
- Income Jun 2024 to Dec 2026: **${inc:,.2f}** (Services + Sales), after removing about $58,000 QuickBooks counted twice.
- Owner draws (personal money out of the business, not deductible): **${bal['Owner draws']:,.2f}**, of which $104,059 is payments to your personal Chase cards. Owner contributions: ${-bal['Owner contributions']:,.2f}.
- Open invoices: 8, **${bal['Accounts Receivable (A/R)']:,.2f}**.
- Cash on hand: ${bal['Cash on hand']:,.2f} (Glen Clarke cash).

## Your answers, applied

- Chase cards 9906 / 9726 are personal: all card payments are Owner draws.
- Glen Clarke: {answers.splitlines()[1][2:]}; the other payment and the $1,300 stay as cash.
- Magic audio and Jarrett Pritchard: Contract labor. Jay-Mar Fencing: Owner draws.
- Duke Energy: Utilities (business property).
- AFPC paid the old invoices. 24-106 removed as a duplicate. The other 7 ($12,071.55) are marked paid; that money never went into Chase, so it's recorded as received by you personally (owner draws).
- The personal items I flagged (mortgage, Apple Card, Audi, Macy's, groceries, transfers to Langley FCU and Schwab, etc.) are Owner draws; Zelle from Thomas Difato, Stephanie Lewis and Adrian Pritchard are Owner contributions.

## Fixes made to the QuickBooks data

{fixes}
- Those 118 purchases were then sorted by vendor (gear, software, meals, travel, personal); ${bal['Uncategorized Expense']:,.2f} is still in Uncategorized Expense.

## New Chase transactions (not in QuickBooks)

95 in all. 65 are booked as expenses (6-expenses.csv) and 23 as owner draws/contributions or equipment (7-journals.csv), sorted by vendor; please skim them in personal-and-chase-review.csv. 7 are left to categorize in ProBooks (9-chase-new-transactions.csv):

| Date | Payee | Amount |
|---|---|---:|
{newtab}

The four check deposits pay invoices 25-221 ($1,004.07), 25-234 ($1,785), 25-235 ($934) and 26-309 ($850): match them to those invoices in ProBooks. The $5,000 deposit on 10/27 and the Zelles to Kat Pritchard and Rick Wright need your call.

## Open invoices brought over

{opens}

## Account mapping (QuickBooks -> ProBooks)

{mapping}

## Expected balances after import (all dates)

| Account | Debit - Credit |
|---|---:|
{btab}

## Files, import in this order (into the Concierge of Sound company)

1-accounts.csv, 3-clients.csv, 4-vendors.csv, 5-items.csv, 6-expenses.csv ({nexp} expenses), 7-journals.csv ({njr} journals), 8-open-invoices.csv, then 9-chase-new-transactions.csv into the Chase account. personal-and-chase-review.csv lists every owner draw/contribution and every new Chase row with how it was booked.
"""
open(O+'import-report.md', 'w').write(out)
print(out[:2500])
