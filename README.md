# FileSure — Company Search

A search page over the 600 fictional companies supplied with the FileSure
AI Builder Internship brief. It finds the intended company even when the
search does not match the registered name exactly.

**Live page:** https://jaival111.github.io/Filesure/

## What it does

- **Search by current name, former name, or company number** — full or partial
  company numbers both work.
- **Tolerates spelling mistakes** — typos, swapped letters, missing spaces
  (`bluepeaktrading`), missing/extra suffixes (`Pvt Ltd`, `India`), and word
  order (`Logistics Manthan`) are all handled.
- **Distinguishes near-twins** — many companies share identical names, so every
  result shows state, status, incorporation date, paid-up capital and company
  number up front, with a warning banner when several results share a name.
- **Explains each match** — results are labelled *Exact name*, *Former name
  match*, *Similar spelling*, *Company number match*, etc.
- **Filters** for state and status (with counts), including a specific message
  when matches exist but the filters hide them.
- **Helpful no-results state** — tips for what to try next plus closest-match
  suggestions.
- **Graceful edge cases** — empty input shows a guided welcome state instead of
  600 cards; very long input is capped and truncated in messages.
- **Responsive and keyboard friendly** — works on phone and laptop, `/` focuses
  search, `Esc` clears it, searches are shareable via URL (`?q=…&state=…`).

Try: `Kaveria Trading` (misspelt), `Everline Foods` (former name),
`Manthan Logistics` (seven near-twins), `U63241` (partial company number).

## How search works

Ranking, highest first (see [`search.js`](search.js)):

1. Company number — exact, then prefix, then substring. Only queries
   containing a digit are treated as company numbers.
2. Exact current name, then exact former name (former names score slightly
   lower so a current-name match wins).
3. Name starts with the query; every query word matches a name word
   (order-independent, suffix words like *Private/Limited/India* ignored).
4. Prefix/substring word matches.
5. Fuzzy word matches using Damerau–Levenshtein edit distance, with the
   allowed edits scaled by word length so short words are not guessed at.
   Common spelling variants (doubled letters, `ph`/`f`) are normalised first.

Weaker partial matches are not shown as results; they become the
"closest matches" suggestions in the no-results state. Ties are broken by
status (Active first), then name, then state, so ordering is predictable.

## Tech choices

Deliberately boring: static HTML/CSS/JavaScript, no framework, no build step,
hosted on GitHub Pages. The whole dataset is 600 rows, so search runs entirely
in the browser in a few milliseconds — no backend to deploy, break, or pay for,
and the page works for anyone without sign-in.

- `index.html` — page structure
- `styles.css` — all styling (black/white with FileSure purple, boxy and flat — no curves or gradients, Archivo Narrow, responsive)
- `search.js` — pure search/ranking logic, no DOM, unit-tested
- `app.js` — UI wiring: rendering, filters, URL state
- `data/companies.csv` — the dataset as supplied with the brief
- `data/companies.json` — the same data, converted for the browser
- `tests/search.test.mjs` — search tests against the real dataset
- `ai-chats/` — full AI conversation(s) used to build this, per the brief

## Run it locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

(A server is needed because the page fetches `data/companies.json`;
opening `index.html` as a file will not load the data.)

## Tests

```bash
node --test "tests/*.test.mjs"
```

16 tests cover exact names, near-twins, former names, typos, missing spaces,
company numbers, filters, no-results suggestions, and hostile input
(500 repeated characters).

## Trade-offs

- Fuzzy matching is tuned to prefer precision: a wrong company presented
  confidently is worse than a no-results state with good suggestions, because
  users (CAs, lawyers, business owners) act on what they pick.
- Results are capped at 30 with "show more", rather than paginating — with
  filters available, refining beats paging for this dataset size.
- Paid-up capital is shown in lakh/crore with the exact figure beneath,
  matching how Indian company data is usually read.
