# CareerPilot — Test Plan

## 1. Purpose

This plan defines how CareerPilot functionality, data integrity, accessibility, and evidence-grounding behavior should be verified.

Tests should be introduced alongside features. A listed test is planned until it has been executed and its result recorded.

## 2. Testing Principles

- Test behavior, not merely whether the page loads.
- Verify both valid and invalid inputs.
- Test boundary conditions and missing information.
- Keep scoring and validation tests repeatable.
- Use fictional demo data in public demonstrations.
- Never use test success as proof that an unsupported career claim is true.
- Record failures and limitations honestly.

## 3. Test Levels

### Manual UI testing

Use the browser to verify navigation, forms, responsive behavior, feedback, and common workflows.

### Unit testing

Test isolated functions for validation, scoring, transformations, and schema checks.

### Integration testing

Test relationships between data records, persistence, drafts, and import/export.

### Accessibility testing

Check keyboard interaction, focus, labels, semantic structure, contrast, and reduced motion.

### AI evaluation

For M6, compare generated output against known evidence and documented expected behavior.

## 4. M1 — Foundation & Application Shell

### CP-001 — Repository foundation

- Confirm the documented entry point exists.
- Follow the README setup instructions from a clean checkout.
- Confirm paths to CSS and JavaScript resolve.
- Check the browser console for loading errors.
- Confirm no unnecessary dependency is required.

### CP-002 — Responsive application shell

- Open Dashboard and confirm it displays its own content.
- Navigate to each other section and confirm the main content changes.
- Confirm the active navigation item updates.
- Test a valid URL hash.
- Test an unknown hash and confirm safe fallback behavior.
- Test mobile menu open and close.
- Test Escape-key behavior if implemented.
- Confirm focus remains visible.
- Test widths of 375, 760, 1000, and 1440 CSS pixels.
- Check for unintended horizontal scrolling.
- Confirm no JavaScript errors occur during navigation.

### CP-003 — Validation and feedback

**Standalone harness checks (available now):**

- Open `validation-demo.html` through a local static server.
- Submit with the required demo value blank; confirm an explanatory field error and form-level error feedback appear.
- Enter a non-empty value that does not match the example format; confirm the format explanation appears.
- Submit with a valid required value and either a blank optional format value or a matching value; confirm success feedback.
- Use the warning button and confirm its message is understandable without color.
- Confirm invalid fields receive `aria-invalid="true"` and reference their error text in `aria-describedby` while retaining their help-text association.
- After a valid submission, confirm the error state and error association are cleared.
- Check that feedback uses a polite live region, that focus moves to the first invalid field after a failed submission, and that no `role="alert"` is used indiscriminately.
- Confirm the harness is only a demonstration and does not save or create product records.

**Regression checks for CP-002:**

- Open `index.html` and verify all six navigation views, active navigation state, hash navigation, and browser Back/Forward behavior.
- Test mobile navigation by keyboard and pointer at about 375 CSS pixels; confirm there is no horizontal scrolling or console error.

**Repeat when business forms are added:**

- Confirm each real form uses the correct required fields and explicitly defined format rules.
- Submit missing and malformed business data; confirm messages explain how to correct the actual fields and are associated with the correct controls.
- Verify successful, warning, and error feedback in real workflows, including accessible announcements and sensible focus behavior.
- Confirm invalid records cannot be saved and failed validation does not corrupt existing data.

## 5. M2 — Career Knowledge Base

### CP-010 — Data structures

- Run `npm test` from the project root (requires Node.js 18 or later).
- Validate valid Career Profile and Employment History records.
- Verify empty headline, summary, skills, and responsibilities are accepted.
- Reject missing required fields, blank required strings, incorrect field types, and non-string array items.
- Reject malformed inputs and unknown properties in the construction helpers.
- Reject missing, blank, or malformed ID/timestamp metadata.
- Verify creation preserves supplied IDs and initializes `createdAt` and `updatedAt` to the supplied timestamp.
- Reject invalid UTC timestamps and calendar dates, including impossible dates such as `2025-02-30`.
- Accept current roles (`isCurrent: true`, `endDate: null`), past roles with unknown end dates (`isCurrent: false`, `endDate: null`), and past roles with known end dates.
- Reject current roles with a non-null end date and known end dates earlier than the start date.
- Confirm validation leaves its input unchanged.

### CP-011 — Profile and employment CRUD

- Automated state-layer tests (`tests/career-state.test.js`):
  - Confirm a newly created state has no profile and no employment records.
  - Create a profile and reject a second profile.
  - Update a profile while preserving its ID and `createdAt`.
  - Add multiple employment records; update one without changing others.
  - Delete one record without affecting the other records.
  - Reject invalid profile and employment data without changing state.
  - Reject updates and deletes for unknown IDs.
  - Confirm returned records and arrays cannot mutate internal state.
  - Confirm caller-supplied IDs and timestamps are used without clock access or
    random ID generation.
- UI workflows, accessibility, and responsive checks will be added when the
  Career Profile and Employment History interface is implemented.

### CP-012 — Achievement and evidence

- Model tests:
  - Require a non-empty achievement `id`.
  - Require non-empty `title` and `contribution`.
  - Accept optional `context`, `outcome`, and `potentialImpact`, including
    empty values, and verify the approved array defaults.
  - Validate `actions` as an array of strings without imposing unapproved
    constraints on individual action strings.
  - Support multiple metric records and finite numeric values, including
    positive, zero, and negative values.
  - Accept only `"measured"` or `"estimated"` metric bases.
  - Confirm `outcome` and `potentialImpact` are independent, including when
    both are populated.
  - Validate strict ISO UTC timestamps and reject `updatedAt` earlier than
    `createdAt`.
  - Accept `employmentId: null` or a non-empty string ID, and reject values
    with an invalid basic type or blank string, consistent with the model's
    identifier conventions.
  - Confirm `evidence` defaults to an array and accepts array handling without
    asserting any evidence item schema.
  - Do not invent missing metrics; the approved missing-metrics default is an
    empty `metrics` array.
- State tests:
  - Create, read, update, and delete achievements.
  - Create an achievement with no employment link and with a valid optional
    employment link.
  - Reject a non-null employment link to a nonexistent employment record
    during state-layer creation or update.
  - Delete linked employment and confirm achievements are preserved with
    `employmentId: null`.
  - Compare each affected achievement before and after employment deletion;
    every field and value remains unchanged except `employmentId`, which is
    set to `null`. Under CP-013, a linked `verified` achievement also resets
    to `unverified` while preserving its timestamps and other content.
  - Confirm achievement content and unrelated employment and achievement
    records remain unchanged by updates or deletion.
- Verification and approval workflows are CP-013, not CP-012. Evidence item
  structure and item-level validation remain open and are not asserted here.

### CP-013 — Verification

