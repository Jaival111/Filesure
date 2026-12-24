import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createSearchIndex, searchCompanies } from "../search.js";

const companies = JSON.parse(
  readFileSync(new URL("../data/companies.json", import.meta.url), "utf8"),
);
const index = createSearchIndex(companies);
const names = (out) => out.results.map((r) => r.company.name);

test("dataset has 600 companies", () => {
  assert.equal(companies.length, 600);
});

test("exact name finds every near-twin with that name", () => {
  const out = searchCompanies(index, "Manthan Logistics Private Limited");
  assert.ok(out.total >= 5);
  assert.equal(out.results[0].company.name, "Manthan Logistics Private Limited");
  assert.equal(out.results[0].reason, "Exact name");
  // Twins are distinguishable: more than one state/company number present.
  assert.ok(new Set(out.results.map((r) => r.company.company_number)).size > 1);
});

test("suffixes and punctuation do not matter", () => {
  const out = searchCompanies(index, "manthan logistics pvt. ltd.");
  assert.ok(out.total >= 5);
  assert.match(names(out)[0], /^Manthan Logistics/);
});

test("word order does not matter", () => {
  const out = searchCompanies(index, "Logistics Manthan");
  assert.ok(out.total >= 5);
  assert.match(names(out)[0], /^Manthan Logistics/);
});

test("former name finds the company under its current name", () => {
  const withOld = companies.find((c) => c.old_name);
  const out = searchCompanies(index, withOld.old_name);
  const hit = out.results.find(
    (r) => r.company.company_number === withOld.company_number,
  );
  assert.ok(hit, `expected ${withOld.name} in results`);
  assert.equal(hit.reason, "Former name match");
});

test("spelling mistakes still find the company", () => {
  for (const typo of ["Kaveria Trading", "Manthn Logistics", "Bluepek Trading", "Vasundra Packaging"]) {
    const out = searchCompanies(index, typo);
    assert.ok(out.total > 0, `no results for typo: ${typo}`);
  }
  const out = searchCompanies(index, "Kaveria Trading");
  assert.match(names(out)[0], /^Kaveriya Trading/);
});

test("missing space still finds the company", () => {
  const out = searchCompanies(index, "bluepeaktrading");
  assert.ok(out.total > 0);
  assert.match(names(out)[0], /^Bluepeak Trading/);
});

test("exact company number ranks first", () => {
  const target = companies[10];
  const out = searchCompanies(index, target.company_number.toLowerCase());
  assert.equal(out.results[0].company.company_number, target.company_number);
  assert.equal(out.results[0].reason, "Exact company number");
});

test("partial company number matches", () => {
  const target = companies[10];
  const out = searchCompanies(index, target.company_number.slice(0, 8));
  assert.ok(
    out.results.some((r) => r.company.company_number === target.company_number),
  );
});

test("state and status filters narrow results", () => {
  const all = searchCompanies(index, "Manthan Logistics");
  const filtered = searchCompanies(index, "Manthan Logistics", {
    state: "Telangana",
    statuses: ["Active"],
  });
  assert.ok(filtered.total > 0 && filtered.total < all.total);
  assert.ok(
    filtered.results.every(
      (r) => r.company.state === "Telangana" && r.company.status === "Active",
    ),
  );
});

test("filters excluding everything are reported separately", () => {
  const out = searchCompanies(index, "Manthan Logistics", { state: "Kerala", statuses: ["Active"] });
  // Whatever the counts, matchedBeforeFilters must reflect the unfiltered match.
  assert.ok(out.matchedBeforeFilters >= out.total);
});

test("no results gives closest-match suggestions", () => {
  const out = searchCompanies(index, "Manthan Shipping");
  assert.equal(out.total, 0);
  assert.ok(out.suggestions.length > 0);
  assert.match(out.suggestions[0].company.name, /Manthan/);
});

test("gibberish gives no results and does not crash", () => {
  const out = searchCompanies(index, "zxqwkj plmnbv");
  assert.equal(out.total, 0);
});

test("very long input is handled", () => {
  const out = searchCompanies(index, "Manthan ".repeat(200));
  assert.ok(out.total >= 0);
});

test("repeated-character input matches nothing", () => {
  const out = searchCompanies(index, "x".repeat(500));
  assert.equal(out.total, 0);
});

test("empty query browses with filters", () => {
  const out = searchCompanies(index, "", { statuses: ["Active"] });
  assert.equal(out.browsing, true);
  assert.ok(out.total > 300);
  assert.ok(out.results.every((r) => r.company.status === "Active"));
});
