package com.ordinal.cardinal;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Persistent Foreground Snapdragon XR2 Gen 2 ARM64 Rust Cardinal v0.1.0-alpha Engine (`127.0.0.1:18080`).
 * Runs uninterrupted in the background on Horizon OS while Meta Quest Browser renders BOTH the
 * 180° 2D Wide-Screen View and the 6DoF Mixed-Reality 3D Sand-Table View in one single WebXR window.
 */
public final class CardinalEngineService extends Service {
    private static final String TAG = "CardinalQuest3";
    private static final String CHANNEL_ID = "cardinal_xr_engine_channel";
    private static final int NOTIF_ID = 18080;
    public static final int LOCAL_PORT = 18080;
    private static volatile boolean sInitialized = false;

    @Override
    public void onCreate() {
        super.onCreate();
        promoteToForegroundSafely();
        ensureStartedFromContext(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        promoteToForegroundSafely();
        ensureStartedFromContext(this);
        return START_STICKY;
    }

    private void promoteToForegroundSafely() {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel(
                        CHANNEL_ID,
                        "Cardinal ARM64 War Simulation Engine",
                        NotificationManager.IMPORTANCE_LOW
                );
                ch.setDescription("Keeps local 127.0.0.1:18080 simulation server active for Single-Window WebXR");
                nm.createNotificationChannel(ch);
            }
            Notification notif = new Notification.Builder(this, CHANNEL_ID)
                    .setContentTitle("Ordinal × Cardinal Engine Online")
                    .setContentText("On-device ARM64 simulation server active on 127.0.0.1:" + LOCAL_PORT)
                    .setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setOngoing(true)
                    .build();
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
            } else {
                startForeground(NOTIF_ID, notif);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Foreground promotion fallback: " + t.getMessage());
        }
    }

    public static synchronized void ensureStartedFromContext(Context ctx) {
        if (sInitialized) {
            return;
        }
        sInitialized = true;
        try {
            File filesDir = ctx.getFilesDir();
            if (!filesDir.exists()) {
                filesDir.mkdirs();
            }
            File tilesDir = new File(filesDir, "map_tiles");
            extractBundledMapTilesIfNeeded(ctx, tilesDir);

            File webDir = new File(filesDir, "web");
            extractBundledWebUiIfUpdated(ctx, webDir);

            File dbFile = new File(filesDir, "cardinal_campaigns.db");
            File bootJson = new File(filesDir, "quest_boot.json");
            String payload = "{\"db_path\":\"" + escapeJson(dbFile.getAbsolutePath())
                    + "\",\"tiles_dir\":\"" + escapeJson(tilesDir.getAbsolutePath())
                    + "\",\"web_dir\":\"" + escapeJson(webDir.getAbsolutePath()) + "\"}";
            try (FileOutputStream fos = new FileOutputStream(bootJson)) {
                fos.write(payload.getBytes(StandardCharsets.UTF_8));
            }

            int rc = CardinalNative.startServer(LOCAL_PORT);
            Log.i(TAG, "Started on-device ARM64 Cardinal v0.1.0-alpha engine on 127.0.0.1:" + LOCAL_PORT + " (rc=" + rc + ")");
        } catch (Throwable t) {
            Log.e(TAG, "Failed to initialize CardinalEngineService", t);
        }
    }

    private static void extractBundledWebUiIfUpdated(Context ctx, File webDir) {
        String stampValue = "0";
        try {
            long upd = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).lastUpdateTime;
            stampValue = Long.toString(upd);
        } catch (Exception ignored) {}

        File stampFile = new File(webDir, "apk_stamp.txt");
        if (stampFile.exists() && new File(webDir, "index.html").exists()) {
            try (InputStream fis = new java.io.FileInputStream(stampFile)) {
                byte[] b = new byte[64];
                int n = fis.read(b);
                if (n > 0 && stampValue.equals(new String(b, 0, n, StandardCharsets.UTF_8).trim())) {
                    return;
                }
            } catch (Exception ignored) {}
        }

        deleteRecursively(webDir);
        webDir.mkdirs();
        try (InputStream raw = ctx.getAssets().open("web_ui.zip");
             ZipInputStream zis = new ZipInputStream(new BufferedInputStream(raw))) {
            extractZipStream(zis, webDir);
            try (FileOutputStream sf = new FileOutputStream(stampFile)) {
                sf.write(stampValue.getBytes(StandardCharsets.UTF_8));
            }
            Log.i(TAG, "Extracted open-source Ordinal Web UI to " + webDir.getAbsolutePath());
        } catch (Exception e) {
            Log.w(TAG, "Bundled web_ui.zip extraction skipped: " + e.getMessage());
        }
    }

    private static void extractBundledMapTilesIfNeeded(Context ctx, File tilesDir) {
        File marker = new File(tilesDir, ".v5_tiles_ready");
        if (marker.exists()) {
            return;
        }
        try (InputStream raw = ctx.getAssets().open("map_tiles.zip");
             ZipInputStream zis = new ZipInputStream(new BufferedInputStream(raw))) {
            extractZipStream(zis, tilesDir);
            try (FileOutputStream mf = new FileOutputStream(marker)) {
                mf.write("ok".getBytes(StandardCharsets.UTF_8));
            }
            Log.i(TAG, "Extracted offline satellite & topo map tiles to " + tilesDir.getAbsolutePath());
        } catch (Exception e) {
            Log.w(TAG, "Bundled map_tiles.zip extraction skipped: " + e.getMessage());
        }
    }

    private static void extractZipStream(ZipInputStream zis, File destRoot) throws Exception {
        ZipEntry entry;
        byte[] buf = new byte[32768];
        String canonicalDest = destRoot.getCanonicalPath() + File.separator;
        while ((entry = zis.getNextEntry()) != null) {
            File out = new File(destRoot, entry.getName());
            if (!out.getCanonicalPath().startsWith(canonicalDest)) {
                zis.closeEntry();
                continue;
            }
            if (entry.isDirectory()) {
                out.mkdirs();
                zis.closeEntry();
                continue;
            }
            File parent = out.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            try (FileOutputStream fos = new FileOutputStream(out)) {
                int n;
                while ((n = zis.read(buf)) > 0) {
                    fos.write(buf, 0, n);
                }
            }
            zis.closeEntry();
        }
    }

    private static void deleteRecursively(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) deleteRecursively(c);
            }
        }
        f.delete();
    }

    private static String escapeJson(String s) {
        return s.replace("\\", "\\\\").replace("\"", "\\\"");
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