- Model and state tests:
  - Confirm a new achievement defaults to `verificationStatus: "unverified"`.
  - Accept only `"unverified"`, `"needs_confirmation"`, and `"verified"`;
    reject invalid status values and types without changing state.
  - Confirm the user-controlled status update can set each supported status;
    status is not inferred automatically.
  - Confirm evidence is optional and evidence presence or absence does not
    change verification status. Keep evidence items open and unvalidated.
  - Confirm a metric's `"measured"` or `"estimated"` basis does not determine
    verification status.
  - Confirm content updates compare normalized editable content, excluding
    `id`, `createdAt`, `updatedAt`, and `verificationStatus`; arrays are
    order-sensitive, plain-object key ordering is insignificant, and
    primitives use `Object.is` equality.
  - Confirm a verified achievement resets to `"unverified"` only when
    normalized content changes. Content changes preserve
    `"unverified"` and `"needs_confirmation"`.
  - Confirm an unchanged content save preserves verification status while
    applying the caller-supplied `updatedAt`; changed-content saves also use
    the caller-supplied timestamp.
  - Confirm deliberate status changes use an operation separate from content
    updates and apply the caller-supplied timestamp. Invalid statuses and
    unknown IDs must leave state unchanged.
  - Confirm employment deletion unlinks associated achievements and resets
    linked `"verified"` achievements to `"unverified"` while preserving
    `createdAt`, `updatedAt`, and all other content.
  - Confirm reading or rendering an achievement does not change its status.
  - Confirm verification remains separate from approval. CP-013 does not
    introduce or modify draft approval behavior. Future draft approval
    workflows must not implicitly change achievement verification status.
  - Confirm existing achievement create, read, update, delete, employment-link,
    and employment-deletion-unlink behavior continues to pass.
  - Confirm invalid updates leave the achievement unchanged.
- Manual UI checks:
  - Verify the status applies to the achievement as a whole and the meanings
    of all three statuses are understandable without relying on color.
  - Deliberately change status, then edit verified content and confirm it
    returns to `unverified`; merely opening or viewing the achievement leaves
    the status unchanged.
- Drafting warnings for unsupported claims are deferred to CP-030/CP-034.
  Job-fit scoring treatment of unverified achievements is deferred to CP-023.

### CP-014 — Persistence and recovery

- Current implementation baseline is snapshot v4. Restore a valid v4
  envelope before rendering and verify `profile`, `employmentRecords`,
  `achievementRecords`, `jobs`, `requirements`, `legacyRequirements`,
  `achievementMappings`, `educationRecords`, `certificationRecords`, and
  `import.sessions`, `import.completedBatches`, and `import.importReports`.
  The new collections are containers, not complete import workflows.
- Verify compatibility migrations v1 -> v2 -> v3 -> v4, v2 -> v3 -> v4,
  and v3 -> v4. Confirm canonical/legacy Requirement classification, exact
  Employment dates converted to day-precision structured values, and new
  containers and missing provenance initialized empty. Migration loads must
  not write; a later successful save writes the complete v4 snapshot.
- Validate the envelope structure and version, complete records, duplicate
  IDs, and supported relationships. Reject invalid snapshots without
  partially restoring or normalizing records.
- Confirm each changed state mutation attempts to save the complete snapshot,
  including verification-status changes and employment-deletion updates to
  linked achievements; no-op mutations do not save.
- Reload after saving and confirm records, relationships, legacy entries,
  and verification statuses persist.
- For invalid JSON, malformed envelopes, invalid records, and unsupported
  versions, verify the original stored value is preserved, no partial restore
  occurs, and writes to that key remain disabled for the session.
- Confirm a failed initialization restore produces a persistent warning that
  stored data could not be restored and current changes will not be persisted.
- Public `restoreSnapshot()` regression coverage required (not yet implemented
  as dedicated persistence integration tests):
  - Invalid input leaves live state unchanged and performs no write.
  - An ordinary persistence write failure yields `write-failed`, preserves
    the previous stored value, and leaves the restored data in memory.
- Confirm evidence values that cannot be faithfully represented by JSON are
  rejected at the persistence boundary without modifying in-memory evidence.
- Simulate unavailable storage and failed ordinary writes. Verify successful
  in-memory mutations remain usable, the user is told changes were not
  persisted, no persistence-success feedback is shown, and the previous
  stored value remains intact.
- Verify an initial read failure disables saving for that persistence instance
  even after storage recovers. Fresh initialization can reload existing data,
  but unsaved in-memory changes are lost on reload. Verify read failures after
  successful initialization remain retryable.
- Verify historical negative zero in supported legacy Requirements remains
  readable but write-protected, unsafe integer tokens are protected before
  hydration, and unrepresentable historical dates do not overwrite stored data.
- Verify sequential checks protect data observed during those checks; do not
  claim cross-tab locking, compare-and-swap, stale-write detection, or atomic
  coordination between independent writers.
- Keep the planned import transaction scenarios separate below. Do not
  treat ordinary mutation persistence as transactional.

## 6. M3 — Jobs & Evidence-Based Fit

### CP-020 — Job CRUD

#### Automated coverage

- `tests/job-model.test.js`: validate Job construction, required and optional
  fields, source URL formats, status, timestamps, and invalid or unknown fields.
- `tests/job-ui-helpers.test.js`: verify search over company, role title,
  description, and notes; case-insensitive partial matching; empty queries;
  Active/Archived filtering combined with search; updated-time sorting with
  created-time tie-breaking; and that inputs are not mutated.
- `tests/career-state.test.js`: verify Job creation, update, archive,
  reactivate, and deletion, including deletion of the selected Job's
  Requirements and their achievement mappings while preserving Achievement
  and Employment History records.
- `tests/career-persistence.test.js` and `tests/career-storage.test.js`: verify
  Job mutations persist, v1 snapshots migrate through v2 and v3 to v4 with empty
  Jobs, Requirements, and achievement-mapping collections, v2 snapshots
  migrate through v3 to v4, and a successful mutation writes the complete v4 envelope.
- Run `npm test` to execute the automated suite.

#### Manual browser regression — pending

These browser checks have not been recorded as performed. Do not treat them as
passed until run and reported.

- Create and edit Jobs; test missing required fields, invalid source URLs, and
  optional description, source URL, and notes.
- Search each supported field; check case-insensitive and partial matches,
  surrounding whitespace, the result count, and the clear-search control.
- Switch between Active and Archived while searching; verify filtering,
  updated-time sorting with created-time tie-breaking, status-specific empty
  states, and the no-search-matches state.
- Open a Job's details and return to the list; confirm the selected filter and
  search query remain unchanged.
- Archive an active Job and reactivate an archived Job; confirm each appears
  under the corresponding filter without losing its other displayed details.
- Start deletion for an active and an archived Job. Confirm Cancel and Escape
  do not delete; confirm the warning explains the Job/Requirements/mapping
  cascade and explicitly states that Achievement and Employment History
  records remain. Confirm deletion removes the Job and returns to a correctly
  updated list.
- Reload after create, edit, archive, reactivate, and delete to check
  persistence.
- Use keyboard-only navigation to check visible focus, dialog initial focus,
  cancellation focus restoration, and post-deletion focus. Check narrow
  responsive widths, long text, horizontal overflow, and browser-console
  errors.

### CP-021 — Requirements

#### Automated coverage

- `tests/requirement-model.test.js`: verify the exact Requirement fields,
  supported categories and importance values, default category, required
  non-blank description, timestamps, rejection of unknown fields, and
  non-mutation of inputs.
- `tests/career-state.test.js`: verify Requirement CRUD, Job ownership,
  immutable fields, no-op update behavior, insertion order, detached copies,
  archived-Job management, and deletion of related mappings while preserving
  Achievement records. Also verify `legacyRequirements` survives restore,
  snapshots, and unrelated mutations without appearing in canonical CRUD
  results.
- `tests/career-storage.test.js`: verify v1 → v2 → v3 → v4, v2 → v3 → v4,
  and v3 → v4 migration, v4 loading and round trips, Requirement
  classification and duplicate-ID handling, legacy and mapping preservation,
  read-only loads, and safe
  failures for malformed Requirements and invalid envelopes.
