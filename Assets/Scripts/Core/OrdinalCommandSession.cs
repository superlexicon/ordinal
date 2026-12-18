using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Schema;
using Ordinal.CardinalSdk.Transport;
using Ordinal.SandTable;
using Ordinal.Scenarios;
using Ordinal.SyncMatrix;
using Ordinal.Uncertainty;
using Ordinal.Visualization;
using UnityEngine;

namespace Ordinal.Core
{
    /// <summary>
    /// Top-level command & planning session controller for Ordinal on Meta Quest 3.
    /// Coordinates multi-echelon scenario loading ("Platoon to President"), deterministic
    /// Synchronization Matrix validation, Cardinal Monte Carlo soft-testing, and 3D branch rehearsal.
    /// </summary>
    public sealed class OrdinalCommandSession : MonoBehaviour
    {
        [Header("Cardinal Compute Routing & Defense Security")]
        [SerializeField] private string gpuServerEndpoint = "http://127.0.0.1:8080";
        [SerializeField] private string serverBearerApiToken = "";
        [SerializeField] private bool zeroTrustWipeRamOnHeadsetSleep = false;
        [SerializeField] private ExecutionRoutingMode routingMode = ExecutionRoutingMode.AutoPreferGpuServer;
        [SerializeField] private EchelonPack initialEchelon = EchelonPack.Tactical;
        [SerializeField] private uint targetRollouts = 5000;

        [Header("Spatial Components")]
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private UncertaintyOverlayController uncertaintyOverlay;
        [SerializeField] private OverseeingGiantLodController giantLodController;
        [SerializeField] private TacticalOverlayRenderer tacticalOverlays;

        private HybridCardinalClient _cardinalClient;
        private CancellationTokenSource _simCts;

        public MonteCarloRequest CurrentRequest { get; private set; }
        public MonteCarloResponse LatestResults { get; private set; }
        public RolloutReplayResponse ActiveBranchReplay { get; private set; }
        public CoaSweepResponse LatestCoaSweep { get; private set; }
        public RedTeamResponse LatestRedTeamStressTest { get; private set; }

        public event Action<MonteCarloResponse> OnSimulationCompleted;
        public event Action<RolloutReplayResponse> OnBranchReplayLoaded;
        public event Action<CoaSweepResponse> OnCoaSweepCompleted;
        public event Action<RedTeamResponse> OnRedTeamCompleted;

        private void Awake()
        {
            _cardinalClient = new HybridCardinalClient(gpuServerEndpoint)
            {
                RoutingMode = routingMode
            };
            if (!string.IsNullOrEmpty(serverBearerApiToken))
            {
                _cardinalClient.SetApiToken(serverBearerApiToken);
            }
        }

        private void OnApplicationPause(bool paused)
        {
            if (paused && zeroTrustWipeRamOnHeadsetSleep)
            {
                WipeSensitiveSessionFromRam();
            }
        }

        /// <summary>
        /// Zero-Trust SCIF/TOC safety control: purges active OPLANs, ORBATs, and simulation buffers
        /// from volatile headset memory when the headset sleeps or leaves the command post.
        /// </summary>
        public void WipeSensitiveSessionFromRam()
        {
            _simCts?.Cancel();
            CurrentRequest = null;
            LatestResults = null;
            ActiveBranchReplay = null;
            LatestCoaSweep = null;
            LatestRedTeamStressTest = null;
            GC.Collect();
            Debug.Log("[Ordinal Security] Zero-Trust RAM wipe completed on headset.");
        }

        private async void Start()
        {
            LoadEchelonPreset(initialEchelon);
            await SoftTestCurrentPlanAsync();
        }

        private void OnDestroy()
        {
            _simCts?.Cancel();
            _simCts?.Dispose();
        }

        public void LoadEchelonPreset(EchelonPack echelon)
        {
            ApplyScenarioRequest(EchelonBenchmarkPresets.CreatePreset(echelon, targetRollouts));
        }

        public void LoadSingaporeJohorTheater()
        {
            ApplyScenarioRequest(EchelonBenchmarkPresets.CreateSingaporeJohorTheaterPreset(targetRollouts));
        }

