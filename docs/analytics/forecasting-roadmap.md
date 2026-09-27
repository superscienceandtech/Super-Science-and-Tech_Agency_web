# Forecasting roadmap

Status: **architecture only**. P14.1 ships no forecast, prediction, trend line, confidence interval, or model. Every figure on the analytics pages is a count, sum, average, or median of stored records.

This document says what must be true before a forecast may be shown, so that a future phase can build one without fabricating numbers.

## 1. Why there is no forecast today

| Requirement | Current state |
|---|---|
| Stage history | `lead_status_history` exists from P14.1 onward. Leads created before deployment have no history, and none is reconstructed. |
| History depth | Zero days of recorded history at deployment. Seasonal CRM and billing patterns need at least one full year; weekly patterns need several months. |
| Clean time series | Lead, ticket, invoice, and payment timestamps are reliable. Reopened tickets keep only their latest `resolved_at`, so resolution-time series are an approximation of the last resolution, not of every resolution. |
| Volume | Per-organization volumes in development are tens of records. Small counts make any per-organization model mostly noise. |
| Ground truth for evaluation | None yet: a forecast cannot be evaluated until the period it predicts has passed and been recorded. |

Showing a forecast now would mean inventing data or presenting noise as a prediction. Both are forbidden.

## 2. Candidate questions (future)

Each is a separate model with its own evaluation. None is promised.

1. Leads expected to be created next month, per organization or overall.
2. Probability that a lead in a given stage reaches WON, from recorded transitions only.
3. Support tickets expected next week (staffing input, not a commitment).
4. Invoice amounts expected to be paid in the next 30 days, per currency. Currencies are never mixed or converted.

## 3. Data requirements before any model is trained

- **Minimum history**: at least 12 months of `lead_status_history` for CRM models; at least 6 months of tickets for support volume. The minimum is checked per organization and per question; below it the answer is "not enough history", not a number.
- **Only recorded facts**: training data comes from the same tables the analytics module reads. No imputed stage history for leads created before P14.1.
- **Tenant isolation**: a model trained on several organizations may leak one organization's pattern into another's prediction. Default to per-organization models, or pooled models that output only pooled figures to staff who can see every pooled organization. The analytics scope rules (`staffAnalyticsScope`) apply to predictions exactly as they apply to counts.
- **Frozen snapshots**: training reads a dated snapshot so that a later edit (for example a lead moved back from WON) does not silently change the training set.

## 4. Method requirements

- **Train / validation split by time**: validation data is strictly later than training data. Random splits leak the future.
- **Leakage prevention**: a feature is allowed only if its value was known at the prediction time. For example, a lead's current status must not be a feature when predicting whether that lead will be won; `leads.updated_at` also leaks, because it changes when the outcome is recorded.
- **Baselines first**: every model must beat simple baselines on the validation period before it is considered:
  - last period's value (naive),
  - same period last year (seasonal naive), when a year of data exists,
  - trailing mean of the last N periods.
- **Evaluation metrics**: MAE and MAPE (or sMAPE when counts can be zero) for volumes; Brier score and calibration curves for probabilities. Results are published per organization size band, not only overall.
- **Uncertainty**: a point forecast is never shown alone. Prediction intervals must come from a method whose coverage is measured on the validation period (for example, empirical quantiles of back-test errors). An interval that has not been validated is not shown.

## 5. Presentation requirements

- Labelled "Forecast" or "Experimental estimate" everywhere it appears, including CSV and PDF exports, with the model version and training cut-off date.
- Visually distinct from recorded figures; never summed with actual figures.
- Money forecasts are per currency, returned as decimal strings, and never computed with floating point.
- No automated business decisions are taken from a forecast.

## 6. Monitoring (once a forecast exists)

- Record each published forecast with its model version and inputs' cut-off.
- When the period closes, store the error against the recorded actual.
- Alert when rolling error exceeds the validated error by an agreed factor; withdraw the forecast (show "not available") rather than show a degraded one.
- Re-validate after schema changes to the source tables.

## 7. Prerequisites checklist for the phase that builds it

- [ ] 12+ months of recorded stage history in production.
- [ ] A documented question, owner, and acceptable error for each forecast.
- [ ] Back-test harness with time-based splits and the three baselines.
- [ ] Interval coverage measured on held-out periods.
- [ ] Security review of cross-organization training.
- [ ] UI and export labelling reviewed.
