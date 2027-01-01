# What News does

AI models, benchmark scores and headlines, at `/news`. The page opens with an
overview of three figures (the top text model with its score, how many models
were added in the last 30 days split open and closed, and how many open models
the owner's computers can run), then four sections: Leaderboard, Headlines beside New
releases on a wide screen, and Run it yourself. Leaderboard, New releases and Run it yourself each fold to one line, and the leaderboard's line names the leading model.

The overview says when the page was last synced, going by whichever board, feed
or model list has waited longest. Once that is over six hours, or a source has
never synced, it is named. When a part cannot be loaded, the page lists what is
missing with a "Try again" button, and that section says so.

**Leaderboard** compares models across four public benchmarks: LMArena Text
(style-controlled), LMArena Code (WebDev), LMArena Vision (style-controlled) and
the Epoch Capabilities Index (ECI, a composite of 57 objective benchmarks under
CC BY 4.0). Under Filters, Chart view shows the top 10 as bars, score against price, or a table with
all four scores side by side, the licence and the OpenRouter price in and out.
Choosing a benchmark sorts by it. A price is always the model's own listing: a "(Fast)" version, or
another size, is a separate model. Licence, under Filters (All, Open or Closed), filters the list, and 15
table rows show at a time.

**Headlines** shows the newest headlines from nine AI feeds: OpenAI, Google AI,
Google DeepMind, Hugging Face, Mistral AI, Simon Willison's blog, The Verge (AI),
Ars Technica (AI) and MIT Technology Review (AI), and from any site the owner follows. The newest leads with its
summary. Each opens the article in a new tab. Buttons filter by the five sources
with the most headlines. Five show at first, and "Show more headlines" adds five at a time, up to the 60 the page loads. The info button lists the sources.

For the owner, a bookmark on each headline saves it to Articles as unread, with the
page's author and picture where it gives them. Once saved, the bookmark is filled in and
opens it there. "Follow a site" takes a site's address, finds its RSS feed and adds it;
its headlines arrive at the next refresh, within the hour. The same place stops following
one, which takes its headlines away. Visitors see the headlines, not these controls.

**New releases** lists models added to OpenRouter in the last 30 days. Each row
shows the name, author, when it was listed, a licence chip (Closed, or Open
source or Open weights with its licence), total size for open-weight models,
context window, input and output price per million tokens, and the LMArena score when
the model is on the leaderboard. Six show at first; "Show more models" reveals
the rest.

Each LMArena board refreshes independently. After a timeout, each board can retry one page once after a short, staggered delay. If the feed is incomplete or repeats a page, the previous scores stay visible.

**Run it yourself** works out what the owner's own computers can run. Each
computer in Inventory whose specs list RAM is one machine. For each it shows the
memory available at full speed, the slower system RAM beside it, and the largest
dense model that runs at 4-bit at full speed. Below is a table of open-weight
models with their size (total and active), the memory needed at 4-bit and 8-bit,
and for each machine a verdict: Runs well (20 tokens a second or more), Usable
(5 or more), Too slow, Fits (it fits, but the machine's memory speed is not
known, or the model does not say how much of it is active, which over 150B is assumed unless it says otherwise, so there is no speed
estimate), or Won't fit. A model that spills into
system RAM is called Too slow, where its active size is known, whenever the RAM alone would hold it under 5
tokens a second. A row also gives the precision, whether it
spills into system RAM, and an estimated tokens a second. "Runs on mine" is the
default; "All open models" removes the filter. The info button explains the
estimate: weights at the chosen precision, plus 10% and 1 GB for context, with
speed taken as 60% of memory bandwidth divided by the weights read per token.
The figures are estimates, not measurements.

Headlines, models and scores are refreshed on a schedule by a server job, from
public sources that need no key. A model's size and licence come from its
Hugging Face model card. News waits a week after a refusal or incomplete
answer before checking again for a missing size or model type. Temporary
failures leave the lookup eligible for the next run. A change of repository
starts a fresh lookup without carrying details over from the old one.
Where the card gives no size, the model's repository name is used if it states one.
