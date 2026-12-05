# CareerPilot — Technical Design

## 1. Purpose

This document separates the verified current implementation from the approved
CV Import target design. Target behavior is not implemented unless explicitly
identified as current implementation.

## 2. Architectural Principles

- Begin with vanilla HTML, CSS, and JavaScript.
- Prefer small modules and straightforward data flow.
- Keep business rules separate from interface rendering.
- Validate user input and imported data.
- Keep career claims linked to source records where possible.
- Keep career-data workflows independent of provider credentials; CV Import
  uses the approved backend LLM adapter described in Section 16.
- Avoid unnecessary dependencies and infrastructure.
- Keep secrets out of browser-side code.

## 3. Proposed Repository Structure

```text
careerpilot/
├── docs/
│   ├── PRODUCT_VISION.md
│   ├── PRD.md
│   ├── USER_STORIES.md
│   ├── ROADMAP.md
│   ├── TECHNICAL_DESIGN.md
│   ├── AI_GUARDRAILS.md
│   ├── TEST_PLAN.md
│   └── DECISIONS.md
├── tests/
│   ├── career-model.test.js
│   ├── achievement-model.test.js
│   ├── job-model.test.js
│   └── job-ui-helpers.test.js
├── src/
│   ├── css/
│   │   └── styles.css
│   └── js/
│       ├── app.js
│       ├── achievement-model.js
│       ├── career-model.js
│       ├── career-state.js
│       ├── job-model.js
│       └── job-ui-helpers.js
├── index.html
├── README.md
└── .gitignore
```

Additional JavaScript modules and test files may be introduced as the
implementation grows. The structure above highlights the current career and
Job modules; it is not an exhaustive listing of every repository file.

## 4. Initial Technology Stack

| Area | Initial approach |
| --- | --- |
| Markup | Semantic HTML |
| Styling | CSS with responsive layouts |
| Application logic | Vanilla JavaScript |
| Navigation | Client-side view switching |
| Initial routing | URL hash, if retained from the shell implementation |
| Persistence | Browser `localStorage` with a version-7 JSON envelope; supported historical data is migrated on load |
| Data interchange | Versioned JSON |
| Testing | Node.js built-in test runner (`npm test`) for automated tests; browser checks for UI behavior |
| AI | Current app has no provider integration; CV Import target uses a provider-independent adapter with OpenAI for initial real extraction evaluation |

No frontend framework or build system is required for the initial static application unless a documented decision changes this approach.

This table records the current implementation baseline. The approved CV
Import target adds the backend processing boundary described in Section 16;
that workflow is not part of the current v7 persistence implementation.

## 5. Application Layers

### 5.1 Presentation layer

Responsibilities:

- Render navigation and section content.
- Display forms, lists, empty states, and status messages.
- Reflect application state.
- Support responsive layouts and accessible interaction.

The presentation layer should not contain complex scoring or evidence-validation rules.

### 5.2 Application logic

Responsibilities:

- Coordinate user actions.
- Validate data before saving.
- Update records.
- Control navigation.
- Connect UI events to data and business rules.

`src/js/career-state.js` provides the shared in-memory state factory for the
Career Profile, Employment History, Achievements, Jobs, and Requirements. It
uses the corresponding model constructors and validators, accepts IDs and
timestamps from its caller where needed, returns copies so callers cannot
mutate its internal state, and exposes mutation operations used by the UI.
Requirement operations validate Job ownership, preserve immutable fields, and
leave state unchanged for no-op updates. Requirement deletion also removes
associated Achievement mappings while preserving Achievement records. The
state module also owns Achievement Mapping CRUD and deletion cascades; it is
independent of the DOM and browser storage.
`src/js/career-persistence.js` restores and validates the complete snapshot
before rendering and saves after successful state mutations.

`src/js/job-ui-helpers.js` contains pure Job-list transformations used by the
presentation layer: search matching, status filtering, and sorting. It does
not own Job domain rules, state mutation, or persistence.

### 5.3 Domain logic

Responsibilities:

- Construct and validate career, achievement, and job records.
- Implement achievement construction and validation in
  `src/js/achievement-model.js`.
- Implement Job construction and validation in `src/js/job-model.js`.
- Implement Requirement construction and validation in
  `src/js/requirement-model.js`.
- Manage Requirement–Achievement mappings.
- Calculate deterministic fit scores.
- Build template-based drafts.
- Detect known unsupported or unverified claims.
- Validate import and export structures.

Model functions are tested independently of the UI. Job-list search,
filtering, and sorting are UI transformations implemented separately in
`src/js/job-ui-helpers.js`; they do not implement requirement management or
fit assessment. Requirement management is implemented in the Job detail UI.

### 5.4 Persistence layer

Responsibilities:

- Load and save supported records.
- Handle missing, invalid, or incompatible stored data.
- Version stored data where appropriate.
- Report failures without silently discarding data.

The current implementation uses browser `localStorage` and one version-7 JSON
envelope. Persistence remains separate from the model and state contracts.
Storage limitations and failures must be explained to users.

## 6. Career Data Model

The Career Profile and Employment History examples below describe the original
CP-010 contract. Current v7 snapshots add provenance arrays and use structured
Employment dates, as described in Sections 10 and 16.1.
All listed properties are required. Empty values are allowed only where shown.
The model helpers in `src/js/career-model.js` validate these records without
accessing the DOM, storage, the clock, or random ID generation.

### Career profile

