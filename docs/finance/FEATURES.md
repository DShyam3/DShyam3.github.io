# What Finance does

Admin-only. Five routed surfaces, seventeen sections — each one linkable, each
one a real URL with a working back button.

Finance opens with its money hidden. The Show figures / Hide figures button in its
toolbar paints over every £ amount in text, charts, dialogs and toasts, the
animated headline figure on Debts and Student loan included. Labels, dates, percentages,
rates and hours stay readable as text; every number field blurs until you click
into it. Showing lasts for the browser tab, through reloads, and a
freshly opened tab starts hidden again. Values stay in the page for screen readers and hover
tooltips, so this is a screen-privacy aid, not a lock. Browsers without support show
figures and no button.

The Debts and Student loan pages each lead with one headline figure, which animates to its new value.
A debt can say when its rate ends and the rate after it, and every projection follows. Once it has ended, the new rate shows and the old one still counts for the past.

Every section of the site uses the site's own colours and fonts, in light and dark, with cards that have large rounded corners and soft shadows, and pill buttons. Most forms and details that a pill button opens appear as a card growing out of that button, and shrink back into it when closed; Escape or the close button closes the card and focus returns to the button. With reduced motion the card only fades in. On a phone, opening one does not bring up the keyboard until a box is pressed, and the card stays above the keyboard.

The site's [Today](../today/FEATURES.md) page holds one Finance card: the next pay, bills late or due within 7 days, and the first
three things Needs you asks. It hides and shows figures with the same button.

### Linked cards

Every payment, shop, category, account, bill (including Used to pay), goal, debt, payslip, day and month opens the same kind of centred card wherever Finance names one. A card shows its figure, usually a month chart with previous and next month buttons, and links to what it touches: its payments (with a toggle to show every matching payment), the right page already filtered, and the other things it is linked to. A bill card also shows how long it has been paid (in years and months) and how much has been paid in all. Its share button saves its rows as a spreadsheet file or copies them to paste into one. Any figure, tile or heading on Finance that stands for something opens it, and a small chevron marks it.

A card can be edited where it stands:

- a payment's details;
- a shop's category rule;
- a budget group's monthly amount;
- the balance of an account not linked to a bank, or what a credit card owes now;
- a bill marked paid, marked not paid after all, or edited;
- a goal's money added, its target and its monthly amount;
- a debt's balance today, where the last one recorded on a day is the one that counts;
- a payslip's file opened;
- a day's payment added, or the day booked off.

Cards stack, with a back trail of links to the cards before. Browser Back and Escape close the newest card; the close button closes them all. The open cards live in the browser's history, not the address, so names and amounts stay out of the URL.

### Today

Finance opens here, at `/finance`. Safe to spend sits beside Needs you and the month's money, with the calendar beneath. On a phone they follow in that order.

**Safe to spend** is a ring of what the current accounts hold, with the bills before payday and the card balances marked round it. It is the lowest the current accounts reach before the next payday, after the bills the forecast places before then, less what the credit cards owe. The figure under the ring is what is left to spend, or what is still to find when it is short, with the date it runs to. Pressing it opens its card: each step with the bills and accounts behind it, and a "Not counted" line for late bills, bills with no date or amount, and bills paid from other accounts. A card balance that a bill already covers is counted once, and the card says how much more is in the bills. Closed accounts are left out. The figure shows "—" until bills and transactions have loaded, or when no forecast can be made. The dial's lines open too: Bills until opens Bills, Owed on cards opens Your credit, and Yours to spend or Still to find opens the sums. Under the dial's lines are what is left of the month's budget and of every card's limit added up, each with a bar. They open Budgets and Your credit, which show the same figures. Cards with no limit saved are not in the sum, and it says how many cards are. Past either one, it says how much over in red. A side with no budget or no limits set is left out.

**Needs you** asks one question at a time, starting with whether a payment that reached the bank is your pay, then worst first: a bank whose payments have stopped coming and current accounts about to go below zero, late or due bills, last month being ready to look back on, current accounts whose monthly pay-in target to avoid a monthly fee has not been met yet (counting all incoming credits including transfers between your own accounts, escalating in the final five days of the month, clearing automatically once the money lands and returning next month), alerts and insights, dates a week or less away, transfers to confirm, shops to file, and up to three payments that look like a bill nobody saved ("Is … a monthly bill?"). It stays on the question you were on when you change tab or come back later. Charged twice and bank charges list the payments themselves, and Check opens the payment. A short emergency fund and its missed date are one question. A shop is filed from a list with the likeliest category first; a person can be filed as Friends, and a payment to a card company as Paying my credit card, which is not spending. Transfers and shops are asked about only when they have a payment in the last 14 days; the rest wait behind one line, "N older to sort, when you like", which opens Review. Each answer saves in place. Previous and next buttons step through the questions. "Is this your pay?" shows when a payslip's exact take-home reached the bank and the two are not linked yet. Yes links them, and No is remembered for that pair. A question's title opens what it is about. The dates are a membership's renewal, a credit card's yearly fee, taken to fall on the day the card was opened, and the end of a debt's fixed or 0% rate while something is owed. Dismiss puts one off until its next date.

From the 3rd to the 14th, Needs you and the site's Today say “December is ready”, with how far what went out was from a usual month, and open that month's card. While a bank's payments stop before the month ends it says “nearly ready” and names the bank instead. Dismissing that one still leaves the other to come.

Two warnings come before the bills. A bank is named when nothing has come from it for two nights or its sharing has ended, with the date; several at once share one line. Accounts kept by hand and closed ones are never mentioned. "Current accounts go below zero on …" gives the first such day in the next 60 and the lowest point, from the same forecast as Safe to spend, before everyday spending. Within 14 days it comes first; further off it waits behind the bills. With no pay set up there is no such warning.

**The month's money** is one bar as long as what comes in, shared between bills, spending, goals and what is spare, solid for what has gone and pale for what is to come. Under it each part has a row with its total and what is still to come, and opens its card or its page; when the parts add up to more than comes in, a row says how much it is short. Money in is what has landed this month plus the pay still expected. Card repayments are left out, because the spending they pay was already counted. Payments dated ahead are not counted yet.

**The calendar** has one figure over it: what is still to pay this month, what is due or expected in a month ahead, or what was spent in a month that is over. When some of it pays off a card it says how much, because the month's money leaves that out, and what a card with no bill is expected to take is named beside the figure, not in it. It goes back to the first payment and eleven months ahead. Its total opens Bills for this month, or that month's payments for a past month. A month ahead's total has no page, so it is plain.

**Add to your calendar**, under it, makes a private link that Apple Calendar and Google Calendar can subscribe to. It holds bills, paydays and expected payments for this month and the eleven after it, by name and date, never an amount. A repeat that is not saved as a bill is in it only when it is a well-known company or one of your cards. Opening an entry leads to that day on Finance. The link is brought up to date whenever Finance is open, and can be replaced or stopped, after which the old one no longer works.

- Each day shows what was spent, what is due or what came in. The day's number sits in the middle at the top, in the same place on every day, and what lands on the day sits under it: up to three logos in one stack, pay and bills first, then the shops paid that day, largest first and each once. A logo is drawn only where it is known, except for a late bill, or a bill on a day when no bill has one. A bill's logo stands for the bill, and a wallet for pay. Where there is room, a tick shows once every bill that day is paid. A late bill has a red ring. Days off are one green bar that takes in the weekends and bank holidays they run into, half a day off is a lighter one, a bank holiday is a day off by itself, and sick days are red. A key under the month names only the marks in it.
- Days that have been go by what the bank shows; days ahead go by the schedule. A bill the bank shows sits on the day it was taken. A bill ticked by hand with no payment sits on its due date. Pay sits on the day it reached the bank, with the sum the bank had. Until it comes it shows, paler, on the next payday, and pay that comes early takes the place of that payday, here, in the forecast and in Safe to spend.
- What the bank shows repeating is expected on its usual day before anyone saves a bill for it: subscriptions, direct debits, a fee that is given back each time ("comes back"), and the day each credit card is usually paid. It is drawn paler and joins the month's figure, but nothing counts it in safe to spend or the forecast until Needs you is answered Yes. Credit cards are modelled as repaid in full each cycle: a known statement balance and due date (captured from TrueLayer when the bank returns them, or entered manually on the card) shows solid on its exact due date until paid; otherwise the app reconstructs the closed statement from daily card transactions on the inferred cut-off day (falling back to what the card owes now), shifts future due dates past weekends and UK bank holidays, and estimates upcoming months from the historical median repayment floored by spending already accrued since cut-off (including unsettled pending spend derived from the bank's credit limit, available credit and settled balance).
- Beside the month, or under it on a phone: Coming up, with late and due bills, what is expected and pay, by date. Later, Paid so far and Biggest purchases each open from a line under it. Paid so far holds the bills, subscriptions and pay that have been (its title opens Bills). Biggest purchases holds the largest payments that are none of those: five show, or 10, 20 or 50 when picked beside the title, and this browser keeps the choice. A month that is over shows Bills and pay in place of Paid so far. On Bills, the calendar lists Coming up and Paid so far in full. Biggest purchases opens that month's payments, largest first.
- Pressing a day opens a bubble that grows out of its number, over the dimmed month: its total and up to five of its bills, payments and pay. Pressing another day moves it there; Escape or anywhere else closes it. Everything on this day opens the day's card, with all its payments, the bills and payslip it touches, and what is left in the current accounts after it for the next sixty days, before everyday spending.
- The square, the bubble and the day's card show the same figure (on Bills the squares count bills alone): what is late, then pay, then what is due, then what was spent, then what is only expected. The open day is in the address, and Back closes it. Arrow keys move by day and week, Home and End along the week, Page Up and Page Down by month.

The alerts that feed Needs you include costly debt while cash sits above the emergency fund target, and credit card
utilisation above 30% of known limits (naming the most-used card). Closed cards are left out of it. When every
current and savings account holding money states its interest rate (AER), debt
is costly when its APR is above the best of those rates, and the estimate is the
yearly saving after the interest that cash stops earning. If any such account
leaves its rate out, debt charging 10% APR or more is costly, and the estimate is
a year's interest on the debt the spare cash could clear. A
bureau whose most recent credit score is dated in one of the two calendar
months before the current one is named in Needs you as `No credit score this month`
from the start of each calendar month until a score dated this month or later
is logged for it, with a `Log it` link that opens the log form on Net worth, Accounts. The alert
clears on its own once that score is logged; there is nothing to dismiss. A
bureau whose latest score is older than that is treated as no longer used and
stays quiet until a newer score is logged for it.

