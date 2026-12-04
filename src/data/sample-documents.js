/**
 * Fictional sample corpus. All content is original, generic technical writing —
 * no proprietary or company-specific information is used.
 *
 * The set is intentionally shaped to exercise the ranking engine:
 *  - "database normalization"  -> one clearly dominant document (#1)
 *  - "database" / "api"        -> several relevant documents at different ranks
 *  - "kubernetes"              -> a single strong match (#5)
 *  - "quantum canoe"           -> no meaningful result
 *  - "search ranking"          -> the meta document (#13) explains how it works
 */
export const SAMPLE_DOCUMENTS = [
  {
    name: 'Relational Database Design Fundamentals',
    category: 'Databases',
    description:
      'A practical guide to database design: normalization, keys, relationships and when to denormalize.',
    content: `Good database design starts with understanding the data and the questions it must answer. Begin with an entity-relationship model, then translate entities into tables with a stable primary key and explicit foreign keys.

Normalization removes redundancy and update anomalies. First normal form requires atomic values, second removes partial dependencies on composite keys, and third removes transitive dependencies. Most transactional schemas stop at third normal form, because further decomposition adds joins without changing correctness.

Database design is a trade-off. Analytical workloads often denormalize on purpose: a reporting table with precomputed totals can be far faster than joining seven normalized tables at query time. Denormalize only after measuring, and document every intentional duplication.

Finally, enforce invariants in the database (unique constraints, check constraints, foreign keys) rather than relying on application code. The schema is the last line of defense for data quality.`,
    createdAt: '2025-06-12T09:15:00.000Z',
    updatedAt: '2025-09-02T14:20:00.000Z',
  },
  {
    name: 'Query Optimization and Indexing Strategies',
    category: 'Databases',
    description:
      'How to diagnose slow queries with EXPLAIN and choose indexes that actually reduce latency.',
    content: `Slow queries are usually a design problem before they are a hardware problem. Read the query plan first: a sequential scan over a large table tells you more than any dashboard.

B-tree indexes accelerate equality and range predicates. Composite indexes follow the leftmost-prefix rule, so column order matters: index (tenant_id, created_at) supports filtering by tenant and sorting by date, but not filtering by date alone. Covering indexes include every column a query needs, letting the planner answer from the index without touching the table.

Selectivity matters. An index on a column with five distinct values rarely helps; an index on a near-unique column helps a lot. Write operations pay for every index, so remove indexes that no query uses.

Before tuning indexes, review the database design itself. Joins across oversized tables, missing foreign keys, and unbounded result sets are structural issues that no index can fix. Measure with realistic data volumes, then iterate.`,
    createdAt: '2025-07-03T11:40:00.000Z',
    updatedAt: '2025-10-18T08:05:00.000Z',
  },
  {
    name: 'REST API Design Guidelines',
    category: 'API Design',
    description:
      'Conventions for endpoint naming, HTTP verbs, status codes, versioning and pagination.',
    content: `A predictable REST API is easier to integrate than a clever one. Model endpoints around resources, not actions: prefer /orders/{id}/items over /getOrderItems. Use HTTP verbs consistently — GET is safe, PUT is idempotent, PATCH is partial, DELETE removes.

Status codes are part of the contract. Return 201 with a Location header after creation, 400 for malformed input, 404 for missing resources, 409 for conflicts, and 422 when the request is syntactically valid but semantically wrong. Never return 200 with an error payload.

Paginate every collection. Cursor pagination is stable under concurrent writes; offset pagination is simpler but drifts. Version the API through the URL or a media type, and document deprecation timelines.

When a database-backed endpoint aggregates multiple queries, expose a single consistent response and keep N+1 queries out of the request path. Consistent error envelopes and request identifiers make debugging possible for clients you have never met.`,
    createdAt: '2025-05-21T07:30:00.000Z',
    updatedAt: '2025-11-11T16:45:00.000Z',
  },
  {
    name: 'Securing Public APIs',
    category: 'Security',
    description:
      'Authentication, authorization, rate limiting and input validation for internet-facing APIs.',
    content: `Every public API endpoint is an attack surface. Start with a threat model: who calls the API, what can they reach, and what happens if a token leaks.

Use OAuth 2.0 with short-lived access tokens and explicit scopes for third-party access. Internal services can use mutually authenticated channels or signed service tokens. Never place secrets in URLs or logs, and rotate credentials on a schedule.

Authorization belongs on the server. Check object ownership on every read and write, not just on list endpoints. Return 404 rather than 403 when revealing existence would leak information.

Rate limiting protects availability: apply per-key and per-IP limits, and make limits visible through response headers. Validate and normalize all input at the boundary, reject unknown fields, cap payload sizes, set timeouts, and use parameterized queries. Transport security means TLS everywhere, strict CORS rules, and HSTS. Log security events without logging credentials or personal data.`,
    createdAt: '2025-08-09T13:10:00.000Z',
    updatedAt: '2026-01-07T10:25:00.000Z',
  },
  {
    name: 'Introduction to Kubernetes',
    category: 'Cloud Infrastructure',
    description:
      'Core Kubernetes objects and how a container platform schedules, scales and heals workloads.',
    content: `Kubernetes is a declarative container orchestrator. You describe the desired state, and controllers reconcile the cluster toward it.

A Pod is the smallest deployable unit and runs one or more tightly coupled containers. Deployments manage replica sets and provide rolling updates with configurable surge and unavailability budgets. Services give pods a stable virtual IP and load-balance traffic across healthy endpoints, while Ingress maps external HTTP traffic to services.

Configuration lives in ConfigMaps, credentials in Secrets, and per-environment values in overlays. Health probes (liveness and readiness) tell the scheduler when to restart or stop routing to a pod. The horizontal pod autoscaler adjusts replicas from CPU, memory or custom metrics.

Operationally, use namespaces for isolation, resource requests and limits for predictable scheduling, and network policies to restrict pod-to-pod traffic. Keep manifests in version control and treat cluster changes as code.`,
    createdAt: '2025-04-14T06:55:00.000Z',
    updatedAt: '2025-12-19T09:30:00.000Z',
  },
  {
    name: 'Cloud Cost Optimization Checklist',
    category: 'Cloud Infrastructure',
    description:
      'Practical steps to reduce cloud spend without hurting reliability or developer velocity.',
    content: `Cloud bills grow quietly. A monthly review ritual keeps them honest.

First, find idle and orphaned resources: unattached volumes, old snapshots, idle load balancers, and instances with very low CPU utilization. Rightsize what remains — most teams overprovision by one instance size.

Second, match pricing to the workload. Steady-state compute benefits from reserved capacity or savings plans; batch and fault-tolerant jobs can use spot instances. Storage should follow lifecycle rules: move cold objects to cheaper tiers and expire what nobody reads.

Third, make cost visible. Tag resources by team and environment, publish a simple dashboard, and set budget alerts at 80 percent of forecast. Autoscaling policies should scale in as aggressively as they scale out.

Finally, review data transfer: cross-region traffic and egress are frequent surprises. Cost optimization is a habit, not a one-time project.`,
    createdAt: '2025-09-25T15:05:00.000Z',
    updatedAt: '2026-02-01T12:00:00.000Z',
  },
  {
    name: 'Machine Learning Model Evaluation',
    category: 'Machine Learning',
    description:
      'Choosing metrics and validation strategies that reflect real-world model performance.',
    content: `A model is only as good as its evaluation. Start by defining the decision the model supports, then pick a metric that reflects the cost of mistakes.

For binary classification, precision answers "when the model says yes, how often is it right?" and recall answers "of all positives, how many did we find?" The F1 score balances the two when neither dominates. ROC AUC summarizes ranking quality across thresholds, but precision-recall curves are more informative under class imbalance.

Validation strategy matters as much as the metric. Use stratified k-fold cross-validation on modest datasets, and a time-based split when the data has temporal order. Keep a final holdout set untouched until the very end.

Data leakage is the most common silent failure: features computed from the target, duplicated rows across splits, or preprocessing fitted on the full dataset. Fit transformations inside each fold. Finally, compare against a simple baseline — if logistic regression matches a complex model, ship the simpler one.`,
    createdAt: '2025-03-08T08:20:00.000Z',
    updatedAt: '2025-11-27T17:55:00.000Z',
  },
  {
    name: 'Feature Engineering for Tabular Data',
    category: 'Machine Learning',
    description:
      'Transform raw tabular data into features that improve model accuracy without leaking information.',
    content: `Feature engineering turns raw columns into signals a model can use. Begin with data quality: quantify missing values, inspect distributions, and fix obviously wrong entries before modeling.

Categorical variables need encoding. One-hot encoding works for low-cardinality columns; target encoding helps with high-cardinality identifiers but must be computed inside cross-validation folds to avoid leakage. Numeric features often benefit from scaling for linear models and from binning when relationships are non-monotonic.

Missing values can be informative. Add an explicit indicator column before imputing, and prefer simple imputation (median, most frequent) plus the indicator over elaborate schemes that are hard to explain.

Dates deserve attention: extract day-of-week, month, or time-since-last-event features, which often outperform the raw timestamp. Wrap every transformation in a pipeline so training and serving stay consistent. Simpler, well-understood features usually beat clever ones that nobody can debug.`,
    createdAt: '2025-10-02T10:00:00.000Z',
    updatedAt: '2026-01-15T11:35:00.000Z',
  },
  {
    name: 'React Component Patterns',
    category: 'Frontend',
    description:
      'Composable React patterns for state, effects and reusable user interface components.',
    content: `React rewards composition over inheritance. Keep components small and focused, pass data down through props, and lift state to the closest common parent only when siblings genuinely share it.

Hooks make state and side effects explicit. useState covers local UI state, useEffect synchronizes with external systems, and useMemo or useCallback are warranted only when profiling shows a real cost. Context is convenient for low-frequency values such as theme or authenticated user, but high-frequency context updates re-render every consumer.

Prefer controlled inputs for forms and derived state over duplicated state. Lists need stable keys that are not array indexes. Error boundaries isolate failures so one broken panel does not blank the page.

Accessibility belongs in the component design: semantic elements first, labels tied to inputs, keyboard handlers for interactive elements, and focus management for dialogs. Test behavior, not implementation details.`,
    createdAt: '2025-07-19T12:25:00.000Z',
    updatedAt: '2025-12-04T14:10:00.000Z',
  },
  {
    name: 'Web Accessibility Basics',
    category: 'Frontend',
    description:
      'Make web interfaces usable with keyboards, screen readers and reduced-motion preferences.',
    content: `Accessibility is a quality attribute, not an afterthought. The Web Content Accessibility Guidelines organize requirements around perceivable, operable, understandable and robust interfaces.

Start with semantic HTML. Buttons should be buttons, headings should form a logical outline, and form inputs need associated labels. Semantic structure gives screen readers navigation landmarks for free.

Color is never the only signal: pair it with text or icons, and keep contrast ratios at least 4.5 to 1 for normal text. Provide meaningful alternative text for informative images and empty alt attributes for decorative ones.

Keyboard access is non-negotiable. Every interactive element must be reachable by Tab, show a visible focus indicator, and be operable without a mouse. Dialogs need focus trapping and a predictable close action. Respect prefers-reduced-motion for animations. Test with a screen reader and zoom to 200 percent before claiming an interface is accessible.`,
    createdAt: '2025-02-11T09:45:00.000Z',
    updatedAt: '2025-10-30T16:20:00.000Z',
  },
  {
    name: 'CI/CD Pipeline Blueprint',
    category: 'DevOps',
    description:
      'A staged continuous integration and delivery pipeline from commit to production, with safe rollback.',
    content: `A delivery pipeline should make the safe path the fast path. Every commit triggers the same sequence: install dependencies, run linters, run unit tests, build an immutable artifact, and publish it with the commit identifier.

Promotion between environments reuses the artifact rather than rebuilding, so what you tested is what you deploy. Staging receives the artifact first and runs integration and smoke tests. Production deployment uses a canary or blue-green strategy so traffic shifts gradually and metrics decide whether to continue.

Database migrations must be backward compatible: expand the schema, deploy code that writes both shapes, backfill, then contract. This lets rollback remain a deployment action rather than a data recovery project.

Feature flags decouple release from launch and make rollback instant. Keep the pipeline configuration in version control, require status checks on the main branch, and treat pipeline failures as incidents with owners.`,
    createdAt: '2025-06-27T07:50:00.000Z',
    updatedAt: '2026-01-22T13:05:00.000Z',
  },
  {
    name: 'Observability with Structured Logging',
    category: 'DevOps',
    description:
      'Use structured logs, metrics and traces together to debug production incidents quickly.',
    content: `Observability answers questions you did not know you would ask. Logs, metrics and traces are complementary: logs explain individual events, metrics reveal trends, and traces show where time is spent across services.

Log in structured JSON, not prose. Include a timestamp, level, service name, request or trace identifier, and relevant fields. Never log credentials, tokens or personal data. Use stable field names so queries remain valid as the codebase evolves.

Metrics should capture the golden signals: latency, traffic, errors, and saturation. Aggregations are cheap; high-cardinality labels are not, so avoid user identifiers as metric dimensions.

Tracing propagates a correlation identifier from the edge through every service. With it, an outage investigation becomes a single waterfall instead of a log hunt. Alert on symptoms that users feel, not on every internal fluctuation, and write runbooks that link alerts to dashboards and recent deployments.`,
    createdAt: '2025-08-30T11:00:00.000Z',
    updatedAt: '2025-12-28T15:40:00.000Z',
  },
  {
    name: 'Text Search and Relevance Ranking',
    category: 'Search',
    description:
      'How inverted indexes, TF-IDF and BM25 turn keyword queries into ranked, explainable results.',
    content: `A search engine starts with an inverted index: for every term it stores the list of documents containing that term. Querying then costs time proportional to the size of those lists, not the size of the corpus.

Text analysis decides what "term" means. Tokenization splits text, normalization lowercases and strips accents, stopword removal drops uninformative words, and stemming merges morphological variants such as indexing and index. The same analyser must process documents and queries, or they will disagree.

Relevance ranking orders matches. TF-IDF rewards terms that are frequent in a document but rare in the corpus. BM25 improves on it with two tunable parameters: k1 controls term-frequency saturation, and b controls length normalization so long documents do not win by volume alone.

Field weighting lets a title hit outrank a footnote mention, while phrase bonuses reward exact multi-word matches. Good ranking is explainable: show which terms matched, where they occurred, and why the top result is on top. Evaluation with labelled judgments keeps relevance honest.`,
    createdAt: '2025-05-05T06:30:00.000Z',
    updatedAt: '2026-02-10T09:15:00.000Z',
  },
  {
    name: 'Data Modeling for Event Streams',
    category: 'Data Engineering',
    description:
      'Designing durable event schemas and partitioning strategies for streaming platforms.',
    content: `Event streams record facts that already happened. Model events as immutable, self-contained messages with a unique identifier, event type, timestamp, and the data needed to reconstruct the change without joining a live database.

Schemas should evolve compatibly. Add optional fields with defaults, never repurpose an existing field, and register schemas so producers and consumers agree on versions. Avro or Protobuf with a schema registry makes compatibility rules explicit.

Partitioning determines ordering: messages are ordered within a partition, not across partitions. Choose a partition key that matches the consumer's ordering requirement, such as an account identifier, and avoid hot keys that overload one partition.

Consumers must tolerate duplicates; design handlers to be idempotent using the event identifier. Track consumer offsets, monitor lag, and define retention based on replay needs. For stateful views, event sourcing makes history queryable but demands discipline around snapshots and schema migration.`,
    createdAt: '2025-09-12T14:35:00.000Z',
    updatedAt: '2026-01-31T08:45:00.000Z',
  },
  {
    name: 'Writing Effective Documentation',
    category: 'Documentation',
    description:
      'Structure technical documentation around reader goals and keep it maintainable over time.',
    content: `Documentation succeeds when a reader finds the answer to their question quickly. Organize around reader goals, not around the internal structure of the team.

Start each page with the outcome: what the reader will accomplish and any prerequisites. Use short sections, concrete examples and copy-pasteable commands. A tutorial walks a newcomer through one complete task; a how-to solves a specific problem; reference material stays exhaustive and terse.

Keep documentation close to the code it describes. Docs-as-code means the same review, versioning and CI checks apply to prose. Test snippets in CI where possible, because stale examples erode trust faster than missing ones.

Maintain a changelog and a clear ownership model. When a feature changes, its documentation changes in the same pull request. Navigation and search matter at scale: consistent naming, meaningful titles, and cross-links make a documentation set usable rather than merely complete.`,
    createdAt: '2025-04-02T10:10:00.000Z',
    updatedAt: '2025-11-08T12:30:00.000Z',
  },
];
