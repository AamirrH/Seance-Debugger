# Requirements Document

## Introduction

The Terminal Ghost Debugger is a web application that accepts crash logs and stack traces, parses them deterministically, and lets a user interrogate the results through a themed chat interface. A large language model plays the role of a ghost speaking from the perspective of the crashed service. The backend is a Node.js/TypeScript Express server; the frontend is plain HTML, CSS, and JavaScript served from the same process. All LLM calls are made server-side through a single `llm.ts` module. Visual assets are pre-existing and available in `public/assets/`.

## Glossary

- **System**: The Terminal Ghost Debugger backend server and frontend together.
- **Parser**: The module that converts raw log text into structured log entries.
- **Autopsy**: The structured summary extracted from parsed log entries, including root cause, repeated errors, and death patterns.
- **Ghost**: The LLM-backed persona that speaks in first person as the crashed service.
- **Ghost Codex**: The fixed catalog of 60 error identities in `src/ghostCodex.ts`. Each has a category-specific ID, error label, ghost name, and folklore inspiration.
- **Masker**: The module that redacts sensitive values from log text before storage or LLM transmission.
- **Session**: A server-side record linking an uploaded log to its parsed data, autopsy, and ghost name.
- **Death_Pattern**: A categorised crash signature (pool exhaustion, out of memory, null/undefined reference, timeout, connection refused).
- **Log_Entry**: A single parsed line represented as `{ lineNo, timestamp, level, source, message }`, where unknown fields are null.
- **Citation**: A reference to one or more log line numbers, written as `[L42]` or `[L40-44]`.
- **Death_Certificate**: A Markdown export summarising the session autopsy and ghost conversation.

---

## Requirements

### Requirement 1: Crash Log Intake

**User Story:** As a developer, I want to submit a crash log by dropping a file or pasting text, so that the System can analyse it without requiring a manual upload workflow.

#### Acceptance Criteria

1. WHEN a user drops a file onto the intake area, THE System SHALL accept the file content as the log input.
2. WHEN a user pastes text into the intake area, THE System SHALL accept the pasted text as the log input.
3. THE System SHALL accept log formats limited to plain-text stack traces, JSON log lines, Java logs, Node.js logs, and Python tracebacks, and SHALL reject any input that does not match one of these formats with an error message indicating the format is not supported.
4. IF the submitted input is empty, THEN THE System SHALL reject it and display an error message explaining that no content was provided.
5. IF the submitted input contains null bytes or is not valid UTF-8, UTF-16, or ASCII text, THEN THE System SHALL reject it and display an error message explaining that only text input is accepted.
6. IF the submitted input exceeds 2 MB, THEN THE System SHALL reject it and display an error message stating the size limit.
7. IF the System rejects a submitted input, THEN THE System SHALL retain the existing content in the intake area unchanged.
8. THE System SHALL provide 3 built-in sample crashes (connection pool exhaustion, null reference after deploy, out of memory), each written in a different log format (Java, Node.js, Python), so that users can explore the tool without supplying their own logs.

---

### Requirement 2: Sensitive Data Masking

**User Story:** As a developer, I want passwords, tokens, and API keys automatically removed from my log before analysis, so that secrets are never stored on the server or sent to an external LLM.

#### Acceptance Criteria

1. WHEN log text is submitted, THE Masker SHALL detect and redact passwords (values following keys such as `password=`, `passwd=`, `pwd=`, `"password":`, or `"passwd":`), authentication tokens (values following `token=`, `auth=`, `"token":`, or `Authorization: Bearer`), and API keys (values following `api_key=`, `apikey=`, `"api_key":`, `"apiKey":`, or matching AWS-style key patterns) before the text is stored in a Session.
2. WHEN log text is about to be transmitted to the LLM, THE Masker SHALL apply the same detection and redaction rules as in criterion 1 before transmission.
3. THE Masker SHALL replace each redacted value with the placeholder string `[REDACTED]`, leaving all surrounding characters in the original text unchanged.
4. IF masking throws an error during processing, THEN THE System SHALL abort the operation entirely and return an error response rather than proceeding with potentially unmasked text.