Two alerts come from Income's People page: money from people still to match, with its count and total (linking to Match), and open shares on confirmed splits, with their count and total (linking to People). Payslips to match and the tax code check link to Income's Payslips page. The alerts give counts and totals only, never names.

Below 1024px the five sections sit in a bar along the bottom of the screen, in the footer's place; from 1024px they are a column beside the page. Sub tabs sit in a row under the title and scroll sideways when they do not fit. Budgets and memberships fit any width without scrolling sideways.

### Add, find and export

Finance's header has three buttons on every page: **Add**, **Find or ask** and **Export**. Below 1024px Add is also on the bottom bar.

- **Add** opens one card. Type a payment in one line, such as "12.50 coffee yesterday"; the card shows how the line was read before it is added, and a notice says it was added once it is saved. Or pick Payment, Bill, Goal, Account, Debt or Day off: Payment and Bill open their forms, and the others open their page. Or choose a file, or drop one anywhere on the page. A bank statement (CSV, OFX or QFX) opens the statement import, payslip PDFs are added as payslips, and Trading 212 or Kraken CSVs open the broker import.
- **Find or ask** opens one box. It finds a shop, a bill, an amount or a page by name, and answers questions on the device without a model.
- **Export** saves or copies payments, payslips, net worth over time, bills, accounts, goals or debts, for this month, a tax year, this year or everything. Payments, payslips and net worth over time are limited to the period; the others are the whole list.

Every Finance page starts with the same first row: its title, search, Show figures and the profile. On phones and tablets the page's own buttons sit beneath it.

### Spending

Spending is one page. The chart, the categories, the shops and the payments all narrow each other: pressing a month, a category or a shop changes the rest of the page, and pressing it again lets go. A picked category or shop is highlighted in its list and named under the page's figure, where its name opens its card and "Show all" lets go of it. Review and Bills open from the page's header, Budgets, Cash flow, Shops and Between profiles (with two or more profiles) from the part of the page they belong to, and each leads back to Spending. Each keeps its own link, an old link still opens the page it named, and the old Year in review link opens Cash flow.

The first card shows what was spent, what is left of the budget and what earlier months added or took off. The month named under its total opens its card. Its chart has a bar for each of twelve months with a line at that month's budget, and its arrows reach older months. **Years**, beside Months, has a bar for each year there are payments for, with what was spent and what that is a month. Picking a year shows its categories, shops and payments, and how much more or less it was than the year before; the year still running is measured against the same days of last year. "2026 in review" opens that year on Cash flow. With a category or shop picked, the years are that category's or shop's. Categories are grouped into Needs, Wants and Put away, each with its share of the spending and a bar against its budget; the picked category lists its lines. Money put away is shown but not counted as spent. The Needs and Wants headings narrow the page to everything in them, and the Put away heading opens Goals. Shops are listed by amount. A shop's or a search's part of the spending is not measured against a budget.

**Your regulars**, under Shops, lists the places gone back to over the last 12 months: at least five visits over three months or more. Food out, Groceries, Travel and Other each show their total, how that compares with the 12 months before, and the places that went up and came down the most. Each place has what was spent, the visits, a usual visit, and a keyed bar for these 12 months over one for the 12 before; pressing it opens its full history. One no longer visited is listed last. A supermarket's petrol is its own row under Travel. People, app stores, phone and energy companies, subscriptions, cash, savings, and anything but food paid about once a month are left out. Amazon is counted, subscriptions and all. Places are sorted by the brand, or by how their payments are filed where the brand is not known. The card does not follow the dates, search or category picked on the page, and a split payment counts in full.

**Month in review**, at the top of Spending when a month is picked, opens that month's card. It shows what was kept, what came in and went out, and the places most of it went to. A finished month is also set beside a usual one, the middle of the 12 months before it: how far In and Out were from usual, and the four categories that changed the most, each opening on that month. Money put away is named on its own and left out of both lists. The arrows move to the month before or after, and Cash flow opens on the same month.

**Carry-over.** Overspending in a category comes off next month's budget for it, and money left over is added. Each month's budget is worked out again from the payments and the budgets set over time, so a corrected payment corrects every month after it. A month with no budget starts again from nothing, and money put away never carries. A category's card shows what was carried, and "Forget earlier months" starts it again from this month. Renaming a category or a line, or moving, adding or deleting one, also starts it again when that changes which earlier payments count. The form says first how many payments move, between which categories, and whose earlier months will no longer count. Months before December 2026 are drawn against the first budget and carry nothing. Spending with no budget is named beside what is left rather than taken off it.

**Payments** is one list, newest first by default, with search (shop, amount, note, tags or category) and one Filter card for month, account, category, kind (all payments, money out, money in, own money moved, no category), order and dates. Select marks several payments to file under one category or delete together, and Export saves the payments listed as a spreadsheet file. Importing a statement and adding a payment are under Add. Opening a payment opens its card, which files, splits, matches, edits or deletes it; editing covers its date too. After a delete, of one payment or several, Undo shows for ten seconds and puts everything back, with its split and matches. J and K move, X selects, Enter opens, and R accepts a guessed category.

**Splitting.** Money out can be shared across two or more categories from a payment's details. The parts must add up to the payment to the penny: the form shows what is left over, and the database function that saves them checks it again. Search still finds the payment as one. Spending and Cash flow count each part under its own category. The Shops page, Bills, subscriptions, refunds, transfers and payday count the whole payment. A matched refund is shared across the parts in proportion. If the payment's amount changes, the split stops counting, the payment shows its single category again and offers to fix the split. A split payment is never a transfer and never gets a category suggestion. Where the split table is not on the server, splitting is not offered.

**Review** is one list of what needs a decision. No category lists payments with no category, grouped by shop. Transfers asks about possible transfers between the owner's accounts, to confirm or mark not one. Refunds and fixes offers refunds to match to a payment and categories to fix. Your rules lists the category rules and how often each has been used. Decided transfers and refunds, and dismissed refunds, can be checked and undone in a list under their section. Shops, transfers and refunds in Review open their cards.

Each category has its own colour, on its sign and its bar, on Spending and Budgets alike.

**Budgets** opens on what is left to spend this month, with the share used, the days to go, what came over from last month, and any category that is over. Below it each category in Needs, Wants and Put away shows what is left, a bar, what was spent of what it had, and what came over. Categories with a budget come first, then those with spending and no budget, then the rest. On a wide screen the groups stand in two columns. Needs and Wants open that group's payments on Spending, and Put away opens Goals.

The first card has a Month / Year switch. Its month opens that month's card, and a year opens its review. Year shows what was spent this year against the budgets for the year: each category's twelve months against its budget, and its lines, with what each costs a year, how many times it was paid, what that came to and about when it is next due. A **Comes round** card lists every line that does not come round monthly. When the lines come to more than the category's budget and one of them comes round, a link sets the budget to what the lines come to. **Comes round again** on a payment's card opens that line's form filled in; saving files the payment under the new line, with the shop's other payments too if ticked.

A row opens in place to change its budget with − and + or by typing. A ready-made savings line is listed once it has an amount, an account or a bill; until then it is offered when a line is added. The box shows what the change leaves this month and what it leaves spare each month before it is saved, offers the category's usual spending as the amount, links to its payments, and has "Forget" for what earlier months carried over. Its lines are below, each with a name, an optional provider name (up to 60 characters), shown after it, for example "Phone · O2", and what it usually costs, or for money put away, how much each month. A line is every month unless it comes round every 1 to 8, 10 or 12 weeks, every 3 or 6 months (13 or 26 weeks), or once a year (52 weeks). For a line that comes round, the form takes what it costs each time and shows what that is a year and a month, for example a £30 haircut every 8 weeks. A category has a name, a kind (Needs, Wants or Put away), an emoji and a budget, and can start from a common one. A rename that would leave payments behind says how many before it is saved. Put away lists every goal that gets money, each with a link to Plan to change its monthly amount; those goals count in the total and in what is spare. A savings line with a goal's name does not count a second time, and cannot be saved while that goal gets money. Put away also shows what was seen going in; transfers between your own accounts are not counted there.

**Payment names.** A payment from a bank or a file is saved without the codes printed around its name: order and payment references, phone and card numbers, a branch run into the brand. One with no code, or nothing but a code, stays as the bank sent it, and the bank's own text is always kept beside the name. Spending, Cash flow and the year review list shops by the clean name, and everything that wears one brand's logo is one shop, so a hotel paid through Booking.com counts under Booking.com. Transfers, people, cashback and saved bills are still worked out from the bank's own text.

**Logos.** Logos come from a fixed list of public
brands and chains found in the ledger, looked up once through a server-side cache, after a sync you
press and every night. A brand one logo service lacks is looked for in the App Store, then as its
website's own icon; one found nowhere shows initials and is tried again each month. A name with
accents matches with or without them and is shown with them, and a branch or phone number the bank
runs into a name does not hide its brand. Money moved
between your own accounts, interest and card payments wear the bank's logo: the bank at the other
end of the transfer when it is known, otherwise the bank the row is on. Cash gets a plain sign.
An employer or school on the About page wears its logo from there on its payments too. Everyone else
gets grey initials, and their names are never sent to any logo service. **Review** has a No logo list
of the shops showing initials, most used first, with each shop's payments counted. Add logo saves a
picture for a shop, and every payment to it wears that picture from then on; the added ones can be
checked and removed there. Ticking shops writes a request to copy into any AI agent, asking it to
find their logos: it holds the ticked names and nothing else. The list is not counted in the things
to check. Confirmed transfers are left out of spending and income everywhere figures are shown: Today, Spending and Cash flow. The payments list still shows them.

