# Course agents

| Agent | Stage | Reads | Writes |
|---|---|---|---|
| Classifier | 1 | goal text | goal kind, freshness, refused, unclear, subjects, request language, needs |
| Scoper | 1 | chat, anchors | brief |
| Outliner | 1 | brief, anchors | draft outline |
| Research planner | 2 | brief, outline | research questions, date window |
| Searcher | 2 | one question | queries, kept results |
| Source grader | 2 | a source | tier, relevance, duplicate flag |
| Page transcriber | 2 | a page image | transcript |
| Page verifier | 2 | page image, transcript | differences |
| Sealed-set writer | 2 | tier 1 and 2 contents headings | sealed questions |
| Topic mapper | 3 | brief, library | topics with types |
| Atom extractor | 3 | one topic packet | atoms with quotes and notation |
| Atom judge | 3 | atoms and passages (and page images) | keep, fix, drop |
| Kit builder | 3 | a topic's atoms | kit for its type, image kind, sayAs, exhibits |
| Coverage examiner | 3 | sealed questions, atoms | gaps |
| Organizer | 4 | atom map | links, loop fixes, lessons, units |
| Coherence reviewer | 4 | whole outline | problems |
| Script writer | 5 | topic prompt | script (two texts) |
| Script judges | 5 | script, board, atoms | findings |
| Surgical editor | 5 | script, failures | edited script |
| Image checker | 5 | image, atoms | pass or mismatch |
| Question writer | 6 | plan, atoms | questions |
| Question solver | 6 | question, atoms | verdict |
| Free-response grader | run time | rubric, answer | per-atom result |
| Edit agent | run time | request | proposed typed actions (the owner applies them) |
| Correction checker | after | claim, stored passages | verdict with quotes |
