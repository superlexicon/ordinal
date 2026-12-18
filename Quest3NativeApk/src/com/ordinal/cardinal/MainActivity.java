package com.ordinal.cardinal;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Presentation;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.SurfaceTexture;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.util.Log;
import android.view.Display;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native Meta Quest 3 OpenXR Hybrid Spatial Command Post (`Ordinal × Cardinal v0.1.0-alpha`).
 *
 * Eliminates all Quest Browser launches and browser chrome:
 * 1. Boots the embedded Snapdragon XR2 Gen 2 ARM64 Rust engine (`libcardinal_quest.so`) on `127.0.0.1:18080`.
 * 2. Launches the C++ OpenXR + `XR_FB_passthrough` + GLES 3.2 compositor (`libordinal_openxr.so`).
 * 3. Renders the full 2560x960 5-Mode Command UI in an offscreen hardware-accelerated Android
 *    {@link VirtualDisplay} + {@link Presentation} + {@link WebView} streaming zero-copy GPU frames
 *    into OpenXR TimeWarp Cylinder (2D Wide Console) and 5 Surrounding Spatial Quads + Stereoscopic
 *    3D Topographic Holographic Sand Table (3D Table Mode).
 */
public final class MainActivity extends Activity {
    private static final String TAG = "CardinalQuest3";
    private static final String WV_TAG = "CardinalWebView";
    private static final int UI_W = 2560;
    private static final int UI_H = 960;
    private static final int UI_DPI = 160; // 1dp == 1px exact CSS coordinate alignment

    private static final String OPENXR_HYBRID_URL =
            "http://127.0.0.1:" + CardinalEngineService.LOCAL_PORT
                    + "/?openxr_hybrid=1&layout=triptych&v=0.1.0-alpha";

    private final Handler mMainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService mBgExecutor = Executors.newSingleThreadExecutor();

    private SurfaceTexture mUiSurfaceTexture;
    private Surface mUiSurface;
    private VirtualDisplay mVirtualDisplay;
    private SpatialUiPresentation mPresentation;
    private WebView mWebView;

    private TextToSpeech mTts;
    private volatile boolean mTtsReady = false;

    private volatile long mTouchDownTime = 0L;
    private volatile long mLastHoverDispatchMs = 0L;
    private volatile long mLastScrollDispatchMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // 1. Start embedded ARM64 Cardinal simulation server (`127.0.0.1:18080`)
        CardinalEngineService.ensureStartedFromContext(getApplicationContext());
        try {
            startForegroundService(new Intent(this, CardinalEngineService.class));
        } catch (Throwable t) {
            try {
                startService(new Intent(this, CardinalEngineService.class));
            } catch (Throwable ignored) {
            }
        }

        // 2. Initialize Android neutral-English TextToSpeech for Officer Briefings & AARs
        initNativeTts();