**Bills** holds bills and subscriptions on one page. Its header shows what is left to pay this month, what is paid, subscriptions a year, and the dearest month ahead. Each of its four tiles is filled with its own colour and opens the part of the page it sums up. A weekly bill counts once for each of its weeks in the month, and its row says how many are paid and shows the first that is not. Below come this month's bills, the months ahead, a calendar and suggestions. The subscriptions tile opens **Subscriptions**, and shows the same total. Recurring payments are suggested from repeated spending at the same shop in imported bank records, without an AI key. One subscription is one suggestion, whatever the bank calls it: bank names of the same shop, or of one service under its name and its maker's (ChatGPT and OpenAI, Claude and Anthropic), with the same rhythm are joined, across accounts too, as long as they were not being paid side by side. Two that were, such as two plans at one shop, stay apart, and the bank's own wording tells them apart. So does one that begins more than two payments' time after the other ended, when no price of one is within twice a price of the other: it is another service, not the first one back. Where it does not, as with Apple, which charges every subscription under one name, price does, for shops whose name is known; each needs three payments at its price first, and two at the same price are not found. A new name, card or price a month later on about the same day is followed, so a student plan that becomes a full one stays one subscription. A name another bill already has is left with that bill. Weekly, monthly and quarterly patterns need at least three payment dates; annual patterns need two. Each suggestion shows its logo, paying bank/account, frequency and latest amount, and clicking its name opens a centred popup card matching a bill's (monthly chart, Paid so far / Paid in all and Had for / Paid for stat tiles, quick actions, linked tiles and expandable payment history); older patterns fold away under Looks stopped. When one looks like a new bank name for a bill you have, it says so and offers Link; a bill the bank has shown no payment for yet has to have the same price too; "Same as…" links it by hand to any bill, or joins it with another suggestion. Linking a newer payment moves the bill to its price, how often it is paid, its day and its account. Add makes it a bill; under Looks stopped, Stopped saves it straight to Used to pay in one click (without creating a budget line), and Add opens the form with Stopped pre-selected so you can still rename it or untick bank names first; No dismisses it as not recurring, removing it from the Bills page while keeping it out of suggestions and Subscriptions. From a bill's or Used to pay item's More menu you can also mark it Not recurring to remove it from Bills and keep it out of suggestions. You can add bills manually, edit them, and restore stopped entries from Used to pay. A bill saved with the bank's extras in its name, such as a long reference or a country, shows its clean name instead. OpenAI, Anthropic, Google and Apple head their bills by company, with what each is beside the category: OpenAI, ChatGPT. Where a bill stands alone, as on the calendar, its history card and Today, it is called both: OpenAI ChatGPT. Two or more bills of one company are listed under it, here and on Subscriptions, with the company's total above them; Later has no total, as one may be yearly and the next quarterly. The bill card asks for a name, which can be anything, what it is, such as Music or iCloud, an amount, a category and how often. The rest is filled in from the bank: the day and the account. A bill the bank knows by several names lists them with ticks, so a wrong one can be taken off; it stays off, and can be ticked again. Other bills from the same shop are listed under "Also from", each with Edit, and closing one goes back to the first. More holds the day, the name on the bank statement, the account, the budget line and the open credit card it pays off. A weekly bill typed by hand also asks when it last went out. "Stopped paying it" and "Paying it again" are in a bill's More menu. Last paid is the newer of the day it was ticked and its latest payment at the bank. Each bill row (this month, Later and Used to pay) shows its merchant logo, opens its centred history card, shows the bank mark and account paid from (preferring the newest bank payment, falling back to the bill's saved account), and shows how much has been spent on it so far (with section totals on this month's table, Later and Used to pay); when active bills span more than one account (or mix known accounts with unset ones), filter pills above the table narrow this month's bills, its totals and Later to one account at a time (Used to pay stays unfiltered). Only active bills count toward the totals. Adding, editing, deleting or marking a bill paid leaves bank balances unchanged.

Paid is decided per period: a month, quarter or year, labelled by the bill's due date. A bill shows Paid only when a recorded payment covers the current period, so a bill ticked before any payment date was recorded shows Unpaid until it is ticked again. Marking a monthly, quarterly or annual bill paid records the period the payment covers, so a late payment for last month does not mark this month paid. A tick never covers the next period. Marking the bill unpaid returns that period to unpaid. In a linked card a weekly bill shows its next date rather than paid.

From seven days before a bill's next due date, a bill that is paid for the current period shows a "Paid 1 Nov early" item in its More menu on the Bills page. It records today's payment against that next period. Marking the bill unpaid then hands back only that early payment, so the current period stays Paid.

Editing a bill keeps the period its payment covers. Changing the due day or month keeps that period, including an early payment, and keeps the bill's tick. Changing the frequency never stretches a payment over a longer period, and never brings back a payment that was marked unpaid.

The calendar is the one on Today with bills alone. A month other than this one lists its bills underneath. In the month's table each bill shows one of four statuses, written out as well as marked: Paid, when that period is confirmed paid; Seen in bank, when a matching bank payment settles it, counted from up to a week before its due date (three days for a weekly bill); Late, for a past date with neither; or Due. Bills settled by a matching bank payment count as paid in the Bills totals and overdue alerts automatically. Bills that cannot be placed on a date are named beneath the calendar.

**Subscriptions** is its own page under Spending. It opens with what they all cost this year and about how much a month, split into what Finance knows and what is not saved yet.

- **Found hiding** asks about one at a time: a first payment to a well-known subscription, the same price paid twice a month apart, a yearly one such as car tax after a single payment, a payment that repeats at the bank and was never saved, one plan among many charged under one shop's name (known by its price), a yearly payment someone pays you back for, or a bill marked as not recurring that is still being paid. One press saves it under its own name. A phone network, or another that does the same job, paid for the first time as an old one ends asks whether it replaced it; Yes ends the old one and saves the new one together. Leave it out, or Not a subscription, and it is not asked again. Shops, food, travel, card payments and money the bank says went to a person are left out. Where a bank is known only from a file more than two weeks old, it says the day the file ends, as nothing newer can be found.
- **Everything you pay for** lists them by what this year costs, showing the bank mark and paying account right on each row, with account filter pills above the list to narrow it and its yearly sum to one account. Each row opens to its account, its next date, what it gives you, others that do the same job, and what was paid back. A fee the bank gives back shows as Free. I stopped it moves one to Used to have.
- **Used to have** lists each subscription no longer paid, latest to end first, with its months and what it cost in all. Known ones are found from the payments; nobody has to have saved them. One stopped by hand can be put back; one found from payments can be taken off for good.
- **All time** is one total for every subscription since the first payment the bank knows of, less refunds and what people paid back. It splits by what each was for, with ones that followed each other together (three networks under Phone), or by year.
- A shop such as Apple also bills for games and apps, and a game's monthly pass looks the same at the bank. So an old monthly price there shows as “not counted” until it is named, even at a known plan's price, and single buys from it are never listed.
- **Price rises ahead** shows the old and the new price of any change typed with its date. Bills, the months ahead, safe to spend and scenarios use the new price from that day; a weekly bill uses one price for the whole month.
- **Overlaps** says when one subscription already gives you another, when two do the same job, and how full each storage plan is. How full is typed by hand; two readings a month or more apart give the month it fills up.
- **Yours to use** holds benefits to claim. Cinema tickets are kept in batches, each with how many are left and its own last day, so new ones sit beside old ones. Pressing a ticket marks it used. A bank account with a yearly choice asks which was picked. The latest cashback a bank paid is shown.

Living costs such as rent and council tax are left out. What each plan gives comes from a list of known UK plans kept in the code. Edit on a subscription picks the plan, the new price and its date, the tickets, the storage reading, and anything else it gives. A price rise in the last year shows in the check below. A part refund does not change the price; it comes off what has been spent. A share someone pays back does lower the price.

**Check your subscriptions** sits above the list while any subscription is left to check. It takes them one at a time, largest yearly cost first. Each shows its price and how often it is paid, what it has cost since its first payment, and any price rise in the last year. Keep holds for the month. Cancel moves it to Cancelling, with the day it was marked. A cancelled one that is charged again says Still charging with the date. Take back returns it to the list. The count says how many are left to check.

**Cash flow** shows money in, money out, kept and own money moved for this month, the last 3 or 12 months, a chosen year, or chosen dates. Income, spending and net come only from recorded payments, with confirmed transfers left out; recurring bills are not added on top. The four totals sit on top of one chart. Pressing In, Out or Kept draws that one by month, with its amount under each month. On Out a line marks what came in, and an unusually high month names the category behind it; on In it names who paid. Pressing a month opens its card. A range longer than 14 months is drawn by year, and its years do not open. Where it went lists spending by category, as a table or a flow, with the smaller categories behind one row. Where it came from is a line under the breakdown that opens to the payers. Category and payer rows link to those payments on Spending. Picking a year adds that year's review as a line under it, which opens in place: best and dearest month, net worth at the start and end, the net worth step passed that year, subscription spending, the top merchant and payments to people, with a link to Shops. A year still running is marked as so far. When the range reaches today, What changed is a line at the foot: this month's spending as it goes, against the usual pace, and which categories moved. With only one month there is no chart, so In and Out lead to the tables they total and Kept opens the month's card. Own money moved opens those payments. The year in review's best month, dearest month and top merchant open their cards. The dates chosen are kept in the address, so Back returns to them.

**Shops**, by year, has a year picker (the three latest years, earlier years in a list, or All) and one row per merchant: rank, category, visits, average, amount spent with its share of spending, and change on the year before where that year had spending, or "new". Amounts are gross: money in from a merchant, such as a refund, is not netted off and counts as money in on Cash flow. Payments to people are one row, "People, not shops", with a link to People; a payee hidden on People is listed as a merchant again. Shares are of all spending, payments to people included. Each merchant name opens its full history. A split payment counts here in full.

A quick failure loading finance profiles is retried automatically twice; if it still fails, or the database does not answer within 15 seconds, a persistent error offers “Try again”. A finance section that fails to display, or takes more than 15 seconds to load, offers “Reload page”, and its message says whether it could not load or ran into a problem. On a fresh open, and after a switch to another profile, each section says “Loading section…” until that profile’s data arrives, along with the lists read beside it: transfers and refunds, payslips with their bank matches and repayments, net worth history, hidden suggestions and student loan rates. A transfer never counts as spending, and no zero, “none yet” message, default rate or other profile’s figure shows before then. A list that takes more than 10 seconds stops holding the sections back: the notice names it as not loaded, and it fills in by itself when it arrives. The main data is still waited for; if that takes more than 60 seconds, the section offers “Reload page” too. A section whose file fails to download is tried once more automatically; if that try fails too, the error shows on that section only. If Finance itself fails, its error is a plain full-screen message: “Finance could not load.” after a failed download, or “Finance ran into a problem.” after a display error, with “Try again” and “Back to home”. Opening /finance again retries on its own. “Try again” first waits for any save still being sent, showing the loader, so Finance reopens with that save included. Both full-screen errors, Finance's and the page's, move focus to their heading when they appear.