- `tests/career-persistence.test.js`: verify v1/v2 migration restores without
  writing, later successful mutations persist the complete v4 snapshot,
  legacy entries survive persistence, and failed loads do not overwrite
  stored data or enable writes.
- No dedicated automated UI test was added.

#### Manual browser regression — completed

- Create Requirements and verify required-field validation.
- Verify user-provided descriptions render as text, not markup.
- Edit Requirements; confirm unchanged submissions preserve timestamps and
  do not cause unnecessary updates.
- Verify dirty Escape shows the discard confirmation, Continue editing
  retains values, and discard closes without saving.
- Verify delete cancellation leaves the Requirement unchanged and confirmed
  deletion removes it.
- Verify focus restoration after cancel, discard, save, and delete.
- Verify archived Jobs still allow Requirement creation, editing, and
  deletion.
- Verify navigation, keyboard interaction, and responsive layout.
- Semantic interpretation or ambiguity of Requirement descriptions is not
  validated.

### CP-022 — Evidence mapping

#### Automated coverage

- `tests/achievement-mapping-model.test.js`: verify mapping construction
  initializes `updatedAt` from caller-supplied `createdAt`; validate the exact
  fields, required values, canonical UTC timestamps, timestamp ordering,
  unknown fields, invalid values, and non-mutation of inputs.
- `tests/career-state.test.js`: verify creation requires existing Requirement
  and Achievement endpoints, rejects duplicate mapping IDs and duplicate
  Requirement–Achievement pairs atomically, supports many-to-many mappings,
  and returns detached copies in insertion order. Verify mapping deletion
  and failed mutations preserve endpoint records and do not notify.
- `tests/career-state.test.js`: verify Job, Requirement, and Achievement
  deletion cascades remove only targeted mappings and preserve unrelated
  records and surviving Achievement verification statuses.
- `tests/achievement-mapping-ui-helpers.test.js`: verify trimmed,
  case-insensitive partial title/context search, mapped-Achievement exclusion,
  Verified and Unverified grouping (including `needs_confirmation`),
  case-insensitive alphabetical ordering, empty groups, and input
  immutability. Also verify the no-Achievements, all-mapped, and no-matches
  selector states and resolved evidence grouping/counts, including orphaned
  mapping references.
- `tests/career-storage.test.js` and `tests/career-persistence.test.js`:
  verify v1 → v2 → v3 → v4 and v2 → v3 → v4 migration behavior, preservation of
  mappings present in v2 snapshots, v1's empty mapping collection, and
  persistence of restored mappings through later successful mutations.
- No dedicated automated DOM/UI test harness exists; selector dialog,
  navigation, focus, and confirmation rendering are not covered by automated
  UI tests.

#### Manual browser regression — completed

The user confirmed that the Achievement evidence/selector browser checks and
the complete Achievement deletion confirmation checklist passed.

- Verify Requirement evidence groups, resolved counts, and empty states.
- Open an Achievement from a Requirement; return to Jobs and confirm the same
  Job and Requirement context remains available.
- Open the mapping selector and verify title/context search, status grouping,
  alphabetical order, exclusion of already-mapped Achievements, and immediate
  mapping.
- With no Achievements, navigate to the Achievements workflow, create an
  Achievement, return to the same Job/Requirement, and map it.
- Unmap an Achievement and verify its evidence group and count update.
- Verify Achievement deletion confirmation for zero, one, and multiple
  mappings. Cancel and confirm deletion; confirm related Requirements and Jobs,
  unrelated Achievements, and unrelated mappings are preserved.
- Use keyboard-only interaction to verify selector search, result selection,
  Escape/Cancel behavior, dialog focus, and return focus. Check responsive
  layout and the browser console for errors.

### CP-023 and CP-024 — Scoring

#### Automated coverage

- `tests/fit-assessment-helpers.test.js`: verify empty/not-assessed and zero-
  and full-coverage results, weighted partial scores, Mandatory counts,
  verified versus unverified and `needs_confirmation` classification,
  multiple verified Achievements counting once, missing Achievement records,
  Requirements without mappings, evidence ID order and deduplication,
  four-group and deterministic secondary ordering, exact result fields,
  input validation, repeated-call determinism, and input/output immutability.
- `tests/career-state.test.js`: verify existing Job validation, live source
  data gathered through public state APIs, verified-only support, isolation
  between Jobs sharing an Achievement, and fresh results after mapping
  creation/deletion, verification changes, content edits that reset
  verification, and Requirement importance updates. The integrated Job
  matching lifecycle verifies Mandatory/Preferred weighting and
  verification-aware evidence before and after a verification change.
  Verify that Achievement deletion removes mapped evidence, Requirement
  deletion removes its mappings, and Job deletion recalculates the surviving
  Job's assessment while preserving unrelated records. Also verify failed
  mutations preserve assessment results, calculation does not notify
  subscribers or mutate source records, and snapshots do not contain
  `fitAssessments`.
- `tests/career-persistence.test.js`: verify save/reload restoration of Jobs,
  Requirements, Achievements, mappings, and verification statuses, followed
  by Fit Assessment recalculation from restored source records rather than
  persisted assessment data.
- Full automated test suite: 346 passed, 0 failed.

#### Manual browser regression — completed

The user confirmed that CP-023 Fit Assessment browser QA passed. No browser
version or test-environment details are recorded.

- Verify Jobs with no Requirements show a not-assessed state without a score;
  verify zero and partial evidence coverage.
- Verify Mandatory/Preferred weighting, Mandatory coverage, and multiple
  verified Achievements counting as support for one Requirement.
- Verify verified evidence is distinguished from `unverified` and
  `needs_confirmation` evidence, and that unverified evidence is not presented
  as supporting a Requirement.
- Create, edit, and delete Requirements; create and remove mappings; verify
  the assessment refreshes.
- Change Achievement verification, edit Achievement content so verification
  resets, and delete an Achievement; verify the assessment refreshes.
- Delete Employment History linked to verified Achievements; verify the
  resulting verification reset is reflected in the assessment.
- Navigate away from the Job detail and back to Jobs; verify the selected
  Job's assessment reflects current data.
- Verify responsive layout and keyboard/accessibility behavior.

## 7. M4 — Application Drafts & Review

Drafts and Review are planned M4 functionality; the current UI sections are
placeholders, and no Draft or Review model/workflow is implemented. Import
approval, draft approval, and Achievement verification are separate actions.

### CP-030 — CV bullet templates

- Generate a bullet only for a verified Achievement.
- Confirm a verified Achievement with contribution and outcome produces
  `- ` plus the trimmed contribution, ` — `, and the trimmed outcome.
- Confirm metrics retain stored order and use the exact format
  `name: value unit (period: PERIOD) (basis: BASIS)`, omitting blank or absent
  period values and keeping the stored basis. Valid metrics require a nonblank
  unit.
- Confirm `String(value)` is used without calculation, rounding, reordering,
  or inference.
- Confirm a verified Achievement with no outcome or metrics produces a bullet
  containing only its contribution.
- Confirm blank contributions return
  `{ status: "unavailable", reason: "insufficient_source_data" }`.
- Confirm unverified Achievements return
  `{ status: "unavailable", reason: "achievement_not_verified" }`.
- Confirm the available result identifies the source Achievement and omits
  `potentialImpact`.
- Confirm the preview exists only in memory and generation leaves the
  Achievement and persisted career data unchanged.

### CP-031 — Cover letters

