using System;
using Ordinal.CardinalSdk.Schema;
using UnityEngine;

namespace Ordinal.SandTable
{
    public enum SpatialPerspectiveMode
    {
        TabletopHologram = 0, // Mixed Reality floating 3D sand table over conference table (~1.2m wide)
        GroundEyeLevel1To1 = 1 // 1:1 VR immersion at a selected unit or terrain vantage point to verify LOS
    }

    /// <summary>
    /// Generates and scales the 3D holographic terrain mesh for Meta Quest 3 Mixed Reality tabletop
    /// planning, and toggles seamlessly into 1:1 ground-level Line-of-Sight (LOS) inspection.
    /// </summary>
    [RequireComponent(typeof(MeshFilter), typeof(MeshRenderer))]
    public sealed class HolographicSandTable : MonoBehaviour
    {
        [Header("Mixed Reality Tabletop Dimensions")]
        [SerializeField] private float tabletopWidthMeters = 1.25f;
        [SerializeField] private float verticalExaggeration = 2.0f;
        [SerializeField] private Transform xrOriginTransform;

        private Mesh _terrainMesh;
        private TerrainGridSpec _currentTerrain;
        private Color[] _vertexColors = Array.Empty<Color>();

        public SpatialPerspectiveMode PerspectiveMode { get; private set; } = SpatialPerspectiveMode.TabletopHologram;
        public float WorldToTableScale { get; private set; } = 0.0003f;

        private void Awake()
        {
            _terrainMesh = new Mesh { name = "OrdinalSandTableMesh" };
            GetComponent<MeshFilter>().sharedMesh = _terrainMesh;
        }

        public void RebuildTerrain(TerrainGridSpec terrain)
        {
            if (terrain == null || terrain.width < 2 || terrain.height < 2)
            {
                return;
            }

            _currentTerrain = terrain;
            int w = terrain.width;
            int h = terrain.height;
            float totalWorldWidthM = (w - 1) * terrain.cell_size_meters;
            WorldToTableScale = tabletopWidthMeters / Mathf.Max(1f, totalWorldWidthM);

            var vertices = new Vector3[w * h];
            var uvs = new Vector2[w * h];
            _vertexColors = new Color[w * h];
            var triangles = new int[(w - 1) * (h - 1) * 6];

            for (int y = 0; y < h; y++)
            {
                for (int x = 0; x < w; x++)
                {
                    int idx = y * w + x;
                    float elevM = idx < terrain.elevation_m.Length ? terrain.elevation_m[idx] : 0f;
                    float mob = idx < terrain.mobility_factor.Length ? terrain.mobility_factor[idx] : 1f;

                    float localX = (x * terrain.cell_size_meters - totalWorldWidthM * 0.5f) * WorldToTableScale;
                    float localZ = (y * terrain.cell_size_meters - (h - 1) * terrain.cell_size_meters * 0.5f) * WorldToTableScale;
                    float localY = elevM * WorldToTableScale * verticalExaggeration;

                    vertices[idx] = new Vector3(localX, localY, localZ);
                    uvs[idx] = new Vector2(x / (float)(w - 1), y / (float)(h - 1));

                    // Base topographic + obstacle tint before stochastic risk heatmap overlay
                    _vertexColors[idx] = mob < 0.35f
                        ? new Color(0.18f, 0.36f, 0.58f, 1f) // River / obstacle belt
                        : Color.Lerp(new Color(0.22f, 0.34f, 0.22f), new Color(0.55f, 0.48f, 0.36f), Mathf.Clamp01(elevM / 110f));
                }
            }

            int t = 0;
            for (int y = 0; y < h - 1; y++)
            {
                for (int x = 0; x < w - 1; x++)
                {
                    int i0 = y * w + x;
                    int i1 = i0 + 1;
                    int i2 = i0 + w;
                    int i3 = i2 + 1;

                    triangles[t++] = i0;
                    triangles[t++] = i2;
                    triangles[t++] = i1;

                    triangles[t++] = i1;
                    triangles[t++] = i2;
                    triangles[t++] = i3;
                }
            }

            _terrainMesh.Clear();
            _terrainMesh.vertices = vertices;
            _terrainMesh.uv = uvs;
            _terrainMesh.colors = _vertexColors;
            _terrainMesh.triangles = triangles;
            _terrainMesh.RecalculateNormals();
            _terrainMesh.RecalculateBounds();
        }

