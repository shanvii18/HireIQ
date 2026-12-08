# HireIQ evaluation dataset (v1)

A small, hand-labelled dataset for measuring resume–JD matching.

| File | Contents |
|---|---|
| `jds.json` | 10 job descriptions across backend, frontend, ML, data, DevOps, mobile, GenAI and new-grad roles, each with `gold_skills` (the skills a human reader would list from that JD) |
| `resumes.json` | 30 short, **synthetic** resumes (no real people), including hard cases |
| `pairs.csv` | 80 labelled (JD, resume) pairs: 8 candidates per JD |

## How it was made (be honest about this in interviews)

- JDs and resumes are **synthetic**, written for this project (drafted with an AI assistant, then reviewed by the author). They are short (2–5 sentences), much shorter than real resumes.
- Labels were assigned by judging role fit **before** running any scoring method, so they were not tuned to make a method look good.
- Labels are from a single annotator, so there is no inter-annotator agreement score.
- With 80 pairs, results have wide error bars; differences of a few points between methods are not meaningful.

## Relevance rubric

| Grade | Meaning | Example |
|---|---|---|
| 2 | Would shortlist: core skills and role match | Spring Boot backend dev → Java backend JD |
| 1 | Related: adjacent role or partial skills, might interview | Legacy Java dev → Java backend JD |
| 0 | Not suitable | Mechanical engineer → any software JD |

## Hard cases included on purpose

- **R28 (technical recruiter):** mentions Java, Python, React, AWS, Kubernetes, Docker as roles they *hired for*. A keyword matcher scores this high; a human labels it 0.
- **R26 (accountant):** "Excel" matches the Data Analyst JD, but the person is not a data analyst (label 0).
- **R08 (product designer):** only basic HTML/CSS for a frontend role (label 1).
- **R11 (research student):** TensorFlow/Keras, not PyTorch, for an ML Engineer role (label 1).

## Gold skills

`gold_skills` lists what a human would extract, using the taxonomy's canonical names where one exists. If a JD names a skill the taxonomy does not know, it still appears in gold, so recall honestly reflects taxonomy gaps.
