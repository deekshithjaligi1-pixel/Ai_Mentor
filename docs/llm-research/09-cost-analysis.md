# Phase 9.3: Cost Analysis

## Status

Structure and formulas ready. Prices and volumes are added with dated sources. Empty cells mean not yet filled.

## Assumptions

| Item                                              | Value | Source and date |
| ------------------------------------------------- | ----- | --------------- |
| Gemini model and price per 1M input/output tokens |       |                 |
| Groq model and price per 1M input/output tokens   |       |                 |
| Monthly requests per workflow                     |       |                 |
| Avg input/output tokens per workflow              |       |                 |
| Retry and fallback rate                           |       |                 |
| Hardware price and lifetime (months)              |       |                 |
| Electricity price and power draw                  |       |                 |
| Cloud GPU hourly price and billable hours         |       |                 |
| Maintenance and operations hours per month        |       |                 |
| Quality-accepted rate (from Phase 4-5 scores)     |       |                 |

## Formulas

- Monthly input cost = monthly requests x average input tokens x input price
- Monthly output cost = monthly requests x average output tokens x output price
- Cloud cost = hourly instance price x billable hours + storage + networking + monitoring
- Local cost = hardware amortization + electricity + maintenance
- Hybrid cost = self-hosted infrastructure + remaining external provider cost
- Cost per accepted result = total attributable cost / quality-accepted results

Billable calls include retries and fallbacks. Costs are not double counted.

## Per-workflow external cost (current setup)

| Workflow         | Monthly requests | Input cost | Output cost | Retry/fallback cost | Total |
| ---------------- | ---------------- | ---------- | ----------- | ------------------- | ----- |
| Lesson script    |                  |            |             |                     |       |
| Summary          |                  |            |             |                     |       |
| Quiz             |                  |            |             |                     |       |
| Flashcards       |                  |            |             |                     |       |
| Syllabus         |                  |            |             |                     |       |
| Code explanation |                  |            |             |                     |       |

## Scenario comparison

| Scenario | Monthly requests | External only | Local | Cloud-hosted | Hybrid |
| -------- | ---------------- | ------------- | ----- | ------------ | ------ |
| Low      |                  |               |       |              |        |
| Expected |                  |               |       |              |        |
| High     |                  |               |       |              |        |

## Cost per accepted result and break-even

| Option        | Cost per accepted result | Break-even monthly volume |
| ------------- | ------------------------ | ------------------------- |
| External only |                          |                           |
| Local         |                          |                           |
| Cloud-hosted  |                          |                           |
| Hybrid        |                          |                           |

## Findings

To be written from the tables only. Self-hosting is not assumed to be cheaper.

## Reproducibility

Calculation script or sheet: experiments/llm/results/cost_model.py (or .xlsx)

## Limitations

- Prices change. Every price carries a date.
- Volumes are estimates unless taken from real logs.
