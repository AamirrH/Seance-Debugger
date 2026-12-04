const CATEGORIES = {
  application: "Application errors",
  database: "Database & storage",
  network: "Network & communication",
  http: "API & HTTP errors",
  performance: "Performance & resource errors",
  security: "Authentication & security",
  infrastructure: "Deployment & infrastructure",
} as const;

type Category = keyof typeof CATEGORIES;

interface CodexRule {
  id: `${Category}.${string}`;
  error: string;
  ghostName: string;
  inspiration: string;
  spiritType?: string;
  portrait?: string;
  signature: RegExp;
}

const RULES: readonly CodexRule[] = [
  { id: "application.null-reference", error: "Null Reference", ghostName: "Nullshee", portrait: "banshee", inspiration: "Banshee", signature: /NullPointerException|\bnull\s+(?:reference|pointer)\b|Cannot read propert\w* of (?:undefined|null)|(?:undefined|null) is not an? (?:function|object)|NoneType.*has no attribute/i },
  { id: "application.type-mismatch", error: "Type Mismatch", ghostName: "Doppeltype", inspiration: "Doppelgänger", signature: /\btype mismatch\b|\bClassCastException\b|\bTypeError\b(?!.*(?:undefined|null))/i },
  { id: "application.index-out-of-bounds", error: "Index Out of Bounds", ghostName: "Indexwraith", inspiration: "Wraith", signature: /IndexOutOfBounds|\b(?:index\b.*out of (?:bounds|range)|IndexError)\b/i },
  { id: "application.stack-overflow", error: "Stack Overflow", ghostName: "Stackgeist", portrait: "poltergeist", inspiration: "Poltergeist", signature: /StackOverflowError|\b(?:stack overflow|maximum (?:call stack size|recursion depth) exceeded)\b/i },
  { id: "application.out-of-memory", error: "Out of Memory", ghostName: "Memnigo", portrait: "wendigo", inspiration: "Wendigo", signature: /OutOfMemory|OOMKilled|\b(?:out of memory|MemoryError|heap limit|java heap space|cannot allocate memory)\b/i },
  { id: "application.memory-leak", error: "Memory Leak", ghostName: "Leakubus", inspiration: "Incubus", signature: /(?<!\bno )\b(?:memory leak|LeakSanitizer)\b/i },
  { id: "application.unhandled-exception", error: "Unhandled Exception", ghostName: "Exorcistion", inspiration: "Exorcism", spiritType: "Exorcism spirit", signature: /\b(?:unhandled exception|uncaught exception|unhandled promise rejection)\b/i },
  { id: "application.assertion-failure", error: "Assertion Failure", ghostName: "Assertak", inspiration: "Rakshasa", signature: /\bassertion (?:failure|failed)\b|AssertionError/i },

  { id: "database.connection-refused", error: "Connection Refused", ghostName: "Portcullis", inspiration: "Gothic folklore imagery", spiritType: "Gate spirit", signature: /\b(?:connection refused|ECONNREFUSED)\b/i },
  { id: "database.connection-timeout", error: "Connection Timeout", ghostName: "Portbanshee", portrait: "banshee", inspiration: "Banshee", signature: /\b(?:connect(?:ion)? timed?[ -]?out|ETIMEDOUT)\b/i },
  { id: "database.authentication-failed", error: "Authentication Failed", ghostName: "Authdjinn", inspiration: "Djinn", signature: /\b(?:authentication failed|login failed|access denied for user|password authentication failed)\b/i },
  { id: "database.duplicate-key", error: "Duplicate Key", ghostName: "Doppelkey", inspiration: "Doppelgänger", signature: /\b(?:duplicate (?:key|entry)|E11000|SQLSTATE\s*23505)\b/i },
  { id: "database.constraint-violation", error: "Constraint Violation", ghostName: "Constrak", inspiration: "Rakshasa", signature: /\b(?:constraint (?:violation|failed)|violates .*constraint)\b|ConstraintViolationException/i },
  { id: "database.deadlock", error: "Deadlock", ghostName: "Deadlockgeist", portrait: "poltergeist", inspiration: "Poltergeist", signature: /\bdeadlock\b/i },
  { id: "database.disk-full", error: "Disk Full", ghostName: "Diskendigo", portrait: "wendigo", inspiration: "Wendigo", signature: /\b(?:disk(?: is)? full|database or disk is full|no space left on device|ENOSPC)\b/i },
  { id: "database.data-corruption", error: "Data Corruption", ghostName: "Corruptichor", inspiration: "Ichor", spiritType: "Ichor spirit", signature: /\b(?:data corruption|database disk image is malformed|corrupt(?:ed)? (?:database|data|page))\b/i },
  { id: "database.query-timeout", error: "Query Timeout", ghostName: "Querylich", inspiration: "Lich", signature: /\b(?:query time[ -]?out|statement timeout|query timed out|canceling statement due to statement timeout)\b/i },

  { id: "network.dns-resolution-failure", error: "DNS Resolution Failure", ghostName: "Namespectre", inspiration: "Spectre", signature: /\b(?:DNS (?:resolution|lookup) fail(?:ed|ure)|ENOTFOUND|EAI_AGAIN|NXDOMAIN|temporary failure in name resolution)\b/i },
  { id: "network.connection-refused", error: "Connection Refused", ghostName: "Portwight", inspiration: "Wight", signature: /\b(?:connection refused|ECONNREFUSED)\b/i },
  { id: "network.connection-timeout", error: "Connection Timeout", ghostName: "Timeoutraith", inspiration: "Wraith", signature: /\b(?:connect(?:ion)? timed?[ -]?out|ETIMEDOUT)\b/i },
  { id: "network.connection-reset", error: "Connection Reset", ghostName: "Resetrevenant", inspiration: "Revenant", signature: /\b(?:connection reset|ECONNRESET|socket hang up)\b/i },
  { id: "network.tls-handshake-failure", error: "TLS Handshake Failure", ghostName: "Handjinn", inspiration: "Djinn", signature: /\b(?:TLS|SSL)\b.*\bhandshake\b.*\b(?:fail\w*|error)\b|ERR_SSL_SSLV3_ALERT_HANDSHAKE_FAILURE/i },
  { id: "network.broken-pipe", error: "Broken Pipe", ghostName: "Pipeling", inspiration: "Changeling", signature: /\b(?:broken pipe|EPIPE)\b/i },
  { id: "network.packet-loss", error: "Packet Loss", ghostName: "Packetshee", portrait: "banshee", inspiration: "Banshee", signature: /(?<!\b0% )\bpacket loss\b(?!\s*[:=]?\s*0(?:\.0+)?%)/i },

  { id: "http.400", error: "400 Bad Request", ghostName: "Requesthag", inspiration: "Hag", signature: /\bbad request\b/i },
  { id: "http.401", error: "401 Unauthorized", ghostName: "Authvamp", inspiration: "Vampire", signature: /\b401[ :–-]+unauthorized\b/i },
  { id: "http.403", error: "403 Forbidden", ghostName: "Forbiden", portrait: "banshee", inspiration: "Banshee-inspired", spiritType: "Banshee", signature: /\b403[ :–-]+forbidden\b/i },
  { id: "http.404", error: "404 Not Found", ghostName: "Lostwight", inspiration: "Wight", signature: /\b404[ :–-]+not found\b/i },
  { id: "http.409", error: "409 Conflict", ghostName: "Conflictgeist", portrait: "poltergeist", inspiration: "Poltergeist", signature: /\b409[ :–-]+conflict\b/i },
  { id: "http.413", error: "413 Payload Too Large", ghostName: "Payloadgorgon", inspiration: "Gorgon", signature: /\b(?:payload too large|request entity too large)\b/i },
  { id: "http.429", error: "429 Too Many Requests", ghostName: "Ratestorm", inspiration: "Storm spirit", signature: /\btoo many requests\b/i },
  { id: "http.500", error: "500 Internal Server Error", ghostName: "Internlich", inspiration: "Lich", signature: /\binternal server error\b/i },
  { id: "http.502", error: "502 Bad Gateway", ghostName: "Gatekeeperghoul", inspiration: "Ghoul", signature: /\bbad gateway\b/i },
  { id: "http.503", error: "503 Service Unavailable", ghostName: "Servicerevenant", inspiration: "Revenant", signature: /\bservice unavailable\b/i },
  { id: "http.504", error: "504 Gateway Timeout", ghostName: "Chronomancer", inspiration: "Folkloric sorcerer", signature: /\bgateway time[ -]?out\b/i },

  { id: "performance.high-cpu", error: "High CPU Utilization", ghostName: "Cpulich", inspiration: "Lich", signature: /\b(?:high cpu (?:utili[sz]ation|usage)|cpu (?:usage|utili[sz]ation) (?:is )?(?:high|critical|saturated))\b/i },
  { id: "performance.memory-leak", error: "Memory Leak", ghostName: "Memvampire", inspiration: "Vampire", signature: /(?<!\bno )\b(?:memory leak|LeakSanitizer)\b/i },
  { id: "performance.thread-pool-exhaustion", error: "Thread Pool Exhaustion", ghostName: "Threadweaver", inspiration: "Fate-weaving folklore", spiritType: "Fate-weaving spirit", signature: /\bthread\s?pool\b.*\b(?:exhaust\w*|saturat\w*|full)\b/i },
  { id: "performance.connection-pool-exhaustion", error: "Connection Pool Exhaustion", ghostName: "Pooltergeist", portrait: "poltergeist", inspiration: "Poltergeist", signature: /\b(?:connection pool|hikaripool)\b.*\b(?:exhaust\w*|saturat\w*|unavailable|full)\b|\b(?:pool (?:is )?saturated.*connection|timeout waiting for (?:an? )?(?:idle )?connection from pool)\b/i },
  { id: "performance.request-timeout", error: "Request Timeout", ghostName: "Requestraith", inspiration: "Wraith", signature: /\brequest (?:time[ -]?out|timed out|deadline exceeded)\b/i },
  { id: "performance.excessive-garbage-collection", error: "Excessive Garbage Collection", ghostName: "Heapgorgon", inspiration: "Gorgon", signature: /\b(?:excessive (?:garbage collection|gc)|gc overhead limit exceeded|frequent full gc)\b/i },
  { id: "performance.queue-backlog", error: "Queue Backlog", ghostName: "Queuebaba", inspiration: "Baba Yaga", signature: /\b(?:queue backlog|queue depth .*exceeded|message backlog)\b/i },
  { id: "performance.high-latency", error: "High Latency", ghostName: "Latencydjinn", inspiration: "Djinn", signature: /\b(?:high latency|latency (?:is )?(?:high|critical)|latency .*exceeded)\b/i },

  { id: "security.invalid-credentials", error: "Invalid Credentials", ghostName: "Credentraith", inspiration: "Wraith", signature: /\b(?:invalid credentials|invalid (?:username|password)|incorrect (?:username|password))\b/i },
  { id: "security.expired-token", error: "Expired Token", ghostName: "Tokenlich", inspiration: "Lich", signature: /\b(?:expired (?:token|jwt)|(?:token|jwt) (?:has )?expired|TokenExpiredError)\b/i },
  { id: "security.invalid-signature", error: "Invalid Signature", ghostName: "Sigilwitch", inspiration: "Witch", signature: /\b(?:invalid signature|signature (?:verification failed|mismatch))\b/i },
  { id: "security.permission-denied", error: "Permission Denied", ghostName: "Permissiondemon", inspiration: "Demon", signature: /\b(?:permission denied|EACCES|EPERM)\b/i },
  { id: "security.rate-limit-triggered", error: "Rate Limit Triggered", ghostName: "Ratebanshee", portrait: "banshee", inspiration: "Banshee", signature: /\brate[ -]?limit(?:ing)? (?:triggered|exceeded|reached)\b/i },
  { id: "security.csrf-validation-failed", error: "CSRF Validation Failed", ghostName: "Crosswitch", inspiration: "Witch", signature: /\bCSRF\b.*\b(?:invalid|missing|fail\w*|mismatch)\b|\binvalid CSRF\b/i },
  { id: "security.expired-certificate", error: "Expired Certificate", ghostName: "Certrevenant", inspiration: "Revenant", signature: /\b(?:expired certificate|certificate (?:has )?expired|CERT_HAS_EXPIRED)\b/i },
  { id: "security.unauthorized-access", error: "Unauthorized Access", ghostName: "Intrudjinn", inspiration: "Djinn", signature: /\bunauthori[sz]ed (?:access|operation|attempt)\b/i },

  { id: "infrastructure.application-failed-to-start", error: "Application Failed to Start", ghostName: "Bootbanshee", portrait: "banshee", inspiration: "Banshee", signature: /\b(?:application failed to start|failed to start (?:application|service)|startup failed)\b/i },
  { id: "infrastructure.health-check-failed", error: "Health Check Failed", ghostName: "Healthghoul", inspiration: "Ghoul", signature: /\b(?:health ?check failed|(?:liveness|readiness) probe failed)\b/i },
  { id: "infrastructure.container-crash", error: "Container Crash", ghostName: "Containlich", inspiration: "Lich", signature: /\b(?:container crash(?:ed)?|CrashLoopBackOff|container exited with (?:status|code) [1-9]\d*)\b/i },
  { id: "infrastructure.image-pull-failed", error: "Image Pull Failed", ghostName: "Imagewraith", inspiration: "Wraith", signature: /\b(?:image pull failed|failed to pull image|ImagePullBackOff|ErrImagePull)\b/i },
  { id: "infrastructure.missing-configuration", error: "Missing Configuration", ghostName: "Configchangeling", inspiration: "Changeling", signature: /\b(?:missing (?:configuration|config file|required env(?:ironment)? variable)|configuration file not found)\b/i },
  { id: "infrastructure.permission-denied", error: "Permission Denied", ghostName: "Accessoni", inspiration: "Oni", signature: /\b(?:permission denied|EACCES|EPERM)\b/i },
  { id: "infrastructure.disk-space-exhaustion", error: "Disk Space Exhaustion", ghostName: "Diskwendigo", portrait: "wendigo", inspiration: "Wendigo", signature: /\b(?:disk space exhaustion|disk(?: is)? full|no space left on device|ENOSPC|ephemeral storage exhausted)\b/i },
  { id: "infrastructure.file-descriptor-exhaustion", error: "File Descriptor Exhaustion", ghostName: "Filepoltergeist", portrait: "poltergeist", inspiration: "Poltergeist", signature: /\b(?:file descriptor exhaustion|too many open files|EMFILE|ENFILE)\b/i },
  { id: "infrastructure.version-incompatibility", error: "Version Incompatibility", ghostName: "Versiondoppel", inspiration: "Doppelgänger", signature: /\b(?:version incompatibility|incompatible (?:version|runtime)|unsupported (?:class file|protocol) version|UnsupportedClassVersionError)\b/i },
];

export interface CodexIdentity {
  id: CodexRule["id"];
  category: typeof CATEGORIES[Category];
  error: string;
  ghostName: string;
  inspiration: string;
  spiritType: string;
  portrait: string;
}

export interface ClassifiedError extends CodexIdentity {
  lines: number[];
}

export interface GhostClassification {
  source: "llm" | "deterministic" | "unclassified";
  errors: ClassifiedError[];
}

export const GHOST_CODEX: readonly (CodexIdentity & { signature: RegExp })[] = RULES.map(rule => ({
  ...rule,
  category: CATEGORIES[rule.id.split(".")[0] as Category],
  spiritType: rule.spiritType ?? rule.inspiration,
  portrait: rule.portrait ?? "wraith",
}));

export function codexError(entry: typeof GHOST_CODEX[number], lines: number[]): ClassifiedError {
  const { id, category, error, ghostName, inspiration, spiritType, portrait } = entry;
  return { id, category, error, ghostName, inspiration, spiritType, portrait, lines };
}