        private void ApplyScenarioRequest(MonteCarloRequest req)
        {
            CurrentRequest = req;
            if (sandTable != null)
            {
                sandTable.RebuildTerrain(CurrentRequest.scenario.terrain);
            }
            if (uncertaintyOverlay != null)
            {
                uncertaintyOverlay.SpawnOrResetTokens(CurrentRequest.scenario);
            }
            if (giantLodController != null)
            {
                giantLodController.ConfigureForEchelon(CurrentRequest.scenario.echelon, CurrentRequest.scenario);
            }
            if (tacticalOverlays != null)
            {
                tacticalOverlays.RebuildOverlays(CurrentRequest.scenario, CurrentRequest.plan);
            }
        }

        /// <summary>
        /// Validates the deterministic Sync Matrix DAG and triggers a Monte Carlo soft-test
        /// on either `cardinal-server` (GPU) or embedded `libcardinal_lite` (Quest 3 CPU).
        /// </summary>
        public async Task<MonteCarloResponse> SoftTestCurrentPlanAsync()
        {
            if (CurrentRequest == null) return null;

            if (!SyncMatrixValidator.TryComputeDeterministicSchedule(
                    CurrentRequest.plan,
                    out Dictionary<string, float> nominalSchedule,
                    out string dagError))
            {
                Debug.LogError($"[Ordinal] Synchronization Matrix DAG invalid: {dagError}");
                return null;
            }

            Debug.Log($"[Ordinal] Sync Matrix validated ({nominalSchedule.Count} tasks). Launching {CurrentRequest.num_rollouts} Monte Carlo runs...");

            _simCts?.Cancel();
            _simCts?.Dispose();
            _simCts = new CancellationTokenSource();

            try
            {
                LatestResults = await _cardinalClient.SimulatePlanAsync(CurrentRequest, _simCts.Token);
                Debug.Log(
                    $"[Ordinal] Completed {LatestResults.completed_rollouts} runs on [{LatestResults.engine_backend}] " +
                    $"in {LatestResults.elapsed_ms:F1} ms | P(Success) = {LatestResults.mission_success_probability:P1}");

                if (uncertaintyOverlay != null)
                {
                    uncertaintyOverlay.DisplayMonteCarloSurface(LatestResults, HeatmapOverlayMode.ContestedRiskDensity);
                }

                OnSimulationCompleted?.Invoke(LatestResults);

                // Automatically load the top probability outcome cluster branch for 3D rehearsal scrubbing
                if (LatestResults.outcome_branches != null && LatestResults.outcome_branches.Count > 0)
                {
                    await SelectOutcomeBranchForRehearsalAsync(0);
                }

                return LatestResults;
            }
            catch (OperationCanceledException)
            {
                return null;
            }
            catch (Exception ex)
            {
                Debug.LogWarning($"[Ordinal] Simulation awaiting Cardinal backend build/start: {ex.Message}");
                return null;
            }
        }

        /// <summary>
        /// Reconstructs and loads the exact 3D trajectory of a clustered outcome branch using its
        /// counter-based Philox `medoid_rollout_id`.
        /// </summary>
        public async Task SelectOutcomeBranchForRehearsalAsync(int branchIndex)
        {
            if (LatestResults?.outcome_branches == null ||
                branchIndex < 0 ||
                branchIndex >= LatestResults.outcome_branches.Count)
            {
                return;
            }

            OutcomeClusterBranch branch = LatestResults.outcome_branches[branchIndex];
            ActiveBranchReplay = await _cardinalClient.ReplayBranchAsync(
                CurrentRequest,
                branch.medoid_rollout_id,
                _simCts?.Token ?? CancellationToken.None);

            if (uncertaintyOverlay != null)
            {
                uncertaintyOverlay.LoadBranchReplay(ActiveBranchReplay);
            }

            Debug.Log(
                $"[Ordinal] Loaded Branch '{branch.label}' ({branch.probability_weight:P0}, rollout #{branch.medoid_rollout_id}) " +
                $"with {ActiveBranchReplay.frames.Count} frames for 3D sand-table rehearsal.");

            OnBranchReplayLoaded?.Invoke(ActiveBranchReplay);
        }

        /// <summary>
        /// Evaluates 5 doctrinal COA variations in parallel on Cardinal GPU (or embedded Quest 3 Lite)
        /// to recommend the highest-payoff synchronization / fires / sustainment adjustment.
        /// </summary>
        public async Task<CoaSweepResponse> RunCoaSensitivitySweepAsync(uint rolloutsPerVariant = 5000)
        {
            if (CurrentRequest == null) return null;

            LatestCoaSweep = await _cardinalClient.SweepCoaVariantsAsync(
                CurrentRequest,
                rolloutsPerVariant,
                _simCts?.Token ?? CancellationToken.None);

            Debug.Log($"[Ordinal] COA Sweep finished ({LatestCoaSweep.total_rollouts_evaluated} runs in {LatestCoaSweep.elapsed_ms:F1} ms): {LatestCoaSweep.recommendation_rationale}");
            OnCoaSweepCompleted?.Invoke(LatestCoaSweep);
            return LatestCoaSweep;
        }