        // 3. Initialize & launch Native OpenXR + XR_FB_passthrough + GLES 3.2 render thread
        Log.i(TAG, "Initializing Native OpenXR Hybrid Spatial Engine (v0.1.0-alpha)...");
        OrdinalOpenXrNative.nativeInit(this);
        OrdinalOpenXrNative.nativeStartXr();
    }

    private void initNativeTts() {
        try {
            mTts = new TextToSpeech(getApplicationContext(), new TextToSpeech.OnInitListener() {
                @Override
                public void onInit(int status) {
                    if (status == TextToSpeech.SUCCESS && mTts != null) {
                        int res = mTts.setLanguage(Locale.US);
                        if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                            mTts.setLanguage(Locale.ENGLISH);
                        }
                        mTtsReady = true;
                        Log.i(TAG, "Native Android TextToSpeech ready (Neutral English)");
                    }
                }
            });
        } catch (Throwable t) {
            Log.w(TAG, "TextToSpeech init unavailable: " + t.getMessage());
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (mWebView != null) {
            mWebView.onResume();
            mWebView.resumeTimers();
        }
    }

    @Override
    protected void onDestroy() {
        Log.i(TAG, "Shutting down Native OpenXR Hybrid Spatial Engine...");
        OrdinalOpenXrNative.nativeStopXr();
        if (mPresentation != null) {
            try {
                mPresentation.dismiss();
            } catch (Throwable ignored) {
            }
            mPresentation = null;
        }
        if (mWebView != null) {
            try {
                mWebView.destroy();
            } catch (Throwable ignored) {
            }
            mWebView = null;
        }
        if (mVirtualDisplay != null) {
            try {
                mVirtualDisplay.release();
            } catch (Throwable ignored) {
            }
            mVirtualDisplay = null;
        }
        if (mUiSurface != null) {
            try {
                mUiSurface.release();
            } catch (Throwable ignored) {
            }
            mUiSurface = null;
        }
        if (mUiSurfaceTexture != null) {
            try {
                mUiSurfaceTexture.release();
            } catch (Throwable ignored) {
            }
            mUiSurfaceTexture = null;
        }
        if (mTts != null) {
            try {
                mTts.stop();
                mTts.shutdown();
            } catch (Throwable ignored) {
            }
            mTts = null;
        }
        mBgExecutor.shutdownNow();
        super.onDestroy();
    }

    // =========================================================================
    // Callbacks invoked from C++ OpenXR render thread (`ordinal_openxr.cpp`)
    // =========================================================================

    @SuppressWarnings("unused")
    public void onNativeOesTextureReady(final int oesTexId) {
        mMainHandler.post(new Runnable() {
            @Override
            public void run() {
                setupSpatialVirtualDisplayWebView(oesTexId);
            }
        });
    }

    @SuppressWarnings("unused")
    public void onNativeTouchEvent(final int action, final float x, final float y) {
        onNativeMultiTouchEvent(action, 1, 0, x, y, 1, 0.0f, 0.0f);
    }

    @SuppressWarnings("unused")
    public void onNativeMultiTouchEvent(
            final int action,
            final int pointerCount,
            final int id0, final float x0, final float y0,
            final int id1, final float x1, final float y1
    ) {
        final long now = SystemClock.uptimeMillis();
        final int masked = action & MotionEvent.ACTION_MASK;
        if (masked == MotionEvent.ACTION_DOWN || mTouchDownTime == 0L) {
            mTouchDownTime = now;
        }
        final long downTime = mTouchDownTime;
        mMainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (mWebView == null) return;
                int cnt = Math.max(1, Math.min(2, pointerCount));
                MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[cnt];
                MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[cnt];

                props[0] = new MotionEvent.PointerProperties();
                props[0].id = id0;
                props[0].toolType = MotionEvent.TOOL_TYPE_FINGER;
                coords[0] = new MotionEvent.PointerCoords();
                coords[0].x = x0;
                coords[0].y = y0;
                coords[0].pressure = 1.0f;
                coords[0].size = 1.0f;

                if (cnt == 2) {
                    props[1] = new MotionEvent.PointerProperties();
                    props[1].id = id1;
                    props[1].toolType = MotionEvent.TOOL_TYPE_FINGER;
                    coords[1] = new MotionEvent.PointerCoords();
                    coords[1].x = x1;
                    coords[1].y = y1;
                    coords[1].pressure = 1.0f;
                    coords[1].size = 1.0f;
                }

                MotionEvent ev = MotionEvent.obtain(
                        downTime, now, action,
                        cnt, props, coords,
                        0, 0, 1.0f, 1.0f, 0, 0,
                        InputDevice.SOURCE_TOUCHSCREEN, 0
                );
                mWebView.dispatchTouchEvent(ev);
                ev.recycle();
            }
        });
    }

    @SuppressWarnings("unused")
    public void onNativeHoverEvent(final float x, final float y) {
        final long now = SystemClock.uptimeMillis();
        if (now - mLastHoverDispatchMs < 32L) return;
        mLastHoverDispatchMs = now;
        mMainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (mWebView == null) return;
                MotionEvent ev = MotionEvent.obtain(now, now, MotionEvent.ACTION_HOVER_MOVE, x, y, 0);
                ev.setSource(InputDevice.SOURCE_MOUSE);
                mWebView.dispatchGenericMotionEvent(ev);
                ev.recycle();
            }
        });
    }

    @SuppressWarnings("unused")
    public void onNativeScrollEvent(final float x, final float y, final float vScroll) {
        final long now = SystemClock.uptimeMillis();
        if (now - mLastScrollDispatchMs < 32L) return;
        mLastScrollDispatchMs = now;
        mMainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (mWebView == null) return;
                MotionEvent.PointerProperties[] props = new MotionEvent.PointerProperties[1];
                props[0] = new MotionEvent.PointerProperties();
                props[0].id = 0;
                props[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;

                MotionEvent.PointerCoords[] coords = new MotionEvent.PointerCoords[1];
                coords[0] = new MotionEvent.PointerCoords();
                coords[0].x = x;
                coords[0].y = y;
                coords[0].setAxisValue(MotionEvent.AXIS_VSCROLL, vScroll);

                MotionEvent ev = MotionEvent.obtain(
                        now, now, MotionEvent.ACTION_SCROLL,
                        1, props, coords,
                        0, 0, 1.0f, 1.0f, 0, 0,
                        InputDevice.SOURCE_MOUSE, 0
                );
                mWebView.dispatchGenericMotionEvent(ev);
                ev.recycle();
            }
        });
    }

    @SuppressWarnings("unused")
    public void onNativeTerrainTap(final float wx, final float wy) {
        mMainHandler.post(new Runnable() {
            @Override
            public void run() {
                if (mWebView == null) return;
                String js = "if(window.onOrdinalOpenXrTerrainTap){window.onOrdinalOpenXrTerrainTap("
                        + wx + "," + wy + ");}";
                mWebView.evaluateJavascript(js, null);
            }
        });
    }

    // =========================================================================
    // 2560 x 960 Hardware-Accelerated VirtualDisplay + Presentation + WebView
    // =========================================================================

    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
    private void setupSpatialVirtualDisplayWebView(int oesTexId) {
        Log.i(TAG, "Creating 2560x960@160dpi Spatial VirtualDisplay on OES texture #" + oesTexId);

        mUiSurfaceTexture = new SurfaceTexture(oesTexId);
        mUiSurfaceTexture.setDefaultBufferSize(UI_W, UI_H);
        mUiSurfaceTexture.setOnFrameAvailableListener(new SurfaceTexture.OnFrameAvailableListener() {
            @Override
            public void onFrameAvailable(SurfaceTexture surfaceTexture) {
                OrdinalOpenXrNative.nativeMarkUiFrameDirty();
            }
        }, mMainHandler);

        OrdinalOpenXrNative.nativeAttachSurfaceTexture(mUiSurfaceTexture);
        mUiSurface = new Surface(mUiSurfaceTexture);

        DisplayManager dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        int flags = DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION;
        mVirtualDisplay = dm.createVirtualDisplay(
                "OrdinalSpatialCommandUi",
                UI_W, UI_H, UI_DPI,
                mUiSurface,
                flags
        );

        Display targetDisplay = mVirtualDisplay.getDisplay();
        mPresentation = new SpatialUiPresentation(this, targetDisplay);
        mPresentation.show();

        mWebView = mPresentation.getWebView();
        mWebView.onResume();
        mWebView.resumeTimers();

        // Wait briefly on background thread until 127.0.0.1:18080/v1/health responds, then load UI
        new Thread(new Runnable() {
            @Override
            public void run() {
                String healthUrl = "http://127.0.0.1:" + CardinalEngineService.LOCAL_PORT + "/v1/health";
                for (int i = 0; i < 40; i++) {
                    if (probeHealth(healthUrl, 200)) break;
                    try {
                        Thread.sleep(75);
                    } catch (InterruptedException ignored) {
                    }
                }
                mMainHandler.post(new Runnable() {
                    @Override
                    public void run() {
                        if (mWebView != null) {
                            String url = OPENXR_HYBRID_URL + "&cb=" + System.currentTimeMillis();
                            Log.i(TAG, "Loading Spatial Command Suite in VirtualDisplay WebView: " + url);
                            mWebView.loadUrl(url);
                        }
                    }
                });
            }
        }).start();
    }

    private final class SpatialUiPresentation extends Presentation {
        private WebView mInnerWebView;

        SpatialUiPresentation(Context outerContext, Display display) {
            super(outerContext, display, android.R.style.Theme_Black_NoTitleBar_Fullscreen);
        }

        WebView getWebView() {
            return mInnerWebView;
        }

        @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"})
        @Override
        protected void onCreate(Bundle savedInstanceState) {
            super.onCreate(savedInstanceState);
            requestWindowFeature(Window.FEATURE_NO_TITLE);
            Window w = getWindow();
            if (w != null) {
                w.setBackgroundDrawable(null);
                w.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
                // Keep OpenXR session focused on MainActivity so Quest 3 Touch controller actions never pause
                w.addFlags(WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS);
                w.setLayout(UI_W, UI_H);
            }

            FrameLayout container = new FrameLayout(getContext());
            container.setBackgroundColor(Color.parseColor("#040914"));
            container.setPadding(0, 0, 0, 0);

            mInnerWebView = new WebView(getContext());
            mInnerWebView.setBackgroundColor(Color.parseColor("#040914"));
            mInnerWebView.setInitialScale(100);
            mInnerWebView.setOverScrollMode(View.OVER_SCROLL_NEVER);
            mInnerWebView.setVerticalScrollBarEnabled(false);
            mInnerWebView.setHorizontalScrollBarEnabled(false);

            WebSettings ws = mInnerWebView.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            ws.setDatabaseEnabled(true);
            ws.setMediaPlaybackRequiresUserGesture(false);
            ws.setAllowFileAccess(true);
            ws.setUseWideViewPort(false);
            ws.setLoadWithOverviewMode(false);
            ws.setTextZoom(100);
            ws.setCacheMode(WebSettings.LOAD_NO_CACHE);

            mInnerWebView.addJavascriptInterface(new OrdinalQuestBridge(), "OrdinalQuestBridge");
            mInnerWebView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    Log.i(TAG, "Spatial VirtualDisplay WebView page finished: " + url);
                    OrdinalOpenXrNative.nativeMarkUiFrameDirty();
                }
            });
            mInnerWebView.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onConsoleMessage(ConsoleMessage cm) {
                    String msg = cm.message();
                    if (msg != null && msg.contains("primcount is 0")) {
                        return true;
                    }
                    if (cm.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        Log.e(WV_TAG, "[ERROR] " + msg + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                    } else if (cm.messageLevel() != ConsoleMessage.MessageLevel.WARNING) {
                        Log.i(WV_TAG, "[" + cm.messageLevel() + "] " + msg);
                    }
                    return true;
                }
            });

            container.addView(mInnerWebView, new FrameLayout.LayoutParams(UI_W, UI_H));
            setContentView(container, new ViewGroup.LayoutParams(UI_W, UI_H));
        }
    }

    // =========================================================================
    // JavaScript <-> Native OpenXR & Android TTS Bridge (`window.OrdinalQuestBridge`)
    // =========================================================================

    public final class OrdinalQuestBridge {
        @JavascriptInterface
        public boolean isNativeOpenXr() {
            return true;
        }

        @JavascriptInterface
        public void setViewFlags(
                boolean is3dTable,
                boolean hasBlockingModal,
                boolean isOrderArmed,
                boolean passthroughOn
        ) {
            OrdinalOpenXrNative.nativeSetViewFlags(is3dTable, hasBlockingModal, isOrderArmed, passthroughOn);
        }

        @JavascriptInterface
        public void setCenter3dModal(boolean hasCenter3dModal) {
            OrdinalOpenXrNative.nativeSetCenter3dModal(hasCenter3dModal);
        }

        @JavascriptInterface
        public void resetTablePose() {
            OrdinalOpenXrNative.nativeResetTablePose();
        }

        @JavascriptInterface
        public void uploadTerrainGridCsv(final int w, final int h, final float cellSizeM, final String csv) {
            if (csv == null || csv.isEmpty() || w < 2 || h < 2) return;
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        float[] elev = parsePackedFloats(csv, w * h);
                        if (elev.length >= w * h) {
                            OrdinalOpenXrNative.nativeUploadTerrainGrid(w, h, cellSizeM, elev);
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadTerrainGridCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void uploadUrbanBuildingsCsv(final String csv, final int count) {
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (csv == null || csv.isEmpty() || count <= 0) {
                            OrdinalOpenXrNative.nativeUploadUrbanBuildings(null, 0);
                            return;
                        }
                        float[] packed = parsePackedFloats(csv, count * 8);
                        int stride = (packed.length >= count * 8) ? 8 : ((packed.length >= count * 7) ? 7 : 5);
                        int actual = Math.min(count, packed.length / stride);
                        OrdinalOpenXrNative.nativeUploadUrbanBuildings(packed, actual);
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadUrbanBuildingsCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void uploadInfrastructure3dCsv(
                final String bridgesCsv,
                final int bridgeCount,
                final String utilsCsv,
                final int utilCount,
                final boolean visible
        ) {
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        float[] bPacked = (bridgesCsv != null && !bridgesCsv.isEmpty() && bridgeCount > 0)
                                ? parsePackedFloats(bridgesCsv, bridgeCount * 6)
                                : null;
                        int bActual = (bPacked != null) ? Math.min(bridgeCount, bPacked.length / 6) : 0;

                        float[] uPacked = (utilsCsv != null && !utilsCsv.isEmpty() && utilCount > 0)
                                ? parsePackedFloats(utilsCsv, utilCount * 5)
                                : null;
                        int uActual = (uPacked != null) ? Math.min(utilCount, uPacked.length / 5) : 0;

                        OrdinalOpenXrNative.nativeUploadInfrastructure3d(bPacked, bActual, uPacked, uActual, visible);
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadInfrastructure3dCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void uploadUrbanJungleZonesCsv(final String csv, final int count) {
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (csv == null || csv.isEmpty() || count <= 0) {
                            OrdinalOpenXrNative.nativeUploadUrbanJungleZones(null, 0);
                            return;
                        }
                        float[] packed = parsePackedFloats(csv, count * 31);
                        int actual = Math.min(count, packed.length / 31);
                        OrdinalOpenXrNative.nativeUploadUrbanJungleZones(packed, actual);
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadUrbanJungleZonesCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void setRoomEnvironmentMode(final int mode) {
            OrdinalOpenXrNative.nativeSetRoomEnvironmentMode(mode);
        }

        @JavascriptInterface
        public void uploadDrapedMapDataUrl(final String dataUrl) {
            if (dataUrl == null || dataUrl.length() < 32) return;
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        int comma = dataUrl.indexOf(',');
                        String b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
                        byte[] raw = Base64.decode(b64, Base64.DEFAULT);
                        BitmapFactory.Options opts = new BitmapFactory.Options();
                        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
                        Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, opts);
                        if (bmp != null) {
                            if (bmp.getConfig() != Bitmap.Config.ARGB_8888) {
                                Bitmap conv = bmp.copy(Bitmap.Config.ARGB_8888, false);
                                bmp.recycle();
                                bmp = conv;
                            }
                            if (bmp != null) {
                                OrdinalOpenXrNative.nativeUploadDrapedBitmap(bmp);
                                bmp.recycle();
                            }
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadDrapedMapDataUrl failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void uploadUnitBadgeAtlasDataUrl(final String dataUrl, final int cols, final int rows) {
            if (dataUrl == null || dataUrl.length() < 32 || cols < 1 || rows < 1) return;
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        int comma = dataUrl.indexOf(',');
                        String b64 = comma >= 0 ? dataUrl.substring(comma + 1) : dataUrl;
                        byte[] raw = Base64.decode(b64, Base64.DEFAULT);
                        BitmapFactory.Options opts = new BitmapFactory.Options();
                        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
                        opts.inPremultiplied = false;
                        Bitmap bmp = BitmapFactory.decodeByteArray(raw, 0, raw.length, opts);
                        if (bmp != null) {
                            OrdinalOpenXrNative.nativeUploadUnitBadgeAtlas(bmp, cols, rows);
                            bmp.recycle();
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadUnitBadgeAtlasDataUrl failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void syncFrameEntitiesPacked(
                String unitsCsv, int unitCount,
                String arcsCsv, int arcCount,
                String pinsCsv, int pinCount,
                boolean hasHl, float hlWx, float hlWy, float hlRadM
        ) {
            try {
                float[] uArr = (unitCount > 0 && unitsCsv != null && !unitsCsv.isEmpty())
                        ? parsePackedFloats(unitsCsv, unitCount * 13) : null;
                float[] aArr = (arcCount > 0 && arcsCsv != null && !arcsCsv.isEmpty())
                        ? parsePackedFloats(arcsCsv, arcCount * 8) : null;
                float[] pArr = (pinCount > 0 && pinsCsv != null && !pinsCsv.isEmpty())
                        ? parsePackedFloats(pinsCsv, pinCount * 3) : null;
                OrdinalOpenXrNative.nativeSyncFrameEntities(
                        uArr, uArr != null ? (uArr.length / 13) : 0,
                        aArr, aArr != null ? (aArr.length / 8) : 0,
                        pArr, pArr != null ? (pArr.length / 3) : 0,
                        hasHl, hlWx, hlWy, hlRadM
                );
            } catch (Throwable t) {
                Log.w(TAG, "syncFrameEntitiesPacked error: " + t.getMessage());
            }
        }

        @JavascriptInterface
        public void syncAlliedTeammatesPacked(
                String peersCsv, int peerCount,
                String markersCsv, int markerCount,
                boolean coLocatedSameRoom
        ) {
            try {
                float[] peersArr = (peerCount > 0 && peersCsv != null && !peersCsv.isEmpty())
                        ? parsePackedFloats(peersCsv, peerCount * 20) : null;
                float[] mkArr = (markerCount > 0 && markersCsv != null && !markersCsv.isEmpty())
                        ? parsePackedFloats(markersCsv, markerCount * 10) : null;
                OrdinalOpenXrNative.nativeSyncAlliedTeammates(
                        peersArr, peersArr != null ? (peersArr.length / 20) : 0,
                        mkArr, mkArr != null ? (mkArr.length / 10) : 0,
                        coLocatedSameRoom
                );
            } catch (Throwable t) {
                Log.w(TAG, "syncAlliedTeammatesPacked error: " + t.getMessage());
            }
        }

        @JavascriptInterface
        public String getLocalTableRelativePoseCsv() {
            try {
                float[] out = new float[19];
                OrdinalOpenXrNative.nativeGetLocalTablePose(out);
                StringBuilder sb = new StringBuilder(160);
                for (int i = 0; i < 19; i++) {
                    if (i > 0) sb.append(',');
                    sb.append(out[i]);
                }
                return sb.toString();
            } catch (Throwable t) {
                return "";
            }
        }

        @JavascriptInterface
        public String getViewportWindowCsv() {
            try {
                float[] out = new float[5];
                OrdinalOpenXrNative.nativeGetViewportWindow(out);
                return out[0] + "," + out[1] + "," + out[2] + "," + out[3] + "," + out[4];
            } catch (Throwable t) {
                return "";
            }
        }

        @JavascriptInterface
        public void setBuildingsVisible(final boolean visible) {
            try {
                OrdinalOpenXrNative.nativeSetBuildingsVisible(visible);
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void syncBuildingBdaCsv(final String csv, final int count) {
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (csv == null || csv.isEmpty() || count <= 0) {
                            OrdinalOpenXrNative.nativeSyncBuildingBda(null, 0);
                            return;
                        }
                        float[] packed = parsePackedFloats(csv, count * 3);
                        int actual = Math.min(count, packed.length / 3);
                        OrdinalOpenXrNative.nativeSyncBuildingBda(packed, actual);
                    } catch (Throwable t) {
                        Log.w(TAG, "syncBuildingBdaCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void uploadViewportSubGridCsv(
                final int w,
                final int h,
                final float minWx,
                final float maxWx,
                final float minWy,
                final float maxWy,
                final String csv
        ) {
            mBgExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    try {
                        if (w < 2 || h < 2 || csv == null || csv.isEmpty()) {
                            OrdinalOpenXrNative.nativeUploadViewportSubGrid(0, 0, 0f, 0f, 0f, 0f, null);
                            return;
                        }
                        float[] elev = parsePackedFloats(csv, w * h);
                        if (elev.length >= w * h) {
                            OrdinalOpenXrNative.nativeUploadViewportSubGrid(w, h, minWx, maxWx, minWy, maxWy, elev);
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "uploadViewportSubGridCsv failed: " + t.getMessage());
                    }
                }
            });
        }

        @JavascriptInterface
        public void startTwoCornerDeskAlignment() {
            try {
                OrdinalOpenXrNative.nativeStartDeskAlignment();
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public boolean hasNativeTts() {
            return mTtsReady && mTts != null;
        }

        @JavascriptInterface
        public void speakBriefing(final String text, final float pitch, final float rate) {
            if (!mTtsReady || mTts == null || text == null || text.isEmpty()) return;
            try {
                mTts.setPitch(Math.max(0.7f, Math.min(1.3f, pitch)));
                mTts.setSpeechRate(Math.max(0.75f, Math.min(1.35f, rate)));
                mTts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "cardinal_briefing");
            } catch (Throwable ignored) {
            }
        }

        @JavascriptInterface
        public void stopBriefing() {
            if (mTts != null) {
                try {
                    mTts.stop();
                } catch (Throwable ignored) {
                }
            }
        }

        @JavascriptInterface
        public boolean isBriefingSpeaking() {
            try {
                return mTts != null && mTts.isSpeaking();
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getLanServerUrl() {
            return "";
        }
    }

    private static float[] parsePackedFloats(String csv, int expectedCount) {
        float[] out = new float[expectedCount];
        int n = csv.length();
        int idx = 0;
        int start = 0;
        for (int i = 0; i <= n && idx < expectedCount; i++) {
            if (i == n || csv.charAt(i) == ',') {
                if (i > start) {
                    try {
                        out[idx++] = Float.parseFloat(csv.substring(start, i));
                    } catch (NumberFormatException e) {
                        out[idx++] = 0.0f;
                    }
                }
                start = i + 1;
            }
        }
        return out;
    }

    private static boolean probeHealth(String urlStr, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            return conn.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
