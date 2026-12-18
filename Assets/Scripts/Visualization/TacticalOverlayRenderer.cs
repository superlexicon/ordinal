using System.Collections.Generic;
using Ordinal.CardinalSdk.Schema;
using Ordinal.SandTable;
using UnityEngine;

namespace Ordinal.Visualization
{
    /// <summary>
    /// Renders 3D military Tactical Graphic Control Measures on Meta Quest 3:
    /// - Floating headset-billboarded NATO APP-6D unit tags, callsigns, strength %, and PINNED badges
    /// - Geographic Landmark Pins (e.g., Woodlands Causeway, Tuas Second Link, Bukit Timah, Gunung Pulai)
    /// - 3D Axis-of-Advance maneuver lines and selected-unit Weapon / ISR Range Rings
    /// </summary>
    public sealed class TacticalOverlayRenderer : MonoBehaviour
    {
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private OverseeingGiantLodController giantLod;
        [SerializeField] private Transform headsetCameraTransform;

        private readonly List<TextMesh> _unitLabels = new List<TextMesh>();
        private readonly List<TextMesh> _landmarkLabels = new List<TextMesh>();
        private readonly List<LineRenderer> _axisArrows = new List<LineRenderer>();

        private LineRenderer _selectedWeaponRing;
        private LineRenderer _selectedSensorRing;
        private int _selectedUnitIndex = -1;

        private ScenarioSpec _scenario;
        private PlanSpec _plan;
        private ReplayFrame _currentFrame;

        public void RebuildOverlays(ScenarioSpec scenario, PlanSpec plan)
        {
            _scenario = scenario;
            _plan = plan;
            _currentFrame = null;
            _selectedUnitIndex = -1;

            ClearChildren();
            if (sandTable == null || _scenario == null) return;

            // 1. 3D Geographic Landmark Pins
            if (_scenario.landmarks != null)
            {
                foreach (LandmarkPin pin in _scenario.landmarks)
                {
                    TextMesh tm = CreateBillboardText($"Pin_{pin.label}", $"• {pin.label}", new Color(0.95f, 0.85f, 0.45f), 0.0022f);
                    tm.transform.localPosition = sandTable.WorldMetersToTableLocal(pin.pos_x_m, pin.pos_y_m) + Vector3.up * 0.018f;
                    _landmarkLabels.Add(tm);
                }
            }

            // 2. Floating 3D NATO APP-6D Unit Callsign & Health Tags
            if (_scenario.units != null)
            {
                for (int i = 0; i < _scenario.units.Count; i++)
                {
                    UnitSpec u = _scenario.units[i];
                    Color col = u.faction == Faction.Blue
                        ? new Color(0.45f, 0.82f, 1.0f)
                        : new Color(1.0f, 0.48f, 0.48f);
                    TextMesh tm = CreateBillboardText($"NATO_{u.unit_id}", FormatUnitBadge(u, u.initial_strength, SuppressionState.Effective), col, 0.0025f);
                    tm.transform.localPosition = sandTable.WorldMetersToTableLocal(u.pos_x_m, u.pos_y_m) + Vector3.up * 0.032f;
                    _unitLabels.Add(tm);
                }
            }

            // 3. 3D Axis-of-Advance Maneuver Ribbons
            if (_plan?.sync_matrix != null && _scenario.units != null)
            {
                foreach (SyncTaskSpec t in _plan.sync_matrix)
                {
                    if ((t.kind == TaskKind.MoveAlongAxis || t.kind == TaskKind.BreachObstacle || t.kind == TaskKind.SustainmentConvoy) &&
                        (t.target_x_m > 0f || t.target_y_m > 0f))
                    {
                        UnitSpec u = _scenario.units.Find(x => x.unit_id == t.assigned_unit_id);
                        if (u == null) continue;

                        Vector3 p0 = sandTable.WorldMetersToTableLocal(u.pos_x_m, u.pos_y_m) + Vector3.up * 0.008f;
                        Vector3 p2 = sandTable.WorldMetersToTableLocal(t.target_x_m, t.target_y_m) + Vector3.up * 0.008f;
                        Vector3 p1 = (p0 + p2) * 0.5f + Vector3.up * 0.015f;

                        LineRenderer lr = CreateLine($"Axis_{t.task_id}", u.faction == Faction.Blue ? new Color(0.22f, 0.72f, 0.98f, 0.8f) : new Color(0.96f, 0.35f, 0.35f, 0.8f), 0.004f, 12);
                        for (int s = 0; s < 12; s++)
                        {
                            float uParam = s / 11f;
                            Vector3 pt = (1 - uParam) * (1 - uParam) * p0 + 2 * (1 - uParam) * uParam * p1 + uParam * uParam * p2;
                            lr.SetPosition(s, pt);
                        }
                        _axisArrows.Add(lr);
                    }
                }
            }
        }

        public void SelectUnitForRangeInspection(int unitIndex)
        {
            _selectedUnitIndex = unitIndex;
            if (_selectedWeaponRing != null) Destroy(_selectedWeaponRing.gameObject);
            if (_selectedSensorRing != null) Destroy(_selectedSensorRing.gameObject);

            if (_scenario?.units == null || unitIndex < 0 || unitIndex >= _scenario.units.Count || sandTable == null)
                return;

            UnitSpec u = _scenario.units[unitIndex];
            Vector3 center = sandTable.WorldMetersToTableLocal(u.pos_x_m, u.pos_y_m) + Vector3.up * 0.006f;
            float wpnRadiusLocal = Mathf.Min(0.75f, u.weapon_range_m * sandTable.WorldToTableScale);
            float isrRadiusLocal = Mathf.Min(0.85f, u.sensor_range_m * sandTable.WorldToTableScale);

            _selectedWeaponRing = CreateCircleRing("SelectedWeaponRange", center, wpnRadiusLocal, new Color(0.98f, 0.75f, 0.18f, 0.85f), 0.003f);
            _selectedSensorRing = CreateCircleRing("SelectedSensorRange", center, isrRadiusLocal, new Color(0.20f, 0.85f, 0.55f, 0.55f), 0.002f);
        }