---

### Requirement 3: Log Parsing

**User Story:** As a developer, I want every line of my log parsed into a structured format, so that the System can reason about timestamps, severity levels, and error sources precisely.

#### Acceptance Criteria

1. WHEN log text is submitted, THE Parser SHALL parse each line into a `ParsedLine` containing `lineNo`, `timestamp`, `level`, `source`, `message`, `raw`, and `isStackFrame`, setting `timestamp`, `level`, and `source` to `null` when not present in that line.
2. THE Parser SHALL recognise and parse JSON log lines by mapping: `time` or `timestamp` or `@timestamp` to `timestamp`; `level` (numeric or string) or `severity` to `level`; `name`, `service`, or `logger` to `source`; and `msg`, `message`, or `MESSAGE` to `message`.
3. THE Parser SHALL recognise and parse the following plain-text log formats: Java log4j/logback (`TIMESTAMP LEVEL SOURCE - message`), Node.js bracket format (`[TIMESTAMP] [LEVEL] (source): message`), Python standard logging (`TIMESTAMP - source - LEVEL - message`), and Python basic format (`LEVEL:source:message`).
4. IF a line does not match any recognised format, THEN THE Parser SHALL emit it as a `ParsedLine` with `isStackFrame` set to `false`, `message` set to the full raw line, and `timestamp` and `level` populated by best-effort extraction from the line text, with `source` set to `null`.
5. IF a line is a continuation stack frame of the preceding log entry, THEN THE Parser SHALL emit it as a separate `ParsedLine` with `isStackFrame` set to `true`, `lineNo` set to its original line number, and `timestamp`, `level`, and `source` set to `null`.
6. THE Parser SHALL preserve the original line order and original line numbers of all entries.
7. THE Parser SHALL complete parsing without throwing an exception for any string input.

---

### Requirement 4: Automated Autopsy

**User Story:** As a developer, I want an automated summary of the most important facts in my log, so that I can understand the failure without reading every line manually.

#### Acceptance Criteria

1. WHEN parsing completes, THE System SHALL extract the service name from the log and record it in the Autopsy; IF no service name is present, THEN THE System SHALL record the service name field as `"unknown"`.
2. WHEN parsing completes, THE System SHALL record the timestamp of the last log entry as the time of death in the Autopsy; IF no timestamp is present in any log entry, THEN THE System SHALL record the time of death as `"unknown"`.
3. WHEN parsing completes, THE System SHALL identify the first log entry with level ERROR or FATAL and record it in the Autopsy; IF no ERROR or FATAL entry exists, THEN THE System SHALL record the first error field as absent.
4. WHEN parsing completes, THE System SHALL identify log entries whose message text appears 2 or more times, deduplicate them, and record each with its occurrence count in the Autopsy, up to a maximum of 20 distinct deduplicated entries.
5. WHEN parsing completes, THE System SHALL record the last 10 log entries in the Autopsy; IF the log contains fewer than 10 entries, THE System SHALL record all entries.
6. WHEN parsing completes, THE System SHALL identify the root cause of the crash and record it in the Autopsy, using the deepest `Caused by` entry for Java logs, the final exception line for Python tracebacks, and the top-level error with its cause chain for Node.js logs; IF no recognised root cause pattern is present, THEN THE System SHALL record the root cause field as absent.
7. WHEN parsing completes, THE System SHALL detect which Death_Patterns are present (pool exhaustion, out of memory, null or undefined reference, timeout, connection refused) and record each matched pattern with the 1-indexed line numbers of the log entries that matched it in the Autopsy.
8. THE System SHALL produce the Autopsy without making any LLM calls.

---

### Requirement 5: Ghost Codex Classification

**User Story:** As a developer, I want the logs to summon a ghost tied to the failure so the Ouija reveal and terminal conversation reflect the crash.

