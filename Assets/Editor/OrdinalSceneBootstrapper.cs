#if UNITY_EDITOR
using System.IO;
using Ordinal.Authoring;
using Ordinal.Colocation;
using Ordinal.Core;
using Ordinal.SandTable;
using Ordinal.UI;
using Ordinal.Uncertainty;
using Ordinal.Visualization;
using Ordinal.XR;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace Ordinal.Editor
{
    /// <summary>
    /// One-click Unity 6 Editor Bootstrapper (`Ordinal -> Bootstrap Complete Quest 3 Scene`).
    /// Automatically creates URP GPU-Instanced Materials, binds the generated `.glb` miniature
    /// meshes (with Unity primitive fallback), constructs the Mixed Reality Sand Table, XR Origin,
    /// and World-Space Command HUD, wires all Inspector references, and saves the playable scene.
    /// </summary>
    public static class OrdinalSceneBootstrapper
    {
        [MenuItem("Ordinal/Bootstrap Complete Quest 3 Scene", priority = 1)]
        public static void BootstrapQuest3CommandScene()
        {
            Directory.CreateDirectory("Assets/Materials");
            Directory.CreateDirectory("Assets/Scenes");

            // 1. Create URP Materials (with GPU Instancing enabled for 90 Hz Quest 3 miniature swarms)
            Material terrainMat = CreateOrUpdateMaterial(
                "Assets/Materials/SandTableTerrain.mat",
                "Ordinal/SandTableTerrainURP",
                new Color(1f, 1f, 1f, 1f),
                enableInstancing: true);

            Material blueInstMat = CreateOrUpdateMaterial(
                "Assets/Materials/BlueMiniatureInstanced.mat",
                "Ordinal/InstancedMiniatureURP",
                new Color(0.22f, 0.72f, 0.98f, 1f),
                enableInstancing: true);

            Material redInstMat = CreateOrUpdateMaterial(
                "Assets/Materials/RedMiniatureInstanced.mat",
                "Ordinal/InstancedMiniatureURP",
                new Color(0.96f, 0.32f, 0.32f, 1f),
                enableInstancing: true);

            // 2. Create fresh Command Room Scene
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            // Directional Key Light
            var lightGo = new GameObject("Directional Command Light");
            var dirLight = lightGo.AddComponent<Light>();
            dirLight.type = LightType.Directional;
            dirLight.intensity = 1.35f;
            dirLight.color = new Color(1f, 0.98f, 0.94f);
            lightGo.transform.rotation = Quaternion.Euler(48f, -32f, 0f);

            // XR Origin / Headset Camera Rig (Clear-Alpha background ready for Quest 3 Passthrough MR)
            var xrOriginGo = new GameObject("XROrigin_OverseeingGiant");
            xrOriginGo.transform.position = new Vector3(0f, 0f, -1.05f);

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            camGo.transform.SetParent(xrOriginGo.transform, false);
            camGo.transform.localPosition = new Vector3(0f, 1.55f, 0f);
            camGo.transform.localRotation = Quaternion.Euler(34f, 0f, 0f);
            var cam = camGo.AddComponent<Camera>();
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color(0.03f, 0.05f, 0.08f, 0.0f); // Alpha 0 for Quest 3 MR Passthrough!
            cam.nearClipPlane = 0.02f;

            var leftHandGo = new GameObject("LeftHandAnchor");
            leftHandGo.transform.SetParent(xrOriginGo.transform, false);
            leftHandGo.transform.localPosition = new Vector3(-0.25f, 1.1f, 0.4f);

            var rightHandGo = new GameObject("RightHandAnchor");
            rightHandGo.transform.SetParent(xrOriginGo.transform, false);
            rightHandGo.transform.localPosition = new Vector3(0.25f, 1.1f, 0.4f);

            // 3. Holographic Sand Table Pedestal & Terrain
            var tableGo = new GameObject("HolographicSandTable");
            tableGo.transform.position = new Vector3(0f, 0.82f, 0f); // Standard conference table height (82 cm)
            tableGo.AddComponent<MeshFilter>();
            tableGo.AddComponent<MeshCollider>();
            var tableRenderer = tableGo.AddComponent<MeshRenderer>();
            tableRenderer.sharedMaterial = terrainMat;

            var sandTable = tableGo.AddComponent<HolographicSandTable>();
            var uncertainty = tableGo.AddComponent<UncertaintyOverlayController>();
            var giantLod = tableGo.AddComponent<OverseeingGiantLodController>();
            var tacticalOverlays = tableGo.AddComponent<TacticalOverlayRenderer>();
            var giantRig = xrOriginGo.AddComponent<GiantTabletopInteractionRig>();
            var session = tableGo.AddComponent<OrdinalCommandSession>();
            var authoringTool = tableGo.AddComponent<SpatialPlanAuthoringTool>();
            var colocationCalibrator = tableGo.AddComponent<SharedTableAnchorCalibrator>();

            var tokenContainer = new GameObject("UnitTokens");
            tokenContainer.transform.SetParent(tableGo.transform, false);

            // 4. Load Generated .glb Miniature Meshes (with built-in primitive mesh fallback)
            Mesh soldierMesh = LoadGlbOrFallbackMesh("Assets/Models/Miniatures/soldier.glb", PrimitiveType.Capsule);
            Mesh weaponMesh = LoadGlbOrFallbackMesh("Assets/Models/Miniatures/crew_weapon.glb", PrimitiveType.Cylinder);
            Mesh vehicleMesh = LoadGlbOrFallbackMesh("Assets/Models/Miniatures/armored_vehicle.glb", PrimitiveType.Cube);
            Mesh blockMesh = LoadGlbOrFallbackMesh("Assets/Models/Miniatures/strategic_unit_block.glb", PrimitiveType.Cube);

            // 5. World-Space Spatial Command HUD Canvas floating behind the Sand Table
            var canvasGo = new GameObject("SpatialCommandHUD");
            canvasGo.transform.position = new Vector3(0f, 1.38f, 0.78f);
            var canvas = canvasGo.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.WorldSpace;
            var rect = canvasGo.GetComponent<RectTransform>();
            rect.sizeDelta = new Vector2(920f, 520f);
            canvasGo.transform.localScale = Vector3.one * 0.0012f;
            canvasGo.AddComponent<CanvasScaler>();
            canvasGo.AddComponent<GraphicRaycaster>();

            var bgImg = canvasGo.AddComponent<Image>();
            bgImg.color = new Color(0.05f, 0.08f, 0.14f, 0.88f);

            Text titleText = CreateHudText(canvasGo.transform, "Title", new Vector2(0f, 210f), new Vector2(860f, 50f), 26, TextAnchor.MiddleCenter);
            Text metricsText = CreateHudText(canvasGo.transform, "Metrics", new Vector2(0f, 145f), new Vector2(860f, 65f), 20, TextAnchor.MiddleCenter);
            Text branchesText = CreateHudText(canvasGo.transform, "Branches", new Vector2(-200f, -45f), new Vector2(460f, 260f), 16, TextAnchor.UpperLeft);

            var chartGo = new GameObject("FanChartRawImage");
            chartGo.transform.SetParent(canvasGo.transform, false);
            var chartRect = chartGo.AddComponent<RectTransform>();
            chartRect.anchoredPosition = new Vector2(235f, -35f);
            chartRect.sizeDelta = new Vector2(380f, 180f);
            var fanChartImg = chartGo.AddComponent<RawImage>();

            var hudCtrl = canvasGo.AddComponent<SpatialCommandHudController>();

            // 6. Wire Serialized Fields Cleanly
            SetPrivateField(sandTable, "xrOriginTransform", xrOriginGo.transform);

            SetPrivateField(uncertainty, "sandTable", sandTable);
            SetPrivateField(uncertainty, "unitTokenContainer", tokenContainer.transform);

            SetPrivateField(giantLod, "sandTable", sandTable);
            SetPrivateField(giantLod, "headsetCameraTransform", camGo.transform);
            SetPrivateField(giantLod, "miniatureSoldierMesh", soldierMesh);
            SetPrivateField(giantLod, "crewWeaponMesh", weaponMesh);
            SetPrivateField(giantLod, "armoredVehicleMesh", vehicleMesh);
            SetPrivateField(giantLod, "strategicUnitBlockMesh", blockMesh);
            SetPrivateField(giantLod, "blueMiniatureMaterial", blueInstMat);
            SetPrivateField(giantLod, "redMiniatureMaterial", redInstMat);

            SetPrivateField(giantRig, "sandTable", sandTable);
            SetPrivateField(giantRig, "leftHandTransform", leftHandGo.transform);
            SetPrivateField(giantRig, "rightHandTransform", rightHandGo.transform);

            SetPrivateField(session, "sandTable", sandTable);
            SetPrivateField(session, "uncertaintyOverlay", uncertainty);
            SetPrivateField(session, "giantLodController", giantLod);
            SetPrivateField(session, "tacticalOverlays", tacticalOverlays);

            SetPrivateField(tacticalOverlays, "sandTable", sandTable);
            SetPrivateField(tacticalOverlays, "giantLod", giantLod);
            SetPrivateField(tacticalOverlays, "headsetCameraTransform", camGo.transform);

            SetPrivateField(authoringTool, "commandSession", session);
            SetPrivateField(authoringTool, "sandTable", sandTable);
            SetPrivateField(authoringTool, "xrPointerRayOrigin", rightHandGo.transform);

            SetPrivateField(colocationCalibrator, "sandTable", sandTable);

            SetPrivateField(hudCtrl, "commandSession", session);
            SetPrivateField(hudCtrl, "sandTable", sandTable);
            SetPrivateField(hudCtrl, "uncertaintyOverlay", uncertainty);
            SetPrivateField(hudCtrl, "giantLod", giantLod);
            SetPrivateField(hudCtrl, "headerTitleText", titleText);
            SetPrivateField(hudCtrl, "metricsSummaryText", metricsText);
            SetPrivateField(hudCtrl, "branchesAndSweepText", branchesText);
            SetPrivateField(hudCtrl, "fanChartImage", fanChartImg);

            const string ScenePath = "Assets/Scenes/OrdinalQuest3CommandRoom.unity";
            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log($"[Ordinal] Successfully bootstrapped Meta Quest 3 Command Scene at {ScenePath}");
        }

        private static Material CreateOrUpdateMaterial(string path, string shaderName, Color baseColor, bool enableInstancing)
        {
            Shader shader = Shader.Find(shaderName) ?? Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            Material mat = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (mat == null)
            {
                mat = new Material(shader);
                AssetDatabase.CreateAsset(mat, path);
            }
            else
            {
                mat.shader = shader;
            }
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", baseColor);
            if (mat.HasProperty("_Color")) mat.SetColor("_Color", baseColor);
            mat.enableInstancing = enableInstancing;
            EditorUtility.SetDirty(mat);
            return mat;
        }

        private static Mesh LoadGlbOrFallbackMesh(string path, PrimitiveType fallbackType)
        {
            Mesh imported = AssetDatabase.LoadAssetAtPath<Mesh>(path);
            if (imported != null) return imported;

            GameObject temp = GameObject.CreatePrimitive(fallbackType);
            Mesh builtinMesh = temp.GetComponent<MeshFilter>().sharedMesh;
            Object.DestroyImmediate(temp);
            return builtinMesh;
        }

        private static Text CreateHudText(Transform parent, string name, Vector2 anchoredPos, Vector2 size, int fontSize, TextAnchor align)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchoredPosition = anchoredPos;
            rt.sizeDelta = size;
            var txt = go.AddComponent<Text>();
            txt.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            txt.fontSize = fontSize;
            txt.alignment = align;
            txt.color = new Color(0.90f, 0.95f, 1.0f);
            txt.text = name;
            return txt;
        }

        private static void SetPrivateField(Object target, string fieldName, Object value)
        {
            var so = new SerializedObject(target);
            SerializedProperty prop = so.FindProperty(fieldName);
            if (prop != null)
            {
                prop.objectReferenceValue = value;
                so.ApplyModifiedPropertiesWithoutUndo();
            }
        }
    }
}
#endif
