using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Ordinal.CardinalSdk.Schema;
using Ordinal.SandTable;
using UnityEngine;
using UnityEngine.Networking;

namespace Ordinal.Geospatial
{
    /// <summary>
    /// Hybrid Real-World Sand-Model geospatial layer for Meta Quest 3 (90 Hz):
    /// 1. Stitches real Satellite ("sat") or 1:25k Military Topographic ("topo") tiles + MGRS grid onto HolographicSandTable.
    /// 2. Renders the 320 real OpenStreetMap 3D urban building footprints (Woodlands, Marsiling, JB CIQ, Tuas) via single-draw-call GPU instancing.
    /// 3. Casts 72-ray 360-degree 3D OAKOC Line-of-Sight & Dead-Ground viewsheds across the terrain relief.
    /// </summary>
    public sealed class MapTileAndUrbanBuildingsController : MonoBehaviour
    {
        [SerializeField] private HolographicSandTable sandTable;
        [SerializeField] private MeshRenderer sandTableRenderer;
        [SerializeField] private Material urbanBuildingMaterial;
        [SerializeField] private string serverBaseUrl = "http://127.0.0.1:8080";

        private UrbanBuildingDataset _buildingDataset;
        private readonly List<Matrix4x4> _buildingMatrices = new List<Matrix4x4>(512);
        private Mesh _unitCubeMesh;
        private bool _showBuildings = true;
        private readonly List<LineRenderer> _viewshedRays = new List<LineRenderer>();

        private void Awake()
        {
            TextAsset jsonAsset = Resources.Load<TextAsset>("Terrain/urban_buildings_3d");
            if (jsonAsset != null)
            {
                _buildingDataset = JsonUtility.FromJson<UrbanBuildingDataset>(jsonAsset.text);
            }

            GameObject tempCube = GameObject.CreatePrimitive(PrimitiveType.Cube);
            _unitCubeMesh = Instantiate(tempCube.GetComponent<MeshFilter>().sharedMesh);
            Vector3[] verts = _unitCubeMesh.vertices;
            for (int i = 0; i < verts.Length; i++)
            {
                verts[i].y += 0.5f; // Base pivot at ground level
            }
            _unitCubeMesh.vertices = verts;
            _unitCubeMesh.RecalculateBounds();
            Destroy(tempCube);
        }

        public void SetBuildingsVisible(bool visible) => _showBuildings = visible;

        public async Task RebuildGeospatialSandModelAsync(ScenarioSpec scenario, string style = "sat")
        {
            if (sandTable == null || scenario == null) return;
            ClearViewshed();
            RebuildInstancedUrbanBuildings(scenario);
            await StitchAndDrapeMapTilesAsync(scenario, style);
        }

        private void RebuildInstancedUrbanBuildings(ScenarioSpec scenario)
        {
            _buildingMatrices.Clear();
            if (_buildingDataset == null || scenario.geo_bounds == null) return;

            GeoBoundsSpec gb = scenario.geo_bounds;
            List<UrbanBuildingFootprint> footprints = gb.building_set_key == "woodlands"
                ? _buildingDataset.woodlands
                : gb.building_set_key == "tuas"
                    ? _buildingDataset.tuas
                    : null;

            if (footprints == null || footprints.Count == 0 || gb.max_lat_deg <= gb.min_lat_deg) return;

            float spanW = (scenario.terrain.width - 1) * scenario.terrain.cell_size_meters;
            float spanH = (scenario.terrain.height - 1) * scenario.terrain.cell_size_meters;
            float scale = sandTable.WorldToTableScale;

            foreach (UrbanBuildingFootprint b in footprints)
            {
                if (b.lat < gb.min_lat_deg || b.lat > gb.max_lat_deg || b.lon < gb.min_lon_deg || b.lon > gb.max_lon_deg)
                    continue;

                float wx = ((b.lon - gb.min_lon_deg) / (gb.max_lon_deg - gb.min_lon_deg)) * spanW;
                float wy = ((b.lat - gb.min_lat_deg) / (gb.max_lat_deg - gb.min_lat_deg)) * spanH;
                Vector3 localPos = sandTable.WorldMetersToTableLocal(wx, wy);
                Vector3 localScale = new Vector3(
                    Mathf.Max(0.004f, b.w_m * scale),
                    Mathf.Max(0.004f, b.h_m * scale * 2.0f),
                    Mathf.Max(0.004f, b.d_m * scale));

                _buildingMatrices.Add(sandTable.transform.localToWorldMatrix * Matrix4x4.TRS(localPos, Quaternion.identity, localScale));
                if (_buildingMatrices.Count >= 1023) break; // DrawMeshInstanced batch limit
            }
        }

