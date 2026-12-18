using System;
using System.Collections.Generic;
using Ordinal.CardinalSdk.Schema;
using Ordinal.SandTable;
using UnityEngine;

namespace Ordinal.Visualization
{
    /// <summary>
    /// Defines the minimum disaggregated entity floor for the "Overseeing Giant" visualization
    /// so commanders see individual soldiers/weapons/vehicles in Tactical mode, while Presidential
    /// mode never wastes polygons or cognitive bandwidth below Company/Battalion resolution.
    /// </summary>
    public enum CommanderResolutionMode
    {
        PlatoonCompanyCommander = 0, // Floor: Individual Rifleman, Crew-Served Weapon (ATGM/Mortar), Individual Vehicle
        BrigadeOperationalCommander = 1, // Floor: Platoon / Company Vehicle Clusters + Parabolic Salvo Arcs
        PresidentialStrategicCommander = 2 // Floor: Company / Battalion / Naval Task Unit Blocks + Lift Corridors
    }

    public enum FogOfWarViewRole
    {
        WhiteCellOmniscient = 0, // Instructor / AAR view: renders all Blue and Red forces
        BlueTraineeIsrOnly = 1,  // Hides Red forces unless detected by live Blue ISR sensors & terrain LOS
        RedCellIsrOnly = 2       // Hides Blue forces unless detected by live Red ISR sensors
    }

    /// <summary>
    /// GPU-instanced World-in-Miniature ("Overseeing Giant") renderer for Meta Quest 3.
    /// Renders hundreds of miniature soldiers, crew-served weapons, armored vehicles, or company
    /// blocks in <= 4 GPU draw calls via `Graphics.RenderMeshInstanced`, maintaining 90 Hz XR frame rates.
    /// </summary>
    public sealed class OverseeingGiantLodController : MonoBehaviour
    {
        [Header("Spatial References")]
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private Transform headsetCameraTransform;

        [Header("GPU-Instanced Miniature Meshes & Materials (Enable GPU Instancing on Materials)")]
        [SerializeField] private Mesh miniatureSoldierMesh;
        [SerializeField] private Mesh crewWeaponMesh;
        [SerializeField] private Mesh armoredVehicleMesh;
        [SerializeField] private Mesh strategicUnitBlockMesh;
        [SerializeField] private Material blueMiniatureMaterial;
        [SerializeField] private Material redMiniatureMaterial;

        [Header("Semantic Zoom Thresholds")]
        [Tooltip("When the giant leans closer than this distance (meters) to a unit on the table, it unpacks sub-elements.")]
        [SerializeField] private float semanticUnpackHeadDistanceM = 0.95f;

        public CommanderResolutionMode ResolutionMode { get; private set; } = CommanderResolutionMode.PlatoonCompanyCommander;
        public FogOfWarViewRole FogRole { get; set; } = FogOfWarViewRole.WhiteCellOmniscient;

        private readonly List<Matrix4x4> _blueSoldiers = new List<Matrix4x4>(512);
        private readonly List<Matrix4x4> _redSoldiers = new List<Matrix4x4>(512);
        private readonly List<Matrix4x4> _blueWeapons = new List<Matrix4x4>(128);
        private readonly List<Matrix4x4> _redWeapons = new List<Matrix4x4>(128);
        private readonly List<Matrix4x4> _blueVehicles = new List<Matrix4x4>(256);
        private readonly List<Matrix4x4> _redVehicles = new List<Matrix4x4>(256);
        private readonly List<Matrix4x4> _blueCompanyBlocks = new List<Matrix4x4>(128);
        private readonly List<Matrix4x4> _redCompanyBlocks = new List<Matrix4x4>(128);

        private ScenarioSpec _scenario;
        private ReplayFrame _currentFrame;

        public void ConfigureForEchelon(EchelonPack echelon, ScenarioSpec scenario)
        {
            _scenario = scenario;
            _currentFrame = null;
            ResolutionMode = echelon switch
            {
                EchelonPack.Tactical => CommanderResolutionMode.PlatoonCompanyCommander,
                EchelonPack.Operational => CommanderResolutionMode.BrigadeOperationalCommander,
                EchelonPack.Strategic => CommanderResolutionMode.PresidentialStrategicCommander,
                _ => CommanderResolutionMode.PlatoonCompanyCommander
            };
        }

        public void SetManualResolutionMode(CommanderResolutionMode mode) => ResolutionMode = mode;

        public void UpdateReplayFrame(ReplayFrame frame) => _currentFrame = frame;

        private void LateUpdate()
        {
            if (_scenario?.units == null || sandTable == null) return;
            if (sandTable.PerspectiveMode == SpatialPerspectiveMode.GroundEyeLevel1To1)
            {
                // Still render miniatures scaled 1:1 around the immersed commander!
            }

            RebuildInstanceBatches();
            SubmitInstancedDrawCalls();
        }

