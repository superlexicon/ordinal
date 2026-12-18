using System;
using System.Runtime.InteropServices;
using System.Text;

namespace Ordinal.CardinalSdk.Native
{
    /// <summary>
    /// Low-level C-ABI P/Invoke bridge into libcardinal_lite (.so on Meta Quest 3 Android ARM64,
    /// .dylib on macOS Apple Silicon Unity Editor, .dll on Windows).
    /// </summary>
    public static class CardinalNativeBindings
    {
        private const string LibName = "cardinal_lite";

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr cardinal_version();

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_run_monte_carlo_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_replay_rollout_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_run_coa_sweep_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_run_red_team_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_parse_intent_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_branch_frago_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_automate_plan_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_init_command_tree_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_get_national_orbats_json(
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_apply_national_orbat_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_setup_battle_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_get_doctrinal_sops_json(
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_get_battle_plans_library_json(
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_evaluate_plan_matrix_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int cardinal_file_battle_plan_json(
            byte[] reqPtr,
            nuint reqLen,
            out IntPtr outPtr,
            out nuint outLen);

        [DllImport(LibName, CallingConvention = CallingConvention.Cdecl)]
        private static extern void cardinal_free_buffer(IntPtr ptr, nuint len);

        public static bool TryGetVersion(out string version)
        {
            try
            {
                IntPtr ptr = cardinal_version();
                if (ptr == IntPtr.Zero)
                {
                    version = string.Empty;
                    return false;
                }
                version = Marshal.PtrToStringUTF8(ptr) ?? string.Empty;
                return !string.IsNullOrEmpty(version);
            }
            catch (DllNotFoundException)
            {
                version = string.Empty;
                return false;
            }
            catch (EntryPointNotFoundException)
            {
                version = string.Empty;
                return false;
            }
        }

        public static string InvokeMonteCarloJson(string requestJson) =>
            InvokeFfi(requestJson, cardinal_run_monte_carlo_json, "cardinal_run_monte_carlo_json");

        public static string InvokeReplayJson(string replayRequestJson) =>
            InvokeFfi(replayRequestJson, cardinal_replay_rollout_json, "cardinal_replay_rollout_json");

        public static string InvokeCoaSweepJson(string sweepRequestJson) =>
            InvokeFfi(sweepRequestJson, cardinal_run_coa_sweep_json, "cardinal_run_coa_sweep_json");

        public static string InvokeRedTeamJson(string redTeamRequestJson) =>
            InvokeFfi(redTeamRequestJson, cardinal_run_red_team_json, "cardinal_run_red_team_json");

        public static string InvokeParseIntentJson(string intentRequestJson) =>
            InvokeFfi(intentRequestJson, cardinal_parse_intent_json, "cardinal_parse_intent_json");

        public static string InvokeBranchFragoJson(string fragoRequestJson) =>
            InvokeFfi(fragoRequestJson, cardinal_branch_frago_json, "cardinal_branch_frago_json");

        public static string InvokeAutomatePlanJson(string automateRequestJson) =>
            InvokeFfi(automateRequestJson, cardinal_automate_plan_json, "cardinal_automate_plan_json");

        public static string InvokeInitCommandTreeJson(string createRoomRequestJson) =>
            InvokeFfi(createRoomRequestJson, cardinal_init_command_tree_json, "cardinal_init_command_tree_json");

        public static string InvokeApplyNationalOrbatJson(string applyOrbatRequestJson) =>
            InvokeFfi(applyOrbatRequestJson, cardinal_apply_national_orbat_json, "cardinal_apply_national_orbat_json");

        public static string InvokeSetupBattleJson(string battleSetupRequestJson) =>
            InvokeFfi(battleSetupRequestJson, cardinal_setup_battle_json, "cardinal_setup_battle_json");

        public static string InvokeEvaluatePlanMatrixJson(string matrixRequestJson) =>
            InvokeFfi(matrixRequestJson, cardinal_evaluate_plan_matrix_json, "cardinal_evaluate_plan_matrix_json");

        public static string InvokeFileBattlePlanJson(string filePlanRequestJson) =>
            InvokeFfi(filePlanRequestJson, cardinal_file_battle_plan_json, "cardinal_file_battle_plan_json");

        public static string InvokeGetDoctrinalSopsJson()
        {
            IntPtr outPtr = IntPtr.Zero;
            nuint outLen = 0;
            try
            {
                int status = cardinal_get_doctrinal_sops_json(out outPtr, out outLen);
                string payload = CopyUtf8AndValidate(outPtr, outLen);
                if (status != 0)
                {
                    throw new InvalidOperationException($"cardinal_get_doctrinal_sops_json failed (code {status}): {payload}");
                }
                return payload;
            }
            finally
            {
                if (outPtr != IntPtr.Zero) cardinal_free_buffer(outPtr, outLen);
            }
        }

        public static string InvokeGetBattlePlansLibraryJson()
        {
            IntPtr outPtr = IntPtr.Zero;
            nuint outLen = 0;
            try
            {
                int status = cardinal_get_battle_plans_library_json(out outPtr, out outLen);
                string payload = CopyUtf8AndValidate(outPtr, outLen);
                if (status != 0)
                {
                    throw new InvalidOperationException($"cardinal_get_battle_plans_library_json failed (code {status}): {payload}");
                }
                return payload;
            }
            finally
            {
                if (outPtr != IntPtr.Zero) cardinal_free_buffer(outPtr, outLen);
            }
        }

        public static string InvokeGetNationalOrbatsJson()
        {
            IntPtr outPtr = IntPtr.Zero;
            nuint outLen = 0;
            try
            {
                int status = cardinal_get_national_orbats_json(out outPtr, out outLen);
                string payload = CopyUtf8AndValidate(outPtr, outLen);
                if (status != 0)
                {
                    throw new InvalidOperationException($"cardinal_get_national_orbats_json failed (code {status}): {payload}");
                }
                return payload;
            }
            finally
            {
                if (outPtr != IntPtr.Zero) cardinal_free_buffer(outPtr, outLen);
            }
        }

        private delegate int FfiJsonCall(byte[] reqPtr, nuint reqLen, out IntPtr outPtr, out nuint outLen);

        private static string InvokeFfi(string requestJson, FfiJsonCall fn, string fnName)
        {
            byte[] utf8Req = Encoding.UTF8.GetBytes(requestJson);
            IntPtr outPtr = IntPtr.Zero;
            nuint outLen = 0;

            try
            {
                int status = fn(utf8Req, (nuint)utf8Req.Length, out outPtr, out outLen);
                string payload = CopyUtf8AndValidate(outPtr, outLen);
                if (status != 0)
                {
                    throw new InvalidOperationException($"{fnName} failed (code {status}): {payload}");
                }
                return payload;
            }
            finally
            {
                if (outPtr != IntPtr.Zero) cardinal_free_buffer(outPtr, outLen);
            }
        }

        private static string CopyUtf8AndValidate(IntPtr ptr, nuint len)
        {
            if (ptr == IntPtr.Zero || len == 0)
            {
                return string.Empty;
            }

            int byteCount = checked((int)len);
            byte[] managed = new byte[byteCount];
            Marshal.Copy(ptr, managed, 0, byteCount);
            return Encoding.UTF8.GetString(managed);
        }
    }
}