When a data collection fails to load, saves are refused with a "Not saved" message instead of overwriting stored data. If a table fails to load after a profile switch, on the first load, or after a load that failed part-way, it shows empty rather than the previous profile's rows, and a notice at the top of Finance names what did not load (for example "Not loaded for Demo: bank accounts.") with a “Try again” button that reads everything again. The notice also names any of those lists that did not load, and Review says which transfer and refund lists did not. While the hidden suggestions list is missing, no suggested fix, refund match, budget change, insight or repayment match is offered, so one you dismissed does not come back, and Needs you says suggestions may be missing instead of “All caught up”. When the budget did not load, Finance says so rather than “No budget set”. A confirmed transfer, a dismissed pair or a matched refund shows as soon as it has saved, without waiting for the list to be read again. If nothing the profile owns loads, the notice says its finance data did not load and the figures stay hidden until it does. Budget categories and items, and goals and their contributions, count as one. Tax rates and other shared reference data are named only if they have never loaded since sign-in. A failed refresh of the same profile keeps its own last-loaded rows, and empty states for those tables say the data did not load rather than that there is none. A profile's reset to defaults clears settings and holidays for the current profile, plus the shared reference tables (recurring templates, credit bureaus, holiday defaults, and budget presets); accounts, transactions, budget, bills and goals are not affected. Reset asks for confirmation before proceeding.

Marking, categorising or editing a transaction or bank account saves only the rows you changed and only the columns you edited, scoped by profile. Deleting a transaction or account removes just that one by id, not a collection. If the database does not answer in time, the app says it could not confirm the delete and refreshes the list about 30 seconds later to show whether it went through. This ensures that rows added by a bank sync — which writes in parallel — are never removed by a save from a tab loaded before the sync ran. Goals, goal contributions, memberships, debts, credit scores, leave, budgets, recurring bills and investment holdings save only changed rows and columns. A budget category cannot be removed while it still contains items. Account saves wait for confirmation. Failed payslip imports stay available for retry. Replacing or removing a credit report or payslip checks for other references before releasing the old file. When another device loads an older page and edits it, your rows are not deleted or reverted. A bank sync keeps review marks and any category you set on an existing transaction.

High-confidence transfers between the owner's own accounts — credit card repayments, exact pairs where the bank or description names a transfer or the counterparty account, and single-leg movements to unambiguous investment/savings platforms (such as Trading 212, Kraken, Vanguard and Moneybox, including the "Trading TwoOneTwo" and "Payward" spellings), and, on the owner's own profile, single-leg payments to or from the owner by full name, by surname and initial when only a number or one of the owner's banks follows, or to one of the owner's accounts by its name ("To Boosted account") — are auto-linked at read time and excluded from spending and income automatically, with a collapsible audit list ("own money moving (auto)") and 1-click Undo. A third party paying the owner, a relative sharing the surname, and a different title ("Mrs D …") stay counted. Ambiguous pairs whose rows are not already excluded, cross-currency FX transfer candidates (within ±5% and two days), and remaining one-sided transfers appear in Review, and each can be confirmed, dismissed, or restored. Refund candidates (a merchant inflow within 60 days up to the original purchase amount) can be matched in one click to net out spending without mutating raw bank rows. A shop whose reference changes each time is matched by its name. A refund suggestion that was dismissed can be brought back from the "dismissed refunds" list under Refunds and fixes in Review. Settled bank-synced and statement-imported rows are trusted by default; Review and Needs you on Today track uncategorised exceptions rather than every settled row. Money a shop or bank gave back (a name saying refund or waived) is never taken for a transfer.

Bank-synced transfers are labelled "Transfers" rather than a spending category. Edits to a synced payment's name, amount, account or category stay through the next sync, and moving it to another account keeps its category. A payment you delete stays deleted.

A transaction added by hand is dated the day chosen in its date picker, read in the browser's local time, and "today" is the current local day.

Spending loads the complete transaction ledger, however large, and draws 50 at a time with "Show more"; search, filters and bulk selection cover every matching transaction. A payment's or category's card opens Spending on the month it shows. "Select all on page" is a label as well as a checkbox, so tapping its text toggles the page's selection. Transfer links, transfer dismissals, one-sided transfers, transfers between profiles, payslips and their bank matches, net-worth history, goal contributions, investment activity and debt balance records also load in full, however many there are.

Payments lay out to the width of their list rather than the window: a card for each day when narrow, and from 560px a table.

Category rules, local ML, Review and Merchant Dossiers:
- The Kind filter on Spending offers "No category". Review's No category list groups payments with no category by shop, using the first two words of the shop after bank wording such as "CARD PAYMENT TO" or "THE", and skipping order and terminal references ("AMAZON.CO.UK*AB1CD2" groups as "amazon"). Each shop shows its payment count, total, an example bank description, and, when a rule would change more rows, how many rows it changes in all. Money in is labelled and can be filed as Income or Cashback. A line states what share of uncategorised spending the listed shops hold. Filing saves a spend-only or income-only category rule. Transfers, whether linked by the owner or auto-linked, do not count as uncategorised.
- Known public brands show a budget group as their category: Food & Drink, Shopping, Transportation, Travel, Entertainment, Subscriptions, Home, Self Care or Other. Supermarket forecourts file as Transportation. A brand's bank, mobile, money, betting or venue arm (Tesco Bank, O2 Academy) stays uncategorised, as does a brand named by an everyday word when other words follow it (Apple Tree Cafe, Three Horseshoes). People, employers, banks and brokers are never filed from the brand list. Transactions still labelled with the old "Wants" or "Needs" buckets count as uncategorised and read "Uncategorised" wherever a category is listed. A budget group with one of those names is not offered as a category, and an unfiled row does not offer "Always file this shop as".
- A shown category is saved to the payment only once the owner accepts it or picks another. Category rules take precedence over the brand list, and a category the owner chose is never overridden.
- Every category picker (the payment panel, the File selected as menu, Add payment and the Rules dialog) lists each budget group, then its items, then Income, Cashback, Friends, Family Expense, Business Expense and Other. Money-in cashback payouts and rebates suggest Cashback first, and any money-in payment filed under Cashback counts in Cashback earned (and is excluded from monthly pay-in fee-waiver targets).
- Category rules keep their direction, account and amount limits after a reload. A rule saved from Review also matches bank text with reference numbers between its words (SUBWAY 44424-0 LEE).
- The payment panel offers "Always file this shop as …", with the count of past payments it would also change, and "Full shop history →" opens a lifetime Merchant Dossier (net spend, visit count, average basket, refunds, monthly spend chart, and full transaction history across all accounts).
- Review's "Your rules" section manages profile-scoped composable merchant category rules with pattern matching, optional direction (spending/income) and min/max £ bounds, target category, optional merchant rename, live match counts, and impact preview.
- An in-browser personal classifier learns locally from the profile's rows that carry a real category (zero external APIs). It guesses only from the merchant's own agreeing rows in the same direction, or from words that mean the same category across several different merchants ("parking", "bar", "petrol"). Towns that end the text of merchants of different kinds, payment wrappers such as PayPal, and order references are not evidence, and a brand's bank, cash machine or betting arm is never guessed. Two agreeing rows of the merchant's own, or a word four merchants share, fill uncategorised rows at read time without overriding manual edits or rules; thinner evidence is offered as a Transaction fix; with none, or evidence pointing two ways, it does not guess.
- Review's "Refunds and fixes" section surfaces refund matches (with full dates including year, excluding generic bank transfer descriptions) and bank-vs-history category disagreements with single-row or batch Not it, Match, Leave and Fix actions persisted per profile.
- A Rebalance card on Budgets appears when a category's spending has drifted from its budget for three months. It opens to show each new amount beside the old one, and changes them all in one press, or is put aside with Not now. It stays away, on Today too, while transfers fail to load.
- Deterministic insights, listed under Needs you on Today, surface duplicate same-day charges, recent subscription price hikes, upcoming annual renewals, and 12-month FX/bank fee leaks without requiring an AI key.
- Find or ask, in Finance's header, gives instant deterministic answers without a model for subscriptions, merchant spend, year-vs-year comparisons, ISA/Pension allowances (pension used is this tax year's employee and employer pension from your payslips, with a salary-sacrifice amount counted once and the 20% tax relief added under relief at source, each payslip worked out on the pension method in use when it was paid; when payslips show your pension but no employer share, the answer says how many, because the total may then read low), and net worth with zero AI key; its top-merchants answer ranks as the Merchants page does, leaves out payments to people, and uses the current year when none is named). A question can name a month, as in "Tesco in June" or "last month", and punctuation in a name does not stop it being found.
- The Net worth card on Net worth, under Accounts, shows what you own less what you owe, with its history over a month, a year or everything since 2020, the change over that time split into money saved and other changes, the student loan counted or left out, and what has been paid in towards the £20k ISA and £60k pension allowances this tax year. Paid in to an ISA leaves out interest, dividends, bonuses and money moved from another ISA, and counts payments towards an ISA with no bank feed. Where the count is wrong, the ISA figure can be typed in, here or in Plan's settings: it stands for everything paid in up to that day, later payments are added to it, and a new tax year starts from nought. One press goes back to counting.
- **Safe to spend** on Today is the lowest your current accounts reach before your next payday, after the bills the forecast places before then, less what your credit cards owe. It shows "—" until bills and transactions have loaded, or when no forecast can be made. A background refresh keeps its figure. A line beneath shows the sum (current accounts − bills before payday − cards). A card repayment set up as a bill is counted once: the part of a card's balance that a bill marked as paying it already covers, before payday, is not subtracted again, and the Owed on cards step notes "£x more is in the bills". A "Not counted" line lists overdue bills, bills with no date or amount, and bills paid from other accounts. Closed accounts are left out. The Find answer for safe to spend uses the same figure.
- Each night the database stores every profile's net worth: positive balances and investments with a known price, less overdrawn accounts and debts. With the student loan counted, the Net worth card shows these stored months where they exist and works out the rest.
- **Net worth milestones** are marked on that chart: reaching each new £10,000 level, going above zero, and the largest monthly rise. They follow the student loan switch.

### Plan

Plan is one page. An old link to Goals, Forecast, What if or Retirement opens it at that part. On a wide screen it stands in two columns.

