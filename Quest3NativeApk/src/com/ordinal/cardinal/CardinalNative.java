package com.ordinal.cardinal;

public final class CardinalNative {
    static {
        System.loadLibrary("cardinal_quest");
    }

    private CardinalNative() {}

    /**
     * Starts the embedded ARM64 Rust Cardinal v3.0 HTTP/WebSocket & Monte Carlo server
     * on `127.0.0.1:<port>` inside a dedicated Tokio multi-threaded runtime.
     */
    public static native int startServer(int port);
}
