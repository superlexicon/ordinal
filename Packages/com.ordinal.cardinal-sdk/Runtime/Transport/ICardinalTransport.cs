using System.Threading;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Schema;

namespace Ordinal.CardinalSdk.Transport
{
    public interface ICardinalTransport
    {
        string TransportName { get; }
        Task<bool> IsAvailableAsync(CancellationToken ct = default);
        Task<MonteCarloResponse> RunMonteCarloAsync(MonteCarloRequest request, CancellationToken ct = default);
        Task<RolloutReplayResponse> ReplayRolloutAsync(ReplayRequest request, CancellationToken ct = default);
        Task<CoaSweepResponse> RunCoaSweepAsync(CoaSweepRequest request, CancellationToken ct = default);
        Task<RedTeamResponse> RunRedTeamAsync(RedTeamRequest request, CancellationToken ct = default);
        Task<IntentParseResponse> ParseIntentAsync(IntentParseRequest request, CancellationToken ct = default);
        Task<FragoBranchResponse> BranchFragoAsync(FragoBranchRequest request, CancellationToken ct = default);
        Task<PlanSimulationMatrixResponse> EvaluatePlanMatrixAsync(PlanSimulationMatrixRequest request, CancellationToken ct = default);
        Task<DoctrinalSopCatalog> GetDoctrinalSopsAsync(CancellationToken ct = default);
        Task<BattlePlansLibraryResponse> GetBattlePlansLibraryAsync(CancellationToken ct = default);
    }
}