        public void UpdateReplayFrame(ReplayFrame frame) => _currentFrame = frame;

        private void LateUpdate()
        {
            if (_scenario?.units == null || sandTable == null) return;

            Transform cam = headsetCameraTransform != null
                ? headsetCameraTransform
                : Camera.main != null ? Camera.main.transform : null;

            FogOfWarViewRole fow = giantLod != null ? giantLod.FogRole : FogOfWarViewRole.WhiteCellOmniscient;

            for (int i = 0; i < _scenario.units.Count && i < _unitLabels.Count; i++)
            {
                UnitSpec spec = _scenario.units[i];
                TextMesh tm = _unitLabels[i];
                if (tm == null) continue;

                float wx = spec.pos_x_m;
                float wy = spec.pos_y_m;
                float str = spec.initial_strength;
                SuppressionState supp = SuppressionState.Effective;

                if (_currentFrame?.units != null && i < _currentFrame.units.Count)
                {
                    UnitPoseSample pose = _currentFrame.units[i];
                    bool hidden = (fow == FogOfWarViewRole.BlueTraineeIsrOnly && spec.faction != Faction.Blue && !pose.detected_by_blue) ||
                                  (fow == FogOfWarViewRole.RedCellIsrOnly && spec.faction != Faction.Red && !pose.detected_by_red);
                    if (hidden || pose.strength <= 1f)
                    {
                        tm.gameObject.SetActive(false);
                        continue;
                    }
                    wx = pose.pos_x_m;
                    wy = pose.pos_y_m;
                    str = pose.strength;
                    supp = pose.suppression;
                }

                tm.gameObject.SetActive(str > 1f);
                tm.transform.localPosition = sandTable.WorldMetersToTableLocal(wx, wy) + Vector3.up * 0.032f;
                tm.text = FormatUnitBadge(spec, str, supp);
                if (cam != null)
                {
                    tm.transform.rotation = Quaternion.LookRotation(tm.transform.position - cam.position);
                }
            }

            if (cam != null)
            {
                foreach (TextMesh pin in _landmarkLabels)
                {
                    if (pin != null)
                    {
                        pin.transform.rotation = Quaternion.LookRotation(pin.transform.position - cam.position);
                    }
                }
            }
        }

        private static string FormatUnitBadge(UnitSpec u, float strength, SuppressionState supp)
        {
            string glyph = u.intercept_capacity >= 18 ? "[IADS]"
                         : u.salvo_size > 0 ? "[FIRES]"
                         : u.armor_resilience >= 1.48f ? "[ARMOR]"
                         : "[MECH]";
            string shortName = u.callsign.Split('(')[0].Trim();
            string suppTag = supp == SuppressionState.Pinned ? " [PIN]" : supp == SuppressionState.Broken ? " [BRK]" : "";
            return $"{glyph} {shortName} ({strength:F0}%){suppTag}";
        }

        private TextMesh CreateBillboardText(string objName, string text, Color color, float charSize)
        {
            var go = new GameObject(objName);
            go.transform.SetParent(sandTable.transform, false);
            var tm = go.AddComponent<TextMesh>();
            tm.text = text;
            tm.fontSize = 42;
            tm.characterSize = charSize;
            tm.anchor = TextAnchor.LowerCenter;
            tm.alignment = TextAlignment.Center;
            tm.color = color;
            return tm;
        }

        private LineRenderer CreateLine(string objName, Color color, float width, int count)
        {
            var go = new GameObject(objName);
            go.transform.SetParent(sandTable.transform, false);
            var lr = go.AddComponent<LineRenderer>();
            lr.useWorldSpace = false;
            lr.positionCount = count;
            lr.startWidth = width;
            lr.endWidth = width;
            lr.material = new Material(Shader.Find("Sprites/Default"));
            lr.startColor = color;
            lr.endColor = color;
            return lr;
        }

        private LineRenderer CreateCircleRing(string objName, Vector3 centerLocal, float radiusLocal, Color color, float width)
        {
            const int Segs = 48;
            LineRenderer lr = CreateLine(objName, color, width, Segs + 1);
            for (int i = 0; i <= Segs; i++)
            {
                float a = (i / (float)Segs) * Mathf.PI * 2f;
                lr.SetPosition(i, centerLocal + new Vector3(Mathf.Cos(a) * radiusLocal, 0f, Mathf.Sin(a) * radiusLocal));
            }
            return lr;
        }

        private void ClearChildren()
        {
            foreach (TextMesh tm in _unitLabels) if (tm != null) Destroy(tm.gameObject);
            foreach (TextMesh tm in _landmarkLabels) if (tm != null) Destroy(tm.gameObject);
            foreach (LineRenderer lr in _axisArrows) if (lr != null) Destroy(lr.gameObject);
            if (_selectedWeaponRing != null) Destroy(_selectedWeaponRing.gameObject);
            if (_selectedSensorRing != null) Destroy(_selectedSensorRing.gameObject);
            _unitLabels.Clear();
            _landmarkLabels.Clear();
            _axisArrows.Clear();
        }
    }
}