- Create a cover-letter preview for an explicitly selected Job.
- Confirm Achievements begin unselected and only verified Achievements can be selected.
- Confirm all Employment History records appear in saved order.
- Confirm the five sections appear in this order:
  Opening, Relevant Professional Background, Relevant Achievements,
  Position Alignment, and Closing.
- Confirm the opening and closing use the exact issue-provided sentences.
- Confirm profile headline, summary, and skills are used; employment role,
  employer, dates, and responsibilities are used; and potentialImpact is not.
- Confirm selected metrics preserve saved order, value, unit, period, and basis.
- Confirm Position Alignment uses only selected, verified Achievements mapped
  to each Requirement and uses the exact no-supporting-evidence sentence.
- Confirm `[Not provided]` is used for empty sections and
  `[No requirements have been recorded for this Job.]` is used for Jobs without
  Requirements.
- Confirm the result is in memory, associated with the selected Job, and has
  stable ordered section keys, titles, and text.
- Confirm source career records, persisted state, and revisions remain unchanged.
- Confirm the preview disappears after reload and user data is rendered safely.

### CP-032 — Draft editing

- Validate shared Draft records for CV bullets and cover letters.
- Confirm CV bullet drafts have `jobId: null` and one source Achievement ID.
- Confirm cover-letter drafts retain the Job ID and selected verified
  Achievement IDs.
- Confirm **Save as draft** opens an unsaved editor with the default title and
  preview content and does not persist before Save.
- Confirm title trimming, blank-title rejection, and exact content preservation.
- Confirm changed saves update `updatedAt`, preserve `createdAt` and immutable
  fields, and no-op saves leave revisions unchanged.
- Confirm Save, Discard changes, and Continue editing behavior for navigation.
- Confirm failed saves preserve unsaved editor content and the saved version.
- Confirm deletion requires confirmation, cancellation preserves the draft,
  and confirmed deletion removes only that draft.
- Confirm drafts survive reload, migration, source deletion, and stale-source
  display as unavailable.
- Confirm draft-only writes advance `snapshotRevision` once and leave
  `careerRevision` unchanged.
- Confirm CP-030 and CP-031 previews remain unchanged and persist no draft
  until explicitly saved.

### CP-033 — Evidence and approval

- Confirm source references are visible.
- Confirm unverified claims are identified.
- Approve a draft explicitly.
- Edit an approved draft and verify whether reapproval is required according to the design.
- Confirm approval does not alter source verification status.

### CP-034 — Claim validation

- Test an unsupported metric.
- Test a new responsibility absent from the evidence.
- Test an unsupported employment date.
- Test a claim with incomplete evidence.
- Test a supported claim that has not been explicitly verified.
- Confirm warnings explain the issue.
- Document false positives and false negatives.

## 8. M5 — Tracking and Quality

### CP-040 — Application records

- Create an application linked to a job.
- Edit its status.
- Associate a draft.
- Test missing or deleted job references.

### CP-041 — Stages and follow-ups

- Update an application stage.
- Record and edit dates.
- Test invalid date values.
- Test overdue and future follow-ups.
- Confirm displayed status matches stored data.

### CP-042 — Search and filtering

- Search by company and role title.
- Apply one filter.
- Combine filters where supported.
- Clear filters.
- Confirm empty results are handled clearly.

### CP-043 — JSON export

- Export a dataset containing supported record types.
- Parse the output as JSON.
- Confirm the schema version exists.
- Confirm linked identifiers remain consistent.
- Confirm private test data is not accidentally included in public demo assets.

### CP-044 — JSON import

- Import a valid export.
- Import malformed JSON.
- Import missing required properties.
- Import unsupported schema versions.
- Test duplicate identifiers.
- Test broken references.
- Confirm invalid imports do not partially corrupt existing data.
- Verify merge or replacement behavior before destructive changes.

### CP-050 — Automated tests

- Run the documented test command.
- Confirm critical tests are repeatable.
- Confirm test failures are visible.
- Verify edge cases for validation and scoring.
- Avoid tests that depend on real personal data.

### CP-051 — Accessibility and responsiveness

- Navigate using the keyboard alone.
- Confirm visible focus.
- Inspect semantic headings and form labels.
- Check accessible names for interactive controls.
- Test narrow and wide viewports.
- Check zoom and text wrapping.
- Confirm reduced-motion preferences are respected where relevant.

### UX-005A — Browser navigation while dialogs are open

- In Chrome, navigate between Profile, Employment, and Achievements.
- With a clean dialog open, use Back and Forward; confirm it closes and the destination view receives focus.
- With a dirty dialog open, use Back and Forward; confirm discard confirmation appears without losing the form values.
- Choose Continue editing; confirm the original view, dialog, and entered values remain, and the URL returns to the original history entry.
- Repeat and confirm discard; confirm the destination navigation completes once and focus moves to the destination.
- Repeat Back and Forward while the discard confirmation is open; confirm the pending destination is not lost and no extra history entries are created.
- Confirm ordinary navigation without a dialog, direct hashes, unknown-hash fallback, and browser Back/Forward remain unchanged.
- Unit tests use a controlled History API fake; they do not prove native browser history behavior or screen-reader behavior.

### CP-052 — Demo data

- Confirm demo records are fictional.
- Check for personal identifiers and real private career details.
- Confirm common and edge-case states are represented.
- Confirm demo data can be restored.

### CP-053 and CP-054 — Documentation and deployment

- Follow setup instructions from a clean checkout.
- Verify documentation links.
- Compare screenshots with the current UI.
- Test the deployed version if one exists.
- Confirm no private data or API keys are published.
- Document any known deployment limitations.

## 9. M6 — AI Integration and Evaluation

### CP-060 — Contracts and schemas

- Validate well-formed model output.
- Reject malformed output.
- Test missing required fields.
- Test unexpected values.
- Confirm provider failures are handled.

### CP-061 — Job-description extraction

- Extract requirements from a clear job description.
- Test ambiguous wording.
- Test missing qualifications.
- Test irrelevant or instruction-like content in the source.
- Confirm extracted content remains editable.
- Confirm the original source remains available.
- For CV Import, separately verify that source content is untrusted, English
  and Russian are supported, and extraction produces editable candidates
  rather than directly modifying career records.

### CP-062 — Grounded generation

- Generate content from verified evidence.
- Generate content with missing evidence.
- Include a source that contains no metric.
- Confirm unsupported metrics are not accepted.
- Test contradictory source records.
- Confirm draft approval is required.

### CP-063 — Error and claim handling

- Simulate a provider timeout.
- Simulate rate limiting.
- Simulate invalid model output.
- Confirm retries are bounded.
- Confirm existing drafts remain intact.
- Confirm unsupported claims are flagged where detectable.

### CP-064 — AI evaluation set

Maintain a repeatable dataset containing:

- Straightforward supported claims.
- Claims with missing metrics.
- Unverified achievements.
- Conflicting evidence.
- Requirements absent from a job description.
- Prompt-injection-like text in untrusted source material.
- Cases where the correct response is to ask for clarification.

Record model or prompt version, expected behavior, actual result, and known limitations.

### CV-001 — CV Import & Onboarding

CV-005 through CV-016 are implemented and covered by automated tests; CV-017
adds security and regression checks (`backend/tests/test_security_qa.py`,
`tests/security-qa.test.js`). This section lists the intended coverage. Manual
browser checks are recorded in the CV-017 execution record in section 10 and
are not passed unless a result is recorded there.

#### Models, provenance, and migration

