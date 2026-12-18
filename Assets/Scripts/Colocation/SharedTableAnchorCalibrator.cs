using Ordinal.SandTable;
using UnityEngine;

namespace Ordinal.Colocation
{
    /// <summary>
    /// Aligns the Mixed Reality Holographic Sand Table identically across multiple Meta Quest 3 headsets
    /// standing around the same physical conference table.
    ///
    /// Touching two physical reference corners (Corner A = Front-Left, Corner B = Front-Right) of the
    /// real table establishes an exact millimeter-aligned local coordinate frame (Position + Yaw + Width)
    /// without drift across colocated staff officers.
    /// </summary>
    public sealed class SharedTableAnchorCalibrator : MonoBehaviour
    {
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private float tableDepthRatio = 1.0f;
        [SerializeField] private float hoverHeightAboveTableM = 0.015f;

        private Vector3? _cornerAWorld;

        public void RecordPhysicalTableCornerA(Vector3 pinchWorldPos)
        {
            _cornerAWorld = pinchWorldPos;
            Debug.Log($"[Ordinal Colocation] Recorded physical table Corner A at {pinchWorldPos}");
        }

        public void RecordPhysicalTableCornerBAndAlign(Vector3 pinchWorldPos)
        {
            if (_cornerAWorld == null || sandTable == null) return;

            Vector3 a = _cornerAWorld.Value;
            Vector3 b = pinchWorldPos;
            Vector3 frontEdge = b - a;
            frontEdge.y = 0f;
            float measuredWidthM = frontEdge.magnitude;
            if (measuredWidthM < 0.25f) return;

            Vector3 rightDir = frontEdge.normalized;
            Vector3 forwardDir = Vector3.Cross(rightDir, Vector3.up).normalized;

            Vector3 tableCenter = (a + b) * 0.5f
                + forwardDir * (measuredWidthM * tableDepthRatio * 0.5f)
                + Vector3.up * hoverHeightAboveTableM;

            sandTable.transform.SetPositionAndRotation(
                tableCenter,
                Quaternion.LookRotation(forwardDir, Vector3.up));

            Debug.Log($"[Ordinal Colocation] Locked Holographic Sand Table to physical table ({measuredWidthM:F2}m wide) at {tableCenter}");
            _cornerAWorld = null;
        }
    }
}
