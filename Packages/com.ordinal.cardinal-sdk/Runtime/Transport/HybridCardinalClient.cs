using System;
using System.Threading;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Schema;
using UnityEngine;

namespace Ordinal.CardinalSdk.Transport
{
    public enum ExecutionRoutingMode
    {
        AutoPreferGpuServer = 0, // Use Linux/macOS GPU server if reachable; seamlessly fall back to embedded Quest 3 Lite
        ForceEmbeddedLite = 1,   // Offline / air-gapped standalone Quest 3 mode
        ForceRemoteGpuServer = 2 // Zero-trust thin client mode (no local simulation execution on headset)
    }

    /// <summary>
    /// Unified facade used by Ordinal UI controllers. Automatically routes simulation & deterministic
    /// Philox rollout replay requests to either `cardinal-server` (GPU) or embedded `libcardinal_lite`.
    /// </summary>
    public sealed class HybridCardinalClient
    {
        private readonly RemoteGpuServerTransport _remoteGpu;
        private readonly NativeLiteTransport _nativeLite;

        public ExecutionRoutingMode RoutingMode { get; set; } = ExecutionRoutingMode.AutoPreferGpuServer;
        public string LastActiveBackend { get; private set; } = "uninitialized";

        public HybridCardinalClient(
            string serverEndpoint = "http://127.0.0.1:8080",
            uint standaloneMaxRollouts = 1500)
        {
            _remoteGpu = new RemoteGpuServerTransport(serverEndpoint);
            _nativeLite = new NativeLiteTransport(standaloneMaxRollouts);
        }

        public void SetServerEndpoint(string serverEndpoint) => _remoteGpu.SetEndpoint(serverEndpoint);
        public void SetApiToken(string bearerToken) => _remoteGpu.SetApiToken(bearerToken);

