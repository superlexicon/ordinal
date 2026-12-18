using System;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Schema;
using UnityEngine;
using UnityEngine.Networking;

namespace Ordinal.CardinalSdk.Transport
{
    /// <summary>
    /// Connects Ordinal (Meta Quest 3) over Wi-Fi 6E / Tactical LAN to a Linux or macOS
    /// GPU-accelerated `cardinal-server` instance for 10,000+ Monte Carlo rollouts.
    /// </summary>
    public sealed class RemoteGpuServerTransport : ICardinalTransport
    {
        private string _baseUrl;
        private string _bearerApiToken = "";
        private readonly int _timeoutSeconds;

        public string TransportName => $"cardinal-server ({_baseUrl})";

        public RemoteGpuServerTransport(string baseUrl = "http://127.0.0.1:8080", int timeoutSeconds = 15)
        {
            _baseUrl = baseUrl.TrimEnd('/');
            _timeoutSeconds = timeoutSeconds;
        }

        public void SetEndpoint(string baseUrl) => _baseUrl = baseUrl.TrimEnd('/');
        public void SetApiToken(string bearerToken) => _bearerApiToken = bearerToken ?? "";

        public async Task<bool> IsAvailableAsync(CancellationToken ct = default)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/health");
            req.timeout = 2;
            await SendWebRequestAsync(req, ct);
            return req.result == UnityWebRequest.Result.Success;
        }

