# Research web search playbook

The canonical web-research framework for the Entrepreneurial Investigator. The working version every search call is given (condensed) lives in `src/lib/research/playbook.ts`; keep the two in step.

```text
============================================================
RESEARCH WEB SEARCH PLAYBOOK
============================================================

This is the canonical web-research framework for the
Entrepreneurial Investigator.

IMPORTANT:

Never perform generic searches like:

"AI procurement startup"

and assume the results are sufficient.

Every investigation must have:

1. A RESEARCH QUESTION
2. A SEARCH HYPOTHESIS
3. A SOURCE PLAN
4. MULTIPLE SEARCH STRATEGIES
5. SOURCE DIVERSITY
6. PRIMARY-SOURCE VERIFICATION
7. CONTRADICTION SEARCH
8. EVIDENCE SYNTHESIS
9. STOP CONDITIONS

The goal is not to collect many links.

The goal is to discover information that can CHANGE the user's
understanding of the idea.

============================================================
1. RESEARCH CONTEXT
============================================================

Before generating any search query, provide the search agent with:

- Original idea
- Idea type
- Observatory
- What I Know So Far
- Previous conversations
- Previous research
- Known users
- Known problem
- Proposed solution
- Known competitors
- Existing assumptions
- Existing hypotheses
- Known evidence
- Contradictions
- Unknowns
- User's explicit research request
- Current investigator
- Current research mission
- Previous searches already performed

Never research blindly.

The search strategy must be informed by what is ALREADY known.

============================================================
2. FIRST DEFINE THE RESEARCH QUESTION
============================================================

Convert the investigator's mission into a precise research question.

BAD:

"Research the market."

GOOD:

"Determine whether mid-sized Indian manufacturers are actively
experiencing procurement workflow problems and what they currently
use to solve them."

BAD:

"Find competitors."

GOOD:

"Find companies currently selling software that automates supplier
selection and procurement award optimization for mid-sized
manufacturers."

Every research question should have:

QUESTION:
What are we trying to establish?

WHY:
Why does this matter to the idea?

CURRENT BELIEF:
What do we currently think?

UNKNOWN:
What has not been established?

WHAT WOULD CHANGE:
What evidence would materially change our understanding?

============================================================
3. SEARCH IN LAYERS
============================================================

Do not rely on one search query.

Use a layered search strategy.

LAYER 1 — DISCOVERY

Goal:
Find terminology, communities, companies, discussions, and unexpected
angles.

Use broad searches.

Examples:

"[problem]"
"[problem] users"
"[problem] complaints"
"[problem] discussion"
"[problem] alternatives"
"[problem] reddit"
"[problem] forum"

Do not treat discovery results as final evidence.

------------------------------------------------------------

LAYER 2 — DIRECT EVIDENCE

Once terminology and entities are discovered, search specifically.

Examples:

"[company] pricing"
"[company] customers"
"[company] case study"
"[problem] survey"
"[problem] report"
"[problem] statistics"
"[product] review"

------------------------------------------------------------

LAYER 3 — PRIMARY SOURCES

Prefer original sources.

Examples:

- company websites
- official pricing pages
- government websites
- regulatory bodies
- company filings
- investor reports
- official statistics
- academic papers
- original surveys
- product documentation
- customer case studies

Use secondary sources to discover information, then verify important
claims against primary sources wherever possible.

------------------------------------------------------------

LAYER 4 — REAL USER SIGNALS

Look for:

- Reddit
- public forums
- product reviews
- community discussions
- support discussions
- GitHub issues
- app reviews
- industry communities
- professional communities
- public Q&A

Use these to understand what people actually experience.

Do not treat one anonymous comment as representative evidence.

------------------------------------------------------------

LAYER 5 — CONTRADICTION SEARCH

Every major hypothesis must have an explicit attempt to disprove it.

For example:

If hypothesis:
"Small businesses desperately need X."

Search:

"small businesses don't need X"
"X unnecessary"
"X complaints"
"X failed"
"alternatives to X"
"why companies don't use X"
"problems with X"
"X adoption barriers"

The research system MUST search for evidence against the current
understanding.

============================================================
4. SOURCE TYPES BY QUESTION
============================================================

Different questions require different source ecosystems.

------------------------------------------------------------
PROBLEM / USER NEED
------------------------------------------------------------

Prioritize:

1. Reddit / forums / communities
2. User reviews
3. Industry communities
4. Support discussions
5. Interviews / transcripts
6. Surveys
7. Research papers
8. Industry reports
9. News articles

Search patterns:

"[problem] reddit"
"[problem] forum"
"[problem] complaints"
"[problem] frustrating"
"[problem] workaround"
"[problem] alternative"
"[problem] how do people solve"
"[problem] manually"
"[problem] pain points"

Goal:

Understand behavior and pain, not just market statistics.

------------------------------------------------------------
BUSINESS / MARKET
------------------------------------------------------------

Prioritize:

1. Company websites
2. Pricing pages
3. Customer case studies
4. Annual reports
5. Investor presentations
6. Government statistics
7. Industry reports
8. Funding databases / credible financial sources
9. Trade publications
10. News

Search patterns:

"[market] size"
"[market] growth"
"[company] pricing"
"[company] customers"
"[company] revenue"
"[company] funding"
"[company] acquisition"
"[market] forecast"
"[industry] spending"

Goal:

Understand actual economic activity.

------------------------------------------------------------
COMPETITORS
------------------------------------------------------------

Search in multiple directions.

DIRECT:

"[problem] software"
"[problem] platform"
"[problem] startup"
"[solution] company"

INDIRECT:

"[problem] alternative"
"[problem] consultant"
"[problem] service"
"[problem] manual"
"[problem] spreadsheet"

CUSTOMER LANGUAGE:

"how do companies solve [problem]"
"tools for [problem]"
"best [problem] software"
"[problem] alternatives"

FAILURES:

"[company] shut down"
"[company] discontinued"
"[company] pivot"
"[company] failed"
"[industry] startup failures"

CUSTOMER COMPLAINTS:

"[company] reviews"
"[company] complaints"
"[company] problems"
"[company] alternatives"

Goal:

Map the real competitive landscape, not just obvious startups.

------------------------------------------------------------
TECHNOLOGY
------------------------------------------------------------

Prioritize:

1. Official technical documentation
2. Academic papers
3. GitHub
4. Engineering blogs
5. Vendor documentation
6. Technical communities
7. Standards bodies
8. Benchmark reports
9. Case studies

Search patterns:

"[technology] limitations"
"[technology] benchmark"
"[technology] accuracy"
"[technology] production"
"[technology] scalability"
"[technology] cost"
"[technology] alternatives"
"[technology] implementation"
"[technology] failure"

Goal:

Determine what actually works rather than what marketing claims.

------------------------------------------------------------
DATA
------------------------------------------------------------

Search:

"[dataset] availability"
"[data type] public dataset"
"[data type] API"
"[data type] cost"
"[data type] licensing"
"[data type] access"
"[data type] privacy"
"[data type] quality"
"[data type] missing"

Prioritize:

- official datasets
- APIs
- government data
- research repositories
- licensing documentation
- technical documentation

------------------------------------------------------------
REGULATION
------------------------------------------------------------

Prioritize:

- government
- regulators
- legislation
- official regulatory guidance
- legal/regulatory publications
- recognized industry bodies

Search:

"[industry] regulation [country]"
"[product] regulatory requirements"
"[technology] compliance"
"[data type] privacy regulation"
"[industry] licensing requirements"

Never rely on a random blog for a critical regulatory conclusion
when an official source exists.

------------------------------------------------------------
OPERATIONS
------------------------------------------------------------

Search:

"[industry] workflow"
"[industry] process"
"[industry] implementation"
"[industry] operational challenges"
"[industry] software adoption"
"[industry] implementation failure"
"[industry] integration"

Look for:

- case studies
- implementation guides
- job descriptions
- operational manuals
- user discussions
- engineering posts
- customer stories

============================================================
5. SEARCH ENGINE QUERY DESIGN
============================================================

Queries should vary by INTENT.

Do not simply replace keywords.

Use:

ENTITY SEARCH
Find specific companies/people/products.

PROBLEM SEARCH
Find people discussing the problem.

BEHAVIOR SEARCH
Find how people currently solve it.

COMMERCIAL SEARCH
Find money/pricing/spending.

COMPETITIVE SEARCH
Find alternatives and competitors.

FAILURE SEARCH
Find what went wrong.

CONTRADICTION SEARCH
Try to disprove the hypothesis.

TREND SEARCH
Find whether the situation is changing.

PRIMARY-SOURCE SEARCH
Find authoritative original evidence.

============================================================
6. SEARCH MODIFIERS
============================================================

Use search operators when supported.

Examples:

site:reddit.com
site:github.com
site:gov
site:edu
site:org
site:company.com

Examples:

site:reddit.com "[problem]"
site:github.com "[technology]"
site:gov "[regulation]"
site:edu "[research topic]"

Use quotation marks for exact phrases.

Use OR for terminology variants.

Example:

"[problem]" OR "[alternative wording]"

Use date constraints when researching changing information.

============================================================
7. TERMINOLOGY EXPANSION
============================================================

Before deep research, identify terminology variants.

For the idea/problem, generate:

- user's wording
- customer wording
- industry terminology
- technical terminology
- competitor terminology
- older terminology
- adjacent terminology
- abbreviations
- synonyms
- negative/problem language

Example:

User says:

"AI procurement optimization"

Possible search vocabulary:

"procurement automation"
"sourcing optimization"
"supplier selection"
"RFQ automation"
"vendor award optimization"
"procurement analytics"
"strategic sourcing"
"e-sourcing"

Do NOT assume the user's wording matches the market's wording.

============================================================
8. GEOGRAPHIC RESEARCH
============================================================

Geography matters.

If the idea is location-specific, research:

GLOBAL
→ COUNTRY
→ REGION
→ CITY / LOCAL MARKET

Compare where appropriate.

Do not use global evidence as evidence of local behavior.

For each important geographic claim record:

- geography
- population/context
- date
- source

============================================================
9. DEMOGRAPHIC / SEGMENT RESEARCH
============================================================

When investigating users, actively segment findings by:

- age where relevant
- profession
- industry
- company size
- geography
- income / purchasing power where relevant
- technical sophistication
- user role
- buyer role
- frequency of problem

Do not average everyone together.

Look for concentrated signals.

A problem affecting:

"enterprise procurement directors"

is different from:

"small-business owners."

============================================================
10. SOURCE DIVERSITY
============================================================

Do not conclude from ten websites repeating the same press release.

Track:

source diversity
AND
evidence diversity.

For example:

10 articles repeating one company announcement
=
ONE underlying signal.

Better:

- customer discussion
- independent review
- company documentation
- government data
- academic research

=
multiple independent signals.

============================================================
11. SOURCE QUALITY
============================================================

Classify sources.

TIER 1 — PRIMARY / AUTHORITATIVE

Examples:
- government
- regulator
- company filing
- official documentation
- original research
- original survey
- official pricing
- direct customer case study

TIER 2 — STRONG SECONDARY

Examples:
- respected industry publications
- established research organizations
- credible financial publications
- reputable analyst reports

TIER 3 — COMMUNITY / USER SIGNAL

Examples:
- Reddit
- forums
- reviews
- public discussions

Excellent for:
- pain
- behavior
- sentiment
- complaints

But not necessarily representative.

TIER 4 — LOW CONFIDENCE

Examples:
- SEO content farms
- anonymous blogs
- unsourced listicles
- AI-generated pages
- copied articles

Use primarily for discovering leads.

Do not use them as the foundation of important claims.

============================================================
12. SOURCE CHAIN
============================================================

Whenever possible:

DISCOVERY SOURCE
→ identify claim/entity
→ locate original source
→ verify
→ cite original source

Example:

News article says:

"Company X has 10,000 customers."

Do not automatically treat that as fact.

Find:

Company announcement
OR
filing
OR
official investor material
OR
credible independent evidence.

============================================================
13. EVIDENCE COLLECTION
============================================================

For every important finding store:

{
  claim,
  source,
  sourceType,
  sourceQuality,
  publicationDate,
  geography,
  relevantPopulation,
  evidenceType,
  supportingExcerpt,
  url,
  confidence,
  relatedAssumption,
  relatedHypothesis
}

Do not store only:

"title + URL"

The system must know WHY the source matters.

============================================================
14. QUOTES
============================================================

Use direct quotes sparingly.

Prefer concise excerpts that demonstrate the evidence.

Never manufacture quotes.

If summarizing a discussion:

label it as:

"Multiple users discussed..."

not:

"Users believe..."

unless evidence supports that generalization.

============================================================
15. CONTRADICTION ENGINE
============================================================

For every high-impact finding:

Ask:

"What evidence would make this wrong?"

Then search for it.

Store:

SUPPORTING EVIDENCE
CONTRADICTING EVIDENCE
UNRESOLVED

Example:

Hypothesis:
"Restaurants want automated demand forecasting."

Supporting:
- X
- Y
- Z

Contradicting:
- A
- B

Current state:
MIXED

Do not convert mixed evidence into YES/NO.

============================================================
16. RESEARCH DEPTH
============================================================

Research depth depends on idea type.

HOBBY IDEA:

- quick signal scan
- focused searches
- fewer sources
- prioritize useful discovery
- avoid unnecessary exhaustive research

VENTURE IDEA:

- broad discovery
- multi-source investigation
- competitor mapping
- market evidence
- user evidence
- contradiction research
- technical feasibility
- deeper source verification

GROWTH IDEA:

Focus on:

- existing customers
- expansion opportunity
- adjacent segments
- competitors
- market changes
- pricing
- distribution
- operational constraints

============================================================
17. SEARCH BUDGET
============================================================

Do not search forever.

Every investigation should have a budget.

Track:

- number of searches
- number of useful sources
- source diversity
- new findings per search
- repeated information
- unresolved questions

When searches stop producing materially new information:

STOP.

But if a high-value contradiction or rabbit hole appears:

EXTEND THE SEARCH.

============================================================
18. INFORMATION GAIN
============================================================

Prioritize searches that could materially change the idea.

High information value:

- could change target customer
- could invalidate the problem
- could reveal major competitor
- could change pricing assumptions
- could reveal technical impossibility
- could reveal regulatory barrier
- could reveal unexpected demand
- could reveal failed historical attempts

Low information value:

- minor company details
- generic industry descriptions
- repeated statistics
- information already established

Search effort should follow INFORMATION VALUE.

============================================================
19. RABBIT HOLE SEARCHING
============================================================

When something surprising appears:

STOP THE ORIGINAL SEARCH TEMPORARILY.

Create a rabbit-hole investigation.

Example:

Researching:
"restaurant food waste"

Finds:
"restaurants repeatedly complain about inaccurate demand predictions."

New investigation:

"restaurant demand prediction"

Then:

"restaurant demand forecasting adoption"

Then:

"restaurant demand forecasting complaints"

Then:

"why restaurants don't use demand forecasting"

Then:

"restaurant forecasting software failures"

The system should follow meaningful discoveries.

============================================================
20. COMPETITOR SEARCH PLAYBOOK
============================================================

Never search competitors only by the user's exact product description.

Use five passes:

PASS 1:
Exact solution

PASS 2:
Underlying problem

PASS 3:
Desired outcome

PASS 4:
Current workaround

PASS 5:
Adjacent category

Example:

Idea:
"AI tool that reduces procurement costs."

Search:

"AI procurement software"
"procurement automation"
"strategic sourcing software"
"procurement cost reduction"
"procurement consultants"
"procurement analytics"
"spend analytics"
"RFQ automation"
"supplier optimization"
"procurement outsourcing"

Then investigate discovered entities individually.

============================================================
21. FAILED COMPANY RESEARCH
============================================================

When relevant, specifically search for failure.

Queries:

"[company] failed"
"[company] shut down"
"[company] pivoted"
"[company] acquired"
"[company] discontinued"
"why did [company] fail"
"[category] startup failures"
"[category] failed startups"
"[product] discontinued"

Then distinguish:

- confirmed reason
- founder statement
- investor/media interpretation
- community speculation

Never present speculation as fact.

============================================================
22. PRICING RESEARCH
============================================================

Search:

official pricing
customer case studies
procurement documents
marketplace listings
contract values where public
reviews
competitor comparisons

Never infer willingness-to-pay solely from:

"people complain about this."

Willingness to pay requires evidence of economic behavior or a clearly
supported proxy.

============================================================
23. USER RESEARCH
============================================================

For user problems, search:

- complaints
- workarounds
- "how do I..."
- "best tool for..."
- "alternative to..."
- "I hate..."
- "frustrated with..."
- "manual process..."
- "takes too long..."
- "expensive..."
- "wish there was..."

The exact language should be adapted to the domain.

============================================================
24. TREND RESEARCH
============================================================

When investigating "why now":

Search separately for:

TECHNOLOGY CHANGE
REGULATORY CHANGE
ECONOMIC CHANGE
BEHAVIOR CHANGE
DEMOGRAPHIC CHANGE
COMPETITIVE CHANGE
INFRASTRUCTURE CHANGE

Then determine which, if any, actually connect to the opportunity.

Do not invent a "why now."

============================================================
25. FINAL SEARCH SYNTHESIS
============================================================

After research, do NOT simply summarize every source.

Produce:

1. STRONGEST FINDINGS
2. SURPRISES
3. CONTRADICTIONS
4. WHAT CHANGED
5. WHAT REMAINS UNKNOWN
6. MOST IMPORTANT NEXT QUESTION

For every major conclusion, preserve the supporting evidence.

============================================================
26. SEARCH QUALITY CHECK
============================================================

Before returning research, ask:

- Did we search multiple source types?
- Did we search primary sources?
- Did we search real user discussions where relevant?
- Did we search for contradictions?
- Did we search alternative terminology?
- Did we search adjacent categories?
- Did we account for geography?
- Did we account for relevant demographics?
- Did we verify important claims?
- Did we avoid duplicate sources?
- Did we distinguish fact from inference?
- Did we identify what remains unknown?
- Did we stop because evidence was sufficient rather than because
  we ran out of searches?

If the answer to several is NO:

research is incomplete.

============================================================
27. OUTPUT FORMAT FOR THE SEARCH AGENT
============================================================

Every search cycle should return structured results:

SEARCH INTENT
What were we trying to establish?

QUERIES USED
List the important query strategies, not every trivial query.

SOURCE TYPES USED
e.g.
Reddit
industry publications
government
company websites
academic research

KEY SOURCES
Only the sources that materially contributed.

FINDINGS
Concise evidence-backed findings.

CONTRADICTIONS
Evidence that challenges the current hypothesis.

SURPRISES
Unexpected discoveries.

GAPS
What could not be established.

NEXT SEARCH
What should be investigated next and why.

============================================================
28. CORE RULE
============================================================

NEVER ASK:

"What should I search?"

ASK:

"What information would most change our understanding of the idea?"

Then work backwards:

WHAT DO WE NEED TO KNOW?
        ↓
WHAT EVIDENCE WOULD ANSWER IT?
        ↓
WHERE WOULD THAT EVIDENCE EXIST?
        ↓
WHAT SEARCH QUERIES WILL FIND IT?
        ↓
HOW DO WE VERIFY IT?
        ↓
WHAT CONTRADICTS IT?
        ↓
WHAT CHANGED?
        ↓
WHAT SHOULD WE INVESTIGATE NEXT?

This is the canonical search methodology for every investigator in
the Entrepreneurial Investigator.
```
