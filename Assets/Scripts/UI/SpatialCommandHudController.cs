using Ordinal.CardinalSdk.Schema;
using Ordinal.Core;
using Ordinal.SandTable;
using Ordinal.Uncertainty;
using Ordinal.Visualization;
using UnityEngine;
using UnityEngine.UI;

namespace Ordinal.UI
{
    public enum DoctrinalTrainingStage
    {
        OpordBrief = 1,
        IpbTerrainOakoc = 2,
        CoaAndSyncMatrix = 3,
        DecisionPointWargame = 4,
        DoctrinalAar = 5
    }

    /// <summary>
    /// World-Space Mixed Reality Command HUD floating alongside the Holographic Sand Table on Meta Quest 3.
    /// Guides trainees across the 5-Stage Doctrinal Training Cycle (OPORD -> IPB/OAKOC -> COA/DIME -> Decision Wargame -> 6-Principle Graded AAR).
    /// </summary>
    public sealed class SpatialCommandHudController : MonoBehaviour
    {
        [SerializeField] private OrdinalCommandSession commandSession;
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private UncertaintyOverlayController uncertaintyOverlay;
        [SerializeField] private OverseeingGiantLodController giantLod;

        [Header("World-Space UI Bindings (Optional — Auto-Built if Null)")]
        [SerializeField] private Text headerTitleText;
        [SerializeField] private Text opordAndDoctrinalStageText;
        [SerializeField] private Text metricsSummaryText;
        [SerializeField] private Text branchesAndSweepText;
        [SerializeField] private RawImage fanChartImage;
        [SerializeField] private Slider replayTimelineSlider;

        public DoctrinalTrainingStage ActiveStage { get; private set; } = DoctrinalTrainingStage.OpordBrief;
        private MonteCarloResponse _latestResponse;
        private Texture2D _fanChartTex;

        private void Awake()
        {
            _fanChartTex = new Texture2D(256, 96, TextureFormat.RGBA32, mipChain: false)
            {
                wrapMode = TextureWrapMode.Clamp,
                filterMode = FilterMode.Bilinear
            };
            if (fanChartImage != null)
            {
                fanChartImage.texture = _fanChartTex;
            }
        }

        private void OnEnable()
        {
            if (commandSession != null)
            {
                commandSession.OnSimulationCompleted += HandleSimulationCompleted;
                commandSession.OnCoaSweepCompleted += HandleCoaSweepCompleted;
            }
            if (replayTimelineSlider != null)
            {
                replayTimelineSlider.onValueChanged.AddListener(HandleTimelineScrub);
            }
        }

        private void OnDisable()
        {
            if (commandSession != null)
            {
                commandSession.OnSimulationCompleted -= HandleSimulationCompleted;
                commandSession.OnCoaSweepCompleted -= HandleCoaSweepCompleted;
            }
            if (replayTimelineSlider != null)
            {
                replayTimelineSlider.onValueChanged.RemoveListener(HandleTimelineScrub);
            }
        }