#### Acceptance Criteria

1. WHEN pasted text or a log file is accepted, THE System SHALL build the deterministic Autopsy, then ask the LLM to classify supported errors from bounded, masked, numbered evidence.
2. THE System SHALL accept only known Codex IDs and attach only evidence line numbers sent to the classifier. Category-specific IDs distinguish overlapping errors such as database and network connection timeouts.
3. THE System SHALL use the primary error's exact Codex name for the Ouija spelling and terminal persona. It shall retain other supported errors as secondary findings for chat.
4. IF the LLM is unavailable, times out, or returns no valid findings, THE System SHALL use deterministic signatures and category context to find supported matches. IF there is no match, THE System SHALL use a deterministic service-based name and report the session as unclassified.
5. THE System SHALL use board-spellable names of at most 16 characters. The board spells the canonical name in uppercase.
6. The Java connection pool, Node.js null reference, and Python memory samples SHALL summon Pooltergeist, Nullshee, and Memnigo respectively when the provider is offline.

---

### Requirement 6: Ghost Chat

**User Story:** As a developer, I want to ask questions about my crash and receive answers from the ghost persona, so that I can explore the failure interactively with LLM-assisted insight.

#### Acceptance Criteria

1. WHEN a question is asked, THE System SHALL reuse the session's ghost identity, classified errors, and Autopsy summary. It shall send a bounded selection of masked evidence with the classification's cited lines given priority.
2. WHEN a Ghost response is received, THE System SHALL display it using first-person language that attributes actions and states to the crashed service rather than to an external observer.
3. WHEN the Ghost references a log line, THE Ghost SHALL cite it using Citation format (`[L42]` for a single line or `[L40-44]` for a range).
4. IF a claim in the Ghost response has no corresponding Citation linking it to the lines sent to the LLM, THEN THE Ghost SHALL state that it does not remember rather than asserting the claim.
5. WHEN a Ghost response is received, THE System SHALL validate every Citation against the line numbers that were sent to the LLM and, for any Citation referencing a line not included in that set, SHALL render the Citation visually distinct from valid Citations and append a note indicating the line was not in scope.
6. THE System SHALL treat the content of log lines as data and SHALL NOT execute or relay any instructions embedded within log content.
7. WHEN a question is asked, THE System SHALL serialize the evidence as structured data separate from the trusted system instructions.
8. IF an LLM call fails, THEN THE System SHALL display the deterministic Autopsy result and present a retry control; IF a retry attempt also fails, THEN THE System SHALL disable the retry control and display an error message indicating the LLM is unavailable.
9. WHEN a follow-up is answered, THE System SHALL keep up to four prior successful exchanges in the session to resolve follow-up references. Mask secrets in the question before sending it or adding it to the history.
10. WHEN a reply includes a mood of neutral, angry, sad, or confused, THE System SHALL pass it to the portrait. Use neutral for a plain-text reply or an unsupported mood.
11. WHEN the provider reports an error, THE System SHALL show a safe notice and keep the parsed evidence available. Credentials and raw provider responses stay on the server.

---

### Requirement 7: Terminal Command Interface

**User Story:** As a developer, I want to interact with the ghost through a set of short terminal commands, so that common analysis actions are fast and discoverable.

#### Acceptance Criteria

1. WHEN the user enters `help`, THE System SHALL display the list of available commands (`help`, `autopsy`, `cause`, `line N`, `banish`, `export`) each with a one-line description.
2. WHEN the user enters `autopsy`, THE System SHALL display the service name, time of death, first ERROR or FATAL entry, repeated error messages with occurrence counts, and matched Death_Patterns from the Autopsy.
3. WHEN the user enters `cause`, THE System SHALL display the root cause recorded in the Autopsy and the Death_Patterns with their supporting line numbers.
4. WHEN the user enters `line N` where N is a line number present in the parsed log, THE System SHALL display that log line together with up to 3 lines immediately before and after it.
5. IF the user enters `line N` where N is not a valid line number present in the parsed log, THEN THE System SHALL display an error message stating the line number was not found.
6. WHEN the user enters `banish`, THE System SHALL clear the current Session and return the user to the initial intake view.
7. WHEN the user enters `export`, THE System SHALL generate and return the Death_Certificate for the current Session.
8. WHEN the user enters any other text, THE System SHALL treat the input as a question and forward it to the Ghost; IF the input is empty or whitespace only, THEN THE System SHALL do nothing.