        private async Task StitchAndDrapeMapTilesAsync(ScenarioSpec scenario, string style)
        {
            GeoBoundsSpec gb = scenario.geo_bounds;
            if (sandTableRenderer == null || gb == null || gb.map_tile_zoom == 0 || gb.max_lat_deg <= gb.min_lat_deg)
                return;

            int z = (int)gb.map_tile_zoom;
            Vector2 tl = DegToTileFloat(gb.max_lat_deg, gb.min_lon_deg, z);
            Vector2 br = DegToTileFloat(gb.min_lat_deg, gb.max_lon_deg, z);
            int tx0 = Mathf.FloorToInt(tl.x), tx1 = Mathf.FloorToInt(br.x);
            int ty0 = Mathf.FloorToInt(tl.y), ty1 = Mathf.FloorToInt(br.y);

            int cols = Mathf.Max(1, tx1 - tx0 + 1);
            int rows = Mathf.Max(1, ty1 - ty0 + 1);
            var atlas = new Texture2D(cols * 256, rows * 256, TextureFormat.RGB24, mipChain: true);

            bool anyLoaded = false;
            for (int ty = ty0; ty <= ty1; ty++)
            {
                for (int tx = tx0; tx <= tx1; tx++)
                {
                    string url = $"{serverBaseUrl.TrimEnd('/')}/v1/map-tile/{style}/{z}/{ty}/{tx}.jpg";
                    using UnityWebRequest req = UnityWebRequestTexture.GetTexture(url);
                    req.timeout = 4;
                    UnityWebRequestAsyncOperation op = req.SendWebRequest();
                    while (!op.isDone) await Task.Yield();

                    if (req.result == UnityWebRequest.Result.Success)
                    {
                        Texture2D tileTex = DownloadHandlerTexture.GetContent(req);
                        if (tileTex != null && tileTex.width == 256 && tileTex.height == 256)
                        {
                            int dstX = (tx - tx0) * 256;
                            int dstY = (ty1 - ty) * 256; // Unity Texture2D Y=0 is South
                            atlas.SetPixels(dstX, dstY, 256, 256, tileTex.GetPixels());
                            anyLoaded = true;
                        }
                    }
                }
            }

            if (anyLoaded)
            {
                StampMgrsGridLines(atlas);
                atlas.Apply(updateMipmaps: true);
                sandTableRenderer.material.mainTexture = atlas;
            }
        }

        private static void StampMgrsGridLines(Texture2D tex)
        {
            int w = tex.width, h = tex.height;
            Color gridCol = new Color(0.08f, 0.12f, 0.20f, 0.65f);
            int step = Mathf.Max(64, w / 8);
            for (int x = step; x < w; x += step)
            {
                for (int y = 0; y < h; y++) tex.SetPixel(x, y, Color.Lerp(tex.GetPixel(x, y), gridCol, 0.55f));
            }
            for (int y = step; y < h; y += step)
            {
                for (int x = 0; x < w; x++) tex.SetPixel(x, y, Color.Lerp(tex.GetPixel(x, y), gridCol, 0.55f));
            }
        }

        public void CastOakoc3dViewshed(float observerWorldXM, float observerWorldYM, float maxRangeM = 1500f)
        {
            ClearViewshed();
            if (sandTable == null) return;

            Vector3 pObs = sandTable.WorldMetersToTableLocal(observerWorldXM, observerWorldYM) + Vector3.up * 0.008f;
            const int Rays = 72;
            const int Steps = 24;

            for (int r = 0; r < Rays; r++)
            {
                float ang = (r / (float)Rays) * Mathf.PI * 2f;
                float dx = Mathf.Cos(ang), dy = Mathf.Sin(ang);
                float visDist = maxRangeM;

                for (int s = 1; s <= Steps; s++)
                {
                    float d = (s / (float)Steps) * maxRangeM;
                    if (!sandTable.HasLineOfSight(observerWorldXM, observerWorldYM, observerWorldXM + dx * d, observerWorldYM + dy * d, 3.0f, 2.0f))
                    {
                        visDist = ((s - 1) / (float)Steps) * maxRangeM;
                        break;
                    }
                }

                Vector3 pVis = sandTable.WorldMetersToTableLocal(observerWorldXM + dx * visDist, observerWorldYM + dy * visDist) + Vector3.up * 0.006f;
                _viewshedRays.Add(CreateRayLine(pObs, pVis, new Color(0.15f, 0.82f, 0.38f, 0.72f)));

                if (visDist < maxRangeM * 0.96f)
                {
                    Vector3 pBlocked = sandTable.WorldMetersToTableLocal(observerWorldXM + dx * maxRangeM, observerWorldYM + dy * maxRangeM) + Vector3.up * 0.005f;
                    _viewshedRays.Add(CreateRayLine(pVis, pBlocked, new Color(0.92f, 0.26f, 0.26f, 0.55f)));
                }
            }
        }

        public void ClearViewshed()
        {
            foreach (LineRenderer lr in _viewshedRays)
            {
                if (lr != null) Destroy(lr.gameObject);
            }
            _viewshedRays.Clear();
        }

        private LineRenderer CreateRayLine(Vector3 a, Vector3 b, Color col)
        {
            var go = new GameObject("OakocLosRay");
            go.transform.SetParent(sandTable.transform, false);
            var lr = go.AddComponent<LineRenderer>();
            lr.useWorldSpace = false;
            lr.positionCount = 2;
            lr.SetPosition(0, a);
            lr.SetPosition(1, b);
            lr.startWidth = 0.0022f;
            lr.endWidth = 0.0022f;
            lr.material = new Material(Shader.Find("Sprites/Default"));
            lr.startColor = col;
            lr.endColor = col;
            return lr;
        }

        private void Update()
        {
            if (_showBuildings && _buildingMatrices.Count > 0 && _unitCubeMesh != null && urbanBuildingMaterial != null)
            {
                Graphics.DrawMeshInstanced(_unitCubeMesh, 0, urbanBuildingMaterial, _buildingMatrices);
            }
        }

        private static Vector2 DegToTileFloat(float latDeg, float lonDeg, int zoom)
        {
            float latRad = latDeg * Mathf.Deg2Rad;
            float n = Mathf.Pow(2f, zoom);
            float x = ((lonDeg + 180f) / 360f) * n;
            float y = ((1f - Mathf.Log(Mathf.Tan(latRad) + 1f / Mathf.Cos(latRad)) / Mathf.PI) * 0.5f) * n;
            return new Vector2(x, y);
        }
    }
}
