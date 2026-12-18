// ORDINAL x CARDINAL v0.1.0-alpha — Native Meta Quest 3 OpenXR Hybrid Spatial Engine
// Combines:
// 1. XR_FB_passthrough full-color room Mixed Reality
// 2. Hardware-accelerated 2560x960 Android VirtualDisplay WebView -> GL_TEXTURE_EXTERNAL_OES
//    composited into OpenXR TimeWarp Cylinder (2D Wide-Screen Console) & 5 Spatial Quads (3D Table Mode)
// 3. Stereoscopic 6DoF OpenGL ES 3.2 3D Topographic Holographic Sand Table (DEM heightfield, draped
//    Satellite/Topo/MGRS texture, 3D buildings, 3D unit miniatures, HP/Stamina bars, weapon rings,
//    OCOKA siting pins, live parabolic fire arcs, 2-hand squeeze grab/scale, thumbstick rotate, and 3D raycast C2)

#include <jni.h>
#include <android/bitmap.h>
#include <android/log.h>
#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>
#include <GLES2/gl2ext.h>

#define XR_USE_PLATFORM_ANDROID 1
#define XR_USE_GRAPHICS_API_OPENGL_ES 1
#include <openxr/openxr.h>
#include <openxr/openxr_platform.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, "OrdinalOpenXR", __VA_ARGS__)
#define LOGW(...) __android_log_print(ANDROID_LOG_WARN, "OrdinalOpenXR", __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, "OrdinalOpenXR", __VA_ARGS__)

static constexpr int UI_W = 2560;
static constexpr int UI_H = 960;

// --- Minimal 3D Math Helpers ---
struct Vec3 {
    float x, y, z;
};
struct Quat {
    float x, y, z, w;
};
struct Mat4 {
    float m[16];
};