**Put away each month** moves what all goals get together, shared as they are now, and shows what stays spare after needs and wants. Moving it changes every date on the page as a trial. Nothing is kept until Save, and Undo puts it back. Each goal's monthly amount is set here and is the one Budgets counts. On this page a line says how far the goals are above or below what the budgets leave.

**What if I spend** tries one sum in a month you pick. It says whether it fits, the first month it would, and what it does to the balance, the emergency fund, the goals and later life. Nothing is saved.

**Next 60 days** is the projected balance of the current accounts. It starts from today's balances, takes off each active bill not yet paid or seen in the bank and what is put away, and adds modelled take-home on each payday. It shows the lowest point, the first day below zero and what is left at the end, then each payment with the balance after it. Day-to-day spending is not included. Bills not confirmed, bills with no date, and bills paid from another account are listed, not counted. Pay that has already arrived is not counted twice. It says when pay is not set, or when transfers failed to load.

**Goals** are in the order they will be reached, each with its month, how far it is, what it gets a month and how late it would be. A finished goal's money is assumed to move on to the others, and the page says so. A row opens to change its amount, offers the amount that would make its date or a date it can make, and holds its start, its account, every payment in, a chart of them, Add money, Edit and Archive. One goal can be the emergency fund: it says how many months of needs it covers, out of how many its target would, and what a month has cost, taken from the last three finished months and named. A month with no payments is left out, and so is the one the records begin in unless they begin in its first week. Its form fills the target from 3, 6, 9, 12 or any number of months; a saved target never moves by itself. Today and the goal's own card give the same dates.

**Later in life** shows, as estimates in today's money, when pensions unlock, what there is when you stop work, and the State Pension. Settings holds birth year, the age to stop, growth, National Insurance years, and the pension allowances. In pensions in its settings opens the pension, or lists each when there are several.

A new profile's budget starts empty, and a budget holds only what its profile saved. Ready-made categories are offered when a category is added and never added by themselves: Home covers Rent, Council Tax, Energy, Water, Internet, Phone; Transport covers Car Insurance, Fuel, Public Transport; Entertainment includes 10 streaming services (Netflix, Prime Video, Disney+, Apple TV+, Sky, NOW, Paramount+, Discovery+, YouTube Premium, Crunchyroll). Payslip employer logos are matched from experience and education rows by whole-word slug (with support for configured experience `aliases`, camelCase/unspaced compound names, and multi-word initialisms of 3 or more letters), longest match wins.

### Net worth

- **Accounts** — one row for each bank, with its logo, what is in it and what
  is owed; the two are never taken from each other. Pressing a bank shows its
  accounts under it, and a bank with one account opens that account. Accounts
  that share a name are told apart by the last four digits. Credit cards show
  how much of the limit is used. Each account carries a sign for how it is
  kept: arrows where it updates itself (Linked, From payments) or used to (Not
  updating), an upload mark where payments come from statement files (From a
  file, with the newest payment in one), and a pencil where you type it (By
  hand, with the day its balance was typed). A bank with several accounts
  shows each sign once. When it is your turn an amber dot says File to add or
  Balance to update, and a bank counts them: a file about a month after the
  newest payment in the last one (for savings, the newest in any file from
  that bank), a balance a month after it was typed. A file with nothing new in
  it does not move the day on. Adding a file does not change the balance.
  Until then the row gives the day the next file is expected. An empty account
  its bank's newer files have left behind is not asked for, nor is the balance
  of a card or of an account holding shares. The account's card says which
  payments are missing. A payment dated ahead does not count, and no day is
  shown when the payments did not load.
  - A savings account the bank does not share follows your payments. Type its
    balance once; after that, every payment named "To … account" or "From …
    account" on your linked account at the same bank changes it, and each day's
    interest is added as an estimate from the rate you typed. The account's name
    must start with the name the bank uses. Payments up to the day you typed the
    balance are taken as already in it. Type the balance again at any time to
    start from there. Money noted against a goal does not change such an
    account, because the payment itself does.
  Closed accounts fold away in one row. Owed opens Your credit, Net cash opens the 60-day forecast, and the oldest account and the fullest card open their cards. A bank
  whose sharing has stopped or is about to says so, with Reconnect or Renew.
  Cash, what is owed and what that leaves are at the top of the list. Below them, one line each: Pensions, which opens the retirement page; Cashback, which opens its yearly totals, monthly chart and a breakdown by bank, each bank one figure however many of its accounts it was paid into; and Memberships, Your credit and Credit reports, which open in place.
  - An account opens a card with its balance, sort code (`XX-XX-XX`), last four
    digits (`••1234`), age (from an optional opened date or the first payment),
    interest, limit or "Not known", scheduled bills, what was spent each month
    (or paid in, for savings), its latest payments, a total for each year, and
    a link to all its payments. Edit, Close account and Delete are there.
  - Adding or editing an account asks for the bank, the kind, the balance and
    the interest or the limit. A card asks what is owed. Sort code, last four
    digits, yearly fee, dates and what it is used for are under More. A linked
    bank account does not ask for what the bank keeps up to date.
  - Current and savings accounts take an optional interest rate (AER) from 0 to
    100. On bank-synced accounts the bank fills in the name, emoji and colour
    once; changes you make to them, and any annual fee or opened date you
    enter, are kept through later syncs.
  - A Santander credit-card credit with no merchant name, or only a country
    code as its name, counts as cashback when it is £50 or less.
- **Memberships** — what they cost in a year, then a row for each with its
  logo, tier or points, renewal date, fee and share of all fees. A row opens
  in place to show what it is used for, the cost a month, its payments where
  the shop is known, and Edit and Delete. A free one says "Runs out" where a paid one says "Renews".
- **Your credit** — every card's limit added up: what is used, in pounds and per
  cent, what is left, and a row for each card. A card with no limit asks for one
  on its row and is not counted until it has one. Good signs and warnings are
  worked out by fixed rules: use above or below 30%, a card nearly full, an
  overdrawn account, the average age of accounts, accounts opened in the last
  year, and a score that moved. With bureau scores saved it gives one word, from
  Weak to Very strong, marked as the site's own estimate. It says what it cannot
  see: missed payments, searches and the electoral roll.
- **Credit reports** — Experian, TransUnion and Equifax side by side, each
  against its own maximum, with the app its score is read in, the band in
  words and the change since last time. A row opens to a chart of its scores
  over its bands and every past score. "Log December" (the current month) saves
  all three in one form, each with an optional report file, a PDF or a picture.
- **Debts** — mortgages, car finance (PCP), cards and personal loans. Opens on
  total owed, monthly total and a debt-free year. One row per debt with balance,
  clear year and share repaid. Projections step forward from verified anchors
  rather than a floating balance; rate periods and PCP balloon payments are
  modelled. Drift against a real statement resolves to an implied annual
  interest rate through a numerical solver. Adding one asks what it is, who it is
  owed to, how much, the interest and the monthly payment; the balloon is asked
  for car finance on PCP, and dates, extra borrowing and notes are under More.
  Balances accept £ and commas, and say when what is typed is not a number. Clears and Debt-free by count from this month. Editing Owed now on a debt with verified balances records today's reading. Saving says a debt is updated only once it has saved.
  Inline balance recording with a form
  showing the expected balance on that date and the gap against the actual
  statement
  - **Pay extra each month?** sits under the list of debts. Type an extra amount a month and it sets two plans side by side, highest rate first and smallest balance first (one plan when only one debt is owed, or when the two agree). Each plan gives the month its last debt clears and, against the same debts in the same order with nothing extra, the months sooner and the interest saved. Opened, it gives the order the debts clear in. A PCP is shown down to its final payment. That payment is not in the plan, but interest on it is still charged until its deal ends. A debt today's payments never clear is named, and a debt with figures missing is listed as left out. Nothing typed is saved. Student loans are not in the list.
  - **On a debt's own card**, the payment is checked against the interest: what stops it growing each month, what you pay, and either how much of each payment comes off the debt or how far short it falls, with the pay rise before tax that would cover the shortfall.
- **Student Loan** — opens on how the loan ends, cleared or written off, when,
  and what you pay until then. Beside it are what you owe, what comes off pay
  each month, in whole pounds rounded down as payroll takes them, and the interest rate; its three facts each open the row that explains them. Six columns show what you owe over the
  years, in today's money or not; pressing one shows the sum behind it. Below,
  rows open in place: how the balance built up, paid and interest by month or
  tax year, month by month to the end, SLC's balances, borrowing and refunds,
  and rates and assumptions. With more than one loan there is a picker. A
  warning appears when the saved rate is not the one the rules give, when no
  published rate covers today, or when payslips do not match the pension
  setting. On a wide screen the picture stays beside the rows. The simulator is
  its own page, for any loan, course and pay; it saves nothing. When no course end date is saved, the page says the date it assumes and offers to add it. While the loan is being repaid, and no other loan shares its deduction, a card gives the salary at which a year's repayments match a year's interest, your salary and how far you are from it. It says so when the loan is likely to be written off first.

  SLC charges Plan 2 interest at RPI during the tax year; the
  income-linked part accrues monthly and lands in a later month (typically 6
  after the tax year ends, editable as "Income-linked interest lands"). The
  headline builds the end-of-month figure from SLC's balance on its date, one
  item at a time: borrowing, refunds, interest charged (with its rate when one
  rate applied to every month), income-linked interest that has landed, payslip
  deductions up to the latest payslip, and an estimate from pay for months with
  no payslip. Income by tax year is derived from payslips and sets each year's
  Plan 2 rate.
  The simulator and inferred course end ignore draws with invalid calendar dates
  or non-finite amounts, while retaining valid negative and zero draws.
  Refunds and payments made outside
  payroll are recorded inline. Published rates editor stores dated rows for
  each rate change (from, RPI, cap, Plan 2 threshold, Plan 2 full-rate income,
  Bank Rate), and a notice appears when no row covers today — the yearly update
  step. Rate rows are matched at month end so threshold changes apply from their
  effective date. Interest is derived from published SLC rates, and the rate and
  write-off date each show how they were determined. Repayment thresholds and rates are the ones published for each tax year from 2020/21 to 2027/28. Plan 2 thresholds are held until April 2030, then rise with RPI each April. For a period no published rate covers, RPI is taken as 2.5% a year, the same as other prices, and can be changed. A dated Plan 2 threshold row saved for the profile still applies from its effective date. The course end date is
  inferred and carries the write-off boundary. Assumptions panel: inflation, RPI,
  income-linked landing lag, and the Plan 2 full-rate income (£ a year)

  With more than one student loan, each payslip's single deduction is divided between them: the plan with the lowest threshold takes up to the next plan's threshold, the next plan takes the rest, a postgraduate loan has its own 6%, and two loans on one plan share by balance.
  Repayments are worked out from current pay, from the current tax year onward, so a low-paid month earlier in the year does not lower the deductions after it. The year's income still sets that year's Plan 2 interest rate. Loan pay is gross less salary sacrifice when your pay settings say salary sacrifice, both in the projection and for payslip income; a payslip paid before a recorded change of pension method uses the old one. A note appears when the latest payslip's deduction shows a different pay basis from the pension type in Setup.

  Paid and interest shows, by month and by tax year, what was repaid, the interest added (including income-linked interest still to come), the net change in what is owed, and the balance. Estimated months and years carry an est. tag, and a lead sentence says what this month did.

  Checking SLC's figures compares recorded SLC balances with the model. For each pair of balances it works out the rate SLC charged and sets it against the model's rate. When SLC's rate is higher, it says whether a payslip deduction HMRC has not yet passed on, or income-linked interest the model expected to land by then, explains the gap. When borrowing is recorded, it rebuilds the balance from that borrowing and compares it with SLC's figure.

  Recording a balance shows the balance the model expects on that date, replayed from the previous reading, the gap against it, and the rate that gap implies.