        public async Task<MonteCarloResponse> RunMonteCarloAsync(
            MonteCarloRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/simulate", reqJson, ct);
            MonteCarloResponse response = JsonUtility.FromJson<MonteCarloResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Empty or invalid MonteCarloResponse from cardinal-server.");
            }
            return response;
        }

        public async Task<RolloutReplayResponse> ReplayRolloutAsync(
            ReplayRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/replay", reqJson, ct);
            RolloutReplayResponse response = JsonUtility.FromJson<RolloutReplayResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Empty or invalid RolloutReplayResponse from cardinal-server.");
            }
            return response;
        }

        public async Task<CoaSweepResponse> RunCoaSweepAsync(
            CoaSweepRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/sweep", reqJson, ct);
            CoaSweepResponse response = JsonUtility.FromJson<CoaSweepResponse>(respJson);
            if (response == null)
            {
                throw new InvalidOperationException("Empty or invalid CoaSweepResponse from cardinal-server.");
            }
            return response;
        }

        public async Task<RedTeamResponse> RunRedTeamAsync(
            RedTeamRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/red-team", reqJson, ct);
            return JsonUtility.FromJson<RedTeamResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid RedTeamResponse from cardinal-server.");
        }

        public async Task<IntentParseResponse> ParseIntentAsync(
            IntentParseRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/parse-intent", reqJson, ct);
            return JsonUtility.FromJson<IntentParseResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid IntentParseResponse from cardinal-server.");
        }

        public async Task<FragoBranchResponse> BranchFragoAsync(
            FragoBranchRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/frago", reqJson, ct);
            return JsonUtility.FromJson<FragoBranchResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid FragoBranchResponse from cardinal-server.");
        }

        public async Task<CampaignSummaryRecord> SaveCampaignAsync(
            CampaignSaveRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/campaigns", reqJson, ct);
            return JsonUtility.FromJson<CampaignSummaryRecord>(respJson);
        }

        public async Task<KriegsspielRoomStatus> SubmitKriegsspielAsync(
            KriegsspielSubmission submission,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(submission);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/kriegsspiel/submit", reqJson, ct);
            return JsonUtility.FromJson<KriegsspielRoomStatus>(respJson);
        }

        public async Task<ParetoOptimizeResponse> OptimizeCoaAsync(
            ParetoOptimizeRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/optimize-coa", reqJson, ct);
            return JsonUtility.FromJson<ParetoOptimizeResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid ParetoOptimizeResponse from cardinal-server.");
        }

        public async Task<DisaggregateResponse> DisaggregateSubunitsAsync(
            DisaggregateRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/disaggregate", reqJson, ct);
            return JsonUtility.FromJson<DisaggregateResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid DisaggregateResponse from cardinal-server.");
        }

        public async Task<PlaybookApplyResponse> ApplyPlaybookAsync(
            PlaybookApplyRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/apply-playbook", reqJson, ct);
            return JsonUtility.FromJson<PlaybookApplyResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid PlaybookApplyResponse from cardinal-server.");
        }

        public async Task<AdvisorDiagnoseResponse> DiagnosePlanAdvisorAsync(
            MonteCarloRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/advisor-diagnose", reqJson, ct);
            return JsonUtility.FromJson<AdvisorDiagnoseResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid AdvisorDiagnoseResponse from cardinal-server.");
        }

        public async Task<AutomatePlanResponse> AutomatePlanAsync(
            AutomatePlanRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/automate-plan", reqJson, ct);
            return JsonUtility.FromJson<AutomatePlanResponse>(respJson)
                ?? throw new InvalidOperationException("Empty or invalid AutomatePlanResponse from cardinal-server.");
        }

        public async Task<CommandTreeRoomState> CreateCommandTreeRoomAsync(
            MpCreateRoomRequest request,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson)
                ?? throw new InvalidOperationException("Empty CommandTreeRoomState from cardinal-server.");
        }

        public async Task<CommandTreeRoomState> GetCommandTreeRoomAsync(
            string roomId,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}{q}");
            req.timeout = _timeoutSeconds;
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            await SendWebRequestAsync(req, ct);
            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException($"GET /v1/mp/rooms/{roomId} failed: {req.error}");
            }
            return JsonUtility.FromJson<CommandTreeRoomState>(req.downloadHandler.text);
        }

        public async Task<CommandTreeRoomState> ClaimCommandSeatAsync(
            string roomId,
            MpClaimSeatRequest claim,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(claim);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/claim{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<CommandTreeRoomState> ToggleCommandSeatReadyAsync(
            string roomId,
            MpToggleReadyRequest readyRequest,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(readyRequest);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/ready{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<CommandTreeRoomState> SubmitCommandSeatOrdersAsync(
            string roomId,
            MpSubmitSeatOrdersRequest submission,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(submission);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/submit-orders{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<CommandTreeRoomState> RequestUpwardSupportAsync(
            string roomId,
            MpSupportActionRequest action,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(action);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/request-support{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<CommandTreeRoomState> ResolveUpwardSupportAsync(
            string roomId,
            MpResolveSupportRequest resolution,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string reqJson = JsonUtility.ToJson(resolution);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/resolve-support{q}", reqJson, ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<CommandTreeRoomState> AdjudicateCommandTreeRoomAsync(
            string roomId,
            string viewerSeatId = "",
            CancellationToken ct = default)
        {
            string q = string.IsNullOrEmpty(viewerSeatId) ? "" : $"?viewer_seat={UnityWebRequest.EscapeURL(viewerSeatId)}";
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/mp/rooms/{UnityWebRequest.EscapeURL(roomId)}/adjudicate{q}", "{}", ct);
            return JsonUtility.FromJson<CommandTreeRoomState>(respJson);
        }

        public async Task<ApplyNationalOrbatResponse> ApplyNationalOrbatAsync(
            ApplyNationalOrbatRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/apply-national-orbat", reqJson, ct);
            return JsonUtility.FromJson<ApplyNationalOrbatResponse>(respJson)
                ?? throw new InvalidOperationException("Empty ApplyNationalOrbatResponse from cardinal-server.");
        }

        public async Task<BattleSetupResponse> SetupBattleAsync(
            BattleSetupRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/setup-battle", reqJson, ct);
            return JsonUtility.FromJson<BattleSetupResponse>(respJson)
                ?? throw new InvalidOperationException("Empty BattleSetupResponse from cardinal-server.");
        }

        public async Task<PlanSimulationMatrixResponse> EvaluatePlanMatrixAsync(
            PlanSimulationMatrixRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/simulations/evaluate-plan", reqJson, ct);
            return JsonUtility.FromJson<PlanSimulationMatrixResponse>(respJson)
                ?? throw new InvalidOperationException("Empty PlanSimulationMatrixResponse from cardinal-server.");
        }

        public async Task<DoctrinalSopCatalog> GetDoctrinalSopsAsync(CancellationToken ct = default)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/doctrinal-sops");
            req.timeout = _timeoutSeconds;
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            await SendWebRequestAsync(req, ct);
            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException($"GET /v1/doctrinal-sops failed: {req.error}");
            }
            return JsonUtility.FromJson<DoctrinalSopCatalog>(req.downloadHandler.text);
        }

        public async Task<BattlePlansLibraryResponse> GetBattlePlansLibraryAsync(CancellationToken ct = default)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/battle-plans/library");
            req.timeout = _timeoutSeconds;
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            await SendWebRequestAsync(req, ct);
            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException($"GET /v1/battle-plans/library failed: {req.error}");
            }
            return JsonUtility.FromJson<BattlePlansLibraryResponse>(req.downloadHandler.text);
        }

        public async Task<LiveWarGameFullState> FileBattlePlanAsync(
            FileBattlePlanRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/battles/file-plan", reqJson, ct);
            return JsonUtility.FromJson<LiveWarGameFullState>(respJson)
                ?? throw new InvalidOperationException("Empty LiveWarGameFullState from cardinal-server.");
        }

        public async Task<DraftBattlePlanSummary> SaveDraftBattlePlanAsync(
            DraftBattlePlanSaveRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/battle-plans/drafts", reqJson, ct);
            return JsonUtility.FromJson<DraftBattlePlanSummary>(respJson)
                ?? throw new InvalidOperationException("Empty DraftBattlePlanSummary from cardinal-server.");
        }

        public async Task<DraftBattlePlanFullRecord> GetDraftBattlePlanAsync(
            long draftId,
            CancellationToken ct = default)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/battle-plans/drafts/{draftId}");
            req.timeout = _timeoutSeconds;
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            await SendWebRequestAsync(req, ct);
            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException($"GET /v1/battle-plans/drafts/{draftId} failed: {req.error}");
            }
            return JsonUtility.FromJson<DraftBattlePlanFullRecord>(req.downloadHandler.text);
        }

        public async Task<CareerProfileResponse> GetCareerProfileAsync(CancellationToken ct = default)
        {
            using var req = UnityWebRequest.Get($"{_baseUrl}/v1/career");
            req.timeout = _timeoutSeconds;
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            await SendWebRequestAsync(req, ct);
            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException($"GET /v1/career failed: {req.error}");
            }
            return JsonUtility.FromJson<CareerProfileResponse>(req.downloadHandler.text);
        }

        public async Task<UnitSitingRecommendationResponse> RecommendUnitSitingAsync(
            UnitSitingRecommendationRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/plan/recommend-siting", reqJson, ct);
            return JsonUtility.FromJson<UnitSitingRecommendationResponse>(respJson)
                ?? throw new InvalidOperationException("Empty UnitSitingRecommendationResponse from cardinal-server.");
        }

        public async Task<FormationAutoSiteResponse> AutoSiteFormationAsync(
            FormationAutoSiteRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/plan/auto-site-formation", reqJson, ct);
            return JsonUtility.FromJson<FormationAutoSiteResponse>(respJson)
                ?? throw new InvalidOperationException("Empty FormationAutoSiteResponse from cardinal-server.");
        }

        public async Task<EchelonCampaignDirectiveResponse> CompileEchelonDirectiveAsync(
            EchelonCampaignDirectiveRequest request,
            CancellationToken ct = default)
        {
            string reqJson = JsonUtility.ToJson(request);
            string respJson = await PostJsonAsync($"{_baseUrl}/v1/plan/compile-echelon-directive", reqJson, ct);
            return JsonUtility.FromJson<EchelonCampaignDirectiveResponse>(respJson)
                ?? throw new InvalidOperationException("Empty EchelonCampaignDirectiveResponse from cardinal-server.");
        }

        private async Task<string> PostJsonAsync(string url, string jsonPayload, CancellationToken ct)
        {
            byte[] bodyRaw = Encoding.UTF8.GetBytes(jsonPayload);
            using var req = new UnityWebRequest(url, UnityWebRequest.kHttpVerbPOST);
            req.uploadHandler = new UploadHandlerRaw(bodyRaw);
            req.downloadHandler = new DownloadHandlerBuffer();
            req.SetRequestHeader("Content-Type", "application/json");
            if (!string.IsNullOrEmpty(_bearerApiToken))
            {
                req.SetRequestHeader("Authorization", $"Bearer {_bearerApiToken}");
            }
            req.timeout = _timeoutSeconds;

            await SendWebRequestAsync(req, ct);

            if (req.result != UnityWebRequest.Result.Success)
            {
                throw new InvalidOperationException(
                    $"cardinal-server request to {url} failed ({req.responseCode}): {req.error} {req.downloadHandler?.text}");
            }

            return req.downloadHandler.text;
        }

        private static async Task SendWebRequestAsync(UnityWebRequest req, CancellationToken ct)
        {
            UnityWebRequestAsyncOperation op = req.SendWebRequest();
            while (!op.isDone)
            {
                if (ct.IsCancellationRequested)
                {
                    req.Abort();
                    ct.ThrowIfCancellationRequested();
                }
                await Task.Yield();
            }
        }
    }
}