static inline Vec3 v3(float x, float y, float z) { return {x, y, z}; }
static inline Vec3 v3_add(Vec3 a, Vec3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static inline Vec3 v3_sub(Vec3 a, Vec3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static inline Vec3 v3_scale(Vec3 a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static inline float v3_dot(Vec3 a, Vec3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline Vec3 v3_cross(Vec3 a, Vec3 b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
static inline float v3_len(Vec3 a) { return std::sqrt(v3_dot(a, a)); }
static inline Vec3 v3_norm(Vec3 a) {
    float l = v3_len(a);
    return l > 1e-6f ? v3_scale(a, 1.0f / l) : v3(0, 0, -1);
}

static inline Quat quat_from_euler_yx(float yawRad, float pitchRad) {
    float cy = std::cos(yawRad * 0.5f), sy = std::sin(yawRad * 0.5f);
    float cp = std::cos(pitchRad * 0.5f), sp = std::sin(pitchRad * 0.5f);
    // R_y(yaw) * R_x(pitch)
    return {
        cy * sp,
        sy * cp,
        -sy * sp,
        cy * cp
    };
}

static inline Vec3 quat_rotate(Quat q, Vec3 v) {
    Vec3 u = {q.x, q.y, q.z};
    float s = q.w;
    Vec3 t1 = v3_scale(u, 2.0f * v3_dot(u, v));
    Vec3 t2 = v3_scale(v, s * s - v3_dot(u, u));
    Vec3 t3 = v3_scale(v3_cross(u, v), 2.0f * s);
    return v3_add(v3_add(t1, t2), t3);
}

static inline Quat quat_conj(Quat q) { return {-q.x, -q.y, -q.z, q.w}; }

static Mat4 mat4_identity() {
    Mat4 r{};
    r.m[0] = r.m[5] = r.m[10] = r.m[15] = 1.0f;
    return r;
}

static Mat4 mat4_mul(const Mat4& a, const Mat4& b) {
    Mat4 r{};
    for (int col = 0; col < 4; ++col) {
        for (int row = 0; row < 4; ++row) {
            r.m[col * 4 + row] =
                a.m[0 * 4 + row] * b.m[col * 4 + 0] +
                a.m[1 * 4 + row] * b.m[col * 4 + 1] +
                a.m[2 * 4 + row] * b.m[col * 4 + 2] +
                a.m[3 * 4 + row] * b.m[col * 4 + 3];
        }
    }
    return r;
}

static Mat4 mat4_from_trs(Vec3 t, Quat q, float scale) {
    float x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z;
    float xx = q.x * x2, xy = q.x * y2, xz = q.x * z2;
    float yy = q.y * y2, yz = q.y * z2, zz = q.z * z2;
    float wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
    Mat4 r{};
    r.m[0] = (1.0f - (yy + zz)) * scale;
    r.m[1] = (xy + wz) * scale;
    r.m[2] = (xz - wy) * scale;
    r.m[3] = 0.0f;
    r.m[4] = (xy - wz) * scale;
    r.m[5] = (1.0f - (xx + zz)) * scale;
    r.m[6] = (yz + wx) * scale;
    r.m[7] = 0.0f;
    r.m[8] = (xz + wy) * scale;
    r.m[9] = (yz - wx) * scale;
    r.m[10] = (1.0f - (xx + yy)) * scale;
    r.m[11] = 0.0f;
    r.m[12] = t.x;
    r.m[13] = t.y;
    r.m[14] = t.z;
    r.m[15] = 1.0f;
    return r;
}

static Mat4 mat4_view_from_xr_pose(const XrPosef& p) {
    Quat qc = {-p.orientation.x, -p.orientation.y, -p.orientation.z, p.orientation.w};
    Vec3 negP = {-p.position.x, -p.position.y, -p.position.z};
    Vec3 rotP = quat_rotate(qc, negP);
    return mat4_from_trs(rotP, qc, 1.0f);
}

static Mat4 mat4_proj_from_fov(const XrFovf& fov, float nearZ, float farZ) {
    float tanL = std::tan(fov.angleLeft);
    float tanR = std::tan(fov.angleRight);
    float tanU = std::tan(fov.angleUp);
    float tanD = std::tan(fov.angleDown);
    float w = tanR - tanL;
    float h = tanU - tanD;
    Mat4 r{};
    r.m[0] = 2.0f / w;
    r.m[5] = 2.0f / h;
    r.m[8] = (tanR + tanL) / w;
    r.m[9] = (tanU + tanD) / h;
    r.m[10] = -(farZ + nearZ) / (farZ - nearZ);
    r.m[11] = -1.0f;
    r.m[14] = -(2.0f * farZ * nearZ) / (farZ - nearZ);
    return r;
}

// --- Shared State Synced From Web / Java ---
struct UnitInstance3D {
    float wx, wy, altM, headingRad;
    int faction;      // 0 = Blue, 1 = Red
    int domain;       // 0..13 Lit 3D Miniature Archetype
    float hpRatio;
    float stamRatio;
    int isSelected;
    int isGhost;
    float rangeM;
    int echelonTier;  // 1 = PLT (•••), 2 = COY/BTY (I), 3 = BN/SQN (II), 4 = BDE+ (X/XX/XXX)
    int badgeSlotIdx; // Slot index inside MIL-STD-2525D + Recon Status Atlas
};

struct FireArc3D {
    float x0, y0, lift0;
    float x1, y1, lift1;
    int faction;
    int fxKind; // 0 = Autocannon/Rifle Burst, 1 = Tank Sabot, 2 = Howitzer Shell Salvo, 3 = HIMARS Rocket Volley, 4 = Guided Missile
};

struct SitingPin3D {
    float wx, wy;
    int rank; // 1 = Emerald, 2 = Cyan, 3 = Gold
};

struct UrbanBuilding3D {
    int sourceIdx;
    float wx, wy, wm, dm, hm;
    int intelStatus;
    float yawRad;
    float integrityPct;
    int rubbleCleared;
};

struct InfraBridge3D {
    float wx0, wy0, wx1, wy1;
    float lengthM;
    int clsCode; // 0 = road/trunk, 1 = motorway, 2 = rail
};

struct InfraUtility3D {
    float wx, wy;
    int kindCode; // 1=power, 2=water, 3=fuel, 4=airbase, 5=port, 6=rail_hub, 7=telecom, 8=hospital
    int isProtected;
    int badgeSlotIdx;
};

struct UrbanJungleZone3D {
    float cx, cy;
    int tier; // 1 = High-Rise Canyon, 2 = Dense Urban Jungle, 3 = Industrial Complex
    float canopyHm;
    float integrityPct;
    int postureCode; // 0 = MONITOR, 1 = BYPASS, 2 = ISOLATE, 3 = CLEAR, 4 = LEVEL
    int badgeSlotIdx;
    float polyWx[12];
    float polyWy[12];
};

struct AlliedTeammate3D {
    int deviceKind; // 0 = 2D Desktop C2 Station, 1 = 6DoF VR OpenXR Headset
    float cr, cg, cb;
    Vec3 headL;
    float headYaw, headPitch;
    int lValid;
    Vec3 lHandL;
    float lPinch;
    int rValid;
    Vec3 rHandL;
    float rPinch;
    int crestSlotIdx;
};

struct AlliedMarker3D {
    int kind; // 0 = LaserAim, 1 = TacticalPing, 2 = SupportPillar, 3 = AlliedOrderVector, 4 = AlliedFiresMsdRing
    float cr, cg, cb;
    float wx0, wy0;
    float wx1, wy1;
    int fromPeerIdx;
    int calloutSlotIdx;
};

struct TerrainVert {
    float x, y, z;
    float nx, ny, nz;
    float u, v;
};

struct ColorVert {
    float x, y, z;
    float r, g, b, a;
};

struct LitVert {
    float x, y, z;
    float nx, ny, nz;
    float r, g, b, a;
};

struct BillboardVert {
    float x, y, z;
    float u, v;
};

struct HandMeshVert {
    float px, py, pz;
    float nx, ny, nz;
    float j0, j1, j2, j3;
    float w0, w1, w2, w3;
    float wristFade;
    float pinchTipMask;
};

struct SkinnedHandMeshGpu {
    bool valid = false;
    GLuint vao = 0;
    GLuint vbo = 0;
    GLuint ibo = 0;
    GLsizei indexCount = 0;
    Mat4 invBind[XR_HAND_JOINT_COUNT_EXT];
};

static JavaVM* gJvm = nullptr;
static jobject gActivityGlobal = nullptr;
static jobject gSurfaceTexGlobal = nullptr;
static jmethodID gMidOnOesReady = nullptr;
static jmethodID gMidDispatchTouch = nullptr;
static jmethodID gMidDispatchMultiTouch = nullptr;
static jmethodID gMidDispatchHover = nullptr;
static jmethodID gMidDispatchScroll = nullptr;
static jmethodID gMidOnTerrainTap = nullptr;
static jmethodID gMidUpdateTexImage = nullptr;
static jmethodID gMidGetTransformMatrix = nullptr;

static std::atomic<bool> gRunning{false};
static std::atomic<bool> gResumed{false};
static std::atomic<bool> gUiFrameDirty{false};
static std::atomic<bool> gIs3dTableMode{false};
static std::atomic<bool> gHasBlockingModal{true};
static std::atomic<bool> gHasCenter3dModal{false};
static std::atomic<bool> gPassthroughEnabled{true};
// 0 = Open Co-Op Room (see-through center FOV for team wargames),
// 1 = Desk Passthrough + Forward JOC Situation Wall (Default: hides desk monitor/clutter behind 3D table),
// 2 = Full 360° Virtual JOC War Room (zero passthrough anywhere for studio screencast videos)
static std::atomic<int> gRoomEnvMode{1};
static std::atomic<bool> gOrderArmed{false};
static std::thread gXrThread;

static std::mutex gSceneMutex;
static int gGridW = 64;
static int gGridH = 64;
static float gCellSizeM = 100.0f;
static std::vector<float> gElevationsM;
static std::vector<float> gMobility;
static bool gTerrainMeshDirty = true;
static std::vector<UrbanBuilding3D> gUrbanBuildings;
static bool gBuildingsMeshDirty = false;
static bool gShowBuildings = true; // Controls 3D Dense Urban Jungle Zones (ON by default; zero 3D block buildings!)
static std::vector<UrbanJungleZone3D> gUrbanZones;
static std::vector<InfraBridge3D> gInfraBridges;
static std::vector<InfraUtility3D> gInfraUtilities;
static bool gShowInfra = true;

static std::vector<uint8_t> gPendingMapRgba;
static int gPendingMapW = 0;
static int gPendingMapH = 0;
static bool gMapTextureDirty = false;

static std::vector<uint8_t> gPendingBadgeRgba;
static int gPendingBadgeW = 0;
static int gPendingBadgeH = 0;
static int gBadgeAtlasCols = 8;
static int gBadgeAtlasRows = 8;
static bool gBadgeAtlasDirty = false;

static std::vector<UnitInstance3D> gUnits;
static std::vector<FireArc3D> gFireArcs;
static std::vector<SitingPin3D> gSitingPins;
static std::vector<AlliedTeammate3D> gAlliedTeammates;
static std::vector<AlliedMarker3D> gAlliedMarkers;
static bool gCoLocatedSameRoom = false;
static float gLatestLocalPose[19] = {0};
static std::atomic<int> gDeskAlignStep{0};
static Vec3 gDeskCornerFL = {0.0f, -0.36f, -0.55f};
static bool gHasHighlight = false;
static float gHighlightWx = 0.0f;
static float gHighlightWy = 0.0f;
static float gHighlightRadiusM = 400.0f;

// 3D Holographic Sand-Table Spatial Transform (in LOCAL eye-level reference space)
static Vec3 gTablePos = {0.0f, -0.36f, -1.04f};
static float gTableScale = 1.0f;
static float gTableYawRad = 0.0f;

// Continuous Sliding-Window ("Magic Carpet") Multi-Resolution Crop-Zoom inside fixed brass bezel
static float gViewZoomFactor = 1.0f; // 1.0x (full AO) .. 36.0x (street-level z=16)
static float gViewCenterWx = -1.0f;
static float gViewCenterWy = -1.0f;
static float gTexMinWx = 0.0f, gTexMaxWx = 1.0f, gTexMinWy = 0.0f, gTexMaxWy = 1.0f;
static float gPendingTexMinWx = 0.0f, gPendingTexMaxWx = 1.0f, gPendingTexMinWy = 0.0f, gPendingTexMaxWy = 1.0f;
static bool gSubGridActive = false;
static int gSubGridW = 0, gSubGridH = 0;
static float gSubMinWx = 0.0f, gSubMaxWx = 1.0f, gSubMinWy = 0.0f, gSubMaxWy = 1.0f;
static std::vector<float> gSubElevationsM;

static constexpr float TABLE_BASE_SIZE = 1.38f;

static void getActiveViewBoundsLocked(
    float& minWx, float& maxWx, float& minWy, float& maxWy, float& viewSpanW, float& viewSpanH
) {
    float fullW = std::max(1.0f, (gGridW - 1) * gCellSizeM);
    float fullH = std::max(1.0f, (gGridH - 1) * gCellSizeM);
    float zf = std::max(1.0f, std::min(36.0f, gViewZoomFactor));
    viewSpanW = fullW / zf;
    viewSpanH = fullH / zf;
    float cx = (gViewCenterWx < 0.0f) ? (fullW * 0.5f) : gViewCenterWx;
    float cy = (gViewCenterWy < 0.0f) ? (fullH * 0.5f) : gViewCenterWy;
    cx = std::max(viewSpanW * 0.5f, std::min(fullW - viewSpanW * 0.5f, cx));
    cy = std::max(viewSpanH * 0.5f, std::min(fullH - viewSpanH * 0.5f, cy));
    gViewCenterWx = cx;
    gViewCenterWy = cy;
    minWx = cx - viewSpanW * 0.5f;
    maxWx = cx + viewSpanW * 0.5f;
    minWy = cy - viewSpanH * 0.5f;
    maxWy = cy + viewSpanH * 0.5f;
}

static bool isInsideActiveViewLocked(float wx, float wy, float marginFrac = 0.02f) {
    float minWx, maxWx, minWy, maxWy, vW, vH;
    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
    float mx = vW * marginFrac;
    float my = vH * marginFrac;
    return wx >= (minWx - mx) && wx <= (maxWx + mx) && wy >= (minWy - my) && wy <= (maxWy + my);
}

static float getTerrainScaleLocked() {
    float minWx, maxWx, minWy, maxWy, vW, vH;
    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
    return TABLE_BASE_SIZE / std::max(1.0f, std::max(vW, vH));
}

static float getVerticalExagLocked() {
    float minWx, maxWx, minWy, maxWy, vW, vH;
    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
    float effCell = vW / 127.0f;
    return effCell < 220.0f ? 2.6f : (effCell < 2500.0f ? 11.0f : 20.0f);
}

static float sampleRawElevationLocked(float wx, float wy) {
    if (gSubGridActive && gSubGridW >= 2 && gSubGridH >= 2 && (int)gSubElevationsM.size() >= gSubGridW * gSubGridH) {
        if (wx >= gSubMinWx && wx <= gSubMaxWx && wy >= gSubMinWy && wy <= gSubMaxWy) {
            float u = (wx - gSubMinWx) / std::max(1.0f, gSubMaxWx - gSubMinWx);
            float v = (wy - gSubMinWy) / std::max(1.0f, gSubMaxWy - gSubMinWy);
            float fx = std::max(0.0f, std::min(gSubGridW - 1.001f, u * (gSubGridW - 1)));
            float fy = std::max(0.0f, std::min(gSubGridH - 1.001f, v * (gSubGridH - 1)));
            int x0 = (int)std::floor(fx), y0 = (int)std::floor(fy);
            float tx = fx - x0, ty = fy - y0;
            int idx00 = y0 * gSubGridW + x0;
            float h00 = gSubElevationsM[idx00];
            float h10 = gSubElevationsM[idx00 + 1];
            float h01 = gSubElevationsM[idx00 + gSubGridW];
            float h11 = gSubElevationsM[idx00 + gSubGridW + 1];
            return (1.0f - ty) * ((1.0f - tx) * h00 + tx * h10) + ty * ((1.0f - tx) * h01 + tx * h11);
        }
    }
    if (gElevationsM.empty() || gGridW < 2 || gGridH < 2) return 0.0f;
    float fx = std::max(0.0f, std::min(gGridW - 1.001f, wx / std::max(1.0f, gCellSizeM)));
    float fy = std::max(0.0f, std::min(gGridH - 1.001f, wy / std::max(1.0f, gCellSizeM)));
    int x0 = (int)std::floor(fx), y0 = (int)std::floor(fy);
    float tx = fx - x0, ty = fy - y0;
    int idx00 = y0 * gGridW + x0;
    float h00 = gElevationsM[idx00];
    float h10 = gElevationsM[idx00 + 1];
    float h01 = gElevationsM[idx00 + gGridW];
    float h11 = gElevationsM[idx00 + gGridW + 1];
    return (1.0f - ty) * ((1.0f - tx) * h00 + tx * h10) + ty * ((1.0f - tx) * h01 + tx * h11);
}

static float sampleElevationLocked(float wx, float wy) {
    return std::max(0.0f, sampleRawElevationLocked(wx, wy));
}

static Vec3 worldToTableLocalLocked(float wx, float wy, float tableLiftM = 0.0f) {
    float minWx, maxWx, minWy, maxWy, vW, vH;
    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
    float cx = 0.5f * (minWx + maxWx);
    float cy = 0.5f * (minWy + maxWy);
    float sc = getTerrainScaleLocked();
    float vex = getVerticalExagLocked();
    float elevM = sampleElevationLocked(wx, wy);
    float y = std::min(0.24f, elevM * sc * vex) + std::max(0.0f, std::min(0.38f, tableLiftM));
    return {(wx - cx) * sc, y, -(wy - cy) * sc};
}

// --- GL Shader Compilation ---
static GLuint compileShader(GLenum type, const char* src) {
    GLuint s = glCreateShader(type);
    glShaderSource(s, 1, &src, nullptr);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char buf[512];
        glGetShaderInfoLog(s, sizeof(buf), nullptr, buf);
        LOGE("Shader compile error: %s", buf);
    }
    return s;
}

static GLuint linkProgram(const char* vsSrc, const char* fsSrc) {
    GLuint vs = compileShader(GL_VERTEX_SHADER, vsSrc);
    GLuint fs = compileShader(GL_FRAGMENT_SHADER, fsSrc);
    GLuint p = glCreateProgram();
    glAttachShader(p, vs);
    glAttachShader(p, fs);
    glLinkProgram(p);
    glDeleteShader(vs);
    glDeleteShader(fs);
    return p;
}

// --- Swapchain Wrapper ---
struct GlSwapchain {
    XrSwapchain handle = XR_NULL_HANDLE;
    int width = 0;
    int height = 0;
    std::vector<XrSwapchainImageOpenGLESKHR> images;
    std::vector<GLuint> fbos;
    GLuint depthRb = 0;
};

static GlSwapchain createGlSwapchain(XrSession session, GLenum format, int w, int h, bool withDepth) {
    GlSwapchain sc{};
    sc.width = w;
    sc.height = h;
    XrSwapchainCreateInfo sci{XR_TYPE_SWAPCHAIN_CREATE_INFO};
    sci.usageFlags = XR_SWAPCHAIN_USAGE_COLOR_ATTACHMENT_BIT | XR_SWAPCHAIN_USAGE_SAMPLED_BIT;
    sci.format = format;
    sci.sampleCount = 1;
    sci.width = w;
    sci.height = h;
    sci.faceCount = 1;
    sci.arraySize = 1;
    sci.mipCount = 1;
    if (XR_FAILED(xrCreateSwapchain(session, &sci, &sc.handle))) {
        LOGE("xrCreateSwapchain(%dx%d) failed", w, h);
        return sc;
    }
    uint32_t cnt = 0;
    xrEnumerateSwapchainImages(sc.handle, 0, &cnt, nullptr);
    sc.images.resize(cnt, {XR_TYPE_SWAPCHAIN_IMAGE_OPENGL_ES_KHR});
    xrEnumerateSwapchainImages(sc.handle, cnt, &cnt, reinterpret_cast<XrSwapchainImageBaseHeader*>(sc.images.data()));

    if (withDepth) {
        glGenRenderbuffers(1, &sc.depthRb);
        glBindRenderbuffer(GL_RENDERBUFFER, sc.depthRb);
        glRenderbufferStorage(GL_RENDERBUFFER, GL_DEPTH24_STENCIL8, w, h);
    }
    sc.fbos.resize(cnt, 0);
    glGenFramebuffers(cnt, sc.fbos.data());
    for (uint32_t i = 0; i < cnt; ++i) {
        glBindFramebuffer(GL_FRAMEBUFFER, sc.fbos[i]);
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, sc.images[i].image, 0);
        if (withDepth) {
            glFramebufferRenderbuffer(GL_FRAMEBUFFER, GL_DEPTH_ATTACHMENT, GL_RENDERBUFFER, sc.depthRb);
        }
    }
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    return sc;
}

// Spatial Quad Panel Definition (for 3D Table Mode surrounding monitors)
struct SpatialPanelSpec {
    Vec3 pos;
    Quat rot;
    float worldW;
    float worldH;
    // Normalized [0..1] slice inside 2560x960 UI (top-left origin: u0..u1, vTop0..vTop1)
    float u0, vTop0, u1, vTop1;
    GlSwapchain swapchain;
};

static bool raycastQuadPanel(
    Vec3 rayOrig, Vec3 rayDir,
    Vec3 quadPos, Quat quadRot, float worldW, float worldH,
    float& outT, float& outU, float& outVTop
) {
    Vec3 normal = quat_rotate(quadRot, v3(0, 0, 1)); // +Z faces viewer
    float denom = v3_dot(rayDir, normal);
    if (denom >= -1e-5f) return false; // Must hit front face
    float t = v3_dot(v3_sub(quadPos, rayOrig), normal) / denom;
    if (t < 0.05f) return false;
    Vec3 hit = v3_add(rayOrig, v3_scale(rayDir, t));
    Vec3 local = quat_rotate(quat_conj(quadRot), v3_sub(hit, quadPos));
    if (std::fabs(local.x) > worldW * 0.5f || std::fabs(local.y) > worldH * 0.5f) return false;
    outT = t;
    outU = (local.x + worldW * 0.5f) / worldW;
    outVTop = (worldH * 0.5f - local.y) / worldH;
    return true;
}

static bool raycastCurvedCylinder(
    Vec3 rayOrig, Vec3 rayDir,
    Vec3 cylCenter, float radius, float centralAngle, float aspectRatio,
    float& outT, float& outU, float& outVTop
) {
    float height = (radius * centralAngle) / aspectRatio;
    float ox = rayOrig.x - cylCenter.x;
    float oy = rayOrig.y - cylCenter.y;
    float oz = rayOrig.z - cylCenter.z;
    float a = rayDir.x * rayDir.x + rayDir.z * rayDir.z;
    if (a < 1e-6f) return false;
    float b = 2.0f * (ox * rayDir.x + oz * rayDir.z);
    float c = ox * ox + oz * oz - radius * radius;
    float disc = b * b - 4.0f * a * c;
    if (disc < 0.0f) return false;
    float sq = std::sqrt(disc);
    float tCandidates[2] = {(-b + sq) / (2.0f * a), (-b - sq) / (2.0f * a)};
    for (float t : tCandidates) {
        if (t < 0.08f) continue;
        float hx = ox + t * rayDir.x;
        float hy = oy + t * rayDir.y;
        float hz = oz + t * rayDir.z;
        if (hz >= 0.0f) continue; // Front -Z arc
        float theta = std::atan2(hx, -hz);
        if (std::fabs(theta) <= centralAngle * 0.5f && std::fabs(hy) <= height * 0.5f) {
            outT = t;
            outU = (theta + centralAngle * 0.5f) / centralAngle;
            outVTop = (height * 0.5f - hy) / height;
            return true;
        }
    }
    return false;
}

// Raycast 3D Sand-Table Terrain Plane/Heightfield in LOCAL space
static bool raycastSandTableTerrain(Vec3 rayOrig, Vec3 rayDir, float& outT, float& outWx, float& outWy, Vec3& outHitWorld) {
    Quat tableRot = quat_from_euler_yx(gTableYawRad, 0.0f);
    Quat invRot = quat_conj(tableRot);
    Vec3 localO = v3_scale(quat_rotate(invRot, v3_sub(rayOrig, gTablePos)), 1.0f / std::max(0.1f, gTableScale));
    Vec3 localD = quat_rotate(invRot, rayDir);

    std::lock_guard<std::mutex> lk(gSceneMutex);
    float minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH;
    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH);
    float cx = 0.5f * (minWx + maxWx);
    float cy = 0.5f * (minWy + maxWy);
    float sc = getTerrainScaleLocked();
    float halfW = viewSpanW * sc * 0.5f;
    float halfD = viewSpanH * sc * 0.5f;

    if (std::fabs(localD.y) < 1e-5f) return false;
    // Step along ray inside bounding box [y in -0.02..0.26] for heightfield intersection
    float tTop = (0.26f - localO.y) / localD.y;
    float tBot = (-0.02f - localO.y) / localD.y;
    float tMin = std::max(0.05f, std::min(tTop, tBot));
    float tMax = std::max(tTop, tBot);
    if (tMax < 0.05f) return false;

    const int STEPS = 36;
    float prevT = tMin;
    for (int i = 1; i <= STEPS; ++i) {
        float t = tMin + (tMax - tMin) * (float(i) / float(STEPS));
        Vec3 p = v3_add(localO, v3_scale(localD, t));
        if (std::fabs(p.x) <= halfW && std::fabs(p.z) <= halfD) {
            float wx = p.x / sc + cx;
            float wy = -p.z / sc + cy;
            float surfY = worldToTableLocalLocked(wx, wy, 0.0f).y;
            if (p.y <= surfY + 0.004f) {
                float midT = 0.5f * (prevT + t);
                Vec3 mp = v3_add(localO, v3_scale(localD, midT));
                outWx = std::max(minWx, std::min(maxWx, mp.x / sc + cx));
                outWy = std::max(minWy, std::min(maxWy, -mp.z / sc + cy));
                Vec3 exactLocal = worldToTableLocalLocked(outWx, outWy, 0.0f);
                outHitWorld = v3_add(gTablePos, quat_rotate(tableRot, v3_scale(exactLocal, gTableScale)));
                outT = v3_len(v3_sub(outHitWorld, rayOrig));
                return true;
            }
        }
        prevT = t;
    }
    return false;
}

// --- Main Native OpenXR Render Thread ---
static void runOpenXrLoop() {
    JNIEnv* env = nullptr;
    if (gJvm->AttachCurrentThread(&env, nullptr) != JNI_OK) {
        LOGE("AttachCurrentThread failed");
        return;
    }

    // 1. Initialize EGL 1.5 / OpenGL ES 3.2 Surfaceless/Pbuffer Context
    EGLDisplay eglDisplay = eglGetDisplay(EGL_DEFAULT_DISPLAY);
    eglInitialize(eglDisplay, nullptr, nullptr);
    const EGLint cfgAttribs[] = {
        EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
        EGL_DEPTH_SIZE, 24,
        EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
        EGL_NONE
    };
    EGLConfig eglConfig = nullptr;
    EGLint numConfigs = 0;
    eglChooseConfig(eglDisplay, cfgAttribs, &eglConfig, 1, &numConfigs);
    const EGLint ctxAttribs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
    EGLContext eglContext = eglCreateContext(eglDisplay, eglConfig, EGL_NO_CONTEXT, ctxAttribs);
    const EGLint pbAttribs[] = {EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE};
    EGLSurface eglPbuffer = eglCreatePbufferSurface(eglDisplay, eglConfig, pbAttribs);
    eglMakeCurrent(eglDisplay, eglPbuffer, eglPbuffer, eglContext);

    // 2. Enumerate & Enable OpenXR Extensions
    uint32_t extCount = 0;
    xrEnumerateInstanceExtensionProperties(nullptr, 0, &extCount, nullptr);
    std::vector<XrExtensionProperties> exts(extCount, {XR_TYPE_EXTENSION_PROPERTIES});
    xrEnumerateInstanceExtensionProperties(nullptr, extCount, &extCount, exts.data());

    auto hasExt = [&](const char* name) {
        for (const auto& e : exts) {
            if (std::strcmp(e.extensionName, name) == 0) return true;
        }
        return false;
    };

    bool supportCylinder = hasExt(XR_KHR_COMPOSITION_LAYER_CYLINDER_EXTENSION_NAME);
    bool supportPassthrough = hasExt(XR_FB_PASSTHROUGH_EXTENSION_NAME);
    bool supportHandTracking = hasExt(XR_EXT_HAND_TRACKING_EXTENSION_NAME);
    bool supportFbHandAim = hasExt(XR_FB_HAND_TRACKING_AIM_EXTENSION_NAME);
    bool supportFbHandMesh = hasExt(XR_FB_HAND_TRACKING_MESH_EXTENSION_NAME);
    bool supportHandInteraction = hasExt(XR_EXT_HAND_INTERACTION_EXTENSION_NAME);

    std::vector<const char*> enabledExts = {
        XR_KHR_ANDROID_CREATE_INSTANCE_EXTENSION_NAME,
        XR_KHR_OPENGL_ES_ENABLE_EXTENSION_NAME,
    };
    if (supportCylinder) enabledExts.push_back(XR_KHR_COMPOSITION_LAYER_CYLINDER_EXTENSION_NAME);
    if (supportPassthrough) enabledExts.push_back(XR_FB_PASSTHROUGH_EXTENSION_NAME);
    if (supportHandTracking) enabledExts.push_back(XR_EXT_HAND_TRACKING_EXTENSION_NAME);
    if (supportFbHandAim) enabledExts.push_back(XR_FB_HAND_TRACKING_AIM_EXTENSION_NAME);
    if (supportFbHandMesh) enabledExts.push_back(XR_FB_HAND_TRACKING_MESH_EXTENSION_NAME);
    if (supportHandInteraction) enabledExts.push_back(XR_EXT_HAND_INTERACTION_EXTENSION_NAME);

    XrInstanceCreateInfoAndroidKHR androidICI{XR_TYPE_INSTANCE_CREATE_INFO_ANDROID_KHR};
    androidICI.applicationVM = gJvm;
    androidICI.applicationActivity = gActivityGlobal;

    XrInstanceCreateInfo ici{XR_TYPE_INSTANCE_CREATE_INFO};
    ici.next = &androidICI;
    std::strncpy(ici.applicationInfo.applicationName, "Ordinal x Cardinal", XR_MAX_APPLICATION_NAME_SIZE - 1);
    ici.applicationInfo.applicationVersion = 1;
    std::strncpy(ici.applicationInfo.engineName, "CardinalOpenXR", XR_MAX_ENGINE_NAME_SIZE - 1);
    ici.applicationInfo.engineVersion = 1;
    ici.applicationInfo.apiVersion = XR_MAKE_VERSION(1, 0, 34);
    ici.enabledExtensionCount = (uint32_t)enabledExts.size();
    ici.enabledExtensionNames = enabledExts.data();

    XrInstance instance = XR_NULL_HANDLE;
    XrResult res = xrCreateInstance(&ici, &instance);
    if (XR_FAILED(res)) {
        LOGE("xrCreateInstance failed: %d", (int)res);
        gJvm->DetachCurrentThread();
        return;
    }

    XrSystemGetInfo sgi{XR_TYPE_SYSTEM_GET_INFO};
    sgi.formFactor = XR_FORM_FACTOR_HEAD_MOUNTED_DISPLAY;
    XrSystemId systemId = XR_NULL_SYSTEM_ID;
    if (XR_FAILED(xrGetSystem(instance, &sgi, &systemId))) {
        LOGE("xrGetSystem failed");
        xrDestroyInstance(instance);
        gJvm->DetachCurrentThread();
        return;
    }

    PFN_xrGetOpenGLESGraphicsRequirementsKHR pfnGetGlesReqs = nullptr;
    xrGetInstanceProcAddr(instance, "xrGetOpenGLESGraphicsRequirementsKHR", (PFN_xrVoidFunction*)&pfnGetGlesReqs);
    XrGraphicsRequirementsOpenGLESKHR glesReqs{XR_TYPE_GRAPHICS_REQUIREMENTS_OPENGL_ES_KHR};
    if (pfnGetGlesReqs) pfnGetGlesReqs(instance, systemId, &glesReqs);

    XrGraphicsBindingOpenGLESAndroidKHR gfxBinding{XR_TYPE_GRAPHICS_BINDING_OPENGL_ES_ANDROID_KHR};
    gfxBinding.display = eglDisplay;
    gfxBinding.config = eglConfig;
    gfxBinding.context = eglContext;

    XrSessionCreateInfo sessionCI{XR_TYPE_SESSION_CREATE_INFO};
    sessionCI.next = &gfxBinding;
    sessionCI.systemId = systemId;
    XrSession session = XR_NULL_HANDLE;
    if (XR_FAILED(xrCreateSession(instance, &sessionCI, &session))) {
        LOGE("xrCreateSession failed");
        xrDestroyInstance(instance);
        gJvm->DetachCurrentThread();
        return;
    }

    // 3. Reference Spaces (LOCAL desk-centered origin & VIEW)
    XrReferenceSpaceCreateInfo rsci{XR_TYPE_REFERENCE_SPACE_CREATE_INFO};
    rsci.referenceSpaceType = XR_REFERENCE_SPACE_TYPE_LOCAL;
    rsci.poseInReferenceSpace.orientation = {0, 0, 0, 1};
    rsci.poseInReferenceSpace.position = {0, 0, 0};
    XrSpace localSpace = XR_NULL_HANDLE;
    xrCreateReferenceSpace(session, &rsci, &localSpace);

    // 4. Initialize Meta Quest Color Room Passthrough (XR_FB_passthrough)
    XrPassthroughFB passthrough = XR_NULL_HANDLE;
    XrPassthroughLayerFB passthroughLayer = XR_NULL_HANDLE;
    if (supportPassthrough) {
        PFN_xrCreatePassthroughFB pfnCreatePt = nullptr;
        PFN_xrCreatePassthroughLayerFB pfnCreatePtLayer = nullptr;
        PFN_xrPassthroughStartFB pfnStartPt = nullptr;
        PFN_xrPassthroughLayerResumeFB pfnResumePtLayer = nullptr;
        xrGetInstanceProcAddr(instance, "xrCreatePassthroughFB", (PFN_xrVoidFunction*)&pfnCreatePt);
        xrGetInstanceProcAddr(instance, "xrCreatePassthroughLayerFB", (PFN_xrVoidFunction*)&pfnCreatePtLayer);
        xrGetInstanceProcAddr(instance, "xrPassthroughStartFB", (PFN_xrVoidFunction*)&pfnStartPt);
        xrGetInstanceProcAddr(instance, "xrPassthroughLayerResumeFB", (PFN_xrVoidFunction*)&pfnResumePtLayer);

        if (pfnCreatePt && pfnCreatePtLayer) {
            XrPassthroughCreateInfoFB ptCI{XR_TYPE_PASSTHROUGH_CREATE_INFO_FB};
            ptCI.flags = XR_PASSTHROUGH_IS_RUNNING_AT_CREATION_BIT_FB;
            if (XR_SUCCEEDED(pfnCreatePt(session, &ptCI, &passthrough))) {
                XrPassthroughLayerCreateInfoFB plCI{XR_TYPE_PASSTHROUGH_LAYER_CREATE_INFO_FB};
                plCI.passthrough = passthrough;
                plCI.flags = XR_PASSTHROUGH_IS_RUNNING_AT_CREATION_BIT_FB;
                plCI.purpose = XR_PASSTHROUGH_LAYER_PURPOSE_RECONSTRUCTION_FB;
                if (XR_SUCCEEDED(pfnCreatePtLayer(session, &plCI, &passthroughLayer))) {
                    if (pfnStartPt) pfnStartPt(passthrough);
                    if (pfnResumePtLayer) pfnResumePtLayer(passthroughLayer);
                    LOGI("Initialized Meta Quest 3 Color Room Passthrough (XR_FB_passthrough)");
                }
            }
        }
    }

    // 5. Controller Input Actions (/user/hand/left & /user/hand/right)
    XrActionSet actionSet = XR_NULL_HANDLE;
    XrActionSetCreateInfo asci{XR_TYPE_ACTION_SET_CREATE_INFO};
    std::strcpy(asci.actionSetName, "ordinal_command");
    std::strcpy(asci.localizedActionSetName, "Ordinal Command Controls");
    xrCreateActionSet(instance, &asci, &actionSet);

    XrPath handPaths[2];
    xrStringToPath(instance, "/user/hand/left", &handPaths[0]);
    xrStringToPath(instance, "/user/hand/right", &handPaths[1]);

    auto makeAction = [&](XrActionType type, const char* name, const char* loc) {
        XrAction act = XR_NULL_HANDLE;
        XrActionCreateInfo aci{XR_TYPE_ACTION_CREATE_INFO};
        aci.actionType = type;
        std::strcpy(aci.actionName, name);
        std::strcpy(aci.localizedActionName, loc);
        aci.countSubactionPaths = 2;
        aci.subactionPaths = handPaths;
        xrCreateAction(actionSet, &aci, &act);
        return act;
    };

    XrAction actAimPose = makeAction(XR_ACTION_TYPE_POSE_INPUT, "aim_pose", "Aim Pose");
    XrAction actTrigger = makeAction(XR_ACTION_TYPE_FLOAT_INPUT, "trigger_val", "Trigger");
    XrAction actSqueeze = makeAction(XR_ACTION_TYPE_FLOAT_INPUT, "squeeze_val", "Squeeze");
    XrAction actThumbstick = makeAction(XR_ACTION_TYPE_VECTOR2F_INPUT, "thumbstick_xy", "Thumbstick");

    auto bindPath = [&](XrAction act, const char* pathStr) {
        XrPath p = XR_NULL_PATH;
        xrStringToPath(instance, pathStr, &p);
        return XrActionSuggestedBinding{act, p};
    };
    std::vector<XrActionSuggestedBinding> bindings = {
        bindPath(actAimPose, "/user/hand/left/input/aim/pose"),
        bindPath(actAimPose, "/user/hand/right/input/aim/pose"),
        bindPath(actTrigger, "/user/hand/left/input/trigger/value"),
        bindPath(actTrigger, "/user/hand/right/input/trigger/value"),
        bindPath(actSqueeze, "/user/hand/left/input/squeeze/value"),
        bindPath(actSqueeze, "/user/hand/right/input/squeeze/value"),
        bindPath(actThumbstick, "/user/hand/left/input/thumbstick"),
        bindPath(actThumbstick, "/user/hand/right/input/thumbstick"),
    };
    XrPath touchProfile = XR_NULL_PATH;
    xrStringToPath(instance, "/interaction_profiles/oculus/touch_controller", &touchProfile);
    XrInteractionProfileSuggestedBinding ipsb{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
    ipsb.interactionProfile = touchProfile;
    ipsb.suggestedBindings = bindings.data();
    ipsb.countSuggestedBindings = (uint32_t)bindings.size();
    xrSuggestInteractionProfileBindings(instance, &ipsb);

    if (supportHandInteraction) {
        std::vector<XrActionSuggestedBinding> handBindings = {
            bindPath(actAimPose, "/user/hand/left/input/aim/pose"),
            bindPath(actAimPose, "/user/hand/right/input/aim/pose"),
            bindPath(actTrigger, "/user/hand/left/input/aim_activate_ext/value"),
            bindPath(actTrigger, "/user/hand/right/input/aim_activate_ext/value"),
            bindPath(actSqueeze, "/user/hand/left/input/grasp_ext/value"),
            bindPath(actSqueeze, "/user/hand/right/input/grasp_ext/value"),
        };
        XrPath handProfile = XR_NULL_PATH;
        xrStringToPath(instance, "/interaction_profiles/ext/hand_interaction_ext", &handProfile);
        XrInteractionProfileSuggestedBinding handIpsb{XR_TYPE_INTERACTION_PROFILE_SUGGESTED_BINDING};
        handIpsb.interactionProfile = handProfile;
        handIpsb.suggestedBindings = handBindings.data();
        handIpsb.countSuggestedBindings = (uint32_t)handBindings.size();
        xrSuggestInteractionProfileBindings(instance, &handIpsb);
    }

    // Initialize Meta Quest 3 Articulated 26-Joint Bare-Hand Trackers, White-Glove 3D Skinned Mesh & Pinch Aim
    PFN_xrCreateHandTrackerEXT pfnCreateHandTracker = nullptr;
    PFN_xrDestroyHandTrackerEXT pfnDestroyHandTracker = nullptr;
    PFN_xrLocateHandJointsEXT pfnLocateHandJoints = nullptr;
    PFN_xrGetHandMeshFB pfnGetHandMeshFB = nullptr;
    XrHandTrackerEXT handTrackers[2] = {XR_NULL_HANDLE, XR_NULL_HANDLE};
    SkinnedHandMeshGpu handMeshes[2];
    if (supportHandTracking) {
        xrGetInstanceProcAddr(instance, "xrCreateHandTrackerEXT", (PFN_xrVoidFunction*)&pfnCreateHandTracker);
        xrGetInstanceProcAddr(instance, "xrDestroyHandTrackerEXT", (PFN_xrVoidFunction*)&pfnDestroyHandTracker);
        xrGetInstanceProcAddr(instance, "xrLocateHandJointsEXT", (PFN_xrVoidFunction*)&pfnLocateHandJoints);
        if (supportFbHandMesh) {
            xrGetInstanceProcAddr(instance, "xrGetHandMeshFB", (PFN_xrVoidFunction*)&pfnGetHandMeshFB);
        }
        if (pfnCreateHandTracker && pfnLocateHandJoints) {
            for (int h = 0; h < 2; ++h) {
                XrHandTrackerCreateInfoEXT htCI{XR_TYPE_HAND_TRACKER_CREATE_INFO_EXT};
                htCI.hand = (h == 0) ? XR_HAND_LEFT_EXT : XR_HAND_RIGHT_EXT;
                htCI.handJointSet = XR_HAND_JOINT_SET_DEFAULT_EXT;
                if (XR_FAILED(pfnCreateHandTracker(session, &htCI, &handTrackers[h]))) {
                    handTrackers[h] = XR_NULL_HANDLE;
                }
            }
            if (handTrackers[0] != XR_NULL_HANDLE || handTrackers[1] != XR_NULL_HANDLE) {
                LOGI("Initialized Meta Quest 3 Bare-Hand Tracking & Pinch Gestures (fbAim=%d, fbMesh=%d, extHandInt=%d)",
                     supportFbHandAim ? 1 : 0, supportFbHandMesh ? 1 : 0, supportHandInteraction ? 1 : 0);
            }
        }
    }

    XrSessionActionSetsAttachInfo attachAI{XR_TYPE_SESSION_ACTION_SETS_ATTACH_INFO};
    attachAI.countActionSets = 1;
    attachAI.actionSets = &actionSet;
    xrAttachSessionActionSets(session, &attachAI);

    XrSpace handAimSpaces[2] = {XR_NULL_HANDLE, XR_NULL_HANDLE};
    for (int h = 0; h < 2; ++h) {
        XrActionSpaceCreateInfo spCI{XR_TYPE_ACTION_SPACE_CREATE_INFO};
        spCI.action = actAimPose;
        spCI.subactionPath = handPaths[h];
        spCI.poseInActionSpace.orientation = {0, 0, 0, 1};
        xrCreateActionSpace(session, &spCI, &handAimSpaces[h]);
    }

    // 6. Query Stereo Eye Views & Create Swapchains
    uint32_t viewCount = 0;
    xrEnumerateViewConfigurationViews(instance, systemId, XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO, 0, &viewCount, nullptr);
    std::vector<XrViewConfigurationView> viewConfigs(viewCount, {XR_TYPE_VIEW_CONFIGURATION_VIEW});
    xrEnumerateViewConfigurationViews(instance, systemId, XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO, viewCount, &viewCount, viewConfigs.data());

    uint32_t fmtCount = 0;
    xrEnumerateSwapchainFormats(session, 0, &fmtCount, nullptr);
    std::vector<int64_t> formats(fmtCount);
    xrEnumerateSwapchainFormats(session, fmtCount, &fmtCount, formats.data());
    GLenum chosenColorFmt = GL_SRGB8_ALPHA8;
    bool foundSrgb = false;
    for (int64_t f : formats) {
        if (f == GL_SRGB8_ALPHA8) { foundSrgb = true; break; }
    }
    if (!foundSrgb && !formats.empty()) chosenColorFmt = (GLenum)formats[0];

    std::vector<GlSwapchain> eyeSwapchains(viewCount);
    for (uint32_t i = 0; i < viewCount; ++i) {
        eyeSwapchains[i] = createGlSwapchain(
            session, chosenColorFmt,
            viewConfigs[i].recommendedImageRectWidth,
            viewConfigs[i].recommendedImageRectHeight,
            true
        );
    }

    // Full 2560x960 Curved Console Swapchain + 5 Dedicated 3D Table Mode Spatial Panel Swapchains
    GlSwapchain fullUiSwapchain = createGlSwapchain(session, chosenColorFmt, UI_W, UI_H, false);

    // 5 Surrounding Spatial Panels in 3D Table Mode + 1 Dedicated Floating 3D AAR / Higher-HQ Briefing Hologram Screen:
    // [0] Overhead Canopy Deck 1 — Enlarged Top Command Header (2560 x 72, tilted 14° downward toward viewer)
    // [1] Left Squads & Tactics Monitor (-44°, 580 x 888)
    // [2] Overhead Canopy Deck 3 — Horizontal Issue Orders Bar at Top of Map (1388 x 58, directly above 3D Sand Table)
    // [3] Right Executive Decision Feed & Live C2 Monitor (+44°, 584 x 888)
    // [4] Overhead Canopy Deck 2 — Enlarged H-Hour, Tempo, Map & 2D/3D View Bar (1388 x 68, between Header & Orders Bar)
    SpatialPanelSpec panels3d[5] = {
        { {0.0f, 0.568f, -1.040f}, quat_from_euler_yx(0.0f, 0.24f),  2.10f, 0.076f, 0.0f,            0.0f,          1.0f,            72.0f/960.0f,  {} },
        { {-1.07f, 0.03f, -0.84f}, quat_from_euler_yx(0.76f, 0.0f),  0.64f, 0.88f,  0.0f,            72.0f/960.0f,  580.0f/2560.0f,  1.0f,          {} },
        { {0.0f, 0.404f, -1.075f}, quat_from_euler_yx(0.0f, 0.24f),  1.48f, 0.068f, 584.0f/2560.0f,  72.0f/960.0f,  1972.0f/2560.0f, 130.0f/960.0f, {} },
        { {1.07f, 0.03f, -0.84f},  quat_from_euler_yx(-0.76f, 0.0f), 0.65f, 0.88f,  1976.0f/2560.0f, 72.0f/960.0f,  1.0f,            1.0f,          {} },
        { {0.0f, 0.486f, -1.058f}, quat_from_euler_yx(0.0f, 0.24f),  1.48f, 0.074f, 584.0f/2560.0f,  892.0f/960.0f, 1972.0f/2560.0f, 1.0f,          {} },
    };
    panels3d[0].swapchain = createGlSwapchain(session, chosenColorFmt, 2560, 72, false);
    panels3d[1].swapchain = createGlSwapchain(session, chosenColorFmt, 580, 888, false);
    panels3d[2].swapchain = createGlSwapchain(session, chosenColorFmt, 1388, 58, false);
    panels3d[3].swapchain = createGlSwapchain(session, chosenColorFmt, 584, 888, false);
    panels3d[4].swapchain = createGlSwapchain(session, chosenColorFmt, 1388, 68, false);

    // Dedicated Floating 3D AAR & Higher-HQ Briefing Screen (1388 x 762 center slot — ZERO 2D Map bleed in 3D View!)
    SpatialPanelSpec centerModalPanel3d = {
        {0.0f, 0.015f, -0.94f}, quat_from_euler_yx(0.0f, 0.06f), 1.24f, 0.68f,
        584.0f/2560.0f, 130.0f/960.0f, 1972.0f/2560.0f, 892.0f/960.0f, {}
    };
    centerModalPanel3d.swapchain = createGlSwapchain(session, chosenColorFmt, 1388, 762, false);

    // Forward Joint Operations Center (JOC) Theater Situation Wall (`z = -1.82m`, seamlessly bridging Left Monitor,
    // Right Monitor, Overhead Canopy & back edge of 3D Sand Table to occlude physical desk monitors in screencasts!)
    SpatialPanelSpec backdropWall3d = {
        {0.0f, 0.12f, -1.82f}, {0.0f, 0.0f, 0.0f, 1.0f}, 2.96f, 1.16f,
        0.0f, 0.0f, 1.0f, 1.0f, {}
    };
    backdropWall3d.swapchain = createGlSwapchain(session, chosenColorFmt, 1280, 504, false);

    // 7. Create External OES Texture for Hardware-Accelerated Android VirtualDisplay WebView
    GLuint oesTex = 0;
    glGenTextures(1, &oesTex);
    glBindTexture(GL_TEXTURE_EXTERNAL_OES, oesTex);
    glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_EXTERNAL_OES, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);

    if (gActivityGlobal && gMidOnOesReady) {
        env->CallVoidMethod(gActivityGlobal, gMidOnOesReady, (jint)oesTex);
    }

    // 8. Compile GLES 3.2 Shaders (OES UI Blitter, 3D Draped Topographic Terrain, and 3D Units/Beams/Plinth)
    const char* oesVs = R"(#version 300 es
        precision highp float;
        uniform vec4 uUvRect; // (u0, vTop0, u1, vTop1)
        uniform mat4 uStMat;
        out vec2 vTex;
        void main() {
            vec2 pos = vec2((gl_VertexID == 1 || gl_VertexID == 3) ? 1.0 : -1.0,
                            (gl_VertexID >= 2) ? 1.0 : -1.0);
            gl_Position = vec4(pos, 0.0, 1.0);
            // OpenGL FBO bottom has pos.y=-1 (vTop = uUvRect.w), top has pos.y=+1 (vTop = uUvRect.y)
            float u = mix(uUvRect.x, uUvRect.z, pos.x * 0.5 + 0.5);
            float vGl = mix(1.0 - uUvRect.w, 1.0 - uUvRect.y, pos.y * 0.5 + 0.5);
            vTex = (uStMat * vec4(u, vGl, 0.0, 1.0)).xy;
        }
    )";
    const char* oesFs = R"(#version 300 es
        #extension GL_OES_EGL_image_external_essl3 : require
        precision mediump float;
        uniform samplerExternalOES uOesTex;
        uniform int uDecodeSrgb;
        in vec2 vTex;
        out vec4 fragColor;
        vec3 srgbToLinear(vec3 c) {
            return pow(max(c, vec3(0.0)), vec3(2.2));
        }
        void main() {
            vec4 c = texture(uOesTex, vTex);
            if (uDecodeSrgb == 1) {
                c.rgb = srgbToLinear(c.rgb);
            }
            fragColor = c;
        }
    )";
    GLuint progOes = linkProgram(oesVs, oesFs);
    GLint locUvRect = glGetUniformLocation(progOes, "uUvRect");
    GLint locStMat = glGetUniformLocation(progOes, "uStMat");
    GLint locDecodeSrgb = glGetUniformLocation(progOes, "uDecodeSrgb");

    const char* terrainVs = R"(#version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec3 aNorm;
        layout(location = 2) in vec2 aUv;
        uniform mat4 uMvp;
        uniform mat4 uModel;
        out vec3 vNorm;
        out vec2 vUv;
        void main() {
            gl_Position = uMvp * vec4(aPos, 1.0);
            vNorm = normalize(mat3(uModel) * aNorm);
            vUv = aUv;
        }
    )";
    const char* terrainFs = R"(#version 300 es
        precision mediump float;
        uniform sampler2D uMapTex;
        uniform int uHasMapTex;
        in vec3 vNorm;
        in vec2 vUv;
        out vec4 fragColor;
        void main() {
            vec3 lightDir = normalize(vec3(0.45, 0.85, 0.32));
            float diff = max(dot(normalize(vNorm), lightDir), 0.0);
            float lit = 0.58 + 0.52 * diff;
            vec3 base = vec3(0.09, 0.20, 0.16);
            if (uHasMapTex == 1) {
                vec3 tex = texture(uMapTex, vUv).rgb;
                base = pow(max(tex, vec3(0.0)), vec3(2.2));
            }
            fragColor = vec4(base * lit, 1.0);
        }
    )";
    GLuint progTerrain = linkProgram(terrainVs, terrainFs);
    GLint locTerMvp = glGetUniformLocation(progTerrain, "uMvp");
    GLint locTerModel = glGetUniformLocation(progTerrain, "uModel");
    GLint locTerHasTex = glGetUniformLocation(progTerrain, "uHasMapTex");

    const char* colorVs = R"(#version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec4 aCol;
        uniform mat4 uMvp;
        out vec4 vCol;
        void main() {
            gl_Position = uMvp * vec4(aPos, 1.0);
            vCol = aCol;
        }
    )";
    const char* colorFs = R"(#version 300 es
        precision mediump float;
        in vec4 vCol;
        out vec4 fragColor;
        void main() {
            fragColor = vCol;
        }
    )";
    GLuint progColor = linkProgram(colorVs, colorFs);
    GLint locColMvp = glGetUniformLocation(progColor, "uMvp");

    // 3D Lit Miniature Shader (Directional Sun + Sky Hemisphere + Rim Backlight + Specular Sheen)
    const char* litVs = R"(#version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec3 aNorm;
        layout(location = 2) in vec4 aCol;
        uniform mat4 uMvp;
        uniform mat4 uModel;
        out vec3 vNorm;
        out vec4 vCol;
        void main() {
            gl_Position = uMvp * vec4(aPos, 1.0);
            vNorm = normalize(mat3(uModel) * aNorm);
            vCol = aCol;
        }
    )";
    const char* litFs = R"(#version 300 es
        precision mediump float;
        in vec3 vNorm;
        in vec4 vCol;
        out vec4 fragColor;
        void main() {
            vec3 N = normalize(vNorm);
            vec3 L1 = normalize(vec3(0.42, 0.86, 0.34));
            vec3 L2 = normalize(vec3(-0.48, 0.42, -0.52));
            vec3 H  = normalize(L1 + vec3(0.0, 0.72, 0.68));
            float hemi = 0.52 + 0.48 * N.y;
            float diff = 0.68 * max(dot(N, L1), 0.0) + 0.24 * max(dot(N, L2), 0.0);
            float spec = pow(max(dot(N, H), 0.0), 18.0) * 0.18;
            vec3 lit = vCol.rgb * (0.40 * hemi + 0.76 * diff) + vec3(spec);
            fragColor = vec4(lit, vCol.a);
        }
    )";
    GLuint progLit = linkProgram(litVs, litFs);
    GLint locLitMvp = glGetUniformLocation(progLit, "uMvp");
    GLint locLitModel = glGetUniformLocation(progLit, "uModel");

    // Eye-Facing 3D MIL-STD-2525D + Echelon Size + Recon Status Tactical Billboard Shader
    const char* bbVs = R"(#version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec2 aUv;
        uniform mat4 uVp;
        out vec2 vUv;
        void main() {
            gl_Position = uVp * vec4(aPos, 1.0);
            vUv = aUv;
        }
    )";
    const char* bbFs = R"(#version 300 es
        precision mediump float;
        uniform sampler2D uAtlasTex;
        in vec2 vUv;
        out vec4 fragColor;
        void main() {
            vec4 c = texture(uAtlasTex, vUv);
            if (c.a < 0.04) discard;
            c.rgb = pow(max(c.rgb, vec3(0.0)), vec3(2.2));
            fragColor = c;
        }
    )";
    GLuint progBillboard = linkProgram(bbVs, bbFs);
    GLint locBbVp = glGetUniformLocation(progBillboard, "uVp");

    // Forward JOC Situation Wall Shader (Architectural Slate Bulkhead + Embedded Night-Ops 2D Theater COP Display)
    const char* bdVs = R"(#version 300 es
        precision highp float;
        out vec2 vUv;
        void main() {
            vec2 pos = vec2((gl_VertexID == 1 || gl_VertexID == 3) ? 1.0 : -1.0,
                            (gl_VertexID >= 2) ? 1.0 : -1.0);
            gl_Position = vec4(pos, 0.0, 1.0);
            vUv = pos * 0.5 + 0.5;
        }
    )";
    const char* bdFs = R"(#version 300 es
        precision mediump float;
        uniform sampler2D uMapTex;
        uniform int uHasMapTex;
        uniform float uTime;
        in vec2 vUv;
        out vec4 fragColor;
        void main() {
            // Brushed deep obsidian-navy JOC bulkhead wall (linear RGB for GL_SRGB8_ALPHA8 swapchain)
            vec2 centered = vUv - vec2(0.5);
            float vig = clamp(1.0 - dot(centered * vec2(1.15, 1.35), centered * vec2(1.15, 1.35)), 0.0, 1.0);
            vec3 wall = mix(vec3(0.004, 0.008, 0.017), vec3(0.012, 0.024, 0.046), vig);

            // Subtle architectural MGRS wall grid + vertical bulkhead panel seams
            vec2 grid = abs(fract(vUv * vec2(36.0, 14.0)) - 0.5);
            float gLine = 1.0 - smoothstep(0.0, 0.035, min(grid.x, grid.y));
            wall += vec3(0.004, 0.012, 0.022) * gLine;
            float seamL = 1.0 - smoothstep(0.0, 0.0025, abs(vUv.x - 0.165));
            float seamR = 1.0 - smoothstep(0.0, 0.0025, abs(vUv.x - 0.835));
            wall += vec3(0.015, 0.045, 0.075) * (seamL + seamR);

            // Top & bottom JOC command molding light strips
            if (vUv.y > 0.965 || vUv.y < 0.035) {
                wall = vec3(0.008, 0.016, 0.030);
            }
            float trimTop = 1.0 - smoothstep(0.0, 0.004, abs(vUv.y - 0.962));
            float trimBot = 1.0 - smoothstep(0.0, 0.004, abs(vUv.y - 0.038));
            wall += vec3(0.18, 0.12, 0.02) * (trimTop + trimBot);

            // Side-wing C4ISR telemetry status ticks
            if ((vUv.x > 0.115 && vUv.x < 0.145) || (vUv.x > 0.855 && vUv.x < 0.885)) {
                if (vUv.y > 0.14 && vUv.y < 0.86) {
                    float tick = step(0.68, fract(vUv.y * 28.0));
                    float pulse = 0.55 + 0.45 * sin(uTime * 2.2 + vUv.y * 9.0);
                    wall += vec3(0.01, 0.09, 0.14) * tick * pulse;
                }
            }

            // Central Embedded Joint Theater COP Situation Screen: u in [0.19, 0.81], v in [0.10, 0.90]
            vec2 sMin = vec2(0.19, 0.10);
            vec2 sMax = vec2(0.81, 0.90);
            if (vUv.x >= sMin.x && vUv.x <= sMax.x && vUv.y >= sMin.y && vUv.y <= sMax.y) {
                vec2 suv = (vUv - sMin) / (sMax - sMin);
                vec3 scr = vec3(0.007, 0.018, 0.034);
                if (uHasMapTex == 1) {
                    vec3 rawMap = texture(uMapTex, vec2(suv.x, 1.0 - suv.y)).rgb;
                    vec3 linMap = pow(max(rawMap, vec3(0.0)), vec3(2.2));
                    // Tactically dimmed night-ops wall projection so 3D air & holographic labels pop cleanly in front
                    float luma = dot(linMap, vec3(0.299, 0.587, 0.114));
                    scr = mix(vec3(luma * 0.16, luma * 0.28, luma * 0.38), linMap * 0.34, 0.62) + vec3(0.003, 0.009, 0.018);
                }
                // Subtle tactical radar range rings & fine display scanline
                vec2 rc = (suv - vec2(0.5)) * vec2(1.55, 1.0);
                float rDist = length(rc);
                float ring1 = 1.0 - smoothstep(0.0, 0.005, abs(rDist - 0.24));
                float ring2 = 1.0 - smoothstep(0.0, 0.005, abs(rDist - 0.46));
                float crossX = 1.0 - smoothstep(0.0, 0.002, abs(suv.x - 0.5));
                float crossY = 1.0 - smoothstep(0.0, 0.003, abs(suv.y - 0.5));
                scr += vec3(0.012, 0.065, 0.095) * (ring1 + ring2 + 0.45 * (crossX + crossY));
                float scan = 0.95 + 0.05 * sin(vUv.y * 504.0 * 3.14159);
                scr *= scan;

                // Glowing cyan/gold JOC monitor bezel
                float bDistX = min(suv.x, 1.0 - suv.x);
                float bDistY = min(suv.y, 1.0 - suv.y);
                if (bDistX < 0.005 || bDistY < 0.008) {
                    scr = vec3(0.05, 0.34, 0.52);
                } else if (bDistX < 0.009 || bDistY < 0.014) {
                    scr *= 0.45;
                }
                wall = scr;
            }
            fragColor = vec4(wall, 1.0);
        }
    )";
    GLuint progBackdrop = linkProgram(bdVs, bdFs);
    GLint locBdHasTex = glGetUniformLocation(progBackdrop, "uHasMapTex");
    GLint locBdTime = glGetUniformLocation(progBackdrop, "uTime");

    // 4-Bone GPU-Skinned Meta Horizon OS Pearl White-Glove / Passthrough-Fresnel Hand Shader
    const char* handVs = R"(#version 300 es
        precision highp float;
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec3 aNorm;
        layout(location = 2) in vec4 aJoints;
        layout(location = 3) in vec4 aWeights;
        layout(location = 4) in vec2 aFadePinch;
        uniform mat4 uVp;
        uniform mat4 uBones[26];
        out vec3 vWorldPos;
        out vec3 vWorldNorm;
        out float vWristFade;
        out float vPinchMask;
        void main() {
            int i0 = clamp(int(aJoints.x + 0.5), 0, 25);
            int i1 = clamp(int(aJoints.y + 0.5), 0, 25);
            int i2 = clamp(int(aJoints.z + 0.5), 0, 25);
            int i3 = clamp(int(aJoints.w + 0.5), 0, 25);
            mat4 skin = uBones[i0] * aWeights.x +
                        uBones[i1] * aWeights.y +
                        uBones[i2] * aWeights.z +
                        uBones[i3] * aWeights.w;
            vec4 wp = skin * vec4(aPos, 1.0);
            gl_Position = uVp * wp;
            vWorldPos = wp.xyz;
            vWorldNorm = normalize(mat3(skin) * aNorm);
            vWristFade = aFadePinch.x;
            vPinchMask = aFadePinch.y;
        }
    )";
    const char* handFs = R"(#version 300 es
        precision mediump float;
        uniform vec3 uEyePos;
        uniform float uPinchStrength;
        uniform int uPassthroughMode;
        uniform int uOrderArmed;
        uniform int uDepthOnly;
        in vec3 vWorldPos;
        in vec3 vWorldNorm;
        in float vWristFade;
        in float vPinchMask;
        out vec4 fragColor;
        void main() {
            if (vWristFade < 0.015) discard;
            if (uDepthOnly == 1) {
                fragColor = vec4(0.0);
                return;
            }
            vec3 N = normalize(vWorldNorm);
            vec3 V = normalize(uEyePos - vWorldPos);
            float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
            float fresnel = pow(1.0 - ndotv, 2.35);

            vec3 L1 = normalize(vec3(0.35, 0.88, 0.32));
            vec3 L2 = normalize(vec3(-0.45, 0.35, -0.55));
            float hemi = 0.55 + 0.45 * N.y;
            float diff = 0.62 * max(dot(N, L1), 0.0) + 0.25 * max(dot(N, L2), 0.0);

            vec3 pearlBase = vec3(0.60, 0.65, 0.73) * (0.50 * hemi + 0.60 * diff);
            vec3 rimGlow   = vec3(0.95, 0.98, 1.00) * fresnel * 1.14;
            vec3 accentCol = (uOrderArmed == 1) ? vec3(0.98, 0.76, 0.12) : vec3(0.28, 0.92, 0.78);
            float tipGlow  = vPinchMask * smoothstep(0.12, 0.88, uPinchStrength);

            vec3 color = pearlBase + rimGlow + accentCol * (tipGlow * 0.85);
            if (uPassthroughMode == 1 && tipGlow < 0.035) {
                // In Color Room Passthrough your real physical hands are already visible — suppress double/ghost glove shell!
                discard;
            }
            float baseAlpha = (uPassthroughMode == 1)
                ? (0.55 * tipGlow)
                : (0.74 + 0.24 * fresnel + 0.25 * tipGlow);
            float alpha = clamp(baseAlpha, 0.0, 0.97) * vWristFade;
            fragColor = vec4(color, alpha);
        }
    )";
    GLuint progHand = linkProgram(handVs, handFs);
    GLint locHandVp = glGetUniformLocation(progHand, "uVp");
    GLint locHandBones = glGetUniformLocation(progHand, "uBones");
    GLint locHandEyePos = glGetUniformLocation(progHand, "uEyePos");
    GLint locHandPinch = glGetUniformLocation(progHand, "uPinchStrength");
    GLint locHandPassthrough = glGetUniformLocation(progHand, "uPassthroughMode");
    GLint locHandArmed = glGetUniformLocation(progHand, "uOrderArmed");
    GLint locHandDepthOnly = glGetUniformLocation(progHand, "uDepthOnly");

    // Fetch Official Meta Quest 3 Skinned 3D Hand Meshes (XR_FB_hand_tracking_mesh) & Upload Static VBOs/IBOs
    if (pfnGetHandMeshFB) {
        for (int h = 0; h < 2; ++h) {
            if (handTrackers[h] == XR_NULL_HANDLE) continue;
            XrHandTrackingMeshFB capMesh{XR_TYPE_HAND_TRACKING_MESH_FB};
            if (XR_FAILED(pfnGetHandMeshFB(handTrackers[h], &capMesh)) ||
                capMesh.jointCountOutput == 0 || capMesh.vertexCountOutput == 0 || capMesh.indexCountOutput == 0) {
                continue;
            }
            std::vector<XrPosef> bindPoses(capMesh.jointCountOutput);
            std::vector<float> jointRadii(capMesh.jointCountOutput);
            std::vector<XrHandJointEXT> jointParents(capMesh.jointCountOutput);
            std::vector<XrVector3f> vPos(capMesh.vertexCountOutput);
            std::vector<XrVector3f> vNorm(capMesh.vertexCountOutput);
            std::vector<XrVector2f> vUv(capMesh.vertexCountOutput);
            std::vector<XrVector4sFB> vIdx(capMesh.vertexCountOutput);
            std::vector<XrVector4f> vWgt(capMesh.vertexCountOutput);
            std::vector<int16_t> indices(capMesh.indexCountOutput);

            XrHandTrackingMeshFB mesh{XR_TYPE_HAND_TRACKING_MESH_FB};
            mesh.jointCapacityInput = capMesh.jointCountOutput;
            mesh.jointBindPoses = bindPoses.data();
            mesh.jointRadii = jointRadii.data();
            mesh.jointParents = jointParents.data();
            mesh.vertexCapacityInput = capMesh.vertexCountOutput;
            mesh.vertexPositions = vPos.data();
            mesh.vertexNormals = vNorm.data();
            mesh.vertexUVs = vUv.data();
            mesh.vertexBlendIndices = vIdx.data();
            mesh.vertexBlendWeights = vWgt.data();
            mesh.indexCapacityInput = capMesh.indexCountOutput;
            mesh.indices = indices.data();

            if (XR_FAILED(pfnGetHandMeshFB(handTrackers[h], &mesh))) continue;

            for (int j = 0; j < XR_HAND_JOINT_COUNT_EXT; ++j) {
                handMeshes[h].invBind[j] = mat4_identity();
                if ((uint32_t)j < mesh.jointCountOutput) {
                    Quat qb = {bindPoses[j].orientation.x, bindPoses[j].orientation.y, bindPoses[j].orientation.z, bindPoses[j].orientation.w};
                    Vec3 pb = {bindPoses[j].position.x, bindPoses[j].position.y, bindPoses[j].position.z};
                    Quat qInv = quat_conj(qb);
                    Vec3 pInv = quat_rotate(qInv, v3(-pb.x, -pb.y, -pb.z));
                    handMeshes[h].invBind[j] = mat4_from_trs(pInv, qInv, 1.0f);
                }
            }

            auto bpPos = [&](int jIdx) -> Vec3 {
                if ((uint32_t)jIdx < mesh.jointCountOutput) {
                    return {bindPoses[jIdx].position.x, bindPoses[jIdx].position.y, bindPoses[jIdx].position.z};
                }
                return {0, 0, 0};
            };
            Vec3 wristB = bpPos(XR_HAND_JOINT_WRIST_EXT);
            Vec3 palmB  = bpPos(XR_HAND_JOINT_PALM_EXT);
            Vec3 thumbB = bpPos(XR_HAND_JOINT_THUMB_TIP_EXT);
            Vec3 indexB = bpPos(XR_HAND_JOINT_INDEX_TIP_EXT);
            Vec3 handAxis = v3_norm(v3_sub(palmB, wristB));

            std::vector<HandMeshVert> gpuVerts(mesh.vertexCountOutput);
            for (uint32_t k = 0; k < mesh.vertexCountOutput; ++k) {
                Vec3 p = {vPos[k].x, vPos[k].y, vPos[k].z};
                Vec3 n = v3_norm({vNorm[k].x, vNorm[k].y, vNorm[k].z});
                float along = v3_dot(v3_sub(p, wristB), handAxis);
                float tW = std::max(0.0f, std::min(1.0f, (along + 0.022f) / 0.038f));
                float wristFade = tW * tW * (3.0f - 2.0f * tW);

                float dTip = std::min(v3_len(v3_sub(p, thumbB)), v3_len(v3_sub(p, indexB)));
                float tP = std::max(0.0f, std::min(1.0f, (0.034f - dTip) / 0.026f));
                float pinchMask = tP * tP * (3.0f - 2.0f * tP);

                float wSum = vWgt[k].x + vWgt[k].y + vWgt[k].z + vWgt[k].w;
                float invW = (wSum > 1e-5f) ? (1.0f / wSum) : 0.0f;

                HandMeshVert& gv = gpuVerts[k];
                gv.px = p.x; gv.py = p.y; gv.pz = p.z;
                gv.nx = n.x; gv.ny = n.y; gv.nz = n.z;
                gv.j0 = (float)std::max(0, std::min(25, (int)vIdx[k].x));
                gv.j1 = (float)std::max(0, std::min(25, (int)vIdx[k].y));
                gv.j2 = (float)std::max(0, std::min(25, (int)vIdx[k].z));
                gv.j3 = (float)std::max(0, std::min(25, (int)vIdx[k].w));
                if (wSum > 1e-5f) {
                    gv.w0 = vWgt[k].x * invW;
                    gv.w1 = vWgt[k].y * invW;
                    gv.w2 = vWgt[k].z * invW;
                    gv.w3 = vWgt[k].w * invW;
                } else {
                    gv.w0 = 1.0f; gv.w1 = gv.w2 = gv.w3 = 0.0f;
                }
                gv.wristFade = wristFade;
                gv.pinchTipMask = pinchMask;
            }

            glGenVertexArrays(1, &handMeshes[h].vao);
            glGenBuffers(1, &handMeshes[h].vbo);
            glGenBuffers(1, &handMeshes[h].ibo);
            glBindVertexArray(handMeshes[h].vao);
            glBindBuffer(GL_ARRAY_BUFFER, handMeshes[h].vbo);
            glBufferData(GL_ARRAY_BUFFER, gpuVerts.size() * sizeof(HandMeshVert), gpuVerts.data(), GL_STATIC_DRAW);
            glEnableVertexAttribArray(0);
            glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(HandMeshVert), (void*)0);
            glEnableVertexAttribArray(1);
            glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(HandMeshVert), (void*)(3 * sizeof(float)));
            glEnableVertexAttribArray(2);
            glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, sizeof(HandMeshVert), (void*)(6 * sizeof(float)));
            glEnableVertexAttribArray(3);
            glVertexAttribPointer(3, 4, GL_FLOAT, GL_FALSE, sizeof(HandMeshVert), (void*)(10 * sizeof(float)));
            glEnableVertexAttribArray(4);
            glVertexAttribPointer(4, 2, GL_FLOAT, GL_FALSE, sizeof(HandMeshVert), (void*)(14 * sizeof(float)));
            glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, handMeshes[h].ibo);
            glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size() * sizeof(int16_t), indices.data(), GL_STATIC_DRAW);
            glBindVertexArray(0);

            handMeshes[h].indexCount = (GLsizei)indices.size();
            handMeshes[h].valid = true;
            LOGI("Loaded Meta Quest 3 White-Glove 3D Skinned Hand Mesh [%d]: %u verts, %u indices",
                 h, mesh.vertexCountOutput, mesh.indexCountOutput);
        }
    }

    GLuint emptyVao = 0, terVao = 0, terVbo = 0, terIbo = 0, bldgVao = 0, bldgVbo = 0, dynVao = 0, dynVbo = 0, litVao = 0, litVbo = 0, bbVao = 0, bbVbo = 0;
    glGenVertexArrays(1, &emptyVao);
    glGenVertexArrays(1, &terVao);
    glGenBuffers(1, &terVbo);
    glGenBuffers(1, &terIbo);
    glGenVertexArrays(1, &bldgVao);
    glGenBuffers(1, &bldgVbo);
    GLsizei bldgVertCount = 0;
    glGenVertexArrays(1, &dynVao);
    glGenBuffers(1, &dynVbo);
    glGenVertexArrays(1, &litVao);
    glGenBuffers(1, &litVbo);
    glGenVertexArrays(1, &bbVao);
    glGenBuffers(1, &bbVbo);

    GLuint terrainMapTex = 0, unitBadgeAtlasTex = 0;
    glGenTextures(1, &terrainMapTex);
    glGenTextures(1, &unitBadgeAtlasTex);
    bool hasValidMapTex = false;
    bool hasValidBadgeAtlas = false;
    int activeBadgeCols = 8, activeBadgeRows = 8;
    GLsizei terrainIndexCount = 0;

    float stMatrix[16] = {
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    };
    jfloatArray jStMatArr = env->NewFloatArray(16);

    bool sessionRunning = false;
    bool prevTrigState[2] = {false, false};
    bool prevGrabState[2] = {false, false};
    bool smoothRayInit[2] = {false, false};
    Vec3 smoothHandOrig[2] = {{0,0,0}, {0,0,0}};
    Vec3 smoothHandDir[2] = {{0,0,-1}, {0,0,-1}};
    int activePointerHand = 1; // Default right hand laser

    // Multi-touch UI Panel state (supports 1-hand tap/drag with 20px anti-jitter deadzone + 2-hand pinch-to-zoom!)
    bool panelTouchDown[2] = {false, false};
    bool panelDragUnlocked[2] = {false, false};
    float panelDownPx[2] = {0.0f, 0.0f};
    float panelDownPy[2] = {0.0f, 0.0f};
    float panelCurPx[2] = {0.0f, 0.0f};
    float panelCurPy[2] = {0.0f, 0.0f};
    bool midScrollActive[2] = {false, false};
    float midScrollLastY[2] = {0.0f, 0.0f};

    // 3D Sand-Table Deliberate Grab / 2-Hand Pinch-Scale-Rotate state (with anti-drift deadzones & smoothing)
    bool pinchStartedOnTable[2] = {false, false};
    bool pinchStartedOnPanel[2] = {false, false};
    bool twoHandActive = false;
    bool twoHandScaleUnlocked = false;
    bool twoHandPanUnlocked = false;
    bool twoHandRotUnlocked = false;
    bool gestureConsumedTerrainTap[2] = {false, false};
    float twoHandStartDist = 0.2f;
    float twoHandStartScale = 1.0f;
    float twoHandStartAngle = 0.0f;
    float twoHandStartYaw = 0.0f;
    Vec3 twoHandStartMid = {0, 0, 0};
    Vec3 twoHandStartTablePos = gTablePos;
    Vec3 handGrabTableLocal[2] = {{0, 0, 0}, {0, 0, 0}};
    Vec3 twoHandPivotLocal = {0, 0, 0};
    float twoHandPivotWx = 0.0f;
    float twoHandPivotWy = 0.0f;
    Vec3 twoHandSmoothPanLocal = {0, 0, 0};
    int singleGrabHand = -1;
    bool singleGrabUnlocked = false;
    Vec3 singleGrabStartHand = {0, 0, 0};
    Vec3 singleGrabStartTablePos = gTablePos;

    // Helper to blit a normalized [u0, vTop0, u1, vTop1] region of OES texture into an OpenXR Swapchain
    auto blitOesToSwapchain = [&](GlSwapchain& sc, float u0, float vTop0, float u1, float vTop1) {
        if (!sc.handle) return;
        uint32_t imgIdx = 0;
        XrSwapchainImageAcquireInfo acq{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
        if (XR_FAILED(xrAcquireSwapchainImage(sc.handle, &acq, &imgIdx))) return;
        XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
        wi.timeout = XR_INFINITE_DURATION;
        xrWaitSwapchainImage(sc.handle, &wi);

        glBindFramebuffer(GL_FRAMEBUFFER, sc.fbos[imgIdx]);
        glViewport(0, 0, sc.width, sc.height);
        glDisable(GL_DEPTH_TEST);
        glDisable(GL_BLEND);
        glUseProgram(progOes);
        glActiveTexture(GL_TEXTURE0);
        glBindTexture(GL_TEXTURE_EXTERNAL_OES, oesTex);
        glUniform4f(locUvRect, u0, vTop0, u1, vTop1);
        glUniformMatrix4fv(locStMat, 1, GL_FALSE, stMatrix);
        glUniform1i(locDecodeSrgb, chosenColorFmt == GL_SRGB8_ALPHA8 ? 1 : 0);
        glBindVertexArray(emptyVao);
        glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
        glBindFramebuffer(GL_FRAMEBUFFER, 0);

        XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
        xrReleaseSwapchainImage(sc.handle, &rel);
    };

    auto appendBox = [](std::vector<ColorVert>& out, Vec3 center, float hx, float hy, float hz, float yaw, float r, float g, float b, float a) {
        float c = std::cos(yaw), s = std::sin(yaw);
        auto tr = [&](float lx, float ly, float lz) -> Vec3 {
            return {center.x + lx * c + lz * s, center.y + ly, center.z - lx * s + lz * c};
        };
        Vec3 p000 = tr(-hx, -hy, -hz), p100 = tr(hx, -hy, -hz), p101 = tr(hx, -hy, hz), p001 = tr(-hx, -hy, hz);
        Vec3 p010 = tr(-hx, hy, -hz),  p110 = tr(hx, hy, -hz),  p111 = tr(hx, hy, hz),  p011 = tr(-hx, hy, hz);
        auto quad = [&](Vec3 a0, Vec3 a1, Vec3 a2, Vec3 a3, float shade) {
            ColorVert v0{a0.x, a0.y, a0.z, r * shade, g * shade, b * shade, a};
            ColorVert v1{a1.x, a1.y, a1.z, r * shade, g * shade, b * shade, a};
            ColorVert v2{a2.x, a2.y, a2.z, r * shade, g * shade, b * shade, a};
            ColorVert v3{a3.x, a3.y, a3.z, r * shade, g * shade, b * shade, a};
            out.push_back(v0); out.push_back(v1); out.push_back(v2);
            out.push_back(v0); out.push_back(v2); out.push_back(v3);
        };
        quad(p010, p011, p111, p110, 1.05f); // Top
        quad(p001, p101, p111, p011, 0.88f); // Front
        quad(p100, p000, p010, p110, 0.75f); // Back
        quad(p101, p100, p110, p111, 0.82f); // Right
        quad(p000, p001, p011, p010, 0.82f); // Left
    };

    auto appendRingLines = [](std::vector<ColorVert>& out, Vec3 center, float rad, int segs, float r, float g, float b, float a) {
        for (int i = 0; i < segs; ++i) {
            float a0 = (float(i) / segs) * 6.2831853f;
            float a1 = (float(i + 1) / segs) * 6.2831853f;
            out.push_back({center.x + std::cos(a0) * rad, center.y, center.z + std::sin(a0) * rad, r, g, b, a});
            out.push_back({center.x + std::cos(a1) * rad, center.y, center.z + std::sin(a1) * rad, r, g, b, a});
        }
    };

    LOGI("Entering Native OpenXR Hybrid Spatial Frame Loop");
    float animClockSec = 0.0f;
    bool uiSwapchainsInitialized = false;

    while (gRunning.load()) {
        XrEventDataBuffer ev{XR_TYPE_EVENT_DATA_BUFFER};
        while (xrPollEvent(instance, &ev) == XR_SUCCESS) {
            if (ev.type == XR_TYPE_EVENT_DATA_SESSION_STATE_CHANGED) {
                auto* ssc = reinterpret_cast<XrEventDataSessionStateChanged*>(&ev);
                if (ssc->state == XR_SESSION_STATE_READY) {
                    XrSessionBeginInfo sbi{XR_TYPE_SESSION_BEGIN_INFO};
                    sbi.primaryViewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
                    if (XR_SUCCEEDED(xrBeginSession(session, &sbi))) {
                        sessionRunning = true;
                        LOGI("OpenXR session RUNNING");
                    }
                } else if (ssc->state == XR_SESSION_STATE_STOPPING) {
                    xrEndSession(session);
                    sessionRunning = false;
                } else if (ssc->state == XR_SESSION_STATE_EXITING || ssc->state == XR_SESSION_STATE_LOSS_PENDING) {
                    gRunning.store(false);
                }
            }
            ev = {XR_TYPE_EVENT_DATA_BUFFER};
        }

        if (!sessionRunning) {
            std::this_thread::sleep_for(std::chrono::milliseconds(15));
            continue;
        }

        XrFrameWaitInfo fwi{XR_TYPE_FRAME_WAIT_INFO};
        XrFrameState frameState{XR_TYPE_FRAME_STATE};
        if (XR_FAILED(xrWaitFrame(session, &fwi, &frameState))) continue;

        XrFrameBeginInfo fbi{XR_TYPE_FRAME_BEGIN_INFO};
        xrBeginFrame(session, &fbi);
        animClockSec += 0.0138f;

        bool is3dTable = gIs3dTableMode.load();
        bool showFullCylinder = !is3dTable || gHasBlockingModal.load() || !supportCylinder;
        bool showCenter3dModal = is3dTable && !showFullCylinder && gHasCenter3dModal.load();

        // 0. Ensure UI Swapchains start with clean dark tactical slate before WebView's first frame arrives
        if (!uiSwapchainsInitialized) {
            auto clearUiSc = [&](GlSwapchain& sc) {
                if (!sc.handle) return;
                uint32_t idx = 0;
                XrSwapchainImageAcquireInfo acq{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
                if (XR_FAILED(xrAcquireSwapchainImage(sc.handle, &acq, &idx))) return;
                XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
                wi.timeout = XR_INFINITE_DURATION;
                xrWaitSwapchainImage(sc.handle, &wi);
                glBindFramebuffer(GL_FRAMEBUFFER, sc.fbos[idx]);
                glViewport(0, 0, sc.width, sc.height);
                glClearColor(0.012f, 0.024f, 0.048f, 0.96f);
                glClear(GL_COLOR_BUFFER_BIT);
                glBindFramebuffer(GL_FRAMEBUFFER, 0);
                XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
                xrReleaseSwapchainImage(sc.handle, &rel);
            };
            clearUiSc(fullUiSwapchain);
            for (int p = 0; p < 5; ++p) clearUiSc(panels3d[p].swapchain);
            clearUiSc(centerModalPanel3d.swapchain);
            clearUiSc(backdropWall3d.swapchain);
            uiSwapchainsInitialized = true;
        }

        // 1. Update UI Swapchains whenever Android VirtualDisplay WebView produces a new GPU frame
        if (gSurfaceTexGlobal && gUiFrameDirty.exchange(false)) {
            env->CallVoidMethod(gSurfaceTexGlobal, gMidUpdateTexImage);
            env->CallVoidMethod(gSurfaceTexGlobal, gMidGetTransformMatrix, jStMatArr);
            env->GetFloatArrayRegion(jStMatArr, 0, 16, stMatrix);
            if (env->ExceptionCheck()) env->ExceptionClear();

            blitOesToSwapchain(fullUiSwapchain, 0.0f, 0.0f, 1.0f, 1.0f);
            for (int p = 0; p < 5; ++p) {
                blitOesToSwapchain(panels3d[p].swapchain, panels3d[p].u0, panels3d[p].vTop0, panels3d[p].u1, panels3d[p].vTop1);
            }
            if (showCenter3dModal) {
                blitOesToSwapchain(centerModalPanel3d.swapchain, centerModalPanel3d.u0, centerModalPanel3d.vTop0, centerModalPanel3d.u1, centerModalPanel3d.vTop1);
            }
        }

        // 2. Rebuild 3D DEM Terrain Mesh or Upload Draped Satellite/Topo Map Texture if updated from JS
        {
            std::lock_guard<std::mutex> lk(gSceneMutex);
            if (gMapTextureDirty && !gPendingMapRgba.empty()) {
                glBindTexture(GL_TEXTURE_2D, terrainMapTex);
                glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, gPendingMapW, gPendingMapH, 0, GL_RGBA, GL_UNSIGNED_BYTE, gPendingMapRgba.data());
                glGenerateMipmap(GL_TEXTURE_2D);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
                hasValidMapTex = true;
                gMapTextureDirty = false;
                gPendingMapRgba.clear();
                gTexMinWx = gPendingTexMinWx;
                gTexMaxWx = gPendingTexMaxWx;
                gTexMinWy = gPendingTexMinWy;
                gTexMaxWy = gPendingTexMaxWy;
                gTerrainMeshDirty = true;
            }

            if (gBadgeAtlasDirty && !gPendingBadgeRgba.empty()) {
                glBindTexture(GL_TEXTURE_2D, unitBadgeAtlasTex);
                glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, gPendingBadgeW, gPendingBadgeH, 0, GL_RGBA, GL_UNSIGNED_BYTE, gPendingBadgeRgba.data());
                glGenerateMipmap(GL_TEXTURE_2D);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR_MIPMAP_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
                glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
                activeBadgeCols = std::max(1, gBadgeAtlasCols);
                activeBadgeRows = std::max(1, gBadgeAtlasRows);
                hasValidBadgeAtlas = true;
                gBadgeAtlasDirty = false;
                gPendingBadgeRgba.clear();
            }

            if (gTerrainMeshDirty && gGridW >= 2 && gGridH >= 2 && (int)gElevationsM.size() >= gGridW * gGridH) {
                const int MW = 96;
                const int MH = 96;
                std::vector<TerrainVert> verts(MW * MH);
                float minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH;
                getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH);
                float cx = 0.5f * (minWx + maxWx);
                float cy = 0.5f * (minWy + maxWy);
                float sc = getTerrainScaleLocked();
                float vex = getVerticalExagLocked();
                float dWx = std::max(1.0f, viewSpanW / float(MW - 1));
                float dWy = std::max(1.0f, viewSpanH / float(MH - 1));
                float texSpanW = std::max(1.0f, gTexMaxWx - gTexMinWx);
                float texSpanH = std::max(1.0f, gTexMaxWy - gTexMinWy);

                for (int y = 0; y < MH; ++y) {
                    float wy = minWy + (float(y) / float(MH - 1)) * viewSpanH;
                    for (int x = 0; x < MW; ++x) {
                        float wx = minWx + (float(x) / float(MW - 1)) * viewSpanW;
                        float hC = sampleElevationLocked(wx, wy) * sc * vex;
                        float hL = sampleElevationLocked(std::max(minWx, wx - dWx), wy) * sc * vex;
                        float hR = sampleElevationLocked(std::min(maxWx, wx + dWx), wy) * sc * vex;
                        float hU = sampleElevationLocked(wx, std::max(minWy, wy - dWy)) * sc * vex;
                        float hD = sampleElevationLocked(wx, std::min(maxWy, wy + dWy)) * sc * vex;
                        float step = std::max(0.002f, dWx * sc);
                        Vec3 n = v3_norm(v3(hL - hR, 2.0f * step, hD - hU));

                        TerrainVert& tv = verts[y * MW + x];
                        tv.x = (wx - cx) * sc;
                        tv.y = std::min(0.24f, hC);
                        tv.z = -(wy - cy) * sc;
                        tv.nx = n.x; tv.ny = n.y; tv.nz = n.z;
                        tv.u = std::max(0.0f, std::min(1.0f, (wx - gTexMinWx) / texSpanW));
                        tv.v = std::max(0.0f, std::min(1.0f, 1.0f - (wy - gTexMinWy) / texSpanH));
                    }
                }

                std::vector<uint32_t> indices;
                indices.reserve((MW - 1) * (MH - 1) * 6);
                for (int y = 0; y < MH - 1; ++y) {
                    for (int x = 0; x < MW - 1; ++x) {
                        uint32_t i00 = y * MW + x;
                        uint32_t i10 = i00 + 1;
                        uint32_t i01 = i00 + MW;
                        uint32_t i11 = i01 + 1;
                        indices.push_back(i00); indices.push_back(i01); indices.push_back(i10);
                        indices.push_back(i10); indices.push_back(i01); indices.push_back(i11);
                    }
                }
                terrainIndexCount = (GLsizei)indices.size();

                glBindVertexArray(terVao);
                glBindBuffer(GL_ARRAY_BUFFER, terVbo);
                glBufferData(GL_ARRAY_BUFFER, verts.size() * sizeof(TerrainVert), verts.data(), GL_STATIC_DRAW);
                glEnableVertexAttribArray(0);
                glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(TerrainVert), (void*)0);
                glEnableVertexAttribArray(1);
                glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(TerrainVert), (void*)(3 * sizeof(float)));
                glEnableVertexAttribArray(2);
                glVertexAttribPointer(2, 2, GL_FLOAT, GL_FALSE, sizeof(TerrainVert), (void*)(6 * sizeof(float)));
                glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, terIbo);
                glBufferData(GL_ELEMENT_ARRAY_BUFFER, indices.size() * sizeof(uint32_t), indices.data(), GL_STATIC_DRAW);
                glBindVertexArray(0);

                gTerrainMeshDirty = false;
                gBuildingsMeshDirty = true;
            }

            if (gBuildingsMeshDirty) {
                // All individual 3D block building meshes are intentionally removed so the high-resolution
                // satellite map remains 100% clear; urban areas are rendered as 3D Dense Urban Jungle Zones (`gUrbanZones`).
                bldgVertCount = 0;
                gBuildingsMeshDirty = false;
            }
        }

        // 3. Locate Stereo Eye Views (also provides exact head/shoulder origin for bare-hand gesture rays)
        std::vector<XrView> views(viewCount, {XR_TYPE_VIEW});
        XrViewLocateInfo vli{XR_TYPE_VIEW_LOCATE_INFO};
        vli.viewConfigurationType = XR_VIEW_CONFIGURATION_TYPE_PRIMARY_STEREO;
        vli.displayTime = frameState.predictedDisplayTime;
        vli.space = localSpace;
        XrViewState viewState{XR_TYPE_VIEW_STATE};
        uint32_t locatedViews = 0;
        xrLocateViews(session, &vli, &viewState, viewCount, &locatedViews, views.data());

        Vec3 headCenter = {0.0f, 0.0f, 0.0f};
        float headYawRad = 0.0f;
        float headPitchRad = -0.30f;
        if (locatedViews >= 2) {
            headCenter = {
                0.5f * (views[0].pose.position.x + views[1].pose.position.x),
                0.5f * (views[0].pose.position.y + views[1].pose.position.y),
                0.5f * (views[0].pose.position.z + views[1].pose.position.z)
            };
            Quat hq = {views[0].pose.orientation.x, views[0].pose.orientation.y, views[0].pose.orientation.z, views[0].pose.orientation.w};
            Vec3 fwd = quat_rotate(hq, v3(0, 0, -1));
            headYawRad = std::atan2(-fwd.x, -fwd.z);
            headPitchRad = std::asin(std::max(-0.99f, std::min(0.99f, fwd.y)));
        }
        Quat headYawQuat = quat_from_euler_yx(headYawRad, 0.0f);

        // 4. Sync Controller & Bare-Hand Gesture Actions, Raycast Panels / 3D Sand Table & Dispatch Multi-Touch Input
        const XrActiveActionSet aas{actionSet, XR_NULL_PATH};
        XrActionsSyncInfo asi{XR_TYPE_ACTIONS_SYNC_INFO};
        asi.countActiveActionSets = 1;
        asi.activeActionSets = &aas;
        xrSyncActions(session, &asi);

        bool handValid[2] = {false, false};
        bool isBareHand[2] = {false, false};
        bool handMeshRenderable[2] = {false, false};
        Vec3 handOrig[2] = {{0,0,0}, {0,0,0}};
        Vec3 handDir[2] = {{0,0,-1}, {0,0,-1}};
        Vec3 handManipAnchor[2] = {{0,0,0}, {0,0,0}};
        float triggerVal[2] = {0.0f, 0.0f};
        float squeezeVal[2] = {0.0f, 0.0f};
        XrVector2f stickVal[2] = {{0,0}, {0,0}};

        Vec3 handJointPos[2][XR_HAND_JOINT_COUNT_EXT];
        bool handJointValid[2][XR_HAND_JOINT_COUNT_EXT];
        float handBonesFlat[2][XR_HAND_JOINT_COUNT_EXT * 16];
        std::memset(handJointValid, 0, sizeof(handJointValid));

        for (int h = 0; h < 2; ++h) {
            for (int j = 0; j < XR_HAND_JOINT_COUNT_EXT; ++j) {
                Mat4 id = mat4_identity();
                std::memcpy(&handBonesFlat[h][j * 16], id.m, 16 * sizeof(float));
            }
            // 4a. Physical Touch Controller / OpenXR Action Pose
            XrSpaceLocation loc{XR_TYPE_SPACE_LOCATION};
            if (XR_SUCCEEDED(xrLocateSpace(handAimSpaces[h], localSpace, frameState.predictedDisplayTime, &loc))) {
                if (loc.locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) {
                    handValid[h] = true;
                    handOrig[h] = {loc.pose.position.x, loc.pose.position.y, loc.pose.position.z};
                    Quat q = {loc.pose.orientation.x, loc.pose.orientation.y, loc.pose.orientation.z, loc.pose.orientation.w};
                    handDir[h] = v3_norm(quat_rotate(q, v3(0, 0, -1)));
                    handManipAnchor[h] = handOrig[h];
                }
            }
            XrActionStateGetInfo gi{XR_TYPE_ACTION_STATE_GET_INFO};
            gi.subactionPath = handPaths[h];
            XrActionStateFloat tf{XR_TYPE_ACTION_STATE_FLOAT};
            gi.action = actTrigger;
            if (XR_SUCCEEDED(xrGetActionStateFloat(session, &gi, &tf))) triggerVal[h] = tf.currentState;
            XrActionStateFloat sf{XR_TYPE_ACTION_STATE_FLOAT};
            gi.action = actSqueeze;
            if (XR_SUCCEEDED(xrGetActionStateFloat(session, &gi, &sf))) squeezeVal[h] = sf.currentState;
            XrActionStateVector2f vf{XR_TYPE_ACTION_STATE_VECTOR2F};
            gi.action = actThumbstick;
            if (XR_SUCCEEDED(xrGetActionStateVector2f(session, &gi, &vf))) stickVal[h] = vf.currentState;

            // 4b. Meta Quest 3 Bare-Hand Tracking + True Hand Scale + System Pinch Aim
            if (handTrackers[h] != XR_NULL_HANDLE && pfnLocateHandJoints) {
                XrHandTrackingScaleFB scaleState{XR_TYPE_HAND_TRACKING_SCALE_FB};
                scaleState.overrideHandScale = XR_FALSE;
                scaleState.overrideValueInput = 1.0f;

                XrHandTrackingAimStateFB aimState{XR_TYPE_HAND_TRACKING_AIM_STATE_FB};
                aimState.next = supportFbHandMesh ? &scaleState : nullptr;

                XrHandJointLocationEXT jLocs[XR_HAND_JOINT_COUNT_EXT];
                XrHandJointLocationsEXT locations{XR_TYPE_HAND_JOINT_LOCATIONS_EXT};
                locations.next = supportFbHandAim ? (void*)&aimState : (supportFbHandMesh ? (void*)&scaleState : nullptr);
                locations.jointCount = XR_HAND_JOINT_COUNT_EXT;
                locations.jointLocations = jLocs;

                XrHandJointsLocateInfoEXT locateInfo{XR_TYPE_HAND_JOINTS_LOCATE_INFO_EXT};
                locateInfo.baseSpace = localSpace;
                locateInfo.time = frameState.predictedDisplayTime;

                if (XR_SUCCEEDED(pfnLocateHandJoints(handTrackers[h], &locateInfo, &locations)) && locations.isActive) {
                    const XrSpaceLocationFlags reqTrackedFlags =
                        XR_SPACE_LOCATION_POSITION_VALID_BIT |
                        XR_SPACE_LOCATION_ORIENTATION_VALID_BIT |
                        XR_SPACE_LOCATION_POSITION_TRACKED_BIT |
                        XR_SPACE_LOCATION_ORIENTATION_TRACKED_BIT;
                    bool wristTracked = (jLocs[XR_HAND_JOINT_WRIST_EXT].locationFlags & reqTrackedFlags) == reqTrackedFlags;
                    bool palmTracked  = (jLocs[XR_HAND_JOINT_PALM_EXT].locationFlags & reqTrackedFlags) == reqTrackedFlags;
                    Vec3 wristPosCheck = {
                        jLocs[XR_HAND_JOINT_WRIST_EXT].pose.position.x,
                        jLocs[XR_HAND_JOINT_WRIST_EXT].pose.position.y,
                        jLocs[XR_HAND_JOINT_WRIST_EXT].pose.position.z
                    };
                    bool outsideHeadset = v3_len(v3_sub(wristPosCheck, headCenter)) >= 0.135f;

                    if (wristTracked && palmTracked && outsideHeadset) {
                        isBareHand[h] = true;
                        float handScale = 1.0f;
                        if (supportFbHandMesh) {
                            if (scaleState.currentOutput > 0.45f && scaleState.currentOutput < 1.85f) {
                                handScale = scaleState.currentOutput;
                            } else if (scaleState.sensorOutput > 0.45f && scaleState.sensorOutput < 1.85f) {
                                handScale = scaleState.sensorOutput;
                            }
                        }
                        Quat qWrist = {
                            jLocs[XR_HAND_JOINT_WRIST_EXT].pose.orientation.x,
                            jLocs[XR_HAND_JOINT_WRIST_EXT].pose.orientation.y,
                            jLocs[XR_HAND_JOINT_WRIST_EXT].pose.orientation.z,
                            jLocs[XR_HAND_JOINT_WRIST_EXT].pose.orientation.w
                        };
                        Mat4 fallbackWristSkin = handMeshes[h].valid
                            ? mat4_mul(mat4_from_trs(wristPosCheck, qWrist, handScale), handMeshes[h].invBind[XR_HAND_JOINT_WRIST_EXT])
                            : mat4_identity();
                        int validBoneCount = 0;
                        for (int j = 0; j < XR_HAND_JOINT_COUNT_EXT; ++j) {
                            // Never leave any bone at mat4_identity() (which projects vertices to head origin 0,0,0!)
                            std::memcpy(&handBonesFlat[h][j * 16], fallbackWristSkin.m, 16 * sizeof(float));
                            if (jLocs[j].locationFlags & XR_SPACE_LOCATION_POSITION_VALID_BIT) {
                                handJointValid[h][j] = true;
                                handJointPos[h][j] = {
                                    jLocs[j].pose.position.x,
                                    jLocs[j].pose.position.y,
                                    jLocs[j].pose.position.z
                                };
                                if ((jLocs[j].locationFlags & XR_SPACE_LOCATION_ORIENTATION_VALID_BIT) && handMeshes[h].valid) {
                                    Quat qj = {
                                        jLocs[j].pose.orientation.x,
                                        jLocs[j].pose.orientation.y,
                                        jLocs[j].pose.orientation.z,
                                        jLocs[j].pose.orientation.w
                                    };
                                    Mat4 liveM = mat4_from_trs(handJointPos[h][j], qj, handScale);
                                    Mat4 skinM = mat4_mul(liveM, handMeshes[h].invBind[j]);
                                    std::memcpy(&handBonesFlat[h][j * 16], skinM.m, 16 * sizeof(float));
                                    validBoneCount++;
                                }
                            }
                        }
                        handMeshRenderable[h] = handMeshes[h].valid && (validBoneCount >= 22);
                    } else {
                        // Hand lost camera tracking or dropped out of view — suppress stale action-space ray & ghost hand!
                        handValid[h] = false;
                        isBareHand[h] = false;
                        handMeshRenderable[h] = false;
                        smoothRayInit[h] = false;
                    }

                    if (isBareHand[h]) {
                    bool sysGesture = supportFbHandAim && ((aimState.status & XR_HAND_TRACKING_AIM_SYSTEM_GESTURE_BIT_FB) != 0);
                    Vec3 rawOrig = handOrig[h];
                    Vec3 rawDir = handDir[h];
                    float rawPinch = 0.0f;
                    float rawGrab = 0.0f;
                    bool gotHandPose = false;

                    if (supportFbHandAim && (aimState.status & XR_HAND_TRACKING_AIM_VALID_BIT_FB)) {
                        rawOrig = {aimState.aimPose.position.x, aimState.aimPose.position.y, aimState.aimPose.position.z};
                        Quat q = {aimState.aimPose.orientation.x, aimState.aimPose.orientation.y, aimState.aimPose.orientation.z, aimState.aimPose.orientation.w};
                        rawDir = v3_norm(quat_rotate(q, v3(0, 0, -1)));
                        rawPinch = aimState.pinchStrengthIndex;
                        if (aimState.status & XR_HAND_TRACKING_AIM_INDEX_PINCHING_BIT_FB) {
                            rawPinch = std::max(rawPinch, 0.86f);
                        }
                        // Middle-pinch reserved ONLY for explicit 1-hand UI panel wheel scrolling (never accidental table grab!)
                        rawGrab = aimState.pinchStrengthMiddle;
                        gotHandPose = true;
                    }

                    // Geometric Thumb-Index Pinch & Shoulder Ray Fallback
                    if (handJointValid[h][XR_HAND_JOINT_THUMB_TIP_EXT] && handJointValid[h][XR_HAND_JOINT_INDEX_TIP_EXT]) {
                        Vec3 thumbTip = handJointPos[h][XR_HAND_JOINT_THUMB_TIP_EXT];
                        Vec3 indexTip = handJointPos[h][XR_HAND_JOINT_INDEX_TIP_EXT];
                        Vec3 pinchMid = v3_scale(v3_add(thumbTip, indexTip), 0.5f);
                        handManipAnchor[h] = pinchMid;
                        float pinchDist = v3_len(v3_sub(thumbTip, indexTip));
                        float geomPinch = std::max(0.0f, std::min(1.0f, (0.038f - pinchDist) / 0.020f));
                        rawPinch = std::max(rawPinch, geomPinch);

                        if (!gotHandPose) {
                            Vec3 shoulder = v3_add(headCenter, quat_rotate(headYawQuat, v3(h == 0 ? -0.14f : 0.14f, -0.17f, -0.04f)));
                            rawOrig = pinchMid;
                            rawDir = v3_norm(v3_sub(pinchMid, shoulder));
                            gotHandPose = true;
                        }
                    } else if (handJointValid[h][XR_HAND_JOINT_PALM_EXT]) {
                        handManipAnchor[h] = handJointPos[h][XR_HAND_JOINT_PALM_EXT];
                    }

                    if (gotHandPose) {
                        if (!smoothRayInit[h]) {
                            smoothHandOrig[h] = rawOrig;
                            smoothHandDir[h] = rawDir;
                            smoothRayInit[h] = true;
                        } else {
                            // Freeze pre-pinch micro-tilt while fingers close (0.20..0.80) so buttons click cleanly!
                            float dirAlpha = (!prevTrigState[h] && rawPinch > 0.20f && rawPinch < 0.80f) ? 0.10f : 0.45f;
                            smoothHandOrig[h] = v3_add(v3_scale(smoothHandOrig[h], 0.45f), v3_scale(rawOrig, 0.55f));
                            smoothHandDir[h] = v3_norm(v3_add(v3_scale(smoothHandDir[h], 1.0f - dirAlpha), v3_scale(rawDir, dirAlpha)));
                        }
                        handValid[h] = true;
                        handOrig[h] = smoothHandOrig[h];
                        handDir[h] = smoothHandDir[h];
                        triggerVal[h] = sysGesture ? 0.0f : rawPinch;
                        squeezeVal[h] = sysGesture ? 0.0f : rawGrab;
                    }
                    }
                } else {
                    smoothRayInit[h] = false;
                }
            }
        }

        // Hysteresis states for Primary Pinch/Trigger & Secondary Middle-Pinch/Grip
        bool trigDown[2] = {false, false};
        bool grabDown[2] = {false, false};
        for (int h = 0; h < 2; ++h) {
            if (!handValid[h]) {
                prevTrigState[h] = false;
                prevGrabState[h] = false;
                pinchStartedOnTable[h] = false;
                pinchStartedOnPanel[h] = false;
                continue;
            }
            // Deliberate 0.74 pinch threshold on bare hands prevents accidental half-closed finger triggers
            float tOn = isBareHand[h] ? 0.74f : 0.54f;
            float tOff = isBareHand[h] ? 0.45f : 0.36f;
            trigDown[h] = prevTrigState[h] ? (triggerVal[h] > tOff) : (triggerVal[h] >= tOn);

            float gOn = isBareHand[h] ? 0.76f : 0.62f;
            float gOff = 0.44f;
            grabDown[h] = prevGrabState[h] ? (squeezeVal[h] > gOff) : (squeezeVal[h] >= gOn);

            if (trigDown[h] || triggerVal[h] > 0.38f) activePointerHand = h;
        }

        // Raycast BOTH hands against Panels & 3D Sand Table (+ Direct Index-Fingertip Near-Field Poke!)
        const float CYL_RADIUS = 1.66f;
        const float CYL_ANGLE = 1.54f; // ~88.2° curved 180-style wide console
        const float CYL_ASPECT = float(UI_W) / float(UI_H);
        const Vec3 CYL_CENTER = {0.0f, -0.03f, 0.0f};

        Vec3 laserEnd[2] = {{0,0,-2}, {0,0,-2}};
        Vec3 handHitNormal[2] = {{0,0,1}, {0,0,1}};
        bool handPokedPanel[2] = {false, false};
        bool laserHitValid[2] = {false, false};
        bool handHitPanel[2] = {false, false};
        bool handHitTerrain[2] = {false, false};
        float handHitPx[2] = {-1.0f, -1.0f};
        float handHitPy[2] = {-1.0f, -1.0f};
        float handHitWx[2] = {0.0f, 0.0f};
        float handHitWy[2] = {0.0f, 0.0f};

        for (int h = 0; h < 2; ++h) {
            if (!handValid[h]) continue;
            float bestT = 2.8f;
            bool pokedPanel = false;

            // Check Direct Index-Fingertip Near-Field Poke on floating UI panels (< 4.2 cm from panel surface)
            if (isBareHand[h] && handJointValid[h][XR_HAND_JOINT_INDEX_TIP_EXT]) {
                Vec3 tip = handJointPos[h][XR_HAND_JOINT_INDEX_TIP_EXT];
                if (!showFullCylinder && is3dTable) {
                    auto tryPokeQuad = [&](const SpatialPanelSpec& pnl) -> bool {
                        Vec3 local = quat_rotate(quat_conj(pnl.rot), v3_sub(tip, pnl.pos));
                        if (std::fabs(local.x) <= pnl.worldW * 0.5f &&
                            std::fabs(local.y) <= pnl.worldH * 0.5f &&
                            local.z >= -0.038f && local.z <= 0.042f) {
                            float u = (local.x + pnl.worldW * 0.5f) / pnl.worldW;
                            float vTop = (pnl.worldH * 0.5f - local.y) / pnl.worldH;
                            float gu = pnl.u0 + u * (pnl.u1 - pnl.u0);
                            float gv = pnl.vTop0 + vTop * (pnl.vTop1 - pnl.vTop0);
                            handHitPanel[h] = true;
                            handHitPx[h] = gu * UI_W;
                            handHitPy[h] = gv * UI_H;
                            handHitNormal[h] = quat_rotate(pnl.rot, v3(0, 0, 1));
                            laserEnd[h] = tip;
                            laserHitValid[h] = true;
                            pokedPanel = true;
                            if (local.z <= 0.015f) trigDown[h] = true;
                            activePointerHand = h;
                            return true;
                        }
                        return false;
                    };
                    if (!(showCenter3dModal && tryPokeQuad(centerModalPanel3d))) {
                        for (int p = 0; p < 5; ++p) {
                            if (tryPokeQuad(panels3d[p])) break;
                        }
                    }
                } else if (supportCylinder) {
                    float cylH = (CYL_RADIUS * CYL_ANGLE) / CYL_ASPECT;
                    float dx = tip.x - CYL_CENTER.x;
                    float dy = tip.y - CYL_CENTER.y;
                    float dz = tip.z - CYL_CENTER.z;
                    float rHoriz = std::hypot(dx, dz);
                    if (dz < 0.0f && std::fabs(rHoriz - CYL_RADIUS) <= 0.045f && std::fabs(dy) <= cylH * 0.5f) {
                        float theta = std::atan2(dx, -dz);
                        if (std::fabs(theta) <= CYL_ANGLE * 0.5f) {
                            handHitPanel[h] = true;
                            handHitPx[h] = ((theta + CYL_ANGLE * 0.5f) / CYL_ANGLE) * UI_W;
                            handHitPy[h] = ((cylH * 0.5f - dy) / cylH) * UI_H;
                            handHitNormal[h] = v3_norm(v3(-dx, 0.0f, -dz));
                            laserEnd[h] = tip;
                            laserHitValid[h] = true;
                            pokedPanel = true;
                            if (rHoriz >= CYL_RADIUS - 0.015f) trigDown[h] = true;
                            activePointerHand = h;
                        }
                    }
                }
            }
            handPokedPanel[h] = pokedPanel;

            if (!pokedPanel) {
                if (!showFullCylinder && is3dTable) {
                    auto tryRayQuad = [&](const SpatialPanelSpec& pnl) {
                        float t, u, vTop;
                        if (raycastQuadPanel(handOrig[h], handDir[h], pnl.pos, pnl.rot, pnl.worldW, pnl.worldH, t, u, vTop)) {
                            if (t < bestT) {
                                bestT = t;
                                handHitPanel[h] = true;
                                handHitTerrain[h] = false;
                                handHitNormal[h] = quat_rotate(pnl.rot, v3(0, 0, 1));
                                float gu = pnl.u0 + u * (pnl.u1 - pnl.u0);
                                float gv = pnl.vTop0 + vTop * (pnl.vTop1 - pnl.vTop0);
                                handHitPx[h] = gu * UI_W;
                                handHitPy[h] = gv * UI_H;
                            }
                        }
                    };
                    if (showCenter3dModal) {
                        tryRayQuad(centerModalPanel3d);
                    }
                    for (int p = 0; p < 5; ++p) {
                        tryRayQuad(panels3d[p]);
                    }
                    float tTer, wx, wy;
                    Vec3 terPt;
                    if (!showCenter3dModal && raycastSandTableTerrain(handOrig[h], handDir[h], tTer, wx, wy, terPt)) {
                        if (tTer < bestT) {
                            bestT = tTer;
                            handHitPanel[h] = false;
                            handHitTerrain[h] = true;
                            handHitNormal[h] = v3(0.0f, 1.0f, 0.0f);
                            handHitWx[h] = wx;
                            handHitWy[h] = wy;
                            laserEnd[h] = terPt;
                        }
                    }
                } else {
                    float t, u, vTop;
                    if (supportCylinder) {
                        if (raycastCurvedCylinder(handOrig[h], handDir[h], CYL_CENTER, CYL_RADIUS, CYL_ANGLE, CYL_ASPECT, t, u, vTop)) {
                            bestT = t;
                            handHitPanel[h] = true;
                            handHitPx[h] = u * UI_W;
                            handHitPy[h] = vTop * UI_H;
                            Vec3 hp = v3_add(handOrig[h], v3_scale(handDir[h], t));
                            handHitNormal[h] = v3_norm(v3(CYL_CENTER.x - hp.x, 0.0f, CYL_CENTER.z - hp.z));
                        }
                    } else {
                        if (raycastQuadPanel(handOrig[h], handDir[h], v3(0, -0.03f, -1.55f), {0,0,0,1}, 2.40f, 0.90f, t, u, vTop)) {
                            bestT = t;
                            handHitPanel[h] = true;
                            handHitPx[h] = u * UI_W;
                            handHitPy[h] = vTop * UI_H;
                            handHitNormal[h] = v3(0.0f, 0.0f, 1.0f);
                        }
                    }
                }
                if (!handHitTerrain[h]) {
                    laserEnd[h] = v3_add(handOrig[h], v3_scale(handDir[h], bestT));
                }
                laserHitValid[h] = handHitPanel[h] || handHitTerrain[h];
            }
        }

        // Snapshot local commander's table-relative 6DoF head, gloved hands & terrain aim for live coalition teammate sync
        {
            Quat invTblRot = quat_conj(quat_from_euler_yx(gTableYawRad, 0.0f));
            float invTblSc = 1.0f / std::max(0.10f, gTableScale);
            auto toTblLocal = [&](Vec3 wp) -> Vec3 {
                return v3_scale(quat_rotate(invTblRot, v3_sub(wp, gTablePos)), invTblSc);
            };
            Vec3 hL = toTblLocal(headCenter);
            Vec3 lL = handValid[0] ? toTblLocal(handManipAnchor[0]) : v3(0, 0, 0);
            Vec3 rL = handValid[1] ? toTblLocal(handManipAnchor[1]) : v3(0, 0, 0);
            int aimH = (handValid[activePointerHand] && handHitTerrain[activePointerHand])
                ? activePointerHand
                : ((handValid[1] && handHitTerrain[1]) ? 1 : ((handValid[0] && handHitTerrain[0]) ? 0 : -1));

            std::lock_guard<std::mutex> lk(gSceneMutex);
            gLatestLocalPose[0] = (locatedViews >= 2) ? 1.0f : 0.0f;
            gLatestLocalPose[1] = hL.x;
            gLatestLocalPose[2] = hL.y;
            gLatestLocalPose[3] = hL.z;
            gLatestLocalPose[4] = headYawRad - gTableYawRad;
            gLatestLocalPose[5] = headPitchRad;
            gLatestLocalPose[6] = handValid[0] ? 1.0f : 0.0f;
            gLatestLocalPose[7] = lL.x;
            gLatestLocalPose[8] = lL.y;
            gLatestLocalPose[9] = lL.z;
            gLatestLocalPose[10] = std::max(triggerVal[0], squeezeVal[0]);
            gLatestLocalPose[11] = handValid[1] ? 1.0f : 0.0f;
            gLatestLocalPose[12] = rL.x;
            gLatestLocalPose[13] = rL.y;
            gLatestLocalPose[14] = rL.z;
            gLatestLocalPose[15] = std::max(triggerVal[1], squeezeVal[1]);
            gLatestLocalPose[16] = (aimH >= 0) ? 1.0f : 0.0f;
            gLatestLocalPose[17] = (aimH >= 0) ? handHitWx[aimH] : 0.0f;
            gLatestLocalPose[18] = (aimH >= 0) ? handHitWy[aimH] : 0.0f;
        }

        // 2-Corner Physical Desk Calibration for Co-Located Same-Room Passthrough Multi-Headset Alignment
        int curAlignStep = gDeskAlignStep.load();
        if (is3dTable && curAlignStep > 0 && !gHasBlockingModal.load()) {
            for (int h = 0; h < 2; ++h) {
                if (handValid[h] && !handHitPanel[h] && trigDown[h] && !prevTrigState[h]) {
                    if (curAlignStep == 1) {
                        gDeskCornerFL = handManipAnchor[h];
                        gDeskAlignStep.store(2);
                        gestureConsumedTerrainTap[h] = true;
                        break;
                    } else if (curAlignStep == 2) {
                        Vec3 cornerFR = handManipAnchor[h];
                        float dx = cornerFR.x - gDeskCornerFL.x;
                        float dz = cornerFR.z - gDeskCornerFL.z;
                        float horizLen = std::hypot(dx, dz);
                        if (horizLen >= 0.25f) {
                            float clampedLen = std::max(0.50f, std::min(2.80f, horizLen));
                            Vec3 rightVec = {dx / horizLen, 0.0f, dz / horizLen};
                            Vec3 intoVec = v3_cross(v3(0.0f, 1.0f, 0.0f), rightVec);
                            Vec3 midFront = {
                                0.5f * (gDeskCornerFL.x + cornerFR.x),
                                0.5f * (gDeskCornerFL.y + cornerFR.y),
                                0.5f * (gDeskCornerFL.z + cornerFR.z)
                            };
                            gTableYawRad = std::atan2(-rightVec.z, rightVec.x);
                            gTableScale = clampedLen / TABLE_BASE_SIZE;
                            gTablePos = v3_add(midFront, v3_scale(intoVec, 0.5f * clampedLen));
                            gDeskAlignStep.store(0);
                            gestureConsumedTerrainTap[h] = true;
                            break;
                        }
                    }
                }
            }
        }

        // Latch WHERE each pinch started so casual hand gestures in empty air or on UI panels NEVER move/zoom the 3D table,
        // and record the exact table-local grab point for 2-hand pinch-to-zoom pivot anchoring!
        for (int h = 0; h < 2; ++h) {
            bool holdingNow = trigDown[h] || (!isBareHand[h] && grabDown[h]);
            bool wasHolding = prevTrigState[h] || (!isBareHand[h] && prevGrabState[h]);
            if (!holdingNow) {
                pinchStartedOnTable[h] = false;
                pinchStartedOnPanel[h] = false;
                gestureConsumedTerrainTap[h] = false;
            } else if (!wasHolding) {
                pinchStartedOnPanel[h] = handHitPanel[h];
                pinchStartedOnTable[h] = (!handHitPanel[h] && (handHitTerrain[h] || (!isBareHand[h] && grabDown[h])));
                if (pinchStartedOnTable[h]) {
                    Vec3 worldAnchor = handHitTerrain[h] ? laserEnd[h] : handManipAnchor[h];
                    Quat invTblRot = quat_conj(quat_from_euler_yx(gTableYawRad, 0.0f));
                    Vec3 loc = v3_scale(quat_rotate(invTblRot, v3_sub(worldAnchor, gTablePos)), 1.0f / std::max(0.10f, gTableScale));
                    float halfLim = TABLE_BASE_SIZE * 0.5f;
                    loc.x = std::max(-halfLim, std::min(halfLim, loc.x));
                    loc.z = std::max(-halfLim, std::min(halfLim, loc.z));
                    handGrabTableLocal[h] = loc;
                }
            }
        }

        // 3D Sand-Table Stabilized Manipulation:
        // - Requires pinch to EXPLICITLY START while aiming directly at the 3D Sand Table (`pinchStartedOnTable[h]`),
        //   or physical Touch Controller Grip (`!isBareHand[h] && grabDown[h]`).
        // - Deadzones (3.8cm pan, 4.2cm zoom, 16° rotation) + horizontal Y-lock + exponential smoothing prevent all jitter!
        if (is3dTable && !gHasBlockingModal.load()) {
            auto hasTableHold = [&](int h) {
                if (!handValid[h] || pinchStartedOnPanel[h] || panelTouchDown[h]) return false;
                if (!isBareHand[h] && grabDown[h] && !handHitPanel[h]) return true;
                return trigDown[h] && pinchStartedOnTable[h];
            };
            bool hold0 = hasTableHold(0);
            bool hold1 = hasTableHold(1);

            if (hold0 && hold1) {
                gestureConsumedTerrainTap[0] = true;
                gestureConsumedTerrainTap[1] = true;
                float dist = std::max(0.08f, v3_len(v3_sub(handManipAnchor[0], handManipAnchor[1])));
                Vec3 mid = v3_scale(v3_add(handManipAnchor[0], handManipAnchor[1]), 0.5f);
                float ang = std::atan2(handManipAnchor[1].z - handManipAnchor[0].z, handManipAnchor[1].x - handManipAnchor[0].x);

                if (!twoHandActive) {
                    twoHandActive = true;
                    twoHandScaleUnlocked = false;
                    twoHandPanUnlocked = false;
                    twoHandRotUnlocked = false;
                    singleGrabHand = -1;
                    singleGrabUnlocked = false;
                    twoHandStartDist = dist;
                    twoHandStartMid = mid;
                    twoHandStartAngle = ang;
                    twoHandStartYaw = gTableYawRad;
                    twoHandSmoothPanLocal = {0.0f, 0.0f, 0.0f};

                    Quat invTblRot = quat_conj(quat_from_euler_yx(gTableYawRad, 0.0f));
                    float invTblSc = 1.0f / std::max(0.10f, gTableScale);
                    float halfLim = TABLE_BASE_SIZE * 0.5f;
                    for (int h = 0; h < 2; ++h) {
                        if (handHitTerrain[h]) {
                            Vec3 loc = v3_scale(quat_rotate(invTblRot, v3_sub(laserEnd[h], gTablePos)), invTblSc);
                            loc.x = std::max(-halfLim, std::min(halfLim, loc.x));
                            loc.z = std::max(-halfLim, std::min(halfLim, loc.z));
                            handGrabTableLocal[h] = loc;
                        }
                    }
                    twoHandPivotLocal = {
                        0.5f * (handGrabTableLocal[0].x + handGrabTableLocal[1].x),
                        0.0f,
                        0.5f * (handGrabTableLocal[0].z + handGrabTableLocal[1].z)
                    };

                    std::lock_guard<std::mutex> lk(gSceneMutex);
                    float minWx, maxWx, minWy, maxWy, vW, vH;
                    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
                    float sc0 = std::max(1e-7f, getTerrainScaleLocked());
                    twoHandStartScale = gViewZoomFactor;
                    twoHandPivotWx = gViewCenterWx + twoHandPivotLocal.x / sc0;
                    twoHandPivotWy = gViewCenterWy - twoHandPivotLocal.z / sc0;
                    twoHandStartTablePos = gTablePos;
                } else {
                    std::lock_guard<std::mutex> lk(gSceneMutex);
                    Vec3 midDelta = v3_sub(mid, twoHandStartMid);
                    bool physicalGrip = (!isBareHand[0] && grabDown[0]) || (!isBareHand[1] && grabDown[1]);
                    bool mapWindowMoved = false;

                    // 1. Continuous Sliding-Window Map Zoom anchored to the exact midpoint of the 2-Hand Grab!
                    if (!twoHandScaleUnlocked) {
                        if (std::fabs(dist - twoHandStartDist) >= 0.036f) {
                            twoHandScaleUnlocked = true;
                            twoHandStartDist = dist;
                            twoHandStartScale = gViewZoomFactor;
                            float minWx, maxWx, minWy, maxWy, vW, vH;
                            getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
                            float scCur = std::max(1e-7f, getTerrainScaleLocked());
                            twoHandPivotLocal = {
                                twoHandPivotLocal.x + twoHandSmoothPanLocal.x,
                                0.0f,
                                twoHandPivotLocal.z + twoHandSmoothPanLocal.z
                            };
                            twoHandSmoothPanLocal = {0.0f, 0.0f, 0.0f};
                            twoHandStartMid = mid;
                            midDelta = {0.0f, 0.0f, 0.0f};
                            twoHandPivotWx = gViewCenterWx + twoHandPivotLocal.x / scCur;
                            twoHandPivotWy = gViewCenterWy - twoHandPivotLocal.z / scCur;
                        }
                    } else {
                        float targetZoom = std::max(1.0f, std::min(36.0f, twoHandStartScale * (dist / twoHandStartDist)));
                        if (std::fabs(targetZoom - gViewZoomFactor) > 0.002f) {
                            gViewZoomFactor += (targetZoom - gViewZoomFactor) * 0.32f;
                            mapWindowMoved = true;
                        }
                    }

                    // 2. Physical Desk Reposition (if Touch Controller Grip held) OR Unified 2-Hand Map Pan + Pivot Anchor!
                    if (physicalGrip) {
                        if (!twoHandPanUnlocked) {
                            if (std::hypot(midDelta.x, midDelta.z) >= 0.040f || std::fabs(midDelta.y) >= 0.060f) {
                                twoHandPanUnlocked = true;
                                twoHandStartMid = mid;
                                twoHandStartTablePos = gTablePos;
                            }
                        } else {
                            float dy = (std::fabs(midDelta.y) < 0.050f) ? 0.0f : (midDelta.y - std::copysign(0.050f, midDelta.y));
                            Vec3 targetPos = {twoHandStartTablePos.x + midDelta.x, twoHandStartTablePos.y + dy, twoHandStartTablePos.z + midDelta.z};
                            gTablePos = v3_add(v3_scale(gTablePos, 0.72f), v3_scale(targetPos, 0.28f));
                        }
                    } else {
                        if (!twoHandPanUnlocked) {
                            if (std::hypot(midDelta.x, midDelta.z) >= 0.032f) {
                                twoHandPanUnlocked = true;
                                twoHandStartMid = mid;
                                midDelta = {0.0f, 0.0f, 0.0f};
                            }
                        }
                        if (twoHandPanUnlocked) {
                            Quat invRot = quat_conj(quat_from_euler_yx(gTableYawRad, 0.0f));
                            Vec3 targetPanLocal = v3_scale(quat_rotate(invRot, midDelta), 1.0f / std::max(0.10f, gTableScale));
                            twoHandSmoothPanLocal = v3_add(v3_scale(twoHandSmoothPanLocal, 0.68f), v3_scale(targetPanLocal, 0.32f));
                            mapWindowMoved = true;
                        }
                    }

                    if (mapWindowMoved && gViewZoomFactor > 1.001f) {
                        float fullW = std::max(1.0f, (gGridW - 1) * gCellSizeM);
                        float fullH = std::max(1.0f, (gGridH - 1) * gCellSizeM);
                        float zf = std::max(1.0f, std::min(36.0f, gViewZoomFactor));
                        float nextSpanW = fullW / zf;
                        float nextSpanH = fullH / zf;
                        float scNew = TABLE_BASE_SIZE / std::max(1.0f, std::max(nextSpanW, nextSpanH));
                        Vec3 desiredLocal = {
                            twoHandPivotLocal.x + twoHandSmoothPanLocal.x,
                            0.0f,
                            twoHandPivotLocal.z + twoHandSmoothPanLocal.z
                        };
                        gViewCenterWx = twoHandPivotWx - desiredLocal.x / scNew;
                        gViewCenterWy = twoHandPivotWy + desiredLocal.z / scNew;
                        float d0, d1, d2, d3, d4, d5;
                        getActiveViewBoundsLocked(d0, d1, d2, d3, d4, d5);
                        gTerrainMeshDirty = true;
                        gBuildingsMeshDirty = true;
                    } else if (mapWindowMoved) {
                        gTerrainMeshDirty = true;
                        gBuildingsMeshDirty = true;
                    }

                    // 3. Twist Rotation Deadzone (16° = 0.28 rad so zooming in place never twists the map!)
                    float dAng = ang - twoHandStartAngle;
                    while (dAng > 3.14159f) dAng -= 6.28318f;
                    while (dAng < -3.14159f) dAng += 6.28318f;
                    if (!twoHandRotUnlocked) {
                        if (std::fabs(dAng) >= 0.28f) {
                            twoHandRotUnlocked = true;
                            twoHandStartAngle = ang;
                            twoHandStartYaw = gTableYawRad;
                        }
                    } else {
                        float targetYaw = twoHandStartYaw - dAng;
                        float yDiff = targetYaw - gTableYawRad;
                        while (yDiff > 3.14159f) yDiff -= 6.28318f;
                        while (yDiff < -3.14159f) yDiff += 6.28318f;
                        gTableYawRad += yDiff * 0.28f;
                    }
                }
            } else {
                twoHandActive = false;
                auto wantsSingleTableGrab = [&](int h) {
                    if (!hasTableHold(h)) return false;
                    if (!isBareHand[h] && grabDown[h]) return true;
                    return !gOrderArmed.load();
                };
                int gh = wantsSingleTableGrab(1) ? 1 : (wantsSingleTableGrab(0) ? 0 : -1);
                if (gh >= 0) {
                    bool physicalGrip1 = (!isBareHand[gh] && grabDown[gh]);
                    if (singleGrabHand != gh) {
                        singleGrabHand = gh;
                        singleGrabUnlocked = false;
                        singleGrabStartHand = handManipAnchor[gh];
                        if (physicalGrip1 || gViewZoomFactor <= 1.02f) {
                            singleGrabStartTablePos = gTablePos;
                        } else {
                            std::lock_guard<std::mutex> lk(gSceneMutex);
                            float minWx, maxWx, minWy, maxWy, vW, vH;
                            getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
                            singleGrabStartTablePos = {gViewCenterWx, 0.0f, gViewCenterWy};
                        }
                    } else {
                        Vec3 d = v3_sub(handManipAnchor[gh], singleGrabStartHand);
                        if (!singleGrabUnlocked) {
                            if (std::hypot(d.x, d.z) >= 0.035f || (physicalGrip1 && std::fabs(d.y) >= 0.060f)) {
                                singleGrabUnlocked = true;
                                singleGrabStartHand = handManipAnchor[gh];
                                if (physicalGrip1 || gViewZoomFactor <= 1.02f) {
                                    singleGrabStartTablePos = gTablePos;
                                } else {
                                    std::lock_guard<std::mutex> lk(gSceneMutex);
                                    float minWx, maxWx, minWy, maxWy, vW, vH;
                                    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
                                    singleGrabStartTablePos = {gViewCenterWx, 0.0f, gViewCenterWy};
                                }
                            }
                        } else if (physicalGrip1 || gViewZoomFactor <= 1.02f) {
                            float dy = (std::fabs(d.y) < 0.048f) ? 0.0f : (d.y - std::copysign(0.048f, d.y));
                            Vec3 targetPos = {singleGrabStartTablePos.x + d.x, singleGrabStartTablePos.y + dy, singleGrabStartTablePos.z + d.z};
                            gTablePos = v3_add(v3_scale(gTablePos, 0.70f), v3_scale(targetPos, 0.30f));
                        } else {
                            // Smooth 1-hand map pan inside the fixed brass bezel!
                            std::lock_guard<std::mutex> lk(gSceneMutex);
                            Quat invRot = quat_conj(quat_from_euler_yx(gTableYawRad, 0.0f));
                            Vec3 locD = quat_rotate(invRot, d);
                            float sc = std::max(1e-7f, getTerrainScaleLocked() * gTableScale);
                            gViewCenterWx = singleGrabStartTablePos.x - locD.x / sc;
                            gViewCenterWy = singleGrabStartTablePos.z + locD.z / sc;
                            gTerrainMeshDirty = true;
                            gBuildingsMeshDirty = true;
                        }
                    }
                } else {
                    singleGrabHand = -1;
                    singleGrabUnlocked = false;
                }
            }

            // 1-Hand Armed Order Tap on 3D Terrain + Controller Thumbstick Table Controls
            for (int h = 0; h < 2; ++h) {
                if (handHitTerrain[h] && gOrderArmed.load() && !twoHandActive && !gestureConsumedTerrainTap[h]) {
                    if (trigDown[h] && !prevTrigState[h] && gActivityGlobal && gMidOnTerrainTap) {
                        env->CallVoidMethod(gActivityGlobal, gMidOnTerrainTap, handHitWx[h], handHitWy[h]);
                    }
                }
            }
            if (!handHitPanel[0] && std::fabs(stickVal[0].x) > 0.22f) gTablePos.x -= stickVal[0].x * 0.015f;
            if (!handHitPanel[0] && std::fabs(stickVal[0].y) > 0.22f) gTablePos.z += stickVal[0].y * 0.015f;
            if (!handHitPanel[1] && std::fabs(stickVal[1].y) > 0.22f) gTableScale = std::max(0.42f, std::min(2.85f, gTableScale * (1.0f + stickVal[1].y * 0.016f)));
            if (!handHitPanel[1] && std::fabs(stickVal[1].x) > 0.22f) gTableYawRad -= stickVal[1].x * 0.022f;
        } else {
            twoHandActive = false;
            singleGrabHand = -1;
            singleGrabUnlocked = false;
        }

        // Dispatch 1-Hand & 2-Hand Multi-Touch Panel Events (only for pinches that STARTED on a UI Panel!)
        if (gActivityGlobal && gMidDispatchMultiTouch) {
            bool wantPanelDown[2] = {false, false};
            for (int h = 0; h < 2; ++h) {
                if (panelTouchDown[h]) {
                    wantPanelDown[h] = handValid[h] && trigDown[h];
                } else {
                    wantPanelDown[h] = handValid[h] && trigDown[h] && pinchStartedOnPanel[h] && handHitPanel[h];
                }
            }

            bool bothWantPanel = wantPanelDown[0] && wantPanelDown[1];
            for (int h = 0; h < 2; ++h) {
                if (wantPanelDown[h]) {
                    if (!panelTouchDown[h]) {
                        panelDownPx[h] = handHitPx[h];
                        panelDownPy[h] = handHitPy[h];
                        panelCurPx[h] = handHitPx[h];
                        panelCurPy[h] = handHitPy[h];
                        panelDragUnlocked[h] = bothWantPanel;
                    } else if (handHitPanel[h]) {
                        if (bothWantPanel) panelDragUnlocked[h] = true;
                        if (!panelDragUnlocked[h]) {
                            if (std::hypot(handHitPx[h] - panelDownPx[h], handHitPy[h] - panelDownPy[h]) > 20.0f) {
                                panelDragUnlocked[h] = true;
                            }
                        }
                        if (panelDragUnlocked[h]) {
                            panelCurPx[h] = handHitPx[h];
                            panelCurPy[h] = handHitPy[h];
                        }
                    }
                }
            }

            int prevCount = (panelTouchDown[0] ? 1 : 0) + (panelTouchDown[1] ? 1 : 0);
            int nextCount = (wantPanelDown[0] ? 1 : 0) + (wantPanelDown[1] ? 1 : 0);

            auto emitMt = [&](int action, int cnt, int id0, float x0, float y0, int id1, float x1, float y1) {
                env->CallVoidMethod(gActivityGlobal, gMidDispatchMultiTouch, action, cnt, id0, x0, y0, id1, x1, y1);
            };

            if (prevCount == 0 && nextCount == 1) {
                int h = wantPanelDown[0] ? 0 : 1;
                emitMt(0 /*ACTION_DOWN*/, 1, h, panelCurPx[h], panelCurPy[h], 0, 0, 0);
            } else if (prevCount == 0 && nextCount == 2) {
                emitMt(0 /*ACTION_DOWN*/, 1, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
                emitMt(5 | (1 << 8) /*ACTION_POINTER_DOWN(1)*/, 2, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
            } else if (prevCount == 1 && nextCount == 1) {
                int prevH = panelTouchDown[0] ? 0 : 1;
                int nextH = wantPanelDown[0] ? 0 : 1;
                if (prevH == nextH) {
                    if (panelDragUnlocked[nextH]) {
                        emitMt(2 /*ACTION_MOVE*/, 1, nextH, panelCurPx[nextH], panelCurPy[nextH], 0, 0, 0);
                    }
                } else {
                    emitMt(1 /*ACTION_UP*/, 1, prevH, panelCurPx[prevH], panelCurPy[prevH], 0, 0, 0);
                    emitMt(0 /*ACTION_DOWN*/, 1, nextH, panelCurPx[nextH], panelCurPy[nextH], 0, 0, 0);
                }
            } else if (prevCount == 1 && nextCount == 2) {
                int newIdx = panelTouchDown[0] ? 1 : 0; // In [id=0, id=1] array, index matches hand id!
                emitMt(5 | (newIdx << 8) /*ACTION_POINTER_DOWN(newIdx)*/, 2, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
            } else if (prevCount == 2 && nextCount == 2) {
                emitMt(2 /*ACTION_MOVE*/, 2, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
            } else if (prevCount == 2 && nextCount == 1) {
                int upIdx = !wantPanelDown[0] ? 0 : 1;
                emitMt(6 | (upIdx << 8) /*ACTION_POINTER_UP(upIdx)*/, 2, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
            } else if (prevCount == 2 && nextCount == 0) {
                emitMt(6 | (1 << 8) /*ACTION_POINTER_UP(1)*/, 2, 0, panelCurPx[0], panelCurPy[0], 1, panelCurPx[1], panelCurPy[1]);
                emitMt(1 /*ACTION_UP*/, 1, 0, panelCurPx[0], panelCurPy[0], 0, 0, 0);
            } else if (prevCount == 1 && nextCount == 0) {
                int prevH = panelTouchDown[0] ? 0 : 1;
                emitMt(1 /*ACTION_UP*/, 1, prevH, panelCurPx[prevH], panelCurPy[prevH], 0, 0, 0);
            }

            panelTouchDown[0] = wantPanelDown[0];
            panelTouchDown[1] = wantPanelDown[1];

            // Hover + Thumbstick Scroll + Bare-Hand 1-Hand Middle-Pinch Vertical Scroll/Zoom when not touching
            if (nextCount == 0) {
                if (handValid[activePointerHand] && handHitPanel[activePointerHand]) {
                    env->CallVoidMethod(gActivityGlobal, gMidDispatchHover, handHitPx[activePointerHand], handHitPy[activePointerHand]);
                }
                for (int h = 0; h < 2; ++h) {
                    if (!handValid[h] || !handHitPanel[h]) {
                        midScrollActive[h] = false;
                        continue;
                    }
                    if (std::fabs(stickVal[h].y) > 0.22f) {
                        env->CallVoidMethod(gActivityGlobal, gMidDispatchScroll, handHitPx[h], handHitPy[h], stickVal[h].y * 0.48f);
                    }
                    if (isBareHand[h] && grabDown[h]) {
                        float curY = handManipAnchor[h].y;
                        if (!midScrollActive[h]) {
                            midScrollActive[h] = true;
                            midScrollLastY[h] = curY;
                        } else {
                            float dy = curY - midScrollLastY[h];
                            if (std::fabs(dy) > 0.0035f) {
                                env->CallVoidMethod(gActivityGlobal, gMidDispatchScroll, handHitPx[h], handHitPy[h], dy * 32.0f);
                                midScrollLastY[h] = curY;
                            }
                        }
                    } else {
                        midScrollActive[h] = false;
                    }
                }
            } else {
                midScrollActive[0] = false;
                midScrollActive[1] = false;
            }
        }

        for (int h = 0; h < 2; ++h) {
            prevTrigState[h] = trigDown[h];
            prevGrabState[h] = grabDown[h];
        }

        // Build dynamic 3D geometry batch once per frame (plinth, echelon-clustered lit unit silhouettes, NATO billboards, kinetic weapon FX)
        std::vector<LitVert> litUnitVerts;
        std::vector<ColorVert> triVerts;
        std::vector<ColorVert> transTriVerts;
        std::vector<ColorVert> lineVerts;
        std::vector<BillboardVert> billboardVerts;
        Quat tableRot = quat_from_euler_yx(gTableYawRad, 0.0f);
        Mat4 tableModel = mat4_from_trs(gTablePos, tableRot, gTableScale);

        // Helper for oriented 3D glowing tracer bolts / shells / explosions / smoke puffs in table-local space
        auto appendOrientedTracer = [&](Vec3 pA, Vec3 pB, float radius, float r, float g, float b, float a) {
            Vec3 d = v3_sub(pB, pA);
            float len = v3_len(d);
            if (len < 1e-5f) return;
            Vec3 fwd = v3_scale(d, 1.0f / len);
            Vec3 upRef = (std::fabs(fwd.y) < 0.9f) ? v3(0, 1, 0) : v3(1, 0, 0);
            Vec3 rt = v3_norm(v3_cross(upRef, fwd));
            Vec3 up = v3_cross(fwd, rt);
            Vec3 mid = v3_scale(v3_add(pA, pB), 0.5f);
            // Crossed glowing ribbon/prism so tracer or shell is bright from every stereo angle
            Vec3 rOff = v3_scale(rt, radius);
            Vec3 uOff = v3_scale(up, radius);
            auto emitQ = [&](Vec3 c0, Vec3 c1, Vec3 c2, Vec3 c3, float a0, float a1) {
                triVerts.push_back({c0.x, c0.y, c0.z, r, g, b, a0});
                triVerts.push_back({c1.x, c1.y, c1.z, r, g, b, a0});
                triVerts.push_back({c2.x, c2.y, c2.z, r, g, b, a1});
                triVerts.push_back({c0.x, c0.y, c0.z, r, g, b, a0});
                triVerts.push_back({c2.x, c2.y, c2.z, r, g, b, a1});
                triVerts.push_back({c3.x, c3.y, c3.z, r, g, b, a1});
            };
            emitQ(v3_sub(pA, rOff), v3_add(pA, rOff), v3_add(pB, v3_scale(rOff, 0.35f)), v3_sub(pB, v3_scale(rOff, 0.35f)), a * 0.45f, a);
            emitQ(v3_sub(pA, uOff), v3_add(pA, uOff), v3_add(pB, v3_scale(uOff, 0.35f)), v3_sub(pB, v3_scale(uOff, 0.35f)), a * 0.45f, a);
            appendBox(triVerts, mid, radius * 0.7f, radius * 0.7f, radius * 0.7f, 0.0f, 1.0f, 0.98f, 0.88f, a);
        };

        auto appendOctaPuff = [&](Vec3 c, float rad, float r, float g, float b, float a) {
            Vec3 top = {c.x, c.y + rad * 0.88f, c.z};
            Vec3 bot = {c.x, c.y - rad * 0.65f, c.z};
            const int S = 6;
            for (int i = 0; i < S; ++i) {
                float a0 = (float(i) / S) * 6.2831853f;
                float a1 = (float(i + 1) / S) * 6.2831853f;
                Vec3 e0 = {c.x + std::cos(a0) * rad, c.y, c.z + std::sin(a0) * rad};
                Vec3 e1 = {c.x + std::cos(a1) * rad, c.y, c.z + std::sin(a1) * rad};
                triVerts.push_back({top.x, top.y, top.z, r * 1.08f, g * 1.08f, b * 1.08f, a});
                triVerts.push_back({e0.x, e0.y, e0.z, r, g, b, a * 0.88f});
                triVerts.push_back({e1.x, e1.y, e1.z, r, g, b, a * 0.88f});
                triVerts.push_back({bot.x, bot.y, bot.z, r * 0.72f, g * 0.72f, b * 0.72f, a * 0.75f});
                triVerts.push_back({e1.x, e1.y, e1.z, r, g, b, a * 0.88f});
                triVerts.push_back({e0.x, e0.y, e0.z, r, g, b, a * 0.88f});
            }
        };

        // Lit 3D Composite Military Miniature Primitives (authored in unit-local space: +Z = forward nose/barrel, +Y = up, +X = right)
        auto emitLitQuad = [&](Vec3 a0, Vec3 a1, Vec3 a2, Vec3 a3, Vec3 n, float r, float g, float b, float a) {
            litUnitVerts.push_back({a0.x, a0.y, a0.z, n.x, n.y, n.z, r, g, b, a});
            litUnitVerts.push_back({a1.x, a1.y, a1.z, n.x, n.y, n.z, r, g, b, a});
            litUnitVerts.push_back({a2.x, a2.y, a2.z, n.x, n.y, n.z, r, g, b, a});
            litUnitVerts.push_back({a0.x, a0.y, a0.z, n.x, n.y, n.z, r, g, b, a});
            litUnitVerts.push_back({a2.x, a2.y, a2.z, n.x, n.y, n.z, r, g, b, a});
            litUnitVerts.push_back({a3.x, a3.y, a3.z, n.x, n.y, n.z, r, g, b, a});
        };

        auto buildLitUnitMiniature = [&](Vec3 basePos, float headingYaw, int archetype, float unitScale, float br, float bg, float bb, float alpha) {
            float cy = std::cos(headingYaw), sy = std::sin(headingYaw);
            auto toTablePos = [&](Vec3 lp) -> Vec3 {
                Vec3 sp = {lp.x * unitScale, lp.y * unitScale, lp.z * unitScale};
                return {basePos.x + sp.x * cy + sp.z * sy, basePos.y + sp.y, basePos.z - sp.x * sy + sp.z * cy};
            };
            auto toTableDir = [&](Vec3 ld) -> Vec3 {
                return v3_norm({ld.x * cy + ld.z * sy, ld.y, -ld.x * sy + ld.z * cy});
            };
            auto rotLocal = [](Vec3 v, float pitchX, float yawY) -> Vec3 {
                float cp = std::cos(pitchX), sp = std::sin(pitchX);
                Vec3 vp = {v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp};
                float c2 = std::cos(yawY), s2 = std::sin(yawY);
                return {vp.x * c2 + vp.z * s2, vp.y, -vp.x * s2 + vp.z * c2};
            };

            auto partBox = [&](float lx, float ly, float lz, float hx, float hy, float hz, float pitchX, float yawY, float r, float g, float b) {
                auto pt = [&](float x, float y, float z) {
                    Vec3 rl = rotLocal({x, y, z}, pitchX, yawY);
                    return toTablePos({lx + rl.x, ly + rl.y, lz + rl.z});
                };
                auto nm = [&](float nx, float ny, float nz) {
                    return toTableDir(rotLocal({nx, ny, nz}, pitchX, yawY));
                };
                Vec3 p000 = pt(-hx,-hy,-hz), p100 = pt(hx,-hy,-hz), p101 = pt(hx,-hy,hz), p001 = pt(-hx,-hy,hz);
                Vec3 p010 = pt(-hx, hy,-hz), p110 = pt(hx, hy,-hz), p111 = pt(hx, hy,hz), p011 = pt(-hx, hy,hz);
                emitLitQuad(p010, p011, p111, p110, nm(0, 1, 0), r, g, b, alpha);
                emitLitQuad(p000, p100, p101, p001, nm(0,-1, 0), r * 0.7f, g * 0.7f, b * 0.7f, alpha);
                emitLitQuad(p001, p101, p111, p011, nm(0, 0, 1), r, g, b, alpha);
                emitLitQuad(p100, p000, p010, p110, nm(0, 0,-1), r, g, b, alpha);
                emitLitQuad(p101, p100, p110, p111, nm(1, 0, 0), r, g, b, alpha);
                emitLitQuad(p000, p001, p011, p010, nm(-1,0, 0), r, g, b, alpha);
            };

            // Tapered cylinder / cone / barrel oriented along local Z (then pitched/yawed)
            auto partCylZ = [&](float lx, float ly, float lz, float rBack, float rFront, float halfLen, float pitchX, float yawY, int segs, float r, float g, float b) {
                auto pt = [&](float x, float y, float z) {
                    Vec3 rl = rotLocal({x, y, z}, pitchX, yawY);
                    return toTablePos({lx + rl.x, ly + rl.y, lz + rl.z});
                };
                Vec3 nFront = toTableDir(rotLocal({0, 0, 1}, pitchX, yawY));
                Vec3 nBack  = toTableDir(rotLocal({0, 0,-1}, pitchX, yawY));
                Vec3 cFront = pt(0, 0, halfLen);
                Vec3 cBack  = pt(0, 0, -halfLen);
                for (int s = 0; s < segs; ++s) {
                    float a0 = (float(s) / segs) * 6.2831853f;
                    float a1 = (float(s + 1) / segs) * 6.2831853f;
                    float c0 = std::cos(a0), s0 = std::sin(a0);
                    float c1 = std::cos(a1), s1 = std::sin(a1);
                    Vec3 b0 = pt(c0 * rBack,  s0 * rBack,  -halfLen);
                    Vec3 b1 = pt(c1 * rBack,  s1 * rBack,  -halfLen);
                    Vec3 f1 = pt(c1 * rFront, s1 * rFront,  halfLen);
                    Vec3 f0 = pt(c0 * rFront, s0 * rFront,  halfLen);
                    Vec3 nSide = toTableDir(rotLocal({(c0 + c1) * 0.5f, (s0 + s1) * 0.5f, (rBack - rFront) / std::max(0.001f, 2.0f * halfLen)}, pitchX, yawY));
                    emitLitQuad(b0, b1, f1, f0, nSide, r, g, b, alpha);
                    if (rFront > 0.0004f) {
                        litUnitVerts.push_back({cFront.x, cFront.y, cFront.z, nFront.x, nFront.y, nFront.z, r, g, b, alpha});
                        litUnitVerts.push_back({f0.x, f0.y, f0.z, nFront.x, nFront.y, nFront.z, r, g, b, alpha});
                        litUnitVerts.push_back({f1.x, f1.y, f1.z, nFront.x, nFront.y, nFront.z, r, g, b, alpha});
                    }
                    if (rBack > 0.0004f) {
                        litUnitVerts.push_back({cBack.x, cBack.y, cBack.z, nBack.x, nBack.y, nBack.z, r, g, b, alpha});
                        litUnitVerts.push_back({b1.x, b1.y, b1.z, nBack.x, nBack.y, nBack.z, r, g, b, alpha});
                        litUnitVerts.push_back({b0.x, b0.y, b0.z, nBack.x, nBack.y, nBack.z, r, g, b, alpha});
                    }
                }
            };

            // Vertical round disc / helmet dome / base / rotodome along +Y
            auto partDiscY = [&](float lx, float ly, float lz, float rBot, float rTop, float halfH, int segs, float r, float g, float b) {
                partCylZ(lx, ly, lz, rBot, rTop, halfH, -1.5707963f, 0.0f, segs, r, g, b);
            };

            float dkR = 0.14f, dkG = 0.17f, dkB = 0.22f;          // Dark steel/tracks/tires
            float gunR = 0.24f, gunG = 0.28f, gunB = 0.34f;       // Gunmetal barrel/canopy
            float hiR = std::min(1.0f, br * 1.18f + 0.06f);
            float hiG = std::min(1.0f, bg * 1.18f + 0.06f);
            float hiB = std::min(1.0f, bb * 1.18f + 0.06f);
            float loR = br * 0.72f, loG = bg * 0.72f, loB = bb * 0.72f;

            switch (archetype) {
                case 0: { // INFANTRY — 3-Soldier Fireteam Wedge on Round Tactical Base (legs, armor vest, helmet dome, rifle)
                    partDiscY(0.0f, 0.0012f, 0.0f, 0.0135f, 0.0128f, 0.0012f, 12, loR * 0.6f, loG * 0.6f, loB * 0.6f);
                    const float offs[3][2] = {{0.0f, 0.0052f}, {-0.0062f, -0.0038f}, {0.0062f, -0.0038f}};
                    for (int k = 0; k < 3; ++k) {
                        float sx = offs[k][0], sz = offs[k][1];
                        partBox(sx - 0.0011f, 0.0046f, sz, 0.0009f, 0.0024f, 0.0010f, 0, 0, dkR, dkG, dkB);
                        partBox(sx + 0.0011f, 0.0046f, sz, 0.0009f, 0.0024f, 0.0010f, 0, 0, dkR, dkG, dkB);
                        partBox(sx, 0.0092f, sz, 0.0023f, 0.0028f, 0.0016f, 0.08f, 0, br, bg, bb);
                        partDiscY(sx, 0.0136f, sz, 0.0021f, 0.0015f, 0.0017f, 8, hiR, hiG, hiB);
                        partCylZ(sx + 0.0016f, 0.0098f, sz + 0.0038f, 0.00055f, 0.00045f, 0.0046f, -0.05f, 0, 6, gunR, gunG, gunB);
                    }
                    break;
                }
                case 1: { // RECCE / SF — 2 Crouched Recon Scouts + Spotting Optics Tripod + Tall C2 Whip Antenna
                    partDiscY(0.0f, 0.0010f, 0.0f, 0.0125f, 0.0118f, 0.0010f, 12, loR * 0.55f, loG * 0.55f, loB * 0.55f);
                    const float sxArr[2] = {-0.0048f, 0.0048f};
                    for (int k = 0; k < 2; ++k) {
                        partBox(sxArr[k], 0.0056f, -0.0015f, 0.0022f, 0.0032f, 0.0018f, 0.28f, 0, br, bg, bb);
                        partDiscY(sxArr[k], 0.0098f, -0.0005f, 0.0020f, 0.0014f, 0.0015f, 8, hiR, hiG, hiB);
                    }
                    // Forward Spotting Scope / Laser Designator + Tall Whip Mast
                    partCylZ(0.0f, 0.0080f, 0.0058f, 0.0014f, 0.0017f, 0.0038f, -0.10f, 0, 8, gunR, gunG, gunB);
                    partDiscY(0.0f, 0.0045f, 0.0045f, 0.0028f, 0.0008f, 0.0025f, 6, dkR, dkG, dkB);
                    partDiscY(-0.0048f, 0.0165f, -0.0030f, 0.00045f, 0.0003f, 0.0085f, 5, 0.85f, 0.90f, 0.95f);
                    break;
                }
                case 2: { // ARMOR (MBT) — Wide Armored Tracks, Sloped Glacis Hull, Beveled Turret + Bustle & Long 120mm Cannon
                    partBox(-0.0088f, 0.0038f, 0.0f, 0.0026f, 0.0036f, 0.0155f, 0, 0, dkR, dkG, dkB);
                    partBox( 0.0088f, 0.0038f, 0.0f, 0.0026f, 0.0036f, 0.0155f, 0, 0, dkR, dkG, dkB);
                    partBox(0.0f, 0.0056f, -0.0010f, 0.0074f, 0.0032f, 0.0142f, 0, 0, br, bg, bb);
                    partBox(0.0f, 0.0062f,  0.0122f, 0.0072f, 0.0020f, 0.0045f, 0.34f, 0, hiR, hiG, hiB); // Sloped glacis
                    partBox(0.0f, 0.0108f, -0.0015f, 0.0060f, 0.0026f, 0.0078f, 0, 0, hiR, hiG, hiB);     // Turret + bustle
                    partDiscY(-0.0022f, 0.0140f, -0.0025f, 0.0022f, 0.0020f, 0.0010f, 8, loR, loG, loB);   // Commander cupola
                    partCylZ(0.0f, 0.0110f, 0.0155f, 0.00115f, 0.00095f, 0.0115f, -0.04f, 0, 8, gunR, gunG, gunB); // 120mm barrel
                    partCylZ(0.0f, 0.0110f, 0.0125f, 0.00165f, 0.00165f, 0.0026f, -0.04f, 0, 8, loR, loG, loB);    // Bore evacuator
                    break;
                }
                case 3: { // MECH_INF (Combined-Arms IFV / 8x8 APC Carrier + 2 Flanking Dismounted Riflemen!)
                    for (int w = -1; w <= 1; ++w) {
                        float wz = w * 0.0076f;
                        partCylZ(-0.0072f, 0.0033f, wz, 0.0030f, 0.0030f, 0.0014f, 0, 1.5708f, 8, dkR, dkG, dkB);
                        partCylZ( 0.0072f, 0.0033f, wz, 0.0030f, 0.0030f, 0.0014f, 0, 1.5708f, 8, dkR, dkG, dkB);
                    }
                    partBox(0.0f, 0.0068f, -0.0010f, 0.0062f, 0.0039f, 0.0124f, 0, 0, br, bg, bb);
                    partBox(0.0f, 0.0075f,  0.0102f, 0.0059f, 0.0023f, 0.0032f, 0.42f, 0, hiR, hiG, hiB);
                    partBox(0.0f, 0.0124f,  0.0015f, 0.0038f, 0.0020f, 0.0044f, 0, 0, hiR, hiG, hiB);
                    partCylZ(0.0f, 0.0126f, 0.0104f, 0.0007f, 0.0006f, 0.0065f, -0.05f, 0, 6, gunR, gunG, gunB); // 30mm RWS autocannon
                    // Flanking Dismounted Infantry Riflemen advancing alongside their IFV/ICV carrier!
                    const float dsm[2][2] = {{-0.0124f, 0.0032f}, {0.0124f, 0.0032f}};
                    for (int k = 0; k < 2; ++k) {
                        float sx = dsm[k][0], sz = dsm[k][1];
                        partBox(sx - 0.0011f, 0.0036f, sz, 0.0009f, 0.0023f, 0.0010f, 0, 0, dkR, dkG, dkB);
                        partBox(sx + 0.0011f, 0.0036f, sz, 0.0009f, 0.0023f, 0.0010f, 0, 0, dkR, dkG, dkB);
                        partBox(sx, 0.0080f, sz, 0.0022f, 0.0027f, 0.0016f, 0.08f, 0, hiR, hiG, hiB);
                        partDiscY(sx, 0.0124f, sz, 0.0021f, 0.0015f, 0.0016f, 8, 0.94f, 0.97f, 1.0f);
                        partCylZ(sx + 0.0015f, 0.0086f, sz + 0.0036f, 0.00055f, 0.00045f, 0.0044f, -0.05f, 0, 6, gunR, gunG, gunB);
                    }
                    break;
                }
                case 4: { // MORTAR_ARTY (Howitzer / SPG) — Rear Recoil Spades, Rear Casemate & Steep 42° High-Elevation 155mm Barrel
                    partBox(-0.0082f, 0.0035f, 0.0f, 0.0024f, 0.0032f, 0.0138f, 0, 0, dkR, dkG, dkB);
                    partBox( 0.0082f, 0.0035f, 0.0f, 0.0024f, 0.0032f, 0.0138f, 0, 0, dkR, dkG, dkB);
                    partBox(-0.0055f, 0.0020f, -0.0165f, 0.0020f, 0.0014f, 0.0038f, 0.25f, 0, dkR, dkG, dkB); // Recoil spades
                    partBox( 0.0055f, 0.0020f, -0.0165f, 0.0020f, 0.0014f, 0.0038f, 0.25f, 0, dkR, dkG, dkB);
                    partBox(0.0f, 0.0058f, 0.0010f, 0.0068f, 0.0028f, 0.0128f, 0, 0, loR, loG, loB);
                    partBox(0.0f, 0.0112f, -0.0038f, 0.0064f, 0.0038f, 0.0074f, 0, 0, br, bg, bb);             // SPG casemate
                    partCylZ(0.0f, 0.0195f, 0.0095f, 0.00135f, 0.00110f, 0.0135f, -0.73f, 0, 8, hiR, hiG, hiB); // 42° elevated barrel
                    partBox(0.0f, 0.0282f, 0.0192f, 0.0019f, 0.0017f, 0.0020f, -0.73f, 0, gunR, gunG, gunB);   // Muzzle brake
                    break;
                }
                case 5: { // ROCKET_ARTY (HIMARS / MLRS) — Forward Armored Cab + Flatbed Truck + 34° Angled 6-Tube Rocket Pod
                    for (int w = -1; w <= 1; ++w) {
                        float wz = w * 0.0092f;
                        partCylZ(-0.0078f, 0.0034f, wz, 0.0032f, 0.0032f, 0.0015f, 0, 1.5708f, 8, dkR, dkG, dkB);
                        partCylZ( 0.0078f, 0.0034f, wz, 0.0032f, 0.0032f, 0.0015f, 0, 1.5708f, 8, dkR, dkG, dkB);
                    }
                    partBox(0.0f, 0.0052f, 0.0f, 0.0066f, 0.0018f, 0.0155f, 0, 0, dkR, dkG, dkB);         // Chassis rails
                    partBox(0.0f, 0.0102f, 0.0105f, 0.0064f, 0.0042f, 0.0046f, 0, 0, br, bg, bb);          // Armored truck cab
                    partBox(0.0f, 0.0114f, 0.0152f, 0.0056f, 0.0016f, 0.0005f, 0, 0, 0.08f, 0.12f, 0.18f); // Dark windshield
                    partBox(0.0f, 0.0152f, -0.0045f, 0.0058f, 0.0042f, 0.0095f, -0.58f, 0, hiR, hiG, hiB); // 34° MLRS rocket pod
                    partBox(0.0f, 0.0204f,  0.0034f, 0.0052f, 0.0036f, 0.0008f, -0.58f, 0, dkR, dkG, dkB); // 6-tube dark face
                    break;
                }
                case 6: { // AIR_DEFENSE (SAM / Radar) — Outrigger Platform + Rotating Phased-Array Radar Dish + 48° Quad SAM Canisters
                    partBox(0.0f, 0.0022f, 0.0f, 0.0125f, 0.0014f, 0.0032f, 0, 0, dkR, dkG, dkB);
                    partBox(0.0f, 0.0022f, 0.0f, 0.0032f, 0.0014f, 0.0125f, 0, 0, dkR, dkG, dkB);
                    partDiscY(0.0f, 0.0052f, 0.0f, 0.0068f, 0.0062f, 0.0022f, 10, loR, loG, loB);
                    // Rotating Phased-Array Radar Panel
                    float radSpin = animClockSec * 2.1f;
                    partBox(0.0f, 0.0195f, -0.0045f, 0.0068f, 0.0046f, 0.0012f, -0.32f, radSpin, 0.88f, 0.93f, 0.98f);
                    partDiscY(0.0f, 0.0120f, -0.0045f, 0.0016f, 0.0014f, 0.0048f, 6, gunR, gunG, gunB);
                    // Twin Elevated Quad SAM Missile Canister Banks
                    partBox(-0.0042f, 0.0135f, 0.0035f, 0.0026f, 0.0026f, 0.0082f, -0.78f, 0, hiR, hiG, hiB);
                    partBox( 0.0042f, 0.0135f, 0.0035f, 0.0026f, 0.0026f, 0.0082f, -0.78f, 0, hiR, hiG, hiB);
                    break;
                }
                case 7: { // ROTARY_AIR (Attack/Assault Helicopter) — Nose Canopy, Fuselage, Stub Wings, Tail Boom & Spinning 4-Blade Rotor!
                    partCylZ(0.0f, 0.0075f, 0.0035f, 0.0042f, 0.0022f, 0.0105f, 0.06f, 0, 8, br, bg, bb);
                    partCylZ(0.0f, 0.0068f, 0.0115f, 0.0030f, 0.0008f, 0.0045f, 0.12f, 0, 8, 0.12f, 0.18f, 0.26f); // Cockpit glass
                    partBox(0.0f, 0.0068f, 0.0020f, 0.0105f, 0.0009f, 0.0028f, 0, 0, hiR, hiG, hiB);               // Weapon stub wings
                    partCylZ(-0.0085f, 0.0052f, 0.0025f, 0.0013f, 0.0013f, 0.0036f, 0, 0, 6, gunR, gunG, gunB);    // Rocket pods
                    partCylZ( 0.0085f, 0.0052f, 0.0025f, 0.0013f, 0.0013f, 0.0036f, 0, 0, 6, gunR, gunG, gunB);
                    partCylZ(0.0f, 0.0082f, -0.0135f, 0.0010f, 0.0022f, 0.0095f, -0.05f, 0, 6, loR, loG, loB);     // Tail boom
                    partBox(0.0f, 0.0118f, -0.0215f, 0.0007f, 0.0038f, 0.0024f, -0.22f, 0, hiR, hiG, hiB);         // Vertical tail fin
                    partDiscY(0.0f, 0.0128f, 0.0020f, 0.0012f, 0.0010f, 0.0022f, 6, dkR, dkG, dkB);                // Rotor mast
                    float rYaw = animClockSec * 13.5f;
                    partBox(0.0f, 0.0150f, 0.0020f, 0.0185f, 0.0004f, 0.0013f, 0, rYaw, 0.85f, 0.90f, 0.96f);      // Spinning 4-blade rotor
                    partBox(0.0f, 0.0150f, 0.0020f, 0.0013f, 0.0004f, 0.0185f, 0, rYaw, 0.85f, 0.90f, 0.96f);
                    break;
                }
                case 8: { // FIXED_AIR (Fighter / Strike Jet) — Conical Nose Radome, Bubble Canopy, Swept Delta Wings & Twin Canted Tails
                    partCylZ(0.0f, 0.0065f, -0.0010f, 0.0032f, 0.0026f, 0.0135f, 0, 0, 8, br, bg, bb);
                    partCylZ(0.0f, 0.0065f,  0.0165f, 0.0026f, 0.0003f, 0.0055f, 0, 0, 8, hiR, hiG, hiB);          // Sharp nose cone
                    partCylZ(0.0f, 0.0092f,  0.0075f, 0.0018f, 0.0012f, 0.0048f, 0.05f, 0, 8, 0.12f, 0.20f, 0.30f);// Canopy
                    // Swept Delta Main Wings
                    partBox(-0.0088f, 0.0062f, -0.0028f, 0.0078f, 0.0006f, 0.0052f, 0,  0.48f, hiR, hiG, hiB);
                    partBox( 0.0088f, 0.0062f, -0.0028f, 0.0078f, 0.0006f, 0.0052f, 0, -0.48f, hiR, hiG, hiB);
                    // Twin Canted Vertical Stabilizers
                    partBox(-0.0034f, 0.0104f, -0.0118f, 0.0006f, 0.0036f, 0.0034f, -0.25f, 0.15f, loR, loG, loB);
                    partBox( 0.0034f, 0.0104f, -0.0118f, 0.0006f, 0.0036f, 0.0034f, -0.25f,-0.15f, loR, loG, loB);
                    break;
                }
                case 9: { // AEWC_AIR (AEW&C Radar Aircraft) — Wide Straight Wings + Iconic Dorsal Rotating Radar Rotodome Disc!
                    partCylZ(0.0f, 0.0065f, 0.0f, 0.0030f, 0.0028f, 0.0155f, 0, 0, 8, br, bg, bb);
                    partCylZ(0.0f, 0.0065f, 0.0185f, 0.0028f, 0.0006f, 0.0040f, 0, 0, 8, hiR, hiG, hiB);
                    partBox(0.0f, 0.0062f, 0.0015f, 0.0195f, 0.0007f, 0.0032f, 0, 0, hiR, hiG, hiB);               // Wide straight wings
                    partBox(0.0f, 0.0105f, -0.0138f, 0.0007f, 0.0042f, 0.0032f, -0.20f, 0, loR, loG, loB);         // Tail fin
                    partBox(0.0f, 0.0112f, -0.0025f, 0.0008f, 0.0028f, 0.0022f, 0, 0, dkR, dkG, dkB);              // Dorsal pylons
                    partDiscY(0.0f, 0.0145f, -0.0025f, 0.0108f, 0.0102f, 0.0014f, 16, 0.92f, 0.95f, 0.99f);        // White Radar Rotodome!
                    break;
                }
                case 10: { // DRONE_SWARM (Tactical UAV / Loitering Swarm) — 3 Agile High-Aspect-Ratio V-Tail Drones in V-Formation
                    const float dOff[3][3] = {{0.0f, 0.0075f, 0.0055f}, {-0.0085f, 0.0055f, -0.0045f}, {0.0085f, 0.0065f, -0.0045f}};
                    for (int k = 0; k < 3; ++k) {
                        float dx = dOff[k][0], dy = dOff[k][1], dz = dOff[k][2];
                        partCylZ(dx, dy, dz, 0.0011f, 0.0008f, 0.0058f, 0, 0, 6, br, bg, bb);
                        partBox(dx, dy, dz + 0.0008f, 0.0082f, 0.00045f, 0.0013f, 0, 0, hiR, hiG, hiB); // High-aspect glider wing
                        partBox(dx - 0.0016f, dy + 0.0014f, dz - 0.0048f, 0.0016f, 0.0004f, 0.0011f, 0, 0, loR, loG, loB);
                        partBox(dx + 0.0016f, dy + 0.0014f, dz - 0.0048f, 0.0016f, 0.0004f, 0.0011f, 0, 0, loR, loG, loB);
                    }
                    break;
                }
                case 11: { // NAVAL (Surface Warship / Frigate / MRCV) — Pointed Bow, Waterline Hull, Stealth Superstructure, Mast & Foredeck Gun
                    partBox(0.0f, 0.0016f, -0.0020f, 0.0064f, 0.0014f, 0.0175f, 0, 0, dkR, dkG, dkB);              // Dark waterline boot
                    partBox(0.0f, 0.0046f, -0.0020f, 0.0060f, 0.0024f, 0.0168f, 0, 0, br, bg, bb);                 // Main warship hull
                    partCylZ(0.0f, 0.0044f, 0.0195f, 0.0058f, 0.0005f, 0.0062f, 0, 0, 6, hiR, hiG, hiB);           // Pointed ship bow
                    partBox(0.0f, 0.0094f, -0.0005f, 0.0044f, 0.0032f, 0.0082f, 0, 0, hiR, hiG, hiB);              // Stealth bridge superstructure
                    partDiscY(0.0f, 0.0155f, 0.0010f, 0.0014f, 0.0006f, 0.0038f, 6, gunR, gunG, gunB);             // Integrated radar mast
                    partBox(0.0f, 0.0192f, 0.0010f, 0.0036f, 0.0009f, 0.0008f, 0, animClockSec * 2.6f, 0.92f, 0.96f, 1.0f);
                    partDiscY(0.0f, 0.0082f, 0.0118f, 0.0022f, 0.0018f, 0.0014f, 8, loR, loG, loB);                // Foredeck 76mm gun turret
                    partCylZ(0.0f, 0.0086f, 0.0158f, 0.00055f, 0.00045f, 0.0036f, -0.18f, 0, 6, gunR, gunG, gunB);
                    break;
                }
                case 12: { // SUBSURFACE (Attack Submarine) — Teardrop Cigar Pressure Hull, Dorsal Conning-Tower Sail & Stern Cruciform Rudder
                    float sr = br * 0.68f, sg = bg * 0.76f, sb = bb * 0.82f;
                    partCylZ(0.0f, 0.0045f, 0.0f, 0.0038f, 0.0038f, 0.0145f, 0, 0, 10, sr, sg, sb);
                    partCylZ(0.0f, 0.0045f,  0.0180f, 0.0038f, 0.0008f, 0.0042f, 0, 0, 10, br, bg, bb);            // Rounded torpedo bow
                    partCylZ(0.0f, 0.0045f, -0.0185f, 0.0006f, 0.0038f, 0.0045f, 0, 0, 10, sr, sg, sb);            // Tapered stern cone
                    partBox(0.0f, 0.0102f, 0.0035f, 0.0015f, 0.0036f, 0.0044f, 0, 0, hiR, hiG, hiB);               // Conning tower sail
                    partBox(0.0f, 0.0108f, 0.0040f, 0.0042f, 0.0004f, 0.0014f, 0, 0, hiR, hiG, hiB);               // Sail diving planes
                    partBox(0.0f, 0.0045f, -0.0205f, 0.0046f, 0.0005f, 0.0018f, 0, 0, loR, loG, loB);              // Stern cruciform fins
                    partBox(0.0f, 0.0045f, -0.0205f, 0.0005f, 0.0046f, 0.0018f, 0, 0, loR, loG, loB);
                    break;
                }
                case 14: { // MALE_UAS (Heron / Hermes 450 / TB2 Medium-Altitude Recon-Strike Drone) — Twin Tail Booms, Straight Wings & EO/IR Turret
                    partCylZ(0.0f, 0.0062f, 0.0020f, 0.0020f, 0.0016f, 0.0095f, 0, 0, 8, br, bg, bb);
                    partCylZ(0.0f, 0.0062f, 0.0132f, 0.0016f, 0.0006f, 0.0028f, 0, 0, 8, hiR, hiG, hiB);
                    partDiscY(0.0f, 0.0040f, 0.0085f, 0.0014f, 0.0012f, 0.0012f, 8, gunR, gunG, gunB);              // Under-nose EO/IR sensor ball
                    partBox(0.0f, 0.0064f, 0.0010f, 0.0165f, 0.0005f, 0.0020f, 0, 0, hiR, hiG, hiB);                // Straight MALE wing
                    partCylZ(-0.0052f, 0.0064f, -0.0065f, 0.0005f, 0.0005f, 0.0075f, 0, 0, 5, loR, loG, loB);       // Twin tail booms
                    partCylZ( 0.0052f, 0.0064f, -0.0065f, 0.0005f, 0.0005f, 0.0075f, 0, 0, 5, loR, loG, loB);
                    partBox(0.0f, 0.0088f, -0.0135f, 0.0054f, 0.0005f, 0.0012f, 0, 0, hiR, hiG, hiB);               // Inverted-V / high tailplane
                    break;
                }
                case 15: { // HALE_SPY_UAS (RQ-4 Global Hawk / WZ-7 High-Altitude Strategic Spy Drone) — Bulbous SAR Nose, Dorsal Jet Intake & Ultra-Wide Wings!
                    partCylZ(0.0f, 0.0065f, -0.0010f, 0.0022f, 0.0024f, 0.0125f, 0, 0, 8, br, bg, bb);
                    partCylZ(0.0f, 0.0074f,  0.0095f, 0.0028f, 0.0015f, 0.0055f, 0.05f, 0, 10, 0.92f, 0.95f, 0.99f);// Bulbous SATCOM/SAR nose dome!
                    partCylZ(0.0f, 0.0095f, -0.0065f, 0.0019f, 0.0018f, 0.0048f, 0, 0, 8, gunR, gunG, gunB);        // Dorsal turbofan nacelle
                    // Ultra-wide high-aspect-ratio HALE spy glider wings (4.5 cm wingspan)
                    partBox(-0.0115f, 0.0064f, -0.0015f, 0.0115f, 0.0005f, 0.0018f, 0,  0.10f, hiR, hiG, hiB);
                    partBox( 0.0115f, 0.0064f, -0.0015f, 0.0115f, 0.0005f, 0.0018f, 0, -0.10f, hiR, hiG, hiB);
                    // V-tail stabilizers
                    partBox(-0.0028f, 0.0096f, -0.0128f, 0.0005f, 0.0032f, 0.0022f, -0.18f,  0.42f, loR, loG, loB);
                    partBox( 0.0028f, 0.0096f, -0.0128f, 0.0005f, 0.0032f, 0.0022f, -0.18f, -0.42f, loR, loG, loB);
                    break;
                }
                case 16: { // COMBAT_ENGINEER (Armored Engineer Breacher / AVLB) — Tracked Chassis + Front V-Mine-Plow Dozer Blade + Dorsal Folding Bridge Girders!
                    partBox(-0.0058f, 0.0028f, 0.0f, 0.0020f, 0.0028f, 0.0110f, 0, 0, dkR, dkG, dkB);
                    partBox( 0.0058f, 0.0028f, 0.0f, 0.0020f, 0.0028f, 0.0110f, 0, 0, dkR, dkG, dkB);
                    partBox(0.0f, 0.0054f, -0.0005f, 0.0052f, 0.0026f, 0.0098f, 0, 0, br, bg, bb);                   // Armored breacher hull
                    // Front angled steel V-Mine-Plow / Dozer Blade (no medical cross!)
                    partBox(-0.0038f, 0.0030f,  0.0118f, 0.0044f, 0.0024f, 0.0010f, -0.18f,  0.34f, gunR, gunG, gunB);
                    partBox( 0.0038f, 0.0030f,  0.0118f, 0.0044f, 0.0024f, 0.0010f, -0.18f, -0.34f, gunR, gunG, gunB);
                    // Dorsal scissoring Assault Bridge / MICLIC launcher rails
                    partBox(-0.0032f, 0.0094f, -0.0008f, 0.0016f, 0.0011f, 0.0108f, 0.06f, 0, hiR, hiG, hiB);
                    partBox( 0.0032f, 0.0094f, -0.0008f, 0.0016f, 0.0011f, 0.0108f, 0.06f, 0, hiR, hiG, hiB);
                    partBox(0.0f, 0.0094f,  0.0050f, 0.0046f, 0.0007f, 0.0012f, 0, 0, loR, loG, loB);
                    partBox(0.0f, 0.0090f, -0.0055f, 0.0046f, 0.0007f, 0.0012f, 0, 0, loR, loG, loB);
                    break;
                }
                default: { // 13: CSS LOGISTICS / HQ C2 TRUCK — 6x6 Tactical Cab + Ribbed Cargo Tarpaulin Canopy + SATCOM Radome (zero medical cross!)
                    for (int w = -1; w <= 1; ++w) {
                        float wz = w * 0.0085f;
                        partCylZ(-0.0074f, 0.0032f, wz, 0.0030f, 0.0030f, 0.0014f, 0, 1.5708f, 8, dkR, dkG, dkB);
                        partCylZ( 0.0074f, 0.0032f, wz, 0.0030f, 0.0030f, 0.0014f, 0, 1.5708f, 8, dkR, dkG, dkB);
                    }
                    partBox(0.0f, 0.0092f,  0.0098f, 0.0060f, 0.0038f, 0.0040f, 0, 0, loR, loG, loB);              // 6x6 Armored truck cab
                    partBox(0.0f, 0.0102f, -0.0035f, 0.0066f, 0.0052f, 0.0092f, 0, 0, br, bg, bb);                 // Tactical cargo shelter
                    // Longitudinal & transverse tarpaulin canopy ribs + Cab SATCOM dome (NOT a medical cross!)
                    for (int rb = -1; rb <= 1; ++rb) {
                        partBox(0.0f, 0.0156f, -0.0035f + rb * 0.0052f, 0.0067f, 0.0003f, 0.0007f, 0, 0, loR, loG, loB);
                    }
                    partDiscY(0.0f, 0.0135f, 0.0095f, 0.0024f, 0.0020f, 0.0010f, 8, hiR, hiG, hiB);                // Cab roof SATCOM puck
                    partDiscY(-0.0052f, 0.0195f, -0.0110f, 0.0004f, 0.0003f, 0.0060f, 5, 0.85f, 0.90f, 0.96f);
                    partDiscY( 0.0052f, 0.0195f, -0.0110f, 0.0004f, 0.0003f, 0.0060f, 5, 0.85f, 0.90f, 0.96f);
                    break;
                }
            }
        };

        if (is3dTable) {
            std::lock_guard<std::mutex> lk(gSceneMutex);
            float minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH;
            getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, viewSpanW, viewSpanH);
            float sc = getTerrainScaleLocked();
            float halfW = std::max(0.20f, viewSpanW * sc * 0.5f);
            float halfD = std::max(0.20f, viewSpanH * sc * 0.5f);

            // Command Table Mahogany/Slate Plinth & Gold Brass Perimeter Trim (in table-local space)
            appendBox(triVerts, {0.0f, -0.024f, 0.0f}, halfW + 0.032f, 0.020f, halfD + 0.032f, 0.0f, 0.05f, 0.09f, 0.16f, 0.96f);
            appendBox(triVerts, {0.0f, -0.008f, 0.0f}, halfW + 0.038f, 0.005f, halfD + 0.038f, 0.0f, 0.78f, 0.62f, 0.18f, 1.0f);

            // 16 Distinct Lit 3D Military Unit Formations + Realistic 6-Band Airspace Altitudes + Eye-Facing NATO Billboards!
            float bbScaleClamp = std::max(0.75f, std::min(1.32f, gTableScale));
            int unitLoopIdx = 0;
            for (const auto& u : gUnits) {
                if (!isInsideActiveViewLocked(u.wx, u.wy, 0.015f)) {
                    unitLoopIdx++;
                    continue;
                }
                bool isAirArch = (u.domain >= 7 && u.domain <= 10) || u.domain == 14 || u.domain == 15;
                bool isGroundedAir = isAirArch && (u.altM <= 0.004f);
                float bobWeight = isGroundedAir ? 0.0f : std::min(1.0f, u.altM / 0.045f);
                float flightBob = isAirArch ? (std::sin(animClockSec * 2.6f + unitLoopIdx * 1.3f) * 0.003f * bobWeight) : 0.0f;
                float tableLiftM = isAirArch ? (isGroundedAir ? 0.0014f : std::max(0.0014f, u.altM + flightBob)) : 0.0f;
                Vec3 p = worldToTableLocalLocked(u.wx, u.wy, tableLiftM);
                bool isBlue = (u.faction == 0);
                float br = isBlue ? 0.15f : 0.90f;
                float bg = isBlue ? 0.66f : 0.22f;
                float bb = isBlue ? 0.96f : 0.22f;

                if (u.isGhost) {
                    // Unconfirmed Tier-1 Fog-of-War S2 Estimate / Last-Known Contact
                    float gPulse = 0.019f + 0.004f * std::sin(animClockSec * 4.5f);
                    appendRingLines(lineVerts, {p.x, p.y + 0.0025f, p.z}, gPulse, 20, 0.96f, 0.72f, 0.14f, 0.88f);
                } else {
                    // Confirmed Friendly or Recon-Spotted Enemy Formation (allow Infantry u.domain == 0 to cluster 1..3 fireteams by echelon!)
                    bool multiCapable = !(u.domain == 1 || u.domain == 9 || u.domain == 10 || u.domain == 11 || u.domain == 12 || u.domain == 14 || u.domain == 15);
                    int maxCap = (u.domain == 0 || u.domain == 3) ? 3 : 4;
                    int maxElems = multiCapable ? std::max(1, std::min(maxCap, u.echelonTier)) : ((u.echelonTier >= 3 && u.domain >= 11 && u.domain <= 12) ? 2 : 1);
                    int elemCount = std::max(1, (int)std::ceil(maxElems * std::max(0.22f, u.hpRatio)));
                    float mScale = (elemCount == 1) ? 1.0f : (elemCount == 2 ? 0.80f : 0.70f);
                    float cy = std::cos(u.headingRad), sy = std::sin(u.headingRad);

                    static const float kWedge2[2][2] = {{-0.0115f, -0.0020f}, {0.0115f, 0.0025f}};
                    static const float kWedge3[3][2] = {{0.0f, 0.0105f}, {-0.0135f, -0.0075f}, {0.0135f, -0.0075f}};
                    static const float kWedge4[4][2] = {{0.0f, 0.0135f}, {-0.0145f, -0.0015f}, {0.0145f, -0.0015f}, {0.0f, -0.0140f}};

                    for (int e = 0; e < elemCount; ++e) {
                        float lx = 0.0f, lz = 0.0f;
                        if (elemCount == 2) { lx = kWedge2[e][0]; lz = kWedge2[e][1]; }
                        else if (elemCount == 3) { lx = kWedge3[e][0]; lz = kWedge3[e][1]; }
                        else if (elemCount >= 4) { lx = kWedge4[e][0]; lz = kWedge4[e][1]; }

                        Vec3 ep = {p.x + lx * cy + lz * sy, p.y + ((isAirArch && !isGroundedAir) ? e * 0.004f : 0.0f), p.z - lx * sy + lz * cy};
                        if (!isAirArch || isGroundedAir) {
                            float eWx = u.wx + (lx * cy + lz * sy) / std::max(1e-6f, sc);
                            float eWy = u.wy - (-lx * sy + lz * cy) / std::max(1e-6f, sc);
                            ep = worldToTableLocalLocked(eWx, eWy, isGroundedAir ? 0.0014f : 0.0f);
                        }
                        buildLitUnitMiniature(ep, u.headingRad, u.domain, mScale, br, bg, bb, 1.0f);
                    }

                    // Active Recon Sensor Sweep Ring around Forward Recce units!
                    if (u.domain == 1) {
                        float recR = 0.024f + 0.005f * std::sin(animClockSec * 3.6f);
                        appendRingLines(lineVerts, {p.x, p.y + 0.0028f, p.z}, recR, 24, 0.16f, 0.92f, 0.62f, 0.78f);
                    }
                    if (isGroundedAir) {
                        // Grounded Airbase / FARP Service Apron Ring & Pulsing Refuel/Rearm Beacon!
                        Vec3 gnd = worldToTableLocalLocked(u.wx, u.wy, 0.0f);
                        float padPulse = 0.021f + 0.003f * std::sin(animClockSec * 4.2f + unitLoopIdx);
                        appendRingLines(lineVerts, {gnd.x, gnd.y + 0.0024f, gnd.z}, padPulse, 24, 0.16f, 0.94f, 0.64f, 0.92f);
                        appendRingLines(lineVerts, {gnd.x, gnd.y + 0.0024f, gnd.z}, 0.0125f, 16, 0.98f, 0.80f, 0.18f, 0.75f);
                    } else if (isAirArch) {
                        // Ground-projection shadow ring + vertical altitude drop-stem + 7.5cm flight-level tick rungs!
                        Vec3 gnd = worldToTableLocalLocked(u.wx, u.wy, 0.0f);
                        appendRingLines(lineVerts, {gnd.x, gnd.y + 0.0022f, gnd.z}, 0.0105f, 16, br, bg, bb, 0.48f);
                        lineVerts.push_back({gnd.x, gnd.y + 0.0022f, gnd.z, br, bg, bb, 0.22f});
                        lineVerts.push_back({p.x, p.y + 0.002f, p.z, br, bg, bb, 0.58f});
                        for (float tickH = 0.075f; tickH < tableLiftM - 0.015f; tickH += 0.075f) {
                            float ty = gnd.y + tickH;
                            lineVerts.push_back({p.x - 0.0045f, ty, p.z, br, bg, bb, 0.45f});
                            lineVerts.push_back({p.x + 0.0045f, ty, p.z, br, bg, bb, 0.45f});
                        }
                    }
                }
                unitLoopIdx++;

                // Vertical Leader Stem + Eye-Facing 3D MIL-STD-2525D Symbol, Echelon Size & Recon Status Placard!
                float pinTopLocalY = p.y + (u.isGhost ? 0.030f : 0.036f);
                float stemR = u.isGhost ? 0.95f : br;
                float stemG = u.isGhost ? 0.72f : bg;
                float stemB = u.isGhost ? 0.16f : bb;
                lineVerts.push_back({p.x, p.y + (u.isGhost ? 0.003f : 0.015f), p.z, stemR, stemG, stemB, 0.65f});
                lineVerts.push_back({p.x, pinTopLocalY, p.z, stemR, stemG, stemB, 0.95f});

                if (hasValidBadgeAtlas && u.badgeSlotIdx >= 0 && u.badgeSlotIdx < activeBadgeCols * activeBadgeRows) {
                    int col = u.badgeSlotIdx % activeBadgeCols;
                    int row = u.badgeSlotIdx / activeBadgeCols;
                    float u0 = float(col) / float(activeBadgeCols);
                    float u1 = float(col + 1) / float(activeBadgeCols);
                    float v0 = float(row) / float(activeBadgeRows);
                    float v1 = float(row + 1) / float(activeBadgeRows);

                    Vec3 bbAnchor = v3_add(gTablePos, quat_rotate(tableRot, v3_scale({p.x, pinTopLocalY + 0.014f, p.z}, gTableScale)));
                    Vec3 toEye = v3_norm(v3_sub(headCenter, bbAnchor));
                    Vec3 bRight = v3_norm(v3_cross(v3(0.0f, 1.0f, 0.0f), toEye));
                    Vec3 bUp = v3_norm(v3_cross(toEye, bRight));

                    float hw = 0.032f * bbScaleClamp;
                    float hh = 0.016f * bbScaleClamp;
                    Vec3 tl = v3_add(bbAnchor, v3_add(v3_scale(bRight, -hw), v3_scale(bUp,  hh)));
                    Vec3 tr = v3_add(bbAnchor, v3_add(v3_scale(bRight,  hw), v3_scale(bUp,  hh)));
                    Vec3 brPt = v3_add(bbAnchor, v3_add(v3_scale(bRight,  hw), v3_scale(bUp, -hh)));
                    Vec3 bl = v3_add(bbAnchor, v3_add(v3_scale(bRight, -hw), v3_scale(bUp, -hh)));

                    billboardVerts.push_back({tl.x, tl.y, tl.z, u0, v0});
                    billboardVerts.push_back({bl.x, bl.y, bl.z, u0, v1});
                    billboardVerts.push_back({brPt.x, brPt.y, brPt.z, u1, v1});
                    billboardVerts.push_back({tl.x, tl.y, tl.z, u0, v0});
                    billboardVerts.push_back({brPt.x, brPt.y, brPt.z, u1, v1});
                    billboardVerts.push_back({tr.x, tr.y, tr.z, u1, v0});
                } else {
                    // Fallback compact floating HP bar before initial badge atlas frame arrives
                    float barY = pinTopLocalY + 0.004f;
                    float barHalfW = 0.016f;
                    appendBox(triVerts, {p.x, barY, p.z}, barHalfW, 0.0022f, 0.0015f, 0.0f, 0.08f, 0.12f, 0.20f, 0.9f);
                    float hpW = barHalfW * std::max(0.05f, std::min(1.0f, u.hpRatio));
                    appendBox(triVerts, {p.x - (barHalfW - hpW), barY + 0.0005f, p.z}, hpW, 0.0020f, 0.0018f, 0.0f, isBlue ? 0.18f : 0.95f, isBlue ? 0.88f : 0.25f, isBlue ? 0.58f : 0.25f, 1.0f);
                }

                if (u.isSelected) {
                    appendRingLines(lineVerts, {p.x, p.y + 0.003f, p.z}, 0.027f, 24, 0.98f, 0.82f, 0.14f, 1.0f);
                }
                if (u.rangeM > 50.0f) {
                    float rLocal = std::min(0.85f, u.rangeM * sc);
                    appendRingLines(lineVerts, {p.x, p.y + 0.0025f, p.z}, rLocal, 36, br, bg, bb, 0.65f);
                }
            }

            // OCOKA Top-3 Recommended Siting Beacons (#1 Emerald, #2 Cyan, #3 Gold)
            for (const auto& sp : gSitingPins) {
                if (!isInsideActiveViewLocked(sp.wx, sp.wy, 0.02f)) continue;
                Vec3 p = worldToTableLocalLocked(sp.wx, sp.wy, 0.0f);
                float pr = sp.rank == 1 ? 0.16f : (sp.rank == 2 ? 0.22f : 0.98f);
                float pg = sp.rank == 1 ? 0.88f : (sp.rank == 2 ? 0.74f : 0.80f);
                float pb = sp.rank == 1 ? 0.58f : (sp.rank == 2 ? 0.96f : 0.14f);
                appendBox(triVerts, {p.x, p.y + 0.024f, p.z}, 0.0045f, 0.024f, 0.0045f, 0.0f, pr, pg, pb, 0.95f);
                appendRingLines(lineVerts, {p.x, p.y + 0.003f, p.z}, 0.022f, 20, pr, pg, pb, 1.0f);
            }

            // True 3D Kinetic Weapon Firing FX (launches from actual 3D shooter altitude `lift0` to target altitude `lift1`!)
            int arcIdx = 0;
            for (const auto& arc : gFireArcs) {
                if (!isInsideActiveViewLocked(arc.x0, arc.y0, 0.08f) && !isInsideActiveViewLocked(arc.x1, arc.y1, 0.08f)) {
                    arcIdx++;
                    continue;
                }
                Vec3 p0 = worldToTableLocalLocked(arc.x0, arc.y0, arc.lift0);
                Vec3 p1 = worldToTableLocalLocked(arc.x1, arc.y1, arc.lift1);
                p0.y += (arc.lift0 > 0.02f) ? 0.006f : 0.011f;
                p1.y += (arc.lift1 > 0.02f) ? 0.006f : 0.009f;
                float dist = v3_len(v3_sub(p1, p0));
                if (dist < 0.005f) { arcIdx++; continue; }

                bool isBlue = (arc.faction == 0);
                float tr = isBlue ? 0.35f : 1.00f;
                float tg = isBlue ? 0.88f : 0.30f;
                float tb = isBlue ? 1.00f : 0.28f;
                float phaseSeed = arcIdx * 0.31f;

                if (arc.fxKind == 2 || arc.fxKind == 3 || arc.fxKind == 5) {
                    // Indirect Tube Artillery Salvo (2), HIMARS/MLRS Rocket Volley (3), or Obscuring Smoke Screen Salvo (5):
                    bool isRocket = (arc.fxKind == 3);
                    bool isSmoke = (arc.fxKind == 5);
                    float apex = isRocket ? std::max(0.09f, dist * 0.42f) : std::max(0.065f, dist * 0.32f);
                    int volley = isRocket ? 4 : (isSmoke ? 2 : 3);
                    float speed = isRocket ? 0.68f : 0.52f;
                    for (int v = 0; v < volley; ++v) {
                        float prog = std::fmod(animClockSec * speed + phaseSeed + float(v) / float(volley), 1.0f);
                        float tailProg = std::max(0.0f, prog - (isRocket ? 0.075f : 0.045f));
                        Vec3 headPt = {
                            p0.x + (p1.x - p0.x) * prog,
                            p0.y + (p1.y - p0.y) * prog + std::sin(prog * 3.14159f) * apex,
                            p0.z + (p1.z - p0.z) * prog
                        };
                        Vec3 tailPt = {
                            p0.x + (p1.x - p0.x) * tailProg,
                            p0.y + (p1.y - p0.y) * tailProg + std::sin(tailProg * 3.14159f) * apex,
                            p0.z + (p1.z - p0.z) * tailProg
                        };
                        if (isSmoke) {
                            appendOrientedTracer(tailPt, headPt, 0.0024f, 0.88f, 0.94f, 1.00f, 0.90f);
                        } else {
                            appendOrientedTracer(tailPt, headPt, isRocket ? 0.0034f : 0.0026f, 1.0f, isRocket ? 0.68f : 0.82f, 0.18f, 0.96f);
                        }
                        if (isRocket) {
                            // White-gray rocket propellant vapor trail behind the warhead
                            float smokeTail = std::max(0.0f, tailProg - 0.09f);
                            Vec3 smkPt = {
                                p0.x + (p1.x - p0.x) * smokeTail,
                                p0.y + (p1.y - p0.y) * smokeTail + std::sin(smokeTail * 3.14159f) * apex,
                                p0.z + (p1.z - p0.z) * smokeTail
                            };
                            lineVerts.push_back({smkPt.x, smkPt.y, smkPt.z, 0.90f, 0.92f, 0.95f, 0.12f});
                            lineVerts.push_back({tailPt.x, tailPt.y, tailPt.z, 0.98f, 0.85f, 0.55f, 0.65f});
                        }
                        if (prog < 0.08f) {
                            appendOctaPuff(p0, 0.0070f, 1.0f, 0.86f, 0.25f, 0.88f);
                        }
                        if (!isSmoke && prog > 0.90f) {
                            appendOctaPuff(p1, isRocket ? 0.0135f : 0.0105f, 1.0f, 0.55f, 0.12f, 0.95f);
                        }
                    }
                    // Billowing 3D Barrage Smoke Plumes rising at target impact zone
                    for (int s = 0; s < 3; ++s) {
                        float lift = std::fmod(animClockSec * 0.45f + s * 0.33f + phaseSeed, 1.0f);
                        Vec3 puff = {
                            p1.x + (s - 1) * 0.011f,
                            p1.y + 0.006f + lift * 0.022f,
                            p1.z + ((s % 2) - 0.5f) * 0.010f
                        };
                        appendOctaPuff(puff, 0.009f + lift * 0.007f, 0.82f, 0.85f, 0.88f, (1.0f - lift) * 0.48f);
                    }
                } else if (arc.fxKind == 1) {
                    // 120mm Main Battle Tank Sabot Rounds: High-velocity flat kinetic bolts + big cannon muzzle flash + armor impact sparks!
                    for (int r = 0; r < 2; ++r) {
                        float prog = std::fmod(animClockSec * 1.95f + phaseSeed + r * 0.5f, 1.0f);
                        float tailP = std::max(0.0f, prog - 0.10f);
                        Vec3 hPt = {p0.x + (p1.x - p0.x) * prog, p0.y + (p1.y - p0.y) * prog + std::sin(prog * 3.14159f) * 0.005f, p0.z + (p1.z - p0.z) * prog};
                        Vec3 tPt = {p0.x + (p1.x - p0.x) * tailP, p0.y + (p1.y - p0.y) * tailP + std::sin(tailP * 3.14159f) * 0.005f, p0.z + (p1.z - p0.z) * tailP};
                        appendOrientedTracer(tPt, hPt, 0.0025f, tr, tg, tb, 0.98f);
                        if (prog < 0.11f) appendOctaPuff(p0, 0.0082f, 1.0f, 0.90f, 0.32f, 0.94f);
                        if (prog > 0.89f) appendOctaPuff(p1, 0.0092f, 1.0f, 0.62f, 0.16f, 0.94f);
                    }
                } else if (arc.fxKind == 4) {
                    // Wire-Guided ATGM / SAM Intercept Missile: wobbling flight path + bright emerald/gold motor + detonation!
                    for (int m = 0; m < 2; ++m) {
                        float prog = std::fmod(animClockSec * 0.95f + phaseSeed + m * 0.5f, 1.0f);
                        float tailP = std::max(0.0f, prog - 0.08f);
                        float wob = std::sin(prog * 20.0f) * 0.0018f;
                        Vec3 hPt = {p0.x + (p1.x - p0.x) * prog, p0.y + (p1.y - p0.y) * prog + std::sin(prog * 3.14159f) * 0.018f + wob, p0.z + (p1.z - p0.z) * prog};
                        Vec3 tPt = {p0.x + (p1.x - p0.x) * tailP, p0.y + (p1.y - p0.y) * tailP + std::sin(tailP * 3.14159f) * 0.018f, p0.z + (p1.z - p0.z) * tailP};
                        appendOrientedTracer(tPt, hPt, 0.0028f, 0.28f, 0.98f, 0.68f, 0.98f);
                        if (prog > 0.90f) appendOctaPuff(p1, 0.010f, 1.0f, 0.75f, 0.20f, 0.95f);
                    }
                } else {
                    // Rapid 4-Round 30mm Autocannon / Infantry GPMG & Rifle Tracer Bursts!
                    for (int b = 0; b < 4; ++b) {
                        float prog = std::fmod(animClockSec * 2.45f + phaseSeed + b * 0.16f, 1.0f);
                        if (prog > 0.82f) continue; // Staggered tactical burst cadence (fire-fire-fire-fire ... pause!)
                        float pNorm = prog / 0.82f;
                        float tailP = std::max(0.0f, pNorm - 0.075f);
                        Vec3 hPt = {p0.x + (p1.x - p0.x) * pNorm, p0.y + (p1.y - p0.y) * pNorm + std::sin(pNorm * 3.14159f) * 0.004f, p0.z + (p1.z - p0.z) * pNorm};
                        Vec3 tPt = {p0.x + (p1.x - p0.x) * tailP, p0.y + (p1.y - p0.y) * tailP + std::sin(tailP * 3.14159f) * 0.004f, p0.z + (p1.z - p0.z) * tailP};
                        appendOrientedTracer(tPt, hPt, 0.0018f, tr, tg, tb, 0.95f);
                        if (pNorm < 0.12f && b == 0) appendOctaPuff(p0, 0.0052f, 1.0f, 0.92f, 0.42f, 0.88f);
                        if (pNorm > 0.88f && b == 0) appendOctaPuff(p1, 0.0058f, 1.0f, 0.72f, 0.25f, 0.85f);
                    }
                }
                arcIdx++;
            }

            // Right-Panel Executive Decision Hover Spotlight Ring on 3D Sand Table!
            if (gHasHighlight) {
                Vec3 hp = worldToTableLocalLocked(gHighlightWx, gHighlightWy, 0.0f);
                float rad = std::max(0.025f, std::min(0.35f, gHighlightRadiusM * sc)) * (0.92f + 0.10f * std::sin(animClockSec * 7.0f));
                appendRingLines(lineVerts, {hp.x, hp.y + 0.004f, hp.z}, rad, 32, 0.99f, 0.84f, 0.15f, 1.0f);
                appendBox(triVerts, {hp.x, hp.y + 0.035f, hp.z}, 0.0035f, 0.035f, 0.0035f, 0.0f, 0.99f, 0.84f, 0.15f, 0.85f);
            }

            // =========================================================================
            // ALLIED COALITION 3D SAND-TABLE PRESENCE (STRICTLY SAME-FACTION ONLY!)
            // - Remote VR Commanders: 3D Tactical Visor Bust + 2 Pearl White-Glove Hands + Floating Rank Crest
            // - 2D Desktop / Co-Located Same-Room Commanders: 3D Rim Station Beacon + Floating Rank Crest
            // - Shared 3D Laser Pointers, 6s Tactical Pings, 3D Support Pillars, Order Vectors & MSD Rings
            // =========================================================================
            auto emitAtlasBillboardLocal = [&](Vec3 localAnchor, int slotIdx, float halfW, float halfH) {
                if (!hasValidBadgeAtlas || slotIdx < 0 || slotIdx >= activeBadgeCols * activeBadgeRows) return;
                int col = slotIdx % activeBadgeCols;
                int row = slotIdx / activeBadgeCols;
                float u0 = float(col) / float(activeBadgeCols);
                float u1 = float(col + 1) / float(activeBadgeCols);
                float v0 = float(row) / float(activeBadgeRows);
                float v1 = float(row + 1) / float(activeBadgeRows);

                Vec3 bbAnchor = v3_add(gTablePos, quat_rotate(tableRot, v3_scale(localAnchor, gTableScale)));
                Vec3 toEye = v3_norm(v3_sub(headCenter, bbAnchor));
                Vec3 bRight = v3_norm(v3_cross(v3(0.0f, 1.0f, 0.0f), toEye));
                Vec3 bUp = v3_norm(v3_cross(toEye, bRight));

                float hw = halfW * bbScaleClamp;
                float hh = halfH * bbScaleClamp;
                Vec3 tl = v3_add(bbAnchor, v3_add(v3_scale(bRight, -hw), v3_scale(bUp,  hh)));
                Vec3 tr = v3_add(bbAnchor, v3_add(v3_scale(bRight,  hw), v3_scale(bUp,  hh)));
                Vec3 brPt = v3_add(bbAnchor, v3_add(v3_scale(bRight,  hw), v3_scale(bUp, -hh)));
                Vec3 bl = v3_add(bbAnchor, v3_add(v3_scale(bRight, -hw), v3_scale(bUp, -hh)));

                billboardVerts.push_back({tl.x, tl.y, tl.z, u0, v0});
                billboardVerts.push_back({bl.x, bl.y, bl.z, u0, v1});
                billboardVerts.push_back({brPt.x, brPt.y, brPt.z, u1, v1});
                billboardVerts.push_back({tl.x, tl.y, tl.z, u0, v0});
                billboardVerts.push_back({brPt.x, brPt.y, brPt.z, u1, v1});
                billboardVerts.push_back({tr.x, tr.y, tr.z, u1, v0});
            };

            // Oriented lit box helper where yaw=0 faces -Z (North across table) and pitch<0 tilts -Z face downward
            auto emitTeammateLitBox = [&](Vec3 pivot, Vec3 offset, Vec3 halfExt, float yawRad, float pitchRad, float r, float g, float b, float a) {
                float cp = std::cos(pitchRad), sp = std::sin(pitchRad);
                float cy = std::cos(yawRad), sy = std::sin(yawRad);
                auto xformVec = [&](Vec3 v) -> Vec3 {
                    Vec3 vp = {v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp};
                    return {vp.x * cy + vp.z * sy, vp.y, -vp.x * sy + vp.z * cy};
                };
                auto pt = [&](float x, float y, float z) -> Vec3 {
                    return v3_add(pivot, xformVec({offset.x + x, offset.y + y, offset.z + z}));
                };
                float hx = halfExt.x, hy = halfExt.y, hz = halfExt.z;
                Vec3 p000 = pt(-hx,-hy,-hz), p100 = pt(hx,-hy,-hz), p101 = pt(hx,-hy,hz), p001 = pt(-hx,-hy,hz);
                Vec3 p010 = pt(-hx, hy,-hz), p110 = pt(hx, hy,-hz), p111 = pt(hx, hy,hz), p011 = pt(-hx, hy,hz);
                emitLitQuad(p010, p011, p111, p110, xformVec({0, 1, 0}), r, g, b, a);
                emitLitQuad(p000, p100, p101, p001, xformVec({0,-1, 0}), r * 0.72f, g * 0.72f, b * 0.72f, a);
                emitLitQuad(p001, p101, p111, p011, xformVec({0, 0, 1}), r * 0.88f, g * 0.88f, b * 0.88f, a);
                emitLitQuad(p100, p000, p010, p110, xformVec({0, 0,-1}), r, g, b, a);
                emitLitQuad(p101, p100, p110, p111, xformVec({1, 0, 0}), r * 0.92f, g * 0.92f, b * 0.92f, a);
                emitLitQuad(p000, p001, p011, p010, xformVec({-1,0, 0}), r * 0.92f, g * 0.92f, b * 0.92f, a);
            };

            auto drawTeammateWhiteGloveHand = [&](Vec3 handPos, float yawRad, float pinchAmt, bool isRight, float cr, float cg, float cb) {
                float side = isRight ? 1.0f : -1.0f;
                // Pearl-white tactical glove palm + coalition wrist cuff
                emitTeammateLitBox(handPos, {0.0f, 0.0f, 0.008f}, {0.030f, 0.010f, 0.034f}, yawRad, -0.18f, 0.93f, 0.96f, 1.00f, 0.96f);
                emitTeammateLitBox(handPos, {0.0f, 0.001f, 0.044f}, {0.027f, 0.011f, 0.010f}, yawRad, -0.18f, cr, cg, cb, 0.98f);
                // Extended index finger + thumb closing smoothly with pinchAmt
                float closeOff = pinchAmt * 0.012f;
                emitTeammateLitBox(handPos, {-side * 0.016f, -closeOff * 0.4f, -0.042f}, {0.0065f, 0.0065f, 0.022f}, yawRad, -0.18f, 0.96f, 0.98f, 1.00f, 0.98f);
                emitTeammateLitBox(handPos, {-side * (0.030f - closeOff), -0.008f + closeOff * 0.3f, -0.022f}, {0.0070f, 0.0065f, 0.018f}, yawRad - side * 0.35f, -0.15f, 0.94f, 0.97f, 1.00f, 0.98f);
                // Curled middle & ring glove fingers
                emitTeammateLitBox(handPos, {0.002f, -0.004f, -0.033f}, {0.0065f, 0.0065f, 0.015f}, yawRad, -0.38f, 0.90f, 0.94f, 0.99f, 0.96f);
                emitTeammateLitBox(handPos, {side * 0.018f, -0.005f, -0.030f}, {0.0065f, 0.0065f, 0.013f}, yawRad, -0.42f, 0.88f, 0.92f, 0.98f, 0.96f);
                if (pinchAmt > 0.45f) {
                    Vec3 spark = {handPos.x, handPos.y - 0.004f, handPos.z};
                    appendOctaPuff(spark, 0.009f, cr, cg, cb, 0.88f);
                }
            };

            for (size_t pi = 0; pi < gAlliedTeammates.size(); ++pi) {
                const auto& tp = gAlliedTeammates[pi];
                if (!gCoLocatedSameRoom && tp.deviceKind == 1) {
                    // 3D Tactical Command Visor Headset + Collar Crest
                    emitTeammateLitBox(tp.headL, {0.0f, 0.0f, 0.0f}, {0.078f, 0.042f, 0.062f}, tp.headYaw, tp.headPitch, 0.12f, 0.18f, 0.28f, 0.96f);
                    // Glowing Coalition Optical Visor Strip on Front (-Z) Face
                    emitTeammateLitBox(tp.headL, {0.0f, -0.002f, -0.064f}, {0.070f, 0.022f, 0.006f}, tp.headYaw, tp.headPitch, tp.cr, tp.cg, tp.cb, 0.98f);
                    // Crown Strap & Tactical Shoulder Collar Chevron
                    emitTeammateLitBox(tp.headL, {0.0f, 0.045f, 0.004f}, {0.024f, 0.006f, 0.056f}, tp.headYaw, tp.headPitch, 0.20f, 0.28f, 0.40f, 0.95f);
                    emitTeammateLitBox({tp.headL.x, tp.headL.y - 0.115f, tp.headL.z}, {0.0f, 0.0f, 0.015f}, {0.118f, 0.013f, 0.034f}, tp.headYaw, 0.0f, 0.10f, 0.16f, 0.26f, 0.90f);
                    emitTeammateLitBox({tp.headL.x, tp.headL.y - 0.106f, tp.headL.z}, {0.0f, 0.0f, -0.018f}, {0.082f, 0.005f, 0.006f}, tp.headYaw, 0.0f, tp.cr, tp.cg, tp.cb, 0.95f);

                    if (tp.lValid) {
                        drawTeammateWhiteGloveHand(tp.lHandL, tp.headYaw, tp.lPinch, false, tp.cr, tp.cg, tp.cb);
                    }
                    if (tp.rValid) {
                        drawTeammateWhiteGloveHand(tp.rHandL, tp.headYaw, tp.rPinch, true, tp.cr, tp.cg, tp.cb);
                    }
                } else {
                    // 2D Desktop Teammate OR Co-Located Same-Room Passthrough Station Beacon (no duplicate virtual hands!)
                    Vec3 rimBase = {tp.headL.x, 0.02f, tp.headL.z};
                    appendRingLines(lineVerts, rimBase, 0.055f, 24, tp.cr, tp.cg, tp.cb, 0.85f);
                    lineVerts.push_back({rimBase.x, rimBase.y, rimBase.z, tp.cr, tp.cg, tp.cb, 0.35f});
                    lineVerts.push_back({tp.headL.x, tp.headL.y + 0.06f, tp.headL.z, tp.cr, tp.cg, tp.cb, 0.88f});
                }

                if (tp.crestSlotIdx >= 0) {
                    emitAtlasBillboardLocal({tp.headL.x, tp.headL.y + 0.115f, tp.headL.z}, tp.crestSlotIdx, 0.052f, 0.026f);
                }
            }

            // Render Allied Tactical Markers (Laser Pointers, 6s Pings, Support Pillars, Order Vectors & Fires MSD Rings)
            for (const auto& mk : gAlliedMarkers) {
                Vec3 p0 = worldToTableLocalLocked(mk.wx0, mk.wy0, 0.0f);
                if (mk.kind == 0) {
                    // Shared 3D Laser Pointer + Surface Reticle
                    Vec3 src = {p0.x, p0.y + 0.24f, p0.z};
                    if (mk.fromPeerIdx >= 0 && mk.fromPeerIdx < (int)gAlliedTeammates.size()) {
                        const auto& tp = gAlliedTeammates[mk.fromPeerIdx];
                        if (!gCoLocatedSameRoom && tp.deviceKind == 1 && tp.rValid) {
                            src = tp.rHandL;
                        } else if (!gCoLocatedSameRoom && tp.deviceKind == 1 && tp.lValid) {
                            src = tp.lHandL;
                        } else {
                            src = {tp.headL.x, tp.headL.y - 0.04f, tp.headL.z};
                        }
                    }
                    lineVerts.push_back({src.x, src.y, src.z, mk.cr, mk.cg, mk.cb, 0.38f});
                    lineVerts.push_back({p0.x, p0.y + 0.003f, p0.z, mk.cr, mk.cg, mk.cb, 0.96f});
                    float pulseR = 0.018f + 0.004f * std::sin(animClockSec * 6.5f);
                    appendRingLines(lineVerts, {p0.x, p0.y + 0.0035f, p0.z}, pulseR, 20, mk.cr, mk.cg, mk.cb, 0.95f);
                    appendRingLines(lineVerts, {p0.x, p0.y + 0.0035f, p0.z}, 0.006f, 12, 1.0f, 1.0f, 1.0f, 0.95f);
                } else if (mk.kind == 1) {
                    // 6-Second Pulsing 3D Tactical Terrain Ping + Callout Billboard
                    for (int w = 0; w < 3; ++w) {
                        float wave = std::fmod(animClockSec * 1.15f + w * 0.33f, 1.0f);
                        appendRingLines(lineVerts, {p0.x, p0.y + 0.004f, p0.z}, 0.012f + wave * 0.058f, 24, mk.cr, mk.cg, mk.cb, (1.0f - wave) * 0.95f);
                    }
                    float bob = 0.036f + 0.007f * std::sin(animClockSec * 5.5f);
                    appendOctaPuff({p0.x, p0.y + bob, p0.z}, 0.011f, mk.cr, mk.cg, mk.cb, 0.96f);
                    lineVerts.push_back({p0.x, p0.y + 0.003f, p0.z, mk.cr, mk.cg, mk.cb, 0.95f});
                    lineVerts.push_back({p0.x, p0.y + bob + 0.025f, p0.z, mk.cr, mk.cg, mk.cb, 0.95f});
                    if (mk.calloutSlotIdx >= 0) {
                        emitAtlasBillboardLocal({p0.x, p0.y + bob + 0.048f, p0.z}, mk.calloutSlotIdx, 0.048f, 0.024f);
                    }
                } else if (mk.kind == 2) {
                    // 3D Upward Support Request Holographic Beacon Pillar
                    float colH = 0.21f;
                    appendBox(triVerts, {p0.x, p0.y + colH * 0.5f, p0.z}, 0.0048f, colH * 0.5f, 0.0048f, animClockSec * 1.4f, mk.cr, mk.cg, mk.cb, 0.72f);
                    for (int r = 0; r < 3; ++r) {
                        float climb = std::fmod(animClockSec * 0.75f + r * 0.33f, 1.0f);
                        appendRingLines(lineVerts, {p0.x, p0.y + 0.006f + climb * colH, p0.z}, 0.026f * (1.0f - 0.35f * climb), 20, mk.cr, mk.cg, mk.cb, 0.92f);
                    }
                    if (mk.calloutSlotIdx >= 0) {
                        emitAtlasBillboardLocal({p0.x, p0.y + colH + 0.026f, p0.z}, mk.calloutSlotIdx, 0.050f, 0.025f);
                    }
                } else if (mk.kind == 3) {
                    // Allied Teammate Planned Maneuver Order Vector
                    const int SEGS = 8;
                    Vec3 prev = p0;
                    prev.y += 0.0045f;
                    Vec3 endP = worldToTableLocalLocked(mk.wx1, mk.wy1, 0.0f);
                    endP.y += 0.0045f;
                    for (int s = 1; s <= SEGS; ++s) {
                        float t = float(s) / float(SEGS);
                        Vec3 cur = worldToTableLocalLocked(mk.wx0 + (mk.wx1 - mk.wx0) * t, mk.wy0 + (mk.wy1 - mk.wy0) * t, 0.0f);
                        cur.y += 0.0045f;
                        lineVerts.push_back({prev.x, prev.y, prev.z, mk.cr, mk.cg, mk.cb, 0.86f});
                        lineVerts.push_back({cur.x, cur.y, cur.z, mk.cr, mk.cg, mk.cb, 0.92f});
                        prev = cur;
                    }
                    Vec3 dir = v3_sub(endP, p0);
                    dir.y = 0.0f;
                    if (v3_len(dir) > 0.012f) {
                        Vec3 fwd = v3_norm(dir);
                        Vec3 side = {-fwd.z, 0.0f, fwd.x};
                        Vec3 wL = v3_add(endP, v3_add(v3_scale(fwd, -0.018f), v3_scale(side,  0.011f)));
                        Vec3 wR = v3_add(endP, v3_add(v3_scale(fwd, -0.018f), v3_scale(side, -0.011f)));
                        lineVerts.push_back({endP.x, endP.y, endP.z, mk.cr, mk.cg, mk.cb, 0.98f});
                        lineVerts.push_back({wL.x, wL.y, wL.z, mk.cr, mk.cg, mk.cb, 0.98f});
                        lineVerts.push_back({endP.x, endP.y, endP.z, mk.cr, mk.cg, mk.cb, 0.98f});
                        lineVerts.push_back({wR.x, wR.y, wR.z, mk.cr, mk.cg, mk.cb, 0.98f});
                    }
                } else if (mk.kind == 4) {
                    // Allied Fires Danger-Close MSD Deconfliction Ring
                    float msdR = std::max(0.030f, std::min(0.68f, mk.wx1 * sc));
                    float pulse = 0.97f + 0.04f * std::sin(animClockSec * 5.0f);
                    appendRingLines(lineVerts, {p0.x, p0.y + 0.004f, p0.z}, msdR * pulse, 36, mk.cr, mk.cg, mk.cb, 0.85f);
                    appendRingLines(lineVerts, {p0.x, p0.y + 0.004f, p0.z}, msdR * 0.88f, 28, 0.99f, 0.82f, 0.16f, 0.52f);
                }
            }

            // Shared Lit 3D Miniature Primitive Helpers for Dense Urban Jungle Crests, 3D Bridges & 8 CNI Utility Categories
            auto emitInfraBoxAt = [&](Vec3 basePos, float yaw, float scale, float lx, float ly, float lz, float hx, float hy, float hz, float pitchX, float yawY, float r, float g, float b) {
                float cy = std::cos(yaw), sy = std::sin(yaw);
                auto rotL = [](Vec3 v, float px, float yy) -> Vec3 {
                    float cp = std::cos(px), sp = std::sin(px);
                    Vec3 vp = {v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp};
                    float c2 = std::cos(yy), s2 = std::sin(yy);
                    return {vp.x * c2 + vp.z * s2, vp.y, -vp.x * s2 + vp.z * c2};
                };
                auto pt = [&](float x, float y, float z) -> Vec3 {
                    Vec3 rl = rotL({x, y, z}, pitchX, yawY);
                    Vec3 sp = {(lx + rl.x) * scale, (ly + rl.y) * scale, (lz + rl.z) * scale};
                    return {basePos.x + sp.x * cy + sp.z * sy, basePos.y + sp.y, basePos.z - sp.x * sy + sp.z * cy};
                };
                auto nm = [&](float nx, float ny, float nz) -> Vec3 {
                    Vec3 rl = rotL({nx, ny, nz}, pitchX, yawY);
                    return v3_norm({rl.x * cy + rl.z * sy, rl.y, -rl.x * sy + rl.z * cy});
                };
                Vec3 p000 = pt(-hx,-hy,-hz), p100 = pt(hx,-hy,-hz), p101 = pt(hx,-hy,hz), p001 = pt(-hx,-hy,hz);
                Vec3 p010 = pt(-hx, hy,-hz), p110 = pt(hx, hy,-hz), p111 = pt(hx, hy,hz), p011 = pt(-hx, hy,hz);
                emitLitQuad(p010, p011, p111, p110, nm(0, 1, 0), r, g, b, 0.98f);
                emitLitQuad(p000, p100, p101, p001, nm(0,-1, 0), r * 0.70f, g * 0.70f, b * 0.70f, 0.98f);
                emitLitQuad(p001, p101, p111, p011, nm(0, 0, 1), r * 0.92f, g * 0.92f, b * 0.92f, 0.98f);
                emitLitQuad(p100, p000, p010, p110, nm(0, 0,-1), r * 0.92f, g * 0.92f, b * 0.92f, 0.98f);
                emitLitQuad(p101, p100, p110, p111, nm(1, 0, 0), r * 0.86f, g * 0.86f, b * 0.86f, 0.98f);
                emitLitQuad(p000, p001, p011, p010, nm(-1,0, 0), r * 0.86f, g * 0.86f, b * 0.86f, 0.98f);
            };

            auto emitInfraCylZAt = [&](Vec3 basePos, float yaw, float scale, float lx, float ly, float lz, float rBack, float rFront, float halfLen, float pitchX, float yawY, int segs, float r, float g, float b) {
                float cy = std::cos(yaw), sy = std::sin(yaw);
                auto rotL = [](Vec3 v, float px, float yy) -> Vec3 {
                    float cp = std::cos(px), sp = std::sin(px);
                    Vec3 vp = {v.x, v.y * cp - v.z * sp, v.y * sp + v.z * cp};
                    float c2 = std::cos(yy), s2 = std::sin(yy);
                    return {vp.x * c2 + vp.z * s2, vp.y, -vp.x * s2 + vp.z * c2};
                };
                auto pt = [&](float x, float y, float z) -> Vec3 {
                    Vec3 rl = rotL({x, y, z}, pitchX, yawY);
                    Vec3 sp = {(lx + rl.x) * scale, (ly + rl.y) * scale, (lz + rl.z) * scale};
                    return {basePos.x + sp.x * cy + sp.z * sy, basePos.y + sp.y, basePos.z - sp.x * sy + sp.z * cy};
                };
                auto nm = [&](Vec3 ld) -> Vec3 {
                    Vec3 rl = rotL(ld, pitchX, yawY);
                    return v3_norm({rl.x * cy + rl.z * sy, rl.y, -rl.x * sy + rl.z * cy});
                };
                Vec3 nFront = nm({0, 0, 1});
                Vec3 nBack  = nm({0, 0,-1});
                Vec3 cFront = pt(0, 0, halfLen);
                Vec3 cBack  = pt(0, 0, -halfLen);
                for (int s = 0; s < segs; ++s) {
                    float a0 = (float(s) / segs) * 6.2831853f;
                    float a1 = (float(s + 1) / segs) * 6.2831853f;
                    float c0 = std::cos(a0), s0 = std::sin(a0);
                    float c1 = std::cos(a1), s1 = std::sin(a1);
                    Vec3 b0 = pt(c0 * rBack,  s0 * rBack,  -halfLen);
                    Vec3 b1 = pt(c1 * rBack,  s1 * rBack,  -halfLen);
                    Vec3 f1 = pt(c1 * rFront, s1 * rFront,  halfLen);
                    Vec3 f0 = pt(c0 * rFront, s0 * rFront,  halfLen);
                    Vec3 nSide = nm({(c0 + c1) * 0.5f, (s0 + s1) * 0.5f, (rBack - rFront) / std::max(0.0008f, 2.0f * halfLen)});
                    emitLitQuad(b0, b1, f1, f0, nSide, r, g, b, 0.98f);
                    if (rFront > 0.0003f) {
                        litUnitVerts.push_back({cFront.x, cFront.y, cFront.z, nFront.x, nFront.y, nFront.z, r, g, b, 0.98f});
                        litUnitVerts.push_back({f0.x, f0.y, f0.z, nFront.x, nFront.y, nFront.z, r, g, b, 0.98f});
                        litUnitVerts.push_back({f1.x, f1.y, f1.z, nFront.x, nFront.y, nFront.z, r, g, b, 0.98f});
                    }
                    if (rBack > 0.0003f) {
                        litUnitVerts.push_back({cBack.x, cBack.y, cBack.z, nBack.x, nBack.y, nBack.z, r, g, b, 0.98f});
                        litUnitVerts.push_back({b1.x, b1.y, b1.z, nBack.x, nBack.y, nBack.z, r, g, b, 0.98f});
                        litUnitVerts.push_back({b0.x, b0.y, b0.z, nBack.x, nBack.y, nBack.z, r, g, b, 0.98f});
                    }
                }
            };

            auto emitInfraDiscYAt = [&](Vec3 basePos, float yaw, float scale, float lx, float ly, float lz, float rBot, float rTop, float halfH, int segs, float r, float g, float b) {
                emitInfraCylZAt(basePos, yaw, scale, lx, ly, lz, rBot, rTop, halfH, -1.5707963f, 0.0f, segs, r, g, b);
            };

            // Doctrinal MCOO / S2 3D Dense Urban Jungle Zones (Contoured 3D Perimeter Curtain + Tiered 3D Skyline Crest + Floating 3D Holographic Placard!)
            if (gShowBuildings && !gUrbanZones.empty()) {
                float crestScale = (viewSpanW > 55000.0f) ? 0.88f : ((viewSpanW < 14000.0f) ? 1.16f : 1.00f);
                for (const auto& z : gUrbanZones) {
                    bool anyIn = isInsideActiveViewLocked(z.cx, z.cy, 0.05f);
                    if (!anyIn) {
                        for (int k = 0; k < 12; ++k) {
                            if (isInsideActiveViewLocked(z.polyWx[k], z.polyWy[k], 0.05f)) {
                                anyIn = true;
                                break;
                            }
                        }
                    }
                    if (!anyIn) continue;

                    float pct = std::max(0.0f, std::min(100.0f, z.integrityPct));
                    float baseR = 0.96f, baseG = 0.62f, baseB = 0.10f;
                    if (pct < 65.0f) { baseR = 0.94f; baseG = 0.25f; baseB = 0.22f; }
                    else if (z.tier == 1) { baseR = 0.98f; baseG = 0.45f; baseB = 0.10f; } // High-Rise Canyon
                    else if (z.tier == 3) { baseR = 0.92f; baseG = 0.76f; baseB = 0.14f; } // Heavy Industrial

                    float posR = baseR, posG = baseG, posB = baseB;
                    if (z.postureCode == 1) { posR = 0.22f; posG = 0.74f; posB = 0.98f; }      // BYPASS (Cyan)
                    else if (z.postureCode == 2) { posR = 0.75f; posG = 0.52f; posB = 0.99f; } // ISOLATE (Violet)
                    else if (z.postureCode == 3) { posR = 0.20f; posG = 0.84f; posB = 0.60f; } // CLEAR (Emerald)
                    else if (z.postureCode == 4) { posR = 0.96f; posG = 0.26f; posB = 0.28f; } // LEVEL (Crimson)

                    auto clampOnTbl = [&](Vec3 v) -> Vec3 {
                        v.x = std::max(-halfW, std::min(halfW, v.x));
                        v.z = std::max(-halfD, std::min(halfD, v.z));
                        v.y = std::max(0.0006f, v.y);
                        return v;
                    };

                    Vec3 cTbl = clampOnTbl(worldToTableLocalLocked(z.cx, z.cy, 0.0f));
                    Vec3 ringPts[12];
                    for (int k = 0; k < 12; ++k) {
                        Vec3 pt = clampOnTbl(worldToTableLocalLocked(z.polyWx[k], z.polyWy[k], 0.0f));
                        pt.y += 0.0006f;
                        ringPts[k] = pt;
                    }

                    float wallH = (z.tier == 1 ? 0.0115f : (z.tier == 3 ? 0.0070f : 0.0088f)) * (0.55f + 0.45f * (pct / 100.0f));
                    for (int k = 0; k < 12; ++k) {
                        const Vec3& a = ringPts[k];
                        const Vec3& b = ringPts[(k + 1) % 12];
                        Vec3 aTop = {a.x, a.y + wallH, a.z};
                        Vec3 bTop = {b.x, b.y + wallH, b.z};

                        // Translucent 3D Holographic Perimeter Curtain Wall (depthWrite disabled so satellite roads & units behind stay 100% crisp!)
                        transTriVerts.push_back({a.x, a.y, a.z, posR, posG, posB, 0.15f});
                        transTriVerts.push_back({b.x, b.y, b.z, posR, posG, posB, 0.15f});
                        transTriVerts.push_back({bTop.x, bTop.y, bTop.z, posR, posG, posB, 0.32f});

                        transTriVerts.push_back({a.x, a.y, a.z, posR, posG, posB, 0.15f});
                        transTriVerts.push_back({bTop.x, bTop.y, bTop.z, posR, posG, posB, 0.32f});
                        transTriVerts.push_back({aTop.x, aTop.y, aTop.z, posR, posG, posB, 0.32f});

                        // Ultra-subtle 6% interior MCOO polygon tint (preserves 100% of high-res satellite streets & rooftops!)
                        transTriVerts.push_back({cTbl.x, cTbl.y + 0.0005f, cTbl.z, baseR, baseG, baseB, 0.06f});
                        transTriVerts.push_back({a.x, a.y + 0.0002f, a.z, baseR, baseG, baseB, 0.06f});
                        transTriVerts.push_back({b.x, b.y + 0.0002f, b.z, baseR, baseG, baseB, 0.06f});

                        // Crisp glowing top rim, ground contour & vertical corner stanchions
                        lineVerts.push_back({aTop.x, aTop.y, aTop.z, posR, posG, posB, 0.94f});
                        lineVerts.push_back({bTop.x, bTop.y, bTop.z, posR, posG, posB, 0.94f});
                        lineVerts.push_back({a.x, a.y + 0.0002f, a.z, baseR, baseG, baseB, 0.62f});
                        lineVerts.push_back({b.x, b.y + 0.0002f, b.z, baseR, baseG, baseB, 0.62f});
                        lineVerts.push_back({a.x, a.y, a.z, posR, posG, posB, 0.45f});
                        lineVerts.push_back({aTop.x, aTop.y, aTop.z, posR, posG, posB, 0.78f});
                    }

                    // Sculpted Lit 3D Tiered Urban Canopy Crest Miniature + Floating Eye-Facing 3D Holographic Label at Zone Anchor
                    if (isInsideActiveViewLocked(z.cx, z.cy, 0.025f)) {
                        Vec3 p = worldToTableLocalLocked(z.cx, z.cy, 0.0f);
                        p.y = std::max(0.0008f, p.y);
                        float bdaH = 0.35f + 0.65f * (pct / 100.0f);
                        float twR = (pct < 60.0f) ? 0.56f : (z.tier == 1 ? 0.98f : (z.tier == 3 ? 0.95f : 0.97f));
                        float twG = (pct < 60.0f) ? 0.24f : (z.tier == 1 ? 0.68f : (z.tier == 3 ? 0.84f : 0.78f));
                        float twB = (pct < 60.0f) ? 0.14f : (z.tier == 1 ? 0.36f : (z.tier == 3 ? 0.26f : 0.30f));

                        // Octagonal dark slate base plinth
                        emitInfraDiscYAt(p, 0.0f, crestScale, 0.0f, 0.0008f, 0.0f, 0.0108f, 0.0096f, 0.0007f, 8, 0.14f, 0.19f, 0.27f);
                        float crestTopLocal = 0.018f;

                        if (z.tier == 1) {
                            // Tier 1 — High-Rise Concrete Canyon: Stepped central skyscraper spire + glowing crown + 3 flanking high-rises
                            float mainH = (0.0185f + std::min(0.0085f, (z.canopyHm / 240.0f) * 0.0085f)) * bdaH;
                            emitInfraBoxAt(p, 0.0f, crestScale, 0.0f, 0.0015f + mainH * 0.5f, 0.0f, 0.0022f, mainH * 0.5f, 0.0022f, 0, 0, twR, twG, twB);
                            emitInfraBoxAt(p, 0.0f, crestScale, 0.0f, 0.0015f + mainH * 1.12f, 0.0f, 0.0013f, mainH * 0.12f, 0.0013f, 0, 0, posR, posG, posB);
                            const float subs[3][3] = {{-0.0046f, 0.0020f, 0.68f}, {0.0046f, 0.0018f, 0.58f}, {0.0008f, -0.0046f, 0.50f}};
                            for (int s = 0; s < 3; ++s) {
                                float sh = mainH * subs[s][2];
                                emitInfraBoxAt(p, 0.0f, crestScale, subs[s][0], 0.0015f + sh * 0.5f, subs[s][1], 0.0017f, sh * 0.5f, 0.0017f, 0, 0, twR * 0.90f, twG * 0.90f, twB * 0.90f);
                            }
                            crestTopLocal = 0.0015f + mainH * 1.26f;
                        } else if (z.tier == 3) {
                            // Tier 3 — Heavy Industrial Complex: Dual warehouse halls + twin industrial stacks
                            float hallH = 0.0066f * bdaH;
                            emitInfraBoxAt(p, 0.0f, crestScale, -0.0010f, 0.0015f + hallH * 0.5f, -0.0026f, 0.0054f, hallH * 0.5f, 0.0018f, 0, 0, twR, twG, twB);
                            emitInfraBoxAt(p, 0.0f, crestScale, -0.0010f, 0.0015f + hallH * 0.5f,  0.0026f, 0.0054f, hallH * 0.5f, 0.0018f, 0, 0, twR * 0.92f, twG * 0.92f, twB * 0.92f);
                            float stH = 0.0145f * bdaH;
                            emitInfraDiscYAt(p, 0.0f, crestScale, 0.0054f, 0.0015f + stH * 0.5f, -0.0024f, 0.0011f, 0.0008f, stH * 0.5f, 8, posR, posG, posB);
                            emitInfraDiscYAt(p, 0.0f, crestScale, 0.0054f, 0.0015f + stH * 0.5f,  0.0024f, 0.0011f, 0.0008f, stH * 0.5f, 8, posR, posG, posB);
                            crestTopLocal = 0.0015f + stH + 0.0010f;
                        } else {
                            // Tier 2 — Dense Urban / Shophouse Jungle: 4 staggered urban blocks framing a cross-street alley
                            const float blks[4][3] = {
                                {-0.0032f, -0.0030f, 0.0136f},
                                { 0.0034f, -0.0028f, 0.0110f},
                                {-0.0030f,  0.0032f, 0.0104f},
                                { 0.0032f,  0.0032f, 0.0126f}
                            };
                            for (int b = 0; b < 4; ++b) {
                                float bh = blks[b][2] * bdaH;
                                emitInfraBoxAt(p, 0.0f, crestScale, blks[b][0], 0.0015f + bh * 0.5f, blks[b][1], 0.0020f, bh * 0.5f, 0.0020f, 0, 0, twR, twG, twB);
                            }
                            crestTopLocal = 0.0015f + 0.0145f * bdaH;
                        }

                        if (z.postureCode != 0 || pct < 75.0f) {
                            appendRingLines(lineVerts, {p.x, p.y + 0.0016f, p.z}, 0.0145f * crestScale, 24, posR, posG, posB, 0.95f);
                        }

                        if (z.badgeSlotIdx >= 0) {
                            float pinBaseY = p.y + crestTopLocal * crestScale;
                            float pinTopY = pinBaseY + 0.014f;
                            lineVerts.push_back({p.x, pinBaseY, p.z, posR, posG, posB, 0.72f});
                            lineVerts.push_back({p.x, pinTopY, p.z, posR, posG, posB, 0.96f});
                            emitAtlasBillboardLocal({p.x, pinTopY + 0.0135f, p.z}, z.badgeSlotIdx, 0.0365f, 0.0155f);
                        }
                    }
                }
            }

            // Lit 3D Strategic Bridges & 8 Critical National Infrastructure (CNI) 3D Miniature Models
            if (gShowInfra && (!gInfraBridges.empty() || !gInfraUtilities.empty())) {

                // 1. True 3D Bridges (Elevated Deck, Parapet Girders, Water Piers & Cable-Stayed H-Pylons on Major Crossings)
                for (const auto& br : gInfraBridges) {
                    float midWx = (br.wx0 + br.wx1) * 0.5f;
                    float midWy = (br.wy0 + br.wy1) * 0.5f;
                    if (!isInsideActiveViewLocked(br.wx0, br.wy0, 0.06f) &&
                        !isInsideActiveViewLocked(br.wx1, br.wy1, 0.06f) &&
                        !isInsideActiveViewLocked(midWx, midWy, 0.06f)) {
                        continue;
                    }
                    Vec3 pA = worldToTableLocalLocked(br.wx0, br.wy0, 0.0f);
                    Vec3 pB = worldToTableLocalLocked(br.wx1, br.wy1, 0.0f);
                    float dx = pB.x - pA.x;
                    float dz = pB.z - pA.z;
                    float spanT = std::sqrt(dx * dx + dz * dz);
                    if (spanT < 0.0020f) continue;

                    float yaw = std::atan2(dx, dz);
                    float cy = std::cos(yaw), sy = std::sin(yaw);
                    float halfSpan = std::max(0.0040f, spanT * 0.5f);
                    float realW = (br.clsCode == 1) ? 26.0f : (br.clsCode == 2 ? 14.0f : 19.0f);
                    float deckHalfW = std::max(0.0021f, std::min(0.0110f, realW * sc * 0.5f));
                    float clearance = std::max(0.0032f, std::min(0.0105f, spanT * 0.075f));
                    float waterY = std::min(pA.y, pB.y) - 0.0006f;
                    float deckY = std::max(std::max(pA.y, pB.y), 0.0006f) + clearance;
                    Vec3 midBase = {(pA.x + pB.x) * 0.5f, deckY, (pA.z + pB.z) * 0.5f};

                    float gr = 0.80f, gg = 0.86f, gb = 0.94f;
                    if (br.clsCode == 1) { gr = 0.96f; gg = 0.72f; gb = 0.16f; }       // Motorway / Causeway / Second Link
                    else if (br.clsCode == 2) { gr = 0.68f; gg = 0.48f; gb = 0.98f; }  // Rail Viaduct

                    // Elevated asphalt/ballast roadway deck + raised steel side parapet girders + center median stripe
                    emitInfraBoxAt(midBase, yaw, 1.0f, 0.0f, 0.0f, 0.0f, deckHalfW, 0.0007f, halfSpan, 0, 0, 0.24f, 0.29f, 0.36f);
                    emitInfraBoxAt(midBase, yaw, 1.0f, -deckHalfW - 0.0004f, 0.0009f, 0.0f, 0.00055f, 0.0012f, halfSpan, 0, 0, gr, gg, gb);
                    emitInfraBoxAt(midBase, yaw, 1.0f,  deckHalfW + 0.0004f, 0.0009f, 0.0f, 0.00055f, 0.0012f, halfSpan, 0, 0, gr, gg, gb);
                    emitInfraBoxAt(midBase, yaw, 1.0f, 0.0f, 0.0008f, 0.0f, 0.00028f, 0.00018f, halfSpan * 0.96f, 0, 0, gr, gg, gb);

                    // Water / Riverbed Concrete Support Piers
                    float pierHalfH = std::max(0.0012f, (deckY - waterY) * 0.5f);
                    float pierMidY = (waterY + deckY) * 0.5f - deckY;
                    int numPiers = std::max(2, std::min(6, (int)std::round(halfSpan * 2.0f / 0.016f)));
                    for (int pk = 0; pk < numPiers; ++pk) {
                        float frac = -0.74f + (1.48f * float(pk)) / float(std::max(1, numPiers - 1));
                        float pz = frac * halfSpan;
                        emitInfraDiscYAt(midBase, yaw, 1.0f, 0.0f, pierMidY, pz, deckHalfW * 0.48f, deckHalfW * 0.38f, pierHalfH, 8, 0.62f, 0.68f, 0.76f);
                    }

                    // Twin Cable-Stayed H-Frame Pylons & Diagonal Stay Cables on Major Crossings (>= 180m)
                    if (br.lengthM >= 180.0f && halfSpan >= 0.0055f) {
                        float pylonH = std::max(0.012f, std::min(0.036f, halfSpan * 0.55f));
                        const float pFracs[2] = {-0.36f, 0.36f};
                        for (int ti = 0; ti < 2; ++ti) {
                            float tz = pFracs[ti] * halfSpan;
                            emitInfraBoxAt(midBase, yaw, 1.0f, -deckHalfW - 0.0006f, pylonH * 0.45f, tz, 0.00075f, pylonH * 0.55f, 0.00085f, 0, 0, 0.90f, 0.94f, 0.99f);
                            emitInfraBoxAt(midBase, yaw, 1.0f,  deckHalfW + 0.0006f, pylonH * 0.45f, tz, 0.00075f, pylonH * 0.55f, 0.00085f, 0, 0, 0.90f, 0.94f, 0.99f);
                            emitInfraBoxAt(midBase, yaw, 1.0f, 0.0f, pylonH * 0.78f, tz, deckHalfW + 0.0010f, 0.00065f, 0.00070f, 0, 0, gr, gg, gb);

                            // Fan of 3 diagonal stay cables from each pylon side down to the roadway deck
                            const float stayOffsets[4] = {-0.26f, -0.14f, 0.14f, 0.26f};
                            for (int si = 0; si < 4; ++si) {
                                float sz = std::max(-halfSpan * 0.95f, std::min(halfSpan * 0.95f, tz + stayOffsets[si] * halfSpan));
                                for (int side = -1; side <= 1; side += 2) {
                                    float lx = side * (deckHalfW + 0.0005f);
                                    Vec3 topPt = {midBase.x + lx * cy + tz * sy, deckY + pylonH * 0.94f, midBase.z - lx * sy + tz * cy};
                                    Vec3 botPt = {midBase.x + lx * cy + sz * sy, deckY + 0.0012f, midBase.z - lx * sy + sz * cy};
                                    lineVerts.push_back({topPt.x, topPt.y, topPt.z, gr, gg, gb, 0.82f});
                                    lineVerts.push_back({botPt.x, botPt.y, botPt.z, gr, gg, gb, 0.65f});
                                }
                            }
                        }
                    }
                }

                // 2. True Lit 3D Critical National Infrastructure (CNI) Miniature Models + ROE Rings + Floating 3D Callouts
                float infraScale = (viewSpanW > 50000.0f) ? 0.88f : ((viewSpanW < 14000.0f) ? 1.18f : 1.02f);
                for (const auto& u : gInfraUtilities) {
                    if (!isInsideActiveViewLocked(u.wx, u.wy, 0.025f)) continue;
                    Vec3 p = worldToTableLocalLocked(u.wx, u.wy, 0.0f);
                    p.y = std::max(p.y, 0.0006f);
                    auto bBox = [&](float lx, float ly, float lz, float hx, float hy, float hz, float px, float yy, float r, float g, float b) {
                        emitInfraBoxAt(p, 0.0f, infraScale, lx, ly, lz, hx, hy, hz, px, yy, r, g, b);
                    };
                    auto bCylZ = [&](float lx, float ly, float lz, float rb, float rf, float hl, float px, float yy, int segs, float r, float g, float b) {
                        emitInfraCylZAt(p, 0.0f, infraScale, lx, ly, lz, rb, rf, hl, px, yy, segs, r, g, b);
                    };
                    auto bDiscY = [&](float lx, float ly, float lz, float rb, float rt, float hh, int segs, float r, float g, float b) {
                        emitInfraDiscYAt(p, 0.0f, infraScale, lx, ly, lz, rb, rt, hh, segs, r, g, b);
                    };

                    float cr = 0.96f, cg = 0.78f, cb = 0.16f;
                    switch (u.kindCode) {
                        case 1: { // POWER PLANT & 275kV/400kV/500kV SUBSTATION: Twin Flared Hyperbolic Cooling Towers + Gold Turbine Hall + Red-Tipped Stack
                            cr = 0.98f; cg = 0.78f; cb = 0.14f;
                            bBox(0.0f, 0.0009f, 0.0f, 0.0132f, 0.0009f, 0.0110f, 0, 0, 0.18f, 0.22f, 0.28f);
                            const float txArr[2] = {-0.0060f, 0.0052f};
                            for (int k = 0; k < 2; ++k) {
                                bDiscY(txArr[k], 0.0064f, -0.0026f, 0.0050f, 0.0033f, 0.0048f, 12, 0.78f, 0.83f, 0.89f);
                                bDiscY(txArr[k], 0.0136f, -0.0026f, 0.0033f, 0.0042f, 0.0024f, 12, 0.86f, 0.90f, 0.95f);
                                bDiscY(txArr[k], 0.0162f, -0.0026f, 0.0043f, 0.0043f, 0.0004f, 12, 0.98f, 0.76f, 0.14f);
                            }
                            bBox(-0.0020f, 0.0050f, 0.0048f, 0.0074f, 0.0034f, 0.0036f, 0, 0, 0.88f, 0.65f, 0.12f);
                            bDiscY(0.0096f, 0.0124f, 0.0042f, 0.0014f, 0.0010f, 0.0108f, 8, 0.86f, 0.90f, 0.94f);
                            bDiscY(0.0096f, 0.0220f, 0.0042f, 0.0011f, 0.0010f, 0.0016f, 8, 0.94f, 0.20f, 0.20f);
                            break;
                        }
                        case 2: { // WATERWORKS / DESALINATION / DAM: Twin Circular Concrete Clarifier Basins with Cyan Water + Blue RO Hall + Elevated Water Sphere
                            cr = 0.12f; cg = 0.82f; cb = 0.98f;
                            bBox(0.0f, 0.0008f, 0.0f, 0.0132f, 0.0008f, 0.0110f, 0, 0, 0.20f, 0.26f, 0.34f);
                            const float bxArr[2] = {-0.0056f, 0.0056f};
                            for (int k = 0; k < 2; ++k) {
                                bDiscY(bxArr[k], 0.0028f, 0.0036f, 0.0048f, 0.0048f, 0.0016f, 14, 0.78f, 0.84f, 0.90f);
                                bDiscY(bxArr[k], 0.0045f, 0.0036f, 0.0041f, 0.0041f, 0.0003f, 14, 0.04f, 0.74f, 0.96f);
                                bBox(bxArr[k], 0.0049f, 0.0036f, 0.0043f, 0.00025f, 0.00045f, 0, animClockSec * 0.4f + k, 0.92f, 0.96f, 1.0f);
                            }
                            bBox(-0.0032f, 0.0048f, -0.0046f, 0.0068f, 0.0032f, 0.0034f, 0, 0, 0.14f, 0.56f, 0.88f);
                            bDiscY(0.0078f, 0.0080f, -0.0046f, 0.0013f, 0.0011f, 0.0066f, 8, 0.78f, 0.84f, 0.90f);
                            bDiscY(0.0078f, 0.0156f, -0.0046f, 0.0022f, 0.0038f, 0.0016f, 10, 0.28f, 0.86f, 0.99f);
                            bDiscY(0.0078f, 0.0186f, -0.0046f, 0.0038f, 0.0018f, 0.0015f, 10, 0.75f, 0.95f, 1.00f);
                            break;
                        }
                        case 3: { // FUEL / LNG / REFINERY: Twin White/Orange Cryo LNG Spheres + 3 POL Storage Cylinders + Tall Refinery Flare Tower
                            cr = 0.98f; cg = 0.52f; cb = 0.12f;
                            bBox(0.0f, 0.0008f, 0.0f, 0.0138f, 0.0008f, 0.0112f, 0, 0, 0.22f, 0.24f, 0.28f);
                            const float sxArr[2] = {-0.0064f, 0.0008f};
                            for (int k = 0; k < 2; ++k) {
                                bDiscY(sxArr[k], 0.0030f, -0.0036f, 0.0016f, 0.0016f, 0.0018f, 6, 0.55f, 0.60f, 0.68f);
                                bDiscY(sxArr[k], 0.0058f, -0.0036f, 0.0024f, 0.0040f, 0.0016f, 10, 0.93f, 0.96f, 0.99f);
                                bDiscY(sxArr[k], 0.0076f, -0.0036f, 0.0041f, 0.0041f, 0.0005f, 10, 0.98f, 0.48f, 0.10f);
                                bDiscY(sxArr[k], 0.0094f, -0.0036f, 0.0040f, 0.0020f, 0.0015f, 10, 0.95f, 0.97f, 1.00f);
                            }
                            for (int t = -1; t <= 1; ++t) {
                                bDiscY(t * 0.0068f, 0.0044f, 0.0050f, 0.0030f, 0.0030f, 0.0032f, 10, 0.90f, 0.52f, 0.16f);
                                bDiscY(t * 0.0068f, 0.0078f, 0.0050f, 0.0031f, 0.0028f, 0.0003f, 10, 0.86f, 0.90f, 0.95f);
                            }
                            bDiscY(0.0088f, 0.0120f, -0.0042f, 0.0010f, 0.0006f, 0.0108f, 6, 0.46f, 0.52f, 0.60f);
                            bDiscY(0.0088f, 0.0238f, -0.0042f, 0.0015f, 0.0004f, 0.0016f, 6, 1.00f, 0.72f, 0.10f);
                            break;
                        }
                        case 4: { // AIRBASE: Asphalt Runway Strip + Dashed White Centerline + Arched HAS Hangar + Tall ATC Tower & Rotating Radar
                            cr = 0.34f; cg = 0.78f; cb = 0.99f;
                            bBox(-0.0036f, 0.0010f, 0.0f, 0.0042f, 0.0008f, 0.0155f, 0, 0, 0.15f, 0.18f, 0.24f);
                            for (int d = -2; d <= 2; ++d) {
                                bBox(-0.0036f, 0.0019f, d * 0.0052f, 0.00045f, 0.00015f, 0.0016f, 0, 0, 0.95f, 0.98f, 1.00f);
                            }
                            // Hardened Aircraft Shelter (HAS) Vaulted Hangar
                            bBox(0.0060f, 0.0034f, 0.0048f, 0.0048f, 0.0022f, 0.0052f, 0, 0, 0.46f, 0.53f, 0.62f);
                            bCylZ(0.0060f, 0.0056f, 0.0048f, 0.0046f, 0.0046f, 0.0051f, 0, 0, 10, 0.54f, 0.62f, 0.72f);
                            // ATC Control Tower + Blue Cab + Rotating Gold Radar Bar
                            bDiscY(0.0068f, 0.0092f, -0.0066f, 0.0018f, 0.0015f, 0.0082f, 8, 0.82f, 0.87f, 0.93f);
                            bDiscY(0.0068f, 0.0186f, -0.0066f, 0.0020f, 0.0032f, 0.0018f, 8, 0.22f, 0.78f, 0.99f);
                            bDiscY(0.0068f, 0.0208f, -0.0066f, 0.0033f, 0.0026f, 0.0005f, 8, 0.94f, 0.97f, 1.00f);
                            bBox(0.0068f, 0.0222f, -0.0066f, 0.0034f, 0.0006f, 0.0007f, 0, animClockSec * 2.2f, 0.98f, 0.78f, 0.16f);
                            break;
                        }
                        case 5: { // NAVAL & CONTAINER MEGA-PORT: Concrete Deep-Water Quay + Stacked TEU Containers + Twin Cantilevered STS Gantry Cranes
                            cr = 0.16f; cg = 0.84f; cb = 0.74f;
                            bBox(0.0f, 0.0016f, 0.0f, 0.0148f, 0.0016f, 0.0086f, 0, 0, 0.44f, 0.50f, 0.58f);
                            bBox(-0.0060f, 0.0048f, -0.0034f, 0.0042f, 0.0018f, 0.0026f, 0, 0, 0.94f, 0.44f, 0.12f);
                            bBox( 0.0046f, 0.0048f, -0.0034f, 0.0042f, 0.0018f, 0.0026f, 0, 0, 0.16f, 0.54f, 0.92f);
                            bBox(-0.0010f, 0.0080f, -0.0034f, 0.0038f, 0.0015f, 0.0024f, 0, 0, 0.12f, 0.76f, 0.68f);
                            const float cxArr[2] = {-0.0066f, 0.0066f};
                            for (int k = 0; k < 2; ++k) {
                                bBox(cxArr[k], 0.0108f, 0.0012f, 0.0011f, 0.0078f, 0.0028f, 0, 0, 0.10f, 0.76f, 0.68f);
                                bBox(cxArr[k], 0.0188f, 0.0042f, 0.0012f, 0.0009f, 0.0118f, 0, 0, 0.14f, 0.88f, 0.78f);
                                bBox(cxArr[k], 0.0216f, 0.0010f, 0.0008f, 0.0022f, 0.0010f, 0, 0, 0.94f, 0.97f, 1.00f);
                            }
                            break;
                        }
                        case 6: { // STRATEGIC RAIL HUB: Twin Vaulted Violet-Steel Station Canopies + White Concourse Skybridge
                            cr = 0.68f; cg = 0.48f; cb = 0.98f;
                            bBox(0.0f, 0.0010f, 0.0f, 0.0128f, 0.0010f, 0.0132f, 0, 0, 0.24f, 0.26f, 0.32f);
                            const float rxArr[2] = {-0.0054f, 0.0054f};
                            for (int k = 0; k < 2; ++k) {
                                bBox(rxArr[k], 0.0046f, -0.0065f, 0.0009f, 0.0030f, 0.0009f, 0, 0, 0.78f, 0.82f, 0.88f);
                                bBox(rxArr[k], 0.0046f,  0.0065f, 0.0009f, 0.0030f, 0.0009f, 0, 0, 0.78f, 0.82f, 0.88f);
                                bCylZ(rxArr[k], 0.0086f, 0.0f, 0.0034f, 0.0034f, 0.0118f, 0, 0, 8, 0.60f, 0.40f, 0.96f);
                            }
                            bBox(0.0f, 0.0110f, 0.0f, 0.0108f, 0.0020f, 0.0036f, 0, 0, 0.92f, 0.95f, 0.99f);
                            break;
                        }
                        case 7: { // SUBSEA FIBER & SATCOM TELECOM STATION: Emerald Bunker + White Geodesic SATCOM Radome + Tall Microwave Mast
                            cr = 0.20f; cg = 0.88f; cb = 0.62f;
                            bBox(-0.0034f, 0.0034f, 0.0022f, 0.0064f, 0.0028f, 0.0054f, 0, 0, 0.14f, 0.66f, 0.48f);
                            bDiscY(-0.0034f, 0.0088f, 0.0022f, 0.0032f, 0.0046f, 0.0022f, 12, 0.93f, 0.97f, 1.00f);
                            bDiscY(-0.0034f, 0.0128f, 0.0022f, 0.0046f, 0.0020f, 0.0020f, 12, 0.97f, 0.99f, 1.00f);
                            bDiscY(0.0068f, 0.0122f, -0.0044f, 0.0011f, 0.0005f, 0.0114f, 6, 0.78f, 0.84f, 0.90f);
                            bCylZ(0.0068f, 0.0176f, -0.0030f, 0.0018f, 0.0022f, 0.0010f, 0, 0, 8, 0.20f, 0.90f, 0.64f);
                            break;
                        }
                        default: { // 8 = TRAUMA HOSPITAL: White Multi-Wing Cruciform Medical Complex + Raised 3D Red Cross Rooftop Emblem
                            cr = 0.96f; cg = 0.26f; cb = 0.30f;
                            bBox(0.0f, 0.0068f, 0.0f, 0.0104f, 0.0062f, 0.0042f, 0, 0, 0.94f, 0.97f, 1.00f);
                            bBox(0.0f, 0.0068f, 0.0f, 0.0042f, 0.0062f, 0.0104f, 0, 0, 0.94f, 0.97f, 1.00f);
                            bBox(0.0f, 0.0084f, 0.0f, 0.0106f, 0.0012f, 0.0044f, 0, 0, 0.56f, 0.84f, 0.98f);
                            bBox(0.0f, 0.0138f, 0.0f, 0.0052f, 0.0009f, 0.0017f, 0, 0, 0.94f, 0.14f, 0.18f);
                            bBox(0.0f, 0.0138f, 0.0f, 0.0017f, 0.0009f, 0.0052f, 0, 0, 0.94f, 0.14f, 0.18f);
                            break;
                        }
                    }

                    // Protected Geneva / ROE No-Strike Sanctuary Ring around Hospitals & Critical Waterworks
                    if (u.isProtected != 0) {
                        float rr = (u.kindCode == 8) ? 0.96f : 0.14f;
                        float rg = (u.kindCode == 8) ? 0.22f : 0.84f;
                        float rb = (u.kindCode == 8) ? 0.26f : 0.98f;
                        appendRingLines(lineVerts, {p.x, p.y + 0.0020f, p.z}, 0.0185f * infraScale, 24, rr, rg, rb, 0.92f);
                    }

                    // Compact Eye-Facing 3D Facility Callout Placard (major installations at wide zoom; all facilities when zoomed in <= 38km)
                    bool isPrimaryHub = (u.kindCode == 1 || u.kindCode == 2 || u.kindCode == 4 || u.kindCode == 5);
                    if (u.badgeSlotIdx >= 0 && (viewSpanW <= 38000.0f || isPrimaryHub)) {
                        float pinTopY = p.y + 0.0255f * infraScale;
                        lineVerts.push_back({p.x, p.y + 0.014f * infraScale, p.z, cr, cg, cb, 0.55f});
                        lineVerts.push_back({p.x, pinTopY, p.z, cr, cg, cb, 0.88f});
                        emitAtlasBillboardLocal({p.x, pinTopY + 0.0105f, p.z}, u.badgeSlotIdx, 0.0245f, 0.0115f);
                    }
                }
            }
        }

        // Horizon-Style Distant-Pinch Micro-Cursor (for Bare Hands) & Tactical Laser Ray (for Physical Controllers)
        std::vector<ColorVert> worldLineVerts;
        std::vector<ColorVert> worldTriVerts;
        auto appendSurfaceCursor = [&](Vec3 center, Vec3 normal, float pinchAmt, bool pinched, bool armed) {
            Vec3 n = v3_norm(normal);
            Vec3 upRef = (std::fabs(n.y) < 0.92f) ? v3(0, 1, 0) : v3(1, 0, 0);
            Vec3 t1 = v3_norm(v3_cross(upRef, n));
            Vec3 t2 = v3_cross(n, t1);
            Vec3 base = v3_add(center, v3_scale(n, 0.0025f));

            float cr = pinched ? 0.18f : (armed ? 0.98f : 0.92f);
            float cg = pinched ? 0.96f : (armed ? 0.80f : 0.96f);
            float cb = pinched ? 0.68f : (armed ? 0.16f : 1.00f);

            // Outer ring smoothly tightens as pinchStrengthIndex ramps 0 -> 1
            float outerR = 0.0135f - 0.0065f * pinchAmt;
            const int SEGS = 24;
            for (int s = 0; s < SEGS; ++s) {
                float a0 = (float(s) / SEGS) * 6.2831853f;
                float a1 = (float(s + 1) / SEGS) * 6.2831853f;
                Vec3 p0 = v3_add(base, v3_add(v3_scale(t1, std::cos(a0) * outerR), v3_scale(t2, std::sin(a0) * outerR)));
                Vec3 p1 = v3_add(base, v3_add(v3_scale(t1, std::cos(a1) * outerR), v3_scale(t2, std::sin(a1) * outerR)));
                worldLineVerts.push_back({p0.x, p0.y, p0.z, cr, cg, cb, 0.92f});
                worldLineVerts.push_back({p1.x, p1.y, p1.z, cr, cg, cb, 0.92f});
            }

            // Inner filled disc smoothly expands as pinchStrengthIndex ramps 0 -> 1
            float dotR = 0.0028f + 0.0036f * pinchAmt;
            const int DISC_SEGS = 16;
            for (int s = 0; s < DISC_SEGS; ++s) {
                float a0 = (float(s) / DISC_SEGS) * 6.2831853f;
                float a1 = (float(s + 1) / DISC_SEGS) * 6.2831853f;
                Vec3 p0 = v3_add(base, v3_add(v3_scale(t1, std::cos(a0) * dotR), v3_scale(t2, std::sin(a0) * dotR)));
                Vec3 p1 = v3_add(base, v3_add(v3_scale(t1, std::cos(a1) * dotR), v3_scale(t2, std::sin(a1) * dotR)));
                worldTriVerts.push_back({base.x, base.y, base.z, cr, cg, cb, 0.98f});
                worldTriVerts.push_back({p0.x, p0.y, p0.z, cr, cg, cb, 0.96f});
                worldTriVerts.push_back({p1.x, p1.y, p1.z, cr, cg, cb, 0.96f});
            }
        };

        for (int h = 0; h < 2; ++h) {
            if (!handValid[h]) continue;
            bool armed = gOrderArmed.load();
            bool pinching = trigDown[h] || grabDown[h];
            float pAmt = std::max(0.0f, std::min(1.0f, std::max(triggerVal[h], squeezeVal[h])));

            if (isBareHand[h]) {
                // Best-practice Horizon OS distant-pinch micro-cursor: no full-length laser saber!
                // Only a short, soft 10cm fading aim whisker near the hand + analog compressing ring cursor on target.
                if (!handPokedPanel[h] && (h == activePointerHand || pinching)) {
                    float wr = armed ? 0.98f : 0.86f;
                    float wg = armed ? 0.82f : 0.93f;
                    float wb = armed ? 0.22f : 1.00f;
                    Vec3 w0 = v3_add(handOrig[h], v3_scale(handDir[h], 0.035f));
                    Vec3 w1 = v3_add(handOrig[h], v3_scale(handDir[h], 0.135f));
                    worldLineVerts.push_back({w0.x, w0.y, w0.z, wr, wg, wb, 0.34f});
                    worldLineVerts.push_back({w1.x, w1.y, w1.z, wr, wg, wb, 0.0f});
                }
                if (laserHitValid[h] && (h == activePointerHand || pinching)) {
                    appendSurfaceCursor(laserEnd[h], handHitNormal[h], pAmt, pinching, armed);
                }
            } else {
                // Physical Touch Controller laser ray + surface cursor
                float lr = pinching ? 0.18f : (armed ? 0.98f : 0.24f);
                float lg = pinching ? 0.96f : (armed ? 0.82f : 0.76f);
                float lb = pinching ? 0.64f : (armed ? 0.16f : 0.98f);
                worldLineVerts.push_back({handOrig[h].x, handOrig[h].y, handOrig[h].z, lr, lg, lb, 0.82f});
                worldLineVerts.push_back({laserEnd[h].x, laserEnd[h].y, laserEnd[h].z, lr, lg, lb, 0.95f});
                if (laserHitValid[h]) {
                    appendSurfaceCursor(laserEnd[h], handHitNormal[h], pAmt, pinching, armed);
                }
            }
        }

        if (gDeskAlignStep.load() > 0) {
            int st = gDeskAlignStep.load();
            if (st == 2) {
                appendSurfaceCursor(gDeskCornerFL, v3(0, 1, 0), 1.0f, true, false);
            }
            if (handValid[activePointerHand]) {
                appendSurfaceCursor(handManipAnchor[activePointerHand], v3(0, 1, 0), 0.5f, false, true);
            }
        }

        int envMode = gRoomEnvMode.load();
        // Render Live Forward JOC Situation Wall swapchain at ~30 Hz when in 3D Table Mode (Mode 1: TOC Wall or Mode 2: War Room)
        static uint32_t backdropFrameTick = 0;
        if (is3dTable && !showFullCylinder && (envMode == 1 || envMode == 2) && backdropWall3d.swapchain.handle && ((backdropFrameTick++ % 3) == 0)) {
            uint32_t bdIdx = 0;
            XrSwapchainImageAcquireInfo acq{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
            if (XR_SUCCEEDED(xrAcquireSwapchainImage(backdropWall3d.swapchain.handle, &acq, &bdIdx))) {
                XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
                wi.timeout = XR_INFINITE_DURATION;
                xrWaitSwapchainImage(backdropWall3d.swapchain.handle, &wi);

                glBindFramebuffer(GL_FRAMEBUFFER, backdropWall3d.swapchain.fbos[bdIdx]);
                glViewport(0, 0, backdropWall3d.swapchain.width, backdropWall3d.swapchain.height);
                glDisable(GL_DEPTH_TEST);
                glDisable(GL_BLEND);
                glUseProgram(progBackdrop);
                glActiveTexture(GL_TEXTURE0);
                glBindTexture(GL_TEXTURE_2D, terrainMapTex);
                glUniform1i(locBdHasTex, hasValidMapTex ? 1 : 0);
                glUniform1f(locBdTime, animClockSec);
                glBindVertexArray(emptyVao);
                glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);

                // Overlay live glowing Blue & Red tactical force blips + active engagement vectors onto the Situation Wall screen!
                std::vector<ColorVert> wallTris;
                std::vector<ColorVert> wallLines;
                {
                    std::lock_guard<std::mutex> lk(gSceneMutex);
                    float minWx, maxWx, minWy, maxWy, vW, vH;
                    getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
                    auto toScreenNdc = [&](float wx, float wy, float& nx, float& ny) -> bool {
                        float u = (wx - minWx) / std::max(1.0f, vW);
                        float v = (wy - minWy) / std::max(1.0f, vH);
                        if (u < 0.01f || u > 0.99f || v < 0.01f || v > 0.99f) return false;
                        float su = 0.19f + u * 0.62f;
                        float sv = 0.10f + v * 0.80f;
                        nx = su * 2.0f - 1.0f;
                        ny = sv * 2.0f - 1.0f;
                        return true;
                    };
                    for (const auto& arc : gFireArcs) {
                        float x0, y0, x1, y1;
                        if (toScreenNdc(arc.x0, arc.y0, x0, y0) && toScreenNdc(arc.x1, arc.y1, x1, y1)) {
                            bool isB = (arc.faction == 0);
                            float r = isB ? 0.10f : 0.85f, g = isB ? 0.62f : 0.14f, b = isB ? 0.92f : 0.14f;
                            wallLines.push_back({x0, y0, 0.0f, r, g, b, 0.55f});
                            wallLines.push_back({x1, y1, 0.0f, r, g, b, 0.85f});
                        }
                    }
                    for (const auto& u : gUnits) {
                        float nx, ny;
                        if (!toScreenNdc(u.wx, u.wy, nx, ny)) continue;
                        bool isB = (u.faction == 0);
                        float r = u.isGhost ? 0.85f : (isB ? 0.08f : 0.88f);
                        float g = u.isGhost ? 0.55f : (isB ? 0.58f : 0.12f);
                        float b = u.isGhost ? 0.06f : (isB ? 0.96f : 0.14f);
                        float rx = 0.0085f, ry = 0.0215f;
                        if (isB) {
                            wallTris.push_back({nx - rx, ny - ry, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx + rx, ny - ry, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx + rx, ny + ry, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx - rx, ny - ry, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx + rx, ny + ry, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx - rx, ny + ry, 0.0f, r, g, b, 0.92f});
                        } else {
                            wallTris.push_back({nx, ny + ry * 1.25f, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx - rx * 1.25f, ny, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx, ny - ry * 1.25f, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx, ny + ry * 1.25f, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx, ny - ry * 1.25f, 0.0f, r, g, b, 0.92f});
                            wallTris.push_back({nx + rx * 1.25f, ny, 0.0f, r, g, b, 0.92f});
                        }
                    }
                }
                if (!wallTris.empty() || !wallLines.empty()) {
                    Mat4 ident{};
                    ident.m[0] = ident.m[5] = ident.m[10] = ident.m[15] = 1.0f;
                    glEnable(GL_BLEND);
                    glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
                    glUseProgram(progColor);
                    glUniformMatrix4fv(locColMvp, 1, GL_FALSE, ident.m);
                    glBindVertexArray(dynVao);
                    glBindBuffer(GL_ARRAY_BUFFER, dynVbo);
                    glEnableVertexAttribArray(0);
                    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)0);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)(3 * sizeof(float)));
                    if (!wallLines.empty()) {
                        glLineWidth(2.0f);
                        glBufferData(GL_ARRAY_BUFFER, wallLines.size() * sizeof(ColorVert), wallLines.data(), GL_STREAM_DRAW);
                        glDrawArrays(GL_LINES, 0, (GLsizei)wallLines.size());
                    }
                    if (!wallTris.empty()) {
                        glBufferData(GL_ARRAY_BUFFER, wallTris.size() * sizeof(ColorVert), wallTris.data(), GL_STREAM_DRAW);
                        glDrawArrays(GL_TRIANGLES, 0, (GLsizei)wallTris.size());
                    }
                }
                glBindFramebuffer(GL_FRAMEBUFFER, 0);
                XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
                xrReleaseSwapchainImage(backdropWall3d.swapchain.handle, &rel);
            }
        }

        std::vector<XrCompositionLayerProjectionView> projViews(viewCount, {XR_TYPE_COMPOSITION_LAYER_PROJECTION_VIEW});
        for (uint32_t i = 0; i < viewCount; ++i) {
            GlSwapchain& esc = eyeSwapchains[i];
            uint32_t imgIdx = 0;
            XrSwapchainImageAcquireInfo acq{XR_TYPE_SWAPCHAIN_IMAGE_ACQUIRE_INFO};
            xrAcquireSwapchainImage(esc.handle, &acq, &imgIdx);
            XrSwapchainImageWaitInfo wi{XR_TYPE_SWAPCHAIN_IMAGE_WAIT_INFO};
            wi.timeout = XR_INFINITE_DURATION;
            xrWaitSwapchainImage(esc.handle, &wi);

            glBindFramebuffer(GL_FRAMEBUFFER, esc.fbos[imgIdx]);
            glViewport(0, 0, esc.width, esc.height);
            glEnable(GL_DEPTH_TEST);
            glEnable(GL_BLEND);
            glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);

            // Always clear projection eye buffer to alpha=0 so OpenXR Quad Layers (UI monitors + JOC Situation Wall) composite cleanly!
            glClearColor(0.0f, 0.0f, 0.0f, 0.0f);
            glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);

            Mat4 viewMat = mat4_view_from_xr_pose(views[i].pose);
            Mat4 projMat = mat4_proj_from_fov(views[i].fov, 0.05f, 45.0f);
            Mat4 vpMat = mat4_mul(projMat, viewMat);
            Mat4 tableMvp = mat4_mul(vpMat, tableModel);

            // In Mode 2 (`🏛️ War Room` — Full 360° Studio JOC Bunker, Zero Real-World Passthrough), render architectural 3D command chamber
            // around all TimeWarp UI panels (using a color-masked depth punch so TimeWarp UI quads remain 100% sharp & uncovered!)
            if (is3dTable && !showFullCylinder && envMode == 2) {
                std::vector<ColorVert> maskQuads;
                auto pushPanelMask = [&](const SpatialPanelSpec& pnl) {
                    Vec3 rAxis = quat_rotate(pnl.rot, v3(pnl.worldW * 0.5f, 0.0f, 0.0f));
                    Vec3 uAxis = quat_rotate(pnl.rot, v3(0.0f, pnl.worldH * 0.5f, 0.0f));
                    Vec3 p00 = v3_sub(v3_sub(pnl.pos, rAxis), uAxis);
                    Vec3 p10 = v3_sub(v3_add(pnl.pos, rAxis), uAxis);
                    Vec3 p11 = v3_add(v3_add(pnl.pos, rAxis), uAxis);
                    Vec3 p01 = v3_add(v3_sub(pnl.pos, rAxis), uAxis);
                    maskQuads.push_back({p00.x, p00.y, p00.z, 0, 0, 0, 0});
                    maskQuads.push_back({p10.x, p10.y, p10.z, 0, 0, 0, 0});
                    maskQuads.push_back({p11.x, p11.y, p11.z, 0, 0, 0, 0});
                    maskQuads.push_back({p00.x, p00.y, p00.z, 0, 0, 0, 0});
                    maskQuads.push_back({p11.x, p11.y, p11.z, 0, 0, 0, 0});
                    maskQuads.push_back({p01.x, p01.y, p01.z, 0, 0, 0, 0});
                };
                for (int p = 0; p < 5; ++p) pushPanelMask(panels3d[p]);
                pushPanelMask(backdropWall3d);
                if (showCenter3dModal) pushPanelMask(centerModalPanel3d);

                glUseProgram(progColor);
                glUniformMatrix4fv(locColMvp, 1, GL_FALSE, vpMat.m);
                glBindVertexArray(dynVao);
                glBindBuffer(GL_ARRAY_BUFFER, dynVbo);
                glEnableVertexAttribArray(0);
                glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)0);
                glEnableVertexAttribArray(1);
                glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)(3 * sizeof(float)));

                glColorMask(GL_FALSE, GL_FALSE, GL_FALSE, GL_FALSE);
                glBufferData(GL_ARRAY_BUFFER, maskQuads.size() * sizeof(ColorVert), maskQuads.data(), GL_STREAM_DRAW);
                glDrawArrays(GL_TRIANGLES, 0, (GLsizei)maskQuads.size());
                glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);

                // 12-Sided Architectural Joint Operations Center Chamber (Slate Floor + Tactical Compass Rose + Perimeter Bulkheads + Ceiling Canopy)
                std::vector<ColorVert> roomTris;
                std::vector<ColorVert> roomLines;
                const int WALL_SEGS = 12;
                const float R_ROOM = 2.75f;
                const float Y_FLOOR = -1.14f;
                const float Y_CEIL = 1.48f;
                const Vec3 roomC = {0.0f, 0.0f, -0.85f};
                for (int s = 0; s < WALL_SEGS; ++s) {
                    float a0 = (float(s) / WALL_SEGS) * 6.2831853f;
                    float a1 = (float(s + 1) / WALL_SEGS) * 6.2831853f;
                    float x0 = roomC.x + std::cos(a0) * R_ROOM, z0 = roomC.z + std::sin(a0) * R_ROOM;
                    float x1 = roomC.x + std::cos(a1) * R_ROOM, z1 = roomC.z + std::sin(a1) * R_ROOM;
                    float shade = 0.75f + 0.25f * ((s % 2 == 0) ? 1.0f : 0.6f);
                    roomTris.push_back({x0, Y_FLOOR, z0, 0.012f * shade, 0.022f * shade, 0.040f * shade, 1.0f});
                    roomTris.push_back({x1, Y_FLOOR, z1, 0.012f * shade, 0.022f * shade, 0.040f * shade, 1.0f});
                    roomTris.push_back({x1, Y_CEIL,  z1, 0.020f * shade, 0.038f * shade, 0.068f * shade, 1.0f});
                    roomTris.push_back({x0, Y_FLOOR, z0, 0.012f * shade, 0.022f * shade, 0.040f * shade, 1.0f});
                    roomTris.push_back({x1, Y_CEIL,  z1, 0.020f * shade, 0.038f * shade, 0.068f * shade, 1.0f});
                    roomTris.push_back({x0, Y_CEIL,  z0, 0.020f * shade, 0.038f * shade, 0.068f * shade, 1.0f});
                    roomTris.push_back({roomC.x, Y_FLOOR, roomC.z, 0.018f, 0.032f, 0.056f, 1.0f});
                    roomTris.push_back({x1, Y_FLOOR, z1, 0.008f, 0.014f, 0.026f, 1.0f});
                    roomTris.push_back({x0, Y_FLOOR, z0, 0.008f, 0.014f, 0.026f, 1.0f});
                    roomTris.push_back({roomC.x, Y_CEIL, roomC.z, 0.014f, 0.026f, 0.046f, 1.0f});
                    roomTris.push_back({x0, Y_CEIL, z0, 0.007f, 0.012f, 0.022f, 1.0f});
                    roomTris.push_back({x1, Y_CEIL, z1, 0.007f, 0.012f, 0.022f, 1.0f});
                    roomLines.push_back({x0, Y_FLOOR, z0, 0.08f, 0.24f, 0.38f, 0.85f});
                    roomLines.push_back({x0, Y_CEIL,  z0, 0.08f, 0.24f, 0.38f, 0.85f});
                    roomLines.push_back({roomC.x, Y_FLOOR + 0.003f, roomC.z, 0.06f, 0.22f, 0.36f, 0.65f});
                    roomLines.push_back({x0, Y_FLOOR + 0.003f, z0, 0.03f, 0.10f, 0.18f, 0.35f});
                }
                appendRingLines(roomLines, {gTablePos.x, Y_FLOOR + 0.004f, gTablePos.z}, 0.95f, 40, 0.14f, 0.52f, 0.78f, 0.75f);
                appendRingLines(roomLines, {gTablePos.x, Y_FLOOR + 0.004f, gTablePos.z}, 1.55f, 48, 0.62f, 0.48f, 0.12f, 0.55f);
                appendRingLines(roomLines, {roomC.x, Y_CEIL - 0.01f, roomC.z}, 1.35f, 40, 0.18f, 0.66f, 0.92f, 0.85f);

                glBufferData(GL_ARRAY_BUFFER, roomTris.size() * sizeof(ColorVert), roomTris.data(), GL_STREAM_DRAW);
                glDrawArrays(GL_TRIANGLES, 0, (GLsizei)roomTris.size());
                glLineWidth(2.0f);
                glBufferData(GL_ARRAY_BUFFER, roomLines.size() * sizeof(ColorVert), roomLines.data(), GL_STREAM_DRAW);
                glDrawArrays(GL_LINES, 0, (GLsizei)roomLines.size());

                glClear(GL_DEPTH_BUFFER_BIT);
            }

            if (is3dTable && !showFullCylinder && !showCenter3dModal) {
                // Draw 3D DEM Terrain Mesh with Draped Satellite/Topo Map Texture (cleanly paused while 3D AAR/Briefing hologram is open)
                if (terrainIndexCount > 0) {
                    glUseProgram(progTerrain);
                    glUniformMatrix4fv(locTerMvp, 1, GL_FALSE, tableMvp.m);
                    glUniformMatrix4fv(locTerModel, 1, GL_FALSE, tableModel.m);
                    glUniform1i(locTerHasTex, hasValidMapTex ? 1 : 0);
                    glActiveTexture(GL_TEXTURE0);
                    glBindTexture(GL_TEXTURE_2D, terrainMapTex);
                    glBindVertexArray(terVao);
                    glDrawElements(GL_TRIANGLES, terrainIndexCount, GL_UNSIGNED_INT, nullptr);
                }

                // Draw Static 3D Extruded OpenStreetMap Urban Buildings & Skyscrapers (Singapore CBD, JB Sentral, Woodlands, Tuas)
                if (bldgVertCount > 0) {
                    glUseProgram(progLit);
                    glUniformMatrix4fv(locLitMvp, 1, GL_FALSE, tableMvp.m);
                    glUniformMatrix4fv(locLitModel, 1, GL_FALSE, tableModel.m);
                    glBindVertexArray(bldgVao);
                    glDrawArrays(GL_TRIANGLES, 0, bldgVertCount);
                }

                // Draw 14 Distinct Lit 3D Military Unit Miniatures (Sun + Hemisphere + Specular Shading)
                if (!litUnitVerts.empty()) {
                    glUseProgram(progLit);
                    glUniformMatrix4fv(locLitMvp, 1, GL_FALSE, tableMvp.m);
                    glUniformMatrix4fv(locLitModel, 1, GL_FALSE, tableModel.m);
                    glBindVertexArray(litVao);
                    glBindBuffer(GL_ARRAY_BUFFER, litVbo);
                    glEnableVertexAttribArray(0);
                    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(LitVert), (void*)0);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(LitVert), (void*)(3 * sizeof(float)));
                    glEnableVertexAttribArray(2);
                    glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, sizeof(LitVert), (void*)(6 * sizeof(float)));
                    glBufferData(GL_ARRAY_BUFFER, litUnitVerts.size() * sizeof(LitVert), litUnitVerts.data(), GL_STREAM_DRAW);
                    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)litUnitVerts.size());
                }

                // Draw Table Plinth, HP Bars, Rings & Fire Arcs
                glUseProgram(progColor);
                glUniformMatrix4fv(locColMvp, 1, GL_FALSE, tableMvp.m);
                glBindVertexArray(dynVao);
                glBindBuffer(GL_ARRAY_BUFFER, dynVbo);
                glEnableVertexAttribArray(0);
                glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)0);
                glEnableVertexAttribArray(1);
                glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)(3 * sizeof(float)));

                if (!triVerts.empty()) {
                    glBufferData(GL_ARRAY_BUFFER, triVerts.size() * sizeof(ColorVert), triVerts.data(), GL_STREAM_DRAW);
                    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)triVerts.size());
                }
                if (!lineVerts.empty()) {
                    glLineWidth(2.0f);
                    glBufferData(GL_ARRAY_BUFFER, lineVerts.size() * sizeof(ColorVert), lineVerts.data(), GL_STREAM_DRAW);
                    glDrawArrays(GL_LINES, 0, (GLsizei)lineVerts.size());
                }
                if (!transTriVerts.empty()) {
                    glDepthMask(GL_FALSE);
                    glBufferData(GL_ARRAY_BUFFER, transTriVerts.size() * sizeof(ColorVert), transTriVerts.data(), GL_STREAM_DRAW);
                    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)transTriVerts.size());
                    glDepthMask(GL_TRUE);
                }

                // Draw Eye-Facing 3D MIL-STD-2525D + Echelon Size + Recon Status Tactical Billboards
                if (hasValidBadgeAtlas && !billboardVerts.empty()) {
                    glUseProgram(progBillboard);
                    glUniformMatrix4fv(locBbVp, 1, GL_FALSE, vpMat.m);
                    glActiveTexture(GL_TEXTURE0);
                    glBindTexture(GL_TEXTURE_2D, unitBadgeAtlasTex);
                    glBindVertexArray(bbVao);
                    glBindBuffer(GL_ARRAY_BUFFER, bbVbo);
                    glEnableVertexAttribArray(0);
                    glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(BillboardVert), (void*)0);
                    glEnableVertexAttribArray(1);
                    glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, sizeof(BillboardVert), (void*)(3 * sizeof(float)));
                    glBufferData(GL_ARRAY_BUFFER, billboardVerts.size() * sizeof(BillboardVert), billboardVerts.data(), GL_STREAM_DRAW);
                    glDrawArrays(GL_TRIANGLES, 0, (GLsizei)billboardVerts.size());
                }
            }

            // Draw 2-Pass Translucent White-Glove / Passthrough-Pinch 3D Skinned Hands (XR_FB_hand_tracking_mesh)
            // Use pearl-white tactical gloves whenever TOC Situation Wall (mode 1) or War Room (mode 2) is active so hands are crisp on screencasts & never occluded by the wall!
            bool ptMode = (passthroughLayer != XR_NULL_HANDLE && envMode == 0);
            for (int h = 0; h < 2; ++h) {
                if (!isBareHand[h] || !handMeshRenderable[h]) continue;
                glUseProgram(progHand);
                glUniformMatrix4fv(locHandVp, 1, GL_FALSE, vpMat.m);
                glUniformMatrix4fv(locHandBones, XR_HAND_JOINT_COUNT_EXT, GL_FALSE, handBonesFlat[h]);
                glUniform3f(locHandEyePos, views[i].pose.position.x, views[i].pose.position.y, views[i].pose.position.z);
                glUniform1f(locHandPinch, std::max(triggerVal[h], squeezeVal[h]));
                glUniform1i(locHandPassthrough, ptMode ? 1 : 0);
                glUniform1i(locHandArmed, gOrderArmed.load() ? 1 : 0);
                glBindVertexArray(handMeshes[h].vao);

                // Pass 1: Depth-Only Prepass (eliminates internal finger/palm self-transparency X-ray bleed)
                glColorMask(GL_FALSE, GL_FALSE, GL_FALSE, GL_FALSE);
                glDepthMask(GL_TRUE);
                glDepthFunc(GL_LESS);
                glUniform1i(locHandDepthOnly, 1);
                glDrawElements(GL_TRIANGLES, handMeshes[h].indexCount, GL_UNSIGNED_SHORT, nullptr);

                // Pass 2: Pearl White-Glove Fresnel Shading + Smooth Wrist Fade + Fingertip Pinch Illumination
                glColorMask(GL_TRUE, GL_TRUE, GL_TRUE, GL_TRUE);
                glDepthMask(GL_FALSE);
                glDepthFunc(GL_LEQUAL);
                glUniform1i(locHandDepthOnly, 0);
                glDrawElements(GL_TRIANGLES, handMeshes[h].indexCount, GL_UNSIGNED_SHORT, nullptr);
            }
            glDepthMask(GL_TRUE);
            glDepthFunc(GL_LESS);

            // Draw Horizon-Style Analog Pinch Ring Cursors & Controller Rays
            glUseProgram(progColor);
            glUniformMatrix4fv(locColMvp, 1, GL_FALSE, vpMat.m);
            glBindVertexArray(dynVao);
            glBindBuffer(GL_ARRAY_BUFFER, dynVbo);
            glEnableVertexAttribArray(0);
            glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)0);
            glEnableVertexAttribArray(1);
            glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(ColorVert), (void*)(3 * sizeof(float)));

            if (!worldLineVerts.empty()) {
                glLineWidth(2.0f);
                glBufferData(GL_ARRAY_BUFFER, worldLineVerts.size() * sizeof(ColorVert), worldLineVerts.data(), GL_STREAM_DRAW);
                glDrawArrays(GL_LINES, 0, (GLsizei)worldLineVerts.size());
            }
            if (!worldTriVerts.empty()) {
                glBufferData(GL_ARRAY_BUFFER, worldTriVerts.size() * sizeof(ColorVert), worldTriVerts.data(), GL_STREAM_DRAW);
                glDrawArrays(GL_TRIANGLES, 0, (GLsizei)worldTriVerts.size());
            }

            glBindVertexArray(0);
            glBindFramebuffer(GL_FRAMEBUFFER, 0);

            XrSwapchainImageReleaseInfo rel{XR_TYPE_SWAPCHAIN_IMAGE_RELEASE_INFO};
            xrReleaseSwapchainImage(esc.handle, &rel);

            projViews[i].pose = views[i].pose;
            projViews[i].fov = views[i].fov;
            projViews[i].subImage.swapchain = esc.handle;
            projViews[i].subImage.imageRect = {{0, 0}, {esc.width, esc.height}};
            projViews[i].subImage.imageArrayIndex = 0;
        }

        // 5. Submit Ordered OpenXR Composition Layers (Passthrough -> UI Panels -> Stereo 3D Hologram + Lasers!)
        std::vector<const XrCompositionLayerBaseHeader*> layers;

        XrCompositionLayerPassthroughFB ptCompLayer{XR_TYPE_COMPOSITION_LAYER_PASSTHROUGH_FB};
        if (passthroughLayer != XR_NULL_HANDLE && envMode != 2) {
            ptCompLayer.flags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
            ptCompLayer.space = XR_NULL_HANDLE;
            ptCompLayer.layerHandle = passthroughLayer;
            layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&ptCompLayer));
        }

        XrCompositionLayerCylinderKHR cylLayer{XR_TYPE_COMPOSITION_LAYER_CYLINDER_KHR};
        XrCompositionLayerQuad fallbackFullQuad{XR_TYPE_COMPOSITION_LAYER_QUAD};
        XrCompositionLayerQuad quadLayers[7];

        if (showFullCylinder) {
            if (supportCylinder) {
                cylLayer.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
                cylLayer.space = localSpace;
                cylLayer.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
                cylLayer.subImage.swapchain = fullUiSwapchain.handle;
                cylLayer.subImage.imageRect = {{0, 0}, {UI_W, UI_H}};
                cylLayer.pose.orientation = {0, 0, 0, 1};
                cylLayer.pose.position = {CYL_CENTER.x, CYL_CENTER.y, CYL_CENTER.z};
                cylLayer.radius = CYL_RADIUS;
                cylLayer.centralAngle = CYL_ANGLE;
                cylLayer.aspectRatio = CYL_ASPECT;
                layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&cylLayer));
            } else {
                fallbackFullQuad.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
                fallbackFullQuad.space = localSpace;
                fallbackFullQuad.eyeVisibility = XR_EYE_VISIBILITY_BOTH;
                fallbackFullQuad.subImage.swapchain = fullUiSwapchain.handle;
                fallbackFullQuad.subImage.imageRect = {{0, 0}, {UI_W, UI_H}};
                fallbackFullQuad.pose.orientation = {0, 0, 0, 1};
                fallbackFullQuad.pose.position = {0.0f, -0.03f, -1.55f};
                fallbackFullQuad.size = {2.40f, 0.90f};
                layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&fallbackFullQuad));
            }
        } else {
            // Submit Forward JOC Theater Situation Wall BEFORE the 5 UI Monitors & 3D Sand Table so it occludes physical desk monitors without clipping UI or 3D units!
            if ((envMode == 1 || envMode == 2) && backdropWall3d.swapchain.handle) {
                quadLayers[6] = {XR_TYPE_COMPOSITION_LAYER_QUAD};
                quadLayers[6].layerFlags = 0;
                quadLayers[6].space = localSpace;
                quadLayers[6].eyeVisibility = XR_EYE_VISIBILITY_BOTH;
                quadLayers[6].subImage.swapchain = backdropWall3d.swapchain.handle;
                quadLayers[6].subImage.imageRect = {{0, 0}, {backdropWall3d.swapchain.width, backdropWall3d.swapchain.height}};
                quadLayers[6].pose.orientation = {backdropWall3d.rot.x, backdropWall3d.rot.y, backdropWall3d.rot.z, backdropWall3d.rot.w};
                quadLayers[6].pose.position = {backdropWall3d.pos.x, backdropWall3d.pos.y, backdropWall3d.pos.z};
                quadLayers[6].size = {backdropWall3d.worldW, backdropWall3d.worldH};
                layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&quadLayers[6]));
            }
            for (int p = 0; p < 5; ++p) {
                quadLayers[p] = {XR_TYPE_COMPOSITION_LAYER_QUAD};
                quadLayers[p].layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
                quadLayers[p].space = localSpace;
                quadLayers[p].eyeVisibility = XR_EYE_VISIBILITY_BOTH;
                quadLayers[p].subImage.swapchain = panels3d[p].swapchain.handle;
                quadLayers[p].subImage.imageRect = {{0, 0}, {panels3d[p].swapchain.width, panels3d[p].swapchain.height}};
                quadLayers[p].pose.orientation = {panels3d[p].rot.x, panels3d[p].rot.y, panels3d[p].rot.z, panels3d[p].rot.w};
                quadLayers[p].pose.position = {panels3d[p].pos.x, panels3d[p].pos.y, panels3d[p].pos.z};
                quadLayers[p].size = {panels3d[p].worldW, panels3d[p].worldH};
                layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&quadLayers[p]));
            }
            if (showCenter3dModal) {
                quadLayers[5] = {XR_TYPE_COMPOSITION_LAYER_QUAD};
                quadLayers[5].layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT;
                quadLayers[5].space = localSpace;
                quadLayers[5].eyeVisibility = XR_EYE_VISIBILITY_BOTH;
                quadLayers[5].subImage.swapchain = centerModalPanel3d.swapchain.handle;
                quadLayers[5].subImage.imageRect = {{0, 0}, {centerModalPanel3d.swapchain.width, centerModalPanel3d.swapchain.height}};
                quadLayers[5].pose.orientation = {centerModalPanel3d.rot.x, centerModalPanel3d.rot.y, centerModalPanel3d.rot.z, centerModalPanel3d.rot.w};
                quadLayers[5].pose.position = {centerModalPanel3d.pos.x, centerModalPanel3d.pos.y, centerModalPanel3d.pos.z};
                quadLayers[5].size = {centerModalPanel3d.worldW, centerModalPanel3d.worldH};
                layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&quadLayers[5]));
            }
        }

        // Stereo Projection Layer on top so 3D Sand Table, Hands & 3D Pinch Cursors render cleanly in front of panels!
        XrCompositionLayerProjection projLayer{XR_TYPE_COMPOSITION_LAYER_PROJECTION};
        projLayer.layerFlags = XR_COMPOSITION_LAYER_BLEND_TEXTURE_SOURCE_ALPHA_BIT | XR_COMPOSITION_LAYER_UNPREMULTIPLIED_ALPHA_BIT;
        projLayer.space = localSpace;
        projLayer.viewCount = (uint32_t)projViews.size();
        projLayer.views = projViews.data();
        layers.push_back(reinterpret_cast<const XrCompositionLayerBaseHeader*>(&projLayer));

        XrFrameEndInfo fei{XR_TYPE_FRAME_END_INFO};
        fei.displayTime = frameState.predictedDisplayTime;
        fei.environmentBlendMode = XR_ENVIRONMENT_BLEND_MODE_OPAQUE;
        fei.layerCount = (uint32_t)layers.size();
        fei.layers = layers.data();
        xrEndFrame(session, &fei);
    }

    if (pfnDestroyHandTracker) {
        for (int h = 0; h < 2; ++h) {
            if (handTrackers[h] != XR_NULL_HANDLE) pfnDestroyHandTracker(handTrackers[h]);
        }
    }
    env->DeleteLocalRef(jStMatArr);
    xrDestroySpace(localSpace);
    xrDestroySession(session);
    xrDestroyInstance(instance);
    eglMakeCurrent(eglDisplay, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
    eglDestroySurface(eglDisplay, eglPbuffer);
    eglDestroyContext(eglDisplay, eglContext);
    eglTerminate(eglDisplay);
    gJvm->DetachCurrentThread();
}