```js
{
  id: "profile-id",
  fullName: "",
  headline: "",
  summary: "",
  skills: [],
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

- `id` and `fullName` are non-empty strings.
- `headline` and `summary` are strings; an empty string is allowed.
- `skills` is an array of strings; an empty array is allowed.
- `createdAt` and `updatedAt` are valid timestamps in the exact
  `YYYY-MM-DDTHH:mm:ss.sssZ` format produced by `Date.prototype.toISOString()`.
  Numeric timezone offsets, missing milliseconds, and other fractional-second
  widths are not accepted.
- `updatedAt` must not be earlier than `createdAt`.
- Creation receives an ID and timestamp from its caller and initializes both
  timestamps from that creation timestamp. Editing behavior belongs to CP-011.

### Employment History record

```js
{
  id: "employment-id",
  employer: "",
  roleTitle: "",
  startDate: "2020-01-01",
  endDate: null,
  isCurrent: true,
  responsibilities: [],
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

- `id`, `employer`, and `roleTitle` are non-empty strings.
- `startDate` is a valid calendar date in `YYYY-MM-DD` form.
- `endDate` is either a valid calendar date in `YYYY-MM-DD` form or `null`.
- `isCurrent` is a boolean. Current roles require `endDate: null`; past roles
  may also have `endDate: null` when their end date is unknown.
- A known end date cannot be earlier than the start date.
- `responsibilities` is an array of strings; an empty array is allowed.
- `createdAt` and `updatedAt` are valid timestamps in the exact
  `YYYY-MM-DDTHH:mm:ss.sssZ` format produced by `Date.prototype.toISOString()`.
  Numeric timezone offsets, missing milliseconds, and other fractional-second
  widths are not accepted.
- `updatedAt` must not be earlier than `createdAt`.
- Creation receives an ID and timestamp from its caller and initializes both
  timestamps from that creation timestamp. Editing behavior belongs to CP-011.
- Date values are calendar dates, not timestamps.

The validators return `{ valid, errors }`; each error identifies a `field` and
explains the problem in `message`. Constructors throw a `TypeError` with an
`errors` array when input or metadata is invalid. Non-object inputs are reported
at `input` or `record`; omitted required properties, incorrect types, blank
required strings, and unknown properties are reported by field. Constructors
require all user-provided fields and reject unknown fields rather than silently
dropping them. Invalid calendar dates, invalid UTC timestamps, and inconsistent
employment dates are rejected. Validation does not mutate its input.
Verification and approval fields are intentionally outside these CP-010
records. CP-013 verification status applies to the CP-012 Achievement record;
approval remains a separate concept.

### Achievement record (CP-012 contract, extended by CP-013)

```js
{
  id: "achievement-id",
  title: "",
  context: "",
  contribution: "",
  actions: [],
  outcome: "",
  potentialImpact: "",
  metrics: [
    {
      name: "",
      value: 0,
      unit: "",
      basis: "measured"
    }
  ],
  evidence: [],
  employmentId: null,
  verificationStatus: "unverified",
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

- `id` is a non-empty string. `title` and `contribution` are required and
  non-empty.
- `context`, `outcome`, and `potentialImpact` are optional strings; empty
  values are allowed. Whether omitted optional strings remain omitted or
  default to empty strings is not specified.
- `actions`, `metrics`, and `evidence` are arrays that default to `[]`.
  `actions` contains strings. Whether individual action strings may be empty is
  not specified.
- `outcome` describes an actual result. `potentialImpact` describes an
  expected, estimated, or possible benefit. They are independent and may both
  contain values.
- Multiple metrics are supported. Each metric has a name, a finite JavaScript
  numeric value, a unit, an optional period, and a `basis` of `"measured"` or
  `"estimated"`. Positive, zero, and negative values are allowed. Whether
  names or units must be non-empty, and whether an empty period is allowed,
  remain unspecified. A measured metric is not automatically verified.
- Evidence means supporting information that helps substantiate an
  achievement. `evidence` is an array defaulting to `[]`; its item structure
  and item-level validation remain open. No source format, upload, or storage
  integration is defined.
- `employmentId` represents zero or one employment relationship; `null` means
  unlinked. The model validates the basic field type/format. The state layer
  checks that a non-null value refers to an existing employment record during
  creation or update. Multiple achievements may link to the same employment
  record. Deleting employment unlinks associated achievements. A linked
  verified achievement becomes `unverified`; its `createdAt`, `updatedAt`, and
  all other content remain unchanged, preserving the CP-012 deletion behavior.
  Recovery behavior for an already-stale link remains open.
- `verificationStatus` applies to the achievement as a whole and accepts only
  `"unverified"`, `"needs_confirmation"`, or `"verified"`. New achievements
  default to `"unverified"`. A user deliberately changes the status; evidence
  is optional and its presence does not automatically verify the achievement.
  The metric `basis` is independent of verification. Deliberate status changes
  use a separate state operation from content updates and apply a caller-
  supplied `updatedAt`; invalid statuses or unknown IDs do not mutate state.
  Content updates compare normalized editable achievement content, excluding
  `id`, `createdAt`, `updatedAt`, and `verificationStatus`. Arrays are
  order-sensitive, plain-object key ordering is insignificant, and primitive
  values are compared using `Object.is`; no particular serialization
  implementation is prescribed. If normalized content changes, a previously
  `verified` achievement resets to `"unverified"`, while `unverified` and
  `needs_confirmation` remain unchanged. An unchanged content save preserves
  verification status. Every successful content save applies the
  caller-supplied `updatedAt`, whether or not content changed. Reading or
  rendering does not change status. Verification history is not required.
- `createdAt` and `updatedAt` use CP-010's strict
  `YYYY-MM-DDTHH:mm:ss.sssZ` ISO UTC format. The application supplies IDs and
  timestamps, and `updatedAt` must not precede `createdAt`.
- Verification, approval, evidence, and metric basis are separate concepts.
  `verificationStatus` is a CP-013 extension to the CP-012 achievement
  contract, not part of the original CP-012 scope; it does not change the
  CP-012 evidence item contract. CP-013 does not add persistence or AI workflows.
  Drafting warnings are deferred to CP-030/CP-034, and job-fit scoring
  treatment is deferred to CP-023.

### Job record (CP-020)

```js
{
  id: "job-id",
  company: "",
  roleTitle: "",
  description: "",
  sourceUrl: "",
  notes: "",
  status: "active",
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

`status` is `active` or `archived`. CP-020 creates and validates Job records
with `src/js/job-model.js`; the application supplies IDs and timestamps.

### Job Requirement (CP-021)

```js
{
  id: "requirement-id",
  jobId: "job-id",
  description: "",
  category: "other",
  importance: "mandatory",
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

The complete record has exactly these fields: `id`, `jobId`, `description`,
`category`, `importance`, `createdAt`, and `updatedAt`. Categories are
`skill`, `experience`, `education`, `certification`, `responsibility`, and
`other`; creation defaults an omitted category to `other`. Importance is
required and must be `mandatory` or `preferred`. Description must be a
non-blank string; its content is otherwise preserved. Complete records require
valid UTC timestamps, and `updatedAt` cannot precede `createdAt`.

The caller supplies the ID and creation timestamp. Updates supply
`updatedAt`; `id`, `jobId`, and `createdAt` are immutable. State CRUD is
provided by `createRequirement(record)`, `getRequirements(jobId)`,
`updateRequirement(id, updates)`, and `deleteRequirement(id)`. The state
validates that the referenced Job exists, returns Requirements in insertion
order, and treats unchanged updates as no-ops without changing timestamps or
notifying subscribers. Deleting a Requirement cascades to its achievement
mappings but preserves Achievement records. Requirements remain manageable
when their Job is archived.

The Job detail UI lists Requirements and provides a shared create/edit form,
validation feedback, and a confirmed delete action. Each Requirement card
displays mapped Achievements in Verified and Unverified groups, with counts
for resolved Achievement records. `needs_confirmation` Achievements appear in
the Unverified group. Users can open an Achievement from its evidence entry,
unmap it, or open the Achievement selector.

The selector searches Achievement title and context with trimmed,
case-insensitive partial matching, excludes Achievements already mapped to
that Requirement, and presents alphabetically ordered Verified and Unverified
groups. It distinguishes no Achievements, all Achievements already mapped,
and no search matches. When no Achievements exist, the selector can navigate
to the dedicated Achievements workflow; the selected Job and Requirement
context remains available when returning. Achievement deletion confirmation
shows the number of mappings that will be removed and explains that related
Requirements and Jobs remain while Fit Assessments may change.

### Achievement Mapping (CP-022)

```js
{
  id: "mapping-id",
  requirementId: "requirement-id",
  achievementId: "achievement-id",
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

An Achievement Mapping has exactly these five required fields. IDs and both
timestamps must be non-blank strings; timestamps must be valid UTC timestamps
in the canonical `YYYY-MM-DDTHH:mm:ss.SSSZ` format, and `updatedAt` cannot
precede `createdAt`. The application creates the mapping ID and timestamps
when the user selects an Achievement; the model does not generate them.
There is no mapping update operation: mapping identity and its Requirement
and Achievement relationship are immutable.

`createAchievementMapping(record)` validates the record and verifies that
both referenced records exist in state. It rejects duplicate mapping IDs and
duplicate Requirement–Achievement pairs. The relationship is many-to-many:
a Requirement can map to multiple Achievements, and an Achievement can map to
Requirements across Jobs. Creation and deletion do not modify endpoint
records or Achievement verification status.

The state APIs are `createAchievementMapping(record)`,
`deleteAchievementMapping(id)`,
`getAchievementMappingsForRequirement(requirementId)`, and
`getAchievementMappingsForAchievement(achievementId)`. Creation returns a
detached copy; both retrieval APIs return detached copies in insertion order.
Mapping mutations assign the resulting state and notify subscribers once on
success; failed mutations leave state unchanged and do not notify.

Deleting a Job removes its Requirements and mappings to those Requirements;
deleting a Requirement removes its mappings; deleting an Achievement removes
its mappings. Each cascade preserves the other Jobs, Requirements,
Achievements, verification statuses, and unrelated or historical mappings
not targeted by the deletion. Persistence retains mappings unchanged through
historical migration into the schema-v4 envelope; migration does not tighten
mapping validation.

### Application Draft (CP-032)

```js
{
  id: "draft-id",
  type: "cv_bullet",
  jobId: null,
  title: "CV bullet — Achievement title",
  content: "- Recorded achievement text",
  sourceAchievementIds: ["achievement-id"],
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

`type` is `cv_bullet` or `cover_letter`. CV bullet drafts have `jobId: null`
and exactly one source Achievement ID. Cover-letter drafts have a Job ID and
the selected verified Achievement IDs. `title` is stored after trimming and
must be nonblank; `content` is preserved exactly and may be blank.

Drafts are separate snapshot data. Only title and content change during normal
editing; ID, type, Job association, source IDs, and `createdAt` remain fixed.
Successful changed saves persist and update `updatedAt`; no-op saves neither
write nor advance revisions. Deleting a source Job or Achievement leaves the
Draft and its source IDs intact. Approval and collaboration remain outside
CP-032.

### Application record (conceptual; not finalized by CP-010)

```js
{
  id: "application-id",
  jobId: "job-id",
  draftIds: [],
  stage: "saved",
  appliedAt: null,
  followUpAt: null,
  notes: ""
}
```

The other non-career examples remain conceptual. Do not implement them as
final schemas without reviewing validation, migrations, and task acceptance
criteria.
CP-013 defines verification status for achievement records only; the
conceptual draft shape does not establish a draft verification field.

## 7. Identifiers and Relationships

- Records should have stable identifiers.
- An achievement may be linked to zero or one Employment History record using
  `employmentId`; `null` represents no link. Multiple achievements may link to
  one employment record.
- Deleting an employment record preserves its achievements and sets their
  `employmentId` to `null`. Recovery behavior for an already-stale link remains
  open.
- Requirements belong to a job.
- Drafts should identify the job and evidence they use.
- Applications should reference their job and relevant drafts.
- Deleting a record must not silently leave misleading broken references.

Evidence item structure and its relationship to sources or other records remain
open; no evidence-reference format is defined by CP-012.

## 8. Navigation and UI State

The application shell may use a view registry mapping view identifiers to titles and rendering behavior.

Expected sections:

- Dashboard.
- Career Profile.
- Achievements.
- Job Opportunities.
- Application Drafts.
- Application Tracker.

Each section must display its own content. A shared shell does not mean every navigation item should display the same dashboard content.

If hash navigation is used:

- Unknown hashes must fall back safely.
- The selected section must have a visible active state.
- Keyboard navigation must remain functional.
- Mobile navigation should close after a selection where appropriate.

## 9. Validation Strategy

Validation should be layered:

1. **Input validation:** required fields, formats, ranges, and date consistency.
2. **Record validation:** correct data types and required properties.
3. **Relationship validation:** referenced jobs, achievements, and employment
   records must exist where the contract requires a live relationship. The
   state layer validates non-null achievement `employmentId` values during
   creation and update. Evidence is an array defaulting to `[]`; item-level
   validation is not defined while its item structure remains open.
4. **Business-rule validation:** scoring, verification, and draft constraints.
5. **Import validation:** JSON syntax, schema version, and record consistency.

Validation errors should explain what needs to be corrected. Avoid silently coercing uncertain career facts into verified values.

## 10. Persistence and Data Recovery

The current implementation uses browser `localStorage` with one version-7 JSON
envelope:

```js
{
  version: 7,
  profile: null,
  employmentRecords: [],
  achievementRecords: [],
  jobs: [],
  requirements: [],
  legacyRequirements: [],
  achievementMappings: [],
  educationRecords: [],
  certificationRecords: [],
  import: {
    sessions: [],
    completedBatches: [],
    importReports: [],
    approvalReceipts: []
  }
}
```

Valid historical envelopes continue through the existing migrations for
Requirements, structured Employment dates, provenance, Education,
Certifications, import sessions, and approval receipts. Version-6 snapshots
load with their revisions and receipts intact and are marked for migration;
the next successful write uses version 7. The optional
`dismissedDuplicateTargetIds` candidate field remains backward-compatible with
older import sessions that do not contain it.

The complete snapshot is restored and validated before application rendering.
Each changed state mutation attempts to save the complete state; no-op
mutations do not save. Validation covers JSON parsing, envelope structure and version, complete
records, duplicate IDs, and relationships. In a v2 snapshot, a Requirement is
placed in canonical `requirements` only if it passes complete Requirement
model validation, references an existing valid Job, and its ID is unique in
the entire source Requirements collection. Every other entry is copied
unchanged to `legacyRequirements`. Every entry in a duplicate-ID group is
legacy; non-object entries are also preserved there. The source collection
must be an array. In v3, `legacyRequirements` must also be an array of
JSON-compatible values; entries, including non-object values, are retained
unchanged. Canonical and legacy entries retain their respective source order,
without adding interleaving metadata.

Achievement mappings are retained unchanged and in order, including mappings
that refer to legacy Requirements or otherwise unresolved records. Mapping
validation is not tightened by this migration. Achievement, Profile,
Employment, and Job data is preserved subject to the v4 date and provenance
transformations. Loading a valid historical snapshot repeatedly does not
write or duplicate records.

Historical envelopes reject unexpected top-level properties. Profile,
Employment, Achievement, Job, and canonical Requirement records are subject
to their applicable model validation, including rejection of unknown record
properties. In contrast, JSON-compatible values and their properties in
v2 Requirements classified as legacy and in v3 `legacyRequirements` are
retained; historical `achievementMappings` retain their properties as
plain objects. Migration must not silently discard data: malformed or
unsupported snapshots are left untouched and not partially restored.

If JSON is invalid, the envelope or records are invalid, or the version is
unsupported, retain the original value, start with an empty in-memory Career
Knowledge Base, allow the application to remain usable during the session,
show a persistent warning that the existing data could not be restored and
current changes will not be persisted, and disable writes to the affected key
for the rest of the session. Evidence that JSON cannot represent faithfully
must be rejected at the persistence boundary without modifying in-memory
evidence. A missing or non-array Requirements collection in a v2 snapshot
fails safely; migration does not repair or discard malformed data. Loading and
migration are read-only. Only a later successful save writes the complete v4
envelope. Historical negative zero in v2 Requirements or v3 legacy
Requirements remains readable but disables writes; unsafe integer tokens are
detected before hydration and protected. Historical dates with year `0000`
cannot migrate to v4 and are rejected without replacing the original value.

An initial storage-read failure disables saving for that persistence instance
even if a later read succeeds. Recovery requires fresh initialization after
storage becomes available; reloading does not recover unsaved in-memory
changes. A read failure after successful initialization can be retried.
Corrupt, unsupported, or protected historical data keeps its original bytes
protected under the sequential checks described below. An ordinary write
failure leaves the mutation in memory, reports a failed save attempt rather
than success for that mutation, and does not delete the previous stored value.
Public `restoreSnapshot` validates into fresh state and attempts one save; a
failed save leaves the restored data in memory.

The adapter checks existing data before saving and again immediately before
writing. These sequential checks protect data observed during the checks, not
independent concurrent writers. There is no cross-tab lock, compare-and-swap,
stale-write detection, or atomic multi-writer guarantee.

Browser storage is not a secure cloud backup, and data may be lost if browser
data is cleared. Generic career-data import/export is outside CP-014.
Persistent backend storage of approved career records and cloud
synchronization are outside the initial MVP. The approved CV Import target
does include temporary backend storage of uploaded CV files for processing,
subject to the retention and deletion requirements in Sections 13 and 16.9.
Education, Certification, and import containers do not by themselves
implement their planned domain models or workflows.

## 11. Job-Fit Assessment

`src/js/fit-assessment-helpers.js` exports the pure
`calculateJobFitAssessment(jobId, requirements, mappings, achievementRecords)`
calculation. The state-aware `calculateJobFitAssessment(jobId)` API in
`src/js/career-state.js` verifies the Job and gathers its current Requirements,
their Achievement Mappings, and current Achievement records through state read
APIs before calling the helper.

Assessments are derived data, calculated on demand from Jobs, Requirements,
Achievement records, Achievement Mappings, and current verification statuses.
They are not cached or stored in state or the persistence schema.

A Requirement is supported if at least one mapped Achievement has
`verificationStatus === "verified"`. `unverified` and
`needs_confirmation` Achievements are listed as evidence but do not support
the Requirement. Multiple verified Achievements for one Requirement count as
one supported Requirement; mappings to missing Achievement records are
ignored. Mandatory Requirements have weight 2 and Preferred Requirements
weight 1. The overall score is the percentage of total Requirement weight
supported by verified evidence. Mandatory coverage is calculated and
displayed separately. An assessment with no Requirements is `not_assessed`
with a null score; Requirements with no verified support produce an
`assessed` score of 0. The calculation retains full precision, and the UI
displays the score to one decimal place. With no Mandatory Requirements, the
UI displays No mandatory requirements.

Requirement results are grouped and ordered as follows:

1. Unsupported Mandatory
2. Unsupported Preferred
3. Supported Mandatory
4. Supported Preferred

Within each group, results sort by Requirement creation date ascending, then
Requirement ID ascending. Each result includes separate verified and
unverified Achievement ID lists; result objects expose the Requirement's
`category`.

The Job detail UI displays assessment status, score, supported Requirement
counts, mandatory coverage, and the ordered per-Requirement results, resolving
current Requirement descriptions and Achievement titles. Verified and
unverified evidence are explicitly distinguished; missing Achievement or
Requirement records are handled with fallback text. Existing Requirement,
mapping, Achievement, and employment-related refresh paths recalculate the
assessment from current state instead of using cached values.

The assessment measures documented evidence coverage only. It must not be
presented through qualitative fit bands, as a hiring prediction, or as a
measure of hiring success.

## 12. Draft Generation

### Initial MVP

Use deterministic templates and verified Achievement records. CP-030 generates
an in-memory CV bullet preview only when `verificationStatus` is `"verified"`:

- Trim the stored `contribution`; a blank result produces
  `{ status: "unavailable", reason: "insufficient_source_data" }`.
- Any non-`"verified"` Achievement produces
  `{ status: "unavailable", reason: "achievement_not_verified" }`.
- Available results contain `status: "available"`, `achievementId`, and
  `bullet`.
- Start the bullet with `- ` and the trimmed contribution. Append ` — ` and
  the trimmed outcome only when it is nonblank. Include metrics only when the
  stored array is nonempty.
- Format stored metrics in array order as
  `name: value unit (period: PERIOD) (basis: BASIS)`, joined with `; `. Omit
  blank or absent period clauses. Valid metric units are nonblank. Include basis
  when present. Render values with `String(value)` without calculations or
  transformations.
- Omit `potentialImpact`.

The preview is displayed in Application Drafts but is not added to CareerPilot
persistence or state. Generation does not mutate the Achievement or its
verification status. Saving, editing, approvals, cover letters, AI/provider
calls, and unsupported-claim detection remain out of scope.

### CP-031 Cover-Letter Preview

CP-031 composes one deterministic cover-letter preview in the existing
Application Drafts view. A user explicitly selects a Job and selects only
verified Achievements. Achievement selections and the preview remain in memory
and are recreated or cleared on route navigation and reload.

The composer uses:

- The selected Job's `roleTitle` and `company`.
- Nonblank Career Profile `headline`, `summary`, and `skills`.
- Every Employment History record in saved order, including `roleTitle`,
  `employer`, structured dates, current status, and recorded responsibilities.
- Only user-selected Achievements whose `verificationStatus` is `"verified"`,
  preserving contribution, outcome, and recorded metrics. It excludes
  `potentialImpact` and does not change verification status.
- The selected Job's Requirements in saved order and Achievement mappings.

It renders exactly five sections:

1. `Opening`
2. `Relevant Professional Background`
3. `Relevant Achievements`
4. `Position Alignment`
5. `Closing`

Opening text is:

```text
Dear Hiring Manager,
I am applying for the {roleTitle} position at {company}.
```

Closing text is:

```text
Thank you for considering my application. I would welcome the opportunity to discuss my experience.
```

A section with no available data uses `[Not provided]`. A Job with no
Requirements uses
`[No requirements have been recorded for this Job.]` in Position Alignment.
For a Requirement with no selected, verified, mapped Achievement, the composer
uses `No selected verified Achievement is mapped to this requirement.` It does
not claim qualification, fit, or likely success.

The available result contains `status: "available"`, `jobId`, and an ordered
`sections` array. Each section contains `key`, `title`, and `text`. Preview
generation uses no persistence mutation methods and does not modify source
career records or revisions. UI rendering uses text-only DOM APIs.

### Future AI integration

AI is accessed through a provider-neutral asynchronous text-generation
interface. The initial OpenAI adapter is an implementation detail; callers
receive only the provider-neutral result and error types. The adapter requires
an explicit provider and model plus a backend-only API key; it does not select
or default a model.

The adapter separates server-owned task instructions from untrusted input
text, returns plain text, applies a 30-second timeout, disables SDK automatic
retries, and rejects empty, malformed, unsupported, or over-64-KiB UTF-8
responses. Requests are capped at 8,192 output tokens. Provider configuration,
timeout, rate-limit, availability, rejection, and invalid-response failures
are mapped to stable sanitized errors. Prompts, document content, personal
data, secrets, and provider response bodies must not be logged.

The adapter is not connected to the CV-009 upload route until the approved
user-facing external-transmission disclosure exists. CV-011 owns CV-specific
prompts, structured candidate extraction, schema validation, and
normalization. AI output remains a proposal and must not bypass user review,
approval, or evidence and verification rules.

## 13. Security and Privacy

- Never commit API keys or secrets to the repository.
- Do not put secrets in browser-side JavaScript.
- Use fictional records for public demos.
- Avoid logging full career profiles or cover letters unnecessarily.
- Explain external data transmission before enabling AI features.
- Validate imported content and safely render user-provided text.
- Avoid injecting user content as executable HTML.

For the approved CV Import target, the Python + FastAPI server-side
processing boundary is required. Use a provider-independent LLM adapter with
OpenAI as the initial provider for real extraction evaluation; keep provider
API keys on the backend. Alternative providers may be evaluated later. Exact
model/version selection remains open. This does not select hosting or public
deployment.

The CV upload boundary must:

- Allow only PDF and DOCX files; validate filename extension, declared MIME
  type, file signature, and file size rather than trusting a single signal.
- Start with a configurable 10 MB upload-size limit.
- Store temporary files outside the public web directory and use
  server-generated safe filenames.
- Delete the original CV after successful processing and no later than
  24 hours after upload.
- Treat CV contents as untrusted input, including prompt-injection-like
  instructions. CV content must not trigger tool execution.
- Avoid logging CV contents, personal data, API keys, or full sensitive
  prompts, and return sanitized errors.
- Exclude OCR from the initial MVP. Detect scanned or empty PDFs and report
  them as unsupported.

For local development, multi-user authentication may be deferred. Before
public hosting, require authentication, rate limiting, HTTPS, CORS
restrictions, and provider privacy review. Use synthetic or anonymized CVs
during development. Use the Gemini free tier only with synthetic or
anonymized content because of its data-use policy. The initial provider for
real extraction evaluation is the OpenAI paid API, subject to review of
applicable terms.

## 14. Testing Approach

- Unit tests for validation, scoring, and transformations.
- Integration tests for persistence and record relationships.
- UI tests for navigation, forms, and feedback.
- Manual responsive and accessibility checks.
- Import/export round-trip tests.
- AI evaluation tests in M6.

See `TEST_PLAN.md` for test scenarios.

## 15. Unresolved Technical Questions

The following details remain open and must not be inferred from this target
design:

- The exact standalone Skill record schema and deterministic skill
  normalization/deduplication rules. Existing Profile `skills` is an array of
  strings; a skill candidate is an approved import category, not an approved
  standalone career-record collection.
- Exact schema fields not specified for processing attempts, review
  decisions, association metadata, and completed batch reports. The import
  session and source-document metadata fields listed in Section 16.4 are
  approved; their internal status-value details remain open where not
  specified.
- Canonical serialization/hash for `payloadIdentity`.
- Idempotency-key retention duration and collision handling.
- CV-007's use of the approved revision and writer contracts in Section 16.7.
- Backend authentication before any remote or public hosting. Hosting is
  outside the initial MVP.
- Operational response if temporary original-CV deletion fails.
- Draft history/versioning and Application record schemas.
- Exact initial OpenAI model/version and evaluation criteria.

The deterministic job-fit weights and treatment of unverified evidence are
confirmed in DEC-008. The 2026-11-09 CV-001 follow-ups to DEC-007 and DEC-010
and decisions DEC-016 and DEC-017 cover the approved CV Import record,
review, retention, and transaction rules. DEC-017 specifies the single-tab
assumption and fail-closed requirement; how to enforce that assumption
remains open.

## 16. CV Import & Onboarding Target Design

### 16.1 Current implementation baseline

The current browser application uses vanilla JavaScript ES modules. Its
version-7 `localStorage` snapshot contains the fields listed in Section 10.
The storage adapter migrates supported historical snapshots through v7 and
does not write during load or migration.

Current Employment dates use structured year, month, or day precision.
Profile, Employment, and Achievement records support provenance arrays.
Education, Certification, and import collections are JSON-compatible
containers; standalone Education, Certification, provenance, and import
models exist, but those collections and workflows are not fully integrated.
State mutations
change live memory before the normal persistence callback; a failed write
leaves the in-memory mutation available and reports that it was not persisted.
There is no complete import review workflow, field-level provenance workflow,
revision mechanism, idempotency support,
atomic batch API, storage-event handling, or cross-tab lock. `restoreSnapshot`
validates and restores into a fresh state; it is not an atomic live-state
replacement API.
Drafts and Application Tracker are placeholders: no M4 Draft/Review model or
workflow is implemented.

These are current implementation facts, not the target behavior below.

### 16.2 Target architecture and trust boundary

The existing vanilla JavaScript frontend and local-first browser career
storage remain. A Python + FastAPI backend handles CV upload and validation,
parsing, LLM orchestration, candidate generation, and temporary-file cleanup.
It does not store approved career records or provide a career database.
Hosting, OCR, multi-user support, and a cloud career database are outside the
initial MVP. English and Russian are the initial supported languages.

Backend output is untrusted candidate data, not a command to mutate career
state. The frontend validates the response, presents guided category-by-
category review, and persists candidate edits and decisions locally. Only an
explicit user decision to add or merge an acceptable candidate may update
career state. Skipped or rejected candidates do not enter career state.
Imported Achievements remain `unverified`; import approval is not draft
approval or claim verification.

### 16.3 Target record contracts

Existing Profile, Employment, and Achievement records gain a `provenance`
array. Provenance is field-level and distinct from Achievement `evidence`.
Existing fields and relationships remain; records without prior provenance
receive an empty array during migration.

Education records have this target shape:

```js
{
  id: "education-id",
  institution: "",
  qualification: "",
  fieldOfStudy: "",
  startDate: null,
  endDate: null,
  isCurrent: false,
  provenance: [],
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

`institution` and `qualification` are required non-empty strings.
`fieldOfStudy` defaults to an empty string. `startDate` and `endDate` keys
are required and accept a structured date or `null`; current Education has a
null `endDate`. `isCurrent` defaults to `false`; `provenance` defaults to an
empty array. IDs and timestamps follow existing caller-supplied record
conventions and timestamp ordering.

Certification records have this target shape:

```js
{
  id: "certification-id",
  name: "",
  issuer: "",
  issuedDate: null,
  expirationDate: null,
  credentialId: "",
  credentialUrl: "",
  provenance: [],
  createdAt: "2025-04-20T14:30:00.000Z",
  updatedAt: "2025-04-20T14:30:00.000Z"
}
```

`name` and `issuer` are required non-empty strings. Date keys are required
and accept a structured date or `null`; `credentialId` and `credentialUrl`
default to empty strings. A supplied URL must be an absolute HTTP or HTTPS
URL; preserve its entered value rather than silently rewriting it. A definite
expiration before issue is invalid; ambiguous chronology may warn. Missing
expiration does not imply indefinite validity. `provenance` defaults to an
empty array.

Skills are an import candidate category. Existing Profile `skills` remains a
string array; no standalone Skill record or collection is approved. A user
decision is required before an accepted skill value is added to Profile.
Persisted skill text is never normalized automatically. CV-012 defines
transient comparison-key equivalence and advisory duplicate suggestions in
section 16.11; any accepted change remains an explicit import decision.

### 16.4 Import session and candidate lifecycle

One CV belongs to one locally persisted import session. Session status is one
of `processing`, `ready_for_review`, `review_in_progress`,
`import_completed`, `failed`, or `expired`. Sessions persist across reloads
and expire seven days after creation; activity does not extend expiry.
Processing attempts are recorded separately. A failed extraction can be
retried in the same session, and retry must not overwrite already-reviewed
candidates.

Each candidate has the following approved fields. Values are illustrative
placeholders, not a validated candidate; `"valid"` illustrates a validation
status and does not define the internal shape of `validation`:

```js
{
  id: "candidate-id",
  category: "employment",
  originalData: {},
  reviewedData: {},
  fieldProvenance: {},
  validation: "valid",
  reviewStatus: "pending",
  possibleDuplicates: []
}
```

Categories are `profile`, `employment`, `education`, `certification`,
`skill`, and `achievement`. `originalData` is immutable; `reviewedData` is
editable and any edit triggers revalidation. Provenance retains the
originally extracted value even when reviewed data changes. Editing a
supported value sets the associated provenance status to `needs_review`.
The validation value above illustrates a status, not a finalized property
contract. Validation status is `valid`, `warning`, or `invalid`; findings
are reported separately as errors and warnings. Validation error and warning
codes must be stable, but the code catalog is not specified here. Warnings
require explicit user acknowledgement before acceptance or merge. Invalid
candidates cannot be accepted or merged. Editing `reviewedData` triggers
revalidation. Review status is `pending`, `accepted`, `rejected`, or
`merged`. Partial category approval is supported, and each candidate can be
imported at most once.

The approved import-session fields are `id`, `status`, `sourceDocument`,
`createdAt`, `expiresAt`, `lastActivityAt`, `currentCategory`, `candidates`,
`reviewDecisions`, and `processingAttempts`. Source-document metadata has
the approved fields `id`, `fileName`, `mimeType`, `language`, `uploadedAt`,
`deleteBy`, and `status`. Status values not specified by the approved
contract and internal processing-attempt details remain implementation-level
details.

Source-document language is `en`, `ru`, or `und` (undetermined). Existing
`en` and `ru` records remain valid. `und` is used when meaningful linguistic
text is present but its language cannot be reliably determined. A confidently
detected unsupported language is rejected by the extraction endpoint.
Provenance language is `en`, `ru`, or `und`, matching the source document.

Decision actions are `add`, `merge`, and `skip`. Duplicate suggestions
identify a target record ID, similarity signals, and match level `possible`
or `strong`. Detection is deterministic, explainable, advisory, and
dismissible. There is no automatic merge. Merge requires a target and
explicit per-field conflict choices. A changed or deleted merge target
requires renewed review. A completed session has no pending importable
decisions.

Processing-attempt details and additional decision or association object
fields remain implementation details to be finalized without changing the
approved session fields, states, and behaviors above.

For the standalone CV-005 models, constructors take complete records and do
not generate IDs, timestamps, or defaults. Candidate `originalData` and
`reviewedData` are JSON-compatible values; constructors detach both, freeze
the original copy, and make its property non-writable. `fieldProvenance` maps
each field path to an array of CV-004 provenance records with the same
`fieldPath`. Validation has `status`, `errors`, and `warnings`; each finding
is `{ code, message }` with non-blank strings. Findings determine the status:
any errors mean `invalid`; warnings without errors mean `warning`; no findings
mean `valid`. Codes are supplied by callers; their
category-validation codes are stable across revalidations.
Duplicate suggestions are `{ targetRecordId, similaritySignals, matchLevel }`,
with one or more non-blank string signals. Candidates may also store
`dismissedDuplicateTargetIds`, an optional list of dismissed existing target
IDs. Add and skip decisions are
`{ candidateId, action }`. Merge decisions are
`{ candidateId, action: "merge", targetRecordId, fieldChoices }`, with a
non-blank target ID and a `fieldChoices` object mapping non-blank field paths
to `"existing"` or `"reviewed"`. An empty map represents no identified
conflicts; the later review workflow must verify completeness against the
actual target and require renewed review if it changes. Merge-only fields are
not accepted on add or skip decisions. Processing attempts are JSON-compatible
objects whose internal fields are not yet specified. Source-document `status`
is a non-blank string because its enum is not yet approved.

The models check the fixed seven-day expiry and a `deleteBy` between upload
and 24 hours later. They cannot establish that the file was actually deleted
after successful processing. Warning acknowledgement, determining conflicts
and choice completeness, lifecycle transitions, revalidation, cleanup, and
edit tracking require later workflows and are not enforced by these standalone
models.

CV-006 state methods create and retrieve sessions, append processing candidates,
set the current category, update candidate review data and decisions, retry a
failed session, and explicitly expire it. Callers supply activity timestamps;
the state rejects ordinary updates at or after `expiresAt`. Allowed transitions
are `processing` to `ready_for_review` or `failed`, `ready_for_review` to
`review_in_progress`, and any non-completed active state to `expired` at or
after expiry. Retry is the only transition from `failed` to `processing` and
appends a supplied attempt without replacing candidates. Completion remains
reserved for a later import transaction.

Reviewed-data edits are locally revalidated, reset the candidate decision, and
mark changed supported provenance as `needs_review`. State resolves provenance
paths as dot-separated object properties; paths it cannot resolve structurally
are rejected rather than silently ignored. Warning candidates require an
explicit acknowledgement argument at the time of an add or merge decision;
the acknowledgement is not stored separately. Suggestion refresh and
dismissal preserve validation, review decisions, and approval receipts.
Session mutations use the existing persistence callback and save-outcome
tracking. Snapshot collections remain opaque on load; individual sessions are
validated when accessed or changed.

Explicit expiry marks the session expired and blocks subsequent edits while
retaining candidates, provenance, and decisions until startup cleanup removes
them (Section 16.9). This state API neither deletes backend files nor commits
approved records.

### 16.5 Field-level provenance and structured dates

CV-011's backend structured-extraction service consumes the CV-009
`{ text, language }` result without reparsing or translating it. It remains
disconnected from the upload route until external-transmission disclosure and
provider privacy review are approved. The service sends document text only as
the adapter's untrusted `input_text`, separate from server-owned instructions.

The model may return only a JSON object containing `candidates`; each
candidate contains a supported `category`, partial category-specific `data`,
and `fieldSources` entries with a stable `fieldPath` and an exact source
`excerpt`. Category fields are strict and aligned with the career models.
Excerpts must occur verbatim in the extracted text and be no longer than 500
Unicode code points. Unknown fields and paths, malformed JSON, and invalid
excerpts are rejected; one corrective provider call is allowed for structural
output failures. Semantic omissions and candidate validation findings are not
retried.

The backend creates each complete candidate envelope, IDs, timestamps,
validation findings, provenance, `pending` review status, and an empty
`possibleDuplicates` list. Missing required model fields produce stable
validation findings; no placeholder facts are invented. The model cannot
provide identifiers, review decisions, provenance metadata, Achievement
evidence or verification status, or Employment relationships. Achievement
evidence remains separate from provenance, and approved Achievement creation
continues to set verification to `unverified`. Skill strings are preserved
verbatim; normalization and duplicate suggestions remain in CV-012.

The service returns only newly generated candidates and does not mutate career
or import-session state. The existing failed-session retry path appends an
attempt while retaining candidates and review decisions; candidate IDs are
checked against caller-supplied reserved IDs before returning new candidates.
Provider errors are passed through as CV-010's sanitized typed errors. The
service does not log prompts, source text, personal data, credentials, or raw
provider output.

Candidate findings use stable codes: `missing_<field>`,
`missing_source_<field>`, `empty_<field>`, `unknown_<dateField>`,
`current_record_end_date`, `end_before_start`,
`date_precision_ambiguous`, `invalid_credential_url`, and `invalid_metric`.
Structural model-output failures instead return a sanitized
`invalid_model_output` service error after the single corrective attempt.

Each provenance item has:

```js
{
  id: "provenance-id",
  sourceDocumentId: "document-id",
  sourceType: "cv",
  fieldPath: "roleTitle",
  extractedValue: "Engineering Manager",
  excerpt: "Relevant text from the CV.",
  language: "en",
  associationStatus: "supports",
  createdAt: "2025-04-20T14:30:00.000Z"
}
```

`page` is optional. Association status is `supports`, `needs_review`, or
`context_only`. Excerpts are limited to 500 characters. A field may have
multiple provenance items and one excerpt may support multiple fields.
Users may permanently delete provenance but may not manually edit its
excerpt. Deleting provenance does not alter career values or verification
status. Approved career records retain their provenance; unapproved
provenance is temporary and is removed when its session expires. Provenance
must not be orphaned when a career record is deleted. Stable field paths and
stable item IDs are required; permanent array-index references are not.
Provenance does not verify claims and does not replace Achievement evidence.

The standalone Provenance model requires a non-blank ID, source-document ID,
field path, excerpt, and creation timestamp. `sourceType` is `cv`;
`associationStatus` uses the values above; and `language` is `en`, `ru`, or
`und` to match the source document. `extractedValue` may be any JSON-compatible
value and is copied when a record is constructed. A supplied `page` is a
positive safe integer. Field paths are non-blank and must not encode numeric
array indexes. Excerpts must be non-blank and no longer than 500 Unicode code
points.

Profile, Employment, Achievement, Education, and Certification model
validators check each supplied provenance item against this contract.
Omitted or null provenance remains accepted where previously supported.
Stored Profile, Employment, and Achievement provenance that does not meet the
contract is protected as invalid rather than silently discarded or overwritten.
Education and Certification snapshot collections remain validated at the
container level until their state and persistence integration is implemented.

Employment `startDate` and `endDate` use the structured date form:

```js
{ value: "2021-05", precision: "month" }
```

Precision is `year` (`YYYY`), `month` (`YYYY-MM`), or `day`
(`YYYY-MM-DD`). Unknown dates are `null`; use the precision actually
supported by the source and never invent it. Dates use the Gregorian
calendar, years 0001-9999. Current Employment requires `isCurrent: true` and
`endDate: null`; past Employment may have an unknown null end date.

Validate date format, Gregorian calendar validity, and the supported year
range. Compare the possible calendar intervals represented by each date's
precision. Reject chronology only when those intervals establish a definite
reversal. Ambiguous chronology may warn; different precision alone is not a
warning. Future and unusual dates remain valid without warnings unless they
violate these validation rules; future and unusual-date warnings are deferred
until their policy is approved. For Certification, definite
expiration-before-issue is invalid. Never invent missing date precision.

### 16.6 Snapshot history and migration

Version 4 retained all v3
fields and adds `educationRecords`, `certificationRecords`, and these
explicitly approved collections:

```js
{
  educationRecords: [],
  certificationRecords: [],
  import: {
    sessions: [],
    completedBatches: [],
    importReports: []
  }
}
```

The new collections currently hold JSON-compatible data without implementing
the target session, candidate, report, or idempotency domain contracts.
Internal fields for completed batches and reports must be finalized with the
future implementation contract. The target stores provenance on applicable
career records, candidates and pending decisions with their session, and
completed idempotency markers and minimal reports with career changes.

Migrations are sequential: v1 -> v2 -> v3 -> v4. Validate every historical
snapshot under its original version contract before transforming it. Preserve
the existing v1 -> v2 addition of empty Job/Requirement/mapping collections
and v2 -> v3 Requirement classification, including retention of legacy
entries. For v3 -> v4, validate the full v3 snapshot first, then convert
non-null exact `YYYY-MM-DD` Employment dates to `{ value, precision: "day" }`
and preserve nulls. Add empty `educationRecords`, `certificationRecords`,
`import.sessions`, `import.completedBatches`, and `import.importReports`
collections; add empty provenance where missing on legacy Profile, Employment,
and Achievement records and preserve existing provenance. Preserve validated
Profile, Employment, Achievement, and Job records, canonical Requirements,
legacy Requirements, and historical Achievement Mappings, including their
IDs, timestamps, and relationships where present, subject to the stated
transformations. Canonical and legacy Requirements retain their respective
source order. Unknown top-level envelope properties and unknown properties
on model-validated records are rejected; JSON-compatible properties within
legacy Requirement values and properties of historical plain-object
Achievement Mappings are retained as described in Section 10. Migration must
never silently discard data or repair malformed records.

Each migration stage validates its input and output against that stage's
contract. Any malformed or unsupported snapshot is preserved unchanged and
not partially restored or overwritten. Migration and loading remain
read-only; a later successful coordinated save writes the full current envelope. Historical
negative zero in supported legacy Requirements remains readable but
write-protected; unsafe integer tokens and unrepresentable historical dates
are protected without overwriting the original value.

Version 7 is the current schema. Version 5 introduced `snapshotRevision` and
`careerRevision`; v6 added `import.approvalReceipts`; v7 adds the optional
`dismissedDuplicateTargetIds` field to import candidates without changing
those counters or receipt contents. Version-6 snapshots load with revisions,
receipts, and candidate data intact; candidates without dismissal state remain
valid. Loading never writes. Earlier approvals do not acquire receipts or
become newly approved. A successful coordinated mutation writes the complete
v7 envelope and advances `snapshotRevision` once. The existing career revision
remains unchanged unless the operation changes career data. Failed or
uncoordinated writes leave storage and active state intact.

The approval receipt is a strict JSON object with `sessionId`, `candidateId`,
`reviewed`, `decision`, `acknowledgedWarnings`, `careerRevision`, `approvedAt`,
`expiresAt`, and `target`. `reviewed` contains exactly `category`, `reviewedData`,
`validation`, and `fieldProvenance`; it excludes `originalData` and
`possibleDuplicates`. `decision` is the exact matching add or merge decision.
`target` is null for add, or `{ category, id, record }` for
merge, with a matching target ID and category (skills target a Profile); the
target state must satisfy its destination model validator.
Warning candidates require acknowledgement, times must be UTC and approval
must precede expiry, and one receipt per session/candidate is allowed.
An add or merge decision creates or replaces the receipt in the same
coordinated write. It captures the current career revision, reviewed fields,
exact decision, acknowledgement, decision time, session expiry, and current
merge target. A missing or invalid target fails the decision without saving.
Skipping, editing, or revalidating the candidate removes its receipt.
Legacy decisions remain receiptless until a fresh decision is recorded.
The import transaction checks existing receipts against current session data,
career revision, target and expiry. At commit it reruns the canonical candidate
validator against the receipt's reviewed data and provenance, preserving
external findings. Changed findings, invalid data, or unacknowledged warnings
require renewed review; the transaction does not alter the receipt. Merge
choices must match the same comparison used by CV-014 against the bound target,
including exact-string skill choices and nonempty-field conflict choices.
Historical incomplete choices require a new decision. Expired-session cleanup
is described in Section 16.9.
Historical completed batches and reports remain opaque on v5 migration.

### 16.7 Atomic import transaction, revisions, and idempotency

CV-018 uses two persisted, non-negative safe-integer counters, introduced
in the version-5 envelope and retained through v7: `snapshotRevision` and
`careerRevision`.
Migration from versions 1 through 4 initializes both to zero without dropping
existing data. Each successful snapshot write advances `snapshotRevision`
once; a no-op does not write or advance it unless migration is required. `careerRevision` advances once
only when committed Profile, Employment, Achievement, Education, or
Certification records change. Import-session, approval-receipt, report,
Job, Requirement, and mapping changes do not by themselves advance
`careerRevision`; a mutation that also changes a career record does.
Approvals bind to `careerRevision`, while stale-writer checks use
`snapshotRevision`. A migration-only write advances `snapshotRevision` but
not `careerRevision`. Counter overflow must fail closed.

The persistence implementation stages changes on detached state without
notifying observers; under the
shared exclusive Web Lock it reloads and checks the latest snapshot, prepares
and validates the replacement, writes it once, and only then publishes.
Failed saves, stale snapshots, and unavailable coordination must not publish
or persist partial changes. The lock coordinates participating same-origin
writers only. A secure context and Web Locks are required; there is no
unlocked write fallback. The target browser matrix is current stable Chrome
and Edge, each verified separately; other browsers are untested. Verification
status is recorded in `docs/TEST_PLAN.md` (CV-017) and is not asserted here.

For the in-progress persistence API, each mutation returns a promise that
identifies that specific operation. A success notification must pass that
same promise as the third argument to `notifications.show` and await the
notification; it appears only after that operation saves, is suppressed for
a no-op, and reports an error for a failed or unknown operation. Callers must
also handle mutation rejections. This avoids attributing another concurrent or
reentrant operation's outcome to the notification. UI mutation handlers await
the operation before closing dialogs, rerendering, navigating, or announcing
success. While a mutation is pending, user interactions that could change or
resubmit the operation are blocked; failures retain the dialog and its inputs.

The atomic import API on the persistence instance is:

```js
commitApprovedImport(
  { sessionId, expectedSnapshotRevision, expectedCareerRevision },
  { createId, now }
)
```

The transaction checks the stored snapshot and both revisions under the lock,
verifies each approved receipt, and maps all approved candidates on a detached
snapshot. It applies the Profile before skills, preserves unnormalized skill
values and stable `skills` provenance paths, and resolves explicit Achievement
Employment references. Generated IDs are checked for collisions and the
injected clock supplies one commit timestamp. The complete snapshot is
validated and written once; only then is it published. Failure returns a
failure report without changing stored bytes or published state.

All candidates must have a review decision before the session can complete;
an empty session cannot be committed. All-skip sessions can complete without
changing career records.
For non-skill merges to the same target, explicit choices for the same field
must select equal values (an `existing` choice selects the value captured at
approval); differing selections reject the entire transaction. Disjoint or
equal choices can coexist. Skill appends retain their ordered, non-deduplicating
semantics; a skill `existing` choice is checked against its own approved target,
not against skills staged earlier in the batch, and the exact skill must also
remain in the final staged Profile. Achievement merges use the
ordinary content-change rule to reset a changed verified record to unverified.

Idempotency is keyed by session ID. A retry returns the prior completed report
under the lock, including from a stale tab, without publishing or writing.
The same snapshot stores a version-tagged completion marker and a minimal report
with session, completion time, imported or merged candidate and record IDs,
and skipped candidate IDs. Successful imports remove the imported candidates'
approval receipts. Reports contain no CV content or excerpts.

Stale revisions or changed/deleted merge targets block commit and require
renewed review. Revision checks require the revision source and enforced
writer constraint above; a check followed by `setItem()` alone is not
cross-tab atomic.

### 16.8 Cross-tab concurrency and external changes

Participating same-origin writers use the shared lock described in Section
16.7. A stale tab cannot commit new changes until it reloads. A successful
import retry can return the stored report without publishing the other tab's
snapshot; subsequent mutations from that stale tab still require a reload.
The lock cannot coordinate code that bypasses it. `localStorage` alone does not
provide compare-and-swap, and storage events cannot prevent competing writes.

### 16.9 Backend files, expiry, failure, and recovery

The original CV is temporary backend input, not a career record and not a
localStorage value. The request deletes its temporary file in `finally`; a
failed deletion is never reported as a successful extraction. The browser does
not control or verify backend file deletion, and backend files are not linked
to browser sessions. At backend startup, `sweep_orphans`
(`backend/app/temp_storage.py`) deletes only regular, non-symlink files in the
configured temporary directory whose names match the server-generated pattern
`[0-9a-f]{64}.tmp` and whose modification time is at least 24 hours old. The
age only makes a file eligible at a later startup; it is not a deletion
deadline, and nothing is deleted while the backend is not running. A missing
directory is not an error. Sweep failures (unavailable directory or a failed
deletion) emit a metadata-only warning (counts and exception class names, no
paths or file names), are not reported as success, do not block startup, and
are retried at a later startup. Backend validation and
parsing failures are surfaced as failed attempts; retry in the same session
records a distinct attempt and preserves reviewed candidates.

A session expires exactly seven days after creation; approval is invalid at or
after `expiresAt`. This is a validity boundary, not a deletion deadline. Browser
cleanup (`cleanupImportData` in `src/js/import-cleanup.js`, run by
`createCareerPersistence().cleanupImportData` at application startup) executes
only when the application next runs. It uses the same exclusive Web Lock,
revisioned write path, and validation as other writes. It:

- removes unfinished sessions at or after `expiresAt` with their candidates,
  reviewed data, unapproved provenance, excerpts, decisions, and receipts;
- removes completed sessions entirely, including source file names and
  candidate content, once their completion marker and stored report exist. The
  marker (`completedBatches`) and report (`importReports`) are the minimal
  completed reference; `findCompletedImport` accepts a completed marker with no
  session, so reports, reload display, and idempotent retries keep working;
- removes receipts whose session is gone, expired, or completed;
- never changes career records, their provenance, or verification state, and
  does not advance `careerRevision`. It advances only `snapshotRevision`, and
  only when something was removed, so a second run writes nothing.

If coordination is unavailable or the write fails or is stale, the prior
snapshot stays authoritative, nothing partial is published, a sanitized
`cleanup-failed` warning is shown, and cleanup is retried only at a later
application run. The snapshot schema version is unchanged.

For import and ordinary coordinated mutations, validation or preparation
failure occurs before persistence and does not publish state. A failed
`setItem()` leaves the previous persisted snapshot and live state authoritative.

### 16.10 Compatibility with M4 Drafts and Review

The Drafts and Application Tracker sections are currently placeholders; no
Draft or Review model/workflow is implemented. CV Import approval only
authorizes adding or merging career records. It does not approve a generated
draft, verify an Achievement, or make provenance equivalent to evidence.
Future M4 features may consume imported career records and their provenance,
but must preserve the separate approval and verification semantics in
DEC-009 and DEC-015.

### 16.11 Candidate validation and duplicate suggestions

CV-012 validates partial candidate data locally against the category contracts
used by CV-011. The browser-side validator mirrors the strict category field
shapes and CV-011's required-field, source, date, and URL findings. It retains
unrecognized existing findings and recomputes findings owned by that contract
after a reviewed-data edit. Validation and matching never rewrite candidate
data, career records, source excerpts, or provenance. Structural violations
remain in `reviewedData` and produce `invalid` findings rather than being
silently repaired or discarded.

Duplicate comparison keys apply Unicode NFKC, case folding, outer trimming,
and whitespace collapsing while preserving punctuation. These keys are
transient and are never stored. Matching uses the current `reviewedData` and
existing career records only; it does not compare candidates with one another
or inspect Jobs and Requirements.

- A normalized Profile `fullName` match is `possible`.
- Employment requires matching normalized `employer` and `roleTitle`; Education
  requires matching normalized `institution` and `qualification`. A pair of
  known date intervals that is clearly disjoint suppresses either suggestion.
  Missing dates are not conflicts.
- Certification has a `strong` match when both non-empty normalized
  `credentialId` values match. Conflicting IDs suppress a suggestion. When
  both IDs are absent, matching normalized `name` and `issuer` is `possible`;
  a record with an ID does not fall back to name and issuer.
- Achievement requires normalized `title` and `contribution` and is
  `possible`. Evidence and verification status are not match signals.
- Skills compare with Profile skills. Exact string equality is `strong`;
  normalized equality with different original strings is `possible`.

Suggestions carry stable signal codes and no numeric confidence. All
qualifying existing targets are returned once, ordered by `strong` before
`possible`, signal count descending, and target ID ascending. A suggestion is
advisory; add, merge, or skip remains an explicit review decision. CV-007's
exact-string check for a skill `existing` choice is unchanged.

`refreshImportCandidateSuggestions` and
`dismissImportDuplicateSuggestion` update only suggestion state and activity
time; neither changes validation, reviewed data, provenance, review status,
review decisions, or approval receipts. Dismissed target IDs are kept in the
optional `dismissedDuplicateTargetIds` array so refresh does not restore them.
A reviewed-data edit clears those IDs, recomputes validation and suggestions,
marks changed supporting provenance `needs_review`, resets the candidate to
pending, and invalidates its decision and receipt. Suggestion presentation is
handled by CV-014; CV-012 makes no backend or LLM calls.

CV-014 reviews existing persisted sessions only. Its field editors preserve
untouched values; dates, booleans, lists and metrics use JSON input. Merge
comparison uses exact stored values. Missing or empty reviewed values leave
the target unchanged; nonempty values fill empty targets, while differing
nonempty values require an explicit choice. Arrays are not combined. Skill
merges require an explicit choice and `existing` requires an exact string.
The persistence API `decideReviewedImportMerge` checks the displayed target
and career revision under the snapshot lock before recording a decision and
receipt. On a stale comparison the UI refreshes the coordinated snapshot,
discards prior conflict choices and requires renewed confirmation. The screen
does not create sessions or call the backend or an LLM.

CV-015 offers a final confirmation for reviewable sessions with candidates and
decisions for all candidates. It displays add, merge, and skip counts and the
revisions bound to that confirmation, then calls the atomic transaction once.
The user may explicitly revalidate a candidate and make a new decision after an
approval fails. On stale state the screen refreshes and returns to review; if
refresh fails, continuing requires a reload. After a successful commit or an
idempotent retry it refreshes before permitting further actions. If that
refresh fails, the stored report is shown and further actions require a
reload. Completed sessions can be selected again to display their minimal
stored report. Completion does not delete session data immediately; the next
startup cleanup (Section 16.9) removes the completed session, keeping only the
report and marker, and the report remains selectable afterward.
