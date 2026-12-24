// Company search logic — kept separate from the UI so it can be unit-tested
// and explained on its own. No dependencies.
//
// Ranking idea (highest first):
//   1. Company number (exact, then prefix, then substring)
//   2. Exact current name, then exact former name
//   3. Name starts with the query / every query word matches a name word
//   4. Every query word is a prefix/substring of a name word
//   5. Fuzzy word matches (typos), scored by similarity
// Anything weaker is not a result, but is offered as a "closest match"
// suggestion in the no-results state.

const STOP_TOKENS = new Set([
  "private", "limited", "india", "pvt", "ltd", "company", "co",
  "and", "the", "of", "llp",
]);

const ABBREVIATIONS = {
  pvt: "private",
  ltd: "limited",
  co: "company",
  "&": "and",
};

const STATUS_PRIORITY = {
  Active: 0,
  Amalgamated: 1,
  "Under Liquidation": 2,
  "Strike Off": 3,
};

export function normalizeText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function tokensOf(value) {
  const normalized = normalizeText(value);
  if (!normalized) return [];
  return normalized
    .split(" ")
    .map((token) => ABBREVIATIONS[token] ?? token);
}

function coreTokensOf(value) {
  const tokens = tokensOf(value);
  const core = tokens.filter((token) => !STOP_TOKENS.has(token));
  // A query like "private limited" has no core tokens; fall back to all tokens.
  return core.length > 0 ? core : tokens;
}

// Collapse doubled letters and common spelling variants so that, for example,
// "vasundra" is compared against "vasundhra" on friendlier terms.
function squash(token) {
  return token
    .replace(/ph/g, "f")
    .replace(/(.)\1+/g, "$1");
}

// Damerau-Levenshtein distance (edit distance where swapping two neighbouring
// letters, a very common typo, costs one edit instead of two).
export function editDistance(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dist = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dist[i][j] = Math.min(
        dist[i - 1][j] + 1,
        dist[i][j - 1] + 1,
        dist[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dist[i][j] = Math.min(dist[i][j], dist[i - 2][j - 2] + 1);
      }
    }
  }
  return dist[a.length][b.length];
}

function maxEditsFor(length) {
  if (length <= 3) return 0; // too short to guess safely
  if (length <= 6) return 1;
  if (length <= 9) return 2;
  return 3;
}

// How well one query word matches one name word: 1 is exact, 0 is no match.
function wordSimilarity(queryWord, nameWord) {
  if (queryWord === nameWord) return 1;
  if (queryWord.length >= 3 && nameWord.startsWith(queryWord)) return 0.94;
  if (nameWord.length >= 3 && queryWord.startsWith(nameWord)) {
    // "bluepeaktrading" starts with "bluepeak" but is really two words;
    // that case is handled by the joined-name check, not here.
    return queryWord.length - nameWord.length <= 2 ? 0.9 : 0.7;
  }
  if (queryWord.length >= 4 && nameWord.includes(queryWord)) return 0.86;

  const a = squash(queryWord);
  const b = squash(nameWord);
  if (a === b) return 0.97;
  if (Math.abs(a.length - b.length) > maxEditsFor(Math.max(a.length, b.length))) {
    return 0;
  }
  const distance = editDistance(a, b);
  if (distance > maxEditsFor(Math.max(a.length, b.length))) return 0;
  return 1 - distance / Math.max(a.length, b.length);
}

// Score one name (current or former) against the query. Returns
// { score, reason } with score 0 when there is no usable match.
function scoreName(query, name) {
  const nameTokens = tokensOf(name);
  const nameCore = coreTokensOf(name);
  const fullName = nameTokens.join(" ");
  const coreName = nameCore.join(" ");

  // "… India Private Limited" is a slightly weaker match for a plain
  // "… Private Limited" style query than the plain name itself.
  const extraSuffixWords = Math.max(
    0,
    nameTokens.filter((token) => STOP_TOKENS.has(token)).length - 2,
  );
  const suffixPenalty = extraSuffixWords * 0.4;

  if (query.full === fullName) return { score: 100, reason: "Exact name" };
  if (query.coreJoined === coreName) {
    return { score: 96 - suffixPenalty, reason: "Exact name" };
  }
  if (query.full.length >= 3 && fullName.startsWith(query.full)) {
    return { score: 90, reason: "Name starts with your search" };
  }
  if (query.coreJoined.length >= 3 && coreName.startsWith(query.coreJoined)) {
    return { score: 88, reason: "Name starts with your search" };
  }

  // Word-by-word matching, so word order and missing suffixes do not matter.
  const bestPerWord = query.core.map((queryWord) => {
    let best = 0;
    for (const nameWord of nameCore) {
      best = Math.max(best, wordSimilarity(queryWord, nameWord));
      if (best === 1) break;
    }
    return best;
  });

  const weakest = Math.min(...bestPerWord);
  const average =
    bestPerWord.reduce((sum, value) => sum + value, 0) / bestPerWord.length;

  if (weakest === 1) {
    // Every query word is a whole word in the name. Prefer names where the
    // query covers more of the name (fewer unexplained extra words).
    const coverage = query.core.length / Math.max(nameCore.length, 1);
    return { score: 84 + coverage * 4 - suffixPenalty, reason: "All words match" };
  }
  if (weakest >= 0.9) {
    return { score: 80 + average * 4, reason: "Partial name match" };
  }
  if (weakest >= 0.72 && average >= 0.8) {
    return { score: 58 + average * 20, reason: "Similar spelling" };
  }

  // Missing-space queries such as "bluepeaktrading".
  const joinedName = coreName.replace(/ /g, "");
  const joinedQuery = query.coreJoined.replace(/ /g, "");
  if (joinedQuery.length >= 6) {
    if (joinedName.startsWith(joinedQuery)) {
      return { score: 86, reason: "Name starts with your search" };
    }
    const squashedQuery = squash(joinedQuery);
    const squashedName = squash(joinedName);
    const similarity =
      1 -
      editDistance(squashedQuery, squashedName) /
        Math.max(squashedQuery.length, squashedName.length);
    if (similarity >= 0.84) {
      return { score: 58 + similarity * 20, reason: "Similar spelling" };
    }
  }

  // Weak/partial signal, used only for "closest match" suggestions.
  const matchedWords = bestPerWord.filter((value) => value >= 0.72).length;
  if (matchedWords > 0) {
    return {
      score: 30 + (matchedWords / query.core.length) * 15 + average * 5,
      reason: "Closest match",
      weak: true,
    };
  }
  return { score: 0, reason: null };
}