// --- JNI Exports for MainActivity & OrdinalOpenXrNative ---
extern "C" {

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeInit(JNIEnv* env, jclass, jobject activity) {
    env->GetJavaVM(&gJvm);
    if (gActivityGlobal) env->DeleteGlobalRef(gActivityGlobal);
    gActivityGlobal = env->NewGlobalRef(activity);

    jclass actCls = env->GetObjectClass(activity);
    gMidOnOesReady = env->GetMethodID(actCls, "onNativeOesTextureReady", "(I)V");
    gMidDispatchTouch = env->GetMethodID(actCls, "onNativeTouchEvent", "(IFF)V");
    gMidDispatchMultiTouch = env->GetMethodID(actCls, "onNativeMultiTouchEvent", "(IIIFFIFF)V");
    gMidDispatchHover = env->GetMethodID(actCls, "onNativeHoverEvent", "(FF)V");
    gMidDispatchScroll = env->GetMethodID(actCls, "onNativeScrollEvent", "(FFF)V");
    gMidOnTerrainTap = env->GetMethodID(actCls, "onNativeTerrainTap", "(FF)V");

    PFN_xrInitializeLoaderKHR pfnInitLoader = nullptr;
    if (XR_SUCCEEDED(xrGetInstanceProcAddr(XR_NULL_HANDLE, "xrInitializeLoaderKHR", (PFN_xrVoidFunction*)&pfnInitLoader)) && pfnInitLoader) {
        XrLoaderInitInfoAndroidKHR lii{XR_TYPE_LOADER_INIT_INFO_ANDROID_KHR};
        lii.applicationVM = gJvm;
        lii.applicationContext = gActivityGlobal;
        XrResult r = pfnInitLoader(reinterpret_cast<const XrLoaderInitInfoBaseHeaderKHR*>(&lii));
        LOGI("xrInitializeLoaderKHR result=%d", (int)r);
    }
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeAttachSurfaceTexture(JNIEnv* env, jclass, jobject surfaceTex) {
    if (gSurfaceTexGlobal) env->DeleteGlobalRef(gSurfaceTexGlobal);
    gSurfaceTexGlobal = env->NewGlobalRef(surfaceTex);
    jclass stCls = env->GetObjectClass(surfaceTex);
    gMidUpdateTexImage = env->GetMethodID(stCls, "updateTexImage", "()V");
    gMidGetTransformMatrix = env->GetMethodID(stCls, "getTransformMatrix", "([F)V");
    gUiFrameDirty.store(true);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeMarkUiFrameDirty(JNIEnv*, jclass) {
    gUiFrameDirty.store(true);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeStartXr(JNIEnv*, jclass) {
    if (gRunning.exchange(true)) return;
    gXrThread = std::thread(runOpenXrLoop);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeStopXr(JNIEnv*, jclass) {
    if (!gRunning.exchange(false)) return;
    if (gXrThread.joinable()) gXrThread.join();
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSetViewFlags(
    JNIEnv*, jclass, jboolean is3dTable, jboolean hasBlockingModal, jboolean isOrderArmed, jboolean passthroughOn
) {
    gIs3dTableMode.store(is3dTable == JNI_TRUE);
    gHasBlockingModal.store(hasBlockingModal == JNI_TRUE);
    gOrderArmed.store(isOrderArmed == JNI_TRUE);
    gPassthroughEnabled.store(passthroughOn == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSetCenter3dModal(
    JNIEnv*, jclass, jboolean hasCenter3dModal
) {
    gHasCenter3dModal.store(hasCenter3dModal == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSetRoomEnvironmentMode(
    JNIEnv*, jclass, jint mode
) {
    int clamped = (mode < 0) ? 0 : ((mode > 2) ? 2 : (int)mode);
    gRoomEnvMode.store(clamped);
    gPassthroughEnabled.store(clamped != 2);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeResetTablePose(JNIEnv*, jclass) {
    std::lock_guard<std::mutex> lk(gSceneMutex);
    gTablePos = {0.0f, -0.36f, -1.04f};
    gTableScale = 1.0f;
    gTableYawRad = 0.0f;
    gViewZoomFactor = 1.0f;
    gViewCenterWx = -1.0f;
    gViewCenterWy = -1.0f;
    gSubGridActive = false;
    gTerrainMeshDirty = true;
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadTerrainGrid(
    JNIEnv* env, jclass, jint w, jint h, jfloat cellSizeM, jfloatArray elevArr
) {
    if (!elevArr || w < 2 || h < 2) return;
    jsize len = env->GetArrayLength(elevArr);
    if (len < w * h) return;
    std::vector<float> tmp(len);
    env->GetFloatArrayRegion(elevArr, 0, len, tmp.data());

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gGridW = w;
    gGridH = h;
    gCellSizeM = cellSizeM;
    gElevationsM = std::move(tmp);
    float fullW = std::max(1.0f, (gGridW - 1) * gCellSizeM);
    float fullH = std::max(1.0f, (gGridH - 1) * gCellSizeM);
    gViewZoomFactor = 1.0f;
    gViewCenterWx = fullW * 0.5f;
    gViewCenterWy = fullH * 0.5f;
    gTexMinWx = 0.0f; gTexMaxWx = fullW;
    gTexMinWy = 0.0f; gTexMaxWy = fullH;
    gPendingTexMinWx = 0.0f; gPendingTexMaxWx = fullW;
    gPendingTexMinWy = 0.0f; gPendingTexMaxWy = fullH;
    gSubGridActive = false;
    gTerrainMeshDirty = true;
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadDrapedBitmap(
    JNIEnv* env, jclass, jobject bitmap
) {
    if (!bitmap) return;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return;
    void* pixels = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &pixels) != ANDROID_BITMAP_RESULT_SUCCESS) return;

    std::vector<uint8_t> copy(info.width * info.height * 4);
    const uint8_t* src = static_cast<const uint8_t*>(pixels);
    for (uint32_t y = 0; y < info.height; ++y) {
        std::memcpy(&copy[y * info.width * 4], &src[y * info.stride], info.width * 4);
    }
    AndroidBitmap_unlockPixels(env, bitmap);

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gPendingMapW = (int)info.width;
    gPendingMapH = (int)info.height;
    gPendingMapRgba = std::move(copy);
    if (gSubGridActive) {
        gPendingTexMinWx = gSubMinWx;
        gPendingTexMaxWx = gSubMaxWx;
        gPendingTexMinWy = gSubMinWy;
        gPendingTexMaxWy = gSubMaxWy;
    } else {
        gPendingTexMinWx = 0.0f;
        gPendingTexMaxWx = std::max(1.0f, (gGridW - 1) * gCellSizeM);
        gPendingTexMinWy = 0.0f;
        gPendingTexMaxWy = std::max(1.0f, (gGridH - 1) * gCellSizeM);
    }
    gMapTextureDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadUrbanBuildings(
    JNIEnv* env, jclass, jfloatArray bldgData, jint count
) {
    std::vector<UrbanBuilding3D> nextBldgs;
    if (bldgData && count > 0) {
        jsize len = env->GetArrayLength(bldgData);
        int stride = (len >= count * 8) ? 8 : ((len >= count * 7) ? 7 : 5);
        int actual = std::min<int>(count, len / stride);
        std::vector<float> buf(actual * stride);
        env->GetFloatArrayRegion(bldgData, 0, actual * stride, buf.data());
        nextBldgs.reserve(actual);
        for (int i = 0; i < actual; ++i) {
            const float* f = &buf[i * stride];
            if (stride == 8) {
                nextBldgs.push_back({(int)std::lround(f[0]), f[1], f[2], f[3], f[4], f[5], (int)std::lround(f[6]), f[7], 100.0f, 0});
            } else if (stride == 7) {
                nextBldgs.push_back({(int)std::lround(f[0]), f[1], f[2], f[3], f[4], f[5], (int)std::lround(f[6]), 0.0f, 100.0f, 0});
            } else {
                nextBldgs.push_back({i, f[0], f[1], f[2], f[3], f[4], 0, 0.0f, 100.0f, 0});
            }
        }
    }
    std::lock_guard<std::mutex> lk(gSceneMutex);
    gUrbanBuildings = std::move(nextBldgs);
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSetBuildingsVisible(
    JNIEnv*, jclass, jboolean visible
) {
    std::lock_guard<std::mutex> lk(gSceneMutex);
    gShowBuildings = (visible == JNI_TRUE);
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSyncBuildingBda(
    JNIEnv* env, jclass, jfloatArray bdaTriples, jint count
) {
    std::lock_guard<std::mutex> lk(gSceneMutex);
    if (gUrbanBuildings.empty()) return;
    for (auto& ub : gUrbanBuildings) {
        ub.integrityPct = 100.0f;
        ub.rubbleCleared = 0;
    }
    if (bdaTriples && count > 0) {
        jsize len = env->GetArrayLength(bdaTriples);
        int actual = std::min<int>(count, len / 3);
        std::vector<float> buf(actual * 3);
        env->GetFloatArrayRegion(bdaTriples, 0, actual * 3, buf.data());
        for (int i = 0; i < actual; ++i) {
            int sIdx = (int)std::lround(buf[i * 3]);
            float pct = buf[i * 3 + 1];
            int clr = (buf[i * 3 + 2] > 0.5f) ? 1 : 0;
            for (auto& ub : gUrbanBuildings) {
                if (ub.sourceIdx == sIdx) {
                    ub.integrityPct = pct;
                    ub.rubbleCleared = clr;
                    break;
                }
            }
        }
    }
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeGetViewportWindow(
    JNIEnv* env, jclass, jfloatArray outWindow5
) {
    if (!outWindow5 || env->GetArrayLength(outWindow5) < 5) return;
    float out[5] = {1.0f, 0.0f, 1.0f, 0.0f, 1.0f};
    {
        std::lock_guard<std::mutex> lk(gSceneMutex);
        float minWx, maxWx, minWy, maxWy, vW, vH;
        getActiveViewBoundsLocked(minWx, maxWx, minWy, maxWy, vW, vH);
        out[0] = gViewZoomFactor;
        out[1] = minWx;
        out[2] = maxWx;
        out[3] = minWy;
        out[4] = maxWy;
    }
    env->SetFloatArrayRegion(outWindow5, 0, 5, out);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadViewportSubGrid(
    JNIEnv* env, jclass, jint w, jint h, jfloat minWx, jfloat maxWx, jfloat minWy, jfloat maxWy, jfloatArray elevArr
) {
    std::lock_guard<std::mutex> lk(gSceneMutex);
    if (!elevArr || w < 2 || h < 2) {
        gSubGridActive = false;
        gSubElevationsM.clear();
        gTerrainMeshDirty = true;
        gBuildingsMeshDirty = true;
        return;
    }
    jsize len = env->GetArrayLength(elevArr);
    if (len < w * h) return;
    std::vector<float> tmp(len);
    env->GetFloatArrayRegion(elevArr, 0, len, tmp.data());
    gSubGridW = w;
    gSubGridH = h;
    gSubMinWx = minWx;
    gSubMaxWx = maxWx;
    gSubMinWy = minWy;
    gSubMaxWy = maxWy;
    gSubElevationsM = std::move(tmp);
    gSubGridActive = true;
    gTerrainMeshDirty = true;
    gBuildingsMeshDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadUnitBadgeAtlas(
    JNIEnv* env, jclass, jobject bitmap, jint cols, jint rows
) {
    if (!bitmap || cols < 1 || rows < 1) return;
    AndroidBitmapInfo info{};
    if (AndroidBitmap_getInfo(env, bitmap, &info) != ANDROID_BITMAP_RESULT_SUCCESS) return;
    if (info.format != ANDROID_BITMAP_FORMAT_RGBA_8888) return;
    void* pixels = nullptr;
    if (AndroidBitmap_lockPixels(env, bitmap, &pixels) != ANDROID_BITMAP_RESULT_SUCCESS) return;

    std::vector<uint8_t> copy(info.width * info.height * 4);
    const uint8_t* src = static_cast<const uint8_t*>(pixels);
    for (uint32_t y = 0; y < info.height; ++y) {
        std::memcpy(&copy[y * info.width * 4], &src[y * info.stride], info.width * 4);
    }
    AndroidBitmap_unlockPixels(env, bitmap);

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gPendingBadgeW = (int)info.width;
    gPendingBadgeH = (int)info.height;
    gBadgeAtlasCols = cols;
    gBadgeAtlasRows = rows;
    gPendingBadgeRgba = std::move(copy);
    gBadgeAtlasDirty = true;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSyncFrameEntities(
    JNIEnv* env, jclass,
    jfloatArray unitData, jint unitCount,
    jfloatArray arcData, jint arcCount,
    jfloatArray pinData, jint pinCount,
    jboolean hasHighlight, jfloat hlWx, jfloat hlWy, jfloat hlRadM
) {
    std::vector<UnitInstance3D> nextUnits;
    if (unitData && unitCount > 0) {
        // 13 floats per unit: [wx, wy, altM, headingRad, faction, archetype, hpRatio, stamRatio, isSelected, isGhost, rangeM, echelonTier, badgeSlotIdx]
        std::vector<float> buf(unitCount * 13);
        env->GetFloatArrayRegion(unitData, 0, unitCount * 13, buf.data());
        nextUnits.reserve(unitCount);
        for (int i = 0; i < unitCount; ++i) {
            const float* f = &buf[i * 13];
            nextUnits.push_back({
                f[0], f[1], f[2], f[3],
                (int)f[4], (int)f[5],
                f[6], f[7],
                (int)f[8], (int)f[9],
                f[10],
                (int)f[11], (int)f[12]
            });
        }
    }

    std::vector<FireArc3D> nextArcs;
    if (arcData && arcCount > 0) {
        // 8 floats per arc: [x0, y0, lift0, x1, y1, lift1, faction, fxKind]
        std::vector<float> buf(arcCount * 8);
        env->GetFloatArrayRegion(arcData, 0, arcCount * 8, buf.data());
        nextArcs.reserve(arcCount);
        for (int i = 0; i < arcCount; ++i) {
            const float* f = &buf[i * 8];
            nextArcs.push_back({f[0], f[1], f[2], f[3], f[4], f[5], (int)f[6], (int)f[7]});
        }
    }

    std::vector<SitingPin3D> nextPins;
    if (pinData && pinCount > 0) {
        // 3 floats per pin: [wx, wy, rank]
        std::vector<float> buf(pinCount * 3);
        env->GetFloatArrayRegion(pinData, 0, pinCount * 3, buf.data());
        nextPins.reserve(pinCount);
        for (int i = 0; i < pinCount; ++i) {
            const float* f = &buf[i * 3];
            nextPins.push_back({f[0], f[1], (int)f[2]});
        }
    }

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gUnits = std::move(nextUnits);
    gFireArcs = std::move(nextArcs);
    gSitingPins = std::move(nextPins);
    gHasHighlight = (hasHighlight == JNI_TRUE);
    gHighlightWx = hlWx;
    gHighlightWy = hlWy;
    gHighlightRadiusM = hlRadM;
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeSyncAlliedTeammates(
    JNIEnv* env, jclass,
    jfloatArray peerData, jint peerCount,
    jfloatArray markerData, jint markerCount,
    jboolean coLocatedSameRoom
) {
    std::vector<AlliedTeammate3D> nextPeers;
    if (peerData && peerCount > 0) {
        std::vector<float> buf(peerCount * 20);
        env->GetFloatArrayRegion(peerData, 0, peerCount * 20, buf.data());
        nextPeers.reserve(peerCount);
        for (int i = 0; i < peerCount; ++i) {
            const float* f = &buf[i * 20];
            nextPeers.push_back({
                (int)f[0],
                f[1], f[2], f[3],
                {f[4], f[5], f[6]},
                f[7], f[8],
                (int)f[9],
                {f[10], f[11], f[12]}, f[13],
                (int)f[14],
                {f[15], f[16], f[17]}, f[18],
                (int)f[19]
            });
        }
    }

    std::vector<AlliedMarker3D> nextMarkers;
    if (markerData && markerCount > 0) {
        std::vector<float> buf(markerCount * 10);
        env->GetFloatArrayRegion(markerData, 0, markerCount * 10, buf.data());
        nextMarkers.reserve(markerCount);
        for (int i = 0; i < markerCount; ++i) {
            const float* f = &buf[i * 10];
            nextMarkers.push_back({
                (int)f[0],
                f[1], f[2], f[3],
                f[4], f[5],
                f[6], f[7],
                (int)f[8], (int)f[9]
            });
        }
    }

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gAlliedTeammates = std::move(nextPeers);
    gAlliedMarkers = std::move(nextMarkers);
    gCoLocatedSameRoom = (coLocatedSameRoom == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeGetLocalTablePose(
    JNIEnv* env, jclass, jfloatArray outPose19
) {
    if (!outPose19 || env->GetArrayLength(outPose19) < 19) return;
    float snap[19];
    {
        std::lock_guard<std::mutex> lk(gSceneMutex);
        std::memcpy(snap, gLatestLocalPose, sizeof(snap));
    }
    env->SetFloatArrayRegion(outPose19, 0, 19, snap);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeStartDeskAlignment(
    JNIEnv*, jclass
) {
    gDeskAlignStep.store(1);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadInfrastructure3d(
    JNIEnv* env, jclass,
    jfloatArray bridgeData, jint bridgeCount,
    jfloatArray utilData, jint utilCount,
    jboolean visible
) {
    std::vector<InfraBridge3D> nextBridges;
    if (bridgeData && bridgeCount > 0) {
        jsize len = env->GetArrayLength(bridgeData);
        int actual = std::min<int>(bridgeCount, len / 6);
        if (actual > 0) {
            std::vector<float> buf(actual * 6);
            env->GetFloatArrayRegion(bridgeData, 0, actual * 6, buf.data());
            nextBridges.reserve(actual);
            for (int i = 0; i < actual; ++i) {
                const float* f = &buf[i * 6];
                nextBridges.push_back({f[0], f[1], f[2], f[3], f[4], (int)std::lround(f[5])});
            }
        }
    }

    std::vector<InfraUtility3D> nextUtils;
    if (utilData && utilCount > 0) {
        jsize len = env->GetArrayLength(utilData);
        int actual = std::min<int>(utilCount, len / 5);
        if (actual > 0) {
            std::vector<float> buf(actual * 5);
            env->GetFloatArrayRegion(utilData, 0, actual * 5, buf.data());
            nextUtils.reserve(actual);
            for (int i = 0; i < actual; ++i) {
                const float* f = &buf[i * 5];
                nextUtils.push_back({f[0], f[1], (int)std::lround(f[2]), (int)std::lround(f[3]), (int)std::lround(f[4])});
            }
        }
    }

    std::lock_guard<std::mutex> lk(gSceneMutex);
    gInfraBridges = std::move(nextBridges);
    gInfraUtilities = std::move(nextUtils);
    gShowInfra = (visible == JNI_TRUE);
}

JNIEXPORT void JNICALL
Java_com_ordinal_cardinal_OrdinalOpenXrNative_nativeUploadUrbanJungleZones(
    JNIEnv* env, jclass,
    jfloatArray zoneData, jint zoneCount
) {
    // 31 floats per zone: [cx, cy, tier, canopyHm, integrityPct, postureCode, badgeSlotIdx, wx0, wy0, ..., wx11, wy11]
    std::vector<UrbanJungleZone3D> nextZones;
    if (zoneData && zoneCount > 0) {
        jsize len = env->GetArrayLength(zoneData);
        int actual = std::min<int>(zoneCount, len / 31);
        if (actual > 0) {
            std::vector<float> buf(actual * 31);
            env->GetFloatArrayRegion(zoneData, 0, actual * 31, buf.data());
            nextZones.reserve(actual);
            for (int i = 0; i < actual; ++i) {
                const float* f = &buf[i * 31];
                UrbanJungleZone3D z{};
                z.cx = f[0];
                z.cy = f[1];
                z.tier = (int)std::lround(f[2]);
                z.canopyHm = f[3];
                z.integrityPct = f[4];
                z.postureCode = (int)std::lround(f[5]);
                z.badgeSlotIdx = (int)std::lround(f[6]);
                for (int k = 0; k < 12; ++k) {
                    z.polyWx[k] = f[7 + k * 2];
                    z.polyWy[k] = f[7 + k * 2 + 1];
                }
                nextZones.push_back(z);
            }
        }
    }
    std::lock_guard<std::mutex> lk(gSceneMutex);
    gUrbanZones = std::move(nextZones);
}

} // extern "C"
