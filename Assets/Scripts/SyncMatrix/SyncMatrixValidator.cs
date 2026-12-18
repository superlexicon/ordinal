using System;
using System.Collections.Generic;
using Ordinal.CardinalSdk.Schema;

namespace Ordinal.SyncMatrix
{
    /// <summary>
    /// Validates the deterministic Synchronization Matrix DAG (cycle checks, missing references,
    /// and zero-friction deterministic critical-path H-Hour schedule) before Monte Carlo perturbation.
    /// </summary>
    public static class SyncMatrixValidator
    {
        public static bool TryComputeDeterministicSchedule(
            PlanSpec plan,
            out Dictionary<string, float> nominalStartTimesSec,
            out string validationError)
        {
            nominalStartTimesSec = new Dictionary<string, float>(StringComparer.Ordinal);
            validationError = string.Empty;

            if (plan?.sync_matrix == null)
            {
                return true;
            }

            var tasksById = new Dictionary<string, SyncTaskSpec>(StringComparer.Ordinal);
            foreach (SyncTaskSpec task in plan.sync_matrix)
            {
                if (string.IsNullOrWhiteSpace(task.task_id))
                {
                    validationError = "SyncTaskSpec contains an empty task_id.";
                    return false;
                }
                if (!tasksById.TryAdd(task.task_id, task))
                {
                    validationError = $"Duplicate task_id '{task.task_id}' in Synchronization Matrix.";
                    return false;
                }
            }

            // 0 = unvisited, 1 = visiting, 2 = visited
            var visitState = new Dictionary<string, int>(StringComparer.Ordinal);
            var nominalCompletionSec = new Dictionary<string, float>(StringComparer.Ordinal);

            foreach (string taskId in tasksById.Keys)
            {
                if (!ResolveTask(taskId, tasksById, visitState, nominalStartTimesSec, nominalCompletionSec, out validationError))
                {
                    return false;
                }
            }

            return true;
        }

        private static bool ResolveTask(
            string taskId,
            Dictionary<string, SyncTaskSpec> tasksById,
            Dictionary<string, int> visitState,
            Dictionary<string, float> nominalStartSec,
            Dictionary<string, float> nominalEndSec,
            out string error)
        {
            error = string.Empty;
            if (visitState.TryGetValue(taskId, out int state))
            {
                if (state == 2) return true;
                if (state == 1)
                {
                    error = $"Cyclic task dependency detected involving task '{taskId}'.";
                    return false;
                }
            }

            visitState[taskId] = 1;
            SyncTaskSpec task = tasksById[taskId];
            float earliestReady = task.earliest_start_sec;

            if (task.depends_on_task_ids != null)
            {
                foreach (string depId in task.depends_on_task_ids)
                {
                    if (string.IsNullOrEmpty(depId)) continue;
                    if (!tasksById.ContainsKey(depId))
                    {
                        error = $"Task '{taskId}' depends on unknown task '{depId}'.";
                        return false;
                    }
                    if (!ResolveTask(depId, tasksById, visitState, nominalStartSec, nominalEndSec, out error))
                    {
                        return false;
                    }
                    float depReady = nominalEndSec[depId] + Math.Max(0f, task.c2_delay_sec);
                    if (depReady > earliestReady)
                    {
                        earliestReady = depReady;
                    }
                }
            }

            nominalStartSec[taskId] = earliestReady;
            nominalEndSec[taskId] = earliestReady + Math.Max(0f, task.expected_duration_sec);
            visitState[taskId] = 2;
            return true;
        }
    }
}
