package com.ordinal.cardinal;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.SurfaceTexture;

/**
 * JNI interface to {@code libordinal_openxr.so} (Native Meta Quest 3 OpenXR + XR_FB_passthrough +
 * GLES 3.2 Stereoscopic 3D Topographic Sand Table & 2560x960 TimeWarp Cylinder/5-Quad Spatial UI Compositor).
 */
public final class OrdinalOpenXrNative {
    static {
        System.loadLibrary("openxr_loader");
        System.loadLibrary("ordinal_openxr");
    }

    private OrdinalOpenXrNative() {}

    public static native void nativeInit(Activity activity);

    public static native void nativeAttachSurfaceTexture(SurfaceTexture surfaceTex);

    public static native void nativeMarkUiFrameDirty();

    public static native void nativeStartXr();

    public static native void nativeStopXr();

    public static native void nativeSetViewFlags(
            boolean is3dTable,
            boolean hasBlockingModal,
            boolean isOrderArmed,
            boolean passthroughOn
    );

    public static native void nativeSetCenter3dModal(boolean hasCenter3dModal);

    public static native void nativeSetRoomEnvironmentMode(int mode);

    public static native void nativeResetTablePose();

    public static native void nativeUploadTerrainGrid(
            int w,
            int h,
            float cellSizeM,
            float[] elevArr
    );

    public static native void nativeUploadDrapedBitmap(Bitmap bitmap);

    public static native void nativeUploadUrbanBuildings(float[] bldgData, int count);

    public static native void nativeSetBuildingsVisible(boolean visible);

    public static native void nativeSyncBuildingBda(float[] bdaTriples, int count);

    public static native void nativeGetViewportWindow(float[] outWindow5);

    public static native void nativeUploadViewportSubGrid(
            int w,
            int h,
            float minWx,
            float maxWx,
            float minWy,
            float maxWy,
            float[] elevArr
    );

    public static native void nativeUploadUnitBadgeAtlas(Bitmap bitmap, int cols, int rows);

    public static native void nativeSyncFrameEntities(
            float[] unitData,
            int unitCount,
            float[] arcData,
            int arcCount,
            float[] pinData,
            int pinCount,
            boolean hasHighlight,
            float hlWx,
            float hlWy,
            float hlRadM
    );

    public static native void nativeSyncAlliedTeammates(
            float[] peerData,
            int peerCount,
            float[] markerData,
            int markerCount,
            boolean coLocatedSameRoom
    );

    public static native void nativeGetLocalTablePose(float[] outPose19);

    public static native void nativeStartDeskAlignment();

    public static native void nativeUploadInfrastructure3d(
            float[] bridgeData,
            int bridgeCount,
            float[] utilData,
            int utilCount,
            boolean visible
    );

    public static native void nativeUploadUrbanJungleZones(
            float[] zoneData,
            int zoneCount
    );
}