- **Investments** — profile-scoped holdings, optionally linked to a broker or
  exchange account. Total portfolio, Paid in, Gain or loss and Return lead the
  page; the last three show a dash until there is a holding. An investment account's balance is deliberately described
  as uninvested cash so positions and cash cannot be counted twice. The
  importer never invents a price: a missing or non-GBP cost stays explicitly
  unknown and is excluded from returns until reviewed. Adding a holding asks its
  name, kind, shares, what was paid and the price now; a price left blank is kept
  as not known. The account and ticker are under More.
  **Update from Trading 212** reads the shares, prices and cash in that account,
  in pounds, and lists what would change, what is new and what is no longer held
  there before anything is saved. It shows on your own profile when it has a
  Trading 212 account

### Income

- **Money Hub** — a public comparison at `/thoughts/money-hub`, pinned on Thoughts, covering 41 cities
  in 22 countries, grouped by country. A collapsible coverage list shows every
  tax jurisdiction with its cities, currency, tax period and whether pay is
  calculated. Choose a baseline and a destination city (initially London and
  Berlin). Salary can be the same gross salary (starting at £50,000) converted
  into local currency, the same number in local currency, or a separate offer in
  local currency for each city. Each city has eight monthly budget categories
  (housing, utilities and connectivity, groceries and household goods,
  transport, healthcare, leisure, local taxes and household charges, and other
  commitments); blank costs stay unknown and an explicit zero means no cost.
  Complete budgets show monthly surplus or deficit, the difference against the
  baseline, housing share of take-home (blank when salary is zero or missing)
  and the largest monthly cost category (blank when all costs are zero). Each
  jurisdiction names its local charges (Council Tax in Great Britain, Domestic
  rates in Northern Ireland, and Local taxes & household charges elsewhere),
  shows its healthcare note, and links its official tax-authority pages.

  Six jurisdictions calculate take-home locally: England, Scotland, Wales,
  Northern Ireland, Germany and the Netherlands. The UK uses the engine for the current tax year:
  Scottish bands apply to Scottish cities, and Wales and Northern Ireland use
  the England bands. Its settings are employee pension percentage (0%–100%),
  pension method (salary sacrifice, net pay or relief at source), pension
  earnings basis (full salary or qualifying earnings £6,240–£50,270),
  undergraduate student loan plan (None, Plan 1, Plan 2, Plan 4 or Plan 5),
  postgraduate loan toggle, and base personal allowance before the £100,000
  taper (including £0 for BR/0T codes). Germany shows a 2026 annual income-tax
  assessment estimate under §32a EStG, with the solidarity surcharge and
  employee pension, unemployment, health and care insurance up to the 2026
  ceilings, for a single adult without children; age (23 or over adds the
  childless care surcharge) and the health fund's additional rate are options.
  Children, church tax, private health insurance and payslip withholding
  (Lohnsteuer) are not modelled, and at or below €2,000 a month the calculator
  declines and asks for net pay. The German figure is an annual assessment
  estimate, not monthly withholding. The Netherlands uses 2026 Belastingdienst
  tables for income brackets and the general and labour tax credits, with the 8%
  holiday allowance included in gross; the 30% ruling and occupational pension
  are not modelled. Each calculated card lists that jurisdiction's own monthly
  deductions and offers a `Use my own net figure instead` switch. Every other
  city takes a monthly net figure you enter for the shown gross; changing the
  gross clears it, and its deductions are not estimated.

  Exchange rates are one dated snapshot of rates you enter, each quoted per one
  unit of an anchor currency (GBP by default). Any of 15 currencies can be
  compared: GBP, EUR, CHF, SEK, DKK, NOK, PLN, USD, CAD, AUD, NZD, SGD, HKD, JPY
  and AED. The page asks only for the currencies the comparison touches. A
  missing rate or date leaves conversions unknown and shows an alert. No rates
  are live or built in. In `Same salary, converted` the rates set each city's
  gross, and so the tax worked out on it; they also convert surpluses and the
  target for the gross needed. Living costs come from each city's own budget,
  not from the rates. The currency that results are shown in changes
  presentation only.

  `Gross needed to match <baseline>'s surplus` solves in any destination with
  calculated pay (UK, Germany or the Netherlands): the gross salary between 0
  and 10,000,000 a year in the destination's currency that funds the destination's monthly basket and matches
  the baseline's surplus, with the baseline surplus converted at the rate
  snapshot. It reports when the answer falls in a band the calculator does not
  model, when it is outside the bound, when no gross reproduces the surplus
  within 0.005 a month, or when the destination needs calculated pay. It also
  states when a gross of 0 already leaves a smaller deficit than the baseline.

  Each city card with a complete budget shows a collapsible housing sensitivity
  breakdown: break-even monthly housing cost (take-home minus non-housing
  costs), the destination housing cost that matches the baseline's monthly
  surplus at the current exchange-rate snapshot, and ±10% / ±20% housing cost
  cases holding non-housing costs constant, each with its resulting monthly
  surplus or deficit and housing share of take-home. Each city card also
  provides a collapsible upfront relocation cash & deposit calculator that
  separates refundable deposits tied up (tenancy deposit and other utility or
  key deposits) from one-off consumed moving expenses (visa and legal fees,
  travel and shipping, agency and admin fees, and initial setup and furnishing),
  showing total upfront cash required and how many months of positive monthly
  surplus — and on non-baseline cards, how many months of positive monthly
  surplus gain over the baseline — are needed to earn back the consumed moving
  expenses.

  Benefits, services and protections are assessed for all six calculated
  jurisdictions — England, Scotland, Wales, Northern Ireland, Germany and the
  Netherlands — across Employer package, Public benefits & services, and
  Employment protections. Each item applies only where its source covers it. UK
  cities share workplace auto-enrolment pensions, UK State Pension qualifying
  years, Universal Credit and working-age cash benefits, and statutory 5.6-week
  annual leave (noting 8 bank holidays in England and Wales, 9 in Scotland and
  10 in Northern Ireland); statutory sick and parental leave covers Great
  Britain, with Northern Ireland not assessed. Healthcare is NHS England for
  English cities and NHS Scotland (with free prescriptions) for Scottish ones;
  Wales and Northern Ireland have no healthcare item yet. Local charges are
  Council Tax in England (bands A to H, 1991 values) and Wales (A to I, 2003
  values), Scottish Council Tax with water and sewerage billed alongside it, and
  Northern Ireland domestic rates assessed on 2005 capital values. Germany covers occupational pension (*Betriebliche Altersversorgung /
  Entgeltumwandlung* with the 15% mandatory employer social-saving top-up),
  statutory health and care insurance (*GKV & Pflegeversicherung*, included in
  calculated deductions, with 2% and 1% annual co-payment caps), statutory
  pension and unemployment insurance (*DRV & Arbeitslosenversicherung*, included
  in calculated deductions), and statutory annual leave (*Bundesurlaubsgesetz*,
  20 days for a 5-day week plus state-varying public holidays) and 6-week 100%
  employer sick pay (*Entgeltfortzahlungsgesetz*). The Netherlands covers the
  statutory 8% holiday allowance (*vakantiegeld*, included in annual gross),
  second-pillar occupational pension (*CAO*, not assessed and not deducted, so
  take-home is overstated for a scheme member), mandatory private basic health
  insurance (*Zorgverzekeringswet / basisverzekering*, paid from net income and
  entered in the Healthcare budget category, plus the €385 annual *eigen
  risico*), AOW state pension and national insurance (*volksverzekeringen*,
  included in calculated first-bracket deductions), and statutory leave (4×
  weekly hours, 20 days for a 5-day week) and 104-week employer sick pay
  (*loondoorbetaling bij ziekte*, at least 70% of wages). Each item shows its
  eligibility state (`Included in estimate`, `Potentially eligible`, `Not
  eligible under these assumptions` or `Not assessed`), statutory baseline,
  employer comparison note, separate charges and limits, regional variation
  note, and official source link. Local charges and Dutch basic health insurance
  premiums are included only as you enter them in each city's budget; non-cash
  entitlements and unassessed benefits are not added to take-home or surplus.
  The remaining 25 user-supplied jurisdictions state that they are not yet
  assessed.

  Costs and exchange rates have no built-in market estimates. The page reads no finance, account or database records, and its inputs are not saved: leaving the page clears them.