        public async Task<RedTeamResponse> RunRedTeamStressTestAsync(uint rolloutsPerCounter = 3000)
        {
            if (CurrentRequest == null) return null;

            LatestRedTeamStressTest = await _cardinalClient.StressTestRedTeamAsync(
                CurrentRequest,
                rolloutsPerCounter,
                _simCts?.Token ?? CancellationToken.None);

            Debug.Log($"[Ordinal] Red-Team Stress Test finished ({LatestRedTeamStressTest.elapsed_ms:F1} ms): Most dangerous = {LatestRedTeamStressTest.most_dangerous_red_coa}");
            OnRedTeamCompleted?.Invoke(LatestRedTeamStressTest);
            return LatestRedTeamStressTest;
        }

        public async Task ApplyVoiceCommandIntentAsync(string spokenOrTypedCommand)
        {
            if (CurrentRequest == null || string.IsNullOrWhiteSpace(spokenOrTypedCommand)) return;

            IntentParseResponse parsed = await _cardinalClient.ApplyVoiceOrTextIntentAsync(
                spokenOrTypedCommand,
                CurrentRequest,
                _simCts?.Token ?? CancellationToken.None);

            ApplyScenarioRequest(parsed.updated_request);
            await SoftTestCurrentPlanAsync();
        }

        /// <summary>
        /// Pauses at `frameIndex` (`H+T`) of the active replay, branches the live battlefield state
        /// with optional FRAGO orders, and runs a fresh Monte Carlo batch forward from `H+T`.
        /// </summary>
        public async Task<MonteCarloResponse> IssueMidBattleFragoAsync(int frameIndex, string fragoOrderText)
        {
            if (CurrentRequest == null || ActiveBranchReplay == null) return null;

            FragoBranchResponse branched = await _cardinalClient.BranchMidBattleFragoAsync(
                CurrentRequest,
                ActiveBranchReplay.rollout_id,
                frameIndex,
                fragoOrderText,
                _simCts?.Token ?? CancellationToken.None);

            ApplyScenarioRequest(branched.branched_request);
            return await SoftTestCurrentPlanAsync();
        }

        public Task<CampaignSummaryRecord> SaveCurrentPlanToCampaignDbAsync(string campaignName = "")
        {
            if (CurrentRequest == null || LatestResults == null) return Task.FromResult<CampaignSummaryRecord>(null);
            var req = new CampaignSaveRequest
            {
                campaign_name = string.IsNullOrEmpty(campaignName) ? CurrentRequest.scenario.title : campaignName,
                coa_label = CurrentRequest.plan.coa_name,
                request = CurrentRequest,
                latest_success_prob = LatestResults.mission_success_probability,
                latest_aar_score = LatestResults.after_action_review?.command_score ?? 0f,
                latest_aar_grade = LatestResults.after_action_review?.grade ?? ""
            };
            return _cardinalClient.SaveCampaignToServerDbAsync(req, _simCts?.Token ?? CancellationToken.None);
        }

        public async Task<KriegsspielRoomStatus> SubmitKriegsspielOrdersAsync(string roomId, Faction playerFaction)
        {
            if (CurrentRequest == null) return null;
            if (giantLodController != null)
            {
                giantLodController.FogRole = playerFaction == Faction.Blue
                    ? FogOfWarViewRole.BlueTraineeIsrOnly
                    : FogOfWarViewRole.RedCellIsrOnly;
            }
            KriegsspielRoomStatus st = await _cardinalClient.SubmitKriegsspielOrdersAsync(
                new KriegsspielSubmission
                {
                    room_id = roomId,
                    faction = playerFaction,
                    player_request = CurrentRequest
                },
                _simCts?.Token ?? CancellationToken.None);

            if (st != null && st.adjudicated && st.merged_request != null)
            {
                ApplyScenarioRequest(st.merged_request);
                LatestResults = st.latest_result;
                OnSimulationCompleted?.Invoke(LatestResults);
            }
            return st;
        }
    }
}