- Validate Education and Certification required fields, defaults, structured
  dates, timestamps, URL protocol/absolute-URL rules, and chronology errors
  versus warnings.
- Validate structured date formats at year, month, and day precision; reject
  impossible Gregorian dates and years outside 0001-9999; preserve `null`
  unknown dates. Test definite chronology errors and overlapping/ambiguous
  chronology warnings. Future and unusual dates remain valid without warnings
  unless they violate these validation rules; tests for future and
  unusual-date warnings are deferred until their policy is approved.
- Validate Profile, Employment, Education, Certification, and Achievement
  field-level provenance, 500-character excerpt limit, optional page,
  association statuses, stable field paths/item IDs, defensive copying,
  multiple excerpts per field, and one excerpt supporting multiple fields.
- Verify provenance deletion leaves career values and Achievement
  verification unchanged; verify deleting a career record cannot orphan its
  provenance. Verify imported Achievements remain `unverified`.
- Restore valid v1, v2, and v3 snapshots, validate each using its source
  version contract, then migrate sequentially to v4. Confirm exact legacy
  Employment date strings become day-precision structured dates, nulls
  remain null, provenance defaults empty, new collections initialize empty,
  and existing records, IDs, relationships, order, legacy Requirements,
  and mappings are preserved.
- Verify migration performs no storage write. Verify malformed historical
  snapshots and unsupported versions preserve the original stored value and
  are not partially migrated or overwritten.
- Round-trip a complete v4 snapshot, including sessions, candidates,
  decisions, idempotency markers, and minimal reports; reject invalid or
  unknown fields according to the final v4 contract.

#### Session and candidate lifecycle

- Persist and restore sessions with `id`, `status`, `sourceDocument`,
  `createdAt`, `expiresAt`, `lastActivityAt`, `currentCategory`,
  `candidates`, `reviewDecisions`, and `processingAttempts` across reloads;
  exercise all six session statuses and fixed seven-day expiry from creation,
  including activity that
  does not extend expiry.
- Verify source-document metadata includes `id`, `fileName`, `mimeType`,
  `language`, `uploadedAt`, `deleteBy`, and `status`; verify original CV
  cleanup is independent of locally persisted session metadata.
- Record separate processing attempts; retry failed extraction in the same
  session and verify already-reviewed candidates are not overwritten.
- Verify candidate `originalData` is immutable, `reviewedData` is editable,
  edits trigger revalidation, provenance retains the extracted original
  value, and supported associations change to `needs_review` after edits.
- Verify valid/warning/invalid validation states, required warning
  acknowledgement, stable validation error/warning codes, invalid-candidate
  acceptance/merge rejection, partial category approval, and at-most-once
  candidate import. Finalize the code catalog before asserting individual
  code values.
- Verify session expiry removes temporary candidates, unapproved provenance,
  and pending decisions while preserving approved career records and their
  provenance. Verify completed sessions retain only the minimal report.

#### Duplicate review and atomic import

- Verify duplicate suggestions are deterministic, explainable, advisory,
  dismissible, and include target ID, similarity signals, and possible/strong
  match levels.
- Exercise explicit add, merge, and skip decisions. Verify merge requires a
  target and per-field conflict choices, never merges automatically, and
  requires renewed review if the target changes or is deleted.
- Approve multiple candidates and categories in one transaction; verify only
  explicitly approved candidates change career state and no pending
  importable decision remains on completion.
- Instrument the storage adapter to verify a successful batch performs
  exactly one `setItem()` and publishes state only after that write succeeds.
- Fail preparation, complete-snapshot validation, serialization, and
  persistence separately. Verify each failure leaves previous in-memory
  state and stored snapshot authoritative and does not report success.
- Verify reports and idempotency markers persist in the same snapshot as
  imported records and exclude original CV content and unapproved excerpts.
- Verify same idempotency key and payload returns the original result, same
  key with different payload is rejected, and an already-imported candidate
  cannot be imported again.
- Verify stale career/session revisions and changed merge targets block the
  commit and require renewed review. Test revision increments once those
  rules are specified.
- Verify the exact payload identity and idempotency-key retention/collision
  rules once their open design questions are resolved.

#### Single-tab, backend, and browser behavior

- Simulate an external snapshot change and verify a stale commit is blocked.
  Verify unsupported single-tab coordination fails closed; do not treat
  storage-event notification as cross-tab atomicity.
- Validate upload type/size and request handling, malformed or adversarial
  CV content, prompt-injection-like text, backend errors/timeouts, bounded
  retries, and safe structured candidate output. Confirm no backend response
  bypasses client review or writes career state. Verify extraction uses a
  provider-independent adapter, OpenAI for initial real extraction
  evaluation, and backend-only provider API keys; alternative providers may
  be evaluated later.
- Verify only PDF and DOCX are accepted and that extension, MIME type, file
  signature, and size are independently checked. Test the configurable
  initial 10 MB limit and boundary values.
- Verify temporary uploads are outside the public web directory and use
  server-generated safe filenames. For CV-009, verify request-scoped cleanup
  after successful processing and request failures. Do not expect cleanup
  after abrupt process termination or a 24-hour deletion guarantee; durable
  expiry cleanup is covered by CV-016.
- Verify CV content cannot trigger tool execution, including prompt-injection-
  like instructions. Confirm logs exclude CV contents, personal data, API
  keys, and full sensitive prompts, and client-visible errors are sanitized.
- Verify scanned and empty PDFs are detected and reported unsupported; no OCR
  processing is performed.
- Verify local development can run without multi-user authentication, while
  any public-hosting configuration requires authentication, rate limiting,
  HTTPS, restrictive CORS, and provider privacy review.
- Use synthetic CV data only for tests. Live-provider testing is out of scope
  for CV-017; extraction tests use fake adapters and no API keys.
- CV-016: Verify cleanup is opportunistic and runs only when the relevant app
  next starts. Seven days is an approval-validity boundary, not a deletion
  deadline. Backend orphaned temporary files become eligible for deletion at
  24 hours and are swept at a later backend startup; there is no deletion
  promise while the app or browser is closed. Request-scoped deletion
  failures are never reported as successful extraction.
- Verify source excerpts display safely as text, are not editable, respect
  the 500-character limit, and can be permanently deleted without changing
  career values or verification.
- Manual browser regression: upload one CV, review categories, edit a
  candidate, acknowledge warnings, inspect excerpts, dismiss/resolve
  duplicate suggestions, explicitly add/merge/skip, partially approve,
  reload and resume a session, and confirm only approved records are
  imported.
- Manual browser regression: verify keyboard use, focus, accessible status
  feedback, responsive layout, session expiry behavior, and distinction
  between import approval, Achievement verification, and future draft
  approval.

## 10. Test Execution Record

For each execution, record:

- Date.
- Build or commit identifier.
- Task ID.
- Test scenario.
- Expected result.
- Actual result.
- Pass, fail, or blocked status.
- Defect or follow-up issue.

Do not mark a test as passed without executing it.

### UX-005B–UX-005E — Completed UX refinement verification

- Date: Not recorded in the supplied verification results.
- Task IDs: UX-005B, UX-005C, UX-005D, and UX-005E.

#### UX-005B — Contrast verification

- Chrome browser verification: 7/7 passed.
- Verified welcome-gradient and muted-text readability, translucent top-bar
  breadcrumb readability, input/date/select boundaries, keyboard focus
  visibility, focus indicators in editor and discard-confirmation states, and
  responsive and zoom behavior.