- **Income** — Finance → Income opens this page at `/finance/income`. It has five sub tabs: Overview, Payslips, Calculator, Leave and People. Pay breakdown opens from Overview at `/finance/income/breakdown`. Its figures are masked while figures are hidden. A payment that is your pay is filed as Income by itself, unless you gave it a category; undo its payslip match and it goes back to what it was.
  - **Overview**: year tiles, each filled with its own colour (payday gold, take-home green, tax claret, pension blue), and monthly take-home bars in teal with the chosen month in ink: the tax year's twelve months, every month named, with months still to come paler. It is the same chart as the month chart on Spending. A past month with no payslip shows as a gap, and extra pay appears only where a payslip line names it as bonus, overtime, commission or back pay. Also shows where pay goes, pay per period in green boxes, recent payslips (with each employer's logo), and your setup: one line with the salary, tax code and days of leave left, which opens to its rows. It opens by itself while something in it is missing. `Where your pay goes` prints each share of pay as a true percentage, so a tax refund can show take-home above 100% and income tax below 0%, while the bar stops at empty and full. On a phone, payslip amounts in the panel stay on one line, and the yearly figure under `Your pay, per period` does not wrap. Its tiles open payslips, tax by year, retirement and the next payday's day. Each part of where your pay goes opens its page, and each line of Your setup opens the setup, the student loan or Leave.
  - **Payslips**: headline tiles filled in colour over a dense table grouped by tax year, calendar year or employer, with each employer's logo beside its name (a logo that fails to load is tried once more, then the employer's initials show instead). A payroll company linked to one job shows its own saved logo when there is one, otherwise that job's logo. Headline tiles cover the newest tax year or calendar year (or all time when grouped by employer); for the current in-progress tax year or calendar year, each tile's subtitle also shows an estimated full-year figure adding remaining unpaid months from Your setup. Choosing a payslip opens a panel from gross pay to take-home, with Open PDF and Delete. **Type one in** opens a card to add or edit a payslip, with a duplicate warning and an Edit that one action. While Finance hides its figures, the card has its own **Show figures** button, so the figures can be checked without closing it; each opening starts hidden again. A PDF attached there is read in the browser; a PNG or JPEG is kept, not read, so the figures are typed in. A new payslip takes the date, employer and figures from the PDF, and a second PDF resets untyped fields it does not find. On an edit only blank fields are filled; where a saved or typed value differs from the PDF, a note names the fields and **Use the PDF's values** applies them. When the newest payslip's PDF lists benefits taxed through pay that are not in the package, a note offers **Add to package**. **+ Add payslip** imports PDFs or a folder, with a list to check first. A payslip from a payroll or agency company keeps that company as its employer; a longer legal name is shortened to the matching job's name. One that is already saved, even under another employer, is marked with that employer's name and replaced rather than added twice; its note is kept, and so is any figure the file does not show, unless the file's own figures add up without it. When the pay date comes from the filename and another payslip is already in that month, the list says so and leaves the file unticked. A file that would overwrite a payslip it may not be is refused, with a note to type it in. **Match all** matches each payslip that has exactly one deposit of its take-home on its pay date. The payslip panel shows the matched deposit with Unmatch, or candidate deposits to confirm with That's it. **Re-read PDFs** opens the rescan dialog, which has the same **Show figures** button while Finance hides its figures. A student loan card shows the total repaid to date with the payslip count and the month it starts, a table of repayments by employer (payslips, average each, total), and this tax year's amount taken against what the pay owes, with a verdict of whether they match or differ and an estimated full-year figure while months remain.
  - **Calculator**: Standard or Yours, for any salary. Shows a one-line sentence of what each extra £1 keeps, where the pound goes, the effect of a £1,000 raise, and a try-a-change control. The card "What happens as you earn more" is a graph of pay from nothing to £200,000 a year, or further when yours is higher: what you take home at the bottom, and pension, student loan, National Insurance and income tax above it. Your own pay is a marked line. Dragging along it, or the arrow keys, reads any other pay: take-home a year and a month, each part, how much of the next £1 is kept, and what changes there, such as your tax-free allowance starting to shrink. With child benefit, the graph is pay and child benefit together.
    A **Watch** box lists what to look out for at the salary you typed: how far you are from the point where your tax-free allowance starts to shrink, or how much you lose and how much more pension would restore it; how far you are from the child benefit charge, or how much it takes back and how much more pension would clear it; and a childcare or marriage allowance cliff within £10,000. Under relief at source it shows what you pay and what goes in once tax relief is added.
    Inputs: employed or self-employed; England, Wales & NI or Scotland; the pension method (relief at source, net pay or salary sacrifice) and its percentage; a student loan (No loan, or Plan 1, Plan 2, Plan 4 or Plan 5, with a **Postgraduate loan too** toggle that combines with any undergraduate plan); children on child benefit; childcare support a year; and whether a marriage allowance applies. A **Try a change** list offers preset what-ifs such as Pension at 10%. Setting a figure by hand replaces the change tried. It does not model savings, dividends, rent or gains, the pension annual allowance, employer National Insurance, Universal Credit or other benefits, or a partner's income, and it does not check childcare eligibility.
  - **Leave**: one open month of days to press or drag across, beside the list of what is coming, with the whole year beside it on a wide screen or behind a Year button on a phone. Arrow keys move between days. Its four tiles are filled in colour: left gold, booked teal, planned green, allowance blue. Leave tiles and plan rows follow. Suggested breaks book through the existing bridge builder. The plan headline says how many more leave days the plan uses, whether it also uses the birthday day, the days off it adds to what is already booked and the leave days left or carried over. The With this plan bar adds the plan on screen, with its preferences, to what is booked. A suggested break that joins booked leave, or another suggestion, shows only the extra days off it adds ("1 day of leave, 3 more off"), so the rows add up to the headline; one that builds on another suggestion says which. Days borrowed from next leave year count as leave. A booked break that crosses into the next leave year shows in both years, each with its own share of the leave ("3 days of leave, 5 from next year", then "5 days of leave, 3 from last year"); its days off count once, in the year it begins. The setup card's leave field is entered without bank holidays, shows "+ 8 bank holidays" beside it, and notes the legal minimum of 20 only when the figure is below it.
  - **Plan preferences**: the **Preferences** button in the plan header opens a card for the leave year on screen. Focus is Balanced, Long Christmas, Long Easter or Summer focus, each with a one-line description. Break style is Max days, Longer trips or Frequent breaks. Shortest break is any, 4+, 7+ or 9+ days off, and longest break is no cap, up to 5, 9 or 12 days; choosing a shortest above the longest clears the longest to no cap, and a longest below the shortest clears the shortest to any. Tap a month to prefer it, again to avoid it, and again to clear it. Keep back sets 0 to 30 leave days the plan leaves unbooked. Build onto booked leave is on by default; off leaves booked leave exactly as it is. Changes apply to the plan as they are made and are kept in this browser per leave year. Any set preference shows as a summary line under the plan headline, for example "Longer trips · avoids Dec". Reset returns every setting to its default. Plans cover the current and future leave years only. Suggested days in the months either side of the year follow that year's own saved preferences, carry-over and bank holidays.
  - **People**: "Who paid you, and what for". Lists the people who send you money, by name as the bank records it, with money in, money out, and median days to pay back, and a total still waiting. Shops and trades are left out by the words in their name, and a brand that is also a surname (Costa, Chase, Bolt) reads as a person when only initials follow it. It suggests which spend a repayment was for, from a split bill (two to six ways), several people sending about the same amount within three days, or an amount that is a share of a recent spend, within the last 60 days. Each suggestion is a notice at the top to confirm with a tick or dismiss with a cross; a confirmed split shows what is still owed on it, with a Settled action. Picking a person opens a panel with their confirmed links (which can be unlinked), their unmatched payments (each can be linked to a candidate spend), and a Hide action. A "hidden people" list under the table shows everyone hidden, each with an Unhide button, including those with nothing to show from the last year.
  - **Pay breakdown** (`/finance/income/breakdown`): salary to take-home by year, month, week, day and hour; a band table of how many pence of each £1 you keep in each slice of salary; and a table of your pay, days off and pension against this tax year's UK legal minimums. On a phone the legal minimum sits under each label instead of in its own column, and a figure too long for the card scrolls inside it.
  - **Tax years** (`/finance/income/tax-years`): what tax, National Insurance and the student loan took in each tax year, from the payslips or for today's salary under each year's rules, and the rates of every year from 2020/21 to 2027/28 with what changed in bold. The new year's rates start by themselves on 6 April.
  - **Setup**: Edit setup opens a card asking for salary, tax code, pension and student loan, with a live take-home line. The rest is folded into rows that show their answer: how the pension is taken (and, if that changed, the date and the method before it), region and tax-free pay, payday and hours a day, and leave (days, leave year, carry-over, buying leave before or after tax, and birthday day off). A row says "Needs fixing" when something inside it is wrong. The tax code sets tax-free pay; a code that cannot be read leaves it as it was, and the card says so. The tax year always follows the calendar. A "Tax rates" view, read-only, lists the income tax bands for the region, National Insurance and each student loan plan, with the user's plan marked.
- **Package items** — on Pay breakdown, the package list always shows, with **+ Add**. Each item opens a card to edit its name, its amount as £ a year or % of salary, and how it is taxed. Remove asks first. A Cash item is paid through payroll, so income tax, National Insurance and student loan come off it, and it stays out of salary take-home. A Benefit in kind is not paid; the tax on its value is taken from take-home as a `Benefit-in-kind tax` row, for N tax codes too. The breakdown shows pay per year, month, week, day and hour, and a **Take-home by income slice** card splits each slice of gross pay between income tax, National Insurance, student loan and pension.
- **Payslips** — stored with optional line items and viewable natively, with summary
  figures extracted from PDF in the browser. A PDF attached in the add or edit form is read in the browser when it is
  chosen, before saving; a PNG or JPEG is kept, not read. A new payslip takes the
  date, employer and figures from the PDF; an edit fills only blank fields and
  offers the rest. Employer logos are matched from experience rows. Payslips can be deleted from the
  detail or edit dialog. Totals group by tax year (the default), calendar year or employer, each group with
  its own sums. The four headline figures cover the newest tax year, the newest
  calendar year, or all time when grouped by employer, and are labelled with that
  scope. A student loan line, always for the newest tax year, sets the year's
  deductions against what each payslip's own pay owes: the plan's rate on the pay
  above a month's threshold, after salary sacrifice, rounded down to whole pounds. A postgraduate loan line on a payslip is added to its plan loan line, not in place of it.
  The full history shows in the page, without a scroll box of its own. The list
  gives take-home prominence in the headline cards. Each group has a heading
  with its earned and take-home totals, followed by full-width payslip rows
  showing the date, employer, gross and take-home without clipping the gross.
  In tax-year and calendar-year groups, a matched employer logo appears beside
  the employer name; employer groups show it in their heading. Rows label bank
  matches and archived PDFs beside the figures. Refunds (negative tax, National Insurance, student loan or other deductions) show with a + sign. If payslips fail to load, the page says "Payslips did not load" with **Try again** and hides the add buttons.