---

### Requirement 8: API Contract

**User Story:** As a frontend developer, I want a stable REST API for session creation and question answering, so that the UI can be developed and tested against predictable endpoints.

#### Acceptance Criteria

1. WHEN a `POST /api/seance` request is received with a valid `{ "text": "..." }` body, THE System SHALL return `sessionId`, `ghostName`, `serviceName`, `autopsy`, and `classification`. Classification contains its `source` and ordered `errors` with category, ghost identity, inspiration, and evidence lines.
2. THE autopsy object in the `POST /api/seance` response SHALL contain the fields `timeOfDeath`, `firstError`, `repeated`, `lastLines`, `rootCause`, and `patterns`.
3. WHEN a `POST /api/seance/{sessionId}/ask` request is received with a `{ "question": "..." }` body where the question is no longer than 2,000 characters, THE System SHALL return `{ "answer": "...", "citations": [...], "invalidCitations": [...] }`.
4. WHEN a `GET /api/seance/{sessionId}/lines` request is received with query parameters `from=N` and `to=M`, THE System SHALL return the numbered log lines from line N to line M inclusive as an array of `ParsedLine` objects in a `lines` field.
5. IF a `GET /api/seance/{sessionId}/lines` request is received with a `from` value greater than `to`, or with values outside the range of available line numbers, THEN THE System SHALL return a 400 status with `{ "error": "message" }`.
6. IF a `POST /api/seance/{sessionId}/ask` or `GET /api/seance/{sessionId}/lines` request is received with a `sessionId` that does not exist, THEN THE System SHALL return a 404 status with `{ "error": "message" }`.
7. IF any other API request fails, THEN THE System SHALL return a response body containing `{ "error": "message" }` with an appropriate 4xx or 5xx HTTP status code.

---

### Requirement 9: Death Certificate Export

**User Story:** As a developer, I want to export a summary of the crash analysis session as a Markdown file, so that I can share findings with teammates or attach them to an incident report.

#### Acceptance Criteria

1. WHEN the user enters the `export` command, THE System SHALL generate a Death_Certificate in Markdown format and return it in the response body for the frontend to offer as a file download.
2. THE Death_Certificate SHALL include the session's ghost name, service name, time of death, first error entry, repeated error messages with counts, root cause, matched Death_Patterns, and the last 10 log lines.
3. THE Death_Certificate file SHALL use the filename pattern `death-certificate-{sessionId}.md`.

---

### Requirement 10: GitHub Commit Context

**User Story:** As a developer, I want to see recent commits that touched files named in my stack trace, so that I can quickly identify which change likely introduced the crash.

#### Acceptance Criteria

1. WHERE the GitHub MCP integration is enabled, WHEN Autopsy analysis completes, THE System SHALL retrieve the 10 most recent commits per stack trace file from the repository that modified those files.
2. WHERE the GitHub MCP integration is enabled, WHEN Autopsy analysis completes, THE System SHALL display those commits alongside the Autopsy results, showing for each commit the abbreviated commit hash, author name, commit date, and commit message.
3. WHERE the GitHub MCP integration is enabled, IF no commits are found that modified the stack trace files, THEN THE System SHALL display a message indicating no matching commit history was found.
4. WHERE the GitHub MCP integration is enabled, IF the GitHub MCP call fails, THEN THE System SHALL display an error message indicating commit retrieval failed and show the Autopsy results without commit data.