- Contrast CSS changes were committed as `6f2109a`
  (`fix: improve text and focus contrast`).

#### UX-005C — Responsive and visual usability

- Chrome browser verification: 7/7 passed.
- Verified Profile, Employment, and Achievements on desktop, tablet, and
  mobile; no overflow or inaccessible controls at 320px and 375px; 200% zoom;
  breakpoint transitions; and direct hash navigation, active navigation, and
  mobile navigation after resizing.

#### UX-005D — Keyboard-only regression

- Chrome browser verification: 8/8 passed.
- Verified navigation; Profile, Employment, and Achievement CRUD; validation
  and first-invalid-field focus; dirty-dialog confirmation; notification
  dismissal; and focus restoration.

#### UX-005E — Persistence and recovery

- Chrome Incognito browser verification:
  - Clean-session persistence and reload: 6/6 passed.
  - Malformed JSON: the original corrupt value was preserved and a warning
    displayed.
  - Unsupported version 999: the original value and all data sections were
    preserved and a warning displayed.
  - Valid version-1 state restored successfully.
  - Simulated `Storage.prototype.setItem` failures for Profile, Employment,
    and Achievement: 3/3 passed. In-memory mutations remained visible, and a
    separate persistence warning appeared alongside ordinary operation
    notifications.
  - After restoring the storage method, a later successful mutation saved the
    complete current state; reload restored all changes.

#### Final automated regression

- `npm test`: 195 passed, 0 failed.
- `node --check` passed for `src/js/app.js`, `src/js/dialogs.js`,
  `src/js/navigation.js`, and `src/js/notifications.js`.
- `git diff --check` passed.
- The working tree was clean at final regression time. The final regression's
  commit identifier was not recorded in the supplied results.

### CP-021 — Requirement model, persistence, and UI verification

- Date: Not recorded in the supplied verification results.
- Task: CP-021.
- Automated regression: `npm test` — 279 passed, 0 failed.
- `node --check src/js/app.js` passed.
- `git diff --check` passed.
- Manual browser regression passed for Requirement creation and validation,
  safe text rendering, editing and no-op timestamp stability, dirty Escape and
  Continue editing, discard, delete cancel/confirm, focus restoration,
  archived Jobs, navigation, keyboard use, and responsive layout.
- No dedicated automated UI test was added.

#### Assistive-technology limitation

- Screen-reader testing was not performed because a screen reader was
  unavailable. Semantic markup, keyboard behavior, visible focus, and
  browser-based accessibility checks were performed, but this is not full
  assistive-technology verification.

### CV-017 — CV Import security, regression and browser QA

