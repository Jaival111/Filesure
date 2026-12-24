import {
  createSearchIndex,
  searchCompanies,
  normalizeText,
  editDistance,
} from "./search.js";

const PAGE_SIZE = 30;
const STATUSES = ["Active", "Amalgamated", "Under Liquidation", "Strike Off"];

const els = {
  input: document.querySelector("#search-input"),
  clearSearch: document.querySelector("#clear-search"),
  stateFilter: document.querySelector("#state-filter"),
  statusChips: document.querySelector("#status-chips"),
  clearFilters: document.querySelector("#clear-filters"),
  summary: document.querySelector("#result-summary"),
  twinBanner: document.querySelector("#twin-banner"),
  results: document.querySelector("#results"),
  emptyState: document.querySelector("#empty-state"),
  showMore: document.querySelector("#show-more"),
};

const state = {
  index: null,
  companies: [],
  query: "",
  stateFilter: "",
  statuses: new Set(),
  limit: PAGE_SIZE,
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Highlight name words that match a query word exactly, as a prefix,
// or closely enough to be the intended spelling.
function highlight(text, query) {
  const queryWords = normalizeText(query).split(" ").filter((w) => w.length >= 3);
  if (queryWords.length === 0) return escapeHtml(text);
  return escapeHtml(text)
    .split(/(\s+)/)
    .map((part) => {
      const word = normalizeText(part);
      if (!word) return part;
      const hit = queryWords.some(
        (q) =>
          word === q ||
          word.startsWith(q) ||
          q.startsWith(word) ||
          (Math.abs(word.length - q.length) <= 2 && editDistance(word, q) <= 2),
      );
      return hit ? `<mark>${part}</mark>` : part;
    })
    .join("");
}

function formatCapital(inr) {
  if (inr >= 1e7) return `₹${trimNumber(inr / 1e7)} crore`;
  if (inr >= 1e5) return `₹${trimNumber(inr / 1e5)} lakh`;
  return `₹${inr.toLocaleString("en-IN")}`;
}
function trimNumber(value) {
  return Number(value.toFixed(2)).toString();
}

function formatDate(iso) {
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function statusPillClass(status) {
  return `pill pill-${status.toLowerCase().replace(/\s+/g, "-")}`;
}

function cardHtml({ company, reason }) {
  const former = company.old_name
    ? `<p class="former-name"><span class="former-label">Formerly</span> ${highlight(company.old_name, state.query)}</p>`
    : "";
  const reasonPill = reason
    ? `<span class="pill pill-reason">${escapeHtml(reason)}</span>`
    : "";
  return `
  <article class="card">
    <div class="card-top">
      <div>
        <h3 class="card-name">${highlight(company.name, state.query)}</h3>
        ${former}
      </div>
      <div class="badges">
        ${reasonPill}
        <span class="${statusPillClass(company.status)}">${escapeHtml(company.status)}</span>
      </div>
    </div>
    <dl class="card-meta">
      <div>
        <dt>Company number</dt>
        <dd><span class="company-number">${escapeHtml(company.company_number)}</span><button type="button" class="copy-number" data-copy="${escapeHtml(company.company_number)}">Copy</button></dd>
      </div>
      <div>
        <dt>State</dt>
        <dd>${escapeHtml(company.state)}</dd>
      </div>
      <div>
        <dt>Incorporated</dt>
        <dd>${formatDate(company.incorporated)}</dd>
      </div>
      <div>
        <dt>Paid-up capital</dt>
        <dd>${formatCapital(company.paid_up_capital_inr)}<span class="meta-sub">₹${company.paid_up_capital_inr.toLocaleString("en-IN")}</span></dd>
      </div>
    </dl>
  </article>`;
}

function welcomeHtml() {
  const cards = [
    {
      kicker: "Spelling mistakes",
      title: "“Kaveria Trading” still works",
      body: "The registered name is Kaveriya Trading. Typos, swapped letters and missing suffixes like Pvt Ltd are forgiven.",
      query: "Kaveria Trading",
    },
    {
      kicker: "Former names",
      title: "Search the old name",
      body: "90 companies here were renamed. Searching “Everline Foods” finds the company now called Quillon Agro.",
      query: "Everline Foods",
    },
    {
      kicker: "Near-twins",
      title: "Seven “Manthan Logistics”",
      body: "Identical names, different companies. State, status, incorporation date and company number tell them apart.",
      query: "Manthan Logistics",
    },
    {
      kicker: "Company number",
      title: "Full or partial number",
      body: "Paste a full company number, or just the start of one, to go straight to that record.",
      query: "U63241UP2023PTC100000",
    },
  ];
  return `<div class="welcome-grid">${cards
    .map(
      (card) => `
      <button type="button" class="welcome-card" data-query="${escapeHtml(card.query)}">
        <span class="welcome-kicker">${card.kicker}</span>
        <h3>${card.title}</h3>
        <p>${card.body}</p>
        <span class="welcome-try">Try “${escapeHtml(card.query)}” →</span>
      </button>`,
    )
    .join("")}</div>`;
}

function displayQuery() {
  const query = state.query.trim();
  return query.length > 60 ? `${query.slice(0, 60)}…` : query;
}

function noResultsHtml(out) {
  const query = displayQuery();
  const filtersActive = state.stateFilter || state.statuses.size > 0;
  const filteredOut = out.matchedBeforeFilters > 0 && filtersActive;

  const heading = filteredOut
    ? "Matches exist, but your filters hide them"
    : `No company found for “${escapeHtml(query)}”`;
  const body = filteredOut
    ? `${out.matchedBeforeFilters} ${out.matchedBeforeFilters === 1 ? "company matches" : "companies match"} your search, but none with the state/status filters you picked.`
    : "Nothing in the 600-company list matches that closely enough. A small change usually fixes it:";

  const suggestions = out.suggestions.length
    ? `<div class="suggestions">
         <p class="suggestions-label">Closest matches — did you mean one of these?</p>
         <div class="suggestion-chips">
           ${out.suggestions
             .map(
               ({ company }) =>
                 `<button type="button" class="chip" data-query="${escapeHtml(company.name)}">${escapeHtml(company.name)}</button>`,
             )
             .join("")}
         </div>
       </div>`
    : "";

  return `
  <div class="empty-card">
    <h2>${heading}</h2>
    <p>${body}</p>
    ${
      filteredOut
        ? ""
        : `<ul class="empty-tips">
             <li>Check the spelling of the distinctive word — the rest can be approximate.</li>
             <li>Try the former/old name if the company was renamed.</li>
             <li>Drop words like “India”, “Private” or “Limited” and search the core name.</li>
             <li>If you have it, search the company number instead — even part of it works.</li>
           </ul>`
    }
    ${suggestions}
    <div class="empty-actions">
      ${filtersActive ? `<button type="button" class="btn-primary" data-action="clear-filters">Clear filters</button>` : ""}
      <button type="button" class="btn-ghost" data-action="clear-search">Start a new search</button>
    </div>
  </div>`;
}

function syncUrl() {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set("q", state.query.trim());
  if (state.stateFilter) params.set("state", state.stateFilter);
  if (state.statuses.size) params.set("status", [...state.statuses].join(","));
  const url = params.toString() ? `?${params}` : location.pathname;
  history.replaceState(null, "", url);
}

function render() {
  if (!state.index) return;
  const filtersActive = Boolean(state.stateFilter) || state.statuses.size > 0;
  els.clearFilters.hidden = !filtersActive;
  els.clearSearch.hidden = !state.query;

  const out = searchCompanies(state.index, state.query, {
    state: state.stateFilter,
    statuses: [...state.statuses],
    limit: state.limit,
  });

  // Welcome state: no query and no filters — teach, don't dump 600 cards.
  if (out.browsing && !filtersActive) {
    els.summary.innerHTML =
      "Search above, or pick one of these to see how search handles tricky names.";
    els.twinBanner.hidden = true;
    els.results.innerHTML = "";
    els.emptyState.innerHTML = welcomeHtml();
    els.showMore.hidden = true;
    syncUrl();
    return;
  }

  if (out.total === 0) {
    els.summary.innerHTML = "";
    els.twinBanner.hidden = true;
    els.results.innerHTML = "";
    els.emptyState.innerHTML = noResultsHtml(out);
    els.showMore.hidden = true;
    syncUrl();
    return;
  }

  const shown = out.results.length;
  const queryPart = state.query.trim()
    ? ` for “<strong>${escapeHtml(displayQuery())}</strong>”`
    : "";
  els.summary.innerHTML =
    out.total === 1
      ? `<strong>1 company</strong> found${queryPart}.`
      : `<strong>${out.total} companies</strong> found${queryPart}` +
        (shown < out.total ? ` — showing the best ${shown}.` : ".");

  // Warn when several results share (nearly) the same name.
  const nameCounts = new Map();
  for (const { company } of out.results) {
    const key = company.name.toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const twinCount = Math.max(0, ...nameCounts.values());
  if (twinCount > 1 && state.query.trim()) {
    els.twinBanner.hidden = false;
    els.twinBanner.innerHTML = `<span aria-hidden="true">⚠</span><span><strong>${twinCount} of these share the same name.</strong> They are different companies — check the state, status, incorporation date and company number before picking one.</span>`;
  } else {
    els.twinBanner.hidden = true;
  }

  els.emptyState.innerHTML = "";
  els.results.innerHTML = out.results.map(cardHtml).join("");
  els.showMore.hidden = shown >= out.total;
  syncUrl();
}

function setQuery(query, { focus = false } = {}) {
  state.query = query;
  state.limit = PAGE_SIZE;
  els.input.value = query;
  render();
  if (focus) els.input.focus();
}

function clearFilters() {
  state.stateFilter = "";
  state.statuses.clear();
  state.limit = PAGE_SIZE;
  els.stateFilter.value = "";
  for (const chip of els.statusChips.children) {
    chip.setAttribute("aria-pressed", "false");
  }
  render();
}

function buildFilters() {
  const states = [...new Set(state.companies.map((c) => c.state))].sort();
  for (const name of states) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    els.stateFilter.append(option);
  }
  for (const status of STATUSES) {
    const count = state.companies.filter((c) => c.status === status).length;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip status-chip";
    chip.dataset.status = status;
    chip.setAttribute("aria-pressed", "false");
    chip.innerHTML = `${escapeHtml(status)} <span class="chip-count">${count}</span>`;
    chip.addEventListener("click", () => {
      const active = state.statuses.has(status);
      if (active) state.statuses.delete(status);
      else state.statuses.add(status);
      chip.setAttribute("aria-pressed", String(!active));
      state.limit = PAGE_SIZE;
      render();
    });
    els.statusChips.append(chip);
  }
}

function buildStats() {
  document.querySelector("#stat-companies").textContent =
    state.companies.length.toLocaleString("en-IN");
  document.querySelector("#stat-former").textContent = state.companies
    .filter((c) => c.old_name)
    .length.toLocaleString("en-IN");
  document.querySelector("#stat-states").textContent = new Set(
    state.companies.map((c) => c.state),
  ).size;
  document.querySelector("#stat-active").textContent = state.companies
    .filter((c) => c.status === "Active")
    .length.toLocaleString("en-IN");
}

function readUrlParams() {
  const params = new URLSearchParams(location.search);
  const q = params.get("q");
  if (q) {
    state.query = q;
    els.input.value = q;
  }
  const stateParam = params.get("state");
  if (stateParam) {
    state.stateFilter = stateParam;
    els.stateFilter.value = stateParam;
  }
  const statusParam = params.get("status");
  if (statusParam) {
    for (const status of statusParam.split(",")) {
      if (STATUSES.includes(status)) state.statuses.add(status);
    }
    for (const chip of els.statusChips.children) {
      chip.setAttribute(
        "aria-pressed",
        String(state.statuses.has(chip.dataset.status)),
      );
    }
  }
}

// --- Events ---
let debounce;
els.input.addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    state.query = els.input.value;
    state.limit = PAGE_SIZE;
    render();
  }, 120);
});
els.input.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setQuery("", { focus: true });
});
els.clearSearch.addEventListener("click", () => setQuery("", { focus: true }));
els.stateFilter.addEventListener("change", () => {
  state.stateFilter = els.stateFilter.value;
  state.limit = PAGE_SIZE;
  render();
});
els.clearFilters.addEventListener("click", clearFilters);
els.showMore.addEventListener("click", () => {
  state.limit += PAGE_SIZE;
  render();
});
document.addEventListener("keydown", (event) => {
  if (
    event.key === "/" &&
    !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "")
  ) {
    event.preventDefault();
    els.input.focus();
    els.input.select();
  }
});
document.addEventListener("click", async (event) => {
  const queryButton = event.target.closest("[data-query]");
  if (queryButton) {
    setQuery(queryButton.dataset.query);
    document
      .querySelector(".filters")
      .scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (actionButton?.dataset.action === "clear-filters") clearFilters();
  if (actionButton?.dataset.action === "clear-search") setQuery("", { focus: true });

  const copyButton = event.target.closest("[data-copy]");
  if (copyButton) {
    try {
      await navigator.clipboard.writeText(copyButton.dataset.copy);
      copyButton.textContent = "Copied";
    } catch {
      copyButton.textContent = "Copy failed";
    }
    setTimeout(() => (copyButton.textContent = "Copy"), 1600);
  }
});

// --- Boot ---
async function boot() {
  els.summary.textContent = "Loading companies…";
  try {
    const response = await fetch("data/companies.json");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.companies = await response.json();
  } catch {
    els.summary.textContent = "";
    els.emptyState.innerHTML = `
      <div class="empty-card">
        <h2>Couldn’t load the company list</h2>
        <p>The data file didn’t load. Check your connection and try again.</p>
        <div class="empty-actions">
          <button type="button" class="btn-primary" onclick="location.reload()">Reload page</button>
        </div>
      </div>`;
    return;
  }
  state.index = createSearchIndex(state.companies);
  buildFilters();
  buildStats();
  readUrlParams();
  render();
}

boot();
