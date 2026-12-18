using System;
using System.Threading;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Native;
using Ordinal.CardinalSdk.Schema;
using UnityEngine;

namespace Ordinal.CardinalSdk.Transport
{
    /// <summary>
    /// Executes Cardinal Lite in-process via FFI (libcardinal_lite.so on Meta Quest 3 ARM64,
    /// libcardinal_lite.dylib on macOS Unity Editor) on a background CPU thread so Quest 3's
    /// 90 Hz stereo rendering loop never stalls.
    /// </summary>
    public sealed class NativeLiteTransport : ICardinalTransport
    {
        private readonly uint _maxStandaloneRollouts;

        public string TransportName => "cardinal-lite (Embedded FFI)";

        public NativeLiteTransport(uint maxStandaloneRollouts = 1500)
        {
            _maxStandaloneRollouts = maxStandaloneRollouts;
        }

        public Task<bool> IsAvailableAsync(CancellationToken ct = default)
        {
            bool ok = CardinalNativeBindings.TryGetVersion(out _);
            return Task.FromResult(ok);
        }

        public async Task<MonteCarloResponse> RunMonteCarloAsync(
            MonteCarloRequest request,
            CancellationToken ct = default)
        {
            // Cap rollout budget on Quest 3 standalone to protect battery & thermal headroom
            uint originalRollouts = request.num_rollouts;
            if (request.num_rollouts > _maxStandaloneRollouts)
            {
                request.num_rollouts = _maxStandaloneRollouts;
            }
            request.prefer_gpu = false;

            string reqJson = JsonUtility.ToJson(request);
            request.num_rollouts = originalRollouts;

            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeMonteCarloJson(reqJson);
            }, ct);

            MonteCarloResponse response = JsonUtility.FromJson<MonteCarloResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Failed to deserialize MonteCarloResponse from cardinal_lite.");
            }
            return response;
        }

        public async Task<RolloutReplayResponse> ReplayRolloutAsync(
            ReplayRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeReplayJson(reqJson);
            }, ct);

            RolloutReplayResponse response = JsonUtility.FromJson<RolloutReplayResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Failed to deserialize RolloutReplayResponse from cardinal_lite.");
            }
            return response;
        }

        public async Task<CoaSweepResponse> RunCoaSweepAsync(
            CoaSweepRequest request,
            CancellationToken ct = default)
        {
            uint orig = request.rollouts_per_variant;
            if (request.rollouts_per_variant > 600)
            {
                request.rollouts_per_variant = 600; // 5 variants x 600 = 3,000 runs (<0.1s on CPU)
            }
            string reqJson = JsonUtility.ToJson(request);
            request.rollouts_per_variant = orig;

            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeCoaSweepJson(reqJson);
            }, ct);

            CoaSweepResponse response = JsonUtility.FromJson<CoaSweepResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Failed to deserialize CoaSweepResponse from cardinal_lite.");
            }
            return response;
        }

        public async Task<RedTeamResponse> RunRedTeamAsync(
            RedTeamRequest request,
            CancellationToken ct = default)
        {
            uint orig = request.rollouts_per_counter;
            if (request.rollouts_per_counter > 500) request.rollouts_per_counter = 500;
            string reqJson = JsonUtility.ToJson(request);
            request.rollouts_per_counter = orig;

            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeRedTeamJson(reqJson);
            }, ct);

            return JsonUtility.FromJson<RedTeamResponse>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize RedTeamResponse from cardinal_lite.");
        }

        public async Task<IntentParseResponse> ParseIntentAsync(
            IntentParseRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeParseIntentJson(reqJson);
            }, ct);

            return JsonUtility.FromJson<IntentParseResponse>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize IntentParseResponse from cardinal_lite.");
        }

        public async Task<FragoBranchResponse> BranchFragoAsync(
            FragoBranchRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeBranchFragoJson(reqJson);
            }, ct);

            return JsonUtility.FromJson<FragoBranchResponse>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize FragoBranchResponse from cardinal_lite.");
        }

        public async Task<PlanSimulationMatrixResponse> EvaluatePlanMatrixAsync(
            PlanSimulationMatrixRequest request,
            CancellationToken ct = default)
        {
            uint orig = request.rollouts_per_enemy_coa;
            if (request.rollouts_per_enemy_coa == 0 || request.rollouts_per_enemy_coa > 500)
            {
                request.rollouts_per_enemy_coa = 500;
            }
            request.prefer_gpu = false;
            string reqJson = JsonUtility.ToJson(request);
            request.rollouts_per_enemy_coa = orig;

            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeEvaluatePlanMatrixJson(reqJson);
            }, ct);

            return JsonUtility.FromJson<PlanSimulationMatrixResponse>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize PlanSimulationMatrixResponse from cardinal_lite.");
        }

        public async Task<DoctrinalSopCatalog> GetDoctrinalSopsAsync(CancellationToken ct = default)
        {
            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeGetDoctrinalSopsJson();
            }, ct);

            return JsonUtility.FromJson<DoctrinalSopCatalog>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize DoctrinalSopCatalog from cardinal_lite.");
        }

        public async Task<BattlePlansLibraryResponse> GetBattlePlansLibraryAsync(CancellationToken ct = default)
        {
            string respJson = await Task.Run(() =>
            {
                ct.ThrowIfCancellationRequested();
                return CardinalNativeBindings.InvokeGetBattlePlansLibraryJson();
            }, ct);

            return JsonUtility.FromJson<BattlePlansLibraryResponse>(respJson)
                ?? throw new InvalidOperationException("Failed to deserialize BattlePlansLibraryResponse from cardinal_lite.");
        }
    }
}