function scoreCompanyNumber(query, companyNumber) {
  const number = companyNumber.toUpperCase();
  const needle = query.alphanumeric;
  // Only treat the query as a company number when it contains a digit,
  // so plain name searches never match numbers by accident.
  if (needle.length < 3 || !/\d/.test(needle)) return { score: 0, reason: null };
  if (needle === number) return { score: 120, reason: "Exact company number" };
  if (number.startsWith(needle)) {
    return { score: 110, reason: "Company number starts with your search" };
  }
  if (needle.length >= 4 && number.includes(needle)) {
    return { score: 104, reason: "Company number match" };
  }
  return { score: 0, reason: null };
}

export function createSearchIndex(companies) {
  return companies.map((company) => ({ company }));
}

function compareResults(a, b) {
  if (b.score !== a.score) return b.score - a.score;
  const statusDiff =
    (STATUS_PRIORITY[a.company.status] ?? 9) -
    (STATUS_PRIORITY[b.company.status] ?? 9);
  if (statusDiff !== 0) return statusDiff;
  const nameDiff = a.company.name.localeCompare(b.company.name);
  if (nameDiff !== 0) return nameDiff;
  return a.company.state.localeCompare(b.company.state);
}

/**
 * Search the index.
 * options: { state?: string, statuses?: string[], limit?: number }
 * Returns { results, total, suggestions, matchedBeforeFilters }.
 * With an empty query it browses (all companies, filters applied).
 */
export function searchCompanies(index, rawQuery, options = {}) {
  const { state = "", statuses = [], limit = 60 } = options;
  // Cap very long input so a pasted paragraph cannot slow scoring down.
  const queryText = String(rawQuery ?? "").slice(0, 160);
  const query = {
    full: tokensOf(queryText).join(" "),
    core: coreTokensOf(queryText),
    alphanumeric: queryText.toUpperCase().replace(/[^A-Z0-9]/g, ""),
  };
  query.coreJoined = query.core.join(" ");

  const passesFilters = (company) =>
    (!state || company.state === state) &&
    (statuses.length === 0 || statuses.includes(company.status));

  if (!query.full) {
    const all = index
      .map(({ company }) => ({ company, score: 0, reason: null }))
      .filter(({ company }) => passesFilters(company))
      .sort((a, b) => a.company.name.localeCompare(b.company.name));
    return {
      results: all.slice(0, limit),
      total: all.length,
      suggestions: [],
      matchedBeforeFilters: all.length,
      browsing: true,
    };
  }

  const scored = [];
  const weak = [];
  for (const { company } of index) {
    const candidates = [
      { ...scoreCompanyNumber(query, company.company_number), field: "number" },
      { ...scoreName(query, company.name), field: "name" },
    ];
    if (company.old_name) {
      const former = scoreName(query, company.old_name);
      candidates.push({
        score: former.score > 0 ? former.score - 1.5 : 0,
        reason: former.score > 0 ? "Former name match" : null,
        weak: former.weak,
        field: "old_name",
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best.score <= 0) continue;
    const entry = {
      company,
      score: best.score,
      reason: best.reason,
      matchedField: best.field,
    };
    if (best.weak || best.score < 55) weak.push(entry);
    else scored.push(entry);
  }

  scored.sort(compareResults);
  weak.sort(compareResults);

  const filtered = scored.filter(({ company }) => passesFilters(company));

  // Suggestions: distinct company names from the weak pool, best first.
  const seenNames = new Set();
  const suggestions = [];
  for (const entry of weak) {
    const key = entry.company.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    suggestions.push(entry);
    if (suggestions.length >= 5) break;
  }

  return {
    results: filtered.slice(0, limit),
    total: filtered.length,
    suggestions: filtered.length === 0 ? suggestions : [],
    matchedBeforeFilters: scored.length,
    browsing: false,
  };
}
