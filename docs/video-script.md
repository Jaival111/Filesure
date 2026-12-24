# Video script (≤10 minutes, screen + face + voice)

Upload to YouTube as **unlisted** (not private) or Loom, then paste the link
into the FileSure "Send your work" form.

## 0:00–0:45 — Intro

"Hi, I'm Jaival. This is my Company Search page for the FileSure AI Builder
project. The brief was: search 600 fictional companies and find the right one
even when the name typed isn't the registered name. I built it as a static
site — plain HTML, CSS and JavaScript, no framework — because 600 rows search
instantly in the browser, so there's no backend to break."

## 0:45–4:30 — Demo (live page, in this order)

1. **Misspelling:** search `Kaveria Trading` → six *Kaveriya* Trading
   companies, each labelled "Similar spelling".
2. **Former name:** search `Everline Foods` → one result, Quillon Agro,
   labelled "Former name match". Mention 90 of the 600 companies have former
   names.
3. **Near-twins:** search `Manthan Logistics` → seven companies, five with the
   identical name. Point at the warning banner and how state, status,
   incorporation date, capital and company number separate them.
4. **Filters:** filter those by state = Telangana, then status = Active.
   Then pick a filter combination with no matches to show the
   "matches exist, but your filters hide them" message.
5. **Company number:** search `U63241`, then the full number. Use the Copy
   button.
6. **No results:** search `Manthan Shipping` → tips plus closest-match
   suggestions. Click one suggestion.
7. **Phone view:** resize / show on phone briefly — cards stack, filters wrap.

## 4:30–6:30 — One design decision I'm proud of

"Every result explains *why* it matched — Exact name, Former name match,
Similar spelling — and near-twin results get a warning banner. I looked at the
data first: only 424 unique names across 600 companies, so the real problem
isn't finding *a* match, it's picking the *right* one. A CA or lawyer acting
on the wrong company is the failure mode, so the page is designed around
telling twins apart, not just returning results fast. The empty state teaches
the four tricky cases instead of dumping 600 cards on a first-time visitor."

## 6:30–8:30 — One thing that was hard

"Fuzzy matching precision. Too loose and a confident wrong answer appears;
too strict and typos fail. I used Damerau–Levenshtein edit distance with the
allowed edits scaled by word length — short words aren't guessed at — and
weak matches become suggestions instead of results. Testing caught a real
bug: pasting 500 repeated characters matched all 600 companies, because my
spelling-normalisation collapsed repeated letters before measuring distance.
I fixed the similarity calculation and added a regression test; there are 16
tests against the real dataset."

Also mention, briefly: "I used Muse as the AI tool; the full unedited
conversation is in the repo's `ai-chats` folder. I asked for a plan first,
reviewed screenshots before anything was pushed, and steered on the search
ranking and near-twin handling."

## 8:30–9:30 — Close

"Search logic is a separate, dependency-free module, so it's testable and I
can change it live. If I had more time: autocomplete suggestions while typing,
and a compare view for two near-twins side by side. Thanks for watching."

## Recording checklist

- [ ] Face visible (webcam corner), voice clear, screen readable — zoom browser to ~110%
- [ ] Live page open in one tab, repo open in another
- [ ] Do a 30-second test recording first for audio levels
- [ ] Keep it under 10 minutes; one clean take beats a perfect edit
- [ ] YouTube: **unlisted**, not private. Check the link in an incognito window
