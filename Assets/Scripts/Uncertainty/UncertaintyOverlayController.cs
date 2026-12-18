using System.Collections.Generic;
using Ordinal.CardinalSdk.Schema;
using Ordinal.SandTable;
using UnityEngine;

namespace Ordinal.Uncertainty
{
    public enum HeatmapOverlayMode
    {
        None = 0,
        ContestedRiskDensity = 1,
        ObjectiveArrivalIsochrone = 2
    }

    /// <summary>
    /// Visualizes Cardinal Monte Carlo stochastic outputs on the 3D Holographic Sand Table:
    /// spatial risk/arrival probability surfaces and deterministic Philox branch replay scrubbing.
    /// </summary>
    public sealed class UncertaintyOverlayController : MonoBehaviour
    {
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private Transform unitTokenContainer;
        [SerializeField] private GameObject defaultUnitTokenPrefab;

        private readonly Dictionary<string, Transform> _unitTokens = new Dictionary<string, Transform>();
        private Gradient _riskGradient;
        private Gradient _arrivalGradient;
        private RolloutReplayResponse _activeReplay;

        private void Awake()
        {
            _riskGradient = BuildGradient(new Color(0.15f, 0.65f, 0.30f), new Color(0.95f, 0.75f, 0.15f), new Color(0.92f, 0.18f, 0.18f));
            _arrivalGradient = BuildGradient(new Color(0.10f, 0.25f, 0.55f), new Color(0.15f, 0.70f, 0.88f), new Color(0.85f, 0.98f, 1.00f));
        }

        public void SpawnOrResetTokens(ScenarioSpec scenario)
        {
            if (sandTable == null || scenario?.units == null) return;

            foreach (UnitSpec unit in scenario.units)
            {
                if (!_unitTokens.TryGetValue(unit.unit_id, out Transform token) || token == null)
                {
                    GameObject go = defaultUnitTokenPrefab != null
                        ? Instantiate(defaultUnitTokenPrefab, unitTokenContainer != null ? unitTokenContainer : sandTable.transform)
                        : GameObject.CreatePrimitive(PrimitiveType.Cube);
                    go.name = $"Token_{unit.unit_id}";
                    go.transform.SetParent(unitTokenContainer != null ? unitTokenContainer : sandTable.transform, worldPositionStays: false);
                    go.transform.localScale = Vector3.one * 0.028f;

                    var renderer = go.GetComponent<Renderer>();
                    if (renderer != null)
                    {
                        renderer.material.color = unit.faction == Faction.Blue
                            ? new Color(0.18f, 0.52f, 0.96f)
                            : new Color(0.92f, 0.24f, 0.24f);
                    }

                    token = go.transform;
                    _unitTokens[unit.unit_id] = token;
                }

                token.localPosition = sandTable.WorldMetersToTableLocal(unit.pos_x_m, unit.pos_y_m) + Vector3.up * 0.015f;
                token.gameObject.SetActive(true);
            }
        }

        public void DisplayMonteCarloSurface(MonteCarloResponse response, HeatmapOverlayMode mode)
        {
            if (sandTable == null || response == null) return;

            switch (mode)
            {
                case HeatmapOverlayMode.ContestedRiskDensity:
                    sandTable.ApplyProbabilityHeatmap(response.spatial_risk_heatmap, _riskGradient);
                    break;
                case HeatmapOverlayMode.ObjectiveArrivalIsochrone:
                    sandTable.ApplyProbabilityHeatmap(response.spatial_arrival_prob, _arrivalGradient);
                    break;
            }
        }

        public void LoadBranchReplay(RolloutReplayResponse replay)
        {
            _activeReplay = replay;
            ScrubReplayNormalized(0f);
        }

        public void ScrubReplayNormalized(float normalizedTime)
        {
            if (_activeReplay?.frames == null || _activeReplay.frames.Count == 0 || sandTable == null)
            {
                return;
            }

            int frameIdx = Mathf.Clamp(
                Mathf.RoundToInt(Mathf.Clamp01(normalizedTime) * (_activeReplay.frames.Count - 1)),
                0,
                _activeReplay.frames.Count - 1);

            ReplayFrame frame = _activeReplay.frames[frameIdx];
            foreach (UnitPoseSample sample in frame.units)
            {
                if (_unitTokens.TryGetValue(sample.unit_id, out Transform token) && token != null)
                {
                    token.localPosition = sandTable.WorldMetersToTableLocal(sample.pos_x_m, sample.pos_y_m) + Vector3.up * 0.015f;
                    float healthScale = Mathf.Lerp(0.012f, 0.028f, Mathf.Clamp01(sample.strength / 100f));
                    token.localScale = Vector3.one * healthScale;
                    token.gameObject.SetActive(sample.strength > 1.0f);
                }
            }
        }

        private static Gradient BuildGradient(Color c0, Color cMid, Color c1)
        {
            var g = new Gradient();
            g.SetKeys(
                new[]
                {
                    new GradientColorKey(c0, 0f),
                    new GradientColorKey(cMid, 0.5f),
                    new GradientColorKey(c1, 1f)
                },
                new[]
                {
                    new GradientAlphaKey(0f, 0f),
                    new GradientAlphaKey(0.85f, 0.5f),
                    new GradientAlphaKey(1f, 1f)
                });
            return g;
        }
    }
}