- **Jobs** — with the Payslips page grouped by employer, each employer's row opens a job window. It shows the dates the job ran (part-month pay gives the day a job started or ended), and the About-page roles at that employer as a progression, with the salary runs under each. Where pay rose or fell 3% or more in a month that no About-page role starts, it asks whether that was a promotion and links to Experience & CV. The window then shows monthly base, your and the employer's pension, earned and take-home, recurring and one-off payroll items with pay above base, and a package breakdown. For the current job the package adds the benefits list, and on salary sacrifice its employer pension leaves out the sacrificed amount the payslip prints inside it. Months with no payslips show between employers, labelled with any degree on the About page that overlaps them, and About-page roles with no payslips are listed as such.
- **Holiday tracker** — Books full and half days of annual leave, sick leave, and a paid Birthday Day Off (+1 day that does not deduct from standard annual leave). When booking a single day, a Length toggle offers Full day, Morning, or Afternoon. Morning and Afternoon are disabled for weekends and bank holidays. On the calendar half a day is a lighter pill than a whole one. Entry lists and tooltips show "morning" or "afternoon". Month badges and allowance left reflect half-day deductions.

  Booking opens a card. Its calendar takes the first click as the first day and the second as the last; a click before the first day starts again. The First day and Last day fields sit under it, and a last day before the first is refused with a message. Bank holidays are marked and underlined, weekends are muted, and screen readers hear ", bank holiday" or ", weekend". A range that crosses New Year skips the bank holidays of every year it touches, so 21 Dec 2026 – 1 Jan 2027 counts 7 working days. A line under Days counted explains the count, for example "7 working days, skipping 2 weekend days and 3 bank holidays (25 Dec, 28 Dec, 1 Jan)". When the count differs from what the dates give, that line says "Saved as 8; these dates count 7." or "These dates count 7." and offers a Use 7 button. Changing a date recounts the Days counted field, so a typed count stays only while the dates do.

  Multi-day holiday bookings offer a one-click toggle to cover one eligible working day of the trip with the Birthday Day Off, saving one day of annual leave. A Birthday Day Off booked on a day inside an existing holiday is attached to it, taking that day (or half day) off the holiday's count; a holiday booked over an existing Birthday Day Off keeps the birthday and charges one less day; moving the birthday out of a holiday gives the day back. Attaching or detaching birthday leave preserves a custom holiday count, adjusting it by the birthday’s full or half day, and an invalid or insufficient count is refused. Deleting an attached birthday restores that amount to the first regular holiday covering its date. A holiday of a single working day cannot share its day with the birthday and is refused with a message. Sickness and birthday leave cannot cover the same half day, preventing double-counted leave.

  The calendar looks as the one on Today does: a break is one bar, bold numbers are the days that use leave, and a wallet marks a payday. A day picked there links to that day's card, and Book it off on a day's card opens Leave with the day picked.

  The Leave page has **Book leave** and **Record sick day** buttons. Pressing a day picks it for Book and Options, and Book is not offered for days already booked. The same working day cannot be booked twice, except as two different halves. Every booked entry has an **Edit** button that opens the booking card filled in, and Save replaces the entry. Changing only the name keeps its day count. A leave entry that holds a birthday day off cannot be moved off that day; move or remove the birthday first. Half-day sick and half-day birthday entries have no Edit; remove them and book them again.

  Configurable birthday leave usage rules: on the day (or nearest working day if it falls on a weekend or bank holiday), within ±1 week, within the birthday calendar month, within ±30 days, or floating anytime in the year, using day and month only (in UK `DD / MM` order, never storing a full date of birth) and highlighting the birthday and eligible booking window on the calendar.

  A year switcher allows viewing and planning any current or future leave year with UK bank holidays (including deterministic future-year calculation and weekend substitute bank holidays) and UK (`en-GB`, day-first, Monday–Sunday) date formatting throughout. The tracker opens on the leave year that today falls in, whose start is set under Leave year in Setup. The Previous year and Next year chevrons change only the year on screen. The tax year saved in Settings, which also sets the weekend and bank holiday counts behind the pay rates, changes only in Settings. Bank holidays for the year on screen follow the profile's region: UK bank holidays are stored in Supabase and refreshed quarterly from gov.uk, so the saved year reads from that table (falling back to deterministic calculation), and any other year is calculated for that region. Future years carry a note that these dates follow the usual rules and may change for one-off holidays or new rules.

  The leave planner's headline gives the best plan for the year, with its leave, the days off it buys, and what is left after, and a **Book all** button that books every recommended break. Each recommended break is a card with its dates, the leave it needs, the days off it gives, its efficiency, the dates to book and its return-to-work date, and a strip of its days: to book, booked or planned, bank holiday, or weekend. Breaks whose days overlap a recommended break are shown under it as "Or" rows, each with its own Book button. A break that needs more leave than is left cannot be booked, and says how many days it needs. Once the year's allowance is used, the planner says it is fully booked. Sick days are not counted against the plan.

- **Leave insights** — a section under the holiday tracker, shown once a year has leave booked. It covers each year with bookings, plus this year and next, and for each: allowance used and sick days, then leave booked into days off with efficiency (days off per leave day). A bar compares the booked figure with the booked leave plus the plan on screen, and with last year, and a line gives the best plan for last year's number of days. Each year lists its breaks with their efficiency, and names the best-value break. Warnings flag bookings that count twice against the allowance, and entries whose end date falls before their start. **Booked entries** lists the bookings in the leave year on screen under the breaks, each with its dates, days, an Edit button where the entry can be edited, and a Remove button that asks first. Removing a birthday day off gives the day back to the leave it sat in.

### Getting data in

Four routes, in decreasing order of automation:

1. **Open banking** — multiple banks connected simultaneously through
   TrueLayer, each with its own card, logo, consent countdown and individual
   disconnect. Each connected bank has a Reconnect button that renews its
   consent at that bank directly and keeps its imported transactions; the
   button is highlighted when consent has expired or ends within 14 days. A
   cancelled or refused bank sign-in says "Bank not linked" when you return.
   Connecting a further bank opens its consent in a new browser
   tab on computers, phones and tablets alike, and leaves the current page
   where it is; when the link finishes, open pages refresh their bank
   connections. If the browser blocks the new tab, the link runs in the same
   tab instead. Connecting the first bank stays in the same tab. Each
   connection's detail line also says how far its history
   import has got: "Importing history · checked to <month>" while older
   transactions are still being fetched, further back with each sync, then
   "History imported" once the bank has no older history to give or will not
   send older transactions; such a bank counts as finished, not failed, and
   its new transactions keep syncing. Balances,
   transaction history and daily snapshots refresh on a server-side schedule
   at 05:00 UTC without the browser being open; one
   provider failing does not make the others stale. Opening Finance, or coming back to it, also syncs the banks when none
   has answered for over six hours. It asks at most once in six hours, only on your own profile, and shows in the sync status
   without a message. A figure you are half way through typing stays when it lands. Connect and Renew wait for a sync to end.
   Today and the rest of the site never start one. A bank that has missed days is asked again from before its last success: 90 days at most in one go, and older history by walking its history again. A refused accounts or cards list is reported as a failed bank, unless the bank has no such list. Payments are dated by the UK day. A sync history popover
   beside "Sync All Banks" on Net worth lists each run with
   its trigger, new transactions and time ("Today 18:57"); hovering a run shows
   how many banks it read and how long it took. The popover also shows consent
   expiry within 14 days, next nightly run time, and a manual sync trigger. A red
   dot on the trigger marks when the newest run or newest nightly run is not a
   success, or the last sync from the open page did not finish. Bank names, emoji and colours are filled from TrueLayer once on
   initial sync, and any later edits you make are kept through future syncs.
   The connections list shows each bank's logo, taken from the site's own
   merchant-logo cache and never from the bank's or TrueLayer's servers; a bank
   not yet cached shows its initials. Logos are recognised for Lloyds, American
   Express, Barclaycard, Trading 212, HSBC, Santander, Revolut, Kraken, Monzo,
   Chase and Vanguard, and the cache fills them in after a bank sync
2. **Statement import** (Add, then a statement file) — CSV, OFX and QFX parsed locally, preserving the
   ledger's sign convention. Reaches back further than an open-banking provider
   returns. A row that matches a payment already in that account on amount and date, within two days, is paired with it one to one and left unticked. Column names from Lloyds, Halifax, Nationwide, Starling, Revolut and Barclays are read directly. Revolut rows that did not complete, or are not in pounds, are skipped, and its fee is added to the payment. OFX names show an ampersand as &.
3. **Broker export** — Trading 212 and Kraken CSVs read locally, reviewed before
   writing. Re-importing an overlapping export does not duplicate. New trades are added to what is held, and the preview shows the quantity after and now. Where the holdings did not come from a file, it asks whether the file has only trades made since or all of them. A position a file sells out of is removed; a file that sells more than was held leaves the holding alone. A known price is kept. A file with a trade whose date cannot be read is refused. Trades for a position left unticked are not saved. An ISIN names a holding only when there is no ticker. A Trading 212 share priced in pence is turned into pounds, and one priced in another currency costs what the file says it came to in pounds, fees included; with no pounds in the file its cost stays unknown. Importing a file again fills in costs that were unknown. Kraken pairs such as XTZ and ZETA are read right
4. **Payslips and credit reports** — folder import with review-before-write;
   reports archived beside the captured score, signature-checked, never exposed
   through a public URL. The payslip reader works from the label wording UK
   payslips share rather than any one employer's layout: it tells the
   employee's National Insurance and pension from the employer's in prefix,
   suffix and abbreviated forms (Ees/Ers, EE/ER), skips NI-able pay, NI
   numbers and running totals, and books a salary sacrifice as pension only
   when its label names no other scheme. It never fills "other deductions"
   itself; a payslip that does not add up is shown as not adding up

Reconciliation between a payslip and a bank transaction is user-confirmed,
one-to-one, and penny-exact. Bank payment candidates come from the pay month
and within five days either side of it, to account for early or late payment
around calendar boundaries. When a payslip has exactly one matching bank payment
for its take-home on the pay date itself, a button confirms all such matches at once.
Expense reimbursement lines can be entered against an existing payslip when
its PDF did not capture that detail. For each clearly labelled payment line,
the page suggests penny-exact spending from the preceding 120 days; a person
confirms the link. One expense can be linked to one reimbursement line, and a
confirmed expense is marked in the transaction ledger. Changed line or expense
details cause the confirmation to show as needing review. These controls appear
when the reimbursement link table is available.