        // UI Button Hooks for XR Ray / Poke Interactors
        public async void OnSelectSingaporeJohorClicked()
        {
            if (commandSession == null) return;
            commandSession.LoadSingaporeJohorTheater();
            RefreshHeader();
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleNightOperationsClicked()
        {
            if (commandSession?.CurrentRequest?.scenario == null) return;
            commandSession.CurrentRequest.scenario.is_night_operations =
                !commandSession.CurrentRequest.scenario.is_night_operations;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleStealthEmconClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.radar_emcon_silent =
                !commandSession.CurrentRequest.plan.radar_emcon_silent;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleSmartPrecisionClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.precision_munitions_only =
                !commandSession.CurrentRequest.plan.precision_munitions_only;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnSelectEchelonClicked(int echelonIndex)
        {
            if (commandSession == null) return;
            commandSession.LoadEchelonPreset((EchelonPack)Mathf.Clamp(echelonIndex, 0, 2));
            RefreshHeader();
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleNightOperationsClicked()
        {
            if (commandSession?.CurrentRequest?.scenario == null) return;
            commandSession.CurrentRequest.scenario.is_night_operations =
                !commandSession.CurrentRequest.scenario.is_night_operations;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleStealthEmconClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.radar_emcon_silent =
                !commandSession.CurrentRequest.plan.radar_emcon_silent;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleSmartPrecisionClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.precision_munitions_only =
                !commandSession.CurrentRequest.plan.precision_munitions_only;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnRunCoaSweepClicked()
        {
            if (commandSession == null) return;
            await commandSession.RunCoaSensitivitySweepAsync(4000);
        }

        public async void OnSelectBranchClicked(int branchIndex)
        {
            if (commandSession == null) return;
            await commandSession.SelectOutcomeBranchForRehearsalAsync(branchIndex);
        }

        public void OnToggleGroundEyeLosClicked()
        {
            if (sandTable == null || commandSession?.CurrentRequest == null) return;
            if (sandTable.PerspectiveMode == SpatialPerspectiveMode.TabletopHologram)
            {
                var units = commandSession.CurrentRequest.scenario.units;
                UnitSpec vantage = units.Count > 0 ? units[0] : new UnitSpec();
                sandTable.SetPerspective(SpatialPerspectiveMode.GroundEyeLevel1To1, vantage.pos_x_m, vantage.pos_y_m);
            }
            else
            {
                sandTable.SetPerspective(SpatialPerspectiveMode.TabletopHologram);
            }
        }

        private void HandleTimelineScrub(float normalizedValue)
        {
            if (uncertaintyOverlay != null)
            {
                uncertaintyOverlay.ScrubReplayNormalized(normalizedValue);
            }
        }

        public void OnSelectDoctrinalStageClicked(int stageIndex)
        {
            ActiveStage = (DoctrinalTrainingStage)Mathf.Clamp(stageIndex, 1, 5);
            RefreshDoctrinalStagePanel();
        }

        public async void OnUpdateStrategicDimeLevers(float diplomatic, float infoCyber, int roeLevel, float economicSurge)
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.strategic_dime = new StrategicDimeLevers
            {
                diplomatic_coalition_posture = Mathf.Clamp01(diplomatic),
                info_cyber_counter_c2 = Mathf.Clamp01(infoCyber),
                military_roe_level = (uint)Mathf.Clamp(roeLevel, 0, 2),
                economic_stockpile_surge = Mathf.Clamp01(economicSurge)
            };
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleNightOperationsClicked()
        {
            if (commandSession?.CurrentRequest?.scenario == null) return;
            commandSession.CurrentRequest.scenario.is_night_operations =
                !commandSession.CurrentRequest.scenario.is_night_operations;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleStealthEmconClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.radar_emcon_silent =
                !commandSession.CurrentRequest.plan.radar_emcon_silent;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        public async void OnToggleSmartPrecisionClicked()
        {
            if (commandSession?.CurrentRequest?.plan == null) return;
            commandSession.CurrentRequest.plan.precision_munitions_only =
                !commandSession.CurrentRequest.plan.precision_munitions_only;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        private void RefreshHeader()
        {
            if (headerTitleText != null && commandSession?.CurrentRequest != null)
            {
                headerTitleText.text = commandSession.CurrentRequest.scenario.title;
            }
            RefreshDoctrinalStagePanel();
        }

        private void RefreshDoctrinalStagePanel()
        {
            if (opordAndDoctrinalStageText == null || commandSession?.CurrentRequest == null) return;
            ScenarioSpec sc = commandSession.CurrentRequest.scenario;

            if (ActiveStage == DoctrinalTrainingStage.OpordBrief && sc.opord != null)
            {
                opordAndDoctrinalStageText.text =
                    $"[{sc.opord.classification_banner}] {sc.opord.command_role_title}\n" +
                    $"MISSION: {sc.opord.mission_statement}\n" +
                    $"ENEMY MLCOA: {sc.opord.situation_enemy_mlcoa}\n" +
                    $"INTENT END STATE: {sc.opord.commanders_intent_end_state}";
            }
            else if (ActiveStage == DoctrinalTrainingStage.DoctrinalAar && _latestResponse?.after_action_review != null)
            {
                AfterActionReview aar = _latestResponse.after_action_review;
                var sb = new System.Text.StringBuilder($"DIRECTING-STAFF GRADE: {aar.grade} ({aar.command_score:F1}/100)\n");
                foreach (DoctrinalPrincipleScore p in aar.principle_scores)
                {
                    sb.AppendLine($"[{p.status}] {p.principle}: {p.score:F0}/100");
                }
                sb.AppendLine($"FIX: {aar.recommended_fix}");
                opordAndDoctrinalStageText.text = sb.ToString();
            }
        }

        private void HandleSimulationCompleted(MonteCarloResponse res)
        {
            _latestResponse = res;
            RefreshHeader();
            if (metricsSummaryText != null)
            {
                int s = (int)Mathf.Clamp(res.stars_earned, 0, 3);
                string stars = new string('★', s) + new string('☆', 3 - s);
                metricsSummaryText.text =
                    $"{stars} (+{res.xp_awarded} XP)  |  Win: {res.mission_success_probability:P0}  |  Arrival: {res.objective_arrival_p50_sec / 60f:F0}m\n" +
                    $"Supply: {res.supply_line_integrity_pct:F0}%  |  Urban Safety: {res.urban_legitimacy_score:F0}%  |  {res.engine_backend} ({res.elapsed_ms:F0}ms)";
            }

            if (branchesAndSweepText != null && res.outcome_branches != null)
            {
                var sb = new System.Text.StringBuilder("OUTCOME BRANCHES:\n");
                for (int i = 0; i < res.outcome_branches.Count; i++)
                {
                    OutcomeClusterBranch b = res.outcome_branches[i];
                    sb.AppendLine($"[{i + 1}] {b.probability_weight:P1} — {b.label} (#{b.medoid_rollout_id})");
                }
                branchesAndSweepText.text = sb.ToString();
            }

            RenderFanChartTexture(res);
        }

        private void HandleCoaSweepCompleted(CoaSweepResponse sweep)
        {
            if (branchesAndSweepText == null || sweep == null) return;
            var sb = new System.Text.StringBuilder("5-COA SENSITIVITY SWEEP:\n");
            foreach (CoaVariantResult v in sweep.variants)
            {
                string star = v.recommended ? "★ " : "  ";
                sb.AppendLine($"{star}{v.variant_name}: {v.mission_success_probability:P1} ({v.delta_success_probability:+0.0%;-0.0%})");
            }
            sb.AppendLine(sweep.recommendation_rationale);
            branchesAndSweepText.text = sb.ToString();
        }

        private void RenderFanChartTexture(MonteCarloResponse res)
        {
            if (_fanChartTex == null || res?.timeline_fan_chart == null || res.timeline_fan_chart.Count < 2)
                return;

            int w = _fanChartTex.width;
            int h = _fanChartTex.height;
            var pixels = new Color32[w * h];
            var bg = new Color32(10, 16, 28, 235);
            for (int i = 0; i < pixels.Length; i++) pixels[i] = bg;

            int n = res.timeline_fan_chart.Count;
            for (int x = 0; x < w; x++)
            {
                float t = x / (float)(w - 1) * (n - 1);
                int i0 = Mathf.FloorToInt(t);
                int i1 = Mathf.Min(n - 1, i0 + 1);
                float frac = t - i0;

                QuantileBandPoint a = res.timeline_fan_chart[i0];
                QuantileBandPoint b = res.timeline_fan_chart[i1];

                int b10 = PctToY(Mathf.Lerp(a.blue_strength_p10, b.blue_strength_p10, frac), h);
                int b50 = PctToY(Mathf.Lerp(a.blue_strength_p50, b.blue_strength_p50, frac), h);
                int b90 = PctToY(Mathf.Lerp(a.blue_strength_p90, b.blue_strength_p90, frac), h);

                int r10 = PctToY(Mathf.Lerp(a.red_strength_p10, b.red_strength_p10, frac), h);
                int r50 = PctToY(Mathf.Lerp(a.red_strength_p50, b.red_strength_p50, frac), h);
                int r90 = PctToY(Mathf.Lerp(a.red_strength_p90, b.red_strength_p90, frac), h);

                for (int y = r10; y <= r90; y++) pixels[y * w + x] = new Color32(180, 45, 45, 110);
                for (int y = b10; y <= b90; y++) pixels[y * w + x] = new Color32(45, 135, 220, 130);

                pixels[Mathf.Clamp(r50, 0, h - 1) * w + x] = new Color32(248, 113, 113, 255);
                pixels[Mathf.Clamp(b50, 0, h - 1) * w + x] = new Color32(56, 189, 248, 255);
            }

            _fanChartTex.SetPixels32(pixels);
            _fanChartTex.Apply(updateMipmaps: false);
        }

        private static int PctToY(float pct, int h) =>
            Mathf.Clamp(Mathf.RoundToInt(Mathf.Clamp01(pct / 100f) * (h - 4)) + 2, 0, h - 1);
    }
}