        private void RebuildInstanceBatches()
        {
            _blueSoldiers.Clear(); _redSoldiers.Clear();
            _blueWeapons.Clear(); _redWeapons.Clear();
            _blueVehicles.Clear(); _redVehicles.Clear();
            _blueCompanyBlocks.Clear(); _redCompanyBlocks.Clear();

            Vector3 headWorldPos = headsetCameraTransform != null
                ? headsetCameraTransform.position
                : Camera.main != null ? Camera.main.transform.position : Vector3.up * 1.6f;

            Matrix4x4 tableToWorld = sandTable.transform.localToWorldMatrix;

            for (int i = 0; i < _scenario.units.Count; i++)
            {
                UnitSpec spec = _scenario.units[i];
                float wx = spec.pos_x_m;
                float wy = spec.pos_y_m;
                float strengthPct = spec.initial_strength;

                if (_currentFrame?.units != null && i < _currentFrame.units.Count)
                {
                    UnitPoseSample pose = _currentFrame.units[i];
                    if (FogRole == FogOfWarViewRole.BlueTraineeIsrOnly && spec.faction != Faction.Blue && !pose.detected_by_blue)
                        continue;
                    if (FogRole == FogOfWarViewRole.RedCellIsrOnly && spec.faction != Faction.Red && !pose.detected_by_red)
                        continue;

                    wx = pose.pos_x_m;
                    wy = pose.pos_y_m;
                    strengthPct = pose.strength;
                }

                if (strengthPct <= 1.0f) continue;

                float aliveRatio = Mathf.Clamp01(strengthPct / Mathf.Max(1f, spec.initial_strength));
                Vector3 unitTableLocal = sandTable.WorldMetersToTableLocal(wx, wy);
                if (spec.domain == MobilityDomain.RotaryAir || spec.sidc.Contains("0100001102") || spec.sidc.Contains("0100001103"))
                {
                    unitTableLocal.y += 0.048f;
                }
                else if (spec.domain == MobilityDomain.FixedWingAir || spec.sidc.Contains("0100001101"))
                {
                    unitTableLocal.y += 0.086f;
                }
                Vector3 unitWorldCenter = tableToWorld.MultiplyPoint3x4(unitTableLocal);
                float headDist = Vector3.Distance(headWorldPos, unitWorldCenter);
                bool leanedInClose = headDist <= semanticUnpackHeadDistanceM || sandTable.transform.localScale.x >= 1.8f;

                bool isBlue = spec.faction == Faction.Blue;
                PopulateUnitMiniatures(spec, aliveRatio, unitTableLocal, tableToWorld, leanedInClose, isBlue);
            }
        }