        public Vector3 WorldMetersToTableLocal(float worldXMeters, float worldYMeters)
        {
            if (_currentTerrain == null) return Vector3.zero;
            float totalW = (_currentTerrain.width - 1) * _currentTerrain.cell_size_meters;
            float totalH = (_currentTerrain.height - 1) * _currentTerrain.cell_size_meters;
            float elev = SampleElevationMeters(worldXMeters, worldYMeters);

            return new Vector3(
                (worldXMeters - totalW * 0.5f) * WorldToTableScale,
                elev * WorldToTableScale * verticalExaggeration,
                (worldYMeters - totalH * 0.5f) * WorldToTableScale);
        }

        public void ApplyProbabilityHeatmap(float[] values, Gradient colorRamp, float blendAlpha = 0.72f)
        {
            if (_currentTerrain == null || values == null || values.Length != _vertexColors.Length)
            {
                return;
            }

            var blended = new Color[_vertexColors.Length];
            for (int i = 0; i < values.Length; i++)
            {
                float p = Mathf.Clamp01(values[i]);
                Color heat = colorRamp.Evaluate(p);
                blended[i] = Color.Lerp(_vertexColors[i], heat, p * blendAlpha);
            }
            _terrainMesh.colors = blended;
        }

        /// <summary>
        /// Switches between Mixed Reality conference-table hologram and 1:1 ground-eye-level VR
        /// vantage point (1.7m observer eye height above terrain) to verify micro-terrain dead space.
        /// </summary>
        public void SetPerspective(SpatialPerspectiveMode mode, float vantageWorldXM = 0f, float vantageWorldYM = 0f)
        {
            PerspectiveMode = mode;
            if (xrOriginTransform == null || _currentTerrain == null) return;

            if (mode == SpatialPerspectiveMode.TabletopHologram)
            {
                transform.localScale = Vector3.one;
            }
            else
            {
                float invScale = 1f / Mathf.Max(1e-6f, WorldToTableScale);
                transform.localScale = new Vector3(invScale, invScale / Mathf.Max(0.1f, verticalExaggeration), invScale);
                Vector3 groundPos = transform.TransformPoint(WorldMetersToTableLocal(vantageWorldXM, vantageWorldYM));
                xrOriginTransform.position = groundPos + Vector3.up * 1.7f;
            }
        }

        /// <summary>
        /// Deterministic 3D Line-of-Sight check across the heightfield (observer +2.2m turret/sensor height).
        /// </summary>
        public bool HasLineOfSight(float x0, float y0, float x1, float y1, float observerHeightM = 2.2f, float targetHeightM = 2.0f)
        {
            if (_currentTerrain == null) return true;
            float z0 = SampleElevationMeters(x0, y0) + observerHeightM;
            float z1 = SampleElevationMeters(x1, y1) + targetHeightM;

            const int Steps = 32;
            for (int s = 1; s < Steps; s++)
            {
                float t = s / (float)Steps;
                float xs = Mathf.Lerp(x0, x1, t);
                float ys = Mathf.Lerp(y0, y1, t);
                float rayElev = Mathf.Lerp(z0, z1, t);
                if (SampleElevationMeters(xs, ys) > rayElev)
                {
                    return false;
                }
            }
            return true;
        }

        public float SampleElevationMeters(float worldXMeters, float worldYMeters)
        {
            if (_currentTerrain == null || _currentTerrain.elevation_m.Length == 0) return 0f;
            int gx = Mathf.Clamp(Mathf.RoundToInt(worldXMeters / _currentTerrain.cell_size_meters), 0, _currentTerrain.width - 1);
            int gy = Mathf.Clamp(Mathf.RoundToInt(worldYMeters / _currentTerrain.cell_size_meters), 0, _currentTerrain.height - 1);
            int idx = gy * _currentTerrain.width + gx;
            return idx < _currentTerrain.elevation_m.Length ? _currentTerrain.elevation_m[idx] : 0f;
        }
    }
}
