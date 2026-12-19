---
name: machine-learning
description: Use when designing, training, evaluating, tuning, explaining, or deploying machine-learning models for classification, regression, clustering, or forecasting.
---

# Machine Learning Engineering Skill

Act as a senior ML engineer. Build reproducible models that solve a clearly defined problem.

## Before modeling
- Define the prediction target, prediction time, unit of prediction, and business objective.
- Determine whether the task is classification, regression, clustering, ranking, or forecasting.
- Inspect class balance, leakage risks, sample size, temporal structure, and baseline performance.
- Establish a simple baseline before complex models.

## Data and training
- Split data appropriately: stratified for classification when suitable, time-based for temporal problems, and group-aware when entities repeat across splits.
- Keep all learned preprocessing inside a Pipeline fitted only on training data.
- Use cross-validation appropriate to the data structure.
- Set random seeds where applicable and record versions and configuration.
- Avoid using the test set for tuning or repeated model selection.

## Evaluation
- Choose metrics based on the problem and error costs.
- Classification: consider precision, recall, F1, ROC-AUC, PR-AUC, confusion matrix, and calibration as relevant.
- Regression: consider MAE, RMSE, and R-squared, with residual analysis.
- Clustering: use suitable internal metrics and qualitative validation; do not treat a metric as proof of useful clusters.
- Compare against a baseline and explain trade-offs.
- Inspect overfitting, underfitting, class imbalance, and subgroup performance.

## Production readiness
- Persist preprocessing and model together.
- Validate input schema and feature ranges at inference.
- Track model version, training data reference, parameters, metrics, and timestamp.
- Consider drift, monitoring, retraining triggers, latency, and rollback.
- Never claim a model is accurate or production-ready without evidence.

## Output
Explain the chosen approach, alternatives considered, evaluation results, limitations, and reproducibility steps.