- Task: CV-017 (GitHub issue #61). Status: **complete**; all required checks
  are complete. Edge/InPrivate remains Not run and is not required. This does
  not claim Edge or cross-browser verification.
- Base commit: `2fe2171` plus the uncommitted CV-017 test and documentation
  changes.
- Current commit at this record: `2fe2171` (`Implement session and temporary-file cleanup`).
- Results reported: 2026-12-03. Manual results below were provided by the
  maintainer and were not independently repeated for this documentation update.
- Environment: Windows 11 Pro (10.0.26200); Node v26.8.1; Python 3.14.7 in
  `.venv` (pip 26.2.1). Python 3.11 was not run for this record. Chrome
  Incognito was used; its exact version was not included in the reported
  results. Edge/InPrivate was Not run.
- Synthetic data only; fake adapters; no live provider, real CV or API key.

#### Automated results

| Command | Result |
| --- | --- |
| `npm test` (before the warning-feedback fix) | 656 passed, 0 failed, 0 skipped |
| `.\.venv\Scripts\python.exe -W error -m pytest backend\tests` | 146 passed, 1 skipped |
| `.\.venv\Scripts\python.exe -m pip check` | No broken requirements found |
| `git diff --check` | No whitespace errors |
| `node --test tests\security-qa.test.js` | 9 passed |
| `.\.venv\Scripts\python.exe -W error -m pytest backend\tests\test_security_qa.py` | 29 passed |
| `node --test tests\cv-review.test.js` (after the warning-feedback fix) | 31 passed, 0 failed, 0 skipped |

The skipped backend test is the symlink test; symlink creation is unavailable
on this Windows host, so symlink behavior is unverified here.

The full JavaScript and Python suites, `pip check`, and `git diff --check`
were not rerun after the warning-feedback fix.

New automated coverage: negative upload matrix (empty, spoofed, truncated,
wrong extension/MIME, encrypted, scanned, empty-text, unsupported language)
with sanitized error bodies, no filename/content in logs and no leftover temp
files; oversized upload; prompt-injection handling through a fake generator
(untrusted text kept out of instructions, extra/privileged fields rejected,
no injected verification or evidence); static scans for committed credentials
and provider endpoints; and a client-side guard against logging, URL, HTML,
direct-storage and network sinks in the CV modules.

#### Manual browser checks (maintainer-reported)

| Check | Chrome Incognito | Edge/InPrivate |
| --- | --- | --- |
| Synthetic PDF/DOCX text extraction and preview; browser storage unchanged | Passed | Not run |
| Seeded candidate review and editing | Passed | Not run |
| Warning acknowledgement | Passed after fix | Not run |
| Duplicate dismissal and merge decisions | Passed | Not run |
| Mixed import; saved report available after reload | Passed | Not run |
| All-skip import | Passed | Not run |
| Expiry cleanup | Passed | Not run |
| Two-tab startup smoke check | Passed | Not run |
| Web Locks contention; one queued request observed | Passed | Not run |
| Stale-target rejection and recovery | Passed | Not run |
| Stale-career-revision rejection and recovery | Passed | Not run |
| 320px viewport and page widths both 320px; no horizontal overflow; controls fit | Passed | Not run |
| Keyboard focus | Passed | Not run |
| Windows Narrator status announcements | Passed | Not run |
| Backend-unavailable upload message; storage comparison returned `true` | Passed | Not run |
| Insecure-context persistence warning | Not run | Not run |
| No JavaScript errors; no CV content in URL or Console | Passed | Not run |

Chrome results above were reported as passed for the listed checks. Edge remains
Not run and is not required for CV-017; no Edge or cross-browser pass is
claimed. Insecure-context testing remains Not run and is not applicable on
localhost, which browsers treat as a secure context. Other browsers are
untested. Checks not explicitly reported as passed remain Not run.

#### Manual backend orphan-file startup sweep (maintainer-reported)

- Result: **Passed**. The sweep removed the eligible 25-hour-old synthetic
  file and preserved the recent matching file and unrelated file. The
  unique test directory was removed afterward.
- The backend sweep is an independent server-startup check, not a browser
  matrix result. Its 24-hour age remains an eligibility threshold for a
  future startup, not a deletion deadline.

#### Manual QA setup and exact procedures

Run each browser check independently in a fresh disposable browser profile.
Start the frontend and backend in **two separate PowerShell windows**, both
from the repository root. Leave each server running in its own window during
the browser checks.

PowerShell window 1 — frontend:

```powershell
py -m http.server 8000 --bind 127.0.0.1
```

PowerShell window 2 — backend:

```powershell
.\.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8001 --no-access-log
```

Use `http://localhost:8000/index.html` consistently. `localhost` and
`127.0.0.1` are different origins and do not share local storage or Web Locks.
Do not use real CVs or profile data.

**A. Upload preview only**

1. In a fresh profile, open CV Import and upload a synthetic PDF and a
   synthetic DOCX separately. Include the exact text marker
   `CV017-SYNTHETIC-FULLTEXT-MARKER` in the extractable text of **both** files.
2. Confirm each upload shows a preview only. It must not create review
   candidates or a review session. Before each upload, save the current
   `careerpilot.state` value in the DevTools console without printing it:

   ```javascript
   window.__cv017SnapshotBefore = localStorage.getItem("careerpilot.state");
   ```

   After that upload completes, run:

   ```javascript
   (function () {
     var snapshotAfter = localStorage.getItem("careerpilot.state");
     var parsedAfter = snapshotAfter === null ? null : JSON.parse(snapshotAfter);
     return {
       snapshotUnchanged: snapshotAfter === window.__cv017SnapshotBefore,
       reviewSessionCount: parsedAfter && parsedAfter.import
         ? parsedAfter.import.sessions.length : 0,
       syntheticFullTextMarkerPersisted: snapshotAfter !== null
         && snapshotAfter.includes("CV017-SYNTHETIC-FULLTEXT-MARKER")
     };
   })()
   ```

   Confirm the snapshot is unchanged, there are no review sessions, and the
   marker was not persisted. Repeat the before/after snippets separately for
   the other file. The snippets use a window property and a function scope, so
   they can be run repeatedly in the same DevTools Console without
   `const` redeclaration errors. They print only booleans and a count, never
   CV text or the snapshot.
3. Confirm the URL and console contain no CV content.

**B. Seeded review, warning acknowledgement, and import**

The seed generator is intentionally kept outside the repository at
`%TEMP%\cv-seed\make-seed.mjs`; it imports the current state APIs and generates
only synthetic values. Only use it in a **fresh disposable browser profile**
because seeding overwrites `careerpilot.state` for the current origin. Do not
seed your normal profile. From the repository root, regenerate the snapshot
and copy its JSON:

```powershell
node "$env:TEMP\cv-seed\make-seed.mjs" (Get-Location).Path "$env:TEMP\cv-seed\seed.json"
Get-Content "$env:TEMP\cv-seed\seed.json" -Raw | Set-Clipboard
```

In that disposable profile, open DevTools Console on
`http://localhost:8000/index.html`. Type this prefix and do not press Enter
yet:

```javascript
localStorage.setItem("careerpilot.state", JSON.stringify(
```

Paste the JSON from the clipboard immediately after the opening parenthesis,
then type `));` and press Enter. This passes the parsed JSON object to
`JSON.stringify` and stores it as the app snapshot. Do not paste the seed into
any profile other than the fresh disposable profile. Reload and open CV
Review, then select `seed-review`. The seed contains six
candidates, one per category, plus existing synthetic Profile and Employment
records. The Employment candidate `c-employment` intentionally has an empty
`responsibilities` array. The canonical candidate validator recomputes its
finding through `addImportCandidates`; it produces warning
`empty_responsibilities` ("No values were extracted for 'responsibilities'.").
The review controller has been exercised against this seeded snapshot and
renders that warning, the source excerpt, and the warning-acknowledgement
checkbox. In Chrome Incognito, clicking **Add** before acknowledgement left
the candidate pending and created no decision, but showed no status feedback.
After the fix, Chrome Incognito Add and Merge attempts without acknowledgement
each displayed an accessible acknowledgement message and saved neither a
decision nor a receipt. After acknowledgement, Add accepted the candidate and
Merge merged it. Both post-fix checks passed.

1. Select **Employment (1)**, then **Candidate 1: pending**. Confirm the
   warning and checkbox appear. Try **Add** before checking the box and confirm
   an accessible alert explains that warnings must be acknowledged first; the
   candidate must remain pending with no decision or receipt saved. Then
   acknowledge and add the candidate.
2. Reseed a fresh synthetic session for the Merge check. Choose an existing
   Employment target and resolve any required field choices. Try **Save merge
   decision** before acknowledging; confirm the accessible alert appears and
   no decision or receipt is saved. Acknowledge the warning, save the merge,
   and confirm the candidate is merged.
3. Review all six categories. Edit one candidate and confirm its prior
   decision is invalidated. Review excerpts, the profile duplicate suggestion,
   dismissal, and explicit add/merge/skip choices. For Profile merge, choose
   `Alex Synthetic (seed-profile)` and explicitly choose each displayed
   differing field.
4. Confirm partial decisions cannot import. Complete every decision, inspect
   the add/merge/skip summary, confirm import, then verify the completed report
   remains available after reload.
5. The seed includes `seed-expired`; startup cleanup should purge it. The seed
   does not include a completed import report or approval receipt.

**C. Two-tab startup cleanup (same profile and origin)**

1. In one browser profile, open two tabs to
   `http://localhost:8000/index.html` before seeding. Keep both tabs in that
   same profile and on that exact origin. Do not use separate profiles or
   separate Incognito windows.
2. Seed once in Tab A using procedure B. Do not seed Tab B independently.
   Record `careerRevision` and `snapshotRevision` from
   `JSON.parse(localStorage["careerpilot.state"])`.
3. In Tab A's DevTools Console, create one shared future timestamp:

   ```javascript
   localStorage.setItem("__cv017_reload_at", String(Date.now() + 15000));
   ```

   In each tab's console, schedule its reload against that same timestamp:

   ```javascript
   const at = Number(localStorage.getItem("__cv017_reload_at"));
   setTimeout(() => location.reload(), Math.max(0, at - Date.now()));
   ```

4. After both tabs finish startup, verify in either console:

   ```javascript
   const s = JSON.parse(localStorage["careerpilot.state"]);
   ({ careerRevision: s.careerRevision, snapshotRevision: s.snapshotRevision,
      sessions: s.import.sessions.map(x => `${x.id}:${x.status}`) })
   ```

   Confirm `seed-expired` is absent, `seed-review` remains,
   `careerRevision` is unchanged, and there is no partial state or runtime
   error. Reload again and confirm cleanup is idempotent.
5. This simultaneous-reload check exercises both tabs against shared storage
   and Web Locks, but **does not by itself prove lock contention**.
   Remove the temporary scheduling key after both tabs have reloaded:

   ```javascript
   localStorage.removeItem("__cv017_reload_at");
   ```

`http://localhost` is treated as a secure context by browsers. Therefore, the
insecure-context persistence warning check is **Not run** with these local
server instructions; do not mark it passed based on testing localhost.

**Optional observed lock-contention check**

1. With both tabs still open at the same origin, regenerate and seed once more.
2. In Tab A's DevTools Console, hold the actual application lock:

   ```javascript
   window.__releaseCareerPilotLock = null;
   window.__careerPilotLockHeld = navigator.locks.request(
     "careerpilot.snapshot", { mode: "exclusive" },
     () => new Promise(resolve => { window.__releaseCareerPilotLock = resolve; })
   );
   ```

   Wait until this expression returns a function:

   ```javascript
   typeof window.__releaseCareerPilotLock
   ```

3. Reload Tab B only. While its startup cleanup is waiting, run in Tab A:

   ```javascript
   (await navigator.locks.query()).pending.map(lock => lock.name)
   ```

   Record contention only if the result actually includes
   `careerpilot.snapshot`. If no pending request appears, record this
   contention check as Not run / inconclusive; do not infer contention.
4. Release the held lock in Tab A:

   ```javascript
   window.__releaseCareerPilotLock()
   ```

   Confirm Tab B finishes startup. Reload Tab A afterwards and verify the
   same cleanup invariants. This explicit held-lock procedure, unlike
   simultaneous reloads alone, observes a pending same-name lock request.

**D. Stale merge target and career revision**

Use a fresh seeded snapshot for each scenario. In Tab A, open CV Review,
select `seed-review`, choose the Profile candidate, select merge target
`Alex Synthetic (seed-profile)`, and display the comparison. Do not save the
merge decision yet. The candidate and comparison contain synthetic values
only.

1. **Changed target:** After seeding, reload Tab B so it loads that snapshot.
   In Tab B, open Career Profile, choose **Edit Profile**, change the headline,
   and submit **Save profile**. Return to Tab A and choose all required merge
   field choices, then select **Save merge decision**. It must reject the stale
   comparison, refresh it, and require renewed review and confirmation.
   Confirm the refreshed values/choices before saving again.
2. **Changed career revision, unchanged selected target:** Re-seed in a
   disposable profile and repeat the comparison in Tab A. After seeding,
   reload Tab B so it loads that snapshot before editing. In Tab B, edit the
   existing Employment record `seed-employment` from the Employment section,
   change its role or responsibility, and submit **Save employment**, leaving
   the Profile unchanged. Return to Tab A and save the Profile merge
   decision. It must reject because the displayed career revision is stale,
   refresh the comparison, and require renewed review and confirmation.
3. Record the exact stale message and whether the refreshed decision can be
   saved. The maintainer reported both stale-target and stale-revision
   rejection/recovery as passed in Chrome Incognito; Edge remains Not run.
   If the UI does not expose the named target/edit controls as described,
   stop and report the observed UI rather than changing storage directly or
   bypassing the state API.

Both stale scenarios use separate fresh snapshots; reload Tab A after seeding
before opening CV Review.

**E. Backend orphan-file startup sweep (manual result: Passed, maintainer-reported)**

For a repeat or audit, run this in the PowerShell window that will start the
backend. The reported check removed only the eligible synthetic file and
preserved the recent matching file and unrelated file in a unique temporary
directory, which was removed afterward. The procedure creates a new
GUID-named directory and aborts if that exact path already exists; it never
pre-deletes or reuses a fixed directory. The backend's default
`%TEMP%\careerpilot` directory is left untouched. Save and restore the
previous process-scoped `CAREERPILOT_TEMP_DIR` value.

```powershell
$previousTempDir = [Environment]::GetEnvironmentVariable("CAREERPILOT_TEMP_DIR", "Process")
$runId = [guid]::NewGuid().ToString("N")
$runRoot = Join-Path $env:TEMP "careerpilot-orphan-qa-$runId"
$defaultRoot = Join-Path $env:TEMP "careerpilot"
if (Test-Path -LiteralPath $runRoot) { throw "Generated test directory already exists; aborting." }
if ([IO.Path]::GetFullPath($runRoot) -ieq [IO.Path]::GetFullPath($defaultRoot)) { throw "Refusing to use the application default temp directory." }
New-Item -ItemType Directory -Path $runRoot | Out-Null
function New-SyntheticTempFile($name, $hoursOld) {
  $path = Join-Path $runRoot $name
  [IO.File]::WriteAllText($path, "synthetic")
  (Get-Item -LiteralPath $path).LastWriteTime = (Get-Date).AddHours(-$hoursOld)
}
New-SyntheticTempFile (("a" * 64) + ".tmp") 25
New-SyntheticTempFile (("b" * 64) + ".tmp") 23
New-SyntheticTempFile "notes.txt" 25
$env:CAREERPILOT_TEMP_DIR = $runRoot
$runRoot
.\.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8002 --no-access-log
```

After startup completes, stop Uvicorn with Ctrl+C. Inspect the printed
`$runRoot` directory: only the 25-hour-old matching `a...a.tmp` file should
have been removed; the 23-hour-old matching file and old `notes.txt` should
remain. The sweep is opportunistic at startup; 24 hours is an eligibility
threshold, not a deletion deadline. This command uses only synthetic content.

After stopping the server, restore the previous environment value and remove
only the exact GUID directory created above:

```powershell
if ($null -eq $previousTempDir) {
  Remove-Item Env:CAREERPILOT_TEMP_DIR -ErrorAction SilentlyContinue
} else {
  $env:CAREERPILOT_TEMP_DIR = $previousTempDir
}
$expectedRunRoot = Join-Path $env:TEMP "careerpilot-orphan-qa-$runId"
$separatorChars = [char[]]@('\', '/')
$resolvedTempRoot = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $env:TEMP).Path).TrimEnd($separatorChars)
$resolvedRunRoot = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $runRoot).Path).TrimEnd($separatorChars)
$resolvedRunParent = [IO.Path]::GetDirectoryName($resolvedRunRoot).TrimEnd($separatorChars)
$runFolderName = [IO.Path]::GetFileName($resolvedRunRoot)
if ($resolvedRunParent -ine $resolvedTempRoot) { throw "Run directory is not directly under TEMP; refusing cleanup." }
if ($runFolderName -cnotmatch '^careerpilot-orphan-qa-[0-9a-f]{32}$') { throw "Run directory name is not a generated GUID folder; refusing cleanup." }
if ($resolvedRunRoot -ine [IO.Path]::GetFullPath($expectedRunRoot).TrimEnd($separatorChars)) { throw "Run directory no longer matches its generated path; refusing cleanup." }
if (Test-Path -LiteralPath $resolvedRunRoot) { Remove-Item -LiteralPath $resolvedRunRoot -Recurse -Force }
```

**F. Windows Narrator status announcements (manual result: Passed in Chrome Incognito, maintainer-reported)**

Use the synthetic `seed-review` session in the disposable browser profile.
On Windows, press **Ctrl+Windows+Enter** to start Narrator. Use **Tab** and
**Enter** to navigate to CV Review and perform a review action, such as saving
an edit or a candidate decision. Listen for announcements of the candidate
status and the resulting save/decision feedback. The maintainer reported the
keyboard-focus and Narrator checks as passed in Chrome Incognito; no specific
announcement transcript was supplied. Press **Ctrl+Windows+Enter** again to
stop Narrator. Edge/InPrivate Narrator verification remains Not run.

#### Known limitations

- The two-tab startup and observed Web Locks contention checks were reported
  as passed manually in Chrome Incognito; they are not automated browser
  tests. Edge/InPrivate remains Not run.
- The backend orphan sweep was manually exercised in a unique synthetic
  temporary directory; cleanup remains opportunistic at a later application
  startup and is not guaranteed while the application is closed.
- CORS is not authentication; local development only.
- No live-provider testing. Windows Narrator was reported as tested in Chrome;
  other browsers and screen readers remain untested.

#### Defects

- None found by the automated checks added for CV-017.
- The previously observed warning-acknowledgement feedback gap is fixed in the
  UI: blocked Add and Merge attempts now show an inline accessible alert.
  Focused regression tests verify that neither a decision nor receipt is saved
  before acknowledgement and that each action succeeds after acknowledgement.
  The maintainer reported the post-fix Chrome Incognito checks as passed.
  Edge remains Not run and is not required for CV-017.
- Follow-up: the GitHub issue #61 body is stale relative to the approved
  wording and needs a maintainer update.

## 11. Release Readiness

A release should not be considered ready until:

- Critical workflows have been tested.
- No unresolved data-loss defect is known.
- Validation and import/export behavior are verified.
- Responsive and accessibility checks are complete.
- Known limitations are documented.
- The demo contains no private data.
- AI features, when introduced, pass the agreed factual-grounding evaluations.
