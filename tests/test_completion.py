"""Completion model: the fit is a proper logit and its predictions behave sensibly."""
import numpy as np
import pandas as pd

from radar import arb, completion


def test_newton_logit_matches_a_known_answer():
    # one binary feature: the MLE equals the log odds in each group
    x = np.array([0] * 10 + [1] * 10, float)
    y = np.array([1] * 8 + [0] * 2 + [1] * 5 + [0] * 5, float)
    fit = completion.fit_logit(np.column_stack([np.ones(20), x]), y)
    assert abs(fit["b"][0] - np.log(8 / 2)) < 1e-8
    assert abs(fit["b"][1] - (np.log(5 / 5) - np.log(8 / 2))) < 1e-8


def test_fit_on_past_offers_is_reported_with_out_of_sample_scores():
    f = completion.evaluate()
    assert f["n"] >= 80 and f["n_failed"] >= 15
    names = [c["name"] for c in f["coefficients"]]
    assert names == ["const"] + completion.FEATURES
    assert all(np.isfinite(c["se"]) and c["se"] > 0 for c in f["coefficients"])
    assert 0 <= f["lr_p"] <= 1
    assert f["loo"]["model"]["logloss"] > 0 and f["loo"]["base_rate"]["auc"] is None
    assert {"target", "completed", "loo_p"} <= set(f["sample"][0])


def test_predictions_fall_with_an_outstanding_acceptance_hurdle_and_for_possible_offers():
    f = completion.evaluate()
    live = arb.load()
    base = live[live["ticker"] == "ITRK.L"].copy()
    hurdle = base.assign(hurdle=1)
    possible = base.assign(status="possible")
    p0, p1, p2 = (completion.predict(x, f).iloc[0] for x in (base, hurdle, possible))
    assert 0.05 <= p1 < p0 <= 0.99
    assert p2 < p0