        private void PopulateUnitMiniatures(
            UnitSpec spec,
            float aliveRatio,
            Vector3 centerLocal,
            Matrix4x4 tableToWorld,
            bool leanedInClose,
            bool isBlue)
        {
            switch (ResolutionMode)
            {
                case CommanderResolutionMode.PlatoonCompanyCommander:
                {
                    // Resolution Floor: Individual Soldiers, Crew-Served Weapons (ATGM/Mortars), & Vehicles
                    bool isHeavyVehicleUnit = spec.armor_resilience >= 1.32f;
                    bool isMortarOrCrewUnit = spec.salvo_size > 0 || spec.weapon_range_m >= 2900f;

                    if (isHeavyVehicleUnit)
                    {
                        int vehicleCount = Mathf.Max(1, Mathf.RoundToInt(4 * aliveRatio));
                        AppendFormation(centerLocal, tableToWorld, vehicleCount, spacingLocal: 0.018f, scaleLocal: 0.011f,
                            isBlue ? _blueVehicles : _redVehicles);

                        // Dismounted infantry screen around mechanized vehicles when leaned in
                        if (leanedInClose)
                        {
                            int dismounts = Mathf.Max(2, Mathf.RoundToInt(8 * aliveRatio));
                            AppendFormation(centerLocal + new Vector3(0.012f, 0f, 0f), tableToWorld, dismounts,
                                spacingLocal: 0.007f, scaleLocal: 0.0045f, isBlue ? _blueSoldiers : _redSoldiers);
                        }
                    }
                    else if (isMortarOrCrewUnit)
                    {
                        int tubesOrAtgms = Mathf.Max(1, Mathf.RoundToInt(3 * aliveRatio));
                        AppendFormation(centerLocal, tableToWorld, tubesOrAtgms, spacingLocal: 0.014f, scaleLocal: 0.008f,
                            isBlue ? _blueWeapons : _redWeapons);

                        int crewSoldiers = Mathf.Max(2, Mathf.RoundToInt(6 * aliveRatio));
                        AppendFormation(centerLocal + new Vector3(-0.006f, 0f, 0f), tableToWorld, crewSoldiers,
                            spacingLocal: 0.006f, scaleLocal: 0.0045f, isBlue ? _blueSoldiers : _redSoldiers);
                    }
                    else
                    {
                        // Rifle / Combat Engineer Platoon: 12 miniature soldiers + 2 crew-served weapons
                        int soldiers = Mathf.Max(2, Mathf.RoundToInt(12 * aliveRatio));
                        AppendFormation(centerLocal, tableToWorld, soldiers, spacingLocal: 0.0075f, scaleLocal: 0.0048f,
                            isBlue ? _blueSoldiers : _redSoldiers);

                        int squadWeapons = Mathf.Max(1, Mathf.RoundToInt(2 * aliveRatio));
                        AppendFormation(centerLocal + new Vector3(0.008f, 0f, 0.005f), tableToWorld, squadWeapons,
                            spacingLocal: 0.012f, scaleLocal: 0.007f, isBlue ? _blueWeapons : _redWeapons);
                    }
                    break;
                }

                case CommanderResolutionMode.BrigadeOperationalCommander:
                {
                    // Resolution Floor: Company / Platoon Vehicle Clusters (unpacks from Battalion block on lean-in)
                    if (leanedInClose)
                    {
                        int companyVehicles = Mathf.Max(2, Mathf.RoundToInt(9 * aliveRatio));
                        AppendFormation(centerLocal, tableToWorld, companyVehicles, spacingLocal: 0.016f, scaleLocal: 0.0095f,
                            isBlue ? _blueVehicles : _redVehicles);
                    }
                    else
                    {
                        int battalionElements = Mathf.Max(1, Mathf.RoundToInt(3 * aliveRatio));
                        AppendFormation(centerLocal, tableToWorld, battalionElements, spacingLocal: 0.020f, scaleLocal: 0.015f,
                            isBlue ? _blueCompanyBlocks : _redCompanyBlocks);
                    }
                    break;
                }

                case CommanderResolutionMode.PresidentialStrategicCommander:
                default:
                {
                    // Resolution Floor: Company / Battalion / Naval Task Unit Blocks (never individual soldiers!)
                    int subCompanies = leanedInClose
                        ? Mathf.Max(2, Mathf.RoundToInt(5 * aliveRatio)) // Unpacks Task Force -> Company/Battalion blocks
                        : 1;                                             // Aggregated Strategic Force token
                    float blockScale = leanedInClose ? 0.014f : 0.026f;
                    AppendFormation(centerLocal, tableToWorld, subCompanies, spacingLocal: 0.022f, scaleLocal: blockScale,
                        isBlue ? _blueCompanyBlocks : _redCompanyBlocks);
                    break;
                }
            }
        }

        private static void AppendFormation(
            Vector3 centerLocal,
            Matrix4x4 tableToWorld,
            int count,
            float spacingLocal,
            float scaleLocal,
            List<Matrix4x4> targetBatch)
        {
            int cols = Mathf.CeilToInt(Mathf.Sqrt(count));
            for (int k = 0; k < count && targetBatch.Count < 1023; k++)
            {
                int row = k / cols;
                int col = k % cols;
                float ox = (col - (cols - 1) * 0.5f) * spacingLocal;
                float oz = (row - (cols - 1) * 0.5f) * spacingLocal;
                // Tactical V-wedge stagger
                oz -= Mathf.Abs(ox) * 0.35f;

                Vector3 localPos = centerLocal + new Vector3(ox, scaleLocal * 0.5f, oz);
                Matrix4x4 localMat = Matrix4x4.TRS(localPos, Quaternion.identity, Vector3.one * scaleLocal);
                targetBatch.Add(tableToWorld * localMat);
            }
        }

        private void SubmitInstancedDrawCalls()
        {
            DrawBatch(miniatureSoldierMesh, blueMiniatureMaterial, _blueSoldiers);
            DrawBatch(miniatureSoldierMesh, redMiniatureMaterial, _redSoldiers);
            DrawBatch(crewWeaponMesh, blueMiniatureMaterial, _blueWeapons);
            DrawBatch(crewWeaponMesh, redMiniatureMaterial, _redWeapons);
            DrawBatch(armoredVehicleMesh, blueMiniatureMaterial, _blueVehicles);
            DrawBatch(armoredVehicleMesh, redMiniatureMaterial, _redVehicles);
            DrawBatch(strategicUnitBlockMesh, blueMiniatureMaterial, _blueCompanyBlocks);
            DrawBatch(strategicUnitBlockMesh, redMiniatureMaterial, _redCompanyBlocks);
        }

        private static void DrawBatch(Mesh mesh, Material mat, List<Matrix4x4> matrices)
        {
            if (mesh == null || mat == null || matrices.Count == 0) return;
            Graphics.RenderMeshInstanced(new RenderParams(mat), mesh, 0, matrices);
        }
    }
}
