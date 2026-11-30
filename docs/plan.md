# Plan (Envelope, personal finance)

## Users
| User | What they do |
| --- | --- |
| Budgeter | Assigns money to categories, records and approves transactions, reconciles accounts, tracks debt, investments and net worth |

## Look
Modelled on YNAB: a navy left sidebar with account groups and balances, a cream page, a Ready to Assign pill, category rows with green, yellow and red availability pills, indigo actions, a right inspector panel, and serif italic headings. Light and dark themes, each with paired text and background colours.

## Rules (R1-R20)
See README section 3. Rules are enforced in logic/core.py, txns.py, budget.py and plan.py and covered by tests/test_hub.py.

## Data (21 tables)
meta, accounts, payees, category_groups, categories, budget_months, recurring, transactions, split_lines, rules, income_sources, loans, holdings, price_history, net_worth_snapshots, reconciliations, bills_reminders, debt_plans, notes, activity_log, settings.

## Demo data
First run builds 9 accounts (checking, savings, cash, 2 credit cards, 2 loans, brokerage with 5 holdings and price history, car), 25 categories in 5 groups with goals, six months of income, bills and spending, transfers, a split, a reconciliation, uncleared and unapproved rows, scheduled items and monthly net worth snapshots.

## Pages
Home, Budget, Reports (spending, income vs expense, trends, net worth, age of money), All accounts and each register, Scheduled, Debt and loans, Investments, Rules and payees, Settings.