        public async Task<MonteCarloResponse> SimulatePlanAsync(
            MonteCarloRequest request,
            CancellationToken ct = default)
        {
            ICardinalTransport selected = await ResolveTransportAsync(ct);
            try
            {
                MonteCarloResponse resp = await selected.RunMonteCarloAsync(request, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
            catch (Exception ex) when (RoutingMode == ExecutionRoutingMode.AutoPreferGpuServer && selected == _remoteGpu)
            {
                Debug.LogWarning($"[Ordinal] Remote GPU server unreachable ({ex.Message}); falling back to embedded cardinal-lite.");
                MonteCarloResponse resp = await _nativeLite.RunMonteCarloAsync(request, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
        }

        public async Task<RolloutReplayResponse> ReplayBranchAsync(
            MonteCarloRequest baseRequest,
            uint rolloutId,
            CancellationToken ct = default)
        {
            var replayReq = new ReplayRequest
            {
                base_request = baseRequest,
                rollout_id = rolloutId
            };

            // Note: Because Cardinal uses counter-based Philox(seed, rollout_id, tick, unit_id),
            // embedded cardinal-lite on Quest 3 reproduces the EXACT same trajectory as cardinal-server!
            // Prefer local replay when available for instant zero-network timeline scrubbing.
            if (RoutingMode != ExecutionRoutingMode.ForceRemoteGpuServer &&
                await _nativeLite.IsAvailableAsync(ct))
            {
                return await _nativeLite.ReplayRolloutAsync(replayReq, ct);
            }

            return await _remoteGpu.ReplayRolloutAsync(replayReq, ct);
        }

        public async Task<CoaSweepResponse> SweepCoaVariantsAsync(
            MonteCarloRequest baselineRequest,
            uint rolloutsPerVariant = 5000,
            CancellationToken ct = default)
        {
            var sweepReq = new CoaSweepRequest
            {
                baseline = baselineRequest,
                rollouts_per_variant = rolloutsPerVariant
            };

            ICardinalTransport selected = await ResolveTransportAsync(ct);
            try
            {
                CoaSweepResponse resp = await selected.RunCoaSweepAsync(sweepReq, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
            catch (Exception ex) when (RoutingMode == ExecutionRoutingMode.AutoPreferGpuServer && selected == _remoteGpu)
            {
                Debug.LogWarning($"[Ordinal] GPU server sweep fallback to embedded cardinal-lite ({ex.Message})");
                CoaSweepResponse resp = await _nativeLite.RunCoaSweepAsync(sweepReq, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
        }

        public async Task<RedTeamResponse> StressTestRedTeamAsync(
            MonteCarloRequest bluePlan,
            uint rolloutsPerCounter = 3000,
            CancellationToken ct = default)
        {
            var rtReq = new RedTeamRequest
            {
                blue_plan = bluePlan,
                rollouts_per_counter = rolloutsPerCounter
            };
            ICardinalTransport selected = await ResolveTransportAsync(ct);
            try
            {
                RedTeamResponse resp = await selected.RunRedTeamAsync(rtReq, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
            catch (Exception ex) when (RoutingMode == ExecutionRoutingMode.AutoPreferGpuServer && selected == _remoteGpu)
            {
                Debug.LogWarning($"[Ordinal] GPU Red-Team fallback to embedded cardinal-lite ({ex.Message})");
                RedTeamResponse resp = await _nativeLite.RunRedTeamAsync(rtReq, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
        }

        public async Task<IntentParseResponse> ApplyVoiceOrTextIntentAsync(
            string commandText,
            MonteCarloRequest currentRequest,
            CancellationToken ct = default)
        {
            var intentReq = new IntentParseRequest
            {
                command_text = commandText,
                current_request = currentRequest
            };
            if (RoutingMode != ExecutionRoutingMode.ForceRemoteGpuServer &&
                await _nativeLite.IsAvailableAsync(ct))
            {
                return await _nativeLite.ParseIntentAsync(intentReq, ct);
            }
            return await _remoteGpu.ParseIntentAsync(intentReq, ct);
        }

        public async Task<FragoBranchResponse> BranchMidBattleFragoAsync(
            MonteCarloRequest baseRequest,
            uint rolloutId,
            int frameIndex,
            string fragoCommandText,
            CancellationToken ct = default)
        {
            var req = new FragoBranchRequest
            {
                base_request = baseRequest,
                rollout_id = rolloutId,
                frame_index = frameIndex,
                frago_command_text = fragoCommandText ?? ""
            };
            if (RoutingMode != ExecutionRoutingMode.ForceRemoteGpuServer &&
                await _nativeLite.IsAvailableAsync(ct))
            {
                return await _nativeLite.BranchFragoAsync(req, ct);
            }
            return await _remoteGpu.BranchFragoAsync(req, ct);
        }

        public Task<CampaignSummaryRecord> SaveCampaignToServerDbAsync(
            CampaignSaveRequest saveReq,
            CancellationToken ct = default) => _remoteGpu.SaveCampaignAsync(saveReq, ct);

        public Task<KriegsspielRoomStatus> SubmitKriegsspielOrdersAsync(
            KriegsspielSubmission sub,
            CancellationToken ct = default) => _remoteGpu.SubmitKriegsspielAsync(sub, ct);

        public async Task<PlanSimulationMatrixResponse> EvaluatePlanMatrixAsync(
            PlanSimulationMatrixRequest request,
            CancellationToken ct = default)
        {
            ICardinalTransport selected = await ResolveTransportAsync(ct);
            try
            {
                PlanSimulationMatrixResponse resp = await selected.EvaluatePlanMatrixAsync(request, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
            catch (Exception ex) when (RoutingMode == ExecutionRoutingMode.AutoPreferGpuServer && selected == _remoteGpu)
            {
                Debug.LogWarning($"[Ordinal] GPU Plan-Matrix fallback to embedded cardinal-lite ({ex.Message})");
                PlanSimulationMatrixResponse resp = await _nativeLite.EvaluatePlanMatrixAsync(request, ct);
                LastActiveBackend = resp.engine_backend;
                return resp;
            }
        }

        public async Task<DoctrinalSopCatalog> GetDoctrinalSopsAsync(CancellationToken ct = default)
        {
            if (RoutingMode != ExecutionRoutingMode.ForceRemoteGpuServer &&
                await _nativeLite.IsAvailableAsync(ct))
            {
                return await _nativeLite.GetDoctrinalSopsAsync(ct);
            }
            return await _remoteGpu.GetDoctrinalSopsAsync(ct);
        }

        public async Task<BattlePlansLibraryResponse> GetBattlePlansLibraryAsync(CancellationToken ct = default)
        {
            if (RoutingMode != ExecutionRoutingMode.ForceRemoteGpuServer &&
                await _nativeLite.IsAvailableAsync(ct))
            {
                return await _nativeLite.GetBattlePlansLibraryAsync(ct);
            }
            return await _remoteGpu.GetBattlePlansLibraryAsync(ct);
        }

        public Task<LiveWarGameFullState> FileBattlePlanAndDeclareWarAsync(
            FileBattlePlanRequest request,
            CancellationToken ct = default) => _remoteGpu.FileBattlePlanAsync(request, ct);

        public Task<DraftBattlePlanSummary> SaveDraftBattlePlanAsync(
            DraftBattlePlanSaveRequest request,
            CancellationToken ct = default) => _remoteGpu.SaveDraftBattlePlanAsync(request, ct);

        public Task<CommandTreeRoomState> ToggleLobbySeatReadyAsync(
            string roomId,
            MpToggleReadyRequest readyReq,
            string viewerSeatId = "",
            CancellationToken ct = default) => _remoteGpu.ToggleCommandSeatReadyAsync(roomId, readyReq, viewerSeatId, ct);

        private async Task<ICardinalTransport> ResolveTransportAsync(CancellationToken ct)
        {
            switch (RoutingMode)
            {
                case ExecutionRoutingMode.ForceEmbeddedLite:
                    return _nativeLite;

                case ExecutionRoutingMode.ForceRemoteGpuServer:
                    return _remoteGpu;

                case ExecutionRoutingMode.AutoPreferGpuServer:
                default:
                    if (await _remoteGpu.IsAvailableAsync(ct))
                    {
                        return _remoteGpu;
                    }
                    if (await _nativeLite.IsAvailableAsync(ct))
                    {
                        return _nativeLite;
                    }
                    throw new InvalidOperationException(
                        "Neither cardinal-engine nor embedded libcardinal_lite is available. " +
                        "Start `./run_local.sh` or ensure prebuilt plugins exist under Packages/com.ordinal.cardinal-sdk/Plugins/.");
            }
        }
    }
}
