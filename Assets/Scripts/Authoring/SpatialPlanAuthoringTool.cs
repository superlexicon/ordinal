using System.IO;
using Ordinal.CardinalSdk.Schema;
using Ordinal.Core;
using Ordinal.SandTable;
using UnityEngine;

namespace Ordinal.Authoring
{
    public enum SandTableAuthoringToolMode
    {
        InspectOnly = 0,
        PlaceUnitFromCatalog = 1,
        RelocateObjectiveAndAxes = 2,
        ScheduleBridgeDemolitionInject = 3
    }

    /// <summary>
    /// Enables interactive 3D plan authoring on Meta Quest 3: commanders point their OpenXR hand-ray
    /// or controller ray onto the Holographic Sand Table to deploy units from the data-driven ORBAT
    /// Equipment Catalog, move objectives/axes, schedule mid-battle bridge demolition injects, and
    /// save/load OPLAN JSON files.
    /// </summary>
    public sealed class SpatialPlanAuthoringTool : MonoBehaviour
    {
        [SerializeField] private OrdinalCommandSession commandSession;
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private Transform xrPointerRayOrigin;

        public SandTableAuthoringToolMode ActiveToolMode { get; set; } = SandTableAuthoringToolMode.InspectOnly;
        public string SelectedTemplateId { get; set; } = "blue_leopard2sg_plt";
        public EquipmentCatalog LoadedCatalog { get; private set; }

        private void Awake()
        {
            TextAsset catAsset = Resources.Load<TextAsset>("Catalogs/equipment_catalog");
            if (catAsset != null)
            {
                LoadedCatalog = JsonUtility.FromJson<EquipmentCatalog>(catAsset.text);
            }
        }

        public async void ApplyPointerTriggerOnTable()
        {
            if (ActiveToolMode == SandTableAuthoringToolMode.InspectOnly ||
                xrPointerRayOrigin == null ||
                sandTable == null ||
                commandSession?.CurrentRequest == null)
            {
                return;
            }

            if (!Physics.Raycast(xrPointerRayOrigin.position, xrPointerRayOrigin.forward, out RaycastHit hit, 12f))
            {
                return;
            }

            Vector3 localPt = sandTable.transform.InverseTransformPoint(hit.point);
            TerrainGridSpec t = commandSession.CurrentRequest.scenario.terrain;
            float spanW = (t.width - 1) * t.cell_size_meters;
            float spanH = (t.height - 1) * t.cell_size_meters;
            float invScale = 1f / Mathf.Max(1e-6f, sandTable.WorldToTableScale);

            float wx = Mathf.Clamp(localPt.x * invScale + spanW * 0.5f, 0f, spanW);
            float wy = Mathf.Clamp(localPt.z * invScale + spanH * 0.5f, 0f, spanH);

            switch (ActiveToolMode)
            {
                case SandTableAuthoringToolMode.PlaceUnitFromCatalog:
                    PlaceCatalogUnitAt(wx, wy);
                    break;

                case SandTableAuthoringToolMode.RelocateObjectiveAndAxes:
                    commandSession.CurrentRequest.scenario.objective_x_m = wx;
                    commandSession.CurrentRequest.scenario.objective_y_m = wy;
                    foreach (SyncTaskSpec task in commandSession.CurrentRequest.plan.sync_matrix)
                    {
                        if (task.kind == TaskKind.MoveAlongAxis)
                        {
                            task.target_x_m = wx;
                            task.target_y_m = wy;
                        }
                    }
                    break;

                case SandTableAuthoringToolMode.ScheduleBridgeDemolitionInject:
                    commandSession.CurrentRequest.scenario.bridge_demolition_x_m = wx;
                    commandSession.CurrentRequest.scenario.bridge_demolition_y_m = wy;
                    commandSession.CurrentRequest.scenario.bridge_demolition_time_sec =
                        Mathf.Max(120f, commandSession.CurrentRequest.horizon_sec * 0.12f);
                    break;
            }

            ActiveToolMode = SandTableAuthoringToolMode.InspectOnly;
            await commandSession.SoftTestCurrentPlanAsync();
        }

        private void PlaceCatalogUnitAt(float wx, float wy)
        {
            if (LoadedCatalog?.templates == null || commandSession.CurrentRequest.scenario.units.Count >= 32)
                return;

            EquipmentTemplate tpl = LoadedCatalog.templates.Find(t => t.template_id == SelectedTemplateId);
            if (tpl == null) return;

            int seq = commandSession.CurrentRequest.scenario.units.Count + 1;
            string uid = $"{tpl.template_id}_{seq}";

            commandSession.CurrentRequest.scenario.units.Add(new UnitSpec
            {
                unit_id = uid,
                callsign = $"{tpl.display_name} #{seq}",
                sidc = tpl.sidc,
                faction = tpl.faction,
                pos_x_m = wx,
                pos_y_m = wy,
                initial_strength = tpl.initial_strength,
                max_speed_mps = tpl.max_speed_mps,
                weapon_range_m = tpl.weapon_range_m,
                sensor_range_m = tpl.sensor_range_m,
                ammo_stock = tpl.ammo_stock,
                fuel_stock = tpl.fuel_stock,
                direct_fire_lethality = tpl.direct_fire_lethality,
                salvo_size = tpl.salvo_size,
                salvo_p_hit = tpl.salvo_p_hit,
                intercept_capacity = tpl.intercept_capacity,
                intercept_p_kill = tpl.intercept_p_kill,
                armor_resilience = tpl.armor_resilience
            });

            if (tpl.faction == Faction.Blue && commandSession.CurrentRequest.plan.sync_matrix.Count < 24)
            {
                commandSession.CurrentRequest.plan.sync_matrix.Add(new SyncTaskSpec
                {
                    task_id = $"task_xr_{seq}",
                    assigned_unit_id = uid,
                    kind = tpl.salvo_size > 0 ? TaskKind.LaunchSalvo
                         : tpl.intercept_capacity > 20 ? TaskKind.AirDefenseScreen
                         : TaskKind.MoveAlongAxis,
                    earliest_start_sec = 0f,
                    c2_delay_sec = 20f,
                    target_x_m = commandSession.CurrentRequest.scenario.objective_x_m,
                    target_y_m = commandSession.CurrentRequest.scenario.objective_y_m,
                    expected_duration_sec = 900f,
                    weibull_shape_k = 2.0f
                });
            }
        }

        public void ExportPlanToJsonFile(string filePath)
        {
            if (commandSession?.CurrentRequest == null) return;
            File.WriteAllText(filePath, JsonUtility.ToJson(commandSession.CurrentRequest, prettyPrint: true));
        }
    }
}
